// Opt-in app/test bootstrap only. This module must precede the public SDK import.
// Temporary strong renderer references are released by restore(); this is not a
// universal GPU leak/performance proof and it never invokes disposal itself.
import { WebGPURenderer } from 'three/webgpu'

const prototype = Object.getPrototypeOf(WebGPURenderer.prototype)
const descriptors = Object.fromEntries(
  ['render', 'dispose'].map((name) => [
    name,
    Object.getOwnPropertyDescriptor(prototype, name),
  ])
)
for (const [name, descriptor] of Object.entries(descriptors))
  if (typeof descriptor?.value !== 'function' || !descriptor.configurable)
    throw new Error('Unsupported original common renderer descriptor: ' + name)
if (window.__labNativeOwnership)
  throw new Error('Native ownership observer already installed')

let entries = new WeakMap(),
  canvases = new WeakMap()
const renderers = new Set()
let serial = 0,
  canvasSerial = 0,
  restored = false,
  final = null
const instrumentationErrors = []
function instrumentationError(error) {
  if (instrumentationErrors.length < 32)
    instrumentationErrors.push(errorFact(error))
}
function tracked(renderer) {
  try {
    return entry(renderer)
  } catch (error) {
    instrumentationError(error)
    return null
  }
}
const same = (a, b) =>
  Boolean(
    a &&
      b &&
      a.value === b.value &&
      a.get === b.get &&
      a.set === b.set &&
      a.writable === b.writable &&
      a.enumerable === b.enumerable &&
      a.configurable === b.configurable
  )
const errorFact = (error) => ({
  name: String(error?.name ?? 'Error'),
  message: String(error?.message ?? error).slice(0, 2048),
})
function entry(renderer) {
  let row = entries.get(renderer)
  if (!row) {
    if (restored || renderers.size >= 128)
      throw new Error('Native ownership observer lifetime/capacity exceeded')
    const canvas = renderer.domElement
    if (!(canvas instanceof HTMLCanvasElement))
      throw new Error('Actual common renderer DOM canvas required')
    if (!canvases.has(canvas))
      canvases.set(canvas, 'native-canvas:' + ++canvasSerial)
    row = {
      actualNativeRendererID: 'native-renderer:' + ++serial,
      actualDOMCanvasID: canvases.get(canvas),
      joins: [],
      originalDisposeCalls: 0,
      disposeSettlements: 0,
      disposeErrors: [],
      originalRenderCalls: 0,
      renderSettlements: 0,
      renderErrors: [],
      rendersAfterDispose: 0,
      reentrantDisposals: 0,
      disposeDepth: 0,
      actualBackend: null,
      initialized: false,
    }
    entries.set(renderer, row)
    renderers.add(renderer)
  }
  row.actualBackend = renderer.backend?.isWebGPUBackend
    ? 'webgpu'
    : renderer.backend?.isWebGLBackend
    ? 'webgl2'
    : row.actualBackend
  row.initialized ||= renderer.initialized === true
  return row
}
function facts(renderer) {
  const row = entry(renderer),
    { disposeDepth, ...plain } = row
  return {
    ...plain,
    joins: row.joins.map((join) => ({ ...join })),
    disposeErrors: row.disposeErrors.map((error) => ({ ...error })),
    renderErrors: row.renderErrors.map((error) => ({ ...error })),
    canvas: {
      width: renderer.domElement.width,
      height: renderer.domElement.height,
      connected: renderer.domElement.isConnected,
    },
  }
}
function observeReturn(value, row, kind) {
  // Observe settlement without replacing the original return value/promise.
  if (value && typeof value.then === 'function')
    value.then(
      () => {
        row[kind + 'Settlements']++
      },
      (error) => {
        row[kind + 'Settlements']++
        if (row[kind + 'Errors'].length < 32)
          row[kind + 'Errors'].push(errorFact(error))
      }
    )
  else row[kind + 'Settlements']++
}
function render(...args) {
  if (restored) return Reflect.apply(descriptors.render.value, this, args)
  const row = tracked(this)
  if (!row) return Reflect.apply(descriptors.render.value, this, args)
  row.originalRenderCalls++
  if (row.originalDisposeCalls) row.rendersAfterDispose++
  let value
  try {
    value = Reflect.apply(descriptors.render.value, this, args)
  } catch (error) {
    row.renderSettlements++
    if (row.renderErrors.length < 32) row.renderErrors.push(errorFact(error))
    throw error
  }
  try {
    observeReturn(value, row, 'render')
    entry(this)
  } catch (error) {
    instrumentationError(error)
  }
  return value
}
function dispose(...args) {
  if (restored) return Reflect.apply(descriptors.dispose.value, this, args)
  const row = tracked(this)
  if (!row) return Reflect.apply(descriptors.dispose.value, this, args)
  row.originalDisposeCalls++
  if (row.disposeDepth) row.reentrantDisposals++
  row.disposeDepth++
  let value
  try {
    value = Reflect.apply(descriptors.dispose.value, this, args)
  } catch (error) {
    row.disposeSettlements++
    if (row.disposeErrors.length < 32) row.disposeErrors.push(errorFact(error))
    throw error
  } finally {
    row.disposeDepth--
  }
  try {
    observeReturn(value, row, 'dispose')
  } catch (error) {
    instrumentationError(error)
  }
  return value
}
const wrappers = { render, dispose }
for (const [name, wrapper] of Object.entries(wrappers))
  Object.defineProperty(prototype, name, {
    ...descriptors[name],
    value: wrapper,
  })
function snapshot() {
  if (restored) return final.snapshot
  return {
    schemaVersion: 1,
    authority:
      'early-public-three-webgpu-common-prototype-original-call-through',
    instrumentationErrors: instrumentationErrors.map((error) => ({ ...error })),
    beforePublicSDKImport: true,
    descriptorsIntact: Object.keys(wrappers).every((name) =>
      same(Object.getOwnPropertyDescriptor(prototype, name), {
        ...descriptors[name],
        value: wrappers[name],
      })
    ),
    rows: [...renderers].map(facts),
  }
}
window.__labNativeOwnership = {
  snapshot,
  bind(renderer, join) {
    const row = entry(renderer)
    if (!row.joins.some((existing) => existing.bindingID === join.bindingID))
      row.joins.push({ ...join })
    return facts(renderer)
  },
  describe: facts,
  restore() {
    if (restored) return final
    const captured = snapshot()
    const releasedStrongRendererReferences = renderers.size
    renderers.clear()
    for (const name of Object.keys(wrappers))
      Object.defineProperty(prototype, name, descriptors[name])
    final = {
      snapshot: captured,
      exactNativeRenderRestored: same(
        Object.getOwnPropertyDescriptor(prototype, 'render'),
        descriptors.render
      ),
      exactNativeDisposeRestored: same(
        Object.getOwnPropertyDescriptor(prototype, 'dispose'),
        descriptors.dispose
      ),
      releasedStrongRendererReferences,
      remainingStrongRendererReferences: renderers.size,
    }
    entries = new WeakMap()
    canvases = new WeakMap()
    restored = true
    return final
  },
}
await import('./main.js')

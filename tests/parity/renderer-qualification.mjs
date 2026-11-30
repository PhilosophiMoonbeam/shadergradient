// Copy into the independently installed packed browser consumer. Importing this
// module performs no browser access. Run scenarios serially with its main fixture
// retired; every render here is explicit, with no application animation loop.
const scenarios = [
  'selection',
  'concurrent-identical-init',
  'mismatchedcanvas',
  'init-cancellation',
  'unsupported-webgl2',
  'native-init-rejection',
  'context-device-loss',
  'awaited-disposal',
  'shared-texture-retirement',
]
const timeoutMs = 30000
let running = false

function deferred() {
  let resolve
  const promise = new Promise((accept) => {
    resolve = accept
  })
  return { promise, resolve }
}

function describe(error, depth = 0) {
  if (error == null || typeof error !== 'object') return String(error)
  const result = {
    name: typeof error.name === 'string' ? error.name : undefined,
    code: error.code,
    message: typeof error.message === 'string' ? error.message : undefined,
  }
  if (depth < 3 && error.cause !== undefined && error.cause !== error)
    result.cause = describe(error.cause, depth + 1)
  if (error instanceof AggregateError)
    result.errors = [...error.errors].map((item) => describe(item, depth + 1))
  return result
}

function containsCause(error, cause) {
  const seen = new Set()
  while (error && typeof error === 'object' && !seen.has(error)) {
    if (error === cause) return true
    seen.add(error)
    error = error.cause
  }
  return false
}

function sameDescriptor(left, right) {
  if (!left || !right) return left === right
  return [
    'value',
    'get',
    'set',
    'writable',
    'enumerable',
    'configurable',
  ].every((key) => left[key] === right[key])
}

function replaceMethod(target, key, value) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key)
  Object.defineProperty(target, key, {
    configurable: descriptor?.configurable ?? true,
    enumerable: descriptor?.enumerable ?? false,
    writable:
      descriptor && 'writable' in descriptor ? descriptor.writable : true,
    value,
  })
  return () => {
    if (descriptor) Object.defineProperty(target, key, descriptor)
    else Reflect.deleteProperty(target, key)
    return sameDescriptor(
      Object.getOwnPropertyDescriptor(target, key),
      descriptor
    )
  }
}

/**
 * Scenarios are listed above. Returns serializable observations, or throws an
 * assertion error whose message and .evidence contain the failed observations.
 * A capability-unavailable result is deliberately NOT a passing qualification.
 */
export async function runRendererQualification({
  preference = 'auto',
  scenario = 'selection',
} = {}) {
  if (preference !== 'auto' && preference !== 'webgl2')
    throw new Error('preference must be auto or webgl2')
  if (!scenarios.includes(scenario))
    throw new Error(
      'Unknown renderer qualification scenario: ' +
        scenario +
        '; choose ' +
        scenarios.join(', ')
    )
  if (typeof window === 'undefined' || typeof document === 'undefined')
    throw new Error(
      'runRendererQualification requires a browser; module import is SSR-safe'
    )
  if (running) throw new Error('Run renderer qualification scenarios serially')
  running = true

  const evidence = {
    scenario,
    preference,
    status: 'running',
    revision: undefined,
    cases: [],
    globalErrors: [],
    unhandledRejections: [],
    cleanupErrors: [],
    capability: undefined,
    prototypeRestored: false,
    hostRemoved: false,
    ownedCanvases: [],
  }
  const records = []
  const canvases = []
  const gates = []
  const timers = new Set()
  const nativeCases = new Map()
  const host = document.createElement('div')
  host.dataset.rendererQualification = scenario
  Object.assign(host.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '48px',
    height: '48px',
    pointerEvents: 'none',
    zIndex: '2147483647',
  })
  let restoreNativeDispose
  let caught
  let engine
  let three
  let tsl

  const assert = (condition, message) => {
    if (!condition) throw new Error(message)
  }
  const onError = (event) =>
    evidence.globalErrors.push(describe(event.error ?? event.message))
  const onUnhandled = (event) =>
    evidence.unhandledRejections.push(describe(event.reason))

  function bounded(promise, label) {
    let timer
    const expiry = new Promise((_, reject) => {
      timer = window.setTimeout(() => {
        timers.delete(timer)
        reject(new Error(label + ' did not settle within ' + timeoutMs + 'ms'))
      }, timeoutMs)
      timers.add(timer)
    })
    return Promise.race([promise, expiry]).finally(() => {
      window.clearTimeout(timer)
      timers.delete(timer)
    })
  }

  function pause(milliseconds = 0) {
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        timers.delete(timer)
        resolve()
      }, milliseconds)
      timers.add(timer)
    })
  }

  function watch(promise) {
    const observation = {
      settled: false,
      status: 'pending',
      value: undefined,
      reason: undefined,
    }
    observation.promise = Promise.resolve(promise).then(
      (value) =>
        Object.assign(observation, {
          settled: true,
          status: 'fulfilled',
          value,
        }),
      (reason) =>
        Object.assign(observation, {
          settled: true,
          status: 'rejected',
          reason,
        })
    )
    return observation
  }

  function canvasProbe(label, failureMode) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 48
    canvas.style.width = canvas.style.height = '48px'
    host.append(canvas)
    const keys = ['getContext', 'addEventListener', 'removeEventListener']
    const before = keys.map((key) =>
      Object.getOwnPropertyDescriptor(canvas, key)
    )
    const nativeGetContext = canvas.getContext
    const nativeAdd = canvas.addEventListener
    const nativeRemove = canvas.removeEventListener
    const active = []
    const ownListeners = new Set()
    const restores = []
    const result = {
      label,
      contextCalls: [],
      listenerAdds: 0,
      listenerRemoves: 0,
      engineListenersAtRetirement: undefined,
      descriptorsRestored: false,
      forcedListenerRemovals: 0,
      removed: false,
    }
    const fault =
      failureMode === 'throw'
        ? new DOMException(
            'Qualification native context acquisition failed',
            'OperationError'
          )
        : undefined
    const capture = (options) =>
      typeof options === 'boolean' ? options : options?.capture === true

    restores.push(
      replaceMethod(canvas, 'getContext', function (kind, ...args) {
        if (this !== canvas) return nativeGetContext.call(this, kind, ...args)
        const call = { kind, result: undefined, injected: false }
        result.contextCalls.push(call)
        try {
          if (kind === 'webgl2' && failureMode === 'null') {
            call.injected = true
            call.result = 'null'
            return null
          }
          if (kind === 'webgl2' && failureMode === 'throw') {
            call.injected = true
            throw fault
          }
          const value = nativeGetContext.call(this, kind, ...args)
          call.result = value === null ? 'null' : 'native-context'
          return value
        } catch (error) {
          call.result = 'throw'
          call.error = describe(error)
          throw error
        }
      })
    )
    restores.push(
      replaceMethod(
        canvas,
        'addEventListener',
        function (type, listener, options) {
          const value = nativeAdd.call(this, type, listener, options)
          if (
            this === canvas &&
            listener &&
            !active.some(
              (item) =>
                item.type === type &&
                item.listener === listener &&
                item.capture === capture(options)
            )
          ) {
            active.push({ type, listener, capture: capture(options) })
            result.listenerAdds++
          }
          return value
        }
      )
    )
    restores.push(
      replaceMethod(
        canvas,
        'removeEventListener',
        function (type, listener, options) {
          const value = nativeRemove.call(this, type, listener, options)
          if (this === canvas) {
            const index = active.findIndex(
              (item) =>
                item.type === type &&
                item.listener === listener &&
                item.capture === capture(options)
            )
            if (index !== -1) {
              active.splice(index, 1)
              result.listenerRemoves++
            }
          }
          return value
        }
      )
    )
    const installed = keys.map((key) =>
      Object.getOwnPropertyDescriptor(canvas, key)
    )
    const probe = {
      canvas,
      result,
      fault,
      restores,
      active,
      add(type, listener) {
        ownListeners.add(listener)
        canvas.addEventListener(type, listener)
        return () => canvas.removeEventListener(type, listener)
      },
      engineListeners() {
        return active
          .filter((item) => !ownListeners.has(item.listener))
          .map((item) => ({ type: item.type, capture: item.capture }))
      },
      cleanup() {
        result.engineListenersAtRetirement = probe.engineListeners()
        result.ownerDescriptorsRetired = keys.every((key, index) =>
          sameDescriptor(
            Object.getOwnPropertyDescriptor(canvas, key),
            installed[index]
          )
        )
        for (const item of active.splice(0)) {
          nativeRemove.call(canvas, item.type, item.listener, item.capture)
          if (!ownListeners.has(item.listener)) result.forcedListenerRemovals++
        }
        for (const restore of restores.reverse()) restore()
        result.descriptorsRestored = keys.every((key, index) =>
          sameDescriptor(
            Object.getOwnPropertyDescriptor(canvas, key),
            before[index]
          )
        )
        canvas.remove()
        result.removed = !canvas.isConnected
      },
    }
    canvases.push(probe)
    evidence.ownedCanvases.push(result)
    return probe
  }

  function backendFlags(renderer) {
    return {
      initialized: renderer.initialized === true,
      webgpu: renderer.backend.isWebGPUBackend === true,
      webgl2: renderer.backend.isWebGLBackend === true,
      actual: engine.getRendererBackend(renderer) ?? null,
    }
  }

  function observeBackend(record, backend) {
    if (record.backends.some((item) => item.backend === backend)) return
    const observation = {
      backend,
      evidence: {
        index: record.backends.length,
        webgpu: backend.isWebGPUBackend === true,
        webgl2: backend.isWebGLBackend === true,
        disposalStarted: 0,
        disposalFulfilled: 0,
        disposalRejected: [],
      },
    }
    record.backends.push(observation)
    assert(
      typeof backend.dispose === 'function',
      'Selected public backend has no dispose method'
    )
    const original = backend.dispose
    record.restores.push(
      replaceMethod(backend, 'dispose', async function (...args) {
        if (this !== backend) return original.apply(this, args)
        observation.evidence.disposalStarted++
        try {
          const value = await original.apply(this, args)
          observation.evidence.disposalFulfilled++
          return value
        } catch (error) {
          observation.evidence.disposalRejected.push(describe(error))
          throw error
        }
      })
    )
  }

  function makeCase(label, backend = preference, failureMode) {
    const probe = canvasProbe(label, failureMode)
    const item = {
      label,
      preference: backend,
      transitions: [],
      errors: [],
      canvas: probe.result,
      initializedBackend: undefined,
      initialization: undefined,
      render: {
        attempts: 0,
        succeeded: 0,
        failures: [],
        finalPixels: undefined,
      },
      underlyingCommonDispose: {
        started: 0,
        nativeFulfilled: 0,
        returned: 0,
        failures: [],
        states: [],
      },
      underlyingBackends: [],
      observations: {},
    }
    const record = {
      probe,
      item,
      renderer: undefined,
      owner: undefined,
      init: undefined,
      backends: [],
      restores: [],
      sceneCleanup: undefined,
      sceneCleaned: false,
      disposeHold: undefined,
      eventCleanups: [],
    }
    records.push(record)
    evidence.cases.push(item)
    nativeCases.set(probe.canvas, record)
    record.owner = engine.createRendererOwner({
      backend,
      onState(state) {
        item.transitions.push({
          status: state.status,
          generation: state.generation,
          backend: state.backend,
          error: state.error ? describe(state.error) : undefined,
          frozen: Object.isFrozen(state),
        })
      },
      onError(error) {
        item.errors.push(describe(error))
      },
    })
    assert(
      record.owner.state.status === 'deferred' &&
        record.owner.state.generation === 0,
      label + ': owner must start deferred/generation 0'
    )
    assert(
      record.owner.renderer === undefined && record.owner.backend === undefined,
      label + ': deferred owner published a renderer/backend'
    )
    assert(
      record.owner.completeFrame() === false,
      label + ': deferred owner accepted a frame'
    )
    return record
  }

  function initialize(record) {
    const { owner, probe, item } = record
    const promise = owner.initialize(probe.canvas)
    // Attach rejection handling before inspecting the synchronously published instance.
    const settlement = watch(promise)
    record.init = settlement
    record.initializationPromise = promise
    const renderer = (record.renderer = owner.renderer)
    assert(
      renderer && renderer.domElement === probe.canvas,
      item.label +
        ': initialize did not synchronously publish the actual owned instance'
    )
    assert(
      renderer.initialized === false &&
        engine.getRendererBackend(renderer) === undefined,
      item.label + ': uninitialized instance claimed an actual backend'
    )
    assert(
      owner.state.status === 'initializing' && owner.state.generation === 1,
      item.label + ': initial generation/state is incorrect'
    )
    observeBackend(record, renderer.backend)
    const nativeRender = renderer.render
    record.restores.push(
      replaceMethod(renderer, 'render', function (...args) {
        if (this !== renderer) return nativeRender.apply(this, args)
        item.render.attempts++
        try {
          const value = nativeRender.apply(this, args)
          item.render.succeeded++
          return value
        } catch (error) {
          item.render.failures.push(describe(error))
          throw error
        }
      })
    )
    // This reaction is registered before cleanup can resume after the shared init
    // settlement, so a genuinely selected fallback is observed before disposal.
    record.initObserved = settlement.promise.then((outcome) => {
      observeBackend(record, renderer.backend)
      item.initialization = {
        status: outcome.status,
        returnedRenderer:
          outcome.status === 'fulfilled' && outcome.value === renderer,
        returnedUndefined:
          outcome.status === 'fulfilled' && outcome.value === undefined,
        error:
          outcome.status === 'rejected' ? describe(outcome.reason) : undefined,
        backendAtSettlement: backendFlags(renderer),
        stateAtSettlement: owner.state.status,
      }
      return outcome
    })
    // Observer assertions must not themselves become an unhandled rejection.
    void record.initObserved.catch(() => {})
    return promise
  }

  async function initialized(record) {
    initialize(record)
    const outcome = await bounded(
      record.initObserved,
      record.item.label + ' initialization'
    )
    if (outcome.status === 'rejected') throw outcome.reason
    assert(
      outcome.value === record.renderer,
      record.item.label + ': successful initialization returned no renderer'
    )
    const flags = backendFlags(record.renderer)
    record.item.initializedBackend = flags
    assert(
      flags.initialized && flags.webgpu !== flags.webgl2,
      record.item.label + ': initialized native flags are absent or ambiguous'
    )
    assert(
      record.owner.backend === flags.actual &&
        record.owner.state.backend === flags.actual,
      record.item.label +
        ': owner backend does not match actual initialized backend'
    )
    if (record.item.preference === 'webgl2')
      assert(
        flags.actual === 'webgl2',
        record.item.label +
          ': forced WebGL2 selected a different actual backend'
      )
    assert(
      record.owner.state.status === 'initialized',
      record.item.label + ': initialization prematurely published ready'
    )
    assert(
      !record.item.transitions.some((state) => state.status === 'ready'),
      record.item.label + ': ready appeared without an explicit final render'
    )
    return record.renderer
  }

  function releaseScene(record) {
    if (record.sceneCleaned) return
    record.sceneCleaned = true
    record.sceneCleanup?.()
  }

  function finalRender(record) {
    const { renderer, owner, probe, item } = record
    const scene = new three.Scene()
    const camera = new three.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
    const geometry = new three.PlaneGeometry(1, 1)
    const material = new three.MeshBasicNodeMaterial()
    const mesh = new three.Mesh(geometry, material)
    record.sceneCleanup = () => {
      scene.remove(mesh)
      mesh.dispose()
      geometry.dispose()
      material.dispose()
      camera.dispose()
      scene.dispose()
    }
    material.colorNode = tsl.vec3(0.75, 0.25, 0.125)
    material.toneMapped = false
    camera.position.z = 2
    scene.background = new three.Color().setRGB(0, 0, 0)
    scene.add(mesh)
    owner.resize({
      width: 48,
      height: 48,
      dpr: 1,
      bufferWidth: 48,
      bufferHeight: 48,
    })
    assert(
      probe.canvas.width === 48 && probe.canvas.height === 48,
      'Owned canvas backing dimensions are incorrect'
    )
    assert(
      renderer.getAnimationLoop() === null,
      'Qualification must not install an application render loop'
    )
    const snapshot = canvasProbe(item.label + '-final-pixel-readback')
    const context = snapshot.canvas.getContext('2d', {
      willReadFrequently: true,
    })
    assert(
      context,
      'Browser could not create the owned final-pixel readback context'
    )
    const beforeCalls = renderer.info.render.calls
    // Read the actual final canvas synchronously before the browser can clear a
    // non-preserved drawing buffer. No render-target substitute or fake pixels.
    renderer.render(scene, camera)
    context.drawImage(probe.canvas, 0, 0)
    const pixels = context.getImageData(0, 0, 48, 48).data
    const pixel = (x, y) => [
      ...pixels.slice((y * 48 + x) * 4, (y * 48 + x) * 4 + 4),
    ]
    const center = pixel(24, 24)
    const corner = pixel(2, 2)
    let coloredPixels = 0
    for (let offset = 0; offset < pixels.length; offset += 4)
      if (
        pixels[offset] > 100 &&
        pixels[offset + 1] > 20 &&
        pixels[offset + 2] > 8
      )
        coloredPixels++
    item.render.finalPixels = {
      source: 'actual-final-canvas',
      width: probe.canvas.width,
      height: probe.canvas.height,
      center,
      corner,
      coloredPixels,
      nativeRenderCallsBefore: beforeCalls,
      nativeRenderCallsAfter: renderer.info.render.calls,
      nativeDrawCalls: renderer.info.render.drawCalls,
    }
    assert(
      renderer.info.render.calls > beforeCalls &&
        renderer.info.render.drawCalls > 0 &&
        item.render.attempts === 1,
      'The explicit selected render did not issue actual Three render/draw calls'
    )
    assert(
      center[0] > 100 &&
        center[1] > 20 &&
        center[2] > 8 &&
        center[0] > center[1] + 50 &&
        center[1] > center[2] + 10 &&
        center[3] >= 250,
      'Actual final canvas does not contain the rendered node-material plane: ' +
        JSON.stringify(center)
    )
    assert(
      corner[0] < 8 && corner[1] < 8 && corner[2] < 8 && corner[3] >= 250,
      'Actual final canvas does not distinguish the scene background from the plane'
    )
    assert(
      coloredPixels >= 400 && coloredPixels <= 800,
      'Actual final-canvas coverage does not match the minimal centered plane: ' +
        coloredPixels
    )
    assert(
      owner.state.status === 'initialized',
      'Render itself must not publish readiness'
    )
    assert(
      owner.completeFrame() === true && owner.state.status === 'ready',
      'completeFrame did not accept the successful selected final render'
    )
    const readySnapshot = owner.state
    const notifications = item.transitions.length
    assert(
      owner.completeFrame() === true &&
        owner.state === readySnapshot &&
        item.transitions.length === notifications,
      'Repeated completion of a ready frame churned the lifecycle snapshot/notifications'
    )
  }

  async function noAuthority(record, label) {
    const { owner, item } = record
    const attempts = item.render.attempts
    assert(
      owner.renderer === undefined && owner.completeFrame() === false,
      label + ': revoked owner still publishes/accepts frames'
    )
    const next = await bounded(
      owner.initialize(record.probe.canvas),
      label + ' stale initialization'
    )
    assert(
      next === undefined,
      label + ': stale initialization resurrected a renderer'
    )
    await pause(80)
    assert(
      item.render.attempts === attempts,
      label + ': native render ran after fault/retirement'
    )
    item.observations.noFramesAfterRevocation = {
      attemptsBefore: attempts,
      attemptsAfter: item.render.attempts,
    }
  }

  function noLateReady(record, boundary) {
    const after = record.item.transitions.slice(boundary)
    assert(
      !after.some(
        (state) => state.status === 'ready' || state.status === 'initialized'
      ),
      record.item.label + ': stale/late native work revived initialized/ready'
    )
  }

  function requestAdapterGate() {
    const gpu = navigator.gpu
    if (!gpu || typeof gpu.requestAdapter !== 'function')
      return {
        available: false,
        reason:
          'No native navigator.gpu.requestAdapter; immediate cancellation still observes real late common-backend settlement',
      }
    const original = gpu.requestAdapter
    const release = deferred()
    const nativeSettled = deferred()
    const item = {
      available: true,
      calls: 0,
      nativeOutcome: 'pending',
      forwarded: 0,
      released: false,
      descriptorRestored: false,
    }
    let restore
    try {
      restore = replaceMethod(gpu, 'requestAdapter', function (...args) {
        item.calls++
        let native
        try {
          native = original.apply(this, args)
        } catch (error) {
          native = Promise.reject(error)
        }
        // Invoke the real method immediately, and forward exactly its real
        // adapter/null/rejection after the scoped hold. Never invent capability.
        return Promise.resolve(native).then(
          async (adapter) => {
            item.nativeOutcome =
              adapter === null ? 'null-adapter' : 'native-adapter'
            nativeSettled.resolve()
            await release.promise
            item.forwarded++
            return adapter
          },
          async (error) => {
            item.nativeOutcome = 'native-rejection'
            item.nativeError = describe(error)
            nativeSettled.resolve()
            await release.promise
            item.forwarded++
            throw error
          }
        )
      })
    } catch (error) {
      return {
        available: false,
        reason: 'Native requestAdapter descriptor cannot be scoped',
        error: describe(error),
      }
    }
    const gate = {
      item,
      available: true,
      nativeSettled: nativeSettled.promise,
      release() {
        item.released = true
        release.resolve()
      },
      restore() {
        item.descriptorRestored = restore()
      },
    }
    gates.push(gate)
    return gate
  }

  async function cancellation() {
    const gate =
      preference === 'auto'
        ? requestAdapterGate()
        : {
            available: false,
            reason:
              'Forced WebGL2 uses its real asynchronous common-renderer settlement, not requestAdapter',
          }
    evidence.adapterDelay = gate.item ?? gate
    const record = makeCase('immediate-cancellation')
    initialize(record)
    const boundary = record.item.transitions.length
    const initGeneration = record.owner.state.generation
    // No await before these calls: cancellation revokes the actual pending init.
    const first = record.owner.dispose()
    const second = record.renderer.dispose()
    const retirement = watch(first)
    assert(
      first === second && first === record.owner.dispose(),
      'Cancellation disposal routes did not share one promise'
    )
    assert(
      record.owner.state.status === 'retiring' &&
        record.owner.state.generation > initGeneration,
      'Immediate cancellation did not synchronously revoke its generation'
    )
    assert(
      !record.init.settled && !retirement.settled,
      'Cancellation did not occur during real pending initialization'
    )
    if (gate.available) {
      try {
        await bounded(
          gate.nativeSettled,
          'actual native requestAdapter settlement'
        )
        assert(
          gate.item.calls === 1 && gate.item.forwarded === 0,
          'Native adapter hold did not retain the real single request result'
        )
        assert(
          !record.init.settled &&
            !retirement.settled &&
            !record.renderer.initialized,
          'Owner retirement resolved before its held actual native initialization'
        )
        record.item.observations.awaitedPendingNativeInitialization = true
      } finally {
        gate.release()
      }
    }
    const outcome = await bounded(
      record.initObserved,
      'late cancelled initialization'
    )
    await bounded(retirement.promise, 'cancelled owner retirement')
    assert(
      outcome.status === 'fulfilled' && outcome.value === undefined,
      'Cancelled native initialization rejected or returned a late renderer'
    )
    assert(
      retirement.status === 'fulfilled' &&
        record.owner.state.status === 'disposed',
      'Cancellation did not finish awaited retirement'
    )
    assert(
      record.renderer.initialized === true,
      'Cancellation did not exercise actual late successful native backend settlement'
    )
    record.item.observations.actualLateNativeSettlement = backendFlags(
      record.renderer
    )
    noLateReady(record, boundary)
    await noAuthority(record, 'cancelled generation')
  }

  async function negative(failureMode) {
    // Negative acquisition is intentionally forced WebGL2 even when the caller
    // asks auto: a genuine selected fallback failure must not depend on adapters.
    const record = makeCase(
      'native-acquisition-' + failureMode,
      'webgl2',
      failureMode
    )
    initialize(record)
    const outcome = await bounded(
      record.initObserved,
      'native acquisition failure'
    )
    assert(
      outcome.status === 'rejected',
      'Native acquisition failure resolved instead of rejecting initialization'
    )
    const state = record.owner.state
    const injected = record.probe.result.contextCalls.filter(
      (call) => call.injected
    )
    assert(
      injected.length === 1 && injected[0].kind === 'webgl2',
      'Fault did not reach one actual owned native backend acquisition'
    )
    assert(
      record.item.render.attempts === 0 && !record.renderer.initialized,
      'Failed native acquisition initialized or rendered'
    )
    assert(
      record.item.errors.length === 1,
      'Native failure must report exactly one owned typed error'
    )
    if (failureMode === 'null') {
      assert(
        state.status === 'unsupported' &&
          state.error.code === 'unsupported-webgl',
        'Actual null WebGL2 acquisition was not explicitly unsupported-webgl'
      )
    } else {
      const preserved = containsCause(outcome.reason, record.probe.fault)
      record.item.observations.nativeRejectedCausePreserved = preserved
      record.item.observations.classification = {
        actualStatus: state.status,
        actualCode: state.error?.code,
        rejectionIsStateError: outcome.reason === state.error,
        rejectedCauseIsInjectedNativeFailure: preserved,
        observedNullAcquisition: injected.some(
          (call) => call.result === 'null'
        ),
        observedThrownAcquisition: injected.some(
          (call) => call.result === 'throw'
        ),
        cause: describe(outcome.reason),
      }
      assert(
        preserved,
        'Native acquisition rejection lost the actual thrown native failure identity'
      )
      assert(
        outcome.reason === state.error,
        'Native rejection does not preserve the authoritative typed state error'
      )
      assert(
        state.status === 'error' && state.error.code === 'renderer',
        'Thrown native acquisition is an initialization error, not evidence of unavailable WebGL2'
      )
    }
    assert(
      state.generation > 1,
      'Native acquisition fault failed to revoke the initialization generation'
    )
    assert(
      !record.item.transitions.some(
        (item) => item.status === 'initialized' || item.status === 'ready'
      ),
      'Native failed initialization published initialized/ready'
    )
    await noAuthority(record, 'failed native initialization')
  }

  async function loss() {
    const record = makeCase('actual-native-loss')
    await initialized(record)
    finalRender(record)
    const { renderer, owner, item } = record
    const beforeGeneration = owner.state.generation
    const boundary = item.transitions.length
    const lost = deferred()
    // Observe the public owner callback snapshots, not a synthetic owner event.
    let nativeLoss
    if (engine.getRendererBackend(renderer) === 'webgpu') {
      const device = renderer.backend.device
      if (
        !device ||
        typeof device.destroy !== 'function' ||
        !device.lost ||
        typeof device.lost.then !== 'function'
      ) {
        evidence.status = 'capability-unavailable'
        evidence.capability = {
          path: 'native-device-loss',
          reason:
            'Initialized backend does not expose native GPUDevice.destroy/lost',
        }
        return
      }
      nativeLoss = watch(device.lost)
      device.destroy()
      const result = await bounded(
        nativeLoss.promise,
        'native GPUDevice.lost after destroy'
      )
      assert(
        result.status === 'fulfilled',
        'Native GPUDevice.lost rejected after actual destroy'
      )
      item.observations.deviceLoss = {
        mechanism: 'native-GPUDevice.destroy',
        reason: result.value.reason,
        message: result.value.message,
      }
      assert(
        result.value.reason === 'destroyed',
        'Actual destroyed GPUDevice did not report destroyed loss'
      )
    } else {
      const gl = renderer.getContext()
      const extension = gl.getExtension('WEBGL_lose_context')
      if (
        !extension ||
        typeof extension.loseContext !== 'function' ||
        typeof extension.restoreContext !== 'function'
      ) {
        evidence.status = 'capability-unavailable'
        evidence.capability = {
          path: 'native-context-loss',
          reason:
            'Actual WebGL2 context has no WEBGL_lose_context loss/restoration capability',
        }
        return
      }
      const restored = deferred()
      let lossEvent
      let restoreRequested = false
      const removeLost = record.probe.add('webglcontextlost', (event) => {
        lossEvent = event
        lost.resolve(event)
      })
      const removeRestored = record.probe.add('webglcontextrestored', (event) =>
        restored.resolve(event)
      )
      record.eventCleanups.push(removeLost, removeRestored)
      // Even an assertion failure between loss and restoration must release the
      // native lost-context state before this owned canvas is removed.
      record.restoreContext = async () => {
        if (!lossEvent || restoreRequested) return
        restoreRequested = true
        extension.restoreContext()
        const event = await bounded(
          restored.promise,
          'actual WebGL context restoration during cleanup'
        )
        item.observations.contextRestoration = {
          trusted: event.isTrusted,
          type: event.type,
        }
      }
      extension.loseContext()
      const event = await bounded(
        lost.promise,
        'actual WebGL context-loss event'
      )
      assert(
        event.isTrusted && event.defaultPrevented,
        'Loss did not produce a real prevented native WebGL event'
      )
      assert(gl.isContextLost(), 'Native WebGL context is not actually lost')
      item.observations.contextLoss = {
        mechanism: 'native-WEBGL_lose_context',
        trusted: event.isTrusted,
        type: event.type,
        defaultPrevented: event.defaultPrevented,
      }
      assert(
        owner.state.status === 'lost',
        'Real WebGL context loss did not revoke ready state'
      )
      assert(
        record.probe
          .engineListeners()
          .some((listener) => listener.type === 'webglcontextrestored'),
        'Lost owner did not retain its real restoration listener'
      )
      await noAuthority(record, 'lost WebGL generation')
      releaseScene(record)
      await record.restoreContext()
      await bounded(
        owner.dispose(),
        'owner retirement after actual WebGL restoration'
      )
      assert(
        item.transitions.some((state) => state.status === 'lost'),
        'Real loss transition disappeared'
      )
    }
    // Device-lost promise reactions and the owner observer share the native
    // promise; allow the already-queued owner observer to run before inspecting.
    await pause()
    const lossState = item.transitions.find(
      (state, index) => index >= boundary && state.status === 'lost'
    )
    assert(
      lossState &&
        lossState.generation > beforeGeneration &&
        lossState.error.code === 'context-lost',
      'Actual native loss did not publish lost/context-lost with a revoked generation'
    )
    assert(
      item.errors.length === 1,
      'One actual native loss must report exactly one owned error'
    )
    noLateReady(record, boundary)
    await noAuthority(record, 'native lost/retired generation')
  }

  async function awaitedDisposal(route) {
    const record = makeCase('awaited-disposal-' + route)
    await initialized(record)
    finalRender(record)
    releaseScene(record)
    const hold = {
      entered: deferred(),
      nativeSettled: deferred(),
      release: deferred(),
    }
    record.disposeHold = hold
    const boundary = record.item.transitions.length
    const generation = record.owner.state.generation
    const firstPromise =
      route === 'owner' ? record.owner.dispose() : record.renderer.dispose()
    const first = watch(firstPromise)
    const otherPromise =
      route === 'owner' ? record.renderer.dispose() : record.owner.dispose()
    const other = watch(otherPromise)
    assert(
      firstPromise === otherPromise &&
        record.owner.dispose() === firstPromise &&
        record.renderer.dispose() === firstPromise,
      route +
        ': framework-style and owner disposal did not converge on one shared promise'
    )
    assert(
      record.owner.state.status === 'retiring' &&
        record.owner.state.generation > generation,
      route + ': retirement did not synchronously revoke ready generation'
    )
    try {
      await bounded(
        hold.entered.promise,
        route + ' underlying common disposal entry'
      )
      await bounded(
        hold.nativeSettled.promise,
        route + ' actual underlying common disposal'
      )
      assert(
        record.item.underlyingCommonDispose.started === 1 &&
          record.item.underlyingCommonDispose.nativeFulfilled === 1,
        route + ': real underlying disposal did not run exactly once'
      )
      assert(
        !first.settled &&
          !other.settled &&
          record.owner.state.status === 'retiring',
        route +
          ': disposal promise/state completed before the held real underlying result'
      )
      assert(
        record.owner.completeFrame() === false &&
          record.owner.renderer === undefined,
        route + ': retiring owner retained frame/publication authority'
      )
      record.item.observations.awaitedUnderlyingDisposal = true
    } finally {
      hold.release.resolve()
    }
    await bounded(
      Promise.all([first.promise, other.promise]),
      route + ' shared disposal completion'
    )
    assert(
      first.status === 'fulfilled' &&
        other.status === 'fulfilled' &&
        record.owner.state.status === 'disposed',
      route + ': shared disposal failed to finish terminal disposed state'
    )
    assert(
      record.owner.dispose() === firstPromise &&
        record.renderer.dispose() === firstPromise,
      route + ': terminal disposal ceased to be idempotent'
    )
    noLateReady(record, boundary)
    await noAuthority(record, route + ' disposed generation')
  }

  async function sharedTextureRetirement() {
    const a = makeCase('retiring renderer')
    const b = makeCase('live SDK peer')
    const retiring = await initialized(a)
    const peer = await initialized(b)
    const borrowed = new three.WebGPURenderer({
      canvas: canvasProbe('independent renderer').canvas,
      forceWebGL: preference === 'webgl2',
    })
    const texture = new three.DataTexture(
      new Uint8Array([241, 90, 38, 255]),
      1,
      1
    )
    texture.needsUpdate = true
    const geometry = new three.PlaneGeometry(1, 1)
    const material = new three.MeshPhysicalNodeMaterial({ map: texture })
    const target = new three.RenderTarget(24, 24)
    const scene = new three.Scene()
    const mesh = new three.Mesh(geometry, material)
    const camera = new three.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
    camera.position.z = 2
    scene.add(mesh, new three.AmbientLight(0xffffff, Math.PI))
    const snapshot = canvasProbe('shared texture pixel readback').canvas
    snapshot.width = snapshot.height = 24
    const context = snapshot.getContext('2d')
    assert(context, 'Shared texture requires a real canvas readback')

    let lookup
    const addListener = three.Texture.prototype.addEventListener
    const restoreTexture = replaceMethod(
      three.Texture.prototype,
      'addEventListener',
      function (type, listener) {
        if (type === 'dispose' && this.isDataTexture && this.name === 'DFG_LUT')
          lookup = this
        return addListener.call(this, type, listener)
      }
    )
    // A shared texture also receives non-renderer callbacks. Join each
    // callback to its actual r186 manager before asserting peer survival.
    const localListener = (renderer, resource) =>
      renderer._textures.data.get(resource)?.onDispose
    const read = (renderer) => {
      renderer.render(scene, camera)
      context.drawImage(renderer.domElement, 0, 0)
      return [...context.getImageData(12, 12, 1, 1).data]
    }
    let sharedDisposals = 0
    const disposed = () => sharedDisposals++
    texture.addEventListener('dispose', disposed)
    try {
      await bounded(borrowed.init(), 'Independent renderer initialization')
      const renderers = [retiring, peer, borrowed]
      for (const renderer of renderers) {
        assert(
          engine.getRendererBackend(renderer) === a.owner.backend,
          'Shared resources must be tested on the same actual backend'
        )
        renderer.setDrawingBufferSize(24, 24, 1)
      }
      const before = renderers.map(read)
      assert(lookup, 'The physical material did not bind the actual DFG texture')
      const shared = [texture, lookup]
      const callbacks = (renderer) =>
        shared.map((resource) => localListener(renderer, resource))
      const bindings = renderers.map(callbacks)
      const stillAttached = (listeners) =>
        shared.map((resource, index) =>
          resource.hasEventListener('dispose', listeners[index])
        )
      a.item.observations.textureAdmission = {
        pixels: before,
        listeners: bindings.map(stillAttached),
      }
      assert(
        bindings.every((row) =>
          row.every((listener) => typeof listener === 'function')
        ) &&
          bindings.map(stillAttached).every((row) => row.every(Boolean)) &&
          before.every((pixel) => pixel[0] > 20 && pixel[3] === 255),
        'Expected three independently bound physical draws'
      )
      retiring.setRenderTarget(target)
      retiring.render(scene, camera)
      const originalTargetBinding = localListener(retiring, target)
      assert(
        originalTargetBinding &&
          target.hasEventListener('dispose', originalTargetBinding),
        'Target was not bound'
      )
      target.setSize(12, 12)
      assert(
        !target.hasEventListener('dispose', originalTargetBinding),
        'Resize retained the old target binding'
      )
      retiring.render(scene, camera)
      retiring.setRenderTarget(null)
      const resized = localListener(retiring, target)
      assert(
        resized &&
          resized !== originalTargetBinding &&
          target.hasEventListener('dispose', resized),
        'Resized target did not acquire a new binding'
      )

      await bounded(a.owner.dispose(), 'Retire one SDK renderer with shared textures')
      const after = [read(peer), read(borrowed)]
      const stillBound = [peer, borrowed].every((renderer, index) =>
        callbacks(renderer).every(
          (callback, key) => callback === bindings[index + 1][key]
        )
      )
      const observation = {
        before,
        after,
        activeCallbacks: bindings.map(stillAttached),
        targetReleased: !target.hasEventListener('dispose', resized),
        peersDidNotRebind: stillBound,
        sharedDisposals,
      }
      a.item.observations.sharedTextures = observation
      assert(
        !observation.activeCallbacks[0].some(Boolean) &&
          observation.targetReleased,
        'A live shared texture or render target retained its retired renderer binding'
      )
      assert(
        observation.activeCallbacks.slice(1).every((row) => row.every(Boolean)) &&
          stillBound &&
          sharedDisposals === 0 &&
          JSON.stringify(after) === JSON.stringify(before.slice(1)),
        'Retiring one owner invalidated another renderer’s shared bindings or output'
      )
    } finally {
      restoreTexture()
      texture.removeEventListener('dispose', disposed)
      try {
        await bounded(borrowed.dispose(), 'Independent renderer cleanup')
      } finally {
        target.dispose()
        mesh.dispose()
        texture.dispose()
        material.dispose()
        geometry.dispose()
        scene.dispose()
        camera.dispose()
      }
    }
  }

  try {
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onUnhandled)
    document.body.append(host)
    ;[engine, three, tsl] = await Promise.all([
      import('@shadergradient/three'),
      import('three/webgpu'),
      import('three/tsl'),
    ])
    evidence.revision = three.REVISION
    assert(
      three.REVISION === '186',
      'Packed consumer must resolve the pinned Three revision 186'
    )
    const prototype = three.WebGPURenderer.prototype
    const nativeDispose = prototype.dispose
    assert(
      typeof nativeDispose === 'function',
      'Public common renderer has no native disposal method'
    )
    restoreNativeDispose = replaceMethod(
      prototype,
      'dispose',
      async function (...args) {
        const record = nativeCases.get(this.domElement)
        if (!record) return nativeDispose.apply(this, args)
        const observation = record.item.underlyingCommonDispose
        observation.started++
        observation.states.push(record.owner.state.status)
        record.disposeHold?.entered.resolve()
        try {
          const value = await nativeDispose.apply(this, args)
          observation.nativeFulfilled++
          record.disposeHold?.nativeSettled.resolve()
          if (record.disposeHold) await record.disposeHold.release.promise
          observation.returned++
          return value
        } catch (error) {
          observation.failures.push(describe(error))
          record.disposeHold?.nativeSettled.resolve()
          throw error
        }
      }
    )

    if (scenario === 'selection' || scenario === 'concurrent-identical-init') {
      const record = makeCase(scenario)
      if (scenario === 'concurrent-identical-init') {
        const first = initialize(record)
        const second = record.owner.initialize(record.probe.canvas)
        record.item.observations.identicalConcurrentPromise = first === second
        assert(
          first === second,
          'Concurrent identical-canvas initialization did not return the same in-flight promise'
        )
        const outcome = await bounded(
          record.initObserved,
          'concurrent identical initialization'
        )
        if (outcome.status === 'rejected') throw outcome.reason
        assert(
          outcome.value === record.renderer &&
            record.owner.state.status === 'initialized',
          'Concurrent identical initialization did not produce one actual initialized renderer'
        )
        const flags = (record.item.initializedBackend = backendFlags(
          record.renderer
        ))
        assert(
          flags.initialized &&
            flags.webgpu !== flags.webgl2 &&
            flags.actual === record.owner.backend,
          'Concurrent initialization published an unrecognized actual backend'
        )
        if (preference === 'webgl2')
          assert(
            flags.actual === 'webgl2',
            'Forced concurrent init did not use actual WebGL2'
          )
        assert(
          !record.item.transitions.some((state) => state.status === 'ready'),
          'Concurrent init published premature ready'
        )
        const third = record.owner.initialize(record.probe.canvas)
        assert(
          third === first,
          'Initialized identical-canvas call did not retain the shared initialization promise'
        )
      } else await initialized(record)
      finalRender(record)
      await pause(80)
      assert(
        record.item.render.attempts === 1,
        'Initialization/render installed an independent scene-render loop'
      )
    } else if (scenario === 'mismatchedcanvas') {
      const record = makeCase('mismatchedcanvas')
      const other = canvasProbe('mismatched-unused-canvas')
      const first = initialize(record)
      assert(
        record.owner.initialize(record.probe.canvas) === first,
        'Identical concurrent init did not share its promise'
      )
      const mismatch = watch(record.owner.initialize(other.canvas))
      const boundary = record.item.transitions.length
      assert(
        record.owner.state.status === 'error' &&
          record.owner.state.generation > 1,
        'Mismatched canvas did not synchronously revoke the pending generation'
      )
      const rejection = await bounded(
        mismatch.promise,
        'mismatched canvas rejection'
      )
      const original = await bounded(
        record.initObserved,
        'original init after canvas mismatch'
      )
      assert(
        rejection.status === 'rejected' && rejection.reason.code === 'renderer',
        'Mismatched canvas did not reject a typed renderer error'
      )
      assert(
        original.status === 'rejected' && original.reason === rejection.reason,
        'Late original initialization did not preserve the authoritative mismatch rejection'
      )
      assert(
        other.result.contextCalls.length === 0 &&
          other.engineListeners().length === 0,
        'Mismatched canvas acquired native context/listener ownership'
      )
      assert(
        record.item.errors.length === 1 && record.item.render.attempts === 0,
        'Mismatched owner reported duplicate errors or rendered'
      )
      noLateReady(record, boundary)
      await noAuthority(record, 'mismatched-canvas generation')
    } else if (scenario === 'init-cancellation') await cancellation()
    else if (scenario === 'unsupported-webgl2') await negative('null')
    else if (scenario === 'native-init-rejection') await negative('throw')
    else if (scenario === 'context-device-loss') await loss()
    else if (scenario === 'awaited-disposal') {
      await awaitedDisposal('owner')
      await awaitedDisposal('framework')
    } else if (scenario === 'shared-texture-retirement')
      await sharedTextureRetirement()
  } catch (error) {
    caught = error
  } finally {
    // Release every hold BEFORE awaiting retirement, including failed assertions.
    for (const gate of gates) gate.release()
    for (const record of records) record.disposeHold?.release.resolve()
    for (const record of records) {
      const cleanup = async (label, action) => {
        try {
          await bounded(Promise.resolve().then(action), label)
        } catch (error) {
          evidence.cleanupErrors.push({ label, error: describe(error) })
        }
      }
      await cleanup(record.item.label + ' scene cleanup', () =>
        releaseScene(record)
      )
      await cleanup(record.item.label + ' native restoration', () =>
        record.restoreContext?.()
      )
      await cleanup(record.item.label + ' owner retirement', () =>
        record.owner.dispose()
      )
      if (record.initObserved)
        await cleanup(
          record.item.label + ' initialization observation',
          () => record.initObserved
        )
      for (const remove of record.eventCleanups) {
        try {
          remove()
        } catch (error) {
          evidence.cleanupErrors.push({
            label: 'native event listener removal',
            error: describe(error),
          })
        }
      }
      record.item.finalState = { ...record.owner.state }
      record.item.finalRendererPublished = record.owner.renderer !== undefined
      record.item.finalCompletionAccepted = record.owner.completeFrame()
      record.item.underlyingBackends = record.backends.map(
        (item) => item.evidence
      )
      record.item.observations.renderAttemptsAtRetirement =
        record.item.render.attempts
      for (const restore of record.restores.reverse()) {
        try {
          assert(restore(), 'Instance method descriptor restoration failed')
        } catch (error) {
          evidence.cleanupErrors.push({
            label: 'instance descriptor restoration',
            error: describe(error),
          })
        }
      }
    }
    for (const gate of gates) {
      try {
        gate.restore()
      } catch (error) {
        evidence.cleanupErrors.push({
          label: 'native requestAdapter descriptor restoration',
          error: describe(error),
        })
      }
    }
    for (const probe of canvases) {
      try {
        probe.cleanup()
      } catch (error) {
        evidence.cleanupErrors.push({
          label: probe.result.label + ' canvas cleanup',
          error: describe(error),
        })
      }
    }
    try {
      if (restoreNativeDispose)
        evidence.prototypeRestored = restoreNativeDispose()
      else evidence.prototypeRestored = true
    } catch (error) {
      evidence.cleanupErrors.push({
        label: 'native disposal prototype restoration',
        error: describe(error),
      })
    }
    host.remove()
    evidence.hostRemoved = !host.isConnected
    // Observe queued native loss/disposal rejections after real retirement. This
    // is a bounded quiet interval, not an independent rendering scheduler.
    await pause(80)
    for (const record of records) {
      record.item.observations.nativeCallsAfterRetirement =
        record.renderer?.info.render.calls ?? null
      record.item.observations.renderAttemptsAtReturn =
        record.item.render.attempts
    }
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onUnhandled)
    for (const timer of timers) window.clearTimeout(timer)
    timers.clear()
    running = false
  }

  try {
    assert(
      evidence.cleanupErrors.length === 0,
      'Owned cleanup failed: ' + JSON.stringify(evidence.cleanupErrors)
    )
    assert(
      evidence.globalErrors.length === 0 &&
        evidence.unhandledRejections.length === 0,
      'Qualification emitted browser errors/unhandled rejections'
    )
    assert(
      evidence.prototypeRestored && evidence.hostRemoved,
      'Scoped renderer prototype or owned host was not restored/removed'
    )
    for (const gate of gates)
      assert(
        gate.item.descriptorRestored,
        'Native requestAdapter descriptor was not restored'
      )
    for (const probe of canvases) {
      assert(
        probe.result.ownerDescriptorsRetired &&
          probe.result.descriptorsRestored &&
          probe.result.removed,
        probe.result.label +
          ': owner/probe canvas descriptors or DOM were not retired'
      )
      assert(
        probe.result.engineListenersAtRetirement?.length === 0 &&
          probe.result.forcedListenerRemovals === 0,
        probe.result.label +
          ': underlying owner/backend leaked canvas listeners before emergency cleanup'
      )
    }
    for (const record of records) {
      const { item } = record
      assert(
        item.finalState.status === 'disposed' &&
          !item.finalRendererPublished &&
          !item.finalCompletionAccepted,
        item.label + ': final owner retained lifecycle/frame authority'
      )
      const faultExpected =
        [
          'mismatchedcanvas',
          'unsupported-webgl2',
          'native-init-rejection',
        ].includes(scenario) ||
        (scenario === 'context-device-loss' &&
          evidence.status !== 'capability-unavailable')
      assert(
        item.errors.length === (faultExpected ? 1 : 0),
        item.label +
          ': unexpected or duplicate owned error notifications: ' +
          JSON.stringify(item.errors)
      )
      if (!faultExpected)
        assert(
          !item.transitions.some((state) =>
            ['lost', 'error', 'unsupported'].includes(state.status)
          ),
          item.label +
            ': positive/cancelled scenario entered an unexpected fault state'
        )
      assert(
        item.transitions.every((state) => state.frozen),
        item.label + ': owner published mutable state snapshots'
      )
      assert(
        item.transitions.every(
          (state, index) =>
            index === 0 ||
            state.generation >= item.transitions[index - 1].generation
        ),
        item.label + ': generation went backwards'
      )
      assert(
        item.underlyingCommonDispose.failures.length === 0 &&
          item.underlyingBackends.every(
            (backend) => backend.disposalRejected.length === 0
          ),
        item.label + ': actual native disposal rejected'
      )
      if (record.renderer?.initialized) {
        assert(
          item.underlyingCommonDispose.started === 1 &&
            item.underlyingCommonDispose.nativeFulfilled === 1 &&
            item.underlyingCommonDispose.returned === 1,
          item.label +
            ': actual initialized common renderer was not disposed exactly once'
        )
        assert(
          item.underlyingBackends.every(
            (backend) =>
              backend.disposalStarted === 1 && backend.disposalFulfilled === 1
          ),
          item.label +
            ': actual selected/abandoned backend was not disposed exactly once'
        )
        assert(
          item.observations.nativeCallsAfterRetirement === 0,
          item.label +
            ': native render calls appeared after underlying disposal reset'
        )
      } else if (
        scenario === 'unsupported-webgl2' ||
        scenario === 'native-init-rejection'
      ) {
        assert(
          item.underlyingCommonDispose.started === 0 &&
            item.underlyingBackends.every(
              (backend) => backend.disposalStarted === 0
            ),
          item.label +
            ': failed pre-acquisition backend was disposed as if it owned native context resources'
        )
        item.observations.nativeCleanupNotAcquired = true
      }
      assert(
        item.observations.renderAttemptsAtReturn ===
          item.observations.renderAttemptsAtRetirement,
        item.label + ': explicit render observations changed after retirement'
      )
    }
  } catch (error) {
    if (!caught) caught = error
    else evidence.cleanupAssertion = describe(error)
  }
  if (caught) {
    evidence.status = 'failed'
    evidence.failure = describe(caught)
    const error = new Error(
      'Renderer qualification failed: ' + JSON.stringify(evidence)
    )
    error.cause = caught
    error.evidence = evidence
    throw error
  }
  if (evidence.status === 'running') evidence.status = 'passed'
  return evidence
}

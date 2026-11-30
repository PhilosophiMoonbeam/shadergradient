import type { GradientRenderer, RendererState } from '@shadergradient/three'
import { WebGPURenderer } from 'three/webgpu'
import { isCommonRenderer } from './renderer-observation'

interface DisposalCounters {
  rendererDisposals: number | null
  rendererDisposalSettlements: number | null
  rendererDisposalErrors: number | null
}

// Function-owned metadata survives module replacement without a shared registry.
const forwarderMetadataKey = Symbol.for(
  'shadergradient.example-sveltekit-dev.renderer-disposal-forwarder.v1'
)
interface ForwarderMetadata {
  readonly kind: 'kit-renderer-disposal-forwarder-v1'
  readonly predecessorDescriptor: PropertyDescriptor | undefined
  active: boolean
}
interface RootObservation {
  finished: boolean
  calls: number
  settled(): void
  failed(): void
}
interface CanvasCoverage {
  awaitingAttribution: boolean
  closed: boolean
  root: RootObservation | undefined
}
interface Coverage {
  calls: number
  settlements: number
  errors: number
  pendingRoots: number
  pendingCalls: number
  attributed: boolean
  pendingAttributions: number
  unknown: boolean
  stopRequested: boolean
}
interface HookRestoration {
  readonly prototype: typeof WebGPURenderer.prototype
  readonly metadata: ForwarderMetadata
  installedDescriptor: PropertyDescriptor | undefined
}

function ownedMetadata(value: unknown): ForwarderMetadata | undefined {
  if (typeof value !== 'function') return undefined
  const metadata: unknown = Object.getOwnPropertyDescriptor(
    value,
    forwarderMetadataKey
  )?.value
  if (
    typeof metadata !== 'object' ||
    metadata === null ||
    !('kind' in metadata) ||
    metadata.kind !== 'kit-renderer-disposal-forwarder-v1' ||
    !('active' in metadata) ||
    typeof metadata.active !== 'boolean' ||
    !('predecessorDescriptor' in metadata)
  )
    return undefined
  return metadata as ForwarderMetadata
}

function publishCounters(counters: DisposalCounters, coverage: Coverage) {
  const known =
    coverage.attributed &&
    coverage.pendingAttributions === 0 &&
    !coverage.unknown
  counters.rendererDisposals = known ? coverage.calls : null
  counters.rendererDisposalSettlements = known ? coverage.settlements : null
  counters.rendererDisposalErrors = known ? coverage.errors : null
}

function reconcileStoppedHook(coverage: Coverage, hook: HookRestoration) {
  if (
    !coverage.stopRequested ||
    coverage.pendingRoots !== 0 ||
    coverage.pendingCalls !== 0
  )
    return
  // A stopped layer stays restorable until all attributed underlying retirements settle.
  hook.metadata.active = false
  const installed = hook.installedDescriptor
  const current = Object.getOwnPropertyDescriptor(hook.prototype, 'dispose')
  if (
    !installed ||
    !current ||
    !('value' in current) ||
    current.value !== installed.value ||
    current.configurable !== installed.configurable ||
    current.enumerable !== installed.enumerable ||
    current.writable !== installed.writable
  )
    return
  let restore = hook.metadata.predecessorDescriptor
  while (restore && 'value' in restore) {
    const predecessor = ownedMetadata(restore.value)
    if (!predecessor || predecessor.active) break
    restore = predecessor.predecessorDescriptor
  }
  // Only known retired layers are unwrapped. Unknown host descriptors stay opaque.
  if (restore) Object.defineProperty(hook.prototype, 'dispose', restore)
  else Reflect.deleteProperty(hook.prototype, 'dispose')
}

// These callbacks are created outside any renderer invocation. They retain only
// numeric/boolean records and cold function/descriptor metadata, never a renderer.
function createRootObservation(
  counters: DisposalCounters,
  coverage: Coverage,
  hook: HookRestoration
): RootObservation {
  function finish(failed: boolean) {
    coverage.settlements++
    coverage.pendingCalls--
    if (failed) coverage.errors++
    if (!root.finished) {
      root.finished = true
      coverage.pendingRoots--
    }
    publishCounters(counters, coverage)
    reconcileStoppedHook(coverage, hook)
  }
  const root: RootObservation = {
    finished: false,
    calls: 0,
    settled: () => finish(false),
    failed: () => finish(true),
  }
  return root
}

function createForwarder(
  original: WebGPURenderer['dispose'],
  roots: WeakMap<WebGPURenderer, RootObservation>,
  counters: DisposalCounters,
  coverage: Coverage,
  hook: HookRestoration
): WebGPURenderer['dispose'] {
  return function (this: WebGPURenderer) {
    const root = roots.get(this)
    if (!root) return Reflect.apply(original, this, arguments)
    root.calls++
    coverage.calls++
    coverage.pendingCalls++
    publishCounters(counters, coverage)
    let retirement: Promise<void>
    try {
      retirement = Reflect.apply(original, this, arguments)
    } catch (error) {
      root.failed()
      throw error
    }
    // Preserve the original promise and rejection while observing actual settlement.
    void retirement.then(root.settled, root.failed)
    return retirement
  }
}

/** Install before child Canvas construction; SSR and ordinary production never mutate a prototype. */
export function observeOwnedRendererDisposals(counters: DisposalCounters) {
  if (
    typeof window === 'undefined' ||
    !(import.meta.env.DEV || import.meta.env.VITE_GRADIENT_FIXTURE === '1')
  )
    return undefined

  const prototype = WebGPURenderer.prototype
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'dispose')
  const metadata: ForwarderMetadata = {
    kind: 'kit-renderer-disposal-forwarder-v1',
    predecessorDescriptor: descriptor,
    active: true,
  }
  const coverage: Coverage = {
    calls: 0,
    settlements: 0,
    errors: 0,
    pendingRoots: 0,
    pendingCalls: 0,
    attributed: false,
    pendingAttributions: 0,
    unknown: false,
    stopRequested: false,
  }
  const hook: HookRestoration = {
    prototype,
    metadata,
    installedDescriptor: undefined,
  }
  const roots = new WeakMap<WebGPURenderer, RootObservation>()
  // Keys are plain component-lifetime tokens; values contain no component or renderer refs.
  const canvases = new WeakMap<object, CanvasCoverage>()
  const forwarder = createForwarder(
    prototype.dispose,
    roots,
    counters,
    coverage,
    hook
  )
  hook.installedDescriptor = {
    configurable: descriptor?.configurable ?? true,
    enumerable: descriptor?.enumerable ?? false,
    writable:
      descriptor && 'writable' in descriptor ? descriptor.writable : true,
    value: forwarder,
  }
  try {
    Object.defineProperty(forwarder, forwarderMetadataKey, { value: metadata })
    Object.defineProperty(prototype, 'dispose', hook.installedDescriptor)
  } catch {
    // No hook or no attributed public root means unknown, not an observed zero.
    return undefined
  }
  publishCounters(counters, coverage)
  return {
    begin(token: object) {
      if (coverage.stopRequested) return
      canvases.set(token, {
        awaitingAttribution: false,
        closed: false,
        root: undefined,
      })
    },
    track(renderer: GradientRenderer, token: object) {
      const canvas = canvases.get(token)
      if (
        coverage.stopRequested ||
        !canvas ||
        canvas.closed ||
        !isCommonRenderer(renderer)
      )
        return
      let root = roots.get(renderer)
      if (!root) {
        root = createRootObservation(counters, coverage, hook)
        roots.set(renderer, root)
        coverage.pendingRoots++
      }
      canvas.root = root
      coverage.attributed = true
      if (canvas.awaitingAttribution) {
        canvas.awaitingAttribution = false
        coverage.pendingAttributions--
      }
      // Unknown initialization/cancellation coverage is sticky across later mounts.
      publishCounters(counters, coverage)
    },
    rendererState(state: RendererState, token: object) {
      const canvas = canvases.get(token)
      if (!canvas) return
      const status = state.status
      if (
        !coverage.stopRequested &&
        !canvas.closed &&
        status === 'initializing'
      ) {
        if (!canvas.awaitingAttribution) coverage.pendingAttributions++
        canvas.awaitingAttribution = true
        canvas.root = undefined
      } else if (
        canvas.awaitingAttribution &&
        (status === 'deferred' ||
          status === 'retiring' ||
          status === 'disposed' ||
          status === 'error' ||
          status === 'unsupported' ||
          status === 'lost')
      ) {
        coverage.unknown = true
        canvas.awaitingAttribution = false
        if (!coverage.stopRequested) coverage.pendingAttributions--
      }
      const root = canvas.root
      if (status === 'disposed' && root && !root.finished && root.calls === 0) {
        // A terminal callback can only retire this token's root, never a successor's.
        root.finished = true
        coverage.pendingRoots--
        coverage.unknown = true
      }
      publishCounters(counters, coverage)
      reconcileStoppedHook(coverage, hook)
    },
    end(token: object) {
      const canvas = canvases.get(token)
      if (!canvas || canvas.closed) return
      canvas.closed = true
      if (canvas.awaitingAttribution) {
        canvas.awaitingAttribution = false
        coverage.unknown = true
        if (!coverage.stopRequested) coverage.pendingAttributions--
      }
      publishCounters(counters, coverage)
      reconcileStoppedHook(coverage, hook)
    },
    stop() {
      if (coverage.stopRequested) return
      coverage.stopRequested = true
      if (coverage.pendingAttributions > 0) coverage.unknown = true
      coverage.pendingAttributions = 0
      publishCounters(counters, coverage)
      // OwnedRenderer calls super.dispose dynamically after asynchronous retirement.
      // Keep this public layer installed/restorable until its weak roots settle.
      reconcileStoppedHook(coverage, hook)
    },
  }
}

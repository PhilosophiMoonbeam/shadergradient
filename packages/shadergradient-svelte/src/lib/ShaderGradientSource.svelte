<script lang="ts">
import { onMount, untrack } from 'svelte'
import Canvas from './Canvas.svelte'
import CanvasScene from './CanvasScene.svelte'
import ShaderGradient from './ShaderGradient.svelte'
import type {
  BackendPreference,
  CanvasLifecycleContext,
  CompletedFrame,
  Dispose,
  EnvironmentState,
  GradientError,
  GradientSourceHandle,
  ProducerToken,
  RendererState,
  ShaderGradientSourceProps,
  SourceDemand,
  SourceState,
} from './types.js'

let {
  source,
  gradient,
  canvas,
  width = 1024,
  height = 1024,
  pixelDensity = 1,
  maxDimension = 2048,
  children,
  fallback,
  onError,
  style,
  ...attributes
}: ShaderGradientSourceProps = $props()

// Spread-prop invalidation is broader than producer identity. A referentially
// equal derived handle must not tear down the reservation on size/DPR edits.
const sourceHandle = $derived(source)

const cssWidth = $derived(
  Number.isFinite(width) && width > 0 ? Math.max(1, Math.round(width)) : 1024
)
const cssHeight = $derived(
  Number.isFinite(height) && height > 0 ? Math.max(1, Math.round(height)) : 1024
)
const requestedDensity = $derived(
  Number.isFinite(pixelDensity) && pixelDensity > 0
    ? Math.min(2, Math.max(0.25, pixelDensity))
    : 1
)
const edgeLimit = $derived(
  Number.isFinite(maxDimension) && maxDimension > 0
    ? Math.min(4096, Math.max(1, Math.round(maxDimension)))
    : 2048
)
const density = $derived(
  Math.min(requestedDensity, edgeLimit / cssWidth, edgeLimit / cssHeight)
)
const backend = $derived(canvas?.backend ?? 'auto')
const preserve = $derived(canvas?.preserveDrawingBuffer ?? false)
const power = $derived(canvas?.powerPreference ?? 'default')
const portableTransmission = $derived(canvas?.portableTransmission ?? false)

// Async Canvas retirement may outlive the prop graph. Keep these ordinary
// slots live while mounted and retain only the last valid callbacks afterward.
const listeners = untrack(() => ({
  canvasError: canvas?.onError,
  rendererState: canvas?.onRendererState,
  gradientError: gradient?.onError,
  elapsedTime: gradient?.onElapsedTimeUpdate,
  onError,
}))

interface CanvasOwnership {
  readonly order: number
  live: boolean
  state?: RendererState
  retiringState?: RendererState
  canvasError: typeof listeners.canvasError
  onError: typeof listeners.onError
}

let nextCanvas = 0
let selectedCanvas: CanvasOwnership | undefined
let retiredCanvas: CanvasOwnership | undefined
const pendingCanvases = new Set<CanvasOwnership>()
const retirementFailures = new Map<GradientError, typeof listeners.onError>()
const deliveredErrors = new Set<GradientError>()
let lastRendererState: RendererState | undefined
let lastRendererListener: typeof listeners.rendererState

function notifyRendererState() {
  const owned = selectedCanvas?.live ? selectedCanvas : retiredCanvas
  const active =
    owned?.live &&
    owned.state?.status !== 'retiring' &&
    owned.state?.status !== 'disposed'
  const state =
    !active && retirementFailures.size > 0
      ? retiredCanvas?.retiringState
      : owned?.state
  if (!owned || !state) return
  if (!owned.live && state.status !== 'retiring' && state.status !== 'disposed')
    return
  if (
    state.status === 'disposed' &&
    (pendingCanvases.size > 0 || retirementFailures.size > 0)
  )
    return
  const listener = listeners.rendererState
  if (lastRendererState === state && lastRendererListener === listener) return
  lastRendererState = state
  lastRendererListener = listener
  try {
    listener?.(state)
  } catch (cause) {
    queueMicrotask(() => {
      throw cause
    })
  }
}

function notifySourceError(
  error: GradientError,
  callback: typeof listeners.onError
) {
  if (deliveredErrors.has(error)) return
  deliveredErrors.add(error)
  try {
    callback?.(error)
  } catch (cause) {
    queueMicrotask(() => {
      throw cause
    })
  }
}

function flushRetirementErrors() {
  const selected = selectedCanvas
  if (
    pendingCanvases.size > 0 ||
    (selected?.live &&
      selected.state?.status !== 'retiring' &&
      selected.state?.status !== 'disposed')
  )
    return
  // Use the cached genuine current retiring snapshot before final failure;
  // neither Source absence nor a per-Canvas diagnostic proves completion.
  notifyRendererState()
  for (const [error, callback] of retirementFailures) {
    const current = selectedCanvas
    if (
      pendingCanvases.size > 0 ||
      (current?.live &&
        current.state?.status !== 'retiring' &&
        current.state?.status !== 'disposed')
    )
      return
    notifySourceError(error, callback)
  }
}

function observeRendererState(owned: CanvasOwnership, state: RendererState) {
  const terminal = state.status === 'retiring' || state.status === 'disposed'
  owned.state = state
  if (state.status === 'disposed') pendingCanvases.delete(owned)
  else pendingCanvases.add(owned)
  if (state.status === 'retiring') owned.retiringState = state
  if (terminal && (!retiredCanvas || owned.order > retiredCanvas.order))
    retiredCanvas = owned
  // Every nested Canvas reports its own genuine retirement, even after Core
  // authority ends. Only the selected live owner is a public current snapshot.
  notifyRendererState()
  flushRetirementErrors()
}

interface ProducerCanvas {
  readonly backend: BackendPreference
  readonly preserve: boolean
  readonly power: WebGLPowerPreference
  readonly portableTransmission: boolean
  readonly width: number
  readonly height: number
  readonly density: number
  capture(lifecycle: CanvasLifecycleContext): void
  gradientError(error: GradientError): void
  elapsedTimeUpdate(elapsedTime: number): void
  canvasError(error: GradientError): void
  rendererStateChanged(state: RendererState): void
  sceneError(cause: unknown): never
}

interface ProducerBinding {
  readonly handle: GradientSourceHandle
  readonly state: SourceState
  readonly demand: SourceDemand
  readonly scene: ProducerCanvas | undefined
  configure(
    backend: BackendPreference,
    preserve: boolean,
    power: WebGLPowerPreference,
    portableTransmission: boolean,
    width: number,
    height: number,
    density: number
  ): void
  invalidate(): void
  dispose(): void
}

let mounted = $state(false)
let binding = $state.raw<ProducerBinding>()
const elapsedTimeHandler = $derived(gradient?.onElapsedTimeUpdate)
const elapsedTimeCallback = $derived.by(() => {
  const callback = elapsedTimeHandler
  const scene = binding?.scene
  if (!callback || !scene) return undefined
  return (elapsedTime: number) => scene.elapsedTimeUpdate(elapsedTime)
})
// This ordinary reference is the synchronous cleanup owner, including failures
// before a child Canvas or a deferred mount cleanup has finished initializing.
let ownedBinding: ProducerBinding | undefined
let destroying = false

function createBinding(
  handle: GradientSourceHandle,
  initialBackend: BackendPreference,
  initialPreserve: boolean,
  initialPower: WebGLPowerPreference,
  initialPortableTransmission: boolean,
  initialWidth: number,
  initialHeight: number,
  initialDensity: number
): ProducerBinding {
  let live = true
  let token: ProducerToken | undefined
  let releaseState: Dispose | undefined
  let state = $state.raw<SourceState>(handle.state)
  let demand = $state.raw<SourceDemand>(handle.demand)
  let scene = $state.raw<ProducerCanvas>()
  let retireScene: Dispose | undefined
  let invalidateScene: Dispose | undefined
  let selectedBackend = initialBackend
  let selectedPreserve = initialPreserve
  let selectedPower = initialPower
  // Child Canvas teardown can outlive this component's derived prop graph.
  // Keep its live configuration in the reservation's own state instead.
  let selectedWidth = $state(initialWidth)
  let selectedHeight = $state(initialHeight)
  let selectedDensity = $state(initialDensity)
  let selectedPortableTransmission = $state(initialPortableTransmission)
  let reconciling = false
  let publishing = false

  function current(): boolean {
    return live && !destroying && source === handle
  }

  function authorized(expected = token): expected is ProducerToken {
    if (!expected || token !== expected || !current()) return false
    const snapshot = handle.state
    return (
      snapshot.generation === expected.generation &&
      snapshot.status !== 'absent' &&
      snapshot.status !== 'disposed'
    )
  }

  function rotate() {
    const previous = token
    token = undefined
    if (!previous) return
    let next: ProducerToken | undefined
    try {
      next = handle.resetProducer(previous)
    } catch (cause) {
      removeScene(false)
      throw cause
    }
    // Immediate listeners may detach/reset/rebind during this transition.
    if (
      next &&
      current() &&
      handle.state.generation === next.generation &&
      handle.state.status !== 'absent' &&
      handle.state.status !== 'disposed'
    )
      token = next
    else {
      if (next) handle.detachProducer(next)
      if (current() && handle.state.status !== 'disposed') removeScene(false)
      else owned.dispose()
    }
  }

  function removeScene(reset: boolean) {
    const retire = retireScene
    retireScene = undefined
    invalidateScene = undefined
    if (!destroying) scene = undefined
    // Revoke both subscriptions before the token changes or Canvas is removed.
    retire?.()
    if (reset && live) rotate()
    if (live) {
      notifyRendererState()
      flushRetirementErrors()
    }
  }

  function reconcile() {
    if (!authorized() || reconciling || publishing) return
    reconciling = true
    try {
      if (demand.visibleViews === 0 && demand.pendingFrames === 0) {
        if (scene) removeScene(true)
      }
      // Reset notifications can synchronously create fresh demand.
      if (
        authorized() &&
        !scene &&
        (demand.visibleViews > 0 || demand.pendingFrames > 0)
      ) {
        scene = createScene()
      }
    } finally {
      reconciling = false
    }
  }

  function createScene(): ProducerCanvas {
    const ownership: CanvasOwnership = {
      order: ++nextCanvas,
      live: true,
      canvasError: listeners.canvasError,
      onError: listeners.onError,
    }
    let active = true
    let context: CanvasLifecycleContext | undefined
    let renderer: CanvasLifecycleContext['renderer']
    let element: HTMLCanvasElement | undefined
    let releaseFrames: Dispose | undefined
    let releaseEnvironment: Dispose | undefined
    let environmentError: GradientError | undefined
    let rendererError: GradientError | undefined
    let environment: EnvironmentState | undefined
    let failureNotification:
      | {
          error: GradientError
          canvasError: typeof listeners.canvasError
          onError: typeof listeners.onError
        }
      | undefined

    function isCurrent(): boolean {
      return (
        active &&
        authorized() &&
        scene === owned &&
        (canvas?.backend ?? 'auto') === owned.backend &&
        (canvas?.preserveDrawingBuffer ?? false) === owned.preserve &&
        (canvas?.powerPreference ?? 'default') === owned.power
      )
    }

    function clearSubscriptions() {
      const frames = releaseFrames
      const environments = releaseEnvironment
      releaseFrames = undefined
      releaseEnvironment = undefined
      context = undefined
      frames?.()
      environments?.()
    }

    function setError(error: GradientError) {
      if (!isCurrent() || !token) return
      if (error.code === 'environment') {
        environmentError = error
      } else {
        // Keep the Canvas mounted for its actual context-restoration event,
        // but retire the failed generation before any old frame can publish.
        const firstFailure = rendererError === undefined
        rendererError = error
        clearSubscriptions()
        if (firstFailure) rotate()
      }
      if (token && isCurrent()) {
        handle.setProducerState(token, {
          status: 'error',
          error: rendererError ?? error,
        })
      }
    }

    function environmentChanged(next: EnvironmentState) {
      if (!isCurrent() || !token || rendererError) return
      if (
        environment?.status === next.status &&
        (next.status !== 'error' || environment.error === next.error)
      )
        return
      environment = next
      if (next.status === 'error') {
        environmentError = next.error
        handle.setProducerState(token, { status: 'error', error: next.error })
        return
      }
      // Only a real environment transition clears an environment failure.
      // A color edit must not turn a failed HDR into a ready ambient frame.
      environmentError = undefined
      handle.setProducerState(token, { status: 'loading' })
      if (isCurrent()) context?.invalidate()
    }

    const owned: ProducerCanvas = {
      backend: selectedBackend,
      preserve: selectedPreserve,
      power: selectedPower,
      get portableTransmission() {
        return selectedPortableTransmission
      },
      get width() {
        return selectedWidth
      },
      get height() {
        return selectedHeight
      },
      get density() {
        return selectedDensity
      },
      capture(lifecycle) {
        if (!isCurrent() || !token) return
        const nextRenderer = lifecycle.renderer
        const nextElement = lifecycle.canvas
        if (!nextRenderer || !nextElement) return
        if (renderer === nextRenderer && element === nextElement) return
        // A failed renderer is not healed by HDR or a repeated bridge callback.
        if (rendererError && renderer === undefined) return
        clearSubscriptions()
        if (renderer && !rendererError) rotate()
        if (!isCurrent() || !token) return
        renderer = nextRenderer
        element = nextElement
        context = lifecycle
        rendererError = undefined
        environmentError = undefined
        environment = undefined
        const generationToken = token
        handle.setProducerState(generationToken, { status: 'loading' })
        if (!isCurrent() || token !== generationToken) return
        const unsubscribeEnvironment = lifecycle.subscribeEnvironment(
          (next) => {
            if (token === generationToken) environmentChanged(next)
          }
        )
        if (!isCurrent() || token !== generationToken) {
          unsubscribeEnvironment()
          return
        }
        releaseEnvironment = unsubscribeEnvironment
        releaseFrames = lifecycle.subscribeAfterRender(
          (frame: CompletedFrame) => {
            if (
              !isCurrent() ||
              token !== generationToken ||
              rendererError ||
              environmentError ||
              lifecycle.canvas !== frame.canvas ||
              nextRenderer.getRenderTarget() !== null ||
              (lifecycle.binding?.kind === 'common' &&
                lifecycle.binding.renderer.getOutputRenderTarget() !== null) ||
              lifecycle.renderer !== nextRenderer ||
              (lifecycle.environmentState.status !== 'disabled' &&
                lifecycle.environmentState.status !== 'ready') ||
              lifecycle.size.width !== selectedWidth ||
              lifecycle.size.height !== selectedHeight ||
              nextRenderer.getPixelRatio() !== selectedDensity ||
              frame.width !==
                Math.max(1, Math.floor(selectedWidth * selectedDensity)) ||
              frame.height !==
                Math.max(1, Math.floor(selectedHeight * selectedDensity))
            )
              return
            // The selected default output is borrowed synchronously after
            // scene/grain. Zero-demand retirement waits for Core to finish
            // every still-authorized copy and pending-request fulfillment.
            publishing = true
            try {
              handle.publishFrame(generationToken, frame)
            } finally {
              publishing = false
              reconcile()
            }
          }
        )
        lifecycle.invalidate()
      },
      elapsedTimeUpdate(elapsedTime) {
        // Core authority can end synchronously before child cleanup runs.
        if (isCurrent()) listeners.elapsedTime?.(elapsedTime)
      },
      gradientError(error) {
        if (!isCurrent()) return
        const callbacks = {
          gradientError: listeners.gradientError,
          onError: listeners.onError,
        }
        setError(error)
        try {
          callbacks.gradientError?.(error)
        } catch (cause) {
          queueMicrotask(() => {
            throw cause
          })
        } finally {
          notifySourceError(error, callbacks.onError)
        }
      },
      canvasError(error) {
        const diagnostic =
          failureNotification?.error === error ? failureNotification : undefined
        if (diagnostic) failureNotification = undefined
        const callbacks = diagnostic ?? {
          canvasError: ownership.canvasError,
          onError: ownership.onError,
        }
        const retirementFailure =
          !diagnostic && ownership.state?.status === 'retiring'
        const currentError = !retirementFailure && isCurrent()
        if (retirementFailure) {
          retirementFailures.set(error, callbacks.onError)
          pendingCanvases.delete(ownership)
        } else if (currentError) setError(error)
        try {
          callbacks.canvasError?.(error)
        } catch (cause) {
          queueMicrotask(() => {
            throw cause
          })
        } finally {
          if (currentError || diagnostic)
            notifySourceError(error, callbacks.onError)
          else if (retirementFailure) flushRetirementErrors()
        }
      },
      rendererStateChanged(state) {
        if (isCurrent()) {
          ownership.canvasError = listeners.canvasError
          ownership.onError = listeners.onError
        }
        if (
          state.status === 'error' ||
          state.status === 'unsupported' ||
          state.status === 'lost'
        ) {
          failureNotification = {
            error: state.error,
            canvasError: ownership.canvasError,
            onError: ownership.onError,
          }
        }
        observeRendererState(ownership, state)
      },
      sceneError(cause) {
        if (isCurrent()) {
          setError({
            code: 'renderer',
            message:
              cause instanceof Error
                ? cause.message
                : 'The source scene could not complete initialization or an update.',
            cause,
          })
        }
        // Retire publication before the outer Canvas boundary destroys
        // Threlte's renderer and delivers its typed error callback.
        throw cause
      },
    }
    invalidateScene = () => {
      if (!isCurrent() || rendererError) return
      context?.invalidate()
    }
    retireScene = () => {
      if (!active) return
      ownership.live = false
      active = false
      clearSubscriptions()
      renderer = undefined
      element = undefined
      environment = undefined
      environmentError = undefined
      rendererError = undefined
    }
    selectedCanvas = ownership
    return owned
  }

  const owned: ProducerBinding = {
    handle,
    get state() {
      return state
    },
    get demand() {
      return demand
    },
    get scene() {
      return scene
    },
    configure(
      nextBackend,
      nextPreserve,
      nextPower,
      nextPortableTransmission,
      nextWidth,
      nextHeight,
      nextDensity
    ) {
      if (!current()) return
      const recreate =
        selectedBackend !== nextBackend ||
        selectedPreserve !== nextPreserve ||
        selectedPower !== nextPower
      const dirty =
        selectedPortableTransmission !== nextPortableTransmission ||
        selectedWidth !== nextWidth ||
        selectedHeight !== nextHeight ||
        selectedDensity !== nextDensity
      selectedBackend = nextBackend
      selectedPreserve = nextPreserve
      selectedPower = nextPower
      selectedPortableTransmission = nextPortableTransmission
      selectedWidth = nextWidth
      selectedHeight = nextHeight
      selectedDensity = nextDensity
      if (recreate && scene) removeScene(true)
      reconcile()
      if (dirty) invalidateScene?.()
    },
    invalidate() {
      if (authorized()) invalidateScene?.()
    },
    dispose() {
      if (!live) return
      live = false
      releaseState?.()
      releaseState = undefined
      removeScene(false)
      const previous = token
      token = undefined
      // Caller owns terminal handle disposal. Clear its producer before the
      // keyed child Canvas can release its renderer and borrowed backbuffer.
      if (previous) handle.detachProducer(previous)
      notifyRendererState()
      flushRetirementErrors()
    },
  }

  try {
    token = handle.attachProducer({
      onDemandChange(next) {
        if (!current()) return
        demand = next
        reconcile()
      },
      invalidate() {
        if (!current()) return
        reconcile()
        invalidateScene?.()
      },
    })
    const unsubscribe = handle.subscribe((next) => {
      if (!live) return
      state = next
      if (next.status === 'disposed') owned.dispose()
      else if (token && next.generation !== token.generation) {
        // A foreign reset/detach has already revoked this token. Retire only
        // our Canvas; keep observing fallback state without touching its owner.
        token = undefined
        removeScene(false)
      }
    })
    if (live) releaseState = unsubscribe
    else unsubscribe()
    if (!current() || handle.state.status === 'disposed') owned.dispose()
    else if (!authorized()) {
      token = undefined
      removeScene(false)
    }
    reconcile()
    return owned
  } catch (cause) {
    owned.dispose()
    // A rejected claim has no token: never mutate or detach its incumbent.
    const error = cause as Partial<GradientError> | null
    if (
      error?.code === 'duplicate-producer' ||
      error?.code === 'source-disposed'
    ) {
      notifySourceError(
        {
          code: error.code,
          message:
            error.message ?? 'The gradient source producer could not attach.',
          cause,
        },
        listeners.onError
      )
    }
    throw cause
  }
}

$effect.pre(() => () => {
  // The subtree is already being destroyed. Retire external leases, but do not
  // dirty its keyed scene/prop graph and make child cleanup read dead deriveds.
  destroying = true
  ownedBinding?.dispose()
  ownedBinding = undefined
})

$effect.pre(() => {
  listeners.canvasError = canvas?.onError
  listeners.rendererState = canvas?.onRendererState
  listeners.gradientError = gradient?.onError
  listeners.elapsedTime = elapsedTimeHandler
  listeners.onError = onError
  const handle = source
  untrack(() => {
    // Retired scenes retain their own callbacks, never successor props.
    if (binding?.handle === handle && selectedCanvas?.live) {
      selectedCanvas.canvasError = listeners.canvasError
      selectedCanvas.onError = listeners.onError
    }
  })
  untrack(notifyRendererState)
})

onMount(() => {
  mounted = true
})

$effect.pre(() => {
  const handle = sourceHandle
  if (!mounted) return
  const owned = untrack(() =>
    createBinding(
      handle,
      backend,
      preserve,
      power,
      portableTransmission,
      cssWidth,
      cssHeight,
      density
    )
  )
  ownedBinding = owned
  binding = owned
  return () => {
    owned.dispose()
    if (ownedBinding === owned) ownedBinding = undefined
    if (!destroying) binding = undefined
  }
})

$effect.pre(() => {
  const owned = binding
  const nextBackend = backend
  const nextPreserve = preserve
  const nextPower = power
  const nextPortableTransmission = portableTransmission
  const nextWidth = cssWidth
  const nextHeight = cssHeight
  const nextDensity = density
  untrack(() =>
    owned?.configure(
      nextBackend,
      nextPreserve,
      nextPower,
      nextPortableTransmission,
      nextWidth,
      nextHeight,
      nextDensity
    )
  )
})

// ShaderGradient owns invalidation for render-affecting settings. Observing
// the whole gradient here would also draw for callback-only rebinding.
$effect(() => {
  const owned = binding
  children
  canvas?.fov
  canvas?.envBasePath
  canvas?.respectReducedMotion
  untrack(() => owned?.invalidate())
})

const sourceState = $derived(
  binding?.handle === source ? binding.state : source.state
)
</script>

<div
  {...attributes}
  aria-hidden="true"
  inert
  style={`${style ?? ''};display:block;box-sizing:content-box;padding:0;border:0;position:absolute;left:-100000px;top:0;width:${cssWidth}px;height:${cssHeight}px;overflow:hidden;opacity:0;pointer-events:none;`}
>
  {#if binding && binding.handle === source && binding.scene}
    {#key binding.scene}
      {@const scene = untrack(() => binding?.scene)}
      {#if scene}
        <Canvas
          {...canvas}
          backend={scene.backend}
          preserveDrawingBuffer={scene.preserve}
          powerPreference={scene.power}
          portableTransmission={scene.portableTransmission}
          pixelDensity={scene.density}
          active={binding.demand.visibleViews > 0}
          lazyLoad={false}
          pointerEvents="none"
          aria-hidden="true"
          style={`width:${scene.width}px;height:${scene.height}px;box-sizing:content-box;padding:0;border:0;pointer-events:none;`}
          onError={scene.canvasError}
          onRendererState={scene.rendererStateChanged}
        >
          <CanvasScene
            onReady={(lifecycle) => untrack(() => scene.capture(lifecycle))}
          >
            <svelte:boundary onerror={scene.sceneError}>
              <ShaderGradient
                {...gradient}
                mode="managed"
                onError={scene.gradientError}
                onElapsedTimeUpdate={elapsedTimeCallback}
              />
              {@render children?.()}
            </svelte:boundary>
          </CanvasScene>
        </Canvas>
      {/if}
    {/key}
  {/if}
  {#if sourceState.status !== 'ready' && fallback}
    {@render fallback(sourceState)}
  {/if}
</div>

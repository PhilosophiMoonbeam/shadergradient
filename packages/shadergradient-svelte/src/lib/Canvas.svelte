<script lang="ts">
import { onMount, tick, untrack } from 'svelte'
import { defaultEnvBasePath } from '@shadergradient/core'
import { createLifecycle, createRendererOwner } from '@shadergradient/three'
import type { RendererOwner, RendererState } from '@shadergradient/three'
import type { WebGPURenderer } from 'three/webgpu'
import SceneRoot from './SceneRoot.svelte'
import {
  createCanvasContext,
  provideCanvasContext,
  releaseCanvasRenderer,
} from './canvas-context.svelte.js'
import type {
  BackendPreference,
  CanvasFallbackState,
  CanvasSettings,
  GradientError,
  ShaderGradientCanvasProps,
} from './types.js'

let {
  children,
  fallback,
  backend = 'auto',
  pixelDensity = 1,
  portableTransmission = false,
  fov = 45,
  pointerEvents = 'none',
  envBasePath = defaultEnvBasePath,
  respectReducedMotion = true,
  active = true,
  lazyLoad = true,
  threshold = 0,
  rootMargin = '0px',
  preserveDrawingBuffer = false,
  powerPreference = 'default',
  onRendererState,
  onError,
  style,
  'aria-hidden': ariaHidden = true,
  ...attributes
}: ShaderGradientCanvasProps = $props()

let wrapper = $state.raw<HTMLDivElement>()
let mounted = $state(false)
let visible = $state(false)
let prefersReducedMotion = $state(false)
let restoreGeneration = $state(0)
let fallbackState = $state.raw<CanvasFallbackState>({ status: 'deferred' })
let ready = $state(false)
let generation = $state.raw<RendererGeneration>()
const deferredState = createLifecycle().state
let rendererState = $state.raw<RendererState>(deferredState)
let pendingRetirement: Promise<void> = Promise.resolve()
let currentGeneration: RendererGeneration | undefined
const retirementErrors = new Set<GradientError>()
const deliveredRetirementErrors = new Set<GradientError>()
let lastState: RendererState | undefined
let lastListener: typeof onRendererState
type CanvasListeners = Pick<
  ShaderGradientCanvasProps,
  'onRendererState' | 'onError'
>
// Keep callback access inside the component lifetime. The shared plain cache
// stays live while mounted and retains its last valid handlers after teardown.
const listeners: CanvasListeners = untrack(() => ({
  onRendererState,
  onError,
}))
const density = $derived(
  Number.isFinite(pixelDensity) && pixelDensity > 0 ? pixelDensity : 1
)
const fieldOfView = $derived(
  Number.isFinite(fov) && fov > 0 && fov < 180 ? fov : 45
)
const intersectionThreshold = $derived(
  Number.isFinite(threshold) && threshold >= 0 && threshold <= 1 ? threshold : 0
)
const creationBackend = $derived(backend)
const creationPreserve = $derived(preserveDrawingBuffer)
const creationPower = $derived(powerPreference)
const environmentBasePath = $derived(envBasePath)
const eligible = $derived(mounted && visible)
const settings: CanvasSettings = {
  get pixelDensity() {
    return density
  },
  get portableTransmission() {
    return portableTransmission
  },
  get fov() {
    return fieldOfView
  },
  get envBasePath() {
    return environmentBasePath
  },
  get respectReducedMotion() {
    return respectReducedMotion
  },
}

function notifyError(error: GradientError, callbacks = listeners) {
  try {
    callbacks.onError?.(error)
  } catch (cause) {
    queueMicrotask(() => {
      throw cause
    })
  }
}

function notifyState(state: RendererState, callbacks = listeners) {
  // This placeholder drives fallback/context state, but has no actual owner.
  if (state === deferredState) return
  const listener = callbacks.onRendererState
  if (lastState === state && lastListener === listener) return
  lastState = state
  lastListener = listener
  try {
    listener?.(state)
  } catch (cause) {
    queueMicrotask(() => {
      throw cause
    })
  }
}

function reportError(error: GradientError, callbacks = listeners) {
  if (
    error.code === 'unsupported-webgl' ||
    error.code === 'unsupported-renderer' ||
    error.code === 'renderer' ||
    error.code === 'context-lost'
  ) {
    ready = false
    fallbackState =
      error.code === 'unsupported-webgl' ||
      error.code === 'unsupported-renderer'
        ? { status: 'unsupported', error }
        : { status: 'error', error }
  }
  notifyError(error, callbacks)
}

const lifecycle = provideCanvasContext(
  createCanvasContext({
    settings: () => settings,
    reducedMotion: () => respectReducedMotion && prefersReducedMotion,
    active: () => active,
    onError: () => reportError,
    rendererOwner: () => generation?.owner,
    rendererState: () => rendererState,
  })
)

interface RendererGeneration {
  readonly owner: RendererOwner
  readonly canvas: HTMLCanvasElement | undefined
  readonly renderer: WebGPURenderer | undefined
  readonly state: RendererState
  bindCanvas(element: HTMLCanvasElement | null): void
  onBoundaryError(cause: unknown): void
  dispose(): Promise<void>
}

function createGeneration(
  preference: BackendPreference,
  preserve: boolean,
  power: WebGLPowerPreference,
  previousRetirement: Promise<void>
): RendererGeneration {
  let renderer = $state.raw<WebGPURenderer>()
  let state: RendererState = deferredState
  let retiringState: RendererState | undefined
  let session: RendererGeneration | undefined
  let revoked = false
  let started = false
  let lostWebGL = false
  let prerequisiteError: GradientError | undefined
  let element: HTMLCanvasElement | undefined
  let retirement: Promise<void> | undefined
  let initialization: Promise<void> | undefined
  let failureNotification:
    | { error: GradientError; onError: typeof onError }
    | undefined
  const owner = createRendererOwner({
    backend: preference,
    preserveDrawingBuffer: preserve,
    powerPreference: power,
    onState(next) {
      if (
        next.status === 'error' ||
        next.status === 'unsupported' ||
        next.status === 'lost'
      ) {
        // The paired diagnostic belongs to the handlers before state observers
        // can synchronously replace this generation or its callback props.
        failureNotification = { error: next.error, onError: listeners.onError }
      }
      state = next
      if (next.status === 'retiring') retiringState = next
      if (next.status === 'lost' && next.backend === 'webgl2') lostWebGL = true
      if (next.status === 'disposed') {
        if (revoked) return
        // This is a real owner acknowledgement, but it is not this Canvas's
        // final acknowledgement until every earlier owned generation settles.
        void previousRetirement.then(
          () => {
            if (
              revoked ||
              !session ||
              currentGeneration !== session ||
              state !== next
            )
              return
            if (!revoked) {
              rendererState = next
              ready = false
              renderer = undefined
            }
            notifyState(next)
          },
          () => {}
        )
      } else if (session && currentGeneration === session) {
        if (!revoked) {
          rendererState = next
          ready = next.status === 'ready'
          if (
            next.status === 'lost' ||
            next.status === 'error' ||
            next.status === 'unsupported' ||
            next.status === 'retiring'
          )
            renderer = undefined
        }
        notifyState(next)
      }
      if (prerequisiteError && next.status === 'initializing')
        owner.reportError(prerequisiteError)
    },
    onError(error) {
      if (failureNotification?.error === error) {
        const callbacks = failureNotification
        failureNotification = undefined
        if (!revoked && session && currentGeneration === session)
          reportError(error, callbacks)
        else notifyError(error, callbacks)
        return
      }
      const snapshot = owner.state
      if (
        snapshot.status === 'retiring' ||
        ((snapshot.status === 'error' ||
          snapshot.status === 'unsupported' ||
          snapshot.status === 'lost') &&
          snapshot.error !== error)
      ) {
        // Cleanup can fail after an earlier render/init error. Its original
        // failure is an aggregate retirement acknowledgement, not live state.
        retirementErrors.add(error)
        return
      }
      if (!revoked && session && currentGeneration === session)
        reportError(error)
    },
  })

  function restored() {
    // Only the actual fallback canvas restoration can recover a lost owner.
    // Keep this listener independent of Threlte's disposal of the lost scene.
    if (!revoked && lostWebGL && session && generation === session) {
      lostWebGL = false
      restoreGeneration += 1
    }
  }

  session = {
    owner,
    get canvas() {
      return element
    },
    get renderer() {
      return renderer
    },
    get state() {
      return state
    },
    bindCanvas(target) {
      if (!target || started || revoked || untrack(() => generation) !== session)
        return
      started = true
      element = target
      target.addEventListener('webglcontextrestored', restored)
      // Observe both initialization branches immediately; native children never
      // execute until the real owner has fulfilled for this exact canvas.
      initialization = previousRetirement
        .then(async () => {
          if (revoked) return
          const initialized = await owner.initialize(target)
          if (revoked || !session || generation !== session) return
          if (
            initialized &&
            owner.renderer === initialized &&
            initialized.initialized &&
            initialized.domElement === target &&
            owner.state.status === 'initialized'
          )
            renderer = initialized
        })
        .catch((cause: unknown) => {
          if (revoked || !session || generation !== session) return
          if (
            owner.state.status === 'error' ||
            owner.state.status === 'unsupported' ||
            owner.state.status === 'lost'
          )
            return
          // Revoke initialization from its synchronous state notification before
          // renderer construction when the preceding retirement itself failed.
          if (owner.state.status === 'deferred') {
            prerequisiteError = {
              code: 'renderer',
              message: 'The preceding Canvas renderer could not be retired.',
              cause,
            }
            void owner.initialize(target).catch(() => {})
          } else
            owner.reportError({
              code: 'renderer',
              message: 'Canvas renderer initialization could not complete.',
              cause,
            })
        })
    },
    onBoundaryError(cause) {
      if (revoked || !session || generation !== session) return
      owner.reportError({
        code: 'renderer',
        message:
          cause instanceof Error
            ? cause.message
            : 'The native Canvas scene could not be initialized.',
        cause,
      })
    },
    dispose() {
      if (retirement) return retirement
      let resolve!: () => void
      let reject!: (cause: unknown) => void
      retirement = new Promise<void>((accept, decline) => {
        resolve = accept
        reject = decline
      })
      // Publish the idempotent promise before synchronous owner callbacks.
      void retirement.catch(() => {})
      const previous = renderer ?? owner.renderer
      renderer = undefined
      revoked = true
      element?.removeEventListener('webglcontextrestored', restored)
      element = undefined
      if (previous) releaseCanvasRenderer(lifecycle, previous)
      // Pending initialization has no native subtree to dismantle. Revoke it
      // synchronously; the public owner awaits every late settlement itself.
      const nativeRetirement = previous?.initialized
        ? tick().then(() => owner.dispose())
        : owner.dispose()
      void Promise.allSettled([
        previousRetirement,
        nativeRetirement,
        initialization,
      ])
        .then((settlements) => {
          // A canceled generation may never initialize, but still retains its
          // predecessor. Wait for both branches and preserve the original error.
          let failure: PromiseRejectedResult | undefined
          for (const settled of settlements)
            if (settled.status === 'rejected') {
              failure ??= settled
              retirementErrors.add(settled.reason as GradientError)
            }
          if (failure) {
            if (session && currentGeneration === session) {
              if (retiringState) notifyState(retiringState)
              for (const error of retirementErrors) {
                if (currentGeneration !== session) break
                if (deliveredRetirementErrors.has(error)) continue
                deliveredRetirementErrors.add(error)
                notifyError(error)
              }
            }
            throw failure.reason
          }
          if (
            session &&
            currentGeneration === session &&
            state.status === 'disposed'
          )
            notifyState(state)
        })
        .then(resolve, reject)
      // Keep the original rejection as every successor's real prerequisite.
      return retirement
    },
  }
  return session
}

onMount(() => {
  mounted = true
})

$effect.pre(() => {
  listeners.onRendererState = onRendererState
  listeners.onError = onError
})

$effect(() => {
  onRendererState
  untrack(() => notifyState(lastState ?? rendererState))
})

$effect(() => {
  if (!respectReducedMotion) {
    prefersReducedMotion = false
    return
  }
  const media = window.matchMedia('(prefers-reduced-motion: reduce)')
  const update = () => {
    prefersReducedMotion = media.matches
  }
  update()
  media.addEventListener('change', update)
  return () => media.removeEventListener('change', update)
})

$effect(() => {
  if (!mounted || !wrapper) return
  if (!lazyLoad || typeof IntersectionObserver === 'undefined') {
    visible = true
    return
  }
  const target = wrapper
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.target === target) visible = entry.isIntersecting
    },
    { threshold: intersectionThreshold, rootMargin }
  )
  observer.observe(target)
  return () => observer.disconnect()
})

$effect(() => {
  const shouldMount = eligible
  const preference = creationBackend
  const preserve = creationPreserve
  const power = creationPower
  restoreGeneration
  ready = false
  if (!shouldMount) {
    generation = undefined
    rendererState = deferredState
    fallbackState = { status: 'deferred' }
    untrack(() => notifyState(deferredState))
    return
  }
  const owned = untrack(() =>
    createGeneration(preference, preserve, power, pendingRetirement)
  )
  fallbackState = { status: 'loading' }
  rendererState = untrack(() => owned.state)
  generation = owned
  currentGeneration = owned
  untrack(() => notifyState(owned.state))
  return () => {
    pendingRetirement = owned.dispose()
  }
})
</script>

<div
  bind:this={wrapper}
  {...attributes}
  aria-hidden={ariaHidden}
  style={`position:relative;pointer-events:${pointerEvents};${style ?? ''}`}
>
  {#if generation}
    {#key generation}
      <!-- A keyed branch can update during removal before its teardown runs. -->
      {@const owned = untrack(() => generation)}
      <canvas
        bind:this={() => owned?.canvas, (target) => owned?.bindCanvas(target)}
        class="shadergradient-canvas"
      ></canvas>
      {#if owned?.renderer && owned.canvas && wrapper}
        <svelte:boundary onerror={owned.onBoundaryError}>
          <SceneRoot
            canvas={owned.canvas}
            dom={wrapper}
            renderer={owned.renderer}
            {lifecycle}
          >
            {@render children?.()}
          </SceneRoot>
          {#snippet failed()}
            <!-- The owned Canvas fallback renders outside the native subtree. -->
          {/snippet}
        </svelte:boundary>
      {/if}
    {/key}
  {/if}
  {#if !ready && fallback}
    <div class="shadergradient-fallback">{@render fallback(fallbackState)}</div>
  {/if}
</div>

<style>
.shadergradient-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}
.shadergradient-fallback {
  position: absolute;
  inset: 0;
}
</style>

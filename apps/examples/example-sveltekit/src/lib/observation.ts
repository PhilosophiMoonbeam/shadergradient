/// <reference lib="es2024.promise" />
import type {
  CanvasLifecycleContext,
  RendererState,
} from '@shadergradient/three'
import { getRendererBackend } from '@shadergradient/three'
import type { GradientError } from '@shadergradient/core'
import { Mesh, type Scene } from 'three'

interface FinalFrame {
  generation: number
  sequence: number
  width: number
  height: number
  selectedPath: 'direct' | 'grain'
  completed: true
  environment: 'disabled' | 'ready'
  rawElapsed: null
  resolvedTime: number | null
}
export interface SurfaceScope {
  state(state: RendererState): void
  error(error: GradientError): void
  remove(): void
  attach(lifecycle: CanvasLifecycleContext): () => void
}

/** Per mounted application, never a Source registry or renderer owner. */
export function createObservation(changed: () => void) {
  let rendererState: RendererState = { status: 'deferred', generation: 0 }
  let binding: 'common' | null = null
  let backend: 'webgpu' | 'webgl2' | null = null
  let finalFrame: FinalFrame | null = null
  let current: SurfaceScope | undefined
  let frames = 0
  let calls: number | null = null
  let requested = false
  let settled = false
  let hadOwner = false
  let lateFrames = 0
  let lateReadyTransitions = 0
  let failure: GradientError | undefined
  let environmentError: GradientError | undefined
  const errors: GradientError[] = []
  const outstanding = new Set<SurfaceScope>()
  let retirement: Promise<void> | undefined
  let resolveRetirement: (() => void) | undefined
  let rejectRetirement: ((error: GradientError) => void) | undefined
  function finish() {
    if (!requested || outstanding.size) return
    settled = true
    if (failure) rejectRetirement?.(failure)
    else resolveRetirement?.()
    changed()
  }
  function remember(error: GradientError) {
    if (!errors.includes(error)) {
      errors.push(error)
      if (errors.length > 16) errors.shift()
    }
  }
  function surface(): SurfaceScope {
    let removed = false
    let owned = false
    let lastState: RendererState | undefined
    const scope: SurfaceScope = {
      state(state) {
        if (lastState === state) return
        lastState = state
        if (state.status === 'deferred') {
          if (!removed && !requested) {
            binding = null
            environmentError = undefined
          }
          owned = true
          hadOwner = true
          outstanding.add(scope)
          if (!removed && !requested) current = scope
        }
        if (state.status === 'disposed') outstanding.delete(scope)
        if (removed || requested) {
          if (state.status === 'ready') lateReadyTransitions += 1
        }
        if (current === scope) {
          rendererState = state
          backend = state.backend ?? null
          if (state.status !== 'ready') finalFrame = null
        }
        finish()
        changed()
      },
      error(error) {
        remember(error)
        // Native Canvas delivers these retained originals only after its whole
        // retirement chain settles; ordinary render/HDR errors are not receipts.
        if (lastState?.status === 'retiring') {
          failure ??= error
          outstanding.delete(scope)
        }
        finish()
        changed()
      },
      remove() {
        removed = true
        if (!owned) outstanding.delete(scope)
        if (current === scope) finalFrame = null
      },
      attach(lifecycle) {
        const selectedBinding = lifecycle.binding
        if (selectedBinding?.kind !== 'common') return () => {}
        const renderer = selectedBinding.renderer
        if (lifecycle.renderer !== renderer) return () => {}
        binding = 'common'
        backend = getRendererBackend(renderer) ?? null
        calls ??= 0
        let pendingOutput: {
          generation: number
          path: 'direct' | 'grain'
        } | null = null
        const restorers: (() => void)[] = []
        for (const key of ['render', 'renderAsync'] as const) {
          const original = renderer[key]
          const descriptor = Object.getOwnPropertyDescriptor(renderer, key)
          const wrapper = function (this: unknown, ...args: unknown[]) {
            calls = (calls ?? 0) + 1
            const output = renderer.getRenderTarget() === null
            const state = lifecycle.rendererState
            if (key === 'render' && output) pendingOutput = null
            const result: unknown = Reflect.apply(original, this, args)
            // A receipt may consume this actual synchronous default-output call
            // only once, while this same initialized renderer/generation is current.
            if (
              key === 'render' &&
              output &&
              !removed &&
              !requested &&
              current === scope &&
              lifecycle.renderer === renderer &&
              (state.status === 'initialized' || state.status === 'ready') &&
              lifecycle.rendererState.generation === state.generation
            )
              pendingOutput = {
                generation: state.generation,
                path:
                  args[0] === lifecycleScene(lifecycle) ? 'direct' : 'grain',
              }
            return result
          }
          Object.defineProperty(renderer, key, {
            configurable: true,
            writable: true,
            enumerable: descriptor?.enumerable ?? false,
            value: wrapper,
          })
          restorers.push(() => {
            if (renderer[key] !== wrapper) return
            if (descriptor) Object.defineProperty(renderer, key, descriptor)
            else Reflect.deleteProperty(renderer, key)
          })
        }
        const stopEnvironment = lifecycle.subscribeEnvironment(
          (environment) => {
            if (current !== scope || removed || requested) return
            environmentError =
              environment.status === 'error' ? environment.error : undefined
            if (
              environment.status === 'loading' ||
              environment.status === 'error'
            ) {
              finalFrame = null
              pendingOutput = null
            }
            changed()
          }
        )
        const stop = lifecycle.subscribeAfterRender((frame) => {
          const output = pendingOutput
          pendingOutput = null
          if (removed || requested) {
            lateFrames += 1
            return
          }
          const state = lifecycle.rendererState
          if (
            current !== scope ||
            !output ||
            lifecycle.renderer !== renderer ||
            frame.canvas !== renderer.domElement ||
            state.status !== 'ready' ||
            state.generation !== output.generation ||
            rendererState.status !== 'ready' ||
            rendererState.generation !== state.generation ||
            !Number.isFinite(frame.width) ||
            !Number.isFinite(frame.height) ||
            frame.width <= 0 ||
            frame.height <= 0 ||
            frame.width !== renderer.domElement.width ||
            frame.height !== renderer.domElement.height
          )
            return
          const environment = lifecycle.environmentState.status
          if (environment !== 'disabled' && environment !== 'ready') {
            finalFrame = null
            return
          }
          const object = lifecycleScene(lifecycle)?.getObjectByName(
            'shadergradient-mesh'
          )
          const material =
            object instanceof Mesh && !Array.isArray(object.material)
              ? object.material
              : null
          const time: unknown = material?.userData.uTime?.value
          const first = finalFrame === null
          frames += 1
          finalFrame = {
            generation: state.generation,
            sequence: frame.sequence,
            width: frame.width,
            height: frame.height,
            selectedPath: output.path,
            completed: true,
            environment,
            rawElapsed: null,
            resolvedTime:
              typeof time === 'number' && Number.isFinite(time) ? time : null,
          }
          if (first) changed()
        })
        return () => {
          stop()
          stopEnvironment()
          for (const restore of restorers) restore()
        }
      },
    }
    return scope
  }
  // The scene reference comes from the real public Threlte context, supplied by
  // the initialized snippet probe, not a requested settings/path echo.
  const scenes = new WeakMap<CanvasLifecycleContext, () => Scene>()
  function lifecycleScene(lifecycle: CanvasLifecycleContext) {
    return scenes.get(lifecycle)?.()
  }
  function attach(
    scope: SurfaceScope,
    lifecycle: CanvasLifecycleContext,
    scene: () => Scene
  ) {
    scenes.set(lifecycle, scene)
    return scope.attach(lifecycle)
  }
  function observe() {
    const currentFailure = requested ? failure : environmentError
    const readiness = currentFailure
      ? { status: 'failed' as const, error: currentFailure }
      : rendererState.status === 'error' ||
        rendererState.status === 'lost' ||
        rendererState.status === 'unsupported'
      ? { status: 'failed' as const, error: rendererState.error }
      : finalFrame && rendererState.status === 'ready'
      ? {
          status: 'final-ready' as const,
          generation: finalFrame.generation,
          sequence: finalFrame.sequence,
        }
      : {
          status: 'pending' as const,
          reason: requested
            ? 'Canvas retirement requested'
            : 'Waiting for current selected output and environment',
        }
    return {
      contractVersion: 1 as const,
      framework: 'svelte' as const,
      binding,
      backend,
      rendererState: { ...rendererState },
      readiness,
      finalFrame: finalFrame ? { ...finalFrame } : null,
      counters: {
        completedFinalFrames: calls === null ? null : frames,
        actualRendererCalls: calls,
        actualPipelineCalls: null,
      },
      disposal: {
        authority: 'canvas' as const,
        requested,
        settled,
        ownedRendererDisposed: failure
          ? false
          : settled && hadOwner
          ? true
          : null,
        lateFrames,
        lateReadyTransitions,
      },
      errors: [...errors],
    }
  }
  function unmount(remove: () => void | Promise<void>) {
    if (retirement) return retirement
    const deferred = Promise.withResolvers<void>()
    retirement = deferred.promise
    resolveRetirement = deferred.resolve
    rejectRetirement = deferred.reject
    requested = true
    finalFrame = null
    Promise.resolve()
      .then(remove)
      .then(finish, (cause: GradientError) => {
        failure ??= cause
        remember(cause)
        rejectRetirement?.(cause)
      })
    return retirement
  }
  return { surface, attach, observe, unmount }
}
export type StarterObservation = ReturnType<typeof createObservation>
export type StarterHook = {
  observe: StarterObservation['observe']
  unmount(): Promise<void>
}

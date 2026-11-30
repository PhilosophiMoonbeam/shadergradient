/// <reference lib="es2024.promise" />
import { flushSync } from 'react-dom'
import type { GradientError, CompletedFrame } from '@shadergradient/core'
import type {
  RendererState,
  CanvasLifecycleContext,
} from '@shadergradient/three'
import type { Object3D } from 'three'

function observedShaderTime(scene: Object3D) {
  let observed: number | null = null
  let ambiguous = false
  const readMaterial = (material: unknown) => {
    if (!material || typeof material !== 'object' || !('userData' in material))
      return
    const data: unknown = material.userData
    if (!data || typeof data !== 'object' || !('uTime' in data)) return
    const uniform: unknown = data.uTime
    if (!uniform || typeof uniform !== 'object' || !('value' in uniform)) return
    const value: unknown = uniform.value
    if (typeof value !== 'number' || !Number.isFinite(value)) return
    if (observed !== null && observed !== value) ambiguous = true
    observed = value
  }
  scene.traverseVisible((object) => {
    if (!('material' in object)) return
    const material: unknown = object.material
    if (Array.isArray(material)) material.forEach(readMaterial)
    else readMaterial(material)
  })
  return ambiguous ? null : observed
}

export function createObservation(framework: 'react' | 'vue') {
  let rendererState: RendererState = { status: 'deferred', generation: 0 }
  let owned = false
  const errors: GradientError[] = []
  const releases = new Set<() => void>()
  let finalFrame: null | {
    generation: number
    sequence: number
    width: number
    height: number
    selectedPath: 'grain' | 'direct'
    completed: true
    environment: 'ready' | 'disabled'
    rawElapsed: null
    resolvedTime: number | null
  } = null
  let completed = 0,
    calls = 0,
    lateFrames = 0,
    lateReady = 0
  let requested = false,
    settled = false
  let retirementError: GradientError | undefined
  let finish: (() => void) | undefined
  let reject: ((error: GradientError) => void) | undefined
  let promise: Promise<void> | undefined
  let measured = false
  function releaseAll() {
    for (const release of releases) release()
    releases.clear()
  }
  const check = () => {
    if (!requested) return
    if (retirementError) {
      reject?.(retirementError)
      return
    }
    // The SDK's terminal callback aggregates all canceled/overlapping owners.
    if (!owned || rendererState.status === 'disposed') {
      settled = true
      finish?.()
    }
  }
  const error = (value: GradientError) => {
    if (!errors.includes(value)) errors.push(value)
    if (requested) {
      retirementError = value
      releaseAll()
    }
    check()
  }
  const state = (next: RendererState) => {
    const previous = rendererState
    if (next.status !== 'deferred') owned = true
    if ('error' in next && next.error) {
      error(next.error)
      if (previous.status === 'retiring') retirementError = next.error
    }
    if (requested && next.status === 'ready') lateReady++
    rendererState = next
    if (next.status !== 'ready' && next.status !== 'initialized')
      finalFrame = null
    if (next.status === 'disposed') releaseAll()
    check()
  }
  function attach(context: CanvasLifecycleContext, scene: () => Object3D) {
    const renderer =
      context.binding?.kind === 'common' ? context.binding.renderer : undefined
    const root = scene()
    let active = true
    let pending: 'direct' | 'grain' | null = null
    let generation = 0
    let restore: (() => void) | undefined
    if (renderer) {
      // Observe the actual scene pass without replacing Canvas's renderer.render
      // authority. Three's internal output conversion is still a direct pass;
      // managed grain instead renders this scene to a separate native target.
      const before = root.onBeforeRender
      const descriptor = Object.getOwnPropertyDescriptor(root, 'onBeforeRender')
      const observe: Object3D['onBeforeRender'] = function (
        this: Object3D,
        ...args
      ) {
        if (
          active &&
          this === root &&
          args[0] === (renderer as unknown) &&
          args[1] === root
        ) {
          calls++
          generation = context.rendererState.generation
          const target = renderer.getRenderTarget()
          const direct =
            target === null ||
            ('isPostProcessingRenderTarget' in target &&
              target.isPostProcessingRenderTarget === true)
          pending =
            renderer.getOutputRenderTarget() !== null
              ? null
              : direct
                ? 'direct'
                : 'grain'
        }
        before.apply(this, args)
      }
      Object.defineProperty(root, 'onBeforeRender', {
        configurable: true,
        enumerable: descriptor?.enumerable ?? false,
        writable: true,
        value: observe,
      })
      restore = () => {
        const current = Object.getOwnPropertyDescriptor(root, 'onBeforeRender')
        if (current?.value !== observe) return
        if (descriptor)
          Object.defineProperty(root, 'onBeforeRender', descriptor)
        else Reflect.deleteProperty(root, 'onBeforeRender')
      }
      measured = true
    }
    const unsubscribe = context.subscribeAfterRender(
      (frame: CompletedFrame<HTMLCanvasElement>) => {
        if (requested) {
          lateFrames++
          pending = null
          return
        }
        const selected = pending
        pending = null
        if (!active || !selected) return
        const environment = context.environmentState.status
        const current = context.rendererState
        if (
          generation !== current.generation ||
          current.generation !== rendererState.generation
        )
          return
        if (environment !== 'disabled' && environment !== 'ready') return
        completed++
        finalFrame = {
          generation: current.generation,
          sequence: frame.sequence,
          width: frame.width,
          height: frame.height,
          selectedPath: selected,
          completed: true,
          environment,
          rawElapsed: null,
          resolvedTime: observedShaderTime(root),
        }
      }
    )
    const environment = context.subscribeEnvironment((next) => {
      if (active && next.status !== 'ready' && next.status !== 'disabled')
        finalFrame = null
    })
    releases.add(() => {
      unsubscribe()
      environment()
      restore?.()
      pending = null
    })
    // Retain callback counting through actual Canvas retirement, not DOM removal.
    return () => {
      active = false
      restore?.()
      pending = null
    }
  }
  return {
    state,
    error,
    attach,
    observe: () => ({
      contractVersion: 1,
      framework,
      binding: measured ? 'common' : null,
      backend: rendererState.backend ?? null,
      rendererState,
      readiness: retirementError
        ? { status: 'failed', error: retirementError }
        : 'error' in rendererState && rendererState.error
        ? { status: 'failed', error: rendererState.error }
        : finalFrame && rendererState.status === 'ready'
        ? {
            status: 'final-ready',
            generation: finalFrame.generation,
            sequence: finalFrame.sequence,
          }
        : { status: 'pending', reason: rendererState.status },
      finalFrame: finalFrame ? { ...finalFrame } : null,
      counters: {
        completedFinalFrames: completed,
        actualRendererCalls: measured ? calls : null,
        actualPipelineCalls: null,
      },
      disposal: {
        authority: 'canvas',
        requested,
        settled,
        ownedRendererDisposed: settled ? true : null,
        lateFrames,
        lateReadyTransitions: lateReady,
      },
      errors: [...errors],
    }),
    unmount(remove: () => void) {
      if (!promise) {
        requested = true
        const gate = Promise.withResolvers<void>()
        promise = gate.promise
        finish = gate.resolve
        reject = gate.reject
        // Commit queued React removal now, still counting from the request.
        flushSync(remove)
        check()
      }
      return promise
    },
  }
}
export interface StarterHook {
  observe(): unknown
  unmount(): Promise<void>
}
declare global {
  interface Window {
    packedGradientStarter?: StarterHook
  }
}

import type {
  CameraUpdate,
  GradientError,
  RendererBackend,
  RendererState,
} from '@shadergradient/svelte'
import type { GradientRenderer } from '@shadergradient/three'
import { isCommonRenderer, rendererBackend } from './fixture'

export type BindingMode = 'initialization' | 'render-path'
export interface BindingSnapshot {
  mode: BindingMode
  phase: 'loading' | 'initial-failure' | 'ready'
  failures: number
  rendererId: string | null
  /** Common renderer retirement is Canvas-owned and not measured by this wrapper. */
  rendererDisposals: Record<string, number | null>
  rendererDisposalCalls: Record<string, number>
  hostAutoRender: boolean | null
  backend: RendererBackend | null
  rendererState: RendererState | null
}
export interface BindingFrame {
  sceneRenders: number
  defaultRenders: number
  defaultSceneRenders: number
  offscreenSceneRenders: number
  width: number
  height: number
}
export interface BindingHostScene {
  sceneUuid: string
  cameraUuid: string
  originalCameraUuid: string | null
  siblingUuid: string | null
  gradientUuid: string | null
  contextLost: boolean | null
  rendersOutsideStage: number
}
export interface BindingProbe {
  snapshot(): BindingSnapshot
  recoverInitialization(): Promise<void>
  setHostAutoRender(value: boolean): Promise<void>
  frame(switchAutoRender?: boolean): Promise<BindingFrame>
  removeGradient(): Promise<void>
  removeHost(): Promise<void>
  host(): {
    scene: BindingHostScene | null
    loopStarts: number
    loopStops: number
    disposeSettled: number
  }
  armCameraRest(listener: (update: CameraUpdate) => void): () => void
  cameraUpdates(): CameraUpdate[]
  moveCamera(azimuth: number): Promise<void>
}
export interface BindingScene {
  renderer: GradientRenderer
  autoRender(): boolean
  setAutoRender(value: boolean): void
  frame(switchAutoRender?: boolean): Promise<BindingFrame>
  inspectHost(): BindingHostScene
}

export interface BindingController {
  identity(renderer: GradientRenderer): string
  snapshot(): BindingSnapshot
  error(error: GradientError): void
  disposed(renderer: GradientRenderer): void
  rendererState(state: RendererState): void
  attach(scene: BindingScene): () => void
  completed(scene: BindingScene): void
  scene(): BindingScene
  nextRenderer(previous: string | null): Promise<BindingScene>
  dispose(): void
}

export function bindingMode(search: string): BindingMode | null {
  const mode = new URLSearchParams(search).get('binding-regression')
  return mode === 'initialization' || mode === 'render-path' ? mode : null
}
export function createBindingController(mode: BindingMode): BindingController {
  const identities = new WeakMap<GradientRenderer, string>()
  const failedRenderers = new WeakSet<GradientRenderer>()
  const rendererDisposals: Record<string, number | null> = {}
  const rendererDisposalCalls: Record<string, number> = {}
  let nextIdentity = 0
  let current: BindingScene | undefined
  let lastRendererId: string | null = null
  let phase: BindingSnapshot['phase'] = 'loading'
  let failures = 0
  let rendererState: RendererState | null = null
  const attachments = new Set<{
    previous: string | null
    resolve(scene: BindingScene): void
    reject(error: Error): void
  }>()

  function identity(renderer: GradientRenderer) {
    let id = identities.get(renderer)
    if (!id) {
      id = `binding-renderer-${++nextIdentity}`
      identities.set(renderer, id)
      rendererDisposals[id] = isCommonRenderer(renderer) ? null : 0
      rendererDisposalCalls[id] = 0
    }
    return id
  }

  return {
    identity,
    snapshot(): BindingSnapshot {
      return {
        mode,
        phase,
        failures,
        rendererId: lastRendererId,
        rendererDisposals: { ...rendererDisposals },
        rendererDisposalCalls: { ...rendererDisposalCalls },
        hostAutoRender: current?.autoRender() ?? null,
        backend: current ? rendererBackend(current.renderer) : null,
        rendererState,
      }
    },
    error(error: GradientError) {
      failures += 1
      phase = 'initial-failure'
      if (current) failedRenderers.add(current.renderer)
      for (const waiter of attachments)
        waiter.reject(new Error(error.message, { cause: error }))
      attachments.clear()
    },
    rendererState(state: RendererState) {
      rendererState = state
      if (
        state.status === 'lost' ||
        state.status === 'error' ||
        state.status === 'unsupported'
      )
        phase = 'initial-failure'
    },
    disposed(renderer: GradientRenderer) {
      const id = identity(renderer)
      rendererDisposalCalls[id] += 1
      if (rendererDisposals[id] !== null) rendererDisposals[id] += 1
      if (current?.renderer === renderer) current = undefined
    },
    attach(scene: BindingScene) {
      current = scene
      lastRendererId = identity(scene.renderer)
      for (const waiter of attachments) {
        if (waiter.previous === lastRendererId) continue
        attachments.delete(waiter)
        waiter.resolve(scene)
      }
      return () => {
        if (current === scene) current = undefined
      }
    },
    completed(scene: BindingScene) {
      if (
        current === scene &&
        !failedRenderers.has(scene.renderer) &&
        (mode !== 'initialization' || rendererState?.status === 'ready')
      )
        phase = 'ready'
    },
    scene() {
      if (!current) throw new Error('The binding fixture has no mounted scene.')
      return current
    },
    nextRenderer(previous: string | null): Promise<BindingScene> {
      if (current && identity(current.renderer) !== previous)
        return Promise.resolve(current)
      const { promise, resolve, reject } = Promise.withResolvers<BindingScene>()
      attachments.add({ previous, resolve, reject })
      return promise
    },
    dispose() {
      for (const waiter of attachments)
        waiter.reject(new Error('The binding fixture was removed.'))
      attachments.clear()
      current = undefined
    },
  }
}

declare global {
  interface Window {
    __shadergradientBindingProbe?: BindingProbe
  }
}

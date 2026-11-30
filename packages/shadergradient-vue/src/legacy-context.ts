import type { RenderFunction, TresContext } from '@tresjs/core'
import type { WebGLRenderer } from 'three'
import type { InjectionKey, Ref } from 'vue'

export interface LegacyCanvasState {
  readonly status: 'deferred' | 'initialized' | 'ready' | 'error' | 'disposed'
  readonly generation: number
  readonly error?: unknown
}

/** The canvas is borrowed for this synchronous callback only; never retain it. */
export interface LegacyFinalFrame {
  readonly canvas: HTMLCanvasElement
  readonly generation: number
  readonly sequence: number
  readonly width: number
  readonly height: number
  readonly dpr: number
  readonly bufferWidth: number
  readonly bufferHeight: number
}

export interface LegacyManagedLease {
  readonly active: boolean
  selectRender(
    render: () => void,
    onError: (error: unknown) => void
  ): () => void
  publication(status: 'pending' | 'ready' | 'error', error?: unknown): void
  release(): void
}

export interface LegacyCanvasContext {
  readonly envBasePath: Readonly<Ref<string>>
  readonly reducedMotion: Readonly<Ref<boolean>>
  readonly fov: Readonly<Ref<number>>
  readonly state: LegacyCanvasState
  attach(context: TresContext): () => void
  matches(context: TresContext): boolean
  reportError(error: unknown): void
  acquireManaged(context: TresContext): LegacyManagedLease
  invalidate(): void
  subscribeState(listener: (state: LegacyCanvasState) => void): () => void
  subscribeFinalFrame(listener: (frame: LegacyFinalFrame) => void): () => void
  dispose(): void
}

export const canvasContext: InjectionKey<LegacyCanvasContext> = Symbol(
  'ShaderGradientCanvas'
)

/** One instance per Canvas, bridged by Tres's public provide/inject support. */
export function createLegacyCanvasContext(
  envBasePath: Readonly<Ref<string>>,
  reducedMotion: Readonly<Ref<boolean>>,
  fov: Readonly<Ref<number>>,
  onError: (error: unknown) => void
): LegacyCanvasContext {
  let generation = 0
  let sequence = 0
  let disposed = false
  let faulted = false
  let state: LegacyCanvasState = { status: 'deferred', generation }
  let root: TresContext | undefined
  let owner: symbol | undefined
  let publication: 'pending' | 'ready' | 'error' = 'ready'
  let publicationError: unknown
  let selected: RenderFunction | undefined
  let replace: ((render: RenderFunction) => void) | undefined
  let detach: (() => void) | undefined
  const states = new Set<(state: LegacyCanvasState) => void>()
  const frames = new Set<(frame: LegacyFinalFrame) => void>()

  function update(status: LegacyCanvasState['status'], error?: unknown) {
    if (
      state.status === status &&
      state.generation === generation &&
      state.error === error
    )
      return
    const next = {
      status,
      generation,
      ...(error === undefined ? {} : { error }),
    }
    state = next
    for (const listener of Array.from(states)) {
      if (state !== next) break
      if (states.has(listener)) listener(next)
    }
  }

  function invalidate() {
    if (!root || disposed) return
    if (root.renderer.mode === 'manual') root.renderer.advance()
    else root.renderer.invalidate()
  }

  function acquireManaged(context: TresContext): LegacyManagedLease {
    if (
      disposed ||
      !root ||
      root.scene.value !== context.scene.value ||
      root.renderer !== context.renderer
    )
      throw Object.assign(
        new Error(
          'Managed ShaderGradient requires its ShaderGradientCanvas; use mode="external" in a borrowed TresCanvas.'
        ),
        { code: 'missing-context' }
      )
    if (owner)
      throw Object.assign(
        new Error('Only one managed ShaderGradient may own a Canvas scene.'),
        { code: 'duplicate-managed' }
      )
    if (faulted)
      throw Object.assign(
        new Error(
          'The Canvas renderer has failed; remount ShaderGradientCanvas.'
        ),
        { code: 'renderer', cause: state.error }
      )
    const identity = Symbol('managed-gradient')
    const token = generation
    owner = identity
    let released = false
    let restoreRender: (() => void) | undefined
    const active = () =>
      !released && !disposed && owner === identity && generation === token
    return {
      get active() {
        return active()
      },
      selectRender(render, reportError) {
        if (!active() || !replace) return () => {}
        const previous = selected
        const finalRender: RenderFunction = (notifySuccess) => {
          if (
            !active() ||
            faulted ||
            !root ||
            !root.renderer.isInitialized.value ||
            !root.camera.activeCamera.value ||
            root.sizes.width.value <= 0 ||
            root.sizes.height.value <= 0
          )
            return
          const currentRoot = root
          try {
            render()
          } catch (error) {
            faulted = true
            publication = 'error'
            publicationError = error
            update('error', error)
            if (active()) reportError(error)
            return
          }
          if (
            !active() ||
            faulted ||
            root !== currentRoot ||
            selected !== finalRender
          )
            return
          complete(currentRoot, finalRender)
          if (
            active() &&
            !faulted &&
            root === currentRoot &&
            selected === finalRender
          )
            notifySuccess()
        }
        replace(finalRender)
        const restore = () => {
          if (selected === finalRender && previous) replace?.(previous)
        }
        restoreRender = restore
        invalidate()
        return restore
      },
      publication(status, error) {
        if (!active() || faulted) return
        publication = status
        publicationError = error
        if (status !== 'ready')
          update(status === 'error' ? 'error' : 'initialized', error)
        invalidate()
      },
      release() {
        if (!active()) return
        restoreRender?.()
        released = true
        owner = undefined
        publication = 'ready'
        publicationError = undefined
        if (!faulted) update('initialized')
        invalidate()
      },
    }
  }

  function complete(context: TresContext, render: RenderFunction) {
    if (disposed || faulted || root !== context || selected !== render) return
    const renderer = context.renderer.instance as WebGLRenderer
    const canvas = renderer.domElement
    if (canvas.width <= 0 || canvas.height <= 0) {
      update('initialized')
      return
    }
    if (publication !== 'ready') {
      update(
        publication === 'error' ? 'error' : 'initialized',
        publicationError
      )
      return
    }
    const token = generation
    update('ready')
    if (
      disposed ||
      faulted ||
      root !== context ||
      generation !== token ||
      selected !== render ||
      publication !== 'ready'
    )
      return
    ++sequence
    if (!frames.size) return
    const frame: LegacyFinalFrame = {
      canvas,
      generation: token,
      sequence,
      width: context.sizes.width.value,
      height: context.sizes.height.value,
      dpr: renderer.getPixelRatio(),
      bufferWidth: canvas.width,
      bufferHeight: canvas.height,
    }
    for (const listener of Array.from(frames)) {
      if (
        disposed ||
        faulted ||
        root !== context ||
        generation !== token ||
        selected !== render ||
        publication !== 'ready'
      )
        break
      if (frames.has(listener)) listener(frame)
    }
  }

  function attach(context: TresContext) {
    if (disposed) return () => {}
    if (root)
      throw new Error(
        'A legacy Canvas coordinator cannot attach two Tres roots.'
      )
    root = context
    faulted = false
    ++generation
    const manager = context.renderer
    const original = manager.replaceRenderFunction
    // Tres 5.9 has no getter/restore API. Install the known default before slots
    // mount, then track all public replacements on this owned manager only.
    const track = (render: RenderFunction) => {
      selected = render
      original.call(manager, render)
      if (!faulted && root === context && state.generation === generation)
        update('initialized')
    }
    manager.replaceRenderFunction = track
    replace = (render) => {
      if (manager.replaceRenderFunction === track) track(render)
    }
    const fallback: RenderFunction = (notifySuccess) => {
      const camera = context.camera.activeCamera.value
      if (
        disposed ||
        faulted ||
        root !== context ||
        !manager.isInitialized.value ||
        !camera ||
        context.sizes.width.value <= 0 ||
        context.sizes.height.value <= 0
      )
        return
      try {
        ;(manager.instance as WebGLRenderer).render(context.scene.value, camera)
      } catch (error) {
        faulted = true
        update('error', error)
        if (!disposed && root === context) onError(error)
        return
      }
      // Default drawing services Tres; only a selected SDK render publishes loans.
      if (!faulted && !disposed && root === context && selected === fallback)
        notifySuccess()
    }
    track(fallback)
    const canvas = (manager.instance as WebGLRenderer).domElement
    const onContextLost = () => {
      if (disposed || root !== context || faulted) return
      faulted = true
      const error = Object.assign(
        new Error('ShaderGradient WebGL context lost.'),
        {
          code: 'context-lost',
        }
      )
      publication = 'error'
      publicationError = error
      update('error', error)
      if (!disposed && root === context) onError(error)
    }
    canvas.addEventListener('webglcontextlost', onContextLost)
    let attached = true
    detach = () => {
      if (!attached) return
      attached = false
      canvas.removeEventListener('webglcontextlost', onContextLost)
      ++generation
      owner = undefined
      root = undefined
      replace = undefined
      selected = undefined
      publication = 'ready'
      publicationError = undefined
      if (manager.replaceRenderFunction === track)
        manager.replaceRenderFunction = original
      update(disposed ? 'disposed' : 'deferred')
    }
    update('initialized')
    return detach
  }

  return {
    envBasePath,
    reducedMotion,
    fov,
    get state() {
      return state
    },
    attach,
    matches(context) {
      return (
        !disposed &&
        root !== undefined &&
        root.renderer === context.renderer &&
        root.scene.value === context.scene.value
      )
    },
    reportError(error) {
      if (disposed) return
      faulted = true
      publication = 'error'
      publicationError = error
      update('error', error)
      if (!disposed) onError(error)
    },
    acquireManaged,
    invalidate,
    subscribeState(listener) {
      if (disposed) {
        listener(state)
        return () => {}
      }
      states.add(listener)
      listener(state)
      return () => {
        states.delete(listener)
      }
    },
    subscribeFinalFrame(listener) {
      if (disposed) return () => {}
      frames.add(listener)
      return () => {
        frames.delete(listener)
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (root) detach?.()
      else {
        ++generation
        update('disposed')
      }
      states.clear()
      frames.clear()
    },
  }
}

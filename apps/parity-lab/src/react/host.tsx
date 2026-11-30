import type { ReactNode } from 'react'
import {
  createRoot,
  events,
  extend,
  flushSync as flushFiberSync,
  unmountComponentAtNode,
} from '@react-three/fiber'
import type { ReconcilerRoot, RootState } from '@react-three/fiber'
import { createRendererOwner } from '@shadergradient/three'
import type { GradientError, RendererOwner } from '@shadergradient/three'
import * as THREE from 'three/webgpu'
import type { LabRequest } from '../contract'
import type { ReactLabMeasurement, ReactLifecycleObserver } from './measurement'

type ExternalRequest = Extract<LabRequest, { mode: 'external' }>

/** A native caller-owned common-renderer host. This is not an SDK Canvas or a
 * package-context shim: external Gradient sees only the real public Fiber tree.
 * The renderer's existing Animation callback drives that tree's never-mode root. */
export class ReactLabHost {
  request: ExternalRequest
  readonly owner: RendererOwner
  readonly ownerToken: object
  readonly camera = Object.assign(new THREE.PerspectiveCamera(), {
    manual: true,
  })
  renderer: THREE.WebGPURenderer | undefined
  committed = false
  completed: (() => void) | undefined
  private readonly canvas = document.createElement('canvas')
  private readonly scene = new THREE.Scene()
  private readonly observer: ReactLifecycleObserver
  private root: ReconcilerRoot<HTMLCanvasElement> | undefined
  private state: RootState | undefined
  private originalInvalidate: RootState['invalidate'] | undefined
  private advanceRoot: RootState['advance'] | undefined
  private live = true
  private previous: number | undefined
  private elapsed = 0
  private dirty = true
  private initialization: Promise<void> | undefined
  private loopInstallation: Promise<void> | undefined
  private retirement: Promise<void> | undefined
  private readonly resizeObserver: ResizeObserver | undefined
  private readonly size = {
    width: 0,
    height: 0,
    dpr: 1,
    bufferWidth: 0,
    bufferHeight: 0,
  }

  constructor(
    private surface: HTMLElement,
    private measurement: ReactLabMeasurement,
    request: ExternalRequest,
    private sceneContent: (session: ReactLabHost) => ReactNode
  ) {
    this.request = request
    this.observer = measurement.lifecycleObserver()
    this.ownerToken = this.observer.token
    this.canvas.style.cssText = 'display:block;width:100%;height:100%'
    this.canvas.setAttribute('aria-hidden', 'false')
    this.surface.appendChild(this.canvas)
    this.owner = createRendererOwner({
      backend: request.backend,
      onState: this.observer.state,
      onError: this.observer.error,
    })
    this.resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => {
            if (!this.live) return
            this.measure()
            this.configure()
          })
    this.resizeObserver?.observe(surface)
  }
  fail = (cause: unknown) => {
    if (!this.live) return
    const error: GradientError =
      cause &&
      typeof cause === 'object' &&
      'code' in cause &&
      'message' in cause
        ? (cause as GradientError)
        : {
            code: 'renderer',
            message: 'The caller-owned native Fiber host failed.',
            cause,
          }
    this.owner.reportError(error)
  }
  private usable() {
    return (
      this.live &&
      (this.owner.state.status === 'initialized' ||
        this.owner.state.status === 'ready')
    )
  }
  private invalidate = () => {
    // The host is continuous. Explicit invalidation uses this same native
    // driver, never another RAF, mirror ticker or module-global Fiber advance.
    if (this.live) this.dirty = true
  }
  private measure() {
    const box = this.surface.getBoundingClientRect()
    this.size.width = Math.max(0, box.width)
    this.size.height = Math.max(0, box.height)
    const input = this.request.viewport.dpr
    this.size.dpr = Number.isFinite(input) && input > 0 ? input : 1
    this.size.bufferWidth =
      this.size.width > 0
        ? Math.max(1, Math.floor(this.size.width * this.size.dpr))
        : 0
    this.size.bufferHeight =
      this.size.height > 0
        ? Math.max(1, Math.floor(this.size.height * this.size.dpr))
        : 0
    this.camera.aspect =
      this.size.width > 0 && this.size.height > 0
        ? this.size.width / this.size.height
        : 1
    this.camera.updateProjectionMatrix()
    this.owner.resize(this.size)
  }
  private correctRaster() {
    const renderer = this.renderer
    if (!renderer || !this.usable()) return
    if (
      renderer.domElement.width !== this.size.bufferWidth ||
      renderer.domElement.height !== this.size.bufferHeight ||
      renderer.getPixelRatio() !== this.size.dpr
    )
      this.owner.resize(this.size)
  }
  private onCreated = (state: RootState) => {
    if (!this.usable() || !this.renderer) return
    const actual: unknown = state.gl
    if (actual !== this.renderer) {
      this.fail(
        new Error(
          'Fiber replaced the initialized caller-owned common renderer.'
        )
      )
      return
    }
    this.state = state
    const current = state.get()
    this.originalInvalidate = current.invalidate
    this.advanceRoot = current.advance
    // Manual demand may arrive through either Fiber entry point. The caller's
    // existing driver alone decides when to advance and stamps that work.
    state.set({ invalidate: this.invalidate, advance: this.invalidate })
    state.events.connect?.(this.canvas)
    this.correctRaster()
    this.loopInstallation = Promise.resolve(
      this.renderer.setAnimationLoop(this.drive)
    )
    void this.loopInstallation.catch(this.fail)
  }
  private configure() {
    if (!this.root || !this.renderer || !this.usable()) return
    try {
      this.root.configure({
        // Fiber 8 declares gl as classic even at its supported custom-renderer
        // seam. Runtime identity above and initialized engine backend are real.
        gl: this.renderer as unknown as RootState['gl'],
        scene: this.scene,
        camera: this.camera,
        events,
        frameloop: 'never',
        linear: true,
        flat: true,
        shadows: 'percentage',
        dpr: this.size.dpr,
        size: {
          width: this.size.width,
          height: this.size.height,
          top: 0,
          left: 0,
        },
        onCreated: this.onCreated,
      })
      this.correctRaster()
    } catch (cause) {
      this.fail(cause)
    }
  }
  start() {
    this.measure()
    this.initialization = (async () => {
      const renderer = await this.owner.initialize(this.canvas)
      if (!renderer || !this.usable()) return
      this.renderer = renderer
      this.measurement.captureCallerRenderFunction(renderer)
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace
      renderer.toneMapping = THREE.NoToneMapping
      renderer.toneMappingExposure = 1
      extend(THREE)
      this.root = createRoot(this.canvas)
      this.configure()
      if (!this.usable()) return
      flushFiberSync(() => this.root!.render(this.sceneContent(this)))
    })().catch(this.fail)
  }
  update(request: ExternalRequest) {
    if (!this.live) return
    this.request = request
    this.measure()
    this.configure()
    if (this.root && this.usable())
      flushFiberSync(() => this.root!.render(this.sceneContent(this)))
  }
  private drive = (now: number) => {
    if (
      !this.usable() ||
      !this.advanceRoot ||
      !this.committed ||
      this.size.width <= 0 ||
      this.size.height <= 0
    ) {
      this.previous = undefined
      return
    }
    const delta =
      !this.dirty && this.previous !== undefined && Number.isFinite(now)
        ? Math.max(0, (now - this.previous) / 1000)
        : 0
    this.previous = Number.isFinite(now) ? now : undefined
    this.elapsed += delta
    this.dirty = false
    const dispatch = this.measurement.beginHostDispatch(this.ownerToken)
    try {
      this.correctRaster()
      this.advanceRoot(this.elapsed, false)
    } finally {
      this.measurement.endHostDispatch(dispatch)
    }
  }
  draw(state: RootState) {
    if (
      !this.usable() ||
      !this.committed ||
      !this.renderer ||
      this.size.width <= 0 ||
      this.size.height <= 0
    )
      return
    const renderer = this.renderer
    const calls = renderer.info.render.calls
    this.measurement.prepareHostDraw(this.ownerToken)
    try {
      renderer.render(state.scene, state.camera)
    } catch (cause) {
      this.fail(cause)
      return
    }
    if (
      renderer.info.render.calls <= calls ||
      renderer.getRenderTarget() !== null ||
      renderer.getOutputRenderTarget() !== null
    )
      return
    // Native completion precedes owner publication: synchronous listeners read
    // this dispatch receipt while the whole Fiber advance is still active.
    if (!this.measurement.completeHostDispatch(this.ownerToken)) return
    if (this.owner.completeFrame()) this.completed?.()
  }
  stop() {
    if (this.retirement) return this.retirement
    this.live = false
    this.committed = false
    this.previous = undefined
    this.observer.retire()
    this.resizeObserver?.disconnect()
    this.canvas.remove()
    // Cancel waiting initialization synchronously; it can never install a root.
    const canceled = !this.root ? this.owner.dispose() : undefined
    const renderer = this.renderer
    const state = this.state
    const root = this.root
    const completion = Promise.withResolvers<void>()
    this.retirement = completion.promise
    void (async () => {
      let driverError: GradientError | undefined
      await this.loopInstallation?.catch(() => {})
      if (renderer?.initialized) {
        try {
          await renderer.setAnimationLoop(null)
        } catch (cause) {
          driverError = {
            code: 'renderer',
            message: 'Stopping the caller-owned native host driver failed.',
            cause,
          }
          this.observer.error(driverError)
        }
      }
      const current = state?.get()
      if (current && this.originalInvalidate && this.advanceRoot) {
        const invalidate =
          current.invalidate === this.invalidate
            ? this.originalInvalidate
            : current.invalidate
        const advance =
          current.advance === this.invalidate
            ? this.advanceRoot
            : current.advance
        if (invalidate !== current.invalidate || advance !== current.advance)
          current.set({ invalidate, advance })
      }
      if (root) {
        const framework = Promise.withResolvers<void>()
        unmountComponentAtNode(this.canvas, () => framework.resolve())
        await framework.promise
      }
      await this.initialization
      // Root teardown is the barrier, not DOM removal or root.unmount's void.
      // The engine owner alone invokes/awaits the actual renderer disposal.
      const owned = await Promise.allSettled([canceled ?? this.owner.dispose()])
      this.state = undefined
      this.advanceRoot = undefined
      this.root = undefined
      this.completed = undefined
      const failure = owned.find((result) => result.status === 'rejected')
      if (driverError) throw driverError
      if (failure) throw failure.reason
    })().then(completion.resolve, completion.reject)
    void this.retirement.catch(() => {})
    return this.retirement
  }
}

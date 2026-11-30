import { createContext, onDestroy } from 'svelte'
import { fromStore } from 'svelte/store'
import {
  useTask,
  useThrelte,
  useThrelteUserContext,
  type ThrelteContext,
} from '@threlte/core'
import { defaultEnvBasePath } from '@shadergradient/core'
import { createLifecycle, getRendererBackend } from '@shadergradient/three'
import type { PerspectiveCamera } from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import type {
  CanvasContextInput,
  CanvasLifecycleContext,
  CanvasSettings,
  CompletedFrame,
  Dispose,
  EnvironmentState,
  FramePhase,
  FrameSize,
  GradientError,
  GradientRenderer,
  RendererBinding,
  RenderReplacement,
  RendererState,
  ScheduledWork,
} from './types.js'

type Threlte = ThrelteContext<GradientRenderer>
const [readContext, writeContext] = createContext<CanvasLifecycleContext>()
const namespace = '@shadergradient/svelte/canvas-lifecycle'

interface WorkRegistration {
  work: ScheduledWork
  live: boolean
}
interface FrameRegistration {
  listener: (frame: CompletedFrame) => void
  live: boolean
}
interface RenderLease {
  owner: symbol
  value: RenderReplacement
  previousAutoRender: boolean
  context: Threlte
}
interface HostDevice {
  readonly lost: PromiseLike<unknown>
  addEventListener(
    type: 'uncapturederror',
    listener: (event: Event) => void
  ): void
  removeEventListener(
    type: 'uncapturederror',
    listener: (event: Event) => void
  ): void
}

function isCommon(renderer: GradientRenderer): renderer is WebGPURenderer {
  return 'isWebGPURenderer' in renderer && renderer.isWebGPURenderer === true
}

function rendererBinding(renderer: GradientRenderer): RendererBinding {
  if (isCommon(renderer)) {
    const backend = getRendererBackend(renderer)
    if (backend) return { kind: 'common', renderer, backend }
  } else if (
    'isWebGLRenderer' in renderer &&
    renderer.isWebGLRenderer === true
  ) {
    const gl = renderer.getContext()
    if (
      'texImage3D' in gl &&
      typeof gl.texImage3D === 'function' &&
      !gl.isContextLost()
    )
      return { kind: 'classic', renderer, backend: 'webgl2' }
  }
  throw Object.assign(
    new Error(
      'ShaderGradient requires an initialized common renderer or a live classic WebGL2 renderer.'
    ),
    { code: 'unsupported-renderer' as const }
  )
}

function hostDevice(renderer: WebGPURenderer): HostDevice | undefined {
  const backend = renderer.backend
  if (!('device' in backend)) return undefined
  const device: unknown = backend.device
  if (
    typeof device !== 'object' ||
    device === null ||
    !('lost' in device) ||
    typeof device.lost !== 'object' ||
    device.lost === null ||
    !('then' in device.lost) ||
    typeof device.lost.then !== 'function' ||
    !('addEventListener' in device) ||
    typeof device.addEventListener !== 'function' ||
    !('removeEventListener' in device) ||
    typeof device.removeEventListener !== 'function'
  )
    return undefined
  return device as HostDevice
}

class Lifecycle implements CanvasLifecycleContext {
  private context = $state.raw<Threlte>()
  private selectedBinding = $state.raw<RendererBinding>()
  private measuredSize = $state.raw<{
    current: { width: number; height: number }
  }>()
  private measuredDpr = $state<number>()
  private halted = $state(false)
  private hostLifecycle = createLifecycle()
  private hostState = $state.raw<RendererState>(this.hostLifecycle.state)
  private users = 0
  private releaseTasks: Dispose | undefined
  private deferInvalidations = false
  private queueInvalidation: Dispose | undefined
  private controls: WorkRegistration[] = []
  private animations: WorkRegistration[] = []
  private listeners: FrameRegistration[] = []
  private readonly environmentListeners = new Set<
    (state: EnvironmentState) => void
  >()
  private environmentOwner: symbol | undefined
  private environment = $state.raw<EnvironmentState>({ status: 'disabled' })
  private replacement = $state.raw<RenderLease>()
  readonly settings: CanvasSettings
  readonly size: FrameSize

  constructor(
    private readonly input: CanvasContextInput,
    readonly rendererOwnership: 'canvas' | 'host' = 'canvas'
  ) {
    const self = this
    this.settings = {
      get pixelDensity() {
        if (rendererOwnership === 'host' && $effect.tracking())
          void self.measuredDpr
        return input.settings().pixelDensity
      },
      get portableTransmission() {
        return input.settings().portableTransmission
      },
      get fov() {
        return input.settings().fov
      },
      get envBasePath() {
        return input.settings().envBasePath
      },
      get respectReducedMotion() {
        return input.settings().respectReducedMotion
      },
    }
    this.size = {
      get width() {
        return $effect.tracking()
          ? (self.measuredSize?.current.width ?? 0)
          : (self.context?.size.current.width ?? 0)
      },
      get height() {
        return $effect.tracking()
          ? (self.measuredSize?.current.height ?? 0)
          : (self.context?.size.current.height ?? 0)
      },
      get dpr() {
        if ($effect.tracking()) void self.measuredDpr
        return (
          self.context?.renderer.getPixelRatio() ?? self.settings.pixelDensity
        )
      },
      get bufferWidth() {
        if (self.rendererOwnership === 'host') {
          if ($effect.tracking()) self.measuredSize?.current
          return self.context?.canvas.width ?? 0
        }
        return self.size.width > 0
          ? Math.max(1, Math.floor(self.size.width * self.size.dpr))
          : 0
      },
      get bufferHeight() {
        if (self.rendererOwnership === 'host') {
          if ($effect.tracking()) self.measuredSize?.current
          return self.context?.canvas.height ?? 0
        }
        return self.size.height > 0
          ? Math.max(1, Math.floor(self.size.height * self.size.dpr))
          : 0
      },
    }
  }

  get reducedMotion() {
    return this.input.reducedMotion()
  }
  get active() {
    return this.healthy() && this.input.active()
  }
  get canvas() {
    return this.healthy() ? this.context?.canvas : undefined
  }
  get renderer() {
    return this.healthy() ? this.context?.renderer : undefined
  }
  get binding() {
    return this.healthy() ? this.selectedBinding : undefined
  }
  get rendererState() {
    return this.input.rendererState?.() ?? this.hostState
  }
  get environmentState() {
    return this.environment
  }

  private healthy(): boolean {
    if (this.halted || !this.context || !this.selectedBinding) return false
    const status = this.rendererState.status
    if (status !== 'initialized' && status !== 'ready') return false
    const binding = this.selectedBinding
    return binding.kind === 'classic'
      ? !binding.renderer.getContext().isContextLost()
      : getRendererBackend(binding.renderer) === binding.backend
  }

  invalidate = () => {
    const context = this.context
    if (!context || !this.healthy()) return
    if (this.deferInvalidations) {
      this.queueInvalidation?.()
      return
    }
    context.invalidate()
    if (context.renderMode.current === 'manual') context.advance()
  }

  registerWork(phase: FramePhase, work: ScheduledWork): Dispose {
    const registration = { work, live: true }
    if (phase === 'controls') this.controls = [...this.controls, registration]
    else this.animations = [...this.animations, registration]
    this.invalidate()
    return () => {
      if (!registration.live) return
      registration.live = false
      if (phase === 'controls')
        this.controls = this.controls.filter((entry) => entry !== registration)
      else
        this.animations = this.animations.filter(
          (entry) => entry !== registration
        )
    }
  }

  replaceRender(owner: symbol, value: RenderReplacement): Dispose {
    const context = this.context
    if (!context || !this.healthy())
      throw new Error('Render replacement requires a live Canvas lifecycle.')
    if (this.replacement)
      throw new Error('Only one render replacement may own a Canvas.')
    const lease = {
      owner,
      value,
      previousAutoRender: context.autoRender.current,
      context,
    }
    this.replacement = lease
    context.autoRender.set(false)
    context.autoRenderTask.stop()
    this.invalidate()
    return () => this.releaseReplacement(lease)
  }

  private releaseReplacement(lease: RenderLease): void {
    if (this.replacement !== lease) return
    this.replacement = undefined
    const context = lease.context
    // A newer host decision is never overwritten, nor is its task restarted.
    if (!context.autoRender.current) {
      context.autoRender.set(lease.previousAutoRender)
      if (lease.previousAutoRender) context.autoRenderTask.start()
    }
    this.invalidate()
  }

  subscribeAfterRender(listener: (frame: CompletedFrame) => void): Dispose {
    const registration = { listener, live: true }
    this.listeners = [...this.listeners, registration]
    return () => {
      if (!registration.live) return
      registration.live = false
      this.listeners = this.listeners.filter((entry) => entry !== registration)
    }
  }

  setEnvironmentState(
    owner: symbol,
    state: EnvironmentState | undefined
  ): void {
    if (state === undefined) {
      if (this.environmentOwner !== owner) return
      this.environmentOwner = undefined
      this.environment = { status: 'disabled' }
    } else {
      if (
        this.environmentOwner !== undefined &&
        this.environmentOwner !== owner
      )
        throw new Error(
          'Only one managed gradient may own Canvas environment state.'
        )
      if (this.environmentOwner === owner && this.environment === state) return
      this.environmentOwner = owner
      this.environment = state
    }
    const current = this.environment
    for (const listener of this.environmentListeners) {
      if (this.environment !== current) break
      listener(current)
    }
  }

  subscribeEnvironment(listener: (state: EnvironmentState) => void): Dispose {
    this.environmentListeners.add(listener)
    listener(this.environment)
    return () => {
      this.environmentListeners.delete(listener)
    }
  }

  reportError = (error: GradientError) => {
    if (
      error.code === 'renderer' ||
      error.code === 'context-lost' ||
      error.code === 'unsupported-renderer' ||
      error.code === 'unsupported-webgl'
    ) {
      this.halted = true
      const owner = this.input.rendererOwner?.()
      if (owner) {
        owner.reportError(error)
        return
      }
      this.hostLifecycle.dispatch(
        error.code === 'context-lost'
          ? { type: 'lose', token: this.hostLifecycle.token, error }
          : {
              type: 'fail',
              token: this.hostLifecycle.token,
              error,
              unsupported:
                error.code === 'unsupported-renderer' ||
                error.code === 'unsupported-webgl',
            }
      )
    }
    this.input.onError()?.(error)
  }

  private dispatch(
    collection: WorkRegistration[],
    delta: number,
    wasActive: boolean
  ): boolean {
    this.deferInvalidations = false
    if (
      !this.active ||
      this.reducedMotion ||
      this.size.width <= 0 ||
      this.size.height <= 0
    )
      return false
    let advancing = false
    for (let index = 0; index < collection.length; index += 1) {
      if (!this.active || this.reducedMotion) break
      const registration = collection[index]
      if (!registration.live || !registration.work.active()) continue
      advancing = true
      try {
        registration.work.tick(wasActive ? delta : 0)
        this.invalidate()
      } catch (cause) {
        this.reportError({
          code: 'renderer',
          message: 'Canvas scheduled work failed.',
          cause,
        })
        break
      }
    }
    return advancing && this.active
  }

  accepts(context: Threlte): boolean {
    return this.context
      ? this.context.renderer === context.renderer
      : this.rendererOwnership === 'host' ||
          this.input.rendererOwner?.()?.renderer === context.renderer
  }

  bind(context: Threlte): Dispose {
    if (this.context) {
      if (this.context.renderer !== context.renderer)
        throw new Error(
          'A Canvas lifecycle cannot bind to another native root.'
        )
      this.users += 1
      return this.bindingRelease(this.context)
    }
    const binding = rendererBinding(context.renderer)
    this.context = context
    this.selectedBinding = binding
    this.halted = false
    this.users = 1
    this.deferInvalidations = false
    this.releaseTasks = $effect.root(() => {
      this.measuredSize = fromStore(context.size)
      this.hostLifecycle = createLifecycle()
      const unsubscribe = this.hostLifecycle.subscribe((state) => {
        this.hostState = state
      })
      if (this.rendererOwnership === 'host') {
        this.hostLifecycle.dispatch({ type: 'initialize' })
        this.hostLifecycle.dispatch({
          type: 'initialized',
          token: this.hostLifecycle.token,
          backend: binding.backend,
        })
      }
      const frameEvent = {
        type: 'frame' as const,
        token: this.hostLifecycle.token,
      }
      let invalidationQueued = false
      const flushInvalidation = () => {
        invalidationQueued = false
        if (this.context !== context || !this.healthy()) return
        this.deferInvalidations = false
        context.invalidate()
        if (context.renderMode.current === 'manual') context.advance()
      }
      this.queueInvalidation = () => {
        if (invalidationQueued) return
        invalidationQueued = true
        queueMicrotask(flushInvalidation)
      }
      let controlsActive = false
      let animationsActive = false
      const controls = useTask(
        (delta) => {
          controlsActive = this.dispatch(this.controls, delta, controlsActive)
        },
        { stage: context.mainStage, autoInvalidate: false }
      )
      useTask(
        (delta) => {
          animationsActive = this.dispatch(
            this.animations,
            delta,
            animationsActive
          )
        },
        {
          stage: context.mainStage,
          after: controls.task,
          autoInvalidate: false,
        }
      )

      let completed = false
      let plainCounter = 0
      let sequence = 0
      const frame = { canvas: context.canvas, width: 0, height: 0, sequence: 0 }
      const plainTask = context.autoRenderTask
      const renderCounter = () =>
        binding.kind === 'classic'
          ? binding.renderer.info.render.frame
          : binding.renderer.info.render.calls
      useTask(
        () => {
          completed = false
          this.deferInvalidations = true
          plainCounter = renderCounter()
          if (this.rendererOwnership === 'canvas') {
            // Threlte has already performed its logical resize/DPR update. The
            // public owner reconciles minimum raster edges before any final pass.
            this.input.rendererOwner?.()?.resize(this.size)
          }
          // Threlte applies autoRender changes in an effect, after this turn.
          // Stop only the native task displaced by our selected replacement.
          if (
            this.rendererOwnership === 'canvas' ||
            (this.replacement && !context.autoRender.current)
          ) {
            plainTask.stop()
          }
        },
        { stage: context.renderStage, before: plainTask, autoInvalidate: false }
      )
      const selected = useTask(
        (delta) => {
          if (!this.healthy() || this.size.width <= 0 || this.size.height <= 0)
            return
          const lease = this.replacement
          if (
            this.rendererOwnership === 'host' &&
            (!lease ||
              context.autoRender.current ||
              renderCounter() !== plainCounter)
          )
            return
          try {
            if (lease) lease.value.render(delta)
            else context.renderer.render(context.scene, context.camera.current)
            completed =
              this.healthy() &&
              this.context === context &&
              this.replacement === lease &&
              context.renderer.getRenderTarget() === null &&
              (binding.kind === 'classic' ||
                binding.renderer.getOutputRenderTarget() === null)
          } catch (cause) {
            this.reportError({
              code: 'renderer',
              message: 'Canvas selected rendering failed to complete a frame.',
              cause,
            })
          }
        },
        { stage: context.renderStage, after: plainTask, autoInvalidate: false }
      )
      useTask(
        () => {
          if (
            this.rendererOwnership === 'host' &&
            !this.replacement &&
            context.autoRender.current &&
            renderCounter() !== plainCounter &&
            context.renderer.getRenderTarget() === null &&
            (binding.kind === 'classic' ||
              binding.renderer.getOutputRenderTarget() === null)
          )
            completed = true
          if (!completed || !this.healthy() || this.context !== context) return
          completed = false
          if (
            this.size.width <= 0 ||
            this.size.height <= 0 ||
            context.canvas.width <= 0 ||
            context.canvas.height <= 0
          )
            return
          const owner = this.input.rendererOwner?.()
          if (
            owner
              ? !owner.completeFrame()
              : !this.hostLifecycle.dispatch(frameEvent)
          )
            return
          if (!this.healthy() || this.context !== context) return
          frame.width = context.canvas.width
          frame.height = context.canvas.height
          frame.sequence = ++sequence
          const listeners = this.listeners
          for (let index = 0; index < listeners.length; index += 1) {
            if (!this.healthy() || this.context !== context) break
            const registration = listeners[index]
            if (!registration.live) continue
            try {
              registration.listener(frame)
            } catch (cause) {
              // A completed-frame consumer is not part of graphics execution.
              // Preserve arbitrary thrown values without retiring its producer.
              queueMicrotask(() => {
                throw cause
              })
            }
          }
        },
        {
          stage: context.renderStage,
          after: [plainTask, selected.task],
          autoInvalidate: false,
        }
      )

      $effect(() => {
        this.input.active()
        this.input.reducedMotion()
        this.settings.pixelDensity
        this.settings.fov
        void this.measuredDpr
        this.measuredSize?.current
        this.invalidate()
      })
      let observing = this.rendererOwnership === 'host'
      const lost = () => {
        if (observing && this.context === context)
          this.reportError({
            code: 'context-lost',
            message: 'The borrowed Canvas rendering context was lost.',
          })
      }
      const device =
        observing && binding.kind === 'common' && binding.backend === 'webgpu'
          ? hostDevice(binding.renderer)
          : undefined
      const deviceError = (event: Event) => {
        if (observing && this.context === context)
          this.reportError({
            code: 'renderer',
            message: 'The borrowed GPU device reported an uncaptured error.',
            cause: event,
          })
      }
      if (observing) context.canvas.addEventListener('webglcontextlost', lost)
      device?.addEventListener('uncapturederror', deviceError)
      if (device)
        void Promise.resolve(device.lost).then(
          (cause) => {
            if (observing && this.context === context)
              this.reportError({
                code: 'context-lost',
                message: 'The borrowed GPU device was lost.',
                cause,
              })
          },
          (cause) => {
            if (observing && this.context === context)
              this.reportError({
                code: 'renderer',
                message: 'The borrowed GPU device loss observation rejected.',
                cause,
              })
          }
        )
      // fromStore defers its final unsubscribe by a microtask. Own this public
      // subscription directly so its toStore root is destroyed synchronously
      // before the native context and its DPR option deriveds are destroyed.
      const unsubscribeDpr = context.dpr.subscribe((value) => {
        this.measuredDpr = value
      })
      return () => {
        unsubscribeDpr()
        observing = false
        context.canvas.removeEventListener('webglcontextlost', lost)
        device?.removeEventListener('uncapturederror', deviceError)
        unsubscribe()
      }
    })
    return this.bindingRelease(context)
  }

  private bindingRelease(context: Threlte): Dispose {
    let live = true
    return () => {
      if (!live) return
      live = false
      if (this.context !== context) return
      this.users -= 1
      if (this.users === 0) this.unbind(context)
    }
  }

  releaseRenderer(renderer: GradientRenderer): void {
    if (this.context?.renderer === renderer) this.unbind(this.context)
  }

  private unbind(context: Threlte): void {
    if (this.context !== context) return
    const lease = this.replacement
    if (lease?.context === context) this.releaseReplacement(lease)
    this.context = undefined
    this.selectedBinding = undefined
    this.releaseTasks?.()
    this.releaseTasks = undefined
    this.measuredSize = undefined
    this.measuredDpr = undefined
    this.deferInvalidations = false
    this.queueInvalidation = undefined
    this.users = 0
  }
}

export function createCanvasContext(
  input: CanvasContextInput
): CanvasLifecycleContext {
  return new Lifecycle(input)
}

export function releaseCanvasRenderer(
  context: CanvasLifecycleContext,
  renderer: GradientRenderer
): void {
  if (context instanceof Lifecycle) context.releaseRenderer(renderer)
}

export function provideCanvasContext(
  context: CanvasLifecycleContext
): CanvasLifecycleContext {
  return writeContext(context)
}

export function getCanvasContext(): CanvasLifecycleContext | undefined {
  try {
    return readContext()
  } catch {
    return undefined
  }
}

export function useCanvasLifecycle(): CanvasLifecycleContext {
  let context: Threlte
  try {
    context = useThrelte<GradientRenderer>()
  } catch (cause) {
    const error: GradientError = {
      code: 'missing-context',
      message:
        'ShaderGradient scene components require a native Threlte Canvas (or ShaderGradientCanvas).',
      cause,
    }
    getCanvasContext()?.reportError(error)
    throw Object.assign(new Error(error.message, { cause }), {
      code: error.code,
    })
  }
  const inherited = getCanvasContext()
  const registry = useThrelteUserContext(
    namespace,
    () => {
      if (inherited instanceof Lifecycle && inherited.accepts(context))
        return { lifecycle: inherited }
      const hostCamera = fromStore(context.camera)
      const settings: CanvasSettings = {
        get pixelDensity() {
          return context.renderer.getPixelRatio()
        },
        get fov() {
          const camera = (
            $effect.tracking() ? hostCamera.current : context.camera.current
          ) as PerspectiveCamera
          return camera.isPerspectiveCamera ? camera.fov : 45
        },
        envBasePath: defaultEnvBasePath,
        respectReducedMotion: false,
      }
      return {
        lifecycle: new Lifecycle(
          {
            settings: () => settings,
            active: () => true,
            reducedMotion: () => false,
            onError: () => undefined,
          },
          'host'
        ),
      }
    },
    { existing: 'skip' }
  )
  const lifecycle = registry.lifecycle
  provideCanvasContext(lifecycle)
  const release = lifecycle.bind(context)
  onDestroy(release)
  return lifecycle
}

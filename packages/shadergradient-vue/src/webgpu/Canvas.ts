import { TresCanvas, useTresContext } from '@tresjs/core/webgpu'
import type { TresContext, TresRendererSetupContext } from '@tresjs/core/webgpu'
import { defaultEnvBasePath } from '@shadergradient/core'
import type { GradientError } from '@shadergradient/core'
import { createRendererOwner } from '@shadergradient/three'
import type {
  CanvasSettings,
  RendererOwner,
  RendererState,
} from '@shadergradient/three'
import {
  LinearSRGBColorSpace,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
} from 'three/webgpu'
import type { WebGPURenderer } from 'three/webgpu'
import {
  ErrorCodes,
  callWithAsyncErrorHandling,
  computed,
  defineComponent,
  h,
  getCurrentInstance,
  handleError,
  markRaw,
  mergeProps,
  onBeforeUnmount,
  onErrorCaptured,
  onMounted,
  shallowRef,
  unref,
  watch,
} from 'vue'
import type { PropType, ShallowRef, SlotsType } from 'vue'
import { ShaderGradient } from './Gradient'
import {
  createCanvasBridge,
  gradientError,
  provideGradientCanvas,
} from './context'
import type { CanvasBridge } from './context'
import type {
  BackendPreference,
  CanvasFallbackState,
  ShaderGradientCanvasSlots,
} from './types'

const deferred: RendererState = Object.freeze({
  status: 'deferred',
  generation: 0,
})

type EventHandler<T> = ((value: T) => unknown) | ((value: T) => unknown)[]

interface CanvasSession {
  key: number
  enabled: ShallowRef<boolean>
  state: ShallowRef<RendererState>
  stateErrors: WeakSet<GradientError>
  owner: RendererOwner
  settings: CanvasSettings
  active(): boolean
  reducedMotion(): boolean
  error(error: GradientError): void
  consumerError(cause: unknown): void
  root?: TresContext
  canvas?: HTMLCanvasElement
  bridge?: CanvasBridge
  releaseSizing?: () => void
  initializationLoopStopped: boolean
  retirement?: Promise<void>
}

interface SizingSignal {
  correct: ((receiver: WebGPURenderer) => void) | undefined
}

function createSizingCallback(
  previous: WebGPURenderer['setSize'],
  signal: SizingSignal
): WebGPURenderer['setSize'] {
  return function (this: WebGPURenderer, width, height, updateStyle) {
    const result = previous.call(this, width, height, updateStyle)
    // Tres inspects raster dimensions synchronously to mount native slots.
    // Keep positive subpixel CSS layouts drawable without faking CSS size or
    // creating/acquiring a second context on this canvas.
    signal.correct?.(this)
    return result
  }
}

function resumeInitializedLoop(session: CanvasSession): void {
  const root = session.root
  const state = session.owner.state
  if (
    !session.initializationLoopStopped ||
    !session.enabled.value ||
    !root ||
    !session.bridge ||
    (state.status !== 'initialized' && state.status !== 'ready') ||
    state.generation !== session.state.value.generation ||
    session.owner.renderer !== root.renderer.instance ||
    session.bridge.lifecycle.renderer !== session.owner.renderer ||
    !(session.bridge.lifecycle.size.width > 0) ||
    !(session.bridge.lifecycle.size.height > 0)
  )
    return
  // Resume only the owned driver which our initialization gate stopped.
  // Public start queues its normal native cycle; it does not render here.
  session.initializationLoopStopped = false
  if (!root.renderer.loop.isActive.value) root.renderer.loop.start()
  session.bridge.invalidate()
}

// Slot invocation also needs a descendant component: a component's own
// onErrorCaptured hook does not intercept exceptions in its own render.
const NativeSceneChildren = /*#__PURE__*/ defineComponent({
  name: 'ShaderGradientNativeTresSceneChildren',
  setup(_props, { slots }) {
    return () => slots.default?.()
  },
})

const NativeScene = /*#__PURE__*/ defineComponent({
  name: 'ShaderGradientNativeTresScene',
  props: {
    session: { type: Object as PropType<CanvasSession>, required: true },
  },
  setup(props, { slots }) {
    const root = useTresContext()
    const session = props.session
    session.root = root
    const owner = session.owner
    const generation = owner.state.generation
    onErrorCaptured((cause, instance, info) => {
      if (
        instance?.$?.type === ShaderGradient &&
        (info === 'component event handler' ||
          info === 'https://vuejs.org/error-reference/#runtime-6')
      ) {
        // Vue's real emit owns listener arrays, .once and async rejections, but
        // Tres's isolated scene root cannot bubble them to the consumer app.
        // Forward only Gradient listener failures, not native scene failures.
        session.consumerError(cause)
        return false
      }
      const state = owner.state
      if (
        session.enabled.value &&
        session.owner === owner &&
        state.generation === generation &&
        (state.status === 'initialized' || state.status === 'ready')
      )
        owner.reportError(gradientError('Native Tres scene failed.', cause))
      return false
    })
    const bridge = createCanvasBridge(root, {
      owner: session.owner,
      canvas: session.canvas,
      rendererState: () => session.state.value,
      settings: session.settings,
      active: session.active,
      reducedMotion: session.reducedMotion,
      reportError: session.error,
    })
    session.bridge = bridge
    provideGradientCanvas(bridge.lifecycle, bridge.sceneContext)
    onBeforeUnmount(() => bridge.dispose())
    resumeInitializedLoop(session)
    return () => {
      const status = session.state.value.status
      return session.enabled.value &&
        (status === 'initialized' || status === 'ready')
        ? h(NativeSceneChildren, null, { default: () => slots.default?.() })
        : null
    }
  },
})

const NativeCanvas = /*#__PURE__*/ defineComponent({
  name: 'ShaderGradientNativeTresCanvas',
  props: {
    session: { type: Object as PropType<CanvasSession>, required: true },
  },
  setup(props, { slots }) {
    const session = props.session
    const camera = markRaw(
      new PerspectiveCamera(session.settings.fov, 1, 0.1, 1000)
    )
    camera.position.set(3, 3, 3)
    camera.lookAt(0, 0, 0)
    let factoryUsed = false

    const factory = ({ canvas, sizes }: TresRendererSetupContext) => {
      if (factoryUsed)
        throw gradientError(
          'Tres requested a second renderer for one Canvas generation.'
        )
      factoryUsed = true
      const element = unref(canvas)
      session.canvas = element
      const initialization = session.owner.initialize(element)
      // The owner and Tres await the same real renderer's guarded init. Observe
      // the owner promise immediately; only its state/error callbacks publish.
      void initialization.catch(() => {})
      const renderer = session.owner.renderer
      if (!renderer) {
        const state = session.owner.state
        throw 'error' in state
          ? state.error
          : gradientError(
              'Renderer construction did not produce a native renderer.'
            )
      }

      const originalSetSize = renderer.setSize
      const sizeDescriptor = Object.getOwnPropertyDescriptor(
        renderer,
        'setSize'
      )
      let correcting = false
      const size = {
        width: 0,
        height: 0,
        dpr: 1,
        bufferWidth: 0,
        bufferHeight: 0,
      }
      const correctSize = () => {
        if (correcting) return
        correcting = true
        try {
          const width = sizes.width.value
          const height = sizes.height.value
          const actualDpr = renderer.getPixelRatio()
          const dpr =
            Number.isFinite(actualDpr) && actualDpr > 0 ? actualDpr : 1
          size.width = Number.isFinite(width) ? Math.max(0, width) : 0
          size.height = Number.isFinite(height) ? Math.max(0, height) : 0
          size.dpr = dpr
          size.bufferWidth =
            size.width > 0 ? Math.max(1, Math.floor(size.width * dpr)) : 0
          size.bufferHeight =
            size.height > 0 ? Math.max(1, Math.floor(size.height * dpr)) : 0
          session.owner.resize(size)
          session.bridge?.invalidate()
          resumeInitializedLoop(session)
        } finally {
          correcting = false
        }
      }
      const signal: SizingSignal = {
        correct: (receiver) => {
          if (receiver === renderer) correctSize()
        },
      }
      const sized = createSizingCallback(originalSetSize, signal)
      Object.defineProperty(renderer, 'setSize', {
        configurable: true,
        writable: true,
        value: sized,
      })
      const stopSizing = watch(
        [
          sizes.width,
          sizes.height,
          () => session.settings.pixelDensity,
          () =>
            session.state.value.status === 'initialized' ||
            session.state.value.status === 'ready',
        ],
        correctSize,
        { immediate: true, flush: 'post' }
      )
      session.releaseSizing = () => {
        signal.correct = undefined
        stopSizing()
        const current = Object.getOwnPropertyDescriptor(renderer, 'setSize')
        if (!current || !('value' in current) || current.value !== sized) return
        if (current.configurable && current.writable && !current.enumerable) {
          if (sizeDescriptor)
            Object.defineProperty(renderer, 'setSize', sizeDescriptor)
          else Reflect.deleteProperty(renderer, 'setSize')
        } else if (current.configurable || current.writable) {
          Object.defineProperty(renderer, 'setSize', { value: originalSetSize })
        }
      }
      return markRaw(renderer)
    }

    watch(
      () => session.settings.fov,
      (fov) => {
        camera.fov = fov
        const width = session.root?.sizes.width.value
        const height = session.root?.sizes.height.value
        if (width && height) camera.aspect = width / height
        camera.updateProjectionMatrix()
        // A watchEffect would also track Tres's pending-frame state read by
        // invalidate(), feeding completed frames back into perpetual demand.
        session.bridge?.invalidate()
      },
      { immediate: true }
    )
    onErrorCaptured((cause) => {
      if (session.enabled.value)
        session.owner.reportError(
          gradientError('Native Tres scene failed.', cause)
        )
      return false
    })
    return () =>
      !session.enabled.value && !factoryUsed
        ? null
        : h(
            TresCanvas,
            {
              renderer: factory,
              camera,
              dpr: session.settings.pixelDensity,
              renderMode: 'on-demand',
              // Preserve the shared renderer's transparent clear; Tres defaults
              // to opaque black, which also changes physical glass transmission.
              clearAlpha: 0,
              toneMapping: NoToneMapping,
              shadowMapType: PCFShadowMap,
              outputColorSpace: LinearSRGBColorSpace,
              style: {
                visibility: session.enabled.value ? 'visible' : 'hidden',
                pointerEvents: 'inherit',
              },
              onReady: (root: TresContext) => {
                session.root = root
                const state = session.owner.state
                if (
                  !session.enabled.value ||
                  (state.status !== 'initialized' && state.status !== 'ready')
                ) {
                  root.renderer.loop.stop()
                  if (
                    session.enabled.value &&
                    (state.status === 'deferred' ||
                      state.status === 'initializing')
                  )
                    session.initializationLoopStopped = true
                  return
                }
                // Native onReady means init + dimensions, never final-frame readiness.
                resumeInitializedLoop(session)
                session.bridge?.invalidate()
              },
              onError: (cause: Error) => {
                if (session.enabled.value)
                  session.owner.reportError(
                    gradientError('Tres renderer initialization failed.', cause)
                  )
              },
            },
            {
              default: () => {
                const state = session.state.value
                // Slot invocation may precede asynchronous native init. Keep
                // this gate reactive instead of permanently dropping the scene
                // from a setup-time readiness decision.
                return session.enabled.value &&
                  state.generation === session.owner.state.generation &&
                  (state.status === 'initialized' || state.status === 'ready')
                  ? h(
                      NativeScene,
                      { key: state.generation, session },
                      { default: () => slots.default?.() }
                    )
                  : null
              },
            }
          )
  },
})

export const ShaderGradientCanvas = /*#__PURE__*/ defineComponent({
  name: 'ShaderGradientCanvas',
  inheritAttrs: false,
  slots: Object as SlotsType<ShaderGradientCanvasSlots>,
  props: {
    backend: { type: String as PropType<BackendPreference>, default: 'auto' },
    pixelDensity: { type: Number, default: 1 },
    fov: { type: Number, default: 45 },
    pointerEvents: {
      type: String as PropType<'none' | 'auto'>,
      default: 'none',
    },
    envBasePath: { type: String, default: defaultEnvBasePath },
    respectReducedMotion: { type: Boolean, default: true },
    portableTransmission: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    lazyLoad: { type: Boolean, default: true },
    threshold: { type: Number, default: 0 },
    rootMargin: { type: String, default: '0px' },
    preserveDrawingBuffer: { type: Boolean, default: false },
    powerPreference: {
      type: String as PropType<WebGLPowerPreference>,
      default: 'default',
    },
    // Keep listeners out of runtime emits so listener-only replacements update
    // these props before teardown captures the final observers.
    onRendererState: [Function, Array] as PropType<EventHandler<RendererState>>,
    onRendererStateOnce: [Function, Array] as PropType<
      EventHandler<RendererState>
    >,
    onError: [Function, Array] as PropType<EventHandler<GradientError>>,
    onErrorOnce: [Function, Array] as PropType<EventHandler<GradientError>>,
  },
  setup(props, { attrs, slots, expose }) {
    const wrapper = shallowRef<HTMLDivElement>()
    const mounted = shallowRef(false)
    const visible = shallowRef(false)
    const motion = shallowRef(false)
    const state = shallowRef<RendererState>(deferred)
    let notifiedState: RendererState | undefined
    const current = shallowRef<CanvasSession>()
    let disposed = false
    let revision = 0
    let nextKey = 0
    let observer: IntersectionObserver | undefined
    const eventOwner = getCurrentInstance()
    const retirements = new Set<Promise<void>>()
    const retirementErrors = new Set<GradientError>()
    const notifiedRetirementErrors = new WeakSet<GradientError>()
    let retirementStateObserver: EventHandler<RendererState> | undefined
    let retirementErrorObserver: EventHandler<GradientError> | undefined
    let retirementStateOnceObserver: EventHandler<RendererState> | undefined
    let retirementErrorOnceObserver: EventHandler<GradientError> | undefined
    const notifiedOnce = { rendererState: false, error: false }
    let media: MediaQueryList | undefined
    const settings: CanvasSettings = {
      get pixelDensity() {
        return Number.isFinite(props.pixelDensity) && props.pixelDensity > 0
          ? props.pixelDensity
          : 1
      },
      get fov() {
        return Number.isFinite(props.fov) && props.fov > 0 && props.fov < 180
          ? props.fov
          : 45
      },
      get envBasePath() {
        return props.envBasePath
      },
      get respectReducedMotion() {
        return props.respectReducedMotion
      },
      get portableTransmission() {
        return props.portableTransmission
      },
    }
    const eligible = computed(
      () => mounted.value && (!props.lazyLoad || visible.value)
    )

    function deliverEvent(
      event: 'rendererState' | 'error',
      value: RendererState | GradientError
    ): void {
      const handler =
        event === 'rendererState'
          ? disposed
            ? retirementStateObserver
            : props.onRendererState
          : disposed
            ? retirementErrorObserver
            : props.onError
      const onceHandler =
        event === 'rendererState'
          ? disposed
            ? retirementStateOnceObserver
            : props.onRendererStateOnce
          : disposed
            ? retirementErrorOnceObserver
            : props.onErrorOnce
      try {
        if (handler)
          callWithAsyncErrorHandling(
            handler,
            eventOwner,
            ErrorCodes.COMPONENT_EVENT_HANDLER,
            [value]
          )
        if (onceHandler && !notifiedOnce[event]) {
          notifiedOnce[event] = true
          callWithAsyncErrorHandling(
            onceHandler,
            eventOwner,
            ErrorCodes.COMPONENT_EVENT_HANDLER,
            [value]
          )
        }
      } catch (cause) {
        // Keep an unhandled consumer exception outside RendererOwner's graphics
        // callbacks. This schedules the original error, never a retirement ack.
        queueMicrotask(() => {
          throw cause
        })
      }
    }

    function emitState(next: RendererState): void {
      if (
        next.status === 'disposed' &&
        (retirements.size || retirementErrors.size)
      )
        return
      const previous = notifiedState
      state.value = next
      if (
        previous?.status === next.status &&
        previous.generation === next.generation &&
        previous.backend === next.backend &&
        previous.error === next.error
      )
        return
      notifiedState = next
      deliverEvent('rendererState', next)
    }

    function notifyRetirement(): void {
      if (retirements.size || current.value?.enabled.value) return
      if (retirementErrors.size) {
        for (const error of retirementErrors) {
          if (notifiedRetirementErrors.has(error)) continue
          notifiedRetirementErrors.add(error)
          deliverEvent('error', error)
          if (current.value?.enabled.value) return
        }
        return
      }
      const snapshot = current.value?.state.value
      if (snapshot?.status === 'disposed') emitState(snapshot)
    }

    function rendererError(
      session: CanvasSession | undefined,
      error: GradientError
    ): void {
      const snapshot = session?.owner.state
      // The owner first publishes its real render/init/loss error snapshot.
      // A later distinct error while that owner is stopped is native cleanup,
      // not a second current rendering failure or a successor's Source error.
      if (
        session &&
        !session.stateErrors.has(error) &&
        (session.retirement ||
          snapshot?.status === 'retiring' ||
          snapshot?.status === 'error' ||
          snapshot?.status === 'unsupported' ||
          snapshot?.status === 'lost')
      ) {
        retirementErrors.add(error)
        return
      }
      if (!session || (current.value === session && session.enabled.value))
        deliverEvent('error', error)
    }

    function retire(session: CanvasSession): Promise<void> {
      if (session.retirement) return session.retirement
      let resolve!: () => void
      let reject!: (cause: unknown) => void
      const retirement = new Promise<void>((accept, decline) => {
        resolve = accept
        reject = decline
      })
      session.retirement = retirement
      retirements.add(retirement)
      void retirement.catch(() => {})
      session.enabled.value = false
      session.bridge?.stop()
      session.root?.renderer.loop.stop()
      // Register before owner.dispose synchronously publishes retiring. Native
      // initialization, base disposal and our owned cleanup all precede the ack.
      const completion = session.owner.dispose().finally(() => {
        session.bridge?.dispose()
        session.releaseSizing?.()
      })
      void completion.then(
        () => {
          retirements.delete(retirement)
          resolve()
          notifyRetirement()
        },
        (cause: unknown) => {
          const error =
            typeof cause === 'object' &&
            cause !== null &&
            'code' in cause &&
            'message' in cause &&
            typeof cause.code === 'string' &&
            typeof cause.message === 'string'
              ? (cause as GradientError)
              : gradientError('Native Canvas retirement failed.', cause)
          retirementErrors.add(error)
          retirements.delete(retirement)
          reject(cause)
          notifyRetirement()
        }
      )
      return retirement
    }

    async function reconcile(): Promise<void> {
      const request = ++revision
      const previous = current.value
      if (previous) {
        try {
          await retire(previous)
        } catch {
          // The owner has reported the original typed disposal failure.
        }
        if (request !== revision || disposed) return
        if (current.value === previous) current.value = undefined
      }
      if (disposed || request !== revision) return
      if (!eligible.value) {
        state.value = deferred
        return
      }
      const rendererState = shallowRef<RendererState>(deferred)
      let session: CanvasSession | undefined
      const owner = createRendererOwner({
        backend: props.backend,
        preserveDrawingBuffer: props.preserveDrawingBuffer,
        powerPreference: props.powerPreference,
        onState: (next) => {
          rendererState.value = next
          // Commit the session before its initial deferred notification can
          // synchronously reconfigure or remove this Canvas.
          if (!session) return
          if (
            next.status === 'error' ||
            next.status === 'unsupported' ||
            next.status === 'lost'
          )
            session?.stateErrors.add(next.error)
          if (next.status === 'retiring' && session && !session.retirement) {
            const recover =
              session.enabled.value &&
              current.value === session &&
              eligible.value &&
              !disposed
            const retiring = session
            void retire(retiring).then(
              () => {
                if (
                  recover &&
                  !disposed &&
                  current.value === retiring &&
                  eligible.value
                )
                  void reconcile()
              },
              () => {}
            )
          }
          if (next.status !== 'disposed' && current.value === session)
            emitState(next)
          if (
            next.status === 'error' ||
            next.status === 'unsupported' ||
            next.status === 'lost' ||
            next.status === 'retiring' ||
            next.status === 'disposed'
          ) {
            session?.bridge?.stop()
            session?.root?.renderer.loop.stop()
            session?.releaseSizing?.()
          }
          if (next.status === 'disposed') notifyRetirement()
        },
        onError: (error) => {
          rendererError(session, error)
        },
      })
      session = {
        key: ++nextKey,
        enabled: shallowRef(true),
        state: rendererState,
        stateErrors: new WeakSet(),
        owner,
        settings,
        initializationLoopStopped: false,
        active: () => props.active,
        reducedMotion: () => props.respectReducedMotion && motion.value,
        error: (error) => {
          rendererError(session, error)
        },
        consumerError: (cause) => {
          try {
            handleError(cause, eventOwner, ErrorCodes.COMPONENT_EVENT_HANDLER)
          } catch (unhandled) {
            // An unhandled public-boundary error must not reenter Tres's
            // graphics boundary or interrupt the current native frame.
            queueMicrotask(() => {
              throw unhandled
            })
          }
        },
      }
      if (disposed || request !== revision) {
        void retire(session).catch(() => {})
        return
      }
      current.value = session
      if (!disposed && request === revision && current.value === session)
        emitState(session.state.value)
    }

    const stopGeneration = watch(
      [
        eligible,
        () => props.backend,
        () => props.preserveDrawingBuffer,
        () => props.powerPreference,
      ],
      () => {
        void reconcile()
      },
      { flush: 'sync' }
    )
    const stopObserver = watch(
      [
        mounted,
        wrapper,
        () => props.lazyLoad,
        () => props.threshold,
        () => props.rootMargin,
      ],
      () => {
        observer?.disconnect()
        observer = undefined
        if (!mounted.value || !wrapper.value) return
        if (!props.lazyLoad || typeof IntersectionObserver === 'undefined') {
          visible.value = true
          return
        }
        const threshold =
          Number.isFinite(props.threshold) &&
          props.threshold >= 0 &&
          props.threshold <= 1
            ? props.threshold
            : 0
        try {
          const selected = new IntersectionObserver(
            (entries) => {
              if (observer !== selected || disposed) return
              const entry = entries[entries.length - 1]
              if (entry) visible.value = entry.isIntersecting
            },
            { threshold, rootMargin: props.rootMargin }
          )
          observer = selected
          selected.observe(wrapper.value)
        } catch (cause) {
          // Invalid observer options are not renderer/backend capability errors.
          deliverEvent(
            'error',
            gradientError('Canvas visibility observation failed.', cause)
          )
          visible.value = true
        }
      },
      { flush: 'post' }
    )
    const motionChange = () => {
      motion.value = media?.matches ?? false
    }
    onMounted(() => {
      if (typeof window.matchMedia === 'function') {
        media = window.matchMedia('(prefers-reduced-motion: reduce)')
        motionChange()
        media.addEventListener('change', motionChange)
      }
      mounted.value = true
    })
    onBeforeUnmount(() => {
      retirementStateObserver = props.onRendererState
      retirementErrorObserver = props.onError
      retirementStateOnceObserver = props.onRendererStateOnce
      retirementErrorOnceObserver = props.onErrorOnce
      disposed = true
      revision++
      stopGeneration()
      stopObserver()
      observer?.disconnect()
      media?.removeEventListener('change', motionChange)
      const session = current.value
      if (session) void retire(session).catch(() => {})
      else notifyRetirement()
    })
    expose({
      get lifecycle() {
        return current.value?.bridge?.lifecycle
      },
      get rendererState() {
        return state.value
      },
    })

    const fallback = computed<CanvasFallbackState | undefined>(() => {
      const value = state.value
      if (!mounted.value || !eligible.value) return { status: 'deferred' }
      if (value.status === 'unsupported')
        return { status: 'unsupported', error: value.error }
      if (value.status === 'error' || value.status === 'lost')
        return { status: 'error', error: value.error }
      if (value.status === 'ready' && current.value?.enabled.value)
        return undefined
      return { status: 'loading' }
    })
    return () => {
      const session = current.value
      const placeholder = fallback.value
      return h(
        'div',
        mergeProps(
          {
            'aria-hidden': 'true',
            style: { pointerEvents: props.pointerEvents },
          },
          attrs,
          { ref: wrapper }
        ),
        [
          session
            ? h(
                NativeCanvas,
                { key: session.key, session },
                { default: () => slots.default?.() }
              )
            : null,
          placeholder ? slots.fallback?.({ state: placeholder }) : null,
        ]
      )
    }
  },
})

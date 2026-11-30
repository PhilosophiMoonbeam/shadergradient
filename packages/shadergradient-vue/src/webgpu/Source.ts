import type {
  Dispose,
  GradientError,
  GradientSourceHandle,
  ProducerToken,
  SourceState,
} from '@shadergradient/core'
import type {
  CanvasLifecycleContext,
  EnvironmentState,
  RendererState,
} from '@shadergradient/three'
import {
  ErrorCodes,
  callWithAsyncErrorHandling,
  computed,
  defineComponent,
  getCurrentInstance,
  h,
  mergeProps,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  watch,
} from 'vue'
import type { PropType, ShallowRef, SlotsType } from 'vue'
import { ShaderGradientCanvas } from './Canvas'
import { ShaderGradient } from './Gradient'
import { gradientError, useGradientCanvas } from './context'
import type {
  ManagedGradientProps,
  ShaderGradientSourceSlots,
  SourceOptions,
} from './types'

type SourceHandle = GradientSourceHandle<HTMLCanvasElement>
type EventHandler<T> = ((value: T) => unknown) | ((value: T) => unknown)[]

interface SourceBinding {
  source: SourceHandle
  token?: ProducerToken
  live: boolean
  attaching: boolean
  changingToken: boolean
  unsubscribe?: Dispose
}

interface SceneSubscription {
  lifecycle: CanvasLifecycleContext
  token: ProducerToken
  generation: number
  environment: EnvironmentState
  releaseEnvironment?: Dispose
  releaseFrames?: Dispose
}

interface SourceCanvasSession {
  key: number
  binding: SourceBinding
  live: boolean
  active: ShallowRef<boolean>
  backend: NonNullable<SourceOptions['canvas']>['backend']
  preserveDrawingBuffer: boolean | undefined
  powerPreference: WebGLPowerPreference | undefined
  retiredRenderer: boolean
  rendererState?: RendererState
  retiringState?: RendererState
  scene?: SceneSubscription
  failure?: GradientError
  environmentFailure?: GradientError
  sourceErrors: WeakSet<GradientError>
  canvasErrors: WeakSet<GradientError>
  gradientErrors: WeakSet<GradientError>
  gradient(): ManagedGradientProps | undefined
  elapsedTimeUpdated(elapsedTime: number): unknown
  connect(lifecycle: CanvasLifecycleContext): SceneSubscription | undefined
  disconnect(scene: SceneSubscription): void
  rendererStateChanged(state: RendererState): void
  canvasError(error: GradientError): void
  gradientError(error: GradientError): void
}

function sourceEdge(value: number | undefined): number {
  return Number.isFinite(value) && value! > 0
    ? Math.max(1, Math.round(value!))
    : 1024
}

function requestedDensity(value: number | undefined): number {
  return Number.isFinite(value) && value! > 0
    ? Math.min(2, Math.max(0.25, value!))
    : 1
}

function maximumEdge(value: number | undefined): number {
  return Number.isFinite(value) && value! > 0
    ? Math.min(4096, Math.max(1, Math.round(value!)))
    : 2048
}

function typedError(cause: unknown, message: string): GradientError {
  if (
    typeof cause === 'object' &&
    cause !== null &&
    'code' in cause &&
    'message' in cause &&
    typeof cause.code === 'string' &&
    typeof cause.message === 'string'
  )
    return cause as GradientError
  return gradientError(message, cause)
}

// This component is instantiated by Canvas's native scene slot, never alongside
// its DOM wrapper. Both the subscription and caller scene children therefore
// resolve the actual initialized Tres root and its public lifecycle context.
const SourceScene = /*#__PURE__*/ defineComponent({
  name: 'ShaderGradientSourceScene',
  props: {
    session: { type: Object as PropType<SourceCanvasSession>, required: true },
  },
  setup(props, { slots }) {
    const session = props.session
    let scene: SceneSubscription | undefined
    let elapsedHandler: ManagedGradientProps['onElapsedTimeUpdate']
    let elapsedForwarder: ManagedGradientProps['onElapsedTimeUpdate']
    const forwardElapsedTime = computed(() => {
      const handler = session.gradient()?.onElapsedTimeUpdate
      if (handler !== elapsedHandler) {
        elapsedHandler = handler
        elapsedForwarder = handler
          ? (elapsedTime) => session.elapsedTimeUpdated(elapsedTime)
          : undefined
      }
      return elapsedForwarder
    })
    try {
      scene = session.connect(useGradientCanvas())
    } catch (cause) {
      session.gradientError(
        typedError(cause, 'Native Tres source scene initialization failed.')
      )
    }
    onBeforeUnmount(() => {
      if (scene) session.disconnect(scene)
    })
    return () =>
      scene && session.live
        ? [
            h(ShaderGradient, {
              ...session.gradient(),
              mode: 'managed',
              onElapsedTimeUpdate: forwardElapsedTime.value,
              onError: session.gradientError,
            }),
            slots.default?.(),
          ]
        : null
  },
})

export const ShaderGradientSource = /*#__PURE__*/ defineComponent({
  name: 'ShaderGradientSource',
  inheritAttrs: false,
  slots: Object as SlotsType<ShaderGradientSourceSlots>,
  props: {
    source: { type: Object as PropType<SourceHandle>, required: true },
    gradient: Object as PropType<ManagedGradientProps>,
    canvas: Object as PropType<SourceOptions['canvas']>,
    width: Number,
    height: Number,
    pixelDensity: Number,
    maxDimension: Number,
    // Runtime emits would skip listener-only prop updates before retirement.
    onError: [Function, Array] as PropType<EventHandler<GradientError>>,
    onErrorOnce: [Function, Array] as PropType<EventHandler<GradientError>>,
  },
  setup(props, { attrs, slots }) {
    const state = shallowRef<SourceState>(props.source.state)
    const eventOwner = getCurrentInstance()
    const current = shallowRef<SourceCanvasSession>()
    const width = computed(() => sourceEdge(props.width))
    const height = computed(() => sourceEdge(props.height))
    const density = computed(() =>
      Math.min(
        requestedDensity(props.pixelDensity),
        maximumEdge(props.maxDimension) / width.value,
        maximumEdge(props.maxDimension) / height.value
      )
    )
    const bufferWidth = computed(() =>
      Math.max(1, Math.floor(width.value * density.value))
    )
    const bufferHeight = computed(() =>
      Math.max(1, Math.floor(height.value * density.value))
    )
    let mounted = false
    let disposed = false
    let binding: SourceBinding | undefined
    let nextKey = 0
    let bindingRevision = 0
    const pendingCanvases = new Set<SourceCanvasSession>()
    let retiringCanvas: SourceCanvasSession | undefined
    let notifiedCanvas: number | undefined
    let notifiedRendererState: RendererState | undefined
    let retirementObserver:
      | NonNullable<SourceOptions['canvas']>['onRendererState']
      | undefined
    let retirementErrorObserver: EventHandler<GradientError> | undefined
    let retirementSourceErrorObserver: EventHandler<GradientError> | undefined
    let retirementSourceErrorOnceObserver:
      | EventHandler<GradientError>
      | undefined
    let notifiedSourceErrorOnce = false
    const retirementErrors = new Set<GradientError>()
    const notifiedRetirementErrors = new WeakSet<GradientError>()

    function bound(owner: SourceBinding): boolean {
      return (
        mounted &&
        !disposed &&
        owner.live &&
        binding === owner &&
        props.source === owner.source
      )
    }

    function reserved(owner: SourceBinding): boolean {
      const token = owner.token
      const snapshot = owner.source.state
      return (
        bound(owner) &&
        !owner.changingToken &&
        token !== undefined &&
        token.generation === snapshot.generation &&
        snapshot.status !== 'absent' &&
        snapshot.status !== 'disposed'
      )
    }

    function selected(session: SourceCanvasSession): boolean {
      return (
        session.live && current.value === session && reserved(session.binding)
      )
    }

    function notifyEvent<T>(
      handler: EventHandler<T> | undefined,
      value: T
    ): boolean {
      if (!handler) return true
      try {
        callWithAsyncErrorHandling(
          handler,
          eventOwner,
          ErrorCodes.COMPONENT_EVENT_HANDLER,
          [value]
        )
        return true
      } catch (cause) {
        // Consumer errors must not be reclassified by the native owner.
        queueMicrotask(() => {
          throw cause
        })
        return false
      }
    }

    function notifySourceError(failure: GradientError): void {
      const handler = disposed ? retirementSourceErrorObserver : props.onError
      const onceHandler = disposed
        ? retirementSourceErrorOnceObserver
        : props.onErrorOnce
      if (!notifyEvent(handler, failure)) return
      if (onceHandler && !notifiedSourceErrorOnce) {
        notifiedSourceErrorOnce = true
        notifyEvent(onceHandler, failure)
      }
    }

    function notifyRetirementErrors(): void {
      if (pendingCanvases.size || !retirementErrors.size) return
      const active = current.value
      if (
        active?.live &&
        active.rendererState?.status !== 'retiring' &&
        active.rendererState?.status !== 'disposed'
      )
        return
      for (const failure of retirementErrors) {
        if (notifiedRetirementErrors.has(failure)) continue
        notifiedRetirementErrors.add(failure)
        notifySourceError(failure)
        if (current.value?.live && current.value !== active) break
      }
    }

    function notifyRendererState(): void {
      const live = current.value?.live ? current.value : undefined
      const session = live ?? retiringCanvas
      const snapshot =
        retirementErrors.size &&
        (!live ||
          live.rendererState?.status === 'retiring' ||
          live.rendererState?.status === 'disposed')
          ? (session?.retiringState ?? session?.rendererState)
          : session?.rendererState
      if (
        !session ||
        !snapshot ||
        (live
          ? !selected(session)
          : snapshot.status !== 'retiring' && snapshot.status !== 'disposed')
      ) {
        notifyRetirementErrors()
        return
      }
      // A newer Canvas may finish before an older canceled initialization.
      // Only their real native acknowledgements can close Source ownership.
      if (
        snapshot.status === 'disposed' &&
        (pendingCanvases.size || retirementErrors.size)
      ) {
        notifyRetirementErrors()
        return
      }
      if (snapshot.status === 'disposed' && retiringCanvas === session)
        retiringCanvas = undefined
      if (
        notifiedCanvas !== session.key ||
        notifiedRendererState !== snapshot
      ) {
        notifiedCanvas = session.key
        notifiedRendererState = snapshot
        const observer = disposed
          ? retirementObserver
          : props.canvas?.onRendererState
        notifyEvent(observer, snapshot)
      }
      // Actual retiring must be observable before the aggregate failure ack,
      // including a stored native snapshot outliving an unstarted successor.
      notifyRetirementErrors()
    }

    function selectedScene(
      session: SourceCanvasSession,
      scene: SceneSubscription
    ): boolean {
      const renderer = scene.lifecycle.rendererState
      return (
        selected(session) &&
        session.scene === scene &&
        session.binding.token === scene.token &&
        renderer.generation === scene.generation &&
        (renderer.status === 'initialized' || renderer.status === 'ready')
      )
    }

    function releaseScene(session: SourceCanvasSession): void {
      const scene = session.scene
      if (!scene) return
      session.scene = undefined
      scene.releaseFrames?.()
      scene.releaseEnvironment?.()
      scene.releaseFrames = undefined
      scene.releaseEnvironment = undefined
    }

    function loading(session: SourceCanvasSession): void {
      if (!selected(session) || session.failure || session.environmentFailure)
        return
      session.binding.source.setProducerState(session.binding.token!, {
        status: 'loading',
      })
    }

    function error(
      session: SourceCanvasSession,
      failure: GradientError,
      channel?: 'canvas' | 'gradient'
    ): void {
      if (!selected(session)) return
      if (failure.code === 'environment') session.environmentFailure = failure
      else session.failure = failure
      session.binding.source.setProducerState(session.binding.token!, {
        status: 'error',
        error: session.failure ?? failure,
      })
      if (!selected(session)) return
      try {
        const delivered =
          channel === 'canvas'
            ? session.canvasErrors
            : channel === 'gradient'
              ? session.gradientErrors
              : undefined
        if (delivered && !delivered.has(failure)) {
          delivered.add(failure)
          if (channel === 'canvas') notifyEvent(props.canvas?.onError, failure)
          else props.gradient?.onError?.(failure)
        }
      } finally {
        if (selected(session) && !session.sourceErrors.has(failure)) {
          session.sourceErrors.add(failure)
          notifySourceError(failure)
        }
      }
    }

    function rotate(owner: SourceBinding): void {
      const previous = owner.token
      if (!previous || owner.changingToken) return
      owner.token = undefined
      owner.changingToken = true
      let next: ProducerToken | undefined
      try {
        next = owner.source.resetProducer(previous)
      } finally {
        owner.changingToken = false
      }
      if (!next) return
      if (!bound(owner)) {
        owner.source.detachProducer(next)
        return
      }
      if (owner.source.state.generation === next.generation) owner.token = next
    }

    function canvasError(
      session: SourceCanvasSession,
      failure: GradientError
    ): void {
      if (session.rendererState?.status !== 'retiring') {
        error(session, failure, 'canvas')
        return
      }
      // Canvas reports this only after its actual owned retirement has
      // rejected. It settles that lifetime, but can never become disposed.
      pendingCanvases.delete(session)
      retirementErrors.add(failure)
      if (!session.canvasErrors.has(failure)) {
        session.canvasErrors.add(failure)
        notifyEvent(
          disposed ? retirementErrorObserver : props.canvas?.onError,
          failure
        )
      }
      notifyRendererState()
    }

    function retireCanvas(owner: SourceBinding, reset: boolean): void {
      const session = current.value
      if (!session || session.binding !== owner) return
      // Revoke all callbacks before resetProducer can synchronously create new
      // demand. The old Canvas is removed only after its token was rotated.
      session.live = false
      if (session.rendererState) retiringCanvas = session
      releaseScene(session)
      try {
        if (reset) rotate(owner)
      } finally {
        if (current.value === session) current.value = undefined
      }
      notifyRendererState()
    }

    function reconcile(owner: SourceBinding, resetIdle = true): void {
      if (!reserved(owner) || owner.attaching) return
      const demand = owner.source.demand
      const wanted = demand.visibleViews > 0 || demand.pendingFrames > 0
      const session = current.value
      if (!wanted) {
        retireCanvas(owner, resetIdle)
        // resetProducer listeners may have added demand during retirement.
        if (
          reserved(owner) &&
          (owner.source.demand.visibleViews > 0 ||
            owner.source.demand.pendingFrames > 0)
        )
          reconcile(owner)
        return
      }
      if (session?.binding === owner && session.live) {
        session.active.value = demand.visibleViews > 0
        return
      }
      const next: SourceCanvasSession = {
        key: ++nextKey,
        binding: owner,
        live: true,
        active: shallowRef(demand.visibleViews > 0),
        backend: props.canvas?.backend,
        preserveDrawingBuffer: props.canvas?.preserveDrawingBuffer,
        powerPreference: props.canvas?.powerPreference,
        retiredRenderer: false,
        sourceErrors: new WeakSet(),
        canvasErrors: new WeakSet(),
        gradientErrors: new WeakSet(),
        gradient: () => props.gradient,
        elapsedTimeUpdated: (elapsedTime) => {
          if (next.scene && selectedScene(next, next.scene))
            return props.gradient?.onElapsedTimeUpdate?.(elapsedTime)
        },
        connect: (lifecycle) => connect(next, lifecycle),
        disconnect: (scene) => {
          if (next.scene !== scene) return
          releaseScene(next)
          loading(next)
        },
        rendererStateChanged: (snapshot) =>
          rendererStateChanged(next, snapshot),
        canvasError: (failure) => canvasError(next, failure),
        gradientError: (failure) => error(next, failure, 'gradient'),
      }
      current.value = next
    }

    function environmentChanged(
      session: SourceCanvasSession,
      scene: SceneSubscription,
      snapshot: EnvironmentState
    ): void {
      if (!selectedScene(session, scene)) return
      scene.environment = snapshot
      if (snapshot.status === 'error') {
        error(session, snapshot.error)
        return
      }
      // Only a real environment transition can release its previous failure;
      // changing a color must not make a failed selected HDR publishable.
      session.environmentFailure = undefined
      loading(session)
      if (
        selectedScene(session, scene) &&
        (snapshot.status === 'disabled' || snapshot.status === 'ready')
      )
        scene.lifecycle.invalidate()
    }

    function connect(
      session: SourceCanvasSession,
      lifecycle: CanvasLifecycleContext
    ): SceneSubscription | undefined {
      if (!selected(session)) return undefined
      releaseScene(session)
      const renderer = lifecycle.rendererState
      if (renderer.status !== 'initialized' && renderer.status !== 'ready')
        return undefined
      const scene: SceneSubscription = {
        lifecycle,
        token: session.binding.token!,
        generation: renderer.generation,
        environment: lifecycle.environmentState,
      }
      session.scene = scene
      const releaseEnvironment = lifecycle.subscribeEnvironment((snapshot) =>
        environmentChanged(session, scene, snapshot)
      )
      if (!selectedScene(session, scene)) {
        releaseEnvironment()
        return undefined
      }
      scene.releaseEnvironment = releaseEnvironment
      scene.releaseFrames = lifecycle.subscribeAfterRender((frame) => {
        if (
          !selectedScene(session, scene) ||
          session.failure ||
          session.environmentFailure ||
          (scene.environment.status !== 'disabled' &&
            scene.environment.status !== 'ready')
        )
          return
        const size = lifecycle.size
        // A resize invalidation can arrive before native layout/DPR catches up.
        // Never lend that old raster as the requested resized source output.
        if (
          size.width !== width.value ||
          size.height !== height.value ||
          size.dpr !== density.value ||
          frame.width !== bufferWidth.value ||
          frame.height !== bufferHeight.value ||
          lifecycle.canvas !== frame.canvas
        )
          return
        const snapshot = session.binding.source.state
        if (snapshot.status === 'error' || snapshot.status === 'disposed')
          return
        // This is a synchronous borrowed final-output loan, after the selected
        // grain path. Neither the record nor its canvas escapes this callback.
        session.binding.source.publishFrame(scene.token, frame)
      })
      lifecycle.invalidate()
      return scene
    }

    function rendererStateChanged(
      session: SourceCanvasSession,
      snapshot: RendererState
    ): void {
      const terminal =
        snapshot.status === 'retiring' || snapshot.status === 'disposed'
      // Frame authority ends synchronously, but the nested Canvas still owns
      // its pending native initialization/disposal until it acknowledges it.
      if (
        !session.live &&
        snapshot.status === 'deferred' &&
        session.rendererState?.status !== 'disposed'
      ) {
        // Canvas emits deferred only for an actual owned generation. Even a
        // revoked session must await that owner's genuine retirement.
        session.rendererState = snapshot
        pendingCanvases.add(session)
        return
      }
      if (
        !session.live &&
        (!terminal || session.rendererState?.status === 'disposed')
      )
        return
      const active = current.value
      if (session.live && active === session) retiringCanvas = undefined
      session.rendererState = snapshot
      if (snapshot.status === 'retiring') session.retiringState = snapshot
      if (snapshot.status === 'disposed') pendingCanvases.delete(session)
      else pendingCanvases.add(session)
      if (
        !session.live &&
        (!active?.live || !active.rendererState) &&
        (!retiringCanvas || session.key > retiringCanvas.key)
      )
        retiringCanvas = session
      if (!selected(session)) {
        notifyRendererState()
        return
      }
      if (
        snapshot.status === 'error' ||
        snapshot.status === 'unsupported' ||
        snapshot.status === 'lost'
      ) {
        releaseScene(session)
        error(session, snapshot.error)
      } else if (
        snapshot.status === 'retiring' ||
        snapshot.status === 'disposed'
      ) {
        releaseScene(session)
        if (!session.retiredRenderer) {
          session.retiredRenderer = true
          rotate(session.binding)
          // resetProducer delivers loading synchronously. Demand changes made
          // there were fenced by changingToken; reconcile the returned token
          // without rotating it again when the last request was released.
          reconcile(session.binding, false)
        }
      } else if (snapshot.status === 'initialized') {
        session.retiredRenderer = false
        session.failure = undefined
        session.environmentFailure = undefined
        loading(session)
      }
      notifyRendererState()
    }

    function detach(owner: SourceBinding): void {
      owner.live = false
      owner.unsubscribe?.()
      owner.unsubscribe = undefined
      retireCanvas(owner, false)
      const token = owner.token
      owner.token = undefined
      if (token) owner.source.detachProducer(token)
    }

    function bind(source: SourceHandle): void {
      const revision = ++bindingRevision
      const previous = binding
      binding = undefined
      if (previous) detach(previous)
      if (
        revision !== bindingRevision ||
        !mounted ||
        disposed ||
        props.source !== source
      )
        return
      const owner: SourceBinding = {
        source,
        live: true,
        attaching: true,
        changingToken: false,
      }
      binding = owner
      const unsubscribe = source.subscribe((snapshot) => {
        if (!bound(owner)) return
        state.value = snapshot
        if (
          owner.token &&
          !owner.changingToken &&
          (snapshot.generation !== owner.token.generation ||
            snapshot.status === 'absent' ||
            snapshot.status === 'disposed')
        ) {
          // A caller's detach/dispose/reset revokes us, not their replacement.
          owner.token = undefined
          retireCanvas(owner, false)
        }
      })
      if (!bound(owner)) {
        unsubscribe()
        return
      }
      owner.unsubscribe = unsubscribe
      let token: ProducerToken
      try {
        token = source.attachProducer({
          onDemandChange() {
            if (!bound(owner)) return
            reconcile(owner)
          },
          invalidate() {
            if (!reserved(owner) || owner.attaching) return
            reconcile(owner)
            const session = current.value
            if (session?.binding === owner && selected(session))
              session.scene?.lifecycle.invalidate()
          },
        })
      } catch (cause) {
        owner.attaching = false
        const failure = typedError(cause, 'Source producer reservation failed.')
        if (
          failure.code !== 'duplicate-producer' &&
          failure.code !== 'source-disposed'
        ) {
          detach(owner)
          throw cause
        }
        if (bound(owner)) notifySourceError(failure)
        return
      }
      owner.attaching = false
      if (
        !bound(owner) ||
        source.state.generation !== token.generation ||
        source.state.status === 'absent' ||
        source.state.status === 'disposed'
      ) {
        source.detachProducer(token)
        return
      }
      owner.token = token
      reconcile(owner)
    }

    const stopSource = watch(
      () => props.source,
      (source) => {
        state.value = source.state
        if (mounted) bind(source)
      },
      { flush: 'sync' }
    )
    const stopConfiguration = watch(
      [
        () => props.canvas?.backend,
        () => props.canvas?.preserveDrawingBuffer,
        () => props.canvas?.powerPreference,
      ],
      () => {
        const owner = binding
        if (!owner || !reserved(owner)) return
        // Own the outer generation boundary too: callbacks from an asynchronously
        // retiring Canvas can never be interpreted as its replacement's events.
        retireCanvas(owner, true)
        reconcile(owner)
      },
      { flush: 'sync' }
    )
    const stopSize = watch(
      [width, height, density],
      () => {
        const session = current.value
        if (!session || !selected(session)) return
        loading(session)
        session.scene?.lifecycle.invalidate()
      },
      { flush: 'sync' }
    )
    onMounted(() => {
      mounted = true
      bind(props.source)
    })
    onBeforeUnmount(() => {
      retirementObserver = props.canvas?.onRendererState
      retirementErrorObserver = props.canvas?.onError
      retirementSourceErrorObserver = props.onError
      retirementSourceErrorOnceObserver = props.onErrorOnce
      disposed = true
      stopSource()
      stopConfiguration()
      stopSize()
      const owner = binding
      binding = undefined
      if (owner) detach(owner)
    })

    return () => {
      const session = current.value
      const options = props.canvas
      return h(
        'div',
        mergeProps({ 'aria-hidden': 'true' }, attrs, {
          style: {
            position: 'fixed',
            left: '-100000px',
            top: '0',
            width: `${width.value}px`,
            height: `${height.value}px`,
            overflow: 'hidden',
            visibility: 'hidden',
            pointerEvents: 'none',
          },
        }),
        [
          session?.live
            ? h(
                ShaderGradientCanvas,
                {
                  key: session.key,
                  backend: session.backend,
                  preserveDrawingBuffer: session.preserveDrawingBuffer,
                  powerPreference: session.powerPreference,
                  fov: options?.fov,
                  envBasePath: options?.envBasePath,
                  respectReducedMotion: options?.respectReducedMotion,
                  portableTransmission: options?.portableTransmission,
                  threshold: options?.threshold,
                  rootMargin: options?.rootMargin,
                  active: session.active.value,
                  pixelDensity: density.value,
                  lazyLoad: false,
                  pointerEvents: 'none',
                  style: { width: '100%', height: '100%' },
                  onRendererState: session.rendererStateChanged,
                  onError: session.canvasError,
                },
                {
                  default: () =>
                    h(
                      SourceScene,
                      { session },
                      { default: () => slots.default?.() }
                    ),
                }
              )
            : null,
          state.value.status !== 'ready'
            ? slots.fallback?.({ state: state.value })
            : null,
        ]
      )
    }
  },
})

import {
  advanceElapsed,
  resolveExternalSettings,
  resolveGradientSettings,
  resolveTime,
} from '@shadergradient/core'
import type {
  EnvironmentPreset,
  GradientError,
  GradientType,
  ResolvedExternalSettings,
  ResolvedGradientSettings,
  ShaderName,
  Toggle,
} from '@shadergradient/core'
import type {
  CanvasLifecycleContext,
  ManagedSceneLease,
  SceneContext,
} from '@shadergradient/three'
import { useTresContext } from '@tresjs/core/webgpu'
import type { TresContext } from '@tresjs/core/webgpu'
import { Group } from 'three/webgpu'
import {
  computed,
  defineComponent,
  effectScope,
  getCurrentInstance,
  h,
  markRaw,
  onBeforeUnmount,
  onMounted,
  onScopeDispose,
  shallowRef,
  watch,
} from 'vue'
import type { ComponentObjectPropsOptions, PropType } from 'vue'
import { gradientError, useGradientCanvas, useGradientScene } from './context'
import { acquireManaged, createGradientMesh, createManagedScene } from './scene'
import type { GradientMeshHandle } from './scene'
import type {
  CameraUpdate,
  ShaderGradientEvents,
  ShaderGradientProps,
} from './types'

type ElapsedTimeHandler =
  | ((elapsedTime: number) => void)
  | ((elapsedTime: number) => void)[]

// Defaults and validation belong to Core. In particular, absent booleans must
// remain undefined instead of Vue's implicit false overriding halo defaults.
export const ShaderGradient = /*#__PURE__*/ defineComponent<
  ShaderGradientProps & {
    onElapsedTimeUpdateOnce?: ElapsedTimeHandler
  },
  ComponentObjectPropsOptions,
  string,
  ShaderGradientEvents
>({
  name: 'ShaderGradient',
  inheritAttrs: false,
  props: {
    mode: String as PropType<'managed' | 'external'>,
    type: String as PropType<GradientType>,
    shader: String as PropType<ShaderName>,
    animate: String as PropType<Toggle>,
    uTime: Number,
    uSpeed: Number,
    uStrength: Number,
    uDensity: Number,
    uFrequency: Number,
    uAmplitude: Number,
    loop: String as PropType<Toggle>,
    loopDuration: Number,
    range: String as PropType<'enabled' | 'disabled'>,
    rangeStart: Number,
    rangeEnd: Number,
    positionX: Number,
    positionY: Number,
    positionZ: Number,
    rotationX: Number,
    rotationY: Number,
    rotationZ: Number,
    color1: String,
    color2: String,
    color3: String,
    reflection: Number,
    wireframe: { type: Boolean, default: undefined },
    cAzimuthAngle: Number,
    cPolarAngle: Number,
    cDistance: Number,
    cameraZoom: Number,
    smoothTime: Number,
    enableTransition: { type: Boolean, default: undefined },
    zoomOut: { type: Boolean, default: undefined },
    lightType: String as PropType<'3d' | 'env'>,
    brightness: Number,
    envPreset: String as PropType<EnvironmentPreset>,
    grain: String as PropType<Toggle>,
    grainBlending: Number,
    toggleAxis: { type: Boolean, default: undefined },
    control: String as PropType<'props' | 'query'>,
    urlString: String,
    // A reactive listener prop makes committed replacements observable even
    // while paused; emits-only listener changes do not update a Vue component.
    onElapsedTimeUpdate: [Function, Array] as PropType<ElapsedTimeHandler>,
    onElapsedTimeUpdateOnce: [Function, Array] as PropType<ElapsedTimeHandler>,
  },
  emits: {
    error: (_error: GradientError) => true,
    cameraUpdate: (_update: CameraUpdate) => true,
  },
  setup(props, { emit }) {
    const eventOwner = getCurrentInstance()
    let lifecycle: CanvasLifecycleContext
    let sceneContext: SceneContext
    let root: TresContext
    try {
      // Resolve the package bridge first so a missing/native-incompatible root
      // produces its actionable typed error rather than a fabricated context.
      lifecycle = useGradientCanvas()
      sceneContext = useGradientScene()
      root = useTresContext()
    } catch (cause) {
      const error = cause as Partial<GradientError>
      emit(
        'error',
        error?.code && error.message
          ? (error as GradientError)
          : {
              code: 'missing-context',
              message: 'ShaderGradient requires a native TresCanvas ancestor.',
              cause,
            }
      )
      return () => null
    }
    const mode = computed(() => props.mode ?? 'managed')
    const settings = computed<
      ResolvedExternalSettings | ResolvedGradientSettings
    >(() =>
      mode.value === 'external'
        ? resolveExternalSettings(props)
        : resolveGradientSettings(props)
    )
    const owner = Symbol('shadergradient-managed')
    const group = markRaw(new Group())
    group.name = 'shadergradient'
    const enabled = shallowRef(false)
    let elapsed = settings.value.uTime
    let declaredTime = settings.value.uTime
    let elapsedGeneration = lifecycle.rendererState.generation
    let mounted = false
    let retired = false
    let releaseSession: (() => void) | undefined
    let notifyClock: (() => void) | undefined

    function retire(): void {
      if (retired) return
      retired = true
      enabled.value = false
      releaseSession?.()
      releaseSession = undefined
      group.removeFromParent()
      group.dispose()
    }
    onBeforeUnmount(retire)
    onScopeDispose(retire)
    onMounted(() => {
      mounted = true
      notifyClock?.()
    })
    watch(
      [
        settings,
        enabled,
        () => lifecycle.rendererState.generation,
        () => props.onElapsedTimeUpdate,
        () => props.onElapsedTimeUpdateOnce,
      ],
      () => notifyClock?.(),
      // Material synchronization is immediate, but a parent can assign seek
      // and listener props separately. Notify only their committed final clock.
      { flush: 'post' }
    )
    watch(
      [
        mode,
        () => lifecycle.rendererState.generation,
        () =>
          lifecycle.rendererState.status === 'initialized' ||
          lifecycle.rendererState.status === 'ready',
      ],
      ([selectedMode, generation, healthy], _previous, cleanup) => {
        if (retired || !healthy) return
        let lease: ManagedSceneLease | undefined
        let mesh: GradientMeshHandle | undefined
        let releaseManaged: (() => void) | undefined
        let releaseAnimation: (() => void) | undefined
        let disposed = false
        let notifiedHandler: unknown
        let notifiedOnceHandler: unknown
        let notifiedElapsed: number | undefined
        const scope = effectScope()
        function dispose(): void {
          if (disposed) return
          disposed = true
          enabled.value = false
          scope.stop()
          try {
            releaseAnimation?.()
          } finally {
            try {
              releaseManaged?.()
            } finally {
              try {
                mesh?.dispose()
              } finally {
                lease?.release()
                if (releaseSession === dispose) releaseSession = undefined
                if (notifyClock === notifyElapsedTime) notifyClock = undefined
                lifecycle.invalidate()
              }
            }
          }
        }
        function clockIsCurrent(): boolean {
          return (
            mounted &&
            !disposed &&
            !retired &&
            enabled.value &&
            !!mesh &&
            releaseSession === dispose &&
            mode.value === selectedMode &&
            lifecycle.renderer === root.renderer.instance &&
            lifecycle.rendererState.generation === generation &&
            (lifecycle.rendererState.status === 'initialized' ||
              lifecycle.rendererState.status === 'ready') &&
            (!lease || lease.active)
          )
        }
        function notifyElapsedTime(): void {
          if (!clockIsCurrent()) return
          // Vue installs the incoming vnode before assigning reactive props.
          // A synchronous seek can therefore precede listener-prop assignment.
          const handler = eventOwner?.vnode.props?.onElapsedTimeUpdate
          const onceHandler = eventOwner?.vnode.props?.onElapsedTimeUpdateOnce
          if (!handler && !onceHandler) {
            notifiedHandler = undefined
            notifiedOnceHandler = undefined
            notifiedElapsed = undefined
            return
          }
          if (
            handler === notifiedHandler &&
            onceHandler === notifiedOnceHandler &&
            elapsed === notifiedElapsed
          )
            return
          notifiedHandler = handler
          notifiedOnceHandler = onceHandler
          notifiedElapsed = elapsed
          try {
            emit('elapsedTimeUpdate', elapsed)
          } catch (cause) {
            // Consumer exceptions are not renderer/scheduled-work failures.
            queueMicrotask(() => {
              throw cause
            })
          }
        }
        releaseSession = dispose
        notifyClock = notifyElapsedTime
        cleanup(dispose)
        try {
          // Reject a duplicate before allocating or changing any scene resource.
          if (selectedMode === 'managed')
            lease = acquireManaged(sceneContext, owner)
          const initial = settings.value
          if (
            generation !== elapsedGeneration ||
            initial.uTime !== declaredTime
          )
            elapsed = initial.uTime
          elapsedGeneration = generation
          declaredTime = initial.uTime
          mesh = createGradientMesh(initial, resolveTime(elapsed, initial))
          const exactMesh = mesh.mesh
          group.add(exactMesh)
          scope.run(() => {
            if (lease)
              releaseManaged = createManagedScene({
                root,
                lifecycle,
                lease,
                mesh: exactMesh,
                settings: () => settings.value as ResolvedGradientSettings,
                onCameraUpdate: (update) => {
                  if (!disposed && !retired) emit('cameraUpdate', update)
                },
                onError: (error) => {
                  if (!disposed && !retired) emit('error', error)
                },
              })
            if (disposed || retired) {
              releaseManaged?.()
              return
            }
            releaseAnimation = lifecycle.registerWork('animation', {
              active: () =>
                !disposed && !retired && settings.value.animate === 'on',
              tick(delta) {
                if (disposed || retired) return
                const current = settings.value
                elapsed = advanceElapsed(
                  elapsed,
                  delta,
                  current.animate === 'on' &&
                    lifecycle.active &&
                    !lifecycle.reducedMotion
                )
                mesh!.setTime(resolveTime(elapsed, current))
                notifyElapsedTime()
              },
            })
            watch(
              settings,
              (current) => {
                if (disposed || retired) return
                try {
                  if (current.uTime !== declaredTime) elapsed = current.uTime
                  declaredTime = current.uTime
                  mesh!.update(current, resolveTime(elapsed, current))
                  lifecycle.invalidate()
                } catch (cause) {
                  const error = gradientError(
                    'Native Tres gradient synchronization failed.',
                    cause
                  )
                  dispose()
                  emit('error', error)
                  lifecycle.reportError(error)
                }
              },
              { flush: 'sync' }
            )
          })
          if (disposed || retired) return
          enabled.value = true
          lifecycle.invalidate()
        } catch (cause) {
          dispose()
          const causeError = cause as Partial<GradientError>
          const error =
            causeError?.code && causeError.message
              ? (causeError as GradientError)
              : gradientError(
                  'Native Tres gradient initialization failed.',
                  cause
                )
          emit('error', error)
          if (error.code !== 'duplicate-managed' && !retired)
            lifecycle.reportError(error)
        }
      },
      { immediate: true, flush: 'sync' }
    )
    // Tres detaches but does not auto-dispose the explicitly owned graph.
    return () =>
      enabled.value ? h('primitive', { object: group, dispose: null }) : null
  },
})

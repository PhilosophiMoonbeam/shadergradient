import {
  computed,
  defineComponent,
  h,
  markRaw,
  nextTick,
  onBeforeUnmount,
  onErrorCaptured,
  shallowRef,
  unref,
  watch,
} from 'vue'
import type { PropType } from 'vue'
import { TresCanvas, useTresContext } from '@tresjs/core'
import type { TresContext, TresRendererSetupContext } from '@tresjs/core'
import {
  ShaderGradientCanvas,
  ShaderGradient,
  ShaderGradientSource,
  ShaderGradientView,
  useGradientCanvas,
} from '@shadergradient/vue/webgpu'
import {
  resolveExternalSettings,
  resolveGradientSettings,
} from '@shadergradient/core'
import type { GradientSourceHandle } from '@shadergradient/core'
import { createRendererOwner } from '@shadergradient/three'
import type { GradientError, RendererState } from '@shadergradient/three'
import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  NoToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  EquirectangularReflectionMapping,
} from 'three/webgpu'
import type { Texture } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import type { LabRequest, LabSceneRecipe, LabViewRequest } from '../contract'
import { VueLabMeasurement } from './measurement'

const measurementProp = {
  type: Object as PropType<VueLabMeasurement>,
  required: true as const,
}
const managedRequestProp = {
  type: Object as PropType<Extract<LabRequest, { mode: 'managed' }>>,
  required: true as const,
}
const sourceRequestProp = {
  type: Object as PropType<Extract<LabRequest, { mode: 'source' }>>,
  required: true as const,
}
const externalRequestProp = {
  type: Object as PropType<Extract<LabRequest, { mode: 'external' }>>,
  required: true as const,
}

const SceneProbe = defineComponent({
  name: 'LabVueSceneProbe',
  props: { measurement: measurementProp },
  setup(props) {
    const release = props.measurement.attach(
      useTresContext(),
      useGradientCanvas()
    )
    onBeforeUnmount(release)
    return () => null
  },
})

/** Frozen world-space anchors remain actual opaque Three scene geometry. */
const Backdrop = defineComponent({
  name: 'LabVueOpaqueBackdrop',
  props: {
    recipe: { type: Object as PropType<LabSceneRecipe>, required: true },
    background: String,
    preserveFog: Boolean,
  },
  setup(props) {
    const root = useTresContext()
    const group = markRaw(new Group())
    group.name = 'lab-backdrop'
    const releaseObjects = () => {
      for (const object of [...group.children]) {
        if (!(object instanceof Mesh)) continue
        object.removeFromParent()
        object.dispose()
        object.geometry.dispose()
        if (Array.isArray(object.material))
          for (const material of object.material) material.dispose()
        else object.material.dispose()
      }
    }
    watch(
      () => props.recipe,
      (recipe, _old, cleanup) => {
        releaseObjects()
        for (const object of recipe.opaqueBackdrop) {
          const geometry =
            object.geometry === 'plane'
              ? new PlaneGeometry(object.size[0], object.size[1])
              : new BoxGeometry(...object.size)
          const material = new MeshBasicMaterial({
            color: object.color,
            transparent: false,
            opacity: 1,
          })
          const mesh = new Mesh(geometry, material)
          mesh.name = `lab-backdrop-${object.id}`
          mesh.position.set(...object.position)
          group.add(mesh)
        }
        root.renderer.invalidate()
        cleanup(releaseObjects)
      },
      { immediate: true }
    )
    watch(
      () => props.background ?? props.recipe.background,
      (background, _old, cleanup) => {
        const scene = root.scene.value
        const previous = scene.background
        const previousFog = scene.fog
        const color = new Color(background)
        scene.background = color
        if (!props.preserveFog) scene.fog = null
        root.renderer.invalidate()
        cleanup(() => {
          if (scene.background === color) scene.background = previous
          if (!props.preserveFog && scene.fog === null) scene.fog = previousFog
        })
      },
      { immediate: true }
    )
    onBeforeUnmount(() => {
      group.removeFromParent()
      group.dispose()
    })
    return () => h('primitive', { object: group, dispose: null })
  },
})
/** This native leaf alone observes callback replacement, not its Canvas/host. */
const ManagedCallbackGradient = defineComponent({
  name: 'LabVueManagedCallbackGradient',
  props: {
    measurement: measurementProp,
    gradient: {
      type: Object as PropType<
        Extract<LabRequest, { mode: 'managed' }>['gradient']
      >,
      required: true,
    },
  },
  setup(props) {
    return () =>
      h(ShaderGradient, {
        // Exercise Vue's real incoming-prop order: color changes before seek.
        color1: props.gradient.color1,
        ...props.gradient,
        mode: 'managed',
        onError: props.measurement.error,
        onCameraUpdate: props.measurement.cameraUpdate,
        onElapsedTimeUpdate: props.measurement.elapsedTimeHandler.value,
        onElapsedTimeUpdateOnce: props.measurement.elapsedTimeOnceHandler.value,
      })
  },
})
const ExternalCallbackGradient = defineComponent({
  name: 'LabVueExternalCallbackGradient',
  props: {
    measurement: measurementProp,
    gradient: {
      type: Object as PropType<
        Extract<LabRequest, { mode: 'external' }>['gradient']
      >,
      required: true,
    },
  },
  setup(props) {
    return () =>
      h(ShaderGradient, {
        color1: props.gradient.color1,
        ...props.gradient,
        mode: 'external',
        onError: props.measurement.error,
        onElapsedTimeUpdate: props.measurement.elapsedTimeHandler.value,
        onElapsedTimeUpdateOnce: props.measurement.elapsedTimeOnceHandler.value,
      })
  },
})

const ManagedSurface = defineComponent({
  name: 'LabVueManagedSurface',
  props: {
    measurement: measurementProp,
    request: managedRequestProp,
    mounted: Boolean,
  },
  setup(props) {
    const observer = props.measurement.lifecycleObserver()
    onBeforeUnmount(observer.retire)
    return () => {
      const request = props.request
      if (request.mode !== 'managed' || !props.mounted) return null
      return h(
        ShaderGradientCanvas,
        {
          backend: request.backend,
          pixelDensity: request.viewport.dpr,
          fov: request.recipe.capture.fov,
          active: request.active,
          portableTransmission: true,
          respectReducedMotion: false,
          lazyLoad: false,
          pointerEvents: 'none',
          envBasePath: request.recipe.capture.envBasePath,
          style: {
            width: `${request.viewport.width}px`,
            height: `${request.viewport.height}px`,
          },
          'aria-hidden': false,
          'data-lab-surface': 'managed',
          onRendererState: observer.state,
          onError: observer.error,
        },
        {
          default: () => {
            // Tres invokes this slot in its own native renderer effect. Read
            // the live prop here, not the outer DOM render's request snapshot.
            const current = props.request
            return [
              h(SceneProbe, { measurement: props.measurement }),
              h(Backdrop, { recipe: current.recipe.capture.scene }),
              h(ManagedCallbackGradient, {
                gradient: current.gradient,
                measurement: props.measurement,
              }),
            ]
          },
          fallback: ({ state }: { state: { status: string } }) =>
            h('p', { role: 'status' }, `Native gradient ${state.status}`),
        }
      )
    }
  },
})

const MeasuredView = defineComponent({
  name: 'LabVueMeasuredView',
  props: {
    measurement: measurementProp,
    source: {
      type: Object as PropType<GradientSourceHandle<HTMLCanvasElement>>,
      required: true,
    },
    view: { type: Object as PropType<LabViewRequest>, required: true },
  },
  setup(props) {
    const element = shallowRef<HTMLElement>()
    // Installation follows the real native canvas, not an expected DOM shape.
    // The SDK's ResizeObserver delivery defers positive demand, so this observer
    // attaches before the first loan can be copied into a newly mounted View.
    watch(
      [element, () => props.source, () => props.view.id],
      ([host, source, id], _old, cleanup) => {
        if (!host) return
        let canvas: HTMLCanvasElement | null = null
        let release: (() => void) | undefined
        const attach = () => {
          const current = host.querySelector('canvas')
          if (current === canvas) return
          release?.()
          canvas = current
          release = current
            ? props.measurement.attachView(id, host, current, source)
            : undefined
        }
        const observer = new MutationObserver(attach)
        observer.observe(host, { childList: true, subtree: true })
        attach()
        cleanup(() => {
          observer.disconnect()
          release?.()
        })
      },
      { flush: 'post' }
    )
    return () =>
      h(
        'div',
        {
          ref: element,
          'data-lab-view': props.view.id,
          style: {
            display: props.view.visible ? 'block' : 'none',
            width: `${props.view.width}px`,
            height: `${props.view.height}px`,
          },
        },
        [
          h(
            ShaderGradientView,
            {
              source: props.source,
              pixelDensity: props.view.pixelDensity,
              maxDimension: props.view.maxDimension,
              style: { width: '100%', height: '100%' },
              'aria-hidden': false,
              onError: (error: GradientError) =>
                props.measurement.viewError(props.view.id, error, props.source),
            },
            {
              fallback: ({ state }: { state: { status: string } }) =>
                h('p', { role: 'status' }, `Source view ${state.status}`),
            }
          ),
        ]
      )
  },
})

const SourceProducer = defineComponent({
  name: 'LabVueSourceProducer',
  props: { measurement: measurementProp, request: sourceRequestProp },
  setup(props) {
    // This observer is scoped to the actual SDK Source component, not the
    // persistent View layout or any individual nested renderer generation.
    const observer = props.measurement.lifecycleObserver()
    onBeforeUnmount(observer.retire)
    const gradient = computed(() => {
      const request = props.request
      return {
        color1: request.gradient.color1,
        ...(request.active
          ? request.gradient
          : {
              ...resolveGradientSettings(request.gradient),
              animate: 'off' as const,
            }),
        onCameraUpdate: props.measurement.cameraUpdate,
        onElapsedTimeUpdate: props.measurement.elapsedTimeHandler.value,
      }
    })
    const canvas = computed(() => ({
      backend: props.request.backend,
      fov: props.request.recipe.capture.fov,
      envBasePath: props.request.recipe.capture.envBasePath,
      portableTransmission: true,
      respectReducedMotion: false,
      lazyLoad: false,
      onRendererState: observer.state,
    }))
    const slots = {
      default: () => [
        h(SceneProbe, { measurement: props.measurement }),
        h(Backdrop, { recipe: props.request.recipe.capture.scene }),
      ],
    }
    return () => {
      const request = props.request
      return h(
        ShaderGradientSource,
        {
          source: request.source.handle,
          gradient: gradient.value,
          width: request.source.width,
          height: request.source.height,
          pixelDensity: request.source.pixelDensity,
          maxDimension: request.source.maxDimension,
          canvas: canvas.value,
          // Root Source errors are aggregate acknowledgements during final
          // retirement. Per-Canvas diagnostics are deliberately not subscribed.
          onError: observer.error,
          'data-lab-surface': 'source',
        },
        slots
      )
    }
  },
})

const SourceSurface = defineComponent({
  name: 'LabVueSourceSurface',
  props: {
    measurement: measurementProp,
    request: sourceRequestProp,
    mounted: Boolean,
  },
  setup(props) {
    return () => {
      const request = props.request
      if (!props.mounted) return null
      return [
        request.source.producerMounted
          ? h(SourceProducer, { request, measurement: props.measurement })
          : null,
        ...request.source.views.map((view) =>
          h(MeasuredView, {
            key: view.id,
            source: request.source.handle,
            view,
            measurement: props.measurement,
          })
        ),
      ]
    }
  },
})

const HostScene = defineComponent({
  name: 'LabVueCallerOwnedHostScene',
  props: {
    measurement: measurementProp,
    request: externalRequestProp,
    mounted: Boolean,
    camera: { type: Object as PropType<PerspectiveCamera>, required: true },
    generation: { type: Number, required: true },
    completeFrame: {
      type: Function as PropType<() => boolean>,
      required: true,
    },
    reportRenderError: {
      type: Function as PropType<(error: GradientError) => void>,
      required: true,
    },
  },
  setup(props) {
    const root = useTresContext()
    const renderer = root.renderer.instance
    const camera = props.camera
    const controls = markRaw(new OrbitControls(camera, renderer.domElement))
    controls.enableDamping = false
    props.measurement.controls = controls
    const lights = markRaw(new Group())
    const ambient = new AmbientLight(0xffffff, 1.2)
    const directional = new DirectionalLight(0xffffff, 3)
    directional.position.set(2, 4, 5)
    lights.add(ambient, directional)
    const releaseProbe = props.measurement.attach(
      root,
      null,
      props.generation,
      props.reportRenderError
    )
    const onFrame = root.renderer.onRender(props.completeFrame)
    const changed = () => root.renderer.invalidate()
    controls.addEventListener('change', changed)
    const scene = root.scene.value
    const previousFog = scene.fog
    let installedFog: FogExp2 | null = null
    watch(
      () =>
        props.request.mode === 'external' ? props.request.host.fog : undefined,
      (settings) => {
        if (!settings) {
          if (installedFog && scene.fog === installedFog)
            scene.fog = previousFog
          installedFog = null
        } else if (installedFog) {
          installedFog.color.set(settings.color)
          installedFog.density = settings.density
        } else {
          installedFog = markRaw(new FogExp2(settings.color, settings.density))
          scene.fog = installedFog
        }
        changed()
      },
      { immediate: true, flush: 'sync' }
    )
    const gradient = computed(() =>
      props.request.active
        ? props.request.gradient
        : {
            ...resolveExternalSettings(props.request.gradient),
            animate: 'off' as const,
          }
    )
    watch(
      () =>
        props.request.mode === 'external'
          ? JSON.stringify(props.request.host.camera)
          : null,
      () => {
        const request = props.request
        if (request.mode !== 'external') return
        const settings = request.host.camera
        camera.position.set(...settings.position)
        camera.fov = settings.fov
        camera.near = settings.near
        camera.far = settings.far
        camera.zoom = settings.zoom
        controls.target.set(...settings.target)
        camera.lookAt(controls.target)
        camera.updateProjectionMatrix()
        controls.update()
        changed()
      },
      { immediate: true, flush: 'sync' }
    )
    watch(
      () =>
        props.request.mode === 'external' && props.request.host.controlsEnabled,
      (enabled) => {
        controls.enabled = enabled
      },
      { immediate: true, flush: 'sync' }
    )
    watch(
      () => {
        const request = props.request
        return request.mode !== 'external' ||
          request.host.environment === 'none'
          ? null
          : `${request.recipe.capture.envBasePath.replace(/\/*$/, '/')}${
              request.recipe.capture.environmentFiles[request.host.environment]
            }`
      },
      (url, _old, cleanup) => {
        if (!url) {
          props.measurement.setHostEnvironment({ status: 'disabled' })
          return
        }
        props.measurement.setHostEnvironment({ status: 'loading' })
        const scene = root.scene.value
        const previous = scene.environment
        let active = true
        let installed: Texture | undefined
        let pending: Texture | undefined
        const disposed = new WeakSet<Texture>()
        const dispose = (texture: Texture | undefined) => {
          if (!texture || disposed.has(texture)) return
          disposed.add(texture)
          texture.dispose()
        }
        const failed = (cause: unknown) => {
          dispose(pending)
          if (!active) return
          const error: GradientError = {
            code: 'environment',
            message: `Host HDR could not load: ${url}`,
            cause,
          }
          props.measurement.setHostEnvironment({ status: 'error', error })
          props.measurement.error(error)
        }
        try {
          pending = new HDRLoader().load(
            url,
            (texture) => {
              if (!active) {
                dispose(texture)
                return
              }
              installed = texture
              texture.mapping = EquirectangularReflectionMapping
              scene.environment = texture
              props.measurement.setHostEnvironment({ status: 'ready' })
              changed()
            },
            undefined,
            failed
          )
        } catch (cause) {
          failed(cause)
        }
        cleanup(() => {
          active = false
          if (installed && scene.environment === installed)
            scene.environment = previous
          dispose(installed)
          dispose(pending)
        })
      },
      { immediate: true }
    )
    onBeforeUnmount(() => {
      releaseProbe()
      onFrame.off()
      if (installedFog && scene.fog === installedFog) scene.fog = previousFog
      controls.removeEventListener('change', changed)
      controls.dispose()
      if (props.measurement.controls === controls)
        props.measurement.controls = null
      lights.removeFromParent()
      ambient.dispose()
      directional.dispose()
      lights.dispose()
    })
    return () => {
      const request = props.request
      if (request.mode !== 'external') return null
      return [
        h('primitive', { object: lights, dispose: null }),
        h(Backdrop, {
          recipe: request.recipe.capture.scene,
          background: request.host.background,
          preserveFog: true,
        }),
        props.mounted
          ? h(ExternalCallbackGradient, {
              key: props.measurement.gradientEpoch.value,
              gradient: gradient.value,
              measurement: props.measurement,
            })
          : null,
      ]
    }
  },
})

const ExternalSurface = defineComponent({
  name: 'LabVueExternalSurface',
  props: {
    measurement: measurementProp,
    request: externalRequestProp,
    mounted: Boolean,
  },
  setup(props) {
    const state = shallowRef<RendererState>({
      status: 'deferred',
      generation: 0,
    })
    const observer = props.measurement.lifecycleObserver()
    const camera = markRaw(new PerspectiveCamera())
    let root: TresContext | undefined
    let retired = false
    let releaseSizing: (() => void) | undefined
    let initializationStopped = false
    const resume = () => {
      if (
        retired ||
        !root ||
        !['initialized', 'ready'].includes(state.value.status)
      )
        return
      if (initializationStopped) {
        initializationStopped = false
        root.renderer.loop.start()
      }
      root.renderer.invalidate()
    }
    const owner = createRendererOwner({
      backend: props.request.backend,
      onState: (snapshot) => {
        state.value = snapshot
        observer.state(snapshot)
        if (
          ['lost', 'error', 'unsupported', 'retiring', 'disposed'].includes(
            snapshot.status
          )
        )
          root?.renderer.loop.stop()
        if (snapshot.status === 'initialized') void nextTick().then(resume)
      },
      onError: observer.error,
    })
    let factoryUsed = false
    const factory = ({ canvas, sizes }: TresRendererSetupContext) => {
      if (factoryUsed)
        throw new Error(
          'One caller-owned Vue host cannot construct a second renderer.'
        )
      factoryUsed = true
      void owner.initialize(unref(canvas)).catch(() => {})
      const renderer = owner.renderer
      if (!renderer) {
        const snapshot = owner.state
        throw (
          snapshot.error ??
          new Error('The native host renderer was not constructed.')
        )
      }
      renderer.outputColorSpace = LinearSRGBColorSpace
      renderer.toneMapping = NoToneMapping
      renderer.toneMappingExposure = 1
      const setSize = renderer.setSize
      const descriptor = Object.getOwnPropertyDescriptor(renderer, 'setSize')
      let correcting = false
      const size = {
        width: 0,
        height: 0,
        dpr: 1,
        bufferWidth: 0,
        bufferHeight: 0,
      }
      const correctSize = () => {
        if (correcting || retired) return
        correcting = true
        try {
          size.width = Math.max(0, sizes.width.value)
          size.height = Math.max(0, sizes.height.value)
          size.dpr = renderer.getPixelRatio()
          size.bufferWidth =
            size.width > 0 ? Math.max(1, Math.floor(size.width * size.dpr)) : 0
          size.bufferHeight =
            size.height > 0
              ? Math.max(1, Math.floor(size.height * size.dpr))
              : 0
          owner.resize(size)
          if (size.width > 0 && size.height > 0) {
            camera.aspect = size.width / size.height
            camera.updateProjectionMatrix()
          }
          root?.renderer.invalidate()
        } finally {
          correcting = false
        }
      }
      const measuredSize: typeof renderer.setSize = function (
        this: typeof renderer,
        width,
        height,
        updateStyle
      ) {
        const result = setSize.call(this, width, height, updateStyle)
        correctSize()
        return result
      }
      renderer.setSize = measuredSize
      const stop = watch(
        [
          sizes.width,
          sizes.height,
          () => props.request.viewport.dpr,
          () =>
            state.value.status === 'initialized' ||
            state.value.status === 'ready',
        ],
        correctSize,
        { flush: 'post', immediate: true }
      )
      releaseSizing = () => {
        stop()
        if (renderer.setSize === measuredSize) {
          if (descriptor) Object.defineProperty(renderer, 'setSize', descriptor)
          else Reflect.deleteProperty(renderer, 'setSize')
        }
      }
      return markRaw(renderer)
    }
    onErrorCaptured((cause) => {
      if (props.measurement.consumerError(cause)) return false
      if (!retired)
        owner.reportError({
          code: 'renderer',
          message: 'The caller-owned native Tres host failed.',
          cause,
        })
      return false
    })
    onBeforeUnmount(() => {
      observer.retire()
      retired = true
      root?.renderer.loop.stop()
      releaseSizing?.()
      props.measurement.trackRetirement(owner.dispose())
    })
    return () => {
      const request = props.request
      if (request.mode !== 'external') return null
      return h(
        'div',
        {
          'data-lab-surface': 'external',
          style: {
            width: `${request.viewport.width}px`,
            height: `${request.viewport.height}px`,
            position: 'relative',
          },
        },
        [
          h(
            TresCanvas,
            {
              renderer: factory,
              camera,
              dpr: request.viewport.dpr,
              renderMode: 'always',
              outputColorSpace: LinearSRGBColorSpace,
              toneMapping: NoToneMapping,
              toneMappingExposure: 1,
              onReady: (context: TresContext) => {
                root = context
                if (!['initialized', 'ready'].includes(state.value.status)) {
                  context.renderer.loop.stop()
                  initializationStopped = true
                } else resume()
              },
              onError: (cause: unknown) => {
                if (!retired)
                  owner.reportError({
                    code: 'renderer',
                    message: 'Tres host initialization failed.',
                    cause,
                  })
              },
            },
            {
              default: () =>
                !retired &&
                ['initialized', 'ready'].includes(state.value.status)
                  ? h(HostScene, {
                      measurement: props.measurement,
                      request: props.request,
                      mounted: props.mounted,
                      camera,
                      generation: state.value.generation,
                      completeFrame: () => owner.completeFrame(),
                      reportRenderError: (error: GradientError) =>
                        owner.reportError(error),
                    })
                  : null,
            }
          ),
        ]
      )
    }
  },
})

export const VueLabScene = defineComponent({
  name: 'LabVueNativeScene',
  props: { measurement: measurementProp },
  setup(props) {
    return () => {
      const request = props.measurement.requests.value
      const mounted = props.measurement.gradientMounted.value
      const epoch = props.measurement.gradientEpoch.value
      if (request.mode === 'source')
        return h(SourceSurface, {
          key: `source:${epoch}`,
          request,
          mounted,
          measurement: props.measurement,
        })
      if (request.mode === 'external')
        return h(ExternalSurface, {
          key: `external:${request.backend}`,
          request,
          mounted,
          measurement: props.measurement,
        })
      return mounted
        ? h(ManagedSurface, {
            key: `managed:${epoch}`,
            request,
            mounted,
            measurement: props.measurement,
          })
        : null
    }
  },
})

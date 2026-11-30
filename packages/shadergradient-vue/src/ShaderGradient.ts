import { useLoop, useTresContext } from '@tresjs/core'
import CameraControls from 'camera-controls'
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import {
  ErrorCodes,
  callWithAsyncErrorHandling,
  computed,
  defineComponent,
  effectScope,
  getCurrentInstance,
  h,
  inject,
  onBeforeUnmount,
  onMounted,
  onScopeDispose,
  ref,
  watch,
  watchEffect,
} from 'vue'
import type { PropType } from 'vue'
import { HalftoneShader, defaultEnvBasePath } from '@shadergradient/core'
import { canvasContext } from './legacy-context'
import type { LegacyManagedLease } from './legacy-context'
import { createMaterial, updateMaterial } from './material'
import type { ResolvedGradientProps } from './material'
import { gradientProps } from './props'
import type { ShaderGradientProps } from './props'

const queryOptions: Record<string, readonly string[]> = {
  type: ['plane', 'sphere', 'waterPlane'],
  shader: ['defaults', 'positionMix', 'cosmic', 'glass'],
  animate: ['on', 'off'],
  loop: ['on', 'off'],
  range: ['enabled', 'disabled'],
  lightType: ['3d', 'env'],
  envPreset: ['city', 'dawn', 'lobby'],
  grain: ['on', 'off'],
}

type ElapsedTimeHandler =
  | ((elapsedTime: number) => void)
  | ((elapsedTime: number) => void)[]

const settingKeys = Object.keys(
  gradientProps
) as (keyof ResolvedGradientProps)[]

export const ShaderGradient = defineComponent({
  name: 'ShaderGradient',
  inheritAttrs: false,
  props: {
    ...gradientProps,
    // Listener props, rather than runtime emits, observe paused replacements.
    onElapsedTimeUpdate: [Function, Array] as PropType<ElapsedTimeHandler>,
    onElapsedTimeUpdateOnce: [Function, Array] as PropType<ElapsedTimeHandler>,
  },
  emits: {
    cameraUpdate: (_updates: Partial<ShaderGradientProps>) => true,
    error: (_error: unknown) => true,
  },
  setup(passedProps, { emit }) {
    const eventOwner = getCurrentInstance()
    const context = useTresContext()

    const inheritedCanvas = inject(canvasContext, undefined)
    const canvas = inheritedCanvas?.matches(context)
      ? inheritedCanvas
      : undefined
    const reducedMotion = canvas?.reducedMotion ?? ref(false)
    const envBasePath = canvas?.envBasePath ?? ref(defaultEnvBasePath)
    const enabled = ref(false)
    let mounted = false
    let initializedClock = false
    let activeLease: LegacyManagedLease | undefined
    const clockRenderer = context.renderer.instance
    const clockScene = context.scene.value
    const clockGeneration = canvas?.state.generation
    let notifiedHandler: unknown
    let notifiedOnceHandler: unknown
    let notifiedElapsed: number | undefined
    let notifiedOnce = false
    const elapsedArguments: [number] = [0]
    let retired = false
    const retire = () => {
      retired = true
      enabled.value = false
    }
    onBeforeUnmount(retire)
    onScopeDispose(retire)
    const props = computed(() => {
      if (passedProps.control !== 'query') return passedProps
      const source = passedProps.urlString
      const query = new URLSearchParams(
        source.slice(source.indexOf('?') + 1).split('#')[0]
      )
      const overrides: Record<string, string | number | boolean> = {}
      const declared: Record<string, unknown> = {}
      for (const key of settingKeys) {
        const fallback = passedProps[key]
        declared[key] = fallback
        if (key === 'mode' || key === 'control' || key === 'urlString') continue
        const value = query.get(key)
        if (value === null || value === '') continue
        if (typeof fallback === 'number') {
          if (Number.isFinite(Number(value))) overrides[key] = Number(value)
        } else if (typeof fallback === 'boolean') {
          if (value === 'true' || value === 'false')
            overrides[key] = value === 'true'
        } else if (!queryOptions[key] || queryOptions[key].includes(value)) {
          overrides[key] = value
        }
      }
      return { ...declared, ...overrides } as ResolvedGradientProps
    })
    const settingSources = settingKeys.map((key) => () => props.value[key])

    const group = new THREE.Group()
    const mesh = new THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshPhysicalMaterial
    >()
    mesh.name = 'shadergradient-mesh'
    group.add(mesh)
    const materialVersion = ref(0)
    const tintColor = new THREE.Color()

    watch(
      [() => props.value.type, () => props.value.shader === 'glass'],
      ([type, glass]) => {
        const previous = mesh.geometry
        mesh.geometry =
          type === 'sphere'
            ? new THREE.IcosahedronGeometry(1, 64)
            : new THREE.PlaneGeometry(
                10,
                10,
                type === 'waterPlane' || glass ? 192 : 1,
                192
              )
        previous.dispose()
      },
      { immediate: true }
    )
    watch(
      [() => props.value.type, () => props.value.shader],
      () => {
        const previous = mesh.material
        mesh.material = createMaterial(props.value, tintColor)
        previous.dispose()
        materialVersion.value++
      },
      { immediate: true }
    )
    let elapsed = props.value.uTime
    let declaredTime = props.value.uTime
    watchEffect(() => {
      initializedClock = false
      void materialVersion.value
      const settings = props.value
      if (settings.uTime !== declaredTime) elapsed = settings.uTime
      declaredTime = settings.uTime
      updateMaterial(mesh.material, settings, tintColor)
      synchronizeTime(settings)
      mesh.position.set(
        settings.positionX,
        settings.positionY,
        settings.positionZ
      )
      mesh.rotation.set(
        ...([settings.rotationX, settings.rotationY, settings.rotationZ].map(
          THREE.MathUtils.degToRad
        ) as [number, number, number])
      )
      initializedClock = true
    })
    watch(() => props.value.uTime, notifyElapsedTime, { flush: 'post' })

    const loop = useLoop()
    function synchronizeTime(settings: ResolvedGradientProps): void {
      let time = elapsed
      if (
        settings.loop === 'on' &&
        Number.isFinite(settings.loopDuration) &&
        settings.loopDuration > 0
      ) {
        time =
          ((time % settings.loopDuration) + settings.loopDuration) %
          settings.loopDuration
      } else if (
        settings.range === 'enabled' &&
        Number.isFinite(settings.rangeStart) &&
        Number.isFinite(settings.rangeEnd) &&
        settings.rangeEnd > settings.rangeStart
      ) {
        time =
          settings.rangeStart +
          (((time % (settings.rangeEnd - settings.rangeStart)) +
            settings.rangeEnd -
            settings.rangeStart) %
            (settings.rangeEnd - settings.rangeStart))
      }
      mesh.material.userData.uTime.value = time
    }
    const animation = loop.onBeforeRender(({ delta }) => {
      if (retired || !enabled.value) return
      const settings = props.value
      if (settings.animate === 'on' && !reducedMotion.value) elapsed += delta
      synchronizeTime(settings)
      notifyElapsedTime()
    })
    onScopeDispose(animation.off)

    function clockIsCurrent(): boolean {
      const mode = passedProps.mode ?? (canvas ? 'managed' : 'external')
      return (
        mounted &&
        initializedClock &&
        !retired &&
        enabled.value &&
        context.renderer.instance === clockRenderer &&
        clockRenderer instanceof THREE.WebGLRenderer &&
        context.scene.value === clockScene &&
        (!canvas ||
          (canvas.matches(context) &&
            canvas.state.generation === clockGeneration &&
            (canvas.state.status === 'initialized' ||
              canvas.state.status === 'ready'))) &&
        (mode === 'external' || !!activeLease?.active)
      )
    }

    function notifyElapsedTime(): void {
      if (!clockIsCurrent()) return
      const handler = passedProps.onElapsedTimeUpdate
      const onceHandler = passedProps.onElapsedTimeUpdateOnce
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
      const previousElapsed = elapsedArguments[0]
      elapsedArguments[0] = elapsed
      try {
        if (handler)
          callWithAsyncErrorHandling(
            handler,
            eventOwner,
            ErrorCodes.COMPONENT_EVENT_HANDLER,
            elapsedArguments
          )
        if (
          onceHandler &&
          !notifiedOnce &&
          clockIsCurrent() &&
          passedProps.onElapsedTimeUpdateOnce === onceHandler
        ) {
          notifiedOnce = true
          callWithAsyncErrorHandling(
            onceHandler,
            eventOwner,
            ErrorCodes.COMPONENT_EVENT_HANDLER,
            elapsedArguments
          )
        }
      } catch (cause) {
        // Preserve consumer errors outside native animation/renderer handling.
        queueMicrotask(() => {
          throw cause
        })
      } finally {
        // A nested notification restores the outer listener-array argument.
        elapsedArguments[0] = previousElapsed
      }
    }

    onMounted(() => {
      mounted = true
      notifyElapsedTime()
    })
    watch(
      [
        () => passedProps.onElapsedTimeUpdate,
        () => passedProps.onElapsedTimeUpdateOnce,
      ],
      notifyElapsedTime,
      { flush: 'post' }
    )

    function setupManaged(lease: LegacyManagedLease) {
      const ambient = new THREE.AmbientLight()
      const axes = new THREE.AxesHelper(5)
      const environmentReady = ref(false)
      group.add(ambient, axes)
      onScopeDispose(() => {
        group.remove(ambient, axes)
        axes.dispose()
      })
      watchEffect(() => {
        const settings = props.value
        ambient.intensity =
          settings.lightType === '3d'
            ? settings.brightness * Math.PI
            : environmentReady.value
            ? 0
            : 0.4
        axes.visible = settings.toggleAxis
      })

      // Never animate a borrowed host camera or replace its controls instance.
      // The managed camera is registered through Tres's public camera manager.
      const previousCamera = context.camera.activeCamera.value
      if (!(previousCamera instanceof THREE.PerspectiveCamera))
        throw new Error('Managed ShaderGradient requires a perspective camera.')
      const managedCamera = new THREE.PerspectiveCamera().copy(
        previousCamera,
        false
      )
      context.camera.registerCamera(managedCamera, true)
      onScopeDispose(() => {
        if (
          context.camera.activeCamera.value === managedCamera &&
          context.camera.cameras.value.includes(previousCamera)
        )
          context.camera.setActiveCamera(previousCamera)
        context.camera.deregisterCamera(managedCamera)
      })
      watchEffect(() => {
        managedCamera.fov = canvas!.fov.value
        managedCamera.aspect = context.sizes.aspectRatio.value
        managedCamera.updateProjectionMatrix()
      })

      CameraControls.install({ THREE })
      watch(
        [context.camera.activeCamera, context.renderer.isInitialized],
        ([camera, isInitialized], _previous, cleanup) => {
          if (!isInitialized || camera !== managedCamera || !lease.active)
            return
          const renderer = context.renderer.instance as THREE.WebGLRenderer
          const controls = new CameraControls(
            managedCamera,
            renderer.domElement
          )
          controls.maxDistance = 1000
          controls.restThreshold = 0.01
          controls.dollySpeed = 5
          controls.mouseButtons.right = CameraControls.ACTION.NONE
          controls.touches.two = CameraControls.ACTION.NONE
          controls.touches.three = CameraControls.ACTION.NONE
          let initialized = false
          // Resource-local watchers retire with their owner, not a sibling effect.
          const controlsScope = effectScope(true)
          controlsScope.run(() =>
            watch(
              [
                reducedMotion,
                ...(
                  [
                    'type',
                    'enableTransition',
                    'smoothTime',
                    'cAzimuthAngle',
                    'cPolarAngle',
                    'cDistance',
                    'cameraZoom',
                    'zoomOut',
                  ] as const
                ).map((key) => () => props.value[key]),
              ],
              () => {
                if (!lease.active) return
                const settings = props.value
                const transition =
                  initialized &&
                  settings.enableTransition &&
                  !reducedMotion.value
                controls.smoothTime = reducedMotion.value
                  ? 0
                  : settings.smoothTime
                controls.draggingSmoothTime = reducedMotion.value ? 0 : 0.25
                controls.mouseButtons.wheel = controls.mouseButtons.middle =
                  settings.type === 'sphere'
                    ? CameraControls.ACTION.ZOOM
                    : CameraControls.ACTION.DOLLY
                void controls.rotateTo(
                  THREE.MathUtils.degToRad(settings.cAzimuthAngle),
                  THREE.MathUtils.degToRad(settings.cPolarAngle),
                  transition
                )
                void controls.dollyTo(
                  settings.zoomOut || settings.type === 'sphere'
                    ? 14
                    : settings.cDistance,
                  transition
                )
                void controls.zoomTo(
                  settings.type === 'sphere'
                    ? settings.zoomOut
                      ? 5
                      : settings.cameraZoom
                    : 1,
                  transition
                )
                initialized = true
                canvas!.invalidate()
              },
              { immediate: true }
            )
          )
          const onRest = () => {
            if (!lease.active) return
            emit('cameraUpdate', {
              cAzimuthAngle: Math.round(
                THREE.MathUtils.radToDeg(controls.azimuthAngle)
              ),
              cPolarAngle: Math.round(
                THREE.MathUtils.radToDeg(controls.polarAngle)
              ),
              ...(props.value.type === 'sphere'
                ? { cameraZoom: managedCamera.zoom }
                : { cDistance: controls.distance }),
            })
          }
          controls.addEventListener('rest', onRest)
          const frame = loop.onBeforeRender(({ delta }) => {
            if (lease.active && controls.update(delta)) canvas!.invalidate()
          })
          cleanup(() => {
            controlsScope.stop()
            frame.off()
            controls.removeEventListener('rest', onRest)
            controls.dispose()
          })
        },
        { immediate: true }
      )

      const lightType = computed(() => props.value.lightType)
      const envPreset = computed(() => props.value.envPreset)
      const grain = computed(() => props.value.grain)
      const grainBlending = computed(() => props.value.grainBlending)
      watch(
        [lightType, envPreset, envBasePath, context.scene],
        (_selection, _previous, cleanup) => {
          if (lightType.value !== 'env') {
            lease.publication('ready')
            return
          }
          const scene = context.scene.value
          const preset = envPreset.value
          const basePath = envBasePath.value.replace(/\/?$/, '/')
          const current = () =>
            active &&
            lease.active &&
            props.value.lightType === 'env' &&
            props.value.envPreset === preset &&
            envBasePath.value.replace(/\/?$/, '/') === basePath
          let previous: THREE.Texture | null = null
          let active = true
          let installed = false
          let settled = false
          let failed = false
          let released = false
          let texture: THREE.DataTexture | undefined
          environmentReady.value = false
          lease.publication('pending')
          const releaseTexture = () => {
            if (released || !texture) return
            released = true
            if (installed && scene.environment === texture)
              scene.environment = previous
            texture.dispose()
          }
          const fail = (error: unknown) => {
            settled = true
            failed = true
            releaseTexture()
            if (!current()) return
            lease.publication('error', error)
            emit('error', error)
          }
          try {
            // Retain the DataTextureLoader placeholder even on HTTP/decode failure.
            texture = new HDRLoader().load(
              `${basePath}${preset}.hdr`,
              (loaded) => {
                texture = loaded
                settled = true
                if (!current()) {
                  releaseTexture()
                  return
                }
                loaded.mapping = THREE.EquirectangularReflectionMapping
                previous = scene.environment
                scene.environment = loaded
                installed = true
                environmentReady.value = true
                lease.publication('ready')
              },
              undefined,
              fail
            )
            if (settled && (failed || !current())) releaseTexture()
          } catch (error) {
            fail(error)
          }
          cleanup(() => {
            active = false
            environmentReady.value = false
            if (settled) releaseTexture()
          })
        },
        { immediate: true }
      )

      let composer: EffectComposer | undefined
      watchEffect((cleanup) => {
        const camera = context.camera.activeCamera.value
        if (grain.value === 'off' || !camera) return
        if (!context.renderer.isInitialized.value) return
        const renderer = context.renderer.instance as THREE.WebGLRenderer
        const effect = new EffectComposer(renderer)
        const renderPass = new RenderPass(context.scene.value, camera)
        const grainPass = new ShaderPass(HalftoneShader)
        effect.addPass(renderPass)
        effect.addPass(grainPass)
        composer = effect
        const composerScope = effectScope(true)
        composerScope.run(() =>
          watch(
            [context.sizes.width, context.sizes.height, grainBlending],
            ([width, height, blending]) => {
              effect.setPixelRatio(renderer.getPixelRatio())
              effect.setSize(width, height)
              grainPass.uniforms.width.value = width
              grainPass.uniforms.height.value = height
              grainPass.uniforms.blending.value = blending
              canvas!.invalidate()
            },
            { immediate: true }
          )
        )
        cleanup(() => {
          composerScope.stop()
          if (composer === effect) composer = undefined
          grainPass.dispose()
          renderPass.dispose()
          effect.dispose()
        })
      })
      const restoreRender = lease.selectRender(
        () => {
          const camera = context.camera.activeCamera.value
          if (composer) composer.render()
          else if (camera)
            (context.renderer.instance as THREE.WebGLRenderer).render(
              context.scene.value,
              camera
            )
        },
        (error) => emit('error', error)
      )
      onScopeDispose(restoreRender)
    }

    watch(
      () => passedProps.mode ?? (canvas ? 'managed' : 'external'),
      (mode, _previous, cleanup) => {
        if (mode === 'external') {
          enabled.value = true
          cleanup(() => {
            enabled.value = false
          })
          return
        }
        let lease: LegacyManagedLease | undefined
        const scope = effectScope()
        try {
          if (!canvas)
            throw Object.assign(
              new Error(
                'Managed ShaderGradient requires ShaderGradientCanvas; use mode="external" in a borrowed TresCanvas.'
              ),
              { code: 'missing-context' }
            )
          lease = canvas.acquireManaged(context)
          activeLease = lease
          scope.run(() => setupManaged(lease!))
          enabled.value = true
        } catch (error) {
          enabled.value = false
          try {
            scope.stop()
            if (lease?.active) canvas?.reportError(error)
          } finally {
            lease?.release()
          }
          if (activeLease === lease) activeLease = undefined
          emit('error', error)
        }
        cleanup(() => {
          enabled.value = false
          scope.stop()
          lease?.release()
          if (activeLease === lease) activeLease = undefined
        })
      },
      { immediate: true, flush: 'sync' }
    )
    watch(
      [enabled, ...settingSources],
      ([active]) => {
        if (!active) return
        canvas?.invalidate()
        if (!canvas) {
          if (context.renderer.mode === 'manual') context.renderer.advance()
          else context.renderer.invalidate()
        }
      },
      { immediate: true }
    )
    onScopeDispose(() => {
      mesh.geometry.dispose()
      mesh.material.dispose()
      group.remove(mesh)
    })

    // Keep owned slots alive across mode changes, but never attach a rejected
    // contender to the scene. Tres detaches this primitive without disposing it.
    return () =>
      enabled.value ? h('primitive', { object: group, dispose: null }) : null
  },
})

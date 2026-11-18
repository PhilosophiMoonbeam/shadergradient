<script lang="ts">
  import { createThrelteContext, T } from '@threlte/core'
  import { ShaderGradient } from '@shadergradient/svelte'
  import { resolveExternalSettings } from '@shadergradient/core'
  import { onDestroy, untrack } from 'svelte'
  import {
    LinearSRGBColorSpace,
    NoToneMapping,
    PerspectiveCamera,
    EquirectangularReflectionMapping,
    FogExp2,
  } from 'three'
  import type { Texture } from 'three'
  import type { WebGPURenderer } from 'three/webgpu'
  import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
  import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
  import type { LabRequest } from '../contract'
  import type { NativeLabMeasurement } from './measurement'
  import SceneProbe from './SceneProbe.svelte'
  import Backdrop from './Backdrop.svelte'

  let {
    canvas,
    element,
    renderer,
    request,
    measurement,
    mounted,
  }: {
    canvas: HTMLCanvasElement
    element: HTMLDivElement
    renderer: WebGPURenderer
    request: Extract<LabRequest, { mode: 'external' }>
    measurement: NativeLabMeasurement
    mounted: boolean
  } = $props()
  const session = untrack(() => ({ canvas, element, renderer, measurement }))
  const context = createThrelteContext(() => ({
    canvas: session.canvas,
    dom: session.element,
    createRenderer: () => session.renderer,
    renderMode: 'always',
    autoRender: true,
    dpr: request.viewport.dpr,
    colorSpace: LinearSRGBColorSpace,
    toneMapping: NoToneMapping,
    shadows: false,
  }))
  // Observe the existing public scheduler before any child installs SDK tasks.
  const releaseHostDispatch = session.measurement.observeHostDispatch(context)
  const camera = new PerspectiveCamera()
  const controls = new OrbitControls(camera, session.canvas)
  controls.enableDamping = false
  session.measurement.controls = controls
  const elapsedTimeHandler = session.measurement.elapsedTimeHandler
  const gradient = $derived(
    request.active
      ? request.gradient
      : {
          ...resolveExternalSettings(request.gradient),
          animate: 'off' as const,
        }
  )
  const cameraSelection = $derived(JSON.stringify(request.host.camera))
  const controlsEnabled = $derived(request.host.controlsEnabled)
  const fogSelection = $derived(JSON.stringify(request.host.fog ?? null))
  $effect(() => {
    fogSelection
    const settings = untrack(() => request.host.fog)
    const previous = context.scene.fog
    const fog = settings ? new FogExp2(settings.color, settings.density) : null
    context.scene.fog = fog
    context.invalidate()
    return () => {
      if (context.scene.fog === fog) context.scene.fog = previous
    }
  })
  const environmentURL = $derived(
    request.host.environment === 'none'
      ? null
      : `${request.recipe.capture.envBasePath.replace(/\/*$/, '/')}${request.recipe.capture.environmentFiles[request.host.environment]}`
  )
  $effect(() => {
    cameraSelection
    const host = untrack(() => request.host)
    camera.position.set(...host.camera.position)
    camera.fov = host.camera.fov
    camera.near = host.camera.near
    camera.far = host.camera.far
    camera.zoom = host.camera.zoom
    controls.target.set(...host.camera.target)
    camera.lookAt(controls.target)
    camera.updateProjectionMatrix()
    controls.update()
    context.invalidate()
  })
  $effect(() => {
    controls.enabled = controlsEnabled
  })
  $effect(() => {
    const url = environmentURL
    if (url === null) {
      measurement.setHostEnvironment({ status: 'disabled' })
      return
    }
    measurement.setHostEnvironment({ status: 'loading' })
    let active = true
    let texture: Texture | undefined
    const previous = context.scene.environment
    let pending: Texture | undefined
    const disposed = new WeakSet<Texture>()
    const disposeTexture = (value: Texture | undefined) => {
      if (!value || disposed.has(value)) return
      disposed.add(value)
      value.dispose()
    }
    const failed = (cause: unknown) => {
      disposeTexture(pending)
      if (!active) return
      const error = {
        code: 'environment' as const,
        message: `Host HDR could not load: ${url}`,
        cause,
      }
      measurement.setHostEnvironment({ status: 'error', error })
      measurement.error(error)
    }
    try {
      pending = new HDRLoader().load(
        url,
        (loaded) => {
          if (!active) {
            disposeTexture(loaded)
            return
          }
          texture = loaded
          loaded.mapping = EquirectangularReflectionMapping
          context.scene.environment = loaded
          measurement.setHostEnvironment({ status: 'ready' })
          context.invalidate()
        },
        undefined,
        failed
      )
    } catch (cause) {
      failed(cause)
    }
    return () => {
      active = false
      if (texture && context.scene.environment === texture)
        context.scene.environment = previous
      disposeTexture(texture)
      disposeTexture(pending)
    }
  })
  onDestroy(() => {
    releaseHostDispatch()
    controls.dispose()
    if (measurement.controls === controls) measurement.controls = null
  })
</script>

<T is={camera} makeDefault dispose={false} />
<T.AmbientLight intensity={1.2} />
<T.DirectionalLight position={[2, 4, 5]} intensity={3} />
<SceneProbe {measurement} />
<Backdrop
  recipe={request.recipe.capture.scene}
  background={request.host.background}
  preserveFog
/>
{#if mounted}
  <ShaderGradient
    {...gradient}
    mode="external"
    onError={measurement.error}
    onElapsedTimeUpdate={$elapsedTimeHandler}
  />
{/if}

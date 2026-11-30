<script lang="ts">
  import { useStage, useThrelte } from '@threlte/core'
  import { untrack } from 'svelte'
  import { BufferGeometry, Material, Mesh, Texture } from 'three'
  import type { Object3D } from 'three'
  import type { GradientRenderer } from '@shadergradient/three'
  import {
    isCommonRenderer,
    rendererContextLost,
    type FixtureController,
    type SceneProbe,
  } from './fixture'

  let {
    controller,
    channel,
  }: { controller: FixtureController; channel: 'main' | 'external' } = $props()
  const threlte = useThrelte<GradientRenderer>()
  const renderer = threlte.renderer
  const scene = threlte.scene
  const counts = untrack(() => controller.counters)
  const observed = new WeakSet<object>()
  const cleanup = new Set<() => void>()
  let renderSerial = 0
  let publishedSerial = 0
  let renderDepth = 0
  let lost = false
  let disposed = false
  const probe: SceneProbe = {
    scene,
    renderer,
    dom: threlte.dom,
    camera: () => threlte.camera.current,
    invalidate: threlte.invalidate,
    frames: 0,
    width: 0,
    height: 0,
    bufferWidth: 0,
    bufferHeight: 0,
    dpr: 0,
    initialCameraUuid: threlte.camera.current.uuid,
    initialEnvironmentUuid: scene.environment?.uuid ?? null,
    initialRendererIdentity: untrack(() => controller.identity(renderer)),
  }
  function observeResource(resource: BufferGeometry | Material | Texture) {
    if (observed.has(resource)) return
    observed.add(resource)
    const onDispose = () => {
      if (resource instanceof BufferGeometry) counts.geometryDisposals += 1
      else if (resource instanceof Material) counts.materialDisposals += 1
      else counts.textureDisposals += 1
      resource.removeEventListener('dispose', onDispose)
      cleanup.delete(remove)
    }
    const remove = () => resource.removeEventListener('dispose', onDispose)
    resource.addEventListener('dispose', onDispose)
    cleanup.add(remove)
  }
  function observeObject(object: Object3D) {
    if (!(object instanceof Mesh) && object.type !== 'AxesHelper') return
    const renderable = object as Mesh
    if (renderable.geometry) observeResource(renderable.geometry)
    const materials = renderable.material
    if (Array.isArray(materials)) {
      for (const material of materials) observeResource(material)
    } else if (materials) observeResource(materials)
  }
  function scan() {
    scene.traverse(observeObject)
    if (scene.environment) observeResource(scene.environment)
  }
  const originalAdd = scene.add
  const instrumentedAdd: typeof scene.add = function (
    this: typeof scene,
    ...objects
  ) {
    for (const object of objects) object.traverse(observeObject)
    return originalAdd.apply(this, objects)
  }
  scene.add = instrumentedAdd
  // Observe real public submissions, including the grain pipeline's final quad.
  // An offscreen pass, nested scene pass, or thrown render is not completed output.
  const originalRender = renderer.render
  const instrumentedRender: typeof renderer.render = function (
    this: GradientRenderer,
    renderScene,
    camera
  ) {
    scan()
    const finalTarget = renderDepth === 0 && this.getRenderTarget() === null
    renderDepth += 1
    try {
      const result = originalRender.call(this, renderScene, camera)
      counts.rendererCalls += 1
      if (finalTarget && rendererContextLost(this) !== true) renderSerial += 1
      return result
    } finally {
      renderDepth -= 1
    }
  }
  renderer.render = instrumentedRender
  function contextLost() {
    if (lost) return
    lost = true
    if (channel === 'external') counts.contextLosses += 1
    controller.notify()
  }
  function contextRestored() {
    lost = false
    controller.notify()
  }
  renderer.domElement.addEventListener('webglcontextlost', contextLost)
  renderer.domElement.addEventListener('webglcontextrestored', contextRestored)
  // The fixture's early public-prototype observer sees the owned common
  // renderer's underlying disposal; never wrap its later instance gate here.
  if (!isCommonRenderer(renderer)) {
    const classic = renderer
    const originalDispose = classic.dispose
    const instrumentedDispose: typeof classic.dispose = function (
      this: typeof classic
    ) {
      counts.classicRendererDisposals += 1
      try {
        return originalDispose.call(this)
      } finally {
        disposed = true
        if (this.dispose === instrumentedDispose) this.dispose = originalDispose
        queueMicrotask(() => {
          for (const remove of cleanup) remove()
          cleanup.clear()
        })
        controller.notify()
      }
    }
    classic.dispose = instrumentedDispose
  }
  const release = untrack(() => controller.attach(channel, probe))
  const stage = useStage(Symbol('fixture-completed-output'), {
    after: threlte.renderStage,
  })
  stage.createTask(Symbol('fixture-completed-output'), () => {
    if (
      disposed ||
      lost ||
      publishedSerial === renderSerial ||
      rendererContextLost(renderer) === true ||
      !controller.frameEligible(channel)
    )
      return
    if (
      renderer.domElement.width <= 0 ||
      renderer.domElement.height <= 0 ||
      threlte.size.current.width <= 0 ||
      threlte.size.current.height <= 0
    )
      return
    publishedSerial = renderSerial
    probe.width = threlte.size.current.width
    probe.height = threlte.size.current.height
    probe.bufferWidth = renderer.domElement.width
    probe.bufferHeight = renderer.domElement.height
    probe.dpr = renderer.getPixelRatio()
    probe.frames += 1
    counts.completedFrames += 1
    controller.notify()
  })
  $effect.pre(() => () => {
    disposed = true
    threlte.scheduler.removeStage(stage)
    release()
    if (scene.add === instrumentedAdd) scene.add = originalAdd
    if (renderer.render === instrumentedRender) renderer.render = originalRender
    renderer.domElement.removeEventListener('webglcontextlost', contextLost)
    renderer.domElement.removeEventListener(
      'webglcontextrestored',
      contextRestored
    )
    queueMicrotask(() => {
      for (const remove of cleanup) remove()
      cleanup.clear()
    })
  })
</script>

<script lang="ts">
  import { useStage, useThrelte } from '@threlte/core'
  import { untrack } from 'svelte'
  import type { GradientRenderer } from '@shadergradient/three'
  import {
    isCommonRenderer,
    selectedBackend,
    webglContext,
  } from './renderer-observation'
  import type {
    BindingController,
    BindingFrame,
    BindingScene,
  } from './binding-probe'

  let { controller }: { controller: BindingController } = $props()
  const threlte = useThrelte<GradientRenderer>()
  const renderer = threlte.renderer
  const mainScene = threlte.scene
  const owner = untrack(() => controller)
  let sceneRenders = 0
  let frameStart = 0
  let screenRenders = 0
  let screenFrameStart = 0
  let renderStageOpen = false
  let disposed = false
  let requested:
    | {
        resolve(frame: BindingFrame): void
        reject(error: Error): void
        started: boolean
      }
    | undefined
  const scene: BindingScene = {
    renderer,
    autoRender: () => threlte.autoRender.current,
    setAutoRender: (value) => threlte.autoRender.set(value),
    frame() {
      if (disposed)
        return Promise.reject(new Error('The renderer was disposed.'))
      if (requested)
        return Promise.reject(new Error('A binding frame is already pending.'))
      const { promise, resolve, reject } = Promise.withResolvers<BindingFrame>()
      requested = { resolve, reject, started: false }
      threlte.invalidate()
      return promise
    },
  }
  // Install synchronously: the following sibling deliberately throws before
  // onMount or an effect can run in the initialization-failure scenario.
  const originalRender = renderer.render
  const instrumentedRender: typeof renderer.render = function (
    this: typeof renderer,
    renderScene,
    camera
  ) {
    const defaultOutput =
      this.getRenderTarget() === null &&
      (!isCommonRenderer(this) || this.getOutputRenderTarget() === null)
    const result = originalRender.call(this, renderScene, camera)
    if (renderStageOpen && defaultOutput) screenRenders += 1
    if (renderStageOpen && renderScene === mainScene) sceneRenders += 1
    return result
  }
  renderer.render = instrumentedRender
  const originalDispose: (this: GradientRenderer) => void | Promise<void> =
    renderer.dispose
  const instrumentedDispose: typeof renderer.dispose = function (
    this: typeof renderer
  ) {
    // Revoke pending work before forwarding to the existing disposal authority.
    disposed = true
    renderStageOpen = false
    owner.disposed(renderer)
    requested?.reject(new Error('The renderer was disposed before its frame.'))
    requested = undefined
    if (this.render === instrumentedRender) this.render = originalRender
    return originalDispose.call(this)
  }
  renderer.dispose = instrumentedDispose
  const release = owner.attach(scene)
  const before = useStage(Symbol('binding-frame-start'), {
    after: threlte.mainStage,
    before: threlte.renderStage,
  })
  before.createTask(Symbol('binding-frame-start'), () => {
    frameStart = sceneRenders
    screenFrameStart = screenRenders
    renderStageOpen = true
    if (requested && threlte.shouldRender()) requested.started = true
  })
  const after = useStage(Symbol('binding-frame-completed'), {
    after: threlte.renderStage,
  })
  after.createTask(Symbol('binding-frame-completed'), () => {
    renderStageOpen = false
    if (
      disposed ||
      !selectedBackend(renderer) ||
      webglContext(renderer)?.isContextLost()
    )
      return
    const element = renderer.domElement
    const rect = element.getBoundingClientRect()
    if (
      element.width <= 0 ||
      element.height <= 0 ||
      rect.width <= 0 ||
      rect.height <= 0
    )
      return
    if (!owner.rendererReady()) return
    const delta = sceneRenders - frameStart
    if (delta <= 0 || screenRenders <= screenFrameStart) return
    owner.completed(scene)
    if (!requested?.started) return
    const pending = requested
    requested = undefined
    pending.resolve({
      sceneRenders: delta,
      width: renderer.domElement.width,
      height: renderer.domElement.height,
    })
  })
  $effect.pre(() => () => {
    threlte.scheduler.removeStage(before)
    threlte.scheduler.removeStage(after)
    release()
    requested?.reject(new Error('The scene was removed before its frame.'))
    requested = undefined
    if (renderer.render === instrumentedRender) renderer.render = originalRender
    // Do not restore dispose here: Threlte owns the actual renderer disposal.
  })
</script>

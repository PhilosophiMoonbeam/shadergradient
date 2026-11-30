<script lang="ts">
  import { useStage, useTask, useThrelte } from '@threlte/core'
  import { untrack } from 'svelte'
  import type { GradientRenderer } from '@shadergradient/three'
  import { isCommonRenderer, rendererContextLost } from './fixture'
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
  let finalRenders = 0
  let defaultSceneRenders = 0
  let completedFinal = 0
  let rendersOutsideStage = 0
  let insideRenderStage = false
  let renderDepth = 0
  let frameSceneStart = 0
  let frameFinalStart = 0
  let frameDefaultSceneStart = 0
  let disposed = false
  let requested:
    | {
        resolve(frame: BindingFrame): void
        reject(error: Error): void
        started: boolean
        switchAutoRender: boolean
      }
    | undefined
  const scene: BindingScene = {
    renderer,
    autoRender: () => threlte.autoRender.current,
    setAutoRender: (value) => threlte.autoRender.set(value),
    frame(switchAutoRender = false) {
      if (disposed)
        return Promise.reject(new Error('The renderer was disposed.'))
      if (requested)
        return Promise.reject(new Error('A binding frame is already pending.'))
      const { promise, resolve, reject } = Promise.withResolvers<BindingFrame>()
      requested = { resolve, reject, started: false, switchAutoRender }
      threlte.invalidate()
      return promise
    },
    inspectHost() {
      return {
        sceneUuid: mainScene.uuid,
        cameraUuid: threlte.camera.current.uuid,
        originalCameraUuid:
          mainScene.getObjectByName('binding-host-camera')?.uuid ?? null,
        siblingUuid:
          mainScene.getObjectByName('binding-consumer-owned-host-box')?.uuid ??
          null,
        gradientUuid: mainScene.getObjectByName('shadergradient-mesh')?.uuid ?? null,
        contextLost: rendererContextLost(renderer),
        rendersOutsideStage,
      }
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
    const topLevel = renderDepth === 0
    const defaultTarget =
      topLevel &&
      this.getRenderTarget() === null &&
      (!isCommonRenderer(this) || this.getOutputRenderTarget() === null)
    renderDepth += 1
    try {
      const result = originalRender.call(this, renderScene, camera)
      if (topLevel) {
        if (!insideRenderStage) rendersOutsideStage += 1
        const nativeScene = renderScene === mainScene
        if (nativeScene) sceneRenders += 1
        if (defaultTarget && rendererContextLost(this) !== true) {
          finalRenders += 1
          if (nativeScene) defaultSceneRenders += 1
        }
      }
      return result
    } finally {
      renderDepth -= 1
    }
  }
  renderer.render = instrumentedRender
  const originalDispose: (this: GradientRenderer) => void | Promise<void> =
    renderer.dispose
  const instrumentedDispose: typeof renderer.dispose = function (
    this: typeof renderer
  ) {
    owner.disposed(renderer)
    try {
      return originalDispose.call(this)
    } finally {
      disposed = true
      requested?.reject(
        new Error('The renderer was disposed before its frame.')
      )
      requested = undefined
      // Retain the forwarding wrapper so repeated actual disposals remain visible.
      if (this.render === instrumentedRender) this.render = originalRender
    }
  }
  renderer.dispose = instrumentedDispose
  const release = owner.attach(scene)
  useTask(
    () => {
      if (!requested?.switchAutoRender || !threlte.shouldRender()) return
      if (!threlte.autoRender.current) {
        requested.reject(
          new Error('The native task must be enabled before the handoff.')
        )
        requested = undefined
        return
      }
      // Do not stop the native task or draw here. The host store changes now;
      // Threlte applies that change to its render task after this scheduler turn.
      threlte.autoRender.set(false)
      requested.switchAutoRender = false
    },
    { stage: threlte.mainStage, autoInvalidate: false }
  )
  const before = useStage(Symbol('binding-frame-start'), {
    after: threlte.mainStage,
    before: threlte.renderStage,
  })
  before.createTask(Symbol('binding-frame-start'), () => {
    insideRenderStage = true
    frameSceneStart = sceneRenders
    frameFinalStart = finalRenders
    frameDefaultSceneStart = defaultSceneRenders
    if (requested && threlte.shouldRender()) requested.started = true
  })
  const after = useStage(Symbol('binding-frame-completed'), {
    after: threlte.renderStage,
  })
  after.createTask(Symbol('binding-frame-completed'), () => {
    insideRenderStage = false
    if (disposed || rendererContextLost(renderer) === true) return
    if (finalRenders !== completedFinal) {
      completedFinal = finalRenders
      owner.completed(scene)
    }
    if (!requested?.started) return
    const pending = requested
    requested = undefined
    const defaultSceneDelta = defaultSceneRenders - frameDefaultSceneStart
    const sceneDelta = sceneRenders - frameSceneStart
    pending.resolve({
      sceneRenders: sceneDelta,
      defaultRenders: finalRenders - frameFinalStart,
      defaultSceneRenders: defaultSceneDelta,
      offscreenSceneRenders: sceneDelta - defaultSceneDelta,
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

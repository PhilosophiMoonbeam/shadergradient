<script lang="ts">
  import { useThrelte } from '@threlte/core'
  import { onDestroy, untrack } from 'svelte'
  import type { GradientRenderer } from '@shadergradient/three'
  import type { SourceSceneReference } from './renderer-observation'

  let {
    connect,
  }: {
    connect(refs: SourceSceneReference): () => void
  } = $props()
  const context = useThrelte<GradientRenderer>()
  const refs: SourceSceneReference = {
    renderer: context.renderer,
    scene: context.scene,
    camera: () => context.camera.current,
  }
  // These refs come from the public host context, not a retained completed-frame loan.
  const release = untrack(() => connect(refs))
  onDestroy(release)
</script>

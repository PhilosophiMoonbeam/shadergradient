<script lang="ts">
  import { useThrelte } from '@threlte/core'
  import { onDestroy, untrack } from 'svelte'
  import type { GradientRenderer } from '@shadergradient/three'
  import type { MirrorSceneRefs } from './fixture'

  let { attach }: { attach(refs: MirrorSceneRefs): () => void } = $props()
  const threlte = useThrelte<GradientRenderer>()
  const refs: MirrorSceneRefs = {
    renderer: threlte.renderer,
    scene: threlte.scene,
    camera: () => threlte.camera.current,
  }
  const release = untrack(() => attach(refs))
  onDestroy(release)
</script>

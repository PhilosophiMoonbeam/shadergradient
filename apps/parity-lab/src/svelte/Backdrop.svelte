<script lang="ts">
  import { T, useThrelte } from '@threlte/core'
  import { Color } from 'three'
  import type { WebGPURenderer } from 'three/webgpu'
  import type { LabSceneRecipe } from '../contract'

  let {
    recipe,
    background = recipe.background,
    preserveFog = false,
  }: {
    recipe: LabSceneRecipe
    background?: string
    preserveFog?: boolean
  } = $props()
  const context = useThrelte<WebGPURenderer>()
  $effect(() => {
    const previous = context.scene.background
    const color = new Color(background)
    context.scene.background = color
    if (!preserveFog) context.scene.fog = null
    context.invalidate()
    return () => {
      if (context.scene.background === color)
        context.scene.background = previous
    }
  })
</script>

{#each recipe.opaqueBackdrop as object (object.id)}
  <T.Mesh name={`lab-backdrop-${object.id}`} position={[...object.position]}>
    {#if object.geometry === 'plane'}
      <T.PlaneGeometry args={[object.size[0], object.size[1]]} />
    {:else}
      <T.BoxGeometry args={[...object.size]} />
    {/if}
    <T.MeshBasicMaterial color={object.color} transparent={false} opacity={1} />
  </T.Mesh>
{/each}

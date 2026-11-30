<script lang="ts">
  import { getAllContexts, onDestroy, untrack } from 'svelte'
  import { useThrelte } from '@threlte/core'
  import type { CanvasLifecycleContext } from '@shadergradient/three'
  import type { WebGPURenderer } from 'three/webgpu'
  import type { StarterObservation, SurfaceScope } from './observation'
  let {
    observation,
    scope,
  }: { observation: StarterObservation; scope: SurfaceScope } = $props()
  const context = useThrelte<WebGPURenderer>()
  // Svelte's public context inspection avoids relying on the SDK's private key.
  function isLifecycle(value: unknown): value is CanvasLifecycleContext {
    return (
      typeof value === 'object' &&
      value !== null &&
      'subscribeAfterRender' in value &&
      typeof value.subscribeAfterRender === 'function' &&
      'rendererOwnership' in value &&
      value.rendererOwnership === 'canvas' &&
      'renderer' in value &&
      value.renderer === context.renderer
    )
  }
  const lifecycle = [...getAllContexts<Map<unknown, unknown>>().values()].find(
    isLifecycle
  )
  if (!lifecycle)
    throw new Error(
      'The initialized Canvas lifecycle is unavailable to the observation probe.'
    )
  const detach = untrack(() =>
    observation.attach(scope, lifecycle, () => context.scene)
  )
  onDestroy(detach)
</script>

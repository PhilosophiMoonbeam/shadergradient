<script lang="ts">
  import { ShaderGradientSource } from '@shadergradient/svelte'
  import { resolveGradientSettings } from '@shadergradient/core'
  import { untrack } from 'svelte'
  import type { NativeLabMeasurement } from './measurement'
  import type { LabRequest } from '../contract'
  import SceneProbe from './SceneProbe.svelte'
  import Backdrop from './Backdrop.svelte'
  import MeasuredView from './MeasuredView.svelte'

  let {
    request,
    measurement,
    mounted,
  }: {
    request: Extract<LabRequest, { mode: 'source' }>
    measurement: NativeLabMeasurement
    mounted: boolean
  } = $props()
  const elapsedTimeHandler = untrack(() => measurement.elapsedTimeHandler)
  // Source's public canvas options intentionally exclude active. Gate temporal
  // work through its native animate input without affecting explicit requests.
  const gradient = $derived({
    ...(request.active
      ? request.gradient
      : {
          ...resolveGradientSettings(request.gradient),
          animate: 'off' as const,
        }),
    onCameraUpdate: measurement.cameraUpdate,
    onElapsedTimeUpdate: $elapsedTimeHandler,
  })
</script>

{#if mounted && request.source.producerMounted}
  {@const stateChanged = untrack(() => measurement.stateListener())}
  <ShaderGradientSource
    source={request.source.handle}
    {gradient}
    width={request.source.width}
    height={request.source.height}
    pixelDensity={request.source.pixelDensity}
    maxDimension={request.source.maxDimension}
    canvas={{
      backend: request.backend,
      fov: request.recipe.capture.fov,
      envBasePath: request.recipe.capture.envBasePath,
      portableTransmission: true,
      respectReducedMotion: false,
      lazyLoad: false,
      onRendererState: stateChanged,
    }}
    onError={stateChanged.error}
    data-lab-surface="source"
  >
    <SceneProbe {measurement} />
    <Backdrop recipe={request.recipe.capture.scene} />
  </ShaderGradientSource>
{/if}
{#if mounted}
  {#each request.source.views as view (view.id)}
    <MeasuredView source={request.source.handle} {view} {measurement} />
  {/each}
{/if}

<script lang="ts">
  import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/svelte'
  import { untrack } from 'svelte'
  import type { NativeLabMeasurement } from './measurement'
  import type { LabRequest } from '../contract'
  import SceneProbe from './SceneProbe.svelte'
  import Backdrop from './Backdrop.svelte'

  let {
    request,
    measurement,
    mounted,
  }: {
    request: Extract<LabRequest, { mode: 'managed' }>
    measurement: NativeLabMeasurement
    mounted: boolean
  } = $props()
  const elapsedTimeHandler = untrack(() => measurement.elapsedTimeHandler)
</script>

{#if mounted}
  {@const stateChanged = untrack(() => measurement.stateListener())}
  <ShaderGradientCanvas
    backend={request.backend}
    pixelDensity={request.viewport.dpr}
    fov={request.recipe.capture.fov}
    active={request.active}
    portableTransmission
    respectReducedMotion={false}
    lazyLoad={false}
    pointerEvents="none"
    envBasePath={request.recipe.capture.envBasePath}
    style={`width:${request.viewport.width}px;height:${request.viewport.height}px;`}
    aria-hidden={false}
    data-lab-surface="managed"
    onRendererState={stateChanged}
    onError={stateChanged.error}
  >
    <SceneProbe {measurement} />
    <Backdrop recipe={request.recipe.capture.scene} />
    <ShaderGradient
      {...request.gradient}
      onElapsedTimeUpdate={$elapsedTimeHandler}
      onError={measurement.error}
      onCameraUpdate={measurement.cameraUpdate}
    />
    {#snippet fallback(state)}<p role="status">
        Native gradient {state.status}
      </p>{/snippet}
  </ShaderGradientCanvas>
{/if}

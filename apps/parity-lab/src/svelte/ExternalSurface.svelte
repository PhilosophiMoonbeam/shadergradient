<script lang="ts">
  import { createRendererOwner } from '@shadergradient/three'
  import { tick, untrack } from 'svelte'
  import type { WebGPURenderer } from 'three/webgpu'
  import type { LabRequest } from '../contract'
  import type { NativeLabMeasurement } from './measurement'
  import HostContext from './HostContext.svelte'

  let {
    request,
    measurement,
    mounted,
  }: {
    request: Extract<LabRequest, { mode: 'external' }>
    measurement: NativeLabMeasurement
    mounted: boolean
  } = $props()
  let canvas = $state.raw<HTMLCanvasElement>()
  let element = $state.raw<HTMLDivElement>()
  let renderer = $state.raw<WebGPURenderer>()
  const stateChanged = untrack(() => measurement.stateListener())
  // A gradient/request replacement must not recreate the host renderer.
  const creationBackend = $derived(request.backend)
  let precedingRetirement = Promise.resolve()
  $effect(() => {
    const target = canvas
    const backend = creationBackend
    if (!target) return
    let revoked = false
    const owner = createRendererOwner({
      backend,
      onState: stateChanged,
      onError: measurement.error,
    })
    // The host, not Gradient, owns initialization, scheduler and retirement.
    void precedingRetirement
      .then(() => {
        if (revoked) return undefined
        return owner.initialize(target)
      })
      .then((initialized) => {
        if (!revoked && initialized) renderer = initialized
      })
      .catch((cause) => {
        if (
          !revoked &&
          owner.state.status !== 'error' &&
          owner.state.status !== 'unsupported'
        )
          measurement.error({
            code: 'renderer',
            message: 'External host initialization failed.',
            cause,
          })
      })
    return () => {
      revoked = true
      renderer = undefined
      precedingRetirement = tick().then(() => owner.dispose())
      measurement.trackRetirement(precedingRetirement)
      void precedingRetirement.catch(() => {})
    }
  })
</script>

<div
  bind:this={element}
  data-lab-surface="external"
  style={`position:relative;width:${request.viewport.width}px;height:${request.viewport.height}px;`}
>
  <canvas bind:this={canvas} style="display:block;width:100%;height:100%;"
  ></canvas>
  {#if renderer && canvas && element}
    {#key renderer}
      <HostContext
        {renderer}
        {canvas}
        {element}
        {request}
        {measurement}
        {mounted}
      />
    {/key}
  {/if}
</div>

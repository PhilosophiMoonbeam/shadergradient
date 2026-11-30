<script lang="ts">
  import { ShaderGradientView } from '@shadergradient/svelte'
  import { untrack } from 'svelte'
  import type { GradientSourceHandle } from '@shadergradient/core'
  import type { LabViewRequest } from '../contract'
  import type { NativeLabMeasurement } from './measurement'

  let {
    source,
    view,
    measurement,
  }: {
    source: GradientSourceHandle<HTMLCanvasElement>
    view: LabViewRequest
    measurement: NativeLabMeasurement
  } = $props()
  let element = $state.raw<HTMLDivElement>()
  // Size/style edits retain the actual observer/context lifetime for this View.
  const viewIdentity = $derived(view.id)
  const sourceHandle = $derived(source)
  $effect(() => {
    const host = element
    const id = viewIdentity
    const handle = sourceHandle
    if (!host) return
    let observed: HTMLCanvasElement | null = null
    let release: (() => void) | undefined
    const attach = () => {
      const canvas = host.querySelector('canvas')
      if (canvas === observed) return
      release?.()
      observed = canvas
      release = canvas
        ? untrack(() => measurement.attachView(id, host, canvas, handle))
        : undefined
    }
    const observer = new MutationObserver(attach)
    observer.observe(host, { childList: true, subtree: true })
    attach()
    return () => {
      observer.disconnect()
      release?.()
    }
  })
</script>

<div
  bind:this={element}
  data-lab-view={view.id}
  style={`display:${view.visible ? 'block' : 'none'};width:${view.width}px;height:${view.height}px;`}
>
  <ShaderGradientView
    {source}
    pixelDensity={view.pixelDensity}
    maxDimension={view.maxDimension}
    style="width:100%;height:100%;"
    aria-hidden={false}
    onError={(error) => measurement.viewError(view.id, error, source)}
  >
    {#snippet fallback(state)}<p role="status">
        Source view {state.status}
      </p>{/snippet}
  </ShaderGradientView>
</div>

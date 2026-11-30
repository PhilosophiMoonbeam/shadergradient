<script lang="ts">
  import { onDestroy, untrack, type Snippet } from 'svelte'
  import {
    ShaderGradientCanvas,
    type CameraUpdate,
    type CanvasFallbackState,
    type GradientError,
    type RendererState,
    type ShaderGradientCanvasProps,
  } from '@shadergradient/svelte'
  import type { FixtureController } from './fixture'

  type Props = Omit<ShaderGradientCanvasProps, 'children' | 'fallback'> & {
    controller: FixtureController
    children?: Snippet<[FixtureController]>
    fallback?: Snippet<[CanvasFallbackState, FixtureController]>
    onCameraUpdate?: (update: CameraUpdate) => void
  }
  let {
    controller,
    children: renderChildren,
    fallback: renderFallback,
    onRendererState,
    onError,
    onCameraUpdate,
    ...options
  }: Props = $props()
  const owner = untrack(() => controller)
  // One token per actual component mount, never per reactive prop update.
  const token = {}
  untrack(() => owner.beginCanvas(token))

  function rendererState(state: RendererState) {
    const accepted = owner.rendererState(state, token)
    if (accepted) onRendererState?.(state)
    return accepted
  }
  function error(value: GradientError) {
    const accepted = owner.error(value, token)
    if (accepted) onError?.(value)
    return accepted
  }
  function cameraUpdate(update: CameraUpdate) {
    const accepted = owner.cameraUpdate(update, token)
    if (accepted) onCameraUpdate?.(update)
    return accepted
  }
  const scopedController: FixtureController = {
    ...owner,
    rendererState,
    error,
    cameraUpdate,
    attach: (channel, probe) => owner.attach(channel, probe, token),
    frameEligible: (channel) => owner.frameEligible(channel, token),
    setFallback: (state) => owner.setFallback(state, token),
  }
  onDestroy(() => owner.endCanvas(token))
</script>

<ShaderGradientCanvas
  {...options}
  onRendererState={rendererState}
  onError={error}
>
  {#snippet fallback(state)}
    {@render renderFallback?.(state, scopedController)}
  {/snippet}
  {@render renderChildren?.(scopedController)}
</ShaderGradientCanvas>

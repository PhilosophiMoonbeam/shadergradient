<script lang="ts">
  import {
    ShaderGradientCanvas,
    type ShaderGradientCanvasProps,
    type GradientError,
    type RendererState,
  } from '@shadergradient/svelte'
  import { onDestroy, untrack, type Snippet } from 'svelte'
  import type { FixtureObserver, NativeCanvasCallbacks } from './fixture'

  type Props = Omit<ShaderGradientCanvasProps, 'children'> & {
    observer: FixtureObserver
    children?: Snippet<[canvas: NativeCanvasCallbacks]>
  }
  let { observer, children, onError, onRendererState, ...props }: Props =
    $props()
  const owner = untrack(() => observer)
  // A token is allocated once for this actual component mount, never per settings update.
  const token = {}
  let live = true
  owner.beginCanvas(token)

  function reportError(error: GradientError) {
    owner.error(error, 'native', token)
    if (live && owner.isCurrentCanvas(token)) onError?.(error)
  }
  function reportState(state: RendererState) {
    // Coverage still receives this token's late retirement after component destruction.
    owner.rendererState(state, token)
    if (live && owner.isCurrentCanvas(token)) onRendererState?.(state)
  }
  const callbacks: NativeCanvasCallbacks = {
    token,
    error: reportError,
    cameraUpdate(update) {
      if (live && owner.isCurrentCanvas(token)) owner.cameraUpdate(update)
    },
  }
  onDestroy(() => {
    live = false
    owner.endCanvas(token)
  })
</script>

<ShaderGradientCanvas
  {...props}
  onError={reportError}
  onRendererState={reportState}
>
  {@render children?.(callbacks)}
</ShaderGradientCanvas>

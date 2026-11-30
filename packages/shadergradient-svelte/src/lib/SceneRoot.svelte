<script lang="ts">
  import { untrack } from 'svelte'
  import { createThrelteContext } from '@threlte/core'
  import { LinearSRGBColorSpace, NoToneMapping } from 'three'
  import CanvasScene from './CanvasScene.svelte'
  import { provideCanvasContext } from './canvas-context.svelte.js'
  import type { SceneRootProps } from './types.js'

  let { canvas, dom, renderer, lifecycle, children, onReady }: SceneRootProps =
    $props()
  // One immutable, already initialized session per keyed native subtree.
  const session = untrack(() => ({ canvas, dom, renderer, lifecycle }))
  provideCanvasContext(session.lifecycle)
  createThrelteContext(() => ({
    canvas: session.canvas,
    dom: session.dom,
    createRenderer: (element) => {
      if (
        element !== session.renderer.domElement ||
        !session.renderer.initialized
      )
        throw new Error(
          'The native Threlte context requires its initialized same-canvas renderer.'
        )
      return session.renderer
    },
    renderMode: 'on-demand',
    // The lifecycle's selected native render task handles direct and grain
    // rendering, including exceptions, in this same Threlte scheduler.
    autoRender: false,
    colorSpace: LinearSRGBColorSpace,
    toneMapping: NoToneMapping,
    dpr: session.lifecycle.settings.pixelDensity,
    shadows: false,
  }))
</script>

<CanvasScene {onReady}>
  {@render children?.()}
</CanvasScene>

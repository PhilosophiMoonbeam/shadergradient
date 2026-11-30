<script lang="ts">
  import { presets } from '@shadergradient/core'
  import type { PresetName } from '@shadergradient/svelte'
  import { untrack } from 'svelte'
  import GradientDemo from './GradientDemo.svelte'
  let { initialQuery = '' }: { initialQuery?: string } = $props()
  const query = untrack(() => initialQuery)
  const requested = new URLSearchParams(query).get('preset') ?? 'halo'
  const preset: PresetName = Object.hasOwn(presets, requested)
    ? (requested as PresetName)
    : 'halo'
</script>

<main>
  <header>
    <p class="eyebrow">Native Svelte 5 · Threlte 8 · Vite</p>
    <h1>A little color, in motion.</h1>
    <p>
      A WebGPU-first native shader studio: all twelve shader/geometry
      combinations, ten full Core presets, one native scheduler and an explicit
      common WebGL2 option. The controls and static palette also render without
      a browser.
    </p>
  </header>
  <GradientDemo
    initialPreset={preset}
    initialQuery={query}
    requestLabel="vite-starter"
  />
  <footer>
    Public native Svelte, Core and Three engine packages. No React bridge or
    checkout source aliases.
  </footer>
</main>

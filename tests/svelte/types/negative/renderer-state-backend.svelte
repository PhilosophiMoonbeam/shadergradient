<script lang="ts">
  import type { RendererState } from '@shadergradient/svelte'
  function consume(state: RendererState): void {
    if (state.status === 'ready') {
      const assumed: 'webgl2' = state.backend
      console.info(assumed)
    }
  }
</script>

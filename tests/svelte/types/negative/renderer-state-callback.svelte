<script lang="ts">
  import { ShaderGradientCanvas } from '@shadergradient/svelte'
</script>

<ShaderGradientCanvas
  onRendererState={(state: { backend?: 'webgl2' }) =>
    console.info(state.backend)}
/>

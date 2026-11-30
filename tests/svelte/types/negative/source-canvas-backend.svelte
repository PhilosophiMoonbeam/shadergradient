<script lang="ts">
  import {
    ShaderGradientSource,
    createGradientSource,
  } from '@shadergradient/svelte'
  const source = createGradientSource()
</script>

<ShaderGradientSource {source} canvas={{ backend: 'webgpu' }} />

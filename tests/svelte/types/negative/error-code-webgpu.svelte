<script lang="ts">
  import type { GradientError } from '@shadergradient/svelte'
  const invalid: GradientError = {
    code: 'unsupported-webgpu',
    message: 'WebGPU unavailable',
  }
  console.info(invalid)
</script>

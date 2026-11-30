<script lang="ts">
  import type { RendererBinding } from '@shadergradient/three'
  import type { WebGLRenderer } from 'three'
  function consume(renderer: WebGLRenderer): RendererBinding {
    return { kind: 'classic', renderer, backend: 'webgpu' }
  }
</script>

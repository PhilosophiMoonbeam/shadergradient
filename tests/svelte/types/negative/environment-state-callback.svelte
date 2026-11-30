<script lang="ts">
  import type { CanvasLifecycleContext } from '@shadergradient/three'
  function consume(context: CanvasLifecycleContext): () => void {
    return context.subscribeEnvironment((state: number) => console.info(state))
  }
</script>

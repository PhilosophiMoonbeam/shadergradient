<script lang="ts">
  import { createGradientSource } from '@shadergradient/svelte'
  const source = createGradientSource()
  source.subscribeFrames((frame: { canvas: OffscreenCanvas }) =>
    console.info(frame.canvas)
  )
</script>

<script lang="ts">
  import { createGradientSource } from '@shadergradient/svelte'
  const source = createGradientSource()
  source.subscribeFrames((frame) => {
    frame.sequence = 0
  })
</script>

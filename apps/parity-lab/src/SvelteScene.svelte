<script lang="ts">
  import { untrack } from 'svelte'
  import type { NativeLabMeasurement } from './svelte/measurement'
  import ManagedSurface from './svelte/ManagedSurface.svelte'
  import SourceSurface from './svelte/SourceSurface.svelte'
  import ExternalSurface from './svelte/ExternalSurface.svelte'

  let { measurement }: { measurement: NativeLabMeasurement } = $props()
  // mountAdapter owns one immutable measurement authority for this lifetime.
  const { requests, gradientMounted } = untrack(() => measurement)
</script>

{#if $requests.mode === 'managed'}
  <ManagedSurface
    request={$requests}
    {measurement}
    mounted={$gradientMounted && $requests.mounted}
  />
{:else if $requests.mode === 'source'}
  <SourceSurface
    request={$requests}
    {measurement}
    mounted={$gradientMounted && $requests.mounted}
  />
{:else}
  <ExternalSurface
    request={$requests}
    {measurement}
    mounted={$gradientMounted && $requests.mounted}
  />
{/if}

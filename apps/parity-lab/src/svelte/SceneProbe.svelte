<script lang="ts">
  import { useStage, useThrelte } from '@threlte/core'
  import { onDestroy, untrack } from 'svelte'
  import type { WebGPURenderer } from 'three/webgpu'
  import type { NativeLabMeasurement } from './measurement'

  let { measurement }: { measurement: NativeLabMeasurement } = $props()
  const context = useThrelte<WebGPURenderer>()
  const probe = untrack(() => measurement.attach(context))
  const stage = useStage(Symbol('lab-native-completed-output'), {
    after: context.renderStage,
  })
  stage.createTask(Symbol('lab-native-completed-output'), probe.complete)
  onDestroy(() => {
    context.scheduler.removeStage(stage)
    probe.detach()
  })
</script>

<script setup lang="ts">
import { BackSide, Vector3 } from 'three/webgpu'

defineProps<{ visible: boolean }>()
// Tres owns these declarative resources for the lifetime of the managed Canvas.
const backdropPosition = new Vector3(0, 0, 0)
const leftPosition = new Vector3(-1.5, 0, -2)
const middlePosition = new Vector3(0, 0, -2)
const rightPosition = new Vector3(1.5, 0, -2)
</script>

<template>
  <TresGroup name="starter-optical-context-v1" :visible="visible">
    <TresMesh name="starter-optical-backdrop" :position="backdropPosition">
      <TresBoxGeometry :args="[20, 20, 20]" />
      <TresMeshBasicNodeMaterial color="#e8e2d6" :side="BackSide" />
    </TresMesh>
    <TresMesh name="starter-optical-left" :position="leftPosition">
      <TresBoxGeometry :args="[0.35, 6, 0.35]" />
      <TresMeshBasicNodeMaterial color="#006d77" />
    </TresMesh>
    <TresMesh name="starter-optical-middle" :position="middlePosition">
      <TresBoxGeometry :args="[0.35, 6, 0.35]" />
      <TresMeshBasicNodeMaterial color="#e76f51" />
    </TresMesh>
    <TresMesh name="starter-optical-right" :position="rightPosition">
      <TresBoxGeometry :args="[0.35, 6, 0.35]" />
      <TresMeshBasicNodeMaterial color="#e9c46a" />
    </TresMesh>
  </TresGroup>
</template>

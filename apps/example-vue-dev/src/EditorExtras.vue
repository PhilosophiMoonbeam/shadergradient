<script setup lang="ts">
import type { ManagedGradientProps } from '@shadergradient/vue/webgpu'
import { resolveGradientSettings } from '@shadergradient/core'
const props = defineProps<{ settings: ManagedGradientProps }>()
const fields = [
  ['cAzimuthAngle', 'Camera azimuth °', -180, 180, 1],
  ['cPolarAngle', 'Camera polar °', 1, 179, 1],
  ['cDistance', 'Camera distance · planes', 1, 30, 0.1],
  ['cameraZoom', 'Camera zoom · sphere', 0.5, 10, 0.1],
  ['uStrength', 'Deformation strength', 0, 10, 0.05],
  ['uDensity', 'Noise density', 0, 10, 0.05],
  ['uFrequency', 'Noise frequency', 0, 10, 0.05],
  ['uAmplitude', 'Wave amplitude', 0, 10, 0.05],
  ['brightness', 'Ambient brightness', 0, 3, 0.05],
  ['grainBlending', 'Grain blend', 0, 1, 0.05],
  ['positionX', 'Position X', -5, 5, 0.1],
  ['positionY', 'Position Y', -5, 5, 0.1],
  ['positionZ', 'Position Z', -5, 5, 0.1],
  ['rotationX', 'Rotation X °', -180, 180, 1],
  ['rotationY', 'Rotation Y °', -180, 180, 1],
  ['rotationZ', 'Rotation Z °', -180, 180, 1],
] as const
function numberValue(key: (typeof fields)[number][0]) {
  return Number(props.settings[key] ?? resolveGradientSettings()[key])
}
function updateNumber(key: (typeof fields)[number][0], event: Event) {
  props.settings[key] = Number((event.target as HTMLInputElement).value)
}
function adoptQuery() {
  Object.assign(props.settings, resolveGradientSettings(props.settings), {
    control: 'props',
  })
}
</script>

<template>
  <details>
    <summary>Camera, deformation &amp; scene placement</summary>
    <p class="studio-copy">
      Keyboard controls complement drag-to-orbit. Sphere distance is fixed at
      14; use camera zoom for spheres.
    </p>
    <label v-for="field in fields" :key="field[0]" class="studio-field"
      >{{ field[1] }}<output>{{ numberValue(field[0]).toFixed(2) }}</output
      ><input
        :value="numberValue(field[0])"
        type="range"
        :min="field[2]"
        :max="field[3]"
        :step="field[4]"
        @input="updateNumber(field[0], $event)"
    /></label>
    <label class="studio-toggle"
      ><input v-model="settings.toggleAxis" type="checkbox" />Native axes</label
    >
    <label class="studio-toggle"
      ><input v-model="settings.wireframe" type="checkbox" />Wireframe</label
    >
    <label class="studio-toggle"
      ><input v-model="settings.enableTransition" type="checkbox" />Camera
      transitions</label
    >
  </details>
  <details>
    <summary>Time, loops &amp; query controls</summary>
    <label class="studio-field"
      >Seek shader time<input
        v-model.number="settings.uTime"
        type="number"
        min="0"
        step=".1"
    /></label>
    <label class="studio-toggle"
      ><input
        v-model="settings.loop"
        type="checkbox"
        true-value="on"
        false-value="off"
      />Seamless loop</label
    >
    <label class="studio-field"
      >Loop duration<input
        v-model.number="settings.loopDuration"
        type="number"
        min=".1"
        step=".1"
    /></label>
    <label class="studio-field"
      >Time range<select v-model="settings.range">
        <option value="disabled">Disabled</option>
        <option value="enabled">Enabled</option>
      </select></label
    >
    <label class="studio-field"
      >Range start<input
        v-model.number="settings.rangeStart"
        type="number"
        step=".1"
    /></label>
    <label class="studio-field"
      >Range end<input
        v-model.number="settings.rangeEnd"
        type="number"
        step=".1"
    /></label>
    <label class="studio-field"
      >Settings authority<select v-model="settings.control">
        <option value="props">Editing desk / props</option>
        <option value="query">Customizer query overrides</option>
      </select></label
    >
    <label class="studio-field"
      >Customizer URL or query<textarea
        v-model="settings.urlString"
        rows="4"
        placeholder="type=sphere&amp;color1=%2394ffd1&amp;uSpeed=0.2"
      />
    </label>
    <p class="studio-copy">
      Query mode uses the public Core parser. Valid URL values override the
      desk; invalid values keep prop defaults. Pause and reduced motion still
      hold time.
    </p>
    <button class="studio-button-secondary" type="button" @click="adoptQuery">
      Bring resolved query into editing desk
    </button>
  </details>
</template>

<style scoped>
textarea {
  width: 100%;
  max-width: 100%;
  resize: vertical;
  color: var(--studio-fg);
  background: var(--studio-bg);
  border: 1px solid var(--studio-line);
  border-radius: 0.4rem;
  padding: 0.7rem;
  font: inherit;
}
</style>

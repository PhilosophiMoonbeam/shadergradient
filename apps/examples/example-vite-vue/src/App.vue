<script setup lang="ts">
import {
  computed,
  defineComponent,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
} from 'vue'
import {
  ShaderGradient,
  ShaderGradientCanvas,
  useGradientCanvas,
} from '@shadergradient/vue/webgpu'
import type { BackendPreference, RendererState } from '@shadergradient/three'
import type { GradientError, GradientSettingsInput } from '@shadergradient/core'
import { resolveGradientSettings } from '@shadergradient/core'
import { useTresContext } from '@tresjs/core/webgpu'
import { createObservation } from './observation'
import { choices, fieldValue, presets, presetSettings } from './settings'
import GlassStage from './GlassStage.vue'
import './style.css'

const observation = createObservation('vue')
const settings = shallowRef<GradientSettingsInput>(presetSettings('halo'))
const backend = ref<BackendPreference>('auto')
const active = ref(true)
const respect = ref(true)
const mounted = ref(true)
const status = ref('Deferred — rendering starts on the client')
const failure = ref('')
const queryMode = ref(false)
const query = ref('')
const gradient = computed<GradientSettingsInput>(() => ({
  ...settings.value,
  control: queryMode.value ? 'query' : 'props',
  urlString: query.value,
}))
const glassVisible = computed(
  () => resolveGradientSettings(gradient.value).shader === 'glass'
)
const Probe = defineComponent({
  setup() {
    const context = useGradientCanvas()
    const root = useTresContext()
    let release: (() => void) | undefined
    onMounted(() => {
      release = observation.attach(context, () => root.scene.value)
    })
    onBeforeUnmount(() => release?.())
    return () => null
  },
})
function change(key: string, value: unknown, event: Event) {
  const input = event.target as HTMLInputElement
  settings.value = {
    ...settings.value,
    [key]: fieldValue(
      value,
      typeof value === 'boolean' ? input.checked : input.value
    ),
  }
}
function applyPreset(event: Event) {
  settings.value = presetSettings(
    (event.target as HTMLSelectElement).value as keyof typeof presets
  )
}
function state(next: RendererState) {
  observation.state(next)
  status.value = next.status + (next.backend ? ` · ${next.backend}` : '')
}
function error(next: GradientError) {
  observation.error(next)
  failure.value = next.message
}
const hook = {
  observe: observation.observe,
  unmount: () =>
    observation.unmount(() => {
      mounted.value = false
    }),
}
onMounted(() => {
  window.packedGradientStarter = hook
})
onBeforeUnmount(() => {
  if (window.packedGradientStarter === hook) delete window.packedGradientStarter
})
</script>

<template>
  <main>
    <header>
      <p>ShaderGradient · Vue / common renderer</p>
      <h1>Make something luminous.</h1>
      <p>
        WebGPU first, with the same native node scene on WebGL2. Every preset is
        editable.
      </p>
    </header>
    <section class="preview" aria-label="Gradient preview">
      <ShaderGradientCanvas
        v-if="mounted"
        :backend="backend"
        env-base-path="/hdr/"
        :active="active"
        :respect-reduced-motion="respect"
        :lazy-load="false"
        pointer-events="auto"
        style="width: 100%; height: 100%"
        @renderer-state="state"
        @error="error"
      >
        <ShaderGradient v-bind="gradient" @error="error" />
        <Probe />
        <GlassStage :visible="glassVisible" />
        <template #fallback="{ state: fallback }"
          ><div class="fallback" role="status">
            {{
              fallback.status === 'error' || fallback.status === 'unsupported'
                ? fallback.error.message
                : `${fallback.status} — a colorful scene is on its way`
            }}
          </div></template
        >
      </ShaderGradientCanvas>
    </section>
    <p role="status">{{ status }}{{ !mounted ? ' · unmounted' : '' }}</p>
    <p v-if="failure" role="alert">{{ failure }}</p>
    <section class="toolbar">
      <label
        >Preset<select value="halo" @change="applyPreset">
          <option v-for="(preset, key) in presets" :key="key" :value="key">
            {{ preset.title }}
          </option>
        </select></label
      >
      <label
        >Backend<select v-model="backend">
          <option value="auto">Auto (WebGPU → WebGL2)</option>
          <option value="webgl2">Common WebGL2</option>
        </select></label
      >
      <label><input v-model="active" type="checkbox" />Run temporal work</label>
      <label
        ><input v-model="respect" type="checkbox" />Respect reduced
        motion</label
      >
    </section>
    <details open>
      <summary>Palette, geometry, shader, camera, HDR, grain and time</summary>
      <div class="controls">
        <label v-for="(value, key) in settings" :key="key"
          >{{ key }}
          <select
            v-if="choices[key]"
            :value="value"
            @change="change(key, value, $event)"
          >
            <option v-for="option in choices[key]" :key="option">
              {{ option }}
            </option>
          </select>
          <input
            v-else
            :type="
              typeof value === 'boolean'
                ? 'checkbox'
                : typeof value === 'number'
                ? 'number'
                : key.startsWith('color')
                ? 'color'
                : 'text'
            "
            step="any"
            :checked="typeof value === 'boolean' ? value : undefined"
            :value="typeof value === 'boolean' ? undefined : value"
            @input="change(key, value, $event)"
          />
        </label>
      </div>
    </details>
    <details>
      <summary>Query-string scene</summary>
      <label
        ><input v-model="queryMode" type="checkbox" />Use query instead of
        props</label
      ><label
        >Gradient URL or query<input
          v-model="query"
          placeholder="?type=sphere&amp;color1=%23ff5005"
      /></label>
      <p>
        Disable query mode to return to your edited preset. Pause still allows
        explicit edits and resize.
      </p>
    </details>
    <footer>
      Drag to orbit. HDR is selected through lightType=env; 3d disables HDR.
      Actual renderer errors remain visible.
    </footer>
  </main>
</template>

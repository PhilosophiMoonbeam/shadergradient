<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import {
  createGradientSource,
  ShaderGradientSource,
  ShaderGradientView,
} from '@shadergradient/vue/webgpu'
import type {
  ManagedGradientProps,
  RendererState,
} from '@shadergradient/vue/webgpu'
import NativeScene from './JournalScene'
import { resolveGradientSettings } from '@shadergradient/core'

const props = defineProps<{
  settings: ManagedGradientProps
  reducedMotion: boolean
}>()
// Component-owned handles: never serialized into Nuxt state or shared across requests.
const handles = [
  createGradientSource({ label: 'study-a' }),
  createGradientSource({ label: 'study-b' }),
] as const
const binding = ref(0)
const source = computed(() => handles[binding.value === 0 ? 0 : 1])
const paused = ref(true)
const visible = ref(true)
const secondView = ref(true)
const wide = ref(true)
const size = ref(320)
const density = ref(1)
const state = ref('absent')
const sourceGeneration = ref(0)
const renderer = shallowRef<RendererState | null>(null)
const error = ref('')
const frame = ref('No completed selected output yet')
const time = ref<number | null>(null)
const gradient = computed(() => ({
  ...resolveGradientSettings(props.settings),
  animate:
    paused.value || props.reducedMotion ? ('off' as const) : ('on' as const),
  enableTransition: false,
}))
let revision = 0
watch(
  gradient,
  () => {
    revision++
  },
  { flush: 'sync' }
)
const canvas = computed(() => ({
  backend: 'auto' as const,
  onRendererState: (value: RendererState) => {
    renderer.value = value
  },
}))
watch(
  source,
  (handle, _old, cleanup) => {
    frame.value = 'Waiting for a fresh frame from this binding'
    time.value = null
    renderer.value = null
    error.value = ''
    let lastReport = -Infinity
    let reportedRevision = -1
    let reportedWidth = 0
    let reportedHeight = 0
    const stopState = handle.subscribe((snapshot) => {
      state.value = snapshot.status
      sourceGeneration.value = snapshot.generation
      if (snapshot.status !== 'ready') {
        frame.value = 'No current completed output'
        time.value = null
      }
      error.value = snapshot.status === 'error' ? snapshot.error.message : ''
    })
    const stopFrames = handle.subscribeFrames((value, token) => {
      // Read scalars synchronously; never retain the borrowed native canvas.
      const now = performance.now()
      if (
        now - lastReport < 250 &&
        reportedRevision === revision &&
        reportedWidth === value.width &&
        reportedHeight === value.height
      )
        return
      lastReport = now
      reportedRevision = revision
      reportedWidth = value.width
      reportedHeight = value.height
      frame.value =
        'Frame ' +
        value.sequence +
        ' · ' +
        value.width +
        ' × ' +
        value.height +
        ' physical px · Source generation ' +
        token.generation
    })
    cleanup(() => {
      stopState()
      stopFrames()
    })
  },
  { immediate: true, flush: 'sync' }
)
onScopeDispose(() => {
  for (const handle of handles) handle.dispose()
})
</script>

<template>
  <section class="studio-section source-desk" aria-labelledby="source-title">
    <p class="studio-eyebrow">One original / two impressions</p>
    <h2 id="source-title">The same scene, in more than one place.</h2>
    <p class="studio-copy">
      An explicit caller-owned Source renders once. Two 2D Views synchronously
      copy its final native output, with different cover crops and no
      independent render loops. The editing desk also controls this material.
    </p>
    <div class="source-controls">
      <label class="studio-toggle"
        ><input
          v-model="paused"
          type="checkbox"
          :disabled="reducedMotion"
        />Pause Source time</label
      >
      <label class="studio-toggle"
        ><input v-model="visible" type="checkbox" />Show Views</label
      >
      <label class="studio-toggle"
        ><input v-model="secondView" type="checkbox" />Show second View</label
      >
      <label class="studio-toggle"
        ><input v-model="wide" type="checkbox" />Wide View layout</label
      >
      <label class="studio-field"
        >Producer size<select v-model.number="size">
          <option :value="256">256 px</option>
          <option :value="320">320 px</option>
          <option :value="512">512 px</option>
        </select></label
      >
      <label class="studio-field"
        >Pixel density<select v-model.number="density">
          <option :value="1">1×</option>
          <option :value="1.5">1.5×</option>
          <option :value="2">2×</option>
        </select></label
      >
      <button
        class="studio-button-secondary"
        type="button"
        @click="binding = binding === 0 ? 1 : 0"
      >
        Rebind producer + Views · {{ binding === 0 ? 'A → B' : 'B → A' }}
      </button>
    </div>
    <ShaderGradientSource
      :source="source"
      :width="size"
      :height="size"
      :pixel-density="density"
      :max-dimension="1024"
      :gradient="gradient"
      :canvas="canvas"
      @error="error = $event.message"
    >
      <NativeScene
        :settings="gradient"
        :paused="paused || reducedMotion"
        @observation="time = $event.time"
      />
    </ShaderGradientSource>
    <div class="source-views" :class="{ 'source-views-compact': !wide }">
      <figure>
        <div class="source-view source-view-landscape">
          <ShaderGradientView
            v-if="visible"
            :source="source"
            :pixel-density="density"
            :max-dimension="1024"
            :aria-hidden="false"
            role="img"
            aria-label="Landscape View of the shared Source"
            @error="error = $event.message"
          /><span v-else>View hidden · demand released</span>
        </div>
        <figcaption>01 / Landscape · centered cover crop</figcaption>
      </figure>
      <figure>
        <div class="source-view source-view-portrait">
          <ShaderGradientView
            v-if="visible && secondView"
            :source="source"
            :pixel-density="density"
            :max-dimension="1024"
            :aria-hidden="false"
            role="img"
            aria-label="Portrait View of the shared Source"
            @error="error = $event.message"
          /><span v-else>View hidden · no retained image</span>
        </div>
        <figcaption>02 / Portrait · same producer</figcaption>
      </figure>
    </div>
    <div class="source-observations">
      <p role="status">
        Binding {{ binding === 0 ? 'A' : 'B' }} · Core {{ state }} /
        {{ sourceGeneration }} · native
        {{ renderer?.status ?? 'not allocated' }} · actual backend
        {{ renderer?.backend ?? 'not observed' }}
      </p>
      <p>
        {{ frame }} · observed shader time
        {{ time === null ? 'not observed' : time.toFixed(3) }}
      </p>
      <p v-if="error" class="studio-error" role="alert">{{ error }}</p>
    </div>
  </section>
</template>

<style scoped>
.source-desk {
  border-top: 1px solid var(--studio-line);
  padding-top: 2rem;
}
.source-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem 1.5rem;
  align-items: center;
  margin: 1.5rem 0;
}
.source-controls .studio-field {
  max-width: 12rem;
}
.source-views {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: 1.2rem;
  max-width: 100%;
}
.source-views-compact {
  max-width: 560px;
}
figure {
  min-width: 0;
  margin: 0;
}
.source-view {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--studio-line);
  border-radius: 1rem;
  background: var(--studio-raised);
}
.source-view-landscape {
  height: 260px;
}
.source-view-portrait {
  height: 320px;
}
.source-view > span {
  display: grid;
  place-items: center;
  height: 100%;
  padding: 1rem;
  color: var(--studio-muted);
}
figcaption,
.source-observations {
  color: var(--studio-muted);
  font-size: 0.8rem;
  overflow-wrap: anywhere;
}
figcaption {
  margin-top: 0.6rem;
}
@media (max-width: 600px) {
  .source-views {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0.7rem;
  }
  .source-view-landscape {
    height: 180px;
  }
  .source-view-portrait {
    height: 230px;
  }
}
</style>

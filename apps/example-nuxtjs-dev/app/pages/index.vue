<script setup lang="ts">
import {
  computed,
  nextTick,
  onErrorCaptured,
  onMounted,
  onScopeDispose,
  ref,
  watch,
} from 'vue'
import {
  presets,
  ShaderGradient,
  ShaderGradientCanvas,
} from '@shadergradient/vue/webgpu'
import type { RendererState } from '@shadergradient/vue/webgpu'
import {
  ShaderGradient as ClassicGradient,
  ShaderGradientCanvas as ClassicCanvas,
} from '@shadergradient/vue'
import ClassicJournalScene from '../components/ClassicJournalScene'
import SourceDesk from '../components/SourceDesk.vue'
import EditorExtras from '../components/EditorExtras.vue'
import { patchDemoSearchParams } from '../../../demo-query'
import { resolveGradientSettings } from '@shadergradient/core'
import JournalScene from '../components/JournalScene'
import type {
  JournalSceneHandle,
  JournalSceneSnapshot,
  JournalSettings,
  JournalObservation,
} from '../components/JournalScene'
import '../../../demo-studio.css'
import '../studio.css'

useHead({
  title: 'Scene Journal · Nuxt ShaderGradient',
  meta: [
    {
      name: 'description',
      content:
        'A server-rendered journal of reactive palettes, physical materials and real navigation with ShaderGradient.',
    },
  ],
})

const presetNames = Object.keys(presets) as (keyof typeof presets)[]
const route = useRoute()
const initialPreset =
  presetNames.find((name) => name === route.query.preset) ?? 'halo'

function presetSettings(name: keyof typeof presets): JournalSettings {
  return {
    ...resolveGradientSettings(presets[name].props),
    ...presets[name].props,
    loop: 'off',
    loopDuration: 5,
    smoothTime: 0.05,
    enableTransition: false,
    grainBlending: 1,
    toggleAxis: false,
    control: 'props',
    urlString: '',
  }
}

function neutralMaterialSettings(current: JournalSettings): JournalSettings {
  return {
    ...current,
    control: 'props',
    urlString: '',
    cAzimuthAngle: 0,
    cPolarAngle: 90,
    cDistance: 8,
    cameraZoom: current.shader === 'glass' ? 3.4 : 4,
    positionX: 0,
    positionY: 0,
    positionZ: 0,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    uStrength: current.shader === 'glass' ? 0.2 : 0.4,
    uDensity: 1.1,
    uFrequency: 5.5,
    uAmplitude: current.shader === 'glass' ? 0.1 : 1.4,
    // Reflection controls roughness; transmission is already physical and enabled.
    reflection: current.shader === 'glass' ? 0.94 : 0.1,
    wireframe: false,
    zoomOut: false,
    smoothTime: 0.05,
    enableTransition: false,
    lightType: current.shader === 'glass' ? 'env' : '3d',
    envPreset: current.shader === 'glass' ? 'city' : current.envPreset,
    // Cosmic adds authored caustics and emission: use a gentler studio light.
    brightness: current.shader === 'cosmic' ? 0.35 : 1.2,
    grain: 'off',
    grainBlending: 1,
    toggleAxis: false,
    fov: 45,
  }
}

// Nuxt state is request-local during SSR and survives a real away/back visit.
const preset = useState<keyof typeof presets>(
  'journal-preset',
  () => initialPreset
)
let initializedNeutral = false
const settings = useState<JournalSettings>('journal-settings', () => {
  const original = presetSettings(initialPreset)
  if (typeof route.query.scene === 'string')
    return { ...original, control: 'query', urlString: route.query.scene }
  // Only a fresh default request starts in the authored studio. Explicit
  // preset URLs, hydrated payloads and retained journals keep their authority.
  if (presetNames.some((name) => name === route.query.preset)) return original
  initializedNeutral = true
  return neutralMaterialSettings(original)
})
const paused = useState('journal-paused', () => route.query.paused === '1')
const lane = useState<'modern' | 'classic'>('journal-lane', () =>
  route.query.lane === 'classic' ? 'classic' : 'modern'
)
const backend = useState<'auto' | 'webgl2'>('journal-backend', () =>
  route.query.backend === 'webgl2' ? 'webgl2' : 'auto'
)
const nativeState = ref<RendererState | null>(null)
const observation = ref<JournalObservation | null>(null)
function observeRenderer(value: RendererState) {
  nativeState.value = value
  if (
    value.status === 'error' ||
    value.status === 'unsupported' ||
    value.status === 'lost'
  ) {
    rendererError.value = value.error.message
    observation.value = null
  }
}
function shareRoute() {
  return navigateTo({
    path: '/',
    query: {
      preset: preset.value,
      paused: paused.value ? '1' : '0',
      lane: lane.value,
      backend: backend.value,
      scene:
        settings.value.control === 'query'
          ? settings.value.urlString
          : patchDemoSearchParams('', settings.value),
    },
  })
}
watch(
  () => route.query.scene,
  (value) => {
    if (typeof value === 'string') {
      // Populate the URL before handing it authority: the synchronous query
      // observer must see the complete shared scene, not an empty query.
      settings.value.urlString = value
      settings.value.control = 'query'
      customized.value = true
      studyRecipe.value = null
    }
  }
)
watch([lane, backend], reloadScene)
const customized = useState(
  'journal-customized',
  () => initializedNeutral || typeof route.query.scene === 'string'
)
const studyRecipe = useState<'neutral' | 'clear' | null>(
  'journal-study-recipe',
  () => (initializedNeutral ? 'neutral' : null)
)
const paletteBeforeClear = useState<Pick<
  JournalSettings,
  'color1' | 'color2' | 'color3'
> | null>('journal-palette-before-clear', () => null)
const reducedMotion = ref(false)
const journalScene = ref<JournalSceneHandle | null>(null)
const resumedTime = useState<number | null>(
  'journal-raw-elapsed-time',
  () => null
)
let sceneIdentity: symbol | undefined
watch(
  journalScene,
  (scene) => {
    if (scene) sceneIdentity = scene.identity
  },
  { flush: 'sync' }
)
let applyingPreset = false
let studyCameraTarget: Partial<JournalSettings> | undefined
const rendererState = ref<'initializing' | 'loading' | 'ready' | 'suspended'>(
  'initializing'
)
const environmentReady = ref(false)
const environmentError = ref('')
const rendererError = ref('')
const fatalRendererError = ref(false)
const rendererKey = ref(0)
const elapsedTimeListener = computed(() => {
  const scene = journalScene.value
  const selectedLane = lane.value
  const selectedBackend = backend.value
  const selectedRenderer = rendererKey.value
  return (elapsedTime: number) => {
    if (
      scene &&
      journalScene.value === scene &&
      lane.value === selectedLane &&
      backend.value === selectedBackend &&
      rendererKey.value === selectedRenderer
    )
      scene.recordElapsedTime(elapsedTime)
  }
})
const effectivePaused = computed(
  () =>
    paused.value ||
    reducedMotion.value ||
    resolveGradientSettings(settings.value).animate === 'off'
)
const animation = computed<'off' | 'on'>(() =>
  effectivePaused.value ? 'off' : 'on'
)
function changePause(event: Event) {
  paused.value = (event.target as HTMLInputElement).checked
  settings.value.animate = paused.value ? 'off' : 'on'
  if (settings.value.control === 'query')
    settings.value.urlString = patchDemoSearchParams(settings.value.urlString, {
      animate: settings.value.animate,
    })
  customized.value = true
}
const renderSettings = computed(() => {
  const resolved = resolveGradientSettings(settings.value)
  return {
    ...resolved,
    animate: animation.value,
    uTime: resumedTime.value ?? resolved.uTime,
  }
})
watch(
  () => resolveGradientSettings(settings.value).uTime,
  () => {
    resumedTime.value = null
  }
)
watch(
  () => [settings.value.control, settings.value.urlString] as const,
  ([control], previous) => {
    if (control !== 'query' || !previous) return
    const current = resolveGradientSettings(settings.value)
    const before = resolveGradientSettings({
      ...settings.value,
      control: previous[0],
      urlString: previous[1],
    })
    // Sharing an unchanged clear study preserves its prior palette. A real
    // query palette edit retires that provenance, even if colors later return.
    if (
      current.color1 !== before.color1 ||
      current.color2 !== before.color2 ||
      current.color3 !== before.color3
    )
      paletteBeforeClear.value = null
    if (
      cameraKeys.some((key) => current[key] !== before[key]) ||
      current.type !== before.type ||
      current.zoomOut !== before.zoomOut
    )
      studyCameraTarget = undefined
  },
  { flush: 'sync' }
)
const hasError = computed(
  () => !!(environmentError.value || rendererError.value)
)
const sceneTitle = computed(() => {
  if (studyRecipe.value === 'neutral')
    return `Neutral material study · ${presets[preset.value].title} palette`
  if (studyRecipe.value === 'clear') return 'Clear optics study'
  return customized.value
    ? `Study after ${presets[preset.value].title}`
    : `${presets[preset.value].title} · Core original`
})
const palette = computed(() => [
  settings.value.color1,
  settings.value.color2,
  settings.value.color3,
])
const fallbackStyle = computed(() => ({
  background: `radial-gradient(ellipse at 20% 20%, ${settings.value.color1}, transparent 65%), linear-gradient(135deg, ${settings.value.color2}, ${settings.value.color3})`,
}))
const status = computed(() => {
  if (rendererError.value) return 'Renderer interrupted'
  if (environmentError.value) return 'HDR unavailable'
  if (rendererState.value === 'initializing')
    return 'Server palette · awaiting hydration'
  if (rendererState.value === 'loading')
    return lane.value === 'classic'
      ? 'Initializing classic WebGL'
      : `Native ${
          nativeState.value?.status ?? 'deferred'
        } · awaiting selected output`
  if (rendererState.value === 'suspended')
    return 'Palette preview · scene offscreen'
  if (!environmentReady.value && settings.value.lightType === 'env')
    return 'Rendered · loading HDR'
  return effectivePaused.value
    ? 'Rendered · still frame'
    : 'Rendered · animation running'
})

async function applyPreset(name: keyof typeof presets) {
  if (applyingPreset) return
  applyingPreset = true
  studyCameraTarget = undefined
  const target = presetSettings(name)
  try {
    const actualCamera = journalScene.value?.readCamera()
    if (actualCamera) {
      // First synchronize the real pose, including drags whose SDK rest event
      // has not fired. The next tick lets the SDK consume that genuine pose.
      Object.assign(settings.value, actualCamera)
      await nextTick()
    }
    preset.value = name
    settings.value = target
    resumedTime.value = null
    paused.value = target.animate === 'off'
    customized.value = false
    studyRecipe.value = null
    paletteBeforeClear.value = null
    await nextTick()
  } finally {
    applyingPreset = false
  }
}
function selectPreset(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  const name = presetNames.find((candidate) => candidate === value)
  if (name !== undefined) applyPreset(name)
}

function markEdited(event: Event) {
  const id = (event.target as HTMLElement).id
  // Preset input precedes its change event; do not rerender its controlled
  // selection as a field edit before selectPreset receives the native value.
  if (id === 'journal-preset') return
  studyCameraTarget = undefined
  studyRecipe.value = null
  if (id.startsWith('journal-color-')) paletteBeforeClear.value = null
  customized.value = true
}
const cameraKeys = [
  'cAzimuthAngle',
  'cPolarAngle',
  'cDistance',
  'cameraZoom',
] as const
function captureRendererError(error: unknown) {
  rendererError.value =
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
      ? error.message
      : String(error)
}
function recordCamera(
  updates: Partial<Pick<JournalSettings, (typeof cameraKeys)[number]>>
) {
  if (applyingPreset || studyCameraTarget) return
  let changed = false
  for (const key of cameraKeys) {
    const value = updates[key]
    const current = settings.value[key]
    if (value === undefined) continue
    if (current !== undefined) {
      const difference = value - current
      const distance =
        key === 'cAzimuthAngle'
          ? ((((difference + 180) % 360) + 360) % 360) - 180
          : difference
      if (Math.abs(distance) <= 0.000001) continue
    }
    settings.value[key] = value
    changed = true
  }
  // Equal SDK rest reports must not feed another camera-prop update.
  if (changed) customized.value = true
}

function initializeScene() {
  rendererState.value = 'loading'
  environmentReady.value = false
  environmentError.value = ''
  rendererError.value = ''
}

function suspendScene(snapshot: JournalSceneSnapshot) {
  if (snapshot.identity !== sceneIdentity) return
  if (
    snapshot.elapsedTime !== undefined &&
    snapshot.declaredTime === renderSettings.value.uTime
  )
    resumedTime.value = snapshot.elapsedTime
  // A retired canvas must not overwrite a newer authored camera with its
  // predecessor/restored host pose, including an offscreen study CTA handover.
  if (
    snapshot.camera &&
    snapshot.cameraSettings &&
    cameraKeys.every(
      (key) => snapshot.cameraSettings![key] === renderSettings.value[key]
    )
  )
    recordCamera(snapshot.camera)
  rendererState.value = 'suspended'
  environmentReady.value = false
  observation.value = null
}

function frame(ready: boolean) {
  if (studyCameraTarget) {
    const actual = journalScene.value?.readCamera()
    if (
      actual &&
      cameraKeys.every((key) => {
        const target = studyCameraTarget![key]
        return (
          target === undefined ||
          (actual[key] !== undefined &&
            Math.abs(actual[key]! - target) < 0.000001)
        )
      })
    )
      studyCameraTarget = undefined
  }
  rendererState.value = 'ready'
  environmentReady.value = ready
}

function reloadScene() {
  rendererError.value = ''
  environmentError.value = ''
  fatalRendererError.value = false
  environmentReady.value = false
  rendererState.value = 'loading'
  observation.value = null
  nativeState.value = null
  rendererKey.value++
}

async function glassStudy() {
  if (applyingPreset) return
  applyingPreset = true
  const current = resolveGradientSettings(settings.value)
  const time =
    journalScene.value?.readElapsedTime() ?? resumedTime.value ?? current.uTime
  // Keep palette provenance separate from the deliberately white optics
  // recipe, so leaving it cannot turn an opaque material into a white field.
  if (
    !paletteBeforeClear.value ||
    current.color1 !== '#ffffff' ||
    current.color2 !== '#e1f3ed' ||
    current.color3 !== '#ffffff'
  )
    paletteBeforeClear.value = {
      color1: current.color1,
      color2: current.color2,
      color3: current.color3,
    }
  try {
    // Match preset adoption: retire an unfinished native pose before applying
    // the authored camera, and ignore rest callbacks during the prop handover.
    const actualCamera = journalScene.value?.readCamera()
    if (actualCamera) {
      Object.assign(settings.value, actualCamera)
      await nextTick()
    }
    studyCameraTarget = {
      cAzimuthAngle: 0,
      cPolarAngle: 90,
      cameraZoom: 3.4,
    }
    preset.value = 'halo'
    settings.value = {
      ...presetSettings('halo'),
      shader: 'glass',
      type: 'sphere',
      color1: '#ffffff',
      color2: '#e1f3ed',
      color3: '#ffffff',
      positionX: 0,
      positionY: 0,
      positionZ: 0,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      cAzimuthAngle: 0,
      cPolarAngle: 90,
      // Sphere framing uses public zoom, not the plane-only distance control.
      cDistance: 14,
      cameraZoom: 3.4,
      zoomOut: false,
      fov: 45,
      uStrength: 0.2,
      uDensity: 1.2,
      uAmplitude: 0.1,
      uSpeed: 0.2,
      reflection: 0.94,
      grain: 'off',
      lightType: 'env',
      envPreset: 'city',
      animate: current.animate,
      uTime: time,
      loop: current.loop,
      loopDuration: current.loopDuration,
      range: current.range,
      rangeStart: current.rangeStart,
      rangeEnd: current.rangeEnd,
    }
    customized.value = true
    studyRecipe.value = 'clear'
    await nextTick()
  } finally {
    applyingPreset = false
  }
}

async function neutralMaterialStudy(
  selection: Partial<Pick<JournalSettings, 'type' | 'shader'>> = {}
) {
  if (applyingPreset) return
  applyingPreset = true
  const current = { ...resolveGradientSettings(settings.value), ...selection }
  if (selection.shader && selection.shader !== 'glass') {
    if (
      paletteBeforeClear.value &&
      current.color1 === '#ffffff' &&
      current.color2 === '#e1f3ed' &&
      current.color3 === '#ffffff'
    )
      Object.assign(current, paletteBeforeClear.value)
    paletteBeforeClear.value = null
  }
  const time =
    journalScene.value?.readElapsedTime() ?? resumedTime.value ?? current.uTime
  try {
    // Adopt the live pose first so repeating an unchanged recipe also resets
    // a drag whose damping/rest publication has not reached the props yet.
    const actualCamera = journalScene.value?.readCamera()
    if (actualCamera) {
      Object.assign(settings.value, actualCamera)
      await nextTick()
    }
    studyCameraTarget = {
      cAzimuthAngle: 0,
      cPolarAngle: 90,
      ...(current.type === 'sphere'
        ? { cameraZoom: current.shader === 'glass' ? 3.4 : 4 }
        : { cDistance: 8 }),
    }
    // Only an explicit study action adopts resolved query values as props.
    settings.value = neutralMaterialSettings({
      ...settings.value,
      ...current,
      uTime: time,
    })
    customized.value = true
    studyRecipe.value = 'neutral'
    await nextTick()
  } finally {
    applyingPreset = false
  }
}

function changeShape(event: Event) {
  const type = (event.target as HTMLSelectElement).value
  if (type === 'plane' || type === 'waterPlane' || type === 'sphere')
    neutralMaterialStudy({ type })
}
function changeShader(event: Event) {
  const shader = (event.target as HTMLSelectElement).value
  if (
    shader === 'defaults' ||
    shader === 'positionMix' ||
    shader === 'cosmic' ||
    shader === 'glass'
  )
    neutralMaterialStudy({ shader })
}
watch(
  () => [settings.value.lightType, settings.value.envPreset],
  () => {
    environmentReady.value = settings.value.lightType !== 'env'
    environmentError.value = ''
  }
)

onErrorCaptured((error) => {
  rendererError.value = `The scene could not initialize: ${
    error instanceof Error ? error.message : String(error)
  }`
  console.error('Scene Journal renderer initialization failed:', error)
  fatalRendererError.value = true
  return false
})

let removePreference = () => {}
onMounted(() => {
  rendererState.value = 'suspended'
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
  const updatePreference = () => {
    reducedMotion.value = preference.matches
  }
  updatePreference()
  preference.addEventListener('change', updatePreference)
  removePreference = () =>
    preference.removeEventListener('change', updatePreference)
})
onScopeDispose(() => removePreference())
</script>

<template>
  <main class="demo-studio journal">
    <div class="studio-shell">
      <header class="studio-header">
        <NuxtLink class="studio-brand" to="/" aria-label="Scene Journal home"
          >SG / Scene Journal</NuxtLink
        >
        <div class="studio-row">
          <span class="studio-badge">Nuxt · Vue · Three r186</span>
          <NuxtLink class="studio-button-secondary" to="/away"
            >Read the field notes ↗</NuxtLink
          >
        </div>
      </header>

      <section class="studio-intro" aria-labelledby="journal-title">
        <p class="studio-eyebrow">
          No. 01 / Color, light &amp; a little atmosphere
        </p>
        <h1 id="journal-title">A scene worth<br /><em>staying with.</em></h1>
        <p class="studio-lede">
          Ten starting points. Three forms. Four ways of seeing. An interactive
          journal of shader studies, served as a real page before the first
          frame arrives.
        </p>
        <div class="studio-row journal-intro-links">
          <a href="#preset-archive">Explore the ten presets ↓</a>
          <span>Server-rendered words. Browser-rendered worlds.</span>
        </div>
      </section>

      <section class="studio-workspace" aria-label="Interactive scene study">
        <div class="studio-panel">
          <div class="studio-panel-header">
            <div>
              <p class="studio-eyebrow">
                {{
                  studyRecipe === 'neutral'
                    ? 'Authored neutral material study'
                    : studyRecipe === 'clear'
                    ? 'Authored clear optics study'
                    : customized
                    ? 'Personal study'
                    : 'Original Core recipe'
                }}
                / live canvas
              </p>
              <h2>{{ sceneTitle }}</h2>
            </div>
            <span class="journal-status" role="status" aria-live="polite">
              <span :class="{ 'journal-status-error': hasError }" />{{ status }}
            </span>
          </div>
          <div class="studio-preview journal-preview" :style="fallbackStyle">
            <div
              class="journal-server-palette"
              data-journal-palette
              aria-hidden="true"
              :style="fallbackStyle"
            >
              <span>{{
                rendererState === 'ready' ? '' : 'A palette before a scene'
              }}</span>
            </div>
            <ShaderGradientCanvas
              v-if="lane === 'modern' && !fatalRendererError"
              :key="`modern-${rendererKey}`"
              class="journal-canvas"
              pointer-events="auto"
              :backend="backend"
              @renderer-state="observeRenderer"
              @error="captureRendererError"
              :fov="settings.fov ?? 45"
              :pixel-density="settings.pixelDensity ?? 1"
              style="width: 100%; height: 100%"
            >
              <ShaderGradient
                v-bind="renderSettings"
                :animate="animation"
                @camera-update="recordCamera"
                @elapsed-time-update="elapsedTimeListener"
                @error="
                  environmentError =
                    'The HDR environment could not be loaded. The scene is not receiving its selected image-based lighting. Choose another environment or reload the scene.'
                "
              />
              <JournalScene
                ref="journalScene"
                :settings="renderSettings"
                :paused="effectivePaused"
                :failed="hasError"
                @frame="frame"
                @camera-intent="studyCameraTarget = undefined"
                @observation="observation = $event"
                @initializing="initializeScene"
                @suspended="suspendScene"
                @failure="rendererError = $event"
                @restored="reloadScene"
              />
              <template #fallback>
                <div
                  class="journal-fallback"
                  data-gradient-fallback
                  :style="fallbackStyle"
                />
              </template>
            </ShaderGradientCanvas>
            <ClassicCanvas
              v-else-if="!fatalRendererError"
              :key="`classic-${rendererKey}`"
              class="journal-canvas"
              pointer-events="auto"
              @error="captureRendererError"
              :fov="settings.fov ?? 45"
              :pixel-density="settings.pixelDensity ?? 1"
              style="width: 100%; height: 100%"
            >
              <ClassicGradient
                v-bind="renderSettings"
                :animate="animation"
                @camera-update="recordCamera"
                @elapsed-time-update="elapsedTimeListener"
                @error="
                  environmentError =
                    'The HDR environment could not be loaded. The scene is not receiving its selected image-based lighting. Choose another environment or reload the scene.'
                "
              />
              <ClassicJournalScene
                ref="journalScene"
                :settings="renderSettings"
                :paused="effectivePaused"
                :failed="hasError"
                @frame="frame"
                @camera-intent="studyCameraTarget = undefined"
                @observation="observation = $event"
                @initializing="initializeScene"
                @suspended="suspendScene"
                @failure="rendererError = $event"
                @restored="reloadScene"
              />
              <template #fallback>
                <div
                  class="journal-fallback"
                  data-gradient-fallback
                  :style="fallbackStyle"
                />
              </template>
            </ClassicCanvas>
            <div class="journal-preview-label" aria-hidden="true">
              <span
                >{{ renderSettings.type }} / {{ renderSettings.shader }}</span
              >
              <span>{{
                effectivePaused ? 'Still study' : 'Moving study'
              }}</span>
            </div>
          </div>
          <div class="studio-panel-footer">
            <label class="studio-toggle" for="journal-pause"
              ><input
                id="journal-pause"
                :checked="effectivePaused"
                type="checkbox"
                :disabled="reducedMotion"
                @change="changePause"
              />
              Pause animation</label
            >
            <p v-if="reducedMotion" class="studio-note">
              System reduced motion is active. The scene stays still; your edits
              and resizes still render.
            </p>
            <section class="journal-palette-strip" aria-label="Current palette">
              <span
                v-for="(color, index) in palette"
                :key="index"
                :style="{ backgroundColor: color }"
              />
            </section>
            <p>
              {{
                customized
                  ? 'Custom settings — not an exact Core preset.'
                  : 'Complete Core preset: color, geometry, camera, lighting and motion.'
              }}
            </p>
          </div>
          <div class="journal-native-observations studio-panel-footer">
            <p v-if="observation">
              Actual {{ observation.backend }} · {{ observation.width }} ×
              {{ observation.height }} physical px · DPR {{ observation.dpr }} ·
              frame {{ observation.sequence ?? 'not exposed' }} · generation
              {{ observation.generation ?? 'not exposed' }}<br />Shader time
              {{
                observation.time === null
                  ? 'unavailable'
                  : observation.time.toFixed(3)
              }}
              · {{ observation.material }}<br />Camera {{ observation.camera }}
            </p>
            <p v-else>Native output has not been observed for this scene.</p>
          </div>
          <div v-if="hasError" class="studio-error journal-error" role="alert">
            <p v-if="rendererError">{{ rendererError }}</p>
            <p v-if="environmentError">{{ environmentError }}</p>
            <button
              class="studio-button-secondary"
              type="button"
              @click="reloadScene"
            >
              Reload scene
            </button>
          </div>
        </div>

        <form
          class="studio-controls"
          aria-label="Gradient settings"
          @submit.prevent
          @input="markEdited"
        >
          <div class="journal-controls-heading">
            <p class="studio-eyebrow">The editing desk</p>
            <h2>Make it your own.</h2>
          </div>
          <fieldset>
            <legend>Renderer / public entry</legend>
            <label class="studio-field"
              >Rendering lane<select v-model="lane">
                <option value="modern">
                  Modern · @shadergradient/vue/webgpu
                </option>
                <option value="classic">
                  Preserved classic · @shadergradient/vue root
                </option>
              </select></label
            >
            <label v-if="lane === 'modern'" class="studio-field"
              >Requested backend<select v-model="backend">
                <option value="auto">
                  Auto · WebGPU first
                </option>
                <option value="webgl2">Common WebGL2</option>
              </select></label
            >
            <p class="studio-copy">
              Auto prefers WebGPU, with common WebGL2 fallback. The observation
              reports the actual backend, not the request.
            </p>
          </fieldset>
          <label class="studio-field" for="journal-preset">
            Original Core preset
            <select id="journal-preset" :value="preset" @change="selectPreset">
              <option
                v-for="(item, name) in presets"
                :key="name"
                :value="name"
                :selected="name === preset"
              >
                {{ item.title }}
              </option>
            </select>
          </label>
          <fieldset>
            <legend>01 / Form &amp; material</legend>
            <label class="studio-field" for="journal-shape">
              Shape
              <select
                id="journal-shape"
                :value="renderSettings.type"
                @change="changeShape"
              >
                <option value="plane">Plane</option>
                <option value="waterPlane">Water plane</option>
                <option value="sphere">Sphere</option>
              </select>
            </label>
            <label class="studio-field" for="journal-shader">
              Shader
              <select
                id="journal-shader"
                :value="renderSettings.shader"
                @change="changeShader"
              >
                <option value="defaults">Default</option>
                <option value="positionMix">Position mix</option>
                <option value="cosmic">Cosmic</option>
                <option value="glass">Glass</option>
              </select>
            </label>
            <button
              class="studio-button-secondary"
              type="button"
              @click="neutralMaterialStudy()"
            >
              Neutral material study
            </button>
            <p class="studio-copy">
              Shape and shader selections open an authored neutral material
              study, not an unchanged Core preset. The same recipe starts a
              fresh journal. It resets camera, transforms, deformation, lighting
              and grain for the selected combination. Apart from your deliberate
              shape or shader selection, palette and playback (pause, time,
              speed, loop and range) stay unchanged. Cosmic uses gentler studio
              lighting to reveal its emissive patterns; glass uses a smooth,
              palette-tinted surface and city HDR reflections. Plane forms
              remain open sheets, not closed lenses.
            </p>
          </fieldset>
          <fieldset>
            <legend>02 / Three-color palette</legend>
            <div class="journal-color-inputs">
              <label class="studio-swatch" for="journal-color-1"
                ><input
                  id="journal-color-1"
                  v-model="settings.color1"
                  type="color"
                /><span>First</span></label
              >
              <label class="studio-swatch" for="journal-color-2"
                ><input
                  id="journal-color-2"
                  v-model="settings.color2"
                  type="color"
                /><span>Second</span></label
              >
              <label class="studio-swatch" for="journal-color-3"
                ><input
                  id="journal-color-3"
                  v-model="settings.color3"
                  type="color"
                /><span>Third</span></label
              >
            </div>
          </fieldset>
          <fieldset>
            <legend>03 / Atmosphere &amp; motion</legend>
            <label class="studio-field" for="journal-speed">
              <span class="journal-control-label"
                >Speed
                <output for="journal-speed">{{
                  Number(settings.uSpeed ?? 0).toFixed(2)
                }}</output></span
              >
              <input
                id="journal-speed"
                v-model.number="settings.uSpeed"
                type="range"
                min="0"
                max="2"
                step="0.05"
              />
            </label>
            <label class="studio-field" for="journal-light">
              Lighting
              <select id="journal-light" v-model="settings.lightType">
                <option value="3d" :disabled="settings.shader === 'glass'">
                  Studio ambient
                </option>
                <option value="env">HDR environment</option>
              </select>
            </label>
            <label class="studio-field" for="journal-hdr">
              HDR environment
              <select
                id="journal-hdr"
                v-model="settings.envPreset"
                :disabled="settings.lightType !== 'env'"
              >
                <option value="city">City · bright architectural</option>
                <option value="dawn">Dawn · soft outdoor</option>
                <option value="lobby">Lobby · warm interior</option>
              </select>
            </label>
            <label class="studio-field" for="journal-reflection">
              <span class="journal-control-label"
                >Surface polish
                <output for="journal-reflection">{{
                  Number(settings.reflection ?? 0).toFixed(2)
                }}</output></span
              >
              <input
                id="journal-reflection"
                v-model.number="settings.reflection"
                type="range"
                min="0"
                max="1"
                step="0.01"
              />
            </label>
            <label class="studio-toggle" for="journal-grain"
              ><input
                id="journal-grain"
                :checked="settings.grain !== 'off'"
                type="checkbox"
                @change="
                  settings.grain = ($event.target as HTMLInputElement).checked
                    ? 'on'
                    : 'off'
                "
              />
              Film grain</label
            >
          </fieldset>
          <EditorExtras :settings="settings" />
          <label class="studio-field"
            >Field of view<input
              v-model.number="settings.fov"
              type="range"
              min="20"
              max="90"
          /></label>
          <label class="studio-field"
            >Canvas pixel density<select v-model.number="settings.pixelDensity">
              <option :value="1">1×</option>
              <option :value="1.5">1.5×</option>
              <option :value="2">2×</option>
            </select></label
          >
          <button
            class="studio-button-secondary"
            type="button"
            @click="shareRoute"
          >
            Keep this study in the URL
          </button>
          <div class="studio-actions">
            <button
              class="studio-button-secondary"
              type="button"
              @click="applyPreset(preset)"
            >
              Restore this preset
            </button>
          </div>
        </form>
      </section>
      <SourceDesk :settings="settings" :reduced-motion="reducedMotion" />

      <section
        class="studio-section journal-observation"
        aria-labelledby="observation-title"
      >
        <div>
          <p class="studio-eyebrow">A note on looking</p>
          <h2 id="observation-title" class="studio-section-heading">
            {{
              settings.shader === 'glass'
                ? 'Look through, not just at.'
                : 'Start with color. Stay for the light.'
            }}
          </h2>
        </div>
        <div class="studio-copy">
          <p v-if="settings.shader === 'glass'">
            Glass uses the SDK’s physical transmission material, real HDR
            reflections and opaque striped geometry behind the surface. Watch
            those lines bend. Plane and water plane are open sheets, not closed
            glass lenses.
          </p>
          <p v-else>
            Shape and shader selections use the neutral material study while
            keeping your palette and playback. Choose an original Core preset to
            restore its complete authored camera, lighting and deformation.
          </p>
          <p>
            Drag to orbit and scroll to zoom. Pausing holds shader time, not the
            camera: the existing render loop wakes for interaction, then rests
            again once the camera settles.
          </p>
          <p>
            The separate clear optics study is an authored white-and-pale
            sphere, not an unchanged Core preset. It keeps your pause, time,
            loop and range controls. Leaving its unedited white palette for a
            non-glass shader restores your pre-study colors; deliberately edited
            colors are kept.
          </p>
          <p>
            The palette shown before hydration is an intentional CSS fallback,
            not proof of GPU output. Native output observations follow a genuine
            selected final frame; HDR readiness is tracked separately.
          </p>
          <button
            class="studio-button-secondary"
            type="button"
            @click="glassStudy"
          >
            Open the clear optics study ↗
          </button>
        </div>
      </section>

      <section
        id="preset-archive"
        class="studio-section"
        aria-labelledby="archive-title"
      >
        <div class="journal-archive-header">
          <div>
            <p class="studio-eyebrow">The collection / 10 Core originals</p>
            <h2 id="archive-title" class="studio-section-heading">
              Pick a starting point.
            </h2>
          </div>
          <p class="studio-copy">
            Exact original recipes, not neutral conversions. Cotton Candy is
            intentionally very soft pastel; Cosmic Water is intentionally
            high-key. These original design limits are not corrected here.
          </p>
        </div>
        <div class="studio-cards journal-preset-grid">
          <button
            v-for="(item, name, index) in presets"
            :key="name"
            class="studio-card journal-preset-card"
            :class="{
              'journal-preset-selected': preset === name && !customized,
            }"
            type="button"
            :aria-pressed="preset === name && !customized"
            @click="applyPreset(name)"
          >
            <span
              class="journal-preset-art"
              :style="{
                background: `radial-gradient(ellipse at 20% 15%, ${item.props.color1}, transparent 70%), linear-gradient(135deg, ${item.props.color2}, ${item.props.color3})`,
              }"
              aria-hidden="true"
              ><span>{{ String(index + 1).padStart(2, '0') }}</span></span
            >
            <span class="journal-preset-caption"
              ><strong>{{ item.title }}</strong
              ><span>{{ item.props.type }} ↗</span></span
            >
          </button>
        </div>
      </section>

      <section
        class="studio-section journal-navigation"
        aria-labelledby="navigation-title"
      >
        <div>
          <p class="studio-eyebrow">No. 02 / Outside the canvas</p>
          <h2 id="navigation-title" class="studio-section-heading">
            The page continues.
          </h2>
          <p class="studio-copy">
            This journal is server-rendered, not a client-only canvas shell.
            Visit the field notes, then return: the renderer is released and a
            fresh scene takes over, with your settings kept in Nuxt state.
          </p>
        </div>
        <NuxtLink class="studio-button" to="/away"
          >Visit the field notes ↗</NuxtLink
        >
      </section>
      <footer class="studio-footer">
        <span>ShaderGradient / Scene Journal</span
        ><span>Nuxt SSR · public Vue SDK · Three r186</span>
      </footer>
    </div>
  </main>
</template>

<style scoped>
.journal {
  --studio-accent: #e6ad83;
}
.journal :is(h1, .studio-section-heading) {
  font-family: Georgia, 'Times New Roman', serif;
  font-weight: 400;
}
.journal h1 em {
  color: #e6ad83;
  font-weight: 400;
}
.journal-intro-links {
  margin-top: 1.6rem;
  font-size: 0.84rem;
}
.journal-intro-links a {
  color: #e6ad83;
  text-underline-offset: 0.3em;
}
.journal-intro-links span {
  color: #aeb8c1;
}
.journal-preview {
  height: clamp(440px, 54vw, 620px);
  min-height: 440px;
  isolation: isolate;
}
.journal-canvas {
  position: absolute !important;
  inset: 0;
  z-index: 1;
}
.journal-server-palette,
.journal-fallback {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.journal-server-palette {
  display: grid;
  place-items: center;
}
.journal-server-palette > span {
  font: italic 1.4rem Georgia, serif;
  color: #1e2328;
  text-shadow: 0 1px 12px #ffffff80;
}
.journal-preview-label {
  position: absolute;
  z-index: 2;
  bottom: 1rem;
  inset-inline: 1rem;
  display: flex;
  justify-content: space-between;
  gap: 0.6rem;
  pointer-events: none;
}
.journal-preview-label span {
  border: 1px solid #ffffff30;
  border-radius: 2rem;
  padding: 0.45rem 0.7rem;
  background: #0c151ad9;
  color: #f2f2ed;
  font-size: 0.7rem;
}
.journal-status {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: #c7d0d7;
  font-size: 0.72rem;
}
.journal-status > span {
  width: 0.45rem;
  height: 0.45rem;
  flex: 0 0 auto;
  border-radius: 50%;
  background: #b9c8b4;
}
.journal-status > .journal-status-error {
  background: #ffb8a2;
}
.journal-palette-strip {
  display: flex;
  flex: 0 0 auto;
  overflow: hidden;
  border-radius: 2rem;
  border: 1px solid #ffffff25;
}
.journal-palette-strip span {
  width: 26px;
  height: 26px;
}
.journal-controls-heading h2 {
  margin: 0.4rem 0 1.3rem;
  font-family: Georgia, serif;
  font-size: 1.6rem;
  font-weight: 400;
}
.journal-color-inputs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}
.journal-color-inputs label {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.4rem;
  font-size: 0.7rem;
  color: #bec7cf;
}
.journal-color-inputs input {
  width: 100%;
  min-height: 46px;
}
.journal-control-label {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
}
.journal-control-label output {
  color: #e6ad83;
  font-variant-numeric: tabular-nums;
}
.journal-error {
  margin: 1rem;
}
.journal-observation {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3rem;
  padding-block: 3rem;
  border-block: 1px solid #ffffff18;
}
.journal-observation h2 {
  max-width: 12ch;
}
.journal-observation .studio-copy p {
  margin-top: 0;
}
.journal-archive-header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem;
  margin-bottom: 1.5rem;
}
.journal-preset-grid {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}
.journal .journal-preset-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  text-align: left;
  padding: 0;
  overflow: hidden;
  cursor: pointer;
  font: inherit;
}
.journal-preset-art {
  display: flex;
  align-items: flex-end;
  width: 100%;
  aspect-ratio: 1.3;
  padding: 0.8rem;
}
.journal-preset-art > span {
  font: italic 2rem Georgia, serif;
  color: #15202f;
  text-shadow: 0 1px 12px #ffffff50;
}
.journal-preset-caption {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  width: 100%;
  padding: 1rem;
}
.journal-preset-caption strong {
  font-size: 0.9rem;
}
.journal-preset-caption > span {
  color: #b4c0c9;
  font-size: 0.7rem;
}
.journal .journal-preset-selected {
  border-color: #e6ad83;
  box-shadow: 0 0 0 1px #e6ad83;
}
.journal-navigation {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 2rem;
  border-top: 1px solid #ffffff18;
  padding-top: 3rem;
}
.journal-navigation .studio-copy {
  max-width: 65ch;
}
.journal-navigation > a {
  flex-shrink: 0;
}
@media (max-width: 1000px) {
  .journal-preset-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 600px) {
  .journal-preview {
    height: 420px;
    min-height: 360px;
  }
  .journal-observation {
    grid-template-columns: 1fr;
    gap: 1rem;
  }
  .journal-preset-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .journal-navigation {
    align-items: stretch;
    flex-direction: column;
  }
  .journal-navigation > a {
    text-align: center;
  }
}
</style>

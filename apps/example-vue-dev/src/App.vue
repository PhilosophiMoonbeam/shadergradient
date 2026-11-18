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
import type {
  ManagedGradientProps as ShaderGradientProps,
  RendererState,
} from '@shadergradient/vue/webgpu'
import {
  ShaderGradient as ClassicGradient,
  ShaderGradientCanvas as ClassicCanvas,
} from '@shadergradient/vue'
import ClassicPaletteScene from './ClassicPaletteScene'
import SourceDesk from './SourceDesk.vue'
import EditorExtras from './EditorExtras.vue'
import type { NativeObservation } from './PaletteScene'
import { resolveGradientSettings } from '@shadergradient/core'
import { patchDemoSearchParams } from '../../demo-query'
import PaletteScene from './PaletteScene'
import type { PaletteSceneApi } from './PaletteScene'
import '../../demo-studio.css'
import './studio.css'

type EditableGradientProps = {
  -readonly [Key in keyof ShaderGradientProps]: ShaderGradientProps[Key]
}
type CanvasPresetFields = {
  readonly fov?: number
  readonly pixelDensity?: number
}
function presetCanvasSettings(props: ShaderGradientProps & CanvasPresetFields) {
  return { fov: props.fov ?? 45, pixelDensity: props.pixelDensity ?? 1 }
}

function neutralRecipe(
  current: ReturnType<typeof resolveGradientSettings>,
  type = current.type,
  shader = current.shader
): EditableGradientProps {
  return {
    ...current,
    type,
    shader,
    positionX: 0,
    positionY: 0,
    positionZ: 0,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    cAzimuthAngle: 0,
    cPolarAngle: 90,
    cDistance: 8,
    cameraZoom: shader === 'glass' ? 3.4 : 4,
    uStrength: shader === 'glass' ? 0.2 : 0.4,
    uDensity: 1.1,
    uFrequency: 5.5,
    uAmplitude: shader === 'glass' ? 0.1 : 1.4,
    reflection: shader === 'glass' ? 0.94 : 0.1,
    wireframe: false,
    zoomOut: false,
    smoothTime: 0.05,
    enableTransition: false,
    lightType: shader === 'glass' ? 'env' : '3d',
    envPreset: shader === 'glass' ? 'city' : current.envPreset,
    brightness: shader === 'cosmic' ? 0.35 : 1.2,
    grain: 'off',
    grainBlending: 1,
    toggleAxis: false,
    control: 'props',
    urlString: '',
  }
}

const preset = ref<keyof typeof presets>('halo')
const settings = ref<EditableGradientProps>(
  neutralRecipe(resolveGradientSettings(presets.halo.props))
)
const canvasSettings = ref(presetCanvasSettings(presets.halo.props))
const reducedMotion = ref(false)
const rendered = ref(false)
const sceneSuspended = ref(false)
const paletteScene = ref<PaletteSceneApi | null>(null)
const environmentReady = ref(false)
const rendererError = ref('')
const hdrError = ref('')
const previewKey = ref(0)
const lane = ref<'modern' | 'classic'>('modern')
const backend = ref<'auto' | 'webgl2'>('auto')
const nativeState = ref<RendererState | null>(null)
const observation = ref<NativeObservation | null>(null)
// Raw elapsed time is private playback state, not the loop/range-projected
// material time reported by the native observation below.
const resumedTime = ref<number | null>(null)
const clockRevision = ref(0)
let elapsedTime: number | undefined
let elapsedSeed: number | undefined
let elapsedOwner: PaletteSceneApi | null = null
watch([lane, backend], reloadPreview)
function observeRenderer(value: RendererState) {
  nativeState.value = value
  if (
    value.status === 'error' ||
    value.status === 'lost' ||
    value.status === 'unsupported'
  ) {
    rendererError.value =
      value.error?.message ?? 'The native renderer is unavailable.'
    rendered.value = false
    observation.value = null
  }
}
const recipe = ref<'neutral' | 'clear' | 'preset'>('neutral')
const recipeSettings = ref(resolveGradientSettings(settings.value))
const recipeCanvas = ref({ ...canvasSettings.value })
type Palette = Pick<EditableGradientProps, 'color1' | 'color2' | 'color3'>
let paletteBeforeClear: Palette | undefined
let recipeRevision = 0
let applyingRecipe = false
let cameraTarget: Partial<EditableGradientProps> | undefined
const showOpaqueContext = ref(true)
const colorFields = ['color1', 'color2', 'color3'] as const
const colorNames = ['Foundation', 'Counterpoint', 'Highlight']
const paused = computed(
  () =>
    reducedMotion.value ||
    resolveGradientSettings(settings.value).animate === 'off'
)
const animation = computed<'off' | 'on'>(() => (paused.value ? 'off' : 'on'))
const renderSettings = computed(() => {
  const resolved = resolveGradientSettings(settings.value)
  return {
    ...resolved,
    animate: animation.value,
    uTime: resumedTime.value ?? resolved.uTime,
  }
})
function forgetElapsedTime() {
  elapsedTime = undefined
  clockRevision.value++
  elapsedSeed = undefined
  elapsedOwner = null
  resumedTime.value = null
}
watch(() => resolveGradientSettings(settings.value).uTime, forgetElapsedTime, {
  flush: 'sync',
})
function retainElapsedTime(scene: PaletteSceneApi | null = paletteScene.value) {
  if (
    scene &&
    elapsedOwner === scene &&
    elapsedTime !== undefined &&
    elapsedSeed === renderSettings.value.uTime
  )
    resumedTime.value = elapsedTime
}
watch(
  paletteScene,
  (scene, previous) => {
    // A lazy canvas can retire without changing the app's preview key.
    // Publish its last raw seed only at this actual instance handoff.
    if (previous && scene !== previous) retainElapsedTime(previous)
  },
  { flush: 'sync' }
)
const elapsedTimeListener = computed(() => {
  const scene = paletteScene.value
  const selectedLane = lane.value
  const selectedBackend = backend.value
  const selectedPreview = previewKey.value
  const seed = renderSettings.value.uTime
  const selectedClock = clockRevision.value
  return (value: number) => {
    if (
      scene &&
      paletteScene.value === scene &&
      lane.value === selectedLane &&
      backend.value === selectedBackend &&
      previewKey.value === selectedPreview &&
      clockRevision.value === selectedClock &&
      renderSettings.value.uTime === seed
    ) {
      elapsedTime = value
      elapsedSeed = seed
      elapsedOwner = scene
    }
  }
})
const isGlass = computed(
  () => resolveGradientSettings(settings.value).shader === 'glass'
)
const modified = computed(() => {
  const canonical = recipeSettings.value
  return (
    settings.value.control === 'query' ||
    Object.entries(resolveGradientSettings(settings.value)).some(
      ([key, value]) => value !== Reflect.get(canonical, key)
    ) ||
    canvasSettings.value.fov !== recipeCanvas.value.fov ||
    canvasSettings.value.pixelDensity !== recipeCanvas.value.pixelDensity
  )
})
const paletteName = computed(() => {
  const title =
    recipe.value === 'neutral'
      ? 'Custom neutral material study'
      : recipe.value === 'clear'
      ? 'Authored clear optics study'
      : `${presets[preset.value].title} / Original Core recipe`
  return `${title}${modified.value ? ' / manual variation' : ''}`
})
const status = computed(() => {
  if (rendererError.value) return 'Preview unavailable'
  if (hdrError.value) return 'HDR unavailable'
  if (sceneSuspended.value) return 'Preview suspended · scroll into view'
  if (!rendered.value)
    return lane.value === 'classic'
      ? 'Initializing classic WebGL'
      : `Native ${
          nativeState.value?.status ?? 'deferred'
        } · awaiting selected output`
  if (settings.value.lightType === 'env' && !environmentReady.value)
    return `Loading ${settings.value.envPreset} HDR`
  return paused.value ? 'Rendered · motion paused' : 'Rendered · motion on'
})

async function installRecipe(
  next: EditableGradientProps,
  kind: typeof recipe.value,
  canvas = { ...canvasSettings.value }
) {
  const revision = ++recipeRevision
  applyingRecipe = true
  try {
    // Publish the live pose first, including an orbit still awaiting its rest
    // event, so an unchanged authored pose is reapplied by the SDK.
    const actual = paletteScene.value?.snapshotCamera()
    if (actual) {
      Object.assign(settings.value, actual)
      await nextTick()
      if (revision !== recipeRevision) return
    }
    const resolved = resolveGradientSettings(next)
    cameraTarget = {
      cAzimuthAngle: resolved.cAzimuthAngle,
      cPolarAngle: resolved.cPolarAngle,
      ...(resolved.type === 'sphere'
        ? { cameraZoom: resolved.cameraZoom }
        : { cDistance: resolved.cDistance }),
    }
    if (kind === 'preset') forgetElapsedTime()
    settings.value = next
    canvasSettings.value = canvas
    recipe.value = kind
    recipeSettings.value = resolved
    recipeCanvas.value = { ...canvas }
    await nextTick()
  } finally {
    if (revision === recipeRevision) applyingRecipe = false
  }
}
function applyPreset() {
  paletteBeforeClear = undefined
  return installRecipe(
    {
      ...resolveGradientSettings(presets[preset.value].props),
      control: 'props',
      urlString: '',
    },
    'preset',
    presetCanvasSettings(presets[preset.value].props)
  )
}
function neutralMaterialStudy(selection: 'shape' | 'shader') {
  const current = resolveGradientSettings(settings.value)
  const next = neutralRecipe(
    current,
    selection === 'shape' ? settings.value.type ?? current.type : current.type,
    selection === 'shader'
      ? settings.value.shader ?? current.shader
      : current.shader
  )
  if (next.shader !== 'glass' && paletteBeforeClear) {
    // The separate clear-optics action supplies a pale tint, not a new palette
    // for every subsequent material. Keep deliberate manual color edits.
    if (
      settings.value.control !== 'query' &&
      current.color1 === '#ffffff' &&
      current.color2 === '#e1f3ed' &&
      current.color3 === '#ffffff'
    )
      Object.assign(next, paletteBeforeClear)
    paletteBeforeClear = undefined
  }
  if (next.shader === 'glass') showOpaqueContext.value = true
  return installRecipe(next, 'neutral')
}
watch([() => settings.value.lightType, () => settings.value.envPreset], () => {
  hdrError.value = ''
  environmentReady.value = false
})
function glassStudy(shape: ShaderGradientProps['type']) {
  const current = resolveGradientSettings(settings.value)
  if (
    !paletteBeforeClear ||
    settings.value.control === 'query' ||
    current.color1 !== '#ffffff' ||
    current.color2 !== '#e1f3ed' ||
    current.color3 !== '#ffffff'
  )
    paletteBeforeClear = {
      color1: current.color1,
      color2: current.color2,
      color3: current.color3,
    }
  const next: EditableGradientProps = {
    ...resolveGradientSettings(presets.halo.props),
    shader: 'glass',
    type: shape ?? 'sphere',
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
    cDistance: 14,
    cameraZoom: 3.4,
    lightType: 'env',
    envPreset: 'city',
    reflection: 0.94,
    uStrength: 0.2,
    uDensity: 1.2,
    uAmplitude: 0.1,
    uSpeed: 0.2,
    grain: 'off',
    animate: current.animate,
    uTime: current.uTime,
    loop: current.loop,
    loopDuration: current.loopDuration,
    range: current.range,
    rangeStart: current.rangeStart,
    rangeEnd: current.rangeEnd,
    control: 'props',
    urlString: '',
  }
  showOpaqueContext.value = true
  return installRecipe(next, 'clear', presetCanvasSettings(presets.halo.props))
}
function receivedFrame(environment: boolean) {
  if (cameraTarget) {
    const actual = paletteScene.value?.snapshotCamera()
    if (
      actual &&
      Object.entries(cameraTarget).every(([field, target]) => {
        const value = Reflect.get(actual, field)
        return (
          typeof value === 'number' &&
          typeof target === 'number' &&
          Math.abs(value - target) <= 0.0001
        )
      })
    )
      cameraTarget = undefined
  }
  rendered.value = true
  environmentReady.value = environment
}
const cameraFields = [
  'cAzimuthAngle',
  'cPolarAngle',
  'cDistance',
  'cameraZoom',
] as const
watch(
  () => [
    ...cameraFields.map((field) => settings.value[field]),
    settings.value.type,
    settings.value.zoomOut,
    settings.value.control,
    settings.value.urlString,
  ],
  () => {
    // Manual camera/query edits supersede the authored-pose settlement guard.
    if (!applyingRecipe) cameraTarget = undefined
  },
  { flush: 'sync' }
)
function captureRendererError(error: unknown) {
  rendererError.value =
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
      ? error.message
      : String(error)
}
function receiveCameraUpdate(
  updates: Partial<Pick<ShaderGradientProps, (typeof cameraFields)[number]>>
) {
  if (applyingRecipe || cameraTarget) return
  for (const field of cameraFields) {
    const value = updates[field]
    const current = settings.value[field]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    if (typeof current === 'number') {
      const difference = value - current
      const distance =
        field === 'cAzimuthAngle'
          ? ((((difference + 180) % 360) + 360) % 360) - 180
          : difference
      // Spherical.makeSafe's 1e-6-radian pole clamp is about 5.7e-5 degrees.
      // Keep equivalent supported polar poses canonical, not genuine edits.
      const precision = field === 'cPolarAngle' ? 0.0001 : 0.000001
      if (Math.abs(distance) <= precision) continue
    }
    settings.value[field] = value
  }
}
function sceneActivated() {
  sceneSuspended.value = false
  rendered.value = false
  environmentReady.value = false
}
function sceneDeactivated() {
  sceneSuspended.value = true
  rendered.value = false
  environmentReady.value = false
  observation.value = null
}
function changePause(event: Event) {
  settings.value.animate = (event.target as HTMLInputElement).checked
    ? 'off'
    : 'on'
  if (settings.value.control === 'query')
    settings.value.urlString = patchDemoSearchParams(settings.value.urlString, {
      animate: settings.value.animate,
    })
}
function reloadPreview() {
  retainElapsedTime()
  rendererError.value = ''
  hdrError.value = ''
  sceneSuspended.value = false
  rendered.value = false
  environmentReady.value = false
  observation.value = null
  nativeState.value = null
  previewKey.value++
}
onErrorCaptured((error) => {
  rendererError.value = error instanceof Error ? error.message : String(error)
})
let removePreferenceListener = () => {}
onMounted(() => {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
  const update = () => {
    reducedMotion.value = preference.matches
  }
  update()
  preference.addEventListener('change', update)
  removePreferenceListener = () =>
    preference.removeEventListener('change', update)
})
onScopeDispose(() => removePreferenceListener())
</script>

<template>
  <main class="demo-studio vue-palette-studio">
    <div class="studio-shell">
      <header class="studio-header">
        <a class="studio-brand" href="#palette-studio"
          >ShaderGradient <span aria-hidden="true">/</span> Studies</a
        >
        <span class="studio-badge">Vue 3 · public SDK</span>
      </header>
      <section
        id="palette-studio"
        class="studio-intro"
        aria-labelledby="studio-title"
      >
        <p class="studio-eyebrow">01 / A reactive color playground</p>
        <h1 id="studio-title">Palette Studio</h1>
        <p class="studio-lede">
          Three colors. A different atmosphere. Start with an authored neutral
          material study using Halo’s palette, or choose an unchanged original
          Core recipe. Tune the real material in one live Vue scene.
        </p>
      </section>

      <div class="studio-workspace">
        <section class="studio-panel" aria-labelledby="preview-title">
          <div class="studio-panel-header">
            <div>
              <p class="studio-eyebrow">Live composition</p>
              <h2 id="preview-title">{{ paletteName }}</h2>
            </div>
            <span class="studio-badge"
              >{{ settings.type }} / {{ settings.shader }}</span
            >
          </div>
          <div
            class="studio-preview palette-preview"
            role="img"
            :aria-label="`${paletteName}, ${settings.type} with ${settings.shader} shader. ${status}.`"
            @pointerdown="cameraTarget = undefined"
            @wheel="cameraTarget = undefined"
            @keydown="cameraTarget = undefined"
          >
            <div class="palette-canvas">
              <!-- Dimensions are native wrapper CSS, never Canvas width/height props. -->
              <ShaderGradientCanvas
                v-if="lane === 'modern' && !rendererError"
                :key="`modern-${previewKey}`"
                v-bind="canvasSettings"
                style="width: 100%; height: 100%"
                :backend="backend"
                @renderer-state="observeRenderer"
                @error="captureRendererError"
                pointer-events="auto"
              >
                <ShaderGradient
                  v-bind="renderSettings"
                  :animate="animation"
                  @camera-update="receiveCameraUpdate"
                  @elapsed-time-update="elapsedTimeListener"
                  @error="
                    hdrError =
                      'The environment HDR could not be loaded. Reflections are incomplete; choose another environment or retry.'
                  "
                />
                <PaletteScene
                  ref="paletteScene"
                  :settings="renderSettings"
                  :paused="paused"
                  :show-opaque-context="showOpaqueContext"
                  :hdr-failed="Boolean(hdrError)"
                  @rendered="receivedFrame"
                  @observation="observation = $event"
                  @camera-update="receiveCameraUpdate"
                  @failure="rendererError = $event"
                  @active="sceneActivated"
                  @inactive="sceneDeactivated"
                />
                <template #fallback
                  ><div class="palette-fallback">
                    Preparing the native scene…
                  </div></template
                >
              </ShaderGradientCanvas>
              <ClassicCanvas
                v-else-if="!rendererError"
                :key="`classic-${previewKey}`"
                v-bind="canvasSettings"
                style="width: 100%; height: 100%"
                @error="captureRendererError"
                pointer-events="auto"
              >
                <ClassicGradient
                  v-bind="renderSettings"
                  :animate="animation"
                  @camera-update="receiveCameraUpdate"
                  @elapsed-time-update="elapsedTimeListener"
                  @error="
                    hdrError =
                      'The environment HDR could not be loaded. Reflections are incomplete; choose another environment or retry.'
                  "
                />
                <ClassicPaletteScene
                  ref="paletteScene"
                  :settings="renderSettings"
                  :paused="paused"
                  :show-opaque-context="showOpaqueContext"
                  :hdr-failed="Boolean(hdrError)"
                  @rendered="receivedFrame"
                  @observation="observation = $event"
                  @camera-update="receiveCameraUpdate"
                  @failure="rendererError = $event"
                  @active="sceneActivated"
                  @inactive="sceneDeactivated"
                />
                <template #fallback
                  ><div class="palette-fallback">
                    Preparing the native scene…
                  </div></template
                >
              </ClassicCanvas>
            </div>
            <div
              v-if="!rendered || rendererError"
              class="palette-preview-message"
            >
              <p>
                {{
                  rendererError
                    ? 'The live scene is unavailable.'
                    : sceneSuspended
                    ? 'Preview suspended while out of view.'
                    : 'Preparing your palette…'
                }}
              </p>
              <p>
                Color controls and preset descriptions remain available below.
              </p>
            </div>
          </div>
          <div class="studio-panel-footer">
            <label class="studio-toggle" for="pause"
              ><input
                id="pause"
                :checked="paused"
                type="checkbox"
                :disabled="reducedMotion"
                @change="changePause"
              />
              Pause animation</label
            >
            <section class="palette-caption-colors" aria-label="Current palette">
              <span
                v-for="(field, index) in colorFields"
                :key="field"
                class="palette-color-dot"
                :style="{ backgroundColor: settings[field] }"
                :title="`${colorNames[index]}: ${settings[field]}`"
              />
              <span>{{
                isGlass
                  ? showOpaqueContext
                    ? 'Rear solids + stripes · polish controls the transmitted view'
                    : 'Opaque glass context hidden · toggle it in Surface & shape'
                  : 'Drag to orbit · scroll to zoom · reset with the preset'
              }}</span>
            </section>
            <p class="palette-status" role="status" aria-live="polite">
              {{ status }}
              <span v-if="observation" aria-live="off"
                ><br />Actual {{ observation.backend }} ·
                {{ observation.width }} × {{ observation.height }} px · DPR
                {{ observation.dpr }} · frame
                {{ observation.sequence ?? 'not exposed' }} · generation
                {{ observation.generation ?? 'not exposed' }}<br />Shader time
                {{
                  observation.time === null
                    ? 'unavailable'
                    : observation.time.toFixed(3)
                }}
                · {{ observation.material }}<br />Camera
                {{ observation.camera }}</span
              >
            </p>
          </div>
          <div v-if="rendererError || hdrError" class="palette-error-area">
            <p class="studio-error" role="alert">
              {{ rendererError || hdrError }}
            </p>
            <button
              class="studio-button-secondary"
              type="button"
              @click="reloadPreview"
            >
              Reload preview
            </button>
            <p class="studio-copy">
              Reloading recreates the native scene without changing the authored
              time seed. No substitute material is shown.
            </p>
          </div>
        </section>

        <form
          class="studio-controls"
          aria-label="Palette and material controls"
          @submit.prevent
        >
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
              Auto prefers WebGPU, with common WebGL2 fallback. The status reports
              the actual backend. Classic keeps the original shader-hook lane.
            </p>
          </fieldset>
          <fieldset>
            <legend>01 / Starting point</legend>
            <label class="studio-field" for="preset"
              >Core preset
              <select id="preset" v-model="preset" @change="applyPreset">
                <option
                  v-for="(item, name) in presets"
                  :key="name"
                  :value="name"
                >
                  {{ item.title }}
                </option>
              </select>
            </label>
            <p class="studio-copy">
              All ten original Core recipes restore their exact shape, camera,
              colors, lighting, grain and motion, not the neutral study. Cotton
              Candy is intentionally soft pastel; Cosmic Water is intentionally
              high-key. The starting scene is custom, not Original Halo.
            </p>
            <button
              class="studio-button-secondary palette-reset"
              type="button"
              @click="applyPreset"
            >
              Reset to {{ presets[preset].title }}
            </button>
          </fieldset>
          <fieldset>
            <legend>02 / Palette</legend>
            <div class="palette-color-controls">
              <label
                v-for="(field, index) in colorFields"
                :key="field"
                class="palette-color-field"
                :for="field"
              >
                <span>{{ colorNames[index] }}</span>
                <div class="palette-color-input">
                  <input
                    :id="field"
                    v-model="settings[field]"
                    class="studio-swatch"
                    type="color"
                  />
                  <output :for="field">{{ settings[field] }}</output>
                </div>
              </label>
            </div>
          </fieldset>
          <fieldset>
            <legend>03 / Surface &amp; shape</legend>
            <label class="studio-field" for="shape"
              >Shape
              <select
                id="shape"
                v-model="settings.type"
                @change="neutralMaterialStudy('shape')"
              >
                <option value="plane">Plane — broad color field</option>
                <option value="waterPlane">Water plane — rippled sheet</option>
                <option value="sphere">Sphere — sculptural volume</option>
              </select>
            </label>
            <label class="studio-field" for="shader"
              >Shader
              <select
                id="shader"
                v-model="settings.shader"
                @change="neutralMaterialStudy('shader')"
              >
                <option value="defaults">Default — fluid color</option>
                <option value="positionMix">
                  Position mix — spatial blend
                </option>
                <option value="cosmic">Cosmic — flowing bands</option>
                <option value="glass">Glass — transmitted scene</option>
              </select>
            </label>
            <p class="studio-copy">
              Three geometries × four shaders. Choosing either explicitly
              applies the authored neutral material study: centered camera,
              grain off and material-specific lighting. Your palette and
              playback remain; selecting a Core preset instead keeps its
              original recipe.
            </p>
            <label
              v-if="isGlass"
              class="studio-toggle"
              for="opaque-glass-context"
              ><input
                id="opaque-glass-context"
                v-model="showOpaqueContext"
                type="checkbox"
              />
              Show opaque glass context</label
            >
            <button
              v-if="isGlass"
              class="studio-button-secondary"
              type="button"
              @click="glassStudy(resolveGradientSettings(settings).type)"
            >
              Clear glass study
            </button>
            <p v-if="isGlass" class="studio-copy">
              An authored starting point for the selected shape, not a Core
              preset: neutral tint, 0.94 polish, grain off and a centered
              camera. It enables the rear context and keeps pause and shader
              phase. Low polish is frosted; Film grain adds noise. Shape and
              Shader selections return to the neutral material study. Leaving
              the clear study restores its prior palette unless you edited its
              colors.
            </p>
            <label class="studio-field" for="lighting"
              >Lighting
              <select id="lighting" v-model="settings.lightType">
                <option value="3d">Ambient / 3D</option>
                <option value="env">HDR environment</option>
              </select>
            </label>
            <label
              v-if="settings.lightType === 'env'"
              class="studio-field"
              for="environment"
              >HDR environment
              <select id="environment" v-model="settings.envPreset">
                <option value="city">City</option>
                <option value="dawn">Dawn</option>
                <option value="lobby">Lobby</option>
              </select>
            </label>
            <label class="studio-field" for="reflection"
              >Surface polish
              <output for="reflection">{{
                Number(settings.reflection ?? 0).toFixed(2)
              }}</output>
              <input
                id="reflection"
                v-model.number="settings.reflection"
                type="range"
                min="0"
                max="1"
                step="0.01"
              />
            </label>
          </fieldset>
          <fieldset>
            <legend>04 / Motion &amp; finish</legend>
            <label class="studio-field" for="speed"
              >Speed
              <output for="speed">{{
                Number(settings.uSpeed ?? 0).toFixed(2)
              }}</output>
              <input
                id="speed"
                v-model.number="settings.uSpeed"
                type="range"
                min="0"
                max="2"
                step="0.05"
              />
            </label>
            <label class="studio-toggle" for="grain"
              ><input
                id="grain"
                v-model="settings.grain"
                type="checkbox"
                true-value="on"
                false-value="off"
              />
              Film grain</label
            >
            <p v-if="reducedMotion" class="studio-note">
              Your reduced-motion preference is active. The scene stays still;
              palette and material edits still render.
            </p>
            <p v-else class="studio-copy">
              Pause to compare colors without movement. Visible paused edits
              keep shader time. Scrolling away releases native resources;
              returning preserves the actual playback phase.
            </p>
          </fieldset>
          <EditorExtras :settings="settings" />
          <label class="studio-field"
            >Field of view<input
              v-model.number="canvasSettings.fov"
              type="range"
              min="20"
              max="90"
          /></label>
          <label class="studio-field"
            >Canvas pixel density<select
              v-model.number="canvasSettings.pixelDensity"
            >
              <option :value="1">1×</option>
              <option :value="1.5">1.5×</option>
              <option :value="2">2×</option>
            </select></label
          >
        </form>
      </div>
      <SourceDesk :settings="settings" :reduced-motion="reducedMotion" />

      <section class="studio-section" aria-labelledby="observe-title">
        <div class="studio-section-heading">
          <p class="studio-eyebrow">Look closer</p>
          <h2 id="observe-title">Change one thing. See what shifts.</h2>
        </div>
        <div class="studio-cards">
          <article class="studio-card">
            <p class="studio-eyebrow">01 / Color relationships</p>
            <h3>Build a palette, not a filter</h3>
            <p class="studio-copy">
              Start with Halo’s warm orange and lilac, or Mint’s cool whites.
              Change the counterpoint to see the same geometry take on a new
              temperature. These inputs update the shader’s actual three color
              uniforms.
            </p>
          </article>
          <article class="studio-card">
            <p class="studio-eyebrow">02 / Form &amp; rhythm</p>
            <h3>From field to object</h3>
            <p class="studio-copy">
              A plane fills the frame; water introduces a displaced sheet; a
              sphere makes the blend wrap around a volume. Pause before
              switching shaders to separate the material change from its motion.
            </p>
          </article>
          <article class="studio-card">
            <p class="studio-eyebrow">03 / An optical study</p>
            <h3>See the scene behind the surface</h3>
            <p class="studio-copy">
              Stripes and solid colored blocks sit behind the SDK surface. Look
              for their distortion through it, not just a change when the
              context is hidden. The neutral study starts polished and
              grain-free. Lower polish and added grain can deliberately obscure
              the rear scene. Plane variants are sheets, not closed lenses.
            </p>
            <button
              class="studio-button"
              type="button"
              :aria-pressed="recipe === 'clear'"
              @click="glassStudy(resolveGradientSettings(settings).type)"
            >
              Explore glass study
            </button>
            <p class="studio-copy">
              Opens the authored clear optics study for the current shape, not
              an unchanged Core preset. Plane variants remain sheets; spheres
              are closed volumes. Every control remains live; Reset restores the
              selected original Core recipe.
            </p>
          </article>
        </div>
      </section>
      <footer class="studio-footer">
        <span>Palette Studio / Vue 3 + TresJS</span>
        <span>Public @shadergradient/vue/webgpu · classic root preserved</span>
      </footer>
    </div>
  </main>
</template>

<style scoped>
.vue-palette-studio {
  --studio-accent: #97d7bd;
}
.palette-preview {
  height: clamp(460px, 62svh, 720px);
  background: #182822;
}
.palette-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.palette-preview-message {
  position: absolute;
  inset: 0;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 8px;
  padding: 24px;
  text-align: center;
  color: #eff5ef;
  background: #182822;
}
.palette-preview-message p {
  margin: 0;
}
.palette-preview-message p + p {
  max-width: 32ch;
  color: #c0d2c8;
  font-size: 0.85rem;
}
.palette-fallback {
  display: grid;
  place-items: center;
  height: 100%;
  color: #eff5ef;
}
.palette-caption-colors {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 0.8rem;
}
.palette-color-dot {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1px solid #8d9b92;
}
.palette-caption-colors > span:last-child {
  margin-left: 5px;
}
.palette-status {
  margin: 0;
  font-size: 0.8rem;
}
.palette-error-area {
  display: grid;
  gap: 12px;
  padding: 20px;
}
.palette-color-controls {
  display: grid;
  gap: 12px;
}
.palette-color-field {
  display: grid;
  gap: 6px;
  font-size: 0.85rem;
}
.palette-color-input {
  display: flex;
  align-items: center;
  gap: 12px;
}
.palette-color-input input {
  width: 58px;
  min-height: 44px;
  flex: none;
}
.palette-color-input output {
  font-family: ui-monospace, monospace;
  font-size: 0.85rem;
  text-transform: uppercase;
}
.palette-reset {
  width: 100%;
}
@media (max-width: 600px) {
  .palette-preview {
    height: 460px;
  }
  .palette-color-controls {
    grid-template-columns: 1fr;
  }
  .palette-color-input input {
    flex: 1;
    max-width: 96px;
  }
}
</style>

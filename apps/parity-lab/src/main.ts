import * as core from '@shadergradient/core'
import type {
  FrameLease,
  GradientSettingsInput,
  GradientSourceHandle,
  ResolvedGradientSettings,
} from '@shadergradient/core'
import {
  createParityRecipes,
  reviewViewports,
  settingsQuery,
} from '../../../tests/parity/recipes.mjs'
import { mountAdapter as mountReact } from './ReactScene'
import { mountAdapter as mountSvelte } from './SvelteAdapter'
import { mountAdapter as mountVue } from './VueScene'
import type {
  LabAdapterHandle,
  LabFramework,
  LabObservation,
  LabRecipe,
  LabRequest,
  LabViewport,
  MountLabAdapter,
} from './contract'
import './lab.css'

type Model = Readonly<{
  revision: number
  recipeId: string
  backend: LabRequest['backend']
  mode: LabRequest['mode']
  viewport: LabViewport
  active: boolean
  phase: number
  fov: number
  gradient: Readonly<GradientSettingsInput>
}>
type Patch = {
  recipeId?: string
  backend?: LabRequest['backend']
  mode?: LabRequest['mode']
  viewport?: Partial<LabViewport>
  active?: boolean
  phase?: number
  fov?: number
  gradient?: GradientSettingsInput
  resetOverrides?: boolean
}
type Lifetime = {
  epoch: number
  revision: number
  backend: LabRequest['backend']
  phase: 'mounting' | 'ready' | 'error' | 'retiring' | 'retired'
  mount: Promise<LabAdapterHandle>
  handle?: LabAdapterHandle
  observation: LabObservation | null
  errors: string[]
  retirement?: Promise<void>
  cancelFrame?: () => void
  frameReceipt: {
    revision: number
    generation: number
    sequence: number
    width: number
    height: number
  } | null
}
type Card = {
  framework: LabFramework
  mount: MountLabAdapter
  source: GradientSourceHandle<HTMLCanvasElement>
  element: HTMLElement
  host: HTMLDivElement
  status: HTMLParagraphElement
  metrics: HTMLDListElement
  error: HTMLParagraphElement
  current: Lifetime | null
  retired: unknown[]
}

type LabSeam = {
  snapshot(): unknown
  update(patch: Patch): Promise<unknown>
  refresh(): unknown
  requestFrame(): unknown
  destroy(): Promise<void>
}
declare global {
  interface Window {
    __parityLab?: LabSeam
  }
}

const recipes = createParityRecipes(core)
const first =
  recipes.find((recipe) => recipe.id === 'variant:defaults:plane') ??
  recipes[0]!
const hot = import.meta.hot
// HMR carries only the retirement barrier, never framework roots or Sources.
const previousRetirement = hot?.data.retirement as Promise<void> | undefined
let superseded = false
let retireApp: (() => Promise<void>) | undefined

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}
function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value
}
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
function boundedPush<T>(values: T[], value: T, maximum = 12) {
  if (values.at(-1) !== value) values.push(value)
  if (values.length > maximum) values.splice(0, values.length - maximum)
}
// Observation causes are deliberately not exported as browser/renderer objects.
// The test seam returns bounded plain facts, with no borrowed canvas or handle.
function plain(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>()
): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'object' || depth > 12 || seen.has(value)) return null
  if (value instanceof Error)
    return { name: value.name, message: value.message }
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype
  )
    return null
  seen.add(value)
  const result = Array.isArray(value)
    ? value.slice(0, 128).map((entry) => plain(entry, depth + 1, seen))
    : Object.fromEntries(
        Object.entries(value)
          .slice(0, 128)
          .filter(([key]) => key !== 'cause')
          .map(([key, entry]) => [key, plain(entry, depth + 1, seen)])
      )
  seen.delete(value)
  return result
}
function number(
  value: unknown,
  label: string,
  min: number,
  max: number,
  integer = false
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isInteger(value))
  ) {
    throw new Error(
      `${label} must be ${
        integer ? 'an integer' : 'a finite number'
      } between ${min} and ${max}.`
    )
  }
  return value
}

async function start() {
  const root = document.getElementById('app')
  if (!root) throw new Error('Parity lab requires #app.')
  try {
    await previousRetirement
  } catch (error) {
    if (superseded) return
    root.replaceChildren(
      element(
        'p',
        'lab-error',
        `Previous lab retirement failed: ${message(
          error
        )}. Reload before mounting another lab.`
      )
    )
    return
  }
  if (superseded) return

  let model: Model = Object.freeze({
    revision: 1,
    recipeId: first.id,
    backend: 'auto',
    mode: 'managed',
    viewport: first.capture.viewport,
    active: false,
    phase: first.capture.elapsed,
    fov: first.capture.fov,
    gradient: Object.freeze({}),
  })
  let epoch = 0
  let stopped = false
  let disposalStatus: 'pending' | 'settled' | 'failed' = 'pending'
  let operation = Promise.resolve()
  let destruction: Promise<void> | undefined
  const appErrors: string[] = []
  const shell = element('main', 'demo-studio lab-shell')
  const header = element('header', 'lab-header')
  const heading = element('div', 'lab-heading')
  heading.append(
    element('p', 'lab-eyebrow', 'Native framework workbench'),
    element('h1', '', 'Shadergradient parity lab'),
    element(
      'p',
      'lab-lede',
      'One recipe. Three native renderers. Compare real React, Svelte and Vue outputs side by side.'
    )
  )
  const outputLink = element('a', 'lab-output-link', 'Jump to outputs')
  outputLink.href = '#lab-native-outputs'
  heading.append(outputLink)
  const actions = element('div', 'lab-actions')
  const refreshButton = element('button', '', 'Refresh measurements')
  const frameButton = element('button', '', 'Request Source frame')
  const retireButton = element('button', '', 'Retire lab')
  for (const button of [refreshButton, frameButton, retireButton])
    button.type = 'button'
  actions.append(refreshButton, frameButton, retireButton)
  header.append(heading, actions)
  const controls = element('form', 'lab-controls')
  controls.setAttribute('aria-label', 'Shared comparison settings')
  controls.addEventListener('submit', (event) => event.preventDefault())
  const summary = element(
    'p',
    'lab-summary',
    'Mounting the three native frameworks…'
  )
  summary.setAttribute('role', 'status')
  summary.setAttribute('aria-live', 'polite')
  const globalError = element('p', 'lab-error')
  globalError.setAttribute('role', 'alert')
  globalError.hidden = true
  const workbench = element('section', 'lab-workbench')
  workbench.id = 'lab-native-outputs'
  workbench.tabIndex = -1
  workbench.setAttribute('aria-label', 'Native framework outputs')
  const grid = element('div', 'lab-grid')
  workbench.append(summary, globalError, grid)
  const note = element(
    'p',
    'lab-note',
    'Ready means a measured final frame, not pixel equality. Raster dimensions stay fixed; use each labelled scroll region when the output is wider than its card. Measurements refresh on meaningful adapter events or on demand, not an app animation loop.'
  )
  const footer = element(
    'footer',
    'lab-footer',
    'Public SDK adapters · independent native framework roots · no React bridge · no retained frame canvases'
  )
  shell.append(header, controls, note, workbench, footer)
  root.replaceChildren(shell)

  function group(label: string) {
    const fieldset = element('fieldset', 'lab-control-group')
    fieldset.append(element('legend', '', label))
    controls.append(fieldset)
    return fieldset
  }
  let controlId = 0
  function field<T extends HTMLInputElement | HTMLSelectElement>(
    parent: HTMLElement,
    label: string,
    input: T
  ): T {
    const wrapper = element(
      'div',
      input instanceof HTMLInputElement && input.type === 'checkbox'
        ? 'lab-control lab-toggle'
        : input instanceof HTMLSelectElement
          ? 'lab-control lab-control-wide'
          : 'lab-control'
    )
    input.id = `lab-control-${++controlId}`
    input.name = label.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')
    const caption = element('label', '', label)
    caption.htmlFor = input.id
    wrapper.append(caption, input)
    parent.append(wrapper)
    return input
  }
  function select(
    parent: HTMLElement,
    label: string,
    options: readonly (readonly [string, string])[]
  ) {
    const input = element('select')
    for (const [value, title] of options) {
      const option = element('option', '', title)
      option.value = value
      input.append(option)
    }
    return field(parent, label, input)
  }
  function numeric(
    parent: HTMLElement,
    label: string,
    min: number,
    max: number,
    step: number
  ) {
    const input = element('input')
    input.type = 'number'
    input.min = String(min)
    input.max = String(max)
    input.step = String(step)
    return field(parent, label, input)
  }
  function change(
    input: HTMLInputElement | HTMLSelectElement,
    patch: () => Patch
  ) {
    input.addEventListener('change', () => {
      if (!input.checkValidity()) {
        input.reportValidity()
        return
      }
      void update(patch()).catch((error) => {
        boundedPush(appErrors, message(error))
        syncControls()
        render()
      })
    })
  }
  const composition = group('Composition')
  const recipeInput = select(
    composition,
    'Recipe',
    recipes.map(
      (recipe) =>
        [
          recipe.id,
          recipe.preset
            ? `Preset: ${recipe.preset}`
            : `${recipe.shader} / ${recipe.type}`,
        ] as const
    )
  )
  recipes.forEach((recipe, index) => {
    recipeInput.options[index]!.title = `${recipe.label} (${recipe.id})`
  })
  const backendInput = select(composition, 'Backend', [
    ['auto', 'Auto'],
    ['webgl2', 'WebGL2'],
  ])
  backendInput.title =
    'Auto selects a backend; the measured backend is shown in each output.'
  const modeInput = select(composition, 'Mode', [
    ['managed', 'Managed Canvas'],
    ['external', 'External native host'],
    ['source', 'Source + Views'],
  ])
  const raster = group('Matched raster')
  const profileInput = select(raster, 'Raster profile', [
    ...reviewViewports.map(
      (view) =>
        [
          view.id,
          `${view.id.split('-')[0]} · ${view.width}×${view.height} @${view.dpr}`,
        ] as const
    ),
    ['custom', 'Custom'],
  ])
  profileInput.title = 'Logical width × height @ device pixel ratio (DPR).'
  const widthInput = numeric(raster, 'Width', 64, 2048, 1)
  const heightInput = numeric(raster, 'Height', 64, 2048, 1)
  const dprInput = numeric(raster, 'DPR', 0.25, 3, 0.05)
  const transport = group('Time')
  const playInput = element('input')
  playInput.type = 'checkbox'
  field(transport, 'Play animation', playInput)
  const phaseInput = numeric(
    transport,
    'Raw phase (before uSpeed)',
    -3600,
    3600,
    0.01
  )
  const speedInput = numeric(transport, 'Speed (uSpeed)', -10, 10, 0.01)
  const effects = group('Effects and environment')
  const grainInput = select(effects, 'Grain', [
    ['off', 'Off'],
    ['on', 'On'],
  ])
  const blendInput = numeric(effects, 'Grain blend', 0, 1, 0.01)
  const lightingInput = select(effects, 'HDR lighting', [
    ['3d', '3D lighting / no HDR'],
    ['env', 'HDR environment'],
  ])
  const environmentInput = select(effects, 'HDR environment', [
    ['city', 'City'],
    ['dawn', 'Dawn'],
    ['lobby', 'Lobby'],
  ])
  const palette = group('Palette and camera')
  const colors = ['color1', 'color2', 'color3'].map((key, index) => {
    const input = element('input')
    input.type = 'color'
    field(palette, `Color ${index + 1}`, input)
    change(input, () => ({ gradient: { [key]: input.value } }))
    return input
  })
  const fovInput = numeric(palette, 'Camera FOV', 1, 179, 1)
  const resetButton = element('button', '', 'Reset recipe overrides')
  resetButton.type = 'button'
  palette.append(resetButton)
  const modeNote = element('p', 'lab-note')
  controls.append(modeNote)

  const mounts: readonly [LabFramework, MountLabAdapter][] = [
    ['react', mountReact],
    ['svelte', mountSvelte],
    ['vue', mountVue],
  ]
  const cards: Card[] = mounts.map(([framework, mount]) => {
    const card = element('article', 'lab-card')
    card.dataset.framework = framework
    card.dataset.status = 'pending'
    const cardHeader = element('header', 'lab-card-header')
    const title = element(
      'h2',
      '',
      framework === 'react'
        ? 'React'
        : framework === 'svelte'
          ? 'Svelte'
          : 'Vue'
    )
    title.id = `lab-title-${framework}`
    card.setAttribute('aria-labelledby', title.id)
    const status = element('p', 'lab-status', 'Mounting')
    cardHeader.append(title, status)
    const scroll = element('div', 'lab-canvas-scroll')
    scroll.tabIndex = 0
    scroll.setAttribute('role', 'region')
    scroll.setAttribute(
      'aria-label',
      `${title.textContent} fixed-size render raster; scroll to inspect the full output`
    )
    const host = element('div', 'lab-canvas-host')
    host.dataset.frameworkHost = framework
    scroll.append(host)
    const metrics = element('dl', 'lab-metrics')
    const error = element('p', 'lab-error')
    error.hidden = true
    card.append(cardHeader, scroll, metrics, error)
    grid.append(card)
    return {
      framework,
      mount,
      source: core.createGradientSource<HTMLCanvasElement>({
        label: `parity-lab:${framework}`,
      }),
      element: card,
      host,
      status,
      metrics,
      error,
      current: null,
      retired: [],
    }
  })
  retireApp = destroy

  function selectedRecipe(state = model) {
    return recipes.find((recipe) => recipe.id === state.recipeId)!
  }
  function effective(state = model) {
    return core.resolveGradientSettings({
      ...selectedRecipe(state).settings,
      ...state.gradient,
      uTime: state.phase,
      animate: state.active ? 'on' : 'off',
    })
  }
  function syncControls() {
    const settings = effective()
    recipeInput.value = model.recipeId
    recipeInput.title = `${selectedRecipe().label} (${model.recipeId})`
    backendInput.value = model.backend
    modeInput.value = model.mode
    const profile = reviewViewports.find(
      (view) =>
        view.width === model.viewport.width &&
        view.height === model.viewport.height &&
        view.dpr === model.viewport.dpr
    )
    profileInput.value = profile?.id ?? 'custom'
    widthInput.value = String(model.viewport.width)
    heightInput.value = String(model.viewport.height)
    dprInput.value = String(model.viewport.dpr)
    playInput.checked = model.active
    phaseInput.value = String(model.phase)
    speedInput.value = String(settings.uSpeed)
    grainInput.value = settings.grain
    blendInput.value = String(settings.grainBlending)
    grainInput.disabled = blendInput.disabled =
      stopped || model.mode === 'external'
    const externalDefault =
      model.mode === 'external' &&
      model.gradient.lightType === undefined &&
      model.gradient.envPreset === undefined
    lightingInput.value = externalDefault ? '3d' : settings.lightType
    environmentInput.value = settings.envPreset
    colors.forEach((input, index) => {
      input.value =
        settings[`color${index + 1}` as 'color1' | 'color2' | 'color3']
    })
    fovInput.value = String(model.fov)
    text(
      modeNote,
      model.mode === 'source'
        ? 'Each framework owns a separate Core Source with square 256 × 256, wide 320 × 160 and tall 160 × 320 Views at the selected DPR. Readiness includes fresh copies for every currently visible View.'
        : model.mode === 'external'
          ? 'External mode uses each native framework’s real renderer host and material-only settings. Grain is a managed output effect and is unavailable here. The frozen host starts with no HDR; an explicit lighting/environment override changes that host.'
          : 'Recipe values are the frozen fixed-phase projection of the authored preset. Changing a control explicitly overrides that value; changing Recipe resets overrides.'
    )
  }

  function requestFor(
    card: Card,
    state: Model,
    recipe: LabRecipe,
    gradient: ResolvedGradientSettings
  ): LabRequest {
    const base = {
      revision: state.revision,
      recipe,
      backend: state.backend,
      viewport: state.viewport,
      active: state.active,
      mounted: true,
    }
    if (state.mode === 'external') {
      const explicitEnvironment =
        state.gradient.lightType !== undefined ||
        state.gradient.envPreset !== undefined
      return Object.freeze({
        ...base,
        mode: 'external',
        gradient: Object.freeze(core.resolveExternalSettings(gradient)),
        host: Object.freeze({
          camera: Object.freeze({
            position: [0, 0, 8] as const,
            target: [0, 0, 0] as const,
            fov: state.fov,
            near: 0.1,
            far: 1000,
            zoom: 1,
          }),
          background: '#171923',
          environment:
            explicitEnvironment && gradient.lightType === 'env'
              ? gradient.envPreset
              : 'none',
          controlsEnabled: true,
          outputColorSpace: 'srgb-linear',
          toneMapping: 'none',
        }),
      })
    }
    if (state.mode === 'source') {
      const views = [
        { id: 'square', width: 256, height: 256 },
        { id: 'wide', width: 320, height: 160 },
        { id: 'tall', width: 160, height: 320 },
      ].map((view) =>
        Object.freeze({
          ...view,
          pixelDensity: state.viewport.dpr,
          maxDimension: 8192,
          visible: true,
        })
      )
      return Object.freeze({
        ...base,
        mode: 'source',
        gradient,
        source: Object.freeze({
          handle: card.source,
          width: state.viewport.width,
          height: state.viewport.height,
          pixelDensity: state.viewport.dpr,
          maxDimension: 8192,
          producerMounted: true,
          views: Object.freeze(views),
        }),
      })
    }
    return Object.freeze({ ...base, mode: 'managed', gradient })
  }
  function recordError(life: Lifetime, error: unknown) {
    boundedPush(life.errors, message(error))
    if (life.phase !== 'retiring' && life.phase !== 'retired')
      life.phase = 'error'
  }
  function receive(card: Card, life: Lifetime, observation: LabObservation) {
    if (
      observation.framework !== card.framework ||
      observation.revision !== life.revision
    )
      return
    life.observation = observation
    if (
      card.current !== life ||
      life.phase === 'retired' ||
      life.phase === 'retiring'
    )
      return
    if (observation.revision !== model.revision) return
    life.phase =
      observation.readiness.status === 'failed' ||
      observation.readiness.status === 'unavailable' ||
      observation.errors.length ||
      life.errors.length
        ? 'error'
        : observation.readiness.status === 'final-ready'
          ? 'ready'
          : 'mounting'
    render()
  }
  function finalReady(card: Card) {
    const life = card.current
    const observation = life?.observation
    if (
      stopped ||
      life?.phase !== 'ready' ||
      life.errors.length ||
      !observation ||
      observation.revision !== model.revision ||
      observation.readiness.status !== 'final-ready' ||
      !observation.backend ||
      !observation.finalFrame?.completed ||
      observation.errors.length
    )
      return false
    if (
      observation.finalFrame.generation !== observation.readiness.generation ||
      observation.finalFrame.sequence !== observation.readiness.sequence
    )
      return false
    if (model.mode === 'source') {
      const source = observation.source
      if (!source || source.state.status !== 'ready' || !source.producerMounted)
        return false
      const visible = source.views.filter(
        (view) =>
          view.visible === true &&
          view.size &&
          view.size.bufferWidth > 0 &&
          view.size.bufferHeight > 0
      )
      if (!visible.length) return false
      if (
        visible.some(
          (view) =>
            !view.copiedReady ||
            view.error ||
            view.sourceGeneration !== source.state.generation ||
            view.frameSequence !== observation.finalFrame!.sequence
        )
      )
        return false
    }
    return true
  }
  function metrics(card: Card, observation: LabObservation | null) {
    const life = card.current
    const format = (value: number | null | undefined) =>
      value == null ? 'Unmeasured' : String(Math.round(value * 100000) / 100000)
    const size = observation?.size
    const frame = observation?.finalFrame
    const entries: [string, string][] = [
      ['Actual backend', observation?.backend ?? 'Unmeasured'],
      ['Renderer', observation?.rendererState.status ?? 'Unmeasured'],
      [
        'Raw phase / uniform time',
        `${format(observation?.rawElapsed)} / ${format(
          observation?.resolvedTime
        )}`,
      ],
      [
        'Actual raster',
        size
          ? `${size.bufferWidth} × ${size.bufferHeight} · ${size.width} × ${size.height} logical · DPR ${size.dpr}`
          : 'Unmeasured',
      ],
      [
        'Final generation / sequence',
        frame
          ? `${frame.generation} / ${frame.sequence} · ${frame.selectedPath}`
          : 'Unmeasured',
      ],
      [
        'Final frames / actual backend draws',
        `${format(observation?.counters.completedFinalFrames)} / ${format(
          observation?.counters.actualBackendDrawCalls
        )}`,
      ],
      [
        'Revision',
        observation
          ? `${observation.revision} observed / ${model.revision} requested`
          : `Awaiting ${model.revision}`,
      ],
    ]
    if (observation?.source) {
      const source = observation.source
      entries.push([
        'Source',
        `${source.state.status} · generation ${source.state.generation} · ${source.demand.visibleViews} visible · ${source.demand.pendingFrames} one-shot demand`,
      ])
      for (const view of source.views)
        entries.push([
          `View ${view.id}`,
          `${
            view.visible === null
              ? 'visibility unmeasured'
              : view.visible
                ? 'visible'
                : 'outside viewport'
          } · ${view.copiedReady ? 'copied' : 'not ready'} · gen ${format(
            view.sourceGeneration
          )} / seq ${format(view.frameSequence)} · copies ${format(
            view.copies
          )}${
            view.size
              ? ` · ${view.size.bufferWidth} × ${view.size.bufferHeight}`
              : ''
          }`,
        ])
    }
    if (observation?.host)
      entries.push([
        'Native host',
        `${
          observation.host.current.renderer ?? 'Unmeasured'
        } · render calls ${format(
          observation.host.hostRenderCalls
        )} · borrowed renderer disposal ${format(
          observation.host.rendererDisposeCalls
        )}`,
      ])
    if (life?.frameReceipt)
      entries.push([
        'Last one-shot receipt',
        `revision ${life.frameReceipt.revision} · generation ${life.frameReceipt.generation} / sequence ${life.frameReceipt.sequence} · ${life.frameReceipt.width} × ${life.frameReceipt.height}`,
      ])
    if (observation?.disposal.requested)
      entries.push([
        'Retirement',
        observation.disposal.settled
          ? 'Adapter disposal settled'
          : 'Awaiting actual disposal',
      ])
    const nodes = entries.flatMap(([label, value]) => [
      element('dt', '', label),
      element('dd', '', value),
    ])
    card.metrics.replaceChildren(...nodes)
  }
  function render() {
    const readyCount = cards.filter(finalReady).length
    const errors = [...appErrors]
    for (const card of cards) {
      const life = card.current
      const observation = life?.observation ?? null
      const current = observation?.revision === model.revision
      const failure =
        observation?.readiness.status === 'failed'
          ? observation.readiness.error.message
          : observation?.readiness.status === 'unavailable'
            ? observation.readiness.reason
            : null
      const details = [
        ...(life?.errors ?? []),
        ...(observation?.errors.map((error) => error.message) ?? []),
        ...(failure ? [failure] : []),
      ]
      text(card.error, [...new Set(details)].join(' · '))
      card.error.hidden = details.length === 0
      const status =
        life?.phase === 'retired'
          ? 'Retired'
          : life?.phase === 'retiring'
            ? 'Retiring — waiting for actual disposal'
            : details.length
              ? 'Error / unavailable'
              : finalReady(card)
                ? 'Visual comparison ready'
                : !current
                  ? `Awaiting revision ${model.revision}`
                  : observation?.readiness.status === 'pending'
                    ? observation.readiness.reason
                    : 'Mounting / awaiting measured final output'
      text(card.status, status)
      card.element.dataset.status =
        life?.phase === 'retired'
          ? 'retired'
          : details.length
            ? 'error'
            : finalReady(card)
              ? 'ready'
              : 'pending'
      metrics(card, observation)
    }
    text(globalError, errors.join(' · '))
    globalError.hidden = errors.length === 0
    const retired = stopped && disposalStatus === 'settled'
    text(
      summary,
      stopped
        ? disposalStatus === 'failed'
          ? 'Lab retirement failed. Inspect the errors; affected Sources were not disposed.'
          : retired
            ? 'Lab retired. Native adapter retirement settled; caller-owned Sources disposed.'
            : 'Retiring lab — awaiting native adapter retirement before disposing owned Sources.'
        : errors.length
          ? 'Comparison has an application or retirement error. Inspect the details before comparing.'
          : readyCount === cards.length
            ? `Visual comparison ready · all three frameworks observed revision ${model.revision}. This is not a pixel-equality assertion.`
            : `Waiting for measured outputs · ${readyCount} of 3 frameworks ready for revision ${model.revision}.`
    )
    summary.dataset.status =
      errors.length ||
      cards.some((card) => card.element.dataset.status === 'error')
        ? 'error'
        : retired
          ? 'retired'
          : readyCount === cards.length
            ? 'ready'
            : 'pending'
    frameButton.disabled =
      stopped ||
      model.mode !== 'source' ||
      cards.some(
        (card) =>
          !card.current?.handle ||
          card.current.phase === 'retiring' ||
          card.current.phase === 'retired'
      )
    refreshButton.disabled = stopped
    retireButton.disabled = stopped
  }

  function retire(card: Card, life: Lifetime): Promise<void> {
    if (life.retirement) return life.retirement
    life.phase = 'retiring'
    life.cancelFrame?.()
    // Reserve the promise before calling native teardown: callbacks can reenter.
    life.retirement = Promise.resolve().then(async () => {
      try {
        const handle = await life.mount
        await handle.unmount()
        life.observation = handle.observe()
        life.phase = 'retired'
      } catch (error) {
        recordError(life, error)
        boundedPush(
          appErrors,
          `${card.framework} lifetime ${
            life.epoch
          } retirement failed: ${message(error)}`
        )
        throw error
      } finally {
        boundedPush(
          card.retired,
          plain({
            epoch: life.epoch,
            phase: life.phase,
            observation: life.observation,
            errors: life.errors,
          }),
          3
        )
        if (card.current === life) render()
      }
    })
    render()
    return life.retirement
  }
  async function apply() {
    if (stopped) return
    const desired = model
    const replacements = cards.filter(
      (card) => card.current && card.current.backend !== desired.backend
    )
    if (replacements.length) {
      // No new adapter may bind a Source while any predecessor still owns it.
      const results = await Promise.allSettled(
        replacements.map((card) => retire(card, card.current!))
      )
      if (results.some((result) => result.status === 'rejected'))
        throw new Error(
          'Backend change aborted: native retirement did not settle successfully.'
        )
      if (stopped || model !== desired) return
    }
    const original = selectedRecipe(desired)
    const recipe =
      desired.fov === original.capture.fov
        ? original
        : Object.freeze({
            ...original,
            capture: Object.freeze({ ...original.capture, fov: desired.fov }),
          })
    const gradient = Object.freeze(effective(desired))
    await Promise.all(
      cards.map(async (card) => {
        if (stopped || model !== desired) return
        const request = requestFor(card, desired, recipe, gradient)
        // Only the mount host gets numeric layout. Never shrink its native raster.
        card.host.style.width = `${
          desired.mode === 'source' ? 320 : desired.viewport.width
        }px`
        card.host.style.minHeight = `${
          desired.mode === 'source' ? 736 : desired.viewport.height
        }px`
        let life = card.current
        if (!life || life.phase === 'retired') {
          let owned: Lifetime
          // Publish the real promise before its deferred native call can notify.
          const mounted = Promise.resolve().then(() =>
            card.mount(card.host, {
              request,
              onObservation: (observation) => receive(card, owned, observation),
              onError: (error) => {
                recordError(owned, error.message)
                if (
                  card.current === owned &&
                  owned.phase !== 'retiring' &&
                  owned.phase !== 'retired'
                )
                  render()
              },
            })
          )
          owned = {
            epoch: ++epoch,
            revision: desired.revision,
            backend: desired.backend,
            phase: 'mounting',
            mount: mounted,
            observation: null,
            errors: [],
            frameReceipt: null,
          }
          card.current = owned
          try {
            owned.handle = await owned.mount
            if (
              stopped ||
              card.current !== owned ||
              owned.phase === 'retiring' ||
              owned.phase === 'retired'
            )
              return
            receive(card, owned, owned.handle.observe())
          } catch (error) {
            recordError(owned, error)
            if (card.current === owned) render()
          }
        } else {
          life.cancelFrame?.()
          life.revision = desired.revision
          life.phase = life.errors.length ? 'error' : 'mounting'
          try {
            const handle = life.handle ?? (await life.mount)
            if (stopped || model !== desired || card.current !== life) return
            handle.update(request)
            receive(card, life, handle.observe())
          } catch (error) {
            recordError(life, error)
            if (card.current === life) render()
          }
        }
      })
    )
    render()
  }
  function nextModel(patch: Patch): Model {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch))
      throw new Error('A plain settings patch is required.')
    const allowed = [
      'recipeId',
      'backend',
      'mode',
      'viewport',
      'active',
      'phase',
      'fov',
      'gradient',
      'resetOverrides',
    ]
    for (const key of Object.keys(patch))
      if (!allowed.includes(key)) throw new Error(`Unknown control: ${key}`)
    const recipe =
      patch.recipeId === undefined
        ? selectedRecipe()
        : recipes.find((entry) => entry.id === patch.recipeId)
    if (!recipe) throw new Error('Unknown frozen recipe.')
    const reset = patch.resetOverrides === true || recipe.id !== model.recipeId
    const backend = patch.backend ?? model.backend
    const mode = patch.mode ?? model.mode
    if (backend !== 'auto' && backend !== 'webgl2')
      throw new Error('Backend must be auto or webgl2.')
    if (!['managed', 'external', 'source'].includes(mode))
      throw new Error('Unknown native mode.')
    if (patch.active !== undefined && typeof patch.active !== 'boolean')
      throw new Error('Play animation must be a boolean.')
    if (
      patch.viewport &&
      Object.keys(patch.viewport).some(
        (key) => !['width', 'height', 'dpr'].includes(key)
      )
    )
      throw new Error('Viewport accepts width, height and dpr only.')
    const viewport = { ...model.viewport, ...patch.viewport }
    number(viewport.width, 'Width', 64, 2048, true)
    number(viewport.height, 'Height', 64, 2048, true)
    number(viewport.dpr, 'DPR', 0.25, 3)
    const incoming = patch.gradient ?? {}
    if (typeof incoming !== 'object' || Array.isArray(incoming))
      throw new Error(
        'Gradient overrides must be a plain public settings object.'
      )
    const projection = core.resolveGradientSettings({
      ...recipe.settings,
      ...incoming,
    })
    const overrides: GradientSettingsInput = reset ? {} : { ...model.gradient }
    for (const [key, value] of Object.entries(incoming)) {
      if (
        !Object.hasOwn(recipe.settings, key) ||
        value === undefined ||
        (typeof value === 'number' && !Number.isFinite(value)) ||
        projection[key as keyof typeof projection] !== value
      )
        throw new Error(`Invalid public gradient setting: ${key}`)
      if (key !== 'uTime' && key !== 'animate')
        Object.assign(overrides, { [key]: value })
    }
    const phase = number(
      patch.phase ??
        incoming.uTime ??
        (reset ? recipe.capture.elapsed : model.phase),
      'Raw phase',
      -3600,
      3600
    )
    const active =
      patch.active ??
      (incoming.animate === undefined
        ? reset
          ? false
          : model.active
        : incoming.animate === 'on')
    const fov = number(
      patch.fov ?? (reset ? recipe.capture.fov : model.fov),
      'Camera FOV',
      1,
      179
    )
    return Object.freeze({
      revision: model.revision + 1,
      recipeId: recipe.id,
      backend,
      mode,
      viewport: Object.freeze(viewport),
      active,
      phase,
      fov,
      gradient: Object.freeze(overrides),
    })
  }
  function snapshot() {
    return plain({
      revision: model.revision,
      status: stopped
        ? disposalStatus === 'settled'
          ? 'retired'
          : disposalStatus === 'failed'
            ? 'retirement-error'
            : 'retiring'
        : cards.every(finalReady) && !appErrors.length
          ? 'visual-comparison-ready'
          : 'pending-or-error',
      comparisonReady: !appErrors.length && cards.every(finalReady),
      settings: model,
      settingsQuery: settingsQuery(
        model.mode === 'external'
          ? core.resolveExternalSettings(effective())
          : effective()
      ),
      errors: appErrors,
      frameworks: Object.fromEntries(
        cards.map((card) => [
          card.framework,
          {
            epoch: card.current?.epoch ?? null,
            phase: card.current?.phase ?? 'mounting',
            errors: card.current?.errors ?? [],
            observation: card.current?.observation ?? null,
            oneShot: card.current?.frameReceipt ?? null,
            retired: card.retired,
            source: { state: card.source.state, demand: card.source.demand },
          },
        ])
      ),
    })
  }
  async function update(patch: Patch) {
    if (stopped)
      throw new Error(
        'The lab is retiring or retired. Reload to start a fresh lifetime.'
      )
    model = nextModel(patch)
    syncControls()
    render()
    const task = operation.then(apply)
    operation = task.catch((error) => {
      boundedPush(appErrors, message(error))
      render()
    })
    await task
    return snapshot()
  }
  function refresh() {
    if (!stopped)
      for (const card of cards) {
        const life = card.current
        if (
          life?.handle &&
          life.phase !== 'retiring' &&
          life.phase !== 'retired'
        ) {
          try {
            receive(card, life, life.handle.observe())
          } catch (error) {
            recordError(life, error)
          }
        }
      }
    render()
    return snapshot()
  }
  function requestFrame() {
    if (stopped || model.mode !== 'source')
      throw new Error(
        'Request Source frame requires a live Source + Views lab.'
      )
    for (const card of cards) {
      const life = card.current
      if (
        !life?.handle ||
        life.phase === 'retiring' ||
        life.phase === 'retired' ||
        life.revision !== model.revision
      )
        throw new Error(
          'Wait for all native Source adapters to mount the current revision.'
        )
    }
    for (const card of cards) {
      const life = card.current!
      life.cancelFrame?.()
      let lease: FrameLease | undefined
      let done = false
      let unsubscribeFrame = () => {}
      let unsubscribeState = () => {}
      const release = () => {
        done = true
        lease?.release()
        unsubscribeFrame()
        unsubscribeState()
        if (life.cancelFrame === release) life.cancelFrame = undefined
      }
      life.cancelFrame = release
      unsubscribeFrame = card.source.subscribeFrames((frame, token) => {
        // Synchronous loan: retain receipts only, never frame/canvas references.
        life.frameReceipt = {
          revision: life.revision,
          generation: token.generation,
          sequence: frame.sequence,
          width: frame.width,
          height: frame.height,
        }
        release()
        queueMicrotask(() => {
          if (
            !stopped &&
            card.current === life &&
            life.revision === model.revision
          )
            refresh()
        })
      })
      unsubscribeState = card.source.subscribe((state) => {
        if (state.status === 'error' || state.status === 'disposed') release()
      })
      try {
        if (!done) lease = life.handle!.requestFrame()
        if (done) release()
      } catch (error) {
        release()
        recordError(life, error)
      }
    }
    render()
    return snapshot()
  }
  function destroy(): Promise<void> {
    if (destruction) return destruction
    stopped = true
    window.removeEventListener('pagehide', pagehide)
    for (const input of controls.querySelectorAll('input, select, button'))
      (input as HTMLInputElement).disabled = true
    // Reserve before teardown can synchronously publish an observation.
    destruction = Promise.resolve().then(async () => {
      // A queued mount may already own a native root even before its promise returns.
      await operation
      const results = await Promise.allSettled(
        cards.map(async (card) => {
          const life = card.current
          if (life) await retire(card, life)
          card.source.dispose()
          if (life?.handle) {
            life.observation = life.handle.observe()
            boundedPush(
              card.retired,
              plain({
                epoch: life.epoch,
                phase: life.phase,
                observation: life.observation,
                errors: life.errors,
              }),
              3
            )
          }
        })
      )
      const failures = results.filter(
        (result): result is PromiseRejectedResult =>
          result.status === 'rejected'
      )
      disposalStatus = failures.length ? 'failed' : 'settled'
      for (const failure of failures)
        boundedPush(
          appErrors,
          `Native retirement/disposal failed: ${message(failure.reason)}`
        )
      render()
      if (failures.length)
        throw new AggregateError(
          failures.map((result) => result.reason),
          'Native retirement failed; affected Source handles were not disposed.'
        )
    })
    render()
    return destruction
  }
  function pagehide() {
    // Browsers do not await pagehide. Keep the real retirement promise, without
    // presenting scheduling cleanup as evidence that disposal has completed.
    void destroy().catch((error) =>
      console.error('Parity lab pagehide retirement failed', error)
    )
  }

  change(recipeInput, () => ({ recipeId: recipeInput.value }))
  change(backendInput, () => ({
    backend: backendInput.value as Model['backend'],
  }))
  change(modeInput, () => ({ mode: modeInput.value as Model['mode'] }))
  change(profileInput, () => {
    const profile = reviewViewports.find(
      (view) => view.id === profileInput.value
    )
    return profile
      ? {
          viewport: {
            width: profile.width,
            height: profile.height,
            dpr: profile.dpr,
          },
        }
      : {}
  })
  change(widthInput, () => ({ viewport: { width: widthInput.valueAsNumber } }))
  change(heightInput, () => ({
    viewport: { height: heightInput.valueAsNumber },
  }))
  change(dprInput, () => ({ viewport: { dpr: dprInput.valueAsNumber } }))
  change(playInput, () => ({ active: playInput.checked }))
  change(phaseInput, () => ({ phase: phaseInput.valueAsNumber }))
  change(speedInput, () => ({ gradient: { uSpeed: speedInput.valueAsNumber } }))
  change(grainInput, () => ({
    gradient: { grain: grainInput.value as 'on' | 'off' },
  }))
  change(blendInput, () => ({
    gradient: { grainBlending: blendInput.valueAsNumber },
  }))
  change(lightingInput, () => ({
    gradient: { lightType: lightingInput.value as '3d' | 'env' },
  }))
  change(environmentInput, () => ({
    gradient: {
      lightType: 'env',
      envPreset: environmentInput.value as 'city' | 'dawn' | 'lobby',
    },
  }))
  change(fovInput, () => ({ fov: fovInput.valueAsNumber }))
  resetButton.addEventListener('click', () => {
    void update({ resetOverrides: true }).catch((error) => {
      boundedPush(appErrors, message(error))
      render()
    })
  })
  refreshButton.addEventListener('click', refresh)
  frameButton.addEventListener('click', () => {
    try {
      requestFrame()
    } catch (error) {
      boundedPush(appErrors, message(error))
      render()
    }
  })
  retireButton.addEventListener('click', () => {
    void destroy().catch((error) => {
      boundedPush(appErrors, message(error))
      render()
    })
  })
  window.addEventListener('pagehide', pagehide, { once: true })
  window.__parityLab = Object.freeze({
    snapshot,
    update,
    refresh,
    requestFrame,
    destroy,
  })
  syncControls()
  render()
  operation = apply().catch((error) => {
    boundedPush(appErrors, message(error))
    render()
  })
}

const startup = start()
hot?.accept()
hot?.dispose((data) => {
  superseded = true
  const retirement = retireApp ? retireApp() : startup.then(() => retireApp?.())
  data.retirement = retirement
  void retirement.catch((error) =>
    console.error('Parity lab HMR retirement failed', error)
  )
})
void startup.catch((error) => {
  if (!superseded) {
    const root = document.getElementById('app')
    root?.replaceChildren(
      element('p', 'lab-error', `Parity lab could not start: ${message(error)}`)
    )
  }
  console.error(error)
})

// Preparation only. Parent executes this guarded CLI, then owns install/build,
// SSR server, GPU/adapter-null browsers and visual acceptance. No SDK sources.
// Feature host actions add setNativeControlsEnabled(boolean),
// enableSavedControls(styles?), and replaceScene() (real public Fiber store only).
// releaseForeignObservers() removes every SDK hook but leaves the native host.
// injectNativeHostError(return|throw) exercises real GPU validation dispatch;
// captureNativeHost() retains original host output after all SDK hooks retire.
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import {
  copyFile,
  mkdir,
  readFile,
  realpath,
  stat,
  writeFile,
} from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const json = (value) => JSON.stringify(value, null, 2) + '\n'
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const usage =
  'node tests/parity/gradient-smoke.mjs --out EMPTY_OUTSIDE_REPO --core CORE.tgz --engine ENGINE.tgz --native SVELTE.tgz --react REACT.tgz --vue VUE.tgz --framework react|vue --hdr-dir REAL_HDR_DIR --env-base-path /hdr/ [--react-version 18.3.1|19.2.0]'

// This is an output-file interface guard, not an SDK/source-text acceptance gate.
function replaceOne(source, needle, replacement, file) {
  if (
    source.indexOf(needle) < 0 ||
    source.indexOf(needle) !== source.lastIndexOf(needle)
  )
    throw new Error(
      'Canvas generator interface changed in ' + file + ': ' + needle
    )
  return source.replace(needle, () => replacement)
}

export async function prepareGradientConsumer(argv) {
  const keys = [
    '--out',
    '--core',
    '--engine',
    '--native',
    '--react',
    '--vue',
    '--framework',
    '--hdr-dir',
    '--env-base-path',
    '--react-version',
  ]
  const args = new Map()
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index],
      value = argv[index + 1]
    if (
      !keys.includes(key) ||
      !value ||
      value.startsWith('--') ||
      args.has(key)
    )
      throw new Error(usage)
    args.set(key, value)
  }
  for (const key of keys.filter((key) => key !== '--react-version'))
    if (!args.has(key)) throw new Error('Missing ' + key + '\n' + usage)
  const framework = args.get('--framework')
  if (!['react', 'vue'].includes(framework)) throw new Error(usage)
  const envBasePath = args.get('--env-base-path').replace(/\/+$/, '') + '/'
  if (
    !envBasePath.startsWith('/') ||
    envBasePath.startsWith('//') ||
    /[\\?#%]/.test(envBasePath) ||
    envBasePath.split('/').some((part) => part === '..' || part === '.')
  )
    throw new Error(
      'HDR base must be a root-relative directory without traversal, query or encoding'
    )
  const hdrDir = await realpath(resolve(args.get('--hdr-dir')))
  const hdrAssets = []
  for (const name of ['city', 'dawn', 'lobby']) {
    const input = await realpath(join(hdrDir, name + '.hdr'))
    if (!(await stat(input)).isFile())
      throw new Error('Not an HDR file: ' + input)
    const bytes = await readFile(input)
    if (!/^#\?(?:RADIANCE|RGBE)/.test(bytes.subarray(0, 32).toString('ascii')))
      throw new Error('Expected actual Radiance HDR: ' + input)
    hdrAssets.push({
      input,
      filename: name + '.hdr',
      sha256: hash(bytes),
      bytes: bytes.length,
    })
  }
  const canvasGenerator = join(
    dirname(fileURLToPath(import.meta.url)),
    'canvas-smoke.mjs'
  )
  const canvasGeneratorSha256 = hash(await readFile(canvasGenerator))
  const childArgs = []
  for (const [key, value] of args)
    if (!['--hdr-dir', '--env-base-path'].includes(key))
      childArgs.push(key, value)
  // Reuse the accepted real renderer/preparation machinery as a guarded Node CLI.
  // Nothing below executes on import. The child only prepares files, never installs.
  await new Promise((accept, reject) => {
    const child = spawn(process.execPath, [canvasGenerator, ...childArgs], {
      stdio: 'inherit',
    })
    child.once('error', reject)
    child.once('exit', (code, signal) =>
      code === 0
        ? accept()
        : reject(new Error('Canvas preparation failed: ' + (signal ?? code)))
    )
  })
  if (hash(await readFile(canvasGenerator)) !== canvasGeneratorSha256)
    throw new Error(
      'Canvas generator changed during preparation; use a fresh empty output'
    )
  const output = await realpath(resolve(args.get('--out')))
  const configPath = join(output, 'fixture-config.json')
  const config = JSON.parse(await readFile(configPath, 'utf8'))
  Object.assign(config, {
    gradientSchemaVersion: 1,
    gradientGeneratorSha256: hash(
      await readFile(fileURLToPath(import.meta.url))
    ),
    canvasGeneratorSha256,
    envBasePath,
    hdrAssets,
  })
  config.dependencies['camera-controls'] = '2.9.0'
  await writeFile(configPath, json(config))
  const manifestPath = join(output, 'package.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  manifest.name =
    'shadergradient-packed-gradient-' +
    framework +
    '-' +
    config.reactVersion.replaceAll('.', '-')
  manifest.dependencies['camera-controls'] = '2.9.0'
  manifest.overrides['camera-controls'] = '2.9.0'
  await writeFile(manifestPath, json(manifest))
  let vite = await readFile(join(output, 'vite.config.mjs'), 'utf8')
  vite = replaceOne(
    vite,
    "dedupe: ['three', 'svelte', 'react', 'react-dom', 'vue']",
    "dedupe: ['three', 'svelte', 'react', 'react-dom', 'vue', 'camera-controls']",
    'vite.config.mjs'
  )
  await writeFile(join(output, 'vite.config.mjs'), vite)
  let model = await readFile(join(output, 'model.js'), 'utf8')
  model = replaceOne(
    model,
    'export const canvasProps = runtime => ({',
    'export const canvasProps = runtime => ({ envBasePath: runtime.feature.canvas.envBasePath,',
    'model.js'
  )
  await writeFile(join(output, 'model.js'), model)
  let ssr = await readFile(join(output, 'ssr-entry.js'), 'utf8')
  ssr = replaceOne(
    ssr,
    '  const runtime = createRuntime(model)',
    "  model.gradientFeature = { scenario: new URLSearchParams(search).get('scenario') ?? 'normal' }\n  const runtime = createRuntime(model)",
    'ssr-entry.js'
  )
  ssr = replaceOne(
    ssr,
    'state: { kind, model }',
    'state: { kind, model: runtime.model }',
    'ssr-entry.js'
  )
  await writeFile(join(output, 'ssr-entry.js'), ssr)
  const appFile = framework === 'react' ? 'ReactApp.js' : 'VueApp.js'
  let app = await readFile(join(output, appFile), 'utf8')
  app = framework === 'react' ? extendReact(app) : extendVue(app)
  await writeFile(join(output, appFile), app)
  let runtime = await readFile(join(output, 'runtime.js'), 'utf8')
  runtime = replaceOne(
    runtime,
    'export const createRuntime = ',
    'const createCanvasRuntime = ',
    'runtime.js'
  )
  runtime +=
    "\nimport { createGradientRuntime } from './gradient-runtime.js'\nexport const createRuntime = initial => createGradientRuntime(createCanvasRuntime(initial), initial)\n"
  await writeFile(join(output, 'runtime.js'), runtime)
  let entry = await readFile(join(output, 'entry-client.js'), 'utf8')
  entry = replaceOne(
    entry,
    '  runtime.install()',
    "  runtime.installFeature()\n  runtime.install()\n  Object.defineProperty(window, '__gradientFeature', { configurable: true, value: runtime.featureAPI })",
    'entry-client.js'
  )
  // Actual semantic SSR fallback stays deferred; no negative component runs on SSR.
  await writeFile(join(output, 'entry-client.js'), entry)
  let host = await readFile(join(output, 'host.js'), 'utf8')
  host = replaceOne(
    host,
    'const controls = new OrbitControls(camera, canvas)',
    'let controls = new OrbitControls(camera, canvas)\n  const controlInstances = [controls]',
    'host.js'
  )
  host = replaceOne(
    host,
    '    controls.dispose()',
    '    for (const control of controlInstances) control.dispose()',
    'host.js'
  )
  host = replaceOne(
    host,
    '    moveControls(x = 0.2, y = 0, z = 0)',
    '    replaceControls() { controls = new OrbitControls(host.camera, canvas); controls.enableDamping = false; controlInstances.push(controls); host.controls = controls; host.request(); return controls },\n    moveControls(x = 0.2, y = 0, z = 0)',
    'host.js'
  )
  host = replaceOne(
    host,
    '  const nativeRecord = runtime.trackHostRenderer(renderer)',
    '  const nativeRecord = runtime.trackHostRenderer(renderer)\n  runtime.observeHostErrors(renderer)',
    'host.js'
  )
  host = replaceOne(
    host,
    '    renderer, camera, scene, controls, classic, closed: false, path, baseline: undefined,',
    '    renderer, camera, scene, controls, originalControls: controlInstances[0], classic, closed: false, path, baseline: undefined,',
    'host.js'
  )
  await writeFile(join(output, 'host.js'), host)
  const hdrRoot = join(output, 'hdr-assets')
  await mkdir(hdrRoot, { recursive: true })
  for (const asset of hdrAssets)
    await copyFile(asset.input, join(hdrRoot, asset.filename))
  await writeFile(join(output, 'gradient-runtime.js'), featureRuntimeSource(), {
    flag: 'wx',
  })
  await writeFile(join(output, 'gradient-ui.js'), uiSource(), { flag: 'wx' })
  // Own replacement is solely inside the fresh generated consumer, not repository.
  await writeFile(join(output, 'server.mjs'), serverSource())
  await writeFile(
    join(output, 'gradient-preparation.json'),
    json({
      kind: 'preparation-only',
      schemaVersion: 1,
      framework,
      consumer: output,
      config,
      commands: [
        'bun install --linker isolated',
        'bun run build',
        'bun run serve --port PORT',
      ],
      peerQualification:
        'Before accepting install, parent must run the shared installed-peer gate over the actual isolated graph, validating required peers and optional-present peers against actual resolved provider versions/ranges. Bun install success alone is not strict-peer proof.',
      routes: [
        '/?framework=' + framework,
        '/?framework=' + framework + '&host=foreign-common',
        '/?framework=' + framework + '&host=foreign-classic',
        '/?framework=' + framework + '&scenario=duplicate',
        '/?framework=' + framework + '&scenario=missing',
      ],
      api: 'window.__gradientFeature',
      executed: [],
      caches:
        'Only this fresh output tree owns node_modules/dist/.cache/hdr-assets; parent owns its lifecycle. React18/19 trees never share node_modules.',
      capture:
        'Synchronous actual public subscribeAfterRender selected-final loan only. PNG and RGBA retained as owned bytes, max64; no borrowed canvas retained.',
      hdr: 'Real copied Radiance bytes and session-scoped HTTP hold/404 endpoints. Public HDRLoader forwarding records actual placeholders, decoded identities and dispose events.',
      acceptance:
        'No install/build/type/runtime/GPU result asserted. Parent executes independent production SSR/client cells, adapter-null autoGL, all22 exact recipes, pointer/rest, HDR races, grain/axes, loss and host lifecycle.',
    }),
    { flag: 'wx' }
  )
  return {
    prepared: output,
    framework,
    hdrAssets,
    schemaVersion: 1,
    executed: [],
  }
}

function extendReact(source) {
  source = replaceOne(
    source,
    'import { ShaderGradientCanvas, useGradientCanvas }',
    'import { ShaderGradientCanvas, ShaderGradient, useGradientCanvas }',
    'ReactApp.js'
  )
  source =
    "import { uiControls } from './gradient-ui.js'\nimport { useStore } from '@react-three/fiber'\n" +
    source
  source = replaceOne(
    source,
    'function OwnedProbe({ runtime }) { const lifecycle = useGradientCanvas(); return e(Geometry, { runtime, lifecycle }) }',
    `function FeatureGroup({ runtime, external = false }) {
  const lifecycle = useGradientCanvas(), native = useThree(), store = useStore()
  const previousCamera = useRef(native.get().camera), previousControls = useRef(native.get().controls)
  useLayoutEffect(() => runtime.observeFeature({ lifecycle, scene: native.scene, nativeScene: () => store.getState().scene, setScene: scene => store.setState({ scene }), camera: () => native.get().camera, setCamera: camera => native.set({ camera }), previousCamera: previousCamera.current, previousControls: previousControls.current, controls: () => native.get().controls, setControls: controls => native.set({ controls }) }), [lifecycle, native.scene])
  const state = runtime.feature
  return e(React.Fragment, null,
    state.present && state.scenario !== 'missing' ? e(ConsumerBoundary, { runtime, name: 'primary-gradient' }, e(ShaderGradient, runtime.gradientProps(external))) : null,
    state.present && state.scenario === 'duplicate' ? e(ConsumerBoundary, { runtime, name: 'duplicate-gradient' }, e(ShaderGradient, runtime.gradientProps(false))) : null)
}
function OwnedProbe({ runtime }) { const lifecycle = useGradientCanvas(); return e(React.Fragment, null, e(Geometry, { runtime, lifecycle }), e(FeatureGroup, { runtime })) }`,
    'ReactApp.js'
  )
  source = replaceOne(
    source,
    'e(Geometry, { runtime }), e(HostDriver, { host }),',
    "e(Geometry, { runtime }), e(HostDriver, { host }), runtime.feature.observeForeign !== false ? e(ConsumerBoundary, { runtime, name: 'foreign-gradient' }, e(FeatureGroup, { runtime, external: true })) : null,",
    'ReactApp.js'
  )
  // Fiber commits child layout hooks before its Provider onCreated callback.
  // Mount the real native root first, bind/observe its host authority, then
  // render the unchanged SDK consumers; do not weaken the host's baseline guard.
  source = replaceOne(
    source,
    '    function scene() {\n      const model = runtime.model',
    '    function scene() {\n      if (!nativeState) return null\n      const model = runtime.model',
    'ReactApp.js'
  )
  source = replaceOne(
    source,
    '          host.bind(state.scene, state.camera, request, camera => state.set({ camera }))',
    '          host.nativeState = () => state.get()\n          host.bind(state.scene, state.camera, request, camera => state.set({ camera }))\n          queueMicrotask(rerender)',
    'ReactApp.js'
  )
  source = replaceOne(
    source,
    'export function ReactApp({ runtime }) {',
    `export function ReactApp({ runtime }) {
  const [client, setClient] = useState(false)
  useEffect(() => { setClient(true) }, [])`,
    'ReactApp.js'
  )
  source = replaceOne(
    source,
    "      e('nav', null,",
    "      e('header', null, e('h1', null, 'Public modern ShaderGradient'), ...uiControls(runtime, e)),\n      client && runtime.feature.scenario === 'missing' && runtime.feature.present ? e(ConsumerBoundary, { key: 'missing', runtime, name: 'missing-context' }, e(ShaderGradient, runtime.gradientProps(false))) : null,\n      e('nav', null,",
    'ReactApp.js'
  )
  return source
}

function extendVue(source) {
  source = replaceOne(
    source,
    'import { ShaderGradientCanvas, useGradientCanvas }',
    'import { ShaderGradientCanvas, ShaderGradient, useGradientCanvas }',
    'VueApp.js'
  )
  source =
    "import { uiControls } from './gradient-ui.js'\nimport { watch } from 'vue'\n" +
    source
  source = replaceOne(
    source,
    "const OwnedProbe = defineComponent({ props: ['runtime', 'fault'], setup(props) { const lifecycle = useGradientCanvas(); return () => h(Geometry, { runtime: props.runtime, lifecycle, fault: props.fault }) } })",
    `const FeatureGroup = defineComponent({ props: ['runtime', 'external'], setup(props) {
  const runtime = props.runtime, lifecycle = useGradientCanvas(), native = useTresContext()
  const revision = runtime.featureRevision
  if (!revision) throw new Error('Vue consumer feature revision was not provided by its actual app root')
  const detach = runtime.observeFeature({ lifecycle, scene: native.scene.value, camera: () => native.camera.activeCamera.value, setCamera: camera => { native.camera.registerCamera(markRaw(camera), true); native.camera.setActiveCamera(camera) }, previousCamera: native.camera.activeCamera.value, previousControls: native.controls.value, cameraRegistry: () => native.camera.cameras.value, deregisterCamera: camera => native.camera.deregisterCamera(camera), controls: () => native.controls.value, setControls: controls => { native.controls.value = markRaw(controls) }, watchControls: listener => watch(native.controls, listener, { flush: 'sync' }) })
  onBeforeUnmount(detach)
  return () => { void revision.value; return [runtime.feature.present && runtime.feature.scenario !== 'missing' ? h(ConsumerBoundary, { runtime, name: 'primary-gradient' }, { default: () => h(ShaderGradient, runtime.gradientProps(props.external)) }) : null,
    runtime.feature.present && runtime.feature.scenario === 'duplicate' ? h(ConsumerBoundary, { runtime, name: 'duplicate-gradient' }, { default: () => h(ShaderGradient, runtime.gradientProps(false)) }) : null] }
} })
const OwnedProbe = defineComponent({ props: ['runtime', 'fault'], setup(props) { const lifecycle = useGradientCanvas(); return () => [h(Geometry, { runtime: props.runtime, lifecycle, fault: props.fault }), h(FeatureGroup, { runtime: props.runtime })] } })`,
    'VueApp.js'
  )
  source = replaceOne(
    source,
    "h(Geometry, { key: 'geometry', runtime: props.runtime, fault: model.fault }),",
    "h(Geometry, { key: 'geometry', runtime: props.runtime, fault: model.fault }),\n        h(ConsumerBoundary, { key: 'foreign-gradient', runtime: props.runtime, name: 'foreign-gradient' }, { default: () => h(FeatureGroup, { runtime: props.runtime, external: true }) }),",
    'VueApp.js'
  )
  source = replaceOne(
    source,
    'const runtime = props.runtime, revision = shallowRef(0)',
    'const runtime = props.runtime, revision = shallowRef(0), client = shallowRef(false)\n    runtime.featureRevision = revision',
    'VueApp.js'
  )
  source = replaceOne(
    source,
    'onMounted(() => { runtime.adapter.render = () => { revision.value++ } })',
    'onMounted(() => { client.value = true; runtime.adapter.render = () => { revision.value++ } })',
    'VueApp.js'
  )
  source = replaceOne(
    source,
    'onBeforeUnmount(() => { runtime.adapter.render = () => {} })',
    'onBeforeUnmount(() => { runtime.adapter.render = () => {}; if (runtime.featureRevision === revision) delete runtime.featureRevision })',
    'VueApp.js'
  )
  source = replaceOne(
    source,
    "return h('section', null, [",
    "return h('section', null, [\n        h('header', null, [h('h1', null, 'Public modern ShaderGradient'), ...uiControls(runtime, h)]),\n        client.value && runtime.feature.scenario === 'missing' && runtime.feature.present ? h(ConsumerBoundary, { key: 'missing', runtime, name: 'missing-context' }, { default: () => h(ShaderGradient, runtime.gradientProps(false)) }) : null,",
    'VueApp.js'
  )
  return source
}

function featureRuntimeSource() {
  return `import { resolveGradientSettings, resolveExternalSettings, presets } from '@shadergradient/core'
import { Mesh, BoxGeometry, PlaneGeometry, MeshBasicNodeMaterial, Color, Vector3, WebGPURenderer, WebGPUCoordinateSystem, WebGLCoordinateSystem } from 'three/webgpu'
import * as THREE from 'three/webgpu'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import CameraControls from 'camera-controls'
import config from './fixture-config.json'
export const createGradientRuntime = ${createGradientRuntime.toString()}
`
}

function createGradientRuntime(base, initial = {}) {
  const clone = (value) =>
    value === undefined ? null : JSON.parse(JSON.stringify(value))
  const now = () => (typeof performance === 'undefined' ? 0 : performance.now())
  const identify = base.identify
  const state = {
    gradient: {
      animate: 'off',
      uTime: 2.5,
      grain: 'off',
      enableTransition: false,
    },
    canvas: { envBasePath: config.envBasePath },
    present: true,
    scenario: 'normal',
    recipe: null,
  }
  // Query is an initial app model, not an SDK prop query unless control=query.
  // SSR carries these exact additions through the existing serialized model.
  Object.assign(state, initial.gradientFeature ?? {})
  if (typeof window !== 'undefined' && !initial.gradientFeature)
    state.scenario =
      new URLSearchParams(location.search).get('scenario') ?? 'normal'
  base.model.gradientFeature = state
  const pending = new Set(),
    images = new Map(),
    resources = new Map(),
    controls = new Map()
  const restores = [],
    environmentEvents = [],
    environmentWrites = [],
    cameraUpdates = [],
    hdrLoads = []
  const observedScenes = new WeakSet()
  const controlElements = new WeakMap()
  let controlTraceSequence = 0
  const ownershipEvents = []
  const controlsWatches = new Set()
  const foreignSceneObjects = new Set()
  let sceneReplacement
  let hostErrorProbe
  let current,
    lastFrame = null,
    installed = false,
    retired = false,
    teardownPromise,
    gateSequence = 0
  let hdr = { held: false, heldFiles: [], fail: false, pending: 0, events: [] }
  let session = null
  const backdrop = new Set()
  let backdropRecipe = null,
    backdropScene,
    previousBackground
  const errorJSON = (error) => ({
    name: error?.name,
    message: error?.message ?? String(error),
    code: error?.code,
    stack: error?.stack,
  })
  function environmentFact(state) {
    if (!state) return null
    if (state.status !== 'error') return { status: state.status }
    return {
      status: state.status,
      error: {
        ...errorJSON(state.error),
        id: identify(state.error),
        cause: errorJSON(state.error.cause),
        causeId: identify(state.error.cause),
      },
    }
  }
  function report(error, origin) {
    base.report(error, origin)
  }
  function valueJSON(value) {
    if (value == null || ['number', 'boolean', 'string'].includes(typeof value))
      return value
    if (value.isColor) return [value.r, value.g, value.b]
    if (value.isTexture)
      return {
        id: identify(value),
        type: value.type,
        width: value.image?.width ?? null,
        height: value.image?.height ?? null,
      }
    if (typeof value.toArray === 'function') return value.toArray()
    if (Array.isArray(value)) return value.map(valueJSON)
    return { id: identify(value) }
  }
  function resource(object, kind) {
    if (!object || resources.has(object)) return
    const row = {
      object,
      id: identify(object),
      type: object.type ?? object.constructor?.name,
      kind,
      isRenderTarget: object.isRenderTarget === true,
      isTexture: object.isTexture === true,
      isMaterial: object.isMaterial === true,
      isBufferGeometry: object.isBufferGeometry === true,
      isObject3D: object.isObject3D === true,
      disposeEvents: 0,
      lastDisposeAt: null,
    }
    const listener = (event) => {
      if (event.target !== object) return
      row.disposeEvents++
      row.lastDisposeAt = now()
    }
    object.addEventListener?.('dispose', listener)
    row.detach = () => object.removeEventListener?.('dispose', listener)
    resources.set(object, row)
  }
  function patch(object, key, make) {
    const descriptor = Object.getOwnPropertyDescriptor(object, key),
      original = object[key]
    if (typeof original !== 'function')
      throw new Error('Missing native instrumentation seam: ' + key)
    const forwarded = make(original)
    Object.defineProperty(object, key, {
      configurable: true,
      writable: true,
      value: forwarded,
    })
    restores.push(() => {
      if (object[key] !== forwarded) return
      if (descriptor) Object.defineProperty(object, key, descriptor)
      else delete object[key]
    })
  }
  function observeEnvironment(scene) {
    if (observedScenes.has(scene)) return
    observedScenes.add(scene)
    const descriptor = Object.getOwnPropertyDescriptor(scene, 'environment')
    if (descriptor && !descriptor.configurable)
      throw new Error('Actual scene environment is not observable')
    let value = scene.environment
    const read = () => (descriptor?.get ? descriptor.get.call(scene) : value)
    const write = (next) => {
      if (descriptor?.set) descriptor.set.call(scene, next)
      else value = next
      resource(next, 'observed scene environment assignment')
      environmentWrites.push({
        at: now(),
        scene: identify(scene),
        texture: identify(read()),
      })
    }
    Object.defineProperty(scene, 'environment', {
      configurable: true,
      enumerable: descriptor?.enumerable ?? true,
      get: read,
      set: write,
    })
    restores.push(() => {
      const currentDescriptor = Object.getOwnPropertyDescriptor(
        scene,
        'environment'
      )
      if (currentDescriptor?.get !== read || currentDescriptor?.set !== write)
        return
      const latest = read()
      if (descriptor && 'value' in descriptor)
        Object.defineProperty(scene, 'environment', {
          ...descriptor,
          value: latest,
        })
      else if (descriptor)
        Object.defineProperty(scene, 'environment', descriptor)
      else {
        delete scene.environment
        scene.environment = latest
      }
    })
  }
  function clearBackdrop() {
    for (const object of backdrop) {
      object.removeFromParent()
      object.geometry.dispose()
      object.material.dispose()
    }
    backdrop.clear()
    if (backdropScene && backdropScene.background === previousBackground?.owned)
      backdropScene.background = previousBackground.previous
    backdropRecipe = null
    backdropScene = undefined
    previousBackground = undefined
  }
  function syncBackdrop() {
    if (!current) return
    const recipe = state.recipe
    if (recipe === backdropRecipe && backdropScene === current.scene) return
    clearBackdrop()
    backdropRecipe = recipe
    backdropScene = current.scene
    // Preserve the accepted native opaque sibling; hide those test cubes only
    // for the exact neutral recipe scene whose real primitives replace them.
    const objects = base.raw.current?.objects
    if (objects) {
      objects.main.visible = !recipe
      objects.sibling.visible = !recipe
    }
    if (!recipe?.capture?.scene) return
    const scene = recipe.capture.scene
    const background = new Color(scene.background)
    previousBackground = {
      previous: current.scene.background,
      owned: background,
    }
    current.scene.background = background
    for (const item of scene.opaqueBackdrop ?? []) {
      const geometry =
        item.geometry === 'plane'
          ? new PlaneGeometry(item.size[0], item.size[1])
          : new BoxGeometry(...item.size)
      const material = new MeshBasicNodeMaterial({ color: item.color })
      const object = new Mesh(geometry, material)
      object.name = 'gradient-fixture-backdrop:' + item.id
      object.position.fromArray(item.position)
      current.scene.add(object)
      backdrop.add(object)
      resource(geometry, 'fixture opaque backdrop')
      resource(material, 'fixture opaque backdrop')
    }
  }
  function uniforms(material) {
    const data = material?.userData?.uniforms ?? material?.userData ?? {},
      slots = {},
      values = {}
    for (const [key, slot] of Object.entries(data))
      if (slot && typeof slot === 'object' && 'value' in slot) {
        slots[key] = identify(slot)
        values[key] = valueJSON(slot.value)
      }
    const aliases = (group) =>
      Array.isArray(group)
        ? group.map((row) =>
            Array.isArray(row) ? row.map(identify) : identify(row)
          )
        : null
    return {
      id: identify(data),
      slots,
      values,
      scalarRGB: aliases(data.scalarRGB),
      vectorRGB: aliases(data.vectorRGB),
    }
  }
  function nodeUniforms(material) {
    const result = [],
      seen = new WeakSet()
    function visit(object, path, depth) {
      if (
        !object ||
        typeof object !== 'object' ||
        seen.has(object) ||
        depth > 24
      )
        return
      seen.add(object)
      if (
        object.isUniformNode ||
        ('value' in object && path.startsWith('material.userData'))
      )
        result.push({
          id: identify(object),
          path,
          value: valueJSON(object.value),
        })
      if (object.isTexture) {
        resource(object, 'material texture')
        return
      }
      if (
        ArrayBuffer.isView(object) ||
        object.isObject3D ||
        object.isBufferGeometry
      )
        return
      for (const key of Object.keys(object)) {
        if (['parent', 'listeners', '_listeners', 'value'].includes(key))
          continue
        const child = object[key]
        if (child && typeof child === 'object')
          visit(
            child,
            path + (Array.isArray(object) ? '[' + key + ']' : '.' + key),
            depth + 1
          )
      }
    }
    visit(material.userData, 'material.userData', 0)
    for (const key of Object.keys(material))
      if (material[key]?.isNode) visit(material[key], 'material.' + key, 0)
    return result
  }
  function cameraFact(camera) {
    return camera
      ? {
          id: identify(camera),
          type: camera.type,
          position: camera.position.toArray(),
          quaternion: camera.quaternion.toArray(),
          zoom: camera.zoom,
          fov: camera.fov,
          aspect: camera.aspect,
          near: camera.near,
          far: camera.far,
          projectionMatrix: camera.projectionMatrix.toArray(),
          coordinateSystem: camera.coordinateSystem,
        }
      : null
  }
  function domStyles(control, canvas = current?.lifecycle.canvas) {
    const element = (control && controlElements.get(control)) || canvas
    return element
      ? {
          touchAction: element.style.touchAction,
          userSelect: element.style.userSelect,
          webkitUserSelect: element.style.webkitUserSelect,
          cssText: element.style.cssText,
        }
      : null
  }
  function cameraRegistryFact() {
    if (!current?.cameraRegistry) return null
    const registered = current.cameraRegistry()
    return {
      previousCamera: identify(current.previousCamera),
      registered: registered.map(identify),
      activeCamera: identify(current.camera()),
      previousRegistered: registered.includes(current.previousCamera),
    }
  }
  function controlRecord(control) {
    let row = controls.get(control)
    if (!row) {
      row = {
        connectCalls: 0,
        disconnectCalls: 0,
        updateCalls: 0,
        disposeCalls: 0,
        disposeReturns: 0,
        disposed: false,
        trace: [],
      }
      controls.set(control, row)
    }
    return row
  }
  function controlTrace(control, operation, phase, detail = {}) {
    const row = controlRecord(control)
    if (row.trace.length === 512) row.trace.shift()
    row.trace.push({
      sequence: ++controlTraceSequence,
      at: now(),
      operation,
      phase,
      enabled: control.enabled,
      domStyles: domStyles(control),
      ...detail,
    })
  }
  function controlsFact(control, canvas) {
    if (!control) return null
    let target = null
    try {
      if (control.target?.toArray) target = control.target.toArray()
      else if (control.getTarget)
        target = control.getTarget(new Vector3()).toArray()
    } catch (error) {
      report(error, 'public control target observation')
    }
    return {
      id: identify(control),
      type: control.constructor?.name,
      enabled: control.enabled,
      target,
      object: identify(control.object ?? control.camera),
      smoothTime: control.smoothTime,
      azimuthAngle: control.azimuthAngle,
      polarAngle: control.polarAngle,
      distance: control.distance,
      dollySpeed: control.dollySpeed,
      maxDistance: control.maxDistance,
      restThreshold: control.restThreshold,
      mouseButtons: clone(control.mouseButtons),
      touches: clone(control.touches),
      domStyles: domStyles(control, canvas),
      zoom: (control.object ?? control.camera)?.zoom,
    }
  }
  function observe() {
    const meshes = [],
      lights = [],
      axes = [],
      groups = [],
      observedUniforms = []
    const opaque = base.raw.current?.objects
    current?.scene.traverse((object) => {
      if (
        object === opaque?.main ||
        object === opaque?.sibling ||
        backdrop.has(object)
      )
        return
      if (foreignSceneObjects.has(object)) return
      if (object.isGroup)
        groups.push({
          id: identify(object),
          parent: identify(object.parent),
          position: object.position.toArray(),
          rotation: object.rotation.toArray(),
          scale: object.scale.toArray(),
          children: object.children.map(identify),
        })
      if (object.isLight)
        lights.push({
          id: identify(object),
          type: object.type,
          color: valueJSON(object.color),
          intensity: object.intensity,
          position: object.position.toArray(),
        })
      if (object instanceof THREE.AxesHelper) {
        resource(object.geometry, 'axes geometry')
        resource(object.material, 'axes material')
        axes.push({
          id: identify(object),
          type: object.type,
          visible: object.visible,
          geometry: identify(object.geometry),
          material: identify(object.material),
        })
      }
      if (!object.isMesh) return
      resource(object, 'Gradient mesh')
      resource(object.geometry, 'Gradient geometry')
      const material = object.material
      if (Array.isArray(material)) return
      resource(material, 'Gradient material')
      observedUniforms.push(...nodeUniforms(material))
      meshes.push({
        id: identify(object),
        type: object.type,
        name: object.name,
        parent: identify(object.parent),
        visible: object.visible,
        position: object.position.toArray(),
        rotation: object.rotation.toArray(),
        scale: object.scale.toArray(),
        geometry: {
          id: identify(object.geometry),
          type: object.geometry.type,
          parameters: clone(object.geometry.parameters),
          positionAttribute: identify(object.geometry.attributes.position),
          positionCount: object.geometry.attributes.position?.count,
          indexCount: object.geometry.index?.count ?? 0,
        },
        material: {
          id: identify(material),
          type: material.type,
          wireframe: material.wireframe,
          transparent: material.transparent,
          opacity: material.opacity,
          roughness: material.roughness,
          metalness: material.metalness,
          side: material.side,
          fog: material.fog,
          transmission: material.transmission,
          thickness: material.thickness,
          ior: material.ior,
          uniforms: uniforms(material),
        },
      })
    })
    const lifecycle = current?.lifecycle,
      renderer = lifecycle?.renderer
    const environment = current?.scene.environment
    resource(environment, 'scene environment')
    const activeControls =
      current?.controls() ??
      [...controls.keys()].findLast(
        (control) => !controls.get(control).disposed
      )
    return {
      meshes,
      scene: identify(current?.scene),
      nativeScene: identify(current?.nativeScene?.() ?? current?.scene),
      groups,
      sceneReplacement: sceneReplacement
        ? {
            oldScene: identify(sceneReplacement.oldScene),
            newScene: identify(sceneReplacement.newScene),
            oldGroup: {
              id: identify(sceneReplacement.oldGroup),
              parent: identify(sceneReplacement.oldGroup?.parent),
              children: sceneReplacement.oldGroup?.children.map(identify),
            },
            oldMesh: {
              id: identify(sceneReplacement.oldMesh),
              parent: identify(sceneReplacement.oldMesh?.parent),
            },
            unrelated: sceneReplacement.unrelated.map((object) => ({
              id: identify(object),
              parent: identify(object.parent),
            })),
            oldChildren: sceneReplacement.oldScene.children.map(identify),
            newChildren: sceneReplacement.newScene.children.map(identify),
            oldEnvironment: identify(sceneReplacement.oldScene.environment),
            newEnvironment: identify(sceneReplacement.newScene.environment),
            marker: identify(sceneReplacement.marker),
            markerGeometry: identify(sceneReplacement.marker.geometry),
            markerMaterial: identify(sceneReplacement.marker.material),
          }
        : null,
      lights,
      axes,
      uniforms: observedUniforms,
      camera: cameraFact(current?.camera()),
      controls: controlsFact(activeControls),
      nativeControls: controlsFact(current?.controls()),
      previousControls: controlsFact(current?.previousControls),
      cameraRegistry: cameraRegistryFact(),
      domStyles: domStyles(),
      ownershipEvents: clone(ownershipEvents),
      controlRecords: [...controls].map(([control, row]) => ({
        ...row,
        id: identify(control),
        facts: controlsFact(control),
      })),
      environment: environment
        ? {
            id: identify(environment),
            type: environment.type,
            mapping: environment.mapping,
            width: environment.image?.width ?? null,
            height: environment.image?.height ?? null,
          }
        : null,
      resources: [...resources.values()].map(({ object, detach, ...row }) => ({
        ...row,
        parent: identify(object.parent),
      })),
      hdrLoads: clone(hdrLoads),
      cameraUpdates: clone(cameraUpdates),
      environmentEvents: clone(environmentEvents),
      environmentWrites: clone(environmentWrites),
      rawElapsed: null,
      rendererState: clone(lifecycle?.rendererState),
      environmentState: environmentFact(lifecycle?.environmentState),
      size: clone(lifecycle?.size),
      active: lifecycle?.active ?? null,
      reducedMotion: lifecycle?.reducedMotion ?? null,
      frame: clone(lastFrame),
      output: renderer
        ? {
            outputColorSpace: renderer.outputColorSpace,
            toneMapping: renderer.toneMapping,
            toneMappingExposure: renderer.toneMappingExposure,
            coordinateSystem: renderer.coordinateSystem,
          }
        : null,
    }
  }
  function snapshot() {
    const native = base.snapshot()
    return {
      schemaVersion: 1,
      framework: config.selected[0],
      constants: { WebGPUCoordinateSystem, WebGLCoordinateSystem },
      requested: {
        gradient: clone(state.gradient),
        canvas: {
          ...clone(base.model),
          ...clone(state.canvas),
          gradientFeature: undefined,
        },
        present: state.present,
        scenario: state.scenario,
      },
      resolved:
        state.gradient.mode === 'external' || base.model.host !== 'owned'
          ? resolveExternalSettings(state.gradient)
          : resolveGradientSettings(state.gradient),
      observed: observe(),
      native,
      errors: native.errors,
      hdr: clone(hdr),
    }
  }
  function finish(
    frame,
    origin = 'public subscribeAfterRender loan',
    capture = true
  ) {
    const lifecycle = current?.lifecycle
    if (!lifecycle || retired) return
    const renderer = lifecycle.renderer
    const nativeRecord = base.raw.records.find(
      (row) => row.renderer === renderer
    )
    const backend = renderer?.initialized
      ? renderer.backend?.isWebGPUBackend
        ? 'webgpu'
        : renderer.backend?.isWebGLBackend
          ? 'webgl2'
          : null
      : null
    lastFrame = {
      sequence: frame.sequence,
      width: frame.width,
      height: frame.height,
      renderer: identify(renderer),
      scene: identify(current.scene),
      camera: identify(current.camera()),
      backend,
      stateGeneration: lifecycle.rendererState.generation,
      at: now(),
      origin,
      gradient: clone(state.gradient),
      canvas: {
        ...clone(base.model),
        ...clone(state.canvas),
        gradientFeature: undefined,
      },
      resolved: clone(resolveGradientSettings(state.gradient)),
      recipe: clone(state.recipe),
      environmentState: environmentFact(lifecycle.environmentState),
      renderCalls: nativeRecord?.renderCalls,
      renderReturns: nativeRecord?.renderReturns,
      submitted: nativeRecord?.submitted,
      glDraws: nativeRecord?.glDraws,
      glClears: nativeRecord?.glClears,
    }
    const observed = observe()
    if (!capture)
      return { completion: clone(lastFrame), observed: clone(observed) }
    if (
      !['ready', 'initialized'].includes(lifecycle.rendererState.status) ||
      !['ready', 'disabled'].includes(lifecycle.environmentState.status)
    )
      return
    if (
      renderer.getRenderTarget() !== null ||
      (renderer.getOutputRenderTarget?.() ?? null) !== null
    )
      return
    for (const request of [...pending]) {
      pending.delete(request)
      clearTimeout(request.timer)
      try {
        const copy = document.createElement('canvas')
        copy.width = frame.width
        copy.height = frame.height
        const context = copy.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('Actual 2D capture context unavailable')
        context.drawImage(frame.canvas, 0, 0)
        const data = context.getImageData(0, 0, copy.width, copy.height).data
        const image = {
          label: request.label,
          width: copy.width,
          height: copy.height,
          png: copy.toDataURL('image/png'),
          completion: clone(lastFrame),
          observed: clone(observed),
          data,
        }
        images.delete(request.label)
        images.set(request.label, image)
        while (images.size > 64) images.delete(images.keys().next().value)
        request.resolve({ ...image, data: undefined })
        copy.width = copy.height = 1
      } catch (error) {
        report(error, 'actual selected-final synchronous capture')
        request.reject(error)
      }
    }
  }
  function setGradient(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch))
      throw new Error('Gradient patch must be an object')
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete state.gradient[key]
      else state.gradient[key] = value
    }
    base.adapter.render()
    return snapshot()
  }
  function setCanvas(patch) {
    const { envBasePath, ...native } = patch
    if (envBasePath !== undefined) state.canvas.envBasePath = envBasePath
    base.set(native)
    return snapshot()
  }
  async function gate(action, value, filename) {
    if (!session) throw new Error('HDR controls require client installation')
    const query = new URLSearchParams()
    if (value !== undefined) query.set('value', String(value))
    if (filename !== undefined) {
      const actual = filename.endsWith('.hdr') ? filename : filename + '.hdr'
      if (!['city.hdr', 'dawn.hdr', 'lobby.hdr'].includes(actual))
        throw new Error('Unknown actual HDR filename')
      query.set('filename', actual)
    }
    const response = await fetch(
      '/__gradient/hdr/' +
        session +
        '/' +
        action +
        (query.size ? '?' + query.toString() : ''),
      { method: 'POST' }
    )
    if (!response.ok) throw new Error('Actual HDR gate HTTP ' + response.status)
    hdr = await response.json()
    return clone(hdr)
  }
  async function refreshGateState() {
    if (!session) return
    const response = await fetch('/__gradient/hdr/' + session + '/state')
    if (!response.ok) throw new Error('HDR gate state unavailable')
    hdr = await response.json()
  }
  const api = {
    snapshot,
    setGradient,
    setCanvas,
    preset(name) {
      if (!presets[name]) throw new Error('Unknown public Core preset: ' + name)
      state.gradient = { ...presets[name].props, animate: 'off', uTime: 2.5 }
      state.recipe = null
      base.adapter.render()
      return snapshot()
    },
    variant(shader, type) {
      return setGradient({ shader, type })
    },
    setRecipe(recipe) {
      state.recipe = clone(recipe)
      state.gradient = clone(recipe.settings ?? recipe.gradient)
      if (!state.gradient) throw new Error('Recipe settings required')
      if (recipe.capture)
        setCanvas({
          width: recipe.capture.viewport.width,
          height: recipe.capture.viewport.height,
          pixelDensity: recipe.capture.viewport.dpr,
          fov: recipe.capture.fov,
          active: recipe.capture.active,
          respectReducedMotion: recipe.capture.respectReducedMotion,
          lazyLoad: recipe.capture.lazyLoad,
        })
      syncBackdrop()
      base.adapter.render()
      return snapshot()
    },
    mount() {
      if (current) current.previousControls = current.controls()
      state.present = true
      base.adapter.render()
      return snapshot()
    },
    unmount() {
      state.present = false
      base.adapter.render()
      return snapshot()
    },
    releaseForeignObservers() {
      if (base.model.host !== 'foreign-common' || state.present)
        throw new Error(
          'Retire Gradient before releasing foreign SDK observers'
        )
      state.observeForeign = false
      base.set({ sdkFirst: false, sdkSecond: false })
      return snapshot()
    },
    captureNativeHost: (label, timeoutMs) => base.captureHost(label, timeoutMs),
    async injectNativeHostError(mode, timeoutMs = 10000) {
      if (
        !['return', 'throw'].includes(mode) ||
        !Number.isFinite(timeoutMs) ||
        timeoutMs < 1 ||
        timeoutMs > 120000
      )
        throw new Error('Invalid bounded genuine native error probe')
      const probe = hostErrorProbe,
        renderer = probe?.renderer,
        device = renderer?.backend?.device
      if (!renderer?.backend?.isWebGPUBackend || !device)
        return {
          supported: false,
          reason:
            'Actual r186 common WebGL has no native renderer.onError dispatch; no synthetic callback is substituted.',
        }
      const previous = renderer.onError,
        start = probe.calls.length,
        nativeErrors = new Set(),
        outer = [],
        windowErrors = []
      let buffer,
        released = false
      const native = (event) => {
        if (event.error instanceof GPUValidationError)
          nativeErrors.add(event.error)
      }
      const windowError = (event) => {
        if (!outer.some((row) => row.thrown === event.error)) return
        windowErrors.push({
          exactNativeThrow: nativeErrors.has(event.error),
          error: errorJSON(event.error),
          errorObject: event.error,
          eventMessage: event.message,
          nativeType: event.error?.constructor?.name,
          observationIndex:
            window.__gradientQualification.pageErrors.length - 1,
        })
      }
      const tap = function (...args) {
        const row = { receiver: this, info: args[0] }
        outer.push(row)
        try {
          row.result = Reflect.apply(previous, this, args)
          row.returned = true
          return row.result
        } catch (error) {
          row.thrown = error
          throw error
        }
      }
      const release = () => {
        if (released) return
        released = true
        device.removeEventListener('uncapturederror', native)
        window.removeEventListener('error', windowError)
        if (renderer.onError === tap) renderer.onError = previous
        probe.mode = 'return'
        buffer?.destroy()
      }
      base.ownCleanup(release)
      device.addEventListener('uncapturederror', native)
      window.addEventListener('error', windowError)
      probe.mode = mode
      renderer.onError = tap
      try {
        // Same genuine r186 native fault as canvas-qualify borrowed-native-error:
        // MAP_READ cannot be combined with STORAGE. Never call onError ourselves.
        buffer = device.createBuffer({
          label: 'gradient-scene-native-validation-' + mode,
          size: 4,
          usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.STORAGE,
        })
        await device.queue.onSubmittedWorkDone()
        const deadline = now() + timeoutMs
        while (
          now() < deadline &&
          (!nativeErrors.size ||
            !outer.length ||
            (mode === 'throw' && !windowErrors.length))
        )
          await new Promise((resolve) => setTimeout(resolve, 20))
        const calls = probe.calls.slice(start)
        return {
          supported: true,
          mode,
          nativeEvents: nativeErrors.size,
          calls: calls.map((row) => ({
            receiver: row.receiver === renderer,
            nativeError: nativeErrors.has(row.info.originalEvent?.error),
            api: row.info.api,
            type: row.info.type,
            message: row.info.message,
            originalReturned: row.originalReturned,
            exactOuterPayload: outer.length === 1 && outer[0].info === row.info,
            exactOuterReturn:
              outer.length === 1 &&
              outer[0].returned === true &&
              outer[0].result === row.result,
            exactOuterThrow:
              outer.length === 1 &&
              outer[0].thrown === row.info.originalEvent?.error,
            exactSDKCause:
              current?.lifecycle.rendererState.error?.cause === row.info &&
              base.raw.consumers
                .filter((consumer) => consumer.mounted)
                .every(
                  (consumer) =>
                    consumer.lifecycle.rendererState.error?.cause === row.info
                ),
          })),
          outerCalls: outer.length,
          outerReceiver: outer.every((row) => row.receiver === renderer),
          windowErrors: windowErrors.map(({ errorObject, ...row }) => ({
            ...row,
            exactNativeThrow: nativeErrors.has(errorObject),
          })),
        }
      } finally {
        release()
      }
    },
    scenario(value) {
      if (!['normal', 'duplicate', 'missing'].includes(value))
        throw new Error('Unknown actual component scenario')
      state.scenario = value
      base.adapter.render()
      return snapshot()
    },
    capture(label, timeoutMs = 10000) {
      if (!current || retired)
        return Promise.reject(
          new Error('No actual live public Gradient Canvas context')
        )
      if (
        typeof label !== 'string' ||
        !label ||
        !Number.isFinite(timeoutMs) ||
        timeoutMs < 1 ||
        timeoutMs > 120000
      )
        return Promise.reject(new Error('Invalid bounded capture request'))
      return new Promise((resolve, reject) => {
        const request = { label, resolve, reject }
        request.timer = setTimeout(() => {
          pending.delete(request)
          reject(new Error('No authorized selected frame: ' + label))
        }, timeoutMs)
        pending.add(request)
        current.lifecycle.invalidate()
      })
    },
    image(label) {
      const image = images.get(label)
      if (!image) throw new Error('No retained selected-frame image: ' + label)
      return { ...image, data: Array.from(image.data) }
    },
    difference(a, b, region) {
      const first = images.get(a),
        second = images.get(b)
      if (
        !first ||
        !second ||
        first.width !== second.width ||
        first.height !== second.height
      )
        throw new Error('Matching real captures required')
      const {
        x = 0,
        y = 0,
        width = first.width,
        height = first.height,
      } = region ?? {}
      if (
        ![x, y, width, height].every(Number.isInteger) ||
        x < 0 ||
        y < 0 ||
        width <= 0 ||
        height <= 0 ||
        x + width > first.width ||
        y + height > first.height
      )
        throw new Error('Invalid image region')
      let changedPixels = 0,
        absoluteDifference = 0,
        maximumChannelDifference = 0
      for (let row = y; row < y + height; row++)
        for (let column = x; column < x + width; column++) {
          let changed = false
          for (let channel = 0; channel < 4; channel++) {
            const offset = (row * first.width + column) * 4 + channel,
              delta = Math.abs(first.data[offset] - second.data[offset])
            changed ||= delta !== 0
            absoluteDifference += delta
            maximumChannelDifference = Math.max(maximumChannelDifference, delta)
          }
          if (changed) changedPixels++
        }
      return {
        x,
        y,
        width,
        height,
        changedPixels,
        absoluteDifference,
        maximumChannelDifference,
      }
    },
    async holdHDR(filename) {
      await gate('hold', undefined, filename)
      setCanvas({
        envBasePath:
          '/__gradient/assets/' + session + '/' + ++gateSequence + '/',
      })
      return clone(hdr)
    },
    releaseHDR: (filename) => gate('release', undefined, filename),
    async failHDR(value = true) {
      await gate('fail', value)
      setCanvas({
        envBasePath:
          '/__gradient/assets/' + session + '/' + ++gateSequence + '/',
      })
      return clone(hdr)
    },
    refreshHDR: async () => {
      await refreshGateState()
      return clone(hdr)
    },
    hostFacts() {
      const root = {
        cameraRegistry: cameraRegistryFact(),
        domStyles: domStyles(),
        nativeControls: controlsFact(current?.controls()),
        previousControls: controlsFact(current?.previousControls),
        ownershipEvents: clone(ownershipEvents),
      }
      const facts = base.hostFacts()
      return facts.length
        ? facts.map((fact, index) => {
            const host = base.raw.hosts[index],
              native = host.nativeState?.() ?? host.framework?.(),
              control = native?.controls ?? host.controls,
              camera = native?.camera ?? host.camera,
              scene = native?.scene ?? host.scene,
              canvas = host.renderer.domElement
            return {
              ...fact,
              ...root,
              domStyles: domStyles(control, canvas),
              nativeControls: controlsFact(control, canvas),
              previousControls: current
                ? root.previousControls
                : controlsFact(host.originalControls, canvas),
              nativeOwner: {
                renderer: identify(host.renderer),
                sameRenderer: native?.gl ? native.gl === host.renderer : null,
                scene: identify(scene),
                hostScene: identify(host.scene),
                camera: cameraFact(camera),
                controls: controlsFact(control, canvas),
                canvas: identify(canvas),
                onError: identify(host.renderer.onError),
                originalHostOnError: identify(hostErrorProbe?.hostCallback),
                originalHostOnErrorRestored:
                  hostErrorProbe?.renderer === host.renderer &&
                  host.renderer.onError === hostErrorProbe.hostCallback,
                featureObserverMounted: Boolean(current),
              },
            }
          })
        : current
          ? [
              {
                kind: 'owned-native-root',
                camera: identify(current.camera()),
                ...root,
              },
            ]
          : []
    },
    hostAction(action, value) {
      if (action === 'setNativeControlsEnabled') {
        if (!current?.controls())
          throw new Error('No actual public native controls')
        current.controls().enabled = value
        return api.hostFacts()
      }
      if (action === 'enableSavedControls') {
        if (!current?.previousControls)
          throw new Error('No actual saved host controller')
        current.previousControls.enabled = true
        if (value)
          for (const key of ['touchAction', 'userSelect', 'webkitUserSelect'])
            if (typeof value[key] === 'string')
              current.lifecycle.canvas.style[key] = value[key]
        ownershipEvents.push({
          sequence: ++controlTraceSequence,
          at: now(),
          operation: 'host-enabled-saved-controls',
          control: identify(current.previousControls),
          enabled: current.previousControls.enabled,
          domStyles: domStyles(current.previousControls),
        })
        return api.hostFacts()
      }
      if (action === 'replaceScene') {
        const host = base.raw.hosts.findLast((host) => !host.closed)
        if (!host || !current?.setScene || !current.nativeScene)
          throw new Error(
            'Actual foreign Fiber public scene setter unavailable'
          )
        if (sceneReplacement)
          throw new Error('Only one bounded foreign scene replacement is owned')
        const oldScene = current.nativeScene(),
          oldMesh = (() => {
            let found
            oldScene.traverse((object) => {
              if (
                object.isMesh &&
                !backdrop.has(object) &&
                object !== base.raw.current?.objects.main &&
                object !== base.raw.current?.objects.sibling
              )
                found = object
            })
            return found
          })()
        if (!oldMesh || oldMesh.parent === oldScene)
          throw new Error(
            'No actual Gradient owned Group/Mesh in foreign scene'
          )
        const oldGroup = oldMesh.parent,
          newScene = new THREE.Scene(),
          geometry = new BoxGeometry(0.35, 0.35, 0.35),
          material = new MeshBasicNodeMaterial({ color: '#43dc82' }),
          marker = new Mesh(geometry, material)
        marker.position.set(-1.6, 1.35, 0)
        marker.name = 'actual-host-new-scene-marker'
        newScene.background = oldScene.background
        newScene.environment = oldScene.environment
        newScene.add(marker)
        foreignSceneObjects.add(marker)
        resource(geometry, 'host replacement scene geometry')
        resource(material, 'host replacement scene material')
        sceneReplacement = {
          oldScene,
          newScene,
          oldMesh,
          oldGroup,
          marker,
          unrelated: oldScene.children.filter(
            (object) => object !== oldGroup && !backdrop.has(object)
          ),
        }
        base.ownCleanup(() => {
          marker.removeFromParent()
          geometry.dispose()
          material.dispose()
          foreignSceneObjects.delete(marker)
        })
        // Both assignments belong to this genuine native host. The store
        // replacement notifies the still-mounted public Gradient component.
        host.scene = newScene
        current.setScene(newScene)
        host.request()
        return api.hostFacts()
      }
      if (action === 'replaceCamera' && base.model.host === 'owned') {
        if (!current?.setCamera)
          throw new Error('No actual public native camera setter')
        const previous = current.camera()
        const replacement = new THREE.PerspectiveCamera(
          previous.fov,
          previous.aspect,
          previous.near,
          previous.far
        )
        replacement.position.copy(previous.position)
        replacement.quaternion.copy(previous.quaternion)
        replacement.zoom = previous.zoom
        replacement.updateProjectionMatrix()
        current.setCamera(replacement)
        current.lifecycle.invalidate()
        return api.hostFacts()
      }
      if (action === 'armControlsHandoffSuccessor') {
        if (!current?.watchControls)
          throw new Error('Synchronous public controls watcher is Vue-only')
        const attached = current,
          expected = attached.previousControls
        let fired = false,
          stop
        ownershipEvents.push({
          sequence: ++controlTraceSequence,
          at: now(),
          operation: 'armControlsHandoffSuccessor',
          previous: identify(expected),
          active: identify(attached.controls()),
          domStyles: domStyles(),
        })
        stop = attached.watchControls((next, previous) => {
          if (retired || fired || next !== expected || previous === next) return
          fired = true
          ownershipEvents.push({
            sequence: ++controlTraceSequence,
            at: now(),
            operation: 'controls-watch-before-successor',
            next: identify(next),
            previous: identify(previous),
            domStyles: domStyles(),
          })
          stop()
          controlsWatches.delete(stop)
          api.hostAction('replaceCameraControls')
          ownershipEvents.push({
            sequence: ++controlTraceSequence,
            at: now(),
            operation: 'controls-watch-after-successor',
            next: identify(attached.controls()),
            successor: identify(attached.controls()),
            previous: identify(previous),
            domStyles: domStyles(),
          })
        })
        controlsWatches.add(stop)
        base.ownCleanup(() => {
          stop()
          controlsWatches.delete(stop)
        })
        return api.hostFacts()
      }
      if (action === 'deregisterPreviousCamera') {
        if (!current?.deregisterCamera)
          throw new Error('This native framework has no public camera registry')
        if (current.camera() === current.previousCamera)
          throw new Error('Managed camera is not the actual active camera')
        current.deregisterCamera(current.previousCamera)
        return api.hostFacts()
      }
      if (action === 'replaceCameraControls') {
        if (!current?.lifecycle.canvas)
          throw new Error('No actual active native canvas')
        const attached = current,
          previous = attached.controls(),
          camera = attached.camera()
        if (previous) previous.enabled = false
        CameraControls.install({ THREE })
        const replacement = new CameraControls(
          camera,
          attached.lifecycle.canvas
        )
        replacement.smoothTime = 0
        attached.setControls(replacement)
        const invalidate = () => attached.lifecycle.invalidate()
        replacement.addEventListener('control', invalidate)
        replacement.addEventListener('wake', invalidate)
        const release = attached.lifecycle.registerWork('controls', {
          active: () => replacement.enabled && replacement.active,
          tick: (delta) => {
            replacement.update(delta)
          },
        })
        base.ownCleanup(() => {
          release()
          replacement.removeEventListener('control', invalidate)
          replacement.removeEventListener('wake', invalidate)
          replacement.dispose()
        })
        replacement.update(0)
        attached.lifecycle.invalidate()
        return api.hostFacts()
      }
      const host = base.raw.hosts.findLast((host) => !host.closed)
      if (!host) throw new Error('No actual foreign native host')
      if (action === 'replaceControls') {
        const controls = host.replaceControls()
        current?.setControls(controls)
        return api.hostFacts()
      }
      if (action === 'replaceRender') base.replaceHostRender()
      else if (action === 'restoreRender') base.restoreHostRender()
      else if (action === 'moveControls')
        base.hostAction(action, ...(value ?? [0.2, 0, 0]))
      else base.hostAction(action, ...(value === undefined ? [] : [value]))
      return api.hostFacts()
    },
    lose: () => base.lose(),
    restoreGL: () => base.restoreGL(),
    frameBoundaries: (count) => base.frameBoundaries(count),
    invalidate: () => current?.lifecycle.invalidate(),
    async captureHost(label, timeoutMs) {
      const image = await base.captureHost(label, timeoutMs, (frame) =>
        finish(frame, 'host selected final path returned', false)
      )
      // The base already copied inside the host's real completion loan.
      // Only owned image bytes cross this await, never a native canvas.
      const retained = {
        ...image,
        data: Uint8ClampedArray.from(base.image(label).data),
      }
      images.delete(label)
      images.set(label, retained)
      while (images.size > 64) images.delete(images.keys().next().value)
      return image
    },
    teardown() {
      if (teardownPromise) return teardownPromise
      teardownPromise = (async () => {
        retired = true
        let failure
        for (const stop of controlsWatches) stop()
        controlsWatches.clear()
        try {
          if (session) await gate('release')
        } catch (error) {
          failure = error
          report(error, 'HDR gate release before native retirement')
        }
        try {
          await baseTeardown()
        } catch (error) {
          failure ??= error
        } finally {
          for (const request of pending) {
            clearTimeout(request.timer)
            request.reject(new Error('Gradient fixture teardown'))
          }
          pending.clear()
          clearBackdrop()
          // Hold decode instrumentation until actual asynchronous native callbacks
          // finish, so late decoded-and-disposed textures remain inspectable.
          const deadline = now() + 15000
          while (
            hdrLoads.some((load) => load.completed === null) &&
            now() < deadline
          )
            await new Promise((resolve) => setTimeout(resolve, 20))
          if (hdrLoads.some((load) => load.completed === null)) {
            const error = new Error(
              'Actual HDR callbacks did not settle before teardown'
            )
            report(error, 'HDR retirement')
            failure ??= error
          }
          for (const restore of restores.reverse()) restore()
          for (const row of resources.values()) row.detach()
          if (session)
            try {
              await gate('close')
            } catch (error) {
              report(error, 'HDR session close')
              failure ??= error
            }
          if (typeof window !== 'undefined' && window.__gradientFeature === api)
            delete window.__gradientFeature
          if (typeof window !== 'undefined' && window.__canvas === base)
            delete window.__canvas
        }
        if (failure) throw failure
        return snapshot()
      })()
      return teardownPromise
    },
    get raw() {
      return {
        current,
        controls,
        resources,
        hdrLoads,
        images,
        identify,
        native: base.raw,
      }
    },
  }
  const baseTeardown = base.teardown
  base.teardown = api.teardown
  base.feature = state
  base.featureAPI = api
  base.observeHostErrors = (renderer) => {
    if (typeof renderer.onError !== 'function') return
    if (hostErrorProbe)
      throw new Error('Only one bounded native host error observer is owned')
    const original = renderer.onError,
      probe = { renderer, mode: 'return', calls: [] }
    const hostCallback = function (info) {
      const row = { receiver: this, info, originalReturned: false }
      probe.calls.push(row)
      row.result = Reflect.apply(original, this, [info])
      row.originalReturned = true
      if (probe.mode === 'throw' && info.originalEvent?.error)
        throw info.originalEvent.error
      return row.result
    }
    renderer.onError = hostCallback
    probe.hostCallback = hostCallback
    hostErrorProbe = probe
    base.ownCleanup(() => {
      if (renderer.onError === hostCallback) renderer.onError = original
    })
  }
  const originalOnState = base.onState
  base.onState = (value) => {
    originalOnState(value)
    base.adapter.render()
  }
  base.gradientProps = (external) => {
    const externalKeys = new Set([
      ...Object.keys(resolveExternalSettings()),
      'control',
      'urlString',
    ])
    const settings = external
      ? Object.fromEntries(
          Object.entries(state.gradient).filter(([key]) =>
            externalKeys.has(key)
          )
        )
      : state.gradient
    return {
      ...settings,
      mode: external ? 'external' : 'managed',
      onError: (error) => report(error, 'actual public Gradient onError'),
      ...(external
        ? {}
        : {
            onCameraUpdate: (update) =>
              cameraUpdates.push({
                at: now(),
                update: clone(update),
                camera: cameraFact(current?.camera()),
              }),
          }),
    }
  }
  base.observeFeature = (attached) => {
    current = attached
    observeEnvironment(attached.scene)
    syncBackdrop()
    const detachEnvironment = attached.lifecycle.subscribeEnvironment(
      (value) => {
        environmentEvents.push({ at: now(), state: clone(value) })
      }
    )
    const detachFrame = attached.lifecycle.subscribeAfterRender(finish)
    // One invalidation, never another scheduler/work loop.
    attached.lifecycle.invalidate()
    return () => {
      observe()
      detachFrame()
      detachEnvironment()
      if (current === attached) {
        clearBackdrop()
        current = undefined
      }
    }
  }
  base.installFeature = () => {
    if (installed) return
    installed = true
    session = crypto.randomUUID()
    if (Object.getOwnPropertyDescriptor(window, '__gradientFeature'))
      throw new Error('Page-local Gradient observer already owned')
    // Installed before the base prototype observer; the base restores its
    // captured delegate first, then this fixture restores the original. No
    // instance-local SDK render wrapper or selected lease is replaced here.
    patch(
      WebGPURenderer.prototype,
      'render',
      (original) =>
        function (...args) {
          if (base.raw.records.some((record) => record.renderer === this)) {
            const target = this.getRenderTarget()
            const outputTarget = this.getOutputRenderTarget?.()
            for (const actual of [target, outputTarget]) {
              resource(actual, 'actual selected-render target')
              resource(actual?.texture, 'actual selected-render target texture')
            }
            args[0]?.traverse?.((object) => {
              resource(object.geometry, 'actual selected-render geometry')
              for (const material of Array.isArray(object.material)
                ? object.material
                : [object.material]) {
                resource(material, 'actual selected-render material')
                if (material) nodeUniforms(material)
              }
            })
          }
          return Reflect.apply(original, this, args)
        }
    )
    patch(
      HDRLoader.prototype,
      'load',
      (original) =>
        function (url, onLoad, onProgress, onError) {
          const row = {
            url: String(url),
            started: now(),
            placeholder: null,
            texture: null,
            completed: null,
            error: null,
          }
          hdrLoads.push(row)
          let texture
          try {
            texture = Reflect.apply(original, this, [
              url,
              (result) => {
                row.texture = identify(result)
                row.completed = now()
                resource(result, 'decoded selected HDR')
                try {
                  return onLoad?.(result)
                } finally {
                  void refreshGateState().catch((error) =>
                    report(error, 'HDR HTTP state')
                  )
                }
              },
              onProgress,
              (error) => {
                row.error = errorJSON(error)
                row.errorId = identify(error)
                row.completed = now()
                try {
                  return onError?.(error)
                } finally {
                  void refreshGateState().catch((error) =>
                    report(error, 'HDR HTTP state')
                  )
                }
              },
            ])
          } catch (error) {
            row.error = errorJSON(error)
            row.errorId = identify(error)
            row.completed = now()
            throw error
          }
          row.placeholder = identify(texture)
          resource(texture, 'selected HDR placeholder')
          return texture
        }
    )
    const enabledDescriptor = Object.getOwnPropertyDescriptor(
      CameraControls.prototype,
      'enabled'
    )
    if (
      !enabledDescriptor?.get ||
      !enabledDescriptor?.set ||
      !enabledDescriptor.configurable
    )
      throw new Error('CameraControls public enabled accessor unavailable')
    const enabledSet = function (value) {
      controlTrace(this, 'enabled', 'before', { requestedEnabled: value })
      try {
        enabledDescriptor.set.call(this, value)
      } catch (error) {
        controlTrace(this, 'enabled', 'threw', { error: errorJSON(error) })
        throw error
      }
      controlTrace(this, 'enabled', 'after', { requestedEnabled: value })
    }
    Object.defineProperty(CameraControls.prototype, 'enabled', {
      ...enabledDescriptor,
      set: enabledSet,
    })
    restores.push(() => {
      const descriptor = Object.getOwnPropertyDescriptor(
        CameraControls.prototype,
        'enabled'
      )
      if (descriptor?.set === enabledSet)
        Object.defineProperty(
          CameraControls.prototype,
          'enabled',
          enabledDescriptor
        )
    })
    for (const key of ['connect', 'disconnect', 'update', 'dispose'])
      patch(
        CameraControls.prototype,
        key,
        (original) =>
          function (...args) {
            if (key === 'connect') controlElements.set(this, args[0])
            const row = controlRecord(this)
            row[key + 'Calls']++
            if (key !== 'update') controlTrace(this, key, 'before')
            let result
            try {
              result = Reflect.apply(original, this, args)
            } catch (error) {
              controlTrace(this, key, 'threw', { error: errorJSON(error) })
              throw error
            }
            if (key === 'dispose') {
              row.disposeReturns++
              row.disposed = true
            }
            if (key !== 'update') controlTrace(this, key, 'after')
            return result
          }
      )
  }
  return base
}

function uiSource() {
  return String.raw`import { presets } from '@shadergradient/core'
export function uiControls(runtime, h) {
  const state = runtime.feature, api = runtime.featureAPI, model = runtime.model
  const select = (name, value, values, change) => h('label', { key: name }, [name, h('select', { 'aria-label': name, value, onChange: event => change(event.target.value) }, values.map(item => h('option', { key: item, value: item }, item)))])
  const number = (name, value, change, step = 'any') => h('label', { key: name }, [name, h('input', { 'aria-label': name, type: 'number', step, value, onChange: event => change(Number(event.target.value)) })])
  const actual = api.snapshot().native.current?.actualBackend ?? 'deferred'
  return [h('p', { key: 'backend', 'data-requested-backend': model.backend, 'data-actual-backend': actual }, 'Requested: ' + model.backend + '; actual: ' + actual),
    select('Backend', model.backend, ['auto', 'webgl2'], backend => api.setCanvas({ backend })),
    select('Preset', '', ['', ...Object.keys(presets)], name => { if (name) api.preset(name) }),
    select('Shader', state.gradient.shader ?? 'defaults', ['defaults', 'positionMix', 'cosmic', 'glass'], shader => api.setGradient({ shader })),
    select('Geometry', state.gradient.type ?? 'plane', ['plane', 'sphere', 'waterPlane'], type => api.setGradient({ type })),
    select('Animate', state.gradient.animate, ['off', 'on'], animate => api.setGradient({ animate })),
    number('Time seek', state.gradient.uTime, uTime => api.setGradient({ uTime })),
    ...['color1', 'color2', 'color3'].map(key => h('label', { key }, [key, h('input', { 'aria-label': key, type: 'color', value: state.gradient[key] ?? '#ff5005', onChange: event => api.setGradient({ [key]: event.target.value }) })])),
    select('Lighting', state.gradient.lightType ?? '3d', ['3d', 'env'], lightType => api.setGradient({ lightType })),
    select('HDR', state.gradient.envPreset ?? 'city', ['city', 'dawn', 'lobby'], envPreset => api.setGradient({ envPreset })),
    number('Brightness', state.gradient.brightness ?? 1.2, brightness => api.setGradient({ brightness })),
    number('Grain blend', state.gradient.grainBlending ?? 1, grainBlending => api.setGradient({ grain: 'on', grainBlending })),
    h('button', { key: 'axis', onClick: () => api.setGradient({ toggleAxis: !state.gradient.toggleAxis }) }, 'Toggle axes'),
    number('Camera azimuth', state.gradient.cAzimuthAngle ?? 180, cAzimuthAngle => api.setGradient({ cAzimuthAngle })),
    number('Camera polar', state.gradient.cPolarAngle ?? 90, cPolarAngle => api.setGradient({ cPolarAngle })),
    number('Camera distance', state.gradient.cDistance ?? 3.6, cDistance => api.setGradient({ cDistance })),
    number('Width', model.width, width => api.setCanvas({ width })), number('Height', model.height, height => api.setCanvas({ height })),
    number('DPR', model.pixelDensity, pixelDensity => api.setCanvas({ pixelDensity })), number('FOV', model.fov, fov => api.setCanvas({ fov })),
    h('button', { key: 'mount-gradient', onClick: () => state.present ? api.unmount() : api.mount() }, 'Mount / unmount Gradient only')]
}
`
}

function serverSource() {
  return String.raw`// Parent-owned production SSR server. Session gates never affect another page.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render } from './dist-server/ssr-entry.js'
const args = process.argv.slice(2)
if (args.length !== 2 || args[0] !== '--port' || !/^\d+$/.test(args[1]) || Number(args[1]) < 1 || Number(args[1]) > 65535) throw new Error('Usage: node server.mjs --port PORT')
const owned = dirname(fileURLToPath(import.meta.url)), root = resolve(owned, 'dist')
const config = JSON.parse(await readFile(resolve(owned, 'fixture-config.json'), 'utf8'))
const template = await readFile(resolve(root, 'index.html'), 'utf8')
const assets = new Map(await Promise.all(config.hdrAssets.map(async asset => [asset.filename, await readFile(resolve(owned, 'hdr-assets', asset.filename))])))
const sessions = new Map()
function session(id) { if (!sessions.has(id)) sessions.set(id, { held: new Set(), fail: false, pending: new Set(), events: [] }); return sessions.get(id) }
function event(state, type, filename, status) { if (state.events.length === 512) state.events.shift(); state.events.push({ type, filename, status, at: Date.now() }) }
function facts(state) { return { held: state.held.size > 0, heldFiles: [...state.held], fail: state.fail, pending: state.pending.size, events: state.events } }
function release(state, filename) { if (filename) state.held.delete(filename); else state.held.clear(); for (const send of [...state.pending]) if (!state.held.has(send.filename)) send() }
const types = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1')
    const control = /^\/__gradient\/hdr\/([a-zA-Z0-9-]+)\/(hold|release|fail|close|state)$/.exec(url.pathname)
    if (control) {
      const [, id, action] = control
      if ((action === 'state' ? request.method !== 'GET' : request.method !== 'POST')) { response.writeHead(405); response.end(); return }
      const state = session(id)
      const filename = url.searchParams.get('filename')
      if (filename && !assets.has(filename)) { response.writeHead(400); response.end('Unknown HDR filename'); return }
      if (action === 'hold') for (const name of filename ? [filename] : assets.keys()) state.held.add(name)
      if (action === 'fail') state.fail = url.searchParams.get('value') !== 'false'
      if (action === 'release' || action === 'close') release(state, action === 'close' ? undefined : filename)
      event(state, action, filename)
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); response.end(JSON.stringify(facts(state)))
      if (action === 'close') sessions.delete(id)
      return
    }
    const gated = /^\/__gradient\/assets\/([a-zA-Z0-9-]+)\/\d+\/(city|dawn|lobby)\.hdr$/.exec(url.pathname)
    const initial = url.pathname.startsWith(config.envBasePath) ? url.pathname.slice(config.envBasePath.length) : null
    if (gated || assets.has(initial)) {
      const filename = gated ? gated[2] + '.hdr' : initial, state = gated ? session(gated[1]) : null
      if (state) event(state, 'request', filename)
      const send = () => {
        state?.pending.delete(send)
        if (response.destroyed) return
        const fail = state?.fail
        if (state) event(state, fail ? '404' : 'released', filename, fail ? 404 : 200)
        response.writeHead(fail ? 404 : 200, { 'content-type': fail ? 'text/plain' : 'application/octet-stream', 'cache-control': 'no-store' })
        response.end(fail ? 'Requested actual HDR HTTP failure' : assets.get(filename))
      }
      send.filename = filename
      if (state?.held.has(filename)) { state.pending.add(send); event(state, 'held', filename); response.once('close', () => { state.pending.delete(send); event(state, 'close', filename) }) } else send()
      return
    }
    if (url.pathname === '/') {
      const rendered = await render(url.search)
      // Serialize the same feature runtime model used by the actual SSR render.
      if (!rendered.state.model.gradientFeature) throw new Error('Gradient SSR runtime model missing')
      const state = JSON.stringify(rendered.state).replaceAll('<', String.fromCharCode(92) + 'u003c')
      const html = template.replace('<!--app-head-->', () => rendered.head).replace('<!--app-html-->', () => rendered.body).replace('data-ssr="false"', 'data-ssr="true"').replace('<script id="fixture-state" type="application/json">null</script>', () => '<script id="fixture-state" type="application/json">' + state + '</script>')
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); response.end(html); return
    }
    const file = resolve(root, '.' + decodeURIComponent(url.pathname))
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) { response.writeHead(404); response.end('Not found'); return }
    response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }); response.end(await readFile(file))
  } catch (error) { console.error(error); response.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'content-type': 'text/plain' }); response.end(error.stack ?? String(error)) }
})
server.listen(Number(args[1]), '127.0.0.1', () => console.log('Packed Gradient SSR listening on 127.0.0.1:' + args[1]))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { for (const state of sessions.values()) release(state); server.close(error => { if (error) { console.error(error); process.exitCode = 1 } }) })
`
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  console.log(json(await prepareGradientConsumer(process.argv.slice(2))))

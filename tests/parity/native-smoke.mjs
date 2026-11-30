// Preparation only: this generator writes an independent packed consumer.
// The parent owns installation, build, SSR server, browser and qualification.
import { createHash } from 'node:crypto'
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  realpath,
  stat,
  writeFile,
} from 'node:fs/promises'
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { createRetirementFixtureFiles } from './native-retirement-fixtures.mjs'

const usage =
  'node tests/parity/native-smoke.mjs --out EMPTY_OUTSIDE_REPO --core CORE.tgz --engine ENGINE.tgz --native NATIVE.tgz --env-base-path /hdr/ --hdr-dir ACTUAL_HDR_DIR'
const keys = [
  '--out',
  '--core',
  '--engine',
  '--native',
  '--env-base-path',
  '--hdr-dir',
]
const args = new Map()
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i],
    value = process.argv[i + 1]
  if (!keys.includes(key) || !value || value.startsWith('--') || args.has(key))
    throw new Error(usage)
  args.set(key, value)
}
for (const key of keys)
  if (!args.has(key)) throw new Error('Missing ' + key + '\n' + usage)
async function futureRealpath(path) {
  try {
    return await realpath(path)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return join(await futureRealpath(dirname(path)), basename(path))
  }
}
const workspace = await realpath(
  resolve(dirname(fileURLToPath(import.meta.url)), '../..')
)
const output = await futureRealpath(resolve(args.get('--out')))
const relation = relative(workspace, output)
if (!relation || (!relation.startsWith('../') && !isAbsolute(relation)))
  throw new Error('Output must be outside the repository')
const envBasePath = args.get('--env-base-path').replace(/\/+$/, '') + '/'
if (
  !envBasePath.startsWith('/') ||
  envBasePath.startsWith('//') ||
  /[\\?#%]/.test(envBasePath) ||
  envBasePath.split('/').some((part) => part === '..' || part === '.')
)
  throw new Error(
    '--hdr-dir requires a root-relative asset path without traversal, query, encoding or fragment'
  )
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
function packedManifest(bytes, input) {
  const tar = gunzipSync(bytes, { maxOutputLength: 128 * 1024 * 1024 })
  let manifest
  for (let offset = 0; offset + 512 <= tar.length; ) {
    const header = tar.subarray(offset, offset + 512)
    if (header.every((byte) => byte === 0)) break
    const text = (start, end) =>
      header.subarray(start, end).toString('utf8').replace(/\0.*$/s, '')
    const size = parseInt(text(124, 136).trim(), 8)
    const checksum = header.reduce(
      (sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte),
      0
    )
    if (
      !Number.isSafeInteger(size) ||
      size < 0 ||
      checksum !== parseInt(text(148, 156).trim(), 8) ||
      offset + 512 + size > tar.length
    )
      throw new Error('Invalid npm tar header: ' + input)
    const name = (text(345, 500) ? text(345, 500) + '/' : '') + text(0, 100)
    if (name === 'package/package.json') {
      if (manifest || ![0, 48].includes(header[156]))
        throw new Error('Ambiguous npm manifest: ' + input)
      manifest = JSON.parse(
        tar.subarray(offset + 512, offset + 512 + size).toString('utf8')
      )
    }
    offset += 512 + Math.ceil(size / 512) * 512
  }
  if (!manifest || typeof manifest.version !== 'string')
    throw new Error('Missing npm manifest: ' + input)
  return manifest
}
const names = {
  core: '@shadergradient/core',
  engine: '@shadergradient/three',
  native: '@shadergradient/svelte',
}
const artifacts = {}
for (const [key, name] of Object.entries(names)) {
  const input = await realpath(resolve(args.get('--' + key)))
  if (!(await stat(input)).isFile())
    throw new Error('Not a tarball file: ' + input)
  const bytes = await readFile(input),
    manifest = packedManifest(bytes, input),
    sha256 = hash(bytes)
  if (manifest.name !== name || !manifest.exports?.['.'])
    throw new Error('Expected public package ' + name + ': ' + input)
  artifacts[key] = {
    input,
    name,
    version: manifest.version,
    sha256,
    filename: 'packed-' + key + '-' + sha256 + '.tgz',
  }
}
const hdrDir = await realpath(resolve(args.get('--hdr-dir')))
const hdrAssets = []
for (const name of ['city', 'dawn', 'lobby']) {
  const input = await realpath(join(hdrDir, name + '.hdr')),
    bytes = await readFile(input)
  if (!/^#\?(?:RADIANCE|RGBE)/.test(bytes.subarray(0, 32).toString('ascii')))
    throw new Error('Expected real Radiance HDR bytes: ' + input)
  hdrAssets.push({
    input,
    served: envBasePath + name + '.hdr',
    filename: name + '.hdr',
    sha256: hash(bytes),
    bytes: bytes.length,
  })
}
await mkdir(output, { recursive: true })
if ((await readdir(output)).length)
  throw new Error(
    'Output must be empty; this generator never overwrites a consumer'
  )
for (const artifact of Object.values(artifacts))
  await copyFile(artifact.input, join(output, artifact.filename))
await mkdir(join(output, 'public', envBasePath.slice(1)), { recursive: true })
for (const asset of hdrAssets)
  await copyFile(
    asset.input,
    join(output, 'public', envBasePath.slice(1), asset.filename)
  )
const dependencies = {
  svelte: '5.57.3',
  '@threlte/core': '8.6.1',
  three: '0.186.1',
  'camera-controls': '2.9.0',
}
for (const [key, name] of Object.entries(names))
  dependencies[name] = 'file:./' + artifacts[key].filename
const retirementFiles = createRetirementFixtureFiles('svelte')
const retirementPages = Object.keys(retirementFiles).filter((name) =>
  name.endsWith('.html')
)
const config = {
  fixtureRevision: 13,
  generatorSha256: hash(await readFile(fileURLToPath(import.meta.url))),
  retirementFixtures: {
    generatorSha256: hash(
      await readFile(
        new URL('./native-retirement-fixtures.mjs', import.meta.url)
      )
    ),
    files: Object.entries(retirementFiles).map(([name, content]) => ({
      name,
      sha256: hash(content),
      bytes: Buffer.byteLength(content),
    })),
    pages: retirementPages.map((name) => '/' + name),
    modes: ['init-cancel', 'overlap', 'overlap-active', 'cleanup-reject'],
    api: 'window.__ownedSourceRetirementProbe',
    extraAPI: 'window.__ownedCanvasCancellation',
    operations: [
      'snapshot',
      'switchToB',
      'remove',
      'releaseInit',
      'releaseDispose',
      'cleanup',
    ],
    ownership:
      'Isolated actual-native probe pages only. Cleanup releases gates, unmounts, awaits genuine native retirement and conditionally restores exact owned descriptors. No hardware claim.',
  },
  artifacts,
  dependencies,
  hdrAssets,
  envBasePath,
}
const json = (value) => JSON.stringify(value, null, 2) + '\n'
const files = {
  ...retirementFiles,
  'package.json': json({
    name: 'shadergradient-public-native-qualification',
    private: true,
    type: 'module',
    packageManager: 'bun@1.4.4',
    scripts: {
      dev: 'vite',
      build: 'vite build && vite build --ssr ssr-entry.js --outDir dist-server',
      serve: 'node server.mjs',
    },
    dependencies,
    devDependencies: { vite: '8.2.1', '@sveltejs/vite-plugin-svelte': '7.3.0' },
    overrides: dependencies,
  }),
  'fixture-config.json': json(config),
  'vite.config.mjs':
    "import { defineConfig } from 'vite'\nimport { svelte } from '@sveltejs/vite-plugin-svelte'\nexport default defineConfig(({ isSsrBuild }) => ({ appType: 'mpa', cacheDir: '.cache/vite', build: isSsrBuild ? {} : { rolldownOptions: { input: " +
    JSON.stringify(['index.html', ...retirementPages]) +
    " } }, plugins: [svelte()], resolve: { dedupe: ['three', 'svelte', 'camera-controls'] }, ssr: { noExternal: ['@shadergradient/core', '@shadergradient/three', '@shadergradient/svelte', '@threlte/core'] }, server: { host: '127.0.0.1', strictPort: true } }))\n",
  'index.html':
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Public native ShaderGradient qualification</title><!--app-head--><style>body{margin:0;background:#18202b;color:#fff;font:14px system-ui}header,nav{padding:12px}button,input,select{font:inherit;margin:3px}label{display:inline-flex;align-items:center;gap:4px}input{width:100px}.stage{position:relative;max-width:100%}canvas{display:block}.fallback{position:absolute;inset:0;background:#27344a}pre{white-space:pre-wrap}</style></head><body><div id="app" data-ssr="false"><!--app-html--></div><script id="fixture-state" type="application/json">null</script><script type="module" src="/entry-client.js"></script></body></html>\n',
  'model.js': modelSource(),
  'runtime.js':
    "import { presets, resolveGradientSettings, resolveExternalSettings } from '@shadergradient/core'\nimport { config, canvasDefaults } from './model.js'\nexport const createRuntime = " +
    createRuntime.toString() +
    '\n',
  'native.js':
    "export * from 'three/webgpu'\nexport { WebGLRenderer, MeshBasicMaterial, EventDispatcher } from 'three'\nexport { OrbitControls } from 'three/addons/controls/OrbitControls.js'\nexport { HDRLoader } from 'three/addons/loaders/HDRLoader.js'\nexport { default as CameraControls } from 'camera-controls'\n",
  'App.svelte': appSource(),
  'Scene.svelte': sceneSource(),
  'Host.svelte': hostSource(),
  'HostContext.svelte': hostContextSource(),
  'source-runtime.js':
    "import { createGradientSource as nativeFactory } from '@shadergradient/svelte'\nimport { createGradientSource as coreFactory } from '@shadergradient/core'\nexport const createSourceRuntime = " +
    createSourceRuntime.toString() +
    '\n',
  'SourceApp.svelte': sourceAppSource(),
  'SourceScene.svelte': sourceSceneSource(),
  'SourceProducer.svelte': sourceProducerSource(),
  'ProtocolProbe.svelte': protocolProbeSource(),
  'entry-client.js': clientSource(),
  'ssr-entry.js': ssrSource(),
  'server.mjs': serverSource(),
  'preparation.json': json({
    kind: 'preparation-only',
    ...config,
    consumer: output,
    executed: [],
    commands: [
      'bun install --linker isolated',
      'bun run build',
      'node server.mjs --port PORT',
    ],
    peerQualification:
      'Before accepting install, parent must run the shared installed-peer gate over the actual isolated graph, validating required peers and optional-present peers against actual resolved provider versions/ranges. Bun install success alone is not strict-peer proof.',
    routes: [
      '/',
      '/?host=foreign-classic',
      '/?host=foreign-common',
      '/?host=foreign-common&backend=webgl2',
      '/?mode=source',
      '/__source_ssr_isolation',
      ...retirementPages.map((name) => '/' + name),
    ],
    api: 'window.__nativeGradient',
    operations: [
      'snapshot()',
      'setGradient(patch)',
      'preset(name)',
      'variant(shader,type)',
      'setCanvas(patch)',
      'mount()',
      'unmount()',
      'capture(label,timeoutMs)',
      'image(label)',
      'difference(a,b,region)',
      'invalidate()',
      'holdHDR()',
      'releaseHDR()',
      'holdDisposal()',
      'releaseDisposal()',
      'setCallbacks({listenerTag})',
      'failHDR()',
      'hostFacts()',
      'hostAction(action,...args)',
      'teardown()',
    ],
    ownership:
      'Independent node_modules and cache; parent owns processes/output. Only fixture host close retires borrowed renderers; SDK removal leaves the host context alive. teardown awaits observed renderer disposal and restores only unchanged instrumentation descriptors in finally.',
    observations:
      'Feature routes observe actual initialized native backends, public mesh/uniform facts, native GL draws/GPU submits and synchronous default-target render returns. The separate source route observes two real public handles, Source/View components and synchronous public frame loans; none of these authored surfaces asserts acceptance.',
    scenarios: {
      duplicateManaged:
        'setCanvas({host:"owned",gradientCount:2}) mounts a second real managed ShaderGradient in its own error boundary while the incumbent remains outside that boundary. Set gradientCount:1 to remove/reset the competing branch.',
      missingContext:
        'setCanvas({missingContext:true}) replaces the Canvas branch with a real standalone ShaderGradient outside all Canvas/Threlte contexts, inside its own error boundary. The negative instance mounts after hydration; SSR emits its explicit deferred fallback. No renderer is acquired by this scenario.',
      diagnostics:
        'snapshot.errors/raw.errors retain actual typed callbacks, boundary errors and console arguments. Console warnings/errors additionally carry diagnosticStack from their real forwarding call site; the original console method is still invoked unchanged.',
      heldRetirement:
        'holdDisposal forwards one actual native dispose call and gates only its genuine Promise completion. setCanvas creation-prop edits keep the owned Canvas component alive; setCallbacks({listenerTag}) replaces its actual callback props. Native rejection and teardown release every gate before awaiting cleanup.',
    },
    sourceAPI: {
      schemaVersion: 1,
      global: 'window.__nativeSource',
      imports: ['@shadergradient/svelte', '@shadergradient/core'],
      propIsolation:
        'Per-handle SourceProducer components retain untouched runtime entries. Gradient and Canvas options cross identity-equal derived barriers before reaching SDK getters; Canvas callbacks are likewise individually identity-cached. Broad parent revisions recheck actual inputs without replacing them. Actual gradient/canvas-option/callback replacement remains live, while width/height/density remain separate public inputs. Strict native isolation is independently qualified.',
      operations: [
        'snapshot()',
        'setProducer(name,patch)',
        'setView(name,patch)',
        'requestFrame(name)',
        'cancelRequest(leaseId)',
        'resetCreation(name)',
        'registerReentrant(name,action)',
        'removeReentrant(id)',
        'probeConsumerThrow(name)',
        'armOutputTarget(name)',
        'probeNativeFailure("rebind",timeoutMs)',
        'disposeHandle(name)',
        'failNative(name)',
        'holdHDR(match)',
        'releaseHDR(match)',
        'failHDR(name)',
        'holdDisposal()',
        'releaseDisposal()',
        'capture(label,timeoutMs)',
        'captureSources(sourceNames,label,timeoutMs,resumeOutput=false)',
        'image(label)',
        'imagePixels(label,target,reference)',
        'difference(firstLabel,secondLabel,target)',
        'setupProtocolProbe()',
        'triggerProtocolProbe(method)',
        'cleanupProtocolProbe()',
        'teardown()',
      ],
      snapshot: {
        root: [
          'schemaVersion',
          'requested',
          'handles',
          'views',
          'native',
          'requests',
          'reentrant',
          'ssr',
          'protocolProbe',
          'cleanup',
        ],
        handles: [
          'factory',
          'label',
          'identity',
          'state',
          'demand',
          'producerMounted',
          'rendererIds',
          'publications',
          'lastFrame',
          'observed',
          'metrics',
          'reactive',
        ],
        views: [
          'source',
          'mounted',
          'visible',
          'cssWidth',
          'cssHeight',
          'bufferWidth',
          'bufferHeight',
          'copies',
          'lastGeneration',
          'lastSequence',
          'fallbackVisible',
          'pixels',
        ],
        frame: [
          'source',
          'generation',
          'sequence',
          'width',
          'height',
          'rendererId',
          'synchronous',
          'kind',
        ],
        reentrant: [
          'id',
          'source',
          'action',
          'calls',
          'generations',
          'requestLeaseIds',
          'sequences',
          'requestPendingAfterCreation',
          'laterFrameSequences',
          'demandTransitions',
          'requestFulfilledAfterSequence',
        ],
        capture: ['label', 'frames', 'producers', 'views'],
        capturedView: [
          'width',
          'height',
          'png',
          'referencePNG',
          'provenance',
          'copy',
          'difference',
          'directOracle',
          'doubleCopyOracle',
        ],
        difference: ['pixels', 'changedPixels', 'meanAbsolute', 'maximum'],
        directOracle: [
          'width',
          'height',
          'png',
          'viewPNG',
          'provenance',
          'difference',
        ],
        doubleCopyOracle: [
          'width',
          'height',
          'png',
          'provenance',
          'difference',
        ],
      },
      capture:
        'Original producer/View/legacy-reference PNGs remain diagnostic. Each View also has directOracle: a default Canvas2D context center-covers the ORIGINAL borrowed frame.canvas synchronously, compared against direct live View pixel readback without an extra full View copy. doubleCopyOracle reconstructs the producer full-copy ImageData before rescaling for diagnostic comparison. All provenance includes actual source/generation/sequence/renderer dimensions. imagePixels reference selectors: false=legacy View, true=legacy reference, direct=direct reference, direct-view=direct live View, double-copy=producer-ImageData reference. captureSources requires one visible View per selected handle and requests only the explicit unique A/B subset; capture retains all-visible behavior. No canvas/frame is retained.',
      protocolProbe:
        'Separate protocol-only public native factory handle and plain Core handle, never bound to Source/Canvas or published. setupProtocolProbe creates fresh real producer/visible-view leases and mounts a keyed rune-only demand display. triggerProtocolProbe(release|setVisible) catches only the original deliberate onDemandChange error and returns actual direct demand/native observations without refreshing, rune writes or cleanup. Read the DOM independently before cleanupProtocolProbe retires both handles.',
      limits: {
        pendingCaptures: 8,
        retainedCaptures: 16,
        megapixelsPerRaster: 16,
        timeoutMs: 120000,
      },
      ownership:
        'One native observer installation shared across both distinct same-label handles. Source owns its producer/Canvas; View owns observers/copy leases; fixture caller owns A/B, isolated protocol-probe handles, controls and capture subscriptions. teardown releases every HDR/disposal gate first, cancels owned requests/listeners, unmounts components, disposes caller handles, awaits genuine Canvas and in-flight HDR retirement, then restores unchanged owned descriptors.',
      resourceRetirement:
        'Raw dispose totals remain intact. Public r186 RenderTarget.setSize/dispose call-through observes changed dimensions, resize versus final dispatch, dependency parent and live/tearing-down/terminal phase; at most 32 evidence rows per resource, with explicit overflow. Final target retirement is counted independently of resizing. Native render/draw/submit/loop/size calls after actual renderer disposal and observed-target sizing/binding after retirement are counted until observer restoration. Instrumentation is fixture-local and makes no SDK performance claim.',
    },
    limitations: [
      'No execution or acceptance is performed by this generator.',
      'Public native SDK has no exported lifecycle/environment subscription hook; HDR observations are actual loader callbacks, scene.environment identities and typed onError, not invented SDK state.',
      'Grain screen quads may complete through a different actual scene than the gradient scene; both render and output targets must be default before and after the successful native render.',
      'Common renderer housekeeping RAF may remain live while paused. Capture explicitly invalidates and must not be used to measure idle.',
      'Controls are observed by forwarding public camera-controls methods; host controls are actual OrbitControls. Input automation and causal raster assertions belong to the parent.',
      'Automatic fallback needs a real null-adapter browser; backend=webgl2 is only a forced-common-GL cell.',
      'Captures: at most 8 pending, 32 retained images, each at most 16 megapixels. No offscreen readback, cached-canvas fallback, fake HDR success or automatic pass verdict.',
    ],
  }),
}
files['preparation.json'] = json({
  ...JSON.parse(files['preparation.json']),
  generatedFiles: Object.entries(files)
    .filter(([name]) => name !== 'preparation.json')
    .map(([name, content]) => ({
      name,
      sha256: hash(content),
      bytes: Buffer.byteLength(content),
    })),
  preparationReceipt: 'preparation.json (self digest intentionally excluded)',
})
for (const [name, content] of Object.entries(files))
  await writeFile(join(output, name), content, { flag: 'wx' })
console.log(
  json({ prepared: output, artifacts, hdrAssets, dependencies, executed: [] })
)

function modelSource() {
  return String.raw`import { presets, resolveGradientSettings, resolveExternalSettings } from '@shadergradient/core'
import config from './fixture-config.json'
export { config }
export const canvasDefaults = { host: 'owned', backend: 'auto', width: 480, height: 320, pixelDensity: 1, fov: 45, active: true, lazyLoad: false, respectReducedMotion: true, preserveDrawingBuffer: false, powerPreference: 'default', envBasePath: config.envBasePath, canvasPresent: true, gradientPresent: true, gradientCount: 1, missingContext: false, epoch: 0 }
export function initialModel(search) {
  const query = new URLSearchParams(search)
  const name = query.get('preset')
  if (name && !Object.hasOwn(presets, name)) throw new Error('Unknown public preset: ' + name)
  const gradient = resolveGradientSettings({ ...(name ? presets[name].props : {}), control: 'query', urlString: search })
  const canvas = { ...canvasDefaults }
  for (const key of Object.keys(canvas)) {
    if (!query.has(key)) continue
    const value = query.get(key)
    if (typeof canvas[key] === 'boolean') { if (!['true', 'false'].includes(value)) throw new Error('Expected boolean ' + key); canvas[key] = value === 'true' }
    else if (typeof canvas[key] === 'number') { const number = Number(value); if (!Number.isFinite(number) || number < 0) throw new Error('Expected nonnegative ' + key); canvas[key] = number }
    else canvas[key] = value
  }
  if (!['owned', 'foreign-classic', 'foreign-common'].includes(canvas.host) || !['auto', 'webgl2'].includes(canvas.backend)) throw new Error('Unknown native host/backend')
  if (![1, 2].includes(canvas.gradientCount)) throw new Error('gradientCount must be 1 or 2')
  return { gradient, canvas, preset: name ?? 'halo', mode: query.get('mode') === 'source' ? 'source' : 'features' }
}
export function gradientProps(gradient, external) { return external ? { ...resolveExternalSettings(gradient), mode: 'external' } : { ...gradient, mode: 'managed' } }
`
}

function createRuntime(initial) {
  const model = {
    gradient: { ...initial.gradient },
    canvas: { ...initial.canvas },
    preset: initial.preset,
  }
  const adapter = { render: undefined, unmount: undefined }
  const errors = [],
    states = [],
    cameraUpdates = [],
    events = [],
    renderers = [],
    hosts = [],
    resources = [],
    loads = [],
    controls = []
  const images = new Map(),
    pending = new Set(),
    holds = new Map(),
    restores = [],
    listeners = [],
    retirements = new Set()
  const disposalGates = new Map(),
    disposalRecords = []
  const callbackEvents = [],
    callbackListeners = []
  let disposalHeld = false,
    nextDisposalId = 0
  let sourceInitGate
  const targetCalls = []
  let lifecyclePhase = 'live'
  const ids = new WeakMap(),
    resourceMap = new WeakMap(),
    rendererMap = new WeakMap(),
    controlMap = new WeakMap()
  const scenes = new Map()
  const scheduling = {
    installed: false,
    requested: 0,
    callbacks: 0,
    canceled: 0,
  }
  const rafPending = new Map(),
    rafOrigins = new Map()
  let nextId = 0,
    current,
    native,
    installed = false,
    held = false,
    hdrMatch = '',
    stopped = false,
    teardownPromise,
    sequence = 0
  const metrics = {
    renderCalls: 0,
    renderReturns: 0,
    defaultReturns: 0,
    gpuSubmits: 0,
    glDraws: 0,
    captures: 0,
  }
  const id = (value) =>
    value && (typeof value === 'object' || typeof value === 'function')
      ? ids.has(value)
        ? ids.get(value)
        : (ids.set(value, ++nextId), nextId)
      : null
  const time = () =>
    typeof performance === 'undefined' ? 0 : performance.now()
  const event = (type, detail = {}) => {
    if (events.length === 1024) events.shift()
    events.push({ type, ...detail, at: time() })
  }
  function errorJSON(error, seen = new WeakSet()) {
    if (error == null || typeof error !== 'object')
      return { message: String(error) }
    if (seen.has(error))
      return { message: '[Circular cause; retained in raw.errors]' }
    seen.add(error)
    if (Array.isArray(error))
      return {
        name: 'ConsoleArguments',
        arguments: error.map((value) => errorJSON(value, seen)),
      }
    return {
      name: error.name,
      code: error.code,
      message: error.message,
      stack: error.stack,
      cause: error.cause == null ? undefined : errorJSON(error.cause, seen),
    }
  }
  function report(error, origin = 'public native callback', diagnosticStack) {
    errors.push({ error, origin, diagnosticStack, at: time() })
  }
  function refresh() {
    adapter.render?.()
  }
  function makeCallbacks(listenerTag) {
    const receivedStates = [],
      receivedErrors = []
    function recordCallback(row) {
      if (callbackEvents.length === 1024) callbackEvents.shift()
      callbackEvents.push({ listenerTag, ...row, at: time() })
    }
    const onRendererState = (state) => {
      states.push(state)
      receivedStates.push(state)
      recordCallback({
        kind: 'state',
        listenerId: id(onRendererState),
        stateId: id(state),
        errorId: id(state.error),
        state,
      })
      refresh()
    }
    const onError = (error) => {
      receivedErrors.push(error)
      recordCallback({
        kind: 'error',
        listenerId: id(onError),
        stateId: null,
        errorId: id(error),
        error,
      })
      releaseDisposal()
      report(error, 'Canvas onError')
    }
    const value = { listenerTag, onRendererState, onError }
    callbackListeners.push({
      ...value,
      states: receivedStates,
      errors: receivedErrors,
    })
    return value
  }
  let callbacks = makeCallbacks('default')
  function setCallbacks(patch) {
    assertLive()
    if (
      !patch ||
      typeof patch.listenerTag !== 'string' ||
      !patch.listenerTag ||
      Object.keys(patch).some((key) => key !== 'listenerTag')
    )
      throw new Error('setCallbacks requires only a nonempty listenerTag')
    callbacks = makeCallbacks(patch.listenerTag)
    refresh()
    return snapshot()
  }
  function holdDisposal() {
    assertLive()
    disposalHeld = true
  }
  function releaseDisposal() {
    disposalHeld = false
    for (const [release, row] of disposalGates) {
      row.gate = 'released'
      row.gateReleasedAt = time()
      release()
    }
    disposalGates.clear()
  }
  function holdSourceInitialization() {
    assertLive()
    if (sourceInitGate) throw new Error('Source init gate is already armed')
    let release
    const completion = new Promise((resolve) => {
      release = resolve
    })
    sourceInitGate = { completion, release, record: undefined }
  }
  function releaseSourceInitialization() {
    const gate = sourceInitGate
    sourceInitGate = undefined
    gate?.release()
  }
  function patch(target, key, make) {
    if (typeof target?.[key] !== 'function')
      throw new Error('Missing real native API: ' + key)
    const descriptor = Object.getOwnPropertyDescriptor(target, key),
      original = target[key],
      forwarded = make(original)
    Object.defineProperty(target, key, {
      configurable: true,
      writable: true,
      enumerable: descriptor?.enumerable ?? false,
      value: forwarded,
    })
    restores.push(() => {
      if (target[key] !== forwarded) {
        event('native-observer-superseded', { key })
        return
      }
      if (descriptor) Object.defineProperty(target, key, descriptor)
      else delete target[key]
    })
  }
  function listen(target, type, callback) {
    target.addEventListener(type, callback)
    listeners.push(() => target.removeEventListener(type, callback))
  }
  function resource(object, owner = 'observed native') {
    if (!object || typeof object !== 'object') return undefined
    let record = resourceMap.get(object)
    if (!record) {
      record = {
        object,
        id: id(object),
        type: object.type ?? object.constructor?.name,
        disposable: typeof object.dispose === 'function',
        owner,
        disposals: 0,
        resizeDisposals: 0,
        retirementDisposals: 0,
        unattributedDisposals: 0,
        setSizeCalls: 0,
        afterRetirementUseCalls: 0,
        afterRetirementSizeCalls: 0,
        resizeFailures: 0,
        evidenceDropped: 0,
        lifecycle: [],
        get isRenderTarget() {
          return object.isRenderTarget === true
        },
        get isTexture() {
          return object.isTexture === true
        },
        get width() {
          return object.width ?? object.image?.width
        },
        get height() {
          return object.height ?? object.image?.height
        },
      }
      resourceMap.set(object, record)
      resources.push(record)
    }
    return record
  }
  function resourceEvidence(record, row) {
    // Fixture diagnostics only: bounded per-resource evidence, never SDK cost.
    if (record.lifecycle.length < 32) record.lifecycle.push(row)
    else record.evidenceDropped++
  }
  function nativeWork(record, kind) {
    if (record.nativeTerminal) record.afterTerminalWork[kind]++
  }
  function actualBackend(renderer) {
    if (renderer?.isWebGLRenderer)
      return renderer.getContext() instanceof WebGL2RenderingContext
        ? 'webgl2'
        : undefined
    if (!renderer?.initialized) return undefined
    if (renderer.backend?.isWebGPUBackend === true) return 'webgpu'
    if (renderer.backend?.isWebGLBackend === true) return 'webgl2'
  }
  function rendererRecord(renderer) {
    let record = rendererMap.get(renderer)
    if (!record) {
      record = {
        renderer,
        id: id(renderer),
        initCalls: 0,
        initResolved: 0,
        disposeCalls: 0,
        disposeSettled: 0,
        disposalPromises: [],
        nativeTerminal: false,
        afterTerminalWork: {
          render: 0,
          draw: 0,
          submit: 0,
          animationLoop: 0,
          setSize: 0,
        },
        renderCalls: 0,
        renderReturns: 0,
        defaultReturns: 0,
        gpuSubmits: 0,
        glDraws: 0,
        loops: [],
        nativeInstalled: false,
        depth: 0,
        lastFrame: null,
      }
      rendererMap.set(renderer, record)
      renderers.push(record)
    }
    return record
  }
  function installNative(renderer) {
    const record = rendererRecord(renderer)
    if (record.nativeInstalled) return
    const backend = actualBackend(renderer)
    if (!backend) return
    record.nativeInstalled = true
    record.backend = backend
    if (backend === 'webgpu') {
      const device = renderer.backend.device
      if (!device?.queue)
        throw new Error('Initialized backend has no real GPUDevice queue')
      record.device = device
      patch(
        device.queue,
        'submit',
        (original) =>
          function (...args) {
            const value = Reflect.apply(original, this, args)
            record.gpuSubmits++
            nativeWork(record, 'submit')
            metrics.gpuSubmits++
            return value
          }
      )
      listen(device, 'uncapturederror', (event) =>
        report(event.error, 'native GPU uncapturederror')
      )
      void device.lost.then(
        (info) =>
          event('native-device-lost', {
            renderer: record.id,
            reason: info.reason,
            message: info.message,
          }),
        (error) => report(error, 'GPUDevice.lost')
      )
    } else {
      const gl = renderer.isWebGLRenderer
        ? renderer.getContext()
        : renderer.backend.gl
      if (!(gl instanceof WebGL2RenderingContext))
        throw new Error('Actual GL backend is not WebGL2')
      record.gl = gl
      for (const key of [
        'drawArrays',
        'drawElements',
        'drawArraysInstanced',
        'drawElementsInstanced',
      ])
        patch(
          gl,
          key,
          (original) =>
            function (...args) {
              const value = Reflect.apply(original, this, args)
              record.glDraws++
              nativeWork(record, 'draw')
              metrics.glDraws++
              return value
            }
        )
      listen(renderer.domElement, 'webglcontextlost', (value) =>
        event('native-context-lost', {
          renderer: record.id,
          defaultPrevented: value.defaultPrevented,
        })
      )
      listen(renderer.domElement, 'webglcontextrestored', () =>
        event('native-context-restored', { renderer: record.id })
      )
    }
  }
  function isDefault(renderer) {
    return (
      renderer.getRenderTarget() == null &&
      (renderer.getOutputRenderTarget?.() ?? null) == null
    )
  }
  function settleCapture(request, error, value) {
    clearTimeout(request.timer)
    pending.delete(request)
    if (error) request.reject(error)
    else request.resolve(value)
  }
  function complete(renderer, scene, camera, record) {
    metrics.defaultReturns++
    record.defaultReturns++
    record.lastFrame ??= {}
    const frame = record.lastFrame
    frame.sequence = ++sequence
    frame.scene = id(scene)
    frame.camera = id(camera)
    frame.width = renderer.domElement.width
    frame.height = renderer.domElement.height
    frame.nativeDraws = record.glDraws
    frame.nativeSubmits = record.gpuSubmits
    if (current?.renderer !== renderer || !pending.size) return
    // All copies, pixel reads and encoding occur synchronously in the real
    // successful default-target renderer.render return, never on a timer/RAF.
    for (const request of [...pending]) {
      if (request.renderer !== renderer) continue
      try {
        const canvas = renderer.domElement,
          width = canvas.width,
          height = canvas.height
        if (!width || !height || width * height > 16 * 1024 * 1024)
          throw new Error('Capture raster outside 1..16 megapixel budget')
        const copy = document.createElement('canvas')
        copy.width = width
        copy.height = height
        const context = copy.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('Real 2D readback context unavailable')
        context.drawImage(canvas, 0, 0)
        const data = context.getImageData(0, 0, width, height).data
        const result = {
          label: request.label,
          width,
          height,
          data,
          png: copy.toDataURL('image/png'),
          frame: { ...record.lastFrame },
          observed: observe(),
        }
        images.delete(request.label)
        images.set(request.label, result)
        while (images.size > 32) images.delete(images.keys().next().value)
        metrics.captures++
        settleCapture(request, null, {
          label: result.label,
          width,
          height,
          frame: result.frame,
          observed: result.observed,
          png: result.png,
        })
      } catch (error) {
        report(error, 'synchronous final-raster readback')
        settleCapture(request, error)
      }
    }
  }
  function instrumentRenderer(target, common) {
    if (common)
      patch(
        target,
        'init',
        (original) =>
          function (...args) {
            const record = rendererRecord(this)
            record.initCalls++
            const result = Reflect.apply(original, this, args)
            void Promise.resolve(result)
              .then(
                () => {
                  record.initResolved++
                  installNative(this)
                },
                (error) => report(error, 'native renderer.init')
              )
              .catch((error) => report(error, 'native backend instrumentation'))
            const gate = sourceInitGate
            if (gate && (!gate.record || gate.record === record)) {
              gate.record = record
              // Run real initialization immediately; gate only its successful
              // completion to the Source owner, never an initialization error.
              return Promise.resolve(result).then(async (value) => {
                await gate.completion
                return value
              })
            }
            return result
          }
      )
    patch(
      target,
      'dispose',
      (original) =>
        function (...args) {
          const record = rendererRecord(this)
          record.disposeCalls++
          const row = {
            id: ++nextDisposalId,
            rendererId: record.id,
            nativeCalled: true,
            nativeCalledAt: time(),
            nativePromise: false,
            nativeStatus: 'pending',
            nativeSettledAt: null,
            gate: 'open',
            gateReleasedAt: null,
            forwardedStatus: 'pending',
          }
          disposalRecords.push(row)
          let result
          try {
            // Invoke native disposal exactly once before observing or gating
            // completion. No synthetic disposal/device/renderer is substituted.
            result = Reflect.apply(original, this, args)
          } catch (error) {
            row.nativeStatus = 'threw'
            row.nativeSettledAt = time()
            row.forwardedStatus = 'rejected'
            row.error = error
            releaseDisposal()
            report(error, 'native renderer.dispose throw')
            throw error
          }
          row.nativePromise =
            result != null && typeof result.then === 'function'
          row.nativeResult = result
          if (!row.nativePromise) {
            row.nativeStatus = 'returned'
            row.nativeSettledAt = time()
            row.forwardedStatus = 'returned'
            record.nativeTerminal = true
            row.resultValue = result
            record.disposeSettled++
            return result
          }
          let release, gate
          if (disposalHeld) {
            row.gate = 'held'
            gate = new Promise((resolve) => {
              release = resolve
            })
            disposalGates.set(release, row)
          }
          const completion = Promise.resolve(result).then(
            async (value) => {
              row.nativeStatus = 'fulfilled'
              row.nativeSettledAt = time()
              record.nativeTerminal = true
              row.resultValue = value
              if (gate) await gate
              row.forwardedStatus = 'fulfilled'
              record.disposeSettled++
              return value
            },
            (error) => {
              row.nativeStatus = 'rejected'
              row.nativeSettledAt = time()
              row.forwardedStatus = 'rejected'
              row.error = error
              releaseDisposal()
              report(error, 'native renderer.dispose')
              throw error
            }
          )
          row.forwardedResult = completion
          record.disposalPromises.push(completion)
          void completion.catch(() => {})
          // Preserve the original Promise identity in ordinary observation mode.
          return gate ? completion : result
        }
    )
    patch(
      target,
      'setAnimationLoop',
      (original) =>
        function (callback, ...args) {
          if (callback != null)
            nativeWork(rendererRecord(this), 'animationLoop')
          rendererRecord(this).loops.push({
            callback: id(callback),
            active: callback != null,
            at: time(),
          })
          return Reflect.apply(original, this, [callback, ...args])
        }
    )
    patch(
      target,
      'render',
      (original) =>
        function (scene, camera, ...args) {
          const record = rendererRecord(this)
          nativeWork(record, 'render')
          installNative(this)
          record.renderCalls++
          metrics.renderCalls++
          const attached = scenes.get(this)
          if (attached?.scene === scene) attached.objects.align(camera)
          const startedDefault = isDefault(this)
          record.depth++
          try {
            const result = Reflect.apply(original, this, [
              scene,
              camera,
              ...args,
            ])
            record.renderReturns++
            metrics.renderReturns++
            if (
              record.depth === 1 &&
              startedDefault &&
              isDefault(this) &&
              !(result && typeof result.then === 'function')
            )
              complete(this, scene, camera, record)
            return result
          } finally {
            record.depth--
          }
        }
    )
    patch(
      target,
      'setSize',
      (original) =>
        function (...args) {
          nativeWork(rendererRecord(this), 'setSize')
          return Reflect.apply(original, this, args)
        }
    )
    for (const key of [
      'setRenderTarget',
      ...(common ? ['setOutputRenderTarget'] : []),
    ])
      patch(
        target,
        key,
        (original) =>
          function (renderTarget, ...args) {
            if (renderTarget?.isRenderTarget) {
              const record = resourceMap.get(renderTarget)
              if (record?.retirementDisposals > 0)
                record.afterRetirementUseCalls++
            }
            return Reflect.apply(original, this, [renderTarget, ...args])
          }
      )
  }
  function install(api) {
    if (installed) throw new Error('Native observer already installed')
    installed = true
    native = api
    if (native.REVISION !== '186')
      throw new Error('Expected actual Three revision 186')
    listen(window, 'error', (value) =>
      report(value.error ?? value.message, 'window.error')
    )
    listen(window, 'unhandledrejection', (value) =>
      report(value.reason, 'unhandledrejection')
    )
    for (const key of ['warn', 'error'])
      patch(
        console,
        key,
        (original) =>
          function (...args) {
            report(
              args,
              'console.' + key,
              new Error('console.' + key + ' forwarding call site').stack
            )
            return Reflect.apply(original, this, args)
          }
      )
    // r186 RenderTarget.setSize calls dispose only when width/height/depth
    // changes. Observe the public call chain rather than infer reasons from
    // minified names, stack text, or the timing of a pre-cleanup snapshot.
    patch(
      native.RenderTarget.prototype,
      'setSize',
      (original) =>
        function (width, height, depth = 1) {
          const record = resource(this)
          record.setSizeCalls++
          if (record.retirementDisposals > 0) record.afterRetirementSizeCalls++
          if (
            this.width === width &&
            this.height === height &&
            this.depth === depth
          )
            return Reflect.apply(original, this, [width, height, depth])
          const before = {
            width: this.width,
            height: this.height,
            depth: this.depth,
          }
          const call = {
            kind: 'setSize',
            resourceId: record.id,
            phase: lifecyclePhase,
            before,
            requested: { width, height, depth },
            disposals: 0,
            status: 'pending',
            at: time(),
            stack: new Error('Three public RenderTarget.setSize call site')
              .stack,
          }
          resourceEvidence(record, call)
          targetCalls.push(call)
          try {
            const result = Reflect.apply(original, this, [width, height, depth])
            call.status = 'returned'
            return result
          } catch (error) {
            call.status = 'threw'
            throw error
          } finally {
            targetCalls.pop()
            call.after = {
              width: this.width,
              height: this.height,
              depth: this.depth,
            }
            if (
              call.status !== 'returned' ||
              call.disposals !== 1 ||
              this.width !== width ||
              this.height !== height ||
              this.depth !== depth
            )
              record.resizeFailures++
          }
        }
    )
    patch(
      native.RenderTarget.prototype,
      'dispose',
      (original) =>
        function (...args) {
          const record = resource(this)
          const parent = targetCalls.at(-1)
          const resizing =
            parent?.kind === 'setSize' && parent.resourceId === record.id
          const call = {
            kind: 'dispose',
            resourceId: record.id,
            reason: resizing ? 'resize' : 'retirement',
            phase: lifecyclePhase,
            parentResourceId: parent?.resourceId ?? null,
            dimensions: {
              width: this.width,
              height: this.height,
              depth: this.depth,
            },
            disposals: 0,
            at: time(),
            stack: new Error('Three public RenderTarget.dispose call site')
              .stack,
          }
          resourceEvidence(record, call)
          targetCalls.push(call)
          try {
            return Reflect.apply(original, this, args)
          } finally {
            targetCalls.pop()
            if (resizing) parent.disposals += call.disposals
          }
        }
    )
    patch(
      native.EventDispatcher.prototype,
      'dispatchEvent',
      (original) =>
        function (value) {
          if (value?.type === 'dispose') {
            const record = resource(this)
            record.disposals++
            const call = targetCalls.at(-1)
            const attributed =
              record.isRenderTarget &&
              call?.kind === 'dispose' &&
              call.resourceId === record.id
            const reason = attributed ? call.reason : 'unattributed'
            if (attributed) call.disposals++
            if (reason === 'resize') record.resizeDisposals++
            else if (reason === 'retirement') record.retirementDisposals++
            else record.unattributedDisposals++
            event('native-resource-dispose', {
              id: record.id,
              resourceType: record.type,
              count: record.disposals,
              resourceId: record.id,
              isRenderTarget: record.isRenderTarget,
              isTexture: record.isTexture,
              width: record.width,
              height: record.height,
              reason,
              phase: lifecyclePhase,
              stack: new Error('Three dispose event dispatch call site').stack,
            })
          }
          return Reflect.apply(original, this, [value])
        }
    )
    // The common renderer uses prototype methods. Classic WebGLRenderer defines
    // its methods on each instance, so observe that actual host after creation.
    instrumentRenderer(native.WebGPURenderer.prototype, true)
    patch(
      window,
      'fetch',
      (original) =>
        function (input, init) {
          const url =
            typeof input === 'string' ? input : (input?.url ?? String(input))
          if (!/\.hdr(?:[?#]|$)/i.test(url))
            return Reflect.apply(original, this, [input, init])
          const row = {
            url,
            started: time(),
            held: held && url.includes(hdrMatch),
            response: null,
            completed: null,
            released: false,
            error: null,
          }
          loads.push(row)
          let release
          const gate = row.held
            ? new Promise((resolve) => {
                release = resolve
                holds.set(resolve, row)
              })
            : undefined
          // Start the genuine request now. Both success and rejection await the same
          // completion gate; neither bytes nor Response objects are substituted.
          const result = Reflect.apply(original, this, [input, init])
          return Promise.resolve(result)
            .then(
              async (response) => {
                row.response = {
                  status: response.status,
                  ok: response.ok,
                  url: response.url,
                }
                if (gate) {
                  await gate
                  row.released = true
                }
                row.completed = time()
                return response
              },
              async (error) => {
                if (gate) {
                  await gate
                  row.released = true
                }
                row.error = error
                row.completed = time()
                throw error
              }
            )
            .finally(() => {
              if (release) holds.delete(release)
            })
        }
    )
    patch(
      native.HDRLoader.prototype,
      'load',
      (original) =>
        function (url, onLoad, onProgress, onError) {
          const row = {
            url: String(url),
            started: time(),
            placeholder: null,
            texture: null,
            completed: null,
            error: null,
          }
          event('native-hdr-load', { url: String(url) })
          hdrPending.add(row)
          let result
          try {
            result = Reflect.apply(original, this, [
              url,
              (texture) => {
                row.texture = id(texture)
                row.completed = time()
                resource(texture, 'native selected HDR')
                event('native-hdr-decoded', {
                  url: String(url),
                  texture: row.texture,
                })
                try {
                  return onLoad?.(texture)
                } finally {
                  hdrPending.delete(row)
                }
              },
              onProgress,
              (error) => {
                row.error = error
                row.completed = time()
                event('native-hdr-error', { url: String(url) })
                try {
                  return onError?.(error)
                } finally {
                  hdrPending.delete(row)
                }
              },
            ])
          } catch (error) {
            hdrPending.delete(row)
            throw error
          }
          row.placeholder = id(result)
          resource(result, 'native HDR placeholder')
          hdrDecodes.push(row)
          return result
        }
    )
    for (const key of ['connect', 'update', 'dispose'])
      patch(
        native.CameraControls.prototype,
        key,
        (original) =>
          function (...args) {
            let record = controlMap.get(this)
            if (!record) {
              record = {
                control: this,
                id: id(this),
                updates: 0,
                disposals: 0,
                connects: 0,
              }
              controls.push(record)
              controlMap.set(this, record)
            }
            if (key === 'update') record.updates++
            if (key === 'dispose') record.disposals++
            if (key === 'connect') record.connects++
            return Reflect.apply(original, this, args)
          }
      )
  }
  const hdrDecodes = []
  const hdrPending = new Set()
  function attach(value) {
    if (stopped) throw new Error('Native fixture is retired')
    if (!value.sourceName) current = value
    scenes.set(value.renderer, value)
    installNative(value.renderer)
    event('native-scene-attached', {
      renderer: id(value.renderer),
      scene: id(value.scene),
    })
    refresh()
    return () => {
      if (scenes.get(value.renderer) !== value) return
      for (const request of [...pending])
        if (request.renderer === value.renderer)
          settleCapture(
            request,
            new Error('Native scene detached before capture')
          )
      event('native-scene-detached', { renderer: id(value.renderer) })
      scenes.delete(value.renderer)
      if (current === value) current = undefined
    }
  }
  function makeObjects(classic, foreign) {
    const Material = classic
      ? native.MeshBasicMaterial
      : native.MeshBasicNodeMaterial
    const backdrop = new native.Mesh(
      new native.BoxGeometry(22, 18, 0.3),
      new Material({ color: '#244a65' })
    )
    backdrop.name = 'fixture-opaque-backdrop'
    backdrop.position.set(0, 0, -8)
    const sibling = new native.Mesh(
      new native.BoxGeometry(1.2, 1.2, 1.2),
      new Material({ color: '#ebaa35' })
    )
    sibling.name = 'fixture-opaque-sibling'
    sibling.position.set(0.8, 0.1, -4)
    const stripe = new native.Mesh(
      new native.BoxGeometry(0.35, 12, 0.2),
      new Material({ color: '#d94378' })
    )
    stripe.name = 'fixture-opaque-stripe'
    stripe.position.set(-1.4, 0, -7)
    // Managed Canvas uses only its SDK-managed lighting. Foreign hosts own the
    // lights needed by their external gradients; opaque proof objects are unlit.
    const ambient = foreign ? new native.AmbientLight(0xffffff, 0.5) : undefined
    const directional = foreign
      ? new native.DirectionalLight(0xffffff, 3)
      : undefined
    if (ambient && directional) {
      directional.position.set(3, 4, 6)
      ambient.name = 'fixture-host-ambient'
      directional.name = 'fixture-host-directional'
    }
    const assembly = new native.Group()
    assembly.name = 'fixture-opaque-assembly'
    assembly.add(backdrop, sibling, stripe)
    const objects = foreign ? [assembly, ambient, directional] : [assembly]
    const owned = [backdrop, sibling, stripe, ...objects]
    for (const object of owned) {
      resource(object, 'fixture')
      resource(object.geometry, 'fixture')
      resource(object.material, 'fixture')
    }
    let disposed = false
    return {
      objects,
      backdrop,
      sibling,
      stripe,
      ambient,
      directional,
      // Place only fixture-owned opaque content behind the actual camera's
      // origin-facing view. Canonical gradient/camera/palette props stay intact,
      // including presets that view the scene from the opposite hemisphere.
      align(camera) {
        assembly.quaternion.copy(camera.quaternion)
        directional?.position.set(3, 4, 6).applyQuaternion(camera.quaternion)
      },
      dispose() {
        if (disposed) return
        disposed = true
        for (const object of owned) {
          object.removeFromParent()
          object.geometry?.dispose()
          object.material?.dispose()
          object.dispose?.()
        }
      },
    }
  }
  function controlFacts(record) {
    const control = record.control
    return {
      id: record.id,
      camera: id(control.camera),
      updates: record.updates,
      disposals: record.disposals,
      connects: record.connects,
      enabled: control.enabled,
      azimuthAngle: control.azimuthAngle,
      polarAngle: control.polarAngle,
      distance: control.distance,
    }
  }
  function meshFacts(mesh) {
    const material = mesh.material,
      uniforms = material?.userData
    resource(mesh, 'native ShaderGradient')
    resource(mesh.geometry, 'native ShaderGradient')
    resource(material, 'native ShaderGradient')
    const values = {},
      slots = {}
    for (const [key, slot] of Object.entries(uniforms ?? {})) {
      if (!slot || typeof slot !== 'object' || !('value' in slot)) continue
      slots[key] = id(slot)
      const value = slot.value
      values[key] = value?.toArray
        ? value.toArray()
        : Array.isArray(value) &&
            value.every((item) => item === null || typeof item !== 'object')
          ? [...value]
          : value && typeof value === 'object'
            ? { id: id(value), type: value.type ?? value.constructor?.name }
            : value
    }
    const scalarRGB = uniforms?.scalarRGB,
      vectorRGB = uniforms?.vectorRGB
    return {
      id: id(mesh),
      name: mesh.name,
      geometry: {
        id: id(mesh.geometry),
        type: mesh.geometry?.type,
        parameters: mesh.geometry?.parameters,
        vertices: mesh.geometry?.attributes.position?.count,
        indices: mesh.geometry?.index?.count,
      },
      material: {
        id: id(material),
        type: material?.type,
        node: material?.isNodeMaterial === true,
        roughness: material?.roughness,
        metalness: material?.metalness,
        wireframe: material?.wireframe,
        transmission: material?.transmission,
        thickness: material?.thickness,
        ior: material?.ior,
        uniforms: id(uniforms),
        slots,
        values,
        scalarRGB: scalarRGB?.map((group) =>
          group.map((slot) => ({ id: id(slot), value: slot.value }))
        ),
        vectorRGB: vectorRGB?.map((slot) => ({
          id: id(slot),
          value: slot.value.toArray(),
        })),
        aliases:
          scalarRGB && vectorRGB
            ? {
                scalar:
                  scalarRGB[0][0] === uniforms.uC1r &&
                  scalarRGB[0][1] === uniforms.uC1g &&
                  scalarRGB[0][2] === uniforms.uC1b &&
                  scalarRGB[1][0] === uniforms.uC2r &&
                  scalarRGB[1][1] === uniforms.uC2g &&
                  scalarRGB[1][2] === uniforms.uC2b &&
                  scalarRGB[2][0] === uniforms.uC3r &&
                  scalarRGB[2][1] === uniforms.uC3g &&
                  scalarRGB[2][2] === uniforms.uC3b,
                vector:
                  vectorRGB[0] === uniforms.uColor1 &&
                  vectorRGB[1] === uniforms.uColor2 &&
                  vectorRGB[2] === uniforms.uColor3,
              }
            : null,
      },
      position: mesh.position.toArray(),
      rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
      visible: mesh.visible,
    }
  }
  function observe(attached = current) {
    if (!attached) return null
    const { scene, renderer, objects } = attached,
      camera = attached.camera(),
      meshes = [],
      axes = [],
      lights = []
    scene.traverse((object) => {
      if (object.name === 'shadergradient-mesh') meshes.push(meshFacts(object))
      if (object.type === 'AxesHelper') {
        resource(object.geometry, 'native axes')
        resource(object.material, 'native axes')
        axes.push({
          id: id(object),
          geometry: id(object.geometry),
          material: id(object.material),
          visible: object.visible,
        })
      }
      if (object.isLight)
        lights.push({
          id: id(object),
          type: object.type,
          name: object.name,
          intensity: object.intensity,
          color: object.color.toArray(),
          position: object.position.toArray(),
        })
    })
    resource(scene.environment, 'scene environment')
    return {
      renderer: id(renderer),
      scene: id(scene),
      backend: actualBackend(renderer),
      renderTarget: id(renderer.getRenderTarget()),
      outputRenderTarget: id(renderer.getOutputRenderTarget?.()),
      size: {
        width: renderer.domElement.width,
        height: renderer.domElement.height,
        cssWidth: renderer.domElement.getBoundingClientRect().width,
        cssHeight: renderer.domElement.getBoundingClientRect().height,
        pixelRatio: renderer.getPixelRatio(),
      },
      meshes,
      axes,
      lights,
      environment: scene.environment
        ? {
            id: id(scene.environment),
            uuid: scene.environment.uuid,
            type: scene.environment.type,
            mapping: scene.environment.mapping,
            width: scene.environment.image?.width,
            height: scene.environment.image?.height,
          }
        : null,
      camera: {
        id: id(camera),
        type: camera.type,
        coordinateSystem: camera.coordinateSystem,
        coordinateSystemName:
          camera.coordinateSystem === native.WebGPUCoordinateSystem
            ? 'WebGPUCoordinateSystem'
            : camera.coordinateSystem === native.WebGLCoordinateSystem
              ? 'WebGLCoordinateSystem'
              : null,
        fov: camera.fov,
        zoom: camera.zoom,
        aspect: camera.aspect,
        near: camera.near,
        far: camera.far,
        position: camera.position.toArray(),
        quaternion: camera.quaternion.toArray(),
        projection: camera.projectionMatrix.toArray(),
      },
      objects: {
        backdrop: id(objects.backdrop),
        sibling: id(objects.sibling),
        siblingMaterial: id(objects.sibling.material),
        siblingColor: objects.sibling.material.color.toArray(),
        stripe: id(objects.stripe),
      },
      controls: controls.map(controlFacts),
    }
  }
  function snapshot() {
    return {
      fixtureRevision: config.fixtureRevision,
      generatorSha256: config.generatorSha256,
      versions: config.dependencies,
      packs: config.artifacts,
      hdrAssets: config.hdrAssets,
      requested: structuredClone(model),
      metrics: { ...metrics },
      scheduling: {
        ...scheduling,
        pending: rafPending.size,
        origins: [...rafOrigins.values()].map((row) => ({ ...row })),
      },
      observed: observe(),
      states: states.map((state) => ({
        ...state,
        error: state.error ? errorJSON(state.error) : undefined,
      })),
      errors: errors.map((row) => ({ ...row, error: errorJSON(row.error) })),
      cameraUpdates: [...cameraUpdates],
      events: [...events],
      renderers: renderers.map((record) => ({
        id: record.id,
        backend: actualBackend(record.renderer),
        initCalls: record.initCalls,
        initResolved: record.initResolved,
        disposeCalls: record.disposeCalls,
        disposeSettled: record.disposeSettled,
        nativeTerminal: record.nativeTerminal,
        afterTerminalWork: { ...record.afterTerminalWork },
        renderCalls: record.renderCalls,
        renderReturns: record.renderReturns,
        defaultReturns: record.defaultReturns,
        gpuSubmits: record.gpuSubmits,
        glDraws: record.glDraws,
        loops: [...record.loops],
        lastFrame: record.lastFrame,
      })),
      resources: resources.map(
        ({
          id,
          type,
          owner,
          disposals,
          disposable,
          isRenderTarget,
          isTexture,
          width,
          height,
          resizeDisposals,
          retirementDisposals,
          unattributedDisposals,
          setSizeCalls,
          afterRetirementSizeCalls,
          afterRetirementUseCalls,
          resizeFailures,
          evidenceDropped,
          lifecycle,
        }) => ({
          id,
          type,
          owner,
          disposals,
          disposable,
          isRenderTarget,
          isTexture,
          width,
          height,
          resizeDisposals,
          retirementDisposals,
          unattributedDisposals,
          setSizeCalls,
          afterRetirementSizeCalls,
          afterRetirementUseCalls,
          resizeFailures,
          evidenceDropped,
          lifecycle: lifecycle.map((row) => structuredClone(row)),
        })
      ),
      controls: controls.map(controlFacts),
      hdr: loads.map((row) => ({
        ...row,
        error: row.error ? errorJSON(row.error) : null,
      })),
      hdrDecodes: hdrDecodes.map((row) => ({
        ...row,
        error: row.error ? errorJSON(row.error) : null,
      })),
      heldHDR: holds.size,
      pendingHDR: hdrPending.size,
      heldDisposals: disposalGates.size,
      disposalRecords: disposalRecords.map(
        ({ nativeResult, forwardedResult, resultValue, error, ...row }) => ({
          ...row,
          error: error ? errorJSON(error) : undefined,
        })
      ),
      callbacks: {
        listenerTag: callbacks.listenerTag,
        stateListenerId: id(callbacks.onRendererState),
        errorListenerId: id(callbacks.onError),
      },
      callbackListeners: callbackListeners.map((value) => ({
        listenerTag: value.listenerTag,
        stateListenerId: id(value.onRendererState),
        errorListenerId: id(value.onError),
        stateIds: value.states.map(id),
        errorIds: value.errors.map(id),
      })),
      callbackEvents: callbackEvents.map(({ state, error, ...row }) => ({
        ...row,
        state: state
          ? {
              ...state,
              error: state.error ? errorJSON(state.error) : undefined,
            }
          : undefined,
        error: error ? errorJSON(error) : undefined,
      })),
      pendingCaptures: pending.size,
      images: [...images.keys()],
      hosts: hosts.map((host) => host.facts()),
      stopped,
      lifecyclePhase,
    }
  }
  function assertLive() {
    if (stopped) throw new Error('Native fixture is retired')
  }
  function setGradient(patch) {
    assertLive()
    const known = new Set([
      ...Object.keys(resolveGradientSettings()),
      'control',
      'urlString',
    ])
    for (const key of Object.keys(patch))
      if (!known.has(key))
        throw new Error('Unknown public gradient property: ' + key)
    model.gradient = { ...model.gradient, ...patch }
    model.preset = null
    refresh()
    return snapshot()
  }
  function preset(name) {
    assertLive()
    if (!Object.hasOwn(presets, name))
      throw new Error('Unknown public Core preset: ' + name)
    model.gradient = { ...resolveGradientSettings(presets[name].props) }
    model.preset = name
    refresh()
    return snapshot()
  }
  function variant(shader, type) {
    if (
      !['defaults', 'positionMix', 'cosmic', 'glass'].includes(shader) ||
      !['plane', 'sphere', 'waterPlane'].includes(type)
    )
      throw new Error('Unknown canonical variant')
    return setGradient({ shader, type })
  }
  function setCanvas(patch) {
    assertLive()
    for (const [key, value] of Object.entries(patch)) {
      if (!Object.hasOwn(canvasDefaults, key))
        throw new Error('Unknown Canvas/fixture property: ' + key)
      if (typeof value !== typeof canvasDefaults[key])
        throw new Error('Invalid Canvas property type: ' + key)
      if (typeof value === 'number' && (!Number.isFinite(value) || value < 0))
        throw new Error('Invalid Canvas number: ' + key)
    }
    if (
      patch.host !== undefined &&
      !['owned', 'foreign-classic', 'foreign-common'].includes(patch.host)
    )
      throw new Error('Unknown native host')
    if (
      patch.backend !== undefined &&
      !['auto', 'webgl2'].includes(patch.backend)
    )
      throw new Error('Unknown backend')
    if (
      patch.gradientCount !== undefined &&
      ![1, 2].includes(patch.gradientCount)
    )
      throw new Error('gradientCount must be 1 or 2')
    // Owned Canvas handles creation-prop generation changes itself, keeping its
    // live callback props observable while the preceding owner retires.
    const restart =
      ('host' in patch && patch.host !== model.canvas.host) ||
      (model.canvas.host !== 'owned' &&
        ['backend', 'preserveDrawingBuffer', 'powerPreference'].some(
          (key) => key in patch && patch[key] !== model.canvas[key]
        ))
    model.canvas = {
      ...model.canvas,
      ...patch,
      epoch: restart
        ? model.canvas.epoch + 1
        : (patch.epoch ?? model.canvas.epoch),
    }
    refresh()
    return snapshot()
  }
  function invalidate() {
    assertLive()
    if (!current) throw new Error('No attached actual native scene')
    current.invalidate()
  }
  function capture(label = 'frame', timeoutMs = 15000) {
    assertLive()
    if (!current)
      return Promise.reject(new Error('No initialized native scene'))
    if (
      typeof label !== 'string' ||
      !label ||
      !Number.isFinite(timeoutMs) ||
      timeoutMs <= 0 ||
      timeoutMs > 120000
    )
      return Promise.reject(new Error('Invalid capture label/timeout'))
    if (
      pending.size >= 8 ||
      [...pending].some((request) => request.label === label)
    )
      return Promise.reject(
        new Error('Capture queue full or duplicate pending label')
      )
    return new Promise((resolve, reject) => {
      const request = { label, renderer: current.renderer, resolve, reject }
      request.timer = setTimeout(
        () =>
          settleCapture(
            request,
            new Error(
              'No successful native default-target render before timeout: ' +
                label
            )
          ),
        timeoutMs
      )
      pending.add(request)
      try {
        current.invalidate()
      } catch (error) {
        settleCapture(request, error)
      }
    })
  }
  function image(label) {
    const value = images.get(label)
    if (!value) throw new Error('Unknown completed image: ' + label)
    return {
      label,
      width: value.width,
      height: value.height,
      data: Array.from(value.data),
      png: value.png,
      frame: value.frame,
    }
  }
  function difference(first, second, region = {}) {
    const a = images.get(first),
      b = images.get(second)
    if (!a || !b || a.width !== b.width || a.height !== b.height)
      throw new Error('Two completed equal-sized rasters required')
    const { x = 0, y = 0, width = a.width - x, height = a.height - y } = region
    if (
      ![x, y, width, height].every(Number.isInteger) ||
      x < 0 ||
      y < 0 ||
      width < 1 ||
      height < 1 ||
      x + width > a.width ||
      y + height > a.height
    )
      throw new Error('Invalid raster region')
    let total = 0,
      maximum = 0,
      changedPixels = 0
    for (let row = y; row < y + height; row++)
      for (let column = x; column < x + width; column++) {
        const offset = (row * a.width + column) * 4
        let changed = false
        for (let channel = 0; channel < 4; channel++) {
          const delta = Math.abs(
            a.data[offset + channel] - b.data[offset + channel]
          )
          total += delta
          maximum = Math.max(maximum, delta)
          changed ||= delta !== 0
        }
        if (changed) changedPixels++
      }
    return {
      first,
      second,
      x,
      y,
      width,
      height,
      changedPixels,
      pixels: width * height,
      meanAbsolute: total / (width * height * 4),
      maximum,
    }
  }
  function holdHDR(match = '') {
    assertLive()
    if (typeof match !== 'string')
      throw new Error('HDR hold match must be a URL substring')
    held = true
    hdrMatch = match
  }
  function releaseHDR(match) {
    if (match !== undefined && typeof match !== 'string')
      throw new Error('HDR release match must be a URL substring')
    if (match === undefined) {
      held = false
      hdrMatch = ''
    }
    for (const [release, row] of holds)
      if (match === undefined || row.url.includes(match)) {
        release()
        holds.delete(release)
      }
  }
  function trackRetirement(promise) {
    const value = Promise.resolve(promise)
    retirements.add(value)
    void value.then(
      () => retirements.delete(value),
      (error) => {
        report(error, 'native fixture retirement')
        retirements.delete(value)
      }
    )
    return value
  }
  function createHost(canvas) {
    const classic = model.canvas.host === 'foreign-classic'
    const renderer = classic
      ? new native.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          preserveDrawingBuffer: model.canvas.preserveDrawingBuffer,
        })
      : new native.WebGPURenderer({
          canvas,
          alpha: true,
          antialias: true,
          forceWebGL: model.canvas.backend === 'webgl2',
        })
    if (classic) instrumentRenderer(renderer, false)
    const camera = new native.PerspectiveCamera(
      model.canvas.fov,
      model.canvas.width / Math.max(1, model.canvas.height),
      0.1,
      100
    )
    camera.position.set(0, 0, 8)
    camera.lookAt(0, 0, 0)
    const originalDispose = renderer.dispose,
      descriptor = Object.getOwnPropertyDescriptor(renderer, 'dispose')
    let closePromise,
      scene,
      nativeContext,
      hostControls,
      originalEnvironment,
      replacementEnvironment,
      replacementCamera,
      previousRender,
      replacementRender,
      renderDescriptor,
      newerRenderCalls = 0,
      disposeRequests = 0,
      closed = false
    const environment = new native.DataTexture(
      new Uint8Array([
        40, 70, 95, 255, 190, 110, 60, 255, 70, 80, 120, 255, 140, 170, 200,
        255, 100, 140, 100, 255, 220, 190, 120, 255, 70, 120, 150, 255, 80, 50,
        100, 255,
      ]),
      4,
      2
    )
    environment.mapping = native.EquirectangularReflectionMapping
    environment.needsUpdate = true
    resource(environment, 'fixture host environment')
    // Threlte's context cleanup is a fixture-owned request. Only close() below
    // reaches native disposal; SDK removal cannot retire the borrowed host.
    const disposeGate = () => {
      disposeRequests++
      event('borrowed-renderer-dispose-request', {
        renderer: id(renderer),
        closed,
      })
      return closePromise
    }
    Object.defineProperty(renderer, 'dispose', {
      configurable: true,
      writable: true,
      value: disposeGate,
    })
    const host = {
      renderer,
      camera,
      classic,
      get scene() {
        return scene
      },
      get controls() {
        return hostControls
      },
      get environment() {
        return environment
      },
      restoreRender() {
        if (!replacementRender) return
        if (renderer.render === replacementRender) {
          if (renderDescriptor)
            Object.defineProperty(renderer, 'render', renderDescriptor)
          else delete renderer.render
        } else
          report(
            new Error('Newer host render mutation retained during cleanup'),
            'conditional host cleanup'
          )
        previousRender = undefined
        replacementRender = undefined
        renderDescriptor = undefined
      },
      async initialize() {
        if (!classic) await renderer.init()
        installNative(renderer)
        event('host-initialized', {
          renderer: id(renderer),
          backend: actualBackend(renderer),
        })
      },
      bind(context) {
        nativeContext = context
        scene = context.scene
        originalEnvironment = scene.environment
        scene.environment = environment
        hostControls = new native.OrbitControls(camera, canvas)
        hostControls.enableDamping = false
        hostControls.addEventListener('change', context.invalidate)
        context.invalidate()
        event('host-bound', {
          renderer: id(renderer),
          scene: id(scene),
          camera: id(camera),
          controls: id(hostControls),
          environment: id(environment),
        })
      },
      facts() {
        return {
          renderer: id(renderer),
          scene: id(scene),
          backend: actualBackend(renderer),
          camera: id(camera),
          activeCamera: id(nativeContext?.camera.current),
          activeCameraIsOriginal: nativeContext?.camera.current === camera,
          controls: id(hostControls),
          controlsCamera: id(hostControls?.object),
          controlsEnabled: hostControls?.enabled,
          environment: id(environment),
          currentEnvironment: id(scene?.environment),
          environmentIsOriginal: scene?.environment === environment,
          replacementEnvironment: id(replacementEnvironment),
          replacementCamera: id(replacementCamera),
          renderMethod: id(renderer.render),
          replacementRender: id(replacementRender),
          newerRenderCalls,
          autoRenderTask: id(nativeContext?.autoRenderTask),
          sibling: id(
            current?.renderer === renderer ? current.objects.sibling : undefined
          ),
          disposeRequests,
          closed,
          rendererDisposeCalls: rendererRecord(renderer).disposeCalls,
        }
      },
      action(action, value) {
        if (closed || !nativeContext) throw new Error('Host unavailable')
        if (action === 'request') nativeContext.invalidate()
        else if (action === 'replaceCamera') {
          replacementCamera ??= camera.clone()
          replacementCamera.position.x = Number.isFinite(value) ? value : 0.5
          replacementCamera.lookAt(0, 0, 0)
          hostControls.object = replacementCamera
          nativeContext.camera.set(replacementCamera)
          nativeContext.invalidate()
        } else if (action === 'replaceEnvironment') {
          replacementEnvironment ??= environment.clone()
          replacementEnvironment.needsUpdate = true
          resource(replacementEnvironment, 'fixture replacement environment')
          scene.environment = replacementEnvironment
          nativeContext.invalidate()
        } else if (action === 'moveControls') {
          hostControls.object.position.x += Number.isFinite(value) ? value : 0.5
          hostControls.update()
          nativeContext.invalidate()
        } else if (action === 'replaceRender') {
          if (replacementRender)
            throw new Error('Host replacement render already installed')
          previousRender = renderer.render
          renderDescriptor = Object.getOwnPropertyDescriptor(renderer, 'render')
          replacementRender = function (...args) {
            newerRenderCalls++
            return Reflect.apply(previousRender, this, args)
          }
          Object.defineProperty(renderer, 'render', {
            configurable: true,
            writable: true,
            value: replacementRender,
          })
          nativeContext.invalidate()
        } else if (action === 'restoreRender') {
          host.restoreRender()
          nativeContext.invalidate()
        } else throw new Error('Unknown host action: ' + action)
        return host.facts()
      },
      close() {
        if (closePromise) return closePromise
        closePromise = (async () => {
          // Let the synchronous nested native-context destruction finish first.
          await Promise.resolve()
          closed = true
          try {
            host.restoreRender()
            hostControls?.removeEventListener(
              'change',
              nativeContext.invalidate
            )
            hostControls?.dispose()
            if (
              scene &&
              (scene.environment === environment ||
                scene.environment === replacementEnvironment)
            )
              scene.environment = originalEnvironment
            environment.dispose()
            replacementEnvironment?.dispose()
          } finally {
            try {
              await renderer.setAnimationLoop(null)
              await Reflect.apply(originalDispose, renderer, [])
            } finally {
              if (renderer.dispose === disposeGate) {
                if (descriptor)
                  Object.defineProperty(renderer, 'dispose', descriptor)
                else delete renderer.dispose
              } else
                report(
                  new Error(
                    'Host dispose descriptor replaced before final retirement'
                  ),
                  'conditional cleanup'
                )
            }
          }
        })()
        return closePromise
      },
    }
    hosts.push(host)
    return host
  }
  async function teardown() {
    if (teardownPromise) return teardownPromise
    teardownPromise = (async () => {
      stopped = true
      lifecyclePhase = 'tearing-down'
      releaseHDR()
      releaseDisposal()
      releaseSourceInitialization()
      for (const request of [...pending])
        settleCapture(request, new Error('Fixture teardown'))
      const failures = []
      try {
        try {
          await adapter.unmount?.()
        } catch (error) {
          failures.push(error)
          report(error, 'Svelte root teardown')
        }
        for (const host of hosts) {
          try {
            await host.close()
          } catch (error) {
            failures.push(error)
            report(error, 'host final teardown')
          }
        }
        while (retirements.size) {
          const results = await Promise.allSettled([...retirements])
          for (const result of results)
            if (result.status === 'rejected') failures.push(result.reason)
        }
        // Canvas owns async disposal. Wait for its observed native promise, not
        // a guessed sleep or a probe-owned renderer.dispose call.
        const deadline = performance.now() + 15000
        while (renderers.some((record) => record.disposeSettled === 0)) {
          if (performance.now() >= deadline) {
            const error = new Error(
              'An actual renderer did not finish owner teardown'
            )
            failures.push(error)
            report(error, 'awaited disposal')
            break
          }
          await new Promise((resolve) => setTimeout(resolve, 10))
        }
        await Promise.allSettled(
          renderers.flatMap((record) => record.disposalPromises)
        )
        // Keep observers installed until genuine in-flight HDR callbacks have
        // run, including late-result disposal after their Source was removed.
        while (hdrPending.size) {
          if (performance.now() >= deadline) {
            const error = new Error(
              'An actual HDR operation did not retire before teardown'
            )
            failures.push(error)
            report(error, 'awaited HDR retirement')
            break
          }
          await new Promise((resolve) => setTimeout(resolve, 10))
        }
        lifecyclePhase = 'terminal'
      } finally {
        releaseHDR()
        releaseDisposal()
        for (const cleanup of listeners.splice(0).reverse())
          try {
            cleanup()
          } catch (error) {
            failures.push(error)
            report(error, 'listener cleanup')
          }
        for (const restore of restores.splice(0).reverse())
          try {
            restore()
          } catch (error) {
            failures.push(error)
            report(error, 'descriptor cleanup')
          }
        current = undefined
        scenes.clear()
        adapter.render = undefined
        adapter.unmount = undefined
      }
      const result = snapshot()
      if (failures.length)
        throw new AggregateError(
          failures,
          'Native fixture teardown failed; raw.errors retains evidence'
        )
      return result
    })()
    return teardownPromise
  }
  const api = {
    model,
    adapter,
    install,
    attach,
    observe,
    observeScheduling() {
      if (scheduling.installed)
        throw new Error('Native scheduling observer already installed')
      scheduling.installed = true
      patch(
        window,
        'requestAnimationFrame',
        (original) =>
          function (callback) {
            const key = id(callback)
            let row = rafOrigins.get(key)
            if (!row) {
              row = {
                callbackId: key,
                callbackName: callback.name,
                firstRequestStack: new Error('Native dependency RAF request')
                  .stack,
                requested: 0,
                callbacks: 0,
                canceled: 0,
              }
              rafOrigins.set(key, row)
            }
            let requestId
            const forwarded = function (...args) {
              rafPending.delete(requestId)
              row.callbacks++
              scheduling.callbacks++
              return Reflect.apply(callback, this, args)
            }
            requestId = Reflect.apply(original, this, [forwarded])
            row.requested++
            scheduling.requested++
            rafPending.set(requestId, row)
            return requestId
          }
      )
      patch(
        window,
        'cancelAnimationFrame',
        (original) =>
          function (requestId) {
            const result = Reflect.apply(original, this, [requestId])
            const row = rafPending.get(requestId)
            if (row) {
              row.canceled++
              scheduling.canceled++
              rafPending.delete(requestId)
            }
            return result
          }
      )
    },
    observeCopies(callback) {
      patch(
        CanvasRenderingContext2D.prototype,
        'drawImage',
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args)
            callback(this.canvas, args[0])
            return result
          }
      )
    },
    makeObjects,
    createHost,
    trackRetirement,
    report,
    snapshot,
    setGradient,
    preset,
    variant,
    setCanvas,
    invalidate,
    capture,
    image,
    difference,
    mount: () => setCanvas({ gradientPresent: true }),
    unmount: () => setCanvas({ gradientPresent: false }),
    holdHDR,
    holdDisposal,
    releaseDisposal,
    holdSourceInitialization,
    releaseSourceInitialization,
    makeSourceOutputTarget() {
      const target = new native.RenderTarget(96, 96)
      return {
        target,
        resourceId: resource(target, 'fixture Source output target').id,
      }
    },
    setCallbacks,
    get callbacks() {
      return callbacks
    },
    releaseHDR,
    failHDR: () =>
      setCanvas({ envBasePath: '/__actual_missing_native_hdr__/' }),
    hostFacts: () => hosts.map((host) => host.facts()),
    hostAction(action, value) {
      const host = hosts.findLast((host) => !host.facts().closed)
      if (!host) throw new Error('No live borrowed native host')
      return host.action(action, value)
    },
    onState(state) {
      callbacks.onRendererState(state)
    },
    onCameraUpdate(update) {
      cameraUpdates.push({ ...update })
      event('native-camera-update', { update })
    },
    teardown,
    raw: {
      get current() {
        return current
      },
      errors,
      states,
      events,
      renderers,
      scenes,
      resources,
      hosts,
      controls,
      loads,
      hdrDecodes,
      images,
      disposalRecords,
      callbackEvents,
      callbackListeners,
      get callbacks() {
        return callbacks
      },
    },
    presets: Object.entries(presets).map(([name, preset]) => ({
      name,
      title: preset.title,
    })),
    variants: ['defaults', 'positionMix', 'cosmic', 'glass'].flatMap((shader) =>
      ['plane', 'sphere', 'waterPlane'].map((type) => ({ shader, type }))
    ),
  }
  return api
}

function appSource() {
  return String.raw`<script>
  import { onMount } from 'svelte'
  import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/svelte'
  import Scene from './Scene.svelte'
  import Host from './Host.svelte'
  let { runtime } = $props()
  let revision = $state(0)
  let clientReady = $state(false)
  const model = $derived.by(() => { void revision; return { gradient: { ...runtime.model.gradient }, canvas: { ...runtime.model.canvas }, preset: runtime.model.preset } })
  const callbacks = $derived.by(() => { void revision; return { ...runtime.callbacks } })
  const backend = $derived.by(() => { void revision; return runtime.raw.current ? runtime.snapshot().observed?.backend ?? 'uninitialized' : 'deferred' })
  const numbers = ['uTime', 'uSpeed', 'uStrength', 'uDensity', 'uFrequency', 'uAmplitude', 'reflection', 'positionX', 'positionY', 'positionZ', 'rotationX', 'rotationY', 'rotationZ', 'cAzimuthAngle', 'cPolarAngle', 'cDistance', 'cameraZoom', 'brightness', 'grainBlending', 'loopDuration', 'rangeStart', 'rangeEnd']
  onMount(() => { clientReady = true; runtime.adapter.render = () => { revision++ }; return () => { runtime.adapter.render = undefined } })
</script>
<header><h1>Packed public native ShaderGradient</h1><div id="backend" data-backend={backend}>Actual initialized backend: {backend}</div><p>Canonical public presets and materials. Captures are completed native default-target rasters, not acceptance verdicts.</p></header>
<nav>
  <label>Preset<select value={model.preset ?? ''} onchange={event => runtime.preset(event.currentTarget.value)}><option value="" disabled>Custom</option>{#each runtime.presets as preset (preset.name)}<option value={preset.name}>{preset.title}</option>{/each}</select></label>
  <label>Variant<select value={model.gradient.shader + ':' + model.gradient.type} onchange={event => runtime.variant(...event.currentTarget.value.split(':'))}>{#each runtime.variants as variant (variant.shader + ':' + variant.type)}<option value={variant.shader + ':' + variant.type}>{variant.shader}:{variant.type}</option>{/each}</select></label>
  <label>Host<select value={model.canvas.host} onchange={event => runtime.setCanvas({ host: event.currentTarget.value })}><option>owned</option><option>foreign-classic</option><option>foreign-common</option></select></label>
  <label>Backend preference<select value={model.canvas.backend} onchange={event => runtime.setCanvas({ backend: event.currentTarget.value })}><option>auto</option><option>webgl2</option></select></label>
  <button onclick={() => runtime.setGradient({ animate: model.gradient.animate === 'on' ? 'off' : 'on' })}>Toggle animation</button>
  <button onclick={() => model.canvas.gradientPresent ? runtime.unmount() : runtime.mount()}>Mount / remove SDK gradient only</button>
  <button onclick={() => runtime.invalidate()}>Explicit native invalidation</button>
  <button onclick={() => runtime.holdHDR()}>Hold genuine HDR completion</button><button onclick={() => runtime.releaseHDR()}>Release HDR</button><button onclick={() => runtime.failHDR()}>Real missing HDR path</button>
  {#each ['color1', 'color2', 'color3'] as key (key)}<label>{key}<input value={model.gradient[key]} onchange={event => runtime.setGradient({ [key]: event.currentTarget.value })}></label>{/each}
  {#each numbers as key (key)}<label>{key}<input type="number" step="any" value={model.gradient[key]} onchange={event => runtime.setGradient({ [key]: Number(event.currentTarget.value) })}></label>{/each}
  {#each ['wireframe', 'toggleAxis', 'enableTransition', 'zoomOut'] as key (key)}<label>{key}<input type="checkbox" checked={model.gradient[key]} onchange={event => runtime.setGradient({ [key]: event.currentTarget.checked })}></label>{/each}
  {#each ['active', 'respectReducedMotion'] as key (key)}<label>{key}<input type="checkbox" checked={model.canvas[key]} onchange={event => runtime.setCanvas({ [key]: event.currentTarget.checked })}></label>{/each}
  {#each ['width', 'height', 'pixelDensity', 'fov'] as key (key)}<label>{key}<input type="number" step="any" value={model.canvas[key]} onchange={event => runtime.setCanvas({ [key]: Number(event.currentTarget.value) })}></label>{/each}
  <label>Lighting<select value={model.gradient.lightType} onchange={event => runtime.setGradient({ lightType: event.currentTarget.value })}><option>3d</option><option>env</option></select></label>
  <label>HDR<select value={model.gradient.envPreset} onchange={event => runtime.setGradient({ envPreset: event.currentTarget.value })}><option>city</option><option>dawn</option><option>lobby</option></select></label>
  <label>Grain<select value={model.gradient.grain} onchange={event => runtime.setGradient({ grain: event.currentTarget.value })}><option>on</option><option>off</option></select></label>
  <label>Loop<select value={model.gradient.loop} onchange={event => runtime.setGradient({ loop: event.currentTarget.value })}><option>on</option><option>off</option></select></label>
  <label>Range<select value={model.gradient.range} onchange={event => runtime.setGradient({ range: event.currentTarget.value })}><option>enabled</option><option>disabled</option></select></label>
</nav>
{#if model.canvas.missingContext}
  <section data-scenario="missing-context">
    {#if clientReady}
      <svelte:boundary onerror={error => runtime.report(error, 'actual standalone missing-context boundary')}>
        <ShaderGradient {...model.gradient} mode="managed" onError={error => runtime.report(error, 'standalone Gradient onError')} />
        {#snippet failed(error)}<pre role="alert" data-negative-result="missing-context">{error.stack ?? String(error)}</pre>{/snippet}
      </svelte:boundary>
    {:else}
      <div data-negative-fallback="deferred">Standalone missing-context scenario deferred until hydration</div>
    {/if}
  </section>
{/if}
<div class="stage" style:width={model.canvas.width + 'px'} style:height={model.canvas.height + 'px'}>
  {#if model.canvas.canvasPresent && !model.canvas.missingContext}
    {#key model.canvas.host + ':' + model.canvas.epoch}
      <svelte:boundary onerror={error => runtime.report(error, 'actual native Svelte boundary')}>
        {#if model.canvas.host === 'owned'}
          <ShaderGradientCanvas backend={model.canvas.backend} active={model.canvas.active} lazyLoad={model.canvas.lazyLoad} respectReducedMotion={model.canvas.respectReducedMotion} pixelDensity={model.canvas.pixelDensity} fov={model.canvas.fov} envBasePath={model.canvas.envBasePath} preserveDrawingBuffer={model.canvas.preserveDrawingBuffer} powerPreference={model.canvas.powerPreference} pointerEvents="auto" style="width:100%;height:100%" onRendererState={callbacks.onRendererState} onError={callbacks.onError}>
            {#snippet fallback(state)}<div class="fallback" data-fallback={state.status}>{state.status}</div>{/snippet}
            <Scene {runtime} {model} />
          </ShaderGradientCanvas>
        {:else}<Host {runtime} {model} />{/if}
        {#snippet failed(error)}<pre role="alert">{error.stack ?? String(error)}</pre>{/snippet}
      </svelte:boundary>
    {/key}
  {/if}
</div>
`
}
function sceneSource() {
  return String.raw`<script>
  import { onMount, onDestroy, untrack } from 'svelte'
  import { T, useThrelte } from '@threlte/core'
  import { ShaderGradient } from '@shadergradient/svelte'
  import { gradientProps } from './model.js'
  let { runtime, model, host, context } = $props()
  const session = untrack(() => ({ runtime, host, context }))
  const native = useThrelte()
  const objects = session.runtime.makeObjects(session.host?.classic ?? false, !!session.host)
  const props = $derived(gradientProps(model.gradient, !!session.host))
  onDestroy(() => objects.dispose())
  onMount(() => {
    if (session.host) session.host.bind(session.context)
    return session.runtime.attach({ renderer: native.renderer, scene: native.scene, camera: () => native.camera.current, invalidate: native.invalidate, objects, host: session.host })
  })
</script>
{#each objects.objects as object (object.uuid)}<T is={object} dispose={false} />{/each}
{#if model.canvas.gradientPresent}
  {#if session.host}
    <ShaderGradient {...props} onError={error => session.runtime.report(error, 'external Gradient onError')} />
  {:else}
    <ShaderGradient {...props} onError={error => session.runtime.report(error, 'managed Gradient onError')} onCameraUpdate={session.runtime.onCameraUpdate} />
    {#if model.canvas.gradientCount === 2}
      <svelte:boundary onerror={error => session.runtime.report(error, 'actual duplicate-managed boundary')}>
        <ShaderGradient {...props} mode="managed" onError={error => session.runtime.report(error, 'duplicate managed Gradient onError')} />
        {#snippet failed(error)}<pre role="alert" data-negative-result="duplicate-managed">{error.stack ?? String(error)}</pre>{/snippet}
      </svelte:boundary>
    {/if}
  {/if}
{/if}
`
}
function hostSource() {
  return String.raw`<script>
  import { onMount, untrack } from 'svelte'
  import HostContext from './HostContext.svelte'
  let { runtime, model } = $props()
  const session = untrack(() => runtime)
  let canvas = $state.raw(), dom = $state.raw(), host = $state.raw(), failure = $state.raw()
  let initialized = $state(false)
  onMount(() => {
    let live = true
    const owned = session.createHost(canvas)
    host = owned
    const start = owned.initialize()
    void start.then(() => { if (live) initialized = true }, error => { session.report(error, 'real foreign Threlte initialization'); if (live) failure = error })
    return () => { live = false; session.trackRetirement((async () => { try { await start } finally { await owned.close() } })()) }
  })
</script>
<div bind:this={dom} style="position:relative;width:100%;height:100%" data-host-state={failure ? 'error' : initialized ? 'initialized' : 'deferred'}>
  <canvas bind:this={canvas} style="width:100%;height:100%"></canvas>
  {#if initialized}<HostContext {runtime} {model} {host} {canvas} {dom} />{:else}<div class="fallback" data-fallback={failure ? 'error' : 'deferred'}>{failure ? failure.message : 'deferred'}</div>{/if}
</div>
`
}
function hostContextSource() {
  return String.raw`<script>
  import { untrack } from 'svelte'
  import { T, createThrelteContext } from '@threlte/core'
  import { LinearSRGBColorSpace, NoToneMapping } from 'three/webgpu'
  import Scene from './Scene.svelte'
  let { runtime, model, host, canvas, dom } = $props()
  const session = untrack(() => ({ runtime, host, canvas, dom }))
  const native = createThrelteContext(() => ({
    canvas: session.canvas, dom: session.dom,
    createRenderer(element) {
      if (element !== session.host.renderer.domElement || (!session.host.classic && !session.host.renderer.initialized)) throw new Error('Real initialized host renderer must use the identical native Threlte canvas')
      return session.host.renderer
    },
    renderMode: 'on-demand', autoRender: true, dpr: session.runtime.model.canvas.pixelDensity,
    colorSpace: LinearSRGBColorSpace, toneMapping: NoToneMapping, shadows: false,
  }))
  $effect(() => {
    native.dpr.set(model.canvas.pixelDensity)
    const camera = native.camera.current
    camera.fov = model.canvas.fov
    camera.updateProjectionMatrix()
    native.invalidate()
  })
</script>
<!-- Register the real host camera through Threlte's public ownership path.
     A bare camera.set() is reverted while no makeDefault camera is mounted. -->
<T is={session.host.camera} makeDefault dispose={false} />
<Scene {runtime} {model} {host} context={native} />
`
}
function clientSource() {
  return String.raw`import { createRuntime } from './runtime.js'
import { createSourceRuntime } from './source-runtime.js'
import { initialModel } from './model.js'
const target = document.getElementById('app'), ssr = target.dataset.ssr === 'true'
const payload = JSON.parse(document.getElementById('fixture-state').textContent)
const model = ssr ? payload : initialModel(location.search)
const runtime = createRuntime(model)
const source = model.mode === 'source' ? createSourceRuntime(runtime, model) : null
const exposed = source ?? runtime, globalName = source ? '__nativeSource' : '__nativeGradient'
if (Object.getOwnPropertyDescriptor(window, globalName)) throw new Error('window.' + globalName + ' already owned')
Object.defineProperty(window, globalName, { configurable: true, value: exposed })
const teardown = exposed.teardown
exposed.teardown = async () => { try { return await teardown() } finally { if (window[globalName] === exposed) delete window[globalName] } }
try {
  // One installation for the whole page, before either real producer mounts.
  const native = await import('./native.js')
  runtime.install(native)
  if (new URLSearchParams(location.search).get('holdHDR') === 'true') runtime.holdHDR()
  const before = { type: 'before-hydration', ssr, initialHTML: target.innerHTML, canvasCount: target.querySelectorAll('canvas').length, fallbacks: [...target.querySelectorAll('[data-fallback]')].map(node => node.dataset.fallback) }
  runtime.raw.events.push(before)
  if (source) Object.assign(source.ssr, { initialHTML: before.initialHTML, canvasCount: before.canvasCount, fallbacks: before.fallbacks })
  const [{ hydrate, mount, unmount, tick }, { default: App }] = await Promise.all([import('svelte'), source ? import('./SourceApp.svelte') : import('./App.svelte')])
  const app = (ssr ? hydrate : mount)(App, { target, props: { runtime: exposed }, ...(ssr ? { recover: false } : {}) })
  runtime.adapter.unmount = async () => { await unmount(app); await tick() }
  if (source) { await tick(); source.ssr.hydrated = true }
} catch (error) {
  runtime.report(error, 'actual native hydration/mount')
  try { await exposed.teardown() } catch (cleanup) { throw new AggregateError([error, cleanup], 'Native hydration and cleanup failed') }
  throw error
}
`
}
function serverSource() {
  return String.raw`// Production SSR server; parent supplies its owned loopback port.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render, sourceIsolation } from './dist-server/ssr-entry.js'
const args = process.argv.slice(2)
if (args.length !== 2 || args[0] !== '--port' || !/^\d+$/.test(args[1]) || Number(args[1]) < 1 || Number(args[1]) > 65535) throw new Error('Usage: node server.mjs --port PORT')
const root = resolve(dirname(fileURLToPath(import.meta.url)), 'dist')
const template = await readFile(resolve(root, 'index.html'), 'utf8')
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.hdr': 'application/octet-stream', '.svg': 'image/svg+xml' }
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1')
    if (url.pathname === '/__source_ssr_isolation') {
      const result = await sourceIsolation()
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); response.end(JSON.stringify(result)); return
    }
    if (url.pathname === '/') {
      const result = await render(url.search)
      const state = JSON.stringify(result.state).replaceAll('<', '\\u003c')
      const html = template.replace('<!--app-head-->', () => result.head).replace('<!--app-html-->', () => result.body).replace('data-ssr="false"', 'data-ssr="true"').replace('<script id="fixture-state" type="application/json">null</script>', () => '<script id="fixture-state" type="application/json">' + state + '</script>')
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); response.end(html); return
    }
    const file = resolve(root, '.' + decodeURIComponent(url.pathname))
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) { response.writeHead(404); response.end('Not found'); return }
    response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }); response.end(await readFile(file))
  } catch (error) { console.error(error); response.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'content-type': 'text/plain' }); response.end(error.stack ?? String(error)) }
})
server.listen(Number(args[1]), '127.0.0.1', () => console.log('Native ShaderGradient SSR listening on 127.0.0.1:' + args[1]))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(error => { if (error) { console.error(error); process.exitCode = 1 } }))
`
}

// Page-local observations, never an SDK producer or source registry.
function createSourceRuntime(base, initial) {
  const handles = {
    A: nativeFactory({ label: 'same-label' }),
    B: coreFactory({ label: 'same-label' }),
  }
  const handleIds = new WeakMap([
    [handles.A, 1],
    [handles.B, 2],
  ])
  const names = ['A', 'B'],
    viewNames = ['wide', 'tall', 'independent', 'late']
  const model = {
    producers: Object.fromEntries(
      names.map((name) => [
        name,
        {
          mounted: true,
          source: name,
          duplicate: false,
          width: 320,
          height: 240,
          pixelDensity: 1,
          maxDimension: 2048,
          gradient: { ...initial.gradient },
          canvas: {
            backend: initial.canvas.backend,
            preserveDrawingBuffer: initial.canvas.preserveDrawingBuffer,
            powerPreference: initial.canvas.powerPreference,
            envBasePath: initial.canvas.envBasePath,
            respectReducedMotion: false,
          },
        },
      ])
    ),
    views: {
      wide: {
        source: 'A',
        mounted: true,
        visible: false,
        width: 480,
        height: 160,
        pixelDensity: 1,
        maxDimension: 2048,
      },
      tall: {
        source: 'A',
        mounted: true,
        visible: false,
        width: 160,
        height: 320,
        pixelDensity: 1,
        maxDimension: 2048,
      },
      independent: {
        source: 'B',
        mounted: true,
        visible: false,
        width: 320,
        height: 240,
        pixelDensity: 1,
        maxDimension: 2048,
      },
      late: {
        source: 'A',
        mounted: false,
        visible: false,
        width: 320,
        height: 240,
        pixelDensity: 1,
        maxDimension: 2048,
      },
    },
  }
  const adapter = {
    render: undefined,
    flush: undefined,
    commit: undefined,
    failDuringViewCommit: undefined,
  }
  const observations = Object.fromEntries(
    names.map((name) => [
      name,
      {
        rendererIds: [],
        publications: 0,
        copies: 0,
        lastFrame: null,
        lastObserved: null,
      },
    ])
  )
  const copies = Object.fromEntries(
    viewNames.map((name) => [
      name,
      { copies: 0, lastGeneration: null, lastSequence: null },
    ])
  )
  const visibility = Object.fromEntries(viewNames.map((name) => [name, false]))
  const requests = new Map(),
    reentrant = new Map(),
    retained = new Map(),
    pending = new Set(),
    subscriptions = []
  let nextLease = 0,
    nextReentrant = 0,
    stopped = false,
    teardownPromise,
    observer,
    observerDisconnected = false
  let protocolProbe = null
  let outputProbe = null,
    failureProbe = null,
    retiringReservation = null
  const ssr = {
    hydrated: false,
    initialHTML: null,
    canvasCount: null,
    fallbacks: [],
    handlesDistinct: handles.A !== handles.B,
  }
  const refresh = () => {
    adapter.render?.()
  }
  const jsonState = (state) => ({
    ...state,
    ...(state.error
      ? {
          error: {
            name: state.error.name,
            code: state.error.code,
            message: state.error.message,
            stack: state.error.stack,
          },
        }
      : {}),
  })
  const assertLive = () => {
    if (stopped) throw new Error('Source fixture is retired')
  }
  const handleFor = (name) => {
    if (!names.includes(name)) throw new Error('Unknown source handle: ' + name)
    return handles[name]
  }
  const viewNode = (name) =>
    typeof document === 'undefined'
      ? null
      : document.querySelector('[data-source-view="' + name + '"]')
  function rendererForCanvas(canvas) {
    for (const row of base.raw.renderers)
      if (row.renderer.domElement === canvas) return row
  }
  const metadata = (frame, token, name) => ({
    source: name,
    generation: token.generation,
    sequence: frame.sequence,
    width: frame.width,
    height: frame.height,
    rendererId: rendererForCanvas(frame.canvas)?.id ?? null,
    synchronous: true,
    kind: 'public-subscribeFrames',
  })
  for (const name of names) {
    const handle = handles[name],
      observation = observations[name]
    subscriptions.push(
      handle.subscribe(refresh),
      handle.subscribeDemand(refresh)
    )
    subscriptions.push(
      handle.subscribeFrames((frame, token) => {
        observation.publications++
        observation.lastFrame ??= {
          generation: 0,
          sequence: 0,
          width: 0,
          height: 0,
          rendererId: null,
        }
        const row = observation.lastFrame
        row.generation = token.generation
        row.sequence = frame.sequence
        row.width = frame.width
        row.height = frame.height
        row.rendererId = rendererForCanvas(frame.canvas)?.id ?? null
        if (handle.demand.visibleViews === 0) {
          const scene = base.raw.scenes.get(
            rendererForCanvas(frame.canvas)?.renderer
          )
          if (scene) observation.lastObserved = base.observe(scene)
        }
      })
    )
  }
  function mountObservers() {
    assertLive()
    if (observer) throw new Error('Source DOM observer already installed')
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const name = entry.target.getAttribute('data-source-view')
            if (viewNames.includes(name))
              visibility[name] = entry.isIntersecting
          }
        },
        { threshold: 0, rootMargin: '0px' }
      )
    } else {
      observer = { observe() {}, unobserve() {}, disconnect() {} }
      for (const name of viewNames) visibility[name] = true
    }
    // Forward existing dependency RAF only; these totals are separate from
    // actual native draws/submits, source publications and View copies.
    base.observeScheduling()
    base.observeCopies((destination, source) => {
      const name = destination
        .closest?.('[data-source-view]')
        ?.getAttribute('data-source-view')
      if (!viewNames.includes(name)) return
      const renderer = rendererForCanvas(source)
      if (!renderer) return
      let observation
      for (const key of names)
        if (observations[key].rendererIds.includes(renderer.id)) {
          observation = observations[key]
          break
        }
      const frame = observation?.lastFrame
      if (frame?.rendererId !== renderer.id) return
      observation.copies++
      const row = copies[name]
      row.copies++
      row.lastGeneration = frame.generation
      row.lastSequence = frame.sequence
    })
    return () => {
      observer.disconnect()
      observerDisconnected = true
      for (const name of viewNames) visibility[name] = false
    }
  }
  function observeView(node, name) {
    // Actions can precede the parent's onMount; observe after its installation.
    let live = true
    queueMicrotask(() => {
      if (live) {
        observer?.observe(node)
      }
    })
    return {
      destroy() {
        live = false
        observer?.unobserve(node)
        visibility[name] = false
      },
    }
  }
  function viewFacts(name) {
    const node = viewNode(name),
      canvas = node?.querySelector('canvas'),
      rect = node?.getBoundingClientRect()
    let pixels = null
    if (
      canvas?.width &&
      canvas?.height &&
      canvas.width * canvas.height <= 16 * 1024 * 1024
    ) {
      try {
        const data = canvas
          .getContext('2d')
          .getImageData(0, 0, canvas.width, canvas.height).data
        let nonzeroAlpha = 0,
          nonzeroRGB = 0
        for (let index = 0; index < data.length; index += 4) {
          if (data[index + 3]) nonzeroAlpha++
          if (data[index] || data[index + 1] || data[index + 2]) nonzeroRGB++
        }
        pixels = { nonzeroAlpha, nonzeroRGB }
      } catch (error) {
        base.report(error, 'actual View pixel inspection')
      }
    }
    return {
      source: model.views[name].source,
      mounted: !!node,
      visible: !!node && visibility[name],
      cssWidth: rect?.width ?? 0,
      cssHeight: rect?.height ?? 0,
      bufferWidth: canvas?.width ?? 0,
      bufferHeight: canvas?.height ?? 0,
      ...copies[name],
      fallbackVisible: !!node?.querySelector(
        '[data-source-fallback="' + name + '"]'
      ),
      pixels,
    }
  }
  function snapshot() {
    const native = base.snapshot()
    const views = Object.fromEntries(
      viewNames.map((name) => [name, viewFacts(name)])
    )
    return {
      schemaVersion: 1,
      requested: structuredClone(model),
      outputTarget: outputProbe?.renderer
        ? {
            resourceId: outputProbe.resourceId,
            rendererId: base.raw.renderers.find(
              (row) => row.renderer === outputProbe.renderer
            )?.id,
            ordinaryDefault: outputProbe.renderer.getRenderTarget() === null,
            fixtureSelected:
              outputProbe.renderer.getOutputRenderTarget() ===
              outputProbe.target,
            restored: outputProbe.restored,
          }
        : null,
      protocolProbe: protocolProbe
        ? {
            protocolOnly: true,
            active: true,
            state: jsonState(protocolProbe.handle.state),
            demand: { ...protocolProbe.handle.demand },
            otherState: jsonState(protocolProbe.other.state),
            otherDemand: { ...protocolProbe.other.demand },
          }
        : { protocolOnly: true, active: false },
      handles: Object.fromEntries(
        names.map((name) => {
          const handle = handles[name],
            observation = observations[name]
          const scene = [...base.raw.scenes.values()].find(
            (value) => value.sourceName === name
          )
          if (scene) observation.lastObserved = base.observe(scene)
          const observed = observation.lastObserved
          if (observed)
            observed.controls = observed.controls.filter(
              (row) => row.camera === observed.camera.id
            )
          const own = native.renderers.filter((row) =>
            observation.rendererIds.includes(row.id)
          )
          return [
            name,
            {
              factory: name === 'A' ? 'native' : 'core',
              label: 'same-label',
              identity: handleIds.get(handle),
              state: jsonState(handle.state),
              demand: { ...handle.demand },
              producerMounted:
                typeof document !== 'undefined' &&
                !!document.querySelector(
                  '[data-source-producer="' + name + '"]'
                ),
              rendererIds: [...observation.rendererIds],
              publications: observation.publications,
              lastFrame: observation.lastFrame
                ? { ...observation.lastFrame }
                : null,
              observed,
              metrics: {
                renderCalls: own.reduce((sum, row) => sum + row.renderCalls, 0),
                renderReturns: own.reduce(
                  (sum, row) => sum + row.renderReturns,
                  0
                ),
                glDraws: own.reduce((sum, row) => sum + row.glDraws, 0),
                gpuSubmits: own.reduce((sum, row) => sum + row.gpuSubmits, 0),
                copies: observation.copies,
              },
              reactive: {
                state: {
                  status: handle.state.status,
                  generation: handle.state.generation,
                },
                demand: { ...handle.demand },
              },
            },
          ]
        })
      ),
      views,
      native,
      requests: [...requests.values()].map(({ lease, ...row }) => ({ ...row })),
      reentrant: [...reentrant.values()].map(
        ({ release, laterRelease, demandRelease, ...row }) =>
          structuredClone(row)
      ),
      ssr: { ...ssr, fallbacks: [...ssr.fallbacks] },
      cleanup: {
        stopped,
        pendingCaptures: pending.size,
        subscriptions:
          subscriptions.length +
          [...reentrant.values()].reduce(
            (sum, row) =>
              sum +
              Number(!!row.release) +
              Number(!!row.laterRelease) +
              Number(!!row.demandRelease),
            0
          ),
        requests: [...requests.values()].filter((row) => !row.released).length,
        gates: native.heldHDR + native.heldDisposals,
        observerDisconnected,
        retired:
          native.pendingHDR === 0 &&
          native.renderers.every(
            (row) => row.disposeCalls > 0 && row.disposeSettled > 0
          ),
      },
    }
  }
  function setProducer(name, patch) {
    assertLive()
    handleFor(name)
    if (
      !patch ||
      Object.keys(patch).some(
        (key) => !Object.hasOwn(model.producers[name], key)
      )
    )
      throw new Error('Unknown producer patch')
    const previous = model.producers[name]
    model.producers[name] = {
      ...previous,
      ...patch,
      gradient: patch.gradient
        ? { ...previous.gradient, ...patch.gradient }
        : previous.gradient,
      canvas: patch.canvas
        ? { ...previous.canvas, ...patch.canvas }
        : previous.canvas,
    }
    refresh()
    return snapshot()
  }
  function sourceScene(name) {
    handleFor(name)
    return [...base.raw.scenes.values()].find((row) => row.sourceName === name)
  }
  function armOutputTarget(name) {
    assertLive()
    handleFor(name)
    if (outputProbe || base.raw.renderers.length)
      throw new Error('First-output probe requires an unused renderer scope')
    outputProbe = {
      name,
      renderer: null,
      target: null,
      prior: null,
      restored: false,
    }
  }
  function restoreOutputTarget(invalidate) {
    const probe = outputProbe
    if (!probe || probe.restored) return
    if (invalidate && !probe.target)
      throw new Error('No initialized fixture output target to restore')
    probe.restored = true
    if (!probe.target) return
    const { renderer, prior, target } = probe
    try {
      if (renderer.getOutputRenderTarget() !== target)
        throw new Error(
          'Fixture output target was superseded before restoration'
        )
      renderer.setOutputRenderTarget(prior)
    } finally {
      target.dispose()
    }
    if (invalidate) {
      const attached = sourceScene(probe.name)
      if (attached?.renderer !== renderer)
        throw new Error('Output target restore lost its original Source scene')
      attached.invalidate()
    }
  }
  function producerState(name, state) {
    const probe = outputProbe
    if (
      probe?.name === name &&
      !probe.restored &&
      !probe.target &&
      state.status === 'initialized'
    ) {
      const record = base.raw.renderers.at(-1)
      const renderer = record?.renderer
      if (
        !renderer ||
        renderer.getRenderTarget() !== null ||
        renderer.getOutputRenderTarget() !== null
      )
        throw new Error(
          'First-output target requires the actual common default renderer'
        )
      probe.renderer = renderer
      probe.prior = renderer.getOutputRenderTarget()
      const { target, resourceId } = base.makeSourceOutputTarget()
      probe.target = target
      probe.resourceId = resourceId
      renderer.setOutputRenderTarget(probe.target)
    }
    base.callbacks.onRendererState(state)
    if (name === 'A' && state.status === 'retiring') retiringReservation?.()
    const failure = failureProbe
    if (
      !failure ||
      state.status !== 'error' ||
      state.error?.cause !== failure.cause
    )
      return
    failure.states.push({ name, error: state.error })
    if (name !== 'A' || failure.error) return
    failure.error = state.error
    failure.order.push('A renderer state')
    if (failure.mode === 'rebind') {
      adapter.commit(() => setProducer('A', { source: 'B' }))
      failure.synchronousCommit =
        handles.A.state.status === 'absent' &&
        handles.B.state.status === 'loading' &&
        document.querySelector('[data-source-producer="A"]')?.dataset
          .sourceOwner === 'B'
      failure.order.push('B committed')
    }
  }
  function producerError(name, channel, error) {
    const failure = failureProbe
    if (
      failure &&
      (error === failure.error || error?.cause === failure.cause)
    ) {
      failure.order.push(name + ' ' + channel)
      failure.diagnostics.push({
        name,
        channel,
        code: error.code,
        error,
      })
    }
    if (channel === 'canvas') base.callbacks.onError(error)
    else base.report(error, 'actual Source ' + name + ' onError')
  }
  function viewError(name, source, error) {
    const failure = failureProbe
    if (failure && (error === failure.error || error?.cause === failure.cause))
      failure.viewDiagnostics.push({ name, source })
    base.report(error, 'actual View ' + name + ' onError')
  }
  async function waitForProbe(predicate, label, timeoutMs) {
    const deadline = performance.now() + timeoutMs
    while (!predicate()) {
      if (performance.now() >= deadline)
        throw new Error('Source probe timed out: ' + label)
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
  }
  async function probeNativeFailure(mode, timeoutMs) {
    assertLive()
    if (failureProbe || !['layout', 'rebind'].includes(mode) || !adapter.commit)
      throw new Error('Native failure probe requires one supported commit')
    const attached = sourceScene('A')
    const record = base.raw.renderers.find(
      (row) => row.renderer === attached?.renderer
    )
    if (!record || handles.A.state.status !== 'ready')
      throw new Error('Native failure probe needs actual ready Scene A')
    const before = snapshot()
    const cause = new Error(
      'Deliberate actual Source A Scene.onBeforeRender failure: ' + mode
    )
    const failure = {
      mode,
      cause,
      error: null,
      order: [],
      diagnostics: [],
      states: [],
      viewDiagnostics: [],
      synchronousCommit: false,
    }
    failureProbe = failure
    const scene = attached.scene
    const original = scene.onBeforeRender
    const inject = function (renderer, ...args) {
      if (this !== scene || renderer !== attached.renderer)
        return Reflect.apply(original, this, [renderer, ...args])
      scene.onBeforeRender = original
      failure.order.push('A native Scene.onBeforeRender')
      throw cause
    }
    scene.onBeforeRender = inject
    try {
      if (mode === 'layout') {
        if (!attached.advance || !adapter.failDuringViewCommit)
          throw new Error(
            'Layout probe requires actual Fiber advance and earlier layout sibling'
          )
        adapter.failDuringViewCommit(() => {
          failure.order.push('earlier layout')
          failure.synchronousCommit =
            viewNode('wide')?.dataset.sourceBinding === 'B'
          attached.advance()
        })
      } else attached.invalidate()
      await waitForProbe(
        () => failure.error !== null && record.disposeSettled > 0,
        'exact A error and actual A retirement',
        timeoutMs
      )
      return {
        before,
        after: snapshot(),
        rendererId: record.id,
        ...nativeFailureEvidence(),
        original: { message: cause.message, stack: cause.stack },
        synchronousCommit: failure.synchronousCommit,
      }
    } finally {
      if (scene.onBeforeRender === inject) scene.onBeforeRender = original
    }
  }
  function nativeFailureEvidence() {
    const { error, cause, order, states, diagnostics, viewDiagnostics } =
      failureProbe
    return {
      order: [...order],
      states: states.map((row) => ({
        name: row.name,
        exactError: row.error === error,
      })),
      diagnostics: diagnostics.map(({ error: delivered, ...row }) => ({
        ...row,
        exactError: delivered === error,
        exactCause: delivered.cause === cause,
      })),
      viewDiagnostics: [...viewDiagnostics],
      expectedErrorIndices: base.raw.errors.flatMap((row, index) =>
        row.error === cause ||
        (error && row.error === error) ||
        row.error?.cause === cause
          ? [index]
          : []
      ),
    }
  }
  async function scopedSourceProbe(work, cleanup) {
    let result,
      failed = false,
      original
    try {
      result = await work()
    } catch (error) {
      failed = true
      original = error
    }
    const failures = []
    for (const release of cleanup) {
      try {
        await release()
      } catch (error) {
        failures.push(error)
        base.report(error, 'Source causal probe cleanup')
      }
    }
    if (failures.length)
      throw new AggregateError(
        failed ? [original, ...failures] : failures,
        'Source causal probe retained original and cleanup failures'
      )
    if (failed) throw original
    return result
  }
  async function probeWebGLRestoration(retain, idleMs, timeoutMs) {
    assertLive()
    const handle = handleFor('A')
    const visible = handle.attachView(true)
    let pendingFrame, keepVisible, unsubscribe, restore, lost, restored
    const loading = []
    return scopedSourceProbe(async () => {
      await waitForProbe(
        () => handle.state.status === 'ready' && !!sourceScene('A'),
        'real initial Source output before GL loss',
        timeoutMs
      )
      const before = snapshot()
      const attached = sourceScene('A')
      const native = base.raw.renderers.find(
        (row) => row.renderer === attached.renderer
      )
      const extension = native.gl?.getExtension('WEBGL_lose_context')
      if (native.backend !== 'webgl2' || !extension)
        return {
          supported: false,
          rendererId: native.id,
          backend: native.backend,
        }
      const canvas = attached.renderer.domElement
      const onLost = (event) => {
        lost = { trusted: event.isTrusted, prevented: event.defaultPrevented }
      }
      const onRestored = (event) => {
        restored = { trusted: event.isTrusted }
      }
      let requested = false
      restore = {
        async run() {
          if (!requested) {
            await waitForProbe(
              () => !!lost,
              'trusted WebGL context loss event',
              timeoutMs
            )
            requested = true
            extension.restoreContext()
          }
          await waitForProbe(
            () => !!restored,
            'trusted WebGL context restoration event',
            timeoutMs
          )
        },
        disconnect() {
          canvas.removeEventListener('webglcontextlost', onLost)
          canvas.removeEventListener('webglcontextrestored', onRestored)
        },
      }
      canvas.addEventListener('webglcontextlost', onLost)
      canvas.addEventListener('webglcontextrestored', onRestored)
      extension.loseContext()
      await waitForProbe(
        () => !!lost && handle.state.status === 'error',
        'actual lost renderer reaches Source error',
        timeoutMs
      )
      const actualContextLost = native.gl.isContextLost()
      const original = handle.state.error
      pendingFrame = handle.requestFrame()
      visible.release()
      const during = snapshot()
      const oldGeneration = handle.state.generation
      unsubscribe = handle.subscribe((next) => {
        if (next.status !== 'loading' || next.generation === oldGeneration)
          return
        const demandBefore = { ...handle.demand }
        const first = loading.length === 0
        const row = {
          generation: next.generation,
          before: demandBefore,
          after: null,
        }
        loading.push(row)
        if (first) {
          if (retain) keepVisible = handle.attachView(true)
          else pendingFrame.release()
        }
        row.after = { ...handle.demand }
      })
      await restore.run()
      await waitForProbe(
        () =>
          native.disposeSettled === 1 &&
          (retain
            ? handle.state.status === 'ready' &&
              handle.demand.pendingFrames === 0
            : loading.length > 0 &&
              base.raw.states.some((state) => state.status === 'disposed')),
        'old native retirement and reconciled post-restore demand',
        timeoutMs
      )
      const settled = snapshot()
      await new Promise((resolve) => setTimeout(resolve, idleMs))
      return {
        supported: true,
        lost,
        actualContextLost,
        restored,
        before,
        during,
        settled,
        after: snapshot(),
        oldGeneration,
        rendererId: native.id,
        loading,
        expectedErrorIndices: base.raw.errors.flatMap((row, index) =>
          row.error === original ? [index] : []
        ),
      }
    }, [
      () => unsubscribe?.(),
      () => restore?.run(),
      () => restore?.disconnect(),
      () => pendingFrame?.release(),
      () => keepVisible?.release(),
      () => visible.release(),
    ])
  }
  function setOpaqueContent(name, visible) {
    assertLive()
    if (handleFor(name).state.status === 'disposed')
      throw new Error('Source handle is disposed: ' + name)
    if (typeof visible !== 'boolean')
      throw new Error('Opaque content visibility must be boolean')
    if (!model.producers[name].mounted)
      throw new Error('Source producer is not mounted: ' + name)
    const attached = [...base.raw.scenes.values()].find(
      (value) => value.sourceName === name
    )
    if (!attached) throw new Error('No actual mounted source context: ' + name)
    const objects = [
      attached.objects.backdrop,
      attached.objects.sibling,
      attached.objects.stripe,
    ]
    for (const object of objects) object.visible = visible
    attached.invalidate()
    return {
      source: name,
      objects: objects.map((object) => ({
        id: object.id,
        uuid: object.uuid,
        name: object.name,
        visible: object.visible,
      })),
    }
  }
  async function inspectGradientFrustum(name) {
    const { Frustum, Matrix4 } = await import('three/webgpu')
    assertLive()
    if (handleFor(name).state.status === 'disposed')
      throw new Error('Source handle is disposed: ' + name)
    if (!model.producers[name].mounted)
      throw new Error('Source producer is not mounted: ' + name)
    const attached = [...base.raw.scenes.values()].find(
      (value) => value.sourceName === name
    )
    if (!attached) throw new Error('No actual mounted source context: ' + name)
    const meshes = []
    attached.scene.traverse((object) => {
      if (
        object.isMesh &&
        !Array.isArray(object.material) &&
        object.material?.userData?.uTime
      )
        meshes.push(object)
    })
    if (meshes.length !== 1)
      throw new Error('Frustum observation requires one actual gradient mesh')
    const mesh = meshes[0],
      camera = attached.camera(),
      geometry = mesh.geometry,
      material = mesh.material
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere()
    const local = geometry.boundingSphere,
      world = local.clone().applyMatrix4(mesh.matrixWorld),
      projectionView = new Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse
      ),
      frustum = new Frustum().setFromProjectionMatrix(
        projectionView,
        camera.coordinateSystem,
        camera.reversedDepth
      )
    return {
      source: name,
      frame: observations[name].lastFrame
        ? { ...observations[name].lastFrame }
        : null,
      meshUuid: mesh.uuid,
      materialUuid: material.uuid,
      geometryUuid: geometry.uuid,
      geometryType: geometry.type,
      position: mesh.position.toArray(),
      matrixWorld: mesh.matrixWorld.toArray(),
      uTime: material.userData.uTime.value,
      uSpeed: material.userData.uSpeed.value,
      uNoiseStrength: material.userData.uNoiseStrength.value,
      camera: {
        uuid: camera.uuid,
        type: camera.type,
        fov: camera.fov,
        position: camera.position.toArray(),
        distanceFromOrigin: camera.position.length(),
        projection: camera.projectionMatrix.toArray(),
        worldInverse: camera.matrixWorldInverse.toArray(),
        coordinateSystem: camera.coordinateSystem,
        reversedDepth: camera.reversedDepth,
      },
      localSphere: { center: local.center.toArray(), radius: local.radius },
      worldSphere: { center: world.center.toArray(), radius: world.radius },
      cpuIntersects: frustum.intersectsSphere(world),
    }
  }
  function setView(name, patch) {
    assertLive()
    if (
      !viewNames.includes(name) ||
      !patch ||
      Object.keys(patch).some((key) => !Object.hasOwn(model.views[name], key))
    )
      throw new Error('Unknown View patch')
    if (patch.source !== undefined) handleFor(patch.source)
    model.views[name] = { ...model.views[name], ...patch }
    refresh()
    return snapshot()
  }
  function requestFrame(name) {
    assertLive()
    const lease = handleFor(name).requestFrame(),
      leaseId = ++nextLease
    requests.set(leaseId, { leaseId, source: name, lease, released: false })
    return leaseId
  }
  function cancelRequest(leaseId) {
    const row = requests.get(leaseId)
    if (!row || row.released) return false
    row.released = true
    row.lease.release()
    return true
  }
  function registerReentrant(name, action) {
    assertLive()
    const handle = handleFor(name)
    if (
      !['detach-current', 'dispose-handle', 'request-another'].includes(action)
    )
      throw new Error('Unknown reentrant action')
    const id = ++nextReentrant
    const row = {
      id,
      source: name,
      action,
      calls: 0,
      generations: [],
      requestLeaseIds: [],
      sequences: [],
      requestPendingAfterCreation: [],
      laterFrameSequences: [],
      demandTransitions: [],
      requestFulfilledAfterSequence: null,
      release: undefined,
      laterRelease: undefined,
      demandRelease: undefined,
    }
    row.release = handle.subscribeFrames((frame, token) => {
      row.calls++
      row.generations.push(token.generation)
      row.sequences.push(frame.sequence)
      row.release?.()
      row.release = undefined
      if (action === 'detach-current') handle.detachProducer(token)
      else if (action === 'dispose-handle') handle.dispose()
      else {
        row.laterRelease = handle.subscribeFrames((later) => {
          row.laterFrameSequences.push(later.sequence)
          row.laterRelease?.()
          row.laterRelease = undefined
        })
        row.requestLeaseIds.push(requestFrame(name))
        row.requestPendingAfterCreation.push(handle.demand.pendingFrames)
        row.demandRelease = handle.subscribeDemand((demand) => {
          row.demandTransitions.push({
            pendingFrames: demand.pendingFrames,
            sequence: observations[name].lastFrame?.sequence ?? null,
          })
          if (demand.pendingFrames === 0 && row.laterFrameSequences.length) {
            row.requestFulfilledAfterSequence =
              observations[name].lastFrame?.sequence ?? null
            row.demandRelease?.()
            row.demandRelease = undefined
          }
        })
      }
    })
    reentrant.set(id, row)
    return id
  }
  function removeReentrant(id) {
    const row = reentrant.get(id)
    if (!row || (!row.release && !row.laterRelease && !row.demandRelease))
      return false
    row.release?.()
    row.laterRelease?.()
    row.demandRelease?.()
    row.release = row.laterRelease = row.demandRelease = undefined
    return true
  }
  function failNative(name) {
    assertLive()
    handleFor(name)
    const scene = [...base.raw.scenes.values()].find(
      (value) => value.sourceName === name
    )
    const record = base.raw.renderers.find(
      (row) => row.renderer === scene?.renderer
    )
    if (!record)
      return {
        supported: false,
        backend: null,
        rendererId: null,
        operation: null,
        reason: 'No live actual native renderer',
      }
    if (record.device?.destroy) {
      record.device.destroy()
      return {
        supported: true,
        backend: 'webgpu',
        rendererId: record.id,
        operation: 'GPUDevice.destroy',
      }
    }
    const extension = record.gl?.getExtension('WEBGL_lose_context')
    if (!extension)
      return {
        supported: false,
        backend: record.backend ?? null,
        rendererId: record.id,
        operation: null,
        reason: 'WEBGL_lose_context is unavailable',
      }
    extension.loseContext()
    return {
      supported: true,
      backend: 'webgl2',
      rendererId: record.id,
      operation: 'WEBGL_lose_context',
    }
  }
  function raster(canvas) {
    const { width, height } = canvas
    if (!width || !height || width * height > 16 * 1024 * 1024)
      throw new Error('Source raster outside 1..16 megapixel budget')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Real Canvas2D readback unavailable')
    return {
      width,
      height,
      png: canvas.toDataURL('image/png'),
      data: context.getImageData(0, 0, width, height).data,
    }
  }
  function copyCanvas(
    source,
    width,
    height,
    cover = false,
    readFrequently = true
  ) {
    if (!width || !height || width * height > 16 * 1024 * 1024)
      throw new Error('Source copy outside 1..16 megapixel budget')
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = readFrequently
      ? canvas.getContext('2d', { willReadFrequently: true })
      : canvas.getContext('2d')
    if (!context) throw new Error('Real Canvas2D copy unavailable')
    if (cover) {
      // Independently derive the crop from aspect ratios, not SDK coordinates.
      const sourceAspect = source.width / source.height,
        targetAspect = width / height
      const cropWidth =
        sourceAspect > targetAspect
          ? source.height * targetAspect
          : source.width
      const cropHeight =
        sourceAspect > targetAspect
          ? source.height
          : source.width / targetAspect
      context.drawImage(
        source,
        (source.width - cropWidth) / 2,
        (source.height - cropHeight) / 2,
        cropWidth,
        cropHeight,
        0,
        0,
        width,
        height
      )
    } else context.drawImage(source, 0, 0, width, height)
    return raster(canvas)
  }
  function doubleCopyCover(producer, width, height) {
    const full = document.createElement('canvas')
    full.width = producer.width
    full.height = producer.height
    const context = full.getContext('2d', { willReadFrequently: true })
    if (!context)
      throw new Error('Real full-copy ImageData context unavailable')
    context.putImageData(
      new ImageData(producer.data, producer.width, producer.height),
      0,
      0
    )
    return copyCanvas(full, width, height, true)
  }
  function compare(a, b) {
    if (a.width !== b.width || a.height !== b.height)
      throw new Error('Equal-sized original rasters required')
    let total = 0,
      maximum = 0,
      changedPixels = 0
    for (let offset = 0; offset < a.data.length; offset += 4) {
      let changed = false
      for (let channel = 0; channel < 4; channel++) {
        const delta = Math.abs(
          a.data[offset + channel] - b.data[offset + channel]
        )
        total += delta
        maximum = Math.max(maximum, delta)
        changed ||= delta !== 0
      }
      if (changed) changedPixels++
    }
    return {
      pixels: a.width * a.height,
      changedPixels,
      meanAbsolute: total / a.data.length,
      maximum,
    }
  }
  function publicCapture(record) {
    const { pixels, ...result } = record
    return structuredClone(result)
  }
  function capture(label = 'frame', timeoutMs = 15000) {
    return captureSelected(null, label, timeoutMs)
  }
  function captureSources(
    sourceNames,
    label = 'frame',
    timeoutMs = 15000,
    resumeOutput = false
  ) {
    if (
      !Array.isArray(sourceNames) ||
      sourceNames.length < 1 ||
      sourceNames.length > 2 ||
      new Set(sourceNames).size !== sourceNames.length ||
      sourceNames.some((name) => !names.includes(name))
    )
      return Promise.reject(
        new Error('captureSources requires a unique nonempty A/B subset')
      )
    return captureSelected([...sourceNames], label, timeoutMs, resumeOutput)
  }
  async function captureSelected(
    sourceNames,
    label,
    timeoutMs,
    resumeOutput = false
  ) {
    assertLive()
    if (
      typeof label !== 'string' ||
      !label ||
      !Number.isFinite(timeoutMs) ||
      timeoutMs <= 0 ||
      timeoutMs > 120000
    )
      throw new Error('Invalid source capture label/timeout')
    await adapter.flush?.()
    assertLive()
    if (pending.size >= 8 || [...pending].some((row) => row.label === label))
      throw new Error('Source capture queue full or duplicate label')
    const selected = viewNames.filter((name) => {
      const view = viewFacts(name)
      return (
        view.mounted &&
        view.visible &&
        view.bufferWidth > 0 &&
        (sourceNames === null ||
          sourceNames.includes(model.views[name].source)) &&
        view.bufferHeight > 0
      )
    })
    const sources = sourceNames ?? [
      ...new Set(selected.map((name) => model.views[name].source)),
    ]
    if (
      sources.some(
        (source) =>
          !selected.some((name) => model.views[name].source === source)
      )
    )
      throw new Error(
        'Each selected capture source requires an actually intersecting mounted View'
      )
    if (!sources.length)
      throw new Error(
        'Source capture requires an actually intersecting mounted View'
      )
    return new Promise((resolve, reject) => {
      const record = {
          label,
          frames: {},
          producers: {},
          views: {},
          pixels: {},
        },
        releases = [],
        leases = []
      let finished = false,
        timer
      const finish = (error) => {
        if (finished) return
        finished = true
        clearTimeout(timer)
        pending.delete(request)
        for (const release of releases) release()
        for (const lease of leases) lease.release()
        if (error) reject(error)
        else {
          retained.delete(label)
          retained.set(label, record)
          while (retained.size > 16)
            retained.delete(retained.keys().next().value)
          resolve(publicCapture(record))
        }
      }
      const request = {
        label,
        cancel: () => finish(new Error('Source fixture teardown')),
      }
      pending.add(request)
      timer = setTimeout(
        () =>
          finish(
            new Error(
              'No genuine public Source frame before capture timeout: ' + label
            )
          ),
        timeoutMs
      )
      try {
        // These listeners are later than all mounted View bindings. Every pixel
        // read below remains inside this one genuine synchronous public loan.
        for (const name of sources)
          releases.push(
            handles[name].subscribeFrames((frame, token) => {
              if (finished || record.frames[name]) return
              try {
                const provenance = metadata(frame, token, name),
                  producer = copyCanvas(frame.canvas, frame.width, frame.height)
                record.frames[name] = provenance
                if (resumeOutput) {
                  const renderer = rendererForCanvas(frame.canvas)
                  record.resumedOutput = {
                    rendererId: renderer?.id,
                    defaultReturns: renderer?.defaultReturns,
                    ordinaryDefault:
                      renderer?.renderer.getRenderTarget() === null,
                    outputDefault:
                      renderer?.renderer.getOutputRenderTarget() === null,
                    pendingFramesAtLoan: handles[name].demand.pendingFrames,
                  }
                }
                record.producers[name] = {
                  width: producer.width,
                  height: producer.height,
                  png: producer.png,
                  provenance,
                }
                record.pixels[name] = producer
                for (const key of selected) {
                  if (model.views[key].source !== name) continue
                  const canvas = viewNode(key)?.querySelector('canvas')
                  if (!canvas?.width || !canvas.height)
                    throw new Error(
                      'View disappeared during synchronous frame capture'
                    )
                  const actual = copyCanvas(
                      canvas,
                      canvas.width,
                      canvas.height
                    ),
                    reference = copyCanvas(
                      frame.canvas,
                      canvas.width,
                      canvas.height,
                      true
                    )
                  // The new oracle takes the actual borrowed GPU canvas as its
                  // direct input, uses the same default context policy as View,
                  // and reads View itself without another Canvas2D full copy.
                  const directView = raster(canvas)
                  const directReference = copyCanvas(
                    frame.canvas,
                    canvas.width,
                    canvas.height,
                    true,
                    false
                  )
                  const doubleReference = doubleCopyCover(
                    producer,
                    canvas.width,
                    canvas.height
                  )
                  record.pixels[key] = actual
                  record.pixels[key + ':reference'] = reference
                  record.pixels[key + ':direct'] = directReference
                  record.pixels[key + ':direct-view'] = directView
                  record.pixels[key + ':double-copy'] = doubleReference
                  record.views[key] = {
                    width: actual.width,
                    height: actual.height,
                    png: actual.png,
                    referencePNG: reference.png,
                    provenance: { ...provenance },
                    copy: {
                      generation: copies[key].lastGeneration,
                      sequence: copies[key].lastSequence,
                    },
                    difference: compare(actual, reference),
                    directOracle: {
                      width: directReference.width,
                      height: directReference.height,
                      png: directReference.png,
                      viewPNG: directView.png,
                      provenance: {
                        ...provenance,
                        kind: 'direct-borrowed-canvas-cover',
                        context: 'default-2d',
                        input: 'original-borrowed-frame.canvas',
                        viewInput: 'live-view.canvas',
                      },
                      difference: compare(directView, directReference),
                    },
                    doubleCopyOracle: {
                      width: doubleReference.width,
                      height: doubleReference.height,
                      png: doubleReference.png,
                      provenance: {
                        ...provenance,
                        kind: 'producer-imagedata-cover',
                        input: 'producer-full-copy-imagedata',
                      },
                      difference: compare(directView, doubleReference),
                    },
                  }
                }
                if (sources.every((source) => record.frames[source])) finish()
              } catch (error) {
                base.report(error, 'synchronous public Source loan capture')
                finish(error)
              }
            })
          )
        // In the output-target case the first legal frame must satisfy the
        // existing leases. The capture only observes it, adding no demand.
        if (resumeOutput) restoreOutputTarget(true)
        else
          for (const name of sources) leases.push(handles[name].requestFrame())
      } catch (error) {
        finish(error)
      }
    })
  }
  function image(label) {
    const value = retained.get(label)
    if (!value) throw new Error('Unknown Source capture: ' + label)
    return publicCapture(value)
  }
  function imagePixels(label, target, reference = false) {
    const suffix =
      reference === true
        ? ':reference'
        : reference === false
          ? ''
          : ['direct', 'direct-view', 'double-copy'].includes(reference)
            ? ':' + reference
            : undefined
    if (suffix === undefined)
      throw new Error('Unknown source raster reference selector')
    const value = retained.get(label)?.pixels[target + suffix]
    if (!value) throw new Error('Unknown captured Source raster')
    return {
      width: value.width,
      height: value.height,
      data: Array.from(value.data),
    }
  }
  function difference(first, second, target) {
    const a = retained.get(first)?.pixels[target],
      b = retained.get(second)?.pixels[target]
    if (!a || !b)
      throw new Error('Two original captured Source rasters required')
    return compare(a, b)
  }
  function cleanupProtocolProbe(render = true) {
    const probe = protocolProbe
    if (!probe) return
    protocolProbe = null
    probe.armed = false
    try {
      probe.view?.release()
    } finally {
      try {
        if (probe.token) probe.handle.detachProducer(probe.token)
      } finally {
        try {
          probe.otherView?.release()
        } finally {
          try {
            probe.handle.dispose()
          } finally {
            probe.other.dispose()
          }
        }
      }
    }
    if (render) refresh()
  }
  function setupProtocolProbe() {
    assertLive()
    cleanupProtocolProbe(false)
    const probe = {
      protocolOnly: true,
      handle: nativeFactory({ label: 'protocol-only-native' }),
      other: coreFactory({ label: 'protocol-only-core' }),
      originalError: new Error(
        'Deliberate public producer demand callback failure'
      ),
      armed: false,
      invalidations: 0,
      demandCallbacks: 0,
      token: undefined,
      view: undefined,
      otherView: undefined,
    }
    protocolProbe = probe
    try {
      // This is exclusively a protocol exception probe: no Canvas, frame
      // publication, graphics readiness or A/B producer acceptance is involved.
      probe.token = probe.handle.attachProducer({
        invalidate() {
          probe.invalidations++
        },
        onDemandChange(demand) {
          probe.demandCallbacks++
          if (probe.armed && demand.visibleViews === 0)
            throw probe.originalError
        },
      })
      probe.view = probe.handle.attachView(true)
      probe.otherView = probe.other.attachView(true)
      refresh()
      return {
        protocolOnly: true,
        direct: { ...probe.handle.demand },
        other: { ...probe.other.demand },
      }
    } catch (error) {
      cleanupProtocolProbe(false)
      throw error
    }
  }
  function triggerProtocolProbe(method = 'release') {
    assertLive()
    if (!['release', 'setVisible'].includes(method))
      throw new Error('Unknown protocol probe method')
    const probe = protocolProbe
    if (!probe || probe.armed || probe.handle.demand.visibleViews !== 1)
      throw new Error('Set up a fresh protocol probe before triggering')
    const before = {
      direct: { ...probe.handle.demand },
      other: { ...probe.other.demand },
    }
    const otherDemand = probe.other.demand,
      otherState = probe.other.state
    const nativeFacts = () => {
      const observed = base.snapshot()
      return {
        renderers: observed.renderers.length,
        renderCalls: observed.metrics.renderCalls,
        glDraws: observed.metrics.glDraws,
        gpuSubmits: observed.metrics.gpuSubmits,
      }
    }
    const nativeBefore = nativeFacts()
    let caught
    probe.armed = true
    try {
      if (method === 'release') probe.view.release()
      else probe.view.setVisible(false)
    } catch (error) {
      caught = error
    }
    // Deliberately no refresh, reactive assignment, subscriber, cleanup or
    // detach here. Only the facade's rune bridge can update the keyed UI.
    return {
      protocolOnly: true,
      method,
      originalErrorPropagated: caught === probe.originalError,
      error: caught
        ? { name: caught.name, message: caught.message, stack: caught.stack }
        : null,
      before,
      after: {
        direct: { ...probe.handle.demand },
        other: { ...probe.other.demand },
      },
      otherSnapshotUnchanged:
        probe.other.demand === otherDemand && probe.other.state === otherState,
      invalidations: probe.invalidations,
      demandCallbacks: probe.demandCallbacks,
      nativeBefore,
      nativeAfter: nativeFacts(),
    }
  }
  function releaseSSR() {
    cleanupProtocolProbe(false)
    for (const release of subscriptions.splice(0)) release()
    for (const handle of Object.values(handles)) handle.dispose()
  }
  async function probeConsumerThrow(name) {
    const handle = handles[name]
    const attached = [...base.raw.scenes.values()].find(
      (row) => row.sourceName === name
    )
    if (!handle || !attached)
      throw Error('A live actual source context is required')
    const original = Object.assign(
      new Error('Deliberate public Core frame consumer exception'),
      { code: 'fixture-core-consumer' }
    )
    let calls = 0,
      propagated = false,
      release,
      lease
    const before = snapshot(),
      firstError = base.raw.errors.length
    const escaped = (event) => {
      if ((event.error ?? event.reason) === original) propagated = true
    }
    window.addEventListener('error', escaped)
    window.addEventListener('unhandledrejection', escaped)
    try {
      release = handle.subscribeFrames(() => {
        calls++
        release()
        throw original
      })
      lease = handle.requestFrame()
      const deadline = performance.now() + 15000
      while ((!calls || !propagated) && performance.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 25))
      const contains = (error) =>
        error === original ||
        (Array.isArray(error) && error.some(contains)) ||
        error?.cause === original
      return {
        originalErrorPropagated: propagated,
        calls,
        error: { message: original.message, stack: original.stack },
        before,
        during: snapshot(),
        expectedErrorIndices: base.raw.errors.flatMap((row, index) =>
          index >= firstError && contains(row.error) ? [index] : []
        ),
      }
    } finally {
      release?.()
      lease?.release()
      window.removeEventListener('error', escaped)
      window.removeEventListener('unhandledrejection', escaped)
    }
  }
  async function teardown() {
    if (teardownPromise) return teardownPromise
    teardownPromise = (async () => {
      stopped = true
      base.releaseHDR()
      base.releaseDisposal()
      const failures = []
      const safely = (callback) => {
        try {
          callback()
        } catch (error) {
          failures.push(error)
          base.report(error, 'Source fixture cleanup')
        }
      }
      for (const row of [...pending]) safely(row.cancel)
      safely(() => cleanupProtocolProbe(false))
      safely(() => restoreOutputTarget(false))
      base.releaseSourceInitialization()
      for (const row of reentrant.values())
        safely(() => {
          row.release?.()
          row.laterRelease?.()
          row.demandRelease?.()
          row.release = row.laterRelease = row.demandRelease = undefined
        })
      for (const id of requests.keys()) safely(() => cancelRequest(id))
      try {
        await base.teardown()
      } catch (error) {
        failures.push(error)
      } finally {
        for (const release of subscriptions.splice(0)) safely(release)
        for (const handle of Object.values(handles))
          safely(() => handle.dispose())
        observer?.disconnect()
        observerDisconnected = true
        base.releaseHDR()
        base.releaseDisposal()
        adapter.render = undefined
        adapter.flush = undefined
        adapter.commit = undefined
        adapter.failDuringViewCommit = undefined
      }
      const result = snapshot()
      if (failures.length)
        throw new AggregateError(
          failures,
          'Source teardown failed; native.errors retains original evidence'
        )
      return result
    })()
    return teardownPromise
  }
  return {
    model,
    handles,
    adapter,
    ssr,
    snapshot,
    setProducer,
    setOpaqueContent,
    inspectGradientFrustum,
    setView,
    mountObservers,
    observeView,
    setupProtocolProbe,
    triggerProtocolProbe,
    cleanupProtocolProbe,
    get protocolProbe() {
      return protocolProbe
    },
    requestFrame,
    cancelRequest,
    registerReentrant,
    removeReentrant,
    armOutputTarget,
    producerState,
    producerError,
    viewError,
    probeNativeFailure,
    nativeFailureEvidence,
    probeWebGLRestoration,
    scopedSourceProbe,
    waitForProbe,
    holdSourceInitialization: base.holdSourceInitialization,
    releaseSourceInitialization: base.releaseSourceInitialization,
    setRetiringReservation(callback) {
      retiringReservation = callback
    },
    probeConsumerThrow,
    failNative,
    capture,
    captureSources,
    image,
    imagePixels,
    difference,
    teardown,
    releaseSSR,
    report: base.report,
    makeObjects: () => base.makeObjects(false, false),
    attach(name, value) {
      const release = base.attach({ ...value, sourceName: name })
      const renderer = base.raw.renderers.find(
        (row) => row.renderer === value.renderer
      )
      if (!renderer)
        throw new Error('Actual producer renderer was not observed')
      if (!observations[name].rendererIds.includes(renderer.id))
        observations[name].rendererIds.push(renderer.id)
      return release
    },
    resetCreation(name) {
      handleFor(name)
      return setProducer(name, {
        canvas: {
          preserveDrawingBuffer:
            !model.producers[name].canvas.preserveDrawingBuffer,
        },
      })
    },
    disposeHandle(name) {
      assertLive()
      handleFor(name).dispose()
      return snapshot()
    },
    holdHDR: base.holdHDR,
    releaseHDR: base.releaseHDR,
    holdDisposal: base.holdDisposal,
    releaseDisposal: base.releaseDisposal,
    failHDR(name) {
      return setProducer(name, {
        canvas: { envBasePath: '/__actual_missing_native_hdr__/' },
      })
    },
  }
}

function sourceAppSource() {
  return String.raw`<script>
  import { flushSync, onMount, untrack, tick } from 'svelte'
  import { ShaderGradientView } from '@shadergradient/svelte'
  import SourceProducer from './SourceProducer.svelte'
  import ProtocolProbe from './ProtocolProbe.svelte'
  let { runtime } = $props()
  const session = untrack(() => runtime)
  const handles = session.handles
  const producers = ['A', 'B'], views = ['wide', 'tall', 'independent', 'late']
  let revision = $state(0), ready = $state(false)
  // Runtime patches replace only the selected entry. Preserve the untouched
  // producer's input identities instead of deep-cloning its public props.
  const model = $derived.by(() => { void revision; return { producers: { ...session.model.producers }, views: { ...session.model.views } } })
  const subscribed = $derived.by(() => { void revision; return Object.fromEntries(producers.map(name => [name, { state: { ...handles[name].state }, demand: { ...handles[name].demand } }])) })
  const protocol = $derived.by(() => { void revision; return session.protocolProbe })
  function watchView(node, name) { return session.observeView(node, name) }
  onMount(() => {
    session.adapter.render = () => { revision++ }
    session.adapter.flush = tick
    session.adapter.commit = flushSync
    const release = session.mountObservers()
    ready = true
    return () => { release(); session.adapter.render = undefined; session.adapter.flush = undefined; session.adapter.commit = undefined }
  })
</script>
<header data-source-surface="public"><h1>Packed public native Source / View</h1><p>Two caller-owned handles with equal labels; real native producers and Canvas2D Views.</p></header>
{#if protocol}{#key protocol.handle}<ProtocolProbe handle={protocol.handle} />{/key}{/if}
<nav>
  {#each producers as name (name)}
    <fieldset data-source-controls={name}><legend>{name}: {name === 'A' ? 'native reactive' : 'plain Core'}</legend>
      <button data-source-control={'producer-' + name} onclick={() => session.setProducer(name, { mounted: !model.producers[name].mounted })}>Mount/remove producer</button>
      <button data-source-control={'duplicate-' + name} onclick={() => session.setProducer(name, { duplicate: !model.producers[name].duplicate })}>Competing actual Source</button>
      <button data-source-control={'pause-' + name} onclick={() => session.setProducer(name, { gradient: { animate: model.producers[name].gradient.animate === 'on' ? 'off' : 'on' } })}>Pause/resume</button>
      <button data-source-control={'request-' + name} onclick={() => session.requestFrame(name)}>Request real frame</button>
      <button data-source-control={'reset-' + name} onclick={() => session.resetCreation(name)}>Rotate creation prop</button>
      <button data-source-control={'loss-' + name} onclick={() => session.failNative(name)}>Actual native loss</button>
      {#each ['width', 'height', 'pixelDensity', 'maxDimension'] as key (key)}<label>{key}<input type="number" value={model.producers[name][key]} onchange={event => session.setProducer(name, { [key]: Number(event.currentTarget.value) })}></label>{/each}
    </fieldset>
  {/each}
  <button data-source-control="hold-hdr" onclick={() => session.holdHDR()}>Hold genuine HDR response</button><button data-source-control="release-hdr" onclick={() => session.releaseHDR()}>Release HDR</button>
</nav>
<!-- A reads the actual rune getters directly, without revision/subscription data. -->
<output data-source-handle="A" data-source-factory="A" data-native-status={handles.A.state.status} data-native-generation={handles.A.state.generation} data-native-visible-views={handles.A.demand.visibleViews} data-native-pending-frames={handles.A.demand.pendingFrames}>{handles.A.state.status}:{handles.A.state.generation} views={handles.A.demand.visibleViews} requests={handles.A.demand.pendingFrames}</output>
<output data-source-handle="B" data-source-factory="B" data-native-status={subscribed.B.state.status} data-native-generation={subscribed.B.state.generation} data-native-visible-views={subscribed.B.demand.visibleViews} data-native-pending-frames={subscribed.B.demand.pendingFrames}>{subscribed.B.state.status}:{subscribed.B.state.generation} views={subscribed.B.demand.visibleViews} requests={subscribed.B.demand.pendingFrames}</output>
{#each producers as name (name)}
  <SourceProducer runtime={session} {name} producer={model.producers[name]} />
{/each}
{#each views as name, index (name)}
  {@const view = model.views[name]}
  <nav data-source-view-controls={name}><strong>{name}</strong>
    <button data-source-control={'view-mount-' + name} onclick={() => session.setView(name, { mounted: !view.mounted })}>Mount/remove View</button>
    <button data-source-control={'view-visible-' + name} onclick={() => session.setView(name, { visible: !view.visible })}>Move into/out of viewport</button>
    <button data-source-control={'view-rebind-' + name} onclick={() => session.setView(name, { source: view.source === 'A' ? 'B' : 'A' })}>Rebind A/B</button>
    {#each ['width', 'height', 'pixelDensity', 'maxDimension'] as key (key)}<label>{key}<input type="number" value={view[key]} onchange={event => session.setView(name, { [key]: Number(event.currentTarget.value) })}></label>{/each}
  </nav>
  {#if view.mounted}
    <div use:watchView={name} data-source-view={name} data-source-binding={view.source} style={'position:fixed;left:' + (view.visible ? (index % 2) * 500 + 'px' : '-100000px') + ';top:' + (view.visible ? 10 + Math.floor(index / 2) * 330 + 'px' : '0') + ';width:' + view.width + 'px;height:' + view.height + 'px;pointer-events:none;z-index:1'}>
      <ShaderGradientView source={handles[view.source]} pixelDensity={view.pixelDensity} maxDimension={view.maxDimension} style="width:100%;height:100%" onError={error => session.viewError(name, view.source, error)}>
        {#snippet fallback(state)}<div data-source-fallback={name} data-fallback={state.status}>{state.status}</div>{/snippet}
      </ShaderGradientView>
    </div>
  {/if}
{/each}
<div data-source-hydrated={ready}>SSR and hydration remain enabled.</div>
`
}

function sourceSceneSource() {
  return String.raw`<script>
  import { onMount, onDestroy, untrack } from 'svelte'
  import { T, useThrelte } from '@threlte/core'
  let { runtime, name } = $props()
  const session = untrack(() => ({ runtime, name }))
  const native = useThrelte()
  const objects = session.runtime.makeObjects()
  onDestroy(() => objects.dispose())
  onMount(() => session.runtime.attach(session.name, {
    renderer: native.renderer, scene: native.scene,
    camera: () => native.camera.current, invalidate: native.invalidate, objects,
  }))
</script>
{#each objects.objects as object (object.uuid)}<T is={object} dispose={false} />{/each}
`
}

function ssrSource() {
  return String.raw`import { render as renderSvelte } from 'svelte/server'
import App from './App.svelte'
import SourceApp from './SourceApp.svelte'
import { initialModel } from './model.js'
import { createRuntime } from './runtime.js'
import { createSourceRuntime } from './source-runtime.js'
export async function render(search) {
  const model = initialModel(search), base = createRuntime(model)
  const source = model.mode === 'source' ? createSourceRuntime(base, model) : null
  try {
    const result = await renderSvelte(source ? SourceApp : App, { props: { runtime: source ?? base } })
    return { body: result.body, head: result.head, state: model }
  } finally { source?.releaseSSR() }
}
export async function sourceIsolation() {
  const model = initialModel('?mode=source')
  const first = createSourceRuntime(createRuntime(model), model)
  const second = createSourceRuntime(createRuntime(model), model)
  try {
    const lease = first.handles.A.requestFrame()
    let mutation
    try {
      mutation = {
        firstPending: first.handles.A.demand.pendingFrames,
        sameRequestOtherPending: first.handles.B.demand.pendingFrames,
        secondPending: second.handles.A.demand.pendingFrames,
      }
    } finally { lease.release() }
    return {
      schemaVersion: 1,
      handlesDistinct: first.handles.A !== first.handles.B && second.handles.A !== second.handles.B,
      requestsDistinct: first.handles.A !== second.handles.A && first.handles.B !== second.handles.B,
      mutation,
      requests: [first.snapshot(), second.snapshot()],
      html: [
        (await renderSvelte(SourceApp, { props: { runtime: first } })).body,
        (await renderSvelte(SourceApp, { props: { runtime: second } })).body,
      ],
    }
  } finally { first.releaseSSR(); second.releaseSSR() }
}
`
}

function protocolProbeSource() {
  return String.raw`<script>
  let { handle } = $props()
</script>
<!-- This child has no revision prop, subscription, copied demand or UI bump.
     Only native factory rune getters can invalidate these render effects. -->
<output data-source-protocol-probe="demand" data-probe-visible-views={handle.demand.visibleViews} data-probe-pending-frames={handle.demand.pendingFrames}>{handle.demand.visibleViews}:{handle.demand.pendingFrames}</output>
`
}

function sourceProducerSource() {
  return String.raw`<script>
  import { untrack } from 'svelte'
  import { ShaderGradientSource } from '@shadergradient/svelte'
  import SourceScene from './SourceScene.svelte'
  let { runtime, name, producer } = $props()
  const session = untrack(() => ({ runtime, name }))
  const owner = $derived(producer.source)
  const source = $derived(session.runtime.handles[owner])
  // Each keyed producer has its own prop graph, callbacks and scene snippet.
  // Another handle's state/demand/UI revision cannot rewrite these inputs.
  // A producer prop is a parent-backed getter: it can become dirty on an
  // unrelated key's edit even when this entry is referentially unchanged.
  // Put equality barriers on the actual inputs before allocating the wrapper.
  const canvasOptions = $derived(producer.canvas)
  // Do not forward the broad parent-backed producer getter into SDK effects.
  // Actual gradient replacements still propagate; unchanged references do not.
  const gradient = $derived(producer.gradient)
  const rendererStateCallback = $derived.by(() => {
    const name = owner
    return state => session.runtime.producerState(name, state)
  })
  const canvasErrorCallback = $derived.by(() => {
    const name = owner
    return error => session.runtime.producerError(name, 'canvas', error)
  })
  const canvas = $derived({
    ...canvasOptions,
    onRendererState: rendererStateCallback,
    onError: canvasErrorCallback,
  })
  const sourceError = $derived.by(() => {
    const name = owner
    return error => session.runtime.producerError(name, 'source', error)
  })
  function boundaryError(error) { session.runtime.report(error, 'actual Source ' + session.name + ' boundary') }
  function duplicateError(error) { session.runtime.report(error, 'actual duplicate Source onError') }
  function duplicateBoundaryError(error) { session.runtime.report(error, 'actual duplicate Source ' + session.name + ' boundary') }
</script>
{#if producer.mounted}
  <svelte:boundary onerror={boundaryError}>
    {#snippet sourceContent()}
      {#key owner}<SourceScene runtime={session.runtime} name={owner} />{/key}
    {/snippet}
    <ShaderGradientSource data-source-producer={session.name} data-source-owner={owner} {source} {gradient} {canvas} width={producer.width} height={producer.height} pixelDensity={producer.pixelDensity} maxDimension={producer.maxDimension} onError={sourceError} children={sourceContent}>
      {#snippet fallback(state)}<div data-source-producer-fallback={session.name} data-fallback={state.status}>{state.status}</div>{/snippet}
    </ShaderGradientSource>
    {#snippet failed(error)}<pre data-source-error={session.name} role="alert">{error.stack ?? String(error)}</pre>{/snippet}
  </svelte:boundary>
  {#if producer.duplicate}
    <svelte:boundary onerror={duplicateBoundaryError}>
      <ShaderGradientSource data-source-duplicate={session.name} {source} {gradient} canvas={producer.canvas} onError={duplicateError} />
      {#snippet failed(error)}<pre data-source-duplicate-error={session.name} role="alert">{error.stack ?? String(error)}</pre>{/snippet}
    </svelte:boundary>
  {/if}
{/if}
`
}

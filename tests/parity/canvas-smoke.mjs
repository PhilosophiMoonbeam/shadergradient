// Preparation only. No processes, installs, builds, checks, browser or services.
// Parent: bun tests/parity/canvas-smoke.mjs --out /owned/empty/outside/repo
//   --core CORE.tgz --engine THREE_ENGINE.tgz --native SVELTE.tgz
//   --react REACT.tgz --vue VUE.tgz [--framework all|svelte|react|vue]
//   [--react-version 18.3.1|19.0.0|19.2.0] [--vue-peer-cell current|lower]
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
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

const names = {
  core: '@shadergradient/core',
  engine: '@shadergradient/three',
  native: '@shadergradient/svelte',
  react: '@shadergradient/react',
  vue: '@shadergradient/vue',
}
const json = (value) => JSON.stringify(value, null, 2) + '\n'

async function main() {
  const usage =
    'bun tests/parity/canvas-smoke.mjs --out EMPTY_OUTSIDE_WORKSPACE --core CORE.tgz --engine ENGINE.tgz --native SVELTE.tgz --react REACT.tgz --vue VUE.tgz [--framework all|svelte|react|vue] [--react-version 18.3.1|19.0.0|19.2.0] [--vue-peer-cell current|lower]'
  const args = new Map()
  const allowed = [
    '--out',
    '--core',
    '--engine',
    '--native',
    '--react',
    '--vue',
    '--framework',
    '--react-version',
    '--vue-peer-cell',
  ]
  for (let i = 2; i < process.argv.length; i += 2) {
    const key = process.argv[i]
    const value = process.argv[i + 1]
    if (
      !allowed.includes(key) ||
      !value ||
      value.startsWith('--') ||
      args.has(key)
    )
      throw new Error(usage)
    args.set(key, value)
  }
  for (const key of [
    '--out',
    '--core',
    '--engine',
    '--native',
    '--react',
    '--vue',
  ]) {
    if (!args.has(key)) throw new Error('Missing ' + key + '\n' + usage)
  }
  const framework = args.get('--framework') ?? 'all'
  if (!['all', 'svelte', 'react', 'vue'].includes(framework))
    throw new Error(usage)
  const selected =
    framework === 'all' ? ['svelte', 'react', 'vue'] : [framework]
  const reactVersion = args.get('--react-version') ?? '19.2.0'
  const fiberVersions = new Map([
    ['18.3.1', '8.18.0'],
    ['19.0.0', '9.0.4'],
    ['19.2.0', '9.8.2'],
  ])
  const fiberVersion = fiberVersions.get(reactVersion)
  const vuePeerCell = args.get('--vue-peer-cell') ?? 'current'
  if (
    !fiberVersion ||
    !['current', 'lower'].includes(vuePeerCell) ||
    (args.has('--vue-peer-cell') && !selected.includes('vue'))
  )
    throw new Error(usage)
  const vueVersion = vuePeerCell === 'lower' ? '3.5.22' : '3.5.45'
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
    throw new Error('Consumer output must be outside the workspace')

  // Read the real npm tar header/manifest, rather than trusting an extension or a
  // caller's label. No extraction, workspace aliases or subprocesses are needed.
  function packedManifest(bytes, input) {
    const tar = gunzipSync(bytes, { maxOutputLength: 128 * 1024 * 1024 })
    let manifest
    for (let offset = 0; offset + 512 <= tar.length; ) {
      const header = tar.subarray(offset, offset + 512)
      if (header.every((byte) => byte === 0)) break
      const text = (start, end) =>
        header.subarray(start, end).toString('utf8').replace(/\0.*$/s, '')
      const expected = parseInt(text(148, 156).trim(), 8)
      const sum = header.reduce(
        (total, byte, index) =>
          total + (index >= 148 && index < 156 ? 32 : byte),
        0
      )
      const size = parseInt(text(124, 136).trim(), 8)
      if (
        !Number.isSafeInteger(size) ||
        size < 0 ||
        expected !== sum ||
        offset + 512 + size > tar.length
      )
        throw new Error('Invalid npm tar header: ' + input)
      const name = (text(345, 500) ? text(345, 500) + '/' : '') + text(0, 100)
      if (name === 'package/package.json') {
        if (manifest || ![0, 48].includes(header[156]))
          throw new Error('Ambiguous package manifest: ' + input)
        manifest = JSON.parse(
          tar.subarray(offset + 512, offset + 512 + size).toString('utf8')
        )
      }
      offset += 512 + Math.ceil(size / 512) * 512
    }
    if (!manifest || typeof manifest.version !== 'string')
      throw new Error('Missing npm package manifest: ' + input)
    return manifest
  }
  const artifacts = {}
  for (const [key, name] of Object.entries(names)) {
    const input = await realpath(resolve(args.get('--' + key)))
    if (!(await stat(input)).isFile())
      throw new Error('Not a tarball file: ' + input)
    const bytes = await readFile(input)
    const manifest = packedManifest(bytes, input)
    if (manifest.name !== name)
      throw new Error(
        'Expected ' + name + ', received ' + manifest.name + ': ' + input
      )
    if (
      (key === 'react' || key === 'vue') &&
      selected.includes(key) &&
      !manifest.exports?.['./webgpu']
    )
      throw new Error(name + ' tarball does not export ./webgpu')
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    artifacts[key] = {
      input,
      name,
      version: manifest.version,
      sha256,
      filename: 'packed-' + key + '-' + sha256 + '.tgz',
    }
  }
  await mkdir(output, { recursive: true })
  if ((await readdir(output)).length)
    throw new Error(
      'Output must be an empty parent-owned directory; prepared consumers are never overwritten'
    )
  for (const artifact of Object.values(artifacts))
    await copyFile(artifact.input, join(output, artifact.filename))
  const pins = { three: '0.186.1', '@types/three': '0.186.0' }
  const dependencies = { three: pins.three }
  for (const key of [
    'core',
    'engine',
    ...selected.map((kind) => (kind === 'svelte' ? 'native' : kind)),
  ])
    dependencies[names[key]] = 'file:./' + artifacts[key].filename
  if (selected.includes('svelte'))
    Object.assign(dependencies, { svelte: '5.57.3', '@threlte/core': '8.6.1' })
  if (selected.includes('react'))
    Object.assign(dependencies, {
      react: reactVersion,
      'react-dom': reactVersion,
      '@react-three/fiber': fiberVersion,
    })
  if (selected.includes('vue'))
    Object.assign(dependencies, {
      vue: vueVersion,
      '@vue/server-renderer': vueVersion,
      '@tresjs/core': '5.10.1',
      '@vueuse/core': '15.0.0',
    })
  const overrides = { ...dependencies, ...pins }
  const config = {
    fixtureRevision: 2,
    generatorSha256: createHash('sha256')
      .update(await readFile(fileURLToPath(import.meta.url)))
      .digest('hex'),
    selected,
    artifacts,
    dependencies,
    reactVersion,
    fiberVersion,
    vuePeerCell,
    three: '0.186.1',
  }
  const files = {
    'package.json': json({
      name:
        'shadergradient-packed-canvas-' +
        framework +
        '-react-' +
        reactVersion.replaceAll('.', '-'),
      private: true,
      type: 'module',
      packageManager: 'bun@1.4.4',
      scripts: {
        dev: 'vite',
        build:
          'vite build && vite build --ssr ssr-entry.js --outDir dist-server',
        preview: 'vite preview',
        serve: 'node server.mjs',
      },
      dependencies,
      devDependencies: {
        vite: '8.2.1',
        '@types/three': pins['@types/three'],
        ...(selected.includes('svelte')
          ? { '@sveltejs/vite-plugin-svelte': '7.3.0' }
          : {}),
      },
      overrides,
    }),
    ...createCanvasAppFiles(config),
    'preparation.json': json({
      kind: 'preparation-only',
      fixtureRevision: 2,
      generatorSha256: config.generatorSha256,
      consumer: output,
      artifacts,
      selected,
      dependencies,
      execution:
        'No installs/builds/checks/SSR/browser performed. Parent owns all qualification and resources.',
      commands: [
        'bun install --linker isolated',
        'bun run build',
        'bun run serve --port PORT',
      ],
      peerQualification:
        'Before accepting install, parent must run the shared installed-peer gate over the actual isolated dependency graph, validating every required peer and every optional peer that is present against its resolved provider version/range. Bun install success alone is not strict-peer proof.',
      routes: selected.map((kind) => '/?framework=' + kind),
      hostRoutes: selected.flatMap((kind) =>
        ['foreign-classic', 'foreign-common'].map(
          (host) => '/?framework=' + kind + '&host=' + host
        )
      ),
      ssr: 'serve renders actual public Canvas with the real framework server renderer, then hydrates that exact model. Vite dev/preview alone are client-mount mode, not SSR evidence.',
      api: 'window.__canvas',
      operations: [
        'snapshot()',
        'set(patch)',
        'mount()',
        'unmount()',
        'reconfigure(patch)',
        "edit({scale,color,rotation},channel?:'host'|'sdk')",
        'invalidate()',
        'capture(label,timeoutMs)',
        'image(label)',
        'difference(first,second,{x,y,width,height})',
        'frameBoundaries(count)',
        'holdInitialization()',
        'releaseInitialization()',
        'lose()',
        'restoreGL()',
        'teardown()',
        'captureHost(label,timeoutMs)',
        'hostFacts()',
        'removeFirstConsumer()',
        'removeAllConsumers()',
        "selectRender({mode:'normal'|'offscreen-tail'|'postprocess'|'grain'|'throw'|'canvas-b-at-entry'|'canvas-b-in-pass'|'canvas-b-with-nested-a'|'canvas-conversion'}?) / releaseRender()",
        "setGrain({grain?:'on'|'off',grainBlending?:0..1})",
        "setNativeOutput({toneMapping:'none'|'aces',outputColorSpace:'linear-srgb'|'srgb'})",
        "configureRootCallback('nonextensible-inherited'|'readonly-own'|'readonly-own-nested-default'|'harden-current'|'reflag-current'|'newer-callback'|'accessor-own'|'saved-callback-after-tail')",
        'replaceHostRender() / restoreHostRender()',
        'installOpaqueHostRender() / restoreOpaqueHostRender()',
        'installNativeAfterRenderTail({sameRoot?:boolean}?) / restoreNativeAfterRenderTail()',
        'hostAction(request|replaceEnvironment|replaceCamera|moveControls|installOpaqueRender|restoreOpaqueRender|installNativeAfterRenderTail|restoreNativeAfterRenderTail|setNativeOutput|configureRootCallback,...args)',
        'set({host:owned|foreign-classic|foreign-common,sdkFirst,sdkSecond,postprocessing,hostDrive,fault:none|setup|render})',
      ],
      raw: 'raw returns real renderers, scene/camera/mesh/material/node identities, Errors and observations. snapshot is serializable. capture synchronously copies/reads/encodes only in a completed-frame notification (React/Vue), or immediately after a successful real native renderer.render return (Svelte). No retained borrowed canvas or asynchronous canvas-cache readback.',
      captureDemand:
        'capture registers its SDK image request before demanding one frame through the matching mounted public SDK lifecycle, preferring the selected-render consumer. edit(patch, sdk) uses that same public lifecycle, so explicit SDK edits, setGrain and SDK capture share a coordinator instead of also dirtying the foreign host driver. edit(patch) and edit(patch, host) preserve native-scene invalidation, as does captureHost. Without a mounted hook consumer, SDK demand keeps existing native invalidation. No pending-demand state, second clock, synthetic completion, or suppressed native frame is introduced.',
      observationOwnership:
        'Framework/app definitions preload before instrumentation or mount. raw.preInstrumentationGlobals retains the actual raf/cancel/warn/error/adapter function references captured before fixture hooks; dependency-owned import-time handlers are not overwritten on cleanup. disposeCalls observes the actual instance implementation captured by renderer ownership, not a required call to native super.dispose. disposeSettled counts fulfillment only; disposeRejected/disposeThrew preserve actual failures. Native context requests are forwarded only when initialization itself requests them; no probe pre-acquires a context.',
      resourceOwnership:
        'raw.records[].resources[].ownedDisposables inventories actual allocation-time native Mesh/geometry/material/Scene identities and captured callable methods before framework primitive flags can shadow them. Snapshot renderers[].ownedDisposables retains id/type/role/method/calls/outcome/events; resourceDisposals records genuine native event target IDs, with nativeTarget references only in raw data. All captured methods are invoked once with their original receivers; event taps remain installed through disposal. disposed is set only after actual calls and listener cleanup complete; native exceptions remain recorded and rethrown. Official QuadMesh shared geometry/camera are borrowed: their real dispose-event taps are observed and removed, never disposed by the fixture.',
      leaseRegressionSeams:
        'Selected offscreen-tail performs a real default root draw then an owned RenderTarget draw. Selected postprocess renders the actual root to an owned target, then a real texture-sampling native QuadMesh with its different camera to physical default output. Selected throw is an actual consumer Error. Opaque host rendering forwards only to its owned offscreen target. Native after-render reentry forwards the root Scene callback, then genuinely renders a different owned scene offscreen while the outer native invocation is pending. All paths restore prior targets in finally. Native observations retain monotonic entry tickets, nesting parents/depths and entry/return/throw order; an older outer return is not labeled newer native work. Callback ownership is restored only if still owned, never over a newer host callback. raw/snapshot selectedRenders, nativeAfterRenderTails and renderTargets retain actual native call/dispose provenance, not acceptance results. Tres notifySuccess is counted only when actually invoked; no fixture rule suppresses a swallowed SDK exception.',
      grainRegressionSeam:
        'Selected grain calls the real public @shadergradient/three createGrain with the actual native scene/renderer, live camera/public size and a fixture-owned structural ManagedSceneLease, following engine-smoke. It does not access SDK-private scene context or qualify managed exclusion. Grain on uses its real RenderPipeline/PassNode: the nested offscreen scene pass precedes final outer-quad physical output. Off calls the same public handle without appending a second raw render. setGrain calls actual update then explicit lifecycle invalidation; no second driver/clock. Original native GPUQueue.submit and GL draw calls retain their bytes/results and record actual invocation, public targets, real GL framebuffer binding and shared event order. Completion receipts freeze that native-work chronology inside the real loan. The owned original GrainHandle.dispose is invoked once after releasing replacement; only actual native targets encountered during rendering receive disposal-event observers, removed after that call. No private pipeline access, fabricated target disposal or acceptance claim.',
      sameRootReentrySeam:
        'installNativeAfterRenderTail({sameRoot:true}) borrows the exact root Scene/camera/children and renders them into its owned target inside the native root callback. Its guard still forwards the true prior callback but permits no second tail. Native guarded-callback observations retain actual receiver/scene/camera/current native invocation/targets. No extra Scene/geometry/material is allocated or disposed; conditional callback restoration and target retirement remain owner-scoped.',
      nativeTailRetirementSeam:
        'restoreNativeAfterRenderTail deactivates the captured forwarder before disposing its exact owned target/objects, even when an SDK or newer host callback currently wraps it. A blocked property restore never overwrites that owner; the inert callable only forwards its original receiver/arguments and cannot access retired targets. A later restore retries property ownership independently of already-completed resource retirement. saved-callback-after-tail acquisition is transactional, registers native resources as acquired, and preserves the original setup exception after conditional cleanup.',
      nativeCallbackSeam:
        'Root callbacks are observed on the actual bound host Scene before SDK mounting through an instance-only inherited callable that forwards the original callback. snapshot.rootCallbacks uses the runtime identity ledger, actual own descriptors/extensibility and at most 256 native callback events per root; phase baseline/newer-callback identifies the invoked host callable, target is the actual fourth callback argument (null for classic/default). Setup-only nonextensible-inherited/readonly-own retain that baseline. After a real SDK frame, harden-current keeps the current exact function while making its own data slot nonconfigurable/writable and flipping enumerable. newer-callback forwards only baseline, never the SDK hook. Both operations return current descriptor facts without rendering. setNativeOutput writes public r186 renderer constants and returns actual renderer/toneMapping/outputColorSpace values, not requested aliases. Newer output/callback ownership survives SDK-only unmount and is conditionally retired only with the fixture host.',
      nativeAccessorSeam:
        'accessor-own installs a genuine getter-only host callback before SDK mounting or after initial SDK callback handover. Every getter read increments snapshot.rootCallbacks[].accessorReads: odd reads return baseline, even reads return a genuine accessor-alternate callable that records its event then forwards baseline with the unchanged arguments/receiver. Descriptor inspection, operation results, snapshots and teardown never invoke callback getters; currentCallback is null for an effective accessor and ownDescriptor records actual getter/setter identities.',
      nativeEnclosingSeam:
        'readonly-own-nested-default retains the nonwritable actual root callback while a guarded genuine root onBeforeRender forwards the original callback and renders its fixture-owned auxiliary Scene to default output before the enclosing root draws. rootCallbacks[].nestedDefault records bounded before-callback/nested-default/outer-return events with actual native invocation/parent IDs, targets and outcomes; outer-return comes from the existing native render-return/throw observation, not a synthetic frame. Auxiliary Scene/mesh/geometry/material identities use the existing owned-resource inventory, retire exactly once with the host, and do not become SDK-owned. Both native targets and callback ownership are restored conditionally; no additional render driver is installed.',
      nativeSavedCallbackSeam:
        'saved-callback-after-tail captures the actual current own DATA callback only after a genuine SDK frame, without evaluating an accessor. Its genuine host wrapper preserves the descriptor, renders a fixture-owned auxiliary Scene into an owned offscreen target, restores both native targets, then invokes the saved callable with the exact original receiver/arguments. Existing root callback events mark saved-tail-entry/saved-callback; savedCallbackTail reports actual callback/scene/target identities, counters and owned-resource IDs, while existing native observations prove final-default then offscreen chronology. SDK-only unmount does not retire the newer host wrapper. Fixture retirement conditionally replaces only its own wrapper with native baseline, never reinstalls a retired SDK hook, and disposes its owned resources exactly once.',
      limitations: [
        'Revision 2 adds genuine foreign-host cases, not acceptance results. Svelte classic explicitly mounts real public external ShaderGradient solely to activate its SDK borrowed bridge; common Gradient/Mesh remains excluded as unported M3.3.',
        'Svelte has no public SDK lifecycle hook in this pack wave: useThrelte supplies real context and forwarded native render completion, not SDK frame-loan evidence. Native useTask activity is explicitly fixture-owned and is not proof of SDK registerWork gating.',
        'React/Vue temporal work uses public registerWork and final copies use public subscribeAfterRender.',
        'React modern hooks reject classic WebGLRenderer by public contract. foreign-classic keeps its real native host/sibling live while a local boundary records that actual unsupported-renderer error. No classic React modern success is asserted.',
        'Host final captures and SDK completed-frame captures are separate channels. A foreign RenderPipeline ScenePass plus final quad (or classic EffectComposer) is genuine output; arbitrary foreign/offscreen work must not be interpreted as SDK-ready output.',
        'r186 ScenePass updates once per native renderer animation frame. Cross real frameBoundaries between causal pipeline captures; the fixture does not add a second driver or synthetic pass-cache invalidation.',
        'hostFacts includes host-controlled camera/environment/control/render identities, selected-path observations and disposals. React foreign-common contains two independent public-hook consumers with layout-time invalidation/work registration before passive bridge retention.',
        'Initialization hold forwards the real native requestAdapter result/error after release; unavailable WebGPU cannot be held. Actual initialization rejection requires a real browser/backend failure, not a fabricated scenario button.',
        'Automatic commonGL must be qualified in a real null-adapter browser; backend=webgl2 is a separate forced-fallback cell.',
        'Snapshots/counters/raw image differences are observations, never automatic acceptance. Parent must inspect causal pixels/regions, native draws, exact identities, transitions and retired schedulers.',
      ],
      ownership:
        'Parent owns this output directory, server and cache. Shared Bun download cache permitted; never share node_modules across React18/Fiber8 and React19/Fiber9 cells. teardown restores every fixture descriptor/listener only after observed retirement; failures remain observable.',
    }),
  }
  for (const [name, content] of Object.entries(files))
    await writeFile(join(output, name), content, { flag: 'wx' })
  console.log(
    json({ prepared: output, artifacts, selected, dependencies, executed: [] })
  )
}

export function createCanvasAppFiles(
  config,
  { vueServerRenderer = '@vue/server-renderer' } = {}
) {
  const { selected } = config
  const appImports = selected
    .map((kind) =>
      kind === 'svelte'
        ? "import SvelteApp from './SvelteApp.svelte'\nimport { render as renderSvelte } from 'svelte/server'"
        : kind === 'react'
          ? "import { ReactApp } from './ReactApp.js'\nimport React from 'react'\nimport { renderToString } from 'react-dom/server'"
          : `import { VueApp } from './VueApp.js'\nimport { createSSRApp } from 'vue'\nimport { renderToString as renderVue } from '${vueServerRenderer}'`
    )
    .join('\n')
  const renderBranches = selected
    .map((kind) =>
      kind === 'svelte'
        ? "if (kind === 'svelte') { const result = await renderSvelte(SvelteApp, { props: { runtime } }); return { body: result.body, head: result.head } }"
        : kind === 'react'
          ? "if (kind === 'react') return { body: renderToString(React.createElement(ReactApp, { runtime })), head: '' }"
          : "if (kind === 'vue') return { body: await renderVue(createSSRApp(VueApp, { runtime })), head: '' }"
    )
    .join('\n  ')
  const files = {
    'fixture-config.json': json(config),
    'vite.config.mjs':
      "import { defineConfig } from 'vite'\n" +
      (selected.includes('svelte')
        ? "import { svelte } from '@sveltejs/vite-plugin-svelte'\n"
        : '') +
      "export default defineConfig({ appType: 'mpa', cacheDir: '.cache/vite', plugins: [" +
      (selected.includes('svelte') ? 'svelte()' : '') +
      "], resolve: { dedupe: ['three', 'svelte', 'react', 'react-dom', 'vue'] }, ssr: { noExternal: " +
      JSON.stringify([...Object.values(names), '@threlte/core']) +
      " }, server: { host: '127.0.0.1', strictPort: true }, preview: { host: '127.0.0.1', strictPort: true } })\n",
    'index.html':
      '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Packed native Canvas only</title><!--app-head--><style>body{margin:0;background:#18202b;color:white;font:14px system-ui}button{margin:4px;padding:8px}#app{min-height:1px}.fallback{position:absolute;inset:0;background:#27344a}.stage{position:relative}canvas{display:block}</style></head><body><div id="app" data-ssr="false"><!--app-html--></div><script id="fixture-state" type="application/json">null</script><script type="module" src="/entry-client.js"></script></body></html>\n',
    'model.js': modelSource(),
    'runtime.js': `import { Mesh, BoxGeometry, MeshBasicNodeMaterial, MeshNormalNodeMaterial, QuadMesh, CanvasTarget, Color, WebGPURenderer, RenderTarget, NoToneMapping, ACESFilmicToneMapping, LinearSRGBColorSpace, SRGBColorSpace, REVISION } from 'three/webgpu'\nimport { MeshBasicMaterial, MeshNormalMaterial, WebGLRenderTarget } from 'three'\nimport { normalView, texture, uniform, vec4 } from 'three/tsl'\nimport { createGrain } from '@shadergradient/three'\nimport { config, defaults } from './model.js'\nexport const createRuntime = ${createRuntime.toString()}\n`,
    'entry-client.js': clientEntry(selected),
    'ssr-entry.js': `import { createRuntime } from './runtime.js'\nimport { initialModel, selectFramework } from './model.js'\n${appImports}\nexport async function render(search) {\n  const kind = selectFramework(search)\n  const model = initialModel(search)\n  const runtime = createRuntime(model)\n  const rendered = await renderApp(kind, runtime)\n  return { ...rendered, state: { kind, model } }\n}\nasync function renderApp(kind, runtime) {\n  ${renderBranches}\n  throw new Error('Framework not prepared: ' + kind)\n}\n`,
    'server.mjs': serverSource(),
    'host.js': hostSource(),
  }
  if (selected.includes('react')) files['ReactApp.js'] = reactApp()
  if (selected.includes('vue')) files['VueApp.js'] = vueApp()
  if (selected.includes('svelte')) {
    files['SvelteApp.svelte'] = svelteApp()
    files['SvelteFixture.svelte'] = svelteFixture()
    files['SvelteScene.svelte'] = svelteScene()
    files['SvelteHost.svelte'] = svelteHost()
    files['SvelteHostContext.svelte'] = svelteHostContext()
  }
  return files
}

function createRuntime(initial = {}) {
  const model = { ...defaults, ...initial }
  const adapter = { render: () => {}, unmount: async () => {} }
  const errors = [],
    states = [],
    stateEvents = [],
    events = [],
    records = [],
    images = new Map(),
    pendingImages = new Set()
  const restores = [],
    cleanups = [],
    holds = new Set(),
    rafPending = new Set()
  const hosts = [],
    consumers = [],
    retirements = []
  const selectedRenders = [],
    renderTargets = []
  const ids = new WeakMap()
  const preInstrumentationGlobals = {}
  const observedDisposeInstances = new WeakSet()
  const disposeImplementations = new WeakMap()
  const disposeDepth = new WeakMap()
  let nextId = 0,
    installed = false,
    tornDown = false,
    held = false,
    current,
    renderingGrain,
    sequence = 0
  const metrics = {
    rafRequested: 0,
    rafExecuted: 0,
    rafCancelled: 0,
    renderCalls: 0,
    renderReturns: 0,
    renderThrows: 0,
    submitted: 0,
    glDraws: 0,
    glClears: 0,
    workTicks: 0,
    completed: 0,
    hostCompleted: 0,
  }
  const id = (object) =>
    object && (typeof object === 'object' || typeof object === 'function')
      ? ids.has(object)
        ? ids.get(object)
        : (ids.set(object, ++nextId), nextId)
      : null
  function serializeError(error) {
    const seen = new WeakSet()
    function visit(value) {
      if (value == null) return value
      if (typeof value !== 'object' && typeof value !== 'function')
        return { message: String(value) }
      if (seen.has(value))
        return { message: '[Circular cause; original retained in raw.errors]' }
      seen.add(value)
      return {
        name: value.name,
        message: value.message ?? String(value),
        code: value.code,
        stack: value.stack,
        cause: value.cause && visit(value.cause),
      }
    }
    return visit(error)
  }
  function report(error, origin) {
    errors.push({
      error,
      origin,
      at: typeof performance === 'undefined' ? 0 : performance.now(),
    })
  }
  function event(type, detail = {}) {
    if (events.length === 1024) events.shift()
    events.push({ type, ...detail, at: performance.now() })
  }
  function patch(target, key, make) {
    if (!target || typeof target[key] !== 'function')
      throw new Error('Cannot forward native API ' + key)
    const descriptor = Object.getOwnPropertyDescriptor(target, key)
    const original = target[key]
    const forwarded = make(original)
    Object.defineProperty(target, key, {
      configurable: true,
      writable: true,
      enumerable: descriptor?.enumerable ?? false,
      value: forwarded,
    })
    restores.push(() => {
      // Never silently overwrite an intervening consumer mutation.
      if (target[key] !== forwarded) {
        report(
          new Error('Descriptor changed before fixture cleanup: ' + key),
          'cleanup'
        )
        return
      }
      if (descriptor) Object.defineProperty(target, key, descriptor)
      else delete target[key]
    })
  }
  function listen(target, type, listener) {
    target.addEventListener(type, listener)
    cleanups.push(() => target.removeEventListener(type, listener))
  }
  function recordFor(renderer) {
    let record = records.find((item) => item.renderer === renderer)
    if (!record) {
      record = {
        renderer,
        id: id(renderer),
        initCalls: 0,
        initResolved: 0,
        initRejected: [],
        disposeCalls: 0,
        disposeSettled: 0,
        disposeRejected: 0,
        disposeThrew: 0,
        disposeObservations: [],
        contextAcquisitions: [],
        contextObserved: false,
        disposalPromises: [],
        nativeInstalled: false,
        renderCalls: 0,
        renderReturns: 0,
        renderThrows: 0,
        renderDefaultCalls: 0,
        renderDefaultReturns: 0,
        renderTargetCalls: 0,
        renderTargetReturns: 0,
        renderOutputTargetCalls: 0,
        renderOutputTargetReturns: 0,
        submitted: 0,
        glDraws: 0,
        glClears: 0,
        loops: [],
        lost: [],
        resources: [],
        renderObservations: [],
        renderInvocationSequence: 0,
        renderObservationOrder: 0,
        renderActive: [],
        nativeWorkSequence: 0,
        nativeWorkObservations: [],
      }
      records.push(record)
    }
    return record
  }
  function observeRender(original, publishOwnedNative = false) {
    return function (...args) {
      const record = recordFor(this)
      const target = this.getRenderTarget()
      const outputTarget = this.getOutputRenderTarget?.() ?? null
      const defaultTarget = target === null && outputTarget === null
      record.renderCalls++
      metrics.renderCalls++
      if (defaultTarget) record.renderDefaultCalls++
      if (target !== null) record.renderTargetCalls++
      if (outputTarget !== null) record.renderOutputTargetCalls++
      const observed = {
        sequence: ++record.renderInvocationSequence,
        depth: record.renderActive.length + 1,
        parent: record.renderActive.at(-1) ?? null,
        enteredOrder: ++record.renderObservationOrder,
        scene: id(args[0]),
        camera: id(args[1]),
        renderTarget: id(target),
        outputRenderTarget: id(outputTarget),
        outcome: 'entered',
      }
      if (record.renderObservations.length === 512)
        record.renderObservations.shift()
      record.renderObservations.push(observed)
      record.renderActive.push(observed.sequence)
      if (renderingGrain?.renderer === this) {
        try {
          observeGrainInvocation(
            renderingGrain,
            observed,
            args[0],
            args[1],
            target,
            outputTarget
          )
        } catch (error) {
          renderingGrain.observerErrors.push(error)
          report(error, 'public grain native observation')
        }
      }
      let result
      try {
        result = Reflect.apply(original, this, args)
      } catch (error) {
        record.renderThrows++
        metrics.renderThrows++
        observed.outcome = 'threw'
        observed.threwOrder = ++record.renderObservationOrder
        observed.error = error
        record.fixtureRenderOutcome?.(observed)
        throw error
      } finally {
        record.renderActive.pop()
      }
      observed.outcome = 'returned'
      observed.returnedOrder = ++record.renderObservationOrder
      record.renderReturns++
      metrics.renderReturns++
      if (defaultTarget) record.renderDefaultReturns++
      if (target !== null) record.renderTargetReturns++
      if (outputTarget !== null) record.renderOutputTargetReturns++
      record.fixtureRenderOutcome?.(observed)
      if (
        publishOwnedNative &&
        current?.renderer === this &&
        !current.lifecycle &&
        model.host === 'owned'
      )
        complete(
          {
            canvas: this.domElement,
            width: this.domElement.width,
            height: this.domElement.height,
            sequence: ++sequence,
          },
          'forwarded native render returned'
        )
      return result
    }
  }
  function observeNativeWork(record, kind, original, receiver, args, gl) {
    const observed = {
      sequence: ++record.nativeWorkSequence,
      order: ++record.renderObservationOrder,
      kind,
      invocation: record.renderActive.at(-1) ?? null,
      renderTarget: id(record.renderer.getRenderTarget()),
      outputRenderTarget: id(record.renderer.getOutputRenderTarget?.() ?? null),
      outcome: 'entered',
    }
    if (gl) {
      try {
        observed.canvas = id(gl.canvas)
        observed.framebuffer = id(gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING))
      } catch (error) {
        observed.bindingError = error
        report(error, 'native GL binding observation')
      }
    }
    if (record.nativeWorkObservations.length === 512)
      record.nativeWorkObservations.shift()
    record.nativeWorkObservations.push(observed)
    if (renderingGrain?.renderer === record.renderer) {
      if (renderingGrain.nativeWork.length === 512)
        renderingGrain.nativeWork.shift()
      renderingGrain.nativeWork.push(observed)
    }
    try {
      const result = Reflect.apply(original, receiver, args)
      observed.outcome = 'returned'
      observed.returnedOrder = ++record.renderObservationOrder
      return result
    } catch (error) {
      observed.outcome = 'threw'
      observed.threwOrder = ++record.renderObservationOrder
      observed.error = error
      throw error
    }
  }
  function nativeWorkSnapshot(work) {
    return {
      ...work,
      error: work.error && serializeError(work.error),
      bindingError: work.bindingError && serializeError(work.bindingError),
    }
  }
  function nativeReceipt(record) {
    const work = record.nativeWorkObservations.at(-1)
    return {
      nativeInvocationSequence: record.renderInvocationSequence,
      nativeObservationOrder: record.renderObservationOrder,
      nativeWorkSequence: record.nativeWorkSequence,
      nativeWork: work ? nativeWorkSnapshot(work) : null,
    }
  }
  function sampleOutput(session = current, lifecycle = session.lifecycle) {
    const { record } = session
    const state = lifecycle.rendererState
    const host = hosts.findLast((entry) => entry.renderer === session.renderer)
    return {
      renderer: record.id,
      status: state.status,
      generation: state.generation,
      completed: metrics.completed,
      ready: states.filter((state) => state.status === 'ready').length,
      calls: record.renderCalls,
      returns: record.renderReturns,
      defaultReturns: record.renderDefaultReturns,
      outputReturns: record.renderOutputTargetReturns,
      loopActive: host?.loopIsActive?.(),
      loopBefore: host?.path.nativeLoopBefore,
      loopAfter: host?.path.nativeLoopAfter,
      hostSuccesses: host?.path.nativeRenderSuccesses,
      ...nativeReceipt(record),
    }
  }
  function createSelectedGrain(consumer, session) {
    const grain = {
      renderer: session.renderer,
      consumer,
      settings: { grain: 'on', grainBlending: 0.5 },
      updateCalls: 0,
      renderCalls: 0,
      renderReturns: 0,
      renderThrows: 0,
      disposeCalls: 0,
      disposeOutcome: 'pending',
      leaseActive: true,
      leaseReleaseCalls: 0,
      observedTargets: [],
      nativeInvocations: [],
      nativeWork: [],
      renderErrors: [],
      observerErrors: [],
    }
    // This fixture owns its ordinary native scene composition. This is the same
    // public structural ManagedSceneLease used by engine-smoke, not access to
    // an SDK-private scene context or a claim about managed-scene exclusion.
    grain.lease = {
      scene: session.scene,
      owner: Symbol('packed-canvas-public-grain'),
      get active() {
        return grain.leaseActive
      },
      release() {
        grain.leaseReleaseCalls++
        grain.leaseActive = false
      },
    }
    grain.handle = createGrain({
      renderer: session.renderer,
      lease: grain.lease,
      camera: () => session.camera(),
      size: () => consumer.lifecycle.size,
      settings: () => grain.settings,
    })
    grain.capturedUpdate = grain.handle.update
    grain.capturedRender = grain.handle.render
    grain.capturedDispose = grain.handle.dispose
    return grain
  }
  function observeGrainInvocation(
    grain,
    observation,
    scene,
    camera,
    renderTarget,
    outputRenderTarget
  ) {
    if (grain.nativeInvocations.length === 512) grain.nativeInvocations.shift()
    grain.nativeInvocations.push({
      observation,
      scene,
      camera,
      renderTarget,
      outputRenderTarget,
    })
    for (const target of [renderTarget, outputRenderTarget]) {
      if (
        !target ||
        grain.observedTargets.some((entry) => entry.target === target)
      )
        continue
      // Observe the actual public native target before the original render
      // acquires GPU storage. Never read Engine-private pass/pipeline fields or
      // call dispose on a target owned by the public GrainHandle.
      const entry = {
        id: id(target),
        target,
        width: target.width,
        height: target.height,
        disposeMethod: id(target.dispose),
        disposeEvents: 0,
        disposeEventIds: [],
        listenerRemoved: false,
      }
      entry.listener = (event) => {
        entry.disposeEvents++
        entry.disposeEventIds.push(id(event.target))
      }
      target.addEventListener('dispose', entry.listener)
      grain.observedTargets.push(entry)
    }
  }
  function renderSelectedGrain(grain, delta) {
    const previous = renderingGrain
    renderingGrain = grain
    grain.renderCalls++
    try {
      const result = Reflect.apply(grain.capturedRender, grain.handle, [delta])
      grain.renderReturns++
      return result
    } catch (error) {
      grain.renderThrows++
      grain.renderErrors.push(error)
      throw error
    } finally {
      renderingGrain = previous
    }
  }
  function retireSelectedGrain(grain) {
    if (!grain || grain.disposeCalls) return
    grain.disposeCalls++
    let failure, result
    try {
      result = Reflect.apply(grain.capturedDispose, grain.handle, [])
      grain.disposeOutcome = 'fulfilled'
    } catch (error) {
      grain.disposeOutcome = 'threw'
      grain.disposeError = failure = error
    }
    try {
      if (grain.leaseActive) grain.lease.release()
    } catch (error) {
      grain.observerErrors.push(error)
    }
    for (const entry of grain.observedTargets) {
      try {
        entry.target.removeEventListener('dispose', entry.listener)
        entry.listenerRemoved = true
      } catch (error) {
        grain.observerErrors.push(error)
      }
    }
    if (failure && grain.observerErrors.length)
      throw new AggregateError(
        [failure, ...grain.observerErrors],
        'Public grain disposal and observer cleanup failed'
      )
    if (failure) throw failure
    if (grain.observerErrors.length)
      throw new AggregateError(
        grain.observerErrors,
        'Public grain observer cleanup failed'
      )
    return result
  }
  function setGrain(options) {
    if (
      !options ||
      typeof options !== 'object' ||
      Array.isArray(options) ||
      !Object.keys(options).length ||
      Object.keys(options).some(
        (key) => !['grain', 'grainBlending'].includes(key)
      ) ||
      ('grain' in options && !['on', 'off'].includes(options.grain)) ||
      ('grainBlending' in options &&
        (!Number.isFinite(options.grainBlending) ||
          options.grainBlending < 0 ||
          options.grainBlending > 1))
    )
      throw new Error(
        'setGrain requires grain:on|off and/or grainBlending in [0,1]'
      )
    const selected = selectedRenders.findLast(
      (entry) => entry.lease === 'active' && entry.grain
    )
    if (!selected) throw new Error('No active public grain replacement')
    const grain = selected.grain
    Object.assign(grain.settings, options)
    grain.updateCalls++
    try {
      Reflect.apply(grain.capturedUpdate, grain.handle, [])
    } catch (error) {
      report(error, 'public grain update')
      throw error
    }
    grain.consumer.lifecycle.invalidate()
  }
  function grainSnapshot(grain) {
    return {
      handle: id(grain.handle),
      renderer: id(grain.renderer),
      scene: id(grain.lease.scene),
      environment: id(grain.lease.scene.environment),
      leaseActive: grain.lease.active,
      leaseReleaseCalls: grain.leaseReleaseCalls,
      settings: { ...grain.settings },
      updateMethod: id(grain.capturedUpdate),
      renderMethod: id(grain.capturedRender),
      disposeMethod: id(grain.capturedDispose),
      updateCalls: grain.updateCalls,
      renderCalls: grain.renderCalls,
      renderReturns: grain.renderReturns,
      renderThrows: grain.renderThrows,
      disposeCalls: grain.disposeCalls,
      disposeOutcome: grain.disposeOutcome,
      disposeError: grain.disposeError && serializeError(grain.disposeError),
      renderErrors: grain.renderErrors.map(serializeError),
      observerErrors: grain.observerErrors.map(serializeError),
      observedTargets: grain.observedTargets.map(
        ({ target, listener, ...entry }) => ({
          ...entry,
          width: target.width,
          height: target.height,
          disposeEventIds: [...entry.disposeEventIds],
        })
      ),
      nativeInvocations: grain.nativeInvocations.map(({ observation }) => ({
        ...observation,
        error: observation.error && serializeError(observation.error),
      })),
      nativeWork: grain.nativeWork.map(nativeWorkSnapshot),
    }
  }
  function createRenderTarget(renderer, role) {
    if (
      ![
        'selected-offscreen-tail',
        'selected-output-target',
        'selected-postprocess',
        'opaque-host',
        'native-after-render-tail',
        'saved-callback-after-tail',
      ].includes(role)
    )
      throw new Error('Unknown fixture RenderTarget owner')
    const width = Math.max(1, renderer.domElement.width)
    const height = Math.max(1, renderer.domElement.height)
    const target = renderer.isWebGLRenderer
      ? new WebGLRenderTarget(width, height)
      : new RenderTarget(width, height)
    target.texture.name = 'fixture-' + role
    const capturedDispose = target.dispose
    const record = {
      id: id(target),
      role,
      renderer: id(renderer),
      width,
      height,
      target,
      disposeMethod: id(capturedDispose),
      disposeCalls: 0,
      disposeEvents: 0,
      disposeEventIds: [],
      disposeEventTargets: [],
      disposed: false,
      outcome: 'live',
    }
    const listener = (event) => {
      record.disposeEvents++
      record.disposeEventIds.push(id(event.target))
      record.disposeEventTargets.push(event.target)
    }
    target.addEventListener('dispose', listener)
    record.dispose = () => {
      if (record.disposeCalls) return
      record.disposeCalls++
      try {
        const result = Reflect.apply(capturedDispose, target, [])
        record.disposed = true
        record.outcome = 'fulfilled'
        return result
      } catch (error) {
        record.outcome = 'threw'
        record.error = error
        report(error, 'owned fixture RenderTarget disposal')
        throw error
      } finally {
        target.removeEventListener('dispose', listener)
      }
    }
    renderTargets.push(record)
    cleanups.push(record.dispose)
    return record
  }
  // Copy a known background pixel in the same synchronous turn as the draw
  // or loan, before the browser can discard the drawing buffer.
  let cornerContext
  function copyCanvasCorner(canvas) {
    if (!cornerContext) {
      const copy = document.createElement('canvas')
      copy.width = copy.height = 1
      cornerContext = copy.getContext('2d', { willReadFrequently: true })
    }
    cornerContext.clearRect(0, 0, 1, 1)
    cornerContext.drawImage(canvas, canvas.width - 2, 1, 1, 1, 0, 0, 1, 1)
    return Array.from(cornerContext.getImageData(0, 0, 1, 1).data)
  }

  function renderCanvasTargetProbe(session, mode) {
    const { renderer, scene, objects, record } = session
    const main = objects.main
    const primary = renderer.getCanvasTarget()
    const a = primary.domElement
    const b = document.createElement('canvas')
    b.dataset.fixtureCanvas = 'physical-output-b'
    b.width = a.width
    b.height = a.height
    const alternate = new CanvasTarget(b)
    const before = scene.onBeforeRender
    const after = main.onAfterRender
    const beforeDescriptor = Object.getOwnPropertyDescriptor(
      scene,
      'onBeforeRender'
    )
    const afterDescriptor = Object.getOwnPropertyDescriptor(
      main,
      'onAfterRender'
    )
    const colorSpace = renderer.outputColorSpace
    const toneMapping = renderer.toneMapping
    const background = scene.background
    const evidence = {
      a: id(a),
      b: id(b),
      width: a.width,
      height: a.height,
      initialA: copyCanvasCorner(a),
      initialB: copyCanvasCorner(b),
      entry: record.renderInvocationSequence + 1,
    }
    try {
      const conversion = mode === 'canvas-conversion'
      renderer.outputColorSpace = conversion
        ? SRGBColorSpace
        : LinearSRGBColorSpace
      renderer.toneMapping = conversion ? ACESFilmicToneMapping : NoToneMapping
      scene.background = new Color('#ee2211')
      if (mode === 'canvas-b-at-entry') renderer.setCanvasTarget(alternate)
      else {
        const nested =
          mode === 'canvas-b-with-nested-a' ? scene.clone(false) : null
        if (nested) {
          nested.background = new Color('#1133ee')
          nested.environment = null
          nested.add(objects.sibling.clone())
        }
        scene.onBeforeRender = function (...args) {
          Reflect.apply(before, this, args)
          if (nested) {
            renderer.render(nested, session.camera())
            evidence.nestedScene = id(nested)
            evidence.nestedA = copyCanvasCorner(a)
            evidence.nestedInvocation = record.renderInvocationSequence
          }
          renderer.setCanvasTarget(alternate)
          evidence.switchInvocation = record.renderActive.at(-1)
        }
        main.onAfterRender = function (...args) {
          Reflect.apply(after, this, args)
          evidence.objectSawB = renderer.getCanvasTarget() === alternate
          evidence.restoreInvocation = record.renderActive.at(-1)
          renderer.setCanvasTarget(primary)
        }
      }
      evidence.entryCanvas = id(renderer.domElement)
      evidence.conversion = renderer.needsFrameBufferTarget
      renderer.render(scene, session.camera())
      evidence.exitCanvas = id(renderer.domElement)
      evidence.finalA = copyCanvasCorner(a)
      evidence.finalB = copyCanvasCorner(b)
      evidence.sameNormalTargets =
        renderer.getRenderTarget() === null &&
        renderer.getOutputRenderTarget() === null
      return evidence
    } finally {
      renderer.setCanvasTarget(primary)
      renderer.outputColorSpace = colorSpace
      renderer.toneMapping = toneMapping
      scene.background = background
      if (beforeDescriptor)
        Object.defineProperty(scene, 'onBeforeRender', beforeDescriptor)
      else delete scene.onBeforeRender
      if (afterDescriptor)
        Object.defineProperty(main, 'onAfterRender', afterDescriptor)
      else delete main.onAfterRender
      alternate.dispose()
      // The probe owns this detached drawing buffer. Retire its swap chain,
      // not the renderer or its primary canvas context.
      if (renderer.backend.isWebGPUBackend && b.hasAttribute('data-engine'))
        b.getContext('webgpu')?.unconfigure()
    }
  }

  function selectRender(options = {}) {
    if (
      !options ||
      typeof options !== 'object' ||
      Array.isArray(options) ||
      Object.keys(options).some((key) => key !== 'mode')
    )
      throw new Error('selectRender accepts only an optional {mode} object')
    const mode = options.mode ?? 'normal'
    if (
      ![
        'normal',
        'empty',
        'output-target',
        'draw-release',
        'offscreen-tail',
        'postprocess',
        'grain',
        'throw',
        'throw-stop',
        'canvas-b-at-entry',
        'canvas-b-in-pass',
        'canvas-b-with-nested-a',
        'canvas-conversion',
      ].includes(mode)
    )
      throw new Error('Invalid selected render mode')
    const consumer = [...consumers]
      .reverse()
      .find((consumer) => consumer.mounted)
    if (!consumer) throw new Error('No live public SDK hook consumer')
    if (consumer.releaseSelected)
      throw new Error('Selected render lease already held')
    const session = current
    if (!session || session.renderer !== consumer.lifecycle.renderer)
      throw new Error('Selected render requires its actual live native root')
    const renderer = session.renderer
    if (
      ['postprocess', 'grain'].includes(mode) &&
      !(renderer instanceof WebGPURenderer)
    )
      throw new Error(
        'Selected ' + mode + ' requires a real common WebGPURenderer'
      )
    const target = ['offscreen-tail', 'postprocess', 'output-target'].includes(
      mode
    )
      ? createRenderTarget(renderer, 'selected-' + mode)
      : undefined
    let postprocess
    if (mode === 'postprocess') {
      const material = new MeshBasicNodeMaterial({
        depthTest: false,
        depthWrite: false,
      })
      material.fragmentNode = texture(target.target.texture).mul(
        vec4(0.35, 1, 0.6, 1)
      )
      const quad = new QuadMesh(material)
      const resources = makeOwnedResources([
        ['postprocess.quad', quad],
        ['postprocess.material', material],
      ])
      resources.kind = 'selected-postprocess'
      recordFor(renderer).resources.push(resources)
      const borrowedResources = [
        ['postprocess.sharedGeometry', quad.geometry],
        ['postprocess.sharedCamera', quad.camera],
      ].map(([role, resource]) => {
        const borrowed = {
          id: id(resource),
          role,
          resource,
          disposeEvents: 0,
          disposeEventIds: [],
          listenerRemoved: false,
        }
        borrowed.listener = (event) => {
          borrowed.disposeEvents++
          borrowed.disposeEventIds.push(id(event.target))
        }
        resource.addEventListener('dispose', borrowed.listener)
        return borrowed
      })
      postprocess = {
        quad,
        material,
        resources,
        sourceTarget: target,
        outputFactor: [0.35, 1, 0.6, 1],
        borrowedResources,
      }
    }
    const grain =
      mode === 'grain' ? createSelectedGrain(consumer, session) : undefined
    const retireResources = () => {
      const failures = []
      for (const dispose of [
        () => retireSelectedGrain(grain),
        () => postprocess?.resources.dispose(),
        () => target?.dispose(),
      ]) {
        try {
          dispose()
        } catch (error) {
          failures.push(error)
        }
      }
      for (const borrowed of postprocess?.borrowedResources ?? []) {
        if (borrowed.listenerRemoved) continue
        try {
          borrowed.resource.removeEventListener('dispose', borrowed.listener)
          borrowed.listenerRemoved = true
        } catch (error) {
          failures.push(error)
        }
      }
      if (failures.length)
        throw new AggregateError(
          failures,
          'Selected-render native resource disposal failed'
        )
    }
    cleanups.push(retireResources)
    const selected = {
      id: selectedRenders.length + 1,
      mode,
      renderer: id(renderer),
      consumer: consumer.name,
      lease: 'requested',
      target: target?.id ?? null,
      postprocess,
      grain,
      calls: 0,
      returns: 0,
      throws: 0,
      sentinel:
        mode === 'throw' || mode === 'throw-stop'
          ? new Error('Fixture selected-render callback threw')
          : undefined,
    }
    selectedRenders.push(selected)
    const captureFirstTurn = [
      'empty',
      'output-target',
      'draw-release',
      'throw',
      'throw-stop',
    ].includes(mode)
    const canvasProbe = mode.startsWith('canvas-')
    selected.callback = (delta) => {
      selected.calls++
      const sampled = (captureFirstTurn || canvasProbe) && selected.calls === 1
      const before = sampled && sampleOutput(session, consumer.lifecycle)
      try {
        if (mode === 'throw-stop')
          hosts
            .findLast((host) => !host.closed)
            .framework()
            .loopStop()
        if (selected.sentinel) throw selected.sentinel
        if (canvasProbe) {
          selected.canvasOutput = renderCanvasTargetProbe(session, mode)
        } else if (mode === 'normal' || mode === 'draw-release') {
          renderer.render(session.scene, session.camera())
          if (mode === 'draw-release') consumer.releaseSelected()
        } else if (mode !== 'empty') {
          const previousTarget = renderer.getRenderTarget()
          const previousOutput = renderer.getOutputRenderTarget?.() ?? null
          try {
            renderer.setOutputRenderTarget?.(
              mode === 'output-target' ? target.target : null
            )
            if (mode === 'output-target') {
              renderer.setRenderTarget(null)
              renderer.render(session.scene, session.camera())
            } else if (grain) {
              renderer.setRenderTarget(null)
              renderSelectedGrain(grain, delta)
            } else if (postprocess) {
              renderer.setRenderTarget(target.target)
              renderer.render(session.scene, session.camera())
              renderer.setRenderTarget(null)
              postprocess.quad.render(renderer)
            } else {
              renderer.setRenderTarget(null)
              renderer.render(session.scene, session.camera())
              renderer.setRenderTarget(target.target)
              renderer.render(session.scene, session.camera())
            }
          } finally {
            renderer.setRenderTarget(previousTarget)
            renderer.setOutputRenderTarget?.(previousOutput)
          }
        }
        selected.returns++
      } catch (error) {
        selected.throws++
        selected.error = error
        throw error
      } finally {
        // The adapter's notification and all synchronous loans have returned by
        // this microtask; a later native scheduler turn is not this invocation.
        if (sampled)
          queueMicrotask(() => {
            selected.firstTurn = {
              before,
              after: sampleOutput(session, consumer.lifecycle),
              lease: selected.lease,
              ...(canvasProbe && {
                canvasOutput: selected.canvasOutput,
                loans: consumers
                  .filter(
                    (entry) =>
                      entry.mounted && entry.renderer === selected.renderer
                  )
                  .map((entry) => entry.lastFrame),
              }),
            }
          })
      }
    }
    let release
    try {
      release = consumer.lifecycle.replaceRender(
        Symbol('fixture-public-selected-render'),
        { render: selected.callback }
      )
    } catch (error) {
      selected.lease = 'rejected'
      selected.error = error
      try {
        retireResources()
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Selected render acquisition and cleanup failed'
        )
      }
      throw error
    }
    selected.lease = 'active'
    consumer.releaseSelected = () => {
      if (selected.lease !== 'active') return
      let result
      let releaseFailed = false
      let releaseError
      try {
        result = release()
      } catch (error) {
        releaseFailed = true
        releaseError = error
        selected.releaseError = error
      }
      selected.lease = 'released'
      try {
        retireResources()
      } catch (cleanupError) {
        selected.cleanupError = cleanupError
        if (releaseFailed)
          throw new AggregateError(
            [releaseError, cleanupError],
            'Selected release and cleanup failed'
          )
        throw cleanupError
      }
      if (releaseFailed) throw releaseError
      return result
    }
    consumer.lifecycle.invalidate()
  }
  function observeDispose(original, origin) {
    return function (...args) {
      if ((disposeDepth.get(this) ?? 0) > 0)
        return Reflect.apply(original, this, args)
      const record = recordFor(this)
      record.disposeCalls++
      const observation = {
        method: id(original),
        at: performance.now(),
        initialized: this.initialized === true,
        backend: id(this.backend),
        device: id(this.backend?.device),
        contextAcquisitions: record.contextAcquisitions.map((acquisition) => ({
          ...acquisition,
        })),
        outcome: 'pending',
      }
      record.disposeObservations.push(observation)
      disposeDepth.set(this, 1)
      let result
      try {
        result = Reflect.apply(original, this, args)
      } catch (error) {
        record.disposeThrew++
        observation.outcome = 'threw'
        observation.error = error
        report(error, origin + ' throw')
        const rejected = Promise.reject(error)
        record.disposalPromises.push(rejected)
        void rejected.catch(() => {})
        throw error
      } finally {
        disposeDepth.delete(this)
      }
      const completion = Promise.resolve(result).then(
        () => {
          record.disposeSettled++
          observation.outcome = 'fulfilled'
        },
        (error) => {
          record.disposeRejected++
          observation.outcome = 'rejected'
          observation.error = error
          report(error, origin + ' rejection')
          throw error
        }
      )
      record.disposalPromises.push(completion)
      void completion.catch(() => {})
      return result
    }
  }
  function observeInstanceDispose(renderer) {
    if (observedDisposeInstances.has(renderer)) return
    const descriptor = Object.getOwnPropertyDescriptor(renderer, 'dispose')
    const original = renderer.dispose
    if (typeof original !== 'function')
      throw new Error('Real renderer has no public dispose implementation')
    const forwarded = observeDispose(
      original,
      'actual instance renderer.dispose'
    )
    disposeImplementations.set(renderer, original)
    observedDisposeInstances.add(renderer)
    let handedOff = false
    const get = () => forwarded
    const set = function (value) {
      // Renderer owners legitimately replace this public slot with their shared
      // disposal gate. Relinquish the descriptor at that assignment; their
      // already captured bound implementation still forwards through our loan.
      Object.defineProperty(this, 'dispose', {
        configurable: descriptor?.configurable ?? true,
        enumerable: descriptor?.enumerable ?? true,
        writable:
          descriptor && 'writable' in descriptor ? descriptor.writable : true,
        value,
      })
      handedOff = true
    }
    Object.defineProperty(renderer, 'dispose', {
      configurable: true,
      enumerable: descriptor?.enumerable ?? false,
      get,
      set,
    })
    restores.push(() => {
      const currentDescriptor = Object.getOwnPropertyDescriptor(
        renderer,
        'dispose'
      )
      if (currentDescriptor?.get === get && currentDescriptor?.set === set) {
        if (descriptor) Object.defineProperty(renderer, 'dispose', descriptor)
        else delete renderer.dispose
      } else if (!handedOff) {
        report(
          new Error(
            'Descriptor changed before fixture cleanup: instance.dispose'
          ),
          'cleanup'
        )
      }
    })
  }
  function observeRendererCreation() {
    // r186 Renderer constructs its documented public backend data property by
    // assignment before returning the instance. Forward that exact value with
    // the same ordinary own-data descriptor, then observe the actual instance
    // dispose override before an SDK owner can capture its bound alias. An
    // init-time-only wrapper would miss owner.dispose()'s earlier bound alias.
    const prototype = WebGPURenderer.prototype
    if ('backend' in prototype)
      throw new Error('Unexpected r186 public backend prototype descriptor')
    const get = () => undefined
    const set = function (value) {
      Object.defineProperty(this, 'backend', {
        configurable: true,
        enumerable: true,
        writable: true,
        value,
      })
      observeInstanceDispose(this)
    }
    Object.defineProperty(prototype, 'backend', {
      configurable: true,
      get,
      set,
    })
    restores.push(() => {
      const descriptor = Object.getOwnPropertyDescriptor(prototype, 'backend')
      if (descriptor?.get === get && descriptor?.set === set)
        delete prototype.backend
      else
        report(
          new Error('Descriptor changed before fixture cleanup: backend'),
          'cleanup'
        )
    })
  }
  function backend(renderer) {
    if (renderer?.isWebGLRenderer === true)
      return renderer.getContext() instanceof WebGL2RenderingContext
        ? 'webgl2'
        : undefined
    if (!renderer?.initialized) return undefined
    if (renderer.backend?.isWebGPUBackend === true) return 'webgpu'
    if (renderer.backend?.isWebGLBackend === true) return 'webgl2'
  }
  function observeContextRequests(renderer, record) {
    if (record.contextObserved) return
    record.contextObserved = true
    patch(
      renderer.domElement,
      'getContext',
      (original) =>
        function (...args) {
          const observation = {
            type: args[0],
            result: 'pending',
            context: null,
          }
          record.contextAcquisitions.push(observation)
          try {
            const result = Reflect.apply(original, this, args)
            observation.result = result === null ? 'null' : 'context'
            observation.context = id(result)
            return result
          } catch (error) {
            observation.result = 'threw'
            observation.error = error
            throw error
          }
        }
    )
  }
  function installNative(record) {
    if (record.nativeInstalled) return
    const renderer = record.renderer
    if (!renderer.initialized && !renderer.isWebGLRenderer) return
    const selected = backend(renderer)
    if (!selected) {
      report(
        new Error('Initialized renderer has unknown actual backend'),
        'native observation'
      )
      return
    }
    record.nativeInstalled = true
    record.actualBackend = selected
    const canvas = renderer.domElement
    listen(canvas, 'webglcontextlost', (event) => {
      record.lost.push({
        type: event.type,
        defaultPrevented: event.defaultPrevented,
      })
      queueMicrotask(() => {
        record.lost.at(-1).defaultPrevented = event.defaultPrevented
      })
    })
    listen(canvas, 'webglcontextrestored', (event) =>
      record.lost.push({ type: event.type })
    )
    if (selected === 'webgpu') {
      const device = renderer.backend.device
      record.device = device
      if (!device?.queue)
        throw new Error('Actual WebGPU backend has no native GPUDevice queue')
      patch(
        device.queue,
        'submit',
        (original) =>
          function (...args) {
            const result = observeNativeWork(
              record,
              'submit',
              original,
              this,
              args
            )
            record.submitted++
            metrics.submitted++
            return result
          }
      )
      listen(device, 'uncapturederror', (event) =>
        report(event.error, 'native GPU uncapturederror')
      )
      void device.lost.then(
        (info) => {
          record.lost.push({
            type: 'GPUDevice.lost',
            reason: info.reason,
            message: info.message,
          })
        },
        (error) => report(error, 'GPUDevice.lost rejection')
      )
    } else {
      const gl = renderer.isWebGLRenderer
        ? renderer.getContext()
        : renderer.backend.gl
      if (!(gl instanceof WebGL2RenderingContext))
        throw new Error('Actual common WebGL backend is not WebGL2')
      record.gl = gl
      for (const key of [
        'drawArrays',
        'drawElements',
        'drawArraysInstanced',
        'drawElementsInstanced',
        'clear',
        'clearBufferfv',
        'clearBufferiv',
        'clearBufferuiv',
        'clearBufferfi',
      ])
        patch(
          gl,
          key,
          (original) =>
            function (...args) {
              const result = observeNativeWork(
                record,
                key,
                original,
                this,
                args,
                gl
              )
              if (key.startsWith('draw')) {
                record.glDraws++
                metrics.glDraws++
              } else {
                record.glClears++
                metrics.glClears++
              }
              return result
            }
        )
    }
  }
  function install() {
    if (installed) throw new Error('Fixture instrumentation already installed')
    installed = true
    Object.assign(preInstrumentationGlobals, {
      raf: window.requestAnimationFrame,
      cancel: window.cancelAnimationFrame,
      warn: console.warn,
      error: console.error,
      adapter: navigator.gpu?.requestAdapter,
    })
    if (REVISION !== '186')
      throw new Error(
        'Expected actual Three revision 186; received ' + REVISION
      )
    listen(window, 'error', (event) =>
      report(event.error ?? event.message, 'window error')
    )
    listen(window, 'unhandledrejection', (event) =>
      report(event.reason, 'unhandled rejection')
    )
    for (const key of ['warn', 'error'])
      patch(
        console,
        key,
        (original) =>
          function (...args) {
            errors.push({
              origin: 'console.' + key,
              error: args,
              at: performance.now(),
            })
            return Reflect.apply(original, this, args)
          }
      )
    patch(
      window,
      'requestAnimationFrame',
      (original) =>
        function (callback) {
          metrics.rafRequested++
          let handle
          handle = Reflect.apply(original, this, [
            function (time) {
              rafPending.delete(handle)
              metrics.rafExecuted++
              return Reflect.apply(callback, this, [time])
            },
          ])
          rafPending.add(handle)
          return handle
        }
    )
    patch(
      window,
      'cancelAnimationFrame',
      (original) =>
        function (handle) {
          metrics.rafCancelled++
          rafPending.delete(handle)
          return Reflect.apply(original, this, [handle])
        }
    )
    patch(
      WebGPURenderer.prototype,
      'init',
      (original) =>
        function (...args) {
          observeInstanceDispose(this)
          const record = recordFor(this)
          record.initCalls++
          observeContextRequests(this, record)
          let result
          try {
            result = Reflect.apply(original, this, args)
          } catch (error) {
            record.initRejected.push(error)
            report(error, 'native renderer.init throw')
            throw error
          }
          void Promise.resolve(result)
            .then(
              () => {
                record.initResolved++
                installNative(record)
              },
              (error) => {
                record.initRejected.push(error)
                report(error, 'native renderer.init rejection')
              }
            )
            .catch((error) => report(error, 'native instrumentation'))
          return result
        }
    )
    observeRendererCreation()
    patch(
      WebGPURenderer.prototype,
      'setAnimationLoop',
      (original) =>
        function (callback, ...args) {
          recordFor(this).loops.push({
            callback: id(callback),
            active: callback !== null,
            at: performance.now(),
          })
          return Reflect.apply(original, this, [callback, ...args])
        }
    )
    // Keep public render's exact identity for native/opaque host admission.
    // In pinned r186.1 it delegates here synchronously. The explicit false
    // call is Three's own final conversion, still part of the outer invocation.
    patch(WebGPURenderer.prototype, '_renderScene', (original) => {
      const observe = observeRender(original, true)
      return function (...args) {
        return Reflect.apply(args[2] === false ? original : observe, this, args)
      }
    })
    // Holding completion never returns a null adapter, substitute device or a
    // fabricated failure. The original native result/rejection is forwarded.
    if (navigator.gpu)
      patch(
        navigator.gpu,
        'requestAdapter',
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args)
            if (!held) return result
            let release
            const gate = new Promise((resolve) => {
              release = resolve
            })
            holds.add(release)
            event('native-adapter-completion-held')
            return Promise.resolve(result)
              .then(
                async (value) => {
                  await gate
                  return value
                },
                async (error) => {
                  await gate
                  throw error
                }
              )
              .finally(() => holds.delete(release))
          }
      )
  }
  function makeObjects(classic = false) {
    const tint = classic
      ? { value: new Color('#d85d37') }
      : uniform(new Color('#d85d37'))
    const material = classic
      ? new MeshBasicMaterial({ color: tint.value })
      : new MeshNormalNodeMaterial()
    if (classic) tint.value = material.color
    else material.fragmentNode = vec4(normalView.mul(0.5).add(0.5).mul(tint), 1)
    const main = new Mesh(new BoxGeometry(1.3, 1.3, 1.3), material)
    main.onBeforeRender = () => {
      if (model.fault === 'render')
        throw new Error(
          'Actual native child onBeforeRender failure requested by fixture'
        )
    }
    main.name = 'fixture-causal-main'
    main.position.x = -0.95
    main.rotation.set(0.3, 0.45, 0)
    const sibling = new Mesh(
      new BoxGeometry(0.9, 0.9, 0.9),
      classic ? new MeshNormalMaterial() : new MeshNormalNodeMaterial()
    )
    sibling.name = 'fixture-native-sibling'
    sibling.position.x = 1.05
    sibling.rotation.set(0.2, -0.4, 0)
    return Object.assign(
      makeOwnedResources(
        [
          ['main.mesh', main],
          ['sibling.mesh', sibling],
          ['main.geometry', main.geometry],
          ['sibling.geometry', sibling.geometry],
          ['main.material', main.material],
          ['sibling.material', sibling.material],
        ],
        [main, sibling]
      ),
      { main, sibling, tint, kind: 'native-scene-objects' }
    )
  }
  function makeOwnedResources(entries, nodes = []) {
    const objects = {
      kind: 'fixture-owned-resources',
      disposed: false,
      disposeAttempted: false,
      disposeErrors: [],
    }
    const resourceDisposals = []
    const resourceCleanups = []
    const ownedDisposables = []
    // Native primitive props can replace mesh.dispose with a disposal opt-out
    // flag (Fiber's dispose:null). Capture actual allocation-time methods before
    // mounting, without changing those framework-owned flags or inventing APIs.
    for (const [role, resource] of entries) {
      const capturedDispose = resource.dispose
      if (typeof capturedDispose !== 'function')
        throw new Error(
          'Allocated native resource has no dispose method: ' + role
        )
      const entry = {
        id: id(resource),
        role,
        type: resource.type,
        resource,
        capturedDispose,
        disposeMethod: id(capturedDispose),
        calls: 0,
        outcome: 'pending',
        events: 0,
      }
      ownedDisposables.push(entry)
      const listener = (event) => {
        entry.events++
        resourceDisposals.push({
          id: id(event.target),
          target: id(event.target),
          owner: entry.id,
          role,
          type: resource.type,
          eventType: event.type,
          at: performance.now(),
          nativeTarget: event.target,
        })
      }
      resource.addEventListener('dispose', listener)
      resourceCleanups.push(() =>
        resource.removeEventListener('dispose', listener)
      )
    }
    objects.ownedDisposables = ownedDisposables
    objects.resourceDisposals = resourceDisposals
    objects.dispose = () => {
      if (objects.disposeAttempted) return
      objects.disposeAttempted = true
      const failures = objects.disposeErrors
      const failed = (error, origin) => {
        failures.push(error)
        report(error, origin)
      }
      try {
        for (const mesh of nodes) {
          try {
            mesh.removeFromParent()
          } catch (error) {
            failed(error, 'native fixture node detachment')
          }
        }
        for (const entry of ownedDisposables) {
          entry.calls++
          try {
            Reflect.apply(entry.capturedDispose, entry.resource, [])
            entry.outcome = 'fulfilled'
          } catch (error) {
            entry.outcome = 'threw'
            entry.error = error
            failed(error, 'native fixture disposal: ' + entry.role)
          }
        }
      } finally {
        // Keep every native event tap installed until all genuine disposal
        // calls have returned/thrown; remove only the exact listeners we own.
        for (const cleanup of resourceCleanups) {
          try {
            cleanup()
          } catch (error) {
            failed(error, 'native fixture disposal listener cleanup')
          }
        }
      }
      objects.disposed = failures.length === 0
      if (failures.length)
        throw new AggregateError(
          failures,
          'Native fixture resource disposal failed'
        )
    }
    return objects
  }
  function tick(delta, objects) {
    metrics.workTicks++
    if (Number.isFinite(delta))
      objects.main.rotation.y += Math.max(0, delta) * 0.45
  }
  function attach({
    renderer,
    scene,
    camera,
    lifecycle,
    invalidate,
    objects,
    context,
    contextRead,
  }) {
    const record = recordFor(renderer)
    installNative(record)
    const session = {
      renderer,
      scene,
      camera,
      lifecycle,
      invalidate,
      objects,
      context,
      contextRead,
      record,
    }
    current = session
    record.resources.push(objects)
    event('native-child-attached', {
      renderer: record.id,
      scene: id(scene),
      camera: id(camera()),
      context,
    })
    let detach
    if (lifecycle && model.initialSelection) {
      detach = attachConsumer(lifecycle, 'owned-selection')
      selectRender({ mode: 'empty' })
    } else {
      const detachFrame = lifecycle?.subscribeAfterRender((frame) =>
        complete(frame, 'public subscribeAfterRender loan')
      )
      const detachWork = lifecycle?.registerWork('animation', {
        active: () => model.play,
        tick: (delta) => tick(delta, objects),
      })
      detach = () => {
        detachWork?.()
        detachFrame?.()
      }
    }
    invalidate()
    return () => {
      detach()
      if (current === session) current = undefined
      event('native-child-detached', { renderer: record.id })
    }
  }
  function trackHostRenderer(renderer) {
    const record = recordFor(renderer)
    if (!renderer.isWebGLRenderer || record.classicTracked) return record
    record.classicTracked = true
    disposeImplementations.set(renderer, renderer.dispose)
    installNative(record)
    patch(renderer, 'render', (original) => observeRender(original))
    patch(renderer, 'dispose', (original) =>
      observeDispose(original, 'classic host dispose')
    )
    return record
  }
  function attachConsumer(lifecycle, name) {
    const consumer = {
      lifecycle,
      name,
      mounted: true,
      controlsTicks: 0,
      animationTicks: 0,
      frames: 0,
      layoutState: lifecycle.rendererState,
      layoutRender: id(lifecycle.renderer?.render),
      renderer: id(lifecycle.renderer),
      lastFrame: undefined,
    }
    consumers.push(consumer)
    const controls = lifecycle.registerWork('controls', {
      active: () => model.play,
      tick() {
        consumer.controlsTicks++
      },
    })
    const animation = lifecycle.registerWork('animation', {
      active: () => model.play,
      tick(delta) {
        consumer.animationTicks++
        if (current) tick(delta, current.objects)
      },
    })
    const frame = lifecycle.subscribeAfterRender((value) => {
      consumer.frames++
      consumer.lastFrame = {
        sequence: value.sequence,
        canvas: id(value.canvas),
        width: value.width,
        height: value.height,
        renderTarget: id(lifecycle.renderer?.getRenderTarget()),
        outputRenderTarget: id(lifecycle.renderer?.getOutputRenderTarget?.()),
        ...nativeReceipt(recordFor(lifecycle.renderer)),
        hostPaths: hosts
          .filter((host) => !host.closed)
          .map((host) => ({ ...host.path })),
      }
      complete(value, 'public borrowed subscribeAfterRender loan')
    })
    // Called from React layout effects: this deliberately precedes the hook's
    // passive retain, exercising pending demand in a native frameloop=never root.
    lifecycle.invalidate()
    return () => {
      consumer.mounted = false
      consumer.releaseSelected?.()
      consumer.releaseSelected = undefined
      controls()
      animation()
      frame()
    }
  }
  function complete(frame, origin, channel = 'sdk') {
    if (channel === 'sdk') metrics.completed++
    else metrics.hostCompleted++
    const session = current
    if (!session) return
    session.lastCompletion = {
      origin,
      channel,
      width: frame.width,
      height: frame.height,
      sequence: frame.sequence,
      canvas: id(frame.canvas),
      renderer: id(session.renderer),
      at: performance.now(),
      ...nativeReceipt(session.record),
    }
    for (const request of [...pendingImages]) {
      if ((request.channel ?? 'sdk') !== channel) continue
      pendingImages.delete(request)
      clearTimeout(request.timer)
      try {
        // All reading, copying and PNG encoding happen synchronously before
        // returning the real loan. Only owned bytes/strings survive this scope.
        const copy = document.createElement('canvas')
        copy.width = frame.width
        copy.height = frame.height
        const context = copy.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('No real 2D copy context')
        context.drawImage(frame.canvas, 0, 0)
        const image = context.getImageData(0, 0, copy.width, copy.height)
        const captured = {
          label: request.label,
          width: copy.width,
          height: copy.height,
          data: image.data,
          png: copy.toDataURL('image/png'),
          completion: { ...session.lastCompletion },
          main: objectSnapshot(session.objects.main),
          sibling: objectSnapshot(session.objects.sibling),
          ...request.observe?.(frame, session.lastCompletion),
        }
        images.set(request.label, captured)
        request.resolve({ ...captured, data: undefined })
        copy.width = copy.height = 1
      } catch (error) {
        report(error, 'synchronous completed-frame capture')
        request.reject(error)
      }
    }
  }
  function objectSnapshot(mesh) {
    return {
      id: id(mesh),
      geometry: id(mesh.geometry),
      positionAttribute: id(mesh.geometry.attributes.position),
      positionVersion: mesh.geometry.attributes.position.version,
      material: id(mesh.material),
      parent: id(mesh.parent),
      position: mesh.position.toArray(),
      rotation: mesh.rotation.toArray(),
      scale: mesh.scale.toArray(),
      visible: mesh.visible,
      meshIdentity: mesh instanceof Mesh,
      boxIdentity: mesh.geometry instanceof BoxGeometry,
      normalMaterialIdentity: mesh.material instanceof MeshNormalNodeMaterial,
      classicMaterialIdentity:
        mesh.material instanceof MeshBasicMaterial ||
        mesh.material instanceof MeshNormalMaterial,
      materialType: mesh.material.type,
    }
  }
  function snapshot() {
    const stateSnapshot = (state) => ({
      ...state,
      error: state.error && serializeError(state.error),
    })
    return {
      versions: {
        ...config.dependencies,
        threeRevision: REVISION,
        packs: Object.fromEntries(
          Object.entries(config.artifacts).map(([key, value]) => [
            key,
            { version: value.version, sha256: value.sha256 },
          ])
        ),
      },
      requested: { ...model },
      fixtureRevision: 2,
      generatorSha256: config.generatorSha256,
      selectedRenders: selectedRenders.map(
        ({
          callback,
          sentinel,
          error,
          releaseError,
          cleanupError,
          postprocess,
          grain,
          ...selected
        }) => ({
          ...selected,
          sentinel: sentinel && serializeError(sentinel),
          error: error && serializeError(error),
          releaseError: releaseError && serializeError(releaseError),
          cleanupError: cleanupError && serializeError(cleanupError),
          grain: grain && grainSnapshot(grain),
          postprocess: postprocess && {
            quad: id(postprocess.quad),
            quadCamera: id(postprocess.quad.camera),
            geometry: id(postprocess.quad.geometry),
            material: id(postprocess.material),
            sourceTarget: postprocess.sourceTarget.id,
            outputFactor: [...postprocess.outputFactor],
            ownsGeometry: false,
            ownsCamera: false,
            ownedDisposableIds: postprocess.resources.ownedDisposables.map(
              (entry) => entry.id
            ),
            borrowedResources: postprocess.borrowedResources.map(
              ({ resource, listener, ...borrowed }) => ({
                ...borrowed,
                disposeEventIds: [...borrowed.disposeEventIds],
              })
            ),
          },
        })
      ),
      renderTargets: renderTargets.map(
        ({ target, dispose, disposeEventTargets, error, ...record }) => ({
          ...record,
          error: error && serializeError(error),
        })
      ),
      hosts: hosts.map((host) => ({
        ...host.snapshot(),
        baseline: host.baseline,
      })),
      rootCallbacks: hosts.flatMap((host) => {
        const root = host.rootCallbackSnapshot()
        return root ? [root] : []
      }),
      consumers: consumers.map((consumer) => ({
        name: consumer.name,
        mounted: consumer.mounted,
        renderer: consumer.renderer,
        layoutRender: consumer.layoutRender,
        layoutState: stateSnapshot(consumer.layoutState),
        state: stateSnapshot(consumer.lifecycle.rendererState),
        ownership: consumer.lifecycle.rendererOwnership,
        controlsTicks: consumer.controlsTicks,
        animationTicks: consumer.animationTicks,
        frames: consumer.frames,
        lastFrame: consumer.lastFrame,
      })),
      metrics: { ...metrics, rafPending: rafPending.size },
      states: states.map(stateSnapshot),
      stateEvents: stateEvents.map((item) => ({
        ...item,
        state: stateSnapshot(item.state),
      })),
      errors: errors.map((item) => ({
        ...item,
        error: Array.isArray(item.error)
          ? item.error.map(serializeError)
          : serializeError(item.error),
      })),
      events: [...events],
      renderers: records.map((record) => ({
        id: record.id,
        actualBackend: record.actualBackend,
        liveBackend: backend(record.renderer),
        initialized: record.renderer.initialized,
        initCalls: record.initCalls,
        initResolved: record.initResolved,
        initRejected: record.initRejected.map(serializeError),
        disposeCalls: record.disposeCalls,
        disposeSettled: record.disposeSettled,
        disposeRejected: record.disposeRejected,
        disposeThrew: record.disposeThrew,
        disposeImplementation: id(disposeImplementations.get(record.renderer)),
        disposeObservations: record.disposeObservations.map((observation) => ({
          ...observation,
          error: observation.error && serializeError(observation.error),
          contextAcquisitions: observation.contextAcquisitions.map(
            (acquisition) => ({
              ...acquisition,
              error: acquisition.error && serializeError(acquisition.error),
            })
          ),
        })),
        contextAcquisitions: record.contextAcquisitions.map((acquisition) => ({
          ...acquisition,
          error: acquisition.error && serializeError(acquisition.error),
        })),
        renderCalls: record.renderCalls,
        renderReturns: record.renderReturns,
        renderThrows: record.renderThrows,
        renderDefaultCalls: record.renderDefaultCalls,
        renderDefaultReturns: record.renderDefaultReturns,
        renderTargetCalls: record.renderTargetCalls,
        renderTargetReturns: record.renderTargetReturns,
        renderOutputTargetCalls: record.renderOutputTargetCalls,
        renderOutputTargetReturns: record.renderOutputTargetReturns,
        renderInvocationSequence: record.renderInvocationSequence,
        renderObservationOrder: record.renderObservationOrder,
        nativeWorkSequence: record.nativeWorkSequence,
        nativeWorkObservations:
          record.nativeWorkObservations.map(nativeWorkSnapshot),
        submitted: record.submitted,
        glDraws: record.glDraws,
        glClears: record.glClears,
        loops: [...record.loops],
        renderObservations: record.renderObservations.map((observation) => ({
          ...observation,
          error: observation.error && serializeError(observation.error),
        })),
        lost: [...record.lost],
        ownedDisposables: [
          ...new Map(
            record.resources
              .flatMap((objects) => objects.ownedDisposables)
              .map((entry) => [entry.id, entry])
          ).values(),
        ].map(({ resource, capturedDispose, error, ...entry }) => ({
          ...entry,
          error: error && serializeError(error),
        })),
        resourceDisposals: record.resources.flatMap((objects) =>
          objects.resourceDisposals.map(
            ({ nativeTarget, ...disposal }) => disposal
          )
        ),
      })),
      current: current
        ? {
            renderer: id(current.renderer),
            scene: id(current.scene),
            camera: id(current.camera()),
            context: current.contextRead?.() ?? current.context,
            actualBackend: backend(current.renderer),
            lifecycle: current.lifecycle
              ? {
                  active: current.lifecycle.active,
                  reducedMotion: current.lifecycle.reducedMotion,
                  rendererState: stateSnapshot(current.lifecycle.rendererState),
                  size: { ...current.lifecycle.size },
                }
              : null,
            nativeSize: {
              width: current.renderer.domElement.clientWidth,
              height: current.renderer.domElement.clientHeight,
              bufferWidth: current.renderer.domElement.width,
              bufferHeight: current.renderer.domElement.height,
              dpr: current.renderer.getPixelRatio(),
            },
            main: objectSnapshot(current.objects.main),
            sibling: objectSnapshot(current.objects.sibling),
            tint: {
              id: id(current.objects.tint),
              value: current.objects.tint.value.getHexString(),
            },
            lastCompletion: current.lastCompletion,
          }
        : null,
    }
  }
  function set(patch) {
    for (const [key, value] of Object.entries(patch)) {
      if (!(key in defaults)) throw new Error('Unknown fixture setting: ' + key)
      if (typeof value !== typeof defaults[key])
        throw new Error('Invalid setting type: ' + key)
      if (
        typeof value === 'number' &&
        (!Number.isFinite(value) || (key !== 'epoch' && value < 0))
      )
        throw new Error('Invalid setting number: ' + key)
      if (key === 'backend' && !['auto', 'webgl2'].includes(value))
        throw new Error('Invalid backend')
      if (
        key === 'host' &&
        !['owned', 'foreign-classic', 'foreign-common'].includes(value)
      )
        throw new Error('Invalid host')
      if (key === 'fault' && !['none', 'setup', 'render'].includes(value))
        throw new Error('Invalid fault')
      if (
        key === 'powerPreference' &&
        !['default', 'low-power', 'high-performance'].includes(value)
      )
        throw new Error('Invalid powerPreference')
    }
    Object.assign(model, patch)
    adapter.render()
  }
  function invalidate() {
    if (!current) throw new Error('No live native scene to invalidate')
    current.invalidate()
  }
  function demandFrame(channel) {
    const renderer = current.record.id
    const consumer =
      channel === 'sdk'
        ? (consumers.findLast(
            (entry) =>
              entry.mounted &&
              entry.renderer === renderer &&
              entry.releaseSelected
          ) ??
          consumers.findLast(
            (entry) => entry.mounted && entry.renderer === renderer
          ))
        : undefined
    if (consumer) consumer.lifecycle.invalidate()
    else invalidate()
  }
  function capture(label, timeoutMs = 10000, channel = 'sdk', observe) {
    if (!current)
      return Promise.reject(
        new Error('No live scene; capture requires a completed native frame')
      )
    if (
      typeof label !== 'string' ||
      !label ||
      !Number.isFinite(timeoutMs) ||
      timeoutMs <= 0
    )
      return Promise.reject(new Error('Invalid capture request'))
    return new Promise((resolve, reject) => {
      const request = {
        label,
        resolve,
        reject,
        channel,
        observe,
        timer: undefined,
      }
      request.timer = setTimeout(() => {
        pendingImages.delete(request)
        const error = new Error(
          'No completed-frame capture before timeout: ' + label
        )
        report(error, 'capture timeout')
        reject(error)
      }, timeoutMs)
      pendingImages.add(request)
      demandFrame(channel)
    })
  }
  function edit({ scale, color, rotation } = {}, channel = 'host') {
    if (!current) throw new Error('No live native child')
    if (!['host', 'sdk'].includes(channel))
      throw new Error('Edit channel must be host or sdk')
    const { main, tint } = current.objects
    if (scale !== undefined) {
      if (!Number.isFinite(scale) || scale <= 0)
        throw new Error('Invalid positive geometry scale')
      // Mutate the actual existing BufferAttribute, not a mock prop echo.
      main.geometry.scale(scale, 1 / Math.sqrt(scale), 1)
      main.geometry.computeBoundingBox()
      main.geometry.computeBoundingSphere()
    }
    if (color !== undefined) {
      if (!/^#[0-9a-f]{6}$/i.test(color))
        throw new Error('Use a six-digit hex tint')
      tint.value.set(color)
    }
    if (rotation !== undefined) {
      if (!Number.isFinite(rotation)) throw new Error('Invalid rotation')
      main.rotation.y = rotation
    }
    demandFrame(channel)
  }
  async function frameBoundaries(count = 2) {
    if (!Number.isInteger(count) || count < 1 || count > 120)
      throw new Error('Finite frame boundary count must be 1..120')
    for (let index = 0; index < count; index++)
      await new Promise((resolve) => requestAnimationFrame(resolve))
    return snapshot()
  }
  async function settleRetirement(timeoutMs = 15000) {
    const deadline = performance.now() + timeoutMs
    // No rendering driver: finite timer observations also work when paused.
    while (
      records.some(
        (record) =>
          record.disposeCalls === 0 ||
          record.disposeSettled + record.disposeRejected + record.disposeThrew <
            record.disposeCalls
      )
    ) {
      if (performance.now() > deadline)
        throw new Error('Owned native renderer retirement did not settle')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    const results = await Promise.allSettled(
      records.flatMap((record) => record.disposalPromises)
    )
    const failures = results.filter((result) => result.status === 'rejected')
    if (failures.length)
      throw new AggregateError(
        failures.map((result) => result.reason),
        'Actual renderer retirement failed'
      )
  }
  function releaseInitialization() {
    held = false
    for (const release of holds) release()
    holds.clear()
  }
  async function teardown() {
    if (tornDown) return snapshot()
    releaseInitialization()
    let failure
    try {
      await adapter.unmount()
      const retirementResults = await Promise.allSettled(retirements)
      await settleRetirement()
      const failures = retirementResults.filter(
        (result) => result.status === 'rejected'
      )
      if (failures.length)
        throw new AggregateError(
          failures.map((result) => result.reason),
          'Actual foreign framework retirement failed'
        )
    } catch (error) {
      failure = error
      report(error, 'teardown')
    } finally {
      for (const request of pendingImages) {
        clearTimeout(request.timer)
        request.reject(new Error('Fixture torn down before requested frame'))
      }
      pendingImages.clear()
      for (const cleanup of cleanups.reverse()) {
        try {
          cleanup()
        } catch (error) {
          report(error, 'listener cleanup')
        }
      }
      for (const restore of restores.reverse()) {
        try {
          restore()
        } catch (error) {
          report(error, 'descriptor cleanup')
        }
      }
      tornDown = true
    }
    if (failure) throw failure
    return snapshot()
  }
  return {
    model,
    adapter,
    install,
    makeObjects,
    makeOwnedResources,
    identify: id,
    serializeError,
    attach,
    attachConsumer,
    trackHostRenderer,
    createRenderTarget,
    addHost(host) {
      hosts.push(host)
    },
    ownCleanup(cleanup) {
      cleanups.push(cleanup)
    },
    trackRetirement(promise) {
      retirements.push(promise)
      void promise.catch((error) =>
        report(error, 'foreign framework retirement')
      )
      return promise
    },
    gateHostDisposal(
      renderer,
      pendingInitialization = () => undefined,
      beforeDispose = () => {}
    ) {
      let retirement
      patch(
        renderer,
        'dispose',
        (original) =>
          function (...args) {
            if (!retirement)
              retirement = (async () => {
                try {
                  await pendingInitialization()
                } catch (error) {
                  report(
                    error,
                    'host disposal awaited failed native initialization'
                  )
                }
                let cleanupError
                try {
                  await beforeDispose()
                } catch (error) {
                  cleanupError = error
                  report(error, 'host resources before renderer disposal')
                }
                const result = await Reflect.apply(original, this, args)
                if (cleanupError) throw cleanupError
                return result
              })()
            return retirement
          }
      )
    },
    hostComplete(canvas) {
      complete(
        {
          canvas,
          width: canvas.width,
          height: canvas.height,
          sequence: ++sequence,
        },
        'host selected final path returned',
        'host'
      )
    },
    captureHost(label, timeoutMs, observe) {
      if (model.host === 'owned')
        return Promise.reject(
          new Error('captureHost requires a real foreign host')
        )
      return capture(label, timeoutMs, 'host', observe)
    },
    hostFacts() {
      return hosts.map((host) => ({
        ...host.snapshot(),
        baseline: host.baseline,
      }))
    },
    removeFirstConsumer() {
      set({ sdkFirst: false })
    },
    removeAllConsumers() {
      set({ sdkFirst: false, sdkSecond: false })
    },
    selectRender,
    setGrain,
    releaseRender() {
      for (const consumer of consumers) {
        consumer.releaseSelected?.()
        consumer.releaseSelected = undefined
      }
    },
    replaceHostRender() {
      const host = hosts.findLast((host) => !host.closed)
      if (!host) throw new Error('No live foreign host')
      host.replaceRender()
    },
    restoreHostRender() {
      const host = hosts.findLast((host) => !host.closed)
      if (!host) throw new Error('No live foreign host')
      host.restoreRender()
    },
    installOpaqueHostRender() {
      const host = hosts.findLast((host) => !host.closed)
      if (!host) throw new Error('No live foreign host')
      return host.installOpaqueRender()
    },
    restoreOpaqueHostRender() {
      const host = hosts.findLast((host) => !host.closed)
      if (!host) throw new Error('No live foreign host')
      return host.restoreOpaqueRender()
    },
    setNativeOutput(options) {
      const host = hosts.findLast((host) => !host.closed)
      if (!host) throw new Error('No live foreign host')
      return host.setNativeOutput(options)
    },
    configureRootCallback(mode) {
      const host = hosts.findLast((host) => !host.closed)
      if (!host) throw new Error('No live foreign host')
      return host.configureRootCallback(mode)
    },
    installNativeAfterRenderTail(options = {}) {
      const host = hosts.findLast((host) => !host.closed)
      if (!host) throw new Error('No live foreign host')
      return host.installNativeAfterRenderTail(options)
    },
    restoreNativeAfterRenderTail() {
      const host = hosts.findLast((host) => !host.closed)
      if (!host) throw new Error('No live foreign host')
      return host.restoreNativeAfterRenderTail()
    },
    hostAction(action, ...args) {
      const host = hosts.findLast((host) => !host.closed)
      if (!host) throw new Error('No live foreign host')
      if (
        ![
          'request',
          'replaceEnvironment',
          'replaceCamera',
          'moveControls',
          'installOpaqueRender',
          'restoreOpaqueRender',
          'installNativeAfterRenderTail',
          'restoreNativeAfterRenderTail',
          'setNativeOutput',
          'configureRootCallback',
        ].includes(action)
      )
        throw new Error('Unknown host-owned action')
      return host[action](...args)
    },
    tick,
    report,
    snapshot,
    set,
    invalidate,
    capture,
    edit,
    frameBoundaries,
    teardown,
    sampleOutput,
    copyCanvasCorner,
    onState(state) {
      states.push(state)
      stateEvents.push({
        state,
        at: performance.now(),
        renderReturns: metrics.renderReturns,
        submitted: metrics.submitted,
        glDraws: metrics.glDraws,
        glClears: metrics.glClears,
        completedNotifications: metrics.completed,
      })
      if (state.status === 'ready' && current?.onFirstReady) {
        const notify = current.onFirstReady
        current.onFirstReady = undefined
        notify()
      }
    },
    mount() {
      set({ present: true })
    },
    unmount() {
      set({ present: false })
    },
    reconfigure(patch = {}) {
      set({ ...patch, epoch: model.epoch + 1 })
    },
    holdInitialization() {
      if (!navigator.gpu)
        throw new Error('No native WebGPU requestAdapter to hold')
      held = true
    },
    releaseInitialization,
    lose() {
      if (!current) throw new Error('No initialized native renderer')
      const record = current.record
      if (backend(current.renderer) === 'webgpu') record.device.destroy()
      else {
        const extension = record.gl.getExtension('WEBGL_lose_context')
        if (!extension) throw new Error('Native WEBGL_lose_context unavailable')
        record.lossExtension = extension
        extension.loseContext()
      }
    },
    restoreGL() {
      const record = [...records]
        .reverse()
        .find((record) => record.lossExtension)
      if (!record) throw new Error('No actual lost GL context')
      record.lossExtension.restoreContext()
    },
    image(label) {
      const image = images.get(label)
      if (!image) throw new Error('No completed-frame image: ' + label)
      return image
    },
    difference(first, second, crop) {
      const a = images.get(first),
        b = images.get(second)
      if (!a || !b || a.width !== b.width || a.height !== b.height)
        throw new Error('Comparable actual image dimensions required')
      const { x = 0, y = 0, width = a.width, height = a.height } = crop ?? {}
      if (
        ![x, y, width, height].every(Number.isInteger) ||
        x < 0 ||
        y < 0 ||
        width <= 0 ||
        height <= 0 ||
        x + width > a.width ||
        y + height > a.height
      )
        throw new Error('Invalid pixel region')
      let changedPixels = 0,
        absoluteDifference = 0,
        maximumChannelDifference = 0
      for (let row = y; row < y + height; row++)
        for (let column = x; column < x + width; column++) {
          let changed = false
          for (let channel = 0; channel < 4; channel++) {
            const index = (row * a.width + column) * 4 + channel
            const delta = Math.abs(a.data[index] - b.data[index])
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
    get raw() {
      return {
        records,
        current,
        errors,
        states,
        stateEvents,
        events,
        images,
        hosts,
        consumers,
        preInstrumentationGlobals,
        selectedRenders,
        renderTargets,
      }
    },
  }
}

function reactApp() {
  return String.raw`import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { createRoot, unmountComponentAtNode, useThree, useFrame } from '@react-three/fiber'
import { ShaderGradientCanvas, useGradientCanvas } from '@shadergradient/react/webgpu'
import { canvasProps } from './model.js'
import { createForeignHost } from './host.js'
const e = React.createElement
const Enclosing = createContext('missing-enclosing-context')
class ConsumerBoundary extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error, info) { this.props.runtime.report(error, 'actual foreign React consumer boundary: ' + this.props.name); console.error(error, info) }
  render() { return this.state.failed ? null : this.props.children }
}
function Geometry({ runtime, lifecycle }) {
  if (runtime.model.fault === 'setup') throw new Error('Actual native React child render/setup failure requested by fixture')
  const native = useThree()
  const context = useContext(Enclosing)
  const latest = useRef(context); latest.current = context
  const objects = useMemo(() => runtime.makeObjects(runtime.model.host === 'foreign-classic'), [])
  useLayoutEffect(() => {
    const detach = runtime.attach({ renderer: native.gl, scene: native.scene, camera: () => native.get().camera, lifecycle, invalidate: lifecycle ? () => lifecycle.invalidate() : () => native.get().invalidate(), objects, context, contextRead: () => latest.current })
    let fault
    if (lifecycle) runtime.raw.current.armDisconnectFault = original => {
      if (fault) throw new Error('Fiber disconnect fault already armed')
      const root = native.get()
      const previous = root.events.disconnect
      if (typeof previous !== 'function' || root.events.connected !== native.gl.domElement)
        throw new Error('Disconnect fault requires connected native Fiber events')
      fault = { original, calls: 0 }
      root.setEvents({ disconnect() {
        fault.calls++
        Reflect.apply(previous, this, [])
        fault.nativeDisconnected = !root.get().events.connected
        fault.disconnectedAt = performance.now()
        throw fault.original
      } })
      return fault
    }
    return () => {
      detach()
      objects.dispose()
      if (fault) fault.childRetiredAt = performance.now()
    }
  }, [native.gl, lifecycle, objects])
  return e(React.Fragment, null, e('primitive', { object: objects.main, dispose: null }), e('primitive', { object: objects.sibling, dispose: null }))
}
function OwnedProbe({ runtime }) { const lifecycle = useGradientCanvas(); return e(Geometry, { runtime, lifecycle }) }
function SDKConsumer({ runtime, name }) {
  const lifecycle = useGradientCanvas()
  useLayoutEffect(() => runtime.attachConsumer(lifecycle, name), [lifecycle, name])
  return null
}
function HostDriver({ host }) { useFrame(() => host.nativeCaller(host.draw), 1); return null }
function Foreign({ runtime }) {
  const surface = useRef(), session = useRef()
  const [failure, setFailure] = useState()
  useEffect(() => {
    let live = true, root, host, nativeState, ready = false, dirty = true, elapsed = 0, previous
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'display:block;width:100%;height:100%'
    surface.current.append(canvas)
    function scene() {
      const model = runtime.model
      return e(Enclosing.Provider, { value: model.contextValue },
        e(Geometry, { runtime }), e(HostDriver, { host }),
        ...[['first', model.sdkFirst], ['second', model.sdkSecond]].map(([name, present]) => present ? e(ConsumerBoundary, { key: name, runtime, name }, e(SDKConsumer, { runtime, name })) : null))
    }
    function rerender() {
      if (ready && live) {
        nativeState?.setSize(surface.current.clientWidth, surface.current.clientHeight, 0, 0)
        nativeState?.setDpr(runtime.model.pixelDensity)
        root.render(scene()); dirty = true
      }
    }
    const resize = new ResizeObserver(rerender)
    resize.observe(surface.current)
    session.current = { rerender }
    const start = (async () => {
      host = createForeignHost(runtime, canvas)
      await host.initialize()
      if (!live) return
      root = createRoot(canvas)
      await root.configure({
        gl: host.renderer, camera: host.camera, scene: host.scene, dpr: runtime.model.pixelDensity,
        size: { width: surface.current.clientWidth, height: surface.current.clientHeight, top: 0, left: 0 },
        frameloop: 'never', flat: true,
        onCreated(state) {
          nativeState = state
          host.framework = () => ({ advance: state.get().advance, invalidate: state.get().invalidate, controls: state.get().controls, camera: state.get().camera })
          host.observePublicAdvance = () => {
            const current = state.get()
            if (current.frameloop !== 'never') throw new Error('Expected native manual Fiber mode')
            const original = current.advance
            const evidence = { calls: 0, returns: 0, throws: [] }
            const forward = function (...args) {
              evidence.calls++
              try {
                const result = Reflect.apply(original, this, args)
                evidence.returns++
                return result
              } catch (error) {
                evidence.throws.push(error)
                throw error
              }
            }
            evidence.release = () => { if (state.get().advance === forward) state.set({ advance: original }) }
            runtime.ownCleanup(evidence.release)
            current.set({ advance: forward })
            return evidence
          }
          const request = () => { dirty = true }
          state.set({ invalidate: request, controls: host.controls })
          host.bind(state.scene, state.camera, request, camera => state.set({ camera }))
          void Promise.resolve(host.renderer.setAnimationLoop(time => {
            if (!live) return
            if (!dirty && !runtime.model.hostDrive) { previous = undefined; return }
            dirty = false
            if (previous !== undefined) elapsed += Math.max(0, Math.min(0.1, (time - previous) / 1000))
            previous = time
            state.advance(elapsed, false)
          })).catch(error => runtime.report(error, 'foreign native renderer driver'))
        },
      })
      if (!live) return
      ready = true
      rerender()
    })()
    void start.catch(error => { runtime.report(error, 'actual foreign React root initialization'); console.error(error); if (live) setFailure(error) })
    return () => {
      live = false; session.current = undefined; resize.disconnect()
      const retirement = (async () => {
        try { await start } catch (error) { runtime.report(error, 'foreign React retiring failed initialization') }
        try {
          if (root) await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('Real Fiber unmount completion callback absent')), 10000)
            unmountComponentAtNode(canvas, () => { clearTimeout(timeout); resolve() })
          })
        } finally { await host?.close(); canvas.remove() }
      })()
      runtime.trackRetirement(retirement)
      void retirement.catch(error => { runtime.report(error, 'foreign React teardown'); console.error(error) })
    }
  }, [runtime])
  useEffect(() => { session.current?.rerender() })
  return e('div', { ref: surface, style: { width: '100%', height: '100%', position: 'relative' } }, failure ? e('pre', { role: 'alert' }, failure.stack ?? String(failure)) : null)
}
export function ReactApp({ runtime }) {
  const [, rerender] = useReducer(value => value + 1, 0)
  useEffect(() => { runtime.adapter.render = rerender; return () => { runtime.adapter.render = () => {} } }, [runtime])
  const model = runtime.model
  const fallback = state => e('div', { className: 'fallback', 'data-fallback': state.status }, state.status)
  const content = model.host === 'owned'
    ? e(ShaderGradientCanvas, { key: model.epoch, ...canvasProps(runtime), style: { width: '100%', height: '100%' }, fallback }, e(OwnedProbe, { runtime }))
    : e(Foreign, { key: model.host + '-' + model.epoch, runtime })
  return e(Enclosing.Provider, { value: model.contextValue },
    e('section', null,
      e('nav', null, e('button', { onClick: () => runtime.set({ play: !model.play }) }, 'Toggle play'), e('button', { onClick: () => runtime.set({ active: !model.active }) }, 'Toggle active'), e('button', { onClick: () => runtime.edit({ scale: 1.25, color: '#317be8' }) }, 'Edit real geometry and tint'), e('button', { onClick: () => runtime.set({ present: !model.present }) }, 'Mount / unmount')),
      e('div', { className: 'stage', style: { width: model.width, height: model.height } }, model.present ? content : null)))
}
`
}
function vueApp() {
  return String.raw`import { defineComponent, h, inject, provide, computed, shallowRef, onMounted, onBeforeUnmount, onErrorCaptured, markRaw, unref } from 'vue'
import { TresCanvas, useTresContext, useLoop } from '@tresjs/core'
import { PerspectiveCamera } from 'three/webgpu'
import { TresCanvas as WebGPUTresCanvas } from '@tresjs/core/webgpu'
import { ShaderGradient, ShaderGradientCanvas, useGradientCanvas } from '@shadergradient/vue/webgpu'
import { canvasProps } from './model.js'
import { createForeignHost } from './host.js'
const enclosingKey = Symbol('fixture-enclosing-context')
const Geometry = defineComponent({
  props: { runtime: { type: Object, required: true }, lifecycle: Object, fault: String },
  setup(props) {
    const runtime = props.runtime, native = useTresContext(), lifecycle = props.lifecycle
    if (props.fault === 'setup') throw new Error('Actual native Vue child setup/render failure requested by fixture')
    const context = inject(enclosingKey)
    if (!context) throw new Error('Ordinary enclosing Vue provide/inject was not forwarded')
    const objects = runtime.makeObjects(runtime.model.host === 'foreign-classic')
    const detach = runtime.attach({ renderer: native.renderer.instance, scene: native.scene.value, camera: () => native.camera.activeCamera.value, lifecycle, invalidate: lifecycle ? () => lifecycle.invalidate() : () => native.renderer.invalidate(), objects, context: context.value, contextRead: () => context.value })
    onBeforeUnmount(() => { detach(); objects.dispose() })
    return () => { if (props.fault === 'setup') throw new Error('Actual native Vue child render/setup failure requested by fixture'); return [h('primitive', { object: objects.main, dispose: false }), h('primitive', { object: objects.sibling, dispose: false })] }
  },
})
const OwnedProbe = defineComponent({ props: ['runtime', 'fault'], setup(props) { const lifecycle = useGradientCanvas(); return () => h(Geometry, { runtime: props.runtime, lifecycle, fault: props.fault }) } })
const SDKConsumer = defineComponent({ props: ['runtime', 'name'], setup(props) { const lifecycle = useGradientCanvas(); const detach = props.runtime.attachConsumer(lifecycle, props.name); onBeforeUnmount(detach); return () => null } })
const ConsumerBoundary = defineComponent({ props: ['runtime', 'name'], setup(props, { slots }) { const failed = shallowRef(false); onErrorCaptured(error => { props.runtime.report(error, 'actual foreign Vue consumer boundary: ' + props.name); console.error(error); failed.value = true; return false }); return () => failed.value ? null : slots.default?.() } })
const HostDriver = defineComponent({
  props: ['runtime', 'host'],
  setup(props) {
    const native = useTresContext(), host = props.host
    native.controls.value = markRaw(host.controls)
    host.framework = () => ({ invalidate: native.renderer.invalidate, advance: native.renderer.advance, replaceRenderFunction: native.renderer.replaceRenderFunction, loopStart: native.renderer.loop.start, loopStop: native.renderer.loop.stop, camera: native.camera.activeCamera.value, controls: native.controls.value })
    host.loopIsActive = () => native.renderer.loop.isActive.value
    host.bind(native.scene.value, native.camera.activeCamera.value, () => native.renderer.invalidate(), camera => { native.camera.registerCamera(markRaw(camera), true); native.camera.setActiveCamera(camera) })
    const stock = props.runtime.model.stockTres
    host.nativeSuccessSource = stock ? 'stock tres.renderer.onRender' : 'tres.renderer.onRender'
    const rendered = native.renderer.onRender(renderer => host.recordNativeRenderSuccess(renderer, stock))
    const before = native.renderer.loop.onBeforeLoop(() => { host.path.nativeLoopBefore++ })
    const after = native.renderer.loop.onLoop(() => { host.path.nativeLoopAfter++ })
    onBeforeUnmount(() => { rendered.off(); before.off(); after.off() })
    if (!stock) {
      const renderHost = notifySuccess => { host.draw(); return host.notifySuccess(notifySuccess) }
      useLoop().render(notifySuccess => host.nativeCaller(renderHost, notifySuccess))
    }
    return () => null
  },
})
const Foreign = defineComponent({
  props: ['runtime', 'model'],
  setup(props) {
    const host = shallowRef()
    const camera = markRaw(new PerspectiveCamera(43, 1, 0.1, 100))
    const factory = ({ canvas }) => { host.value = createForeignHost(props.runtime, unref(canvas), camera); return markRaw(host.value.renderer) }
    onBeforeUnmount(() => { if (host.value) { const retirement = props.runtime.trackRetirement(host.value.close()); void retirement.catch(error => { props.runtime.report(error, 'foreign Vue teardown'); console.error(error) }) } })
    return () => h(props.model.stockTres ? WebGPUTresCanvas : TresCanvas, { renderer: factory, camera, dpr: props.model.pixelDensity, renderMode: props.model.hostDrive ? 'always' : 'on-demand', enableProvideBridge: true, onError: error => { props.runtime.report(error, 'native foreign Tres error'); console.error(error) } }, { default: () => {
      const model = props.model
      return host.value ? [
        h(HostDriver, { key: 'host-driver', runtime: props.runtime, host: host.value }),
        h(Geometry, { key: 'geometry', runtime: props.runtime, fault: model.fault }),
        model.stockTres && model.sdkFirst ? h(ShaderGradient, { key: 'external-gradient', mode: 'external', animate: 'off', onError: error => props.runtime.report(error, 'stock external Gradient onError') }) : null,
        ...[['first', model.sdkFirst], ['second', model.sdkSecond]].map(([name, present]) => present ? h(ConsumerBoundary, { key: name, runtime: props.runtime, name }, { default: () => h(SDKConsumer, { runtime: props.runtime, name }) }) : null),
      ] : null
    } })
  },
})
export const VueApp = defineComponent({
  props: { runtime: { type: Object, required: true } },
  setup(props) {
    const runtime = props.runtime, revision = shallowRef(0)
    provide(enclosingKey, computed(() => { void revision.value; return runtime.model.contextValue }))
    onMounted(() => { runtime.adapter.render = () => { revision.value++ } })
    onBeforeUnmount(() => { runtime.adapter.render = () => {} })
    return () => {
      void revision.value
      const model = { ...runtime.model }
      const content = model.host === 'owned'
        ? h(ShaderGradientCanvas, { key: model.epoch, ...canvasProps(runtime), style: { position: 'relative', width: '100%', height: '100%' } }, { default: () => h(OwnedProbe, { runtime, fault: runtime.model.fault }), fallback: ({ state }) => h('div', { class: 'fallback', 'data-fallback': state.status }, state.status) })
        : h(Foreign, { key: model.host + '-' + model.epoch, runtime, model })
      return h('section', null, [
        h('nav', null, [h('button', { onClick: () => runtime.set({ play: !model.play }) }, 'Toggle play'), h('button', { onClick: () => runtime.set({ active: !model.active }) }, 'Toggle active'), h('button', { onClick: () => runtime.edit({ scale: 1.25, color: '#317be8' }) }, 'Edit real geometry and tint'), h('button', { onClick: () => runtime.set({ present: !model.present }) }, 'Mount / unmount')]),
        h('div', { class: 'stage', style: { width: model.width + 'px', height: model.height + 'px' } }, model.present ? content : null),
      ])
    }
  },
})
`
}
function svelteFixture() {
  return String.raw`<script>
  import { onMount, setContext } from 'svelte'
  import { ShaderGradientCanvas } from '@shadergradient/svelte'
  import SvelteScene from './SvelteScene.svelte'
  import SvelteHost from './SvelteHost.svelte'
  let { runtime } = $props()
  let revision = $state(0)
  const model = $derived.by(() => { void revision; return { ...runtime.model } })
  setContext('fixture-enclosing-context', { get value() { return model.contextValue } })
  onMount(() => { runtime.adapter.render = () => { revision++ }; return () => { runtime.adapter.render = () => {} } })
</script>
<section>
  <nav>
    <button onclick={() => runtime.set({ play: !model.play })}>Toggle play</button>
    <button onclick={() => runtime.set({ active: !model.active })}>Toggle active</button>
    <button onclick={() => runtime.edit({ scale: 1.25, color: '#317be8' })}>Edit real geometry and tint</button>
    <button onclick={() => runtime.set({ present: !model.present })}>Mount / unmount</button>
  </nav>
  {#key runtime}
    <div class="stage" style:width={model.width + 'px'} style:height={model.height + 'px'}>
      {#if model.present}
        {#key model.host + '-' + model.epoch}
          {#if model.host === 'owned'}
            <ShaderGradientCanvas backend={model.backend} active={model.active} lazyLoad={model.lazyLoad} respectReducedMotion={model.respectReducedMotion} pixelDensity={model.pixelDensity} fov={model.fov} preserveDrawingBuffer={model.preserveDrawingBuffer} powerPreference={model.powerPreference} pointerEvents="auto" style="width:100%;height:100%" onRendererState={runtime.onState} onError={error => runtime.report(error, 'Canvas onError')}>
              {#snippet fallback(state)}<div class="fallback" data-fallback={state.status}>{state.status}</div>{/snippet}
              <SvelteScene {runtime} {model} />
            </ShaderGradientCanvas>
          {:else}
            <SvelteHost {runtime} {model} />
          {/if}
        {/key}
      {/if}
    </div>
  {/key}
</section>
`
}
function svelteScene() {
  return String.raw`<script>
  import { getContext, onMount, onDestroy, untrack } from 'svelte'
  import { T, useTask, useThrelte } from '@threlte/core'
  import { ShaderGradient } from '@shadergradient/svelte'
  let { runtime, model, host } = $props()
  // SvelteApp keys by runtime and host generation. These Three allocations and
  // callbacks belong to that immutable mount; replacement tears them down first.
  const session = untrack(() => ({ runtime, host }))
  const native = useThrelte()
  const context = getContext('fixture-enclosing-context')
  if (!context) throw new Error('Ordinary enclosing Svelte context was not forwarded')
  const objects = session.runtime.makeObjects(session.host?.classic ?? false)
  onDestroy(() => objects.dispose())
  const setupValid = $derived.by(() => { if (model.fault === 'setup') throw new Error('Actual native Svelte child setup/render failure requested by fixture'); return true })
  let reducedMotion = $state(false)
  useTask(delta => session.runtime.tick(delta, objects), { running: () => model.play && model.active && (!model.respectReducedMotion || !reducedMotion) })
  if (session.host) {
    native.autoRenderTask.stop()
    useTask(() => session.host.draw(), { stage: native.renderStage, after: native.autoRenderTask, autoInvalidate: false })
  }
  onMount(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => { reducedMotion = media.matches }
    update(); media.addEventListener('change', update)
    if (session.host) session.host.framework = () => ({ invalidate: native.invalidate, renderer: native.renderer, camera: native.camera.current, renderStage: native.renderStage, autoRenderTask: native.autoRenderTask })
    session.host?.bind(native.scene, native.camera.current, native.invalidate, camera => native.camera.set(camera))
    const detach = session.runtime.attach({ renderer: native.renderer, scene: native.scene, camera: () => native.camera.current, invalidate: native.invalidate, objects, context: context.value, contextRead: () => context.value })
    return () => { media.removeEventListener('change', update); detach() }
  })
  $effect(() => {
    model.sdkFirst; model.sdkSecond; model.postprocessing; model.fault
    if (session.host) native.invalidate()
  })
</script>
{#if setupValid}
  <T is={objects.main} dispose={false} />
  <T is={objects.sibling} dispose={false} />
  {#if session.host?.classic}
    <!-- Bounded, separated meshes keep both removals optically observable. -->
    {#if model.sdkFirst}
      <ShaderGradient mode="external" animate={model.play ? 'on' : 'off'} type="sphere" uStrength={0} uAmplitude={0} positionX={-1.5} positionY={-0.65} positionZ={0.25} onError={error => session.runtime.report(error, 'actual classic external Gradient first')} />
    {/if}
    {#if model.sdkSecond}
      <ShaderGradient mode="external" animate={model.play ? 'on' : 'off'} type="sphere" uStrength={0} uAmplitude={0} positionX={1.5} positionY={-0.65} positionZ={0.25} onError={error => session.runtime.report(error, 'actual classic external Gradient second')} />
    {/if}
  {/if}
{/if}
`
}
function clientEntry(selected) {
  const branches = selected
    .map((kind) =>
      kind === 'react'
        ? `if (kind === 'react') {
  const [{ default: React }, { hydrateRoot, createRoot }, { ReactApp }] = modules
  const element = React.createElement(ReactApp, { runtime })
  const root = ssr ? hydrateRoot(target, element, { onRecoverableError: error => runtime.report(error, 'React hydration recoverable error') }) : createRoot(target)
  runtime.adapter.unmount = async () => root.unmount()
  if (!ssr) root.render(element)
}`
        : kind === 'vue'
          ? `if (kind === 'vue') {
  const [{ createApp, createSSRApp, nextTick }, { VueApp }] = modules
  const app = (ssr ? createSSRApp : createApp)(VueApp, { runtime })
  app.config.errorHandler = error => runtime.report(error, 'Vue error handler')
  app.config.warnHandler = (message, instance, trace) => runtime.report(new Error(message + '\\n' + trace), 'Vue warning/hydration')
  runtime.adapter.unmount = async () => { app.unmount(); await nextTick() }
  app.mount(target)
}`
          : `if (kind === 'svelte') {
  const [{ hydrate, mount, unmount }, { default: SvelteApp }] = modules
  const app = (ssr ? hydrate : mount)(SvelteApp, { target, props: { runtime }, ...(ssr ? { recover: false } : {}) })
  runtime.adapter.unmount = () => unmount(app)
}`
    )
    .join('\n')
  const preload = selected
    .map((kind) =>
      kind === 'react'
        ? "if (kind === 'react') modules = await Promise.all([import('react'), import('react-dom/client'), import('./ReactApp.js')])"
        : kind === 'vue'
          ? "if (kind === 'vue') modules = await Promise.all([import('vue'), import('./VueApp.js')])"
          : "if (kind === 'svelte') modules = await Promise.all([import('svelte'), import('./SvelteApp.svelte')])"
    )
    .join('\n')
  return `import { createRuntime } from './runtime.js'
import { initialModel, selectFramework } from './model.js'
const target = document.getElementById('app')
const ssr = target.dataset.ssr === 'true'
const state = JSON.parse(document.getElementById('fixture-state').textContent)
const kind = ssr ? state.kind : selectFramework(location.search)
const runtime = createRuntime(ssr ? state.model : initialModel(location.search))
const previous = Object.getOwnPropertyDescriptor(window, '__canvas')
if (previous) throw new Error('Fixture window.__canvas already owned')
Object.defineProperty(window, '__canvas', { configurable: true, value: runtime })
const teardown = runtime.teardown
runtime.teardown = async () => { try { return await teardown() } finally { if (window.__canvas === runtime) delete window.__canvas } }
try {
  // Imports may legitimately install framework-owned console handlers. Import
  // definitions first (SSR-safe, no renderer construction); observe only after
  // that ownership is established, but still before mounting/hydration/init.
  let modules
${preload}
  if (!modules) throw new Error('Framework not prepared: ' + kind)
  runtime.install()
  if (new URLSearchParams(location.search).get('holdInitialization') === 'true') runtime.holdInitialization()
  const initialHTML = target.innerHTML
  runtime.raw.events.push({ type: 'before-hydration-or-mount', ssr, initialHTML, canvasCount: target.querySelectorAll('canvas').length, fallbacks: [...target.querySelectorAll('[data-fallback]')].map(node => node.dataset.fallback) })
${branches}
} catch (error) {
  runtime.report(error, 'actual client mount/hydration')
  try { await runtime.teardown() } catch (cleanupError) { throw new AggregateError([error, cleanupError], 'Actual mount/hydration and cleanup failed') }
  throw error
}
`
}
function serverSource() {
  return `// Parent-run production SSR server; binds only the requested loopback port.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render } from './dist-server/ssr-entry.js'
const args = process.argv.slice(2)
if (args.length !== 2 || args[0] !== '--port' || !/^\\d+$/.test(args[1]) || Number(args[1]) < 1 || Number(args[1]) > 65535) throw new Error('Usage: node server.mjs --port PORT')
const root = resolve(dirname(fileURLToPath(import.meta.url)), 'dist')
const template = await readFile(resolve(root, 'index.html'), 'utf8')
const types = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1')
    if (url.pathname === '/') {
      const rendered = await render(url.search)
      const state = JSON.stringify(rendered.state).replaceAll('<', String.fromCharCode(92) + 'u003c')
      const html = template.replace('<!--app-head-->', () => rendered.head).replace('<!--app-html-->', () => rendered.body).replace('data-ssr="false"', 'data-ssr="true"').replace('<script id="fixture-state" type="application/json">null</script>', () => '<script id="fixture-state" type="application/json">' + state + '</script>')
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); response.end(html); return
    }
    const file = resolve(root, '.' + decodeURIComponent(url.pathname))
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) { response.writeHead(404); response.end('Not found'); return }
    response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }); response.end(await readFile(file))
  } catch (error) { console.error(error); response.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'content-type': 'text/plain' }); response.end(error.stack ?? String(error)) }
})
server.listen(Number(args[1]), '127.0.0.1', () => console.log('Packed Canvas SSR listening on 127.0.0.1:' + args[1]))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(error => { if (error) { console.error(error); process.exitCode = 1 } }))
`
}

function modelSource() {
  return String.raw`import config from './fixture-config.json'
export { config }
export const defaults = { host: 'owned', sdkFirst: true, sdkSecond: true, postprocessing: false, hostDrive: false, stockTres: false, initialSelection: false, nanThreshold: false, fault: 'none', backend: 'auto', active: true, play: false, lazyLoad: false, respectReducedMotion: true, pixelDensity: 1, fov: 45, width: 480, height: 320, present: true, epoch: 0, contextValue: 'enclosing-A', preserveDrawingBuffer: false, powerPreference: 'default' }
export function initialModel(search = '') {
  const query = new URLSearchParams(search)
  const model = { ...defaults }
  for (const [key, fallback] of Object.entries(defaults)) {
    if (!query.has(key)) continue
    const value = query.get(key)
    if (typeof fallback === 'boolean') { if (!['true', 'false'].includes(value)) throw new Error('Invalid ' + key); model[key] = value === 'true' }
    else if (typeof fallback === 'number') { const number = Number(value); if (!value.trim() || !Number.isFinite(number) || number < 0) throw new Error('Invalid ' + key); model[key] = number }
    else model[key] = value
  }
  if (!['owned', 'foreign-classic', 'foreign-common'].includes(model.host)) throw new Error('Invalid host')
  if (!['none', 'setup', 'render'].includes(model.fault)) throw new Error('Invalid fault')
  if (!['auto', 'webgl2'].includes(model.backend)) throw new Error('Invalid backend')
  if (!['default', 'low-power', 'high-performance'].includes(model.powerPreference)) throw new Error('Invalid powerPreference')
  return model
}
export function selectFramework(search = '') { const kind = new URLSearchParams(search).get('framework') ?? config.selected[0]; if (!config.selected.includes(kind)) throw new Error('Framework not prepared: ' + kind); return kind }
export const canvasProps = runtime => ({ backend: runtime.model.backend, active: runtime.model.active, lazyLoad: runtime.model.lazyLoad, ...(runtime.model.nanThreshold ? { threshold: Number.NaN } : {}), respectReducedMotion: runtime.model.respectReducedMotion, pixelDensity: runtime.model.pixelDensity, fov: runtime.model.fov, preserveDrawingBuffer: runtime.model.preserveDrawingBuffer, powerPreference: runtime.model.powerPreference, pointerEvents: 'auto', onRendererState: runtime.onState, onError: error => runtime.report(error, 'Canvas onError') })
`
}

function hostSource() {
  return String.raw`import { Scene, PerspectiveCamera, WebGPURenderer, RenderPipeline, DataTexture, EquirectangularReflectionMapping, Color } from 'three/webgpu'
import { WebGLRenderer, NoToneMapping, ACESFilmicToneMapping, LinearSRGBColorSpace, SRGBColorSpace } from 'three'
import { pass, vec4 } from 'three/tsl'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
const ids = new WeakMap()
let nextId = 0
function id(value) { if (!value || (typeof value !== 'object' && typeof value !== 'function')) return null; if (!ids.has(value)) ids.set(value, ++nextId); return ids.get(value) }
export function createForeignHost(runtime, canvas, camera = new PerspectiveCamera(43, 1, 0.1, 100)) {
  const classic = runtime.model.host === 'foreign-classic'
  const renderer = classic ? new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: runtime.model.preserveDrawingBuffer }) : new WebGPURenderer({ canvas, antialias: true, forceWebGL: runtime.model.backend === 'webgl2' })
  const nativeRecord = runtime.trackHostRenderer(renderer)
  let initialization
  if (!classic) {
    const original = renderer.init
    const descriptor = Object.getOwnPropertyDescriptor(renderer, 'init')
    const forwarded = function (...args) { if (!initialization) initialization = Reflect.apply(original, this, args); return initialization }
    renderer.init = forwarded
    runtime.ownCleanup(() => { if (renderer.init === forwarded) { if (descriptor) Object.defineProperty(renderer, 'init', descriptor); else delete renderer.init } else runtime.report(new Error('Host init descriptor replaced'), 'host cleanup') })
  }
  runtime.gateHostDisposal(renderer, () => initialization, releaseOwnedResources)
  camera.position.set(0, 0, 5)
  camera.lookAt(0, 0, 0)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = false
  const environments = []
  function environment() {
    const texture = new DataTexture(new Uint8Array([70, 90, 140, 255, 160, 110, 80, 255]), 2, 1)
    texture.mapping = EquirectangularReflectionMapping
    texture.needsUpdate = true
    environments.push(texture)
    return texture
  }
  const scene = new Scene()
  scene.background = new Color('#122334')
  scene.environment = environment()
  const path = { frames: 0, processedFrames: 0, directFrames: 0, newerRenderCalls: 0, closeCalls: 0, disposals: 0, drawCalls: 0, drawReturns: 0, drawThrows: 0, noCanvasWriteReturns: 0, notifySuccessCalls: 0, notifySuccessReturns: 0, notifySuccessThrows: 0, nativeRenderSuccesses: 0, nativeLoopBefore: 0, nativeLoopAfter: 0, nativeCallerCalls: 0, nativeCallerReturns: 0, nativeCallerThrows: 0 }
  let pipeline, scenePass, composer, retirement, latestWrapper, previousRender, setCamera, nativeRequest
  let rootCallback, nativeOutput
  const opaqueLoans = [], nativeAfterRenderTails = [], nativeRenderEvents = [], nativeCallerErrors = []
  let resourcesReleased = false
  function callbackDescriptor(value) {
    if (!value) return null
    return 'value' in value
      ? { configurable: value.configurable, enumerable: value.enumerable, writable: value.writable }
      : { configurable: value.configurable, enumerable: value.enumerable, get: runtime.identify(value.get), set: runtime.identify(value.set) }
  }
  function effectiveCallbackDescriptor(root, key = 'onAfterRender') {
    for (let target = root; target; target = Object.getPrototypeOf(target)) {
      const descriptor = Object.getOwnPropertyDescriptor(target, key)
      if (descriptor) return descriptor
    }
    return undefined
  }
  function recordRootCallback(observation, phase, receiver, args) {
    if (!observation.active) return
    if (observation.events.length === 256) observation.events.shift()
    observation.events.push({
      sequence: ++observation.sequence, thisId: runtime.identify(receiver), argsLength: args.length,
      renderer: runtime.identify(args[0]), scene: runtime.identify(args[1]),
      camera: runtime.identify(args[2]), target: runtime.identify(args[3]), phase,
    })
  }
  function observeRootCallback(nativeScene) {
    if (rootCallback) {
      if (rootCallback.scene !== nativeScene) throw new Error('An immutable native host cannot migrate its observed root')
      return
    }
    if (runtime.raw.consumers.some(consumer => consumer.mounted && consumer.renderer === runtime.identify(renderer)))
      throw new Error('Observe the actual native root before SDK mounting')
    const descriptor = Object.getOwnPropertyDescriptor(nativeScene, 'onAfterRender')
    const previous = effectiveCallbackDescriptor(nativeScene)?.value
    if (typeof previous !== 'function') throw new Error('Native root has no callable onAfterRender')
    const prototype = Object.getPrototypeOf(nativeScene)
    const observation = { scene: nativeScene, descriptor, previous, prototype, active: true, sequence: 0, events: [], accessorReads: 0, newer: undefined, accessorGetter: undefined, nestedDefault: undefined, savedCallbackTail: undefined }
    observation.baseline = function (...args) {
      recordRootCallback(observation, 'baseline', this, args)
      return Reflect.apply(previous, this, args)
    }
    if (descriptor) {
      const installed = 'value' in descriptor ? { ...descriptor, value: observation.baseline } : { configurable: descriptor.configurable, enumerable: descriptor.enumerable, writable: true, value: observation.baseline }
      Object.defineProperty(nativeScene, 'onAfterRender', installed)
    } else {
      // An instance-only prototype keeps the real callback inherited without
      // changing Scene.prototype or any other native host's callback.
      observation.observerPrototype = Object.create(prototype, {
        onAfterRender: { configurable: true, enumerable: false, writable: true, value: observation.baseline },
      })
      Object.setPrototypeOf(nativeScene, observation.observerPrototype)
    }
    rootCallback = observation
  }
  function retireRootCallback() {
    const observation = rootCallback
    if (!observation) return
    observation.active = false
    const root = observation.scene
    const descriptor = Object.getOwnPropertyDescriptor(root, 'onAfterRender')
    const ownDataCallback = descriptor && 'value' in descriptor &&
      (descriptor.value === observation.baseline || (observation.newer && descriptor.value === observation.newer))
    const ownAccessor = descriptor && observation.accessorGetter &&
      descriptor.get === observation.accessorGetter && descriptor.set === undefined
    if (ownDataCallback || ownAccessor) {
      // Immutable readonly slots remain legal forwarders. Never reinstall a
      // retired SDK hook or overwrite an intervening host callback/attributes.
      if (descriptor.configurable) {
        if (observation.descriptor) Object.defineProperty(root, 'onAfterRender', observation.descriptor)
        else delete root.onAfterRender
      } else if (descriptor.writable) {
        Object.defineProperty(root, 'onAfterRender', { value: observation.previous })
      }
    }
    if (observation.observerPrototype) {
      if (Object.getPrototypeOf(root) === observation.observerPrototype && Object.isExtensible(root))
        Object.setPrototypeOf(root, observation.prototype)
      if (Object.getOwnPropertyDescriptor(observation.observerPrototype, 'onAfterRender')?.value === observation.baseline)
        delete observation.observerPrototype.onAfterRender
    }
  }
  function nestedDefaultEvent(loan, phase, invocation, sceneId, cameraId, targetId, outcome) {
    if (loan.events.length === 256) loan.events.shift()
    const entry = {
      sequence: ++loan.sequence, phase, invocation: invocation?.sequence ?? null,
      parent: invocation?.parent ?? null, scene: sceneId, camera: cameraId, target: targetId, outcome,
    }
    loan.events.push(entry)
    return entry
  }
  function activeNativeInvocation() {
    const sequence = nativeRecord.renderActive.at(-1)
    return nativeRecord.renderObservations.findLast(entry => entry.sequence === sequence)
  }
  function installNestedDefault() {
    const root = rootCallback.scene
    if (rootCallback.nestedDefault) throw new Error('A nested native default draw is already installed')
    const descriptor = Object.getOwnPropertyDescriptor(root, 'onBeforeRender')
    const previous = effectiveCallbackDescriptor(root, 'onBeforeRender')?.value
    if (typeof previous !== 'function') throw new Error('Native root has no callable onBeforeRender')
    const auxiliary = new Scene()
    auxiliary.name = 'fixture-native-before-render-default-scene'
    auxiliary.background = new Color('#41582b')
    const objects = runtime.makeObjects(classic)
    auxiliary.add(objects.main, objects.sibling)
    const sceneResources = runtime.makeOwnedResources([['native-before-render-default.scene', auxiliary]])
    sceneResources.kind = 'native-before-render-default-scene'
    nativeRecord.resources.push(objects, sceneResources)
    const loan = {
      scene: auxiliary, descriptor, previous, objects, sceneResources, active: false, inHook: false,
      guarded: 0, calls: 0, returns: 0, throws: 0, restored: false, retired: false,
      sequence: 0, events: [], pending: new Set(), previousOutcome: nativeRecord.fixtureRenderOutcome,
    }
    loan.disposeResources = () => {
      const failures = []
      for (const dispose of [() => objects.dispose(), () => sceneResources.dispose()]) {
        try { dispose() } catch (error) { failures.push(error) }
      }
      if (failures.length) throw new AggregateError(failures, 'Nested native default resource disposal failed')
      loan.retired = true
    }
    const auxiliaryDescriptor = Object.getOwnPropertyDescriptor(auxiliary, 'onBeforeRender')
    const auxiliaryPrevious = effectiveCallbackDescriptor(auxiliary, 'onBeforeRender')?.value
    loan.auxiliaryHook = function (...args) {
      const result = Reflect.apply(auxiliaryPrevious, this, args)
      if (loan.active && loan.inHook && this === auxiliary && args[0] === renderer) {
        loan.nestedEntry = nestedDefaultEvent(loan, 'nested-default', activeNativeInvocation(),
          runtime.identify(args[1]), runtime.identify(args[2]), runtime.identify(renderer.getRenderTarget()), 'entered')
      }
      return result
    }
    loan.outcome = function (invocation) {
      loan.previousOutcome?.(invocation)
      if (!loan.pending.delete(invocation.sequence)) return
      nestedDefaultEvent(loan, 'outer-return', invocation,
        invocation.scene, invocation.camera, invocation.renderTarget, invocation.outcome)
    }
    loan.hook = function (...args) {
      if (!loan.active || this !== root || args[0] !== renderer || args[1] !== root)
        return Reflect.apply(previous, this, args)
      if (loan.inHook) {
        loan.guarded++
        return Reflect.apply(previous, this, args)
      }
      loan.inHook = true
      const invocation = activeNativeInvocation()
      if (invocation) loan.pending.add(invocation.sequence)
      const entry = nestedDefaultEvent(loan, 'before-callback', invocation,
        runtime.identify(args[1]), runtime.identify(args[2]), runtime.identify(renderer.getRenderTarget()), 'entered')
      try {
        const result = Reflect.apply(previous, this, args)
        entry.outcome = 'returned'
        const previousTarget = renderer.getRenderTarget()
        const previousOutput = renderer.getOutputRenderTarget?.() ?? null
        let nestedError
        loan.nestedEntry = undefined
        try {
          renderer.setOutputRenderTarget?.(null)
          renderer.setRenderTarget(null)
          loan.calls++
          try {
            renderer.render(auxiliary, args[2])
            loan.returns++
            if (loan.nestedEntry) loan.nestedEntry.outcome = 'returned'
          } catch (error) {
            loan.throws++
            if (loan.nestedEntry) loan.nestedEntry.outcome = 'threw'
            throw error
          }
        } catch (error) {
          nestedError = error
          throw error
        } finally {
          const failures = []
          try { renderer.setRenderTarget(previousTarget) } catch (error) { failures.push(error) }
          try { renderer.setOutputRenderTarget?.(previousOutput) } catch (error) { failures.push(error) }
          if (failures.length)
            throw new AggregateError(nestedError ? [nestedError, ...failures] : failures, 'Nested native default target restoration failed')
        }
        return result
      } catch (error) {
        if (entry.outcome === 'entered') entry.outcome = 'threw'
        throw error
      } finally {
        loan.inHook = false
        loan.nestedEntry = undefined
      }
    }
    loan.installedDescriptor = descriptor && 'value' in descriptor
      ? { ...descriptor, value: loan.hook }
      : { configurable: descriptor?.configurable ?? true, enumerable: descriptor?.enumerable ?? false, writable: true, value: loan.hook }
    loan.restore = () => {
      loan.active = false
      if (nativeRecord.fixtureRenderOutcome === loan.outcome)
        nativeRecord.fixtureRenderOutcome = loan.previousOutcome
      loan.pending.clear()
      const current = Object.getOwnPropertyDescriptor(root, 'onBeforeRender')
      if (current?.value === loan.hook) {
        const installed = loan.installedDescriptor
        if (current.configurable === installed.configurable && current.enumerable === installed.enumerable && current.writable === installed.writable) {
          if (descriptor) Object.defineProperty(root, 'onBeforeRender', descriptor)
          else delete root.onBeforeRender
          loan.restored = true
        } else if (current.writable) {
          Object.defineProperty(root, 'onBeforeRender', { value: previous })
          loan.restored = true
        }
      }
      if (Object.getOwnPropertyDescriptor(auxiliary, 'onBeforeRender')?.value === loan.auxiliaryHook) {
        if (auxiliaryDescriptor) Object.defineProperty(auxiliary, 'onBeforeRender', auxiliaryDescriptor)
        else delete auxiliary.onBeforeRender
      }
    }
    try {
      Object.defineProperty(auxiliary, 'onBeforeRender', { configurable: true, enumerable: false, writable: true, value: loan.auxiliaryHook })
      Object.defineProperty(root, 'onBeforeRender', loan.installedDescriptor)
      nativeRecord.fixtureRenderOutcome = loan.outcome
      loan.active = true
      rootCallback.nestedDefault = loan
    } catch (error) {
      const failures = [error]
      try { loan.restore() } catch (cleanupError) { failures.push(cleanupError) }
      try { loan.disposeResources() } catch (cleanupError) { failures.push(cleanupError) }
      if (failures.length > 1) throw new AggregateError(failures, 'Nested native default installation and cleanup failed')
      throw error
    }
    return loan
  }
  function retireNestedDefault() {
    const loan = rootCallback?.nestedDefault
    if (!loan) return
    const failures = []
    try { loan.restore() } catch (error) { failures.push(error) }
    try { loan.disposeResources() } catch (error) { failures.push(error) }
    if (failures.length) throw new AggregateError(failures, 'Nested native default retirement failed')
  }
  function installSavedCallbackTail(descriptor) {
    const observation = rootCallback
    const root = observation.scene
    if (observation.savedCallbackTail) throw new Error('A saved native callback tail is already installed')
    const saved = descriptor.value
    let auxiliary, objects, sceneResources, target
    const loan = {
      saved, active: false, inHook: false, disposeAttempted: false,
      guarded: 0, calls: 0, returns: 0, throws: 0, restored: false, retired: false,
    }
    loan.disposeResources = () => {
      loan.active = false
      if (loan.disposeAttempted) return
      loan.disposeAttempted = true
      const failures = []
      for (const dispose of [
        () => objects?.dispose(),
        () => sceneResources ? sceneResources.dispose() : auxiliary?.dispose(),
        () => target?.dispose(),
      ]) {
        try { dispose() } catch (error) { failures.push(error) }
      }
      if (failures.length) throw new AggregateError(failures, 'Saved native callback tail resource disposal failed')
      loan.retired = true
    }
    loan.retire = () => {
      loan.active = false
      const failures = []
      try { loan.restore?.() } catch (error) { failures.push(error) }
      try { loan.disposeResources() } catch (error) { failures.push(error) }
      if (failures.length) throw new AggregateError(failures, 'Saved native callback tail retirement failed')
    }
    runtime.ownCleanup(loan.retire)
    try {
      target = runtime.createRenderTarget(renderer, 'saved-callback-after-tail')
      auxiliary = new Scene()
      auxiliary.name = 'fixture-saved-callback-offscreen-scene'
      auxiliary.background = new Color('#29453c')
      sceneResources = runtime.makeOwnedResources([['saved-callback-after-tail.scene', auxiliary]])
      sceneResources.kind = 'saved-callback-after-tail-scene'
      nativeRecord.resources.push(sceneResources)
      objects = runtime.makeObjects(classic)
      nativeRecord.resources.push(objects)
      auxiliary.add(objects.main, objects.sibling)
      Object.assign(loan, { scene: auxiliary, target, objects, sceneResources })
    const forwardSaved = (receiver, args) => {
      recordRootCallback(observation, 'saved-callback', receiver, args)
      return Reflect.apply(saved, receiver, args)
    }
    loan.hook = function (...args) {
      recordRootCallback(observation, 'saved-tail-entry', this, args)
      if (!loan.active || this !== root || args[0] !== renderer || args[1] !== root)
        return forwardSaved(this, args)
      if (loan.inHook) {
        loan.guarded++
        return forwardSaved(this, args)
      }
      loan.inHook = true
      try {
        const previousTarget = renderer.getRenderTarget()
        const previousOutput = renderer.getOutputRenderTarget?.() ?? null
        let nestedError
        try {
          renderer.setOutputRenderTarget?.(null)
          renderer.setRenderTarget(target.target)
          loan.calls++
          try {
            renderer.render(auxiliary, args[2])
            loan.returns++
          } catch (error) {
            loan.throws++
            throw error
          }
        } catch (error) {
          nestedError = error
          throw error
        } finally {
          const failures = []
          try { renderer.setRenderTarget(previousTarget) } catch (error) { failures.push(error) }
          try { renderer.setOutputRenderTarget?.(previousOutput) } catch (error) { failures.push(error) }
          if (failures.length)
            throw new AggregateError(nestedError ? [nestedError, ...failures] : failures, 'Saved native callback tail target restoration failed')
        }
        return forwardSaved(this, args)
      } finally {
        loan.inHook = false
      }
    }
    loan.restore = () => {
      loan.active = false
      const current = Object.getOwnPropertyDescriptor(root, 'onAfterRender')
      if (current?.value === loan.hook && (current.configurable || current.writable)) {
        // Keep any newer attributes. The saved callable is the retired SDK
        // hook, not a descriptor that the fixture may reinstall at teardown.
        Object.defineProperty(root, 'onAfterRender', { value: observation.baseline })
        loan.restored = true
      }
    }
      Object.defineProperty(root, 'onAfterRender', { ...descriptor, value: loan.hook })
      loan.active = true
      observation.savedCallbackTail = loan
    } catch (error) {
      const failures = [error]
      try { loan.retire() } catch (cleanupError) { failures.push(cleanupError) }
      if (failures.length > 1) throw new AggregateError(failures, 'Saved native callback tail installation and cleanup failed')
      throw error
    }
  }
  function retireSavedCallbackTail() {
    rootCallback?.savedCallbackTail?.retire()
  }
  function retireNativeOutput() {
    if (!nativeOutput) return
    if (renderer.toneMapping === nativeOutput.writtenToneMapping) renderer.toneMapping = nativeOutput.toneMapping
    if (renderer.outputColorSpace === nativeOutput.writtenColorSpace) renderer.outputColorSpace = nativeOutput.outputColorSpace
    nativeOutput = undefined
  }
  async function releaseOwnedResources() {
    if (resourcesReleased) return
    resourcesReleased = true
    host.closed = true
    if (classic || renderer.initialized) await renderer.setAnimationLoop(null)
    host.restoreRender()
    host.restoreOpaqueRender()
    for (const loan of opaqueLoans) { loan.target.dispose(); loan.active = false; loan.retired = true }
    host.restoreNativeAfterRenderTail()
    for (const loan of nativeAfterRenderTails) loan.disposeResources()
    retireNestedDefault()
    retireSavedCallbackTail()
    retireRootCallback()
    retireNativeOutput()
    controls.dispose()
    scenePass?.dispose(); pipeline?.dispose()
    if (composer) { for (const node of composer.passes) node.dispose(); composer.dispose() }
    for (const texture of environments) texture.dispose()
  }
  let stockDefaultReturns = 0
  const host = {
    renderer, camera, scene, controls, classic, closed: false, path, baseline: undefined,
    opaqueLoans, nativeAfterRenderTails, nativeRenderEvents, nativeCallerErrors, nativeSuccessSource: 'none',
    recordNativeRenderSuccess(value, stock = false) {
      path.nativeRenderSuccesses++
      nativeRenderEvents.push({ renderer: value, at: performance.now() })
      if (!stock || nativeRecord.renderDefaultReturns === stockDefaultReturns) return
      stockDefaultReturns = nativeRecord.renderDefaultReturns
      const last = nativeRecord.renderObservations.at(-1)
      if (last?.outcome !== 'returned' || last.renderTarget !== null || last.outputRenderTarget !== null ||
          last.scene !== runtime.identify(host.scene) || last.camera !== runtime.identify(host.camera)) return
      path.frames++
      path.directFrames++
      runtime.hostComplete(canvas)
    },
    nativeCaller(callback, argument) {
      path.nativeCallerCalls++
      try { const result = callback(argument); path.nativeCallerReturns++; return result }
      catch (error) { path.nativeCallerThrows++; nativeCallerErrors.push(error); throw error }
    },
    notifySuccess(callback) {
      path.notifySuccessCalls++
      try { const result = callback(); path.notifySuccessReturns++; return result }
      catch (error) { path.notifySuccessThrows++; runtime.report(error, 'real native host notifySuccess throw'); throw error }
    },
    initialize() { return classic ? Promise.resolve(renderer) : renderer.init() },
    bind(nativeScene, nativeCamera, request, changeCamera) {
      host.scene = nativeScene
      host.camera = nativeCamera
      if (nativeScene !== scene) { nativeScene.background = scene.background; nativeScene.environment = scene.environment }
      nativeRequest = request; setCamera = changeCamera
      observeRootCallback(nativeScene)
      host.baseline = host.snapshot()
      return host
    },
    request() { nativeRequest?.() },
    setNativeOutput(options) {
      if (host.closed) throw new Error('Cannot configure a retired native host')
      if (!options || typeof options !== 'object' || Array.isArray(options) ||
        Object.keys(options).length !== 2 ||
        !['none', 'aces'].includes(options.toneMapping) ||
        !['linear-srgb', 'srgb'].includes(options.outputColorSpace))
        throw new Error('setNativeOutput requires {toneMapping:none|aces,outputColorSpace:linear-srgb|srgb}')
      nativeOutput ??= { toneMapping: renderer.toneMapping, outputColorSpace: renderer.outputColorSpace }
      renderer.toneMapping = options.toneMapping === 'aces' ? ACESFilmicToneMapping : NoToneMapping
      nativeOutput.writtenToneMapping = renderer.toneMapping
      renderer.outputColorSpace = options.outputColorSpace === 'srgb' ? SRGBColorSpace : LinearSRGBColorSpace
      nativeOutput.writtenColorSpace = renderer.outputColorSpace
      return { renderer: runtime.identify(renderer), toneMapping: renderer.toneMapping, outputColorSpace: renderer.outputColorSpace }
    },
    rootCallbackSnapshot() {
      if (!rootCallback) return null
      const root = rootCallback.scene
      return {
        scene: runtime.identify(root), baselineCallback: runtime.identify(rootCallback.baseline),
        currentCallback: runtime.identify(effectiveCallbackDescriptor(root)?.value), extensible: Object.isExtensible(root),
        ownDescriptor: callbackDescriptor(Object.getOwnPropertyDescriptor(root, 'onAfterRender')),
        accessorReads: rootCallback.accessorReads,
        nestedDefault: rootCallback.nestedDefault ? {
          scene: runtime.identify(rootCallback.nestedDefault.scene),
          beforeCallback: runtime.identify(rootCallback.nestedDefault.hook),
          guarded: rootCallback.nestedDefault.guarded,
          calls: rootCallback.nestedDefault.calls, returns: rootCallback.nestedDefault.returns, throws: rootCallback.nestedDefault.throws,
          restored: rootCallback.nestedDefault.restored, retired: rootCallback.nestedDefault.retired,
          ownedDisposableIds: [...rootCallback.nestedDefault.objects.ownedDisposables, ...rootCallback.nestedDefault.sceneResources.ownedDisposables].map(entry => entry.id),
          events: rootCallback.nestedDefault.events.map(event => ({ ...event })),
        } : null,
        savedCallbackTail: rootCallback.savedCallbackTail ? {
          hook: runtime.identify(rootCallback.savedCallbackTail.hook),
          savedCallback: runtime.identify(rootCallback.savedCallbackTail.saved),
          scene: runtime.identify(rootCallback.savedCallbackTail.scene), target: rootCallback.savedCallbackTail.target.id,
          active: rootCallback.savedCallbackTail.active, guarded: rootCallback.savedCallbackTail.guarded,
          calls: rootCallback.savedCallbackTail.calls, returns: rootCallback.savedCallbackTail.returns, throws: rootCallback.savedCallbackTail.throws,
          restored: rootCallback.savedCallbackTail.restored, retired: rootCallback.savedCallbackTail.retired,
          ownedDisposableIds: [...rootCallback.savedCallbackTail.objects.ownedDisposables, ...rootCallback.savedCallbackTail.sceneResources.ownedDisposables].map(entry => entry.id),
        } : null,
        events: rootCallback.events.map(event => ({ ...event })),
      }
    },
    configureRootCallback(mode) {
      if (host.closed) throw new Error('Cannot configure a retired native host')
      if (!['nonextensible-inherited', 'readonly-own', 'readonly-own-nested-default', 'harden-current', 'reflag-current', 'newer-callback', 'accessor-own', 'saved-callback-after-tail'].includes(mode))
        throw new Error('Unknown native root callback mode')
      if (!rootCallback) throw new Error('No bound native root callback to configure')
      const root = rootCallback.scene
      const descriptor = Object.getOwnPropertyDescriptor(root, 'onAfterRender')
      const current = effectiveCallbackDescriptor(root)?.value
      if (mode === 'nonextensible-inherited' || mode === 'readonly-own' || mode === 'readonly-own-nested-default') {
        if (runtime.raw.consumers.some(consumer => consumer.mounted && consumer.renderer === runtime.identify(renderer)) ||
          current !== rootCallback.baseline)
          throw new Error('Configure immutable native callbacks before SDK mounting')
        if (mode === 'nonextensible-inherited') {
          if (descriptor) throw new Error('The nonextensible native root callback must remain inherited')
          Object.preventExtensions(root)
        } else {
          Object.defineProperty(root, 'onAfterRender', { configurable: false, enumerable: descriptor?.enumerable ?? false, writable: false, value: rootCallback.baseline })
          if (mode === 'readonly-own-nested-default') installNestedDefault()
        }
      } else if (mode === 'harden-current' || mode === 'reflag-current') {
        if (!runtime.raw.consumers.some(consumer => consumer.mounted && consumer.renderer === runtime.identify(renderer) && consumer.frames > 0) ||
          !descriptor || !('value' in descriptor) || typeof current !== 'function' || current === rootCallback.baseline)
          throw new Error('Reflag the current SDK callback only after its first completed native frame')
        Object.defineProperty(root, 'onAfterRender', { configurable: mode === 'reflag-current', enumerable: !descriptor.enumerable, writable: true, value: current })
      } else if (mode === 'accessor-own') {
        const baseline = rootCallback.baseline
        const observation = rootCallback
        const alternate = function (...args) {
          recordRootCallback(observation, 'accessor-alternate', this, args)
          return Reflect.apply(baseline, this, args)
        }
        const getter = function () {
          observation.accessorReads++
          return observation.accessorReads % 2 === 1 ? baseline : alternate
        }
        Object.defineProperty(root, 'onAfterRender', { configurable: true, enumerable: descriptor?.enumerable ?? false, get: getter, set: undefined })
        rootCallback.accessorGetter = getter
      } else if (mode === 'saved-callback-after-tail') {
        if (!runtime.raw.consumers.some(consumer => consumer.mounted && consumer.renderer === runtime.identify(renderer) && consumer.frames > 0) ||
          !descriptor || !('value' in descriptor) || typeof current !== 'function' || current === rootCallback.baseline || current === rootCallback.newer)
          throw new Error('Save the current own SDK callback only after its first completed native frame')
        installSavedCallbackTail(descriptor)
      } else {
        if (typeof current !== 'function') throw new Error('Native root has no callable onAfterRender')
        const baseline = rootCallback.baseline
        const observation = rootCallback
        const newer = function (...args) {
          recordRootCallback(observation, 'newer-callback', this, args)
          return Reflect.apply(baseline, this, args)
        }
        const installed = descriptor && 'value' in descriptor
          ? { ...descriptor, value: newer }
          : { configurable: descriptor?.configurable ?? true, enumerable: descriptor?.enumerable ?? false, writable: true, value: newer }
        Object.defineProperty(root, 'onAfterRender', installed)
        rootCallback.newer = newer
      }
      return host.rootCallbackSnapshot()
    },
    replaceEnvironment() { host.scene.environment = environment(); host.request() },
    replaceCamera() {
      const replacement = new PerspectiveCamera(47, host.camera.aspect, 0.1, 100)
      replacement.position.copy(host.camera.position); replacement.quaternion.copy(host.camera.quaternion)
      host.camera = replacement
      controls.object = replacement
      setCamera(replacement)
      if (scenePass) { scenePass.dispose(); scenePass = undefined; pipeline?.dispose(); pipeline = undefined }
      if (composer) { for (const node of composer.passes) node.dispose(); composer.dispose(); composer = undefined }
      host.request()
    },
    moveControls(x = 0.2, y = 0, z = 0) { controls.target.set(x, y, z); controls.update(); host.request() },
    replaceRender() {
      if (opaqueLoans.some(loan => loan.active)) throw new Error('Opaque host render wrapper is still owned')
      if (latestWrapper) throw new Error('Host newer render already installed')
      previousRender = renderer.render
      latestWrapper = function (...args) { path.newerRenderCalls++; return Reflect.apply(previousRender, this, args) }
      renderer.render = latestWrapper
    },
    restoreRender() { if (latestWrapper && renderer.render === latestWrapper) renderer.render = previousRender; latestWrapper = undefined },
    installOpaqueRender() {
      if (runtime.raw.consumers.some(consumer => consumer.mounted)) throw new Error('Install the opaque native host renderer before SDK hook retention')
      if (latestWrapper || opaqueLoans.some(loan => loan.active)) throw new Error('A host render wrapper is already installed')
      const target = runtime.createRenderTarget(renderer, 'opaque-host')
      const descriptor = Object.getOwnPropertyDescriptor(renderer, 'render')
      const previous = renderer.render
      const loan = { active: true, previous, target, calls: 0, returns: 0, throws: 0, restores: 0, restored: false, restoreBlocked: false }
      const wrapper = function (...args) {
        loan.calls++
        const previousTarget = renderer.getRenderTarget()
        const previousOutput = renderer.getOutputRenderTarget?.() ?? null
        try {
          renderer.setOutputRenderTarget?.(null)
          renderer.setRenderTarget(target.target)
          const result = Reflect.apply(previous, this, args)
          loan.returns++
          return result
        } catch (error) {
          loan.throws++; loan.error = error
          runtime.report(error, 'real opaque native host render throw')
          throw error
        } finally {
          renderer.setRenderTarget(previousTarget)
          renderer.setOutputRenderTarget?.(previousOutput)
          loan.restores++
        }
      }
      loan.wrapper = wrapper; loan.descriptor = descriptor
      try {
        Object.defineProperty(renderer, 'render', { configurable: true, writable: true, enumerable: descriptor?.enumerable ?? false, value: wrapper })
      } catch (error) {
        loan.active = false; loan.error = error; target.dispose()
        throw error
      }
      opaqueLoans.push(loan)
      host.request()
    },
    restoreOpaqueRender() {
      const loan = opaqueLoans.findLast(value => value.active)
      if (!loan) return false
      const descriptor = Object.getOwnPropertyDescriptor(renderer, 'render')
      if (descriptor?.value !== loan.wrapper) { loan.restoreBlocked = true; return false }
      if (loan.descriptor) Object.defineProperty(renderer, 'render', loan.descriptor)
      else delete renderer.render
      loan.active = false; loan.restored = true; loan.restoreBlocked = false
      loan.target.dispose()
      return true
    },
    installNativeAfterRenderTail(options = {}) {
      if (!options || typeof options !== 'object' || Array.isArray(options) ||
        Object.keys(options).some(key => key !== 'sameRoot') ||
        ('sameRoot' in options && typeof options.sameRoot !== 'boolean'))
        throw new Error('installNativeAfterRenderTail accepts only optional {sameRoot:boolean}')
      const sameRoot = options.sameRoot ?? false
      if (host.closed) throw new Error('Cannot install a callback on a retired native host')
      if (nativeAfterRenderTails.some(loan => loan.installed && !loan.restored)) throw new Error('A native onAfterRender tail is still retained')
      const rootScene = host.scene
      const descriptor = Object.getOwnPropertyDescriptor(rootScene, 'onAfterRender')
      const previous = rootScene.onAfterRender
      if (typeof previous !== 'function') throw new Error('Native root has no callable onAfterRender')
      const target = runtime.createRenderTarget(renderer, 'native-after-render-tail')
      let otherScene = null, objects, sceneResources
      if (!sameRoot) {
        otherScene = new Scene()
        otherScene.name = 'fixture-native-reentry-other-scene'
        otherScene.background = new Color('#29453c')
        objects = runtime.makeObjects(classic)
        otherScene.add(objects.main, objects.sibling)
        sceneResources = runtime.makeOwnedResources([['native-after-render-tail.scene', otherScene]])
        sceneResources.kind = 'native-after-render-tail-scene'
        nativeRecord.resources.push(objects, sceneResources)
      }
      const renderScene = sameRoot ? rootScene : otherScene
      const loan = { sameRoot, renderScene, rootScene, otherScene, descriptor, previous, target, objects, sceneResources, installed: false, active: false, inHook: false, calls: 0, forwardedCalls: 0, guardedReentries: 0, guardedCallbacks: [], returns: 0, throws: 0, reentries: 0, restores: 0, restored: false, restoreBlocked: false, disposeAttempted: false, retired: false, callbacks: [], errors: [] }
      loan.disposeResources = () => {
        loan.active = false
        if (loan.disposeAttempted) return
        loan.disposeAttempted = true
        const failures = []
        for (const dispose of [() => objects?.dispose(), () => sceneResources?.dispose(), () => target.dispose()]) {
          try { dispose() } catch (error) { failures.push(error) }
        }
        if (failures.length) throw new AggregateError(failures, 'Native reentry tail resource disposal failed')
        loan.retired = true
      }
      loan.hook = function (...args) {
        loan.forwardedCalls++
        if (loan.active && loan.inHook && this === rootScene && args[0] === renderer && args[1] === rootScene) {
          loan.guardedReentries++
          loan.guardedCallbacks.push({
            renderer: runtime.identify(args[0]), rootScene: runtime.identify(args[1]),
            callbackReceiver: runtime.identify(this), camera: runtime.identify(args[2]),
            invocation: nativeRecord.renderActive.at(-1) ?? null,
            renderTarget: runtime.identify(renderer.getRenderTarget()),
            outputRenderTarget: runtime.identify(renderer.getOutputRenderTarget?.() ?? null),
          })
        }
        if (!loan.active || loan.inHook || this !== rootScene || args[0] !== renderer || args[1] !== rootScene)
          return Reflect.apply(previous, this, args)
        loan.inHook = true
        loan.calls++
        let entry
        try {
          const result = Reflect.apply(previous, this, args)
          if (!loan.active) return result
          const previousTarget = renderer.getRenderTarget()
          const previousOutput = renderer.getOutputRenderTarget?.() ?? null
          entry = {
            renderer: runtime.identify(args[0]), rootScene: runtime.identify(args[1]),
            callbackReceiver: runtime.identify(this), camera: runtime.identify(args[2]),
            renderScene: runtime.identify(renderScene),
            target: target.id, enteredTarget: runtime.identify(previousTarget),
            enteredOutputTarget: runtime.identify(previousOutput),
            outerInvocation: nativeRecord.renderActive.at(-1) ?? null,
            nativeSequenceBefore: nativeRecord.renderInvocationSequence,
            outcome: 'entered',
          }
          loan.callbacks.push(entry)
          let nestedError
          try {
            renderer.setOutputRenderTarget?.(null)
            renderer.setRenderTarget(target.target)
            loan.reentries++
            renderer.render(renderScene, args[2])
          } catch (error) {
            nestedError = error
            entry.error = error
            loan.errors.push(error)
            throw error
          } finally {
            const restoreErrors = []
            try { renderer.setRenderTarget(previousTarget) } catch (error) { restoreErrors.push(error) }
            try { renderer.setOutputRenderTarget?.(previousOutput) } catch (error) { restoreErrors.push(error) }
            entry.nativeSequenceAfter = nativeRecord.renderInvocationSequence
            entry.outerPendingAfter = nativeRecord.renderActive.includes(entry.outerInvocation)
            entry.restoredTarget = runtime.identify(renderer.getRenderTarget())
            entry.restoredOutputTarget = runtime.identify(renderer.getOutputRenderTarget?.() ?? null)
            if (restoreErrors.length) {
              entry.restoreErrors = restoreErrors
              loan.errors.push(...restoreErrors)
              throw new AggregateError(nestedError ? [nestedError, ...restoreErrors] : restoreErrors, 'Native reentry target restoration failed')
            }
            loan.restores++
          }
          entry.outcome = 'returned'
          loan.returns++
          return result
        } catch (error) {
          loan.throws++
          if (entry) { entry.outcome = 'threw'; entry.error ??= error }
          if (!loan.errors.includes(error)) loan.errors.push(error)
          throw error
        } finally {
          loan.inHook = false
        }
      }
      nativeAfterRenderTails.push(loan)
      const installedDescriptor = descriptor && 'value' in descriptor
        ? { ...descriptor, value: loan.hook }
        : { configurable: descriptor?.configurable ?? true, enumerable: descriptor?.enumerable ?? true, writable: true, value: loan.hook }
      loan.installedDescriptor = installedDescriptor
      try {
        Object.defineProperty(rootScene, 'onAfterRender', installedDescriptor)
        loan.installed = true
        loan.active = true
      } catch (error) {
        loan.errors.push(error)
        try { loan.disposeResources() } catch (cleanupError) {
          throw new AggregateError([error, cleanupError], 'Native callback installation and cleanup failed')
        }
        throw error
      }
      runtime.ownCleanup(() => {
        if (loan.installed && !loan.restored) host.restoreNativeAfterRenderTail()
        loan.disposeResources()
      })
      return loan
    },
    restoreNativeAfterRenderTail() {
      const loan = nativeAfterRenderTails.findLast(value => value.installed && !value.restored)
      if (!loan) return false
      // Captured wrappers may outlive direct property ownership. Retire their
      // native work first; an inert forwarder must never touch disposed targets.
      loan.active = false
      const descriptor = Object.getOwnPropertyDescriptor(loan.rootScene, 'onAfterRender')
      const failures = []
      loan.restoreBlocked = descriptor?.value !== loan.hook
      if (!loan.restoreBlocked) {
        try {
          const installed = loan.installedDescriptor
          if (descriptor.configurable === installed.configurable && descriptor.enumerable === installed.enumerable && descriptor.writable === installed.writable) {
            if (loan.descriptor) Object.defineProperty(loan.rootScene, 'onAfterRender', loan.descriptor)
            else delete loan.rootScene.onAfterRender
          } else {
            Object.defineProperty(loan.rootScene, 'onAfterRender', { value: loan.previous })
          }
          loan.restored = true
        } catch (error) {
          loan.restoreBlocked = true
          failures.push(error)
        }
      }
      try { loan.disposeResources() } catch (error) { failures.push(error) }
      if (failures.length) {
        loan.errors.push(...failures)
        throw new AggregateError(failures, 'Native callback restoration and retirement failed')
      }
      return loan.restored
    },
    draw() {
      if (host.closed) return
      path.drawCalls++
      const defaultReturnsBefore = nativeRecord.renderDefaultReturns
      try {
        controls.update()
        if (runtime.model.postprocessing) {
          if (classic) {
            if (!composer) {
              composer = new EffectComposer(renderer)
              composer.addPass(new RenderPass(host.scene, host.camera))
              composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){vec4 c=texture2D(tDiffuse,vUv);gl_FragColor=vec4(c.rgb*vec3(0.35,1.0,0.6),c.a);}' }))
              composer.addPass(new OutputPass())
            }
            composer.setPixelRatio(renderer.getPixelRatio())
            composer.setSize(canvas.clientWidth, canvas.clientHeight)
            composer.render(0)
          } else {
            if (!pipeline) {
              scenePass = pass(host.scene, host.camera, { samples: 0 })
              pipeline = new RenderPipeline(renderer)
              pipeline.outputNode = scenePass.getTextureNode('output').mul(vec4(0.35, 1, 0.6, 1))
            }
            renderer.setRenderTarget(null)
            pipeline.render()
          }
          path.processedFrames++
        } else { renderer.render(host.scene, host.camera); path.directFrames++ }
        path.frames++; path.drawReturns++
        // Unknown/offscreen-only native paths do not create a canvas loan.
        if (nativeRecord.renderDefaultReturns > defaultReturnsBefore) runtime.hostComplete(canvas)
        else path.noCanvasWriteReturns++
      } catch (error) {
        path.drawThrows++
        runtime.report(error, 'real host selected draw throw')
        throw error
      }
    },
    snapshot() {
      const opaque = opaqueLoans.at(-1)
      const tail = nativeAfterRenderTails.at(-1)
      return {
        classic, closed: host.closed, renderer: id(renderer), scene: id(host.scene),
        camera: id(host.camera), environment: id(host.scene.environment),
        controls: id(controls), controlsObject: id(controls.object), controlsTarget: controls.target.toArray(),
        cameraPosition: host.camera.position.toArray(), cameraQuaternion: host.camera.quaternion.toArray(),
        renderFunction: id(renderer.render), onError: id(renderer.onError), onDeviceLost: id(renderer.onDeviceLost),
        renderTarget: id(renderer.getRenderTarget()), outputRenderTarget: id(renderer.getOutputRenderTarget?.()),
        outputColorSpace: renderer.outputColorSpace, toneMapping: renderer.toneMapping, autoClear: renderer.autoClear,
        actualBackend: classic ? (renderer.getContext() instanceof WebGL2RenderingContext ? 'webgl2' : undefined) : renderer.initialized ? renderer.backend.isWebGPUBackend ? 'webgpu' : renderer.backend.isWebGLBackend ? 'webgl2' : undefined : undefined,
        frameworkAuthority: Object.fromEntries(Object.entries(host.framework?.() ?? {}).map(([key, value]) => [key, id(value)])),
        path: { ...path }, pipeline: id(pipeline), scenePass: id(scenePass), composer: id(composer),
        nativeSuccessSource: host.nativeSuccessSource,
        nativeRenderEvents: nativeRenderEvents.map(event => ({ renderer: id(event.renderer), at: event.at })),
        opaqueRender: opaque ? { active: opaque.active, wrapper: id(opaque.wrapper), previous: id(opaque.previous), target: opaque.target.id, calls: opaque.calls, returns: opaque.returns, throws: opaque.throws, restores: opaque.restores, restored: opaque.restored, restoreBlocked: opaque.restoreBlocked } : null,
        nativeAfterRenderTail: tail ? {
          active: tail.active, rootScene: runtime.identify(tail.rootScene), otherScene: runtime.identify(tail.otherScene),
          sameRoot: tail.sameRoot, renderScene: runtime.identify(tail.renderScene),
          forwardedCalls: tail.forwardedCalls, guardedReentries: tail.guardedReentries,
          guardedCallbacks: tail.guardedCallbacks.map(entry => ({ ...entry })),
          hook: runtime.identify(tail.hook), previous: runtime.identify(tail.previous), target: tail.target.id,
          calls: tail.calls, returns: tail.returns, throws: tail.throws, reentries: tail.reentries,
          restores: tail.restores, restored: tail.restored, restoreBlocked: tail.restoreBlocked, retired: tail.retired ?? false,
          ownedDisposableIds: [...(tail.objects?.ownedDisposables ?? []), ...(tail.sceneResources?.ownedDisposables ?? [])].map(entry => entry.id),
          callbacks: tail.callbacks.map(({ error, restoreErrors, ...entry }) => ({
            ...entry, error: error && runtime.serializeError(error), restoreErrors: restoreErrors?.map(runtime.serializeError),
          })),
          errors: tail.errors.map(runtime.serializeError),
        } : null,
      }
    },
    close() {
      path.closeCalls++
      if (retirement) return retirement
      host.closed = true
      retirement = (async () => {
        let failure
        try { await initialization } catch (error) { failure = error; runtime.report(error, 'real foreign host initialization') }
        await renderer.dispose()
        path.disposals++
        if (failure) throw failure
      })()
      return retirement
    },
  }
  runtime.addHost(host)
  return host
}
`
}

function svelteHost() {
  return String.raw`<script>
  import { onMount, untrack } from 'svelte'
  import { createForeignHost } from './host.js'
  import SvelteHostContext from './SvelteHostContext.svelte'
  let { runtime, model } = $props()
  // Parent keys this host by runtime and host/epoch. Its renderer never migrates
  // to another runtime: onMount cleanup awaits that exact host's retirement.
  const session = untrack(() => runtime)
  let canvas = $state.raw(), dom = $state.raw(), host = $state.raw()
  let initialized = $state(false), failure = $state.raw()
  onMount(() => {
    let live = true
    const owned = createForeignHost(session, canvas)
    host = owned
    void owned.initialize().then(() => { if (live) initialized = true }, error => { session.report(error, 'actual foreign Threlte initialization'); console.error(error); if (live) failure = error })
    return () => { live = false; const retirement = session.trackRetirement(owned.close()); void retirement.catch(error => { session.report(error, 'foreign Threlte teardown'); console.error(error) }) }
  })
</script>
<div bind:this={dom} style="position:relative;width:100%;height:100%" data-host-state={failure ? 'error' : initialized ? 'initialized' : 'deferred'}>
  <canvas bind:this={canvas} style="display:block;width:100%;height:100%"></canvas>
  {#if initialized}
    {#key host}
      <svelte:boundary onerror={error => { session.report(error, 'actual foreign native Svelte boundary'); console.error(error) }}>
        <SvelteHostContext {runtime} {model} {host} {canvas} {dom} />
        {#snippet failed(error)}<pre role="alert">{error.stack ?? String(error)}</pre>{/snippet}
      </svelte:boundary>
    {/key}
  {:else}
    <div class="fallback" data-fallback={failure ? 'error' : 'deferred'}>{failure ? failure.message : 'deferred'}</div>
  {/if}
</div>
`
}

function svelteHostContext() {
  return String.raw`<script>
  import { untrack } from 'svelte'
  import { createThrelteContext } from '@threlte/core'
  import SvelteScene from './SvelteScene.svelte'
  let { runtime, model, host, canvas, dom } = $props()
  // Keyed by the real initialized host; no private SDK/Threlte contexts.
  const session = untrack(() => ({ runtime, host, canvas, dom }))
  const native = createThrelteContext(() => ({
    canvas: session.canvas,
    dom: session.dom,
    createRenderer(element) {
      if (element !== session.host.renderer.domElement || (!session.host.classic && !session.host.renderer.initialized)) throw new Error('Native Threlte host must use its actual same-canvas initialized renderer')
      return session.host.renderer
    },
    renderMode: 'on-demand',
    autoRender: false,
    dpr: session.runtime.model.pixelDensity,
    shadows: false,
  }))
  native.camera.set(session.host.camera)
  $effect(() => { native.dpr.set(model.pixelDensity); native.renderMode.set(model.hostDrive ? 'always' : 'on-demand'); native.invalidate() })
</script>
<SvelteScene {runtime} {model} {host} />
`
}

function svelteApp() {
  return String.raw`<script>
  import SvelteFixture from './SvelteFixture.svelte'
  let { runtime } = $props()
</script>
<!-- The entire fixture (adapter callbacks, context and Three owners) is keyed
     by runtime. A changed runtime destroys the previous mount's resources;
     scene-level untrack snapshots therefore cannot capture a migrating owner. -->
{#key runtime}
  <SvelteFixture {runtime} />
{/key}
`
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  await main()
}

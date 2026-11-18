// Preparation only: no child processes, installs, builds, browser work or checks.
// Parent CLI: node tests/parity/legacy-smoke.mjs --kind react --core CORE.tgz
//   --sdk REACT.tgz --three 0.169.0 --out /outside/workspace/react169
//   --env-base-path /hdr/ [--hdr-dir /actual/hdr/files]
// Vue: --kind vue --sdk VUE.tgz --three 0.180.0 (or 0.186.1).
import { createHash } from 'node:crypto'
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  realpath,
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

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const usage =
    'node tests/parity/legacy-smoke.mjs --kind react|vue --core CORE.tgz --sdk SDK.tgz --three VERSION --out OUTSIDE_WORKSPACE --env-base-path URL_OR_PATH [--hdr-dir ACTUAL_HDR_DIRECTORY]'
  const args = new Map()
  for (let index = 2; index < process.argv.length; index += 2) {
    const key = process.argv[index]
    const value = process.argv[index + 1]
    if (
      ![
        '--kind',
        '--core',
        '--sdk',
        '--three',
        '--out',
        '--env-base-path',
        '--hdr-dir',
      ].includes(key) ||
      !value ||
      args.has(key)
    )
      throw new Error(usage)
    args.set(key, value)
  }
  for (const key of [
    '--kind',
    '--core',
    '--sdk',
    '--three',
    '--out',
    '--env-base-path',
  ])
    if (!args.has(key)) throw new Error('Missing ' + key + '\n' + usage)
  const kind = args.get('--kind')
  if (!['react', 'vue'].includes(kind)) throw new Error(usage)
  const three = args.get('--three')
  if (
    !(
      kind === 'react'
        ? ['0.150.0', '0.169.0', '0.186.1']
        : ['0.180.0', '0.186.1']
    ).includes(three)
  )
    throw new Error(
      'Use an explicit supported boundary/baseline cell: React 0.150.0/0.169.0/0.186.1; Vue 0.180.0/0.186.1'
    )
  const envBasePath = args.get('--env-base-path').replace(/\/?$/, '/')
  if (!envBasePath.startsWith('/') && !/^https?:\/\//.test(envBasePath))
    throw new Error(
      '--env-base-path must be an absolute URL or root-relative path'
    )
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
  await mkdir(output, { recursive: true })
  if ((await readdir(output)).length)
    throw new Error(
      'Consumer output must be an empty parent-owned directory; never overwrite/reuse a prepared app'
    )
  const artifacts = {}
  for (const name of ['core', 'sdk']) {
    const input = await realpath(resolve(args.get('--' + name)))
    const bytes = await readFile(input)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const filename = name + '-' + sha256 + '.tgz'
    await writeFile(join(output, filename), bytes, { flag: 'wx' })
    artifacts[name] = { input, filename, sha256 }
  }
  const packageName = '@shadergradient/' + kind
  const pins = {
    '@shadergradient/core': 'file:./' + artifacts.core.filename,
    [packageName]: 'file:./' + artifacts.sdk.filename,
    three,
  }
  const framework =
    kind === 'react'
      ? {
          react: '18.3.1',
          'react-dom': '18.3.1',
          '@react-three/fiber': '8.18.0',
        }
      : { vue: '3.5.42', '@tresjs/core': '5.9.0' }
  const overrides = { ...pins, ...framework }
  const hdrAssets = []
  if (args.has('--hdr-dir')) {
    if (
      !envBasePath.startsWith('/') ||
      envBasePath.startsWith('//') ||
      envBasePath.includes('..') ||
      /[?#]/.test(envBasePath)
    )
      throw new Error(
        '--hdr-dir requires a local root-relative --env-base-path without traversal/query/fragment'
      )
    const hdrDir = await realpath(resolve(args.get('--hdr-dir')))
    const target = join(output, 'public', envBasePath.slice(1))
    await mkdir(target, { recursive: true })
    // Both legacy public loaders select city/dawn/lobby. Keep the original bytes.
    for (const name of ['city', 'dawn', 'lobby']) {
      const input = join(hdrDir, name + '.hdr')
      const bytes = await readFile(input)
      if (!bytes.length) throw new Error('Empty HDR asset: ' + input)
      await copyFile(input, join(target, name + '.hdr'))
      hdrAssets.push({
        input,
        served: envBasePath + name + '.hdr',
        sha256: createHash('sha256').update(bytes).digest('hex'),
        bytes: bytes.length,
      })
    }
  }
  const config = { kind, three, envBasePath, artifacts }
  const files = {
    'package.json':
      JSON.stringify(
        {
          name:
            'shadergradient-public-legacy-' +
            kind +
            '-' +
            three.replaceAll('.', '-'),
          private: true,
          type: 'module',
          packageManager: 'bun@1.4.4',
          scripts: {
            dev: 'vite',
            build: 'vite build',
            preview: 'vite preview',
            ssr: 'node ssr.mjs',
          },
          dependencies: { ...pins, ...framework },
          devDependencies: { vite: '8.2.1' },
          overrides,
        },
        null,
        2
      ) + '\n',
    'vite.config.mjs': legacyViteConfig(kind),
    'index.html': html(),
    'common.js': `import * as THREE from 'three'\nimport { OrbitControls } from 'three/addons/controls/OrbitControls.js'\nimport { presets, resolveGradientSettings, shaders } from '@shadergradient/core'\nexport const runtime = (${runtime.toString()})(${JSON.stringify(
      config
    )})\n`,
    'client.js': kind === 'react' ? reactClient() : vueClient(),
    'ssr.mjs': ssrClient(kind),
    'preparation.json':
      JSON.stringify(
        {
          kind: 'preparation-only',
          framework: kind,
          three,
          artifacts,
          hdrAssets,
          consumer: output,
          ownership: {
            app: 'Parent owns this entire initially-empty output directory and may remove it after stopping preview. Generator never removes files.',
            cache:
              '.cache/vite belongs to this consumer; reuse it for rebuilds of this immutable pack cell only. Parent may share its Bun download cache, never node_modules across version cells.',
            renderer:
              'SDK Canvas / native Fiber or Tres alone retires its renderer; probes only forward observed dispose calls.',
            network:
              'fetch instrumentation forwards actual fetch Responses and can hold completion; releaseHDR also runs during teardown.',
          },
          parentCommands: [
            'bun install --linker isolated',
            'bun run ssr',
            'bun run build',
            'bun run preview --port PORT',
          ],
          peerQualification:
            'Before accepting install, parent must run the shared installed-peer gate over the actual isolated graph, validating required peers and optional-present peers against actual resolved provider versions/ranges. Bun install success alone is not strict-peer proof.',
          browser: {
            api: 'window.__legacy',
            snapshot:
              'snapshot() separates requested settings from observed Three identities/uniforms/native draw/final-path events.',
            operations: [
              'set(patch)',
              'preset(name)',
              'variant(shader,type)',
              'pause(boolean)',
              'seek(number)',
              'grain(on,blending)',
              'removeGradient()',
              'restoreGradient()',
              'captureHost(label)',
              'replaceEnvironment()',
              'restoreEnvironment()',
              'foreignManaged(boolean) [Vue only; React rejects]',
              'switchHost(owned|foreign)',
              'setMode(omitted|managed|external) [Vue only; React rejects]',
              'setEnvBasePath(path)',
              'holdHDR()',
              'releaseHDR()',
              'failHDR()',
              'invalidate()',
              'rerender()',
              'resize(width,height)',
              'setOpaqueColor(index,color)',
              'setGlassOpaque(boolean)',
              'resetMetrics()',
              'pixels(main|mirror)',
              'teardown()',
            ],
            loan: 'Vue: SDKCanvas ref.gradientCanvas subscribeState (immediate recorded), subscribeFinalFrame (synchronous copy), invalidate. React: public addAfterEffect after instrumented native final render; no SDK-ready claim.',
            hdr: 'Supply real city.hdr/dawn.hdr/lobby.hdr with --hdr-dir for local serving, or serve actual HDR bytes at --env-base-path. holdHDR holds only actual HDR fetch completion; switch selection/remove before release to exercise stale completion. failHDR uses an actual missing Vite URL.',
            ssr: 'Parent-run Node import/create observation only; no hydration/server-render claim.',
          },
          execution:
            'No install/build/SSR/runtime/browser/tests/checks executed by preparation; parent must qualify every cell.',
        },
        null,
        2
      ) + '\n',
  }
  for (const [name, content] of Object.entries(files))
    await writeFile(join(output, name), content, { flag: 'wx' })
  console.log(
    JSON.stringify(
      { prepared: output, artifacts, hdrAssets, executed: [] },
      null,
      2
    )
  )
}

function legacyViteConfig(kind) {
  return `import { defineConfig } from 'vite'
const strict = ${JSON.stringify(
    kind === 'react'
  )} && process.env.SHADERGRADIENT_LEGACY_STRICT === '1'
if (strict) process.env.NODE_ENV = 'development'
export default defineConfig({
  appType: 'mpa',
  cacheDir: '.cache/vite',
  server: { host: '127.0.0.1', strictPort: true },
  preview: { host: '127.0.0.1', strictPort: true },
  ...(strict ? { base: '/strict/' } : {}),
  define: {
    'import.meta.env.SHADERGRADIENT_LEGACY_STRICT': JSON.stringify(strict),
    ...(strict ? { 'process.env.NODE_ENV': JSON.stringify('development') } : {})
  }
})
`
}

export function buildLegacyRuntimeFiles(config) {
  const files = {
    'index.html': html(),
    'common.js': `import * as THREE from 'three'\nimport { OrbitControls } from 'three/addons/controls/OrbitControls.js'\nimport { presets, resolveGradientSettings, shaders } from '@shadergradient/core'\nexport const runtime = (${runtime.toString()})(${JSON.stringify(
      config
    )})\n`,
    'client.js': config.kind === 'react' ? reactClient() : vueClient(),
    'ssr.mjs': ssrClient(config.kind),
  }
  if (config.kind === 'react')
    files['vite.config.mjs'] = legacyViteConfig(config.kind)
  if (config.ssr && config.kind === 'react') {
    files['app.js'] = reactClient(true)
    files['client.js'] = `import React from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { runtime } from './common.js'
import { createLegacyReactApp } from './app.js'
const App = createLegacyReactApp(runtime)
// React 19 needs the Strict boundary at the DOM root, outside the App component.
const appElement = () => import.meta.env.SHADERGRADIENT_LEGACY_STRICT
  ? React.createElement(React.StrictMode, null, React.createElement(App))
  : React.createElement(App)
const root = import.meta.env.SHADERGRADIENT_LEGACY_STRICT
  ? createRoot(document.getElementById('app'))
  : hydrateRoot(document.getElementById('app'), appElement(), { onRecoverableError: error => runtime.report(error, 'React hydration') })
if (import.meta.env.SHADERGRADIENT_LEGACY_STRICT) root.render(appElement())
runtime.adapter.render = () => root.render(appElement())
runtime.adapter.unmount = () => root.unmount()
`
    files['entry-server.js'] = `import React from 'react'
import { renderToString } from 'react-dom/server'
import { presets, resolveGradientSettings } from '@shadergradient/core'
import { createLegacyReactApp } from './app.js'
function createRequest(search = '') {
  const query = new URLSearchParams(search)
  const preset = query.get('preset') ?? 'halo'
  if (!presets[preset]) throw new Error('Unknown public preset')
  const errors = [], clientWork = []
  const request = { model: { host: query.get('host') === 'foreign' ? 'foreign' : 'owned', present: true, envBasePath: ${JSON.stringify(
    config.envBasePath
  )}, settings: resolveGradientSettings({ ...presets[preset].props, animate: 'off', enableTransition: false }) }, clientWork, report: error => errors.push(error) }
  return { request, App: createLegacyReactApp(request), errors, clientWork }
}
function render(record) {
  const html = renderToString(React.createElement(record.App))
  if (record.errors.length) throw record.errors[0]
  if (record.clientWork.length) throw new Error('React SSR executed native client work: ' + JSON.stringify(record.clientWork))
  const browserGlobals = { window: typeof window, document: typeof document, HTMLCanvasElement: typeof HTMLCanvasElement, OffscreenCanvas: typeof OffscreenCanvas, requestAnimationFrame: typeof requestAnimationFrame }
  if (Object.values(browserGlobals).some(value => value !== 'undefined')) throw new Error('React SSR requires the real DOM-free Node environment')
  // Legacy Fiber may serialize an inert <canvas>. Markup is not a DOM object,
  // a renderer construction, or evidence of GPU work (present or absent).
  return { options: [], observation: { browserGlobals, errors: record.errors, clientWork: record.clientWork, canvasMarkupCount: (html.match(/<canvas[\\s>]/gi) ?? []).length }, roots: [{ id: 'react', html }] }
}
export async function renderRequest(search = '') { return render(createRequest(search)) }
export async function renderIsolation() {
  const left = createRequest(), right = createRequest()
  const before = JSON.stringify(right.request.model)
  left.request.model.settings.color1 = '#21cc77'
  if (left.request.model === right.request.model || left.request.model.settings === right.request.model.settings || JSON.stringify(right.request.model) !== before) throw new Error('React SSR request state crossed application boundary')
  return { requestStateIsolated: true, left: render(left), right: render(right) }
}
`
    files['index.html'] = files['index.html'].replace(
      '<div id="app"></div>',
      '<div id="app"><!--fixture-react--></div>'
    )
  }
  return files
}

function html() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Packed legacy ShaderGradient consumer</title><style>
*{box-sizing:border-box}body{margin:0;background:#121823;color:#eff5ff;font:14px system-ui}header,main{padding:16px}h1{font-size:22px}fieldset{display:flex;flex-wrap:wrap;gap:12px;margin:10px 0;border:1px solid #567}label{display:flex;gap:6px;align-items:center}input,select,button{font:inherit}input[type=number]{width:76px}input[type=text]{width:160px}button{cursor:pointer}.views{display:grid;grid-template-columns:1fr 1fr;gap:16px}#viewport{height:480px;position:relative;border:1px solid #abc}#app{width:100%;height:100%}#mirror{width:100%;height:480px;border:1px solid #abc}pre{white-space:pre-wrap;overflow-wrap:anywhere}#error{color:#ffb9ad}#env-base{width:280px}</style></head><body>
<header><h1>Actual packed legacy public consumer</h1><p id="cell"></p><div id="status" role="status">No observed final frame</div><div id="error" role="alert"></div><p>Requested controls are not evidence. Snapshot exposes actual native objects, GL calls and completed output. Opaque colored siblings and a grid sit behind glass. No fixture RAF or fixture renderer retirement.</p></header><main>
<fieldset><legend>Public settings</legend><label>Preset<select id="preset"></select></label><label>All twelve variants<select id="variant"></select></label><label>Host<select id="host"><option value="owned">SDK Canvas</option><option value="foreign">Native foreign Canvas</option></select></label><label id="mode-label">Vue mode<select id="mode"><option value="omitted">omitted (SDK managed / foreign external)</option><option value="managed">explicit managed</option><option value="external">explicit external</option></select></label><button id="rerender">Unchanged rerender</button><button id="remove">Remove Gradient only</button><button id="restore">Restore Gradient</button><button id="teardown">Unmount Canvas</button></fieldset>
<fieldset><legend>Time, color and final grain path</legend><label><input id="animate" type="checkbox">Animate</label><label>Seek<input id="uTime" type="number" step="any"></label><label>Color1<input id="color1" type="text"></label><label>Color2<input id="color2" type="text"></label><label>Color3<input id="color3" type="text"></label><label><input id="grain" type="checkbox">Grain</label><label>Blending<select id="grainBlending"><option>0</option><option>0.5</option><option>1</option></select></label><button id="invalidate">Invalidate</button><button id="glass-opaque">Toggle actual glass transmission control</button><label>Sibling color<input id="sibling-color" type="color" value="#ff2040"></label></fieldset>
<fieldset><legend>Actual selected HDR and ownership</legend><label>Light<select id="lightType"><option value="3d">3d</option><option value="env">env</option></select></label><label>HDR<select id="envPreset"><option>city</option><option>dawn</option><option>lobby</option></select></label><label>HDR base<input id="env-base" type="text"></label><button id="hold-hdr">Hold next real HDR completion</button><button id="release-hdr">Release real HDR completion</button><button id="fail-hdr">Select missing HDR URL</button><button id="foreign-env">Install foreign environment</button><button id="restore-env">Restore host environment</button><button id="capture-host">Capture host identities</button><label>Width<input id="width" type="number" value="640"></label><label>Height<input id="height" type="number" value="480"></label><button id="resize">Resize while paused</button></fieldset>
<div class="views"><section><h2>Native selected output</h2><div id="viewport"><div id="app"></div></div></section><section><h2>Synchronous completed-frame copy</h2><canvas id="mirror"></canvas><p id="loan-status">No completed loan</p></section></div><button id="snapshot">Snapshot actual observations</button><pre id="snapshot-output"></pre></main><script type="module" src="/client.js"></script></body></html>`
}

function runtime(config) {
  const $ = (id) => document.getElementById(id)
  const mirror = $('mirror')
  const sourceIDs = new Map()
  const variantCatalog = Object.entries(shaders).flatMap(
    ([shader, geometries]) =>
      Object.entries(geometries).map(([type, source]) => {
        if (
          typeof source.vertex !== 'string' ||
          typeof source.fragment !== 'string'
        )
          throw new Error('Invalid public shader source')
        const boundary = JSON.stringify([
          source.vertex,
          source.fragment,
          shader === 'glass',
        ])
        if (!sourceIDs.has(boundary))
          sourceIDs.set(boundary, sourceIDs.size + 1)
        return { shader, type, materialBoundary: sourceIDs.get(boundary) }
      })
  )
  window.__legacyVariantCatalog = variantCatalog
  const mirrorContext = mirror.getContext('2d', { willReadFrequently: true })
  if (!mirrorContext) throw new Error('Real 2D mirror context unavailable')
  const ids = new WeakMap()
  let nextID = 0
  const id = (object) =>
    object && (typeof object === 'object' || typeof object === 'function')
      ? ids.has(object)
        ? ids.get(object)
        : (ids.set(object, ++nextID), nextID)
      : null
  const errors = []
  const resources = new Map()
  const watched = new WeakSet()
  const records = []
  const completions = []
  let lastCompletion = {
    nativeCalls: 0,
    rendererCalls: 0,
    sceneCalls: 0,
    screenCalls: 0,
  }
  let removalCaptured = -1
  const hosts = []
  const contexts = []
  const loads = []
  const pendingHDR = new Set()
  const adapter = {}
  let hold = false
  let stopped = false
  let revision = 0
  let current
  let loanDetach = () => {}
  let lastFinal
  const loanStates = []
  let copies = 0
  let immediateState
  let loanState
  let loanFrames = 0
  let selectedCompletions = 0
  let nativeCalls = 0
  let rendererCalls = 0
  let sceneCalls = 0
  let screenCalls = 0
  let hostFrames = 0
  let envBasePath = config.envBasePath
  let host =
    new URLSearchParams(location.search).get('host') === 'foreign'
      ? 'foreign'
      : 'owned'
  let mode = 'omitted'
  let present = true
  let duplicateManaged = false
  let settings = resolveGradientSettings({
    ...presets.halo.props,
    animate: 'off',
    enableTransition: false,
  })
  const query = new URLSearchParams(location.search)
  if (query.has('preset')) {
    if (!presets[query.get('preset')])
      throw new Error('Unknown public preset ' + query.get('preset'))
    settings = resolveGradientSettings({
      ...presets[query.get('preset')].props,
      animate: 'off',
      enableTransition: false,
    })
  }
  const originalFetch = window.fetch
  const instrumentedFetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input.url ?? String(input))
    if (!/\.hdr(?:[?#]|$)/i.test(url))
      return originalFetch.call(this, input, init)
    const row = {
      url,
      started: performance.now(),
      held: hold,
      response: null,
      released: false,
      failure: null,
    }
    loads.push(row)
    let release
    const gate = row.held
      ? new Promise((resolve) => {
          release = resolve
          pendingHDR.add(resolve)
        })
      : null
    try {
      const response = await originalFetch.call(this, input, init)
      row.response = {
        status: response.status,
        ok: response.ok,
        url: response.url,
      }
      // Read no bytes and manufacture no Response: SDK loader consumes real response.
      if (gate) {
        await gate
        pendingHDR.delete(release)
        row.released = true
      }
      row.completed = performance.now()
      return response
    } catch (error) {
      row.failure = String(error)
      throw error
    }
  }
  window.fetch = instrumentedFetch
  function report(error, origin = 'public callback') {
    const row = {
      origin,
      code: error?.code ?? null,
      message: error?.message ?? String(error),
      time: performance.now(),
    }
    errors.push(row)
    $('error').textContent = row.origin + ': ' + row.message
  }
  const errorListener = (event) =>
    report(event.error ?? event.message, 'window.error')
  const rejectionListener = (event) =>
    report(event.reason, 'unhandledrejection')
  window.addEventListener('error', errorListener)
  window.addEventListener('unhandledrejection', rejectionListener)
  function watchResource(object, label) {
    if (!object || !object.addEventListener || watched.has(object)) return
    watched.add(object)
    const row = {
      id: id(object),
      label,
      type: object.type ?? object.constructor.name,
      disposeEvents: 0,
    }
    resources.set(row.id, row)
    object.addEventListener('dispose', () => {
      row.disposeEvents++
      row.lastDispose = performance.now()
    })
  }
  function value(value) {
    if (value?.toArray) return value.toArray()
    if (Array.isArray(value))
      return value.map((value) =>
        typeof value === 'object' ? id(value) : value
      )
    if (value && typeof value === 'object')
      return { id: id(value), type: value.type ?? value.constructor.name }
    return value
  }
  function observe() {
    if (!current) return null
    const mesh = current.scene.getObjectByName('shadergradient-mesh')
    if (mesh) {
      watchResource(mesh.material, 'gradient material')
      watchResource(mesh.geometry, 'gradient geometry')
    }
    watchResource(current.scene.environment, 'observed scene environment')
    const material = mesh?.material
    const uniforms = material?.userData
    return {
      scene: id(current.scene),
      renderer: id(current.renderer),
      camera: id(current.camera()),
      environment: id(current.scene.environment),
      controls: id(current.controls()),
      mesh: id(mesh),
      meshVisible: mesh
        ? mesh.visible && mesh.parent?.visible !== false
        : false,
      geometry: mesh
        ? {
            id: id(mesh.geometry),
            type: mesh.geometry.type,
            vertices: mesh.geometry.attributes.position?.count,
          }
        : null,
      material: material
        ? {
            id: id(material),
            type: material.type,
            transmission: material.transmission,
            opacity: material.opacity,
            transparent: material.transparent,
            roughness: material.roughness,
            userData: id(uniforms),
            uniforms: Object.fromEntries(
              Object.entries(uniforms)
                .filter(([, slot]) => slot && 'value' in slot)
                .map(([name, slot]) => [
                  name,
                  {
                    id: id(slot),
                    value: value(slot.value),
                    valueIdentity:
                      typeof slot.value === 'object' ? id(slot.value) : null,
                  },
                ])
            ),
          }
        : null,
      sibling: {
        id: id(current.objects),
        parent: id(current.objects.parent),
        visible: current.objects.visible,
        children: current.objects.children.map((child) => ({
          id: id(child),
          name: child.name,
          visible: child.visible,
          material: id(child.material),
          color: child.material?.color?.getHexString(),
        })),
      },
      cameraPose: current.camera()
        ? {
            position: current.camera().position.toArray(),
            quaternion: current.camera().quaternion.toArray(),
            projection: current.camera().projectionMatrix.elements.slice(),
          }
        : null,
      contextLost: current.renderer.getContext().isContextLost(),
      sceneChildren: current.scene.children.map((child) => ({
        id: id(child),
        name: child.name,
        type: child.type,
      })),
      rendererRetirement: {
        disposeCalls: current.disposeCalls,
        forceContextLossCalls: current.forceContextLossCalls,
      },
      shaderPrograms: (current.renderer.info.programs ?? []).map((program) => {
        const gl = current.renderer.getContext()
        return {
          id: id(program),
          linked: program.program
            ? gl.getProgramParameter(program.program, gl.LINK_STATUS)
            : null,
          diagnostics: program.diagnostics
            ? {
                runnable: program.diagnostics.runnable,
                programLog: program.diagnostics.programLog,
                vertexLog: program.diagnostics.vertexShader?.log,
                fragmentLog: program.diagnostics.fragmentShader?.log,
              }
            : null,
        }
      }),
    }
  }
  function copy(canvas, source) {
    if (canvas.width < 1 || canvas.height < 1) return
    if (mirror.width !== canvas.width || mirror.height !== canvas.height) {
      mirror.width = canvas.width
      mirror.height = canvas.height
    }
    mirrorContext.clearRect(0, 0, mirror.width, mirror.height)
    mirrorContext.drawImage(canvas, 0, 0)
    copies++
    $('loan-status').textContent =
      source + ' completed synchronous copy #' + copies
  }
  function makeObjects() {
    const group = new THREE.Group()
    group.name = 'fixture-foreign-sibling'
    for (const [index, color] of ['#ff2040', '#20d060', '#2060ff'].entries()) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 1.6, 0.5),
        new THREE.MeshBasicMaterial({ color })
      )
      mesh.name = 'opaque-control-' + index
      mesh.position.set((index - 1) * 1.35, 0, 0)
      group.add(mesh)
    }
    const grid = new THREE.GridHelper(12, 24, '#ffffff', '#607090')
    grid.name = 'opaque-grid'
    grid.rotation.x = Math.PI / 2
    grid.position.z = -0.6
    group.add(grid)
    return group
  }
  // Fixture-generated borrowed lighting, not decoded HDR. A 512-wide source
  // gives native equirectangular PMREM a usable 128-pixel cube face.
  function makeBorrowedEnvironment(r0, g0, b0, r1, g1, b1) {
    const width = 512
    const height = 256
    const data = new Uint8Array(width * height * 4)
    for (let y = 0; y < height; y++) {
      const blend = y / (height - 1)
      const red = Math.round(r0 + (r1 - r0) * blend)
      const green = Math.round(g0 + (g1 - g0) * blend)
      const blue = Math.round(b0 + (b1 - b0) * blend)
      for (let x = 0; x < width; x++) {
        const offset = (y * width + x) * 4
        data[offset] = red
        data[offset + 1] = green
        data[offset + 2] = blue
        data[offset + 3] = 255
      }
    }
    const texture = new THREE.DataTexture(
      data,
      width,
      height,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    )
    texture.colorSpace = THREE.LinearSRGBColorSpace
    texture.mapping = THREE.EquirectangularReflectionMapping
    texture.needsUpdate = true
    return texture
  }
  function attach({
    scene,
    renderer,
    camera,
    controls,
    invalidate,
    foreign,
    setControls,
    objects,
  }) {
    const row = {
      scene,
      renderer,
      camera,
      controls,
      objects,
      invalidate,
      foreign,
      disposeCalls: 0,
      forceContextLossCalls: 0,
      detached: false,
      ownedControls: null,
      originalEnvironment: scene.environment,
    }
    current = row
    contexts.push(row)
    const originalRender = renderer.render
    const originalDispose = renderer.dispose
    const originalForce = renderer.forceContextLoss
    const gl = renderer.getContext()
    const restores = []
    for (const method of [
      'drawArrays',
      'drawElements',
      'drawArraysInstanced',
      'drawElementsInstanced',
    ]) {
      const original = gl[method]
      if (typeof original !== 'function') continue
      const wrapped = function (...args) {
        nativeCalls++
        return original.apply(this, args)
      }
      gl[method] = wrapped
      restores.push(() => {
        if (gl[method] === wrapped) gl[method] = original
      })
    }
    const wrappedRender = function (renderScene, renderCamera) {
      const target = renderer.getRenderTarget()
      const before = nativeCalls
      const started = performance.now()
      rendererCalls++
      if (renderScene === scene) sceneCalls++
      let success = false
      try {
        const result = originalRender.call(this, renderScene, renderCamera)
        success = true
        return result
      } finally {
        const event = {
          renderer: id(renderer),
          scene: id(renderScene),
          hostScene: renderScene === scene,
          camera: id(renderCamera),
          target: id(target),
          screen: target === null,
          nativeDraws: nativeCalls - before,
          success,
          started,
          ended: performance.now(),
        }
        records.push(event)
        if (records.length > 240) records.shift()
        if (success && target === null) {
          screenCalls++
          lastFinal = event
        }
        observe()
      }
    }
    renderer.render = wrappedRender
    renderer.dispose = function (...args) {
      row.disposeCalls++
      return originalDispose.apply(this, args)
    }
    if (originalForce)
      renderer.forceContextLoss = function (...args) {
        row.forceContextLossCalls++
        return originalForce.apply(this, args)
      }
    // Leave retirement wrappers until framework disposal completes; never call them.
    if (foreign) {
      const texture = makeBorrowedEnvironment(130, 160, 220, 180, 130, 90)
      row.hostEnvironment = texture
      scene.environment = texture
      watchResource(texture, 'fixture host environment')
      const nativeControls = new OrbitControls(camera(), renderer.domElement)
      row.ownedControls = nativeControls
      row.previousControls = controls()
      setControls(nativeControls)
      row.setControls = setControls
      watchResource(nativeControls, 'fixture host controls')
    }
    row.cleanup = () => {
      row.detached = true
      // Framework still owns render teardown; only release fixture-owned siblings.
      scene.remove(objects)
      objects.traverse((object) => {
        object.geometry?.dispose()
        if (Array.isArray(object.material))
          object.material.forEach((material) => {
            material.dispose()
          })
        else object.material?.dispose()
      })
      if (row.ownedControls) {
        if (controls() === row.ownedControls)
          row.setControls(row.previousControls)
        row.ownedControls.dispose()
      }
      if (
        scene.environment === row.hostEnvironment ||
        scene.environment === row.replacementEnvironment
      )
        scene.environment = row.originalEnvironment
      row.hostEnvironment?.dispose()
      row.replacementEnvironment?.dispose()
      restores.forEach((restore) => {
        restore()
      })
    }
    captureHost('context-attached')
    return row.cleanup
  }
  const direction = new THREE.Vector3()
  const center = new THREE.Vector3()
  function beforeFrame() {
    if (!current || current.detached) return
    const camera = current.camera()
    if (!camera) return
    // Real opaque native scene objects remain behind the gradient for any preset camera.
    const mesh = current.scene.getObjectByName('shadergradient-mesh')
    center.set(0, 0, 0)
    if (mesh) mesh.getWorldPosition(center)
    camera.getWorldDirection(direction)
    current.objects.position.copy(center).addScaledVector(direction, 3)
    current.objects.quaternion.copy(camera.quaternion)
    current.ownedControls?.update()
    hostFrames++
    observe()
  }
  function selectedComplete(origin) {
    selectedCompletions++
    const event = {
      origin,
      completed: performance.now(),
      nativeDraws: nativeCalls - lastCompletion.nativeCalls,
      rendererCalls: rendererCalls - lastCompletion.rendererCalls,
      hostSceneCalls: sceneCalls - lastCompletion.sceneCalls,
      screenCalls: screenCalls - lastCompletion.screenCalls,
      lastScreenRender: lastFinal ? { ...lastFinal } : null,
    }
    lastCompletion = { nativeCalls, rendererCalls, sceneCalls, screenCalls }
    completions.push(event)
    if (completions.length > 240) completions.shift()
    if (
      !present &&
      revision !== removalCaptured &&
      !current?.scene.getObjectByName('shadergradient-mesh')
    ) {
      removalCaptured = revision
      captureHost('after-gradient-removal-completed-host-frame')
    }
    if (
      config.kind === 'vue' &&
      current?.foreign &&
      !current.detached &&
      lastFinal?.renderer === id(current.renderer)
    )
      copy(
        current.renderer.domElement,
        'Foreign Tres native render success (not SDK loan)'
      )
    $('status').textContent =
      origin +
      ' completed #' +
      selectedCompletions +
      ' / native GL draws ' +
      nativeCalls
  }
  let lastReactFinal
  function reactAfter() {
    if (
      !current ||
      current.detached ||
      !lastFinal ||
      lastFinal === lastReactFinal ||
      lastFinal.renderer !== id(current.renderer)
    )
      return
    lastReactFinal = lastFinal
    selectedComplete(
      'Fiber public addAfterEffect + successful screen render observation'
    )
    copy(
      current.renderer.domElement,
      'Fiber post-render observation (not SDK ready)'
    )
  }
  function bindLoan(canvas) {
    loanDetach()
    if (!canvas) {
      loanDetach = () => {}
      return
    }
    if (
      typeof canvas.subscribeState !== 'function' ||
      typeof canvas.subscribeFinalFrame !== 'function' ||
      typeof canvas.invalidate !== 'function'
    )
      throw new Error(
        'SDK Canvas ref.gradientCanvas missing actual legacy handoff'
      )
    let subscribing = true
    const offState = canvas.subscribeState((state) => {
      loanState = {
        status: state.status,
        generation: state.generation,
        error: state.error ? String(state.error) : null,
      }
      loanStates.push({
        ...loanState,
        time: performance.now(),
        duringSubscribe: subscribing,
      })
      if (subscribing) immediateState = { ...loanState }
    })
    subscribing = false
    const offFrame = canvas.subscribeFinalFrame((frame) => {
      loanFrames++
      copy(frame.canvas, 'SDK legacy synchronous final-frame loan')
      api.lastLoan = {
        generation: frame.generation,
        sequence: frame.sequence,
        width: frame.width,
        height: frame.height,
        dpr: frame.dpr,
        bufferWidth: frame.bufferWidth,
        bufferHeight: frame.bufferHeight,
      }
    })
    loanDetach = () => {
      offFrame()
      offState()
    }
    adapter.loan = canvas
  }
  function captureHost(label = 'manual') {
    const snapshot = {
      label,
      time: performance.now(),
      hostFrames,
      observed: observe(),
    }
    hosts.push(snapshot)
    return snapshot
  }
  function render() {
    revision++
    syncUI()
    adapter.render?.()
  }
  function set(patch) {
    if (stopped)
      throw new Error('Fixture unmounted; prepare/reload a fresh consumer')
    settings = { ...settings, ...patch }
    render()
    return revision
  }
  function invalidate() {
    if (adapter.loan && host === 'owned') adapter.loan.invalidate()
    else current?.invalidate()
  }
  function releaseHDR() {
    hold = false
    for (const release of pendingHDR) release()
    pendingHDR.clear()
  }
  function setMode(next) {
    if (config.kind !== 'vue')
      throw new Error('Legacy React root has no public managed/external mode')
    if (!['omitted', 'managed', 'external'].includes(next))
      throw new Error('Unknown mode')
    mode = next
    render()
  }
  function pixels(which = 'mirror') {
    if (which === 'mirror')
      return {
        width: mirror.width,
        height: mirror.height,
        rgba: Array.from(
          mirrorContext.getImageData(0, 0, mirror.width, mirror.height).data
        ),
      }
    if (which !== 'main' || !current)
      throw new Error('Use main or mirror with a mounted renderer')
    const gl = current.renderer.getContext()
    const width = gl.drawingBufferWidth,
      height = gl.drawingBufferHeight
    const bytes = new Uint8Array(width * height * 4)
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    return {
      width,
      height,
      bottomUp: true,
      rgba: Array.from(bytes),
      glError: gl.getError(),
    }
  }
  function snapshot() {
    return {
      cell: {
        kind: config.kind,
        expectedThree: config.three,
        observedThreeRevision: THREE.REVISION,
        artifacts: config.artifacts,
      },
      capabilities: {
        mode:
          config.kind === 'vue'
            ? 'public omitted/managed/external'
            : 'Legacy React public root has no managed/external mode; explicit requests throw',
        finalFrame:
          config.kind === 'vue'
            ? 'SDK Canvas ref.gradientCanvas synchronous completed loan; foreign Tres callback is separately labeled'
            : 'Public Fiber addAfterEffect after actual successful screen render; no SDK lifecycle claim',
      },
      requested: {
        settings: { ...settings },
        host,
        mode,
        present,
        duplicateManaged,
        envBasePath,
        revision,
      },
      observed: observe(),
      counters: {
        nativeCalls,
        rendererCalls,
        hostSceneCalls: sceneCalls,
        screenCalls,
        selectedCompletions,
        hostFrames,
        copies,
        loanFrames,
      },
      handoff: {
        immediateState,
        state: loanState,
        states: loanStates.slice(),
        lastLoan: api.lastLoan ?? null,
      },
      lastCameraUpdate: api.lastCameraUpdate ?? null,
      selectedCompletionEvents: completions.slice(),
      renderEvents: records.slice(),
      resourceEvents: Array.from(resources.values()).map((row) => ({ ...row })),
      hostCaptures: hosts.slice(),
      contexts: contexts.map((row) => ({
        renderer: id(row.renderer),
        scene: id(row.scene),
        detached: row.detached,
        disposeCalls: row.disposeCalls,
        forceContextLossCalls: row.forceContextLossCalls,
      })),
      loads: loads.map((row) => ({ ...row })),
      errors: errors.slice(),
      stopped,
    }
  }
  const api = {
    get model() {
      return {
        settings,
        host,
        mode,
        present,
        duplicateManaged,
        envBasePath,
        revision,
      }
    },
    get nativeContext() {
      if (!current) return undefined
      return {
        scene: current.scene,
        renderer: current.renderer,
        camera: current.camera(),
        controls: current.controls(),
      }
    },
    adapter,
    makeObjects,
    attach,
    beforeFrame,
    reactAfter,
    selectedComplete,
    bindLoan,
    report,
    snapshot,
    set,
    preset(name) {
      if (!presets[name]) throw new Error('Unknown preset ' + name)
      settings = { ...presets[name].props, control: 'props' }
      $('preset').value = name
      render()
    },
    variant(shader, type) {
      if (
        !variantCatalog.some(
          (variant) => variant.shader === shader && variant.type === type
        )
      )
        throw new Error('Unknown variant')
      set({ shader, type })
    },
    pause(paused = true) {
      set({ animate: paused ? 'off' : 'on' })
    },
    seek(time) {
      if (!Number.isFinite(time)) throw new Error('Seek must be finite')
      set({ uTime: time })
    },
    grain(on, blending = settings.grainBlending) {
      set({ grain: on ? 'on' : 'off', grainBlending: blending })
    },
    rerender: render,
    invalidate,
    captureHost,
    pixels,
    removeGradient() {
      captureHost('before-gradient-removal')
      present = false
      render()
    },
    restoreGradient() {
      present = true
      render()
    },
    switchHost(next) {
      if (!['owned', 'foreign'].includes(next)) throw new Error('Unknown host')
      captureHost('before-host-switch')
      loanDetach()
      adapter.loan = null
      host = next
      render()
    },
    setMode,
    setDuplicateManaged(enabled) {
      if (config.kind !== 'vue')
        throw new Error('Legacy React root has no managed scene lease API')
      duplicateManaged = Boolean(enabled)
      render()
    },
    foreignManaged(enabled = true) {
      setMode(enabled ? 'managed' : 'omitted')
    },
    setEnvBasePath(path) {
      envBasePath = path.replace(/\/?$/, '/')
      render()
    },
    holdHDR() {
      hold = true
    },
    releaseHDR,
    failHDR() {
      api.setEnvBasePath('/__missing_actual_hdr__/')
      set({ lightType: 'env' })
    },
    replaceEnvironment() {
      if (!current) throw new Error('No native host scene')
      if (!current.replacementEnvironment) {
        const texture = makeBorrowedEnvironment(250, 70, 20, 20, 70, 250)
        current.replacementEnvironment = texture
        watchResource(texture, 'fixture foreign replacement environment')
      }
      current.scene.environment = current.replacementEnvironment
      invalidate()
      return captureHost('foreign-environment-installed')
    },
    restoreEnvironment() {
      if (!current) throw new Error('No native host scene')
      current.scene.environment =
        current.hostEnvironment ?? current.originalEnvironment
      invalidate()
    },
    setOpaqueColor(index, color) {
      const object = current?.objects.children[index]
      if (!object?.isMesh) throw new Error('Opaque object index must be 0/1/2')
      object.material.color.set(color)
      invalidate()
    },
    setGlassOpaque(opaque) {
      const material = current?.scene.getObjectByName(
        'shadergradient-mesh'
      )?.material
      if (!material) throw new Error('No actual gradient material')
      material.transmission = opaque ? 0 : 1
      material.needsUpdate = true
      invalidate()
    },
    resize(width, height) {
      if (!(width > 0 && height > 0)) throw new Error('Positive size required')
      $('viewport').style.width = width + 'px'
      $('viewport').style.height = height + 'px'
      invalidate()
    },
    resetMetrics() {
      nativeCalls =
        rendererCalls =
        sceneCalls =
        screenCalls =
        selectedCompletions =
        hostFrames =
        copies =
        loanFrames =
          0
      records.length = 0
      completions.length = 0
      lastCompletion = {
        nativeCalls: 0,
        rendererCalls: 0,
        sceneCalls: 0,
        screenCalls: 0,
      }
    },
    async teardown() {
      if (stopped) return snapshot()
      captureHost('before-canvas-teardown')
      stopped = true
      releaseHDR()
      // Keep SDK subscription through teardown to observe actual disposed state.
      await adapter.unmount?.()
      loanDetach()
      adapter.loan = null
      if (window.fetch === instrumentedFetch) window.fetch = originalFetch
      window.removeEventListener('error', errorListener)
      window.removeEventListener('unhandledrejection', rejectionListener)
      captureHost('after-canvas-teardown')
      return snapshot()
    },
  }
  for (const [name, preset] of Object.entries(presets))
    $('preset').add(new Option(preset.title ?? name, name))
  for (const { shader, type } of variantCatalog)
    $('variant').add(new Option(shader + ' / ' + type, shader + ':' + type))
  $('cell').textContent =
    config.kind +
    ' public root / Three ' +
    config.three +
    ' (actual revision ' +
    THREE.REVISION +
    ')'
  if (config.kind === 'react') {
    $('mode-label').hidden = true
    $('mode').disabled = true
  }
  function syncUI() {
    $('host').value = host
    $('mode').value = mode
    $('variant').value = settings.shader + ':' + settings.type
    for (const key of [
      'color1',
      'color2',
      'color3',
      'uTime',
      'lightType',
      'envPreset',
      'grainBlending',
    ])
      $(key).value = settings[key] ?? ''
    $('animate').checked = settings.animate === 'on'
    $('grain').checked = settings.grain !== 'off'
    $('env-base').value = envBasePath
  }
  const run = (fn) => {
    try {
      Promise.resolve(fn()).catch((error) => report(error, 'fixture operation'))
    } catch (error) {
      report(error, 'fixture operation')
    }
  }
  const bind = (name, event, fn) =>
    $(name).addEventListener(event, () => run(fn))
  bind('preset', 'change', () => api.preset($('preset').value))
  bind('variant', 'change', () => api.variant(...$('variant').value.split(':')))
  bind('host', 'change', () => api.switchHost($('host').value))
  bind('mode', 'change', () => api.setMode($('mode').value))
  for (const key of ['color1', 'color2', 'color3', 'lightType', 'envPreset'])
    bind(key, 'change', () => set({ [key]: $(key).value }))
  bind('animate', 'change', () => api.pause(!$('animate').checked))
  bind('uTime', 'change', () => api.seek(Number($('uTime').value)))
  bind('grain', 'change', () => api.grain($('grain').checked))
  bind('grainBlending', 'change', () =>
    set({ grainBlending: Number($('grainBlending').value) })
  )
  bind('env-base', 'change', () => api.setEnvBasePath($('env-base').value))
  for (const [element, method] of Object.entries({
    rerender: 'rerender',
    remove: 'removeGradient',
    restore: 'restoreGradient',
    teardown: 'teardown',
    invalidate: 'invalidate',
    'hold-hdr': 'holdHDR',
    'release-hdr': 'releaseHDR',
    'fail-hdr': 'failHDR',
    'foreign-env': 'replaceEnvironment',
    'restore-env': 'restoreEnvironment',
    'capture-host': 'captureHost',
  }))
    bind(element, 'click', () => api[method]())
  bind('resize', 'click', () =>
    api.resize(Number($('width').value), Number($('height').value))
  )
  bind('snapshot', 'click', () => {
    $('snapshot-output').textContent = JSON.stringify(snapshot(), null, 2)
  })
  bind('sibling-color', 'input', () =>
    api.setOpaqueColor(0, $('sibling-color').value)
  )
  let opaque = false
  bind('glass-opaque', 'click', () => {
    opaque = !opaque
    api.setGlassOpaque(opaque)
  })
  syncUI()
  window.__legacy = api
  return api
}

function reactClient(asModule = false) {
  return `import React, { useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useThree, useFrame, addAfterEffect } from '@react-three/fiber'
import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/react'
${
  asModule
    ? 'export function createLegacyReactApp(runtime) {'
    : "import { runtime } from './common.js'"
}
const e = React.createElement
const strict = import.meta.env.SHADERGRADIENT_LEGACY_STRICT === true
function strictReplay() {
  return window.__legacyStrictReplay ??= {
    rootDOM: { setups: 0, cleanups: 0 },
    fiber: { setups: 0, cleanups: 0 }
  }
}
function RootDOMProbe() {
  useLayoutEffect(() => {
    const counts = strictReplay().rootDOM
    counts.setups++
    return () => { counts.cleanups++ }
  }, [])
  return null
}
class Boundary extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error) { runtime.report(error, 'React actual error boundary') }
  render() { return this.state.failed ? e('p', { role: 'alert' }, 'Actual public Root failed; see captured error. Switch host/reload for a fresh Canvas.') : this.props.children }
}
function Probe({ foreign }) {
  runtime.clientWork?.push('native Fiber Probe render')
  const state = useThree()
  const objects = React.useMemo(() => runtime.makeObjects(), [])
  useLayoutEffect(() => runtime.attach({ objects, scene: state.scene, renderer: state.gl, camera: () => state.get().camera, controls: () => state.get().controls, setControls: controls => state.set({ controls }), invalidate: state.invalidate, foreign }), [state.gl])
  useFrame(runtime.beforeFrame, -100)
  useLayoutEffect(() => addAfterEffect(runtime.reactAfter), [])
  return e('primitive', { object: objects, dispose: null })
}
function StrictProbe({ foreign }) {
  runtime.clientWork?.push('native Fiber Strict Probe render')
  const state = useThree()
  useLayoutEffect(() => {
    const counts = strictReplay().fiber
    counts.setups++
    // Acquire fixture-owned siblings in the effect, not during a replayable
    // render. Each real cleanup retires only that effect's own resources.
    const objects = runtime.makeObjects()
    state.scene.add(objects)
    const detach = runtime.attach({ objects, scene: state.scene, renderer: state.gl, camera: () => state.get().camera, controls: () => state.get().controls, setControls: controls => state.set({ controls }), invalidate: state.invalidate, foreign })
    return () => {
      counts.cleanups++
      detach()
    }
  }, [state.gl])
  useFrame(runtime.beforeFrame, -100)
  useLayoutEffect(() => addAfterEffect(runtime.reactAfter), [])
  return null
}
function App() {
  const model = runtime.model
  const foreign = model.host === 'foreign'
  const gradient = model.present ? e(ShaderGradient, { ...model.settings, onCameraUpdate: updates => { runtime.lastCameraUpdate = { ...updates } } }) : null
  const nativeChildren = [e(strict ? StrictProbe : Probe, { key: 'native-probe', foreign }), gradient]
  const children = strict ? [e(React.StrictMode, null, ...nativeChildren)] : nativeChildren
  const canvas = foreign
    ? e(Canvas, { camera: { position: [0, 0, 8], fov: 45 }, dpr: 1, gl: { preserveDrawingBuffer: true, antialias: true }, style: { width: '100%', height: '100%' } }, ...children)
    : e(ShaderGradientCanvas, { lazyLoad: false, pixelDensity: 1, preserveDrawingBuffer: true, envBasePath: model.envBasePath }, ...children)
  return e(Boundary, { key: model.host }, canvas)
}
function StrictApp() {
  return e(React.Fragment, null, e(RootDOMProbe), e(App))
}
const RootApp = strict ? StrictApp : App
${
  asModule
    ? 'return RootApp\n}'
    : `const root = createRoot(document.getElementById('app'))
runtime.adapter.render = () => root.render(strict ? e(React.StrictMode, null, e(RootApp)) : e(RootApp))
runtime.adapter.unmount = () => root.unmount()
runtime.adapter.render()`
}
`
}

function vueClient() {
  return `import { createApp, defineComponent, h, shallowRef, ref, onScopeDispose, watch, nextTick } from 'vue'
import { TresCanvas, useTresContext, useLoop } from '@tresjs/core'
import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/vue'
import { PerspectiveCamera } from 'three'
import { runtime } from './common.js'
const revision = ref(0)
const Probe = defineComponent({
  props: { foreign: Boolean },
  setup(props) {
    const context = useTresContext()
    const objects = runtime.makeObjects()
    const detach = runtime.attach({ objects, scene: context.scene.value, renderer: context.renderer.instance, camera: () => context.camera.activeCamera.value, controls: () => context.controls.value, setControls: controls => { context.controls.value = controls }, invalidate: () => context.renderer.invalidate(), foreign: props.foreign })
    const before = useLoop().onBeforeRender(runtime.beforeFrame, -100)
    const after = context.renderer.onRender(() => runtime.selectedComplete('Tres public renderer.onRender success'))
    onScopeDispose(() => { before.off(); after.off(); detach() })
    return () => h('primitive', { object: objects, dispose: null })
  },
})
const App = defineComponent({
  setup() {
    const sdkCanvas = shallowRef()
    const hostCamera = new PerspectiveCamera(45, 1, 0.1, 1000)
    hostCamera.position.set(0, 0, 8)
    hostCamera.lookAt(0, 0, 0)
    watch(sdkCanvas, value => { if (value) runtime.bindLoan(value.gradientCanvas) }, { flush: 'post' })
    return () => {
      void revision.value
      const model = runtime.model
      const foreign = model.host === 'foreign'
      const children = () => {
        // Tres owns a detached scene renderer: track the live revision inside
        // its slot, rather than closing over a one-time parent props snapshot.
        void revision.value
        const current = runtime.model
        const gradientProps = { ...current.settings, ...(current.mode === 'omitted' ? {} : { mode: current.mode }), onError: error => runtime.report(error, 'Vue ShaderGradient error event'), onCameraUpdate: updates => { runtime.lastCameraUpdate = { ...updates } } }
        return [h(Probe, { key: 'native-probe', foreign: current.host === 'foreign' }), current.present ? h(ShaderGradient, { key: 'primary', ...gradientProps }) : null, current.present && current.duplicateManaged ? h(ShaderGradient, { key: 'contender', ...gradientProps }) : null]
      }
      return foreign
        ? h(TresCanvas, { key: 'foreign', camera: hostCamera, dpr: 1, preserveDrawingBuffer: true, enableProvideBridge: true, onError: error => runtime.report(error, 'TresCanvas error event') }, { default: children })
        : h(ShaderGradientCanvas, { key: 'owned', ref: sdkCanvas, lazyLoad: false, pixelDensity: 1, preserveDrawingBuffer: true, envBasePath: model.envBasePath, onError: error => runtime.report(error, 'Vue SDK Canvas error event') }, { default: children })
    }
  },
})
const app = createApp(App)
app.config.errorHandler = error => runtime.report(error, 'Vue actual error handler')
runtime.adapter.render = () => { revision.value++ }
runtime.adapter.unmount = async () => { app.unmount(); await nextTick() }
app.mount(document.getElementById('app'))
`
}

function ssrClient(kind) {
  return `// Node import/create observation only. This does not assert SSR rendering or hydration.
import { createGradientSource } from '@shadergradient/core'
import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/${kind}'
${
  kind === 'react'
    ? "import { createElement } from 'react'"
    : "import { h } from 'vue'"
}
const source = createGradientSource({ label: 'node-import-create-only' })
const canvas = ${
    kind === 'react' ? 'createElement' : 'h'
  }(ShaderGradientCanvas, null)
const gradient = ${
    kind === 'react' ? 'createElement' : 'h'
  }(ShaderGradient, { animate: 'off' })
console.log(JSON.stringify({ observation: 'Node public import and vnode/element/source create only', framework: '${kind}', canvasCreated: !!canvas, gradientCreated: !!gradient, sourceState: source.state, browserGlobals: { window: typeof window, document: typeof document } }))
source.dispose()
`
}

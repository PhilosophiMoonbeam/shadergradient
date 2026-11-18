// Preparation only. The parent installs these real tarballs and runs Vite/browser
// qualification separately; this command never executes another process.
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

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const args = new Map()
for (let index = 2; index < process.argv.length; index += 2) {
  const key = process.argv[index]
  const value = process.argv[index + 1]
  if (
    !['--core', '--three', '--out', '--env-base-path'].includes(key) ||
    !value ||
    args.has(key)
  ) {
    throw new Error(
      'Usage: node tests/parity/engine-smoke.mjs --core CORE.tgz --three THREE.tgz --out OUTSIDE_WORKSPACE [--env-base-path URL]'
    )
  }
  args.set(key, value)
}
for (const key of ['--core', '--three', '--out']) {
  if (!args.has(key)) throw new Error('Missing required argument ' + key)
}

async function futureRealpath(path) {
  try {
    return await realpath(path)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return join(await futureRealpath(dirname(path)), basename(path))
  }
}

const output = await futureRealpath(resolve(args.get('--out')))
const workspace = await realpath(repo)
const relation = relative(workspace, output)
if (!relation || (!relation.startsWith('..' + '/') && !isAbsolute(relation))) {
  throw new Error('Consumer output must be outside the workspace')
}
await mkdir(output, { recursive: true })
if ((await readdir(output)).length)
  throw new Error('Consumer output must be an empty directory')
const artifacts = {}
for (const name of ['core', 'three']) {
  const path = await realpath(resolve(args.get('--' + name)))
  const sha256 = createHash('sha256')
    .update(await readFile(path))
    .digest('hex')
  const filename = 'shadergradient-' + name + '-' + sha256 + '.tgz'
  await copyFile(path, join(output, filename))
  artifacts[name] = { input: path, filename, sha256 }
}
const coreFile = 'file:./' + artifacts.core.filename
const threeFile = 'file:./' + artifacts.three.filename
const files = {
  'package.json':
    JSON.stringify(
      {
        name: 'shadergradient-public-engine-consumer',
        private: true,
        type: 'module',
        packageManager: 'bun@1.4.4',
        scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
        dependencies: {
          '@shadergradient/core': coreFile,
          '@shadergradient/three': threeFile,
          three: '0.186.1',
        },
        devDependencies: { vite: '8.2.1' },
        overrides: { '@shadergradient/core': coreFile },
      },
      null,
      2
    ) + '\n',
  'vite.config.mjs':
    "import { defineConfig } from 'vite'\nexport default defineConfig({ appType: 'mpa', server: { host: '127.0.0.1', strictPort: true }, preview: { host: '127.0.0.1', strictPort: true } })\n",
  'index.html': html(),
  'client.js': `import {
  advanceElapsed, resolveTime, resolveGradientSettings, presets, defaultEnvBasePath, createGradientSource,
} from '@shadergradient/core'
import {
  createMaterial, createRendererOwner, getRendererBackend,
  createEnvironment, createGrain,
} from '@shadergradient/three'
import { renderCanonicalHalftoneReference } from './halftone-reference.mjs'
import { runRendererQualification } from './renderer-qualification.mjs'
import { runEnvironmentQualification } from './environment-qualification.mjs'
import {
  Scene, Color, PerspectiveCamera, PlaneGeometry, IcosahedronGeometry,
  BoxGeometry, Mesh, MeshBasicNodeMaterial, Group, FogExp2, CanvasTexture, SRGBColorSpace,
  LinearSRGBColorSpace, NoToneMapping, REVISION,
} from 'three/webgpu'
(${client.toString()})(${JSON.stringify({
    envBasePath: args.get('--env-base-path') ?? null,
  })})\n`,
  'preparation.json':
    JSON.stringify(
      {
        kind: 'preparation-only',
        artifacts,
        consumer: output,
        backendPolicy:
          'auto selects actual initialized WebGPU or common WebGL2; webgl2 forces the common fallback',
        execution:
          'Parent must install, build, launch and qualify this independent consumer; no results are asserted by preparation.',
        commands: ['bun install --linker isolated', 'bun run build'],
        peerQualification:
          'Before accepting install, parent must run the shared installed-peer gate over the actual isolated graph, validating required peers and optional-present peers against actual resolved provider versions/ranges. Bun install success alone is not strict-peer proof.',
      },
      null,
      2
    ) + '\n',
}
for (const helper of [
  'halftone-reference.mjs',
  'renderer-qualification.mjs',
  'environment-qualification.mjs',
]) {
  files[helper] = await readFile(
    new URL('./' + helper, import.meta.url),
    'utf8'
  )
}
for (const [name, content] of Object.entries(files)) {
  await writeFile(join(output, name), content, { flag: 'wx' })
}
console.log(
  JSON.stringify({ prepared: output, artifacts, executed: [] }, null, 2)
)

function html() {
  return `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Public packed ShaderGradient engine</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#11151d;color:#eef1fa;font:14px system-ui}header,main{padding:16px}header{border-bottom:1px solid #445}h1{font-size:21px;margin:0 0 8px}p{margin:8px 0}button,input,select{font:inherit}button{cursor:pointer}fieldset{border:1px solid #445;margin:0;padding:10px;display:flex;gap:10px;flex-wrap:wrap}label{display:flex;align-items:center;gap:5px}input[type=number]{width:84px}input[type=text]{width:190px}#env-base{width:310px;max-width:80vw}.controls{display:grid;gap:10px}.views{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:16px}.viewport{height:420px;position:relative;background:#222a36;border:1px solid #778}.viewport canvas{width:100%;height:100%;display:block}#mirror{width:100%;height:420px;background:#222a36;border:1px solid #778;display:block}#view-fallback{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}#error{color:#ffb5a8;white-space:pre-wrap}pre{overflow:auto;max-height:240px}.mirror-wrap{position:relative}#mirror-fallback{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}output{font-family:monospace}small{color:#bcc8dd}@media(max-width:850px){.views{grid-template-columns:1fr}}
[hidden]{display:none!important}
</style></head><body>
<header><h1>Independently installed public Core / Three consumer</h1><div id="status" role="status">deferred</div><div id="error" role="alert"></div><small>One existing Three animation driver; paused SDK time/draw/copy is demand-gated. Three housekeeping may continue until owned disposal. No hardware or parity result is inferred from the renderer class.</small></header>
<main><section class="controls">
<fieldset><legend>Public presets and variants</legend><label>Preset<select id="preset"></select></label><label>Variant<select id="variant"></select></label><label>Backend<select id="backend"><option value="auto">auto</option><option value="webgl2">common WebGL2</option></select></label><button id="restart">Fresh renderer generation</button><button id="cancel-init">Cancel initialization</button><button id="teardown">Await owned teardown</button><button id="lose">Lose actual owned device/context</button></fieldset>
<fieldset><legend>Time and explicit demand</legend><label><input id="animate" type="checkbox">Animate</label><label><input id="active" type="checkbox" checked>Active</label><label>Seek<input id="uTime" type="number" step="any"></label><label><input id="loop" type="checkbox">Loop</label><label>Period<input id="loopDuration" type="number" step="any"></label><label><input id="range" type="checkbox">Range</label><label>Start<input id="rangeStart" type="number" step="any"></label><label>End<input id="rangeEnd" type="number" step="any"></label><label><input id="visible" type="checkbox" checked>Visible source view</label><button id="request">Request one fresh frame</button><button id="cancel-request">Cancel pending request</button><button id="reset-source">Reset producer generation</button><output id="time-status"></output></fieldset>
<fieldset id="mesh-controls"><legend>Validated edits (hex / rgb / signed-exponent hsl)</legend><label>Color 1<input id="color1" type="text"></label><label>Color 2<input id="color2" type="text"></label><label>Color 3<input id="color3" type="text"></label><label><input id="wireframe" type="checkbox">Wireframe</label></fieldset>
<fieldset><legend>One selected grain path and selected HDR acquisition</legend><label><input id="grain" type="checkbox">Grain</label><label>Blending<input id="grainBlending" type="number" step="any"></label><label>Lighting<select id="lightType"><option value="3d">Ambient 3d</option><option value="env">Selected HDR</option></select></label><label>HDR<select id="envPreset"><option>city</option><option>dawn</option><option>lobby</option></select></label><label>Brightness<input id="brightness" type="number" step="any"></label><label>HDR base<input id="env-base" type="text"></label><button id="fail-hdr">Load missing HDR (real error)</button><label>DPR<input id="dpr" type="number" value="1" min="0.25" max="2" step="0.25"></label></fieldset>
</section><section class="views"><article><h2>Selected engine final output</h2><div id="viewport" class="viewport"><div id="view-fallback">No completed final output</div></div><p>Opaque checker and colored scene objects sit behind the gradient, so glass must transmit real scene content.</p></article><article><h2>Synchronous source loan → 2D cover copy</h2><div class="mirror-wrap"><canvas id="mirror"></canvas><div id="mirror-fallback">Waiting for a fresh completed frame</div></div><p id="source-status">absent</p></article></section><details><summary>Live public state (refresh on demand)</summary><button id="snapshot">Refresh snapshot</button><pre id="snapshot-output"></pre></details></main><script type="module" src="/client.js"></script></body></html>`
}

function client(config) {
  const $ = (id) => document.getElementById(id)
  const viewport = $('viewport')
  const mirror = $('mirror')
  const context2d = mirror.getContext('2d')
  if (!context2d)
    throw new Error(
      'A real 2D context is required for the source loan consumer'
    )
  const events = new AbortController()
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const shaders = ['defaults', 'positionMix', 'cosmic', 'glass']
  const types = ['plane', 'sphere', 'waterPlane']
  const history = []
  const errors = []
  let settings = resolveGradientSettings()
  let elapsed = settings.uTime
  let envBasePath = config.envBasePath ?? defaultEnvBasePath
  let current
  let mounting
  let retirement = Promise.resolve()
  let mountGeneration = 0
  let allowed = true
  let disposed = false
  let dirty = true
  let sequence = 0
  let copies = 0
  let draws = 0
  let lastState = { status: 'deferred', generation: 0 }
  let lastEnvironment = { status: 'disabled' }
  let lastBackend
  let active = true
  let pendingFrame
  let token
  let view
  let detachState
  let detachFrames
  const source = createGradientSource({ label: 'independent-packed-engine' })
  const numericKeys = [
    'uSpeed',
    'uStrength',
    'uDensity',
    'uFrequency',
    'uAmplitude',
    'reflection',
    'positionX',
    'positionY',
    'positionZ',
    'rotationX',
    'rotationY',
    'rotationZ',
    'cAzimuthAngle',
    'cPolarAngle',
    'cDistance',
    'cameraZoom',
  ]
  for (const key of numericKeys) {
    const label = document.createElement('label')
    label.textContent = key
    const input = document.createElement('input')
    input.type = 'number'
    input.step = 'any'
    input.id = key
    label.append(input)
    $('mesh-controls').append(label)
  }
  for (const [name, preset] of Object.entries(presets)) {
    $('preset').add(new Option(preset.title, name))
  }
  for (const shader of shaders) {
    for (const type of types)
      $('variant').add(new Option(shader + ' / ' + type, shader + ':' + type))
  }
  const query = new URLSearchParams(location.search)
  $('backend').value = query.get('backend') === 'webgl2' ? 'webgl2' : 'auto'
  if (query.get('preset') && presets[query.get('preset')]) {
    $('preset').value = query.get('preset')
    settings = resolveGradientSettings(presets[query.get('preset')].props)
    elapsed = settings.uTime
  }
  if (query.get('variant')) {
    const [shader, type] = query.get('variant').split(':')
    settings = resolveGradientSettings({ ...settings, shader, type })
  }
  if (query.get('paused') === '1')
    settings = resolveGradientSettings({ ...settings, animate: 'off' })
  $('env-base').value = envBasePath

  function bind(id, type, listener) {
    $(id).addEventListener(
      type,
      () => {
        try {
          Promise.resolve(listener()).catch(recordError)
        } catch (error) {
          recordError(error)
        }
      },
      { signal: events.signal }
    )
  }

  function recordError(error) {
    errors.push({
      code: error?.code ?? 'client',
      message: error?.message ?? String(error),
    })
    if (errors.length > 32) errors.shift()
    $('error').textContent = errors
      .map((entry) => entry.code + ': ' + entry.message)
      .join('\n')
  }

  function clearMirror() {
    context2d.clearRect(0, 0, mirror.width, mirror.height)
    mirror.dataset.copiedReady = 'false'
    $('mirror-fallback').hidden = false
  }

  function status() {
    const state = current?.owner?.state ?? lastState
    const environment = current?.environment?.state ?? lastEnvironment
    const backend = current ? current.owner?.backend : lastBackend
    $('status').textContent =
      'renderer=' +
      state.status +
      ' actual backend=' +
      (backend ?? 'unknown') +
      ' HDR=' +
      environment.status +
      ' source=' +
      source.state.status
    $('status').dataset.rendererState = state.status
    $('status').dataset.backend = backend ?? ''
    $('source-status').textContent =
      source.state.status +
      ' generation=' +
      source.state.generation +
      ' visible=' +
      source.demand.visibleViews +
      ' pending=' +
      source.demand.pendingFrames
    $('time-status').textContent =
      'elapsed=' +
      elapsed.toFixed(3) +
      ' displayed=' +
      (
        current?.material?.uniforms.uTime.value ??
        resolveTime(elapsed, settings)
      ).toFixed(3)
  }

  function syncControls() {
    for (const key of [
      ...numericKeys,
      'uTime',
      'loopDuration',
      'rangeStart',
      'rangeEnd',
      'grainBlending',
      'brightness',
      'color1',
      'color2',
      'color3',
      'lightType',
      'envPreset',
    ]) {
      $(key).value = settings[key]
    }
    for (const key of ['animate', 'loop', 'grain'])
      $(key).checked = settings[key] === 'on'
    $('range').checked = settings.range === 'enabled'
    $('wireframe').checked = settings.wireframe
    $('variant').value = settings.shader + ':' + settings.type
    status()
  }

  function demanded() {
    return source.demand.visibleViews > 0 || source.demand.pendingFrames > 0
  }

  function healthy(record) {
    const state = record.owner?.state.status
    return (
      current === record &&
      !record.stopped &&
      (state === 'initialized' || state === 'ready')
    )
  }

  function invalidate() {
    if (disposed) return
    dirty = true
    if (allowed && demanded()) void mount()
  }

  function resetProducer() {
    if (token && source.state.status !== 'disposed')
      token = source.resetProducer(token) ?? token
    clearMirror()
    invalidate()
  }

  function environmentState(record, state) {
    if (current !== record || record.stopped) return
    lastEnvironment = state
    if (state.status === 'error') {
      source.setProducerState(token, { status: 'error', error: state.error })
    } else {
      source.setProducerState(token, { status: 'loading' })
    }
    invalidate()
    status()
  }

  function geometry(type, shader) {
    if (type === 'sphere') return new IcosahedronGeometry(1, 64)
    if (type === 'waterPlane' || shader === 'glass')
      return new PlaneGeometry(10, 10, 192, 192)
    return new PlaneGeometry(10, 10, 1, 192)
  }

  function syncScene(record) {
    if (!record.mesh) return
    if (record.shader !== settings.shader || record.type !== settings.type) {
      const previous = record.material
      const next = createMaterial(settings)
      next.uniforms.uTime.value = previous.uniforms.uTime.value
      record.material = next
      record.mesh.material = next.material
      previous.dispose()
      if (
        record.type !== settings.type ||
        (settings.type === 'plane' &&
          (record.shader === 'glass') !== (settings.shader === 'glass'))
      ) {
        const previousGeometry = record.mesh.geometry
        record.mesh.geometry = geometry(settings.type, settings.shader)
        previousGeometry.dispose()
      }
      record.shader = settings.shader
      record.type = settings.type
    } else record.material.update(settings)
    record.mesh.position.set(
      settings.positionX,
      settings.positionY,
      settings.positionZ
    )
    record.mesh.rotation.set(
      (settings.rotationX * Math.PI) / 180,
      (settings.rotationY * Math.PI) / 180,
      (settings.rotationZ * Math.PI) / 180
    )
    const sphere = settings.type === 'sphere'
    const distance = settings.zoomOut || sphere ? 14 : settings.cDistance
    const zoom = settings.zoomOut
      ? sphere
        ? 5
        : 1
      : sphere
        ? settings.cameraZoom
        : 1
    const theta = (settings.cAzimuthAngle * Math.PI) / 180
    const phi = (settings.cPolarAngle * Math.PI) / 180
    record.camera.position.set(
      distance * Math.sin(phi) * Math.sin(theta),
      distance * Math.cos(phi),
      distance * Math.sin(phi) * Math.cos(theta)
    )
    record.camera.lookAt(0, 0, 0)
    record.camera.zoom = zoom
    record.camera.updateProjectionMatrix()
    record.camera.updateMatrixWorld()
    record.environment?.update(settings, envBasePath)
    record.grain?.update()
  }

  function resize(record) {
    if (!healthy(record)) return
    const bounds = viewport.getBoundingClientRect()
    const width = bounds.width
    const height = bounds.height
    const requestedDpr = Number($('dpr').value)
    const dpr =
      Number.isFinite(requestedDpr) && requestedDpr > 0
        ? Math.min(2, Math.max(0.25, requestedDpr))
        : 1
    Object.assign(record.size, {
      width,
      height,
      dpr,
      bufferWidth: width > 0 ? Math.max(1, Math.floor(width * dpr)) : 0,
      bufferHeight: height > 0 ? Math.max(1, Math.floor(height * dpr)) : 0,
    })
    if (width > 0 && height > 0) {
      record.owner.resize(record.size)
      record.camera.aspect = width / height
      record.camera.updateProjectionMatrix()
      record.grain?.update()
    }
    resizeMirror()
    invalidate()
  }

  function resizeMirror() {
    const bounds = mirror.getBoundingClientRect()
    const dpr = current?.size.dpr ?? 1
    mirror.width = Math.max(1, Math.floor(bounds.width * dpr))
    mirror.height = Math.max(1, Math.floor(bounds.height * dpr))
    clearMirror()
    if (view && source.state.status !== 'disposed') {
      const visible =
        $('visible').checked && bounds.width > 0 && bounds.height > 0
      view.setVisible(visible)
      if (visible) requestFrame()
    }
  }

  function opaqueContent(record) {
    const group = new Group()
    record.camera.add(group)
    record.backdrop = group
    const image = document.createElement('canvas')
    image.width = image.height = 128
    const paint = image.getContext('2d')
    if (!paint)
      throw new Error('A 2D context is required for the opaque checker texture')
    for (let x = 0; x < 8; x++) {
      for (let y = 0; y < 8; y++) {
        paint.fillStyle = (x + y) % 2 === 0 ? '#e8e4d8' : '#163245'
        paint.fillRect(x * 16, y * 16, 16, 16)
      }
    }
    const texture = new CanvasTexture(image)
    texture.colorSpace = SRGBColorSpace
    record.contentTextures.push(texture)
    const wallGeometry = new PlaneGeometry(80, 80)
    record.contentGeometries.push(wallGeometry)
    const checker = new MeshBasicNodeMaterial({ map: texture })
    record.contentMaterials.push(checker)
    const wall = new Mesh(wallGeometry, checker)
    wall.position.z = -38
    group.add(wall)
    const box = new BoxGeometry(2, 8, 2)
    record.contentGeometries.push(box)
    for (let index = 0; index < 2; index++) {
      const material = new MeshBasicNodeMaterial({
        color: index === 0 ? 0xff4422 : 0x2299ff,
      })
      record.contentMaterials.push(material)
      const mesh = new Mesh(box, material)
      mesh.position.set(index === 0 ? -3.5 : 3.5, 0, -28)
      mesh.rotation.z = index === 0 ? -0.3 : 0.3
      group.add(mesh)
    }
  }

  function selectedFrame(record, timestamp) {
    if (
      !healthy(record) ||
      !demanded() ||
      record.size.width <= 0 ||
      record.size.height <= 0
    ) {
      record.previousTimestamp = undefined
      return
    }
    const advancing =
      settings.animate === 'on' &&
      active &&
      source.demand.visibleViews > 0 &&
      !document.hidden &&
      !media.matches
    if (!advancing) record.previousTimestamp = undefined
    if (!dirty && !advancing) return
    const delta =
      advancing && record.previousTimestamp !== undefined
        ? Math.max(0, (timestamp - record.previousTimestamp) / 1000)
        : 0
    record.previousTimestamp = advancing ? timestamp : undefined
    dirty = false
    elapsed = advanceElapsed(elapsed, delta, advancing)
    record.material.uniforms.uTime.value = resolveTime(elapsed, settings)
    try {
      record.grain.render(delta)
      if (!healthy(record) || !record.owner.completeFrame() || !healthy(record))
        return
      draws++
      $('view-fallback').hidden = true
      const environment = record.environment.state.status
      if (environment !== 'disabled' && environment !== 'ready') return
      record.frame.width = record.canvas.width
      record.frame.height = record.canvas.height
      record.frame.sequence = ++sequence
      source.publishFrame(token, record.frame)
    } catch (cause) {
      record.owner.reportError({
        code: 'renderer',
        message:
          'Selected final render or synchronous source publication failed',
        cause,
      })
    }
  }

  function mount() {
    if (disposed || !allowed || !demanded()) return Promise.resolve()
    if (current) return mounting ?? Promise.resolve()
    if (mounting) return mounting
    const generation = ++mountGeneration
    const promise = Promise.resolve()
      .then(async () => {
        await retirement
        if (
          disposed ||
          !allowed ||
          !demanded() ||
          generation !== mountGeneration
        )
          return
        const canvas = document.createElement('canvas')
        canvas.dataset.engineCanvas = 'true'
        viewport.prepend(canvas)
        const record = {
          canvas,
          stopped: false,
          owner: undefined,
          renderer: undefined,
          scene: undefined,
          camera: undefined,
          mesh: undefined,
          material: undefined,
          grain: undefined,
          environment: undefined,
          contentGeometries: [],
          contentMaterials: [],
          contentTextures: [],
          leaseActive: true,
          observer: undefined,
          loopPromise: undefined,
          size: {
            width: 0,
            height: 0,
            dpr: 1,
            bufferWidth: 0,
            bufferHeight: 0,
          },
          frame: { canvas, width: 0, height: 0, sequence: 0 },
        }
        current = record
        lastBackend = undefined
        lastEnvironment = { status: 'disabled' }
        record.owner = createRendererOwner({
          backend: $('backend').value,
          onState(state) {
            if (current !== record || record.stopped) return
            lastState = state
            lastBackend = record.owner?.backend ?? lastBackend
            history.push({
              status: state.status,
              generation: state.generation,
              backend: state.backend,
            })
            if (history.length > 64) history.shift()
            status()
            if (['lost', 'error', 'unsupported'].includes(state.status)) {
              allowed = false
              source.setProducerState(token, {
                status: 'error',
                error: state.error,
              })
              void retire(false).catch(recordError)
            }
          },
          onError: recordError,
        })
        const initializing = record.owner.initialize(canvas)
        record.renderer = record.owner.renderer
        const renderer = await initializing
        if (!renderer || !healthy(record) || generation !== mountGeneration)
          return
        record.renderer = renderer
        lastBackend = getRendererBackend(renderer)
        renderer.outputColorSpace = LinearSRGBColorSpace
        renderer.toneMapping = NoToneMapping
        record.scene = new Scene()
        record.scene.background = new Color(0x263043)
        record.camera = new PerspectiveCamera(45, 1, 0.01, 1000)
        record.scene.add(record.camera)
        record.material = createMaterial(settings)
        record.material.uniforms.uTime.value = resolveTime(elapsed, settings)
        record.mesh = new Mesh(
          geometry(settings.type, settings.shader),
          record.material.material
        )
        record.mesh.frustumCulled = false // canonical vertex deformation exceeds undeformed CPU bounds
        record.shader = settings.shader
        record.type = settings.type
        record.scene.add(record.mesh)
        opaqueContent(record)
        const lease = {
          scene: record.scene,
          owner: Symbol('packed-consumer-managed'),
          get active() {
            return record.leaseActive
          },
          release() {
            record.leaseActive = false
          },
        }
        record.lease = lease
        record.environment = createEnvironment({
          lease,
          invalidate,
          onState: (state) => environmentState(record, state),
          onError: recordError,
        })
        record.grain = createGrain({
          renderer,
          lease,
          camera: () => record.camera,
          size: () => record.size,
          settings: () => settings,
        })
        syncScene(record)
        resize(record)
        record.observer = new ResizeObserver(() => resize(record))
        record.observer.observe(viewport)
        record.loopPromise = renderer.setAnimationLoop((timestamp) =>
          selectedFrame(record, timestamp)
        )
        await record.loopPromise
        if (healthy(record)) invalidate()
      })
      .catch((cause) => {
        if (generation !== mountGeneration || disposed) return
        const error = cause?.code
          ? cause
          : {
              code: 'renderer',
              message: 'Owned packed consumer initialization failed',
              cause,
            }
        if (
          current?.owner &&
          ['initializing', 'initialized', 'ready'].includes(
            current.owner.state.status
          )
        )
          current.owner.reportError(error)
        else {
          recordError(error)
          allowed = false
          source.setProducerState(token, { status: 'error', error })
          void retire(false).catch(recordError)
        }
      })
      .finally(() => {
        if (mounting === promise) {
          mounting = undefined
          if (!disposed && allowed && demanded() && !current) void mount()
        }
      })
    mounting = promise
    return promise
  }

  function retire(reset = true) {
    mountGeneration++
    const record = current
    current = undefined
    if (reset && token && source.state.status !== 'disposed')
      token = source.resetProducer(token) ?? token
    clearMirror()
    $('view-fallback').hidden = false
    if (!record) return retirement
    record.stopped = true
    record.observer?.disconnect()
    retirement = retirement.catch(recordError).then(async () => {
      const failures = []
      const release = async (action) => {
        try {
          await action()
        } catch (error) {
          failures.push(error)
        }
      }
      // Leave the synchronous publication/render stack before releasing graphs.
      if (record.loopPromise) await release(() => record.loopPromise)
      if (record.renderer?.initialized)
        await release(() => record.renderer.setAnimationLoop(null))
      await release(() => record.grain?.dispose())
      await release(() => record.environment?.dispose())
      record.lease?.release()
      if (record.mesh) {
        record.scene.remove(record.mesh)
        await release(() => record.mesh.dispose())
        await release(() => record.mesh.geometry.dispose())
      }
      await release(() => record.material?.dispose())
      await release(() =>
        record.backdrop?.traverse((object) => object.dispose())
      )
      if (record.backdrop) record.camera?.remove(record.backdrop)
      for (const owned of record.contentGeometries)
        await release(() => owned.dispose())
      for (const owned of record.contentMaterials)
        await release(() => owned.dispose())
      for (const owned of record.contentTextures)
        await release(() => owned.dispose())
      await release(() => record.camera?.dispose())
      await release(() => record.scene?.dispose())
      await release(() => record.owner.dispose())
      lastState = record.owner.state
      record.canvas.remove()
      for (const error of failures) recordError(error)
      status()
    })
    return retirement
  }

  async function restart() {
    allowed = false
    await retire()
    if (mounting) await mounting
    if (disposed) return
    allowed = true
    await mount()
  }

  function edit(patch) {
    const previousTime = settings.uTime
    settings = resolveGradientSettings({ ...settings, ...patch })
    if (
      typeof patch.uTime === 'number' &&
      Number.isFinite(patch.uTime) &&
      settings.uTime !== previousTime
    )
      elapsed = settings.uTime
    if (current?.mesh) {
      const record = current
      try {
        syncScene(record)
        record.previousTimestamp = undefined
      } catch (cause) {
        record.owner.reportError({
          code: 'renderer',
          message: 'Gradient edit could not synchronize the owned scene',
          cause,
        })
      }
    }
    dirty = true
    syncControls()
    invalidate()
  }

  function requestFrame() {
    pendingFrame?.release()
    pendingFrame = undefined
    if (source.state.status !== 'disposed') pendingFrame = source.requestFrame()
    status()
  }

  function lose() {
    const renderer = current?.renderer
    if (!renderer?.initialized)
      throw new Error('No initialized owned renderer to lose')
    if (getRendererBackend(renderer) === 'webgpu') {
      // This is the actual initialized backend's public GPUDevice, not a class flag.
      if (!renderer.backend.device)
        throw new Error('Initialized WebGPU backend did not expose its device')
      renderer.backend.device.destroy()
    } else {
      const extension = renderer.getContext().getExtension('WEBGL_lose_context')
      if (!extension)
        throw new Error(
          'WEBGL_lose_context is unavailable on the actual fallback context'
        )
      extension.loseContext()
    }
  }

  async function dispose() {
    if (disposed) return retirement
    disposed = true
    allowed = false
    events.abort()
    mirrorObserver.disconnect()
    detachFrames?.()
    detachState?.()
    pendingFrame?.release()
    view?.release()
    if (token) source.detachProducer(token)
    source.dispose()
    await retire(false)
    if (mounting) await mounting
  }

  function snapshot() {
    return {
      revision: REVISION,
      settings,
      elapsed,
      displayedTime: current?.material?.uniforms.uTime.value,
      renderer: current?.owner?.state ?? lastState,
      actualBackend: current ? current.owner?.backend : lastBackend,
      environment: current?.environment?.state ?? lastEnvironment,
      source: source.state,
      demand: source.demand,
      draws,
      copies,
      sequence,
      canvasCount: viewport.querySelectorAll('canvas').length,
      copiedReady: mirror.dataset.copiedReady === 'true',
      errors: errors.slice(),
      history: history.slice(),
      disposed,
    }
  }

  token = source.attachProducer({
    invalidate,
    onDemandChange() {
      status()
      if (!demanded()) void retire().catch(recordError)
      else if (!current) invalidate()
    },
  })
  detachState = source.subscribe((state) => {
    if (state.status !== 'ready') clearMirror()
    status()
  })
  detachFrames = source.subscribeFrames((frame, producerToken) => {
    if (
      !$('visible').checked ||
      source.state.status !== 'ready' ||
      producerToken.generation !== source.state.generation
    )
      return
    const bounds = mirror.getBoundingClientRect()
    if (bounds.width <= 0 || bounds.height <= 0) return
    try {
      const scale = Math.max(
        mirror.width / frame.width,
        mirror.height / frame.height
      )
      const width = mirror.width / scale
      const height = mirror.height / scale
      context2d.drawImage(
        frame.canvas,
        (frame.width - width) / 2,
        (frame.height - height) / 2,
        width,
        height,
        0,
        0,
        mirror.width,
        mirror.height
      )
      // Neither the borrowed frame nor its canvas escapes this callback.
      copies++
      mirror.dataset.copiedReady = 'true'
      $('mirror-fallback').hidden = true
    } catch (cause) {
      clearMirror()
      recordError({
        code: 'copy',
        message: 'Synchronous selected-final-frame 2D loan copy failed',
        cause,
      })
    }
  })
  const mirrorObserver = new ResizeObserver(resizeMirror)
  mirrorObserver.observe(mirror)
  resizeMirror()
  const initialMirrorBounds = mirror.getBoundingClientRect()
  view = source.attachView(
    initialMirrorBounds.width > 0 && initialMirrorBounds.height > 0
  )
  syncControls()

  bind('preset', 'change', () => edit(presets[$('preset').value].props))
  bind('variant', 'change', () => {
    const [shader, type] = $('variant').value.split(':')
    edit({ shader, type })
  })
  for (const key of [
    ...numericKeys,
    'uTime',
    'loopDuration',
    'rangeStart',
    'rangeEnd',
    'grainBlending',
    'brightness',
  ])
    bind(key, 'change', () =>
      edit({
        [key]: $('' + key).value === '' ? undefined : Number($(key).value),
      })
    )
  for (const key of ['color1', 'color2', 'color3', 'lightType', 'envPreset'])
    bind(key, 'change', () => edit({ [key]: $(key).value }))
  for (const key of ['animate', 'loop', 'grain'])
    bind(key, 'change', () => edit({ [key]: $(key).checked ? 'on' : 'off' }))
  bind('range', 'change', () =>
    edit({ range: $('range').checked ? 'enabled' : 'disabled' })
  )
  bind('wireframe', 'change', () => edit({ wireframe: $('wireframe').checked }))
  bind('active', 'change', () => {
    active = $('active').checked
    if (current) current.previousTimestamp = undefined
    invalidate()
  })
  bind('visible', 'change', () => {
    const bounds = mirror.getBoundingClientRect()
    view.setVisible(
      $('visible').checked && bounds.width > 0 && bounds.height > 0
    )
    if (!$('visible').checked) clearMirror()
    if (current) current.previousTimestamp = undefined
    invalidate()
  })
  bind('env-base', 'change', () => {
    envBasePath = $('env-base').value
    current?.environment?.update(settings, envBasePath)
    invalidate()
  })
  bind('fail-hdr', 'click', () => {
    envBasePath = '/__intentionally_missing_shadergradient_hdr__/'
    $('env-base').value = envBasePath
    edit({ lightType: 'env' })
  })
  bind('dpr', 'change', () => {
    if (current) resize(current)
  })
  bind('backend', 'change', restart)
  bind('restart', 'click', restart)
  bind('cancel-init', 'click', () => {
    allowed = false
    return retire()
  })
  bind('teardown', 'click', () => {
    allowed = false
    return retire()
  })
  bind('lose', 'click', lose)
  bind('request', 'click', requestFrame)
  bind('cancel-request', 'click', () => {
    pendingFrame?.release()
    pendingFrame = undefined
    status()
  })
  bind('reset-source', 'click', resetProducer)
  bind('snapshot', 'click', () => {
    $('snapshot-output').textContent = JSON.stringify(snapshot(), null, 2)
  })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (current) current.previousTimestamp = undefined
      invalidate()
    },
    { signal: events.signal }
  )
  media.addEventListener(
    'change',
    () => {
      if (current) current.previousTimestamp = undefined
      invalidate()
    },
    { signal: events.signal }
  )
  window.addEventListener(
    'pagehide',
    () => {
      void dispose().catch(recordError)
    },
    { once: true, signal: events.signal }
  )
  window.engineSmoke = {
    source,
    renderCanonicalHalftoneReference,
    runRendererQualification,
    runEnvironmentQualification,
    snapshot,
    edit,
    seek(value) {
      edit({ uTime: value })
      // Explicit seek is not an unchanged prop assignment: reset even when
      // uTime already equals the requested position but elapsed has advanced.
      elapsed = settings.uTime
      invalidate()
    },
    selectVariant(shader, type) {
      edit({ shader, type })
    },
    selectPreset(name) {
      if (!presets[name]) throw new Error('Unknown public preset')
      $('preset').value = name
      edit(presets[name].props)
    },
    requestFrame,
    cancelFrame() {
      pendingFrame?.release()
      pendingFrame = undefined
    },
    resetProducer,
    restart,
    lose,
    teardown() {
      allowed = false
      return retire()
    },
    dispose,
    setFog(enabled) {
      if (!current?.scene) throw new Error('Packed consumer scene is not ready')
      current.scene.fog = enabled ? new FogExp2(0x00ff00, 1) : null
      invalidate()
    },
    setBackdropVisible(visible) {
      if (!current?.backdrop)
        throw new Error('Packed consumer backdrop is not ready')
      current.backdrop.visible = visible
      invalidate()
    },
    get scene() {
      return current?.scene
    },
    get mesh() {
      return current?.mesh
    },
    get camera() {
      return current?.camera
    },
    get material() {
      return current?.material
    },
    get renderer() {
      return current?.renderer
    },
    get owner() {
      return current?.owner
    },
    get frameSize() {
      return current?.size
    },
  }
  void mount()
}

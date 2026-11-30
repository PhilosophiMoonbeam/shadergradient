// M8.3 extends the native harness's ONE preparation transaction. No import-time
// acquisition, workspace aliases, private entries, servers, or browser work.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { createRetirementFixtureFiles } from './native-retirement-fixtures.mjs'
import { qualifyNativeRetirement } from './native-retirement-qualify.mjs'
import { buildLegacyRuntimeFiles } from './legacy-smoke.mjs'
import { buildLegacySourceFiles } from './legacy-source-smoke.mjs'
import {
  qualifyLegacySourceInteractions,
  qualifyLegacySourceOwnership,
} from './legacy-source-qualify.mjs'
import { qualifyLegacyVueOwnership } from './legacy-vue-ownership-qualification.mjs'
import { qualifyLegacyReactVariants } from './legacy-variants-qualify.mjs'
import { qualifyLegacyReactHDR } from './legacy-react-hdr-qualification.mjs'
import { createCanvasAppFiles } from './canvas-smoke.mjs'
import { navigateAndCaptureBackendCapabilities } from '../browser/backend-capabilities.mjs'

export const frameworkPackageDirectories = {
  react: 'shadergradient',
  vue: 'shadergradient-vue',
}

// Pin only this owned standalone manifest; selected public packs replace older
// pins without dropping unrelated starter overrides.
export function pinPackedManifest(manifest, overrides) {
  manifest.overrides = { ...manifest.overrides, ...overrides }
  manifest.packageManager = 'bun@1.4.4'
  delete manifest.pnpm
  return manifest
}
export const frameworkConsumerCells = [
  { id: 'modern-react', kind: 'react', entry: 'webgpu', port: 3120 },
  {
    id: 'modern-react19',
    kind: 'react',
    entry: 'webgpu',
    reactVersion: '19.2.0',
    port: 3125,
    starterPort: 3132,
  },
  { id: 'modern-vue', kind: 'vue', entry: 'webgpu', port: 3121 },
  { id: 'legacy-react', kind: 'react', entry: 'root', port: 3122 },
  { id: 'legacy-vue', kind: 'vue', entry: 'root', port: 3123 },
  {
    id: 'legacy-react150',
    kind: 'react',
    entry: 'root',
    three: '0.150.0',
    port: 3124,
  },
  {
    id: 'legacy-vue-floor',
    kind: 'vue',
    entry: 'root',
    vueVersion: '3.5.22',
    tresVersion: '5.10.1',
    port: 3150,
  },
  {
    id: 'legacy-react-floor',
    kind: 'react',
    entry: 'root',
    reactVersion: '18.2.0',
    fiberVersion: '8.0.0',
    three: '0.150.0',
    port: 3151,
  },
  {
    id: 'modern-vue-floor',
    kind: 'vue',
    entry: 'webgpu',
    vueVersion: '3.5.22',
    tresVersion: '5.10.1',
    port: 3152,
    starterPort: 3160,
  },
  {
    id: 'modern-react19-floor',
    kind: 'react',
    entry: 'webgpu',
    reactVersion: '19.0.0',
    fiberVersion: '9.0.4',
    reactTypesVersion: '19.0.0',
    reactDOMTypesVersion: '19.0.0',
    port: 3153,
    starterPort: 3161,
  },
  {
    id: 'legacy-react19-floor',
    kind: 'react',
    entry: 'root',
    reactVersion: '19.0.0',
    fiberVersion: '9.0.4',
    reactTypesVersion: '19.0.0',
    reactDOMTypesVersion: '19.0.0',
    port: 3154,
  },
]
export const frameworkPins = (spec) => ({
  typescript: '6.0.3',
  vite: '8.2.1',
  three:
    spec.kind === 'react' && spec.entry === 'root'
      ? (spec.three ?? '0.169.0')
      : spec.entry === 'root'
        ? '0.180.0'
        : '0.186.1',
  '@types/three':
    spec.kind === 'react' && spec.entry === 'root'
      ? (spec.three ?? '0.169.0')
      : spec.entry === 'root'
        ? '0.180.0'
        : '0.186.0',
  ...(spec.kind === 'react'
    ? {
        react: spec.reactVersion ?? '18.3.1',
        'react-dom': spec.reactVersion ?? '18.3.1',
        'use-sync-external-store': '1.4.0',
        '@types/react':
          spec.reactTypesVersion ??
          (spec.reactVersion === '19.2.0' ? '19.2.14' : '18.2.73'),
        '@types/react-dom':
          spec.reactDOMTypesVersion ??
          (spec.reactVersion === '19.2.0' ? '19.2.3' : '18.2.23'),
        '@react-three/fiber':
          spec.fiberVersion ??
          (spec.reactVersion === '19.2.0' ? '9.8.2' : '8.18.0'),
      }
    : {
        vue: spec.vueVersion ?? '3.5.45',
        '@tresjs/core': spec.tresVersion ?? '5.10.1',
      }),
})

function frameworkRetirementMetadata(kind) {
  const sources = createRetirementFixtureFiles(kind)
  return {
    schemaVersion: 1,
    framework: kind,
    entries: Object.keys(sources)
      .filter((path) => path.endsWith('.html'))
      .sort(),
    files: Object.entries(sources)
      .map(([path, content]) => ({
        path: '.qualification/' + path,
        sha256: createHash('sha256').update(content).digest('hex'),
        bytes: Buffer.byteLength(content),
      }))
      .sort((a, b) => a.path.localeCompare(b.path)),
  }
}

// Canonical loading must call this even when retirement is missing. Source rows
// are relative to cell.root; emitted HTML rows belong to artifacts.production.
export async function assertFrameworkRetirement(cell, api, cancellation) {
  if (cell.entry === 'root') {
    assert.equal(
      cell.retirement,
      undefined,
      'Legacy roots cannot import retirement fixtures'
    )
    return
  }
  assert.equal(cell.entry, 'webgpu')
  assert.ok(['react', 'vue'].includes(cell.kind))
  const expected = frameworkRetirementMetadata(cell.kind)
  assert.deepEqual(
    cell.retirement,
    expected,
    `${cell.id}: missing/stale mandatory retirement manifest`
  )
  const sources = createRetirementFixtureFiles(cell.kind)
  const { readFile } = cancellation.fs
  assert.equal(cell.artifacts.inputs.root, cell.root)
  const production = cell.artifacts.production
  assert.equal(production.root, join(cell.root, '.qualification/client'))
  const config = JSON.parse(
    await readFile(join(cell.root, '.qualification/cell.json'), 'utf8')
  )
  assert.deepEqual(
    config.retirement,
    expected,
    `${cell.id}: copied driver retirement inputs changed`
  )
  for (const file of expected.files) {
    const bytes = await readFile(join(cell.root, file.path))
    assert.equal(
      bytes.toString('utf8'),
      sources[file.path.slice('.qualification/'.length)]
    )
    assert.equal(bytes.length, file.bytes)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256)
    assert.deepEqual(
      cell.artifacts.inputs.files.find((item) => item.path === file.path),
      { path: file.path, sha256: file.sha256 },
      `${cell.id}: retirement source missing from real evidence inventory`
    )
  }
  const emitted = cell.evidence.graph.graph.flatMap((part) => part.chunks)
  for (const entry of expected.entries) {
    const file = production.files.find((item) => item.path === entry)
    assert.ok(
      file,
      `${cell.id}: retirement HTML absent from production inventory: ${entry}`
    )
    const bytes = await readFile(join(production.root, entry))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256)
    assert.ok(
      emitted.some(
        (item) =>
          item.asset && item.fileName === entry && item.bytes === bytes.length
      ),
      `${cell.id}: retirement HTML absent from actual client build: ${entry}`
    )
  }
  assert.deepEqual(
    await api.inventory(production.root, undefined, cancellation),
    production.files,
    `${cell.id}: retirement production bytes changed`
  )
}

// Fail before installing consumers when selected providers have not landed.
// Existence alone is not acceptance: actual import/build/compiler probes follow.
export async function assertFrameworkArtifacts(packages, api, cancellation) {
  for (const kind of ['react', 'vue']) {
    const artifact = packages[kind]
    const manifest = await api.json(
      join(artifact.unpacked, 'package.json'),
      cancellation
    )
    for (const subpath of ['.', './webgpu']) {
      const entry = manifest.exports?.[subpath]
      assert.ok(
        entry,
        `${artifact.name}${
          subpath === '.' ? '' : '/webgpu'
        } is selected but absent from the fresh package exports. Land the M4/M5 public adapter/export provider; no root fallback or skipped modern cell is allowed.`
      )
      const targets = []
      const collect = (value, condition = '') => {
        if (typeof value === 'string') targets.push({ condition, path: value })
        else if (value && typeof value === 'object')
          for (const [key, nested] of Object.entries(value))
            collect(nested, key === 'types' ? 'types' : condition || key)
      }
      collect(entry)
      assert.ok(
        targets.some((target) => target.condition === 'types'),
        `${artifact.name}${subpath}: missing public declarations`
      )
      assert.ok(
        targets.some((target) => target.condition !== 'types'),
        `${artifact.name}${subpath}: missing public runtime condition`
      )
      for (const target of targets) {
        assert.ok(
          target.path.startsWith('./') &&
            !target.path.split('/').includes('..'),
          'Export target escapes packed package'
        )
        assert.ok(
          artifact.files.some((file) => file.path === target.path.slice(2)),
          `${artifact.name}${subpath}: missing packed export file ${target.path}`
        )
      }
    }
  }
}

// Request-local state used by real React/Vue applications. No fake renderer,
// publication, adapter stand-in, canvas replay, polling loop, or global registry.
export const frameworkModelSource = String.raw`
import { resolveGradientSettings } from '@shadergradient/core'
export function model(createGradientSource, label, search) {
  const source = createGradientSource({ label })
  const independent = createGradientSource({ label: label + '-independent' })
  const listeners = new Set()
  let version = 0
  const state = {
    label, backend: new URLSearchParams(search).get('backend') === 'webgl2' ? 'webgl2' : 'auto',
    mounted: true, producer: true, views: true, active: true, width: 256, height: 192, pixelDensity: 1,
    gradient: { animate: 'on', lightType: '3d', grain: 'off', uTime: 0 },
  }
  const stats = { hydrated: false, nativeCommitted: {}, cameraRest: {}, frames: 0, sequence: 0, width: 0, height: 0, finalFrames: 0, errors: [], rendererStates: [] }
  const contexts = new Map()
  const cameras = new Map()
  const stopFrames = source.subscribeFrames((frame) => {
    stats.frames++; stats.sequence = frame.sequence; stats.width = frame.width; stats.height = frame.height
  })
  const request = {
    state, source, independent, stats, contexts, cameras,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    version: () => version,
    cameraTarget() {
      const settings = resolveGradientSettings(state.gradient)
      return { cAzimuthAngle: settings.cAzimuthAngle, cPolarAngle: settings.cPolarAngle,
        cDistance: settings.zoomOut || settings.type === 'sphere' ? 14 : settings.cDistance,
        cameraZoom: settings.type === 'sphere' ? settings.zoomOut ? 5 : settings.cameraZoom : 1 }
    },
    cameraPose(camera) {
      if (!camera) return null
      const { x, y, z } = camera.position, radius = Math.sqrt(x * x + y * y + z * z)
      if (!(radius > 0)) return null
      return { cAzimuthAngle: Math.atan2(x, z) * 180 / Math.PI,
        cPolarAngle: Math.acos(Math.max(-1, Math.min(1, y / radius))) * 180 / Math.PI,
        cDistance: radius, cameraZoom: camera.zoom }
    },
    canvasCamera(update) { stats.cameraRest.canvas = update },
    sourceCamera(update) { stats.cameraRest.source = update },
    configure(patch) {
      if (patch.gradient) state.gradient = { ...state.gradient, ...patch.gradient }
      for (const key of ['backend', 'mounted', 'producer', 'views', 'active', 'width', 'height', 'pixelDensity']) if (key in patch) state[key] = patch[key]
      version++; for (const listener of listeners) listener()
    },
    onError(error) { stats.errors.push({ code: error.code, message: error.message }) },
    onRendererState(snapshot) { stats.rendererStates.push({ ...snapshot }) },
    snapshot() {
      return { ...stats, nativeCamera: Object.fromEntries([...cameras].map(([name, read]) => [name, read()])), errors: [...stats.errors], rendererStates: [...stats.rendererStates], source: { ...source.state }, demand: { ...source.demand }, independent: { ...independent.state }, contexts: [...contexts].map(([name, context]) => ({ name, rendererState: { ...context.rendererState }, backend: context.binding?.backend, ownership: context.rendererOwnership })) }
    },
    dispose() { stopFrames(); source.dispose(); independent.dispose(); listeners.clear(); cameras.clear() },
  }
  return request
}
`

export function createFrameworkAppSource(kind, name) {
  const specifier = `${name}/webgpu`
  if (kind === 'react')
    return `
import React, { useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import { useThree } from '@react-three/fiber'
import { ShaderGradientCanvas, ShaderGradient, ShaderGradientSource, ShaderGradientView, createGradientSource, useGradientCanvas, presets } from '${specifier}'
import { model } from './model.mjs'
const h = React.createElement
export function makeRequest(label, search) {
  const request = model(createGradientSource, label, search)
  request.presets = presets
  function Probe({ name, revision }) {
    const context = useGradientCanvas()
    const host = useThree()
    useLayoutEffect(() => {
      const readCamera = () => request.cameraPose(host.get().camera)
      request.cameras.set(name, readCamera)
      request.stats.nativeCommitted[name] = revision
      return () => { if (request.cameras.get(name) === readCamera) { request.cameras.delete(name); delete request.stats.nativeCommitted[name] } }
    }, [name, revision, host.get])
    useEffect(() => {
      if (host.gl !== context.renderer) throw new Error('Fiber and public Canvas lifecycle have different renderer identities')
      request.contexts.set(name, context)
      const stop = context.subscribeAfterRender(() => { request.stats.finalFrames++ })
      return () => { stop(); if (request.contexts.get(name) === context) request.contexts.delete(name) }
    }, [context, host.gl, name])
    return h('group', { name: 'packed-native-fiber-child' })
  }
  const canvasFallback = (state) => h('p', { 'data-canvas-fallback': state.status }, label + ':' + state.status)
  const sourceFallback = (state) => h('p', { 'data-source-fallback': state.status }, label + ':' + state.status)
  function App() {
    const revision = useSyncExternalStore(request.subscribe, request.version, request.version)
    useEffect(() => { request.stats.hydrated = true }, [])
    const s = request.state
    return h('main', { 'data-packed-request': label },
      h('h1', null, 'Packed React ' + label),
      s.mounted && h(React.Fragment, null,
        h(ShaderGradientCanvas, { style: { width: 320, height: 200 }, active: s.active, pixelDensity: s.pixelDensity, envBasePath: '/native-feature-hdr', lazyLoad: false, backend: s.backend, onError: request.onError, onRendererState: request.onRendererState, fallback: canvasFallback },
          h(ShaderGradient, { ...s.gradient, onCameraUpdate: request.canvasCamera, onError: request.onError }), h(Probe, { name: 'canvas', revision })),
        s.producer && h(ShaderGradientSource, { source: request.source, width: s.width, height: s.height, pixelDensity: s.pixelDensity, gradient: { ...s.gradient, onCameraUpdate: request.sourceCamera }, canvas: { backend: s.backend, envBasePath: '/native-feature-hdr', lazyLoad: false, onRendererState: request.onRendererState }, onError: request.onError, fallback: sourceFallback }, h(Probe, { name: 'source', revision })),
        s.views && h(React.Fragment, null,
          h(ShaderGradientView, { 'data-packed-view': 'wide', source: request.source, style: { width: 300, height: 100 }, onError: request.onError, fallback: sourceFallback }),
          h(ShaderGradientView, { 'data-packed-view': 'tall', source: request.source, style: { width: 100, height: 240 }, onError: request.onError, fallback: sourceFallback }),
          h(ShaderGradientView, { 'data-packed-view': 'independent', source: request.independent, style: { width: 80, height: 80 }, onError: request.onError, fallback: sourceFallback }))))
  }
  return { request, App }
}
`
  return `
import { createSSRApp, defineComponent, h, onMounted, onUnmounted, shallowRef, watchPostEffect } from 'vue'
import { useTresContext } from '@tresjs/core'
import { ShaderGradientCanvas, ShaderGradient, ShaderGradientSource, ShaderGradientView, createGradientSource, useGradientCanvas, presets } from '${specifier}'
import { model } from './model.mjs'
export function makeRequest(label, search) {
  const request = model(createGradientSource, label, search)
  request.presets = presets
  const Probe = defineComponent({ props: { name: { type: String, required: true }, revision: { type: Number, required: true } }, setup(props) {
    const context = useGradientCanvas()
    const host = useTresContext()
    if (!host.scene) throw new Error('Source/Canvas slot is not inside the actual Tres context')
    request.contexts.set(props.name, context)
    const readCamera = () => request.cameraPose(host.camera.activeCamera.value)
    request.cameras.set(props.name, readCamera)
    watchPostEffect(() => { request.stats.nativeCommitted[props.name] = props.revision })
    onUnmounted(() => { if (request.cameras.get(props.name) === readCamera) { request.cameras.delete(props.name); delete request.stats.nativeCommitted[props.name] } })
    const stop = context.subscribeAfterRender(() => { request.stats.finalFrames++ })
    onUnmounted(() => { stop(); if (request.contexts.get(props.name) === context) request.contexts.delete(props.name) })
    return () => null
  } })
  const canvasFallback = ({ state }) => h('p', { 'data-canvas-fallback': state.status }, label + ':' + state.status)
  const sourceFallback = ({ state }) => h('p', { 'data-source-fallback': state.status }, label + ':' + state.status)
  const App = defineComponent({ setup() {
    const version = shallowRef(0)
    const stop = request.subscribe(() => { version.value++ })
    onMounted(() => { request.stats.hydrated = true })
    onUnmounted(stop)
    return () => {
      // Native slots run in Tres's separate render effect and must read the ref.
      version.value
      const s = request.state
      return h('main', { 'data-packed-request': label }, [
        h('h1', 'Packed Vue ' + label),
        ...(s.mounted ? [
          h(ShaderGradientCanvas, { style: { width: '320px', height: '200px' }, active: s.active, pixelDensity: s.pixelDensity, envBasePath: '/native-feature-hdr', lazyLoad: false, backend: s.backend, onError: request.onError, onRendererState: request.onRendererState }, { fallback: canvasFallback, default: () => [h(ShaderGradient, { ...s.gradient, onCameraUpdate: request.canvasCamera, onError: request.onError }), h(Probe, { name: 'canvas', revision: version.value })] }),
          ...(s.producer ? [h(ShaderGradientSource, { source: request.source, width: s.width, height: s.height, pixelDensity: s.pixelDensity, gradient: { ...s.gradient, onCameraUpdate: request.sourceCamera }, canvas: { backend: s.backend, envBasePath: '/native-feature-hdr', lazyLoad: false, onRendererState: request.onRendererState }, onError: request.onError }, { fallback: sourceFallback, default: () => h(Probe, { name: 'source', revision: version.value }) })] : []),
          ...(s.views ? [
            h(ShaderGradientView, { 'data-packed-view': 'wide', source: request.source, style: { width: '300px', height: '100px' }, onError: request.onError }, { fallback: sourceFallback }),
            h(ShaderGradientView, { 'data-packed-view': 'tall', source: request.source, style: { width: '100px', height: '240px' }, onError: request.onError }, { fallback: sourceFallback }),
            h(ShaderGradientView, { 'data-packed-view': 'independent', source: request.independent, style: { width: '80px', height: '80px' }, onError: request.onError }, { fallback: sourceFallback }),
          ] : []),
        ] : []),
      ])
    }
  } })
  return { request, app: createSSRApp(App) }
}
`
}

function serverEntry(kind) {
  return kind === 'react'
    ? `import React from 'react'; import { renderToString } from 'react-dom/server'; import { makeRequest } from './app.mjs';
export async function render(label, search = '') { const { request, App } = makeRequest(label, search); try { return { html: renderToString(React.createElement(React.StrictMode, null, React.createElement(App))), snapshot: request.snapshot() } } finally { request.dispose() } }
`
    : `import { renderToString } from 'vue/server-renderer'; import { makeRequest } from './app.mjs';
export async function render(label, search = '') { const { request, app } = makeRequest(label, search); try { return { html: await renderToString(app), snapshot: request.snapshot() } } finally { request.dispose() } }
`
}
function clientEntry(kind) {
  const setup = `const container = document.querySelector('#app'); const label = container.dataset.request; const search = location.search;`
  return kind === 'react'
    ? `import React from 'react'; import { hydrateRoot } from 'react-dom/client'; import { makeRequest } from './app.mjs';
${setup}
const { request, App } = makeRequest(label, search); const root = hydrateRoot(container, React.createElement(React.StrictMode, null, React.createElement(App)), { onRecoverableError(error) { request.stats.errors.push({ code: 'hydration', message: error.message }) } });
window.packedGradientFixture = Object.assign(request, { unmount() { root.unmount() }, disposeHandle() { request.source.dispose() } });
`
    : `import { makeRequest } from './app.mjs';
${setup}
const { request, app } = makeRequest(label, search); app.config.warnHandler = (message) => { request.stats.errors.push({ code: 'vue-warning', message }) }; app.mount(container);
window.packedGradientFixture = Object.assign(request, { unmount() { app.unmount() }, disposeHandle() { request.source.dispose() } });
`
}

// A real production SSR server: every request creates and renders a fresh app.
// Static files and SSR errors stay observable; no development/source server.
const productionServer = String.raw`
import { createServer } from 'node:http'
import { readFile, realpath } from 'node:fs/promises'
import { resolve, relative, extname, isAbsolute } from 'node:path'
import { render } from './ssr/entry.mjs'
const root = resolve('.qualification/client')
const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const within = (path) => { const rel = relative(root, path); return rel === '' || (rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)) }
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.hdr': 'application/octet-stream', '.json': 'application/json', '.svg': 'image/svg+xml' }
const template = await readFile(resolve(root, 'index.html'), 'utf8')
createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost')
    if (url.pathname === '/') {
      const label = url.searchParams.get('request') || 'packed-request'
      const result = await render(label, url.search)
      response.setHeader('content-type', 'text/html; charset=utf-8')
      response.end(template.replace('data-request=""', 'data-request="' + escape(label) + '"').replace('<!--ssr-outlet-->', result.html))
    } else {
      const path = await realpath(resolve(root, '.' + decodeURIComponent(url.pathname)))
      if (!within(path)) { response.statusCode = 403; response.end('Forbidden'); return }
      response.setHeader('content-type', mime[extname(path)] || 'application/octet-stream')
      response.end(await readFile(path))
    }
  } catch (error) { response.statusCode = error.code === 'ENOENT' ? 404 : 500; response.end(error.stack); console.error(error) }
}).listen(Number(process.env.PORT), '127.0.0.1', () => console.log('packed-consumer-ready:' + process.env.PORT))
`

// This driver is copied to each installed consumer and resolves all tools and
// public exports there. Bubblewrap is supplied by the canonical native owner.
export const frameworkQualificationDriver = String.raw`
import assert from 'node:assert/strict'
import { readFile, writeFile, realpath, unlink } from 'node:fs/promises'
import { dirname, join, resolve, relative, isAbsolute } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { builtinModules } from 'node:module'
import { build } from 'vite'
import ts from 'typescript'
const [mode, reportPath] = process.argv.slice(2)
const root = process.cwd()
const config = JSON.parse(await readFile('.qualification/cell.json', 'utf8'))
const modern = config.entry === 'webgpu'
const packageName = '@shadergradient/' + config.kind
const specifier = packageName + (modern ? '/webgpu' : '')
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const within = (base, path) => { const rel = relative(base, path); return rel === '' || (rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)) }
const foreign = config.kind === 'vue' ? /^(?:react(?:-dom|-reconciler)?|@react-three\/|@shadergradient\/(?:react|svelte)$)/ : /^(?:vue$|@vue\/|@tresjs\/|@shadergradient\/(?:vue|svelte)$)/
const packages = new Map(), owners = new Map()
let legacyRootEntry
async function owner(file) {
  file = await realpath(file)
  assert.ok(within(root, file), 'Module escapes independent consumer: ' + file)
  let directory = dirname(file)
  for (;;) {
    if (owners.has(directory)) return owners.get(directory)
    try {
      const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
      if (manifest.name) { const result = { root: directory, name: manifest.name, version: manifest.version, manifest }; owners.set(directory, result); return result }
    } catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error }
    const next = dirname(directory); assert.notEqual(next, directory, 'Missing package identity for ' + file); directory = next
  }
}
async function info(name, directory = root) {
  const resolver = join(directory, '.shadergradient-resolve-' + process.pid + '.mjs')
  await writeFile(resolver, "export default (name) => { try { return import.meta.resolve(name + '/package.json') } catch (error) { if (!['ERR_PACKAGE_PATH_NOT_EXPORTED', 'MODULE_NOT_FOUND', 'ERR_MODULE_NOT_FOUND'].includes(error.code)) throw error; return import.meta.resolve(name) } }\n", { flag: 'wx' })
  let entry
  try { entry = (await import(pathToFileURL(resolver).href + '?' + encodeURIComponent(name))).default(name) }
  finally { await unlink(resolver) }
  const item = await owner(fileURLToPath(entry))
  assert.equal(item.name, name)
  return { ...item, entry }
}
async function context() {
  const names = [packageName, '@shadergradient/core', 'three', 'typescript', 'vite', ...(config.kind === 'react' ? ['react', 'react-dom', '@react-three/fiber'] : ['vue', '@tresjs/core']), ...(modern ? ['@shadergradient/three'] : [])]
  for (const name of names) packages.set(name, await info(name))
  for (const [name, pin] of Object.entries(config.pins)) {
    const item = packages.get(name) || await info(name)
    assert.equal(item.version, pin, 'Wrong actual installed peer/tool ' + name)
  }
  const graph = [], seen = new Set()
  async function visit(item) {
    if (seen.has(item.root)) return
    seen.add(item.root)
    assert.ok(!foreign.test(item.name), 'Foreign framework runtime in consumer graph: ' + item.name)
    const dependencies = {}
    for (const name of Object.keys(item.manifest.dependencies || {})) {
      const target = await info(name, item.root)
      dependencies[name] = target.root
      if (packages.has(name)) assert.equal(target.root, packages.get(name).root, 'Duplicate runtime identity for ' + name + ' from ' + item.name)
      await visit(target)
    }
    graph.push({ name: item.name, version: item.version, root: item.root, dependencies })
  }
  for (const name of [...(modern ? [packageName, '@shadergradient/three'] : []), ...(config.kind === 'react' ? ['@react-three/fiber'] : ['@tresjs/core'])]) await visit(packages.get(name))
  // Include peer resolution, not only dependencies declared by the adapter.
  for (const name of [packageName, ...(modern ? ['@shadergradient/three'] : [])]) {
    const item = packages.get(name)
    for (const dependency of ['three', '@shadergradient/core', ...(name === packageName ? [config.kind === 'react' ? 'react' : 'vue', config.kind === 'react' ? '@react-three/fiber' : '@tresjs/core'] : [])]) {
      const target = await info(dependency, item.root)
      assert.equal(target.root, packages.get(dependency).root, name + ' resolves another ' + dependency)
    }
  }
  if (modern) legacyRootEntry = await realpath(fileURLToPath(import.meta.resolve(packageName)))
  return { packages: Object.fromEntries(packages), graph }
}
const graph = []
function graphPlugin() {
  const publicEntries = []
  return { name: 'installed-public-package-boundaries', enforce: 'pre',
    async resolveId(source, importer) {
      if (modern && source === packageName) throw new Error('Modern public graph imports preserved legacy root: ' + source)
      if (source !== specifier) return
      const resolved = await this.resolve(source, importer, { skipSelf: true })
      assert.ok(resolved && !resolved.external && isAbsolute(resolved.id), 'Selected public export did not resolve to installed bytes: ' + source)
      const identity = await owner(resolved.id.split('?')[0])
      assert.equal(identity.root, packages.get(packageName).root, 'Selected public export was replaced by a workspace/source alias')
      publicEntries.push({ specifier: source, id: resolved.id, package: { name: identity.name, version: identity.version, root: identity.root } })
      return resolved
    },
    async writeBundle(_options, bundle) {
    const modules = []
    for (const id of this.getModuleIds()) {
      const item = this.getModuleInfo(id)
      const file = id.split('?')[0]
      let identity
      if (isAbsolute(file)) {
        identity = await owner(file)
        assert.ok(!foreign.test(identity.name), 'Foreign framework bundled: ' + identity.name)
        if (!modern) assert.notEqual(identity.name, '@shadergradient/three', 'Legacy public root imports modern engine')
        if (modern) assert.notEqual(await realpath(file), legacyRootEntry, 'Modern entry imports the preserved legacy root barrel')
      }
      assert.ok(!item.isExternal || builtinModules.includes(id) || builtinModules.includes(id.replace(/^node:/, '')), 'Unresolved/external dependency hides installed graph: ' + id)
      modules.push({ id, package: identity && { name: identity.name, version: identity.version, root: identity.root }, importedIds: item.importedIds, dynamicallyImportedIds: item.dynamicallyImportedIds })
    }
    const chunks = Object.values(bundle).map((item) => item.type === 'chunk' ? { fileName: item.fileName, bytes: Buffer.byteLength(item.code), modules: Object.entries(item.modules).map(([id, detail]) => ({ id, renderedLength: detail.renderedLength, renderedExports: detail.renderedExports, removedExports: detail.removedExports })) } : { fileName: item.fileName, bytes: Buffer.byteLength(item.source), asset: true })
    graph.push({ modules, chunks, publicEntries })
  } }
}
async function compile(source, id, negative = false, contextSource = '') {
  const path = resolve('.qualification/type-' + id + '.ts')
  // The compiler rejects an unused expectation if this invalid consumer is
  // accidentally accepted. Do not pin version-dependent diagnostic codes.
  await writeFile(path, contextSource + (negative ? '// @ts-expect-error Invalid public consumer contract\n' : '') + source)
  const program = ts.createProgram([path], { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, strict: true, noEmit: true, skipLibCheck: false, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: [], esModuleInterop: true })
  const diagnostics = ts.getPreEmitDiagnostics(program)
  const own = diagnostics.filter((item) => item.file?.fileName === path)
  const dependencyErrors = diagnostics.filter((item) => item.file?.fileName !== path)
  assert.equal(dependencyErrors.length, 0, ts.formatDiagnosticsWithColorAndContext(dependencyErrors, { getCurrentDirectory: () => root, getNewLine: () => '\n', getCanonicalFileName: (name) => name }))
  const files = []
  for (const file of program.getSourceFiles()) {
    const actual = await realpath(file.fileName)
    assert.ok(within(root, actual), 'Type resolution escapes consumer: ' + actual)
    const identity = await owner(actual)
    assert.ok(!foreign.test(identity.name), 'Foreign framework in public declarations: ' + identity.name)
    if (!modern) assert.notEqual(identity.name, '@shadergradient/three', 'Legacy root declaration imports modern engine')
    files.push({ path: actual, sha256: hash(await readFile(actual)), package: identity.name })
  }
  assert.equal(own.length, 0, id + ': ' + ts.formatDiagnosticsWithColorAndContext(own, { getCurrentDirectory: () => root, getNewLine: () => '\n', getCanonicalFileName: (name) => name }))
  return { id, passed: true, negative, diagnostics: own.map((item) => ({ code: item.code, message: ts.flattenDiagnosticMessageText(item.messageText, '\n') })), files }
}
async function types() {
  const cases = []
  if (modern) {
    const publicTypes = ['ShaderName', 'GradientType', 'PresetName', 'EnvironmentPreset', 'Toggle', 'MeshSettings', 'TimeSettings', 'CameraSettings', 'LightingSettings', 'EffectsSettings', 'QuerySettings', 'ResolvedExternalSettings', 'ResolvedGradientSettings', 'GradientSettingsInput', 'ExternalSettingsInput', 'CameraUpdate', 'GradientError', 'GradientCallbacks', 'ManagedGradientProps', 'ExternalGradientProps', 'CanvasFallbackState', 'WrapperAttributes', 'CanvasOptions', 'SourceOptions', 'ViewOptions', 'SourceState', 'SourceDemand', 'ProducerToken', 'CompletedFrame', 'FrameLease', 'SourceViewLease', 'SourceProducer', 'GradientSourceOptions', 'BackendPreference', 'RendererBackend', ...(config.kind === 'vue' ? ['ShaderGradientCanvasSlots', 'ShaderGradientSourceSlots', 'ShaderGradientViewSlots', 'ShaderGradientCanvasEvents', 'ShaderGradientEvents', 'ShaderGradientSourceEvents', 'ShaderGradientViewEvents'] : [])]
    const prefix = "import { ShaderGradientCanvas, ShaderGradient, ShaderGradientSource, ShaderGradientView, createGradientSource, useGradientCanvas, presets, presetsArray } from '" + specifier + "';\nimport type { ShaderGradientProps, ShaderGradientCanvasProps, ShaderGradientSourceProps, ShaderGradientViewProps, CanvasLifecycleContext, GradientSourceHandle, RendererState, " + publicTypes.join(', ') + " } from '" + specifier + "';\n"
    cases.push(await compile(prefix + 'const source: GradientSourceHandle = createGradientSource(); const canvas: ShaderGradientCanvasProps = { backend: "auto", onRendererState(state: RendererState) { void state.generation } }; const producer: ShaderGradientSourceProps = { source, gradient: { shader: "glass", type: "sphere" } }; const view: ShaderGradientViewProps = { source }; const external: ShaderGradientProps = { mode: "external", color1: "#123", uTime: -2 }; const hook: () => CanvasLifecycleContext = useGradientCanvas; void [canvas,producer,view,external,hook,ShaderGradientCanvas,ShaderGradient,ShaderGradientSource,ShaderGradientView,presets,presetsArray];', 'public-positive'))
    cases.push(await compile(prefix + "const adapter: GradientSourceHandle = createGradientSource(); const shared: import('@shadergradient/core').GradientSourceHandle<HTMLCanvasElement> = adapter; const roundtrip: GradientSourceHandle = shared; void roundtrip;", 'shared-source-protocol'))
    cases.push(await compile(prefix + 'let elapsed: number | undefined; const changed = (value: number) => { elapsed = value }; const managed: ManagedGradientProps = { onElapsedTimeUpdate: changed }; const external: ExternalGradientProps = { mode: "external", onElapsedTimeUpdate: changed }; const producer: SourceOptions = { source: createGradientSource(), gradient: { onElapsedTimeUpdate: changed } }; void [elapsed,managed,external,producer];', 'raw-elapsed-public-positive'))
    if (config.kind === 'vue') {
      const componentPrefix = prefix + "type ActualComponentProps = InstanceType<typeof ShaderGradient>['$props'];\n"
      cases.push(await compile(componentPrefix + 'const external: ActualComponentProps = { mode: "external", color1: "#123", animate: "off", onElapsedTimeUpdate(_value: number) {} }; const managed: ActualComponentProps = { mode: "managed", cDistance: 2, onCameraUpdate(_value: CameraUpdate) {}, onElapsedTimeUpdate(_value: number) {} }; const defaultManaged: ActualComponentProps = { cDistance: 2 }; void [external,managed,defaultManaged];', 'vue-component-public-positive'))
      cases.push(await compile('const value: ActualComponentProps = { mode: "external", cDistance: 2 }; void value;', 'vue-component-external-camera', true, componentPrefix))
      cases.push(await compile('const value: ActualComponentProps = { mode: "external", onCameraUpdate(_value: CameraUpdate) {} }; void value;', 'vue-component-external-camera-listener', true, componentPrefix))
      cases.push(await compile('const value: ActualComponentProps = { onElapsedTimeUpdate(_value: string) {} }; void value;', 'vue-component-elapsed-value', true, componentPrefix))
    }
    const negatives = {
      backend: 'const value: ShaderGradientCanvasProps = { backend: "webgpu" };',
      'external-camera': 'const value: ShaderGradientProps = { mode: "external", cDistance: 2 };',
      'external-lighting': 'const value: ShaderGradientProps = { mode: "external", lightType: "env" };',
      'external-effects': 'const value: ShaderGradientProps = { mode: "external", grain: "on" };',
      'external-camera-listener': 'const value: ShaderGradientProps = { mode: "external", onCameraUpdate: () => {} };',
      'elapsed-value': 'const value: ShaderGradientProps = { onElapsedTimeUpdate: (_value: string) => {} };',
      'canvas-elapsed': 'const value: ShaderGradientCanvasProps = { onElapsedTimeUpdate: (_value: number) => {} };',
      'source-elapsed': 'const value: ShaderGradientSourceProps = { source: createGradientSource(), onElapsedTimeUpdate: (_value: number) => {} };',
      'view-elapsed': 'const value: ShaderGradientViewProps = { source: createGradientSource(), onElapsedTimeUpdate: (_value: number) => {} };',
      'source-id': 'const value: ShaderGradientSourceProps = { sourceId: "global" };',
      'view-id': 'const value: ShaderGradientViewProps = { sourceId: "global" };',
      'missing-handle': 'const value: ShaderGradientViewProps = {};',
      'source-active': 'const value: ShaderGradientSourceProps = { source: createGradientSource(), canvas: { active: true } };',
      'source-density': 'const value: ShaderGradientSourceProps = { source: createGradientSource(), canvas: { pixelDensity: 2 } };',
    }
    for (const [id, source] of Object.entries(negatives)) cases.push(await compile(source, id, true, prefix))
  } else cases.push(await compile("import { ShaderGradientCanvas, ShaderGradient } from '" + specifier + "'; void [ShaderGradientCanvas, ShaderGradient];", 'legacy-public-positive'))
  cases.push(await compile("import { __unavailable_shadergradient_public_export__ } from '" + specifier + "'; void __unavailable_shadergradient_public_export__;", 'unavailable-public-export', true))
  cases.push(await compile("import * as privateModule from '" + packageName + "/src/index'; void privateModule;", 'private-subpath', true))
  return { passed: true, cases, artifactIDs: config.artifactIDs, compiler: ts.version }
}
async function probeBuild(source) {
  await writeFile('.qualification/probe.mjs', source)
  try {
    await build({ configFile: false, publicDir: false, build: { lib: { entry: '.qualification/probe.mjs', formats: ['es'] }, outDir: '.qualification/probe-build', emptyOutDir: true } })
    return { rejected: false }
  } catch (error) {
    return { rejected: true, code: error.code, pluginCode: error.pluginCode, id: error.id, plugin: error.plugin, loc: error.loc, message: error.message, stack: error.stack }
  }
}
async function negativeBuild(source) {
  const publicSource = "import * as publicModule from '" + specifier + "'; console.log(publicModule);"
  const baseline = await probeBuild(publicSource)
  assert.equal(baseline.rejected, false, 'Intact public export failed its control build')
  const failure = await probeBuild(source)
  assert.equal(failure.rejected, true, 'Unavailable public export/private subpath unexpectedly bundled')
  const restored = await probeBuild(publicSource)
  assert.equal(restored.rejected, false, 'Public export failed after the negative boundary probe')
  return { ...failure, controls: { baseline, restored } }
}
async function unusedShaderAssets() {
  const { shaders } = await import('@shadergradient/core')
  const assets = new Set()
  for (const variants of Object.values(shaders))
    for (const stages of Object.values(variants))
      for (const stage of ['vertex', 'fragment']) {
        assert.equal(typeof stages[stage], 'string')
        assets.add(hash(stages[stage]))
      }
  assert.equal(Object.keys(shaders).length, 4)
  const chunks = [], retained = new Set()
  for (const chunk of graph.flatMap((part) => part.chunks).filter((item) => !item.asset)) {
    const path = resolve('.qualification/minimal', chunk.fileName)
    const code = await readFile(path, 'utf8')
    const parsed = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
    assert.equal(parsed.parseDiagnostics.length, 0)
    const values = new WeakMap()
    function stringValue(node) {
      if (values.has(node)) return values.get(node)
      let value
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) value = node.text
      else if (ts.isParenthesizedExpression(node)) value = stringValue(node.expression)
      else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        const a = stringValue(node.left), b = stringValue(node.right)
        if (a !== undefined && b !== undefined) value = a + b
      } else if (ts.isTemplateExpression(node) && !ts.isTaggedTemplateExpression(node.parent)) {
        value = node.head.text
        for (const span of node.templateSpans) {
          const part = stringValue(span.expression)
          if (part === undefined) { value = undefined; break }
          value += part + span.literal.text
        }
      }
      if (ts.isNoSubstitutionTemplateLiteral(node) && ts.isTaggedTemplateExpression(node.parent)) value = undefined
      values.set(node, value)
      return value
    }
    function visit(node) {
      const value = stringValue(node)
      if (value !== undefined && assets.has(hash(value))) retained.add(hash(value))
      ts.forEachChild(node, visit)
    }
    visit(parsed)
    chunks.push({ path, sha256: hash(code), bytes: Buffer.byteLength(code) })
  }
  return { method: 'typescript-decoded-emitted-string-sha256', chunks, publicAssetHashes: [...assets], retainedAssetHashes: [...retained], passed: retained.size === 0 }
}
let report
if (mode === 'context') report = await context()
else if (mode === 'types') report = await types()
else if (mode === 'probe') report = await probeBuild(await readFile('.qualification/probe.mjs', 'utf8'))
else if (mode === 'exports') {
  assert.equal(typeof window, 'undefined'); assert.equal(typeof document, 'undefined')
  globalThis.fetch = (input) => { throw new Error('Raw public SSR import attempted network access: ' + input) }
  const item = await import(specifier)
  for (const name of ['ShaderGradientCanvas', 'ShaderGradient', ...(modern ? ['ShaderGradientSource', 'ShaderGradientView', 'createGradientSource', 'useGradientCanvas', 'presets', 'presetsArray'] : [])]) assert.notEqual(item[name], undefined, 'Missing actual public runtime export ' + name)
  if (modern) {
    const a = item.createGradientSource(), b = item.createGradientSource()
    try { assert.notEqual(a, b); assert.equal(a.state.status, 'absent'); a.dispose(); assert.equal(b.state.status, 'absent') } finally { a.dispose(); b.dispose() }
  }
  report = { exports: Object.keys(item).sort(), negative: [await negativeBuild("import { __unavailable_shadergradient_public_export__ } from '" + specifier + "'; console.log(__unavailable_shadergradient_public_export__)"), await negativeBuild("import '" + packageName + "/src/index';")] }
} else if (mode === 'starter') {
  await context()
  await build({ plugins: [graphPlugin()], mode: 'production' })
  if (modern) {
    assert.ok(graph.some((part) => part.publicEntries.some((item) => item.specifier === specifier)), 'M6.6 starter did not consume selected ' + specifier + '. Migrate the actual starter to the public modern entry; do not replace it with a harness-only fallback.')
  }
  report = { graph }
} else if (mode === 'legacy-client' || mode === 'legacy-client-strict' || mode === 'legacy-ssr') {
  const strict = mode === 'legacy-client-strict'
  if (strict) {
    assert.equal(modern, false, 'Strict replay is a separate legacy consumer build')
    assert.equal(config.kind, 'react', 'Strict replay uses the native React consumer')
    process.env.NODE_ENV = 'development'
    process.env.SHADERGRADIENT_LEGACY_STRICT = '1'
  }
  await context()
  await build({
    plugins: [graphPlugin()],
    ssr: { noExternal: true },
    build: {
      emptyOutDir: true,
      minify: false,
      outDir: strict ? 'dist/client/strict' : mode === 'legacy-client' ? 'dist/client' : 'dist/server',
      ...(mode === 'legacy-ssr'
        ? { ssr: 'entry-server.js', rollupOptions: { output: { entryFileNames: 'entry-server.js' } } }
        : config.kind === 'vue'
        ? { rollupOptions: { input: { index: resolve('index.html'), ownership: resolve('ownership/index.html') } } }
        : {}),
    },
  })
  report = { graph, ...(strict ? { mode: 'development', entry: '/strict/index.html', nativeStrictReplay: true } : {}) }
} else if (mode === 'legacy-ssr-proof') {
  assert.equal(modern, false, 'The inert canvas markup allowance is legacy-only')
  const fetchAttempts = [], checkpoints = []
  const originalFetch = globalThis.fetch
  let phase = 'import', firstFetchError
  globalThis.fetch = (input) => {
    const url = String(input)
    const error = new Error('Legacy SSR attempted network access: ' + url)
    fetchAttempts.push({ phase, url })
    if (fetchAttempts.length === 1) firstFetchError = error
    throw error
  }
  function checkpoint(stage) {
    const browserGlobals = {
      window: typeof window, document: typeof document,
      HTMLCanvasElement: typeof HTMLCanvasElement, OffscreenCanvas: typeof OffscreenCanvas,
      CanvasRenderingContext2D: typeof CanvasRenderingContext2D,
      WebGLRenderingContext: typeof WebGLRenderingContext, WebGL2RenderingContext: typeof WebGL2RenderingContext,
      requestAnimationFrame: typeof requestAnimationFrame, Worker: typeof Worker,
      navigatorGPU: typeof globalThis.navigator?.gpu,
    }
    checkpoints.push({ stage, browserGlobals, fetchAttemptCount: fetchAttempts.length })
    for (const [name, value] of Object.entries(browserGlobals)) assert.equal(value, 'undefined', 'Legacy Node SSR has a browser rendering capability: ' + name)
    // A swallowed fetch rejection is still a failure; rethrow the first actual
    // trap Error, not an assertion which would obscure the original attempt.
    if (fetchAttempts.length) throw firstFetchError
  }
  function checkRender(item) {
    assert.deepEqual(item.observation.errors, [], 'Legacy SSR reported an actual framework error')
    assert.ok(item.roots.length > 0, 'Legacy SSR did not render an application')
    for (const root of item.roots) assert.ok(typeof root.html === 'string' && root.html.length > 0, 'Legacy SSR returned no HTML')
    if (config.kind === 'react') {
      assert.deepEqual(item.observation.clientWork, [], 'Legacy SSR entered the native Fiber child renderer')
    } else {
      assert.deepEqual(item.observation.afterRender, item.observation.before, 'Vue SSR mutated request-owned public source state')
      for (const app of item.observation.afterRender) {
        assert.equal(app.mounted, false)
        assert.ok(app.handles.length > 0, 'Vue SSR did not exercise public source handles')
        for (const handle of app.handles) {
          assert.equal(handle.state.status, 'absent')
          assert.deepEqual(handle.demand, { visibleViews: 0, pendingFrames: 0 })
        }
      }
      for (const [index, root] of item.roots.entries()) assert.ok(root.html.includes('data-request="' + item.options[index].label + '"'), 'Vue SSR lost its request-local application')
    }
  }
  try {
    checkpoint('before-import')
    // Both legacy families must execute the actual production SSR bundle.
    // Importing Vue's source-only ssr.mjs would not prove this compiled graph.
    const { renderRequest, renderIsolation } = await import(pathToFileURL(resolve('dist/server/entry-server.js')).href)
    checkpoint('after-import')
    phase = 'render'
    const requests = await Promise.all((config.kind === 'vue'
      ? ['?request=first&views=1', '?request=second&views=1&order=view-first']
      : ['', '?host=foreign']).map(renderRequest))
    checkpoint('after-render')
    for (const item of requests) checkRender(item)
    if (config.kind === 'vue') {
      for (const [index, item] of requests.entries()) for (const root of item.roots) assert.ok(!root.html.includes('data-request="' + (index === 0 ? 'second' : 'first') + '-'), 'Vue SSR request HTML crossed a boundary')
    }
    phase = 'isolation'
    const isolation = await renderIsolation()
    checkpoint('after-isolation')
    if (config.kind === 'react') {
      assert.equal(isolation.requestStateIsolated, true)
      checkRender(isolation.left); checkRender(isolation.right)
    } else {
      assert.deepEqual(isolation.errors, [])
      assert.equal(isolation.samePublicHandle, false)
      assert.deepEqual(isolation.rightAfterPeerDispose, isolation.rightBeforePeerDispose, 'Disposing one Vue SSR request affected its peer')
      for (const app of isolation.leftAfterDispose) for (const handle of app.handles) assert.equal(handle.state.status, 'disposed')
    }
    // Canvas tag counts describe inert HTML only. The DOM/OffscreenCanvas,
    // native-child/public-source and network observations above prove safety;
    // neither the presence nor absence of a tag is a GPU observation.
    const roots = [...requests.flatMap(item => item.roots), ...(config.kind === 'react' ? [...isolation.left.roots, ...isolation.right.roots] : [...isolation.leftHTML, ...isolation.rightHTML])]
    report = { passed: true, contract: 'legacy-dom-free-ssr-with-inert-canvas-markup', entry: 'dist/server/entry-server.js', checkpoints, fetchAttemptCount: fetchAttempts.length, fetchAttempts, htmlObservations: roots.map(root => ({ id: root.id, canvasMarkupCount: (root.html.match(/<canvas[\s>]/gi) || []).length })), requests, isolation }
  } catch (cause) {
    console.error('Legacy SSR proof observations: ' + JSON.stringify({ phase, checkpoints, fetchAttemptCount: fetchAttempts.length, fetchAttempts }))
    if (fetchAttempts.length) throw firstFetchError
    throw cause
  } finally {
    globalThis.fetch = originalFetch
  }
} else if (mode === 'production' || mode === 'ssr' || mode === 'minimal' || mode === 'legacy') {
  await context()
  const options = { configFile: false, publicDir: false, plugins: [graphPlugin()], build: { emptyOutDir: true, minify: false } }
  if (mode === 'production') {
    assert.ok(modern, 'Retirement pages belong only to modern production consumers')
    assert.equal(config.retirement.schemaVersion, 1)
    assert.equal(config.retirement.framework, config.kind)
    assert.deepEqual(config.retirement.entries, ['retirement.html', config.kind === 'react' ? 'retirement-react-commit.html' : 'retirement-vue-listeners.html'].sort())
    options.root = resolve('.qualification')
    Object.assign(options.build, { outDir: resolve('.qualification/client'), rolldownOptions: { input: ['index.html', ...config.retirement.entries].map((entry) => resolve('.qualification', entry)) } })
  }
  else if (mode === 'ssr') { options.ssr = { noExternal: true }; Object.assign(options.build, { ssr: '.qualification/ssr-entry.mjs', outDir: '.qualification/ssr', rollupOptions: { output: { entryFileNames: 'entry.mjs' } } }) }
  else Object.assign(options.build, { lib: { entry: mode === 'minimal' ? '.qualification/minimal.mjs' : '.qualification/legacy.mjs', formats: ['es'], fileName: () => 'entry.mjs' }, outDir: '.qualification/' + mode })
  await build(options)
  const rendered = graph.flatMap((part) => part.chunks).flatMap((chunk) => chunk.modules || []).filter((item) => item.renderedLength > 0)
  if (mode === 'minimal') {
    const three = packages.get('three')
    for (const item of rendered) {
      const file = item.id.split('?')[0]
      if (isAbsolute(file)) assert.ok(!within(three.root, await realpath(file)), 'Actual Three runtime survived minimal handle/preset import: ' + item.id)
    }
    const item = await import(pathToFileURL(resolve('.qualification/minimal/entry.mjs')).href)
    assert.equal(Object.keys(item.presets).length, 10); assert.equal(item.presetsArray.length, 10)
    const source = item.createGradientSource(); try { assert.equal(source.state.status, 'absent') } finally { source.dispose() }
    const shaderAssets = await unusedShaderAssets()
    report = { graph, executed: true, excludedActualThree: true, shaderAssets }
  } else if (mode === 'legacy') {
    const item = await import(pathToFileURL(resolve('.qualification/legacy/entry.mjs')).href)
    assert.ok(item.publicExports.includes('ShaderGradientCanvas')); assert.ok(item.publicExports.includes('ShaderGradient'))
    report = { graph, executed: true }
  } else report = { graph }
} else if (mode === 'ssr-proof') {
  const attempts = []
  globalThis.fetch = (input) => { attempts.push(String(input)); throw new Error('SSR attempted network access: ' + input) }
  assert.equal(typeof window, 'undefined'); assert.equal(typeof document, 'undefined')
  const { render } = await import(pathToFileURL(resolve('.qualification/ssr/entry.mjs')).href)
  const results = await Promise.all([render('request-A'), render('request-B'), render('request-C', '?backend=webgl2')])
  for (const [index, item] of results.entries()) {
    const label = ['request-A', 'request-B', 'request-C'][index]
    assert.ok(item.html.includes('data-packed-request="' + label + '"'))
    assert.match(item.html, /data-canvas-fallback="deferred"/)
    assert.match(item.html, /data-source-fallback="absent"/)
    assert.ok(!/<canvas[\s>]/i.test(item.html), 'SSR constructed a client canvas')
    assert.equal(item.snapshot.source.status, 'absent'); assert.equal(item.snapshot.independent.status, 'absent')
    assert.equal(item.snapshot.frames, 0); assert.equal(item.snapshot.finalFrames, 0); assert.equal(item.snapshot.hydrated, false)
    for (const other of ['request-A', 'request-B', 'request-C'].filter((value) => value !== label)) assert.ok(!item.html.includes(other), 'SSR request state leaked: ' + other + ' into ' + label)
  }
  assert.equal(attempts.length, 0)
  report = { passed: true, domAbsent: true, fetchAttempts: attempts, results }
} else throw new Error('Unknown packed framework qualification mode: ' + mode)
await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n')
if (report.shaderAssets) assert.equal(report.shaderAssets.retainedAssetHashes.length, 0, 'Unused public shader asset payload survived minimal handle/preset build; see ' + reportPath)
`

const packedCanvasCells = new Set([
  'modern-react',
  'modern-react19-floor',
  'modern-vue',
])
const packedCanvasDirectory = '.qualification/canvas'
const packedCanvasReport = '.qualification/canvas-evidence.json'
const packedCanvasOutputs = {
  client: 'dist',
  ssr: 'dist-server',
}
const canvasGenerator = fileURLToPath(
  new URL('./canvas-smoke.mjs', import.meta.url)
)

async function packedCanvasSources(cell, pins, packages, cancellation) {
  const react = cell.kind === 'react'
  const artifacts = Object.fromEntries(
    [
      ['core', packages.core],
      ['engine', packages.three],
      [cell.kind, packages[cell.kind]],
    ].map(([key, { name, version, sha256 }]) => [
      key,
      { name, version, sha256 },
    ])
  )
  const dependencies = {
    three: pins.three,
    ...Object.fromEntries(
      Object.values(artifacts).map(({ name, version }) => [name, version])
    ),
    ...(react
      ? {
          react: pins.react,
          'react-dom': pins['react-dom'],
          '@react-three/fiber': pins['@react-three/fiber'],
        }
      : { vue: pins.vue, '@tresjs/core': pins['@tresjs/core'] }),
  }
  return createCanvasAppFiles(
    {
      fixtureRevision: 2,
      generatorSha256: createHash('sha256')
        .update(await cancellation.fs.readFile(canvasGenerator))
        .digest('hex'),
      selected: [cell.kind],
      artifacts,
      dependencies,
      ...(react
        ? { reactVersion: pins.react, fiberVersion: pins['@react-three/fiber'] }
        : { vuePeerCell: 'current' }),
      three: pins.three,
    },
    // Vue exposes its own matching renderer through this public subpath; the
    // transitive package is not a top-level import in this isolated install.
    { vueServerRenderer: 'vue/server-renderer' }
  )
}

function packedCanvasTarget(cell, ctx, sandbox) {
  const cwd = join(cell.root, packedCanvasDirectory)
  return {
    baseURL: `http://127.0.0.1:${cell.port}/?framework=${cell.kind}`,
    port: cell.port,
    launch: {
      ...sandbox(ctx, cwd, ctx.toolchain.node, [
        join(cwd, 'server.mjs'),
        '--port',
        String(cell.port),
      ]),
      env: {
        NODE_ENV: 'production',
        NODE_PATH: '',
        NODE_OPTIONS: '',
        TMPDIR: join(ctx.root, 'tmp'),
      },
    },
  }
}

function assertCanvasEntrypoints(cell, artifacts) {
  assert.ok(
    artifacts.client?.files?.some(({ path }) => path === 'index.html') &&
      artifacts.client.files.some(({ path }) =>
        /^assets\/.+\.js$/.test(path)
      ) &&
      artifacts.ssr?.files?.some(({ path }) => path === 'ssr-entry.js'),
    `${cell.id}: packed Canvas production client or SSR entry is missing`
  )
}

async function preparePackedCanvas(ctx, cell, pins, packages, vite, api) {
  const cancellation = ctx.cancellation
  const { mkdir, writeFile } = cancellation.fs
  cell.canvas = packedCanvasTarget(cell, ctx, api.sandbox)
  const cwd = cell.canvas.launch.cwd
  await mkdir(cwd)
  const sources = await packedCanvasSources(cell, pins, packages, cancellation)
  for (const [name, source] of Object.entries(sources))
    await writeFile(join(cwd, name), source, { flag: 'wx' })
  const isolation = { cwd, isolated: true }
  const build = async (kind, args) => {
    const result = await api.run(
      ctx,
      `${cell.id}-canvas-${kind}`,
      ctx.toolchain.node,
      [join(vite.root, 'bin/vite.js'), 'build', ...args],
      isolation
    )
    const root = join(cwd, packedCanvasOutputs[kind])
    return {
      root,
      files: await api.inventory(root, undefined, cancellation),
      log: result.log,
    }
  }
  const client = await build('client', [])
  const ssr = await build('ssr', [
    '--ssr',
    'ssr-entry.js',
    '--outDir',
    packedCanvasOutputs.ssr,
  ])
  assertCanvasEntrypoints(cell, { client, ssr })
  const proof = await api.run(
    ctx,
    `${cell.id}-canvas-ssr-proof`,
    ctx.toolchain.node,
    [
      '--input-type=module',
      '--eval',
      `import assert from 'node:assert/strict'
import { render } from './dist-server/ssr-entry.js'
const { body, state } = await render(${JSON.stringify(`?framework=${cell.kind}`)})
assert.equal(state.kind, ${JSON.stringify(cell.kind)})
assert.match(body, /data-fallback="deferred"/)
assert.doesNotMatch(body, /<canvas\\b/)
console.log(JSON.stringify({ kind: state.kind, fallback: 'deferred', canvas: false }))`,
    ],
    { ...isolation, env: cell.canvas.launch.env }
  )
  ssr.proof = proof.log
  const report = join(cell.root, packedCanvasReport)
  const artifacts = { client, ssr, report }
  await api.putJSON(report, { target: cell.canvas, artifacts }, cancellation, {
    flag: 'wx',
  })
  return artifacts
}

// The Canvas report is hashed with the fixture sources in the enclosing cell.
// Reconstruct the target rather than trusting a separately supplied server.
export async function assertPackedCanvas(
  cell,
  ctx,
  packages,
  api,
  cancellation
) {
  if (!packedCanvasCells.has(cell.id)) {
    assert.equal(
      cell.canvas,
      undefined,
      `${cell.id}: unexpected packed Canvas target`
    )
    assert.equal(cell.artifacts.canvas, undefined)
    return
  }
  assert.equal(cell.root, join(ctx.root, 'consumers', cell.id))
  assert.deepEqual(
    ctx.prefix?.slice(-2),
    ['--tmpfs', api.checkout],
    `${cell.id}: packed Canvas launch lost checkout-denial sandbox`
  )
  const target = packedCanvasTarget(cell, ctx, api.sandbox)
  assert.deepEqual(
    cell.canvas,
    target,
    `${cell.id}: packed Canvas launch changed`
  )
  const artifacts = cell.artifacts.canvas
  const report = join(cell.root, packedCanvasReport)
  assert.equal(
    artifacts?.report,
    report,
    `${cell.id}: missing packed Canvas build evidence`
  )
  assert.deepEqual(
    await api.json(report, cancellation),
    { target, artifacts },
    `${cell.id}: packed Canvas build evidence changed`
  )
  const inputs = cell.artifacts.inputs
  assert.equal(
    inputs?.root,
    cell.root,
    `${cell.id}: missing packed Canvas source inventory`
  )
  const sources = await packedCanvasSources(
    cell,
    frameworkPins(cell),
    packages,
    cancellation
  )
  const hashes = new Map(inputs.files.map(({ path, sha256 }) => [path, sha256]))
  assert.ok(
    hashes.has(packedCanvasReport),
    `${cell.id}: packed Canvas evidence is outside the source inventory`
  )
  for (const [name, source] of Object.entries(sources)) {
    assert.equal(
      hashes.get(join(packedCanvasDirectory, name)),
      createHash('sha256').update(source).digest('hex'),
      `${cell.id}: missing or changed packed Canvas source ${name}`
    )
  }
  assertCanvasEntrypoints(cell, artifacts)
  for (const [kind, output] of Object.entries(packedCanvasOutputs)) {
    const root = join(target.launch.cwd, output)
    assert.equal(artifacts[kind].root, root)
    assert.deepEqual(
      await api.inventory(root, undefined, cancellation),
      artifacts[kind].files,
      `${cell.id}: packed Canvas ${kind} output inventory changed`
    )
  }
}

// Called only from prepareNativeConsumers, with its cancellation, accounting,
// toolchain, artifact ownership and sandbox helpers. Core/Three are NEVER rebuilt.
export async function prepareFrameworkConsumer(ctx, spec, packages, api) {
  const cancellation = ctx.cancellation
  const { mkdir, writeFile, readFile } = cancellation.fs
  const modern = spec.entry === 'webgpu'
  const selected = Object.fromEntries(
    ['core', ...(modern ? ['three'] : []), spec.kind].map((kind) => [
      kind,
      packages[kind],
    ])
  )
  const cell = {
    ...spec,
    root: join(ctx.root, 'consumers', spec.id),
    mode: 'production',
    baseURL: `http://127.0.0.1:${spec.port}`,
    packageKinds: Object.keys(selected),
  }
  if (modern) cell.retirement = frameworkRetirementMetadata(spec.kind)
  const starter = join(
    api.checkout,
    'apps/examples',
    `example-vite-${spec.kind}`
  )
  if (modern) {
    assert.ok(
      await api.exists(join(starter, 'package.json'), cancellation),
      `${cell.id}: selected independent M6.6 starter is missing at ${starter}; land its real public-import application before qualification`
    )
    await api.copySources(starter, cell.root, cancellation)
  } else await mkdir(cell.root, { recursive: true })
  const manifest = modern
    ? await api.json(join(cell.root, 'package.json'), cancellation)
    : { name: `packed-${spec.id}`, private: true, type: 'module' }
  manifest.dependencies ??= {}
  manifest.devDependencies ??= {}
  const pins = frameworkPins(spec)
  for (const [name, pin] of Object.entries(pins)) {
    if (
      name in manifest.dependencies ||
      [
        'react',
        'react-dom',
        'three',
        '@react-three/fiber',
        'vue',
        '@tresjs/core',
      ].includes(name)
    )
      manifest.dependencies[name] = pin
    else manifest.devDependencies[name] = pin
  }
  // Retain starter dependencies and strict peers; if an old starter requires
  // incompatible peers, the actual install must fail rather than be softened.
  for (const artifact of Object.values(selected))
    manifest.dependencies[artifact.name] = `file:${artifact.tarball}`
  const overrides = {
    ...pins,
    ...Object.fromEntries(
      Object.values({ ...selected, three: packages.three }).map((artifact) => [
        artifact.name,
        `file:${artifact.tarball}`,
      ])
    ),
  }
  pinPackedManifest(manifest, overrides)
  await api.putJSON(join(cell.root, 'package.json'), manifest, cancellation)
  await mkdir(join(cell.root, '.qualification'), { recursive: true })
  await api.putJSON(
    join(cell.root, '.qualification/cell.json'),
    {
      ...spec,
      pins,
      ...(modern ? { retirement: cell.retirement } : {}),
      artifactIDs: Object.fromEntries(
        Object.entries(selected).map(([kind, artifact]) => [
          kind,
          artifact.sha256,
        ])
      ),
    },
    cancellation
  )
  await writeFile(
    join(cell.root, '.qualification/driver.mjs'),
    frameworkQualificationDriver
  )
  const isolation = { cwd: cell.root, isolated: true }
  const install = await api.bun(
    ctx,
    `${cell.id}-install`,
    ['install', '--linker', 'isolated'],
    isolation
  )
  const installed = await api.installedEvidence(
    cell.root,
    selected,
    cancellation
  )
  async function driver(mode) {
    const report = join(cell.root, '.qualification', `${mode}-report.json`)
    const result = await api.run(
      ctx,
      `${cell.id}-${mode}`,
      ctx.toolchain.node,
      [join(cell.root, '.qualification/driver.mjs'), mode, report],
      isolation
    )
    return {
      ...(await api.json(report, cancellation)),
      report,
      log: result.log,
    }
  }
  const toolchain = await driver('context')
  const types = await driver('types')
  const exports = await driver('exports')
  const probes = []
  const publicSource = `import * as publicModule from '${
    packages[spec.kind].name
  }${modern ? '/webgpu' : ''}'; console.log(publicModule);`
  let baselineReport, pendingFailure
  async function publicProbe(id, rejected) {
    await writeFile(join(cell.root, '.qualification/probe.mjs'), publicSource)
    const result = await driver('probe')
    assert.equal(
      result.rejected,
      rejected,
      `${cell.id}/${id}: unexpected public build outcome`
    )
    const report = join(
      cell.root,
      '.qualification',
      `${id}-${rejected ? 'failure' : 'success'}.json`
    )
    await api.putJSON(report, result, cancellation)
    if (rejected) {
      pendingFailure = {
        id,
        ...result,
        report,
        controls: { baseline: baselineReport },
      }
      probes.push(pendingFailure)
    } else {
      if (pendingFailure) pendingFailure.controls.restored = report
      pendingFailure = undefined
      baselineReport = report
    }
  }
  // The preceding successful identical public build is the control for each
  // selected mutation. Restoration must compile successfully before proceeding.
  await publicProbe('public-baseline', false)
  const installedAdapter = installed[spec.kind].root
  const adapterManifestPath = join(installedAdapter, 'package.json')
  const originalManifest = await readFile(adapterManifestPath)
  const adapterManifest = JSON.parse(originalManifest)
  const exportKey = modern ? './webgpu' : '.'
  const runtimeTarget = (entry) => {
    if (typeof entry === 'string') return entry
    for (const key of ['import', 'default', 'browser', 'node']) {
      const target = entry?.[key] && runtimeTarget(entry[key])
      if (target) return target
    }
  }
  const target = join(
    installedAdapter,
    runtimeTarget(adapterManifest.exports[exportKey])
  )
  const original = await readFile(target)
  try {
    await cancellation.fs.rm(target)
    await publicProbe('missing-public-file', true)
  } catch (error) {
    cancellation.fail(error)
    throw error
  } finally {
    await cancellation.cleanup(() =>
      api.rawFilesystem.writeFile(target, original)
    )
  }
  await publicProbe('missing-public-file-restored', false)
  try {
    adapterManifest.exports[exportKey] = {
      types: adapterManifest.exports[exportKey].types,
    }
    await cancellation.fs.rm(adapterManifestPath)
    await api.putJSON(adapterManifestPath, adapterManifest, cancellation)
    await publicProbe('missing-runtime-export-condition', true)
  } catch (error) {
    cancellation.fail(error)
    throw error
  } finally {
    await cancellation.cleanup(() =>
      api.rawFilesystem.writeFile(adapterManifestPath, originalManifest)
    )
  }
  await publicProbe('missing-runtime-export-condition-restored', false)
  assert.deepEqual(
    await api.installedEvidence(cell.root, selected, cancellation),
    installed,
    `${cell.id}: restored installed SDK or installer metadata changed`
  )
  let starterEvidence, production, ssr, treeShaking
  if (modern) {
    assert.ok(
      manifest.scripts?.build,
      `${cell.id}: M6.6 starter has no actual build/typecheck script`
    )
    // Run the actual starter's own typed build before the graph qualification.
    const built = await api.bun(
      ctx,
      `${cell.id}-starter-build`,
      ['run', 'build'],
      isolation
    )
    starterEvidence = { build: built.log, graph: await driver('starter') }
    await writeFile(
      join(cell.root, '.qualification/model.mjs'),
      frameworkModelSource
    )
    await writeFile(
      join(cell.root, '.qualification/app.mjs'),
      createFrameworkAppSource(spec.kind, packages[spec.kind].name)
    )
    await writeFile(
      join(cell.root, '.qualification/client.mjs'),
      clientEntry(spec.kind)
    )
    await writeFile(
      join(cell.root, '.qualification/ssr-entry.mjs'),
      serverEntry(spec.kind)
    )
    await writeFile(
      join(cell.root, '.qualification/server.mjs'),
      productionServer
    )
    await writeFile(
      join(cell.root, '.qualification/index.html'),
      '<!doctype html><html><head><meta charset="UTF-8"><title>Packed modern consumer</title></head><body><div id="app" data-request=""><!--ssr-outlet--></div><script type="module" src="/client.mjs"></script></body></html>'
    )
    for (const [path, content] of Object.entries(
      createRetirementFixtureFiles(spec.kind)
    ))
      await writeFile(join(cell.root, '.qualification', path), content)
    await writeFile(
      join(cell.root, '.qualification/minimal.mjs'),
      `export { createGradientSource, presets, presetsArray } from '${
        packages[spec.kind].name
      }/webgpu';\n`
    )
    treeShaking = await driver('minimal')
    await driver('ssr')
    ssr = {
      root: join(cell.root, '.qualification/ssr'),
      files: await api.inventory(
        join(cell.root, '.qualification/ssr'),
        undefined,
        cancellation
      ),
      proof: await driver('ssr-proof'),
    }
    production = await driver('production')
    await api.copySources(
      join(api.checkout, 'packages/ui/assets/hdr'),
      join(cell.root, '.qualification/client/native-feature-hdr'),
      cancellation
    )
    const starterPort =
      spec.starterPort ?? (spec.kind === 'react' ? 3130 : 3131)
    cell.starter = {
      baseURL: `http://127.0.0.1:${starterPort}`,
      port: starterPort,
      launch: {
        ...api.sandbox(ctx, cell.root, ctx.toolchain.node, [
          join(toolchain.packages.vite.root, 'bin/vite.js'),
          'preview',
          '--host',
          '127.0.0.1',
          '--port',
          String(starterPort),
          '--strictPort',
        ]),
        env: {
          NODE_ENV: 'production',
          NODE_PATH: '',
          NODE_OPTIONS: '',
          TMPDIR: join(ctx.root, 'tmp'),
        },
      },
    }
    const fullBytes = production.graph
      .flatMap((part) => part.chunks)
      .reduce((sum, chunk) => sum + chunk.bytes, 0)
    const minimalBytes = treeShaking.graph
      .flatMap((part) => part.chunks)
      .reduce((sum, chunk) => sum + chunk.bytes, 0)
    treeShaking.outputBytes = { minimal: minimalBytes, complete: fullBytes }
    cell.launch = {
      ...api.sandbox(ctx, cell.root, ctx.toolchain.node, [
        join(cell.root, '.qualification/server.mjs'),
      ]),
      env: {
        NODE_ENV: 'production',
        NODE_PATH: '',
        NODE_OPTIONS: '',
        HOST: '127.0.0.1',
        PORT: String(spec.port),
        TMPDIR: join(ctx.root, 'tmp'),
      },
    }
    cell.runtimeContract = {
      fixture: 'window.packedGradientFixture',
      snapshot: 'snapshot()',
      configure:
        'configure({ backend, mounted, producer, views, active, width, height, pixelDensity, gradient })',
      teardown: 'unmount(); dispose()',
      renderers: 'contexts.get("canvas"|"source").renderer',
      views: '[data-packed-view="wide"|"tall"|"independent"] canvas',
      initialSSR:
        'deferred Canvas, absent Source/View; no canvas or asset fetch',
      browserRequired: [
        'matching hydration without warning/recoverable error',
        'actual initialized backend then final-frame ready',
        'nonblank Source/View cover copies and independent absent handle',
        'pause/seek/resize and active demand',
        'producer/view teardown and fresh generation remount',
        'backend failure/loss and awaited owned disposal',
      ],
      acceptance:
        'Preparation is not GPU/browser acceptance; M6.6 and M8.2 must execute this contract on these exact installed bytes.',
    }
  } else {
    const artifacts = { core: packages.core, sdk: packages[spec.kind] }
    const envBasePath = '/native-feature-hdr/'
    const files =
      spec.kind === 'vue'
        ? buildLegacySourceFiles({
            envBasePath,
            artifacts,
            pins,
            output: cell.root,
            hdrAssets: [],
          })
        : buildLegacyRuntimeFiles({
            kind: spec.kind,
            three: pins.three,
            envBasePath,
            artifacts,
            ssr: true,
          })
    // Preserve the canonical install and qualification driver. Builders contribute
    // actual fixture sources only, never a second install/preparation transaction.
    for (const [name, content] of Object.entries(files)) {
      if (['package.json', 'bun.lock', 'preparation.json'].includes(name))
        continue
      await writeFile(join(cell.root, name), content)
    }
    await api.copySources(
      join(api.checkout, 'packages/ui/assets/hdr'),
      join(cell.root, 'public/native-feature-hdr'),
      cancellation
    )
    if (spec.kind === 'vue') {
      const owned = buildLegacyRuntimeFiles({
        kind: 'vue',
        three: pins.three,
        envBasePath,
        artifacts,
      })
      await mkdir(join(cell.root, 'ownership'), { recursive: true })
      for (const name of ['index.html', 'common.js', 'client.js'])
        await writeFile(
          join(cell.root, 'ownership', name),
          name === 'index.html'
            ? owned[name].replace(
                'src="/client.js"',
                'src="/ownership/client.js"'
              )
            : owned[name]
        )
    }
    {
      if (spec.kind === 'react') {
        const shared = buildLegacySourceFiles({
          envBasePath,
          artifacts,
          pins,
          output: cell.root,
          hdrAssets: [],
        })
        await writeFile(join(cell.root, 'server.mjs'), shared['server.mjs'])
      }
      production = await driver('legacy-client')
      const serverBuild = await driver('legacy-ssr')
      const proof = await driver('legacy-ssr-proof')
      if (spec.kind === 'react')
        production.strictReplay = await driver('legacy-client-strict')
      ssr = {
        root: join(cell.root, 'dist/server'),
        files: await api.inventory(
          join(cell.root, 'dist/server'),
          undefined,
          cancellation
        ),
        graph: serverBuild,
        proof,
      }
      cell.launch = {
        ...api.sandbox(ctx, cell.root, ctx.toolchain.node, [
          join(cell.root, 'server.mjs'),
        ]),
        env: {
          NODE_ENV: 'production',
          NODE_PATH: '',
          NODE_OPTIONS: '',
          PORT: String(spec.port),
          TMPDIR: join(ctx.root, 'tmp'),
        },
      }
      cell.runtimeContract = {
        fixture:
          spec.kind === 'vue' ? 'window.__legacySource' : 'window.__legacy',
        teardown: 'teardown()',
        initialSSR:
          spec.kind === 'vue'
            ? 'Two real compiled Vue SSR apps with request-local public handles; DOM/OffscreenCanvas absent and zero fetch attempts, inert canvas markup alone is not renderer evidence'
            : 'Real compiled React renderToString of the same public Canvas App, followed by hydrateRoot; DOM/OffscreenCanvas absent and zero native child work/fetch attempts, inert Fiber canvas markup allowed',
        backend: 'webgl2',
        nativeOwnershipPath:
          spec.kind === 'vue' ? '/ownership/index.html' : undefined,
        strictReplay:
          spec.kind === 'react'
            ? { path: '/strict/index.html', mode: 'development' }
            : undefined,
        peer: pins.three,
        lifecycle:
          'Parent launches each manifest serially and awaits its retirement before acquiring the next backend group.',
        acceptance:
          'Actual browser qualification is required on these exact installed bytes. React169 never substitutes for the separate React150 floor cell.',
      }
    }
  }
  const canvas = packedCanvasCells.has(cell.id)
    ? await preparePackedCanvas(
        ctx,
        cell,
        pins,
        packages,
        toolchain.packages.vite,
        api
      )
    : undefined
  assert.deepEqual(
    await api.installedEvidence(cell.root, selected, cancellation),
    installed,
    `${cell.id}: final installed SDK or installer metadata changed`
  )
  cell.artifacts = {
    installed,
    production: {
      root: join(
        cell.root,
        ...(modern ? ['.qualification', 'client'] : ['dist', 'client'])
      ),
      files: await api.inventory(
        join(
          cell.root,
          ...(modern ? ['.qualification', 'client'] : ['dist', 'client'])
        ),
        undefined,
        cancellation
      ),
    },
    ...(modern
      ? {
          starter: {
            root: join(cell.root, 'dist'),
            files: await api.inventory(
              join(cell.root, 'dist'),
              undefined,
              cancellation
            ),
          },
          ssr,
        }
      : ssr
        ? { ssr }
        : {}),
    ...(canvas ? { canvas } : {}),
    typeReport: types.report,
    qualificationReport: join(cell.root, '.qualification/qualification.json'),
  }
  cell.evidence = {
    isolation: {
      kind: 'bubblewrap-checkout-hidden',
      checkoutHidden: api.checkout,
    },
    install: install.log,
    toolchain,
    types,
    exports,
    probes,
    starter: starterEvidence,
    graph: production,
    treeShaking,
  }
  await api.putJSON(
    cell.artifacts.qualificationReport,
    cell.evidence,
    cancellation
  )
  cell.artifacts.inputs = {
    root: cell.root,
    files: await api.inventory(
      cell.root,
      api.consumerInputFilter,
      cancellation
    ),
  }
  const dependencyRoot = join(cell.root, 'node_modules')
  cell.artifacts.dependencies = {
    root: dependencyRoot,
    files: await api.inventory(
      dependencyRoot,
      (_path, item) => !item.isSymbolicLink(),
      cancellation
    ),
    links: await api.dependencyLinks(dependencyRoot, cancellation, false),
  }
  await assertFrameworkRetirement(cell, api, cancellation)
  return cell
}

// M8.2 supplies an already-owned Playwright Page and launches the manifest's
// exact sandbox. No browser acquisition or second preparation happens here.
export async function qualifyPackedFrameworkPage(page, cell, options = {}) {
  // Observe only the first genuine navigation; later pages exercise remount,
  // renderer loss and retirement, not the initial document's capabilities.
  const gotoFirstDocument = async (url, navigation) => {
    options.signal?.throwIfAborted()
    if (!options.onFirstDocument) {
      await page.goto(url, navigation)
      return
    }
    const initial = await navigateAndCaptureBackendCapabilities(page, url, {
      navigation,
      timeoutMs: Math.min(options.timeout ?? 30_000, 30_000),
    })
    await options.onFirstDocument(initial)
    options.signal?.throwIfAborted()
  }
  if (cell.entry === 'root' && cell.kind === 'react') {
    const timeout = options.timeout ?? 30_000
    assert.ok(['auto', 'webgl2'].includes(options.backend ?? 'auto'))
    const pageErrors = []
    const onError = (error) => pageErrors.push(error.message)
    page.on('pageerror', onError)
    const states = []
    let failure
    let baselineDetached = false
    let variantMatrix, strictMatrix, hdr
    const read = () =>
      page.evaluate(() => {
        const f = window.__legacy
        const state = f.snapshot()
        const pixels = f.pixels('mirror')
        let sum = 0,
          hash = 2166136261
        for (let i = 0; i < pixels.rgba.length; i++) {
          hash = Math.imul(hash ^ pixels.rgba[i], 16777619) >>> 0
          if (i % 4 !== 3) sum += pixels.rgba[i]
        }
        return {
          ...state,
          pixel: { mean: sum / (pixels.width * pixels.height * 3), hash },
        }
      })
    const update = async (patch) => {
      options.signal?.throwIfAborted()
      const sequence = await page.evaluate((value) => {
        const f = window.__legacy,
          sequence = f.snapshot().counters.selectedCompletions
        f.set(value)
        return sequence
      }, patch)
      await page.waitForFunction(
        (sequence) =>
          window.__legacy.snapshot().counters.selectedCompletions > sequence,
        sequence,
        { timeout }
      )
      const state = await read()
      assert.deepEqual(state.errors, [])
      states.push(state)
      return state
    }
    try {
      await gotoFirstDocument(cell.baseURL + '/')
      await page.waitForFunction(
        () => window.__legacy?.snapshot().observed?.material?.uniforms?.uTime,
        null,
        { timeout }
      )
      // Ambient-only Halo has no specular radiance. Compare roughness under
      // the same genuinely decoded public HDR, not the loading fallback.
      await page.evaluate(() =>
        window.__legacy.set({
          animate: 'off',
          uTime: 4.5,
          grain: 'off',
          lightType: 'env',
          envPreset: 'city',
        })
      )
      await page.waitForFunction(
        () => {
          const f = window.__legacy
          const state = f.snapshot()
          const texture = f.nativeContext?.scene.environment
          const image = texture?.image
          const data = image?.data
          return (
            state.requested.settings.lightType === 'env' &&
            state.requested.settings.envPreset === 'city' &&
            texture?.isDataTexture &&
            !texture.isRenderTargetTexture &&
            ArrayBuffer.isView(data) &&
            image.width > 1 &&
            image.height > 1 &&
            data.length === image.width * image.height * 4 &&
            new Uint8Array(data.buffer, data.byteOffset, data.byteLength).some(
              (value) => value !== 0
            ) &&
            state.loads.some(
              (load) =>
                new URL(load.url, location.href).pathname.endsWith(
                  '/city.hdr'
                ) &&
                load.response?.status === 200 &&
                load.completed != null &&
                !load.failure
            )
          )
        },
        null,
        { timeout }
      )
      const lighting = await page.evaluate(() => {
        const f = window.__legacy
        const state = f.snapshot()
        f.invalidate()
        return { environment: state.observed.environment, ...state.counters }
      })
      await page.waitForFunction(
        (before) => {
          const state = window.__legacy.snapshot()
          const completion = state.selectedCompletionEvents.at(-1)
          return (
            state.observed.environment === before.environment &&
            state.counters.selectedCompletions > before.selectedCompletions &&
            state.counters.nativeCalls > before.nativeCalls &&
            state.counters.hostSceneCalls > before.hostSceneCalls &&
            state.counters.copies > before.copies &&
            completion?.lastScreenRender?.success === true &&
            completion.lastScreenRender.hostScene &&
            completion.lastScreenRender.renderer === state.observed.renderer &&
            completion.lastScreenRender.nativeDraws > 0 &&
            completion.nativeDraws > 0
          )
        },
        lighting,
        { timeout }
      )
      const first = await update({ animate: 'off', uTime: 4.5, grain: 'off' })
      assert.equal(first.observed.material.uniforms.uTime.value, 4.5)
      assert.equal(first.observed.environment, lighting.environment)
      assert.equal(
        await page.evaluate(() => {
          const canvas = document.querySelector('#app canvas')
          const gl = canvas?.getContext('webgl2')
          return !!gl && gl.getParameter(gl.VERSION).includes('WebGL 2')
        }),
        true,
        'Legacy root must use genuine native WebGL2'
      )
      await page.waitForTimeout(250)
      const paused = await read()
      assert.equal(paused.observed.material.uniforms.uTime.value, 4.5)
      assert.equal(paused.observed.environment, lighting.environment)
      const stable = await update({})
      assert.equal(stable.observed.material.id, first.observed.material.id)
      assert.deepEqual(
        Object.fromEntries(
          Object.entries(stable.observed.material.uniforms).map(
            ([key, value]) => [key, value.id]
          )
        ),
        Object.fromEntries(
          Object.entries(first.observed.material.uniforms).map(
            ([key, value]) => [key, value.id]
          )
        )
      )
      const colored = await update({ color1: '#21cc77' })
      assert.equal(colored.observed.material.id, first.observed.material.id)
      assert.notEqual(colored.pixel.hash, stable.pixel.hash)
      const reflection = await update({ reflection: 0.7 })
      assert.notEqual(reflection.pixel.hash, colored.pixel.hash)
      const zero = await update({ grain: 'on', grainBlending: 0 })
      const half = await update({ grainBlending: 0.5 })
      const one = await update({ grainBlending: 1 })
      assert.ok(Math.abs(zero.pixel.mean - reflection.pixel.mean) < 2)
      assert.ok(
        Math.abs(half.pixel.mean - (zero.pixel.mean + one.pixel.mean) / 2) < 1
      )
      assert.notEqual(zero.pixel.hash, half.pixel.hash)
      assert.notEqual(half.pixel.hash, one.pixel.hash)
      const oldMaterial = one.observed.material.id
      for (const state of states) {
        assert.equal(state.observed.environment, lighting.environment)
        assert.equal(state.observed.material.id, first.observed.material.id)
        assert.equal(state.observed.material.uniforms.uTime.value, 4.5)
        for (const [name, uniform] of Object.entries(
          first.observed.material.uniforms
        ))
          assert.equal(state.observed.material.uniforms[name].id, uniform.id)
      }
      await page.evaluate(() =>
        window.__legacy.variant('positionMix', 'sphere')
      )
      await page.waitForFunction(
        (old) => {
          const state = window.__legacy.snapshot()
          return (
            state.observed.material?.id !== old &&
            state.resourceEvents.some(
              (row) => row.id === old && row.disposeEvents === 1
            )
          )
        },
        oldMaterial,
        { timeout }
      )
      assert.deepEqual(pageErrors, [])
      const retired = await read()
      await page.evaluate(() => window.__legacy.teardown())
      baselineDetached = true
      const expectedThreeRevision = String(
        Number(cell.runtimeContract.peer.split('.')[1])
      )
      variantMatrix = await qualifyLegacyReactVariants(page, {
        initialURL: cell.baseURL + '/',
        expectedThreeRevision,
        timeoutMs: timeout,
      })
      strictMatrix = await qualifyLegacyReactVariants(page, {
        initialURL: cell.baseURL + cell.runtimeContract.strictReplay.path,
        expectedThreeRevision,
        requireStrictReplay: true,
        timeoutMs: timeout,
      })
      hdr = await qualifyLegacyReactHDR(page, {
        initialURL: cell.baseURL + '/',
        expectedThreeRevision,
        timeoutMs: timeout,
      })
      return {
        backend: 'webgl2',
        states,
        retired,
        variantMatrix,
        strictMatrix,
        hdr,
      }
    } catch (error) {
      failure = error
      error.evidence = {
        baseline: { states },
        variantMatrix,
        strictMatrix,
        hdr,
        failedBoundary: error.evidence,
      }
      throw error
    } finally {
      try {
        if (!baselineDetached)
          await page.evaluate(() => window.__legacy?.teardown())
      } catch (error) {
        if (!failure) {
          // biome-ignore lint/correctness/noUnsafeFinally: Surface cleanup failure only when no primary qualification failure is pending; otherwise attach it below.
          throw error
        }
        failure.cleanupError = error
      } finally {
        page.off('pageerror', onError)
      }
    }
  }
  if (cell.entry === 'root' && cell.kind === 'vue') {
    const timeout = options.timeout ?? 30_000
    assert.ok(['auto', 'webgl2'].includes(options.backend ?? 'auto'))
    options.signal?.throwIfAborted()
    const isolationResponse = await page.request.get(
      cell.baseURL + '/observations/ssr-isolation'
    )
    assert.equal(isolationResponse.status(), 200)
    const requestIsolation = await isolationResponse.json()
    assert.equal(requestIsolation.samePublicHandle, false)
    assert.deepEqual(requestIsolation.errors, [])
    assert.deepEqual(
      requestIsolation.rightAfterPeerDispose,
      requestIsolation.rightBeforePeerDispose
    )
    for (const app of requestIsolation.leftAfterDispose)
      for (const handle of app.handles)
        assert.equal(handle.state.status, 'disposed')
    const navigate = async (search = '', first = false) => {
      const url = cell.baseURL + '/' + search
      if (first) await gotoFirstDocument(url)
      else await page.goto(url)
      await page.waitForFunction(
        () => window.__legacySource?.snapshot().hydration?.length === 2,
        null,
        { timeout }
      )
    }
    let failure
    try {
      await navigate('?views=1&order=view-first', true)
      const hydration = await page.evaluate(
        () => window.__legacySource.snapshot().hydration
      )
      assert.equal(hydration.length, 2)
      for (const app of hydration) {
        assert.equal(app.mode, 'hydrate')
        assert.equal(app.canvasIdentity.length, 2)
        for (const canvas of app.canvasIdentity)
          assert.equal(canvas.sameNode, true)
      }
      await page.evaluate(() => window.__legacySource.teardown())
      await navigate()
      await page.setViewportSize({ width: 1440, height: 4200 })
      await page.evaluate(() =>
        window.__legacySource.mountView('a', 'explicit', 0, true)
      )
      const interactions = await qualifyLegacySourceInteractions(page)
      await page.evaluate(() => window.__legacySource.teardown())
      await navigate()
      const ownership = await qualifyLegacySourceOwnership(page)
      options.signal?.throwIfAborted()
      await page.evaluate(() => window.__legacySource.teardown())
      await page.goto(cell.baseURL + '/ownership/index.html')
      const nativeOwnership = await qualifyLegacyVueOwnership(page, {
        timeoutMs: timeout,
      })
      return {
        requestIsolation,
        hydration,
        interactions,
        ownership,
        nativeOwnership,
        backend: 'webgl2',
      }
    } catch (error) {
      failure = error
      throw error
    } finally {
      try {
        await page.evaluate(async () => {
          await window.__legacySource?.teardown()
          await window.__legacy?.teardown()
        })
      } catch (error) {
        if (!failure) {
          // biome-ignore lint/correctness/noUnsafeFinally: Surface cleanup failure only when no primary qualification failure is pending; otherwise attach it below.
          throw error
        }
        failure.cleanupError = error
      }
    }
  }
  assert.equal(cell.entry, 'webgpu', 'Unknown packed framework entry')
  const timeout = options.timeout ?? 30_000
  const backend = options.backend ?? 'auto'
  assert.ok(['auto', 'webgl2'].includes(backend))
  const pageErrors = []
  const onError = (error) => pageErrors.push(error.message)
  page.on('pageerror', onError)
  let acceptedErrorCount = 0
  const checkpoint = () => options.signal?.throwIfAborted()
  // React onRecoverableError and Vue warnHandler record actual callback
  // failures in the fixture; hydration never depends on console wording.
  const snapshot = () =>
    page.evaluate(() => window.packedGradientFixture.snapshot())
  async function ready() {
    checkpoint()
    await page.waitForFunction(
      (accepted) => {
        const f = window.packedGradientFixture
        if (!f) return false
        const state = f.snapshot()
        if (state.errors.length > accepted)
          throw new Error(JSON.stringify(state.errors.slice(accepted)))
        return (
          state.hydrated &&
          state.source.status === 'ready' &&
          state.contexts.length === 2 &&
          state.contexts.every(
            (item) => item.rendererState.status === 'ready'
          ) &&
          state.finalFrames > 0
        )
      },
      acceptedErrorCount,
      { timeout }
    )
  }
  async function configure(patch) {
    checkpoint()
    const { sequence, revision, camera } = await page.evaluate((value) => {
      const f = window.packedGradientFixture,
        sequence = f.stats.sequence
      f.configure(value)
      return { sequence, revision: f.version(), camera: f.cameraTarget() }
    }, patch)
    // A DOM commit does not certify the nested native framework root. These
    // probes acknowledge the actual native commit after its Gradient effects.
    await page.waitForFunction(
      ({ revision, accepted }) => {
        const f = window.packedGradientFixture
        if (f.stats.errors.length > accepted)
          throw new Error(JSON.stringify(f.stats.errors.slice(accepted)))
        return (
          f.stats.nativeCommitted.canvas >= revision &&
          f.stats.nativeCommitted.source >= revision
        )
      },
      { revision, accepted: acceptedErrorCount },
      { timeout }
    )
    // Rest is threshold-based, not final completion. Observe the real native
    // camera after commit; keep the public callback as a pose snapshot.
    await page.waitForFunction(
      ({ camera, accepted }) => {
        const f = window.packedGradientFixture
        if (f.stats.errors.length > accepted)
          throw new Error(JSON.stringify(f.stats.errors.slice(accepted)))
        return ['canvas', 'source'].every((name) => {
          const actual = f.cameras.get(name)?.()
          // Rest reports a rounded pose at a movement threshold, not the target.
          return (
            actual &&
            f.stats.cameraRest[name] &&
            Object.entries(camera).every(([key, expected]) => {
              const difference =
                key === 'cAzimuthAngle'
                  ? ((((actual[key] - expected + 180) % 360) + 360) % 360) - 180
                  : actual[key] - expected
              return Math.abs(difference) <= 0.001
            })
          )
        })
      },
      { camera, accepted: acceptedErrorCount },
      { timeout }
    )
    // A semantically unchanged paused update need not render. Request and
    // inspect an actual completed frame instead of assuming every prop set draws.
    await copies()
    await page.waitForFunction(
      ({ sequence, accepted }) => {
        const f = window.packedGradientFixture
        if (f.stats.errors.length > accepted)
          throw new Error(JSON.stringify(f.stats.errors.slice(accepted)))
        return f.source.state.status === 'ready' && f.stats.sequence > sequence
      },
      { sequence, accepted: acceptedErrorCount },
      { timeout }
    )
    return await snapshot()
  }
  // Consume the real final canvas synchronously, never retaining a borrowed
  // frame/canvas. Compare all pixels against independent center-cover crops.
  async function copies() {
    checkpoint()
    const result = await page.evaluate(
      () =>
        new Promise((accept, reject) => {
          const f = window.packedGradientFixture
          let stop, lease
          const timer = setTimeout(() => {
            stop?.()
            lease?.release()
            reject(
              new Error('No actual final Source frame for cover-copy proof')
            )
          }, 10_000)
          stop = f.source.subscribeFrames((frame) => {
            try {
              const sourceRaster = document.createElement('canvas')
              sourceRaster.width = frame.width
              sourceRaster.height = frame.height
              const sourceContext = sourceRaster.getContext('2d')
              sourceContext.drawImage(frame.canvas, 0, 0)
              const sourcePixels = sourceContext.getImageData(
                0,
                0,
                frame.width,
                frame.height
              ).data
              let sourceOpaque = 0,
                sourceVaried = false,
                sourceHash = 2166136261
              for (let i = 0; i < sourcePixels.length; i++) {
                sourceHash = Math.imul(sourceHash ^ sourcePixels[i], 16777619)
                if (i % 4 === 3 && sourcePixels[i]) sourceOpaque++
                if (i >= 4 && sourcePixels[i] !== sourcePixels[i % 4])
                  sourceVaried = true
              }
              const source = {
                opaque: sourceOpaque,
                varied: sourceVaried,
                hash: sourceHash >>> 0,
                width: frame.width,
                height: frame.height,
              }
              const views = []
              for (const name of ['wide', 'tall']) {
                const canvas = document.querySelector(
                  '[data-packed-view="' + name + '"] canvas'
                )
                if (!canvas || !canvas.width || !canvas.height)
                  throw new Error('View has no actual raster: ' + name)
                const oracle = document.createElement('canvas')
                oracle.width = canvas.width
                oracle.height = canvas.height
                const scale = Math.max(
                  canvas.width / frame.width,
                  canvas.height / frame.height
                )
                const width = canvas.width / scale,
                  height = canvas.height / scale
                const ctx = oracle.getContext('2d')
                ctx.drawImage(
                  frame.canvas,
                  (frame.width - width) / 2,
                  (frame.height - height) / 2,
                  width,
                  height,
                  0,
                  0,
                  canvas.width,
                  canvas.height
                )
                const expected = ctx.getImageData(
                  0,
                  0,
                  canvas.width,
                  canvas.height
                ).data
                const actual = canvas
                  .getContext('2d')
                  .getImageData(0, 0, canvas.width, canvas.height).data
                let maxDifference = 0,
                  opaque = 0,
                  varied = false,
                  hash = 2166136261
                for (let i = 0; i < actual.length; i++) {
                  maxDifference = Math.max(
                    maxDifference,
                    Math.abs(actual[i] - expected[i])
                  )
                  hash = Math.imul(hash ^ actual[i], 16777619)
                  if (i % 4 === 3 && actual[i]) opaque++
                  if (i >= 4 && actual[i] !== actual[i % 4]) varied = true
                }
                views.push({
                  name,
                  width: canvas.width,
                  height: canvas.height,
                  maxDifference,
                  opaque,
                  varied,
                  hash: hash >>> 0,
                })
              }
              accept({ sequence: frame.sequence, source, views })
            } catch (error) {
              reject(error)
            } finally {
              clearTimeout(timer)
              stop()
              lease?.release()
            }
          })
          lease = f.source.requestFrame()
        })
    )
    assert.ok(
      result.source.opaque > 0 && result.source.varied,
      `${cell.id}: Source contains no actual rendered gradient`
    )
    for (const view of result.views) {
      assert.ok(
        view.maxDifference <= 2,
        `${cell.id}: ${view.name} is not a synchronous center-cover copy of selected final output (${view.maxDifference})`
      )
    }
    return result
  }
  try {
    checkpoint()
    const url = new URL(cell.baseURL)
    url.searchParams.set('backend', backend)
    url.searchParams.set('request', cell.id + '-hydration')
    await gotoFirstDocument(url.href, { waitUntil: 'networkidle', timeout })
    await ready()
    const initial = await snapshot()
    assert.equal(initial.independent.status, 'absent')
    assert.equal(initial.demand.visibleViews, 2)
    assert.deepEqual(pageErrors, [])
    const inspected = await page.evaluate(() =>
      [...window.packedGradientFixture.contexts].map(([name, context]) => {
        const renderer = context.renderer
        if (!renderer?.initialized)
          throw new Error(
            'Readiness published before actual renderer initialization'
          )
        const actual = renderer.backend.isWebGPUBackend
          ? 'webgpu'
          : renderer.backend.isWebGLBackend
            ? 'webgl2'
            : undefined
        if (
          !actual ||
          context.binding?.backend !== actual ||
          context.rendererState.backend !== actual
        )
          throw new Error(
            'Public lifecycle disagrees with actual initialized backend'
          )
        return { name, backend: actual, ownership: context.rendererOwnership }
      })
    )
    for (const item of inspected) {
      assert.equal(item.ownership, 'canvas')
      if (backend === 'webgl2') assert.equal(item.backend, 'webgl2')
      if (options.expectedBackend)
        assert.equal(item.backend, options.expectedBackend)
    }
    const firstCopies = await copies()
    for (const view of firstCopies.views)
      assert.ok(
        view.opaque > 0 && view.varied,
        `${cell.id}: initial ${view.name} contains no rendered gradient`
      )
    await configure({ gradient: { animate: 'off' } })
    await copies()
    await page.waitForTimeout(200)
    const paused = await snapshot()
    await page.waitForTimeout(250)
    const stillPaused = await snapshot()
    assert.equal(
      stillPaused.frames,
      paused.frames,
      'Paused Source keeps producing without explicit demand'
    )
    assert.equal(
      stillPaused.finalFrames,
      paused.finalFrames,
      'Paused adapter keeps ticking/rendering'
    )
    const beforeSeek = await copies()
    await configure({ gradient: { uTime: 6.25 } })
    const afterSeek = await copies()
    assert.notDeepEqual(
      afterSeek.views.map((item) => item.hash),
      beforeSeek.views.map((item) => item.hash),
      'Explicit paused seek did not change actual output'
    )
    await page.evaluate(() => {
      const f = window.packedGradientFixture
      f.resizeIdentity = f.contexts.get('source').renderer
    })
    await configure({ width: 300, height: 180, pixelDensity: 1.5 })
    const resized = await snapshot()
    assert.equal(resized.width, 450)
    assert.equal(resized.height, 270)
    assert.equal(
      await page.evaluate(() => {
        const f = window.packedGradientFixture
        return f.resizeIdentity === f.contexts.get('source').renderer
      }),
      true,
      'Source resize recreated its renderer'
    )
    await copies()
    const variants = []
    for (const shader of ['defaults', 'positionMix', 'cosmic', 'glass'])
      for (const type of ['plane', 'sphere', 'waterPlane']) {
        await configure({ gradient: { shader, type, animate: 'off' } })
        variants.push({ shader, type, copies: await copies() })
      }
    const presetNames = await page.evaluate(() =>
      Object.keys(window.packedGradientFixture.presets)
    )
    assert.equal(presetNames.length, 10)
    const presets = []
    for (const name of presetNames) {
      const props = await page.evaluate(
        (name) => window.packedGradientFixture.presets[name].props,
        name
      )
      await configure({ gradient: { ...props, animate: 'off' } })
      presets.push({ name, copies: await copies() })
    }
    await configure({ gradient: { grain: 'on' } })
    const grainCopies = await copies()
    const environments = []
    for (const envPreset of ['city', 'dawn', 'lobby']) {
      await configure({ gradient: { lightType: 'env', envPreset } })
      assert.equal(
        await page.evaluate(
          () =>
            window.packedGradientFixture.contexts.get('source').environmentState
              .status
        ),
        'ready'
      )
      environments.push({ envPreset, copies: await copies() })
    }
    const generation = (await snapshot()).source.generation
    await page.evaluate(() =>
      window.packedGradientFixture.configure({ views: false })
    )
    await page.waitForFunction(
      () => window.packedGradientFixture.source.demand.visibleViews === 0,
      null,
      { timeout }
    )
    await page.evaluate(() =>
      window.packedGradientFixture.configure({ producer: false })
    )
    await page.waitForFunction(
      () => window.packedGradientFixture.source.state.status === 'absent',
      null,
      { timeout }
    )
    await page.evaluate(() =>
      window.packedGradientFixture.configure({ producer: true, views: true })
    )
    await ready()
    assert.ok((await snapshot()).source.generation > generation)
    await copies()
    // Real public GPUDevice.destroy / WEBGL_lose_context, never synthetic events.
    const lossBackend = await page.evaluate(() => {
      const f = window.packedGradientFixture
      const context = f.contexts.get('canvas'),
        renderer = context.renderer
      f.lossContext = context
      f.lossRenderer = renderer
      if (renderer.backend.isWebGPUBackend) {
        if (!renderer.backend.device)
          throw new Error(
            'No actual GPUDevice for selected WebGPU loss qualification'
          )
        renderer.backend.device.destroy()
        return 'webgpu'
      }
      const extension = renderer.getContext().getExtension('WEBGL_lose_context')
      if (!extension)
        throw new Error(
          'Real WEBGL_lose_context unavailable; selected loss acceptance remains unmet'
        )
      f.lossExtension = extension
      extension.loseContext()
      return 'webgl2'
    })
    await page.waitForFunction(
      () =>
        window.packedGradientFixture.stats.rendererStates.some(
          (state) => state.status === 'lost'
        ),
      null,
      { timeout }
    )
    assert.equal(
      (await snapshot()).source.status,
      'ready',
      'Canvas loss corrupted independent Source renderer'
    )
    if (lossBackend === 'webgl2') {
      await page.evaluate(() =>
        window.packedGradientFixture.lossExtension.restoreContext()
      )
      await page.waitForFunction(
        () => {
          const f = window.packedGradientFixture,
            context = f.contexts.get('canvas')
          return (
            context?.rendererState.status === 'ready' &&
            context.renderer !== f.lossRenderer
          )
        },
        null,
        { timeout }
      )
    }
    const lossErrors = (await snapshot()).errors
    assert.equal(lossErrors.length, 1, 'Loss callback was absent or duplicated')
    assert.equal(lossErrors[0].code, 'context-lost')
    acceptedErrorCount = lossErrors.length
    await page.evaluate(() => {
      const f = window.packedGradientFixture
      f.retiredContexts = [...f.contexts.values()]
      f.configure({ mounted: false })
    })
    await page.waitForFunction(
      () => {
        const f = window.packedGradientFixture
        return (
          f.contexts.size === 0 &&
          f.source.state.status === 'absent' &&
          f.retiredContexts.every(
            (context) => context.rendererState.status === 'disposed'
          )
        )
      },
      null,
      { timeout }
    )
    const retiredGeneration = (await snapshot()).source.generation
    await page.evaluate(() =>
      window.packedGradientFixture.configure({ mounted: true })
    )
    await ready()
    assert.ok((await snapshot()).source.generation > retiredGeneration)
    const remountedCopies = await copies()
    await page.evaluate(() => {
      const f = window.packedGradientFixture
      f.retiredContexts = [...f.contexts.values()]
      f.unmount()
    })
    await page.waitForFunction(
      () => {
        const f = window.packedGradientFixture
        return (
          f.contexts.size === 0 &&
          f.retiredContexts.every(
            (context) => context.rendererState.status === 'disposed'
          )
        )
      },
      null,
      { timeout }
    )
    const terminal = await page.evaluate(() => {
      const f = window.packedGradientFixture
      f.dispose()
      return f.snapshot()
    })
    assert.equal(terminal.source.status, 'disposed')
    assert.deepEqual(terminal.demand, { visibleViews: 0, pendingFrames: 0 })
    assert.equal(terminal.independent.status, 'disposed')
    assert.deepEqual(terminal.errors, lossErrors)
    assert.deepEqual(pageErrors, [])
    checkpoint()
    const actualBackend = inspected.find(
      (item) => item.name === 'source'
    )?.backend
    assert.ok(['webgpu', 'webgl2'].includes(actualBackend))
    for (const item of inspected)
      assert.equal(
        item.backend,
        actualBackend,
        'Canvas and Source selected different actual backends'
      )
    assert.deepEqual(
      cell.retirement,
      frameworkRetirementMetadata(cell.kind),
      `${cell.id}: runtime requires the complete current retirement manifest`
    )
    const nativeRetirement = await qualifyNativeRetirement(page, {
      framework: cell.kind,
      baseURL: cell.baseURL,
      actualBackend,
      preference: backend,
      timeoutMs: timeout,
    })
    checkpoint()
    assert.equal(
      nativeRetirement.status,
      'passed',
      JSON.stringify(nativeRetirement)
    )
    return {
      id: cell.id,
      backend: inspected,
      initial,
      firstCopies,
      paused,
      resized,
      variants,
      presets,
      grainCopies,
      environments,
      lossBackend,
      lossErrors,
      remountedCopies,
      terminal,
      nativeRetirement,
      passed: true,
    }
  } finally {
    page.off('pageerror', onError)
  }
}

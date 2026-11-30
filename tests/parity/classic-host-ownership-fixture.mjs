// Preparation only. No installs, subprocesses, builds, servers or browser work.
// The parent owns acquisition, the independent installed consumer and the output.
import { createHash } from 'node:crypto'
import {
  mkdir,
  readFile,
  readdir,
  realpath,
  stat,
  symlink,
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

const json = (value) => JSON.stringify(value, null, 2) + '\n'
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const inside = (parent, child) => {
  const path = relative(parent, child)
  return (
    !path || (!isAbsolute(path) && path !== '..' && !path.startsWith('../'))
  )
}

export async function prepareClassicHostOwnershipFixture({
  directory,
  repoRoot,
  installedConsumerRoot,
  framework,
} = {}) {
  for (const [name, value] of Object.entries({
    directory,
    repoRoot,
    installedConsumerRoot,
  }))
    if (typeof value !== 'string' || !value)
      throw Error(name + ' is a required path')
  if (!['react', 'svelte', 'vue'].includes(framework))
    throw Error('framework must be react, svelte or vue')
  const root = await realpath(resolve(repoRoot))
  const consumer = await realpath(resolve(installedConsumerRoot))
  if (inside(root, consumer) || inside(consumer, root))
    throw Error('Consumer must be independent of the checkout')
  const modules = await realpath(join(consumer, 'node_modules'))
  if (!inside(consumer, modules) || !(await stat(modules)).isDirectory())
    throw Error('Consumer must own its installed node_modules')
  async function futurePath(path) {
    try {
      return await realpath(path)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return join(await futurePath(dirname(path)), basename(path))
    }
  }
  const output = await futurePath(resolve(directory))
  if (
    output === '/' ||
    [root, consumer].some(
      (path) => inside(path, output) || inside(output, path)
    )
  )
    throw Error(
      'Output must be outside and disjoint from checkout and installed consumer'
    )
  const names = [
    'vite',
    'three',
    '@shadergradient/core',
    '@shadergradient/' + framework,
    ...(framework === 'react'
      ? ['react', 'react-dom', '@react-three/fiber']
      : framework === 'vue'
        ? ['vue', '@tresjs/core']
        : [
            'svelte',
            '@threlte/core',
            '@sveltejs/vite-plugin-svelte',
            '@shadergradient/three',
          ]),
  ]
  const artifacts = {}
  // Resolve the declared public browser/import exports, without importing the SDK
  // or executing the installed consumer. This is not Node ESM resolution evidence.
  const conditions = new Set([
    'browser',
    'import',
    'default',
    ...(framework === 'svelte' ? ['svelte'] : []),
  ])
  function select(value) {
    if (typeof value === 'string') return value
    if (Array.isArray(value))
      throw Error(
        'Ambiguous export array is unsupported by this bounded preparer'
      )
    if (value && typeof value === 'object')
      for (const [condition, entry] of Object.entries(value))
        if (conditions.has(condition)) {
          const result = select(entry)
          if (result) return result
        }
    return null
  }
  for (const name of names) {
    const packageRoot = await realpath(join(modules, name))
    if (!inside(consumer, packageRoot) || inside(root, packageRoot))
      throw Error('Installed package escaped consumer: ' + name)
    const manifestPath = join(packageRoot, 'package.json')
    const manifestBytes = await readFile(manifestPath)
    const manifest = JSON.parse(manifestBytes)
    if (manifest.name !== name || typeof manifest.version !== 'string')
      throw Error('Wrong installed manifest: ' + name)
    const exported = manifest.exports
    const main =
      exported === undefined
        ? (manifest.module ?? manifest.main)
        : select(
            typeof exported === 'object' &&
              exported !== null &&
              Object.hasOwn(exported, '.')
              ? exported['.']
              : exported
          )
    if (typeof main !== 'string' || !main)
      throw Error('No supported public entry: ' + name)
    const entry = await realpath(resolve(packageRoot, main))
    if (!inside(packageRoot, entry))
      throw Error('Public entry escaped package: ' + name)
    const bytes = await readFile(entry)
    artifacts[name] = {
      version: manifest.version,
      packageRoot,
      manifestPath,
      manifestSHA256: sha256(manifestBytes),
      entry,
      entrySHA256: sha256(bytes),
      entryBytes: bytes.length,
      resolution:
        'declared public browser/import export; svelte condition when applicable',
    }
    if (name === 'vite') {
      const bin =
        typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.vite
      if (!bin) throw Error('Installed Vite CLI missing')
      artifacts[name].bin = await realpath(resolve(packageRoot, bin))
      artifacts[name].binSHA256 = sha256(await readFile(artifacts[name].bin))
    }
  }
  const source = fileURLToPath(import.meta.url)
  const sourceBytes = await readFile(source)
  const configSource = `import { defineConfig } from 'vite'\n${
    framework === 'svelte'
      ? "import { svelte } from '@sveltejs/vite-plugin-svelte'\n"
      : ''
  }export default defineConfig({ root: ${JSON.stringify(
    output
  )}, appType: 'mpa', cacheDir: '.vite', plugins: [${
    framework === 'svelte' ? 'svelte({ configFile: false })' : ''
  }], resolve: { dedupe: ['three', 'react', 'react-dom', 'vue', 'svelte'] }, server: { host: '127.0.0.1', strictPort: true, fs: { strict: true, allow: ${JSON.stringify(
    [output, consumer]
  )} } } })\n`
  const files = {
    'package.json': json({
      name: 'owned-classic-' + framework + '-host-proof',
      private: true,
      type: 'module',
    }),
    'index.html':
      '<!doctype html><html lang="en"><meta charset="utf-8"><link rel="icon" href="data:,"><title>Classic host ownership</title><style>body{margin:0;background:#111827;color:white}#app{width:480px;height:320px;position:relative}canvas{display:block;width:100%;height:100%}</style><body><main id="app" aria-label="Actual native classic host"></main><pre id="status" role="status">Starting native host</pre><script type="module" src="/main.js"></script></body></html>\n',
    'vite.config.mjs': configSource,
    'runtime.js': `import * as THREE from 'three'\nimport { OrbitControls } from 'three/addons/controls/OrbitControls.js'\nimport metadata from './metadata.json'\nexport const runtime = (${createClassicRuntime.toString()})(THREE, OrbitControls, metadata)\n`,
    'main.js':
      framework === 'react'
        ? reactSource()
        : framework === 'vue'
          ? vueSource()
          : svelteEntry(),
    ...(framework === 'svelte'
      ? { 'App.svelte': svelteApp(), 'HostScene.svelte': svelteScene() }
      : {}),
  }
  const metadata = {
    fixtureVersion: 1,
    framework,
    installedConsumerRoot: consumer,
    artifacts,
    source: { path: source, sha256: sha256(sourceBytes) },
    sources: Object.entries(files).map(([path, value]) => ({
      path,
      bytes: Buffer.byteLength(value),
      sha256: sha256(value),
    })),
    mode:
      framework === 'react'
        ? 'preserved-root-managed-composition-under-native-Fiber'
        : framework === 'vue'
          ? 'repaired-root-borrowed-Tres-implicit-external'
          : 'native-explicit-external-under-classic-Threlte',
    observations:
      'Original WebGLRenderer OWN instance dispose/forceContextLoss/render methods are observed before the renderer is returned to the framework and before SDK mount. All wrappers call through, preserving receiver, arguments, return/promise and errors. Native GL draws, linked programs, exact sibling crops and rendered resource disposal are observed.',
    failure:
      'HOST_CALLBACK_RENDER_FAILURE is an explicitly labeled direct native CONTROL. SCHEDULED_HOST_CALLBACK_RENDER_FAILURE throws the original caller Error from scene.onBeforeRender during the supported framework custom-render dispatch with live SDK meshes. Caller error handling records failed/not-ready until explicit recovery; no compile/device-loss/HDR/SDK-initialization failure is claimed.',
    scheduler:
      'Whole exercised framework frame begins before temporal subscribers: Fiber addEffect/addAfterEffect around its sole root; Tres earliest onBeforeRender/latest onRender around useLoop.render; Threlte before-main/after-render stages around renderStage useTask with autoRender=false. Native entries are attributed to one host dispatch; startup and direct CONTROL are separate. No independent app RAF or dependency-housekeeping claim.',
    hdr: {
      used: false,
      reason:
        '3d lighting and genuine host callback render failure; no HDR bytes/downloads are needed',
    },
    dependencyReuse:
      'Only app/test-consumer sources authored here; symlink to independent installed consumer node_modules; no SDK copies or source aliases',
    limitations: [
      'Temporary scoped instrumentation, not a universal GPU leak or hardware proof.',
      'React legacy root legitimately controls camera pose/helpers; only after-mount camera identity, host survival and conditional foreign assignments are asserted, not modern external nonmutation.',
      'Repaired Vue borrowed root defaults to its actual external path; no invented managed mode without SDK Canvas.',
      'Only geometry/material identities observed on real rendered SDK meshes are inventoried; no unobserved allocation is counted as zero.',
      'Native renderer.render identity is the render sentinel; no claim of reading a private Tres selected-render-function getter.',
    ],
  }
  await mkdir(output, { recursive: true })
  if ((await readdir(output)).length)
    throw Error('Owned output must be empty; never overwrite a consumer')
  for (const [name, content] of Object.entries({
    ...files,
    'metadata.json': json(metadata),
  }))
    await writeFile(join(output, name), content, { flag: 'wx' })
  await symlink(modules, join(output, 'node_modules'), 'dir')
  return {
    directory: output,
    entry: join(output, 'index.html'),
    config: join(output, 'vite.config.mjs'),
    metadata: join(output, 'metadata.json'),
    command: {
      executable: process.execPath,
      args: [
        artifacts.vite.bin,
        output,
        '--config',
        join(output, 'vite.config.mjs'),
        '--host',
        '127.0.0.1',
        '--strictPort',
      ],
      cwd: consumer,
      requiredExtraArgs: ['--port', 'PARENT_SELECTED_PORT'],
    },
    cleanup: {
      ownedDirectory: output,
      borrowedDependencyDirectory: modules,
      order: [
        'await window.__classicHost.retire()',
        'await window.__classicHost.observeQuiescence()',
        'await window.__classicHost.restore()',
        'close owned pages',
        'stop parent Vite process',
        'remove owned directory without traversing borrowed node_modules',
      ],
    },
    executed: [],
  }
}

// Serialized into app-only runtime.js; no closures or private SDK surfaces.
function createClassicRuntime(THREE, OrbitControls, metadata) {
  const rows = [],
    errors = [],
    restorations = [],
    patches = [],
    callbackFailures = [],
    scheduledFailures = [],
    ids = new WeakMap(),
    resourceMap = new WeakMap(),
    meshMap = new WeakMap()
  let nextId = 0,
    renderer,
    scene,
    binding,
    controls,
    foreign,
    retiring = false,
    retired = false,
    restored = false,
    activeMesh = null,
    retirement,
    retirementBoundary,
    disposalOwner = 'outside-retirement',
    activeDispatch = null,
    controlDepth = 0,
    pendingFailure = null,
    hostFog = null,
    quiescence = null
  const id = (value) => {
    if (!value || !['object', 'function'].includes(typeof value)) return null
    if (!ids.has(value)) ids.set(value, ++nextId)
    return ids.get(value)
  }
  const scheduler = {
    authority: 'framework-custom-render-callback',
    enabled: false,
    callbacks: 0,
    dispatches: 0,
    completed: 0,
    failed: 0,
    noOutputDispatches: 0,
    outsideDispatchEntries: 0,
    startupEntries: 0,
    controlEntries: 0,
    multipleEntryDispatches: 0,
    retiredCallbacks: 0,
    status: 'starting',
    latest: null,
  }
  const disposalOwners = {
    'outside-retirement': 0,
    'framework-retirement': 0,
    'caller-fallback': 0,
  }
  const native = {
    renderer: null,
    observerInstalled: false,
    originalMethods: {},
    disposeCalls: 0,
    disposeReturns: 0,
    disposeSettled: 0,
    disposeRejected: 0,
    disposeThrew: 0,
    forceLossCalls: 0,
    forceLossReturns: 0,
    renderCalls: 0,
    renderReturns: 0,
    renderThrew: 0,
    lastThrowError: null,
    glDraws: 0,
    screenReturns: 0,
    siblingDraws: [0, 0],
    gradientDraws: 0,
    latest: null,
    webgl2: null,
  }
  const camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 100)
  camera.position.set(0, 0, 8)
  camera.lookAt(0, 0, 0)
  const environment = new THREE.DataTexture(
    new Uint8Array([
      60, 90, 120, 255, 160, 90, 60, 255, 80, 110, 70, 255, 110, 80, 150, 255,
    ]),
    2,
    2
  )
  environment.mapping = THREE.EquirectangularReflectionMapping
  environment.needsUpdate = true
  const siblings = ['#ff2038', '#20ff50'].map((color, index) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      })
    )
    mesh.name = 'classic-host-sibling-' + index
    mesh.renderOrder = 10000
    mesh.frustumCulled = false
    return mesh
  })
  function report(error, origin) {
    if (errors.length < 32)
      errors.push({
        origin,
        message: String(error?.message ?? error),
        name: error?.name ?? null,
        code: error?.code ?? null,
      })
  }
  function patch(object, key, make, label) {
    const descriptor = Object.getOwnPropertyDescriptor(object, key)
    const original = object[key]
    if (typeof original !== 'function')
      throw Error('Actual callable unavailable: ' + label)
    if (
      descriptor &&
      (!('value' in descriptor) ||
        (!descriptor.writable && !descriptor.configurable))
    )
      throw Error('Actual callable cannot be observed: ' + label)
    const wrapper = make(original)
    const installed = descriptor
      ? { ...descriptor, value: wrapper }
      : {
          value: wrapper,
          configurable: true,
          writable: true,
          enumerable: false,
        }
    Object.defineProperty(object, key, installed)
    patches.push({ object, key, descriptor, wrapper, label })
    return wrapper
  }
  function observeResource(object, role) {
    if (resourceMap.has(object)) return resourceMap.get(object)
    const row = {
      id: id(object),
      role,
      type: object.type,
      calls: 0,
      returns: 0,
      threw: 0,
      events: 0,
      method: typeof object.dispose === 'function' ? id(object.dispose) : null,
    }
    if (!row.method) throw Error('Unknown original disposal: ' + role)
    resourceMap.set(object, row)
    rows.push(row)
    patch(
      object,
      'dispose',
      (original) =>
        function (...args) {
          row.calls++
          try {
            const value = Reflect.apply(original, this, args)
            row.returns++
            return value
          } catch (error) {
            row.threw++
            throw error
          }
        },
      role + ':' + row.id + '.dispose'
    )
    const listener = () => {
      row.events++
    }
    object.addEventListener('dispose', listener)
    listeners.push(() => object.removeEventListener('dispose', listener))
    return row
  }
  const listeners = []
  for (const [index, mesh] of siblings.entries()) {
    observeResource(mesh.geometry, 'host-sibling-' + index + '-geometry')
    observeResource(mesh.material, 'host-sibling-' + index + '-material')
  }
  observeResource(environment, 'host-environment')
  if (typeof camera.dispose === 'function')
    observeResource(camera, 'host-camera')
  function hookMesh(mesh, sibling = -1) {
    if (meshMap.has(mesh)) return
    const row = {
      id: id(mesh),
      sibling,
      draws: 0,
      linkedDraws: 0,
      geometry: null,
      material: null,
    }
    meshMap.set(mesh, row)
    meshes.push(row)
    patch(
      mesh,
      'onBeforeRender',
      (original) =>
        function (...args) {
          const value = Reflect.apply(original, this, args)
          activeMesh = row
          return value
        },
      'mesh:' + row.id + '.onBeforeRender'
    )
    patch(
      mesh,
      'onAfterRender',
      (original) =>
        function (...args) {
          try {
            return Reflect.apply(original, this, args)
          } finally {
            if (activeMesh === row) activeMesh = null
          }
        },
      'mesh:' + row.id + '.onAfterRender'
    )
  }
  const meshes = []
  function inventory() {
    scene.traverse((object) => {
      if (!object.isMesh) return
      const sibling = siblings.indexOf(object)
      hookMesh(object, sibling)
      if (sibling >= 0) return
      const row = meshMap.get(object)
      if (object.geometry)
        row.geometry = observeResource(object.geometry, 'sdk-geometry').id
      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material]
      row.material = materials
        .filter(Boolean)
        .map((material) => observeResource(material, 'sdk-material').id)
    })
  }
  function crop(gl, x, y) {
    const width = 16,
      height = 16,
      bytes = new Uint8Array(width * height * 4)
    gl.readPixels(x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    let hash = 2166136261,
      nonzeroRGB = 0,
      opaque = 0
    const sums = [0, 0, 0, 0]
    for (let offset = 0; offset < bytes.length; offset += 4) {
      if (bytes[offset] || bytes[offset + 1] || bytes[offset + 2]) nonzeroRGB++
      if (bytes[offset + 3] === 255) opaque++
      for (let channel = 0; channel < 4; channel++) {
        sums[channel] += bytes[offset + channel]
        hash = Math.imul(hash ^ bytes[offset + channel], 16777619)
      }
    }
    return {
      x,
      y,
      width,
      height,
      hash: (hash >>> 0).toString(16),
      nonzeroRGB,
      opaque,
      meanRGBA: sums.map((value) => value / (width * height)),
      bytes: Array.from(bytes),
    }
  }
  const position = new THREE.Vector3(),
    edge = new THREE.Vector3()
  function positionSiblings(activeCamera) {
    activeCamera.updateMatrixWorld()
    for (const [index, mesh] of siblings.entries()) {
      const x = index === 0 ? -0.68 : 0.68
      position.set(x, 0.65, 0).unproject(activeCamera)
      edge.set(x + 0.16, 0.65, 0).unproject(activeCamera)
      mesh.position.copy(position)
      mesh.quaternion.copy(activeCamera.quaternion)
      mesh.scale.setScalar(position.distanceTo(edge) * 2)
      mesh.updateMatrixWorld()
    }
  }
  function createRenderer(canvas) {
    if (renderer) throw Error('Host renderer already exists')
    const context = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: true,
    })
    native.webgl2 =
      typeof WebGL2RenderingContext === 'function' &&
      context instanceof WebGL2RenderingContext
    if (!native.webgl2)
      throw Object.assign(Error('Actual WebGL2 context unavailable'), {
        code: 'webgl2-unavailable',
      })
    renderer = new THREE.WebGLRenderer({
      canvas,
      context,
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: true,
    })
    native.renderer = id(renderer)
    const gl = renderer.getContext()
    let renderDepth = 0
    for (const method of ['dispose', 'forceContextLoss', 'render']) {
      const descriptor = Object.getOwnPropertyDescriptor(renderer, method)
      if (!descriptor?.value)
        throw Error(
          'Expected original WebGLRenderer OWN instance method: ' + method
        )
      native.originalMethods[method] = {
        id: id(descriptor.value),
        own: true,
        configurable: descriptor.configurable,
        enumerable: descriptor.enumerable,
        writable: descriptor.writable,
      }
    }
    patch(
      renderer,
      'dispose',
      (original) =>
        function (...args) {
          native.disposeCalls++
          disposalOwners[disposalOwner]++
          try {
            const value = Reflect.apply(original, this, args)
            native.disposeReturns++
            if (value && typeof value.then === 'function')
              value.then(
                () => {
                  native.disposeSettled++
                },
                () => {
                  native.disposeRejected++
                }
              )
            else native.disposeSettled++
            return value
          } catch (error) {
            native.disposeThrew++
            throw error
          }
        },
      'host-renderer.dispose'
    )
    patch(
      renderer,
      'forceContextLoss',
      (original) =>
        function (...args) {
          native.forceLossCalls++
          const value = Reflect.apply(original, this, args)
          native.forceLossReturns++
          return value
        },
      'host-renderer.forceContextLoss'
    )
    for (const method of [
      'drawArrays',
      'drawElements',
      'drawArraysInstanced',
      'drawElementsInstanced',
    ])
      patch(
        gl,
        method,
        (original) =>
          function (...args) {
            const value = Reflect.apply(original, this, args)
            native.glDraws++
            try {
              if (activeMesh) {
                activeMesh.draws++
                const program = gl.getParameter(gl.CURRENT_PROGRAM)
                if (program && gl.getProgramParameter(program, gl.LINK_STATUS))
                  activeMesh.linkedDraws++
                if (activeMesh.sibling >= 0)
                  native.siblingDraws[activeMesh.sibling]++
                else native.gradientDraws++
              }
            } catch (error) {
              report(error, 'native draw observation')
            }
            return value
          },
        'host-gl.' + method
      )
    patch(
      renderer,
      'render',
      (original) =>
        function (...args) {
          native.renderCalls++
          const hostRenderer = this === renderer
          if (controlDepth) scheduler.controlEntries++
          else if (activeDispatch) {
            // A synchronous offscreen pass belongs to its enclosing render.
            if (
              !hostRenderer ||
              renderDepth === 0 ||
              renderer.getRenderTarget() === null
            )
              activeDispatch.nativeEntries++
          } else if (scheduler.enabled) scheduler.outsideDispatchEntries++
          else scheduler.startupEntries++
          const before = native.glDraws,
            beforeGradientDraws = native.gradientDraws
          const previousMesh = activeMesh
          try {
            if (scene && args[0] === scene) {
              inventory()
              positionSiblings(args[1])
            }
          } catch (error) {
            report(error, 'native render entry observation')
          }
          activeMesh = null
          if (hostRenderer) renderDepth++
          try {
            const value = Reflect.apply(original, this, args)
            native.renderReturns++
            try {
              if (
                scene &&
                args[0] === scene &&
                renderer.getRenderTarget() === null &&
                !gl.isContextLost() &&
                gl.getParameter(gl.FRAMEBUFFER_BINDING) === null &&
                native.glDraws > before
              ) {
                const width = gl.drawingBufferWidth,
                  height = gl.drawingBufferHeight
                if (width >= 64 && height >= 64) {
                  native.screenReturns++
                  native.latest = {
                    sequence: native.screenReturns,
                    dispatch: activeDispatch?.id ?? null,
                    foreignCalls: foreign?.calls ?? 0,
                    fog: fogFacts(),
                    gradientCrop: crop(
                      gl,
                      Math.floor(width / 2) - 8,
                      Math.floor(height / 2) - 8
                    ),
                    renderer: id(renderer),
                    scene: id(scene),
                    camera: id(args[1]),
                    width,
                    height,
                    nativeDraws: native.glDraws - before,
                    nativeGradientDraws:
                      native.gradientDraws - beforeGradientDraws,
                    contextLost: gl.isContextLost(),
                    crops: [0.16, 0.84].map((x) =>
                      crop(
                        gl,
                        Math.floor(width * x) - 8,
                        Math.floor(height * 0.825) - 8
                      )
                    ),
                    glError: gl.getError(),
                  }
                }
              }
            } catch (error) {
              report(error, 'native completed-render observation')
            }
            return value
          } catch (error) {
            native.renderThrew++
            native.lastThrowError = id(error)
            throw error
          } finally {
            if (hostRenderer) renderDepth--
            activeMesh = previousMesh
          }
        },
      'host-renderer.render'
    )
    controls = new OrbitControls(camera, canvas)
    controls.enabled = false
    observeResource(controls, 'host-controls')
    native.observerInstalled = true
    return renderer
  }
  // These callbacks run on the framework's own driver, not an app RAF. The
  // native observer, rather than a fixture increment, counts every render entry.
  function beginDispatch() {
    scheduler.callbacks++
    if (retired) {
      scheduler.retiredCallbacks++
      return false
    }
    if (!binding || scheduler.status === 'failed') return false
    const dispatch = {
      id: ++scheduler.dispatches,
      nativeEntries: 0,
      sequenceBefore: native.screenReturns,
      sequenceAfter: null,
      screenSequence: null,
      ready: false,
      foreignCallsBefore: foreign?.calls ?? 0,
      foreignCallsAfter: null,
      status: 'rendering',
    }
    if (activeDispatch) throw Error('Reentrant host scheduler dispatch')
    activeDispatch = dispatch
    scheduler.status = 'rendering'
  }
  function endDispatch() {
    const dispatch = activeDispatch
    if (!dispatch) return
    dispatch.sequenceAfter = native.screenReturns
    dispatch.foreignCallsAfter = foreign?.calls ?? 0
    // A framework tick can close without rendering this root.
    if (dispatch.nativeEntries > 1) scheduler.multipleEntryDispatches++
    scheduler.latest = dispatch
    activeDispatch = null
  }
  function dispatchRender() {
    const dispatch = activeDispatch
    if (!dispatch || scheduler.status === 'failed') return false
    try {
      renderer.render(scene, binding.camera())
      const frame = native.latest
      if (
        !frame ||
        frame.dispatch !== dispatch.id ||
        frame.sequence <= dispatch.sequenceBefore ||
        frame.sequence !== native.screenReturns ||
        frame.glError !== 0 ||
        frame.contextLost !== false ||
        dispatch.nativeEntries !== 1
      ) {
        dispatch.status = 'no-output'
        scheduler.noOutputDispatches++
        scheduler.status = 'awaiting-output'
        return false
      }
      dispatch.screenSequence = frame.sequence
      dispatch.ready = true
      dispatch.status = 'completed'
      scheduler.completed++
      scheduler.status = 'ready'
      return true
    } catch (error) {
      dispatch.status = 'failed'
      scheduler.failed++
      scheduler.status = 'failed'
      if (!pendingFailure || error !== pendingFailure.error) throw error
      const receipt = pendingFailure.receipt
      receipt.caughtError = id(error)
      receipt.nativeThrowError = native.lastThrowError
      receipt.nativeCalls = native.renderCalls - pendingFailure.calls
      receipt.nativeThrows = native.renderThrew - pendingFailure.throws
      receipt.screenSequenceAfter = native.screenReturns
      receipt.dispatch = dispatch.id
      receipt.code = 'renderer'
      receipt.status = 'failed'
      receipt.ready = false
      scheduledFailures.push(receipt)
      pendingFailure.resolve(structuredClone(receipt))
      return false
    } finally {
      if (dispatch.status === 'failed') endDispatch()
    }
  }
  function fogFacts() {
    const fog = scene?.fog
    return fog
      ? {
          id: id(fog),
          type: fog.isFogExp2 ? 'FogExp2' : 'Fog',
          color: fog.color.toArray(),
          density: fog.density ?? null,
          near: fog.near ?? null,
          far: fog.far ?? null,
        }
      : null
  }
  function bind(value) {
    if (binding) throw Error('Host binding already exists')
    binding = value
    scene = value.scene
    scheduler.enabled = true
    if (value.renderer !== renderer)
      throw Error('Framework replaced actual host renderer')
    if (typeof scene.dispose === 'function')
      observeResource(scene, 'host-scene')
    scene.environment = environment
    scene.add(...siblings)
    binding.setControls(controls)
    binding.invalidate()
  }
  function facts() {
    return {
      renderer: id(renderer),
      scene: id(scene),
      camera: id(binding?.camera()),
      environment: id(scene?.environment),
      controls: id(binding?.controls()),
      controlsObject: id(binding?.controls()?.object),
      controlsEnabled: binding?.controls()?.enabled,
      cameraPose: binding?.camera()
        ? {
            position: binding.camera().position.toArray(),
            quaternion: binding.camera().quaternion.toArray(),
            fov: binding.camera().fov,
            zoom: binding.camera().zoom,
            near: binding.camera().near,
            far: binding.camera().far,
          }
        : null,
      render: id(renderer?.render),
      fog: fogFacts(),
      toneMapping: renderer?.toneMapping ?? null,
      outputColorSpace: renderer?.outputColorSpace ?? null,
      siblings: siblings.map((mesh) => ({
        id: id(mesh),
        parent: id(mesh.parent),
        geometry: id(mesh.geometry),
        material: id(mesh.material),
      })),
    }
  }
  function liveSDKMeshes() {
    const values = []
    scene?.traverse((object) => {
      if (object.isMesh && !siblings.includes(object)) values.push(id(object))
    })
    return values
  }
  function snapshot() {
    return {
      fixtureVersion: 1,
      framework: metadata.framework,
      metadata,
      bound: Boolean(binding),
      retiring,
      retired,
      restored,
      scheduler: structuredClone({
        ...scheduler,
        activeDispatch: activeDispatch?.id ?? null,
      }),
      foreign: foreign
        ? { render: id(foreign.wrapper), calls: foreign.calls }
        : null,
      scheduledFailures: structuredClone(scheduledFailures),
      quiescence: structuredClone(quiescence),
      disposalOwners: structuredClone(disposalOwners),
      retirementBoundary,
      contextLost: renderer ? renderer.getContext().isContextLost() : null,
      facts: facts(),
      native: structuredClone(native),
      liveSDKMeshes: liveSDKMeshes(),
      meshes: structuredClone(meshes),
      resources: structuredClone(rows),
      callbackFailures: structuredClone(callbackFailures),
      errors: [...errors],
      restorations: [...restorations],
    }
  }
  async function foreignAssignments() {
    if (!binding || foreign || retiring)
      throw Error('Foreign assignment unavailable')
    const nextCamera = binding.camera().clone()
    nextCamera.position.set(0.2, 0.1, 8)
    nextCamera.lookAt(0, 0, 0)
    const nextEnvironment = environment.clone()
    nextEnvironment.needsUpdate = true
    const nextControls = new OrbitControls(nextCamera, renderer.domElement)
    nextControls.enabled = false
    observeResource(nextEnvironment, 'host-foreign-environment')
    observeResource(nextControls, 'host-foreign-controls')
    if (typeof nextCamera.dispose === 'function')
      observeResource(nextCamera, 'host-foreign-camera')
    const descriptor = Object.getOwnPropertyDescriptor(renderer, 'render'),
      previous = renderer.render
    const wrapper = function (...args) {
      foreign.calls++
      return Reflect.apply(previous, this, args)
    }
    foreign = {
      camera: nextCamera,
      environment: nextEnvironment,
      controls: nextControls,
      descriptor,
      previous,
      wrapper,
      calls: 0,
    }
    Object.defineProperty(renderer, 'render', { ...descriptor, value: wrapper })
    scene.environment = nextEnvironment
    binding.setCamera(nextCamera)
    binding.setControls(nextControls)
    binding.invalidate()
    return facts()
  }
  function failHostCallback() {
    if (!binding || retiring || !liveSDKMeshes().length)
      throw Error('Failure requires live SDK mesh on the borrowed host')
    const descriptor = Object.getOwnPropertyDescriptor(scene, 'onBeforeRender'),
      original = scene.onBeforeRender
    const error = new Error(
      'HOST_CALLBACK_RENDER_FAILURE: caller-owned scene callback'
    )
    const receipt = {
      kind: 'HOST_CALLBACK_RENDER_FAILURE',
      classification: 'CONTROL-only-not-integration-failure',
      renderer: id(renderer),
      scene: id(scene),
      sdkMeshes: liveSDKMeshes(),
      originalError: id(error),
      caughtError: null,
      nativeThrowError: null,
      callbackCalls: 0,
      callbackReceiver: null,
      callbackArguments: null,
      returned: false,
      descriptorRestored: false,
      screenSequenceBefore: native.screenReturns,
      screenSequenceAfter: null,
    }
    const calls = native.renderCalls,
      throws = native.renderThrew
    const wrapper = function (...args) {
      Reflect.apply(original, this, args)
      receipt.callbackCalls++
      receipt.callbackReceiver = id(this)
      receipt.callbackArguments = args.slice(0, 3).map(id)
      throw error
    }
    Object.defineProperty(
      scene,
      'onBeforeRender',
      descriptor
        ? { ...descriptor, value: wrapper }
        : { configurable: true, writable: true, value: wrapper }
    )
    try {
      controlDepth++
      renderer.render(scene, binding.camera())
      receipt.returned = true
    } catch (caught) {
      receipt.caughtError = id(caught)
    } finally {
      controlDepth--
      if (
        Object.getOwnPropertyDescriptor(scene, 'onBeforeRender')?.value ===
        wrapper
      ) {
        if (descriptor)
          Object.defineProperty(scene, 'onBeforeRender', descriptor)
        else Reflect.deleteProperty(scene, 'onBeforeRender')
      }
      receipt.descriptorRestored = descriptorEqual(
        Object.getOwnPropertyDescriptor(scene, 'onBeforeRender'),
        descriptor
      )
      receipt.nativeCalls = native.renderCalls - calls
      receipt.nativeThrows = native.renderThrew - throws
      receipt.nativeThrowError = native.lastThrowError
      receipt.screenSequenceAfter = native.screenReturns
      callbackFailures.push(receipt)
      binding.invalidate()
    }
    return structuredClone(receipt)
  }
  function failScheduledHostCallback() {
    if (!binding || retiring || pendingFailure || !liveSDKMeshes().length)
      throw Error('Scheduled failure requires a live SDK mesh and healthy host')
    const descriptor = Object.getOwnPropertyDescriptor(scene, 'onBeforeRender')
    const original = scene.onBeforeRender
    const error = new Error(
      'SCHEDULED_HOST_CALLBACK_RENDER_FAILURE: caller-owned scene callback'
    )
    const receipt = {
      kind: 'SCHEDULED_HOST_CALLBACK_RENDER_FAILURE',
      renderer: id(renderer),
      scene: id(scene),
      sdkMeshes: liveSDKMeshes(),
      originalError: id(error),
      caughtError: null,
      nativeThrowError: null,
      callbackCalls: 0,
      callbackReceiver: null,
      callbackArguments: null,
      descriptorRestored: false,
      screenSequenceBefore: native.screenReturns,
      screenSequenceAfter: null,
      dispatch: null,
      status: 'armed',
      ready: false,
    }
    const wrapper = function (...args) {
      Reflect.apply(original, this, args)
      receipt.callbackCalls++
      receipt.callbackReceiver = id(this)
      receipt.callbackArguments = args.slice(0, 3).map(id)
      throw error
    }
    const completion = new Promise((resolve) => {
      pendingFailure = {
        descriptor,
        wrapper,
        error,
        receipt,
        resolve,
        calls: native.renderCalls,
        throws: native.renderThrew,
      }
    })
    Object.defineProperty(
      scene,
      'onBeforeRender',
      descriptor
        ? { ...descriptor, value: wrapper }
        : { configurable: true, writable: true, value: wrapper }
    )
    binding.invalidate()
    return completion
  }
  function recoverHostCallback() {
    if (!pendingFailure) throw Error('No scheduled callback failure to recover')
    const { descriptor, wrapper, receipt } = pendingFailure
    if (
      Object.getOwnPropertyDescriptor(scene, 'onBeforeRender')?.value ===
      wrapper
    ) {
      if (descriptor) Object.defineProperty(scene, 'onBeforeRender', descriptor)
      else Reflect.deleteProperty(scene, 'onBeforeRender')
    }
    receipt.descriptorRestored = descriptorEqual(
      Object.getOwnPropertyDescriptor(scene, 'onBeforeRender'),
      descriptor
    )
    if (!receipt.descriptorRestored)
      throw Error('Caller scene callback was replaced during failure')
    pendingFailure = null
    scheduler.status = 'recovering'
    binding.invalidate()
    return snapshot()
  }
  function setFog(enabled) {
    if (!binding || retiring) throw Error('Fog edit requires a live host')
    hostFog ??= new THREE.FogExp2('#1234ff', 2)
    scene.fog = enabled ? hostFog : null
    binding.invalidate()
    return snapshot()
  }
  function workCounters() {
    return {
      renderCalls: native.renderCalls,
      glDraws: native.glDraws,
      screenReturns: native.screenReturns,
      callbacks: scheduler.callbacks,
      dispatches: scheduler.dispatches,
      retiredCallbacks: scheduler.retiredCallbacks,
      activeDispatch: activeDispatch?.id ?? null,
    }
  }
  async function observeQuiescence() {
    if (!retired || restored)
      throw Error(
        'Observe quiescence after retirement, before restoring probes'
      )
    if (activeDispatch)
      throw Error('Framework retirement left an active host frame dispatch')
    const before = workCounters(),
      started = performance.now()
    await new Promise((resolve) => setTimeout(resolve, 275))
    const after = workCounters()
    quiescence = { before, after, durationMs: performance.now() - started }
    return snapshot()
  }
  async function retire() {
    if (retirement) return retirement
    retirement = (async () => {
      retiring = true
      if (pendingFailure) recoverHostCallback()
      retirementBoundary = {
        disposeCalls: native.disposeCalls,
        forceLossCalls: native.forceLossCalls,
        resources: rows
          .filter((row) => row.role.startsWith('host-'))
          .map((row) => ({ id: row.id, calls: row.calls })),
      }
      let first
      disposalOwner = 'framework-retirement'
      try {
        if (api.adapter.unmount) await api.adapter.unmount()
      } catch (error) {
        first = error
        report(error, 'framework retirement')
      }
      // Only the known supplied-renderer Fiber contract permits caller fallback.
      // Missing Threlte/Tres disposal remains a qualification failure, not a repair.
      disposalOwner = 'caller-fallback'
      try {
        if (
          metadata.framework === 'react' &&
          renderer &&
          native.disposeCalls === 0
        )
          await renderer.dispose()
      } catch (error) {
        first ??= error
        report(error, 'caller renderer retirement')
      }
      disposalOwner = 'outside-retirement'
      for (const object of [
        environment,
        foreign?.environment,
        camera,
        foreign?.camera,
        scene,
        ...siblings.flatMap((mesh) => [mesh.geometry, mesh.material]),
      ].filter((value) => value && resourceMap.has(value))) {
        try {
          if (resourceMap.get(object).calls === 0) object.dispose()
        } catch (error) {
          first ??= error
          report(error, 'caller resource retirement')
        }
      }
      for (const control of [controls, foreign?.controls].filter(Boolean)) {
        try {
          if (resourceMap.get(control).calls === 0) control.dispose()
        } catch (error) {
          first ??= error
          report(error, 'caller controls retirement')
        }
      }
      for (const mesh of siblings) mesh.removeFromParent()
      retired = true
      if (first) throw first
      return snapshot()
    })()
    return retirement
  }
  function descriptorEqual(a, b) {
    if (!a || !b) return a === b
    return [
      'configurable',
      'enumerable',
      'writable',
      'value',
      'get',
      'set',
    ].every((key) => a[key] === b[key])
  }
  function restore() {
    if (restored) return snapshot()
    if (!retired) throw Error('Restore only after awaited caller retirement')
    if (foreign) {
      const current = Object.getOwnPropertyDescriptor(renderer, 'render')
      if (current?.value === foreign.wrapper)
        Object.defineProperty(renderer, 'render', foreign.descriptor)
      else
        restorations.push({
          label: 'caller foreign render',
          restored: false,
          reason: 'newer descriptor retained',
        })
    }
    for (const entry of [...patches].reverse()) {
      const current = Object.getOwnPropertyDescriptor(entry.object, entry.key)
      if (current?.value !== entry.wrapper) {
        restorations.push({
          label: entry.label,
          restored: false,
          reason: 'newer descriptor retained',
        })
        continue
      }
      if (entry.descriptor)
        Object.defineProperty(entry.object, entry.key, entry.descriptor)
      else Reflect.deleteProperty(entry.object, entry.key)
      restorations.push({
        label: entry.label,
        restored: descriptorEqual(
          Object.getOwnPropertyDescriptor(entry.object, entry.key),
          entry.descriptor
        ),
      })
    }
    for (const remove of listeners.reverse()) remove()
    restored = true
    return snapshot()
  }
  const api = {
    metadata,
    camera,
    createRenderer,
    bind,
    report,
    snapshot,
    dispatchRender,
    beginDispatch,
    endDispatch,
    adapter: {},
    gradientProps: {
      animate: 'off',
      uTime: 2,
      lightType: '3d',
      grain: 'off',
      shader: 'defaults',
      type: 'plane',
      positionX: 0,
      positionY: 0,
      positionZ: 0,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      cDistance: 8,
      enableTransition: false,
      toggleAxis: false,
    },
    async mountGradient(props = {}) {
      if (retiring) throw Error('Retiring host')
      await api.adapter.setGradient(true, { ...api.gradientProps, ...props })
      binding.invalidate()
      return snapshot()
    },
    async removeGradient() {
      if (retiring) throw Error('Retiring host')
      await api.adapter.setGradient(false)
      binding.invalidate()
      return snapshot()
    },
    foreignAssignments,
    failHostCallback,
    failScheduledHostCallback,
    recoverHostCallback,
    setFog,
    observeQuiescence,
    request() {
      binding.invalidate()
      return snapshot()
    },
    retire,
    restore,
  }
  return api
}

function reactSource() {
  return String.raw`import React, { useLayoutEffect, useState } from 'react'
import { createRoot, unmountComponentAtNode, useThree, useFrame, addEffect, addAfterEffect, extend } from '@react-three/fiber'
import * as THREE from 'three'
import { runtime } from './runtime.js'
import { ShaderGradient } from '@shadergradient/react'
const e = React.createElement
extend(THREE)
const target = document.getElementById('app'), canvas = document.createElement('canvas')
target.append(canvas)
window.__classicHost = runtime
try {
  const renderer = runtime.createRenderer(canvas)
  const root = createRoot(canvas)
  await root.configure({ gl: renderer, camera: runtime.camera, dpr: 1, frameloop: 'always', flat: true, size: { width: 480, height: 320, top: 0, left: 0 } })
  class Boundary extends React.Component {
    state = { failed: false }
    static getDerivedStateFromError() { return { failed: true } }
    componentDidCatch(error) { runtime.report(error, 'React SDK boundary') }
    render() { return this.state.failed ? null : this.props.children }
  }
  function Host() {
    const native = useThree(), [gradient, setGradient] = useState(null)
    useFrame(() => runtime.dispatchRender(), 1)
    useLayoutEffect(() => {
      runtime.bind({ renderer: native.gl, scene: native.scene, camera: () => native.get().camera, setCamera: camera => native.set({ camera }), controls: () => native.get().controls, setControls: controls => native.set({ controls }), invalidate: native.invalidate })
      const before = addEffect(() => runtime.beginDispatch())
      const after = addAfterEffect(() => runtime.endDispatch())
      runtime.adapter.setGradient = async (value, props) => { setGradient(value ? props : null) }
      return () => { before(); after() }
    }, [])
    return gradient ? e(Boundary, null, e(ShaderGradient, gradient)) : null
  }
  runtime.adapter.unmount = () => new Promise(resolve => unmountComponentAtNode(canvas, resolve))
  root.render(e(Host))
} catch (error) { runtime.report(error, 'React bootstrap') }
`
}
function vueSource() {
  return String.raw`import { createApp, defineComponent, h, nextTick, onMounted, shallowRef, markRaw, unref } from 'vue'
import { TresCanvas, useTresContext, useLoop } from '@tresjs/core'
import { ShaderGradient } from '@shadergradient/vue'
import { NoToneMapping } from 'three'
import { runtime } from './runtime.js'
window.__classicHost = runtime
const gradient = shallowRef(null)
const Host = defineComponent({ setup() {
  const native = useTresContext()
  const loop = useLoop()
  loop.onBeforeRender(() => runtime.beginDispatch(), -Number.MAX_SAFE_INTEGER)
  // Tres 5.10.1 hooks invoke subscribers synchronously; close only after the
  // whole driver callback, including other useLoop instances, has returned.
  loop.onRender(() => queueMicrotask(() => runtime.endDispatch()), Number.MAX_SAFE_INTEGER)
  loop.render(notifySuccess => { if (runtime.dispatchRender()) notifySuccess() })
  onMounted(() => runtime.bind({ renderer: native.renderer.instance, scene: native.scene.value, camera: () => native.camera.activeCamera.value, setCamera: camera => native.camera.registerCamera(markRaw(camera), true), controls: () => native.controls.value, setControls: controls => { native.controls.value = markRaw(controls) }, invalidate: () => native.renderer.invalidate() }))
  return () => gradient.value ? h(ShaderGradient, { ...gradient.value, onError: error => runtime.report(error, 'Vue SDK error') }) : null
} })
const App = defineComponent({ setup() { return () => h(TresCanvas, { renderer: ({ canvas }) => markRaw(runtime.createRenderer(unref(canvas))), camera: markRaw(runtime.camera), dpr: 1, renderMode: 'always', toneMapping: NoToneMapping, enableProvideBridge: true }, { default: () => h(Host) }) } })
const app = createApp(App)
app.config.errorHandler = error => runtime.report(error, 'Vue framework error')
runtime.adapter.setGradient = async (value, props) => { gradient.value = value ? props : null; await nextTick() }
runtime.adapter.unmount = async () => { app.unmount(); await nextTick() }
try { app.mount(document.getElementById('app')) } catch (error) { runtime.report(error, 'Vue bootstrap') }
`
}
function svelteEntry() {
  return String.raw`import { mount, unmount, tick } from 'svelte'
import App from './App.svelte'
import { runtime } from './runtime.js'
window.__classicHost = runtime
try {
  const app = mount(App, { target: document.getElementById('app'), props: { runtime } })
  runtime.adapter.unmount = async () => { await unmount(app); await tick() }
} catch (error) { runtime.report(error, 'Svelte bootstrap') }
`
}
function svelteApp() {
  return String.raw`<script>
  import { Canvas } from '@threlte/core'
  import { NoToneMapping } from 'three'
  import { untrack } from 'svelte'
  import HostScene from './HostScene.svelte'
  let { runtime } = $props()
  const session = untrack(() => runtime)
</script>
<Canvas createRenderer={session.createRenderer} renderMode="always" autoRender={false} dpr={1} toneMapping={NoToneMapping} shadows={false}>
  <HostScene runtime={session} />
</Canvas>
`
}
function svelteScene() {
  return String.raw`<script>
  import { T, useThrelte, useTask, useStage } from '@threlte/core'
  import { ShaderGradient } from '@shadergradient/svelte'
  import { onMount, tick, untrack } from 'svelte'
  let { runtime } = $props()
  const session = untrack(() => runtime)
  const native = useThrelte()
  let gradient = $state.raw(null)
  const beforeMain = useStage('classic-host-before-main', { before: native.mainStage })
  const afterRender = useStage('classic-host-after-render', { after: native.renderStage })
  useTask(() => session.beginDispatch(), { stage: beforeMain, autoInvalidate: false })
  useTask(() => session.endDispatch(), { stage: afterRender, autoInvalidate: false })
  useTask(() => session.dispatchRender(), { stage: native.renderStage, after: native.autoRenderTask, autoInvalidate: false })
  let controls
  onMount(() => {
    session.bind({ renderer: native.renderer, scene: native.scene, camera: () => native.camera.current, setCamera: camera => native.camera.set(camera), controls: () => controls, setControls: value => { controls = value }, invalidate: native.invalidate })
    session.adapter.setGradient = async (value, props) => { gradient = value ? props : null; await tick() }
  })
</script>
<T is={session.camera} makeDefault dispose={false} />
{#if gradient}
  <ShaderGradient {...gradient} mode="external" onError={error => session.report(error, 'Svelte SDK error')} />
{/if}
`
}

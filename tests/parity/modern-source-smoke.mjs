// Preparation only. The parent owns installs/builds/servers/browser qualification.
// Only public packed Core/Three/framework entries enter the independent consumer.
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
import {
  neutralSourceFixtureDTO,
  copySourceLoan,
} from './source-fixture-templates.mjs'
import { createRetirementFixtureFiles } from './native-retirement-fixtures.mjs'
import { frameworkConsumerCells, frameworkPins } from './package-consumers.mjs'

const json = (value) => JSON.stringify(value, null, 2) + '\n'
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const usage =
  'node tests/parity/modern-source-smoke.mjs --out EMPTY_OUTSIDE_REPO --core CORE.tgz --engine ENGINE.tgz --framework vue|react --vue VUE.tgz|--react REACT.tgz --hdr-dir ACTUAL_HDR_DIR --env-base-path /hdr/ [--react-version 18.3.1|19.0.0|19.2.0] [--vue-peer-cell current|lower (Vue only; default current)]'

export async function prepareModernSourceConsumer(argv) {
  const keys = [
    '--out',
    '--core',
    '--engine',
    '--vue',
    '--react',
    '--react-version',
    '--vue-peer-cell',
    '--framework',
    '--hdr-dir',
    '--env-base-path',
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
      throw Error(usage)
    args.set(key, value)
  }
  const framework = args.get('--framework')
  if (!['vue', 'react'].includes(framework)) throw Error(usage)
  for (const key of [
    '--out',
    '--core',
    '--engine',
    '--framework',
    '--hdr-dir',
    '--env-base-path',
    '--' + framework,
  ])
    if (!args.has(key)) throw Error('Missing ' + key + '\n' + usage)
  const reactVersion = args.get('--react-version') ?? '18.3.1'
  if (
    !['18.3.1', '19.0.0', '19.2.0'].includes(reactVersion) ||
    (framework !== 'react' && args.has('--react-version'))
  )
    throw Error(usage)
  const vuePeerCell = args.get('--vue-peer-cell') ?? 'current'
  if (
    !['current', 'lower'].includes(vuePeerCell) ||
    (framework !== 'vue' && args.has('--vue-peer-cell'))
  )
    throw Error(usage)
  // Reuse the canonical public WebGPU consumer policy, never legacy/root pins.
  const vueCell =
    framework === 'vue'
      ? frameworkConsumerCells.find(
          (cell) =>
            cell.id ===
            (vuePeerCell === 'current' ? 'modern-vue' : 'modern-vue-floor')
        )
      : undefined
  if (
    framework === 'vue' &&
    (!vueCell || vueCell.kind !== 'vue' || vueCell.entry !== 'webgpu')
  )
    throw Error('Missing canonical Vue WebGPU peer cell: ' + vuePeerCell)
  const vuePins = vueCell ? frameworkPins(vueCell) : undefined
  const fiberVersion =
    reactVersion === '18.3.1'
      ? '8.18.0'
      : reactVersion === '19.0.0'
        ? '9.0.4'
        : '9.8.2'
  const workspace = await realpath(
    resolve(dirname(fileURLToPath(import.meta.url)), '../..')
  )
  async function futurePath(path) {
    try {
      return await realpath(path)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return join(await futurePath(dirname(path)), basename(path))
    }
  }
  const output = await futurePath(resolve(args.get('--out'))),
    relation = relative(workspace, output)
  if (
    !relation ||
    relation === '..' ||
    workspace.startsWith(output + '/') ||
    (!relation.startsWith('../') && !isAbsolute(relation))
  )
    throw Error('Use an empty parent-owned output outside the repository')
  const envBasePath = args.get('--env-base-path').replace(/\/+$/, '') + '/'
  if (
    !envBasePath.startsWith('/') ||
    envBasePath.startsWith('//') ||
    /[\\?#%]/.test(envBasePath) ||
    envBasePath.split('/').some((part) => part === '..' || part === '.')
  )
    throw Error(
      'HDR base must be root-relative without traversal, query, encoding or fragment'
    )
  function manifest(bytes, input) {
    const tar = gunzipSync(bytes, { maxOutputLength: 128 * 1024 * 1024 })
    let result
    for (let offset = 0; offset + 512 <= tar.length; ) {
      const header = tar.subarray(offset, offset + 512)
      if (header.every((byte) => byte === 0)) break
      const text = (start, end) =>
        header.subarray(start, end).toString('utf8').replace(/\0.*$/s, '')
      const size = parseInt(text(124, 136).trim(), 8)
      const sum = header.reduce(
        (total, byte, index) =>
          total + (index >= 148 && index < 156 ? 32 : byte),
        0
      )
      if (
        !Number.isSafeInteger(size) ||
        size < 0 ||
        sum !== parseInt(text(148, 156).trim(), 8) ||
        offset + 512 + size > tar.length
      )
        throw Error('Invalid npm tar header: ' + input)
      const name = (text(345, 500) ? text(345, 500) + '/' : '') + text(0, 100)
      if (name === 'package/package.json') {
        if (result || ![0, 48].includes(header[156]))
          throw Error('Ambiguous npm manifest: ' + input)
        result = JSON.parse(
          tar.subarray(offset + 512, offset + 512 + size).toString('utf8')
        )
      }
      offset += 512 + Math.ceil(size / 512) * 512
    }
    if (!result || typeof result.version !== 'string')
      throw Error('Missing npm manifest: ' + input)
    return result
  }
  const names = {
      core: '@shadergradient/core',
      engine: '@shadergradient/three',
      [framework]: '@shadergradient/' + framework,
    },
    artifacts = {}
  for (const [key, name] of Object.entries(names)) {
    const input = await realpath(resolve(args.get('--' + key)))
    if (!(await stat(input)).isFile()) throw Error('Not a tarball: ' + input)
    const bytes = await readFile(input),
      packed = manifest(bytes, input),
      sha256 = hash(bytes)
    if (
      packed.name !== name ||
      !packed.exports?.['.'] ||
      (key === framework && !packed.exports?.['./webgpu'])
    )
      throw Error('Expected public package/export ' + name)
    artifacts[key] = {
      input,
      name,
      version: packed.version,
      sha256,
      filename: 'packed-' + key + '-' + sha256 + '.tgz',
    }
  }
  const hdrDir = await realpath(resolve(args.get('--hdr-dir'))),
    hdrAssets = []
  for (const name of ['city', 'dawn', 'lobby']) {
    const input = await realpath(join(hdrDir, name + '.hdr'))
    if (!(await stat(input)).isFile()) throw Error('Not an HDR file: ' + input)
    const bytes = await readFile(input)
    if (!/^#\?(?:RADIANCE|RGBE)/.test(bytes.subarray(0, 32).toString('ascii')))
      throw Error('Actual Radiance HDR required: ' + input)
    hdrAssets.push({
      input,
      filename: name + '.hdr',
      sha256: hash(bytes),
      bytes: bytes.length,
    })
  }
  const templates = await neutralSourceFixtureDTO()
  const retirementFiles = createRetirementFixtureFiles(framework)
  const retirementPages = Object.keys(retirementFiles).filter((name) =>
    name.endsWith('.html')
  )
  const dependencies = {
    ...(framework === 'vue'
      ? { vue: vuePins.vue, '@tresjs/core': vuePins['@tresjs/core'] }
      : {
          react: reactVersion,
          'react-dom': reactVersion,
          '@react-three/fiber': fiberVersion,
        }),
    three: framework === 'vue' ? vuePins.three : '0.186.1',
    'camera-controls': '2.9.0',
  }
  for (const [key, name] of Object.entries(names))
    dependencies[name] = 'file:./' + artifacts[key].filename
  const config = {
    fixtureRevision: 3,
    framework,
    ...(framework === 'react'
      ? { reactVersion, fiberVersion, reactMode: 'development-strict-effects' }
      : {
          vuePeerCell,
          vueVersion: vuePins.vue,
          tresVersion: vuePins['@tresjs/core'],
          peerPolicy: {
            source: 'tests/parity/package-consumers.mjs',
            cell: vueCell,
            export: 'frameworkPins',
            sha256: hash(
              await readFile(
                new URL('./package-consumers.mjs', import.meta.url)
              )
            ),
          },
        }),
    expectedPeers: Object.fromEntries(
      Object.entries(dependencies).filter(([name]) =>
        [
          'vue',
          '@tresjs/core',
          'react',
          'react-dom',
          '@react-three/fiber',
          'three',
        ].includes(name)
      )
    ),
    generatorSha256: hash(await readFile(fileURLToPath(import.meta.url))),
    templateSha256: hash(
      await readFile(new URL('./source-fixture-templates.mjs', import.meta.url))
    ),
    nativeGeneratorSha256: templates.nativeGeneratorSha256,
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
      extraAPI:
        framework === 'react'
          ? 'window.__ownedCanvasSpeculation'
          : 'window.__ownedVueListeners',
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
  const commands = [
    'bun install --linker isolated',
    'bun run build',
    'node server.mjs --port PORT',
  ]
  const files = {
    ...retirementFiles,
    'package.json': json({
      name: 'shadergradient-packed-modern-' + framework + '-source',
      private: true,
      type: 'module',
      packageManager: 'bun@1.4.4',
      scripts: {
        build:
          'vite build && vite build --ssr ssr-entry.js --outDir dist-server',
        serve: 'node server.mjs',
      },
      dependencies,
      devDependencies: { vite: '8.2.1' },
      overrides: dependencies,
    }),
    'fixture-config.json': json(config),
    'vite.config.mjs': viteSource(framework, retirementPages),
    'index.html':
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Packed public ' +
      framework +
      ' Source/View</title><!--app-head--><style>body{margin:0;background:#18202b;color:white;font:14px system-ui}header,nav{padding:12px}canvas{display:block}</style></head><body><div id="app" data-ssr="false"><!--app-html--></div><script id="fixture-state" type="application/json">null</script><script type="module" src="/entry-client.js"></script></body></html>\n',
    'model.js': templates.model,
    'runtime.js':
      "import { presets, resolveGradientSettings, resolveExternalSettings } from '@shadergradient/core'\nimport { config, canvasDefaults } from './model.js'\nexport const createRuntime = " +
      templates.runtime +
      '\n',
    'native.js':
      "export * from 'three/webgpu'\nexport { WebGLRenderer, MeshBasicMaterial, EventDispatcher } from 'three'\nexport { OrbitControls } from 'three/addons/controls/OrbitControls.js'\nexport { HDRLoader } from 'three/addons/loaders/HDRLoader.js'\nexport { default as CameraControls } from 'camera-controls'\n",
    'source-runtime.js':
      "import { Color } from 'three/webgpu'\nimport { createGradientSource as nativeFactory } from '@shadergradient/" +
      framework +
      "/webgpu'\nimport { createGradientSource as coreFactory } from '@shadergradient/core'\nconst fixtureFramework = " +
      JSON.stringify(framework) +
      '\nconst createNeutralSourceRuntime = ' +
      templates.sourceRuntime +
      '\nexport const createSourceRuntime = ' +
      createModernSourceRuntime.toString() +
      '\n',
    ...(framework === 'react'
      ? {
          'source-loan.js':
            'export const copySourceLoan = ' + copySourceLoan.toString() + '\n',
        }
      : {}),
    [framework === 'react' ? 'ReactApp.js' : 'VueApp.js']:
      framework === 'react' ? reactAppSource() : vueAppSource(),
    'entry-client.js':
      framework === 'react' ? reactClientSource() : clientSource(),
    'ssr-entry.js': framework === 'react' ? reactSSRSource() : ssrSource(),
    'server.mjs': templates.server,
    'preparation.json': json({
      kind: 'preparation-only',
      ...config,
      consumer: output,
      commands,
      peerQualification:
        'Before accepting install, parent must run the shared installed-peer gate over the actual isolated graph, validating required peers and optional-present peers against actual resolved provider versions/ranges. Bun install success alone is not strict-peer proof.',
      executed: [],
      routes: [
        '/?mode=source&framework=' + framework,
        '/?mode=source&framework=' + framework + '&backend=webgl2',
        ...(framework === 'react'
          ? [
              '/?mode=source&framework=react&reactRoot=client',
              '/?mode=source&framework=react&backend=webgl2&reactRoot=client',
            ]
          : []),
        '/__source_ssr_isolation',
        ...retirementPages.map((name) => '/' + name),
      ],
      api: 'window.__nativeSource',
      qualifier:
        'qualifyNativeSource(page,{framework:' +
        JSON.stringify(framework) +
        ',backend:"auto"|"webgl2",baseURL,expectedPeers:' +
        JSON.stringify(config.expectedPeers) +
        ',cases?:string[]}); any selected run remains partial',
      observations:
        'Real public useGradientCanvas plus native framework scene contexts and early forwarded native prototypes. Synchronous same-loan RGBA/original PNG center-cover oracles; no borrowed canvas retained.',
      modernOperations: [
        'setProducer(name,{source:"A"|"B"})',
        'styleView(name,patch)',
        'setNativeTransparent(name,boolean)',
        'armOutputTarget(name)',
        'probeConsumerThrow(name)',
        'probeReentrantView()',
        'versions()',
        ...(framework === 'react'
          ? [
              'startIndependentHost()',
              'drawIndependentHost()',
              'stopIndependentHost()',
              'probeHotCallbackTransition()',
              'probeNativeFailure("rebind"|"layout",timeoutMs)',
              'probePendingSourceUnmount(timeoutMs)',
            ]
          : [
              'probeWebGLRestoration(retainDemand,idleMs,timeoutMs) (forced webgl2)',
              'probeVuePaintedViewRecovery(timeoutMs,idleMs)',
            ]),
      ],
      inapplicable: [
        'Svelte rune-only native facade demand callback DOM probe: ' +
          framework +
          ' factory is a plain Core handle; components subscribe to Core. Never represented as passed.',
      ],
      ownership:
        'Fresh outside-repo output owns only copied tars/assets/generated files. Parent owns node_modules, builds, server, tabs and deletion. All probe leases/native state/descriptors/subtrees restored in finally; teardown releases gates before awaiting actual owned retirement.',
      limits:
        'Baseline source DTO: max8 pending, max16 retained captures, max16 megapixels/raster, finite capture timeout. No additional scheduler.',
      acceptance:
        'No install/build/runtime/graphics result asserted. Parent must run each actual backend and preserve failure receipts and original captures.',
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
    strictMode:
      framework === 'react'
        ? 'Actual development React/ReactDOM bundles: default StrictMode hydrateRoot retains SSR; explicit reactRoot=client uses createRoot. Dedicated client-root qualification requires observed effect setup-cleanup-setup and zero-demand native evidence, without assuming hydration replay.'
        : 'Not applicable: real Vue lifecycle remains unchanged.',
  })
  await mkdir(output, { recursive: true })
  if ((await readdir(output)).length)
    throw Error('Output must be empty; never overwrite a prepared consumer')
  for (const artifact of Object.values(artifacts))
    await copyFile(artifact.input, join(output, artifact.filename))
  await mkdir(join(output, 'public', envBasePath.slice(1)), { recursive: true })
  for (const asset of hdrAssets)
    await copyFile(
      asset.input,
      join(output, 'public', envBasePath.slice(1), asset.filename)
    )
  for (const [name, content] of Object.entries(files))
    await writeFile(join(output, name), content, { flag: 'wx' })
  return {
    prepared: output,
    framework,
    artifacts,
    dependencies,
    hdrAssets,
    commands,
    executed: [],
  }
}

function viteSource(framework, retirementPages) {
  return (
    'const fixtureFramework = ' +
    JSON.stringify(framework) +
    '\nconst retirementInputs = ' +
    JSON.stringify(['index.html', ...retirementPages]) +
    '\n' +
    String.raw`import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
const installedEntries = {}
function installed(name) {
  const specifier = name === '@shadergradient/' + fixtureFramework ? name + '/webgpu' : name
  const entryURL = import.meta.resolve(specifier)
  const entry = realpathSync(fileURLToPath(entryURL))
  let directory = dirname(entry)
  for (let count = 0; count < 16; count++, directory = dirname(directory)) {
    const manifestPath = resolve(directory, 'package.json')
    try {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (manifest.name === name) {
        installedEntries[name] = { specifier, entryURL, entry, manifest: realpathSync(manifestPath), version: manifest.version }
        return manifest.version
      }
    } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  throw Error('Cannot locate installed public package manifest: ' + name)
}
const packages = [...(fixtureFramework === 'react' ? ['react', 'react-dom', '@react-three/fiber'] : ['vue', '@tresjs/core']), 'three', '@shadergradient/core', '@shadergradient/three', '@shadergradient/' + fixtureFramework]
export default defineConfig(({ isSsrBuild }) => ({ appType: 'mpa', cacheDir: '.cache/vite', build: isSsrBuild ? {} : { rolldownOptions: { input: retirementInputs } }, ...(fixtureFramework === 'react' ? { define: { 'process.env.NODE_ENV': JSON.stringify('development') } } : {}), plugins: [{ name: 'packed-source-provenance', resolveId(id) { if (id === 'virtual:modern-source-versions') return '\0modern-source-versions' }, load(id) { if (id === '\0modern-source-versions') return 'export default ' + JSON.stringify(Object.fromEntries(packages.map(name => [name, installed(name)]))) }, generateBundle() { const ids = [...this.getModuleIds()]; this.emitFile({ type: 'asset', fileName: 'module-graph.json', source: JSON.stringify(ids, null, 2) }); this.emitFile({ type: 'asset', fileName: 'installed-entries.json', source: JSON.stringify(installedEntries, null, 2) }) } }], resolve: { dedupe: ['three', fixtureFramework, ...(fixtureFramework === 'react' ? ['react-dom', '@react-three/fiber'] : []), 'camera-controls'] }, ssr: { noExternal: ['@shadergradient/core', '@shadergradient/three', '@shadergradient/' + fixtureFramework, ...(fixtureFramework === 'react' ? ['react', 'react-dom', '@react-three/fiber'] : ['@tresjs/core'])] }, server: { host: '127.0.0.1', strictPort: true } }))
`
  )
}

function createModernSourceRuntime(base, initial) {
  const session = createNeutralSourceRuntime(base, initial)
  const snapshot = session.snapshot,
    teardown = session.teardown
  const restorations = new Map()
  let installedVersions = null,
    retired = false
  session.vueOps = null
  session.reactOps = null
  session.reactMount = null
  session.reactLifetime = {
    setups: 0,
    cleanups: 0,
    scenes: [],
    hostCreated: [],
  }
  session.reactSceneLifecycles = new Map()
  session.reactHotCallbacks = {
    active: false,
    revision: 0,
    armed: false,
    reports: 0,
    rows: [],
    transition: null,
    failure: null,
    cause: null,
  }
  for (const view of Object.values(session.model.views)) view.style = {}
  session.snapshot = () => {
    const result = snapshot()
    result.framework = fixtureFramework
    result.versions = installedVersions
    result.handles.A.factory = fixtureFramework
    if (fixtureFramework === 'react') {
      result.reactMount = session.reactMount && { ...session.reactMount }
      result.reactLifetime = structuredClone(session.reactLifetime)
    }
    result.protocolProbe = {
      applicable: false,
      active: false,
      reason:
        fixtureFramework + ' plain Core factory has no Svelte rune bridge',
    }
    return result
  }
  session.setVersions = (versions) => {
    installedVersions = { ...versions }
  }
  session.versions = () => installedVersions && { ...installedVersions }
  session.hotCallbackErrorIndices = (
    failure = session.reactHotCallbacks.failure,
    cause = session.reactHotCallbacks.cause
  ) =>
    base.raw.errors.flatMap((row, index) =>
      failure &&
      (row.error === failure ||
        row.error === cause ||
        row.error?.cause === cause)
        ? [index]
        : []
    )
  session.nativeFrameFacts = (frame) => {
    const record = base.raw.renderers.find(
      (row) => row.renderer.domElement === frame.canvas
    )
    if (!record) return null
    const observed = base
      .snapshot()
      .renderers.find((row) => row.id === record.id)
    return observed ? structuredClone(observed) : null
  }
  session.styleView = (name, patch) =>
    session.setView(name, {
      style: { ...session.model.views[name]?.style, ...patch },
    })
  session.setNativeTransparent = (name, enabled) => {
    const attached = [...base.raw.scenes.values()].find(
      (row) => row.sourceName === name
    )
    if (!attached) throw Error('No actual mounted source context: ' + name)
    const { renderer, scene } = attached
    let saved = restorations.get(renderer)
    if (enabled) {
      if (!saved) {
        const visible = []
        scene.traverse((object) => {
          if (object.isMesh || object.isLine)
            visible.push([object, object.visible])
        })
        saved = {
          visible,
          background: scene.background,
          color: renderer.getClearColor(new Color()),
          alpha: renderer.getClearAlpha(),
          autoClear: renderer.autoClear,
        }
        restorations.set(renderer, saved)
      }
      for (const [object] of saved.visible) object.visible = false
      scene.background = null
      renderer.autoClear = true
      renderer.setClearColor(0x000000, 0)
    } else if (saved) {
      for (const [object, visible] of saved.visible) object.visible = visible
      scene.background = saved.background
      renderer.autoClear = saved.autoClear
      renderer.setClearColor(saved.color, saved.alpha)
      restorations.delete(renderer)
    }
    attached.invalidate()
    return {
      rendererId:
        base.raw.renderers.find((row) => row.renderer === renderer)?.id ?? null,
      hiddenMeshes: saved?.visible.length ?? 0,
      clearAlpha: renderer.getClearAlpha(),
      canvas: {
        width: renderer.domElement.width,
        height: renderer.domElement.height,
      },
    }
  }
  session.probeReentrantView = () => {
    const operations =
      fixtureFramework === 'react' ? session.reactOps : session.vueOps
    if (!operations)
      throw Error('Actual ' + fixtureFramework + ' app has not mounted')
    return operations.probeReentrantView()
  }
  for (const method of [
    'startIndependentHost',
    'drawIndependentHost',
    'stopIndependentHost',
    'probeHotCallbackTransition',
    'probePendingSourceUnmount',
  ]) {
    session[method] = (...args) => {
      if (!session.reactOps) throw Error('Actual React app has not mounted')
      return session.reactOps[method](...args)
    }
  }
  session.probeVuePaintedViewRecovery = (...args) => {
    if (!session.vueOps) throw Error('Actual Vue app has not mounted')
    return session.vueOps.probePaintedViewRecovery(...args)
  }
  session.teardown = async () => {
    const failures = []
    try {
      if (!retired) {
        retired = true
        for (const [renderer, saved] of restorations) {
          try {
            for (const [object, visible] of saved.visible)
              object.visible = visible
            const attached = base.raw.scenes.get(renderer)
            if (attached) attached.scene.background = saved.background
            renderer.autoClear = saved.autoClear
            renderer.setClearColor(saved.color, saved.alpha)
          } catch (error) {
            failures.push(error)
            base.report(error, 'native transparent probe restoration')
          }
        }
      }
    } finally {
      restorations.clear()
      try {
        await teardown()
      } catch (error) {
        failures.push(error)
      }
    }
    if (failures.length)
      throw new AggregateError(
        failures,
        'Modern Source teardown retained original failures'
      )
    return session.snapshot()
  }
  return session
}

function vueAppSource() {
  return String.raw`import { defineComponent, h, shallowRef, onMounted, onBeforeUnmount, onErrorCaptured, nextTick, markRaw, render } from 'vue'
import { useTresContext } from '@tresjs/core'
import { ShaderGradientSource, ShaderGradientView, useGradientCanvas, createGradientSource } from '@shadergradient/vue/webgpu'
const Boundary = defineComponent({ props: ['runtime', 'name'], setup(props, { slots }) {
  const failure = shallowRef(null)
  onErrorCaptured(error => { props.runtime.report(error, 'actual Vue Source boundary ' + props.name); failure.value = error; return false })
  return () => failure.value ? h('pre', { 'data-source-error': props.name }, failure.value.stack ?? String(failure.value)) : slots.default?.()
} })
const SourceScene = defineComponent({ props: ['runtime', 'name'], setup(props) {
  const runtime = props.runtime, name = props.name, native = useTresContext(), lifecycle = useGradientCanvas()
  const objects = runtime.makeObjects()
  let detach
  onMounted(() => {
    const renderer = native.renderer.instance
    if (lifecycle.renderer !== renderer || lifecycle.canvas !== renderer.domElement) throw Error('Public Canvas/Tres contexts disagree on actual renderer/canvas')
    detach = runtime.attach(name, { renderer, scene: native.scene.value, camera: () => native.camera.activeCamera.value, invalidate: () => lifecycle.invalidate(), lifecycle, objects })
  })
  onBeforeUnmount(() => { detach?.(); objects.dispose() })
  return () => objects.objects.map(object => h('primitive', { key: object.uuid, object: markRaw(object), dispose: false }))
} })
const Producer = defineComponent({ props: ['runtime', 'name', 'producer'], setup(props) {
  const runtime = props.runtime, name = props.name
  let previousCanvas, previousSource, canvas
  const duplicateError = error => runtime.report(error, 'actual duplicate Source onError')
  return () => {
    const producer = props.producer
    if (!producer.mounted) return null
    const source = markRaw(runtime.handles[producer.source])
    const owner = producer.source
    if (previousCanvas !== producer.canvas || previousSource !== owner) {
      previousCanvas = producer.canvas
      previousSource = owner
      canvas = { ...previousCanvas, onRendererState: state => runtime.producerState(owner, state), onError: error => runtime.producerError(owner, 'canvas', error) }
    }
    return [h(Boundary, { key: 'primary', runtime, name }, { default: () => h(ShaderGradientSource, { 'data-source-producer': name, source, gradient: producer.gradient, canvas, width: producer.width, height: producer.height, pixelDensity: producer.pixelDensity, maxDimension: producer.maxDimension, onError: error => runtime.producerError(owner, 'source', error) }, { default: () => h(SourceScene, { key: owner, runtime, name: owner }), fallback: ({ state }) => h('div', { 'data-source-producer-fallback': name, 'data-fallback': state.status }, state.status) }) }), producer.duplicate ? h(Boundary, { key: 'duplicate', runtime, name: 'duplicate-' + name }, { default: () => h(ShaderGradientSource, { 'data-source-duplicate': name, source, gradient: producer.gradient, canvas: producer.canvas, onError: duplicateError }) }) : null]
  }
} })
export const VueApp = defineComponent({ props: ['runtime'], setup(props) {
  const runtime = props.runtime, revision = shallowRef(0), hydrated = shallowRef(false), observed = new Map()
  const watchView = (node, name) => {
    const previous = observed.get(name)
    if (previous?.node === node) return
    previous?.lease.destroy()
    observed.delete(name)
    if (node) observed.set(name, { node, lease: runtime.observeView(node, name) })
  }
  onMounted(() => {
    runtime.adapter.render = () => { revision.value++ }
    runtime.adapter.flush = nextTick
    const disconnect = runtime.mountObservers()
    runtime.vueDisconnect = disconnect
    runtime.vueOps = { async probeReentrantView() {
      const A = runtime.handles.A, B = runtime.handles.B, C = markRaw(createGradientSource({ label: 'same-label' }))
      const container = document.createElement('div'), producer = document.createElement('div')
      container.style.cssText = 'position:fixed;left:0;top:800px;width:300px;height:150px'
      document.body.append(container, producer)
      const original = A.attachView, descriptor = Object.getOwnPropertyDescriptor(A, 'attachView')
      let armed = false, reentered = false, releaseCalls = 0, publications = 0, unsubscribe, request, loan = null
      const bind = source => render(h(ShaderGradientView, { source, style: { width: '100%', height: '100%' } }, { fallback: ({ state }) => h('span', { 'data-reentrant-fallback': state.status }, state.status) }), container)
      const forwarded = function(visible) {
        const lease = Reflect.apply(original, this, [visible])
        let released = false
        return { setVisible: value => lease.setVisible(value), release() {
          if (released) return
          released = true
          releaseCalls++
          try { lease.release() } finally { if (armed) { armed = false; reentered = true; bind(C) } }
        } }
      }
      try {
        Object.defineProperty(A, 'attachView', { configurable: true, writable: true, value: forwarded })
        render(h(ShaderGradientSource, { source: C, gradient: runtime.model.producers.A.gradient, canvas: runtime.model.producers.A.canvas, width: 300, height: 150, onError: error => runtime.report(error, 'reentrant C Source') }), producer)
        bind(A)
        await nextTick()
        armed = true
        bind(B)
        await nextTick()
        const deadline = performance.now() + 15000
        // Initial loading/generation notifications replace View's subscription.
        // Establish the real surviving/copied C binding before installing the
        // independent oracle, exactly as the neutral capture API does.
        while ((C.state.status !== 'ready' || C.demand.pendingFrames !== 0 || container.querySelector('[data-reentrant-fallback]')) && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25))
        const initialC = { state: { ...C.state }, demand: { ...C.demand }, fallback: !!container.querySelector('[data-reentrant-fallback]') }
        unsubscribe = C.subscribeFrames((frame, token) => {
          publications++
          const canvas = container.querySelector('canvas')
          if (loan || !canvas?.width || !canvas?.height) return
          const reference = document.createElement('canvas')
          reference.width = canvas.width; reference.height = canvas.height
          const context = reference.getContext('2d')
          if (!context) throw Error('Real reentrant C reference Canvas2D is unavailable')
          const sourceAspect = frame.width / frame.height, targetAspect = canvas.width / canvas.height
          const width = sourceAspect > targetAspect ? frame.height * targetAspect : frame.width
          const height = sourceAspect > targetAspect ? frame.height : frame.width / targetAspect
          context.drawImage(frame.canvas, (frame.width - width) / 2, (frame.height - height) / 2, width, height, 0, 0, canvas.width, canvas.height)
          const expected = context.getImageData(0, 0, canvas.width, canvas.height).data
          const actual = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
          let changedChannels = 0, maximum = 0
          for (let offset = 0; offset < expected.length; offset++) {
            const delta = Math.abs(expected[offset] - actual[offset])
            if (delta) changedChannels++
            maximum = Math.max(maximum, delta)
          }
          loan = { generation: token.generation, sequence: frame.sequence, width: frame.width, height: frame.height, synchronous: true, renderer: runtime.nativeFrameFacts(frame), changedChannels, maximum, originalReferencePNG: reference.toDataURL('image/png'), originalViewPNG: canvas.toDataURL('image/png') }
          unsubscribe()
        })
        request = C.requestFrame()
        while (!loan && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25))
        const canvas = container.querySelector('canvas')
        let nonzeroAlpha = null
        if (canvas?.width && canvas?.height) {
          const bytes = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
          nonzeroAlpha = 0
          for (let offset = 3; offset < bytes.length; offset += 4) if (bytes[offset]) nonzeroAlpha++
        }
        return { reentered, releaseCalls, publications, initialC, loan, state: { ...C.state }, demand: { ...C.demand }, canvas: canvas ? { width: canvas.width, height: canvas.height, nonzeroAlpha, png: canvas.toDataURL('image/png') } : null, B: { ...B.demand } }
      } finally {
        armed = false
        const failures = []
        for (const cleanup of [
          () => render(null, container), () => render(null, producer),
          () => unsubscribe?.(), () => request?.release(), () => C.dispose(),
          () => { if (A.attachView === forwarded) { if (descriptor) Object.defineProperty(A, 'attachView', descriptor); else delete A.attachView } },
          () => container.remove(), () => producer.remove(),
        ]) {
          try { cleanup() } catch (error) { failures.push(error); runtime.report(error, 'reentrant View probe cleanup') }
        }
        if (failures.length) throw new AggregateError(failures, 'Reentrant View probe cleanup failed')
      }
    }, async probePaintedViewRecovery(timeoutMs, idleMs) {
      const source = markRaw(createGradientSource({ label: 'caller-painted-View' }))
      const container = document.createElement('div'), input = document.createElement('canvas')
      container.style.cssText = 'position:fixed;left:0;top:800px;width:150px;height:90px'
      document.body.append(container)
      input.width = 64
      input.height = 64
      let token
      return runtime.scopedSourceProbe(async () => {
        const context = input.getContext('2d')
        if (!context) throw Error('Caller-owned Canvas2D is unavailable')
        const frame = { canvas: input, width: input.width, height: input.height, sequence: 0 }
        const demand = [], publications = [], received = []
        let invalidations = 0
        const paint = color => {
          context.fillStyle = color
          context.fillRect(0, 0, frame.width, frame.height)
          frame.sequence++
          publications.push({ color, sequence: frame.sequence,
            accepted: source.publishFrame(token, frame), generation: token.generation })
        }
        token = source.attachProducer({
          onDemandChange(value) { demand.push({ ...value }) },
          invalidate() { invalidations++ },
        })
        const marker = Object.assign(new Error('Deliberate caller producer error with reentrant painted recovery'), { code: 'renderer' })
        render(h(ShaderGradientView, { source, style: { width: '100%', height: '100%' }, onError(error) {
          received.push(error === marker)
          if (error === marker && received.length === 1) paint('#0000ff')
          else if (error !== marker) runtime.report(error, 'actual Vue painted View error')
        } }, { fallback: ({ state }) => h('span', { 'data-paint-fallback': state.status }, state.status) }), container)
        const facts = () => {
          const canvas = container.querySelector('canvas')
          const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
          const colors = { red: 0, blue: 0, other: 0 }
          for (let offset = 0; offset < data.length; offset += 4) {
            if (data[offset] === 255 && data[offset + 1] === 0 && data[offset + 2] === 0 && data[offset + 3] === 255) colors.red++
            else if (data[offset] === 0 && data[offset + 1] === 0 && data[offset + 2] === 255 && data[offset + 3] === 255) colors.blue++
            else colors.other++
          }
          return { state: { ...source.state }, demand: { ...source.demand }, colors,
            width: canvas.width, height: canvas.height, invalidations, sequence: frame.sequence,
            fallback: !!container.querySelector('[data-paint-fallback]'), png: canvas.toDataURL('image/png') }
        }
        await runtime.waitForProbe(() => source.demand.visibleViews === 1 && source.demand.pendingFrames > 0,
          'real Vue View demands a caller canvas', timeoutMs)
        paint('#ff0000')
        await nextTick()
        const before = facts(), demandStart = demand.length
        const acceptedError = source.setProducerState(token, { status: 'error', error: marker })
        const during = facts()
        await nextTick()
        await new Promise(resolve => setTimeout(resolve, idleMs))
        return { before, during, after: facts(), acceptedError, publications, received,
          original: { code: marker.code, message: marker.message, stack: marker.stack },
          afterErrorDemand: demand.slice(demandStart), callerOwnedCanvas2D: true }
      }, [
        () => render(null, container),
        () => { if (token) source.detachProducer(token) },
        () => source.dispose(),
        () => container.remove(),
      ])
    } }
    hydrated.value = true
  })
  onBeforeUnmount(() => {
    for (const row of observed.values()) row.lease.destroy()
    observed.clear()
    runtime.vueDisconnect?.()
    delete runtime.vueDisconnect
    runtime.vueOps = null
    runtime.adapter.render = undefined
    runtime.adapter.flush = undefined
  })
  return () => {
    void revision.value
    const model = runtime.model
    return h('main', null, [h('header', { 'data-source-surface': 'public' }, [h('h1', null, 'Packed public Vue Source / View')]), ...['A', 'B'].map(name => {
      const handle = runtime.handles[name]
      return h('output', { key: 'display-' + name, 'data-source-handle': name, 'data-source-factory': name, 'data-native-status': handle.state.status, 'data-native-generation': handle.state.generation, 'data-native-visible-views': handle.demand.visibleViews, 'data-native-pending-frames': handle.demand.pendingFrames }, handle.state.status + ':' + handle.state.generation)
    }), ...['A', 'B'].map(name => h(Producer, { key: name, runtime, name, producer: model.producers[name] })), ...['wide', 'tall', 'independent', 'late'].map((name, index) => {
      const view = model.views[name]
      return view.mounted ? h('div', { key: name, ref: node => watchView(node, name), 'data-source-view': name, 'data-source-binding': view.source, style: { position: 'fixed', left: view.visible ? (index % 2) * 500 + 'px' : '-100000px', top: view.visible ? 10 + Math.floor(index / 2) * 330 + 'px' : '0', width: view.width + 'px', height: view.height + 'px', pointerEvents: 'none', zIndex: 1 } }, [h(ShaderGradientView, { source: runtime.handles[view.source], pixelDensity: view.pixelDensity, maxDimension: view.maxDimension, 'data-modern-view': name, style: { width: '100%', height: '100%', ...view.style }, onError: error => runtime.report(error, 'actual View ' + name + ' onError') }, { fallback: ({ state }) => h('div', { 'data-source-fallback': name, 'data-fallback': state.status }, state.status) })]) : null
    }), h('div', { 'data-source-hydrated': hydrated.value }, 'SSR and hydration remain enabled.')])
  }
} })
`
}

function clientSource() {
  return String.raw`import { createRuntime } from './runtime.js'
import { initialModel } from './model.js'
import versions from 'virtual:modern-source-versions'
const target = document.getElementById('app'), model = JSON.parse(document.getElementById('fixture-state').textContent) ?? initialModel(location.search)
const base = createRuntime(model)
let source, app
try {
  // Install real prototype observers BEFORE importing the SDK or constructing
  // either producer: Canvas captures its native dispose method at creation.
  const native = await import('./native.js')
  base.install(native)
  const [{ createSourceRuntime }, { VueApp }, { createSSRApp, nextTick, markRaw }] = await Promise.all([import('./source-runtime.js'), import('./VueApp.js'), import('vue')])
  source = createSourceRuntime(base, model)
  source.setVersions(versions)
  if (Object.getOwnPropertyDescriptor(window, '__nativeSource')) throw Error('window.__nativeSource already owned')
  Object.defineProperty(window, '__nativeSource', { configurable: true, value: source })
  const teardown = source.teardown
  source.teardown = async () => { try { return await teardown() } finally { if (window.__nativeSource === source) delete window.__nativeSource } }
  if (new URLSearchParams(location.search).get('holdHDR') === 'true') base.holdHDR()
  Object.assign(source.ssr, { initialHTML: target.innerHTML, canvasCount: target.querySelectorAll('canvas').length, fallbacks: [...target.querySelectorAll('[data-fallback]')].map(node => node.dataset.fallback) })
  app = createSSRApp(VueApp, { runtime: markRaw(source) })
  app.config.errorHandler = (error, instance, info) => { base.report(error, 'actual Vue app error: ' + info); console.error(error) }
  base.adapter.unmount = async () => { app.unmount(); await nextTick() }
  app.mount(target)
  await nextTick()
  source.ssr.hydrated = true
} catch (error) {
  base.report(error, 'actual modern Vue hydration/mount')
  try { await (source ?? base).teardown() } catch (cleanup) { throw new AggregateError([error, cleanup], 'Vue hydration and cleanup failed') }
  throw error
}
`
}

function ssrSource() {
  return String.raw`import { createSSRApp, markRaw } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { VueApp } from './VueApp.js'
import { initialModel } from './model.js'
import { createRuntime } from './runtime.js'
import { createSourceRuntime } from './source-runtime.js'
const body = runtime => renderToString(createSSRApp(VueApp, { runtime: markRaw(runtime) }))
export async function render(search) {
  const model = initialModel(search), source = createSourceRuntime(createRuntime(model), model)
  try { return { body: await body(source), head: '', state: model } }
  finally { source.releaseSSR() }
}
export async function sourceIsolation() {
  const model = initialModel('?mode=source'), first = createSourceRuntime(createRuntime(model), model), second = createSourceRuntime(createRuntime(model), model)
  try {
    const lease = first.handles.A.requestFrame()
    let mutation
    try { mutation = { firstPending: first.handles.A.demand.pendingFrames, sameRequestOtherPending: first.handles.B.demand.pendingFrames, secondPending: second.handles.A.demand.pendingFrames } } finally { lease.release() }
    return { schemaVersion: 1, handlesDistinct: first.handles.A !== first.handles.B && second.handles.A !== second.handles.B, requestsDistinct: first.handles.A !== second.handles.A && first.handles.B !== second.handles.B, mutation, requests: [first.snapshot(), second.snapshot()], html: await Promise.all([body(first), body(second)]) }
  } finally { first.releaseSSR(); second.releaseSSR() }
}
`
}

function reactAppSource() {
  return String.raw`import React, { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot as createDOMRoot } from 'react-dom/client'
import { createRoot as createFiberRoot, unmountComponentAtNode, useThree } from '@react-three/fiber'
import { WebGPURenderer, Scene, PerspectiveCamera, PCFShadowMap } from 'three/webgpu'
import { ShaderGradientSource, ShaderGradientView, useGradientCanvas, createGradientSource } from '@shadergradient/react/webgpu'
import { copySourceLoan } from './source-loan.js'
const e = React.createElement
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
const settle = () => new Promise(resolve => setTimeout(resolve, 0))
class Boundary extends React.Component {
  state = { failure: null }
  static getDerivedStateFromError(failure) { return { failure } }
  componentDidCatch(error) { this.props.runtime.report(error, 'actual React Source boundary ' + this.props.name); console.error(error) }
  render() { return this.state.failure ? e('pre', { 'data-source-error': this.props.name }, this.state.failure.stack ?? String(this.state.failure)) : this.props.children }
}
function SourceScene({ runtime, name }) {
  const native = useThree(), lifecycle = useGradientCanvas()
  const [objects, setObjects] = useState(null)
  useLayoutEffect(() => {
    if (lifecycle.renderer !== native.gl || lifecycle.canvas !== native.gl.domElement) throw Error('Public Canvas/Fiber contexts disagree on actual renderer/canvas')
    const owned = runtime.makeObjects()
    const row = { name, setups: 1, cleanups: 0, rendererMatches: lifecycle.renderer === native.gl, sceneMatches: native.get().scene === native.scene }
    runtime.reactLifetime.scenes.push(row)
    const detach = runtime.attach(name, { renderer: native.gl, scene: native.scene, camera: () => native.get().camera,
      invalidate: () => lifecycle.invalidate(), advance: () => {
        const active = native.get()
        active.advance(active.clock.elapsedTime, false)
      }, lifecycle, objects: owned })
    setObjects(owned)
    runtime.reactSceneLifecycles.set(name, lifecycle)
    return () => { row.cleanups++; if (runtime.reactSceneLifecycles.get(name) === lifecycle) runtime.reactSceneLifecycles.delete(name); detach(); owned.dispose() }
  }, [runtime, name, native.gl, native.scene, lifecycle])
  // Primitives retain caller ownership without a dispose prop. Do not replace
  // a native disposer: runtime.makeObjects owns and releases this payload.
  return objects ? e(React.Fragment, null, ...objects.objects.map(object => e('primitive', { key: object.uuid, object }))) : null
}
function receiveHotError(runtime, name, channel, revision, failure) {
  const hot = runtime.reactHotCallbacks
  hot.rows.push({ producer: name, channel, handler: revision === 0 ? 'A' : 'B', code: failure.code, message: failure.message, causeMessage: failure.cause?.message ?? null, causeStack: failure.cause?.stack ?? null, exactError: failure === hot.failure, exactCause: failure.cause === hot.cause })
  runtime.report(failure, 'actual React hot callback ' + name + ' ' + channel + ' ' + (revision === 0 ? 'A' : 'B'))
  runtime.adapter.render?.()
}
function CallbackCommitParent({ runtime, viewCommitSource, children }) {
  const hot = runtime.reactHotCallbacks
  useBrowserLayoutEffect(() => {
    if (!hot.armed || hot.revision !== 1) return
    const lifecycle = runtime.reactSceneLifecycles.get('A')
    if (!lifecycle) throw Error('Actual retained Source scene lifecycle is unavailable')
    hot.armed = false
    hot.transition = runtime.snapshot()
    hot.reports++
    lifecycle.reportError(hot.failure)
  }, [runtime, hot.revision])
  useBrowserLayoutEffect(() => {
    const fail = runtime.reactViewCommit
    runtime.reactViewCommit = undefined
    fail?.()
  }, [runtime, viewCommitSource])
  return children
}
function Producer({ runtime, name, producer }) {
  const hot = runtime.reactHotCallbacks, revision = hot.active && name === 'A' ? hot.revision : null
  const owner = producer.source
  const canvas = useMemo(() => ({ ...producer.canvas,
    onRendererState: state => runtime.producerState(owner, state),
    onError: revision === null ? failure => runtime.producerError(owner, 'canvas', failure) : failure => receiveHotError(runtime, name, 'canvas', revision, failure),
  }), [producer.canvas, runtime, name, owner, revision])
  const sourceError = useMemo(() => revision === null ? failure => runtime.producerError(owner, 'source', failure) : failure => receiveHotError(runtime, name, 'source', revision, failure), [runtime, name, owner, revision])
  if (!producer.mounted) return null
  const source = runtime.handles[producer.source]
  const fallback = state => e('div', { 'data-source-producer-fallback': name, 'data-fallback': state.status }, state.status)
  return e(React.Fragment, null,
    e(Boundary, { key: 'primary', runtime, name }, e(ShaderGradientSource, { 'data-source-producer': name, 'data-source-owner': owner, source, gradient: producer.gradient, canvas, width: producer.width, height: producer.height, pixelDensity: producer.pixelDensity, maxDimension: producer.maxDimension, onError: sourceError, fallback }, e(SourceScene, { key: owner, runtime, name: owner }))),
    producer.duplicate ? e(Boundary, { key: 'duplicate', runtime, name: 'duplicate-' + name }, e(ShaderGradientSource, { 'data-source-duplicate': name, source, gradient: producer.gradient, canvas: producer.canvas, width: producer.width, height: producer.height, onError: error => runtime.report(error, 'actual duplicate Source onError'), fallback: state => e('div', { 'data-source-duplicate-fallback': name, 'data-fallback': state.status }, state.status) })) : null)
}
function ViewSurface({ runtime, name, index, view }) {
  const node = useRef()
  useEffect(() => { if (view.mounted && node.current) { const lease = runtime.observeView(node.current, name); return () => lease.destroy() } }, [runtime, name, view.mounted])
  if (!view.mounted) return null
  return e('div', { ref: node, 'data-source-view': name, 'data-source-binding': view.source, style: { position: 'fixed', left: view.visible ? (index % 2) * 500 + 'px' : '-100000px', top: view.visible ? 10 + Math.floor(index / 2) * 330 + 'px' : '0', width: view.width + 'px', height: view.height + 'px', pointerEvents: 'none', zIndex: 1 } },
    e(ShaderGradientView, { source: runtime.handles[view.source], pixelDensity: view.pixelDensity, maxDimension: view.maxDimension, 'data-modern-view': name, style: { width: '100%', height: '100%', ...view.style }, onError: error => runtime.viewError(name, view.source, error), fallback: state => e('div', { 'data-source-fallback': name, 'data-fallback': state.status }, state.status) }))
}
function makeOperations(runtime) {
  let host = null
  const operations = {
    async probeHotCallbackTransition() {
      const hot = runtime.reactHotCallbacks
      if (hot.active) throw Error('Hot callback transition probe is single-use')
      hot.active = true
      flushSync(() => runtime.adapter.render())
      const deadline = performance.now() + 15000
      while ((runtime.handles.A.state.status !== 'ready' || !runtime.reactSceneLifecycles.has('A') || document.querySelector('[data-source-fallback="wide"]')) && performance.now() < deadline) await settle()
      if (runtime.handles.A.state.status !== 'ready' || !runtime.reactSceneLifecycles.has('A')) throw Error('Hot callback baseline has no actual ready Source lifecycle')
      await settle()
      const before = runtime.snapshot(), firstError = runtime.reactHotCallbacks.rows.length
      hot.cause = new Error('Deliberate public lifecycle hot callback transition cause')
      hot.failure = { code: 'renderer', message: 'Explicit public lifecycle error during ancestor layout after committed callback replacement', cause: hot.cause }
      hot.armed = true
      flushSync(() => { hot.revision = 1; runtime.adapter.render() })
      while ((hot.rows.length < firstError + 2 || !document.querySelector('[data-react-hot-callback="source"]')) && performance.now() < deadline) await settle()
      const rows = hot.rows.slice(firstError), after = runtime.snapshot()
      return { explicitLifecycleReportOnly: true, nativeGPUErrorClaim: false, reports: hot.reports, original: { message: hot.cause.message, stack: hot.cause.stack }, before, committedBeforeReport: hot.transition, after, rows, ui: [...document.querySelectorAll('[data-react-hot-callback]')].map(node => ({ channel: node.dataset.reactHotCallback, handler: node.dataset.handler, calls: Number(node.dataset.calls), text: node.textContent })), expectedErrorIndices: runtime.hotCallbackErrorIndices(hot.failure, hot.cause) }
    },
    async probePendingSourceUnmount(timeoutMs) {
      const source = runtime.handles.A
      const container = document.createElement('div')
      document.body.append(container)
      const root = createDOMRoot(container)
      let removed = false, pending, visible, token, receipt
      return runtime.scopedSourceProbe(async () => {
        flushSync(() => runtime.setProducer('A', { mounted: false }))
        if (source.state.status !== 'absent') throw Error('Canonical A reservation remains after true component removal')
        runtime.holdSourceInitialization()
        pending = runtime.requestFrame('A')
        const producer = { ...runtime.model.producers.A, mounted: true }
        flushSync(() => root.render(e(Producer, { runtime, name: 'A', producer })))
        await runtime.waitForProbe(() => {
          const s = runtime.snapshot()
          return s.native.renderers.length === 1 && s.native.renderers[0].initResolved === 1 &&
            s.native.states.at(-1)?.status === 'initializing'
        }, 'real native init success still held before owner completion', timeoutMs)
        const held = runtime.snapshot()
        runtime.setRetiringReservation(() => {
          if (receipt) return
          receipt = { stateBeforeClaim: { ...source.state }, demand: [], invalidations: 0, noRootCanvas: !container.querySelector('canvas') }
          token = source.attachProducer({
            invalidate() { receipt.invalidations++ },
            onDemandChange(demand) { receipt.demand.push({ ...demand }) },
          })
          receipt.claimedGeneration = token.generation
        })
        try { flushSync(() => root.unmount()); removed = true }
        finally { runtime.setRetiringReservation(undefined) }
        const afterUnmount = runtime.snapshot()
        if (token) source.detachProducer(token)
        token = undefined
        visible = source.attachView(true)
        flushSync(() => {
          runtime.setProducer('A', { mounted: true })
          runtime.setView('wide', { visible: true })
        })
        runtime.releaseSourceInitialization()
        await runtime.waitForProbe(() => {
          const s = runtime.snapshot()
          return s.native.renderers[0].disposeSettled === 1 &&
            s.handles.A.state.status === 'ready' && s.handles.A.demand.pendingFrames === 0 &&
            s.views.wide.copies > 0 && !s.views.wide.fallbackVisible
        }, 'replacement real Source output and canceled A native disposal', timeoutMs)
        return { held, afterUnmount, receipt, after: runtime.snapshot(), pending }
      }, [
        () => runtime.setRetiringReservation(undefined),
        () => runtime.releaseSourceInitialization(),
        () => { if (!removed) flushSync(() => root.unmount()) },
        () => { if (token) source.detachProducer(token) },
        () => { if (pending !== undefined) runtime.cancelRequest(pending) },
        () => visible?.release(),
        () => container.remove(),
      ])
    },
    async startIndependentHost() {
      if (host) throw Error('Independent caller host already exists')
      const canvas = document.createElement('canvas')
      canvas.dataset.independentReactHost = 'true'
      canvas.style.cssText = 'position:fixed;left:800px;top:1000px;width:96px;height:96px'
      document.body.append(canvas)
      const owned = host = { canvas, renderer: null, scene: null, camera: null, objects: null, root: null, state: null }
      try {
        const renderer = owned.renderer = new WebGPURenderer({ canvas, forceWebGL: runtime.model.producers.A.canvas.backend === 'webgl2', preserveDrawingBuffer: true })
        const scene = owned.scene = new Scene(), camera = owned.camera = new PerspectiveCamera(45, 1, .1, 100)
        camera.position.z = 10
        const objects = owned.objects = runtime.makeObjects()
        scene.add(...objects.objects)
        await renderer.init()
        renderer.setSize(96, 96, false)
        const root = owned.root = createFiberRoot(canvas)
        await root.configure({ gl: renderer, scene, camera, shadows: { type: PCFShadowMap, enabled: false }, frameloop: 'never', flat: true, dpr: 1, size: { width: 96, height: 96, left: 0, top: 0 }, onCreated(state) {
          if (host !== owned) return
          owned.state = state
          runtime.reactLifetime.hostCreated.push({ rendererMatches: state.gl === renderer, sceneMatches: state.scene === scene, cameraMatches: state.camera === camera })
        } })
        root.render(e(React.Fragment))
        const deadline = performance.now() + 15000
        while (!owned.state && host === owned && performance.now() < deadline) await settle()
        if (!owned.state || host !== owned) throw Error('Real independent Fiber onCreated did not run or its owner retired')
        return operations.drawIndependentHost()
      } catch (error) {
        try { await operations.stopIndependentHost() } catch (cleanup) { throw new AggregateError([error, cleanup], 'Independent host initialization and cleanup failed') }
        throw error
      }
    },
    drawIndependentHost() {
      if (!host?.state) throw Error('No initialized independent Fiber host')
      host.state.advance(0, false)
      const snapshot = runtime.nativeFrameFacts({ canvas: host.canvas })
      return { renderer: snapshot, scenePreserved: host.state.get().scene === host.scene, cameraPreserved: host.state.get().camera === host.camera, rendererPreserved: host.state.get().gl === host.renderer, png: host.canvas.toDataURL('image/png') }
    },
    async stopIndependentHost() {
      const owned = host
      if (!owned) return
      host = null
      const failures = []
      try {
        if (owned.root) await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('Independent Fiber unmount completion absent')), 10000)
          unmountComponentAtNode(owned.canvas, () => { clearTimeout(timer); resolve() })
        })
      } catch (error) { failures.push(error) }
      for (const cleanup of [() => owned.objects?.dispose(), () => owned.scene?.dispose(), () => owned.camera?.dispose(), () => owned.renderer?.dispose(), () => owned.canvas.remove()]) {
        try { await cleanup() } catch (error) { failures.push(error) }
      }
      if (failures.length) throw new AggregateError(failures, 'Independent caller host cleanup failed')
    },
    async probeReentrantView() {
      const A = runtime.handles.A, B = runtime.handles.B, C = createGradientSource({ label: 'same-label' })
      const container = document.createElement('div'), producer = document.createElement('div')
      container.style.cssText = 'position:fixed;left:0;top:800px;width:300px;height:150px'
      document.body.append(container, producer)
      const viewRoot = createDOMRoot(container), producerRoot = createDOMRoot(producer)
      const original = A.attachView, descriptor = Object.getOwnPropertyDescriptor(A, 'attachView')
      let armed = false, attachedA = false, reentered = false, releaseCalls = 0, publications = 0, unsubscribe, request, loan = null
      const bind = source => viewRoot.render(e(ShaderGradientView, { source, style: { width: '100%', height: '100%' }, fallback: state => e('span', { 'data-reentrant-fallback': state.status }, state.status) }))
      const forwarded = function(visible) {
        const lease = Reflect.apply(original, this, [visible])
        attachedA = true
        let released = false
        return { setVisible: value => lease.setVisible(value), release() {
          if (released) return
          released = true
          releaseCalls++
          try { lease.release() } finally { if (armed) { armed = false; reentered = true; bind(C) } }
        } }
      }
      let failure
      try {
        Object.defineProperty(A, 'attachView', { configurable: true, writable: true, value: forwarded })
        flushSync(() => {
          producerRoot.render(e(ShaderGradientSource, { source: C, gradient: runtime.model.producers.A.gradient, canvas: runtime.model.producers.A.canvas, width: 300, height: 150, onError: error => runtime.report(error, 'reentrant C Source') }))
          bind(A)
        })
        const attachDeadline = performance.now() + 15000
        while (!attachedA && performance.now() < attachDeadline) await settle()
        if (!attachedA) throw Error('Real client View A lease did not attach before reentrant rebinding')
        armed = true
        flushSync(() => bind(B))
        const deadline = performance.now() + 15000
        while ((C.state.status !== 'ready' || C.demand.pendingFrames !== 0 || container.querySelector('[data-reentrant-fallback]')) && performance.now() < deadline) await settle()
        const initialC = { state: { ...C.state }, demand: { ...C.demand }, fallback: !!container.querySelector('[data-reentrant-fallback]') }
        unsubscribe = C.subscribeFrames((frame, token) => {
          publications++
          const canvas = container.querySelector('canvas')
          if (loan || !canvas?.width || !canvas?.height) return
          loan = copySourceLoan(frame, token, canvas, runtime.nativeFrameFacts(frame))
          unsubscribe()
        })
        request = C.requestFrame()
        while (!loan && performance.now() < deadline) await settle()
        const canvas = container.querySelector('canvas')
        return { reentered, releaseCalls, publications, initialC, loan, state: { ...C.state }, demand: { ...C.demand }, canvas: canvas ? { width: canvas.width, height: canvas.height, nonzeroAlpha: loan?.nonzeroAlpha ?? null, png: loan?.originalViewPNG ?? null } : null, B: { ...B.demand } }
      } catch (error) { failure = error; throw error }
      finally {
        armed = false
        const failures = []
        for (const cleanup of [
          () => flushSync(() => viewRoot.unmount()), () => flushSync(() => producerRoot.unmount()),
          () => unsubscribe?.(), () => request?.release(), () => C.dispose(),
          () => { if (A.attachView === forwarded) { if (descriptor) Object.defineProperty(A, 'attachView', descriptor); else delete A.attachView } },
          () => container.remove(), () => producer.remove(),
        ]) { try { cleanup() } catch (error) { failures.push(error); runtime.report(error, 'React reentrant probe cleanup') } }
        if (failures.length) throw new AggregateError(failure ? [failure, ...failures] : failures, 'React reentrant probe retained original failures')
      }
    },
  }
  return operations
}
export function ReactApp({ runtime }) {
  const [, rerender] = useReducer(value => value + 1, 0)
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    runtime.reactLifetime.setups++
    runtime.adapter.render = rerender
    runtime.adapter.flush = settle
    runtime.adapter.commit = flushSync
    runtime.adapter.failDuringViewCommit = (fail) => {
      runtime.reactViewCommit = fail
      try { flushSync(() => runtime.setView('wide', { source: 'B' })) }
      finally { runtime.reactViewCommit = undefined }
    }
    runtime.reactOps = makeOperations(runtime)
    setMounted(true)
    runtime.ssr.hydrated = runtime.reactMount.kind === 'hydrate'
    return () => {
      runtime.reactLifetime.cleanups++
      runtime.reactOps = null
      runtime.adapter.render = undefined
      runtime.adapter.flush = undefined
      runtime.adapter.commit = undefined
      runtime.adapter.failDuringViewCommit = undefined
    }
  }, [runtime])
  const model = runtime.model
  return e('main', null,
    e('header', { 'data-source-surface': 'public' }, e('h1', null, 'Packed public React Source / View')),
    ...['A', 'B'].map(name => {
      const handle = runtime.handles[name]
      return e('output', { key: 'display-' + name, 'data-source-handle': name, 'data-source-factory': name, 'data-native-status': handle.state.status, 'data-native-generation': handle.state.generation, 'data-native-visible-views': handle.demand.visibleViews, 'data-native-pending-frames': handle.demand.pendingFrames }, handle.state.status + ':' + handle.state.generation)
    }),
    ...['A', 'B'].map(name => {
      const producer = e(Producer, { key: name, runtime, name, producer: model.producers[name] })
      return name === 'A' ? e(CallbackCommitParent, { key: name, runtime, viewCommitSource: model.views.wide.source }, producer) : producer
    }),
    ...['wide', 'tall', 'independent', 'late'].map((name, index) => e(ViewSurface, { key: name, runtime, name, index, view: model.views[name] })),
    ...['source', 'canvas'].map(channel => {
      const rows = runtime.reactHotCallbacks.rows.filter(row => row.channel === channel), latest = rows.at(-1)
      return latest ? e('output', { key: 'hot-' + channel, 'data-react-hot-callback': channel, 'data-handler': latest.handler, 'data-calls': rows.length }, latest.handler + ': ' + latest.message + ' / ' + latest.causeMessage) : null
    }),
    e('div', { 'data-source-mounted': mounted, 'data-source-hydrated': mounted && runtime.reactMount.kind === 'hydrate' }, runtime.reactMount?.kind === 'client' ? 'Explicit client-root StrictMode fixture; default SSR hydration remains enabled.' : 'SSR and hydration remain enabled.'))
}
`
}

function reactClientSource() {
  return String.raw`import React from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { createRuntime } from './runtime.js'
import { initialModel } from './model.js'
import versions from 'virtual:modern-source-versions'
const target = document.getElementById('app'), model = JSON.parse(document.getElementById('fixture-state').textContent) ?? initialModel(location.search)
const base = createRuntime(model)
const mountKind = new URLSearchParams(location.search).get('reactRoot') === 'client' ? 'client' : 'hydrate'
let source, root
try {
  const native = await import('./native.js')
  base.install(native)
  const [{ createSourceRuntime }, { ReactApp }] = await Promise.all([import('./source-runtime.js'), import('./ReactApp.js')])
  source = createSourceRuntime(base, model)
  source.setVersions(versions)
  source.reactMount = { fixtureOnly: true, kind: mountKind, api: mountKind === 'client' ? 'createRoot' : 'hydrateRoot' }
  // Page-owned instrumentation installs once, outside StrictMode's app effects;
  // the neutral runtime disconnects/restores it during its awaited teardown.
  source.mountObservers()
  if (Object.getOwnPropertyDescriptor(window, '__nativeSource')) throw Error('window.__nativeSource already owned')
  Object.defineProperty(window, '__nativeSource', { configurable: true, value: source })
  const teardown = source.teardown
  source.teardown = async () => { try { return await teardown() } finally { if (window.__nativeSource === source) delete window.__nativeSource } }
  if (new URLSearchParams(location.search).get('holdHDR') === 'true') base.holdHDR()
  Object.assign(source.ssr, { initialHTML: target.innerHTML, canvasCount: target.querySelectorAll('canvas').length, fallbacks: [...target.querySelectorAll('[data-fallback]')].map(node => node.dataset.fallback) })
  base.adapter.unmount = async () => {
    const failures = []
    try { await source.reactOps?.stopIndependentHost() } catch (error) { failures.push(error) }
    try { flushSync(() => root?.unmount()); await new Promise(resolve => setTimeout(resolve, 0)) } catch (error) { failures.push(error) }
    if (failures.length) throw new AggregateError(failures, 'Actual React owner cleanup failed')
  }
  const app = React.createElement(React.StrictMode, null, React.createElement(ReactApp, { runtime: source }))
  if (mountKind === 'client') {
    // This explicit fixture-only mode mounts into an empty target. The server
    // still renders the public app, and its original HTML is retained above;
    // default requests continue to exercise real SSR hydration independently.
    target.replaceChildren()
    root = createRoot(target, { onRecoverableError(error) { base.report(error, 'actual React client root recoverable error'); console.error(error) } })
    root.render(app)
  } else {
    root = hydrateRoot(target, app, { onRecoverableError(error) { base.report(error, 'actual React hydration mismatch'); console.error(error) } })
  }
} catch (error) {
  base.report(error, 'actual modern React hydration/mount')
  try { await (source ?? base).teardown() } catch (cleanup) { throw new AggregateError([error, cleanup], 'React hydration and cleanup failed') }
  throw error
}
`
}

function reactSSRSource() {
  return String.raw`import React from 'react'
import { renderToString } from 'react-dom/server'
import { ReactApp } from './ReactApp.js'
import { initialModel } from './model.js'
import { createRuntime } from './runtime.js'
import { createSourceRuntime } from './source-runtime.js'
const body = runtime => renderToString(React.createElement(React.StrictMode, null, React.createElement(ReactApp, { runtime })))
export async function render(search) {
  const model = initialModel(search), source = createSourceRuntime(createRuntime(model), model)
  try { return { body: body(source), head: '', state: model } }
  finally { source.releaseSSR() }
}
export async function sourceIsolation() {
  const model = initialModel('?mode=source'), first = createSourceRuntime(createRuntime(model), model), second = createSourceRuntime(createRuntime(model), model)
  try {
    const lease = first.handles.A.requestFrame()
    let mutation
    try { mutation = { firstPending: first.handles.A.demand.pendingFrames, sameRequestOtherPending: first.handles.B.demand.pendingFrames, secondPending: second.handles.A.demand.pendingFrames } } finally { lease.release() }
    return { schemaVersion: 1, handlesDistinct: first.handles.A !== first.handles.B && second.handles.A !== second.handles.B, requestsDistinct: first.handles.A !== second.handles.A && first.handles.B !== second.handles.B, mutation, requests: [first.snapshot(), second.snapshot()], html: [body(first), body(second)] }
  } finally { first.releaseSSR(); second.releaseSSR() }
}
`
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  console.log(json(await prepareModernSourceConsumer(process.argv.slice(2))))

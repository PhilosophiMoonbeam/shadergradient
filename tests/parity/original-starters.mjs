// Original default applications are additional consumers, never matrix cells.
// Acquisition, commands, cancellation and retention belong to the native owner.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  stageStarterHandoff,
  starterSourceReferenceFiles,
} from './starter-handoff.mjs'

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const originalStarterCells = [
  {
    id: 'original-react',
    framework: 'react',
    kind: 'react',
    sourceDirectory: 'example-vite-react',
    port: 3170,
  },
  {
    id: 'original-vue',
    framework: 'vue',
    kind: 'vue',
    sourceDirectory: 'example-vite-vue',
    port: 3171,
  },
  {
    id: 'original-svelte',
    framework: 'svelte',
    kind: 'plain',
    sourceDirectory: 'example-vite-svelte',
    port: 3172,
  },
  {
    id: 'original-kit',
    framework: 'svelte',
    kind: 'kit',
    sourceDirectory: 'example-sveltekit',
    port: 3173,
  },
]
const packageKinds = (cell) => [
  'core',
  'three',
  cell.framework === 'svelte' ? 'native' : cell.framework,
]
const immutableSource = (file) =>
  file.path !== 'package.json' &&
  !Object.hasOwn(starterSourceReferenceFiles, file.path)
const originalSourceFilter = (api) => (path) =>
  api.sourceFilter(path) || Object.hasOwn(starterSourceReferenceFiles, path)
const inputFilter = (path) =>
  !path
    .split('/')
    .some((part) =>
      ['node_modules', 'dist', 'build', '.svelte-kit'].includes(part)
    )

// Executed only by the existing checkout-hidden command owner, using this
// application's actual installed toolchain and unchanged Vite configuration.
export const originalStarterDriver = String.raw`
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile, realpath, unlink } from 'node:fs/promises'
import { builtinModules } from 'node:module'
import { basename, dirname, join, resolve, relative, isAbsolute } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { build, createBuilder, resolveConfig } from 'vite'
const root = process.cwd()
const [mode, reportPath, framework, kind] = process.argv.slice(2)
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const within = (path) => { const rel = relative(root, path); return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('../')) }
const foreign = framework === 'svelte' ? /^(?:react(?:-dom|-reconciler)?|@react-three\/.*|@shadergradient\/(?:react|vue))$/ : framework === 'vue' ? /^(?:react(?:-dom|-reconciler)?|@react-three\/.*|@shadergradient\/(?:react|svelte))$/ : /^(?:vue|@tresjs\/.*|@threlte\/.*|svelte|@shadergradient\/(?:vue|svelte))$/
async function owner(file) {
  const actual = await realpath(file)
  assert.ok(within(actual), 'Original starter resolved outside its installed bundle: ' + actual)
  let directory = dirname(actual)
  for (;;) {
    try {
      const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
      if (manifest.name) {
        assert.ok(!foreign.test(manifest.name), 'Foreign framework in original starter graph: ' + manifest.name)
        return { root: directory, name: manifest.name, version: manifest.version, entry: actual }
      }
    } catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error }
    const next = dirname(directory)
    assert.notEqual(next, directory, 'Cannot identify module owner: ' + file)
    directory = next
  }
}
const packageInfo = new Map()
let resolutionSerial = 0
async function resolveFrom(specifier, directory) {
  assert.ok(within(directory), 'Node resolution parent escapes original consumer: ' + directory)
  const resolver = join(directory, '.shadergradient-original-resolve-' + process.pid + '-' + resolutionSerial++ + '.mjs')
  await writeFile(resolver, 'export default (specifier) => import.meta.resolve(specifier)\n', { flag: 'wx' })
  try {
    return (await import(pathToFileURL(resolver).href)).default(specifier)
  } finally {
    await unlink(resolver)
  }
}
let svelteResolutionConfig
async function resolveSvelteEntry(name, directory) {
  // This is compiler entry discovery, not Node SSR-external resolution. Read the
  // unchanged application's real plugin configuration; never enable a condition
  // on the driver process or on resolveFrom's emitted-consumer probes.
  svelteResolutionConfig ??= resolveConfig({ mode: 'production' }, 'build', 'production', 'production')
  const config = await svelteResolutionConfig
  const configured = config.environments.client.resolve.conditions
  assert.ok(config.plugins.some((plugin) => plugin.name.startsWith('vite-plugin-svelte')))
  assert.ok(configured.includes('svelte'), 'Original compiler does not enable the svelte export condition')
  const importer = join(directory, 'package.json')
  const resolved = await config.createResolver()(name, importer, false, false)
  assert.ok(resolved && isAbsolute(resolved) && !resolved.includes('?'), 'Original Svelte public entry did not resolve: ' + name)
  const identity = await owner(resolved)
  assert.equal(identity.name, name)
  // Vite dedupe/aliases must not conceal a different nearest installed provider.
  let parent = directory, nearest
  while (within(parent)) {
    if (basename(parent) !== 'node_modules') {
      try {
        nearest = await realpath(join(parent, 'node_modules', name, 'package.json'))
        break
      } catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error }
    }
    const next = dirname(parent)
    if (next === parent) break
    parent = next
  }
  assert.equal(nearest, join(identity.root, 'package.json'), 'Original Svelte resolution changed the nearest installed provider: ' + name)
  const configFile = await realpath(config.configFile)
  assert.ok(within(configFile), 'Original compiler config escapes consumer')
  return {
    entry: pathToFileURL(identity.entry).href,
    entryResolution: {
      method: 'vite-public-entry-from-installed-consumer',
      specifier: name, exportKey: '.', importer, parent: directory, environment: 'client',
      conditions: {
        resolver: 'vite-client-build', configured: [...configured],
        effective: [...configured.map((condition) => condition === 'development|production' ? config.isProduction ? 'production' : 'development' : condition), 'import', 'default'],
        mode: config.mode, isProduction: config.isProduction,
      },
      configFile, configSHA256: hash(await readFile(configFile)),
      plugins: config.plugins.map((plugin) => plugin.name),
      resolvedURL: pathToFileURL(identity.entry).href,
      fileSHA256: hash(await readFile(identity.entry)),
      manifestSHA256: hash(await readFile(nearest)),
    },
  }
}
async function info(name, directory = root) {
  const key = directory + '\0' + name
  if (packageInfo.has(key)) return packageInfo.get(key)
  let entry, entryResolution
  try { entry = await resolveFrom(name + '/package.json', directory) }
  catch (error) {
    if (!['ERR_PACKAGE_PATH_NOT_EXPORTED', 'MODULE_NOT_FOUND', 'ERR_MODULE_NOT_FOUND'].includes(error.code)) throw error
    try { entry = await resolveFrom(name, directory) }
    catch (entryError) {
      if (framework !== 'svelte' || mode !== 'context' || entryError.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw entryError
      const resolved = await resolveSvelteEntry(name, directory)
      entry = resolved.entry
      entryResolution = resolved.entryResolution
    }
  }
  const identity = await owner(fileURLToPath(entry))
  assert.equal(identity.name, name)
  const item = { ...identity, ...(entryResolution ? { entryResolution } : {}), manifest: JSON.parse(await readFile(join(identity.root, 'package.json'), 'utf8')) }
  packageInfo.set(key, item)
  return item
}
async function context() {
  const manifest = JSON.parse(await readFile('package.json', 'utf8'))
  const packages = {}
  // Resolve every direct declaration using a real file in this owned bundle.
  for (const name of Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })) packages[name] = await info(name)
  const graph = [], seen = new Set(), dependencyContexts = {}
  const uniqueRuntime = new Set([
    '@shadergradient/core', '@shadergradient/three', '@shadergradient/' + framework, 'three',
    ...(framework === 'svelte' ? ['svelte', '@threlte/core'] : framework === 'react' ? ['react', 'react-dom', '@react-three/fiber'] : ['vue', '@tresjs/core']),
  ])
  function assertRuntimeIdentity(name, target) {
    if (uniqueRuntime.has(name)) {
      assert.ok(packages[name], 'Original root does not declare its runtime identity: ' + name)
      assert.equal(target.root, packages[name].root, 'Duplicate runtime identity for ' + name)
    }
  }
  async function visit(item) {
    if (seen.has(item.root)) return
    seen.add(item.root)
    const dependencies = {}
    for (const name of Object.keys(item.manifest.dependencies ?? {})) {
      const target = await info(name, item.root)
      assertRuntimeIdentity(name, target)
      dependencies[name] = target.root
      await visit(target)
    }
    // Peers are separate from the exact manifest.dependencies row schema.
    const peers = {}
    for (const name of Object.keys(item.manifest.peerDependencies ?? {})) {
      if (!uniqueRuntime.has(name)) continue
      const target = await info(name, item.root)
      assertRuntimeIdentity(name, target)
      peers[name] = { root: target.root, version: target.version, entry: target.entry, ...(target.entryResolution ? { entryResolution: target.entryResolution } : {}) }
      await visit(target)
    }
    if (Object.keys(peers).length) dependencyContexts[item.root] = peers
    graph.push({ name: item.name, version: item.version, root: item.root, dependencies })
  }
  for (const name of Object.keys(manifest.dependencies ?? {})) await visit(packages[name])
  // Kit's real production adapter externalizes its server runtime dependencies.
  // Its own dev declarations are production compiler/runtime roots, not pins.
  for (const name of ['@sveltejs/kit', '@sveltejs/adapter-node'])
    if (packages[name]) await visit(packages[name])
  assert.ok(graph.length, 'Original consumer has no actual installed runtime graph')
  const core = await import('@shadergradient/core')
  const runtimeAssets = Object.entries(core.environmentManifest).map(([preset, filename]) => ({ preset, filename, url: new URL(filename, core.defaultEnvBasePath).href }))
  const conditionalEntries = [...packageInfo.values()].filter((item) => item.entryResolution).map(({ name, version, root, entry, entryResolution }) => ({ name, version, root, entry, entryResolution }))
  return { packages, graph, dependencyContexts, conditionalEntries, runtimeAssets, scripts: manifest.scripts }
}
const graph = []
function graphPlugin() {
  const publicEntries = []
  const adapter = '@shadergradient/' + framework
  const specifier = adapter + (framework === 'svelte' ? '' : '/webgpu')
  return { name: 'original-default-installed-graph', enforce: 'pre',
    async resolveId(source, importer) {
      if (framework !== 'svelte' && source === adapter) throw new Error('Original modern starter imported legacy root: ' + source)
      if (source !== specifier) return
      const result = await this.resolve(source, importer, { skipSelf: true })
      assert.ok(result, 'Public adapter entry did not resolve: ' + source)
      const resolvedFile = isAbsolute(result.id) ? result.id.split('?')[0] : fileURLToPath(import.meta.resolve(source))
      const identity = await owner(resolvedFile)
      assert.equal(identity.name, adapter)
      publicEntries.push({ specifier: source, id: result.id, external: !!result.external, package: identity })
      return result
    },
    async writeBundle(outputOptions, bundle) {
      const modules = []
      const chunks = Object.values(bundle).filter((item) => item.type === 'chunk')
      const outputDirectory = outputOptions.dir
        ? resolve(outputOptions.dir)
        : dirname(resolve(outputOptions.file))
      for (const id of this.getModuleIds()) {
        const item = this.getModuleInfo(id), file = id.split('?')[0]
        let identity = isAbsolute(file) ? await owner(file) : undefined
        const builtin = builtinModules.includes(id) || builtinModules.includes(id.replace(/^node:/, ''))
        const externalResolutions = []
        if (item.isExternal && !builtin) {
          assert.ok(!isAbsolute(id) && !/^[.#/]/.test(id), 'SSR external must retain its bare public specifier: ' + id)
          const name = id.startsWith('@') ? id.split('/').slice(0, 2).join('/') : id.split('/')[0]
          const exportKey = id === name ? '.' : '.' + id.slice(name.length)
          const consumers = chunks.filter((chunk) => [...chunk.imports, ...chunk.dynamicImports].includes(id))
          const parents = consumers.length ? consumers : [chunks.find((chunk) => chunk.isEntry) ?? chunks[0]]
          assert.ok(parents[0], 'External graph has no emitted resolution parent: ' + id)
          for (const chunk of parents) {
            const importer = await realpath(join(outputDirectory, chunk.fileName))
            const resolvedURL = await resolveFrom(id, dirname(importer))
            const actual = await owner(fileURLToPath(resolvedURL))
            assert.equal(actual.name, name, 'External public specifier resolved another package: ' + id)
            if (identity) assert.equal(identity.entry, actual.entry, 'Emitted consumers resolve different external entries: ' + id)
            identity = actual
            externalResolutions.push({
              method: 'node-import-meta-resolve-from-emitted-consumer',
              importer, parentURL: pathToFileURL(importer).href,
              specifier: id, exportKey,
              conditions: { resolver: 'node-esm-default', node: process.version, execArgv: process.execArgv, nodeOptions: process.env.NODE_OPTIONS ?? '' },
              resolvedURL, file: actual.entry, emittedImport: consumers.length > 0,
              importerSHA256: hash(await readFile(importer)),
              fileSHA256: hash(await readFile(actual.entry)),
              package: actual,
            })
          }
        }
        modules.push({ id, external: item.isExternal, package: identity, ...(externalResolutions.length ? { originalSpecifier: id, externalResolutions } : {}), importedIds: item.importedIds, dynamicallyImportedIds: item.dynamicallyImportedIds })
      }
      const outputs = []
      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk') {
          const path = await realpath(join(outputDirectory, item.fileName))
          const bytes = await readFile(path)
          outputs.push({
            type: 'chunk', fileName: item.fileName, path, sha256: hash(bytes), bytes: bytes.length,
            imports: [...item.imports], dynamicImports: [...item.dynamicImports],
            modules: Object.entries(item.modules).map(([id, detail]) => ({ id, renderedLength: detail.renderedLength })),
          })
        } else outputs.push({ type: 'asset', fileName: item.fileName, bytes: Buffer.byteLength(item.source) })
      }
      graph.push({ outputDirectory: await realpath(outputDirectory), modules, chunks: outputs, publicEntries: [...publicEntries] })
    }
  }
}
let report
if (mode === 'context') report = await context()
else if (mode === 'type-projects') {
  assert.ok(framework === 'react' || framework === 'vue')
  const ts = (await import('typescript')).default
  const projects = [], visited = new Set()
  function visit(config) {
    config = resolve(config)
    assert.ok(within(config), 'Original compiler project escapes consumer: ' + config)
    if (visited.has(config)) return
    visited.add(config)
    const parsed = ts.getParsedCommandLineOfConfigFile(config, {}, {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic(diagnostic) {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
      },
    })
    assert.ok(parsed, 'Cannot parse original compiler project: ' + config)
    assert.deepEqual(parsed.errors.map((item) => ts.flattenDiagnosticMessageText(item.messageText, '\n')), [])
    if (parsed.fileNames.length) projects.push({ config })
    for (const reference of parsed.projectReferences ?? []) visit(ts.resolveProjectReferencePath(reference))
  }
  visit('tsconfig.json')
  assert.ok(projects.length, 'Original project has no actual compiler inputs')
  for (const project of projects) project.sha256 = hash(await readFile(project.config))
  report = { projects, compiler: { ...(await owner(fileURLToPath(import.meta.resolve('typescript')))), version: ts.version } }
} else if (mode === 'type-files') {
  const input = JSON.parse(await readFile('.qualification/original-type-input.json', 'utf8'))
  const cases = []
  for (const [index, project] of input.projects.entries()) {
    assert.ok(within(project.outputPath), 'Compiler listing escaped original consumer')
    const bytes = await readFile(project.outputPath)
    const files = [], seen = new Set()
    for (const line of bytes.toString('utf8').split(/\r?\n/)) {
      const path = line.trim()
      if (!isAbsolute(path)) continue
      const actual = await realpath(path)
      if (seen.has(actual)) continue
      seen.add(actual)
      const identity = await owner(actual)
      files.push({ path: actual, sha256: hash(await readFile(actual)), package: identity.name, owner: identity })
    }
    assert.ok(files.length, 'Actual own compiler emitted no source-file inventory: ' + project.config)
    cases.push({
      id: 'original-own-project-' + index,
      passed: true,
      project: project.config,
      projectSHA256: project.sha256,
      command: project.command,
      listing: { path: project.outputPath, sha256: hash(bytes) },
      files,
    })
  }
  assert.ok(cases.some((test) => test.files.some((file) => file.path.startsWith(join(root, 'src') + '/'))), 'Actual compiler file graph omitted the original application')
  report = { passed: true, provider: input.provider, own: input.own, compiler: input.compiler, cases }
}
else if (mode === 'build') {
  if (kind === 'kit') {
    const builder = await createBuilder({ plugins: [graphPlugin()], mode: 'production' })
    await builder.buildApp()
  } else await build({ plugins: [graphPlugin()], mode: 'production' })
  assert.ok(graph.some((part) => part.publicEntries.length > 0), 'Original application did not compile its public adapter entry')
  report = { graph }
} else if (mode === 'ssr') {
  assert.notEqual(kind, 'kit', 'Kit SSR belongs to its normal production adapter')
  await build({ plugins: [graphPlugin()], ssr: { noExternal: true }, build: { ssr: '.qualification/original-ssr-entry.mjs', outDir: '.qualification/original-ssr', emptyOutDir: true, minify: false, rollupOptions: { output: { entryFileNames: 'entry.mjs' } } } })
  assert.ok(graph.some((part) => part.modules.some((item) => item.id === resolve('src/App.' + (framework === 'react' ? 'tsx' : framework === 'vue' ? 'vue' : 'svelte')))), 'SSR did not compile the original App')
  report = { graph, entry: resolve('.qualification/original-ssr/entry.mjs') }
} else if (mode === 'ssr-proof') {
  const globals = ['window', 'document', 'HTMLElement', 'HTMLCanvasElement', 'OffscreenCanvas', 'WebGLRenderingContext', 'WebGL2RenderingContext', 'requestAnimationFrame']
  assert.ok(globals.every((name) => !(name in globalThis)), 'Original compiled SSR has browser globals')
  const fetchAttempts = []
  globalThis.fetch = (input) => { fetchAttempts.push(String(input)); throw new Error('Original SSR attempted asset fetch: ' + input) }
  const { render } = await import(pathToFileURL(resolve('.qualification/original-ssr/entry.mjs')).href)
  const first = await render(), second = await render()
  assert.ok(typeof first.html === 'string' && first.html.length > 150)
  assert.equal(first.html, second.html, 'Original compiled SSR leaked instance state')
  assert.match(first.html, /<h1[\s>]/)
  assert.ok((first.html.match(/<(?:input|select|button)[\s>]/g) || []).length >= 20, 'SSR lost original controls')
  assert.doesNotMatch(first.html, /<canvas[\s>]/i)
  assert.match(first.html, /deferred/i)
  assert.deepEqual(fetchAttempts, [])
  report = { passed: true, browserGlobalsAbsent: true, renders: 2, html: first.html, head: first.head ?? '', htmlSHA256: hash(first.html), fetchAttempts }
} else throw new Error('Unknown original starter qualification mode: ' + mode)
await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n')
`

function ssrEntry(framework) {
  if (framework === 'react')
    return "import React from 'react'; import { renderToString } from 'react-dom/server'; import App from '../src/App.tsx'; export function render() { return { html: renderToString(React.createElement(App)) } }\n"
  if (framework === 'vue')
    return "import { createSSRApp } from 'vue'; import { renderToString } from 'vue/server-renderer'; import App from '../src/App.vue'; export async function render() { return { html: await renderToString(createSSRApp(App)) } }\n"
  return "import { render as renderSvelte } from 'svelte/server'; import App from '../src/App.svelte'; export { App }; export function render() { const result = renderSvelte(App); return { html: result.body, body: result.body, head: result.head } }\n"
}

export function originalStarterLaunch(ctx, cell, viteRoot, api) {
  const args =
    cell.kind === 'kit'
      ? [join(cell.root, 'build/index.js')]
      : [
          join(viteRoot, 'bin/vite.js'),
          'preview',
          '--host',
          '127.0.0.1',
          '--port',
          String(cell.port),
          '--strictPort',
        ]
  return {
    ...api.sandbox(ctx, cell.root, ctx.toolchain.node, args),
    env: {
      HOST: '127.0.0.1',
      PORT: String(cell.port),
      ORIGIN: cell.baseURL,
      NODE_ENV: 'production',
      NODE_PATH: '',
      NODE_OPTIONS: '',
      TMPDIR: join(ctx.root, 'tmp'),
    },
  }
}

export async function prepareOriginalStarter(ctx, spec, packages, api) {
  const cancellation = ctx.cancellation
  const { mkdir, readFile, writeFile, rename } = cancellation.fs
  const stage = join(ctx.root, 'original-stage', spec.id)
  const root = join(ctx.root, 'original-starters', spec.id)
  for (const path of [stage, root])
    cancellation.ledger.retainedArtifacts.set(path, {
      kind: 'original-starter-bundle',
      path,
    })
  await mkdir(join(ctx.root, 'original-stage'), { recursive: true })
  await mkdir(join(ctx.root, 'original-starters'), { recursive: true })
  const kinds = packageKinds(spec)
  const selected = Object.fromEntries(
    kinds.map((kind) => [kind, packages[kind]])
  )
  const artifacts = Object.fromEntries(
    ['core', 'engine', 'adapter'].map((role, index) => {
      const artifact = packages[kinds[index]]
      return [
        role,
        {
          name: artifact.name,
          path: artifact.tarball,
          sha256: artifact.sha256,
        },
      ]
    })
  )
  const sourceRoot = join(api.checkout, 'apps/examples', spec.sourceDirectory)
  const staged = await cancellation.trackFilesystem(() =>
    stageStarterHandoff({
      sourceRoot,
      outputRoot: stage,
      artifacts,
      signal: cancellation.signal,
      sourceFramework: spec.framework,
      copySources: (source, destination) =>
        api.copySources(source, destination, cancellation, {
          includeSourceReferences: true,
        }),
      pinManifest: api.pinPackedManifest,
    })
  )
  const provenance = await api.json(staged.provenancePath, cancellation)
  const sourceInventory = await api.inventory(
    sourceRoot,
    originalSourceFilter(api),
    cancellation
  )
  assert.deepEqual(
    provenance.originalFiles.map(({ path, sha256 }) => ({ path, sha256 })),
    sourceInventory
  )
  assert.equal(
    await api.exists(join(stage, 'bun.lock'), cancellation),
    false,
    'Consumer lock generation must not reuse a source reference lock'
  )
  const lockGeneration = await api.bun(
    ctx,
    `${spec.id}-lock-only`,
    ['install', '--lockfile-only', '--linker', 'isolated', '--ignore-scripts'],
    { cwd: stage, isolated: true }
  )
  assert.equal(
    await api.exists(join(stage, 'node_modules'), cancellation),
    false,
    'Relocation must precede dependency acquisition'
  )
  const generatedLock = await readFile(join(stage, 'bun.lock'))
  assert.ok(generatedLock.length > 0, 'Generated packed Bun lock is empty')
  const lockSHA256 = sha(generatedLock)
  await rename(stage, root)
  cancellation.ledger.retainedArtifacts.delete(stage)
  assert.equal(await api.exists(stage, cancellation), false)
  assert.equal(sha(await readFile(join(root, 'bun.lock'))), lockSHA256)
  const cell = {
    ...spec,
    root,
    sourceRoot,
    mode: 'production',
    baseURL: `http://127.0.0.1:${spec.port}`,
    packageKinds: kinds,
    sourceManifestSHA256: staged.originalManifestSHA256,
    sourceInventory,
    packedArtifacts: staged.artifacts,
  }
  const isolation = { cwd: root, isolated: true }
  const install = await api.bun(
    ctx,
    `${spec.id}-frozen-install`,
    ['install', '--frozen-lockfile', '--linker', 'isolated'],
    isolation
  )
  assert.equal(
    sha(await readFile(join(root, 'bun.lock'))),
    lockSHA256,
    'Frozen install rewrote the generated own lock'
  )
  const manifest = await api.json(join(root, 'package.json'), cancellation)
  const check = manifest.scripts?.check
    ? await api.bun(ctx, `${spec.id}-own-check`, ['run', 'check'], isolation)
    : undefined
  assert.ok(
    manifest.scripts?.build,
    'Original starter has no own production build'
  )
  if (!check)
    assert.match(
      manifest.scripts.build,
      /\b(?:tsc|vue-tsc)\b/,
      'Original own build must actually include its typecheck'
    )
  const build = await api.bun(
    ctx,
    `${spec.id}-own-build`,
    ['run', 'build'],
    isolation
  )
  await writeFile(
    join(root, '.qualification/original-driver.mjs'),
    originalStarterDriver
  )
  async function driver(mode) {
    const report = join(root, '.qualification', `original-${mode}-report.json`)
    const result = await api.run(
      ctx,
      `${spec.id}-${mode}`,
      ctx.toolchain.node,
      [
        join(root, '.qualification/original-driver.mjs'),
        mode,
        report,
        spec.framework,
        spec.kind,
      ],
      isolation
    )
    return {
      ...(await api.json(report, cancellation)),
      report,
      log: result.log,
    }
  }
  const toolchain = await driver('context')
  const ownCheck = check ?? {
    ...build,
    includedInBuild: true,
    script: manifest.scripts.build,
  }
  const typeReport = join(root, '.qualification/original-types-report.json')
  let types
  if (spec.framework === 'svelte') {
    assert.equal(
      check?.exitCode,
      0,
      'Original native starter must pass its actual own check'
    )
    types = {
      passed: true,
      provider: 'original-own-svelte-check',
      own: { check: ownCheck, build },
      cases: [{ id: 'original-own-svelte-check', passed: true, files: [] }],
      limitation:
        'Actual own svelte-check passed; no per-source-file compiler graph is supplied by this controller. The separate public compiler matrix retains positive/negative qualification.',
    }
    await api.putJSON(typeReport, types, cancellation)
  } else {
    const projectReport = await driver('type-projects')
    const compilerName = spec.framework === 'vue' ? 'vue-tsc' : 'typescript'
    const compilerRoot = join(root, 'node_modules', compilerName)
    const compilerManifest = await api.json(
      join(compilerRoot, 'package.json'),
      cancellation
    )
    const compilerBin =
      typeof compilerManifest.bin === 'string'
        ? compilerManifest.bin
        : compilerManifest.bin?.[spec.framework === 'vue' ? 'vue-tsc' : 'tsc']
    assert.equal(
      typeof compilerBin,
      'string',
      'Installed compiler bin is missing'
    )
    const compilerPath = await cancellation.fs.realpath(
      join(compilerRoot, compilerBin)
    )
    assert.ok(
      api.inside(root, compilerPath),
      'Installed compiler escapes consumer'
    )
    const projects = []
    for (const [index, project] of projectReport.projects.entries()) {
      const command = await api.run(
        ctx,
        `${spec.id}-own-compiler-files-${index}`,
        ctx.toolchain.node,
        [
          compilerPath,
          '--project',
          project.config,
          '--listFilesOnly',
          '--pretty',
          'false',
        ],
        isolation
      )
      const outputPath = join(
        root,
        '.qualification',
        `original-compiler-files-${index}.txt`
      )
      // Consume the complete owned log, not run()'s bounded stdout tail.
      await writeFile(outputPath, await readFile(command.log))
      projects.push({ ...project, command, outputPath })
    }
    await api.putJSON(
      join(root, '.qualification/original-type-input.json'),
      {
        provider:
          spec.framework === 'vue'
            ? 'original-own-vue-tsc-listFilesOnly'
            : 'original-own-tsc-listFilesOnly',
        compiler: projectReport.compiler,
        own: { check: ownCheck, build },
        projects,
      },
      cancellation
    )
    types = await driver('type-files')
    await api.putJSON(typeReport, types, cancellation)
  }
  const graph = await driver('build')
  let ssr
  if (spec.kind !== 'kit') {
    await writeFile(
      join(root, '.qualification/original-ssr-entry.mjs'),
      ssrEntry(spec.framework)
    )
    const compiled = await driver('ssr')
    const proof = await driver('ssr-proof')
    ssr = {
      root: join(root, '.qualification/original-ssr'),
      entry: compiled.entry,
      graph: compiled,
      proof,
      files: await api.inventory(
        join(root, '.qualification/original-ssr'),
        undefined,
        cancellation
      ),
    }
  }
  const hdrRoot = join(root, '.qualification/hdr')
  await api.copySources(
    join(api.checkout, 'packages/ui/assets/hdr'),
    hdrRoot,
    cancellation
  )
  const hdrFiles = await api.inventory(hdrRoot, undefined, cancellation)
  cell.runtimeAssets = toolchain.runtimeAssets.map((asset) => {
    const file = hdrFiles.find((file) => file.path === asset.filename)
    assert.ok(file, 'Missing actual HDR payload: ' + asset.filename)
    return { ...asset, path: join(hdrRoot, file.path), sha256: file.sha256 }
  })
  cell.launch = originalStarterLaunch(
    ctx,
    cell,
    toolchain.packages.vite.root,
    api
  )
  const productionRoot = join(root, spec.kind === 'kit' ? 'build' : 'dist')
  const installed = await api.installedEvidence(root, selected, cancellation)
  cell.lock = {
    manager: 'bun',
    path: 'bun.lock',
    sha256: lockSHA256,
    generation: lockGeneration,
    install,
    frozen: true,
    strictPeers: true,
  }
  cell.runtimeContract = {
    fixture: 'window.packedGradientStarter',
    observe: 'observe()',
    teardown: 'await unmount()',
    qualifier: 'qualifyStarterControls',
    options: { framework: spec.framework, backends: ['auto', 'webgl2'] },
    assets:
      'Exact installed Core environment URLs fulfilled with SHA-verified real HDR bytes; no synthetic success or source/config mutation',
    acceptance:
      'Prepared only; actual unchanged original default-page controls/backend/loss/time/final-output/retirement require separate browser execution.',
  }
  cell.evidence = {
    status: 'prepared-not-browser-qualified',
    isolation: {
      kind: 'bubblewrap-checkout-hidden',
      checkoutHidden: api.checkout,
      prefix: ctx.prefix,
      node: ctx.toolchain.node,
    },
    relocation: {
      from: stage,
      to: root,
      method: 'rename',
      beforeDependencyAcquisition: true,
      lockSHA256,
    },
    toolchain,
    install,
    lockGeneration,
    own: { scripts: manifest.scripts, check: ownCheck, build, graph },
    graph,
    ...(ssr
      ? { ssr: ssr.proof }
      : {
          ssr: {
            kind: 'normal-kit-production-adapter',
            browserHTTPProofRequired: true,
          },
        }),
    types: {
      report: typeReport,
      passed: types.passed,
      cases: types.cases.length,
      provider: types.provider,
      ...(types.limitation ? { limitation: types.limitation } : {}),
    },
  }
  provenance.status = 'prepared-not-browser-qualified'
  provenance.qualification = {
    lockGeneration: cell.lock,
    relocation: cell.evidence.relocation,
    registryPublicationClaimed: false,
    browserAcceptance: false,
  }
  await api.putJSON(
    join(root, '.qualification/starter-handoff.json'),
    provenance,
    cancellation
  )
  cell.provenancePath = join(root, '.qualification/starter-handoff.json')
  cell.artifacts = {
    installed,
    production: {
      root: productionRoot,
      files: await api.inventory(productionRoot, undefined, cancellation),
    },
    publicAssets: { root: hdrRoot, files: hdrFiles },
    ...(ssr ? { ssr } : {}),
    typeReport,
    qualificationReport: join(
      root,
      '.qualification/original-qualification.json'
    ),
  }
  await api.putJSON(
    cell.artifacts.qualificationReport,
    cell.evidence,
    cancellation
  )
  cell.artifacts.inputs = {
    root,
    files: await api.inventory(root, inputFilter, cancellation),
  }
  const dependencyRoot = join(root, 'node_modules')
  cell.artifacts.dependencies = {
    root: dependencyRoot,
    files: await api.inventory(
      dependencyRoot,
      (_path, item) => !item.isSymbolicLink(),
      cancellation
    ),
    links: await api.dependencyLinks(
      dependencyRoot,
      cancellation,
      spec.framework === 'svelte'
    ),
  }
  await assertOriginalStarter(cell, ctx, packages, api)
  return cell
}

export async function assertOriginalStarter(cell, ctx, packages, api) {
  const cancellation = ctx.cancellation
  const { readFile } = cancellation.fs
  const spec = originalStarterCells.find((spec) => spec.id === cell.id)
  assert.ok(spec, 'Unknown original starter')
  for (const [key, value] of Object.entries(spec))
    assert.equal(cell[key], value)
  assert.equal(cell.root, join(ctx.root, 'original-starters', spec.id))
  assert.equal(
    cell.sourceRoot,
    join(api.checkout, 'apps/examples', spec.sourceDirectory)
  )
  assert.equal(cell.mode, 'production')
  assert.equal(cell.baseURL, `http://127.0.0.1:${spec.port}`)
  assert.deepEqual(cell.packageKinds, packageKinds(spec))
  assert.deepEqual(
    await api.inventory(
      cell.sourceRoot,
      originalSourceFilter(api),
      cancellation
    ),
    cell.sourceInventory,
    'Original starter source changed; prepare a fresh candidate'
  )
  assert.equal(
    sha(await readFile(join(cell.sourceRoot, 'package.json'))),
    cell.sourceManifestSHA256
  )
  const provenance = await api.json(cell.provenancePath, cancellation)
  assert.equal(
    provenance.schemaVersion,
    3,
    'Stale original starter handoff schema'
  )
  assert.equal(
    provenance.originalManifest.snapshotPath,
    '.qualification/original-package.json'
  )
  assert.equal(
    sha(
      await readFile(join(cell.root, provenance.originalManifest.snapshotPath))
    ),
    cell.sourceManifestSHA256,
    'Original public manifest snapshot changed'
  )
  const expectedManifest = api.pinPackedManifest(
    await api.json(join(cell.sourceRoot, 'package.json'), cancellation),
    provenance.overrides
  )
  assert.deepEqual(
    await api.json(join(cell.root, 'package.json'), cancellation),
    expectedManifest,
    'Packed manifest changed beyond the declared Bun overlay'
  )
  await api.assertFiles(
    cell.root,
    cell.sourceInventory.filter(immutableSource),
    cancellation
  )
  assert.equal(
    cell.provenancePath,
    join(cell.root, '.qualification/starter-handoff.json')
  )
  assert.equal(provenance.status, 'prepared-not-browser-qualified')
  assert.equal(provenance.originalManifest.sha256, cell.sourceManifestSHA256)
  assert.deepEqual(
    provenance.originalFiles.map(({ path, sha256 }) => ({ path, sha256 })),
    cell.sourceInventory
  )
  assert.equal(
    sha(await readFile(join(cell.root, 'package.json'))),
    provenance.manifest.overlaySHA256
  )
  assert.equal(provenance.manifest.packageManager, 'bun@1.4.4')
  const expectedReferences = cell.sourceInventory.filter((file) =>
    Object.hasOwn(starterSourceReferenceFiles, file.path)
  )
  assert.deepEqual(
    provenance.sourceReferences.map((reference) => reference.path).sort(),
    expectedReferences.map((file) => file.path).sort()
  )
  for (const reference of provenance.sourceReferences) {
    const original = expectedReferences.find(
      (file) => file.path === reference.path
    )
    assert.deepEqual(
      { kind: reference.kind, format: reference.format },
      starterSourceReferenceFiles[reference.path]
    )
    assert.equal(reference.status, 'historical-reference-only-not-executed')
    assert.equal(
      reference.snapshotPath,
      `.qualification/source-reference/${reference.path}`
    )
    assert.equal(reference.sha256, original.sha256)
    const bytes = await readFile(join(cell.root, reference.snapshotPath))
    assert.equal(
      sha(bytes),
      original.sha256,
      'Original source reference bytes changed'
    )
    assert.equal(bytes.length, reference.bytes)
    assert.equal(
      reference.bytes,
      provenance.originalFiles.find((file) => file.path === reference.path)
        .bytes
    )
    if (reference.path !== 'bun.lock')
      assert.equal(
        await api.exists(join(cell.root, reference.path), cancellation),
        false,
        'Historical source reference became an active consumer input'
      )
  }
  assert.deepEqual(provenance.artifacts, cell.packedArtifacts)
  assert.deepEqual(Object.keys(cell.packedArtifacts).sort(), [
    'adapter',
    'core',
    'engine',
  ])
  for (const [index, role] of ['core', 'engine', 'adapter'].entries()) {
    const packed = cell.packedArtifacts[role],
      artifact = packages[cell.packageKinds[index]]
    assert.equal(packed.name, artifact.name)
    assert.equal(packed.sha256, artifact.sha256)
    assert.ok(
      packed.path.startsWith(
        '.qualification/artifacts/' + packed.sha256 + '-'
      ) &&
        !packed.path.includes('..') &&
        packed.path.endsWith('.tgz')
    )
    assert.equal(
      sha(await readFile(join(cell.root, packed.path))),
      artifact.sha256
    )
    assert.equal(provenance.overrides[artifact.name], 'file:./' + packed.path)
  }
  assert.equal(cell.lock.manager, 'bun')
  assert.equal(cell.lock.path, 'bun.lock')
  assert.equal(cell.lock.frozen, true)
  assert.equal(cell.lock.strictPeers, true)
  assert.equal(
    sha(await readFile(join(cell.root, cell.lock.path))),
    cell.lock.sha256
  )
  assert.deepEqual(provenance.qualification.lockGeneration, cell.lock)
  assert.deepEqual(
    provenance.qualification.relocation,
    cell.evidence.relocation
  )
  assert.equal(cell.evidence.relocation.beforeDependencyAcquisition, true)
  assert.equal(cell.evidence.relocation.method, 'rename')
  assert.equal(cell.evidence.relocation.to, cell.root)
  assert.equal(cell.evidence.relocation.lockSHA256, cell.lock.sha256)
  assert.equal(
    await api.exists(cell.evidence.relocation.from, cancellation),
    false
  )
  assert.equal(cell.evidence.status, 'prepared-not-browser-qualified')
  assert.deepEqual(
    await api.json(cell.artifacts.qualificationReport, cancellation),
    cell.evidence
  )
  assert.equal(cell.runtimeContract.fixture, 'window.packedGradientStarter')
  assert.equal(cell.runtimeContract.qualifier, 'qualifyStarterControls')
  assert.deepEqual(cell.runtimeContract.options, {
    framework: spec.framework,
    backends: ['auto', 'webgl2'],
  })
  const selected = Object.fromEntries(
    cell.packageKinds.map((kind) => [kind, packages[kind]])
  )
  assert.deepEqual(
    await api.installedEvidence(cell.root, selected, cancellation),
    cell.artifacts.installed,
    'Original starter installed SDK or installer metadata changed'
  )
  const viteRoot = await cancellation.fs.realpath(
    join(cell.root, 'node_modules/vite')
  )
  assert.deepEqual(
    cell.launch,
    originalStarterLaunch(ctx, cell, viteRoot, api),
    'Original starter launch changed'
  )
  assert.equal(cell.evidence.isolation.kind, 'bubblewrap-checkout-hidden')
  assert.deepEqual(cell.evidence.isolation.prefix, ctx.prefix)
  assert.equal(cell.evidence.isolation.node, ctx.toolchain.node)
  assert.ok(
    cell.launch.args.includes('--tmpfs') &&
      cell.launch.args.includes(api.checkout),
    'Original launch lost checkout denial'
  )
  assert.ok(cell.evidence.own.build.log && cell.evidence.own.check)
  const release = cell.evidence.toolchain
  assert.ok(
    Array.isArray(release.graph) && release.graph.length,
    'Original installed runtime graph is missing'
  )
  for (const row of release.graph) {
    assert.ok(api.inside(cell.root, row.root))
    assert.equal(await cancellation.fs.realpath(row.root), row.root)
    const manifest = await api.json(
      join(row.root, 'package.json'),
      cancellation
    )
    assert.equal(manifest.name, row.name)
    assert.equal(manifest.version, row.version)
    assert.deepEqual(
      Object.keys(row.dependencies).sort(),
      Object.keys(manifest.dependencies ?? {}).sort()
    )
    for (const [name, root] of Object.entries(row.dependencies)) {
      assert.ok(api.inside(cell.root, root))
      assert.equal(
        (await api.json(join(root, 'package.json'), cancellation)).name,
        name
      )
      assert.ok(
        release.graph.some((item) => item.root === root),
        'Original dependency graph is not closed'
      )
    }
  }
  assert.ok(Array.isArray(release.conditionalEntries))
  if (spec.framework !== 'svelte')
    assert.deepEqual(release.conditionalEntries, [])
  for (const item of release.conditionalEntries) {
    assert.equal(spec.framework, 'svelte')
    const resolution = item.entryResolution
    assert.equal(resolution.method, 'vite-public-entry-from-installed-consumer')
    assert.equal(resolution.specifier, item.name)
    assert.equal(resolution.exportKey, '.')
    assert.equal(resolution.environment, 'client')
    assert.equal(resolution.conditions.resolver, 'vite-client-build')
    assert.ok(resolution.conditions.configured.includes('svelte'))
    assert.deepEqual(resolution.conditions.effective, [
      ...resolution.conditions.configured.map((condition) =>
        condition === 'development|production'
          ? resolution.conditions.isProduction
            ? 'production'
            : 'development'
          : condition
      ),
      'import',
      'default',
    ])
    assert.equal(resolution.importer, join(resolution.parent, 'package.json'))
    for (const path of [
      item.root,
      item.entry,
      resolution.parent,
      resolution.configFile,
    ]) {
      assert.ok(api.inside(cell.root, path))
      assert.equal(await cancellation.fs.realpath(path), path)
    }
    const manifestPath = join(item.root, 'package.json')
    const manifest = await api.json(manifestPath, cancellation)
    assert.equal(manifest.name, item.name)
    assert.equal(manifest.version, item.version)
    assert.equal(sha(await readFile(manifestPath)), resolution.manifestSHA256)
    assert.equal(sha(await readFile(item.entry)), resolution.fileSHA256)
    assert.equal(
      sha(await readFile(resolution.configFile)),
      resolution.configSHA256
    )
    assert.equal(resolution.resolvedURL, pathToFileURL(item.entry).href)
    assert.ok(
      resolution.plugins.some((name) => name.startsWith('vite-plugin-svelte'))
    )
    if (release.packages[item.name]?.root === item.root)
      assert.equal(release.packages[item.name].entry, item.entry)
  }
  for (const report of [cell.evidence.graph, cell.artifacts.ssr?.graph].filter(
    Boolean
  )) {
    for (const part of report.graph) {
      assert.ok(api.inside(cell.root, part.outputDirectory))
      for (const chunk of part.chunks.filter(
        (chunk) => chunk.type === 'chunk'
      )) {
        assert.equal(chunk.path, join(part.outputDirectory, chunk.fileName))
        assert.equal(sha(await readFile(chunk.path)), chunk.sha256)
      }
      for (const item of part.modules) {
        for (const resolution of item.externalResolutions ?? []) {
          assert.equal(item.external, true)
          assert.equal(item.originalSpecifier, item.id)
          assert.equal(resolution.specifier, item.id)
          assert.equal(
            resolution.method,
            'node-import-meta-resolve-from-emitted-consumer'
          )
          assert.equal(resolution.conditions.resolver, 'node-esm-default')
          const importer = part.chunks.find(
            (chunk) => chunk.path === resolution.importer
          )
          assert.ok(
            importer,
            'External resolution has no actual emitted parent'
          )
          assert.equal(importer.sha256, resolution.importerSHA256)
          assert.equal(
            resolution.parentURL,
            pathToFileURL(resolution.importer).href
          )
          assert.equal(
            [...importer.imports, ...importer.dynamicImports].includes(item.id),
            resolution.emittedImport
          )
          assert.ok(api.inside(cell.root, resolution.file))
          assert.equal(
            sha(await readFile(resolution.file)),
            resolution.fileSHA256
          )
          assert.deepEqual(item.package, resolution.package)
          assert.equal(resolution.file, item.package.entry)
          assert.ok(
            release.graph.some(
              (row) =>
                row.root === item.package.root &&
                row.name === item.package.name &&
                row.version === item.package.version
            ),
            'External owner is absent from installed runtime graph'
          )
        }
      }
    }
  }
  assert.equal(
    cell.artifacts.typeReport,
    join(cell.root, '.qualification/original-types-report.json')
  )
  const types = await api.json(cell.artifacts.typeReport, cancellation)
  assert.equal(
    types.passed,
    true,
    'Original own compiler qualification did not pass'
  )
  assert.deepEqual(types.own, {
    check: cell.evidence.own.check,
    build: cell.evidence.own.build,
  })
  assert.equal(types.own.build.exitCode, 0)
  assert.equal(types.own.check.exitCode, 0)
  if (spec.framework === 'svelte') {
    assert.equal(types.provider, 'original-own-svelte-check')
    assert.ok(types.limitation.includes('no per-source-file compiler graph'))
    assert.deepEqual(types.cases, [
      { id: 'original-own-svelte-check', passed: true, files: [] },
    ])
  } else {
    assert.equal(
      types.provider,
      spec.framework === 'vue'
        ? 'original-own-vue-tsc-listFilesOnly'
        : 'original-own-tsc-listFilesOnly'
    )
    assert.ok(
      types.cases.length && types.cases.every((test) => test.files.length),
      'Missing actual original compiler source-file graph'
    )
    for (const test of types.cases) {
      assert.ok(
        api.inside(cell.root, test.project) &&
          api.inside(cell.root, test.listing.path)
      )
      assert.equal(sha(await readFile(test.project)), test.projectSHA256)
      assert.equal(sha(await readFile(test.listing.path)), test.listing.sha256)
      assert.equal(test.command.exitCode, 0)
      for (const file of test.files) {
        assert.ok(
          api.inside(cell.root, file.path) &&
            api.inside(cell.root, file.owner.root)
        )
        assert.equal(file.package, file.owner.name)
        assert.equal(await cancellation.fs.realpath(file.path), file.path)
        assert.equal(sha(await readFile(file.path)), file.sha256)
        assert.equal(
          (await api.json(join(file.owner.root, 'package.json'), cancellation))
            .name,
          file.package
        )
      }
    }
  }
  assert.ok(
    cell.evidence.graph.graph.some((part) => part.publicEntries.length > 0)
  )
  assert.deepEqual(cell.evidence.own.graph, cell.evidence.graph)
  assert.equal(
    cell.artifacts.production.root,
    join(cell.root, spec.kind === 'kit' ? 'build' : 'dist')
  )
  assert.ok(
    cell.artifacts.production.files.some(
      (file) => file.path === (spec.kind === 'kit' ? 'index.js' : 'index.html')
    )
  )
  if (spec.kind !== 'kit') {
    const ssr = cell.artifacts.ssr
    assert.equal(ssr.root, join(cell.root, '.qualification/original-ssr'))
    assert.equal(ssr.entry, join(ssr.root, 'entry.mjs'))
    assert.equal(ssr.proof.passed, true)
    assert.equal(ssr.proof.browserGlobalsAbsent, true)
    assert.deepEqual(ssr.proof.fetchAttempts, [])
    assert.equal(ssr.proof.htmlSHA256, sha(ssr.proof.html))
    assert.deepEqual(
      await api.json(ssr.proof.report, cancellation),
      Object.fromEntries(
        Object.entries(ssr.proof).filter(
          ([key]) => !['report', 'log'].includes(key)
        )
      )
    )
  } else {
    assert.equal(cell.artifacts.ssr, undefined)
    assert.ok(
      cell.evidence.graph.graph.some((part) =>
        part.modules.some((item) =>
          item.id.includes('/src/routes/+page.svelte')
        )
      ),
      'Original Kit production graph has no real route'
    )
  }
  for (const [name, item] of Object.entries(cell.artifacts)) {
    if (!item?.root || !item.files) continue
    assert.ok(api.inside(cell.root, item.root))
    assert.deepEqual(
      await api.inventory(
        item.root,
        name === 'inputs'
          ? inputFilter
          : name === 'dependencies'
            ? (_path, entry) => !entry.isSymbolicLink()
            : undefined,
        cancellation
      ),
      item.files,
      'Original starter ' + name + ' inventory changed'
    )
  }
  assert.deepEqual(
    await api.dependencyLinks(
      cell.artifacts.dependencies.root,
      cancellation,
      spec.framework === 'svelte'
    ),
    cell.artifacts.dependencies.links
  )
  assert.equal(cell.runtimeAssets.length, 3)
  for (const asset of cell.runtimeAssets) {
    assert.equal(
      asset.path,
      join(cell.artifacts.publicAssets.root, asset.filename)
    )
    assert.equal(sha(await readFile(asset.path)), asset.sha256)
    assert.deepEqual(
      cell.evidence.toolchain.runtimeAssets.find(
        (item) => item.preset === asset.preset
      ),
      { preset: asset.preset, filename: asset.filename, url: asset.url }
    )
  }
}

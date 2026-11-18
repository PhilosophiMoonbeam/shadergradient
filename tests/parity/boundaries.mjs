// Read-only M7.1 consumer of M8.3's ONE preparation transaction.
// No installs, builds, source-text assertions, servers, or browser acquisition.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import { builtinModules, registerHooks } from 'node:module'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadPreparedNativeConsumers } from '../svelte/package-consumers.mjs'
import { originalStarterCells } from './original-starters.mjs'

const checkout = fileURLToPath(new URL('../../', import.meta.url))
const layers = {
  core: {
    name: '@shadergradient/core',
    directory: 'shadergradient-core',
    allows: [],
  },
  three: {
    name: '@shadergradient/three',
    directory: 'shadergradient-three',
    allows: ['core'],
  },
  native: {
    name: '@shadergradient/svelte',
    directory: 'shadergradient-svelte',
    allows: ['core', 'three'],
  },
  react: {
    name: '@shadergradient/react',
    directory: 'shadergradient',
    allows: ['core', 'three'],
  },
  vue: {
    name: '@shadergradient/vue',
    directory: 'shadergradient-vue',
    allows: ['core', 'three'],
  },
}
const kindFor = new Map(
  Object.entries(layers).map(([kind, layer]) => [layer.name, kind])
)
const framework = (name) =>
  /^(?:react(?:-dom|-reconciler)?|svelte|vue|@react-three\/[^/]+|@threlte\/[^/]+|@tresjs\/[^/]+|@vue\/[^/]+)$/.test(
    name
  )
const builtins = new Set(
  builtinModules.flatMap((name) => [
    name,
    name.replace(/^node:/, ''),
    `node:${name}`,
  ])
)
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const within = (root, path) => {
  const rel = relative(root, path)
  return (
    rel === '' ||
    (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`))
  )
}
const packageName = (specifier) =>
  specifier.startsWith('@')
    ? specifier.split('/').slice(0, 2).join('/')
    : specifier.split('/')[0]
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
const check = (signal) => signal?.throwIfAborted()

let resolutionSerial = 0
function resolveNodeImport(specifier, importer) {
  // Node's default ESM resolver, with a consumer parent and no temporary files.
  const probe = `shadergradient-boundary-resolution:${resolutionSerial++}`
  let conditions
  const hooks = registerHooks({
    resolve(request, context, nextResolve) {
      if (request !== probe) return nextResolve(request, context)
      conditions = [...context.conditions]
      return nextResolve(specifier, {
        ...context,
        parentURL: pathToFileURL(importer).href,
      })
    },
  })
  try {
    const url = import.meta.resolve(probe)
    assert.ok(conditions, 'Node did not apply consumer-parent resolution hook')
    return { url, conditions }
  } finally {
    hooks.deregister()
  }
}

function acyclic(graph, label) {
  const visiting = new Set(),
    visited = new Set(),
    stack = []
  function visit(node) {
    assert.ok(
      !visiting.has(node),
      `${label} cycle: ${[...stack, node].join(' -> ')}`
    )
    if (visited.has(node)) return
    visiting.add(node)
    stack.push(node)
    for (const target of graph.get(node) ?? []) visit(target)
    stack.pop()
    visiting.delete(node)
    visited.add(node)
  }
  for (const node of graph.keys()) visit(node)
}

function layerEdge(from, to, label) {
  if (from === to) return
  assert.ok(
    layers[from].allows.includes(to),
    `${label}: forbidden ${layers[from].name} -> ${layers[to].name}`
  )
}

function exportTargets(value, types = false, result = []) {
  if (typeof value === 'string') result.push({ path: value, types })
  else if (Array.isArray(value))
    for (const nested of value) exportTargets(nested, types, result)
  else if (value && typeof value === 'object')
    for (const [condition, nested] of Object.entries(value))
      exportTargets(nested, types || condition === 'types', result)
  return result
}

async function publicSurface(root, manifest) {
  assert.ok(
    manifest.exports && Object.hasOwn(manifest.exports, '.'),
    `${manifest.name}: missing selected public root exports`
  )
  const entries = new Map(),
    all = new Set()
  for (const [subpath, entry] of Object.entries(manifest.exports)) {
    assert.ok(
      subpath === '.' || subpath.startsWith('./'),
      `${manifest.name}: unsupported exports shape`
    )
    const targets = exportTargets(entry)
    assert.ok(targets.length, `${manifest.name}${subpath}: empty export`)
    const files = []
    for (const target of targets) {
      const distribution = subpath === './webgpu' ? './dist-webgpu/' : './dist/'
      // The frozen SDK surface has explicit entries, not a private-source wildcard.
      assert.ok(
        target.path.startsWith(distribution) &&
          !target.path.includes('*') &&
          !target.path.split('/').includes('..'),
        `${manifest.name}${subpath}: non-distribution/private export ${target.path}`
      )
      const path = await realpath(resolve(root, target.path))
      assert.ok(
        within(root, path),
        `${manifest.name}: exported symlink escapes package`
      )
      await readFile(path)
      all.add(path)
      files.push({ ...target, file: path })
    }
    assert.ok(
      files.some((item) => item.types),
      `${manifest.name}${subpath}: missing selected declarations`
    )
    assert.ok(
      files.some((item) => !item.types),
      `${manifest.name}${subpath}: missing selected runtime`
    )
    entries.set(subpath, files)
  }
  return { entries, all }
}

function assertManifestLayer(kind, manifest, graph) {
  const declarations = {
    ...manifest.dependencies,
    ...manifest.optionalDependencies,
    ...manifest.peerDependencies,
  }
  if (kind === 'core')
    assert.equal(
      Object.keys(declarations).length,
      0,
      'Core must have no runtime dependencies or peers'
    )
  for (const name of Object.keys(declarations)) {
    const target = kindFor.get(name)
    if (target) {
      layerEdge(kind, target, 'Packed manifest')
      graph.get(kind).add(target)
    }
    if (kind === 'three')
      assert.ok(
        name === '@shadergradient/core' || name === 'three',
        `Concrete engine has an unrelated/framework dependency: ${name}`
      )
    if (kind === 'native')
      assert.ok(
        !framework(name) || name === 'svelte' || name.startsWith('@threlte/'),
        `Native manifest imports a foreign framework: ${name}`
      )
    if (kind === 'react')
      assert.ok(
        !framework(name) ||
          name.startsWith('react') ||
          name.startsWith('@react-three/'),
        `React manifest imports a foreign framework: ${name}`
      )
    if (kind === 'vue')
      assert.ok(
        !framework(name) ||
          name === 'vue' ||
          name.startsWith('@vue/') ||
          name.startsWith('@tresjs/'),
        `Vue manifest imports a foreign framework: ${name}`
      )
  }
  if (kind === 'three')
    assert.equal(
      manifest.peerDependencies?.three,
      '0.186.1',
      'Concrete engine revision must stay explicit'
    )
}

function graphReports(cell) {
  const reports = [{ label: 'production', value: cell.evidence?.graph }]
  if (cell.evidence?.starter?.graph)
    reports.push({ label: 'starter', value: cell.evidence.starter.graph })
  if (cell.evidence?.treeShaking)
    reports.push({ label: 'minimal', value: cell.evidence.treeShaking })
  if (cell.artifacts?.ssr?.graph)
    reports.push({ label: 'ssr', value: cell.artifacts.ssr.graph })
  return reports
}

async function auditCell(cell, packageGraph, signal, reachableRuntime) {
  check(signal)
  const kind = cell.entry
    ? cell.kind
    : cell.framework === 'react' || cell.framework === 'vue'
      ? cell.framework
      : 'native'
  const legacy = cell.entry === 'root'
  const expectedKinds = new Set(['core', ...(legacy ? [] : ['three']), kind])
  const installed = new Map(),
    ownerCache = new Map(),
    digestCache = new Map()
  for (const selected of expectedKinds) {
    const artifact = cell.artifacts?.installed?.[selected]
    assert.ok(
      artifact,
      `${cell.id}: missing SELECTED installed ${selected} provider`
    )
    const root = await realpath(artifact.root),
      manifest = await json(join(root, 'package.json'))
    assert.equal(manifest.name, layers[selected].name)
    const surface = await publicSurface(root, manifest)
    if (selected === kind && kind !== 'native')
      assert.ok(
        surface.entries.has('./webgpu'),
        `${cell.id}: SELECTED modern export is absent; no root substitution or skipped cell`
      )
    installed.set(selected, {
      root,
      manifest,
      surface,
      files: new Map(artifact.files.map((file) => [file.path, file])),
    })
  }
  const adapter = installed.get(kind)
  const rootFiles = new Set(
    adapter.surface.entries.get('.').map((item) => item.file)
  )
  const modernFiles = new Set(
    (adapter.surface.entries.get('./webgpu') ?? []).map((item) => item.file)
  )
  const selectedRuntime = new Set(
    adapter.surface.entries
      .get(legacy || kind === 'native' ? '.' : './webgpu')
      .filter((item) => !item.types)
      .map((item) => item.file)
  )
  const release = cell.evidence?.toolchain
  assert.ok(
    Array.isArray(release?.graph) && release.graph.length,
    `${cell.id}: missing actual installed dependency graph`
  )
  const threeRoot = await realpath(release.packages.three.root)
  if (!legacy)
    assert.equal(
      release.packages.three.version,
      '0.186.1',
      `${cell.id}: modern tree has the wrong concrete Three revision`
    )
  const releaseRoots = new Map()
  for (const row of release.graph) {
    check(signal)
    const root = await realpath(row.root)
    assert.ok(
      within(cell.root, root),
      `${cell.id}: installed dependency escapes isolated consumer`
    )
    const manifest = await json(join(root, 'package.json')),
      from = kindFor.get(row.name)
    assert.equal(manifest.name, row.name)
    assert.equal(manifest.version, row.version)
    releaseRoots.set(root, { name: manifest.name, version: manifest.version })
    assert.ok(
      !foreign(row.name),
      `${cell.id}: foreign framework in resolved release graph: ${row.name}`
    )
    assert.deepEqual(
      Object.keys(row.dependencies).sort(),
      Object.keys(manifest.dependencies ?? {}).sort(),
      `${cell.id}: incomplete resolved release dependencies for ${row.name}`
    )
    if (from)
      assert.equal(
        root,
        installed.get(from)?.root,
        `${cell.id}: unselected/duplicate SDK release identity ${row.name}`
      )
    if (row.name === 'three')
      assert.equal(
        root,
        threeRoot,
        `${cell.id}: duplicate Three release identity`
      )
    for (const [name, path] of Object.entries(row.dependencies)) {
      const targetRoot = await realpath(path),
        target = await json(join(targetRoot, 'package.json'))
      assert.ok(within(cell.root, targetRoot))
      assert.equal(
        target.name,
        name,
        `${cell.id}: resolved dependency identity mismatch`
      )
      const to = kindFor.get(name)
      if (from && to) {
        layerEdge(from, to, 'Resolved release dependency')
        packageGraph.get(from).add(to)
      }
      if (name === 'three')
        assert.equal(
          targetRoot,
          threeRoot,
          `${cell.id}: dependency resolves another Three identity`
        )
    }
  }

  async function owner(id) {
    // Rollup virtual modules are followed through their actual recorded edges.
    const path = id.split('?')[0]
    if (!isAbsolute(path)) return undefined
    const actual = await realpath(path)
    assert.ok(
      within(cell.root, actual),
      `${cell.id}: resolved module escapes isolated consumer: ${id}`
    )
    if (ownerCache.has(actual)) return ownerCache.get(actual)
    let directory = dirname(actual),
      identity
    const searched = []
    for (;;) {
      if (ownerCache.has(directory)) {
        identity = ownerCache.get(directory)
        break
      }
      searched.push(directory)
      try {
        const manifest = await json(join(directory, 'package.json'))
        if (manifest.name) {
          identity = {
            root: directory,
            name: manifest.name,
            kind: kindFor.get(manifest.name),
            manifest,
          }
          break
        }
      } catch (error) {
        if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error
      }
      const next = dirname(directory)
      assert.notEqual(
        next,
        directory,
        `${cell.id}: module has no package owner: ${id}`
      )
      directory = next
    }
    for (const path of searched) ownerCache.set(path, identity)
    const result = { ...identity, file: actual }
    ownerCache.set(actual, result)
    return result
  }

  async function assertIdentity(identity) {
    if (identity?.name === 'three')
      assert.equal(
        identity.root,
        threeRoot,
        `${cell.id}: built graph resolves another Three identity`
      )
    if (legacy && identity?.name === 'three') {
      const rel = relative(identity.root, identity.file).split(sep).join('/')
      const modernTargets = ['./webgpu', './tsl']
        .flatMap((key) => exportTargets(identity.manifest.exports?.[key]))
        .filter((item) => !item.types)
      assert.ok(
        !modernTargets.some(
          (item) => resolve(identity.root, item.path) === identity.file
        ) &&
          !/^(?:src\/(?:nodes|renderers\/(?:common|webgpu))\/|build\/three\.(?:webgpu|tsl))/.test(
            rel
          ),
        `${cell.id}: legacy root imports modern Three module ${identity.file}`
      )
    }
    if (!identity?.kind) return
    const artifact = installed.get(identity.kind)
    assert.ok(
      artifact,
      `${cell.id}: unselected SDK provider in actual built graph: ${identity.name}`
    )
    assert.equal(
      identity.root,
      artifact.root,
      `${cell.id}: duplicate/workspace-aliased SDK identity: ${identity.name}`
    )
    const rel = relative(identity.root, identity.file).split(sep).join('/')
    const expected = artifact.files.get(rel)
    assert.ok(
      expected,
      `${cell.id}: resolved SDK file is not in packed inventory: ${identity.file}`
    )
    if (!digestCache.has(identity.file))
      digestCache.set(identity.file, hash(await readFile(identity.file)))
    assert.equal(
      digestCache.get(identity.file),
      expected.sha256,
      `${cell.id}: built SDK module changed after preparation`
    )
    if (identity.kind === kind && kind !== 'native') {
      assert.ok(
        !(legacy ? modernFiles : rootFiles).has(identity.file),
        `${cell.id}: ${
          legacy
            ? 'legacy graph imports modern entry'
            : 'modern graph imports legacy root'
        }`
      )
    }
  }

  function foreign(name) {
    if (!framework(name)) return false
    if (kind === 'native')
      return !(name === 'svelte' || name.startsWith('@threlte/'))
    if (kind === 'react')
      return !(name.startsWith('react') || name.startsWith('@react-three/'))
    return !(
      name === 'vue' ||
      name.startsWith('@vue/') ||
      name.startsWith('@tresjs/')
    )
  }

  async function externalOwner(item, part, label) {
    assert.ok(
      [
        'original-react',
        'original-vue',
        'original-svelte',
        'original-kit',
      ].includes(cell.id),
      `${cell.id}/${label}: unexpected external module: ${item.id}`
    )
    assert.equal(item.originalSpecifier, item.id)
    assert.ok(
      Array.isArray(item.externalResolutions) &&
        item.externalResolutions.length,
      `${cell.id}/${label}: external module has no actual Node resolution`
    )
    const outputDirectory = await realpath(part.outputDirectory)
    assert.ok(within(cell.root, outputDirectory))
    const runtimeImporters = new Set(
      part.chunks
        .filter(
          (chunk) =>
            chunk.type === 'chunk' &&
            [
              ...(chunk.imports ?? []),
              ...(chunk.dynamicImports ?? []),
            ].includes(item.id)
        )
        .map((chunk) => chunk.path)
    )
    const recordedImporters = new Set()
    let identity
    for (const record of item.externalResolutions) {
      check(signal)
      assert.equal(
        record.method,
        'node-import-meta-resolve-from-emitted-consumer'
      )
      assert.equal(record.specifier, item.id)
      assert.equal(record.conditions?.resolver, 'node-esm-default')
      assert.match(record.conditions.node, /^v\d+\.\d+\.\d+/)
      assert.ok(
        Array.isArray(record.conditions.execArgv) &&
          record.conditions.execArgv.every(
            (argument) => typeof argument === 'string'
          )
      )
      assert.equal(typeof record.conditions.nodeOptions, 'string')
      const importer = await realpath(record.importer)
      const chunk = part.chunks.find(
        (entry) => entry.type === 'chunk' && entry.path === importer
      )
      assert.ok(chunk, `${cell.id}/${label}: external importer was not emitted`)
      assert.ok(within(outputDirectory, importer))
      assert.equal(
        await realpath(resolve(outputDirectory, chunk.fileName)),
        importer
      )
      assert.equal(record.parentURL, pathToFileURL(importer).href)
      const importerBytes = await readFile(importer)
      assert.equal(chunk.bytes, importerBytes.length)
      assert.equal(chunk.sha256, hash(importerBytes))
      assert.equal(record.importerSHA256, chunk.sha256)
      assert.equal(record.emittedImport, runtimeImporters.has(importer))
      if (record.emittedImport) recordedImporters.add(importer)
      const file = await realpath(record.file)
      assert.equal(record.file, file)
      assert.equal(record.resolvedURL, pathToFileURL(file).href)
      assert.equal(record.fileSHA256, hash(await readFile(file)))
      const resolved = await owner(file)
      assert.ok(
        resolved,
        `${cell.id}/${label}: external has no actual package owner`
      )
      assert.ok(
        item.id === resolved.name || item.id.startsWith(`${resolved.name}/`),
        `${cell.id}/${label}: external specifier is not its recorded package`
      )
      assert.equal(
        record.exportKey,
        item.id === resolved.name
          ? '.'
          : `.${item.id.slice(resolved.name.length)}`
      )
      for (const provider of [record.package, item.package]) {
        assert.equal(provider.root, resolved.root)
        assert.equal(provider.name, resolved.name)
        assert.equal(provider.version, resolved.manifest.version)
        assert.equal(provider.entry, file)
      }
      assert.deepEqual(
        releaseRoots.get(resolved.root),
        { name: resolved.name, version: resolved.manifest.version },
        `${cell.id}/${label}: external owner is absent from the complete release graph`
      )
      if (resolved.kind)
        assert.ok(
          installed.get(resolved.kind)?.surface.all.has(file),
          `${cell.id}/${label}: external imports a private/unselected SDK export`
        )
      if (identity) assert.equal(identity.file, file)
      identity = resolved
    }
    assert.deepEqual(
      [...recordedImporters].sort(),
      [...runtimeImporters].sort(),
      `${cell.id}/${label}: external emitted-import provenance is incomplete`
    )
    return { identity, runtime: runtimeImporters.size > 0 }
  }

  async function kitExternalOwner(item, part, modules, emitted) {
    const name = packageName(item.id)
    assert.ok(
      name === 'three' || kindFor.has(name),
      `${cell.id}: unsupported SSR external package ${item.id}`
    )
    assert.deepEqual(item.importedIds, [])
    assert.deepEqual(item.dynamicallyImportedIds, [])
    const sdkKind = kindFor.get(name)
    if (sdkKind) {
      assert.ok(
        installed.has(sdkKind),
        `${cell.id}: unselected SSR SDK external`
      )
      assert.equal(item.id, name, `${cell.id}: private SDK external subpath`)
    }
    const importers = [...modules.values()].filter((module) =>
      [
        ...(module.importedIds ?? []),
        ...(module.dynamicallyImportedIds ?? []),
      ].includes(item.id)
    )
    assert.ok(importers.length, `${cell.id}: orphan SSR external ${item.id}`)
    const chunks = part.chunks.filter(
      (chunk) =>
        chunk.type === 'chunk' &&
        chunk.modules.some(
          (module) =>
            emitted.has(module.id) &&
            importers.some((importer) => importer.id === module.id)
        )
    )
    const parents = new Set([join(cell.root, 'package.json')])
    for (const importer of importers) {
      assert.ok(
        isAbsolute(importer.id),
        `${cell.id}: unproved SSR external importer`
      )
      parents.add(await realpath(importer.id.split('?')[0]))
    }
    const output = cell.artifacts.production
    for (const chunk of chunks) {
      const path = await realpath(join(output.root, 'server', chunk.fileName))
      assert.ok(within(output.root, path))
      const rel = relative(output.root, path).split(sep).join('/')
      const receipt = output.files.find((file) => file.path === rel)
      assert.ok(
        receipt,
        `${cell.id}: SSR external importer missing output receipt`
      )
      const bytes = await readFile(path)
      assert.equal(hash(bytes), receipt.sha256)
      assert.equal(bytes.length, chunk.bytes)
      parents.add(path)
    }
    const resolutions = []
    let identity
    for (const importer of parents) {
      assert.ok(within(cell.root, importer))
      const resolution = resolveNodeImport(item.id, importer)
      assert.ok(resolution.url.startsWith('file:'))
      const file = await realpath(fileURLToPath(resolution.url))
      const resolved = await owner(file)
      assert.equal(
        resolved?.name,
        name,
        `${cell.id}: SSR external owner mismatch`
      )
      assert.deepEqual(
        releaseRoots.get(resolved.root),
        { name, version: resolved.manifest.version },
        `${cell.id}: SSR external is outside the prepared release graph`
      )
      const dependencies = cell.artifacts.dependencies
      for (const path of [file, join(resolved.root, 'package.json')]) {
        const rel = relative(dependencies.root, path).split(sep).join('/')
        const receipt = dependencies.files.find((entry) => entry.path === rel)
        assert.ok(
          receipt,
          `${cell.id}: SSR external missing prepared identity ${path}`
        )
        assert.equal(hash(await readFile(path)), receipt.sha256)
      }
      if (sdkKind)
        assert.ok(
          installed.get(sdkKind).surface.all.has(file),
          `${cell.id}: SSR external is not a selected public SDK export`
        )
      if (identity) assert.equal(file, identity.file)
      identity = resolved
      resolutions.push({
        importer,
        resolvedURL: resolution.url,
        file,
        sha256: hash(await readFile(file)),
        conditions: resolution.conditions,
      })
    }
    return {
      identity,
      runtime: chunks.length > 0,
      evidence: {
        specifier: item.id,
        method: 'actual-node-esm-default-with-consumer-parent',
        node: process.version,
        resolutions,
      },
    }
  }

  const summaries = []
  for (const { label, value } of graphReports(cell)) {
    assert.ok(
      Array.isArray(value?.graph) && value.graph.length,
      `${cell.id}/${label}: missing actual bundler graph`
    )
    const outputOnlyRuntimeModules = []
    const frameworkHandoffs = []
    const ssrExternalResolutions = []
    let moduleCount = 0,
      emittedModuleCount = 0,
      edgeCount = 0,
      externalModuleCount = 0,
      selectedSeen = false
    for (const part of value.graph) {
      assert.ok(
        Array.isArray(part.modules) && part.modules.length,
        `${cell.id}/${label}: empty built module graph`
      )
      assert.ok(
        Array.isArray(part.chunks) && part.chunks.length,
        `${cell.id}/${label}: no emitted chunks`
      )
      const modules = new Map(part.modules.map((item) => [item.id, item])),
        emitted = new Set(),
        owners = new Map(),
        sdkModules = new Map(),
        runtimeExternals = new Set()
      const handoffs = new Set()
      const nodeHandoff = modules.get('#@sveltejs/adapter-node')
      if (nodeHandoff) {
        // Adapter-node 6 externalizes this handoff, rewritten to
        // ../adapter-node.js and generated AFTER the Vite module graph.
        // https://github.com/sveltejs/kit/blob/@sveltejs/adapter-node@6.0.0/packages/adapter-node/index.js
        assert.equal(cell.kind, 'kit')
        assert.equal(label, 'production')
        assert.deepEqual(nodeHandoff.importedIds, [])
        assert.deepEqual(nodeHandoff.dynamicallyImportedIds, [])
        const recorded = release.packages['@sveltejs/adapter-node']
        assert.ok(
          recorded,
          `${cell.id}: missing installed adapter-node identity`
        )
        const root = await realpath(recorded.root)
        assert.ok(within(cell.root, root))
        const manifest = await json(join(root, 'package.json'))
        assert.equal(manifest.name, '@sveltejs/adapter-node')
        assert.equal(manifest.version, '6.0.0')
        assert.equal(recorded.version, manifest.version)
        assert.equal(manifest.exports['.'].import, './index.js')
        const dependencies = cell.artifacts.dependencies
        for (const file of ['package.json', 'index.js']) {
          const path = await realpath(join(root, file))
          const rel = relative(dependencies.root, path).split(sep).join('/')
          const receipt = dependencies.files.find((item) => item.path === rel)
          assert.ok(
            receipt,
            `${cell.id}: missing adapter identity receipt ${file}`
          )
          assert.equal(hash(await readFile(path)), receipt.sha256)
        }
        const importers = [...modules.values()].filter((item) =>
          [
            ...(item.importedIds ?? []),
            ...(item.dynamicallyImportedIds ?? []),
          ].includes(nodeHandoff.id)
        )
        assert.ok(importers.length, `${cell.id}: orphan adapter handoff`)
        for (const importer of importers) {
          const identity = await owner(importer.id)
          assert.equal(identity?.name, manifest.name)
          assert.equal(identity.root, root)
          assert.ok(
            ['src/env.js', 'src/handler.js'].includes(
              relative(root, identity.file).split(sep).join('/')
            ),
            `${cell.id}: non-adapter/SDK import conceals edges behind handoff`
          )
        }
        const output = cell.artifacts.production
        const target = await realpath(join(output.root, 'adapter-node.js'))
        assert.ok(within(cell.root, target) && within(output.root, target))
        const receipt = output.files.find(
          (item) => item.path === 'adapter-node.js'
        )
        assert.ok(
          receipt,
          `${cell.id}: missing generated adapter handoff receipt`
        )
        assert.equal(hash(await readFile(target)), receipt.sha256)
        const chunks = part.chunks.filter(
          (chunk) =>
            chunk.type === 'chunk' &&
            chunk.modules.some((item) =>
              importers.some((importer) => importer.id === item.id)
            )
        )
        assert.ok(
          chunks.length,
          `${cell.id}: adapter handoff has no emitted importer`
        )
        for (const chunk of chunks) {
          const path = await realpath(
            join(output.root, 'server', chunk.fileName)
          )
          assert.equal(resolve(dirname(path), '../adapter-node.js'), target)
          const rel = relative(output.root, path).split(sep).join('/')
          const receipt = output.files.find((item) => item.path === rel)
          assert.ok(
            receipt,
            `${cell.id}: missing emitted adapter importer receipt`
          )
          const bytes = await readFile(path)
          assert.equal(hash(bytes), receipt.sha256)
          assert.equal(bytes.length, chunk.bytes)
        }
        handoffs.add(nodeHandoff.id)
        frameworkHandoffs.push({
          id: nodeHandoff.id,
          package: { name: manifest.name, version: manifest.version, root },
          target,
          sha256: receipt.sha256,
          importers: importers.map((item) => item.id),
          scope:
            'Framework-generated post-build handoff; not an SDK graph node',
        })
      }
      for (const chunk of part.chunks) {
        if (chunk.type === 'asset' || chunk.asset === true) continue
        assert.ok(
          Array.isArray(chunk.modules),
          `${cell.id}/${label}: missing emitted module inventory`
        )
        for (const item of chunk.modules) {
          assert.ok(
            typeof item.id === 'string' &&
              Number.isFinite(item.renderedLength) &&
              item.renderedLength >= 0,
            `${cell.id}/${label}: invalid emitted module record: ${item.id}`
          )
          if (!modules.has(item.id)) {
            // Rolldown injects this reserved runtime separately from the public
            // getModuleIds()/getModuleInfo graph. Keep its real chunk metadata,
            // not a fabricated source module or dependency-free graph node.
            // https://github.com/rolldown/rolldown/blob/v1.2.7/crates/rolldown/src/module_loader/runtime_module_task.rs
            assert.equal(
              item.id,
              '\0rolldown/runtime.js',
              `${cell.id}/${label}: emitted module missing from resolution graph: ${item.id}`
            )
            outputOnlyRuntimeModules.push({ chunk: chunk.fileName, ...item })
            continue
          }
          if (item.renderedLength > 0) emitted.add(item.id)
        }
      }
      // Resolution inventories include tree-shaken modules. Validate every
      // identity, but derive runtime reachability and cycles from emitted bytes.
      for (const item of modules.values()) {
        check(signal)
        let identity
        const kitPeer =
          cell.kind === 'kit' &&
          label === 'production' &&
          nodeHandoff &&
          !isAbsolute(item.id) &&
          (packageName(item.id) === 'three' ||
            kindFor.has(packageName(item.id)))
        if (kitPeer) {
          const external = await kitExternalOwner(item, part, modules, emitted)
          identity = external.identity
          if (external.runtime) runtimeExternals.add(item.id)
          externalModuleCount++
          ssrExternalResolutions.push(external.evidence)
        } else if (
          item.external &&
          !builtins.has(item.id) &&
          !handoffs.has(item.id)
        ) {
          const external = await externalOwner(item, part, label)
          identity = external.identity
          if (external.runtime) runtimeExternals.add(item.id)
          externalModuleCount++
        } else identity = await owner(item.id)
        owners.set(item.id, identity)
        if (identity) {
          if (
            identity.kind &&
            identity.kind !== 'native' &&
            /\.(?:mjs|cjs|js)$/.test(identity.file) &&
            (emitted.has(item.id) || runtimeExternals.has(item.id))
          ) {
            if (!reachableRuntime.has(identity.kind))
              reachableRuntime.set(identity.kind, new Set())
            reachableRuntime
              .get(identity.kind)
              .add(relative(identity.root, identity.file).split(sep).join('/'))
          }
          assert.ok(
            !foreign(identity.name),
            `${cell.id}: foreign framework in built graph: ${identity.name}`
          )
          await assertIdentity(identity)
          if (selectedRuntime.has(identity.file)) selectedSeen = true
        } else
          assert.ok(
            item.id.startsWith('\0') ||
              item.id.startsWith('virtual:') ||
              builtins.has(item.id) ||
              handoffs.has(item.id),
            `${cell.id}: unresolved/external module conceals graph: ${item.id}`
          )
        if (
          identity?.kind &&
          (emitted.has(item.id) || runtimeExternals.has(item.id))
        )
          sdkModules.set(item.id, new Set())
      }
      // Follow virtual glue instead of treating it as a package-boundary escape.
      function targets(id, visited = new Set()) {
        if (visited.has(id)) return []
        visited.add(id)
        const item = modules.get(id)
        assert.ok(
          item,
          `${cell.id}: dependency missing from recorded module graph: ${id}`
        )
        if (owners.get(id) || builtins.has(id))
          return emitted.has(id) || runtimeExternals.has(id) || builtins.has(id)
            ? [id]
            : []
        return [
          ...(item.importedIds ?? []),
          ...(item.dynamicallyImportedIds ?? []),
        ].flatMap((target) => targets(target, visited))
      }
      for (const item of modules.values()) {
        if (!emitted.has(item.id) && !runtimeExternals.has(item.id)) continue
        const from = owners.get(item.id)
        if (!from) continue // Incoming real-module edges carry virtual glue's owner.
        for (const id of [
          ...(item.importedIds ?? []),
          ...(item.dynamicallyImportedIds ?? []),
        ]) {
          edgeCount++
          const resolved = modules.has(id)
            ? targets(id)
            : builtins.has(id)
              ? [id]
              : undefined
          assert.ok(
            resolved,
            `${cell.id}: incomplete built edge ${item.id} -> ${id}`
          )
          for (const target of resolved) {
            const to = owners.get(target)
            if (from?.kind === 'core')
              assert.ok(
                to?.kind === 'core',
                `Pure Core has a built runtime dependency: ${target}`
              )
            if (from?.kind === 'three')
              assert.ok(
                to?.kind === 'three' ||
                  to?.kind === 'core' ||
                  to?.name === 'three',
                `Engine has a built framework/unrelated dependency: ${target}`
              )
            if (!to?.kind) continue
            if (from?.kind) {
              if (from.kind !== to.kind) {
                layerEdge(from.kind, to.kind, 'Resolved built import')
                packageGraph.get(from.kind).add(to.kind)
              }
              sdkModules.get(item.id)?.add(target)
            }
            // Relative internal modules are normal; *cross-package* targets must
            // be bytes actually named by the installed package's exports map.
            if (from?.root !== to.root)
              assert.ok(
                installed.get(to.kind).surface.all.has(to.file),
                `${cell.id}: private SDK file imported across package boundary: ${item.id} -> ${target}`
              )
          }
        }
      }
      acyclic(sdkModules, `${cell.id}/${label} SDK modules`)
      moduleCount += modules.size
      emittedModuleCount += emitted.size
    }
    assert.ok(
      selectedSeen,
      `${cell.id}/${label}: graph never resolved the SELECTED public adapter entry`
    )
    summaries.push({
      label,
      modules: moduleCount,
      emittedModules: emittedModuleCount,
      externalModules: externalModuleCount,
      outputOnlyRuntimeModules,
      ssrExternalResolutions,
      frameworkHandoffs,
      edges: edgeCount,
      report: value.report ?? null,
    })
  }

  // Compiler source-file inventories are real resolution evidence, not textual
  // searches of declaration contents. Dependency diagnostic acceptance is M8.3's.
  const types = await json(cell.artifacts.typeReport)
  assert.equal(
    types.passed,
    true,
    `${cell.id}: compiler provider has not passed`
  )
  const typeFiles = new Set()
  for (const test of types.cases ?? [])
    for (const item of test.files ?? []) {
      const path = await realpath(item.path)
      if (typeFiles.has(path)) continue
      typeFiles.add(path)
      const identity = await owner(path)
      assert.ok(
        !foreign(identity.name),
        `${cell.id}: foreign framework in declarations: ${identity.name}`
      )
      if (identity.kind) {
        assert.ok(
          !legacy || identity.kind !== 'three',
          `${cell.id}: legacy declarations import modern engine`
        )
        await assertIdentity(identity)
      }
    }
  // Native's public compiler controller records its own context/cases but not a
  // per-source-file graph; do not pretend it proves declaration-edge provenance.
  if (kind !== 'native')
    assert.ok(typeFiles.size, `${cell.id}: missing actual compiler file graph`)
  return {
    id: cell.id,
    kind,
    entry: legacy || kind === 'native' ? '.' : './webgpu',
    releasePackages: release.graph.length,
    graphs: summaries,
    declarationFiles: typeFiles.size,
    declarationEdges:
      kind === 'native'
        ? 'M8.3 compiler qualification; no per-file graph supplied'
        : 'actual compiler source-file inventory',
  }
}

// Optional provenance from the EXISTING package build, never a second build.
// See ARCHITECTURE.md for the identity sidecar schema. Consumer bundling cannot
// recover sibling source that a package builder already inlined.
async function auditBuildGraphs(
  prepared,
  sidecarPath,
  signal,
  reachableRuntime
) {
  if (!sidecarPath)
    return {
      complete: false,
      reason:
        'No package-build metafiles supplied; prebundle source provenance remains open',
      packages: [],
    }
  const sidecar = await json(resolve(sidecarPath))
  assert.equal(sidecar.schemaVersion, 1)
  assert.equal(
    sidecar.candidateFingerprint,
    prepared.candidate.fingerprint,
    'Build metafiles belong to another prepared candidate'
  )
  assert.ok(
    Array.isArray(sidecar.graphs) && sidecar.graphs.length,
    'Empty selected build-graph sidecar'
  )
  const candidate = new Map(
    prepared.candidate.inputs.map((item) => [
      resolve(checkout, item.path),
      item.sha256,
    ])
  )
  const roots = new Map(
    Object.entries(layers).map(([kind, layer]) => [
      kind,
      resolve(checkout, 'packages', layer.directory),
    ])
  )
  const results = [],
    covered = new Map()
  const inputOwners = new Map()
  async function inputOwner(path) {
    let directory = dirname(path)
    const searched = []
    for (;;) {
      if (inputOwners.has(directory)) {
        const name = inputOwners.get(directory)
        for (const item of searched) inputOwners.set(item, name)
        return name
      }
      searched.push(directory)
      try {
        const manifest = await json(join(directory, 'package.json'))
        if (manifest.name) {
          for (const item of searched) inputOwners.set(item, manifest.name)
          return manifest.name
        }
      } catch (error) {
        if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error
      }
      const next = dirname(directory)
      assert.notEqual(
        next,
        directory,
        `Build input has no package owner: ${path}`
      )
      directory = next
    }
  }
  for (const descriptor of sidecar.graphs) {
    check(signal)
    const { kind } = descriptor
    assert.ok(
      layers[kind] && kind !== 'native',
      `Unknown bundled provider ${kind}`
    )
    assert.ok(
      isAbsolute(descriptor.workingDirectory) &&
        isAbsolute(descriptor.metafile),
      'Build graph paths must be absolute'
    )
    const metaBytes = await readFile(descriptor.metafile)
    assert.equal(
      hash(metaBytes),
      descriptor.sha256,
      'Package-build metafile identity changed'
    )
    const meta = JSON.parse(metaBytes)
    assert.ok(
      Object.keys(meta.inputs ?? {}).length &&
        Object.keys(meta.outputs ?? {}).length,
      `${kind}: missing real metafile inputs/outputs`
    )
    const inputs = new Map(
      (descriptor.inputFiles ?? []).map((item) => [item.path, item.sha256])
    )
    const sourceGraph = new Map(),
      ownedInputs = new Set()
    for (const [input, detail] of Object.entries(meta.inputs)) {
      const path = await realpath(resolve(descriptor.workingDirectory, input))
      assert.equal(
        hash(await readFile(path)),
        inputs.get(input),
        `${kind}: missing/changed build input identity ${input}`
      )
      if (within(checkout, path) && !path.split(sep).includes('node_modules'))
        assert.equal(
          inputs.get(input),
          candidate.get(path),
          `${kind}: build input is outside prepared candidate identity: ${input}`
        )
      if (kind === 'core' || kind === 'three')
        assert.ok(
          within(roots.get(kind), path) &&
            !path.split(sep).includes('node_modules'),
          `${kind}: bundled dependency defeats pure/Core or single-Three identity boundary: ${input}`
        )
      const name = await inputOwner(path),
        ownerKind = kindFor.get(name)
      assert.ok(
        !framework(name),
        `${kind}: framework peer was bundled instead of remaining isolated: ${name}`
      )
      assert.ok(
        !ownerKind || ownerKind === kind,
        `${kind}: sibling SDK implementation was inlined: ${name}`
      )
      if (ownerKind === kind) ownedInputs.add(input)
      // No SDK sibling implementation may be silently bundled into this provider,
      // including the otherwise legal Core/engine dependency: use public imports.
      for (const [other, root] of roots)
        if (other !== kind)
          assert.ok(
            !within(root, path),
            `${kind}: bundled sibling private source ${input}`
          )
      sourceGraph.set(input, new Set())
      for (const edge of detail.imports ?? []) {
        if (!edge.external) {
          sourceGraph.get(input).add(edge.path)
          continue
        }
        const name = packageName(edge.path),
          target = kindFor.get(name)
        if (target) {
          layerEdge(kind, target, 'Package-build external')
          assert.equal(
            edge.path,
            name,
            `${kind}: private/unpublished SDK subpath in build graph: ${edge.path}`
          )
        }
        if (kind === 'core')
          assert.fail(`Pure Core has external build import: ${edge.path}`)
        if (kind === 'three')
          assert.ok(
            name === 'three' || name === '@shadergradient/core',
            `Engine imports framework/unrelated module: ${edge.path}`
          )
      }
    }
    for (const edges of sourceGraph.values())
      for (const target of edges)
        assert.ok(
          sourceGraph.has(target),
          `${kind}: incomplete package-build input graph: ${target}`
        )
    acyclic(
      new Map(
        [...sourceGraph]
          .filter(([input]) => ownedInputs.has(input))
          .map(([input, targets]) => [
            input,
            new Set([...targets].filter((target) => ownedInputs.has(target))),
          ])
      ),
      `${kind} SDK package-build inputs`
    )
    const artifact = prepared.packages[kind]
    assert.ok(artifact, `${kind}: missing SELECTED packed provider`)
    const packed = new Map(
      artifact.files.map((file) => [file.path, file.sha256])
    )
    const outputs = []
    for (const [output, detail] of Object.entries(meta.outputs)) {
      const path = resolve(descriptor.workingDirectory, output)
      if (!/\.(?:mjs|cjs|js)$/.test(path)) continue
      assert.ok(
        within(roots.get(kind), path),
        `${kind}: build output outside package owner`
      )
      const rel = relative(roots.get(kind), path).split(sep).join('/')
      const bytes = await readFile(path)
      assert.equal(
        bytes.length,
        detail.bytes,
        `${kind}: metafile output byte count changed`
      )
      assert.equal(
        hash(bytes),
        packed.get(rel),
        `${kind}: metafile output does not match packed bytes: ${output}`
      )
      outputs.push(rel)
      if (!covered.has(kind)) covered.set(kind, new Set())
      covered.get(kind).add(rel)
    }
    assert.ok(
      outputs.length,
      `${kind}: metafile has no matching packed runtime output`
    )
    results.push({
      kind,
      metafile: descriptor.metafile,
      sha256: descriptor.sha256,
      inputs: sourceGraph.size,
      outputs,
    })
  }
  for (const kind of ['core', 'three', 'react', 'vue']) {
    const manifest = await json(
      join(prepared.packages[kind].unpacked, 'package.json')
    )
    for (const entry of Object.values(manifest.exports ?? {}))
      for (const target of exportTargets(entry).filter((item) => !item.types))
        assert.ok(
          covered.get(kind)?.has(target.path.slice(2)),
          `${kind}: SELECTED public output missing package-build provenance: ${target.path}`
        )
    for (const path of reachableRuntime.get(kind) ?? [])
      assert.ok(
        covered.get(kind)?.has(path),
        `${kind}: reachable runtime file missing same-build provenance: ${path}`
      )
  }
  return { complete: true, packages: results }
}

/**
 * Caller must supply the unchanged handle just returned by prepareNativeConsumers
 * or loadPreparedNativeConsumers. This API does not repeat preparation/validation.
 * Graph/packed-file identities are still checked here. No runtime acceptance.
 */
export async function auditPreparedPackageBoundaries(prepared, options = {}) {
  check(options.signal)
  assert.equal(
    prepared.schemaVersion,
    2,
    'Expected the M8.3 prepared artifact schema'
  )
  assert.ok(
    prepared.candidate?.fingerprint,
    'Missing prepared candidate identity'
  )
  const packageGraph = new Map(
    Object.keys(layers).map((kind) => [kind, new Set()])
  )
  const packages = []
  for (const [kind, layer] of Object.entries(layers)) {
    const artifact = prepared.packages?.[kind]
    assert.ok(
      artifact,
      `Missing SELECTED ${layer.name} provider; preparation is not complete`
    )
    const manifest = await json(join(artifact.unpacked, 'package.json'))
    assert.equal(manifest.name, layer.name)
    assertManifestLayer(kind, manifest, packageGraph)
    const surface = await publicSurface(
      await realpath(artifact.unpacked),
      manifest
    )
    if (kind === 'react' || kind === 'vue')
      assert.ok(
        surface.entries.has('./webgpu'),
        `${layer.name}/webgpu: SELECTED provider is missing; acceptance remains open`
      )
    packages.push({
      kind,
      name: manifest.name,
      version: manifest.version,
      tarballSha256: artifact.sha256,
      exports: [...surface.entries.keys()],
    })
  }
  const native = prepared.consumers ?? [],
    frameworkCells = prepared.frameworkConsumers ?? [],
    originals = prepared.originalStarters
  assert.ok(Array.isArray(originals), 'Missing original public starter graphs')
  assert.equal(originals.length, originalStarterCells.length)
  for (const { id } of originalStarterCells)
    assert.equal(
      originals.filter((cell) => cell.id === id).length,
      1,
      `Missing/duplicate original ${id} consumer graph`
    )
  assert.ok(native.length, 'Missing SELECTED native public consumer graph')
  for (const id of ['modern-react', 'modern-vue', 'legacy-react', 'legacy-vue'])
    assert.equal(
      frameworkCells.filter((cell) => cell.id === id).length,
      1,
      `Missing/duplicate SELECTED ${id} consumer graph`
    )
  const cells = [],
    reachableRuntime = new Map()
  for (const cell of [...native, ...frameworkCells, ...originals])
    cells.push(
      await auditCell(cell, packageGraph, options.signal, reachableRuntime)
    )
  acyclic(packageGraph, 'SDK package release/import graph')
  const buildProvenance = await auditBuildGraphs(
    prepared,
    options.buildGraphs,
    options.signal,
    reachableRuntime
  )
  if (options.requireBuildGraphs)
    assert.ok(
      buildProvenance.complete,
      'M7.1 final acceptance requires package-build metafiles; consumer graphs cannot prove prebundle source isolation'
    )
  check(options.signal)
  return {
    schemaVersion: 1,
    status: buildProvenance.complete
      ? 'qualified-package-boundaries'
      : 'built-import-boundaries-only',
    finalAcceptance: buildProvenance.complete,
    scope:
      'Package exports, packed manifests, actual resolved production/minimal/starter graphs and available declaration inventories; not GPU/lifecycle/SSR/hydration execution',
    candidateFingerprint: prepared.candidate.fingerprint,
    preparedManifest: prepared.manifestPath,
    packages,
    packageEdges: [...packageGraph].flatMap(([from, targets]) =>
      [...targets].map((to) => [layers[from].name, layers[to].name])
    ),
    cells,
    buildProvenance,
  }
}

/** Load and validate existing M8.3 evidence, then audit it; never prepare/build. */
export async function auditPackageBoundaries(manifestPath, options = {}) {
  const prepared = await loadPreparedNativeConsumers(resolve(manifestPath), {
    signal: options.signal,
  })
  return auditPreparedPackageBoundaries(prepared, options)
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const options = {},
    args = process.argv.slice(2)
  let manifest
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    if (arg === '--require-build-graphs') options.requireBuildGraphs = true
    else {
      assert.ok(
        arg === '--manifest' || arg === '--build-graphs',
        `Unknown boundary-audit option: ${arg}`
      )
      assert.ok(
        args[index + 1] && !args[index + 1].startsWith('--'),
        `Missing value for ${arg}`
      )
      if (arg === '--manifest') {
        assert.equal(manifest, undefined, 'Duplicate manifest')
        manifest = args[++index]
      } else {
        assert.equal(options.buildGraphs, undefined, 'Duplicate build graphs')
        options.buildGraphs = args[++index]
      }
    }
  }
  assert.ok(
    manifest,
    'Use --manifest /absolute/prepared-native-consumers.json [--build-graphs /absolute/build-graphs.json] [--require-build-graphs]'
  )
  const controller = new AbortController()
  const abort = () =>
    controller.abort(new Error('Package boundary audit interrupted'))
  process.once('SIGINT', abort)
  process.once('SIGTERM', abort)
  try {
    console.log(
      JSON.stringify(
        await auditPackageBoundaries(manifest, {
          ...options,
          signal: controller.signal,
        }),
        null,
        2
      )
    )
  } finally {
    process.off('SIGINT', abort)
    process.off('SIGTERM', abort)
  }
}

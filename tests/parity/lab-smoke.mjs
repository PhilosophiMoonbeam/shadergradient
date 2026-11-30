// Preparation only: no installation, build, check, browser or service.
// API: await prepareLabFixture({ directory, repoRoot, recipes, framework, installedConsumerRoot?, nativeOwnershipObserver?:boolean, cycleDriver?:boolean }).
// Opt-in returns ownershipEntry/ownershipEntryPath; its early native observer loads before main.js.
// The optional installed mode resolves public entries in a fresh consumer-cwd Node ESM process.
// With cycleDriver, the installed /main.js exports mountNextLabCycle(mode)
// for the owned driver to call after awaiting the current window.__lab.unmount().
// Parent owns the returned Vite command (supply --port), browser and final directory.
import { execFile } from 'node:child_process'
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
import { createRequire } from 'node:module'
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const json = (value) => JSON.stringify(value, null, 2) + '\n'
const sha256 = (value) => createHash('sha256').update(value).digest('hex')

export async function prepareLabFixture({
  directory,
  repoRoot,
  recipes,
  framework,
  installedConsumerRoot,
  nativeOwnershipObserver = false,
  cycleDriver = false,
} = {}) {
  if (
    typeof directory !== 'string' ||
    !directory ||
    typeof repoRoot !== 'string' ||
    !repoRoot
  )
    throw new Error('directory and repoRoot are required paths')
  if (!['react', 'svelte', 'vue'].includes(framework))
    throw new Error(
      'framework must name the actual react, svelte or vue adapter'
    )
  if (typeof nativeOwnershipObserver !== 'boolean')
    throw new Error('nativeOwnershipObserver must be a boolean')
  if (typeof cycleDriver !== 'boolean')
    throw new Error('cycleDriver must be a boolean')
  const root = await realpath(resolve(repoRoot))
  const foundation = join(root, 'apps/parity-lab')
  const installed = installedConsumerRoot !== undefined
  if (cycleDriver && !installed)
    throw new Error('cycleDriver requires an installed consumer')
  if (
    installed &&
    (typeof installedConsumerRoot !== 'string' || !installedConsumerRoot)
  )
    throw new Error('installedConsumerRoot must be an installed consumer path')
  const consumerRoot = installed
    ? await realpath(resolve(installedConsumerRoot))
    : foundation
  const inside = (parent, child) => {
    const path = relative(parent, child)
    return (
      !path || (!isAbsolute(path) && path !== '..' && !path.startsWith('../'))
    )
  }
  if (installed && inside(root, consumerRoot))
    throw new Error('Installed consumer must be independent of the checkout')
  const require = createRequire(join(consumerRoot, 'package.json'))
  // Never inherit the checkout module's import.meta.resolve context. A Node
  // --eval module is rooted in cwd; no experimental parent-URL overload needed.
  const runNode = promisify(execFile)
  async function resolveInstalled(
    names,
    conditions = [],
    includeEnvironment = false
  ) {
    const script = `
const entries = {}
for (const name of ${JSON.stringify(names)}) {
  try { entries[name] = { url: import.meta.resolve(name) } }
  catch (error) { entries[name] = { error: error.code, message: error.message } }
}
const core = ${
      includeEnvironment ? "await import('@shadergradient/core')" : 'null'
    }
process.stdout.write(JSON.stringify({
  entries,
  environment: core && {
    basePath: core.defaultEnvBasePath,
    files: core.environmentManifest,
  },
}))
`
    const args = [
      ...conditions.map((condition) => '--conditions=' + condition),
      '--input-type=module',
      '--eval',
      script,
    ]
    const { stdout } = await runNode(process.execPath, args, {
      cwd: consumerRoot,
      env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
      timeout: 30000,
      maxBuffer: 1024 * 1024,
    })
    const result = JSON.parse(stdout)
    for (const entry of Object.values(result.entries))
      entry.resolution = {
        method: 'node-import-meta-resolve-eval',
        cwd: consumerRoot,
        extraConditions: conditions,
        nodeVersion: process.version,
        inheritedNodeOptions: false,
      }
    return result
  }
  const resolvePublicLabEntry = installed
    ? null
    : (
        await import(
          pathToFileURL(join(foundation, 'resolve-public-entry.mjs')).href
        )
      ).resolvePublicLabEntry
  const recipeModule = join(root, 'tests/parity/recipes.mjs')
  const { hdrAssets, recipeDesignId } = await import(
    pathToFileURL(recipeModule).href
  )
  // Preparation validates bounded inputs and records bytes only. The parent-run
  // real consumer, not this helper, executes public Core/roundtrip conformance.
  if (
    !Array.isArray(recipes) ||
    recipes.length !== 22 ||
    new Set(recipes.map((r) => r?.id)).size !== 22
  )
    throw new Error(
      'recipes must contain the 22 independently observed frozen public Core records'
    )
  if (JSON.stringify(recipes).length > 1024 * 1024)
    throw new Error('Recipe input exceeds 1 MiB')
  const policyPath = join(root, 'tests/parity/visual-policy.json')
  const policyBytes = await readFile(policyPath)
  const policy = JSON.parse(policyBytes)
  if (policy.recipeDesignId !== recipeDesignId)
    throw new Error('Frozen recipe/policy identity mismatch')
  async function sourceInventory(directory, prefix = '') {
    const files = []
    const entries = await readdir(directory, { withFileTypes: true })
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const path = prefix + entry.name
      const absolute = join(directory, entry.name)
      if (entry.isDirectory())
        files.push(...(await sourceInventory(absolute, path + '/')))
      else if (entry.isFile()) {
        const bytes = await readFile(absolute)
        files.push({ path, bytes: bytes.length, sha256: sha256(bytes) })
      } else
        throw new Error('Unexpected linked source inside lab identity: ' + path)
      if (files.length > 1024)
        throw new Error('Lab source identity exceeds 1024 files')
    }
    return files
  }
  const adapterName = {
    react: 'ReactScene.tsx',
    svelte: 'SvelteAdapter.ts',
    vue: 'VueScene.ts',
  }[framework]
  const copiedAppFiles = new Map()
  let adapterSources
  if (installed) {
    // Copy only this native app family, retaining its relative import layout.
    // SDK code continues to come exclusively from the consumer's node_modules.
    const sources = [
      { path: 'src/' + adapterName },
      { path: 'src/contract.ts' },
      ...(framework === 'svelte' ? [{ path: 'src/SvelteScene.svelte' }] : []),
      ...(await sourceInventory(
        join(foundation, 'src', framework),
        'src/' + framework + '/'
      )),
    ]
    adapterSources = []
    for (const source of sources) {
      const originalPath = join(foundation, source.path)
      const bytes = await readFile(originalPath)
      const path = 'app/' + source.path
      copiedAppFiles.set(path, bytes)
      adapterSources.push({
        path,
        originalPath,
        bytes: bytes.length,
        sha256: sha256(bytes),
        originalSHA256: sha256(bytes),
      })
    }
    const bytes = await readFile(recipeModule)
    copiedAppFiles.set('app/recipes.mjs', bytes)
    adapterSources.push({
      path: 'app/recipes.mjs',
      originalPath: recipeModule,
      bytes: bytes.length,
      sha256: sha256(bytes),
      originalSHA256: sha256(bytes),
    })
  } else {
    adapterSources = await sourceInventory(join(foundation, 'src'))
    for (const name of ['vite.config.ts', 'resolve-public-entry.mjs']) {
      const bytes = await readFile(join(foundation, name))
      adapterSources.push({
        path: name,
        bytes: bytes.length,
        sha256: sha256(bytes),
      })
    }
  }
  const artifacts = {}
  const frameworkEntries = {
    react: [
      '@shadergradient/react/webgpu',
      'react',
      'react-dom/client',
      '@react-three/fiber',
    ],
    svelte: ['@shadergradient/svelte', 'svelte', '@threlte/core'],
    vue: ['@shadergradient/vue/webgpu', 'vue', '@tresjs/core'],
  }
  const nativePlugin = {
    react: '@vitejs/plugin-react',
    svelte: '@sveltejs/vite-plugin-svelte',
    vue: '@vitejs/plugin-vue',
  }[framework]
  const entryNames = [
    '@shadergradient/core',
    '@shadergradient/three',
    'three',
    ...frameworkEntries[framework],
    ...(nativeOwnershipObserver ? ['three/webgpu'] : []),
    ...(installed ? ['vite', nativePlugin, 'typescript'] : []),
  ]
  const installedResolution = installed
    ? await resolveInstalled(entryNames, [], true)
    : null
  if (
    installed &&
    framework === 'svelte' &&
    installedResolution.entries['@threlte/core'].error ===
      'ERR_PACKAGE_PATH_NOT_EXPORTED'
  ) {
    // Threlte can expose only a Svelte conditional entry. Resolve that one
    // public specifier under the real Node condition, not a guessed dist path
    // and not a blanket extra condition on SSR or the remaining packages.
    const conditioned = await resolveInstalled(['@threlte/core'], ['svelte'])
    installedResolution.entries['@threlte/core'] =
      conditioned.entries['@threlte/core']
  }
  async function installedOwner(entry, name) {
    const expected = name.startsWith('@')
      ? name.split('/').slice(0, 2).join('/')
      : name.split('/')[0]
    let directory = dirname(entry)
    while (inside(consumerRoot, directory)) {
      const manifestPath = join(directory, 'package.json')
      try {
        const bytes = await readFile(manifestPath)
        const manifest = JSON.parse(bytes)
        if (manifest.name === expected)
          return {
            root: directory,
            name: manifest.name,
            version: manifest.version,
            manifestPath,
            manifestSHA256: sha256(bytes),
          }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
      if (directory === consumerRoot) break
      directory = dirname(directory)
    }
    throw new Error('No installed public entry owner for ' + name)
  }
  for (const name of entryNames) {
    const resolved = installedResolution?.entries[name]
    if (resolved?.error)
      throw new Error(
        'Consumer public ESM resolution failed: ' +
          name +
          ': ' +
          resolved.message
      )
    const entry = installed
      ? await realpath(fileURLToPath(resolved.url))
      : resolvePublicLabEntry(name)
    if (installed && !inside(consumerRoot, entry))
      throw new Error('Public entry escaped installed consumer: ' + name)
    const bytes = await readFile(entry)
    artifacts[name] = {
      publicEntry: entry,
      sha256: sha256(bytes),
      bytes: bytes.length,
      hashScope:
        'installed-node-esm-public-entry-not-vite-resolution-or-tarball',
    }
    if (installed) {
      const owner = await installedOwner(entry, name)
      Object.assign(artifacts[name], {
        entryFile: entry,
        version: owner.version,
        owner,
        resolution: resolved.resolution,
      })
    }
    if (name.startsWith('@shadergradient/')) {
      const files = await sourceInventory(dirname(entry))
      artifacts[name].publicEntryDirectory = {
        root: dirname(entry),
        files,
        fingerprint: sha256(json(files)),
        hashScope:
          'public-entry-directory-only; not a tarball or Vite-resolution graph',
      }
    }
  }
  const hdr = {}
  const hdrCopies = new Map()
  for (const [preset, expected] of Object.entries(hdrAssets.provenance)) {
    let bytes
    let provenance
    const file = hdrAssets.files[preset]
    if (installed) {
      const environment = installedResolution.environment
      if (
        environment?.files?.[preset] !== file ||
        typeof environment.basePath !== 'string'
      )
        throw new Error(
          'Installed public Core environment export differs: ' + preset
        )
      const url = new URL(file, environment.basePath)
      if (url.protocol !== 'https:')
        throw new Error('Public Core HDR export must name an HTTPS asset')
      if (expected.url !== undefined && url.href !== new URL(expected.url).href)
        throw new Error(
          'Installed public Core HDR URL differs from frozen metadata: ' +
            preset
        )
      const publicCoreEnvironment = {
        entry: artifacts['@shadergradient/core'].publicEntry,
        basePath: environment.basePath,
        manifestFile: environment.files[preset],
        url: url.href,
        frozenURL: expected.url ?? null,
      }
      // Preparation may read app-owned fixture assets before the checkout is
      // hidden. Reuse their authentic frozen bytes; never expose that directory
      // to the running consumer or copy SDK sources to obtain these assets.
      for (const candidate of [
        {
          path: join(consumerRoot, 'public/hdr', file),
          owner: consumerRoot,
          kind: 'consumer-public-hdr',
        },
        {
          path: join(root, expected.path),
          owner: root,
          kind: 'checked-in-frozen-lab-hdr',
        },
      ]) {
        try {
          const actual = await realpath(candidate.path)
          if (!inside(candidate.owner, actual))
            throw new Error('Local HDR escaped its asset owner: ' + preset)
          if ((await stat(actual)).size > 32 * 1024 * 1024)
            throw new Error('Local HDR exceeds 32 MiB: ' + preset)
          bytes = await readFile(actual)
          provenance = {
            kind: candidate.kind,
            source: actual,
            publicCoreEnvironment,
          }
          break
        } catch (error) {
          if (error.code !== 'ENOENT') throw error
        }
      }
      if (!bytes) {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(30000),
        })
        if (!response.ok || !response.body)
          throw new Error('Public Core HDR download failed: ' + url)
        const chunks = []
        let length = 0
        for await (const chunk of response.body) {
          length += chunk.length
          if (length > 32 * 1024 * 1024)
            throw new Error('Public Core HDR exceeds 32 MiB: ' + preset)
          chunks.push(chunk)
        }
        bytes = Buffer.concat(chunks, length)
        provenance = {
          kind: 'installed-public-core-environment-export',
          source: url.href,
          responseURL: response.url,
          publicCoreEnvironment,
          localCandidatesAbsent: true,
          maxBytes: 32 * 1024 * 1024,
          timeoutMs: 30000,
        }
      }
    } else bytes = await readFile(join(root, expected.path))
    const observed = sha256(bytes)
    if (
      observed !== expected.sha256 ||
      !bytes.subarray(0, 32).toString().includes('#?RADIANCE')
    )
      throw new Error('Frozen Radiance asset differs: ' + preset)
    hdr[preset] = installed
      ? {
          path: 'public/hdr/' + file,
          frozenSourcePath: expected.path,
          sha256: observed,
          bytes: bytes.length,
          provenance,
        }
      : { ...expected, bytes: bytes.length }
    if (installed) hdrCopies.set('public/hdr/' + file, bytes)
  }
  const modules = await realpath(join(consumerRoot, 'node_modules'))
  if (!(await stat(modules)).isDirectory())
    throw new Error('Installed consumer dependency directory required')
  if (installed && !inside(consumerRoot, modules))
    throw new Error(
      'Borrowed node_modules must belong to the installed consumer'
    )
  const viteManifestPath = installed
    ? artifacts.vite.owner.manifestPath
    : require.resolve('vite/package.json')
  const viteManifest = JSON.parse(await readFile(viteManifestPath, 'utf8'))
  let consumerConfig
  let toolchain
  if (installed) {
    const names = await readdir(consumerRoot)
    const configName = [
      'vite.config.ts',
      'vite.config.mts',
      'vite.config.js',
      'vite.config.mjs',
      'vite.config.cts',
      'vite.config.cjs',
    ].find((name) => names.includes(name))
    if (!configName)
      throw new Error('Installed consumer must retain its own real Vite config')
    consumerConfig = await realpath(join(consumerRoot, configName))
    if (!inside(consumerRoot, consumerConfig))
      throw new Error('Consumer Vite config escaped installed consumer')
    const manifestPath = join(consumerRoot, 'package.json')
    const manifestBytes = await readFile(manifestPath)
    const manifest = JSON.parse(manifestBytes)
    toolchain = {
      consumerRoot,
      manifestPath,
      manifestSHA256: sha256(manifestBytes),
      declaredScripts: manifest.scripts,
      config: consumerConfig,
      configSHA256: sha256(await readFile(consumerConfig)),
      viteVersion: viteManifest.version,
      nativePlugin,
      nativePluginVersion: artifacts[nativePlugin].version,
      typescriptVersion: artifacts.typescript.version,
      scope:
        'actual installed entries and original config; not a complete bundler graph',
    }
  }
  const viteBin = resolve(
    dirname(viteManifestPath),
    typeof viteManifest.bin === 'string'
      ? viteManifest.bin
      : viteManifest.bin.vite
  )
  // Resolve a future owned directory without accepting an existing symlink alias.
  async function futurePath(path) {
    try {
      return await realpath(path)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return join(await futurePath(dirname(path)), basename(path))
    }
  }
  const output = await futurePath(resolve(directory))
  const relation = relative(root, output)
  if (
    output === '/' ||
    !relation ||
    relation === '..' ||
    root.startsWith(output + '/') ||
    (!isAbsolute(relation) &&
      !relation.startsWith('../') &&
      !relation.startsWith('apps/parity-lab/'))
  )
    throw new Error(
      'Use an empty owned directory outside the repository, or below apps/parity-lab'
    )
  if (
    installed &&
    (inside(root, output) ||
      inside(consumerRoot, output) ||
      inside(output, consumerRoot))
  )
    throw new Error(
      'Installed fixture must be outside and disjoint from checkout and consumer'
    )
  await mkdir(output, { recursive: true })
  if ((await readdir(output)).length)
    throw new Error(
      'Owned fixture directory must be empty; never overwrite a prepared consumer'
    )
  const adapter = installed
    ? join(output, 'app/src', adapterName)
    : join(foundation, 'src', adapterName)
  const contract = join(foundation, 'src/contract.ts')
  const observerBytes = nativeOwnershipObserver
    ? await readFile(
        new URL('./lab-native-ownership-observer.mjs', import.meta.url)
      )
    : null
  const metadata = {
    fixtureVersion: 1,
    framework,
    mode: installed ? 'public-installed-consumer' : 'public-workspace-exports',
    adapterEntry: adapter,
    contractVersion: 1,
    contractSHA256: sha256(await readFile(contract)),
    recipeDesignId,
    recipeModuleSHA256: sha256(await readFile(recipeModule)),
    policyId: policy.policyId,
    policySHA256: sha256(policyBytes),
    adapterSources,
    adapterSourceFingerprint: sha256(json(adapterSources)),
    artifacts,
    hdr,
    ...(installed ? { hdrAssetRoot: join(output, 'public/hdr') } : {}),
    foundation: consumerRoot,
    dependencyReuse: installed
      ? 'directory symlink to this independent consumer node_modules; no copies or SDK aliases'
      : 'directory symlink to installed parity-lab node_modules; no copies or SDK aliases',
    ...(installed
      ? {
          installedConsumerRoot: consumerRoot,
          toolchain,
          sourceInventoryScope:
            'exact copied app-owned files only; not SDK sources or a complete bundler graph',
        }
      : {}),
    ...(nativeOwnershipObserver
      ? {
          nativeOwnershipObserver: {
            schemaVersion: 1,
            entryPath: '/ownership.html',
            bootstrap: 'lab-native-ownership-observer.mjs',
            bootstrapSHA256: sha256(observerBytes),
            authority:
              'early-public-three-webgpu-common-prototype-original-call-through',
            scope:
              'temporary app/test instrumentation; not universal GPU leak or performance proof',
          },
        }
      : {}),
    bounds: {
      maxPixelsPerImage: 4194304,
      maxPNGBytes: 8388608,
      maxRetainedImageBytes: 134217728,
      maxImages: 128,
    },
  }
  const fsImport = (path) => '/@fs/' + path.replace(/^\//, '')
  const config = installed
    ? `import { loadConfigFromFile } from 'vite'
export default async (env) => {
  const loaded = await loadConfigFromFile(env, ${JSON.stringify(
    consumerConfig
  )}, ${JSON.stringify(consumerRoot)})
  if (!loaded) throw new Error('Original installed consumer Vite config was not loaded')
  return {
    ...loaded.config,
    root: ${JSON.stringify(output)},
    cacheDir: ${JSON.stringify(join(output, '.vite'))},
    publicDir: ${JSON.stringify(join(output, 'public'))},
    server: {
      ...loaded.config.server,
      host: '127.0.0.1',
      strictPort: true,
      fs: {
        ...loaded.config.server?.fs,
        strict: true,
        allow: [${JSON.stringify(output)}, ${JSON.stringify(consumerRoot)}],
      },
    },
    preview: { ...loaded.config.preview, host: '127.0.0.1', strictPort: true },
  }
}
`
    : `import foundation from ${JSON.stringify(
        join(foundation, 'vite.config.ts')
      )}
export default {
  ...foundation,
  root: ${JSON.stringify(output)},
  cacheDir: ${JSON.stringify(join(output, '.vite'))},
  publicDir: ${JSON.stringify(join(root, 'packages/ui/assets'))},
  server: { host: '127.0.0.1', strictPort: true, fs: { allow: [${JSON.stringify(
    root
  )}, ${JSON.stringify(output)}] } },
  preview: { host: '127.0.0.1', strictPort: true },
}
`
  const runtime = `(${createLabRuntime.toString()})`
  const boot = cycleDriver
    ? `const createLabRuntime = ${runtime}
let cycle
async function mountLabCycle(initialMode) {
  const next = { state: 'mounting' }
  cycle = next
  try {
    await createLabRuntime({ core, getRendererBackend, mountAdapter, recipes, metadata, initialMode, cycle: next })
    next.state = 'mounted'
  } catch (error) {
    next.failure = error
    next.state = 'failed'
    throw error
  }
}

export async function mountNextLabCycle(mode) {
  if (mode !== 'managed' && mode !== 'source')
    throw new Error('Lab cycle mode must be managed or source')
  if (cycle.state === 'failed') throw cycle.failure
  if (cycle.state === 'mounting')
    throw new Error('A native lab cycle mount is already in progress')
  if (cycle.state !== 'retired')
    throw new Error('Call and await window.__lab.unmount() before mounting another lab cycle')
  await mountLabCycle(mode)
}

await mountLabCycle()`
    : `await ${runtime}({ core, getRendererBackend, mountAdapter, recipes, metadata })`
  const entry = `import * as core from '@shadergradient/core'
import { mountAdapter } from ${JSON.stringify(
    installed ? './app/src/' + adapterName : fsImport(adapter)
  )}
import { getRendererBackend } from '@shadergradient/three'
import { createParityRecipes, assertRecipeRoundtrips } from ${JSON.stringify(
    installed ? './app/recipes.mjs' : fsImport(recipeModule)
  )}
import recipes from './recipes.json'
import metadata from './metadata.json'
const current = createParityRecipes(core)
assertRecipeRoundtrips(core, current)
if (JSON.stringify(current) !== JSON.stringify(recipes)) throw new Error('Consumer public Core recipes differ from prepared frozen inputs')
${boot}
`
  const files = {
    'package.json': json({
      name: `owned-${framework}-lab-consumer`,
      private: true,
      type: 'module',
    }),
    'index.html':
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Native lab consumer</title><style>html,body{margin:0;background:#171923;color:#fff}#lab{position:relative;min-height:600px}canvas{display:block}</style><body><main id="lab" aria-label="Actual native gradient lab"></main><script type="module" src="/main.js"></script></body></html>\n',
    'vite.config.mjs': config,
    'main.js': entry,
    'recipes.json': json(recipes),
    'metadata.json': json(metadata),
  }
  if (nativeOwnershipObserver) {
    files['ownership.html'] = files['index.html'].replace(
      'src="/main.js"',
      'src="/lab-native-ownership-observer.mjs"'
    )
    files['lab-native-ownership-observer.mjs'] = observerBytes
  }
  for (const [name, bytes] of [...copiedAppFiles, ...hdrCopies]) {
    const destination = join(output, name)
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, bytes, { flag: 'wx' })
  }
  for (const [name, content] of Object.entries(files))
    await writeFile(join(output, name), content, { flag: 'wx' })
  await symlink(modules, join(output, 'node_modules'), 'dir')
  return {
    directory: output,
    entry: join(output, 'index.html'),
    ...(nativeOwnershipObserver
      ? {
          ownershipEntry: join(output, 'ownership.html'),
          ownershipEntryPath: '/ownership.html',
          nativeOwnershipObserver: metadata.nativeOwnershipObserver,
        }
      : {}),
    config: join(output, 'vite.config.mjs'),
    metadata: join(output, 'metadata.json'),
    recipes: join(output, 'recipes.json'),
    command: {
      executable: process.execPath,
      args: [
        viteBin,
        output,
        '--config',
        join(output, 'vite.config.mjs'),
        '--host',
        '127.0.0.1',
        '--strictPort',
      ],
      cwd: consumerRoot,
      requiredExtraArgs: ['--port', 'PARENT_SELECTED_PORT'],
    },
    supported: {
      frameworks: [framework],
      backendPreferences: ['auto', 'webgl2'],
      requiredActualBackendFilter:
        'webgpu query maps to auto, then requires observed actual webgpu',
    },
    cleanup: {
      ownedDirectory: output,
      borrowedDependencyDirectory: modules,
      order: [
        'await window.__lab.unmount()',
        ...(nativeOwnershipObserver
          ? [
              'restore window.__labNativeOwnership after native retirement and before owned page close',
            ]
          : []),
        'close owned browser pages',
        'stop parent Vite process',
        'remove owned directory without traversing node_modules symlink',
      ],
    },
    executed: installed
      ? [
          'consumer-cwd Node ESM public entry/environment resolution; no build or runtime qualification',
        ]
      : [],
  }
}

// Serialized verbatim into the owned consumer. No closure, imports or borrowed
// canvas survives a callback. All counters/readiness come from the real adapter.
async function createLabRuntime({
  core,
  getRendererBackend,
  mountAdapter,
  recipes,
  metadata,
  initialMode,
  cycle,
}) {
  const params = new URLSearchParams(location.search)
  const framework = params.get('framework') ?? metadata.framework
  if (framework !== metadata.framework)
    throw new Error(
      'Requested framework does not match the actual prepared adapter'
    )
  const preference = params.get('backend') ?? 'auto'
  if (!['auto', 'webgl2', 'webgpu'].includes(preference))
    throw new Error('Unsupported backend option')
  const element = document.getElementById('lab')
  if (cycle && (!element || element.querySelector('canvas')))
    throw new Error('Lab cycle requires #lab without old render canvases')
  const handles = new Map(),
    images = new Map(),
    pending = new Set(),
    frameLeases = new Set()
  const sourceCaptureSelections = new Map()
  const errors = [],
    observations = []
  let handle,
    last = null,
    request,
    selectedSource = 'A',
    revision = 0
  let retired = false,
    gradientUnmounted = false,
    retirement,
    retainedBytes = 0
  const elapsedHandlers = new Map()
  let elapsedHandler = null
  let elapsedOnceHandler = null
  let elapsedFault = null
  const elapsedExceptionSnapshot = () =>
    elapsedFault
      ? {
          thrown: elapsedFault.thrown,
          caught: elapsedFault.caught,
          originalErrorCaught: elapsedFault.originalErrorCaught,
          boundary: elapsedFault.boundary,
          hostDispatch: elapsedFault.hostDispatch ?? null,
        }
      : undefined
  function consumerErrorBoundary(cause, boundary) {
    // Never classify by message/code/cause, and never swallow an unknown error.
    if (!elapsedFault || cause !== elapsedFault.originalError) return false
    elapsedFault.caught++
    elapsedFault.originalErrorCaught = true
    elapsedFault.boundary = boundary
    window.removeEventListener('error', elapsedErrorEvent)
    return true
  }
  function elapsedErrorEvent(event) {
    if (consumerErrorBoundary(event.error, 'window-error-event'))
      event.preventDefault()
  }
  const elapsedTimeSnapshot = () =>
    [...elapsedHandlers.values()].map(({ observation }) => ({ ...observation }))
  function selectElapsedTimeHandler(id, once = false) {
    if (
      id !== null &&
      (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(id))
    )
      throw new Error(
        'Elapsed handler must be null or a bounded public callback label'
      )
    const current = once ? elapsedOnceHandler : elapsedHandler
    if (id === current?.observation.handler || (!id && !current)) return
    if (id === null) {
      if (once) elapsedOnceHandler = null
      else elapsedHandler = null
      return
    }
    if (elapsedHandlers.has(id) || elapsedHandlers.size >= 16)
      throw new Error(
        'Elapsed callback labels must identify bounded fresh handlers'
      )
    const row = {
      observation: {
        handler: id,
        count: 0,
        lateCount: 0,
        rawElapsed: null,
        revision: null,
      },
      callback: null,
      onNotify: null,
    }
    row.callback = (rawElapsed) => {
      const observation = row.observation
      observation.count++
      if (retired || gradientUnmounted) observation.lateCount++
      // Clock-state notification only. Native completion is independently
      // established by capture's unchanged renderer/material/generation gates.
      observation.rawElapsed = rawElapsed
      observation.revision = request.revision
      row.onNotify?.()
      if (elapsedFault?.armed) {
        elapsedFault.armed = false
        elapsedFault.thrown++
        elapsedFault.hostDispatch =
          handle?.observe().host?.dispatch?.activeDispatch ?? null
        throw elapsedFault.originalError
      }
    }
    elapsedHandlers.set(id, row)
    if (once) elapsedOnceHandler = row
    else elapsedHandler = row
  }
  const bounds = metadata.bounds
  const clone = (value) =>
    JSON.parse(
      JSON.stringify(value, (key, item) => {
        if (item instanceof Error)
          return {
            name: item.name,
            message: item.message,
            code: item.code,
            stack: item.stack,
          }
        if (typeof item === 'symbol') return undefined
        return item
      })
    )
  function recordError(error, phase) {
    if (errors.length < 512)
      errors.push({
        phase,
        error: clone(error instanceof Error ? error : { ...error }),
        at: performance.now(),
      })
  }
  function observe() {
    const observation = handle ? handle.observe() : last
    return observation
      ? clone({
          ...observation,
          elapsedTimeUpdates: elapsedTimeSnapshot(),
          elapsedTimeException: elapsedExceptionSnapshot(),
        })
      : null
  }
  const bindings = new Map(),
    completions = new Set(),
    identities = new WeakMap()
  const resourceRecords = new Map(),
    resourceReleases = new Set()
  const bindingHistory = []
  let identitySequence = 0
  const identity = (object) => {
    if (!object || (typeof object !== 'object' && typeof object !== 'function'))
      return null
    if (!identities.has(object))
      identities.set(object, 'consumer:' + ++identitySequence)
    return identities.get(object)
  }
  function resource(object, kind, binding) {
    const id = identity(object)
    if (!object || resourceRecords.has(id)) return id
    const row = { id, kind, disposals: 0 }
    resourceRecords.set(id, row)
    const cleanup = () => {
      object.removeEventListener('dispose', listener)
      binding.resourceReleases.delete(cleanup)
      resourceReleases.delete(cleanup)
    }
    const listener = () => {
      row.disposals++
      cleanup()
    }
    object.addEventListener('dispose', listener)
    binding.resourceReleases.add(cleanup)
    resourceReleases.add(cleanup)
    return id
  }
  function facts(onlyToken = null) {
    const roots = []
    for (const binding of bindings.values()) {
      if (onlyToken !== null && binding.token !== onlyToken) continue
      const { renderer, scene, camera: cameraGetter, role } = binding
      const camera = cameraGetter(),
        meshes = []
      scene.traverse((object) => {
        const material = object.material
        if (
          !object.isMesh ||
          !material?.userData?.uTime ||
          !('value' in material.userData.uTime)
        )
          return
        const uniforms = {},
          slots = {}
        for (const [name, slot] of Object.entries(material.userData)) {
          if (!slot || typeof slot !== 'object' || !('value' in slot)) continue
          const value = slot.value
          uniforms[name] = value?.toArray
            ? value.toArray()
            : typeof value === 'number' || typeof value === 'boolean'
              ? value
              : null
          slots[name] = identity(slot)
        }
        meshes.push({
          identity: identity(object),
          visible: object.visible,
          geometry: {
            identity: resource(object.geometry, 'geometry', binding),
            type: object.geometry.type,
            parameters: clone(object.geometry.parameters),
            positionCount: object.geometry.attributes.position?.count ?? null,
            indexCount: object.geometry.index?.count ?? null,
          },
          material: {
            identity: resource(material, 'material', binding),
            uniformsIdentity: identity(material.userData),
            type: material.type,
            wireframe: material.wireframe,
            roughness: material.roughness,
            metalness: material.metalness,
            transmission: material.transmission,
            thickness: material.thickness,
            ior: material.ior,
            opacity: material.opacity,
            transparent: material.transparent,
            side: material.side,
            fog: material.fog,
            uniforms,
            slots,
            aliases: {
              scalar:
                material.userData.scalarRGB?.every((group, i) =>
                  group.every(
                    (slot, channel) =>
                      slot ===
                      material.userData[
                        'uC' + (i + 1) + ['r', 'g', 'b'][channel]
                      ]
                  )
                ) ?? null,
              vector:
                material.userData.vectorRGB?.every(
                  (slot, i) => slot === material.userData['uColor' + (i + 1)]
                ) ?? null,
            },
          },
          position: object.position.toArray(),
          rotation: object.rotation.toArray(),
          scale: object.scale.toArray(),
        })
      })
      const backend = getRendererBackend(renderer) ?? null
      const gl = backend === 'webgl2' ? renderer.backend.gl : null
      const debug = gl?.getExtension('WEBGL_debug_renderer_info')
      const adapterInfo =
        backend === 'webgpu' ? renderer.backend.device.adapterInfo : null
      roots.push({
        role,
        renderer: {
          identity: identity(renderer),
          canvas: identity(renderer.domElement),
          initialized: renderer.initialized === true,
          backend,
          // Read the selected root's actual backend in the same completion
          // callback as the original and material facts, not a separate probe.
          executionDevice: gl
            ? {
                vendor: debug && gl.getParameter(debug.UNMASKED_VENDOR_WEBGL),
                renderer:
                  debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
                version: gl.getParameter(gl.VERSION),
              }
            : adapterInfo
              ? {
                  vendor: adapterInfo.vendor,
                  architecture: adapterInfo.architecture,
                  device: adapterInfo.device,
                  description: adapterInfo.description,
                  fallback: adapterInfo.isFallbackAdapter,
                }
              : null,
          outputColorSpace: renderer.outputColorSpace,
          toneMapping: renderer.toneMapping,
          toneMappingExposure: renderer.toneMappingExposure,
          ...(metadata.nativeOwnershipObserver
            ? {
                nativeOwnership: window.__labNativeOwnership.describe(renderer),
              }
            : {}),
        },
        scene: identity(scene),
        camera: camera
          ? {
              identity: identity(camera),
              position: camera.position.toArray(),
              fov: camera.fov ?? null,
              aspect: camera.aspect ?? null,
              zoom: camera.zoom,
              near: camera.near,
              far: camera.far,
              projectionMatrix: camera.projectionMatrix.toArray(),
            }
          : null,
        meshes,
      })
    }
    return {
      boundary:
        'actual public Three objects from cold native root binding; no renderer wrappers',
      roots,
      bindingHistory: clone(bindingHistory),
      resources: [...resourceRecords.values()].map((row) => ({ ...row })),
    }
  }
  function bindingEvent(event) {
    const detail = event.detail
    if (detail?.kind === 'unbind') {
      const current = bindings.get(detail.token)
      if (current) {
        current.release()
        current.record.unbound = true
        for (const release of [...current.resourceReleases]) release()
        bindings.delete(detail.token)
      }
      return
    }
    if (detail?.kind !== 'bind' || bindings.has(detail.token)) return
    const record = {
      id: identity(detail.token),
      role: detail.role,
      renderer: identity(detail.renderer),
      canvas: identity(detail.renderer.domElement),
      unbound: false,
    }
    if (metadata.nativeOwnershipObserver) {
      const native = window.__labNativeOwnership.bind(detail.renderer, {
        bindingID: record.id,
        consumerRendererID: record.renderer,
        role: record.role,
      })
      record.nativeOwnership = {
        actualNativeRendererID: native.actualNativeRendererID,
        actualDOMCanvasID: native.actualDOMCanvasID,
      }
    }
    bindingHistory.push(record)
    const binding = {
      ...detail,
      release: null,
      resourceReleases: new Set(),
      record,
    }
    binding.release = detail.subscribeCompletedFrames((frame) => {
      // This native completed-frame callback, unlike the elapsed clock-state
      // notification, is a synchronous successful physical final boundary.
      // Root references are live only between this binding's cold bind/unbind.
      for (const listener of [...completions]) listener(frame, binding)
    })
    bindings.set(detail.token, binding)
  }
  element.addEventListener('shadergradient:lab-binding', bindingEvent)
  function source(id = selectedSource) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(id))
      throw new Error('Bounded source ID required')
    let row = handles.get(id)
    if (!row) {
      if (retired || handles.size >= 8)
        throw new Error('Source creation outside fixture lifetime/capacity')
      const actual = core.createGradientSource({
        label: 'owned-native-lab:' + id,
      })
      row = { handle: actual, publications: 0, lastFrame: null, release: null }
      row.release = actual.subscribeFrames((frame, token) => {
        row.publications++
        row.lastFrame = {
          generation: token.generation,
          sequence: frame.sequence,
          width: frame.width,
          height: frame.height,
        }
      })
      handles.set(id, row)
    }
    return row.handle
  }
  const defaultViews = () => [
    {
      id: 'square',
      width: 256,
      height: 256,
      pixelDensity: 1,
      maxDimension: 2048,
      visible: true,
    },
    {
      id: 'wide',
      width: 320,
      height: 160,
      pixelDensity: 1,
      maxDimension: 2048,
      visible: true,
    },
    {
      id: 'tall',
      width: 160,
      height: 320,
      pixelDensity: 1,
      maxDimension: 2048,
      visible: true,
    },
    {
      id: 'capped',
      width: 640,
      height: 360,
      pixelDensity: 2,
      maxDimension: 512,
      visible: true,
    },
  ]
  const defaultHost = () => ({
    camera: {
      position: [0, 0, 8],
      target: [0, 0, 0],
      fov: 45,
      near: 0.1,
      far: 1000,
      zoom: 1,
    },
    background: '#171923',
    environment: 'none',
    controlsEnabled: true,
    outputColorSpace: 'srgb-linear',
    toneMapping: 'none',
  })
  // FixturePatch: {recipeId?,recipe?,mode?,backend?,viewport?,active?,mounted?,
  // gradient?:Partial<settings>,sourceId?,source?:Partial<LabSourceRequest>,host?}.
  // elapsedTimeHandler?: fresh handler label | null wires only Gradient's public
  // callback (including Source.gradient); labels are retained to detect leaks.
  // `replace:true` replaces gradient rather than merging it. A real source.handle
  // is accepted only if created by this consumer; JSON callers use sourceId.
  function makeRequest(patch = {}, previous = null) {
    if (!patch || typeof patch !== 'object')
      throw new Error('FixturePatch object required')
    if (Object.hasOwn(patch, 'elapsedTimeHandler'))
      selectElapsedTimeHandler(patch.elapsedTimeHandler)
    if (Object.hasOwn(patch, 'elapsedTimeOnceHandler'))
      selectElapsedTimeHandler(patch.elapsedTimeOnceHandler, true)
    const recipe =
      patch.recipe ??
      (patch.recipeId
        ? recipes.find((r) => r.id === patch.recipeId)
        : (previous?.recipe ?? recipes[0]))
    if (!recipe || !recipes.some((r) => r.id === recipe.id))
      throw new Error('Unknown frozen recipe')
    const mode = patch.mode ?? previous?.mode ?? 'managed'
    if (!['managed', 'source', 'external'].includes(mode))
      throw new Error('Unsupported mode')
    const backend =
      patch.backend ??
      previous?.backend ??
      (preference === 'webgl2' ? 'webgl2' : 'auto')
    if (!['auto', 'webgl2'].includes(backend))
      throw new Error('LabRequest backend must be auto or webgl2')
    const changedRecipe =
      patch.recipe !== undefined ||
      patch.recipeId !== undefined ||
      mode !== previous?.mode
    const gradient = {
      ...(patch.replace || changedRecipe
        ? mode === 'external'
          ? recipe.externalSettings
          : recipe.settings
        : previous.gradient),
      ...patch.gradient,
    }
    if (elapsedHandler) gradient.onElapsedTimeUpdate = elapsedHandler.callback
    else delete gradient.onElapsedTimeUpdate
    const next = {
      revision: ++revision,
      recipe,
      backend,
      viewport: {
        ...(previous?.viewport ?? recipe.capture.viewport),
        ...patch.viewport,
      },
      active: patch.active ?? previous?.active ?? false,
      mounted: patch.mounted ?? previous?.mounted ?? true,
      mode,
      gradient,
      elapsedTimeOnceHandler: elapsedOnceHandler?.callback,
    }
    if (mode === 'source') {
      selectedSource = patch.sourceId ?? selectedSource
      const prior = previous?.mode === 'source' ? previous.source : null
      const incoming = patch.source ?? {}
      let actual = source(selectedSource)
      if (incoming.handle) {
        const owned = [...handles.entries()].find(
          ([, row]) => row.handle === incoming.handle
        )
        if (!owned)
          throw new Error('Source must be caller-owned by this consumer')
        selectedSource = owned[0]
        actual = incoming.handle
      }
      next.source = {
        width: 512,
        height: 512,
        pixelDensity: 1,
        maxDimension: 2048,
        producerMounted: true,
        views: defaultViews(),
        ...prior,
        ...incoming,
        handle: actual,
      }
      if (
        !Array.isArray(next.source.views) ||
        next.source.views.length > 8 ||
        new Set(next.source.views.map((v) => v.id)).size !==
          next.source.views.length ||
        next.source.views.some((v) => !/^[A-Za-z0-9_-]{1,48}$/.test(v.id))
      )
        throw new Error('Bounded unique source View IDs required')
    }
    if (mode === 'external')
      next.host = {
        ...defaultHost(),
        ...(previous?.mode === 'external' ? previous.host : {}),
        ...patch.host,
      }
    return next
  }
  function transparentRequest() {
    if (!request) return null
    const { source: value, ...rest } = request
    return {
      ...clone(rest),
      ...(value
        ? {
            sourceId: selectedSource,
            source: clone({ ...value, handle: undefined }),
          }
        : {}),
    }
  }
  function fixture() {
    return {
      metadata,
      request: transparentRequest(),
      retired,
      gradientUnmounted,
      errors: clone(errors),
      observations: clone(observations),
      bindingHistory: clone(bindingHistory),
      elapsedTimeUpdates: elapsedTimeSnapshot(),
      elapsedTimeException: elapsedExceptionSnapshot(),
      sources: Object.fromEntries(
        [...handles].map(([id, row]) => [
          id,
          {
            state: clone(row.handle.state),
            demand: clone(row.handle.demand),
            publications: row.publications,
            lastFrame: clone(row.lastFrame),
          },
        ])
      ),
      retainedImages: images.size,
      retainedBytes,
    }
  }
  function raster(canvas) {
    const width = canvas.width,
      height = canvas.height
    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width <= 0 ||
      height <= 0 ||
      width * height > bounds.maxPixelsPerImage
    )
      throw new Error('Actual raster exceeds image bound')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Actual Canvas2D readback unavailable')
    const data = context.getImageData(0, 0, width, height).data
    const png = canvas.toDataURL('image/png')
    const pngBytes = Math.floor(((png.length - png.indexOf(',') - 1) * 3) / 4)
    if (pngBytes > bounds.maxPNGBytes)
      throw new Error('Original PNG exceeds 8 MiB bound')
    let nonzeroRGB = 0,
      opaquePixels = 0,
      nonzeroAlpha = 0,
      min = 255,
      max = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] || data[i + 1] || data[i + 2]) nonzeroRGB++
      if (data[i + 3]) nonzeroAlpha++
      if (data[i + 3] === 255) opaquePixels++
      min = Math.min(min, data[i], data[i + 1], data[i + 2])
      max = Math.max(max, data[i], data[i + 1], data[i + 2])
    }
    return {
      width,
      height,
      png,
      pngBytes,
      data,
      pixels: {
        count: width * height,
        nonzeroRGB,
        opaquePixels,
        nonzeroAlpha,
        min,
        max,
      },
    }
  }
  function copy(
    canvas,
    width = canvas.width,
    height = canvas.height,
    cover = false
  ) {
    if (width * height > bounds.maxPixelsPerImage || width <= 0 || height <= 0)
      throw new Error('Owned copy exceeds raster bound')
    const owned = document.createElement('canvas')
    owned.width = width
    owned.height = height
    // Deliberately default Canvas2D policy, exactly like the real View. No
    // willReadFrequently, resampling of originals, smoothing overrides or filters.
    const context = owned.getContext('2d')
    if (!context) throw new Error('Default Canvas2D copy unavailable')
    let crop = null
    if (cover) {
      const aspect = canvas.width / canvas.height,
        target = width / height
      const w = aspect > target ? canvas.height * target : canvas.width
      const h = aspect > target ? canvas.height : canvas.width / target
      crop = {
        x: (canvas.width - w) / 2,
        y: (canvas.height - h) / 2,
        width: w,
        height: h,
      }
      context.drawImage(
        canvas,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        width,
        height
      )
    } else context.drawImage(canvas, 0, 0, width, height)
    return { ...raster(owned), crop }
  }
  function pixelsDifference(a, b) {
    if (a.width !== b.width || a.height !== b.height)
      return {
        dimensionsEqual: false,
        a: [a.width, a.height],
        b: [b.width, b.height],
      }
    const n = a.width * a.height,
      histogram = new Uint32Array(256),
      delta = new Uint8ClampedArray(a.data.length)
    let total = 0,
      changedPixels = 0,
      overTwo = 0,
      alphaDifferences = 0,
      maximum = 0
    for (let p = 0; p < n; p++) {
      let peak = 0
      for (let c = 0; c < 3; c++) {
        const d = Math.abs(a.data[p * 4 + c] - b.data[p * 4 + c])
        delta[p * 4 + c] = d
        total += d
        peak = Math.max(peak, d)
      }
      delta[p * 4 + 3] = 255
      histogram[peak]++
      if (peak) changedPixels++
      if (peak > 2) overTwo++
      if (a.data[p * 4 + 3] !== b.data[p * 4 + 3]) alphaDifferences++
      maximum = Math.max(maximum, peak)
    }
    let sum = 0,
      p99 = 0
    for (; p99 < 255; p99++) {
      sum += histogram[p99]
      if (sum >= Math.ceil(0.99 * n)) break
    }
    const canvas = document.createElement('canvas')
    canvas.width = a.width
    canvas.height = a.height
    canvas
      .getContext('2d')
      .putImageData(new ImageData(delta, a.width, a.height), 0, 0)
    return {
      dimensionsEqual: true,
      width: a.width,
      height: a.height,
      changedPixels,
      maximum,
      meanAbsoluteChannelError: total / (n * 3),
      p99PixelError: p99,
      differingPixelFraction: overTwo / n,
      pixelDifferenceCutoff: 2,
      alphaDifferences,
      diffPNG: canvas.toDataURL('image/png'),
      diffEncoding:
        'unamplified absolute RGB differences; opaque display alpha',
    }
  }
  async function publicImage(image) {
    const pngBytes = Uint8Array.from(atob(image.png.split(',')[1]), (c) =>
      c.charCodeAt(0)
    )
    const hash = async (bytes) =>
      Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        (v) => v.toString(16).padStart(2, '0')
      ).join('')
    const header = new DataView(pngBytes.buffer)
    return {
      width: image.width,
      height: image.height,
      png: image.png,
      pngBytes: pngBytes.length,
      pngSHA256: await hash(pngBytes),
      rgbaSHA256: await hash(image.data),
      pngSignature: Array.from(pngBytes.subarray(0, 8)),
      ihdr: { width: header.getUint32(16), height: header.getUint32(20) },
      pixels: image.pixels,
      crop: image.crop ?? null,
    }
  }
  function retain(label, entry) {
    if (images.has(label))
      throw new Error('Original capture labels are immutable: ' + label)
    const bytes = Object.values(entry.rasters).reduce(
      (sum, image) => sum + image.data.byteLength + image.png.length * 2,
      0
    )
    if (
      images.size >= bounds.maxImages ||
      retainedBytes + bytes > bounds.maxRetainedImageBytes
    )
      throw new Error(
        'Owned original image capacity exceeded; no originals silently evicted'
      )
    retainedBytes += bytes
    images.set(label, entry)
  }
  async function present(label, entry) {
    // Hashing may await only after every borrowed canvas has become owned bytes.
    const originals = {}
    for (const [id, image] of Object.entries(entry.rasters))
      originals[id] = await publicImage(image)
    return {
      label,
      observation: entry.observation,
      native: entry.native,
      completion: entry.completion,
      ...(entry.settingsProjection
        ? { settingsProjection: entry.settingsProjection }
        : {}),
      boundary: entry.boundary,
      originals,
      views: entry.views ?? null,
      ...(await captureEvidence(label)),
      fixture: {
        metadata,
        request: entry.request,
        gradientUnmounted: entry.gradientUnmounted,
      },
    }
  }
  async function captureEvidence(label) {
    const selection = sourceCaptureSelections.get(label)
    const pendingLabel = selection?.pendingOriginal?.label
    return {
      selection: selection ? clone(selection) : null,
      firstPendingOriginal:
        pendingLabel && images.has(pendingLabel)
          ? await present(pendingLabel, images.get(pendingLabel))
          : null,
    }
  }
  const viewCanvas = (id) =>
    element.querySelector('[data-lab-view="' + id + '"] canvas')
  function sourceQualification(
    observation,
    frame,
    token,
    sourceBinding,
    selectedRequest
  ) {
    const reasons = []
    const joined = observation?.source?.completedFrame
    const final = observation?.finalFrame
    const ready = observation?.readiness
    if (
      request.revision !== selectedRequest.revision ||
      observation?.revision !== selectedRequest.revision
    )
      reasons.push('request-revision-not-current')
    if (
      !sourceBinding ||
      sourceBinding.renderer.initialized !== true ||
      getRendererBackend(sourceBinding.renderer) !== observation?.backend
    )
      reasons.push('actual-source-renderer-binding-not-current')
    if (ready?.status !== 'final-ready') reasons.push('adapter-not-final-ready')
    if (
      !joined ||
      joined.sourceGeneration !== token.generation ||
      joined.sourceSequence !== frame.sequence ||
      joined.rendererGeneration !== final?.generation ||
      joined.rendererSequence !== final?.sequence ||
      ready?.generation !== joined.rendererGeneration ||
      ready?.sequence !== joined.rendererSequence ||
      final?.completed !== true ||
      final.width !== frame.width ||
      final.height !== frame.height ||
      !['disabled', 'ready'].includes(final?.environment)
    )
      reasons.push('same-loan-physical-completion-not-current')
    const sourceInput = selectedRequest.source
    const sourceWidth =
      Number.isFinite(sourceInput.width) && sourceInput.width > 0
        ? Math.max(1, Math.round(sourceInput.width))
        : 1024
    const sourceHeight =
      Number.isFinite(sourceInput.height) && sourceInput.height > 0
        ? Math.max(1, Math.round(sourceInput.height))
        : 1024
    const sourceDensity =
      Number.isFinite(sourceInput.pixelDensity) && sourceInput.pixelDensity > 0
        ? Math.min(2, Math.max(0.25, sourceInput.pixelDensity))
        : 1
    const sourceEdge =
      Number.isFinite(sourceInput.maxDimension) && sourceInput.maxDimension > 0
        ? Math.min(4096, Math.max(1, Math.round(sourceInput.maxDimension)))
        : 2048
    const sourceScale = Math.min(
      sourceDensity,
      sourceEdge / sourceWidth,
      sourceEdge / sourceHeight
    )
    const expectedSource = {
      width: sourceWidth,
      height: sourceHeight,
      bufferWidth: Math.max(
        1,
        Math.min(sourceEdge, Math.floor(sourceWidth * sourceScale))
      ),
      bufferHeight: Math.max(
        1,
        Math.min(sourceEdge, Math.floor(sourceHeight * sourceScale))
      ),
    }
    if (
      observation?.size?.width !== expectedSource.width ||
      observation?.size?.height !== expectedSource.height ||
      observation?.size?.bufferWidth !== expectedSource.bufferWidth ||
      observation?.size?.bufferHeight !== expectedSource.bufferHeight ||
      frame.width !== expectedSource.bufferWidth ||
      frame.height !== expectedSource.bufferHeight
    )
      reasons.push('producer-requested-raster-not-current')
    const currentViews = selectedRequest.source.views.map((view) => {
      const actual =
        observation?.source?.views.find((row) => row.id === view.id) ?? null
      const canvas = viewCanvas(view.id)
      const positive =
        Number.isFinite(view.width) &&
        view.width > 0 &&
        Number.isFinite(view.height) &&
        view.height > 0
      const required = view.visible && positive
      const density =
        Number.isFinite(view.pixelDensity) && view.pixelDensity > 0
          ? Math.min(2, Math.max(0.25, view.pixelDensity))
          : 1
      const edge =
        Number.isFinite(view.maxDimension) && view.maxDimension > 0
          ? Math.min(4096, Math.max(1, Math.round(view.maxDimension)))
          : 2048
      const scale = positive
        ? Math.min(density, edge / view.width, edge / view.height)
        : 0
      const expected = {
        width: view.width,
        height: view.height,
        bufferWidth:
          scale > 0
            ? Math.max(1, Math.min(edge, Math.floor(view.width * scale)))
            : 0,
        bufferHeight:
          scale > 0
            ? Math.max(1, Math.min(edge, Math.floor(view.height * scale)))
            : 0,
      }
      const current =
        actual?.visible === true &&
        actual.copiedReady === true &&
        actual.sourceGeneration === token.generation &&
        actual.frameSequence === frame.sequence &&
        actual.size?.width === expected.width &&
        actual.size?.height === expected.height &&
        actual.size?.bufferWidth === expected.bufferWidth &&
        actual.size?.bufferHeight === expected.bufferHeight &&
        canvas?.width === expected.bufferWidth &&
        canvas?.height === expected.bufferHeight &&
        actual.error === null
      if (required && !current)
        reasons.push('visible-positive-view-not-current:' + view.id)
      if (!required && actual?.visible === true)
        reasons.push('unexpected-visible-view:' + view.id)
      return {
        id: view.id,
        required,
        requested: clone(view),
        expected,
        actual: clone(actual),
        actualCanvas: canvas
          ? { width: canvas.width, height: canvas.height }
          : null,
      }
    })
    return {
      reasons,
      readiness: clone(ready),
      finalFrame: clone(final),
      joinedPhysicalFrame: clone(joined ?? null),
      rendererState: clone(observation?.rendererState),
      requestedRevision: selectedRequest.revision,
      observedRevision: observation?.revision ?? null,
      loan: {
        generation: token.generation,
        sequence: frame.sequence,
        width: frame.width,
        height: frame.height,
      },
      expectedSource,
      actualSourceSize: clone(observation?.size ?? null),
      views: currentViews,
    }
  }
  function projectCompletedSettings(selectedRequest, frame) {
    // Replay the raw public input only at an admitted physical completion.
    // This is not a renderer readback; facts() independently samples Three.
    const external = selectedRequest.mode === 'external'
    return {
      revision: selectedRequest.revision,
      generation: frame.generation,
      sequence: frame.sequence,
      resolver: external ? 'resolveExternalSettings' : 'resolveGradientSettings',
      settings: external
        ? core.resolveExternalSettings(selectedRequest.gradient)
        : core.resolveGradientSettings(selectedRequest.gradient),
    }
  }
  async function capture(label, { timeoutMs = 30000 } = {}) {
    if (retired || !handle)
      throw new Error('Capture requires a live actual adapter')
    if (
      typeof label !== 'string' ||
      !label ||
      label.length > 160 ||
      images.has(label) ||
      sourceCaptureSelections.has(label)
    )
      throw new Error('Unique bounded capture label required')
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000)
      throw new Error('Bounded capture timeout required')
    let entry
    const selectedRequest = request
    const selection =
      request.mode === 'source'
        ? {
            policy:
              'first-fully-contract-ready-current-revision-synchronous-source-loan',
            requestedRevision: request.revision,
            sourceId: selectedSource,
            status: 'waiting',
            rejectedPublicationCount: 0,
            omittedRejectedMetadata: 0,
            rejectedPublications: [],
            lastRejected: null,
            pendingOriginal: { status: 'no-pending-publication', label: null },
            qualifiedLoan: null,
          }
        : null
    if (selection) {
      if (sourceCaptureSelections.size >= bounds.maxImages)
        throw new Error('Bounded Source capture diagnostic capacity exceeded')
      sourceCaptureSelections.set(label, selection)
    }
    const hostRenderFloor =
      request.mode === 'external'
        ? (observe()?.host?.hostRenderCalls ?? null)
        : null
    await new Promise((resolve, reject) => {
      let finished = false,
        release = () => {},
        lease,
        timer
      const job = {
        cancel: () =>
          finish(new Error('Owned fixture retired before actual capture')),
      }
      function finish(error) {
        if (finished) return
        if (selection) {
          selection.status = error ? 'failed' : 'qualified'
          if (error)
            selection.failure = { name: error.name, message: error.message }
          else selection.qualifiedLoan = clone(entry.completion)
        }
        finished = true
        clearTimeout(timer)
        release()
        lease?.release()
        pending.delete(job)
        if (error) reject(error)
        else resolve()
      }
      pending.add(job)
      timer = setTimeout(
        () =>
          finish(
            new Error(
              'No successful current-generation actual native frame for ' +
                label
            )
          ),
        timeoutMs
      )
      try {
        if (request.mode === 'source') {
          const actual = request.source.handle,
            id = selectedSource
          // Positive Views already own demand. Let their current layout settle
          // before the ONE explicit capture request: resize may replace a View's
          // subscription after this consumer would otherwise have subscribed.
          // Producer-less/no-visible-View cases still need this request to boot.
          const waitForViews =
            selectedRequest.source.producerMounted &&
            selectedRequest.source.views.some(
              (view) => view.visible && view.width > 0 && view.height > 0
            )
          let captureStarted = false
          let captureQueued = false
          const queueCapture = (observation) => {
            if (
              finished ||
              captureStarted ||
              captureQueued ||
              observation?.revision !== selectedRequest.revision ||
              observation?.readiness?.status !== 'final-ready'
            )
              return
            captureQueued = true
            queueMicrotask(startSourceCapture)
          }
          function startSourceCapture() {
            captureQueued = false
            if (finished || captureStarted) return
            if (waitForViews) {
              const observation = observe()
              if (
                observation?.revision !== selectedRequest.revision ||
                observation?.readiness?.status !== 'final-ready'
              )
                return
              selection.layoutBarrier = {
                revision: observation.revision,
                readiness: clone(observation.readiness),
                completedFrame: clone(observation.source?.completedFrame),
                policy:
                  'settled-native-views-before-one-explicit-capture-request',
              }
            }
            captureStarted = true
            job.onObservation = undefined
            release = actual.subscribeFrames((frame, token) => {
              try {
                if (
                  finished ||
                  actual !== request.source?.handle ||
                  actual.state.status !== 'ready' ||
                  actual.state.generation !== token.generation
                )
                  return
                const sourceBinding = [...bindings.values()].find(
                  (binding) =>
                    binding.role === 'source' &&
                    binding.renderer.domElement === frame.canvas
                )
                const observation = observe()
                const qualification = sourceQualification(
                  observation,
                  frame,
                  token,
                  sourceBinding,
                  selectedRequest
                )
                if (qualification.reasons.length) {
                  selection.rejectedPublicationCount++
                  selection.lastRejected = clone(qualification)
                  if (selection.rejectedPublications.length < 16)
                    selection.rejectedPublications.push(clone(qualification))
                  else selection.omittedRejectedMetadata++
                  if (selection.rejectedPublicationCount === 1) {
                    selection.pendingOriginal = {
                      status: 'not-retained-resource-cap',
                      label: null,
                    }
                    // Only this FIRST pending producer image may be preserved;
                    // copy NOW inside the actual loan, never from an old canvas.
                    if (
                      images.size < bounds.maxImages &&
                      retainedBytes + frame.width * frame.height * 4 <
                        bounds.maxRetainedImageBytes &&
                      frame.width * frame.height <= bounds.maxPixelsPerImage
                    ) {
                      const producer = copy(
                        frame.canvas,
                        frame.width,
                        frame.height
                      )
                      const pendingBytes =
                        producer.data.byteLength + producer.png.length * 2
                      if (
                        retainedBytes + pendingBytes <=
                        bounds.maxRetainedImageBytes
                      ) {
                        const pendingLabel = label + ':first-pending'
                        retain(pendingLabel, {
                          observation,
                          native: facts(
                            sourceBinding ? sourceBinding.token : false
                          ),
                          rasters: { producer },
                          views: {},
                          completion: {
                            sourceId: id,
                            generation: token.generation,
                            sequence: frame.sequence,
                            width: frame.width,
                            height: frame.height,
                            joinedPhysicalFrame: clone(
                              observation?.source?.completedFrame ?? null
                            ),
                          },
                          boundary:
                            'rejected-pending-source-publication-not-qualified',
                          request: transparentRequest(),
                        })
                        selection.pendingOriginal = {
                          status: 'retained',
                          label: pendingLabel,
                        }
                      }
                    }
                  }
                  // No new request, invalidation, RAF or recapture is issued.
                  // Stay on the ORIGINAL subscription for genuine RO/native work.
                  return
                }
                if (
                  observation.finalFrame.generation !==
                  observation.rendererState.generation
                )
                  return
                const rasters = {
                    producer: copy(frame.canvas, frame.width, frame.height),
                  },
                  views = {}
                for (const view of request.source.views) {
                  const state = observation?.source?.views.find(
                    (v) => v.id === view.id
                  )
                  if (
                    !state?.visible ||
                    !state.size?.bufferWidth ||
                    !state.size?.bufferHeight
                  )
                    continue
                  const canvas = viewCanvas(view.id)
                  if (!canvas)
                    throw new Error('Missing actual View canvas: ' + view.id)
                  const actualPixels = raster(canvas)
                  const reference = copy(
                    frame.canvas,
                    canvas.width,
                    canvas.height,
                    true
                  )
                  rasters['view:' + view.id] = actualPixels
                  rasters['reference:' + view.id] = reference
                  views[view.id] = {
                    sourceId: id,
                    generation: token.generation,
                    sequence: frame.sequence,
                    observation: state,
                    referenceCrop: reference.crop,
                    difference: pixelsDifference(actualPixels, reference),
                    oracle:
                      'default Canvas2D center-cover directly from original borrowed frame.canvas in same synchronous Source loan',
                  }
                }
                entry = {
                  observation,
                  native: facts(sourceBinding ? sourceBinding.token : false),
                  rasters,
                  views,
                  settingsProjection: projectCompletedSettings(
                    selectedRequest,
                    observation.finalFrame
                  ),
                  completion: {
                    sourceId: id,
                    generation: token.generation,
                    sequence: frame.sequence,
                    width: frame.width,
                    height: frame.height,
                    joinedPhysicalFrame: observation?.source?.completedFrame
                      ? clone(observation.source.completedFrame)
                      : null,
                  },
                  boundary: 'public-source-synchronous-loan',
                  request: transparentRequest(),
                  gradientUnmounted,
                }
                retain(label, entry)
                finish()
              } catch (error) {
                finish(error)
              }
            })
            lease = handle.requestFrame()
            if (finished) lease.release()
          }
          if (waitForViews) {
            job.onObservation = queueCapture
            queueCapture(observe())
          } else startSourceCapture()
        } else {
          const listener = (frame, binding) => {
            try {
              if (
                finished ||
                request !== selectedRequest ||
                binding.role !== selectedRequest.mode ||
                bindings.get(binding.token) !== binding
              )
                return
              const observation = observe()
              if (
                observation?.revision !== selectedRequest.revision ||
                frame.generation !== observation.rendererState.generation
              )
                return
              const hostOnly = request.mode === 'external' && gradientUnmounted
              if (request.mode === 'external') {
                const host = observation?.host
                const hostFrame = host?.completedFrame
                const dispatch = host?.dispatch
                const backend = getRendererBackend(binding.renderer)
                if (
                  !Number.isFinite(hostRenderFloor) ||
                  !(host?.hostRenderCalls > hostRenderFloor) ||
                  (host.rendererDisposeCalls !== null &&
                    host.rendererDisposeCalls !== 0) ||
                  host.frameRevision !== request.revision ||
                  hostFrame?.completed !== true ||
                  hostFrame.generation !== frame.generation ||
                  hostFrame.sequence !== frame.sequence ||
                  hostFrame.width !== frame.width ||
                  hostFrame.height !== frame.height ||
                  frame.completed !== true ||
                  frame.width <= 0 ||
                  frame.height <= 0 ||
                  frame.width !== binding.renderer.domElement.width ||
                  frame.height !== binding.renderer.domElement.height ||
                  binding.renderer.initialized !== true ||
                  !backend ||
                  backend !== observation.backend ||
                  !Number.isSafeInteger(dispatch?.lastCompletedDispatch) ||
                  dispatch.activeDispatch !== dispatch.lastCompletedDispatch ||
                  !(dispatch.completedFrames > 0) ||
                  !(dispatch.backendDrawCalls > 0) ||
                  !Number.isSafeInteger(
                    dispatch.outsideDispatchBackendDrawCalls
                  ) ||
                  !(observation.counters.actualBackendDrawCalls > 0) ||
                  observation.errors.length !== 0
                )
                  return
                if (
                  hostOnly &&
                  (host.hostContinuesAfterGradientUnmount !== true ||
                    host.current.renderer !==
                      host.afterGradientUnmount?.renderer ||
                    host.current.scene !== host.afterGradientUnmount?.scene ||
                    host.current.camera !== host.afterGradientUnmount?.camera)
                )
                  return
              } else if (
                observation?.readiness?.status !== 'final-ready' ||
                frame.completed !== true ||
                frame.generation !== observation.readiness.generation ||
                frame.sequence !== observation.readiness.sequence ||
                !['disabled', 'ready'].includes(observation.environment?.status)
              )
                return
              // Copy only INSIDE the actual subscribeCompletedFrames callback.
              // The frame, binding canvas and event detail never escape capture.
              const image = copy(binding.renderer.domElement)
              entry = {
                observation,
                native: facts(binding.token),
                rasters: { canvas: image },
                settingsProjection: hostOnly
                  ? null
                  : projectCompletedSettings(selectedRequest, frame),
                completion:
                  request.mode === 'external'
                    ? {
                        ...clone(frame),
                        hostRenderCalls: observation.host.hostRenderCalls,
                        frameRevision: observation.host.frameRevision,
                      }
                    : clone(frame),
                boundary: hostOnly
                  ? 'actual-external-host-after-gradient-unmount'
                  : request.mode === 'external'
                    ? 'actual-external-host-completed-frame'
                    : 'actual-selected-native-final-frame',
                request: transparentRequest(),
                gradientUnmounted,
              }
              retain(label, entry)
              finish()
            } catch (error) {
              finish(error)
            }
          }
          completions.add(listener)
          release = () => completions.delete(listener)
          handle.invalidate()
        }
      } catch (error) {
        finish(error)
      }
    })
    return present(label, entry)
  }
  function difference(a, b, target = 'canvas') {
    const x = images.get(a)?.rasters[target],
      y = images.get(b)?.rasters[target]
    if (!x || !y)
      throw new Error('Both original owned rasters must exist for ' + target)
    return pixelsDifference(x, y)
  }
  function viewFacts() {
    return request?.mode === 'source'
      ? request.source.views.map((view) => {
          const canvas = viewCanvas(view.id),
            rect = canvas?.getBoundingClientRect()
          return {
            id: view.id,
            mounted: Boolean(canvas),
            rect: rect
              ? { width: rect.width, height: rect.height, x: rect.x, y: rect.y }
              : null,
            ...(canvas?.width && canvas.height
              ? {
                  width: canvas.width,
                  height: canvas.height,
                  pixels: raster(canvas).pixels,
                }
              : {
                  width: canvas?.width ?? null,
                  height: canvas?.height ?? null,
                  pixels: null,
                }),
          }
        })
      : []
  }
  function requestFrame() {
    if (retired || !handle) throw new Error('Adapter is retired')
    const actual = handle.requestFrame()
    const lease = {
      release() {
        actual.release()
        frameLeases.delete(lease)
      },
    }
    frameLeases.add(lease)
    return lease
  }
  async function unmount() {
    if (retirement) return retirement
    if (cycle?.state === 'mounting' || (cycle && retired))
      throw new Error(
        'Cannot unmount during native lab mount or retirement reentry'
      )
    if (cycle?.state === 'mounted') cycle.state = 'retiring'
    retired = true
    retirement = (async () => {
      for (const job of [...pending]) job.cancel()
      for (const lease of [...frameLeases]) lease.release()
      let failure
      try {
        if (handle) await handle.unmount()
      } catch (error) {
        failure = error
        recordError(error, 'actual adapter retirement')
      } finally {
        // Last actual observation survives native teardown. Caller handles are
        // disposed only AFTER the adapter has settled/rejected retirement.
        try {
          if (handle) last = clone(handle.observe())
        } catch (error) {
          recordError(error, 'retirement observation')
          failure ??= error
        }
        for (const row of handles.values()) {
          row.release()
          row.handle.dispose()
        }
        element.removeEventListener('shadergradient:lab-binding', bindingEvent)
        for (const binding of bindings.values()) binding.release()
        bindings.clear()
        completions.clear()
        for (const release of resourceReleases) release()
        resourceReleases.clear()
        window.removeEventListener('error', elapsedErrorEvent)
      }
      if (failure) throw failure
      return observe()
    })()
    // Only exact unmount settlement unlocks the successor, including caller
    // handle disposal after the real adapter's retirement has settled.
    if (cycle?.state !== 'retiring') return retirement
    try {
      const result = await retirement
      cycle.state = 'retired'
      return result
    } catch (error) {
      cycle.failure = error
      cycle.state = 'failed'
      throw error
    }
  }
  window.__lab = {
    snapshot: observe,
    fixture,
    facts,
    async setElapsedHandler(id) {
      if (retired || gradientUnmounted || !handle || id === null)
        throw new Error(
          'Callback-only binding requires a fresh handler and live native Gradient'
        )
      const before = observe()
      const requestBefore = transparentRequest()
      const nativeBefore = facts()
      const demandBefore =
        request.mode === 'source' ? clone(request.source.handle.demand) : null
      const binding = [...bindings.values()].find(
        (entry) => entry.role === request.mode && !entry.record.unbound
      )
      if (typeof binding?.setElapsedTimeHandler !== 'function')
        throw new Error(
          'Actual native callback-only consumer binding is unavailable'
        )
      selectElapsedTimeHandler(id)
      const row = elapsedHandler
      const notified = Promise.withResolvers()
      row.onNotify = notified.resolve
      try {
        // Only the real native leaf's public Gradient handler prop changes.
        // No full request, revision, settings, invalidation or frame request.
        binding.setElapsedTimeHandler(row.callback)
        await notified.promise
        return {
          boundary:
            'actual-committed-public-handler-notification-without-explicit-draw',
          before,
          after: observe(),
          requestBefore,
          requestAfter: transparentRequest(),
          nativeBefore,
          nativeAfter: facts(),
          demandBefore,
          demandAfter:
            request.mode === 'source'
              ? clone(request.source.handle.demand)
              : null,
        }
      } finally {
        row.onNotify = null
      }
    },
    armElapsedTimeException() {
      if (elapsedFault)
        throw new Error('The isolated elapsed exception is already armed')
      elapsedFault = {
        originalError: new Error('Parity lab owned elapsed callback exception'),
        armed: true,
        thrown: 0,
        caught: 0,
        originalErrorCaught: false,
        boundary: null,
      }
      window.addEventListener('error', elapsedErrorEvent)
      return elapsedExceptionSnapshot()
    },
    request: transparentRequest,
    source,
    viewFacts,
    capture,
    captureEvidence,
    difference,
    image: async (label) => {
      const entry = images.get(label)
      if (!entry) throw new Error('Unknown original')
      return present(label, entry)
    },
    update(patch) {
      if (retired || !handle)
        throw new Error('Update requires live actual adapter')
      const next = makeRequest(patch, request)
      request = next
      gradientUnmounted = false
      handle.update(next)
      return transparentRequest()
    },
    invalidate() {
      if (retired || !handle) throw new Error('Adapter is retired')
      handle.invalidate()
    },
    requestFrame,
    pixels(label, target = 'canvas') {
      const image = images.get(label)?.rasters[target]
      if (!image) throw new Error('Unknown original owned raster')
      return {
        width: image.width,
        height: image.height,
        rgba: Array.from(image.data),
        encoding: 'unmodified-8-bit-srgb-RGBA',
        ownership: 'consumer-owned-copy-no-borrowed-canvas',
      }
    },
    async unmountGradient() {
      if (!handle || retired) throw new Error('Adapter is retired')
      await handle.unmountGradient()
      gradientUnmounted = true
      return observe()
    },
    unmount,
  }
  try {
    const mode = initialMode ?? params.get('mode') ?? 'managed'
    request = makeRequest({
      mode,
      recipeId: params.get('recipe') ?? 'variant:defaults:plane',
      ...(mode === 'source'
        ? {
            source: {
              producerMounted: params.get('producer') !== 'false',
              ...(params.get('views') === 'hidden'
                ? {
                    views: defaultViews().map((v) => ({
                      ...v,
                      visible: false,
                    })),
                  }
                : {}),
            },
          }
        : {}),
    })
    handle = await mountAdapter(element, {
      request,
      onObservation(observation) {
        last = clone(observation)
        // Bounded meaningful transition records; never store canvas/frame loans.
        if (observations.length < 256)
          observations.push({
            revision: observation.revision,
            rendererState: clone(observation.rendererState),
            readiness: clone(observation.readiness),
            at: performance.now(),
          })
        for (const job of pending) job.onObservation?.(observation)
      },
      onError(error) {
        recordError(error, 'adapter onError')
      },
      onConsumerError: consumerErrorBoundary,
    })
  } catch (error) {
    recordError(error, 'actual native mount')
    window.__lab.bootError = clone(error)
    throw error
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const args = new Map()
  for (let i = 2; i < process.argv.length; i += 2) {
    const key = process.argv[i],
      value = process.argv[i + 1]
    if (
      !['--out', '--repo', '--recipes', '--framework'].includes(key) ||
      !value ||
      args.has(key)
    )
      throw new Error(
        'Use --out EMPTY_DIR --repo REPO --recipes RECIPES.json --framework react|svelte|vue'
      )
    args.set(key, value)
  }
  if (args.size !== 4)
    throw new Error(
      'Use --out EMPTY_DIR --repo REPO --recipes RECIPES.json --framework react|svelte|vue'
    )
  const recipes = JSON.parse(
    await readFile(resolve(args.get('--recipes')), 'utf8')
  )
  console.log(
    json(
      await prepareLabFixture({
        directory: args.get('--out'),
        repoRoot: args.get('--repo'),
        recipes,
        framework: args.get('--framework'),
      })
    )
  )
}

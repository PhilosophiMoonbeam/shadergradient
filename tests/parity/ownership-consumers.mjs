// App-only fixtures borrowing one already validated packed-consumer preparation.
// Importing does nothing. The root controller owns resources, sandboxing, servers
// and cleanup. Modern nested Vite config loading needs the declared cache overlay;
// --configLoader native applies only to the outer, owned fixture config.
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, realpath, stat } from 'node:fs/promises'
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadPreparedNativeConsumers } from '../svelte/package-consumers.mjs'
import { frameworkConsumerCells } from './package-consumers.mjs'
import { originalStarterCells } from './original-starters.mjs'
import { prepareLabFixture } from './lab-smoke.mjs'
import { prepareClassicHostOwnershipFixture } from './classic-host-ownership-fixture.mjs'
import { attachHostAttributionNegativeEntry } from './host-attribution-negative-fixture.mjs'
import { createParityRecipes } from './recipes.mjs'

/** @type {readonly {id:string, kind:'modern'|'classic', framework:'react'|'vue'|'svelte', consumerCollection:'frameworkConsumers'|'consumers'|'originalStarters', consumerId:string, port:number}[]} */
export const frameworkOwnershipCells = Object.freeze(
  [
    {
      id: 'modern-react',
      kind: 'modern',
      framework: 'react',
      consumerCollection: 'frameworkConsumers',
      consumerId: 'modern-react',
      port: 5290,
    },
    {
      id: 'modern-vue',
      kind: 'modern',
      framework: 'vue',
      consumerCollection: 'frameworkConsumers',
      consumerId: 'modern-vue',
      port: 5291,
    },
    {
      id: 'modern-svelte',
      kind: 'modern',
      framework: 'svelte',
      consumerCollection: 'consumers',
      consumerId: 'plain-current',
      port: 5292,
    },
    {
      id: 'classic-react',
      kind: 'classic',
      framework: 'react',
      consumerCollection: 'frameworkConsumers',
      consumerId: 'legacy-react',
      port: 5293,
    },
    {
      id: 'classic-vue',
      kind: 'classic',
      framework: 'vue',
      consumerCollection: 'frameworkConsumers',
      consumerId: 'legacy-vue',
      port: 5294,
    },
    {
      id: 'classic-svelte',
      kind: 'classic',
      framework: 'svelte',
      consumerCollection: 'originalStarters',
      consumerId: 'original-svelte',
      port: 5295,
    },
  ].map(Object.freeze)
)

const inside = (parent, child) => {
  const path = relative(parent, child)
  return (
    !path || (!isAbsolute(path) && path !== '..' && !path.startsWith('../'))
  )
}
const disjoint = (left, right) => !inside(left, right) && !inside(right, left)
const sha256 = (value) =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const packageNames = {
  core: '@shadergradient/core',
  three: '@shadergradient/three',
  native: '@shadergradient/svelte',
  react: '@shadergradient/react',
  vue: '@shadergradient/vue',
}

async function futurePath(path) {
  try {
    return await realpath(path)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return join(await futurePath(dirname(path)), basename(path))
  }
}

/**
 * No installation, build, packing, server/browser acquisition or qualification.
 * Factory metadata is returned unchanged; the caller persists the plain result.
 * Cancellation stops further fixtures after the current public factory settles.
 */
export async function prepareFrameworkOwnershipFixtures({
  preparedManifestPath,
  outputRoot,
  repoRoot,
  signal,
} = {}) {
  assert.ok(
    process.release?.name === 'node' && !process.versions.bun,
    'Ownership fixture preparation requires genuine Node (not Bun process.execPath)'
  )
  for (const [name, value] of Object.entries({
    preparedManifestPath,
    outputRoot,
    repoRoot,
  }))
    assert.ok(
      typeof value === 'string' && isAbsolute(value),
      name + ' must be an absolute path'
    )
  signal?.throwIfAborted()
  const root = await realpath(repoRoot)
  assert.equal(
    root,
    await realpath(fileURLToPath(new URL('../../', import.meta.url))),
    'repoRoot must name this canonical loader checkout'
  )
  const prepared = await loadPreparedNativeConsumers(preparedManifestPath, {
    signal,
  })
  signal?.throwIfAborted()
  assert.ok(
    sha256(prepared.candidate?.fingerprint),
    'Missing actual candidate fingerprint'
  )
  const packages = {}
  for (const [key, name] of Object.entries(packageNames)) {
    const artifact = prepared.packages?.[key]
    assert.equal(artifact?.name, name, 'Wrong selected packed package: ' + key)
    assert.ok(sha256(artifact.sha256), 'Missing selected packed SHA: ' + key)
    packages[key] = artifact.sha256
  }
  const output = resolve(outputRoot)
  assert.equal(
    await futurePath(output),
    output,
    'outputRoot must not traverse symlink aliases'
  )
  assert.ok(
    disjoint(root, output),
    'Output must be outside and disjoint from checkout'
  )
  const selected = []
  for (const cell of frameworkOwnershipCells) {
    signal?.throwIfAborted()
    const matches = prepared[cell.consumerCollection]?.filter(
      (item) => item.id === cell.consumerId
    )
    assert.equal(
      matches?.length,
      1,
      'Missing or duplicate canonical consumer: ' + cell.consumerId
    )
    const consumer = matches[0]
    // Reuse the canonical public matrix definitions, not a second peer/version policy.
    const publicCell =
      cell.consumerCollection === 'frameworkConsumers'
        ? frameworkConsumerCells.find((item) => item.id === cell.consumerId)
        : cell.consumerCollection === 'originalStarters'
          ? originalStarterCells.find((item) => item.id === cell.consumerId)
          : null
    if (publicCell)
      for (const [key, value] of Object.entries(publicCell))
        assert.deepEqual(
          consumer[key],
          value,
          cell.consumerId + ': canonical cell differs at ' + key
        )
    assert.ok(
      typeof consumer.root === 'string' && isAbsolute(consumer.root),
      'Installed consumer root required'
    )
    const consumerRoot = await realpath(consumer.root)
    assert.equal(
      consumerRoot,
      consumer.root,
      'Installed consumer must retain its canonical root'
    )
    assert.ok(
      disjoint(root, consumerRoot) && disjoint(output, consumerRoot),
      'Checkout, output and installed consumer must be disjoint'
    )
    assert.ok(
      selected.every((item) => disjoint(item.consumerRoot, consumerRoot)),
      'Selected installed consumers must be disjoint'
    )
    const modules = await realpath(join(consumerRoot, 'node_modules'))
    assert.ok(
      inside(consumerRoot, modules) && (await stat(modules)).isDirectory(),
      'Consumer must own its already installed dependency graph'
    )
    selected.push({ cell, consumerRoot })
  }
  // Refuse partial/reused output; the controller has already registered ownership.
  signal?.throwIfAborted()
  await mkdir(output, { recursive: true })
  assert.equal(
    (await readdir(output)).length,
    0,
    'Ownership fixtures require a fresh empty outputRoot'
  )
  const entries = []
  for (const { cell, consumerRoot } of selected) {
    signal?.throwIfAborted()
    const options = {
      directory: join(output, cell.id),
      repoRoot: root,
      installedConsumerRoot: consumerRoot,
      framework: cell.framework,
    }
    let fixture
    if (cell.kind === 'modern') {
      // Pure public Core data comes from this independent installed candidate,
      // following the same public ESM export used by the root verifier.
      const coreRoot = await realpath(
        join(consumerRoot, 'node_modules/@shadergradient/core')
      )
      assert.ok(
        inside(consumerRoot, coreRoot),
        'Public Core must belong to selected installed consumer'
      )
      const coreManifest = JSON.parse(
        await readFile(join(coreRoot, 'package.json'), 'utf8')
      )
      assert.equal(coreManifest.name, packageNames.core)
      const entry = coreManifest.exports?.['.']?.import
      assert.ok(
        typeof entry === 'string' && entry.startsWith('./'),
        'Public Core ESM import export required'
      )
      const coreEntry = await realpath(resolve(coreRoot, entry))
      assert.ok(
        inside(coreRoot, coreEntry),
        'Public Core import escaped installed package'
      )
      const core = await import(pathToFileURL(coreEntry).href)
      signal?.throwIfAborted()
      fixture = await prepareLabFixture({
        ...options,
        recipes: createParityRecipes(core),
        nativeOwnershipObserver: true,
      })
      if (cell.framework === 'react' || cell.framework === 'vue')
        fixture = await attachHostAttributionNegativeEntry(
          fixture,
          cell.framework
        )
    } else {
      fixture = await prepareClassicHostOwnershipFixture(options)
    }
    signal?.throwIfAborted()
    assert.equal(
      fixture.directory,
      options.directory,
      'Factory output directory differs'
    )
    assert.equal(
      fixture.command.executable,
      process.execPath,
      'Factory must use the genuine current Node executable'
    )
    assert.equal(
      fixture.command.cwd,
      consumerRoot,
      'Factory must retain installed consumer resolution context'
    )
    const entry =
      cell.kind === 'modern' ? fixture.ownershipEntry : fixture.entry
    assert.ok(
      inside(fixture.directory, entry) && (await stat(entry)).isFile(),
      'Actual factory entry is missing'
    )
    const entryPath =
      '/' + relative(fixture.directory, entry).split('\\').join('/')
    if (cell.kind === 'modern')
      assert.equal(entryPath, fixture.ownershipEntryPath)
    const metadata = JSON.parse(await readFile(fixture.metadata, 'utf8'))
    assert.equal(metadata.framework, cell.framework)
    assert.equal(metadata.installedConsumerRoot, consumerRoot)
    entries.push({
      id: cell.id,
      kind: cell.kind,
      framework: cell.framework,
      directory: fixture.directory,
      entryPath,
      ...(fixture.negativeEntryPath
        ? { negativeEntryPath: fixture.negativeEntryPath }
        : {}),
      baseURL: `http://127.0.0.1:${cell.port}`,
      launch: {
        command: process.execPath,
        args: [
          ...fixture.command.args,
          '--port',
          String(cell.port),
          '--configLoader',
          'native',
        ],
        cwd: fixture.command.cwd,
        ...(cell.kind === 'modern'
          ? {
              requiredWritableCacheTargets: [
                join(consumerRoot, 'node_modules/.vite-temp'),
              ],
            }
          : {}),
      },
      metadata,
    })
  }
  signal?.throwIfAborted()
  return {
    schemaVersion: 1,
    candidateFingerprint: prepared.candidate.fingerprint,
    packages,
    entries,
  }
}

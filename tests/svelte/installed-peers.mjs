// Copied into each owned consumer and run with actual Bun for semver only.
// Resolution deliberately follows Node's realpath/node_modules provider lookup.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, realpath, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'

const [requestedRoot, reportPath, nodeVersion] = process.argv.slice(2)
const root = await realpath(requestedRoot)
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const within = (path) => {
  const rel = relative(root, path)
  return rel === '' || (!rel.startsWith('../') && !isAbsolute(rel))
}
assert.ok(within(resolve(reportPath)), 'Peer report must remain consumer-owned')
assert.equal(Bun.version, '1.4.4', 'Peer gate requires actual Bun 1.4.4')
assert.match(
  nodeVersion,
  /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/,
  'Peer gate needs genuine actual Node consumer version metadata'
)

const packages = new Map()
const resolutions = new Map()
const peers = []
const edges = []
const failures = []
const checkedContexts = new Set()
const declarationOwners = new Map([
  ['@threlte/core', 8],
  ['@tresjs/core', 5],
  ['camera-controls', 2],
  ['@react-three/fiber', 8],
])

async function info(directory) {
  const canonical = await realpath(directory)
  assert.ok(
    within(canonical),
    `Installed package escapes consumer: ${canonical}`
  )
  if (!packages.has(canonical)) {
    const path = await realpath(join(canonical, 'package.json'))
    assert.ok(
      within(path),
      `Installed package metadata escapes consumer: ${path}`
    )
    const bytes = await readFile(path)
    const manifest = JSON.parse(bytes)
    packages.set(canonical, {
      root: canonical,
      manifest,
      identity: {
        root: canonical,
        name: manifest.name,
        version: manifest.version,
        manifestSha256: hash(bytes),
      },
    })
  }
  return packages.get(canonical)
}

async function provider(directory, name) {
  assert.match(
    name,
    /^(?:@[^/]+\/)?[^/.][^/]*$/,
    `Invalid installed dependency name: ${name}`
  )
  const key = directory + '\0' + name
  if (resolutions.has(key)) return resolutions.get(key)
  let current = directory
  while (within(current)) {
    // Node skips a redundant node_modules/node_modules lookup.
    if (!current.endsWith('/node_modules')) {
      const candidate = join(current, 'node_modules', name)
      try {
        await realpath(join(candidate, 'package.json'))
      } catch (error) {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error
        if (current === root) break
        current = dirname(current)
        continue
      }
      const found = await info(candidate)
      resolutions.set(key, found)
      return found
    }
    if (current === root) break
    current = dirname(current)
  }
  resolutions.set(key, null)
  return null
}

// Bun's range parser ignores unparseable text. Reject that text before using
// its real semver implementation; never let an unknown/tag range become '*'.
const versionPart =
  '[vV=]?(?:\\d+|[xX*])(?:\\.(?:\\d+|[xX*])){0,2}(?:-[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?'
const comparator = new RegExp(
  '^(?:(?:<=|>=|<|>|=|~|\\^)\\s*)?' + versionPart + '$'
)
const hyphen = new RegExp('^' + versionPart + '\\s+-\\s+' + versionPart + '$')
function satisfies(version, range) {
  if (typeof range !== 'string') return false
  const normalizedRange = range.replace(/~>/g, '~')
  const valid = normalizedRange.split('||').every((part) => {
    const clause = part.trim()
    if (!clause || hyphen.test(clause)) return true
    return clause
      .replace(/(<=|>=|<|>|=|~|\^)\s+/g, '$1')
      .split(/\s+/)
      .every((token) => comparator.test(token))
  })
  return valid && Bun.semver.satisfies(version, normalizedRange)
}

const selectedPublicSDKPackages = new Set([
  'shadergradient',
  '@shadergradient/core',
  '@shadergradient/three',
  '@shadergradient/svelte',
  '@shadergradient/react',
  '@shadergradient/vue',
])

async function checkPeer(
  owner,
  importer,
  name,
  range,
  optional,
  contract = 'manifest'
) {
  const actual = await provider(owner.root, name)
  const expected = await provider(importer.root, name)
  const importerDeclarations = [
    'dependencies',
    'optionalDependencies',
    'peerDependencies',
    ...(importer.root === root ? ['devDependencies'] : []),
  ].filter((field) => Object.hasOwn(importer.manifest[field] ?? {}, name))
  const selectedPublicSDKOwner = selectedPublicSDKPackages.has(
    owner.manifest.name
  )
  const row = {
    owner: owner.identity,
    importer: importer.identity,
    name,
    range,
    optional,
    contract,
    provider: actual?.identity ?? null,
    importerProvider: expected?.identity ?? null,
    importerDeclarations,
    selectedPublicSDKOwner,
  }
  if (!actual) {
    row.passed = optional && !expected
    row.reason = row.passed ? 'optional-absent' : 'missing-peer-provider'
  } else if (
    actual.manifest.name !== name ||
    !satisfies(actual.manifest.version, range)
  ) {
    row.passed = false
    row.reason = 'peer-name-or-range-mismatch'
  } else if (
    !expected &&
    importerDeclarations.length === 0 &&
    contract === 'manifest' &&
    !selectedPublicSDKOwner
  ) {
    // Bun installs peers by default; an isolated auto-installed provider need
    // not be resolvable from an importer that never declared that peer.
    // https://bun.com/docs/pm/cli/install.md
    // SDK/declaration contracts and any declared or resolved host binding are
    // excluded above. Presence, name and range were already checked.
    row.passed = true
    row.reason = optional ? 'optional-owner-scope' : 'required-owner-scope'
  } else if (!expected || actual.root !== expected.root) {
    row.passed = false
    row.reason = 'peer-provider-identity-mismatch'
  } else {
    row.passed = true
  }
  peers.push(row)
  if (!row.passed) failures.push(row)
  return actual
}

async function visit(owner, importer, isRoot = false) {
  const context = owner.root + '\0' + importer.root
  if (checkedContexts.has(context)) return
  checkedContexts.add(context)
  const manifest = owner.manifest
  if (
    manifest.engines?.node &&
    !satisfies(nodeVersion.slice(1), manifest.engines.node)
  ) {
    failures.push({
      owner: owner.identity,
      reason: 'node-engine-mismatch',
      actual: nodeVersion,
      range: manifest.engines.node,
    })
  }
  const peerProviders = []
  const dependencyProviders = []
  for (const [name, range] of Object.entries(manifest.peerDependencies ?? {})) {
    const found = await checkPeer(
      owner,
      importer,
      name,
      range,
      manifest.peerDependenciesMeta?.[name]?.optional === true
    )
    if (found) peerProviders.push(found)
  }
  // Former optional @types/three extensions are an explicit qualification
  // contract, not fabricated package metadata or a range rewrite. Standard
  // Node resolution must genuinely bind the declarations to this Three copy.
  if (
    declarationOwners.get(manifest.name) ===
    Number(manifest.version?.split('.')[0])
  ) {
    const types = await checkPeer(
      owner,
      importer,
      '@types/three',
      '*',
      true,
      'three-declaration-binding'
    )
    const three = await provider(owner.root, 'three')
    if (
      types &&
      (!three ||
        types.manifest.version.split('.').slice(0, 2).join('.') !==
          three.manifest.version.split('.').slice(0, 2).join('.'))
    ) {
      failures.push({
        owner: owner.identity,
        reason: 'three-declaration-revision-mismatch',
        three: three?.identity ?? null,
        types: types.identity,
      })
    }
    if (types) peerProviders.push(types)
  }
  const dependencies = {
    ...(isRoot ? manifest.devDependencies : {}),
    ...manifest.dependencies,
    ...manifest.optionalDependencies,
  }
  for (const [name, range] of Object.entries(dependencies)) {
    const found = await provider(owner.root, name)
    const optional = Object.hasOwn(manifest.optionalDependencies ?? {}, name)
    edges.push({
      owner: owner.identity,
      name,
      range,
      optional,
      provider: found?.identity ?? null,
    })
    if (!found && !optional)
      failures.push({
        owner: owner.identity,
        name,
        range,
        reason: 'missing-dependency',
      })
    if (found) dependencyProviders.push(found)
  }
  // The consuming edge above checks each peer against this importer's actual
  // provider identity. A peer is not a child installation of its consumer:
  // inspect its own graph in its installed scope, not the consumer's private
  // dependency scope. Ordinary dependencies retain their parent's binding check.
  for (const peer of peerProviders) await visit(peer, peer)
  for (const dependency of dependencyProviders) await visit(dependency, owner)
}

let report
try {
  const consumer = await info(root)
  assert.equal(
    consumer.manifest.packageManager,
    'bun@1.4.4',
    'Consumer manifest is not Bun-qualified'
  )
  const lockBytes = await readFile(join(root, 'bun.lock'))
  assert.ok(lockBytes.length, 'Installed graph has no actual Bun lockfile')
  await visit(consumer, consumer, true)
  report = {
    schemaVersion: 1,
    root,
    bunVersion: Bun.version,
    nodeVersion,
    lockfile: { path: join(root, 'bun.lock'), sha256: hash(lockBytes) },
    packages: [...packages.values()]
      .map((item) => item.identity)
      .sort((a, b) => a.root.localeCompare(b.root)),
    edges,
    peers,
    failures,
    passed: failures.length === 0,
  }
} catch (error) {
  report = {
    schemaVersion: 1,
    root,
    bunVersion: Bun.version,
    nodeVersion,
    peers,
    edges,
    failures: [
      ...failures,
      { reason: 'graph-inspection-error', message: error.message },
    ],
    passed: false,
  }
}
await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n')
if (!report.passed) {
  console.error(
    JSON.stringify({ report: reportPath, failures: report.failures })
  )
  process.exitCode = 1
}

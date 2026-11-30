// Fresh public-artifact qualification (no import-time work).
// node tests/svelte/package-consumers.mjs [--prepare-only] [--artifact-root /var/tmp/owned]
// Reuse only unchanged, fully validated evidence: --reuse-manifest /absolute/manifest.json.
// Preparation deliberately finishes every compiler probe before any browser/server starts.
// Imported preparation/loading accept options.signal; direct CLI signals span preparation and verification.
// Standalone records include mandatory generated retirement sources at cell.root;
// their built probe HTML hashes live in artifacts.production.files (root: dist).
// Vite preview serves those explicit HTML paths; Kit's request-local SSR is unchanged.
// Original starter previews use immutable .qualification/starter-build snapshots;
// plain starters also retain a distinct pre-replacement compiled SSR bundle.
// Imported preparation optionally reports its actual local releases via onCleanup;
// failed candidate artifacts are retained, never pruned by that handoff.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createWriteStream } from 'node:fs'
import {
  access,
  cp,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  statfs,
  writeFile,
} from 'node:fs/promises'
import { homedir } from 'node:os'
import {
  dirname,
  isAbsolute,
  join,
  parse,
  relative,
  resolve,
  delimiter,
  sep,
} from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { finished } from 'node:stream/promises'
import {
  assertFrameworkArtifacts,
  assertFrameworkRetirement,
  assertPackedCanvas,
  frameworkConsumerCells,
  frameworkPackageDirectories,
  pinPackedManifest,
  prepareFrameworkConsumer,
} from '../parity/package-consumers.mjs'
import { createRetirementFixtureFiles } from '../parity/native-retirement-fixtures.mjs'
import {
  originalStarterCells,
  prepareOriginalStarter,
  assertOriginalStarter,
} from '../parity/original-starters.mjs'
import { starterSourceReferenceFiles } from '../parity/starter-handoff.mjs'

const checkout = fileURLToPath(new URL('../../', import.meta.url))
const owner = 'shadergradient-a0q.26/package-consumers/schema-2-bun'
const budgetBytes = 4 * 1024 ** 3
const marker = '.shadergradient-native-consumers-owner.json'
const excluded = new Set([
  'node_modules',
  'dist',
  'dist-webgpu',
  'build',
  '.svelte-kit',
  '.turbo',
  '.git',
  '.sprint-lifecycle-support',
  ...Object.keys(starterSourceReferenceFiles),
])
const cells = [
  { id: 'plain-current', kind: 'plain', svelteVersion: '5.57.3', port: 3112 },
  { id: 'kit-current', kind: 'kit', svelteVersion: '5.57.3', port: 3113 },
  { id: 'plain-lower', kind: 'plain', svelteVersion: '5.40.0', port: 3115 },
  { id: 'kit-lower', kind: 'kit', svelteVersion: '5.57.1', port: 3116 },
]
const pins = {
  '@threlte/core': '8.6.1',
  three: '0.186.1',
  '@types/three': '0.186.0',
  typescript: '6.0.3',
  'svelte-check': '4.7.7',
  vite: '8.2.1',
  '@sveltejs/vite-plugin-svelte': '7.3.0',
}
// SDK's native lower compiler remains 5.40; Kit 3.1's own peer floor is 5.57.1.
const consumerPins = (cell) =>
  cell.id === 'plain-lower'
    ? { ...pins, vite: '7.1.4', '@sveltejs/vite-plugin-svelte': '6.2.1' }
    : cell.kind === 'kit'
      ? { ...pins, '@sveltejs/kit': '3.1.0', '@sveltejs/adapter-node': '6.0.0' }
      : pins
const forbidden =
  /(?:^|[/\\])(?:react(?:-dom)?|react-reconciler|@react-three)(?:[/\\]|$)|@shadergradient\/(?:react|vue)|shadergradient\/src|packages\/shadergradient\/src/
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const rawFilesystem = {
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  statfs,
  writeFile,
}
const json = async (path, cancellation) =>
  JSON.parse(await (cancellation?.fs ?? rawFilesystem).readFile(path, 'utf8'))
const putJSON = (path, value, cancellation, options) =>
  (cancellation?.fs ?? rawFilesystem).writeFile(
    path,
    JSON.stringify(value, null, 2) + '\n',
    options
  )
function interruption(signal) {
  const error = new Error(
    `Native consumer qualification interrupted by ${signal}`
  )
  error.signal = signal
  error.exitCode = signal === 'SIGINT' ? 130 : 143
  return error
}
// Diagnostic formatting must not replace an arbitrary original thrown value.
function failureDiagnostic(reason) {
  let message, stack
  try {
    const value = reason?.message
    if (typeof value === 'string') message = value
  } catch {}
  try {
    const value = reason?.stack
    if (typeof value === 'string') stack = value
  } catch {}
  if (message === undefined) {
    try {
      message = String(reason)
    } catch {
      message = 'Thrown value could not be formatted'
    }
  }
  return { message, stack }
}
// Operation-local release evidence is independent of the thrown failure value.
// Register before acquisition; only actual completion/events release a row.
function preparationLedger() {
  const resources = []
  const cleanupErrors = []
  const retainedArtifacts = new Map()
  let reported = false
  return {
    cleanupErrors,
    retainedArtifacts,
    register(type, label) {
      assert.ok(
        resources.length < 1024,
        'Preparation release ledger capacity exceeded'
      )
      const resource = {
        id: resources.length + 1,
        type,
        label,
        status: 'unverified',
        acquired: false,
      }
      resources.push(resource)
      return resource
    },
    async report(onCleanup, cleanupFailure) {
      assert.equal(reported, false, 'Preparation cleanup was already reported')
      reported = true
      const ledger = {
        schemaVersion: 1,
        status: cleanupErrors.length
          ? 'failed'
          : resources.every((resource) => resource.status === 'released')
            ? 'released'
            : 'unverified',
        resources,
        cleanupErrors,
        retainedArtifacts: [...retainedArtifacts.values()],
      }
      if (onCleanup !== undefined) {
        try {
          await onCleanup(ledger)
        } catch (error) {
          ledger.status = 'failed'
          cleanupFailure(error)
        }
      }
    },
  }
}
function preparationCancellation(signal) {
  const ledger = preparationLedger()
  const abort = new AbortController()
  let failed = false
  let failure
  const cleanupErrors = []
  const fail = (error) => {
    if (!failed) {
      failed = true
      failure = error
    }
    return failure
  }
  const cleanupFailure = (error) => {
    ledger.cleanupErrors.push(error)
    fail(error)
    const diagnostic = failureDiagnostic(error)
    cleanupErrors.push(diagnostic.stack ?? diagnostic.message)
  }
  const onAbort = () => {
    fail(signal.reason)
    abort.abort(signal.reason)
  }
  const onSIGINT = () => {
    const error = interruption('SIGINT')
    fail(error)
    abort.abort(error)
  }
  const onSIGTERM = () => {
    const error = interruption('SIGTERM')
    fail(error)
    abort.abort(error)
  }
  const listeners = ledger.register('listeners', 'preparation cancellation')
  signal?.addEventListener('abort', onAbort, { once: true })
  process.on('SIGINT', onSIGINT)
  process.on('SIGTERM', onSIGTERM)
  listeners.acquired = true
  const filesystem = ledger.register(
    'filesystem',
    'awaited filesystem operations'
  )
  filesystem.started = 0
  filesystem.settled = 0
  filesystem.pending = 0
  filesystem.status = 'released'
  const trackFilesystem = async (operation) => {
    filesystem.acquired = true
    filesystem.started += 1
    filesystem.pending += 1
    filesystem.status = 'unverified'
    try {
      return await operation()
    } finally {
      filesystem.settled += 1
      filesystem.pending -= 1
      if (filesystem.pending === 0) filesystem.status = 'released'
    }
  }
  const rollback = ledger.register('rollback', 'awaited rollback operations')
  rollback.started = 0
  rollback.settled = 0
  rollback.pending = 0
  rollback.status = 'released'
  const check = () => {
    if (signal?.aborted) onAbort()
    if (failed) throw failure
  }
  const cancellation = {
    signal: abort.signal,
    ledger,
    trackFilesystem,
    fail,
    check,
    cleanupErrors,
    cleanupFailure,
    async cleanup(release) {
      rollback.acquired = true
      rollback.started += 1
      rollback.pending += 1
      if (rollback.status !== 'failed') rollback.status = 'unverified'
      try {
        await trackFilesystem(release)
      } catch (error) {
        rollback.status = 'failed'
        cleanupFailure(error)
      } finally {
        rollback.settled += 1
        rollback.pending -= 1
        if (rollback.pending === 0 && rollback.status !== 'failed')
          rollback.status = 'released'
      }
    },
    async step(acquire) {
      check()
      let result
      try {
        result = await acquire()
      } catch (error) {
        throw fail(error)
      }
      check()
      return result
    },
    dispose() {
      signal?.removeEventListener('abort', onAbort)
      process.removeListener('SIGINT', onSIGINT)
      process.removeListener('SIGTERM', onSIGTERM)
      listeners.status = 'released'
    },
  }
  cancellation.fs = Object.fromEntries(
    Object.entries(rawFilesystem).map(([name, operation]) => [
      name,
      (...args) =>
        cancellation.step(() => trackFilesystem(() => operation(...args))),
    ])
  )
  return cancellation
}
function inside(root, path) {
  const part = relative(root, path)
  return (
    part === '' ||
    (!part.startsWith('..' + '/') && part !== '..' && !isAbsolute(part))
  )
}
function absolute(path, name) {
  assert.ok(isAbsolute(path), `${name} must be absolute`)
  return resolve(path)
}

// An exclusive open protects the leaf, not its ancestors. An absent suffix
// is allowed only while claiming a fresh output path.
async function assertPlainDestination(path, leaf, allowMissing, cancellation) {
  let current = parse(path).root
  const parts = path.slice(current.length).split(sep).filter(Boolean)
  for (const [index, part] of parts.entries()) {
    current = join(current, part)
    cancellation?.check()
    const probe = async () => {
      try {
        return await lstat(current)
      } catch (error) {
        if (allowMissing && error.code === 'ENOENT') return undefined
        throw error
      }
    }
    const info = await (cancellation
      ? cancellation.trackFilesystem(probe)
      : probe())
    cancellation?.check()
    if (!info) return
    assert.ok(!info.isSymbolicLink(), `Symlink ownership boundary: ${current}`)
    if (index + 1 < parts.length || leaf === 'directory')
      assert.ok(info.isDirectory(), `Expected a directory: ${current}`)
    else if (leaf === 'file')
      assert.ok(info.isFile(), `Expected a plain file: ${current}`)
    else
      assert.fail(
        'Refusing to overwrite an existing manifest; use --reuse-manifest or a fresh owned destination'
      )
  }
  assert.ok(
    parts.length || leaf === 'directory',
    `Invalid destination: ${path}`
  )
}
async function exists(path, cancellation) {
  cancellation?.check()
  try {
    await access(path)
    cancellation?.check()
    return true
  } catch (error) {
    cancellation?.check()
    if (error.code === 'ENOENT') return false
    throw cancellation ? cancellation.fail(error) : error
  }
}
async function inventory(root, filter = () => true, cancellation) {
  const { readdir, readFile } = cancellation?.fs ?? rawFilesystem
  const result = []
  async function visit(directory) {
    for (const item of (await readdir(directory, { withFileTypes: true })).sort(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      const path = join(directory, item.name)
      const rel = relative(root, path)
      if (!filter(rel, item)) continue
      assert.ok(
        !item.isSymbolicLink(),
        `Unexpected symlink in hashed/copy input: ${path}`
      )
      if (item.isDirectory()) await visit(path)
      else if (item.isFile())
        result.push({ path: rel, sha256: sha(await readFile(path)) })
    }
  }
  await visit(root)
  return result
}
async function dependencyLinks(root, cancellation, nativeOnly = true) {
  const { readdir, realpath } = cancellation?.fs ?? rawFilesystem
  const links = []
  async function visit(directory) {
    for (const item of (await readdir(directory, { withFileTypes: true })).sort(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      const path = join(directory, item.name)
      if (item.isSymbolicLink()) {
        const target = await realpath(path)
        assert.ok(
          inside(dirname(root), target),
          `Installed dependency link escapes consumer: ${path} -> ${target}`
        )
        assert.ok(
          !nativeOnly || (!forbidden.test(path) && !forbidden.test(target)),
          `Forbidden installed dependency link: ${path}`
        )
        links.push({ path: relative(root, path), target })
      } else if (item.isDirectory()) await visit(path)
    }
  }
  await visit(root)
  return links
}
const sourceFilter = (path) =>
  !path
    .split('/')
    .some(
      (name) =>
        excluded.has(name) ||
        name.startsWith('.shadergradient-') ||
        name.startsWith('.sprint-')
    ) && !/\.tgz$/.test(path)
// Final owned inputs include the genuine installed Bun lock, unlike source copies.
const consumerInputFilter = (path) =>
  !path
    .split('/')
    .some((name) =>
      ['node_modules', 'dist', 'dist-server', 'build', '.svelte-kit'].includes(
        name
      )
    )
async function assertFiles(root, files, cancellation) {
  const { readFile } = cancellation?.fs ?? rawFilesystem
  for (const item of files) {
    assert.ok(
      inside(root, resolve(root, item.path)),
      `Manifest path escapes root: ${item.path}`
    )
    assert.equal(
      sha(await readFile(join(root, item.path))),
      item.sha256,
      `Stale/missing file: ${join(root, item.path)}`
    )
  }
}

// Paths are relative to the independently installed consumer root, not src/.
// The complete generator inventory is mandatory; old preparations cannot opt out.
function nativeRetirementMetadata(files) {
  return {
    schemaVersion: 1,
    framework: 'svelte',
    entries: Object.keys(files)
      .filter((path) => path.endsWith('.html'))
      .sort(),
    files: Object.entries(files)
      .map(([path, source]) => ({
        path,
        sha256: sha(source),
        bytes: Buffer.byteLength(source),
      }))
      .sort((a, b) => a.path.localeCompare(b.path)),
  }
}

async function assertNativeRetirement(cell, cancellation) {
  const expected = nativeRetirementMetadata(
    createRetirementFixtureFiles('svelte')
  )
  assert.deepEqual(
    cell.retirement,
    expected,
    `${cell.id}: missing/stale complete native retirement fixture metadata`
  )
  assert.equal(cell.artifacts.inputs.root, cell.root)
  assert.equal(cell.artifacts.production.root, join(cell.root, 'dist'))
  for (const file of expected.files) {
    const bytes = await cancellation.fs.readFile(join(cell.root, file.path))
    assert.equal(
      sha(bytes),
      file.sha256,
      `${cell.id}: stale retirement source ${file.path}`
    )
    assert.equal(
      bytes.length,
      file.bytes,
      `${cell.id}: changed retirement source size ${file.path}`
    )
    assert.deepEqual(
      cell.artifacts.inputs.files.filter((item) => item.path === file.path),
      [{ path: file.path, sha256: file.sha256 }],
      `${cell.id}: retirement source missing from real input inventory`
    )
  }
  for (const entry of expected.entries) {
    const files = cell.artifacts.production.files.filter(
      (file) => file.path === entry
    )
    assert.equal(
      files.length,
      1,
      `${cell.id}: missing built retirement HTML ${entry}`
    )
    assert.match(files[0].sha256, /^[a-f0-9]{64}$/)
  }
}
// This is preparation identity, not final integrated qualification identity.
// Runtime-only verifier fixes must reuse unchanged real artifacts rather than
// duplicate builds/installs. F31 must separately fingerprint the integrated
// verifier and browser specifications along with this prepared candidate.
async function inputIdentity(cancellation) {
  const { readFile, lstat, realpath } = cancellation?.fs ?? rawFilesystem
  const manifestBytes = await readFile(join(checkout, 'package.json'))
  const manifest = JSON.parse(manifestBytes.toString('utf8'))
  assert.ok(
    manifest && typeof manifest === 'object' && !Array.isArray(manifest),
    'Root package manifest must be an object'
  )
  const patches =
    manifest.patchedDependencies === undefined
      ? {}
      : manifest.patchedDependencies
  assert.ok(
    patches && typeof patches === 'object' && !Array.isArray(patches),
    'Root patchedDependencies must be an object'
  )
  const inputs = new Map()
  const directories = [
    'packages/shadergradient-core',
    'packages/shadergradient-three',
    'packages/shadergradient-svelte',
    'packages/shadergradient',
    'packages/shadergradient-vue',
    'apps/examples/example-vite-react',
    'apps/examples/example-vite-vue',
    'apps/examples/example-vite-svelte',
    'apps/examples/example-sveltekit',
    'apps/example-svelte-dev',
    'apps/example-sveltekit-dev',
    'packages/ui/assets/hdr',
    'tests/svelte/types',
  ]
  for (const directory of directories) {
    for (const item of await inventory(
      join(checkout, directory),
      sourceFilter,
      cancellation
    ))
      inputs.set(directory + '/' + item.path, {
        path: directory + '/' + item.path,
        sha256: item.sha256,
      })
  }
  for (const path of [
    'package.json',
    'bun.lock',
    'bunfig.toml',
    'packages/build-provenance.mjs',
    'apps/demo-studio.css',
    'apps/demo-query.ts',
    'tests/svelte/package-consumers.mjs',
    'tests/svelte/installed-peers.mjs',
    'tests/parity/package-consumers.mjs',
    'tests/parity/canvas-smoke.mjs',
    'tests/parity/native-retirement-fixtures.mjs',
    'tests/parity/starter-handoff.mjs',
    'tests/parity/original-starters.mjs',
    'tests/parity/legacy-smoke.mjs',
    'tests/parity/legacy-source-smoke.mjs',
    'docs/RENDERING-CONTRACT.md',
  ]) {
    inputs.set(path, {
      path,
      sha256: sha(
        path === 'package.json'
          ? manifestBytes
          : await readFile(join(checkout, path))
      ),
    })
  }
  // Only declared patches affect installation; the manifest above binds each
  // package association. Hash shared files once, without following input links.
  const root = await realpath(checkout)
  const patchPaths = new Set()
  for (const patch of Object.values(patches)) {
    assert.ok(
      typeof patch === 'string' &&
        patch.length > 0 &&
        !isAbsolute(patch) &&
        !/[\\\0]/.test(patch) &&
        !patch.split('/').includes('..'),
      'Root patchedDependencies paths must be checkout-relative without traversal'
    )
    const file = resolve(root, patch)
    assert.ok(inside(root, file), `Declared patch escapes checkout: ${patch}`)
    patchPaths.add(relative(root, file))
  }
  for (const path of [...patchPaths].sort()) {
    const file = join(root, path)
    assert.ok(
      (await lstat(file)).isFile(),
      `Declared patch must be a plain file: ${path}`
    )
    assert.equal(
      await realpath(file),
      file,
      `Unexpected symlink in declared patch input: ${path}`
    )
    if (!inputs.has(path))
      inputs.set(path, { path, sha256: sha(await readFile(file)) })
  }
  const files = [...inputs.values()].sort((a, b) =>
    a.path.localeCompare(b.path)
  )
  return { fingerprint: sha(JSON.stringify(files)), inputs: files }
}

// Runtime-only verifier edits do not rebuild immutable prepared packages. Every
// final runtime report must instead carry this CURRENT complete verifier identity
// and compare it again after execution; old browser results are never reused.
export async function fingerprintPackedConsumerVerification(
  prepared,
  options = {}
) {
  const cancellation = preparationCancellation(options.signal)
  try {
    const candidate = await inputIdentity(cancellation)
    assert.deepEqual(
      candidate,
      prepared.candidate,
      'Packed candidate changed before runtime qualification'
    )
    const inputs = new Map(candidate.inputs.map((item) => [item.path, item]))
    for (const directory of ['tests/browser', 'tests/parity'])
      for (const item of await inventory(
        join(checkout, directory),
        sourceFilter,
        cancellation
      )) {
        const path = directory + '/' + item.path
        inputs.set(path, { path, sha256: item.sha256 })
      }
    inputs.set('playwright.config.ts', {
      path: 'playwright.config.ts',
      sha256: sha(
        await cancellation.fs.readFile(join(checkout, 'playwright.config.ts'))
      ),
    })
    const files = [...inputs.values()].sort((a, b) =>
      a.path.localeCompare(b.path)
    )
    return { fingerprint: sha(JSON.stringify(files)), inputs: files }
  } catch (error) {
    throw cancellation.fail(error)
  } finally {
    cancellation.dispose()
  }
}
async function executable(name, cancellation) {
  const { realpath } = cancellation?.fs ?? rawFilesystem
  for (const directory of (process.env.PATH ?? '').split(delimiter)) {
    const candidate = resolve(directory, name)
    if (await exists(candidate, cancellation)) return realpath(candidate)
  }
  throw new Error(
    `Required executable ${name} is unavailable; Linux bubblewrap checkout denial is mandatory, not a copy-only fallback`
  )
}
async function tools(cancellation, root) {
  const { realpath, readFile } = cancellation?.fs ?? rawFilesystem
  assert.equal(
    process.platform,
    'linux',
    'Independent qualification requires Linux bubblewrap'
  )
  assert.ok(
    !process.versions.bun,
    'Qualification controller must run on actual Node.js'
  )
  const bwrap = await executable('bwrap', cancellation)
  const bunPath = await executable('bun', cancellation)
  assert.ok(
    !inside(checkout, bunPath),
    'Bun must be installed outside the checkout hidden from consumers'
  )
  const node = await realpath(process.execPath)
  const version = await run(
    { root, serial: 0, cancellation },
    `bun-version-${randomUUID()}`,
    bunPath,
    ['--version'],
    { cwd: root }
  )
  const bunVersion = version.output.trim()
  assert.equal(bunVersion, '1.4.4', 'Qualification requires actual Bun 1.4.4')
  return {
    bwrap,
    bwrapSha256: sha(await readFile(bwrap)),
    bunPath,
    bunVersion,
    bunSha256: sha(await readFile(bunPath)),
    node,
    nodeVersion: process.version,
    nodeSha256: sha(await readFile(node)),
  }
}
export async function measurePreparationUsage(root, cancellation) {
  const { readdir, lstat } = cancellation?.fs ?? rawFilesystem
  const initial = await lstat(root)
  assert.ok(
    initial.isDirectory(),
    `Owned preparation root is not a directory: ${root}`
  )
  let bytes = 0
  // Bound outstanding stats, not directory discovery: builds may retire a
  // discovered directory before we open it. Drain every started operation
  // before reporting an error or descending, including cancellation failures.
  const pending = []
  async function drain() {
    const settled = await Promise.allSettled(pending)
    pending.length = 0
    for (const result of settled)
      if (result.status === 'rejected') throw result.reason
  }
  async function measureFile(path) {
    try {
      const stat = await lstat(path)
      bytes += stat.size
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    assert.ok(
      bytes <= budgetBytes,
      `Owned preparation exceeds ${budgetBytes} bytes: ${root}`
    )
  }
  async function visit(directory) {
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch (error) {
      if (directory !== root && error.code === 'ENOENT') return
      throw error
    }
    for (const item of entries) {
      const path = join(directory, item.name)
      if (item.isDirectory()) {
        await drain()
        await visit(path)
      } else if (item.isFile()) {
        pending.push(measureFile(path))
        if (pending.length === 32) await drain()
      }
    }
    await drain()
  }
  await visit(root)
  const final = await lstat(root)
  assert.ok(
    final.isDirectory() &&
      final.dev === initial.dev &&
      final.ino === initial.ino,
    `Owned preparation root identity changed during budget scan: ${root}`
  )
  return bytes
}
async function context(root, toolchain, cancellation) {
  const bunCache = resolve(
    process.env.BUN_INSTALL_CACHE_DIR ?? join(homedir(), '.bun/install/cache')
  )
  assert.ok(
    !inside(checkout, bunCache),
    'Bun cache must remain outside hidden checkout'
  )
  const caches = [join(homedir(), '.cache'), bunCache]
  await cancellation.step(() => mkdir(join(root, 'tmp'), { recursive: true }))
  for (const path of caches)
    await cancellation.step(() => mkdir(path, { recursive: true }))
  const prefix = [
    '--die-with-parent',
    '--new-session',
    '--ro-bind',
    '/',
    '/',
    '--dev-bind',
    '/dev',
    '/dev',
    '--proc',
    '/proc',
    '--bind',
    root,
    root,
  ]
  for (const path of caches) prefix.push('--bind', path, path)
  prefix.push('--tmpfs', checkout)
  cancellation.check()
  return {
    root,
    toolchain,
    prefix,
    serial: 0,
    caches,
    bunCache,
    cancellation,
    installedPeerChecks: [],
  }
}
function sandbox(ctx, cwd, command, args) {
  assert.ok(
    inside(ctx.root, cwd),
    `Sandbox working directory must be owned: ${cwd}`
  )
  return {
    command: ctx.toolchain.bwrap,
    args: [...ctx.prefix, '--chdir', cwd, '--', command, ...args],
    cwd,
  }
}
function commandEnvironment(ctx, cwd, env, isolated) {
  const childEnv = {
    ...process.env,
    NODE_OPTIONS: '',
    NODE_PATH: '',
    TMPDIR: join(ctx.root, 'tmp'),
    PWD: cwd,
    ...env,
  }
  if (isolated) {
    for (const key of Object.keys(childEnv)) {
      if (
        /^npm_(?:package_|lifecycle_|config_(?:workspace|prefix|local_prefix|userconfig|globalconfig|node_options))/i.test(
          key
        ) ||
        ['INIT_CWD', 'npm_execpath', 'npm_node_execpath'].includes(key) ||
        /^PNPM_/.test(key)
      )
        delete childEnv[key]
    }
  }
  return childEnv
}

// The caller retains process registration, cancellation and cleanup ownership.
export async function preparedBunLaunch(prepared, cwd, args, { signal } = {}) {
  signal?.throwIfAborted()
  const toolchain = prepared.evidence.controller
  const isolation = prepared.consumers[0]?.evidence.isolation
  assert.equal(toolchain.bunVersion, '1.4.4')
  assert.equal(isolation?.kind, 'bubblewrap-checkout-hidden')
  assert.ok(
    isolation.bunCache,
    'Prepared consumer is missing its recorded Bun cache'
  )
  assert.ok(
    !inside(checkout, isolation.bunCache),
    'Bun cache must remain outside hidden checkout'
  )
  for (const [path, expected] of [
    [toolchain.bunPath, toolchain.bunSha256],
    [toolchain.bwrap, toolchain.bwrapSha256],
  ]) {
    assert.equal(
      sha(await rawFilesystem.readFile(path)),
      expected,
      'Prepared Bun/bubblewrap binary changed'
    )
    signal?.throwIfAborted()
  }
  const ctx = {
    root: prepared.artifactRoot,
    toolchain,
    prefix: isolation.prefix,
  }
  return {
    ...sandbox(ctx, cwd, toolchain.bunPath, args),
    env: commandEnvironment(
      ctx,
      cwd,
      { BUN_INSTALL_CACHE_DIR: isolation.bunCache },
      true
    ),
    inheritEnv: false,
  }
}
function nativeStarterPreview(ctx, cell, viteRoot) {
  const port = cell.port + 80
  const baseURL = `http://127.0.0.1:${port}`
  const entry =
    cell.kind === 'plain'
      ? join(viteRoot, 'bin/vite.js')
      : join(cell.root, '.qualification/starter-build/index.js')
  const args =
    cell.kind === 'plain'
      ? [
          entry,
          'preview',
          '--outDir',
          '.qualification/starter-build',
          '--host',
          '127.0.0.1',
          '--port',
          String(port),
          '--strictPort',
        ]
      : [entry]
  return {
    baseURL,
    port,
    launch: {
      ...sandbox(ctx, cell.root, ctx.toolchain.node, args),
      env: {
        HOST: '127.0.0.1',
        PORT: String(port),
        ORIGIN: baseURL,
        NODE_ENV: 'production',
        NODE_PATH: '',
        TMPDIR: join(ctx.root, 'tmp'),
        VITE_GRADIENT_FIXTURE: '1',
      },
    },
  }
}
async function run(
  ctx,
  label,
  command,
  args,
  { cwd = checkout, isolated = false, env = {}, expectedFailure = false } = {}
) {
  const cancellation = ctx.cancellation
  cancellation.check()
  const number = ++ctx.serial
  const log = join(
    ctx.root,
    'logs',
    `${String(number).padStart(3, '0')}-${label.replace(
      /[^a-zA-Z0-9_-]/g,
      '-'
    )}.log`
  )
  const invocation = isolated
    ? sandbox(ctx, cwd, command, args)
    : { command, args, cwd }
  if (isolated) {
    // The exact owned child gets its own session below. A second bwrap setsid
    // would let its descendants escape the group we must drain on cancellation.
    invocation.args.splice(invocation.args.indexOf('--new-session'), 1)
  }
  const childEnv = commandEnvironment(ctx, cwd, env, isolated)
  const release = cancellation.ledger.register('command', label)
  Object.assign(release, {
    log: { path: log, acquired: false, opened: false, closed: false },
    process: { acquired: false, spawned: false, exited: false, closed: false },
    group: { status: 'not-acquired' },
    stdio: { acquired: false, stdoutClosed: false, stderrClosed: false },
    deadline: { acquired: false, cleared: false },
    monitor: { acquired: false, cleared: false, pending: false, settled: 0 },
    waitTimers: { started: 0, cleared: 0, pending: 0 },
    listenersRemoved: false,
  })
  let logClose
  let child, stream, logClosed, timer, monitor, monitoring, stopping
  let output = '',
    bytes = 0,
    code,
    signal,
    exited = false,
    closed = false
  let finish, finishStopping
  const completion = new Promise((accept) => {
    finish = accept
  })
  const stopped = new Promise((accept) => {
    finishStopping = accept
  })
  const observeGroup = () => {
    if (!child?.pid) return 'not-acquired'
    if (release.group.status === 'gone') return 'gone'
    release.group.checkedAt = new Date().toISOString()
    try {
      process.kill(-child.pid, 0)
      release.group.status = 'present'
    } catch (error) {
      release.group.status = error.code === 'ESRCH' ? 'gone' : 'unverified'
      if (error.code !== 'ESRCH') release.group.observationError = error
    }
    return release.group.status
  }
  const settleGroup = async () => {
    const deadline = Date.now() + 4000
    while (observeGroup() === 'present' && Date.now() < deadline) {
      let timer
      try {
        await new Promise((accept) => {
          timer = setTimeout(accept, 100)
          release.waitTimers.started += 1
          release.waitTimers.pending += 1
        })
      } finally {
        clearTimeout(timer)
        if (timer) {
          release.waitTimers.cleared += 1
          release.waitTimers.pending -= 1
        }
      }
    }
    if (release.group.status === 'present') {
      release.group.observedPresentAfterDeadline = true
      release.group.status = 'unverified'
    }
    if (!['gone', 'not-acquired'].includes(release.group.status))
      cancellation.cleanupFailure(
        new Error(
          `${label}: owned group ${child.pid} release is ${release.group.status}`
        )
      )
  }
  const send = (sentSignal) => {
    if (!child?.pid || observeGroup() === 'gone') return
    try {
      process.kill(-child.pid, sentSignal)
      release.group.lastSignal = sentSignal
    } catch (error) {
      if (error.code !== 'ESRCH') cancellation.cleanupFailure(error)
      else if (
        !exited &&
        child.exitCode === null &&
        child.signalCode === null
      ) {
        try {
          child.kill(sentSignal)
        } catch (fallbackError) {
          cancellation.cleanupFailure(fallbackError)
        }
      }
    }
  }
  const drain = async () => {
    let deadline
    try {
      return await Promise.race([
        completion.then(() => true),
        new Promise((accept) => {
          deadline = setTimeout(() => accept(false), 4000)
          release.waitTimers.started += 1
          release.waitTimers.pending += 1
        }),
      ])
    } finally {
      clearTimeout(deadline)
      if (deadline) {
        release.waitTimers.cleared += 1
        release.waitTimers.pending -= 1
      }
    }
  }
  const stop = (force = false) => {
    if (!child) return Promise.resolve()
    if (!stopping) {
      stopping = (async () => {
        try {
          // Signal the owned group even after its leader exits: descendants may
          // retain pipes, or survive without them. Never search shared PIDs.
          send(force ? 'SIGKILL' : 'SIGTERM')
          await drain()
          send('SIGKILL')
          if (!(await drain()))
            cancellation.cleanupFailure(
              new Error(
                `${label}: owned process group ${
                  child.pid ?? 'unavailable'
                }/stdio did not close after SIGKILL`
              )
            )
          await settleGroup()
        } finally {
          if (!closed) {
            child.stdout?.destroy()
            child.stderr?.destroy()
            child.unref()
          }
          finishStopping()
        }
      })()
    } else if (force) send('SIGKILL')
    return stopping
  }
  const fail = (error, force = false) => {
    cancellation.fail(error)
    void stop(force)
  }
  const onAbort = () => fail(cancellation.signal.reason)
  const onSpawn = () => {
    release.process.spawned = true
    if (stopping || cancellation.signal.aborted) send('SIGTERM')
  }
  const onError = (error) => fail(error)
  const onExit = (exitCode, exitSignal) => {
    code = exitCode
    signal = exitSignal
    exited = true
    release.process.exited = true
    release.process.exitCode = exitCode
    release.process.exitSignal = exitSignal
    try {
      assert.equal(
        signal,
        null,
        `${label} terminated (${signal}); evidence ${log}`
      )
      if (expectedFailure)
        assert.notEqual(code, 0, `${label} unexpectedly succeeded; ${log}`)
      else assert.equal(code, 0, `${label} failed (${code}); ${log}\n${output}`)
    } catch (error) {
      fail(error)
    }
  }
  const onClose = (exitCode, exitSignal) => {
    code = exitCode
    signal = exitSignal
    closed = true
    release.process.closed = true
    release.process.closeCode = exitCode
    release.process.closeSignal = exitSignal
    finish()
  }
  const consume = (chunk) => {
    bytes += chunk.length
    if (bytes <= 16 * 1024 ** 2 && !stream.destroyed && !stream.writableEnded)
      stream.write(chunk)
    output = (output + chunk.toString()).slice(-256 * 1024)
    if (bytes > 16 * 1024 ** 2)
      fail(new Error(`${label} exceeded 16MiB output budget`), true)
  }
  cancellation.signal.addEventListener('abort', onAbort, { once: true })
  try {
    cancellation.check()
    stream = createWriteStream(log, { flags: 'wx' })
    release.acquired = true
    release.log.acquired = true
    logClose = new Promise((accept) => {
      stream.once('close', () => {
        release.log.closed = true
        accept()
      })
    })
    logClosed = finished(stream, { cleanup: true }).catch((error) =>
      fail(error)
    )
    // Opening the log is asynchronous; cancellation here must not spawn a child.
    await once(stream, 'open')
    release.log.opened = true
    cancellation.check()
    child = spawn(invocation.command, invocation.args, {
      cwd: invocation.cwd,
      env: childEnv,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    release.process.acquired = true
    release.pid = child.pid ?? null
    release.pgid = child.pid ?? null
    if (child.pid) release.group.status = 'unverified'
    release.stdio.acquired = true
    child.stdout.once('close', () => {
      release.stdio.stdoutClosed = true
    })
    child.stderr.once('close', () => {
      release.stdio.stderrClosed = true
    })
    child.once('spawn', onSpawn)
    child.once('error', onError)
    child.once('exit', onExit)
    child.once('close', onClose)
    child.stdout.on('data', consume)
    child.stderr.on('data', consume)
    // An abort during acquisition still owns and must stop the returned child.
    cancellation.check()
    timer = setTimeout(
      () =>
        fail(new Error(`${label} exceeded 20 minute command deadline`), true),
      20 * 60 * 1000
    )
    release.deadline.acquired = true
    monitor = setInterval(() => {
      if (monitoring) return
      release.monitor.pending = true
      monitoring = measurePreparationUsage(ctx.root, cancellation)
        .catch((error) => fail(error, true))
        .finally(() => {
          release.monitor.pending = false
          release.monitor.settled += 1
          monitoring = undefined
        })
    }, 15000)
    release.monitor.acquired = true
    await Promise.race([completion, stopped])
    cancellation.check()
  } catch (error) {
    cancellation.fail(error)
  } finally {
    clearTimeout(timer)
    clearInterval(monitor)
    if (timer) release.deadline.cleared = true
    if (monitor) release.monitor.cleared = true
    await stop()
    await monitoring
    cancellation.signal.removeEventListener('abort', onAbort)
    child?.removeListener('spawn', onSpawn)
    child?.removeListener('error', onError)
    child?.removeListener('exit', onExit)
    child?.removeListener('close', onClose)
    child?.stdout?.removeListener('data', consume)
    child?.stderr?.removeListener('data', consume)
    if (stream && !stream.destroyed) stream.end()
    await logClosed
    await logClose
    release.listenersRemoved = true
    const logReleased = !release.log.acquired || release.log.closed
    const processReleased =
      !release.process.acquired ||
      (release.process.closed &&
        release.stdio.stdoutClosed &&
        release.stdio.stderrClosed &&
        ['gone', 'not-acquired'].includes(release.group.status))
    const timersReleased =
      (!release.deadline.acquired || release.deadline.cleared) &&
      (!release.monitor.acquired || release.monitor.cleared) &&
      !release.monitor.pending &&
      release.waitTimers.pending === 0
    if (logReleased && processReleased && timersReleased)
      release.status = 'released'
  }
  cancellation.check()
  await cancellation.step(() => measurePreparationUsage(ctx.root, cancellation))
  return {
    command: invocation.command,
    args: invocation.args,
    cwd,
    exitCode: code,
    log,
    output,
  }
}
async function bun(ctx, label, args, options = {}) {
  if (args[0] === 'install') {
    const linker = args.indexOf('--linker')
    assert.equal(
      args[linker + 1],
      'isolated',
      `${label}: Bun install requires the isolated linker`
    )
    assert.ok(
      !args.includes('--no-save'),
      `${label}: consumer installation must own its Bun lockfile`
    )
  }
  const result = await run(ctx, label, ctx.toolchain.bunPath, args, {
    ...options,
    env: { ...options.env, BUN_INSTALL_CACHE_DIR: ctx.bunCache },
  })
  if (args[0] !== 'install' || result.exitCode !== 0) return result
  const root = options.cwd ?? checkout
  const lockfile = join(root, 'bun.lock')
  const bytes = await ctx.cancellation.fs.readFile(lockfile)
  assert.ok(bytes.length, `${label}: Bun did not produce a real lockfile`)
  if (args.includes('--lockfile-only')) return result
  assert.ok(
    options.isolated && inside(ctx.root, root),
    `${label}: installed-peer acceptance requires an owned checkout-hidden consumer`
  )
  const directory = join(root, '.qualification')
  await ctx.cancellation.fs.mkdir(directory, { recursive: true })
  const checker = join(directory, 'installed-peers.mjs')
  await ctx.cancellation.fs.writeFile(
    checker,
    await ctx.cancellation.fs.readFile(
      join(checkout, 'tests/svelte/installed-peers.mjs')
    )
  )
  const report = join(
    directory,
    `${label.replace(/[^a-zA-Z0-9_-]/g, '-')}-installed-peers.json`
  )
  const checked = await run(
    ctx,
    `${label}-installed-peers`,
    ctx.toolchain.bunPath,
    [checker, root, report, ctx.toolchain.nodeVersion],
    { cwd: root, isolated: true }
  )
  const evidence = await json(report, ctx.cancellation)
  assert.equal(
    evidence.passed,
    true,
    `${label}: installed peer graph was rejected`
  )
  assert.equal(evidence.bunVersion, ctx.toolchain.bunVersion)
  assert.equal(evidence.lockfile.sha256, sha(bytes))
  assert.equal(evidence.nodeVersion, ctx.toolchain.nodeVersion)
  const installedPeers = { report, log: checked.log, evidence }
  ctx.installedPeerChecks.push(installedPeers)
  return { ...result, installedPeers }
}
const packageDirectories = {
  core: 'shadergradient-core',
  three: 'shadergradient-three',
  native: 'shadergradient-svelte',
  ...frameworkPackageDirectories,
}
async function pack(ctx, kind) {
  ctx.cancellation.check()
  const { cancellation } = ctx
  const { mkdir, readdir, readFile, writeFile } = cancellation.fs
  const directory = join(checkout, 'packages', packageDirectories[kind])
  const manifest = await json(join(directory, 'package.json'), cancellation)
  const graphRoot = join(ctx.root, 'build-graphs', kind)
  const built = await bun(ctx, `${kind}-build`, ['run', 'build'], {
    cwd: directory,
    env: {
      SHADERGRADIENT_BUILD_GRAPHS: kind === 'native' ? '' : graphRoot,
    },
  })
  const buildGraphs = []
  if (kind !== 'native') {
    const invocations =
      kind === 'react' || kind === 'vue'
        ? [`${kind}-legacy-esm`, `${kind}-modern-esm`]
        : [`${kind}-esm`]
    for (const invocation of invocations) {
      const descriptor = await json(
        join(graphRoot, invocation, 'descriptor.json'),
        cancellation
      )
      assert.equal(descriptor.workingDirectory, directory)
      assert.equal(
        descriptor.metafile,
        join(graphRoot, invocation, 'metafile.json')
      )
      const bytes = await readFile(descriptor.metafile)
      assert.equal(sha(bytes), descriptor.sha256)
      const graph = JSON.parse(bytes)
      assert.ok(
        Object.keys(graph.inputs ?? {}).length &&
          Object.keys(graph.outputs ?? {}).length,
        `${kind}/${invocation}: empty package-build source graph`
      )
      buildGraphs.push({ kind, ...descriptor })
    }
  }
  const destination = join(ctx.root, 'packages', kind)
  await mkdir(destination, { recursive: true })
  const packed = await bun(
    ctx,
    `${kind}-pack`,
    ['pm', 'pack', '--destination', destination],
    { cwd: directory }
  )
  const tarballs = (await readdir(destination)).filter((path) =>
    path.endsWith('.tgz')
  )
  assert.equal(
    tarballs.length,
    1,
    `${kind}: pack must produce exactly one actual tarball`
  )
  const tarball = join(destination, tarballs[0])
  const listing = await run(ctx, `${kind}-archive-list`, 'tar', [
    '-tzf',
    tarball,
  ])
  for (const path of listing.output.trim().split('\n'))
    assert.ok(
      path.startsWith('package/') && !path.split('/').includes('..'),
      `Unsafe tar member ${path}`
    )
  const unpacked = join(destination, 'unpacked')
  await mkdir(unpacked)
  await run(ctx, `${kind}-archive-extract`, 'tar', [
    '-xzf',
    tarball,
    '--no-same-owner',
    '--no-same-permissions',
    '-C',
    unpacked,
  ])
  const packageRoot = join(unpacked, 'package')
  const shipped = await json(join(packageRoot, 'package.json'), cancellation)
  assert.equal(shipped.name, manifest.name)
  assert.equal(shipped.version, manifest.version)
  const files = await inventory(packageRoot, undefined, cancellation)
  assert.ok(
    !files.some((item) => /(?:^|[/\\])metafile-[^/\\]+\.json$/.test(item.path)),
    `${kind}: package-build debug metadata leaked into public tarball`
  )
  assert.ok(
    files.some((item) => /\.d\.(?:ts|mts|cts)$/.test(item.path)),
    `${kind}: no generated declarations shipped`
  )
  assert.ok(
    files.some((item) => /\.(?:js|mjs|cjs)$/.test(item.path)),
    `${kind}: no JavaScript shipped`
  )
  if (kind === 'native')
    assert.ok(
      files.some((item) => item.path.endsWith('.svelte')),
      'No compiled-consumable Svelte components shipped'
    )
  for (const item of files.filter((file) =>
    /^(?:dist|dist-webgpu)\//.test(file.path)
  )) {
    assert.equal(
      sha(await readFile(join(directory, item.path))),
      item.sha256,
      `${kind}: packed dist differs from fresh public build: ${item.path}`
    )
  }
  for (const [name, version] of Object.entries(shipped.dependencies ?? {})) {
    assert.ok(
      !version.startsWith('workspace:'),
      `${kind} shipped an unresolved workspace dependency ${name}`
    )
    assert.ok(
      !forbidden.test(name),
      `${kind} shipped forbidden dependency ${name}`
    )
  }
  return {
    name: shipped.name,
    version: shipped.version,
    tarball,
    sha256: sha(await readFile(tarball)),
    files,
    unpacked: packageRoot,
    buildLog: built.log,
    packLog: packed.log,
    buildGraphs,
  }
}
export async function copySources(source, destination, cancellation) {
  const { cp } = cancellation?.fs ?? rawFilesystem
  await cp(source, destination, {
    recursive: true,
    dereference: false,
    filter: (path) => {
      cancellation?.check()
      return sourceFilter(relative(source, path))
    },
  })
  await inventory(destination, sourceFilter, cancellation)
}
async function installedPackage(root, name, cancellation) {
  const { realpath } = cancellation?.fs ?? rawFilesystem
  const directory = await realpath(join(root, 'node_modules', name))
  assert.ok(
    inside(root, directory),
    `${name} resolves outside independent consumer: ${directory}`
  )
  return directory
}
async function assertInstalledStructure(directory, files, cancellation) {
  const { readdir, lstat } = cancellation?.fs ?? rawFilesystem
  const expectedFiles = new Set(files.map((file) => file.path))
  const expectedDirectories = new Set()
  for (const file of files) {
    for (
      let parent = dirname(file.path);
      parent !== '.';
      parent = dirname(parent)
    )
      expectedDirectories.add(parent)
  }
  assert.ok(
    (await lstat(directory)).isDirectory(),
    `Installed SDK root is not a regular directory: ${directory}`
  )
  async function visit(parent) {
    for (const item of await readdir(parent, { withFileTypes: true })) {
      const path = join(parent, item.name)
      const rel = relative(directory, path)
      const info = await lstat(path)
      if (info.isDirectory()) {
        assert.ok(
          expectedDirectories.has(rel),
          `Unexpected installed SDK directory: ${path}`
        )
        await visit(path)
      } else {
        assert.ok(
          info.isFile(),
          `Installed SDK entry is not a regular file: ${path}`
        )
        assert.ok(
          expectedFiles.has(rel) || rel === '.bun-tag',
          `Unexpected installed SDK file: ${path}`
        )
      }
    }
  }
  await visit(directory)
}

export async function installedArtifactEvidence(
  root,
  kind,
  artifact,
  directory,
  cancellation
) {
  const { readFile } = cancellation?.fs ?? rawFilesystem
  assert.ok(
    inside(root, directory),
    `${artifact.name} resolves outside independent consumer: ${directory}`
  )
  await assertInstalledStructure(directory, artifact.files, cancellation)
  await assertFiles(directory, artifact.files, cancellation)
  const installedFiles = await inventory(directory, undefined, cancellation)
  const installerMetadata = []
  let files = installedFiles
  if (
    installedFiles.some((file) => file.path === '.bun-tag') &&
    !artifact.files.some((file) => file.path === '.bun-tag')
  ) {
    const bytes = await readFile(join(directory, '.bun-tag'))
    const tarball = await readFile(artifact.tarball)
    assert.equal(
      sha(tarball),
      artifact.sha256,
      `${kind}: selected tarball changed`
    )
    const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`
    assert.ok(
      bytes.equals(Buffer.from(integrity)),
      `${root}: installed ${kind} .bun-tag differs from selected tarball SHA512 SRI`
    )
    installerMetadata.push({
      path: '.bun-tag',
      bytes: bytes.length,
      sha256: sha(bytes),
      integrity,
    })
    files = installedFiles.filter((file) => file.path !== '.bun-tag')
  }
  assert.deepEqual(
    files,
    artifact.files,
    `${root}: installed ${kind} inventory differs from fresh tarball`
  )
  return { root: directory, files, installerMetadata }
}
async function installedEvidence(root, packages, cancellation) {
  const result = {}
  for (const [kind, artifact] of Object.entries(packages)) {
    const directory = await installedPackage(root, artifact.name, cancellation)
    result[kind] = await installedArtifactEvidence(
      root,
      kind,
      artifact,
      directory,
      cancellation
    )
  }
  return result
}

// This controller is copied into every independent consumer. All framework,
// compiler, bundler and package resolution below therefore occurs in that copy.
// Export only the generated bytes so failed-before artifacts can be audited with
// a separately named copy, without rebuilding or replacing their old reports.
export const qualificationDriver = String.raw`
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile, realpath, readdir } from 'node:fs/promises'
import { dirname, resolve, relative, isAbsolute, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build, createBuilder } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import qualificationSvelteOptions from './svelte-options.mjs'
const root = process.cwd()
const [mode, reportPath, expectedSvelte, retirementEntriesJSON] = process.argv.slice(2)
const forbidden = /(?:^|[/\\])(?:react(?:-dom)?|react-reconciler|@react-three)(?:[/\\]|$)|@shadergradient\/(?:react|vue)|shadergradient\/src|packages\/shadergradient\/src/
const within = (path) => { const rel = relative(root, path); return rel === '' || (!rel.startsWith('../') && rel !== '..' && !isAbsolute(rel)) }
async function info(name, parent = pathToFileURL(join(root, '.qualification/context.mjs')).href) {
  // A real file parent (not require.resolve) honors import and Svelte conditions.
  const resolver = join(dirname(fileURLToPath(parent)), '.shadergradient-resolve-' + process.pid + '.mjs')
  // Native/checker parents are inside owned installed trees. Restore in finally.
  const { unlink } = await import('node:fs/promises')
  await writeFile(resolver, "export default (name) => { try { return import.meta.resolve(name + '/package.json') } catch (error) { if (error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error; return import.meta.resolve(name) } }\n", { flag: 'wx' })
  let url
  try { url = (await import(pathToFileURL(resolver).href + '?n=' + encodeURIComponent(name))).default(name) }
  finally { await unlink(resolver) }
  let directory = dirname(await realpath(fileURLToPath(url)))
  for (;;) {
    try {
      const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
      if (manifest.name === name) {
        assert.ok(within(directory), name + ' escapes isolated consumer: ' + directory)
        return { name, version: manifest.version, root: directory, entry: url, manifest }
      }
    } catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error }
    const next = dirname(directory); assert.notEqual(next, directory, 'Cannot identify ' + name); directory = next
  }
}
async function context() {
  const names = ['@shadergradient/core', '@shadergradient/three', '@shadergradient/svelte', 'svelte', '@threlte/core', 'three', '@types/three', 'typescript', 'svelte-check', 'vite', '@sveltejs/vite-plugin-svelte']
  const consumerManifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  if (consumerManifest.devDependencies?.['@sveltejs/kit']) names.push('@sveltejs/kit', '@sveltejs/adapter-node')
  const packages = {}
  for (const name of names) packages[name] = await info(name)
  assert.equal(packages.svelte.version, expectedSvelte)
  const compiler = await import('svelte/compiler')
  assert.equal(compiler.VERSION, expectedSvelte)
  const dependencyContexts = {}
  for (const owner of ['@shadergradient/svelte', '@shadergradient/three', 'svelte-check']) {
    dependencyContexts[owner] = {}
    const dependencies = owner === 'svelte-check' ? ['svelte', 'typescript'] : owner === '@shadergradient/three' ? ['three', '@shadergradient/core'] : ['svelte', '@threlte/core', 'three', '@shadergradient/core', '@shadergradient/three']
    for (const dependency of dependencies) {
      const actual = await info(dependency, pathToFileURL(join(packages[owner].root, 'context.mjs')).href)
      assert.equal(actual.version, packages[dependency].version, owner + ' has different ' + dependency)
      assert.equal(actual.root, packages[dependency].root, owner + ' resolves another installed identity for ' + dependency)
      dependencyContexts[owner][dependency] = { version: actual.version, root: actual.root, entry: actual.entry }
    }
  }
  const graph = [], seen = new Set()
  async function visit(item) {
    if (seen.has(item.root)) return
    seen.add(item.root)
    assert.ok(!forbidden.test(item.name), 'Forbidden installed runtime package: ' + item.name)
    assert.ok(!forbidden.test(item.root), 'Forbidden installed runtime path: ' + item.root)
    const dependencies = {}
    for (const dependency of Object.keys(item.manifest.dependencies ?? {})) {
      assert.ok(!forbidden.test(dependency), 'Forbidden runtime dependency ' + dependency)
      const actual = await info(dependency, pathToFileURL(join(item.root, 'context.mjs')).href)
      dependencies[dependency] = actual.root
      await visit(actual)
    }
    graph.push({ name: item.name, version: item.version, root: item.root, dependencies })
  }
  for (const name of ['@shadergradient/svelte', 'svelte', '@threlte/core', 'three']) await visit(packages[name])
  const nativeExport = packages['@shadergradient/svelte'].manifest.exports['.']
  assert.ok(nativeExport.types && nativeExport.svelte && nativeExport.default, 'Missing supported public export conditions')
  for (const condition of ['types', 'svelte', 'default']) await readFile(resolve(packages['@shadergradient/svelte'].root, nativeExport[condition]))
  return { packages, compiler: { version: compiler.VERSION, entry: import.meta.resolve('svelte/compiler') }, dependencyContexts, graph }
}
const graph = []
function graphPlugin() {
  return { name: 'actual-isolated-artifact-graph',
    async generateBundle(_options, bundle) {
      const modules = []
      for (const id of this.getModuleIds()) {
        const item = this.getModuleInfo(id)
        assert.ok(!forbidden.test(id), 'Forbidden compiled import ' + id)
        const file = id.split('?')[0]
        if (isAbsolute(file)) assert.ok(within(await realpath(file)), 'Build module escapes isolated consumer ' + file)
        for (const dependency of [...(item.importedIds ?? []), ...(item.dynamicallyImportedIds ?? [])]) assert.ok(!forbidden.test(dependency), 'Forbidden compiled dependency ' + dependency)
        modules.push({ id, external: item.isExternal, importedIds: item.importedIds, dynamicallyImportedIds: item.dynamicallyImportedIds })
      }
      const chunks = Object.values(bundle).map((output) => output.type === 'chunk'
        ? { fileName: output.fileName, type: 'chunk', bytes: Buffer.byteLength(output.code), modules: Object.entries(output.modules).map(([id, item]) => ({ id, renderedLength: item.renderedLength, removedExports: item.removedExports, renderedExports: item.renderedExports })) }
        : { fileName: output.fileName, type: 'asset', bytes: Buffer.byteLength(output.source) })
      graph.push({ modules, chunks })
    }
  }
}
// Compare consumer-visible public asset values with decoded expressions in the
// actual emitted files. Namespace helper names and module byte sizes are not an
// asset oracle; neither comments nor escaped source spellings establish data.
async function unusedShaderAssets() {
  const hash = (value) => createHash('sha256').update(value).digest('hex')
  const corePackage = await info('@shadergradient/core')
  const typescriptPackage = await info('typescript')
  const coreEntry = import.meta.resolve('@shadergradient/core')
  const typescriptEntry = import.meta.resolve('typescript')
  for (const entry of [coreEntry, typescriptEntry]) {
    assert.ok(within(await realpath(fileURLToPath(entry))), 'Asset oracle dependency escapes isolated consumer: ' + entry)
  }
  const { shaders } = await import(coreEntry)
  const { default: ts } = await import(typescriptEntry)
  assert.match(ts.version, /^6\./, 'Asset oracle must use the consumer TypeScript 6 compiler')
  assert.equal(ts.version, typescriptPackage.version)
  const assets = new Map()
  let publicAssetCount = 0
  assert.equal(Object.keys(shaders).length, 4, 'Incomplete installed public shader families')
  for (const [family, geometries] of Object.entries(shaders)) {
    assert.equal(Object.keys(geometries).length, 3, 'Incomplete installed public shader geometries: ' + family)
    for (const [geometry, stages] of Object.entries(geometries)) {
      for (const stage of ['vertex', 'fragment']) {
        const value = stages[stage]
        assert.equal(typeof value, 'string', 'Missing public shader asset: ' + family + '.' + geometry + '.' + stage)
        assert.ok(value.length, 'Empty public shader asset: ' + family + '.' + geometry + '.' + stage)
        const sha256 = hash(value)
        if (!assets.has(sha256)) assets.set(sha256, { sha256, bytes: Buffer.byteLength(value), publicPaths: [] })
        assets.get(sha256).publicPaths.push('shaders.' + family + '.' + geometry + '.' + stage)
        publicAssetCount++
      }
    }
  }
  const outputRoot = resolve('.qualification/minimal-build')
  const files = []
  async function visit(directory) {
    assert.ok(within(await realpath(directory)), 'Minimal output escapes isolated consumer: ' + directory)
    for (const item of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, item.name)
      if (item.isDirectory()) await visit(path)
      else {
        assert.ok(!item.isSymbolicLink(), 'Symlink in minimal output: ' + path)
        if (/\.(?:mjs|cjs|js)$/.test(item.name)) files.push(path)
      }
    }
  }
  await visit(outputRoot)
  files.sort()
  assert.ok(files.includes(join(outputRoot, 'minimal.mjs')), 'Missing actual emitted minimal entry')
  const chunks = [], retained = new Map()
  for (const path of files) {
    const code = await readFile(path, 'utf8')
    const chunk = { fileName: relative(outputRoot, path), sha256: hash(code), bytes: Buffer.byteLength(code), decodedStringExpressions: 0, matchedAssetHashes: [] }
    const parsed = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
    assert.equal(parsed.parseDiagnostics.length, 0, 'Cannot parse actual emitted chunk: ' + chunk.fileName)
    const values = new WeakMap()
    function stringValue(node) {
      if (values.has(node)) return values.get(node)
      let value
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) value = node.text
      else if (ts.isParenthesizedExpression(node)) value = stringValue(node.expression)
      else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        const left = stringValue(node.left), right = stringValue(node.right)
        if (left !== undefined && right !== undefined) value = left + right
      } else if (ts.isTemplateExpression(node) && !ts.isTaggedTemplateExpression(node.parent)) {
        value = node.head.text
        for (const span of node.templateSpans) {
          const expression = stringValue(span.expression)
          if (expression === undefined) { value = undefined; break }
          value += expression + span.literal.text
        }
      }
      if (ts.isNoSubstitutionTemplateLiteral(node) && ts.isTaggedTemplateExpression(node.parent)) value = undefined
      values.set(node, value)
      return value
    }
    function inspect(node) {
      const value = stringValue(node)
      if (value !== undefined) {
        chunk.decodedStringExpressions++
        const sha256 = hash(value)
        if (assets.has(sha256)) {
          if (!retained.has(sha256)) retained.set(sha256, { ...assets.get(sha256), occurrences: [] })
          const start = node.getStart(parsed)
          const { line, character } = parsed.getLineAndCharacterOfPosition(start)
          retained.get(sha256).occurrences.push({ chunk: chunk.fileName, chunkSha256: chunk.sha256, start, end: node.end, line: line + 1, column: character + 1, expressionKind: ts.SyntaxKind[node.kind] })
          if (!chunk.matchedAssetHashes.includes(sha256)) chunk.matchedAssetHashes.push(sha256)
        }
      }
      ts.forEachChild(node, inspect)
    }
    inspect(parsed)
    chunks.push(chunk)
  }
  return {
    method: 'typescript-decoded-emitted-string-sha256',
    core: { version: corePackage.version, entry: coreEntry, entrySha256: hash(await readFile(fileURLToPath(coreEntry))) },
    compiler: { version: ts.version, entry: typescriptEntry, entrySha256: hash(await readFile(fileURLToPath(typescriptEntry))) },
    publicAssetCount,
    uniqueAssetCount: assets.size,
    publicAssets: [...assets.values()],
    chunks,
    retainedAssetCount: retained.size,
    retainedAssets: [...retained.values()],
    passed: retained.size === 0,
  }
}
let report
if (mode === 'context') report = await context()
else if (mode === 'production') {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  if (manifest.devDependencies?.['@sveltejs/kit']) {
    // Kit 3's adapter and SSR/client environments run through the real app
    // builder lifecycle, not Vite's legacy client-only build() shortcut.
    const builder = await createBuilder({ plugins: [graphPlugin()], mode: 'production' })
    await builder.buildApp()
  } else {
    const entries = JSON.parse(retirementEntriesJSON)
    assert.ok(Array.isArray(entries) && entries.length > 0 && entries.every((entry) => typeof entry === 'string' && entry.endsWith('.html')), 'Missing native retirement client HTML inputs')
    const vite = await info('vite')
    assert.match(vite.version, /^(?:7|8)\./, 'Unqualified standalone Vite major')
    // Vite 8 uses Rolldown; the genuine Vite 7 lower peer keeps Rollup.
    // These additional HTML inputs belong only to this client build, never SSR/Kit.
    const options = vite.version.startsWith('8.') ? 'rolldownOptions' : 'rollupOptions'
    await build({ plugins: [graphPlugin()], mode: 'production', build: { sourcemap: true, [options]: { input: ['index.html', ...entries].map((entry) => resolve(root, entry)) } } })
  }
  assert.ok(graph.length, 'Production build emitted no real module graph')
  report = { graph }
} else if (mode === 'ssr' || mode === 'starter-ssr') {
  // The original starter is compiled before src replacement, into its own output.
  // rollupOptions is supported by both the genuine lower Vite 7 build and Vite 8.
  const entry = '.qualification/' + mode + '-entry.mjs'
  const outDir = '.qualification/' + mode
  await build({ configFile: false, plugins: [svelte({ ...qualificationSvelteOptions, configFile: false }), graphPlugin()], ssr: { noExternal: true }, build: { ssr: entry, outDir, emptyOutDir: true, minify: false, rollupOptions: { output: { entryFileNames: 'entry.mjs' } } } })
  assert.ok(graph.length, 'SSR build emitted no real module graph')
  report = { graph, entry: resolve(outDir, 'entry.mjs') }
} else if (mode === 'minimal') {
  await build({ configFile: false, plugins: [svelte({ ...qualificationSvelteOptions, configFile: false }), graphPlugin()], build: { lib: { entry: '.qualification/minimal.mjs', formats: ['es'], fileName: () => 'minimal.mjs' }, outDir: '.qualification/minimal-build', emptyOutDir: true, minify: false } })
  const chunks = graph.flatMap((part) => part.chunks).filter((part) => part.type === 'chunk')
  const rendered = chunks.flatMap((chunk) => chunk.modules).filter((item) => item.renderedLength > 0)
  const actualThree = await info('three')
  const native = await info('@shadergradient/svelte')
  for (const item of rendered) {
    const file = item.id.split('?')[0]
    if (!isAbsolute(file)) continue
    const actual = await realpath(file)
    const isWithin = (base) => { const child = relative(base, actual); return child === '' || (!child.startsWith('../') && child !== '..' && !isAbsolute(child)) }
    assert.ok(!isWithin(actualThree.root), 'Actual installed Three runtime survived minimal public entry: ' + item.id)
    assert.ok(!(isWithin(native.root) && /\.svelte$/.test(file)), 'Unused native component survived minimal public entry: ' + item.id)
  }
  const module = await import(pathToFileURL(resolve('.qualification/minimal-build/minimal.mjs')).href)
  assert.equal(Object.keys(module.publicPresets).length, 10)
  assert.equal(module.publicPresetsArray.length, 10)
  const source = module.makeSource()
  try { assert.equal(source.state.status, 'absent') } finally { source.dispose() }
  report = { graph, executed: true, excludedUnusedComponentsAndThree: true, shaderAssets: await unusedShaderAssets() }
} else if (mode === 'minimal-assets') {
  // Artifact-only failed-before proof. No build, execution claim or old-report
  // replacement; the normal minimal mode always retains all qualification.
  report = { artifactOnly: true, shaderAssets: await unusedShaderAssets() }
} else if (mode === 'probe') {
  try {
    await build({ configFile: false, publicDir: false, plugins: [svelte({ ...qualificationSvelteOptions, configFile: false })], build: { lib: { entry: '.qualification/probe.mjs', formats: ['es'] }, outDir: '.qualification/probe-build', emptyOutDir: true } })
  } catch (error) {
    await writeFile(reportPath, JSON.stringify({ rejected: true, code: error.code, pluginCode: error.pluginCode, id: error.id, plugin: error.plugin, loc: error.loc, message: error.message, stack: error.stack }, null, 2))
    process.exitCode = 1
  }
  if (!process.exitCode) { await writeFile(reportPath, JSON.stringify({ rejected: false })); process.exitCode = 0 }
} else throw new Error('Unknown qualification mode ' + mode)
if (report) {
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', mode === 'minimal-assets' ? { flag: 'wx' } : undefined)
  if (report.shaderAssets) assert.equal(report.shaderAssets.retainedAssetCount, 0, 'Unused public shader ASSET payload survived minimal public entry; see ' + reportPath)
}
`

async function driver(ctx, cell, mode, expectedFailure = false) {
  ctx.cancellation.check()
  const report = join(cell.root, '.qualification', `${mode}-report.json`)
  const result = await run(
    ctx,
    `${cell.id}-${mode}`,
    ctx.toolchain.node,
    [
      '--conditions=svelte',
      join(cell.root, '.qualification/driver.mjs'),
      mode,
      report,
      cell.svelteVersion,
      JSON.stringify(cell.retirement?.entries ?? []),
    ],
    {
      cwd: cell.root,
      isolated: true,
      env: { VITE_GRADIENT_FIXTURE: '1' },
      expectedFailure,
    }
  )
  return { ...(await json(report, ctx.cancellation)), report, log: result.log }
}
async function packageProbes(ctx, cell, packages, installed) {
  ctx.cancellation.check()
  const { cancellation } = ctx
  const { readFile, writeFile, rm } = cancellation.fs
  const native = installed.native.root
  const entry = (await json(join(native, 'package.json'), cancellation))
    .exports['.'].svelte
  const probe = join(cell.root, '.qualification/probe.mjs')
  const results = []
  const publicSource = `import { createGradientSource } from '${packages.native.name}'; console.log(createGradientSource());`
  let baselineReport, pendingFailure
  async function probeResult(id, source, rejected) {
    ctx.cancellation.check()
    await writeFile(probe, source)
    const result = await driver(ctx, cell, 'probe', rejected)
    assert.equal(
      result.rejected,
      rejected,
      `${id}: unexpected public build outcome`
    )
    const report = join(
      cell.root,
      '.qualification',
      `${id}-${rejected ? 'failure' : 'success'}.json`
    )
    await putJSON(report, result, cancellation)
    if (rejected) {
      pendingFailure = {
        id,
        ...result,
        report,
        controls: { baseline: baselineReport },
      }
      results.push(pendingFailure)
    } else {
      if (pendingFailure) pendingFailure.controls.restored = report
      pendingFailure = undefined
      baselineReport = report
    }
  }
  const rejectProbe = (id, source) => probeResult(id, source, true)
  const publicProbe = (id) => probeResult(id, publicSource, false)
  try {
    // The last successful identical public build controls the next fault.
    // Every boundary/mutation must restore successful public consumption.
    await publicProbe('public-baseline')
    await rejectProbe(
      'unavailable-public-export',
      `import { __unavailable_shadergradient_public_export__ } from '${packages.native.name}'; console.log(__unavailable_shadergradient_public_export__);`
    )
    await publicProbe('unavailable-public-export-restored')
    await rejectProbe(
      'private-subpath',
      `import '${packages.native.name}/src/lib/Canvas.svelte';`
    )
    await publicProbe('private-subpath-restored')
    const target = resolve(native, entry)
    const original = await readFile(target)
    try {
      await rm(target)
      await rejectProbe('missing-public-file', publicSource)
    } catch (error) {
      ctx.cancellation.fail(error)
      throw error
    } finally {
      await ctx.cancellation.cleanup(() =>
        rawFilesystem.writeFile(target, original)
      )
    }
    await publicProbe('missing-public-file-restored')
    const manifestPath = join(native, 'package.json')
    const originalManifest = await readFile(manifestPath)
    try {
      const unavailableConditions = JSON.parse(originalManifest)
      unavailableConditions.exports['.'] = {
        types: unavailableConditions.exports['.'].types,
      }
      // The declaration exists, but no runtime export condition can resolve.
      // Detach a possible cache hardlink before mutating only this copy.
      await rm(manifestPath)
      await putJSON(manifestPath, unavailableConditions, cancellation)
      await rejectProbe('missing-runtime-export-condition', publicSource)
    } catch (error) {
      ctx.cancellation.fail(error)
      throw error
    } finally {
      await ctx.cancellation.cleanup(() =>
        rawFilesystem.writeFile(manifestPath, originalManifest)
      )
    }
    await publicProbe('missing-runtime-export-condition-restored')
    await assertFiles(native, packages.native.files, cancellation)
  } catch (error) {
    ctx.cancellation.fail(error)
    throw error
  } finally {
    await ctx.cancellation.cleanup(() =>
      rawFilesystem.rm(probe, { force: true })
    )
    await ctx.cancellation.cleanup(() =>
      rawFilesystem.rm(join(cell.root, '.qualification/probe-build'), {
        recursive: true,
        force: true,
      })
    )
  }
  return results
}
async function pureNodeCore(ctx, artifact) {
  ctx.cancellation.check()
  const { cancellation } = ctx
  const { mkdir, cp, writeFile } = cancellation.fs
  const root = join(ctx.root, 'pure-node-core')
  await mkdir(join(root, 'node_modules/@shadergradient'), { recursive: true })
  await cp(artifact.unpacked, join(root, 'node_modules/@shadergradient/core'), {
    recursive: true,
    filter: () => {
      cancellation.check()
      return true
    },
  })
  await assertFiles(
    join(root, 'node_modules/@shadergradient/core'),
    artifact.files,
    cancellation
  )
  await putJSON(
    join(root, 'package.json'),
    { private: true, type: 'module' },
    cancellation
  )
  const loader = join(root, 'deny-runtime-dependencies.mjs')
  await writeFile(
    loader,
    `import { fileURLToPath } from 'node:url'; import { relative, isAbsolute } from 'node:path';\nexport async function resolve(specifier, context, nextResolve) { if (!specifier.startsWith('.') && !specifier.startsWith('file:') && !specifier.startsWith('node:') && specifier !== '@shadergradient/core') throw new Error('Pure core attempted runtime dependency: ' + specifier); const result = await nextResolve(specifier, context); if (result.url.startsWith('file:')) { const rel = relative(${JSON.stringify(
      root
    )}, fileURLToPath(result.url)); if (rel.startsWith('../') || isAbsolute(rel)) throw new Error('Pure core escaped isolated root: ' + result.url); } return result; }\n`
  )
  await writeFile(
    join(root, 'probe.mjs'),
    `import assert from 'node:assert/strict'; import * as core from '@shadergradient/core';\nassert.equal(typeof window, 'undefined'); assert.equal(typeof document, 'undefined'); assert.equal(typeof WebGLRenderingContext, 'undefined');\nassert.equal(Object.keys(core.presets).length, 10); assert.equal(core.presetsArray.length, 10); assert.equal(typeof core.compatibleShader, 'function'); assert.equal(typeof core.shaders, 'object'); assert.equal(typeof core.HalftoneShader.fragmentShader, 'string'); assert.deepEqual(Object.keys(core.environmentManifest).sort(), ['city','dawn','lobby']); assert.equal(typeof core.defaultEnvBasePath, 'string');\nprocess.stdout.write(JSON.stringify({exports:Object.keys(core).sort(),presets:core.presetsArray.length,domAbsent:true,frameworkAndThreeDenied:true}));\n`
  )
  const result = await run(
    ctx,
    'pure-node-core',
    ctx.toolchain.node,
    ['--experimental-loader', loader, join(root, 'probe.mjs')],
    { cwd: root, isolated: true }
  )
  // Loader warnings remain in the retained log; parse only the probe's JSON line.
  const match = result.output.match(/\{"exports":.*\}/)
  assert.ok(match, 'Pure core did not report actual public data import')
  return {
    ...JSON.parse(match[0]),
    root,
    log: result.log,
    files: await inventory(root, undefined, cancellation),
  }
}
async function assetProbe(ctx, cell) {
  ctx.cancellation.check()
  const { cancellation } = ctx
  const { readFile, writeFile, rm } = cancellation.fs
  const target = join(
    cell.root,
    cell.kind === 'plain' ? 'public' : 'static',
    'native-feature-hdr/city.hdr'
  )
  const original = await readFile(target)
  const source = join(cell.root, '.qualification/probe.mjs')
  try {
    await writeFile(
      source,
      `import hdr from '../${
        cell.kind === 'plain' ? 'public' : 'static'
      }/native-feature-hdr/city.hdr?url'; console.log(hdr);`
    )
    const baseline = await driver(ctx, cell, 'probe')
    assert.equal(
      baseline.rejected,
      false,
      'Intact public runtime asset could not actually build'
    )
    const baselineReport = join(
      cell.root,
      '.qualification/runtime-asset-baseline.json'
    )
    await putJSON(baselineReport, baseline, cancellation)
    let failure
    try {
      await rm(target)
      failure = await driver(ctx, cell, 'probe', true)
      assert.equal(failure.rejected, true)
      await putJSON(
        join(cell.root, '.qualification/missing-runtime-asset-failure.json'),
        failure,
        cancellation
      )
    } catch (error) {
      cancellation.fail(error)
      throw error
    } finally {
      await cancellation.cleanup(() =>
        rawFilesystem.writeFile(target, original)
      )
    }
    const restored = await driver(ctx, cell, 'probe')
    assert.equal(
      restored.rejected,
      false,
      'Restored public runtime asset could not actually build'
    )
    const restoredReport = join(
      cell.root,
      '.qualification/runtime-asset-restored.json'
    )
    await putJSON(restoredReport, restored, cancellation)
    return {
      ...failure,
      report: join(
        cell.root,
        '.qualification/missing-runtime-asset-failure.json'
      ),
      controls: { baseline: baselineReport, restored: restoredReport },
    }
  } catch (error) {
    ctx.cancellation.fail(error)
    throw error
  } finally {
    await ctx.cancellation.cleanup(() =>
      rawFilesystem.rm(source, { force: true })
    )
    await ctx.cancellation.cleanup(() =>
      rawFilesystem.rm(join(cell.root, '.qualification/probe-build'), {
        recursive: true,
        force: true,
      })
    )
  }
}
async function prepareCell(ctx, spec, packages, typesRoot) {
  ctx.cancellation.check()
  const { cancellation } = ctx
  const { readFile, writeFile, mkdir, cp, rm } = cancellation.fs
  const cell = {
    ...spec,
    root: join(ctx.root, 'consumers', spec.id),
    mode: 'production',
    baseURL: `http://127.0.0.1:${spec.port}`,
    packageKinds: ['core', 'three', 'native'],
  }
  const starter = join(
    checkout,
    'apps/examples',
    spec.kind === 'plain' ? 'example-vite-svelte' : 'example-sveltekit'
  )
  await copySources(starter, cell.root, cancellation)
  const manifest = await json(join(cell.root, 'package.json'), cancellation)
  manifest.dependencies[packages.core.name] = `file:${packages.core.tarball}`
  manifest.dependencies[packages.three.name] = `file:${packages.three.tarball}`
  manifest.dependencies[packages.native.name] =
    `file:${packages.native.tarball}`
  manifest.dependencies.svelte = spec.svelteVersion
  const expectedPins = consumerPins(spec)
  for (const [name, version] of Object.entries(expectedPins)) {
    if (name in (manifest.dependencies ?? {}))
      manifest.dependencies[name] = version
    else {
      manifest.devDependencies ??= {}
      manifest.devDependencies[name] = version
    }
  }
  pinPackedManifest(
    manifest,
    Object.fromEntries(
      Object.values(packages).map((artifact) => [
        artifact.name,
        `file:${artifact.tarball}`,
      ])
    )
  )
  // Explicit trust replaces Bun's default allowlist, preserving starter approvals.
  manifest.trustedDependencies = [
    '@swc/core',
    'esbuild',
    'framer',
    'unrs-resolver',
  ]
  await putJSON(join(cell.root, 'package.json'), manifest, cancellation)
  await mkdir(join(cell.root, '.qualification'), { recursive: true })
  // Shared by all qualification compilers, including configFile:false SSR and
  // the Kit 3 inline plugin (which deliberately does not load svelte.config.js).
  // https://svelte.dev/docs/svelte/typescript#Preprocessor-setup
  await writeFile(
    join(cell.root, '.qualification/svelte-options.mjs'),
    "import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'\nexport default { preprocess: vitePreprocess({ script: true }) }\n"
  )
  await writeFile(
    join(cell.root, '.qualification/driver.mjs'),
    qualificationDriver
  )
  const isolation = { cwd: cell.root, isolated: true }
  const install = await bun(
    ctx,
    `${cell.id}-install`,
    ['install', '--linker', 'isolated'],
    isolation
  )
  // Qualify the original independent starter before replacing only OWNED src.
  const starterInputs = await inventory(cell.root, sourceFilter, cancellation)
  const starterCheck = await bun(
    ctx,
    `${cell.id}-starter-check`,
    ['run', 'check'],
    isolation
  )
  const starterBuild = await bun(
    ctx,
    `${cell.id}-starter-build`,
    ['run', 'build'],
    isolation
  )
  const starterOutput = join(
    cell.root,
    spec.kind === 'plain' ? 'dist' : 'build'
  )
  const starterArtifacts = {
    root: starterOutput,
    files: await inventory(starterOutput, undefined, cancellation),
  }
  const starterSnapshot = join(cell.root, '.qualification/starter-build')
  await cp(starterOutput, starterSnapshot, { recursive: true })
  const starterFiles = await inventory(starterSnapshot, undefined, cancellation)
  assert.ok(starterFiles.length, `${cell.id}: original starter build is empty`)
  assert.deepEqual(
    starterFiles,
    starterArtifacts.files,
    `${cell.id}: original starter snapshot differs from its build`
  )
  let starterSSR
  if (spec.kind === 'plain') {
    await writeFile(
      join(cell.root, '.qualification/starter-ssr-entry.mjs'),
      "export { render } from 'svelte/server'; export { default as App } from '../src/App.svelte';\n"
    )
    const compiled = await driver(ctx, cell, 'starter-ssr')
    starterSSR = {
      root: join(cell.root, '.qualification/starter-ssr'),
      entry: compiled.entry,
      files: await inventory(
        join(cell.root, '.qualification/starter-ssr'),
        undefined,
        cancellation
      ),
      report: compiled.report,
    }
    assert.ok(
      starterSSR.files.some((item) => item.path === 'entry.mjs'),
      `${cell.id}: original starter SSR entry was not emitted`
    )
  }
  await rm(join(cell.root, 'src'), { recursive: true })
  await copySources(
    join(
      checkout,
      'apps',
      spec.kind === 'plain'
        ? 'example-svelte-dev/src'
        : 'example-sveltekit-dev/src'
    ),
    join(cell.root, 'src'),
    cancellation
  )
  // Feature sources share app-only presentation files outside each workspace
  // app. Relocate those files inside this independently installed consumer;
  // checkout denial must remain effective during compilation and runtime.
  for (const name of ['demo-studio.css', 'demo-query.ts']) {
    await writeFile(
      join(cell.root, 'src', name),
      await readFile(join(checkout, 'apps', name))
    )
  }
  const presentationImports =
    spec.kind === 'plain'
      ? {
          'App.svelte': { '../../demo-query': './demo-query' },
          'style.css': { '../../demo-studio.css': './demo-studio.css' },
        }
      : {
          'routes/+page.svelte': {
            '../../../demo-query': '../demo-query',
            '../../../demo-studio.css': '../demo-studio.css',
          },
          'routes/away/+page.svelte': {
            '../../../../demo-studio.css': '../../demo-studio.css',
          },
        }
  for (const [file, imports] of Object.entries(presentationImports)) {
    const path = join(cell.root, 'src', file)
    let source = await readFile(path, 'utf8')
    for (const [from, to] of Object.entries(imports))
      source = source.replaceAll(from, to)
    await writeFile(path, source)
  }
  // Preserve the original starter's preceding check/build evidence; only the
  // owned full-feature qualification copy needs explicit script transpilation.
  if (spec.kind === 'plain') {
    const configPath = join(cell.root, 'svelte.config.js')
    await writeFile(
      join(cell.root, '.qualification/starter-svelte.config.js'),
      await readFile(configPath)
    )
    await writeFile(
      configPath,
      "import options from './.qualification/svelte-options.mjs'\nexport default options\n"
    )
  } else {
    const configPath = join(cell.root, 'vite.config.js')
    const original = await readFile(configPath, 'utf8')
    const kitPluginInvocation = 'sveltekit({ adapter: adapter() })'
    assert.equal(
      original.split(kitPluginInvocation).length,
      2,
      'Independent Kit starter configuration changed; qualification must preserve its actual plugin options'
    )
    await writeFile(
      join(cell.root, '.qualification/starter-vite.config.js'),
      original
    )
    await writeFile(
      configPath,
      "import qualificationSvelteOptions from './.qualification/svelte-options.mjs'\n" +
        original.replace(
          kitPluginInvocation,
          'sveltekit({ ...qualificationSvelteOptions, adapter: adapter() })'
        )
    )
  }
  if (spec.kind === 'plain') {
    const tsconfigPath = join(cell.root, 'tsconfig.json')
    const tsconfig = await json(tsconfigPath, cancellation)
    tsconfig.compilerOptions.lib = ['ES2024', 'DOM', 'DOM.Iterable']
    await putJSON(tsconfigPath, tsconfig, cancellation)
    const retirementFiles = createRetirementFixtureFiles('svelte')
    for (const [path, source] of Object.entries(retirementFiles))
      await writeFile(join(cell.root, path), source)
    cell.retirement = nativeRetirementMetadata(retirementFiles)
  }
  const publicRoot = join(
    cell.root,
    spec.kind === 'plain' ? 'public' : 'static'
  )
  await mkdir(publicRoot, { recursive: true })
  const featureRoot = join(
    checkout,
    'apps',
    spec.kind === 'plain' ? 'example-svelte-dev' : 'example-sveltekit-dev'
  )
  for (const assetDirectory of ['public', 'static']) {
    const source = join(featureRoot, assetDirectory)
    if (await exists(source, cancellation))
      await copySources(source, publicRoot, cancellation)
  }
  await copySources(
    join(checkout, 'packages/ui/assets/hdr'),
    join(publicRoot, 'native-feature-hdr'),
    cancellation
  )
  const installed = await installedEvidence(cell.root, packages, cancellation)
  const toolchain = await driver(ctx, cell, 'context')
  for (const [name, expected] of Object.entries(expectedPins))
    assert.equal(
      toolchain.packages[name].version,
      expected,
      `${cell.id}: actual ${name} mismatch`
    )
  const check = await bun(
    ctx,
    `${cell.id}-feature-check`,
    ['run', 'check'],
    isolation
  )
  const typeReport = join(cell.root, '.qualification/public-types.json')
  await run(
    ctx,
    `${cell.id}-public-types`,
    ctx.toolchain.node,
    [
      join(typesRoot, 'run.mjs'),
      '--consumer-root',
      cell.root,
      '--expect-svelte',
      spec.svelteVersion,
      '--case',
      'all',
      '--artifact-id',
      `core=${packages.core.sha256},three=${packages.three.sha256},native=${packages.native.sha256}`,
      '--report',
      typeReport,
    ],
    isolation
  )
  const types = await json(typeReport, cancellation)
  assert.equal(types.passed, true)
  const probes = await packageProbes(ctx, cell, packages, installed)
  probes.push({ id: 'missing-runtime-asset', ...(await assetProbe(ctx, cell)) })
  await writeFile(
    join(cell.root, '.qualification/minimal.mjs'),
    `import { createGradientSource, presets, presetsArray } from '@shadergradient/svelte';\nexport const makeSource = () => createGradientSource();\nexport { presets as publicPresets, presetsArray as publicPresetsArray };\n`
  )
  const treeShaking = await driver(ctx, cell, 'minimal')
  let ssr
  if (spec.kind === 'plain') {
    await writeFile(
      join(cell.root, '.qualification/ssr-entry.mjs'),
      "export { render } from 'svelte/server'; export { default as App } from '../src/App.svelte';\n"
    )
    const compiled = await driver(ctx, cell, 'ssr')
    ssr = {
      root: join(cell.root, '.qualification/ssr'),
      entry: compiled.entry,
      files: await inventory(
        join(cell.root, '.qualification/ssr'),
        undefined,
        cancellation
      ),
      report: compiled.report,
    }
  }
  const production = await driver(ctx, cell, 'production')
  const minimalBytes = treeShaking.graph
    .flatMap((part) => part.chunks)
    .filter((item) => item.type === 'chunk')
    .reduce((sum, item) => sum + item.bytes, 0)
  const fullBytes = production.graph
    .flatMap((part) => part.chunks)
    .filter((item) => item.type === 'chunk')
    .reduce((sum, item) => sum + item.bytes, 0)
  assert.ok(
    production.graph
      .flatMap((part) => part.chunks)
      .some(
        (item) =>
          item.type === 'asset' &&
          item.fileName.endsWith('.css') &&
          item.bytes > 0
      ),
    'Complete feature consumer lost CSS side effects'
  )
  treeShaking.outputBytes = {
    minimal: minimalBytes,
    completeFeatureConsumer: fullBytes,
  }
  assert.deepEqual(
    await installedEvidence(cell.root, packages, cancellation),
    installed,
    `${cell.id}: final installed SDK or installer metadata changed`
  )
  const productionRoot = join(
    cell.root,
    spec.kind === 'plain' ? 'dist' : 'build'
  )
  const command =
    spec.kind === 'plain'
      ? join(toolchain.packages.vite.root, 'bin/vite.js')
      : join(cell.root, 'build/index.js')
  assert.ok(
    await exists(command, cancellation),
    `Production launch entry is missing: ${command}`
  )
  const args =
    spec.kind === 'plain'
      ? [
          command,
          'preview',
          '--host',
          '127.0.0.1',
          '--port',
          String(spec.port),
          '--strictPort',
        ]
      : [command]
  cell.launch = {
    ...sandbox(ctx, cell.root, ctx.toolchain.node, args),
    env: {
      HOST: '127.0.0.1',
      PORT: String(spec.port),
      ORIGIN: cell.baseURL,
      NODE_ENV: 'production',
      NODE_PATH: '',
      TMPDIR: join(ctx.root, 'tmp'),
      VITE_GRADIENT_FIXTURE: '1',
    },
  }
  cell.starter = {
    ...nativeStarterPreview(ctx, cell, toolchain.packages.vite.root),
    ...(starterSSR ? { ssr: starterSSR } : {}),
  }
  assert.ok(
    await exists(
      join(starterSnapshot, spec.kind === 'plain' ? 'index.html' : 'index.js'),
      cancellation
    ),
    `${cell.id}: original starter preview entry is missing`
  )
  const starterEvidence = join(
    cell.root,
    '.qualification/starter-evidence.json'
  )
  await putJSON(
    starterEvidence,
    {
      inputs: starterInputs,
      artifacts: starterArtifacts,
      snapshot: { root: starterSnapshot, files: starterFiles },
      starter: cell.starter,
      check: starterCheck.log,
      build: starterBuild.log,
    },
    cancellation
  )
  cell.artifacts = {
    starter: {
      root: starterSnapshot,
      files: starterFiles,
      evidence: starterEvidence,
    },
    production: {
      root: productionRoot,
      files: await inventory(productionRoot, undefined, cancellation),
    },
    installed,
    publicAssets: {
      root: publicRoot,
      files: await inventory(publicRoot, undefined, cancellation),
    },
    ...(ssr ? { ssr } : {}),
    typeReport,
    qualificationReport: join(cell.root, '.qualification/qualification.json'),
  }
  cell.evidence = {
    isolation: {
      kind: 'bubblewrap-checkout-hidden',
      checkoutHidden: checkout,
      prefix: ctx.prefix,
      bunCache: ctx.bunCache,
      node: ctx.toolchain.node,
    },
    toolchainQualification: {
      sdkCompilerFloor: '5.40.0',
      applicationCompilerFloor: spec.kind === 'kit' ? '5.57.1' : '5.40.0',
      expectedPins,
      peerContracts: Object.fromEntries(
        Object.entries(toolchain.packages).map(([name, item]) => [
          name,
          {
            root: item.root,
            version: item.version,
            peerDependencies: item.manifest.peerDependencies ?? {},
          },
        ])
      ),
    },
    install: install.log,
    installedPeers: install.installedPeers,
    starter: { check: starterCheck.log, build: starterBuild.log },
    check: check.log,
    toolchain,
    types: {
      report: typeReport,
      cases: types.cases.length,
      passed: types.passed,
      context: types.context,
    },
    graph: production,
    probes,
    treeShaking,
  }
  await putJSON(cell.artifacts.qualificationReport, cell.evidence, cancellation)
  // Every own config/source/output/report and every installed dependency is part
  // of reuse identity, not just two hand-picked package entry files.
  cell.artifacts.inputs = {
    root: cell.root,
    files: await inventory(cell.root, consumerInputFilter, cancellation),
  }
  const dependencyRoot = join(cell.root, 'node_modules')
  cell.artifacts.dependencies = {
    root: dependencyRoot,
    files: await inventory(
      dependencyRoot,
      (_path, item) => !item.isSymbolicLink(),
      cancellation
    ),
    links: await dependencyLinks(dependencyRoot, cancellation),
  }
  if (spec.kind === 'plain') await assertNativeRetirement(cell, cancellation)
  return cell
}

export async function loadPreparedNativeConsumers(manifestPath, options = {}) {
  const cancellation = preparationCancellation(options.signal)
  try {
    const prepared = await loadWithCancellation(manifestPath, cancellation)
    cancellation.check()
    return prepared
  } catch (error) {
    throw cancellation.fail(error)
  } finally {
    cancellation.dispose()
  }
}

async function loadWithCancellation(manifestPath, cancellation) {
  const { readFile } = cancellation.fs
  const path = absolute(manifestPath, 'manifestPath')
  const checkoutRoot = await cancellation.fs.realpath(checkout)
  assert.ok(!inside(checkoutRoot, path), 'Manifest must be outside checkout')
  await assertPlainDestination(path, 'file', false, cancellation)
  const prepared = await json(path, cancellation)
  assert.equal(
    prepared.schemaVersion,
    2,
    'Unsupported prepared native manifest schema'
  )
  assert.equal(
    prepared.manifestPath,
    path,
    'Manifest was relocated without its identity'
  )
  const root = absolute(prepared.artifactRoot, 'artifactRoot')
  assert.equal(
    prepared.artifactRoot,
    root,
    'Artifact root identity is not canonical'
  )
  assert.ok(
    !inside(checkoutRoot, root) && !inside(root, checkoutRoot),
    'Artifact root must be disjoint from checkout'
  )
  const markerPath = join(root, marker)
  await assertPlainDestination(markerPath, 'file', false, cancellation)
  const ownership = await json(markerPath, cancellation)
  assert.deepEqual(
    {
      owner: ownership.owner,
      artifactRoot: ownership.artifactRoot,
      manifestPath: ownership.manifestPath,
    },
    { owner, artifactRoot: root, manifestPath: path },
    'Artifact ownership marker mismatch for exact root/manifest pair'
  )
  assert.equal(prepared.resources.owner, owner)
  assert.deepEqual(
    prepared.candidate,
    await inputIdentity(cancellation),
    'Prepared artifacts are stale: candidate/package/fixture/controller inputs changed'
  )
  assert.deepEqual(
    prepared.evidence.controller,
    await tools(cancellation, root),
    'Prepared artifacts use a different Node/Bun/bubblewrap toolchain'
  )
  assert.ok(
    prepared.evidence.installedPeers?.length,
    'Prepared candidate is missing genuine installed-peer acceptance evidence'
  )
  for (const check of prepared.evidence.installedPeers) {
    assert.ok(
      inside(root, check.report),
      'Installed-peer report escaped owned evidence'
    )
    const evidence = await json(check.report, cancellation)
    assert.deepEqual(
      evidence,
      check.evidence,
      'Installed-peer acceptance report changed'
    )
    assert.equal(
      evidence.passed,
      true,
      'Stored installed-peer gate did not pass'
    )
    assert.equal(evidence.bunVersion, prepared.evidence.controller.bunVersion)
    assert.equal(evidence.nodeVersion, prepared.evidence.controller.nodeVersion)
    assert.ok(
      inside(root, evidence.root),
      'Installed-peer consumer escaped owned evidence'
    )
    for (const item of evidence.packages) {
      assert.ok(
        inside(evidence.root, item.root),
        'Installed-peer provider escaped its consumer'
      )
      assert.equal(
        sha(await readFile(join(item.root, 'package.json'))),
        item.manifestSha256,
        'Accepted installed provider metadata changed'
      )
    }
    assert.equal(
      sha(await readFile(join(evidence.root, 'bun.lock'))),
      evidence.lockfile.sha256,
      'Accepted installed graph lockfile changed'
    )
  }
  assert.ok(
    prepared.packageBuildGraphs?.path,
    'Missing same-build provenance; prepare the complete candidate through test:e2e'
  )
  const graphPath = absolute(
    prepared.packageBuildGraphs.path,
    'packageBuildGraphs.path'
  )
  assert.ok(
    inside(root, graphPath),
    'Build-graph sidecar escaped owned evidence'
  )
  const graphBytes = await readFile(graphPath)
  assert.equal(
    sha(graphBytes),
    prepared.packageBuildGraphs.sha256,
    'Package-build source graph sidecar changed after preparation'
  )
  const graphSidecar = JSON.parse(graphBytes)
  assert.equal(graphSidecar.schemaVersion, 1)
  assert.equal(
    graphSidecar.candidateFingerprint,
    prepared.candidate.fingerprint,
    'Package-build source graphs belong to a different candidate'
  )
  assert.ok(graphSidecar.graphs?.length, 'Missing package-build source graphs')
  for (const graph of graphSidecar.graphs) {
    assert.ok(
      inside(root, graph.metafile),
      'Build graph escaped owned evidence'
    )
    assert.equal(
      sha(await readFile(graph.metafile)),
      graph.sha256,
      'Package-build source graph changed after preparation'
    )
  }
  for (const [kind, artifact] of Object.entries(prepared.packages)) {
    assert.ok(
      inside(root, artifact.tarball) && inside(root, artifact.unpacked),
      'Tarball/extraction must remain owned'
    )
    assert.equal(
      sha(await readFile(artifact.tarball)),
      artifact.sha256,
      'Packed tarball changed after preparation'
    )
    assert.deepEqual(
      await inventory(artifact.unpacked, undefined, cancellation),
      artifact.files,
      'Packed extraction no longer matches original file inventory'
    )
    const outputDirectories =
      kind === 'react' || kind === 'vue' ? ['dist', 'dist-webgpu'] : ['dist']
    for (const outputDirectory of outputDirectories) {
      const directory = join(
        checkout,
        'packages',
        packageDirectories[kind],
        outputDirectory
      )
      const prefix = outputDirectory + '/'
      const shippedDist = artifact.files
        .filter((file) => file.path.startsWith(prefix))
        .map((file) => ({ ...file, path: file.path.slice(prefix.length) }))
      assert.deepEqual(
        await inventory(directory, undefined, cancellation),
        shippedDist,
        `Current complete public build (${kind}/${outputDirectory}) differs from packed candidate; prepare fresh artifacts`
      )
    }
  }
  assert.equal(prepared.consumers.length, cells.length)
  assert.equal(
    prepared.frameworkConsumers?.length,
    frameworkConsumerCells.length,
    'Missing modern/legacy packed consumers; prepare the complete M8.3 matrix'
  )
  for (const spec of [...cells, ...frameworkConsumerCells]) {
    const cell = [...prepared.consumers, ...prepared.frameworkConsumers].find(
      (item) => item.id === spec.id
    )
    assert.ok(cell, `Missing independent consumer ${spec.id}`)
    for (const [key, value] of Object.entries(spec))
      assert.equal(cell[key], value)
    assert.equal(cell.mode, 'production')
    assert.equal(cell.baseURL, `http://127.0.0.1:${spec.port}`)
    if (!cell.resolutionOnly) assert.equal(cell.launch.cwd, cell.root)
    assert.ok(
      inside(root, cell.root),
      `Consumer escaped owned artifact root: ${cell.root}`
    )
    const selected = Object.fromEntries(
      cell.packageKinds.map((kind) => {
        assert.ok(prepared.packages[kind], `Unknown packed artifact ${kind}`)
        return [kind, prepared.packages[kind]]
      })
    )
    assert.deepEqual(
      await installedEvidence(cell.root, selected, cancellation),
      cell.artifacts.installed,
      `${cell.id}: installed SDK or installer metadata changed`
    )
    if (spec.kind === 'plain') await assertNativeRetirement(cell, cancellation)
    else if (spec.entry)
      await assertFrameworkRetirement(cell, { inventory }, cancellation)
    await assertPackedCanvas(
      cell,
      {
        root,
        toolchain: prepared.evidence.controller,
        prefix: prepared.consumers[0].evidence.isolation.prefix,
      },
      prepared.packages,
      { checkout, inventory, json, sandbox },
      cancellation
    )
    for (const [name, item] of Object.entries(cell.artifacts)) {
      if (
        !item ||
        typeof item !== 'object' ||
        !item.root ||
        !item.files ||
        name === 'dependencies'
      )
        continue
      assert.ok(inside(root, item.root))
      const filter = name === 'inputs' ? consumerInputFilter : () => true
      assert.deepEqual(
        await inventory(item.root, filter, cancellation),
        item.files,
        `Prepared ${cell.id}/${name} inventory changed`
      )
    }
    assert.deepEqual(
      await inventory(
        cell.artifacts.dependencies.root,
        (_path, item) => !item.isSymbolicLink(),
        cancellation
      ),
      cell.artifacts.dependencies.files,
      'Installed dependency inventory changed'
    )
    assert.deepEqual(
      await dependencyLinks(
        cell.artifacts.dependencies.root,
        cancellation,
        !spec.entry
      ),
      cell.artifacts.dependencies.links,
      'Installed dependency resolution links changed'
    )
    for (const artifact of Object.values(cell.artifacts.installed))
      await assertFiles(artifact.root, artifact.files, cancellation)
    assert.equal(
      (await json(cell.artifacts.typeReport, cancellation)).passed,
      true,
      'Stored public compiler matrix did not pass'
    )
    if (!cell.resolutionOnly) {
      assert.equal(cell.launch.command, prepared.evidence.controller.bwrap)
      assert.ok(
        cell.launch.args.includes(checkout) &&
          cell.launch.args.includes('--tmpfs'),
        'Production launch lost checkout-denial sandbox'
      )
    }
    if (spec.kind === 'plain' || spec.kind === 'kit') {
      assert.ok(
        cell.starter,
        `${cell.id}: missing original starter preview; prepare fresh artifacts`
      )
      const snapshot = join(cell.root, '.qualification/starter-build')
      const evidencePath = join(
        cell.root,
        '.qualification/starter-evidence.json'
      )
      assert.equal(cell.artifacts.starter.root, snapshot)
      assert.equal(cell.artifacts.starter.evidence, evidencePath)
      const starterEvidence = await json(evidencePath, cancellation)
      assert.deepEqual(
        starterEvidence.starter,
        cell.starter,
        `${cell.id}: original starter launch/SSR descriptor changed`
      )
      assert.deepEqual(
        starterEvidence.snapshot,
        { root: snapshot, files: cell.artifacts.starter.files },
        `${cell.id}: original starter snapshot identity changed`
      )
      assert.equal(
        starterEvidence.artifacts.root,
        join(cell.root, spec.kind === 'plain' ? 'dist' : 'build')
      )
      assert.deepEqual(
        cell.artifacts.starter.files,
        starterEvidence.artifacts.files,
        `${cell.id}: starter snapshot no longer matches original build`
      )
      assert.ok(
        cell.artifacts.starter.files.some(
          (item) =>
            item.path === (spec.kind === 'plain' ? 'index.html' : 'index.js')
        ),
        `${cell.id}: original starter preview entry is missing`
      )
      assert.deepEqual(
        { check: starterEvidence.check, build: starterEvidence.build },
        cell.evidence.starter,
        `${cell.id}: original starter check/build evidence changed`
      )
      const { ssr, ...preview } = cell.starter
      assert.deepEqual(
        preview,
        nativeStarterPreview(
          {
            root,
            toolchain: prepared.evidence.controller,
            prefix: cell.evidence.isolation.prefix,
          },
          cell,
          await installedPackage(cell.root, 'vite', cancellation)
        ),
        `${cell.id}: starter launch must serve its original snapshot in isolation`
      )
      if (spec.kind === 'plain') {
        assert.ok(ssr, `${cell.id}: missing original compiled starter SSR`)
        assert.equal(ssr.root, join(cell.root, '.qualification/starter-ssr'))
        assert.equal(ssr.entry, join(ssr.root, 'entry.mjs'))
        assert.equal(
          ssr.report,
          join(cell.root, '.qualification/starter-ssr-report.json')
        )
        assert.notEqual(ssr.root, cell.artifacts.ssr.root)
        assert.deepEqual(
          await inventory(ssr.root, undefined, cancellation),
          ssr.files,
          `${cell.id}: original compiled starter SSR bytes changed`
        )
        assert.ok(
          ssr.files.some((item) => item.path === 'entry.mjs'),
          `${cell.id}: original compiled starter SSR entry is missing`
        )
        const report = await json(ssr.report, cancellation)
        assert.equal(report.entry, ssr.entry)
        assert.ok(
          report.graph?.some(
            (part) =>
              part.chunks.some(
                (chunk) =>
                  chunk.type === 'chunk' &&
                  chunk.fileName === 'entry.mjs' &&
                  chunk.bytes > 0
              ) &&
              part.modules.some(
                (module) =>
                  module.id ===
                  join(cell.root, '.qualification/starter-ssr-entry.mjs')
              ) &&
              part.modules.some(
                (module) => module.id === join(cell.root, 'src/App.svelte')
              )
          ),
          `${cell.id}: original starter SSR has no actual entry/App build graph`
        )
      } else {
        assert.equal(
          ssr,
          undefined,
          'Kit starter SSR must use its adapter snapshot'
        )
      }
    }
    if (cell.starter) {
      assert.equal(cell.starter.launch.cwd, cell.root)
      assert.equal(
        cell.starter.launch.command,
        prepared.evidence.controller.bwrap
      )
      assert.ok(
        cell.starter.launch.args.includes(checkout) &&
          cell.starter.launch.args.includes('--tmpfs'),
        'Starter launch lost checkout-denial sandbox'
      )
    }
  }
  assert.equal(
    prepared.originalStarters?.length,
    originalStarterCells.length,
    'Missing unchanged default original starters; prepare the complete candidate'
  )
  for (const spec of originalStarterCells) {
    const cell = prepared.originalStarters.find((item) => item.id === spec.id)
    assert.ok(cell, `Missing original default application ${spec.id}`)
    await assertOriginalStarter(
      cell,
      {
        root,
        toolchain: prepared.evidence.controller,
        prefix: cell.evidence.isolation.prefix,
        cancellation,
      },
      prepared.packages,
      {
        checkout,
        inventory,
        sourceFilter,
        consumerInputFilter,
        assertFiles,
        json,
        exists,
        installedEvidence,
        dependencyLinks,
        sandbox,
        pinPackedManifest,
        inside,
      }
    )
  }
  assert.deepEqual(
    await inventory(
      prepared.evidence.pureNodeCore.root,
      undefined,
      cancellation
    ),
    prepared.evidence.pureNodeCore.files,
    'Pure Node proof inputs changed'
  )
  assert.deepEqual(
    await inventory(
      prepared.evidence.controllers.root,
      undefined,
      cancellation
    ),
    prepared.evidence.controllers.files,
    'Copied qualification controllers changed'
  )
  await measurePreparationUsage(root, cancellation)
  return prepared
}

export async function prepareNativeConsumers(options = {}) {
  const cancellation = preparationCancellation(options.signal)
  let prepared
  try {
    cancellation.check()
    prepared = await prepareWithCancellation(options, cancellation)
    cancellation.check()
    return prepared
  } catch (error) {
    const failure = cancellation.fail(error)
    if (prepared && !options.reuseManifest) {
      // Cover cancellation in the final async return hand-off as well as the
      // manifest write itself. Reused artifacts are never this call's to delete.
      await cancellation.cleanup(async () => {
        await rm(prepared.manifestPath)
        cancellation.ledger.retainedArtifacts.delete(prepared.manifestPath)
      })
      await cancellation.cleanup(async () => {
        const reportPath = join(
          prepared.artifactRoot,
          'preparation-failure.json'
        )
        await putJSON(reportPath, {
          failedAt: new Date().toISOString(),
          ...failureDiagnostic(failure),
          artifactRoot: prepared.artifactRoot,
          manifestPath: prepared.manifestPath,
          resources: prepared.resources,
          cleanupErrors: cancellation.cleanupErrors,
        })
        cancellation.ledger.retainedArtifacts.set(reportPath, {
          kind: 'failure-report',
          path: reportPath,
        })
      })
    }
    throw failure
  } finally {
    cancellation.dispose()
    await cancellation.ledger.report(
      options.onCleanup,
      cancellation.cleanupFailure
    )
    cancellation.check()
  }
}

async function prepareWithCancellation(options, cancellation) {
  if (options.reuseManifest) {
    const prepared = await cancellation.step(() =>
      loadWithCancellation(options.reuseManifest, cancellation)
    )
    cancellation.ledger.retainedArtifacts.set(prepared.artifactRoot, {
      kind: 'artifact-root',
      path: prepared.artifactRoot,
    })
    cancellation.ledger.retainedArtifacts.set(prepared.manifestPath, {
      kind: 'prepared-manifest',
      path: prepared.manifestPath,
    })
    if (options.artifactRoot)
      assert.equal(
        absolute(options.artifactRoot, 'artifactRoot'),
        prepared.artifactRoot
      )
    if (options.manifestPath)
      assert.equal(
        absolute(options.manifestPath, 'manifestPath'),
        prepared.manifestPath
      )
    cancellation.check()
    return prepared
  }
  const artifactRoot = options.artifactRoot
    ? absolute(options.artifactRoot, 'artifactRoot')
    : join('/var/tmp', 'shadergradient-native-f26-' + randomUUID())
  const manifestPath = options.manifestPath
    ? absolute(options.manifestPath, 'manifestPath')
    : join(artifactRoot, 'prepared-native-consumers.json')
  const checkoutRoot = await cancellation.fs.realpath(checkout)
  assert.ok(
    !inside(checkoutRoot, artifactRoot) && !inside(artifactRoot, checkoutRoot),
    'Artifact root must be outside checkout discovery'
  )
  assert.ok(
    !['/', '/tmp', '/var/tmp', homedir()].includes(artifactRoot),
    'Refusing unscoped artifact root'
  )
  assert.ok(
    !inside(checkoutRoot, manifestPath),
    'Do not write preparation evidence over checkout files'
  )
  assert.ok(
    !inside(manifestPath, artifactRoot),
    'Manifest cannot contain the artifact root'
  )
  assert.ok(
    !inside(join(artifactRoot, marker), manifestPath),
    'Manifest cannot replace or descend into the ownership marker'
  )
  await assertPlainDestination(artifactRoot, 'directory', true, cancellation)
  await assertPlainDestination(manifestPath, 'absent', true, cancellation)
  await cancellation.step(() => mkdir(artifactRoot, { recursive: true }))
  assert.equal(
    await cancellation.step(() => realpath(artifactRoot)),
    artifactRoot,
    'Use a canonical artifact root, not a symlink into another ownership boundary'
  )
  assert.equal(
    (await cancellation.step(() => readdir(artifactRoot))).length,
    0,
    'Fresh preparation requires an empty owned artifact root; use --reuse-manifest for prepared artifacts'
  )
  const resources = {
    owner,
    cleanup: `Remove only the owned directory ${artifactRoot}${
      inside(artifactRoot, manifestPath)
        ? ''
        : ` and owned manifest ${manifestPath}`
    } after all declared production servers have stopped; retain shared Bun/browser caches.`,
    budgetBytes,
  }
  // Register ownership and exact cleanup before acquiring packages or consumers.
  cancellation.check()
  await cancellation.trackFilesystem(() =>
    writeFile(
      join(artifactRoot, marker),
      JSON.stringify(
        {
          ...resources,
          artifactRoot,
          manifestPath,
          createdAt: new Date().toISOString(),
        },
        null,
        2
      ) + '\n',
      { flag: 'wx' }
    )
  )
  cancellation.ledger.retainedArtifacts.set(artifactRoot, {
    kind: 'artifact-root',
    path: artifactRoot,
  })
  cancellation.check()
  const filesystem = await cancellation.step(() => statfs(artifactRoot))
  assert.notEqual(
    Number(filesystem.type),
    0x01021994,
    'Artifact root must be disk-backed, not tmpfs'
  )
  await cancellation.step(() => mkdir(join(artifactRoot, 'logs')))
  let manifestOwned = false
  try {
    const controller = await cancellation.step(() =>
      tools(cancellation, artifactRoot)
    )
    const ctx = await cancellation.step(() =>
      context(artifactRoot, controller, cancellation)
    )
    const candidate = await cancellation.step(() => inputIdentity(cancellation))
    const core = await cancellation.step(() => pack(ctx, 'core'))
    const three = await cancellation.step(() => pack(ctx, 'three'))
    const native = await cancellation.step(() => pack(ctx, 'native'))
    const react = await cancellation.step(() => pack(ctx, 'react'))
    const vue = await cancellation.step(() => pack(ctx, 'vue'))
    const nativeManifest = await cancellation.step(() =>
      json(join(native.unpacked, 'package.json'), cancellation)
    )
    assert.equal(
      nativeManifest.dependencies?.[core.name],
      `^${core.version}`,
      'Native artifact must resolve its public workspace:^ dependency to the actual packed core version'
    )
    assert.equal(
      nativeManifest.dependencies?.[three.name],
      `^${three.version}`,
      'Native artifact must resolve its public Three workspace dependency'
    )
    const threeManifest = await cancellation.step(() =>
      json(join(three.unpacked, 'package.json'), cancellation)
    )
    assert.equal(
      threeManifest.dependencies?.[core.name],
      `^${core.version}`,
      'Three artifact must resolve its public Core workspace dependency'
    )
    assert.equal(
      Object.keys(
        (
          await cancellation.step(() =>
            json(join(core.unpacked, 'package.json'), cancellation)
          )
        ).dependencies ?? {}
      ).length,
      0,
      'Pure core acquired runtime dependencies'
    )
    const packages = { core, three, native, react, vue }
    const graphPath = join(artifactRoot, 'package-build-graphs.json')
    await cancellation.step(() =>
      putJSON(
        graphPath,
        {
          schemaVersion: 1,
          candidateFingerprint: candidate.fingerprint,
          graphs: Object.values(packages).flatMap(
            (artifact) => artifact.buildGraphs
          ),
        },
        cancellation,
        { flag: 'wx' }
      )
    )
    const packageBuildGraphs = {
      path: graphPath,
      sha256: sha(await cancellation.fs.readFile(graphPath)),
    }
    await cancellation.step(() =>
      assertFrameworkArtifacts(packages, { json }, cancellation)
    )
    const pure = await cancellation.step(() => pureNodeCore(ctx, core))
    const typesRoot = join(artifactRoot, 'controllers/public-types')
    await cancellation.step(() =>
      copySources(join(checkout, 'tests/svelte/types'), typesRoot, cancellation)
    )
    const consumers = []
    const frameworkConsumers = []
    const frameworkAPI = {
      checkout,
      json,
      putJSON,
      exists,
      copySources,
      inventory,
      sourceFilter,
      consumerInputFilter,
      bun,
      run,
      sandbox,
      pinPackedManifest,
      assertFiles,
      inside,
      installedEvidence,
      dependencyLinks,
      rawFilesystem,
    }
    // Stage all four default applications before placing any matrix fixtures.
    // Each owns its own relative SDK packs, manager lock and relocated install.
    const originalStarters = []
    for (const spec of originalStarterCells)
      originalStarters.push(
        await cancellation.step(() =>
          prepareOriginalStarter(ctx, spec, packages, frameworkAPI)
        )
      )
    for (const spec of cells)
      consumers.push(
        await cancellation.step(() =>
          prepareCell(ctx, spec, { core, three, native }, typesRoot)
        )
      )
    for (const spec of frameworkConsumerCells)
      frameworkConsumers.push(
        await cancellation.step(() =>
          prepareFrameworkConsumer(ctx, spec, packages, frameworkAPI)
        )
      )
    assert.deepEqual(
      candidate,
      await cancellation.step(() => inputIdentity(cancellation)),
      'Candidate changed during preparation; discard partial evidence and prepare again'
    )
    const prepared = {
      schemaVersion: 2,
      artifactRoot,
      manifestPath,
      candidate,
      packages,
      packageBuildGraphs,
      consumers,
      frameworkConsumers,
      originalStarters,
      evidence: {
        createdAt: new Date().toISOString(),
        controller,
        identityScope:
          'Preparation candidate only: runtime-only verifier changes may reuse validated unchanged artifacts. Final F31 integrated qualification must separately fingerprint the runtime verifier and browser specifications together with this candidate.',
        pureNodeCore: pure,
        installedPeers: ctx.installedPeerChecks,
        controllers: {
          root: typesRoot,
          files: await cancellation.step(() =>
            inventory(typesRoot, undefined, cancellation)
          ),
        },
        isolation:
          'Actual install/check/build/probes in bubblewrap with the entire checkout hidden',
        budgetUsedBytes: await cancellation.step(() =>
          measurePreparationUsage(artifactRoot, cancellation)
        ),
      },
      resources,
    }
    await assertPlainDestination(manifestPath, 'absent', true, cancellation)
    await cancellation.step(() =>
      mkdir(dirname(manifestPath), { recursive: true })
    )
    await assertPlainDestination(
      dirname(manifestPath),
      'directory',
      false,
      cancellation
    )
    const serialized = JSON.stringify(prepared, null, 2) + '\n'
    cancellation.check()
    // Do not put open() behind a post-acquisition checkpoint: even a late abort
    // must first receive the handle and record this exact file's ownership.
    const manifestRelease = cancellation.ledger.register(
      'file-handle',
      manifestPath
    )
    let manifest
    try {
      manifest = await cancellation.trackFilesystem(() =>
        open(manifestPath, 'wx')
      )
    } catch (error) {
      manifestRelease.status = 'released'
      throw error
    }
    manifestRelease.acquired = true
    manifestOwned = true
    cancellation.ledger.retainedArtifacts.set(manifestPath, {
      kind: 'prepared-manifest',
      path: manifestPath,
    })
    try {
      cancellation.check()
      await cancellation.step(() =>
        cancellation.trackFilesystem(() => manifest.writeFile(serialized))
      )
    } finally {
      // Closing is unconditional, including abort/write failure, and cannot
      // replace the first failure (even a falsy/primitive/frozen reason).
      await cancellation.cleanup(async () => {
        await manifest.close()
        manifestRelease.closed = true
        manifestRelease.status = 'released'
      })
    }
    cancellation.check()
    // Fresh and reused callers receive the same persisted JSON representation;
    // optional diagnostic fields must not survive only as in-memory undefined.
    return JSON.parse(serialized)
  } catch (error) {
    const failure = cancellation.fail(error)
    // Exclusive open establishes ownership before write/close can fail.
    // EEXIST never sets this flag and must never remove the caller's file.
    if (manifestOwned) {
      try {
        await cancellation.trackFilesystem(async () => {
          await assertPlainDestination(manifestPath, 'file', false)
          await rm(manifestPath)
        })
        cancellation.ledger.retainedArtifacts.delete(manifestPath)
      } catch (cleanupError) {
        cancellation.cleanupFailure(cleanupError)
      }
    }
    try {
      const diagnostic = join(artifactRoot, 'preparation-failure.json')
      const diagnosticPath =
        manifestPath === diagnostic
          ? join(artifactRoot, 'preparation-failure-details.json')
          : diagnostic
      await cancellation.trackFilesystem(() =>
        putJSON(
          diagnosticPath,
          {
            failedAt: new Date().toISOString(),
            ...failureDiagnostic(failure),
            artifactRoot,
            manifestPath,
            resources,
            cleanupErrors: cancellation.cleanupErrors,
          },
          undefined,
          { flag: 'wx' }
        )
      )
      cancellation.ledger.retainedArtifacts.set(diagnosticPath, {
        kind: 'failure-report',
        path: diagnosticPath,
      })
    } catch (diagnosticError) {
      // Failed diagnostics must never replace an Error, DOMException, or
      // primitive abort reason supplied by the caller.
      cancellation.cleanupFailure(diagnosticError)
    }
    throw failure
  }
}

async function main() {
  const abort = new AbortController()
  const onSignal = (signal) => {
    if (abort.signal.aborted) return
    const error = interruption(signal)
    process.exitCode = error.exitCode
    abort.abort(error)
  }
  const onSIGINT = () => onSignal('SIGINT')
  const onSIGTERM = () => onSignal('SIGTERM')
  process.on('SIGINT', onSIGINT)
  process.on('SIGTERM', onSIGTERM)
  try {
    await executeMain(abort.signal)
  } finally {
    process.removeListener('SIGINT', onSIGINT)
    process.removeListener('SIGTERM', onSIGTERM)
  }
}

async function executeMain(signal) {
  const options = { signal }
  let prepareOnly = false
  const flags = new Map([
    ['--artifact-root', 'artifactRoot'],
    ['--manifest', 'manifestPath'],
    ['--reuse-manifest', 'reuseManifest'],
  ])
  for (let index = 2; index < process.argv.length; index++) {
    const flag = process.argv[index]
    if (flag === '--prepare-only') {
      prepareOnly = true
      continue
    }
    if (flag === '--help') {
      console.log(
        'node tests/svelte/package-consumers.mjs [--prepare-only] [--artifact-root ABSOLUTE] [--manifest ABSOLUTE] [--reuse-manifest ABSOLUTE]\nOne fresh Core/Three/native/React/Vue build+pack transaction; four native current/lower cells plus modern React/Vue starters and isolated legacy roots. Actual independent installs, public positive/negative types/exports, starter/production/SSR/minimal builds, restored failure probes, then parent-owned browser verification. --prepare-only starts no servers/browsers. Missing selected /webgpu providers or modern starters fail, never skip. Reuse validates candidate, tarballs, exact installed/output/config/report inventories and toolchain. Owned artifacts and cleanup instructions remain in the manifest.'
      )
      console.log(
        '\nPreparation identity excludes runtime-only verifier changes. Final qualification MUST use fingerprintPackedConsumerVerification(prepared) before and after browser execution, and retain that current full source/verifier identity with its results.'
      )
      return
    }
    const key = flags.get(flag)
    assert.ok(key, `Unknown option ${flag}; use --help`)
    const value = process.argv[++index]
    assert.ok(value && !value.startsWith('--'), `Missing value for ${flag}`)
    options[key] = absolute(value, flag)
  }
  const prepared = await prepareNativeConsumers(options)
  signal.throwIfAborted()
  let verification
  if (!prepareOnly) {
    // Deliberately dynamic: browser facade imports this module without a TLA cycle.
    const runtime = await import('../browser/prepare-svelte.mjs')
    assert.equal(
      typeof runtime.verifyPreparedFrameworkConsumers,
      'function',
      'M8.2 runtime integration is not landed: export verifyPreparedFrameworkConsumers(prepared, { signal }) and exercise prepared.frameworkConsumers plus their real starter launches. Native-only verification cannot accept the packed modern matrix.'
    )
    signal.throwIfAborted()
    const inputs = await fingerprintPackedConsumerVerification(prepared, {
      signal,
    })
    const native = await runtime.verifyPreparedNativeConsumers(prepared, {
      signal,
    })
    const frameworks = await runtime.verifyPreparedFrameworkConsumers(
      prepared,
      { signal }
    )
    assert.deepEqual(
      await fingerprintPackedConsumerVerification(prepared, { signal }),
      inputs,
      'Verification inputs changed during packed-consumer runtime execution'
    )
    verification = { inputs, native, frameworks }
  }
  signal.throwIfAborted()
  process.stdout.write(
    JSON.stringify(
      {
        manifestPath: prepared.manifestPath,
        candidate: prepared.candidate.fingerprint,
        packages: Object.fromEntries(
          Object.entries(prepared.packages).map(([kind, value]) => [
            kind,
            {
              name: value.name,
              version: value.version,
              tarball: value.tarball,
              sha256: value.sha256,
            },
          ])
        ),
        consumers: prepared.consumers.map(({ id, root, baseURL, launch }) => ({
          id,
          root,
          baseURL,
          launch,
        })),
        frameworkConsumers: prepared.frameworkConsumers.map(
          ({
            id,
            root,
            baseURL,
            launch,
            starter,
            resolutionOnly,
            runtimeContract,
          }) => ({
            id,
            root,
            baseURL,
            launch,
            starter,
            resolutionOnly,
            runtimeContract,
          })
        ),
        originalStarters: prepared.originalStarters.map(
          ({
            id,
            framework,
            kind,
            root,
            baseURL,
            launch,
            sourceManifestSHA256,
            lock,
            packedArtifacts,
            runtimeContract,
          }) => ({
            id,
            framework,
            kind,
            root,
            baseURL,
            launch,
            sourceManifestSHA256,
            lock,
            packedArtifacts,
            runtimeContract,
          })
        ),
        ...(verification ? { verification } : {}),
      },
      null,
      2
    ) + '\n'
  )
}

function printFailure(
  error,
  label = 'Native consumer verification failed',
  seen = new Set()
) {
  if (error && typeof error === 'object') {
    if (seen.has(error)) return
    seen.add(error)
  }
  const diagnostic = failureDiagnostic(error)
  console.error(`${label}: ${diagnostic.stack ?? diagnostic.message}`)
  if (error?.reportPath)
    console.error(`Actual packed runtime failure evidence: ${error.reportPath}`)
  const report = error?.report
  if (report?.error)
    console.error(`Original verification report error: ${report.error}`)
  if (report?.interruptedFailure)
    console.error(
      `Verification failure before interruption: ${report.interruptedFailure}`
    )
  for (const consumer of report?.consumers ?? []) {
    if (consumer.error)
      console.error(
        `Original consumer failure (${consumer.id ?? 'unidentified'}): ${
          consumer.error
        }`
      )
  }
  if (error?.cause) printFailure(error.cause, 'Caused by', seen)
  if (Array.isArray(error?.errors)) {
    for (const [index, nested] of error.errors.entries())
      printFailure(nested, `Aggregate failure ${index + 1}`, seen)
  }
}
if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  main().catch((error) => {
    printFailure(error)
    process.exitCode ||= error?.exitCode ?? 1
  })
}

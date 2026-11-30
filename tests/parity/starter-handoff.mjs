// Stage ORIGINAL starters, before matrix pins or fixture replacement. The parent
// owns cleanup registration and every package-manager/runtime qualification.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import {
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  writeFile,
} from 'node:fs/promises'
import {
  basename,
  dirname,
  isAbsolute,
  join,
  parse,
  relative,
  resolve,
  sep,
} from 'node:path'

const roles = ['core', 'engine', 'adapter']
const maxArtifactBytes = 64 * 1024 * 1024 // Aggregate budget for exactly three packs.
const maxTextBytes = 1024 * 1024
const artifactDirectory = '.qualification/artifacts'
const provenanceFile = '.qualification/starter-handoff.json'
// These files are source references only, never inputs to consumer installation.
export const starterSourceReferenceFiles = {
  'bun.lock': { kind: 'lock', format: 'bun-text' },
  'bun.lockb': { kind: 'lock', format: 'bun-binary' },
  'pnpm-lock.yaml': { kind: 'lock', format: 'pnpm-yaml' },
  'package-lock.json': { kind: 'lock', format: 'npm-package-lock-json' },
  'npm-shrinkwrap.json': { kind: 'lock', format: 'npm-shrinkwrap-json' },
  'yarn.lock': { kind: 'lock', format: 'yarn-lock' },
  'pnpm-workspace.yaml': {
    kind: 'configuration',
    format: 'pnpm-workspace-yaml',
  },
}

function contains(root, path) {
  const offset = relative(root, path)
  return (
    offset === '' ||
    (!isAbsolute(offset) && offset !== '..' && !offset.startsWith(`..${sep}`))
  )
}

function absolute(path, label) {
  assert.ok(
    typeof path === 'string' && path.length > 0,
    `${label} must be a nonempty path`
  )
  return resolve(path)
}

// Reject symlink components, not just a final-file symlink. Do not silently
// canonicalize a boundary that could redirect a write into someone else's tree.
async function plainPath(path, check) {
  let current = parse(path).root
  let info = await lstat(current)
  for (const part of path.slice(current.length).split(sep).filter(Boolean)) {
    check()
    assert.ok(info.isDirectory(), `Not a directory: ${current}`)
    current = join(current, part)
    info = await lstat(current)
    assert.ok(
      !info.isSymbolicLink(),
      `Symlink boundary is not allowed: ${current}`
    )
  }
  assert.equal(await realpath(path), path, `Noncanonical path: ${path}`)
  check()
  return info
}

async function optionalStat(path, check) {
  check()
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return undefined
    throw error
  }
}

async function textFile(path, check) {
  const info = await plainPath(path, check)
  assert.ok(
    info.isFile() && info.size <= maxTextBytes,
    `Missing or oversized text file: ${path}`
  )
  const input = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const before = await input.stat()
    assert.ok(
      before.isFile() && before.size <= maxTextBytes,
      `Invalid text file: ${path}`
    )
    const bytes = Buffer.allocUnsafe(before.size + 1)
    let length = 0
    while (length < bytes.length) {
      check()
      const { bytesRead } = await input.read(
        bytes,
        length,
        bytes.length - length,
        null
      )
      if (bytesRead === 0) break
      length += bytesRead
    }
    const after = await input.stat()
    check()
    assert.ok(
      length === before.size &&
        after.size === before.size &&
        before.mtimeMs === after.mtimeMs &&
        before.ctimeMs === after.ctimeMs,
      `Text file changed while reading: ${path}`
    )
    return bytes.subarray(0, length)
  } finally {
    await input.close()
  }
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

// Bounded memory, no unawaited streams/listeners. Close both handles before an
// abort/failure can reach the parent's resource owner, retaining partial bytes.
async function hashFile(
  path,
  { buffer, check, limit, destination, gzip = false }
) {
  check()
  await plainPath(path, check)
  const input = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const before = await input.stat()
    assert.ok(
      before.isFile() && before.size >= (gzip ? 3 : 0) && before.size <= limit,
      `Invalid file size/type: ${path}`
    )
    let output
    try {
      if (destination) output = await open(destination, 'wx', 0o644)
      const hash = createHash('sha256')
      let bytes = 0
      while (true) {
        check()
        const { bytesRead } = await input.read(buffer, 0, buffer.length, null)
        check()
        if (bytesRead === 0) break
        if (gzip && bytes === 0) {
          assert.ok(
            bytesRead >= 3 &&
              buffer[0] === 0x1f &&
              buffer[1] === 0x8b &&
              buffer[2] === 8,
            `Not a gzip SDK tarball: ${path}`
          )
        }
        bytes += bytesRead
        assert.ok(bytes <= limit, `File grew past its budget: ${path}`)
        hash.update(buffer.subarray(0, bytesRead))
        if (output) {
          let written = 0
          while (written < bytesRead) {
            check()
            const result = await output.write(
              buffer,
              written,
              bytesRead - written,
              null
            )
            assert.ok(
              result.bytesWritten > 0,
              `Incomplete artifact write: ${destination}`
            )
            written += result.bytesWritten
          }
        }
      }
      const after = await input.stat()
      assert.ok(
        before.size === bytes &&
          after.size === bytes &&
          before.mtimeMs === after.mtimeMs &&
          before.ctimeMs === after.ctimeMs,
        `File changed while staging: ${path}`
      )
      check()
      return { sha256: hash.digest('hex'), bytes }
    } finally {
      await output?.close()
    }
  } finally {
    await input.close()
  }
}

async function copiedFiles(root, source, hashOptions) {
  const files = []
  async function visit(directory) {
    hashOptions.check()
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      hashOptions.check()
      const path = join(directory, entry.name)
      const local = relative(root, path)
      assert.ok(contains(root, path), `Copied path escapes starter: ${local}`)
      const info = await lstat(path)
      assert.ok(
        !info.isSymbolicLink(),
        `Copied source must not contain symlinks: ${local}`
      )
      if (info.isDirectory()) {
        assert.notEqual(
          local,
          '.qualification',
          'Original starter contains reserved .qualification output'
        )
        assert.notEqual(
          entry.name,
          'node_modules',
          'copySources must use the existing source-only filter'
        )
        await visit(path)
      } else {
        assert.ok(info.isFile(), `Unsupported copied source entry: ${local}`)
        const original = join(source, local)
        const copied = await hashFile(path, hashOptions)
        const initial = await hashFile(original, hashOptions)
        assert.deepEqual(
          copied,
          initial,
          `copySources changed original starter bytes: ${local}`
        )
        files.push({ path: local.split(sep).join('/'), ...copied })
      }
    }
  }
  await visit(root)
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

/**
 * Parent must register outputRoot for cleanup BEFORE calling, and its parent
 * directory must already exist. outputRoot itself must not exist (even empty).
 *
 * copySources(source, destination, cancellation) is the parent's existing
 * source-filtered copier; cancellation exposes check() and signal. It MUST await
 * all its filesystem work. pinManifest is the synchronous
 * pinPackedManifest(manifest, overrides), passed in to avoid import cycles.
 *
 * artifacts is exactly {core, engine, adapter}: {name, path, sha256}. Returned
 * artifact.path and sourceReferences[].snapshotPath are bundle-relative POSIX
 * paths. Original source locks/configuration are archived byte-for-byte, never
 * consumed as install inputs. provenancePath is absolute for the caller.
 * Optional sourceFramework is an evidence label only.
 * With captureSourceReferences disabled, the caller must omit the unused
 * source lock/workspace files. No archived references enter that build view.
 *
 * No locks are generated or qualified here. On error, partialOwnedOutput is the
 * acquired root or null; nothing is deleted and all started IO has settled.
 */
export async function stageStarterHandoff({
  sourceRoot,
  outputRoot,
  artifacts,
  copySources,
  pinManifest,
  signal,
  sourceFramework,
  captureSourceReferences = true,
}) {
  let root
  let owned = false
  const check = () => signal?.throwIfAborted()
  check.signal = signal
  try {
    check()
    assert.equal(typeof copySources, 'function', 'copySources is required')
    assert.equal(typeof pinManifest, 'function', 'pinManifest is required')
    assert.equal(typeof captureSourceReferences, 'boolean')
    if (sourceFramework !== undefined) {
      assert.ok(
        typeof sourceFramework === 'string' &&
          sourceFramework.length > 0 &&
          sourceFramework.length <= 128,
        'Invalid sourceFramework label'
      )
    }
    const source = absolute(sourceRoot, 'sourceRoot')
    root = absolute(outputRoot, 'outputRoot')
    assert.ok(
      !contains(source, root) && !contains(root, source),
      'Starter source and output must not overlap'
    )
    assert.ok(
      (await plainPath(source, check)).isDirectory(),
      'sourceRoot must be a directory'
    )
    assert.ok(
      (await plainPath(dirname(root), check)).isDirectory(),
      'outputRoot parent must already exist'
    )
    assert.equal(
      await optionalStat(root, check),
      undefined,
      'outputRoot must be fresh; existing targets are never reused or deleted'
    )
    assert.deepEqual(
      Object.keys(artifacts ?? {}).sort(),
      [...roles].sort(),
      'Exactly core, engine, and adapter packs are required'
    )

    const inputs = {}
    let totalBytes = 0
    const paths = new Set()
    for (const role of roles) {
      check()
      const artifact = artifacts[role]
      const expected =
        role === 'core'
          ? '@shadergradient/core'
          : role === 'engine'
            ? '@shadergradient/three'
            : undefined
      assert.ok(
        artifact &&
          (expected
            ? artifact.name === expected
            : /^@shadergradient\/(react|vue|svelte)$/.test(artifact.name)),
        `Incorrect public SDK package for ${role}`
      )
      assert.match(
        artifact.sha256,
        /^[a-fA-F0-9]{64}$/,
        `Invalid SHA256 for ${role}`
      )
      const path = absolute(artifact.path, `${role}.path`)
      assert.ok(
        !contains(root, path),
        'Input artifacts must not come from the new output'
      )
      assert.ok(!paths.has(path), 'Each SDK role requires its own pack')
      paths.add(path)
      const filename = basename(path)
      assert.match(
        filename,
        /^[A-Za-z0-9][A-Za-z0-9._-]*\.tgz$/,
        `Unsafe SDK tarball filename: ${filename}`
      )
      const info = await plainPath(path, check)
      assert.ok(
        info.isFile() && info.size > 0,
        `Missing or non-file SDK pack: ${path}`
      )
      totalBytes += info.size
      assert.ok(
        totalBytes <= maxArtifactBytes,
        'Three SDK packs exceed the 64 MiB aggregate budget'
      )
      inputs[role] = {
        name: artifact.name,
        path,
        sha256: artifact.sha256.toLowerCase(),
        bytes: info.size,
        filename,
      }
    }

    const manifestBytes = await textFile(join(source, 'package.json'), check)
    const manifest = JSON.parse(manifestBytes.toString('utf8'))
    for (const { name } of Object.values(inputs)) {
      const declaration =
        manifest.dependencies?.[name] ??
        manifest.devDependencies?.[name] ??
        manifest.optionalDependencies?.[name]
      assert.ok(
        typeof declaration === 'string' &&
          !/^(?:file|link|workspace):/.test(declaration),
        `Original starter must declare the matching public SDK package: ${name}`
      )
    }
    const originalManifestSHA256 = sha256(manifestBytes)
    const sourceReferencePaths = []
    if (captureSourceReferences) {
      for (const file of Object.keys(starterSourceReferenceFiles)) {
        const info = await optionalStat(join(source, file), check)
        if (info) {
          assert.ok(
            info.isFile() && !info.isSymbolicLink(),
            `Invalid original starter source reference: ${file}`
          )
          sourceReferencePaths.push(file)
        }
      }
    }

    check()
    await mkdir(root) // Exclusive acquisition; never merge into an existing tree.
    owned = true
    check()
    await copySources(source, root, { signal, check })
    check()
    await plainPath(root, check)
    const buffer = Buffer.allocUnsafe(64 * 1024)
    const hashOptions = { buffer, check, limit: maxArtifactBytes }
    const originals = await copiedFiles(root, source, hashOptions)
    const originalFiles = new Map(originals.map((file) => [file.path, file]))
    assert.equal(
      originalFiles.get('package.json')?.sha256,
      originalManifestSHA256,
      'copySources omitted or changed the original manifest'
    )
    for (const file of sourceReferencePaths)
      assert.ok(
        originalFiles.has(file),
        `copySources omitted the original source reference: ${file}`
      )
    if (!captureSourceReferences)
      for (const file of Object.keys(starterSourceReferenceFiles))
        assert.ok(
          !originalFiles.has(file),
          `Historical source reference became a build input: ${file}`
        )

    check()
    await mkdir(join(root, '.qualification'))
    await mkdir(join(root, artifactDirectory))
    await writeFile(
      join(root, '.qualification/original-package.json'),
      manifestBytes,
      {
        flag: 'wx',
        signal,
      }
    )
    await mkdir(join(root, '.qualification/source-reference'))
    const sourceReferences = []
    for (const path of sourceReferencePaths) {
      check()
      const snapshotPath = `.qualification/source-reference/${path}`
      await rename(join(root, path), join(root, snapshotPath))
      const original = originalFiles.get(path)
      assert.deepEqual(
        await hashFile(join(root, snapshotPath), hashOptions),
        { sha256: original.sha256, bytes: original.bytes },
        `Archived original source reference changed: ${path}`
      )
      sourceReferences.push({
        ...original,
        ...starterSourceReferenceFiles[path],
        snapshotPath,
        status: 'historical-reference-only-not-executed',
      })
    }
    const staged = {}
    const overrides = {}
    for (const role of roles) {
      const input = inputs[role]
      const local = `${artifactDirectory}/${input.sha256}-${input.filename}`
      const destination = join(root, local)
      const measured = await hashFile(input.path, {
        ...hashOptions,
        limit: input.bytes,
        destination,
        gzip: true,
      })
      assert.equal(
        measured.sha256,
        input.sha256,
        `SDK pack SHA256 mismatch: ${role}`
      )
      assert.equal(
        measured.bytes,
        input.bytes,
        `SDK pack size changed: ${role}`
      )
      assert.deepEqual(
        await hashFile(destination, hashOptions),
        measured,
        `Staged SDK pack differs: ${role}`
      )
      staged[role] = { name: input.name, path: local, ...measured }
      overrides[input.name] = `file:./${local}`
    }

    check()
    const overlay = pinManifest(manifest, overrides)
    assert.equal(
      overlay,
      manifest,
      'pinManifest must mutate and return the manifest synchronously'
    )
    assert.equal(overlay.packageManager, 'bun@1.4.4')
    assert.equal(overlay.pnpm, undefined)
    for (const [name, target] of Object.entries(overrides))
      assert.equal(overlay.overrides[name], target)
    const overlayBytes = JSON.stringify(overlay, null, 2) + '\n'
    await writeFile(join(root, 'package.json'), overlayBytes, { signal })
    const provenancePath = join(root, provenanceFile)
    const provenance = {
      schemaVersion: 3,
      mode: 'local-packed-overlay',
      status: 'staged-unqualified',
      ...(sourceFramework === undefined ? {} : { sourceFramework }),
      originalManifest: {
        path: 'package.json',
        snapshotPath: '.qualification/original-package.json',
        ...(manifest.name === undefined ? {} : { name: manifest.name }),
        ...(manifest.version === undefined
          ? {}
          : { version: manifest.version }),
        sha256: originalManifestSHA256,
        bytes: manifestBytes.length,
      },
      manifest: {
        path: 'package.json',
        overlaySHA256: sha256(overlayBytes),
        packageManager: 'bun@1.4.4',
      },
      artifacts: staged,
      overrides,
      originalFiles: originals,
      sourceReferences,
      qualification: {
        lockGeneration: 'pending-parent-package-manager',
        relocation: 'pending-parent-verification',
        registryPublicationClaimed: false,
      },
    }
    check()
    await writeFile(
      provenancePath,
      JSON.stringify(provenance, null, 2) + '\n',
      { flag: 'wx', signal }
    )
    check()
    return {
      root,
      overrides,
      artifacts: staged,
      originalManifestSHA256,
      sourceReferences,
      provenancePath,
    }
  } catch (cause) {
    const retained = owned ? root : null
    const error = new Error(
      `Starter handoff failed${
        retained
          ? `; partial owned output retained at ${retained}`
          : '; no output acquired'
      }: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause }
    )
    error.code = signal?.aborted
      ? 'ABORT_ERR'
      : (cause?.code ?? 'ERR_STARTER_HANDOFF')
    error.partialOwnedOutput = retained
    throw error
  }
}

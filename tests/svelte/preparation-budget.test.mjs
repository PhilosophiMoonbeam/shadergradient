import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import {
  loadPreparedNativeConsumers,
  measurePreparationUsage,
  prepareNativeConsumers,
} from './package-consumers.mjs'

async function fixture(t) {
  const base = await fs.mkdtemp('/var/tmp/shadergradient-preparation-budget-')
  const root = join(base, 'owned')
  const restore = []
  t.after(async () => {
    for (const action of restore) await action()
    await fs.rm(base, { recursive: true, force: true })
  })
  await fs.mkdir(root)
  return { base, root, restore }
}

// Observe real directory discovery, then make a real filesystem change before
// the scanner's following operation. No filesystem result/error is fabricated.
function afterDiscovery(root, action) {
  let observed = false
  return {
    get observed() {
      return observed
    },
    fs: {
      ...fs,
      async readdir(path, options) {
        const entries = await fs.readdir(path, options)
        if (path === root) {
          assert.equal(observed, false)
          observed = true
          await action()
        }
        return entries
      },
    },
  }
}

test('live budget tolerates a discovered descendant directory being removed', async (t) => {
  const { root } = await fixture(t)
  const transient = join(root, '.shadergradient-types-transient')
  await fs.mkdir(join(transient, 'source-canvas-density'), { recursive: true })
  await fs.writeFile(join(transient, 'source-canvas-density/input'), 'retired')
  await fs.writeFile(join(root, 'survivor'), 'kept!')
  const cancellation = afterDiscovery(root, () =>
    fs.rm(transient, { recursive: true })
  )
  assert.equal(await measurePreparationUsage(root, cancellation), 5)
  assert.equal(cancellation.observed, true)
})

test('live budget tolerates a discovered descendant file being removed', async (t) => {
  const { root } = await fixture(t)
  const transient = join(root, 'transient')
  await fs.writeFile(transient, 'retired')
  await fs.writeFile(join(root, 'survivor'), 'kept!')
  const cancellation = afterDiscovery(root, () => fs.unlink(transient))
  assert.equal(await measurePreparationUsage(root, cancellation), 5)
  assert.equal(cancellation.observed, true)
})

test('live budget counts temporary type directories that remain present', async (t) => {
  const { root } = await fixture(t)
  const transient = join(root, '.shadergradient-types-present')
  await fs.mkdir(transient)
  await fs.writeFile(join(transient, 'input'), 'tracked')
  await fs.writeFile(join(root, 'survivor'), 'kept!')
  assert.equal(await measurePreparationUsage(root), 12)
})

test('live budget sums concurrent regular files without lost updates', async (t) => {
  const { root } = await fixture(t)
  let expected = 0
  for (let index = 0; index < 70; index++) {
    const size = index * 7 + 1
    expected += size
    await fs.writeFile(join(root, `payload-${index}`), Buffer.alloc(size))
  }
  assert.equal(await measurePreparationUsage(root), expected)
})

test('live budget rejects an initially missing root', async (t) => {
  const { root } = await fixture(t)
  await fs.rmdir(root)
  await assert.rejects(measurePreparationUsage(root), {
    code: 'ENOENT',
    path: root,
  })
})

test('live budget rejects root removal after discovery', async (t) => {
  const { root } = await fixture(t)
  await fs.writeFile(join(root, 'payload'), 'retired')
  const cancellation = afterDiscovery(root, () =>
    fs.rm(root, { recursive: true })
  )
  await assert.rejects(measurePreparationUsage(root, cancellation), {
    code: 'ENOENT',
    path: root,
  })
  assert.equal(cancellation.observed, true)
})

test('live budget rejects replacement of the owned root directory', async (t) => {
  const { base, root } = await fixture(t)
  await fs.writeFile(join(root, 'payload'), 'original')
  const cancellation = afterDiscovery(root, async () => {
    // Retain the old directory so its inode cannot be recycled for the new root.
    await fs.rename(root, join(base, 'retired-root'))
    await fs.mkdir(root)
    await fs.writeFile(join(root, 'payload'), 'replacement')
  })
  await assert.rejects(
    measurePreparationUsage(root, cancellation),
    /root identity changed/
  )
  assert.equal(cancellation.observed, true)
})

test('live budget does not suppress real descendant ENOTDIR failures', async (t) => {
  const { root } = await fixture(t)
  const transient = join(root, 'transient')
  await fs.mkdir(transient)
  const cancellation = afterDiscovery(root, async () => {
    await fs.rmdir(transient)
    await fs.writeFile(transient, 'not a directory')
  })
  await assert.rejects(measurePreparationUsage(root, cancellation), {
    code: 'ENOTDIR',
    path: transient,
  })
  assert.equal(cancellation.observed, true)
})

test('live budget does not suppress actual descendant permission denial', async (t) => {
  const { base, root, restore } = await fixture(t)
  const protectedPath = join(root, 'protected')
  await fs.chmod(base, 0o755)
  await fs.chmod(root, 0o755)
  await fs.mkdir(protectedPath)
  restore.push(() => fs.chmod(protectedPath, 0o700))
  await fs.chmod(protectedPath, 0o000)
  if (process.getuid() !== 0) {
    await assert.rejects(measurePreparationUsage(root), {
      code: 'EACCES',
      path: protectedPath,
    })
    return
  }
  // Load the actual module before dropping privilege so private checkout paths
  // cannot masquerade as the intended protected-descendant EACCES result.
  const source = `
    import assert from 'node:assert/strict'
    import { measurePreparationUsage } from ${JSON.stringify(new URL('./package-consumers.mjs', import.meta.url).href)}
    process.setgroups([])
    process.setgid(65534)
    process.setuid(65534)
    assert.equal(process.getuid(), 65534)
    await assert.rejects(measurePreparationUsage(${JSON.stringify(root)}), {
      code: 'EACCES', path: ${JSON.stringify(protectedPath)}
    })
  `
  await promisify(execFile)(
    process.execPath,
    ['--input-type=module', '--eval', source],
    { cwd: base }
  )
})

test('preparation refuses an aliased external manifest parent before acquisition', async (t) => {
  const { base } = await fixture(t)
  const outside = join(base, 'outside')
  const alias = join(base, 'alias')
  const artifactRoot = join(base, 'new-artifact')
  await fs.mkdir(outside)
  await fs.symlink(outside, alias, 'dir')
  await assert.rejects(
    prepareNativeConsumers({
      artifactRoot,
      manifestPath: join(alias, 'new-directory', 'manifest.json'),
    }),
    /Symlink ownership boundary: .*\/alias/
  )
  await assert.rejects(fs.lstat(artifactRoot), { code: 'ENOENT' })
  assert.deepEqual(await fs.readdir(outside), [])
})

test('reuse refuses a marker for a different manifest in the same owned root', async (t) => {
  const { base, root } = await fixture(t)
  const manifestPath = join(base, 'manifest.json')
  const owner = 'shadergradient-a0q.26/package-consumers/schema-2-bun'
  await fs.writeFile(
    manifestPath,
    JSON.stringify({
      schemaVersion: 2,
      manifestPath,
      artifactRoot: root,
      resources: { owner },
    }),
    { flag: 'wx' }
  )
  await fs.writeFile(
    join(root, '.shadergradient-native-consumers-owner.json'),
    JSON.stringify({
      owner,
      artifactRoot: root,
      manifestPath: join(base, 'different.json'),
    }),
    { flag: 'wx' }
  )
  await assert.rejects(
    loadPreparedNativeConsumers(manifestPath),
    /ownership marker mismatch for exact root\/manifest pair/
  )
})

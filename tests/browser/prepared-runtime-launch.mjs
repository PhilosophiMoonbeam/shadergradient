import assert from 'node:assert/strict'
import { lstat, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const checkout = fileURLToPath(new URL('../../', import.meta.url))
const inside = (root, path) => {
  const child = relative(root, path)
  return (
    child !== '' &&
    child !== '..' &&
    !child.startsWith(`..${sep}`) &&
    !isAbsolute(child)
  )
}
const absolute = (path) =>
  typeof path === 'string' && isAbsolute(path) && resolve(path) === path

class PreparedRuntimeLaunchError extends Error {
  constructor(name, cause) {
    super(`${name}: invalid prepared production launch: ${cause.message}`, {
      cause,
    })
    this.name = 'PreparedRuntimeLaunchError'
  }
}

/** @typedef {{ command: string, args: string[], cwd: string, env: Record<string, string> }} Launch */
/** @typedef {{ port: number, launch: Launch }} Target */
/**
 * @typedef {Target & {
 *   id: string, root: string, kind: string, framework?: string,
 *   entry?: string, starter?: Target, canvas?: Target
 * }} Cell
 */
/** @typedef {'consumer' | 'starter' | 'canvas'} Role */
/**
 * @typedef {{ artifactRoot: string,
 *   consumers: { evidence: { isolation: { kind: string, bunCache: string, checkoutHidden: string } } }[],
 *   evidence: { controller: { bwrap: string, node: string } }
 * }} Prepared
 */
/**
 * @typedef {{ name?: string, evidenceRoot?: string, guardPath?: string,
 *   compiledSSR?: { entry: string, output: string }
 * }} RuntimeOptions
 */

async function assertPlainFile(path) {
  const stat = await lstat(path)
  assert.ok(
    stat.isFile() && stat.nlink === 1 && (await realpath(path)) === path,
    `Runtime evidence must be a private regular file: ${path}`
  )
}

/**
 * Derive a production launch without changing the admitted build descriptor or
 * granting write access to its root/caches. The caller owns the actual process,
 * and must create any exact writable evidence files exclusively before launch.
 * @param {Prepared} prepared
 * @param {Cell} cell
 * @param {Role} role
 * @param {RuntimeOptions} [options]
 * @returns {Promise<Launch>}
 */
export async function preparedRuntimeLaunch(
  prepared,
  cell,
  role,
  options = {}
) {
  const {
    name = `${cell?.id ?? 'unknown cell'} ${role}`,
    evidenceRoot,
    guardPath,
    compiledSSR,
  } = options
  try {
    assert.ok(
      role === 'consumer' || role === 'starter' || role === 'canvas',
      'Unknown production role'
    )
    const target = role === 'consumer' ? cell : cell[role]
    const launch = target?.launch
    assert.ok(
      launch && Array.isArray(launch.args),
      'Missing production descriptor'
    )
    const { artifactRoot } = prepared
    const { bwrap, node } = prepared.evidence.controller
    const isolation = prepared.consumers[0]?.evidence.isolation
    assert.equal(isolation?.kind, 'bubblewrap-checkout-hidden')
    assert.equal(isolation.checkoutHidden, checkout)
    assert.ok(
      [artifactRoot, bwrap, node, isolation.bunCache].every(absolute),
      'Noncanonical preparation paths'
    )
    assert.ok(
      artifactRoot !== resolve(checkout) &&
        !inside(artifactRoot, checkout) &&
        !inside(checkout, artifactRoot),
      'Preparation root is not disjoint from the checkout'
    )
    assert.ok(absolute(cell.root) && inside(artifactRoot, cell.root))
    const cwd =
      role === 'canvas' ? join(cell.root, '.qualification/canvas') : cell.root
    assert.equal(launch.cwd, cwd)
    assert.equal(launch.command, bwrap)
    assert.equal(
      await realpath(cwd),
      cwd,
      'Production working directory is not canonical'
    )

    // Recognize the exact producer prefix, not an open-ended list of bwrap
    // flags. Builds use writable mounts here; production never reuses them.
    const base = [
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
    ]
    const shared = [artifactRoot, join(homedir(), '.cache'), isolation.bunCache]
    const hidden = ['--tmpfs', checkout]
    const entry = ['--chdir', cwd, '--', node]
    const prefix = [
      ...base,
      ...shared.flatMap((path) => ['--bind', path, path]),
      ...hidden,
      ...entry,
    ]
    assert.deepEqual(
      launch.args.slice(0, prefix.length),
      prefix,
      'Unknown preparation mount/Node prefix'
    )

    const port = String(target.port)
    let argv
    let viteCache
    if (role === 'canvas') {
      argv = [join(cwd, 'server.mjs'), '--port', port]
    } else if (cell.kind === 'kit') {
      argv = [
        join(
          cwd,
          role === 'starter'
            ? '.qualification/starter-build/index.js'
            : 'build/index.js'
        ),
      ]
    } else if (
      role === 'consumer' &&
      (cell.entry === 'root' || cell.entry === 'webgpu')
    ) {
      argv = [
        join(
          cwd,
          cell.entry === 'webgpu' ? '.qualification/server.mjs' : 'server.mjs'
        ),
      ]
    } else {
      const framework = cell.kind === 'react' || cell.kind === 'vue'
      assert.ok(
        cell.kind === 'plain' ||
          (framework &&
            (role === 'starter'
              ? cell.entry === 'webgpu'
              : cell.framework === cell.kind)),
        'Unknown production entry'
      )
      const vite = await realpath(join(cwd, 'node_modules/vite/bin/vite.js'))
      assert.ok(inside(cwd, vite), 'Vite preview provider escaped its cell')
      argv = [
        vite,
        'preview',
        ...(role === 'starter' && cell.kind === 'plain'
          ? ['--outDir', '.qualification/starter-build']
          : []),
        '--host',
        '127.0.0.1',
        '--port',
        port,
        '--strictPort',
      ]
      viteCache = join(cwd, 'node_modules/.vite-temp')
    }
    assert.deepEqual(
      launch.args.slice(prefix.length),
      argv,
      'Unknown production entry arguments'
    )

    const writable = []
    if (guardPath !== undefined || compiledSSR !== undefined) {
      const runs = join(artifactRoot, 'runtime-runs')
      assert.ok(
        absolute(evidenceRoot) && dirname(evidenceRoot) === runs,
        'Evidence must belong to one owned runtime run'
      )
      const evidenceFile = async (path) => {
        assert.ok(
          absolute(path) && dirname(path) === evidenceRoot,
          'Evidence file escaped its owned runtime run'
        )
        await assertPlainFile(path)
      }
      await evidenceFile(guardPath)
      writable.push('--bind', guardPath, guardPath)
      if (compiledSSR !== undefined) {
        assert.ok(
          role !== 'canvas' && cell.kind === 'plain',
          'Only compiled plain Svelte SSR uses a runtime runner'
        )
        assert.ok(
          new Set([guardPath, compiledSSR.entry, compiledSSR.output]).size ===
            3,
          'Compiled SSR runner, guard and output must be distinct'
        )
        await evidenceFile(compiledSSR.entry)
        await evidenceFile(compiledSSR.output)
        writable.push('--bind', compiledSSR.output, compiledSSR.output)
        argv = [compiledSSR.entry]
        viteCache = undefined
      }
    }
    if (viteCache) {
      // Vite preview bundles its unchanged config to a transient ESM file. Keep
      // resolution from node_modules, but never open the installed tree for writes.
      assert.ok(
        (await lstat(viteCache)).isDirectory() &&
          (await realpath(viteCache)) === viteCache,
        'Vite preview requires an existing plain .vite-temp mountpoint in its own cell'
      )
      writable.push('--tmpfs', viteCache)
    }

    return {
      command: bwrap,
      cwd,
      args: [
        ...base,
        ...shared.flatMap((path) => ['--ro-bind', path, path]),
        ...hidden,
        ...writable,
        ...entry,
        ...argv,
      ],
      env: { ...launch.env, NODE_OPTIONS: '', NODE_PATH: '' },
    }
  } catch (cause) {
    throw new PreparedRuntimeLaunchError(name, cause)
  }
}

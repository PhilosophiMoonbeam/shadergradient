import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import {
  lstat,
  mkdir,
  open,
  readFile,
  realpath,
  writeFile,
} from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'

export const kitHmrBoundary = '/src/kit-native-hmr-appearance.js'
export const kitHmrSeed = '/src/kit-native-hmr-seed.js'
export const kitHmrLabel = 'Live managed scene'
export const kitHmrEditedLabel = 'Live managed scene · hot ink'
export const kitHmrLabelTestId = 'kit-native-hmr-label'
export const kitHmrPort = 3198
const seed = (label, color1) =>
  `export const label = ${JSON.stringify(label)}\nexport const color1 = ${JSON.stringify(color1)}\n`
const edited = Buffer.from(seed(kitHmrEditedLabel, '#12e851'))
// Same-length writes retain the original inode and emit one watcher edit.
const baseline = Buffer.from(seed(kitHmrLabel, null).padEnd(edited.length, ' '))
const sha = (value) => createHash('sha256').update(value).digest('hex')
const create = (path, bytes) =>
  writeFile(path, bytes, { flag: 'wx', mode: 0o600 })
const configFiles = [
  'package.json',
  'tsconfig.json',
  'vite.config.js',
  '.qualification/svelte-options.mjs',
]
const hdrFiles = ['hdr/city.hdr', 'hdr/dawn.hdr', 'hdr/lobby.hdr']
const maxInputBytes = 32 * 1024 ** 2
const maxInputFiles = 128

function contains(root, path) {
  const rel = relative(root, path)
  return rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)
}

function replaceOne(source, anchor, replacement) {
  assert.equal(
    source.split(anchor).length,
    2,
    `Kit HMR source anchor changed: ${anchor}`
  )
  return source.replace(anchor, replacement)
}

// Consumes the root controller's already-admitted cell. No processes, installs
// or changes to the prepared graph are needed to stage this dev-only app.
export async function stageKitHmrFixture({
  directory,
  cell,
  checkout,
  port,
  signal,
}) {
  signal?.throwIfAborted()
  assert.equal(process.platform, 'linux')
  assert.equal(cell.id, 'kit-current')
  assert.equal(cell.kind, 'kit')
  assert.equal(cell.mode, 'production')
  assert.equal(cell.svelteVersion, '5.57.3')
  assert.ok(Number.isInteger(port) && port > 0 && port <= 65535)
  checkout = resolve(checkout)
  assert.equal(await realpath(checkout), checkout)
  assert.equal(directory, resolve(directory))
  assert.equal(await realpath(dirname(directory)), dirname(directory))
  assert.equal(await realpath(cell.root), cell.root)
  for (const protectedRoot of [checkout, cell.root]) {
    assert.ok(
      !contains(protectedRoot, directory) && !contains(directory, protectedRoot)
    )
  }
  assert.ok(!contains(checkout, cell.root))
  const { inputs, publicAssets, dependencies, installed } = cell.artifacts
  assert.equal(inputs.root, cell.root)
  assert.equal(publicAssets.root, join(cell.root, 'static'))
  const modules = join(cell.root, 'node_modules')
  assert.equal(dependencies.root, modules)
  assert.equal(await realpath(modules), modules)
  const isolation = cell.evidence.isolation
  assert.equal(isolation.kind, 'bubblewrap-checkout-hidden')
  assert.equal(resolve(isolation.checkoutHidden), checkout)
  const node = isolation.node
  const bwrap = cell.launch.command
  for (const tool of [node, bwrap]) {
    assert.ok(isAbsolute(tool) && !contains(checkout, tool))
    assert.equal(await realpath(tool), tool)
  }

  const peers = {}
  const contracts = cell.evidence.toolchainQualification.peerContracts
  for (const [name, version] of Object.entries({
    vite: '8.2.1',
    svelte: '5.57.3',
    '@sveltejs/kit': '3.1.0',
    '@sveltejs/adapter-node': '6.0.0',
    '@sveltejs/vite-plugin-svelte': '7.3.0',
    '@threlte/core': '8.6.1',
    three: '0.186.1',
    '@shadergradient/svelte': '0.1.0',
  })) {
    signal?.throwIfAborted()
    const root = await realpath(join(modules, name))
    assert.ok(
      root !== modules && contains(modules, root),
      `Nonlocal Kit provider: ${name}`
    )
    assert.equal(contracts[name].root, root)
    assert.equal(contracts[name].version, version)
    const actual = JSON.parse(
      await readFile(join(root, 'package.json'), 'utf8')
    )
    assert.equal(actual.name, name)
    assert.equal(actual.version, version)
    peers[name] = { root, version }
  }
  assert.equal(peers['@shadergradient/svelte'].root, installed.native.root)
  assert.ok(
    (await lstat(join(modules, '$app'))).isDirectory(),
    'Missing generated $app mount point'
  )
  const viteEntry = join(peers.vite.root, 'bin/vite.js')
  assert.ok((await lstat(viteEntry)).isFile())

  const files = inputs.files.filter(
    ({ path }) => path.startsWith('src/') || configFiles.includes(path)
  )
  const routeFile = 'src/routes/+page.svelte'
  for (const path of [
    ...configFiles,
    'src/app.html',
    routeFile,
    'src/routes/+page.server.ts',
    'src/routes/away/+page.svelte',
  ]) {
    assert.equal(
      files.filter((entry) => entry.path === path).length,
      1,
      `Missing or repeated admitted Kit input: ${path}`
    )
  }
  const assets = hdrFiles.map((path) => {
    const matches = publicAssets.files.filter((entry) => entry.path === path)
    assert.equal(
      matches.length,
      1,
      `Missing or repeated admitted Kit asset: ${path}`
    )
    return matches[0]
  })
  assert.ok(files.length + assets.length <= maxInputFiles)
  signal?.throwIfAborted()
  await mkdir(directory, { mode: 0o700 })
  const app = join(directory, 'app')
  const home = join(directory, 'home')
  const tmp = join(directory, 'tmp')
  const generated = join(directory, 'generated-kit-app')
  const appModules = join(app, 'node_modules')
  const virtualTarget = join(appModules, '$app')
  for (const path of [app, home, tmp, generated, appModules])
    await mkdir(path, { mode: 0o700 })
  let copiedBytes = 0
  const changes = {}
  for (const [root, fromEntries, dest] of [
    [inputs.root, files, app],
    [publicAssets.root, assets, join(app, 'static')],
  ]) {
    for (const { path, sha256 } of fromEntries) {
      signal?.throwIfAborted()
      const from = join(root, path)
      const to = join(dest, path)
      assert.equal(relative(root, from), path)
      assert.ok(from !== root && contains(root, from) && contains(dest, to))
      assert.equal(await realpath(from), from)
      const info = await lstat(from)
      assert.ok(info.isFile())
      copiedBytes += info.size
      assert.ok(
        copiedBytes <= maxInputBytes,
        'Copied Kit inputs exceed the 32 MiB budget'
      )
      const bytes = await readFile(from, { signal })
      assert.equal(sha(bytes), sha256, `Admitted Kit input changed: ${path}`)
      let content = bytes
      if (path === 'vite.config.js') {
        content = replaceOne(
          bytes.toString(),
          'export default defineConfig({',
          "export default defineConfig({\n  cacheDir: '.owned-vite-cache',\n  clearScreen: false,"
        )
      } else if (path === routeFile) {
        content = replaceOne(
          bytes.toString(),
          '<script lang="ts">',
          '<script lang="ts">\n  import { hotAppearance } from \'../kit-native-hmr-appearance.js\''
        )
        content = replaceOne(
          content,
          `<span>${kitHmrLabel}</span>`,
          `<span data-testid="${kitHmrLabelTestId}">{$hotAppearance.label}</span>`
        )
        content = replaceOne(
          content,
          '<ShaderGradient\n                      {...settings}',
          `<ShaderGradient
                      {...($hotAppearance.color1 === null ? settings : {
                        ...controlSettings, control: 'props', urlString: '', color1: $hotAppearance.color1,
                      })}`
        )
      }
      if (content !== bytes)
        changes[path] = { admitted: sha256, staged: sha(content) }
      await mkdir(dirname(to), { recursive: true })
      await create(to, content)
    }
  }
  // Keep request-local SSR settings independent even if Vite invalidates its
  // own SSR module graph during either edit. Only the browser accepts the seed.
  const appearance = `import { writable } from 'svelte/store'
import { label, color1 } from './kit-native-hmr-seed.js'
const appearance = writable(import.meta.env.SSR ? { label: ${JSON.stringify(kitHmrLabel)}, color1: null } : { label, color1 })
export const hotAppearance = { subscribe: appearance.subscribe }
if (!import.meta.env.SSR && import.meta.hot) {
  import.meta.hot.accept('./kit-native-hmr-seed.js', updated => {
    if (updated) appearance.set({ label: updated.label, color1: updated.color1 })
  })
}
`
  await create(join(app, kitHmrBoundary), appearance)
  const seedPath = join(app, kitHmrSeed)
  await create(seedPath, baseline)
  const seedInfo = await lstat(seedPath)
  const graphInfo = await lstat(modules)
  const generatedInfo = await lstat(generated)
  const mountKey = (path) =>
    path.replace(
      /[\\ \t\n]/g,
      (char) => '\\' + char.charCodeAt(0).toString(8).padStart(3, '0')
    )
  const preload = join(directory, 'vite-preload.mjs')
  await create(
    preload,
    `import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
assert.ok(process.versions.node && !process.versions.bun, 'Kit Vite must run in actual Node')
assert.equal(existsSync(${JSON.stringify(join(checkout, 'package.json'))}), false, 'Checkout is not hidden')
const mounts = readFileSync('/proc/self/mountinfo', 'utf8').split('\\n').map(line => line.split(' '))
for (const [path, key, mode, dev, ino] of ${JSON.stringify([
      [appModules, mountKey(appModules), 'ro', graphInfo.dev, graphInfo.ino],
      [
        virtualTarget,
        mountKey(virtualTarget),
        'rw',
        generatedInfo.dev,
        generatedInfo.ino,
      ],
    ])}) {
  assert.ok(mounts.some(fields => fields[4] === key && fields[5].split(',').includes(mode)), 'Unexpected mount: ' + path)
  const actual = statSync(path)
  assert.equal(actual.dev, dev)
  assert.equal(actual.ino, ino)
}
for (const key of ['window', 'document', 'HTMLElement', 'HTMLCanvasElement', 'WebGL2RenderingContext', 'ResizeObserver']) {
  assert.ok(!(key in globalThis), 'Unexpected browser global in Kit SSR: ' + key)
}
globalThis.fetch = input => {
  const url = String(input?.url ?? input).slice(0, 1024)
  console.error('KIT_HMR_SSR_FETCH_DENIED ' + url)
  throw new Error('Disallowed SSR fetch: ' + url)
}
`
  )
  signal?.throwIfAborted()
  const registrationPath = join(directory, 'registration.json')
  await create(
    registrationPath,
    JSON.stringify({
      version: 1,
      owner: 'shadergradient/kit-hmr',
      directory,
      origin: `http://127.0.0.1:${port}`,
      source: cell.root,
      peers,
      inputFiles: files.length + assets.length,
      inputBytes: copiedBytes,
      generatedDirs: [
        'app/.svelte-kit',
        'app/.owned-vite-cache',
        'generated-kit-app',
      ],
      changes,
      seed: {
        dev: seedInfo.dev,
        ino: seedInfo.ino,
        baseline: sha(baseline),
        edited: sha(edited),
      },
    })
  )
  return {
    launch: {
      command: bwrap,
      cwd: app,
      env: {},
      args: [
        '--die-with-parent',
        '--ro-bind',
        '/',
        '/',
        '--dev-bind',
        '/dev',
        '/dev',
        '--proc',
        '/proc',
        '--bind',
        directory,
        directory,
        '--ro-bind',
        modules,
        appModules,
        '--bind',
        generated,
        virtualTarget,
        '--tmpfs',
        checkout,
        '--clearenv',
        '--setenv',
        'PATH',
        `${dirname(node)}:/usr/bin:/bin`,
        '--setenv',
        'HOME',
        home,
        '--setenv',
        'TMPDIR',
        tmp,
        '--setenv',
        'CI',
        '1',
        '--setenv',
        'NO_COLOR',
        '1',
        '--setenv',
        'NODE_ENV',
        'development',
        '--setenv',
        'VITE_GRADIENT_FIXTURE',
        '1',
        '--chdir',
        app,
        '--',
        node,
        '--import',
        preload,
        join(appModules, relative(modules, viteEntry)),
        'dev',
        '--config',
        'vite.config.js',
        '--configLoader',
        'native',
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--strictPort',
      ],
    },
    readyPath: '/@vite/client',
    registrationPath,
  }
}

// The Playwright worker is allowed to write only the registered real seed in
// the temporary copy. There is no dev-server filesystem mutation endpoint.
export async function openKitHmrSeed(registrationPath, origin) {
  assert.ok(isAbsolute(registrationPath))
  const directory = dirname(registrationPath)
  assert.equal(registrationPath, join(directory, 'registration.json'))
  assert.equal(await realpath(registrationPath), registrationPath)
  const info = await lstat(registrationPath)
  assert.ok(info.isFile() && info.size <= 8192)
  const registration = JSON.parse(await readFile(registrationPath, 'utf8'))
  assert.equal(registration.owner, 'shadergradient/kit-hmr')
  assert.equal(registration.version, 1)
  assert.equal(registration.directory, directory)
  assert.equal(registration.origin, origin)
  assert.equal(registration.seed.baseline, sha(baseline))
  assert.equal(registration.seed.edited, sha(edited))
  const path = join(directory, 'app', kitHmrSeed)
  assert.equal(await realpath(path), path)
  const file = await open(path, constants.O_RDWR | constants.O_NOFOLLOW)
  let changed = false
  async function write(bytes) {
    const { bytesWritten } = await file.write(bytes, 0, bytes.length, 0)
    assert.equal(bytesWritten, bytes.length)
  }
  try {
    const current = await file.stat()
    assert.ok(current.isFile())
    assert.equal(current.size, baseline.length)
    assert.equal(current.dev, registration.seed.dev)
    assert.equal(current.ino, registration.seed.ino)
    assert.deepEqual(await file.readFile(), baseline)
    return {
      registration,
      async apply() {
        assert.equal(changed, false)
        changed = true // Even a partially failed write must be restored.
        await write(edited)
      },
      async restore() {
        if (changed) {
          await write(baseline)
          changed = false
        }
      },
      async close() {
        try {
          if (changed) await write(baseline)
        } finally {
          await file.close()
        }
      },
    }
  } catch (error) {
    await file.close()
    throw error
  }
}

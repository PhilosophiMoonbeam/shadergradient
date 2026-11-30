import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  statfs,
  writeFile,
} from 'node:fs/promises'
import { createServer } from 'node:net'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from '@playwright/test'
import { chromiumLaunchOptions } from '../browser/chromium.mjs'
import { startProcess } from '../browser/prepare-svelte.mjs'
import {
  fingerprintPackedConsumerVerification,
  loadPreparedNativeConsumers,
  measurePreparationUsage,
} from '../svelte/package-consumers.mjs'
import { prepareLabFixture } from './lab-smoke.mjs'
import { qualifyPerformanceCell } from './performance.mjs'
import { createParityRecipes } from './recipes.mjs'

async function main() {
  const { values } = parseArgs({
    options: {
      manifest: { type: 'string' },
      framework: { type: 'string' },
      backend: { type: 'string' },
      'output-dir': { type: 'string' },
      smoke: { type: 'boolean', default: false },
    },
  })
  const consumerIDs = {
    react: 'modern-react',
    svelte: 'plain-current',
    vue: 'modern-vue',
  }
  const { framework, backend, smoke } = values
  assert.ok(
    values.manifest &&
      values['output-dir'] &&
      Object.hasOwn(consumerIDs, framework) &&
      ['webgl2', 'webgpu'].includes(backend),
    'Usage: node tests/parity/run-performance.mjs --manifest PATH --framework react|svelte|vue --backend webgl2|webgpu --output-dir NEW_PATH [--smoke]'
  )
  const repo = await realpath(fileURLToPath(new URL('../../', import.meta.url)))
  const root = resolve(values['output-dir'])
  const inside = (parent, child) => {
    const difference = relative(parent, child)
    return (
      !isAbsolute(difference) &&
      difference !== '..' &&
      !difference.startsWith('../')
    )
  }
  assert.ok(
    !inside(repo, root),
    'Performance evidence must be outside the checkout'
  )
  assert.equal(
    await realpath(dirname(root)),
    dirname(root),
    'Use a real disk-backed evidence parent'
  )
  assert.notEqual(
    (await statfs(dirname(root))).type,
    0x01021994,
    'Evidence cannot use tmpfs'
  )
  await mkdir(root, { mode: 0o700 })
  const bundle = join(root, 'owned-lab')
  const budget = 128 * 1024 ** 2
  const timeBudget = smoke ? 2 * 60_000 : 20 * 60_000
  const signaler = new AbortController()
  const signal = signaler.signal
  const stopForSignal = (name) =>
    signaler.abort(new Error(`Interrupted: ${name}`))
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.once(name, stopForSignal)
  const deadline = setTimeout(
    () => signaler.abort(new Error('Performance active-use deadline exceeded')),
    timeBudget
  )
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
  const sha = async (path) => hash(await readFile(path))
  const errors = []
  const report = {
    status: 'failed',
    framework,
    backend,
    smoke,
    manifestPath: resolve(values.manifest),
    startedAt: new Date().toISOString(),
    errors,
    resources: [],
  }
  const resources = {
    register(name, release) {
      const entry = { name, status: 'acquired' }
      report.resources.push(entry)
      let closing
      const stop = () =>
        (closing ??= Promise.resolve()
          .then(release)
          .then(
            () => {
              entry.status = 'released'
            },
            (error) => {
              entry.status = 'unverified'
              throw error
            }
          ))
      releases.unshift(stop)
      return stop
    },
  }
  const releases = []
  const save = async (filename, value) => {
    const bytes =
      typeof value === 'string' ? value : JSON.stringify(value) + '\n'
    assert.ok(
      Buffer.byteLength(bytes) <= 48 * 1024 ** 2,
      `Evidence exceeded budget: ${filename}`
    )
    await writeFile(join(root, filename), bytes, { flag: 'wx', mode: 0o600 })
  }
  const remember = (error) =>
    errors.push(String(error.stack ?? error).slice(0, 8_192))
  const profilePrefix = '/var/tmp/sg-performance-'
  const previousTemp = process.env.TMPDIR
  let server, browser, context, monitor, sampling, browserTemp
  let stopping = false
  async function port() {
    const reservation = createServer()
    try {
      await new Promise((accept, reject) => {
        reservation.once('error', reject)
        reservation.listen(0, '127.0.0.1', accept)
      })
      return reservation.address().port
    } finally {
      if (reservation.listening)
        await new Promise((accept) => reservation.close(accept))
    }
  }
  try {
    await save('ownership.json', {
      owner: 'shadergradient-installed-performance/v1',
      root,
      bundle,
      profilePrefix,
      budget,
      expires: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
      cleanup:
        'Stop registered browser and Vite group; remove only the owned lab and short profile directory once all releases verify.',
    })
    report.manifestSHA256 = await sha(report.manifestPath)
    const prepared = await loadPreparedNativeConsumers(report.manifestPath, {
      signal,
    })
    assert.equal(await sha(report.manifestPath), report.manifestSHA256)
    assert.ok(
      !inside(prepared.artifactRoot, root) &&
        !inside(root, prepared.artifactRoot)
    )
    const current = await fingerprintPackedConsumerVerification(prepared, {
      signal,
    })
    const cell = [...prepared.consumers, ...prepared.frameworkConsumers].find(
      ({ id }) => id === consumerIDs[framework]
    )
    assert.ok(cell, `Missing installed consumer for ${framework}`)
    report.consumer = cell.id
    report.inputs = current
    const core = await import(
      pathToFileURL(join(prepared.packages.core.unpacked, 'dist/index.js')).href
    )
    await mkdir(bundle, { mode: 0o700 })
    const fixture = await prepareLabFixture({
      directory: join(bundle, 'fixture'),
      repoRoot: repo,
      framework,
      installedConsumerRoot: cell.root,
      recipes: createParityRecipes(core),
      cycleDriver: true,
    })
    const cacheTarget = join(cell.root, 'node_modules/.vite-temp')
    assert.ok(inside(prepared.artifactRoot, cacheTarget))
    assert.equal(await realpath(cacheTarget), cacheTarget)
    const cache = join(bundle, 'vite-config-cache')
    await mkdir(cache)
    const metadata = await readFile(fixture.metadata)
    await save('fixture.json', metadata.toString('utf8'))
    const selectedPort = await port()
    const origin = `http://127.0.0.1:${selectedPort}`
    // This sandbox can only write the selected fixture and its own cache. It
    // reuses sealed SDK bytes without resolving imports from the checkout.
    server = startProcess({ root, save, signal, resources }, 'installed-lab', {
      command: prepared.evidence.controller.bwrap,
      cwd: fixture.command.cwd,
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
        bundle,
        bundle,
        '--bind',
        cache,
        cacheTarget,
        '--tmpfs',
        repo,
        '--chdir',
        fixture.command.cwd,
        '--',
        fixture.command.executable,
        ...fixture.command.args,
        '--configLoader',
        'native',
        '--port',
        String(selectedPort),
      ],
    })
    void server.completion.then(() => {
      if (!stopping)
        signaler.abort(
          new Error('Owned performance fixture exited before shutdown')
        )
    })
    const ready = AbortSignal.any([signal, AbortSignal.timeout(30_000)])
    for (;;) {
      ready.throwIfAborted()
      server.assertRunning()
      let response
      try {
        response = await fetch(`${origin}/metadata.json`, { signal: ready })
      } catch (error) {
        if (error.cause?.code !== 'ECONNREFUSED') throw error
        await delay(100, undefined, { signal: ready })
        continue
      }
      assert.equal(response.status, 200)
      assert.equal(
        hash(Buffer.from(await response.arrayBuffer())),
        hash(metadata),
        'Wrong production fixture on selected port'
      )
      break
    }
    const checkBudget = async () => {
      const bytes =
        (await measurePreparationUsage(root)) +
        (browserTemp ? await measurePreparationUsage(browserTemp) : 0)
      assert.ok(
        bytes <= budget,
        `Performance evidence exceeded ${budget} bytes`
      )
    }
    await checkBudget()
    monitor = setInterval(() => {
      if (sampling) return
      sampling = checkBudget()
        .catch((error) => signaler.abort(error))
        .finally(() => {
          sampling = null
        })
    }, 10_000)
    assert.notEqual(
      (await statfs(dirname(profilePrefix))).type,
      0x01021994,
      'Browser profiles must use disk-backed storage'
    )
    // Headed Chromium places a Unix-domain socket under TMPDIR.
    browserTemp = await mkdtemp(profilePrefix)
    report.browserTemp = browserTemp
    await save('browser-profile.json', { path: browserTemp })
    process.env.TMPDIR = browserTemp
    resources.register('owned-browser', async () => {
      await browser?.close()
      assert.ok(!browser?.isConnected())
    })
    browser = await chromium.launch({
      ...chromiumLaunchOptions,
      headless: !chromiumLaunchOptions.args?.includes('--use-angle=vulkan'),
      timeout: 20_000,
    })
    signal.throwIfAborted()
    report.chromium = browser.version()
    resources.register('owned-context', () => context?.close())
    context = await browser.newContext({ serviceWorkers: 'block' })
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort('blockedbyclient')
    )
    const caller = await context.newPage()
    const result = await qualifyPerformanceCell(caller, {
      baseURL: origin,
      framework,
      backend,
      smoke,
      signal,
    })
    await save('workload.json', result)
    report.workload = {
      status: result.status,
      completedPairs: result.completedPairs,
    }
    assert.equal(
      result.status,
      'passed',
      'See workload.json for native work, retirement, and ownership evidence'
    )
    assert.equal(await sha(report.manifestPath), report.manifestSHA256)
    assert.deepEqual(
      await fingerprintPackedConsumerVerification(prepared, { signal }),
      current
    )
    await checkBudget()
    server.assertRunning()
    signal.throwIfAborted()
    report.status = 'passed'
  } catch (error) {
    remember(error)
  } finally {
    clearInterval(monitor)
    await sampling
    stopping = true
    for (const release of releases) {
      try {
        await release()
      } catch (error) {
        remember(error)
      }
    }
    report.server = server?.evidence()
    if (report.resources.every(({ status }) => status === 'released')) {
      try {
        await rm(bundle, { recursive: true, force: true })
        if (browserTemp) await rm(browserTemp, { recursive: true, force: true })
      } catch (error) {
        remember(error)
      }
    }
    if (previousTemp === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = previousTemp
    clearTimeout(deadline)
    for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'])
      process.off(name, stopForSignal)
    if (signal.aborted) remember(signal.reason)
    if (errors.length) report.status = 'failed'
    await save('report.json', report)
  }
  console.log(
    JSON.stringify({
      status: report.status,
      completedPairs: report.workload?.completedPairs ?? 0,
      report: join(root, 'report.json'),
    })
  )
  if (report.status !== 'passed') process.exitCode = 1
}

const direct =
  import.meta.main ??
  (process.argv[1] &&
    !process.execArgv.some((arg) => /^(-[ep]|--eval|--print)(=|$)/.test(arg)) &&
    resolve(process.argv[1]) === fileURLToPath(import.meta.url))
if (direct) await main()

#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildStudioCLITransport } from './studio-cli-transport.mjs'
import { createStudioEvidenceSink } from './studio-cli-sink.mjs'

const HELP = `Usage:
node tests/parity/studio-cli.mjs --framework react|next|vue|nuxt --url http(s) --backend auto|webgl2 --expect-backend webgpu|webgl2 [--expect-auto-backend webgpu|webgl2] [--case EXACT_NAME repeated] --session EXISTING_NAMED_CLI_SESSION --session-cwd ABSOLUTE_DIR --out NEW_ABSOLUTE_OWNED_ROOT [--timeout-ms 30000]

Requires an already-open dedicated user-owned playwright-cli named session.
Every CLI call uses --session-cwd's directory. Never opens, closes or detaches
that session/browser/caller page; only qualifier-created pages are owned.
The CLI daemon must share this filesystem and host loopback. No GPU flags are
added. Output: atomic summary.json (<=256KiB), hashed originals in artifacts/,
and original PNG files or per-case PNG tar archives. Nonzero means failed,
partial, unavailable, interrupted or unverified; evidence remains retained.
--help acquires no resources. No installs, fixture servers or browser startup are done.
Next/Vue/Nuxt reject --backend auto --expect-backend webgl2: their helpers
force the main GL lane. Genuine auto-fallback/no-adapter coverage remains a
separate required test; React supports auto with expected webgl2.
Forced-main-GL Next cases backend-selection-retirement, time-study-sampling,
and hdr-late-cancellation require --expect-auto-backend independently. Vue/Nuxt
auto/Source cases likewise require it. SIGINT/SIGTERM delivers authenticated
Node cancellation first, waits at most 120s for cleanup/final-summary evidence,
then terminates only the owned CLI client; missing proof remains unverified.
`

function parse(argv) {
  if (argv.length === 1 && argv[0] === '--help') return null
  const known = new Set([
    'framework',
    'url',
    'backend',
    'expect-backend',
    'expect-auto-backend',
    'case',
    'session',
    'session-cwd',
    'out',
    'timeout-ms',
  ])
  const values = {}
  const cases = []
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index]
    if (!flag?.startsWith('--') || !known.has(flag.slice(2)))
      throw new Error(`Unknown flag: ${flag}`)
    const key = flag.slice(2)
    const value = argv[index + 1]
    if (!value || value.startsWith('--'))
      throw new Error(`Missing value for ${flag}`)
    if (key === 'case') {
      if (cases.includes(value)) throw new Error('Duplicate --case')
      cases.push(value)
    } else {
      if (Object.hasOwn(values, key)) throw new Error(`Duplicate ${flag}`)
      values[key] = value
    }
  }
  for (const key of [
    'framework',
    'url',
    'backend',
    'expect-backend',
    'session',
    'session-cwd',
    'out',
  ])
    if (!values[key]) throw new Error(`Missing --${key}`)
  if (!['react', 'next', 'vue', 'nuxt'].includes(values.framework))
    throw new Error('Invalid framework')
  if (!['auto', 'webgl2'].includes(values.backend))
    throw new Error('Invalid backend policy')
  for (const key of ['expect-backend', 'expect-auto-backend'])
    if (
      values[key] !== undefined &&
      !['webgpu', 'webgl2'].includes(values[key])
    )
      throw new Error(`Invalid --${key}`)
  if (values.backend === 'webgl2' && values['expect-backend'] !== 'webgl2')
    throw new Error('webgl2 policy contradicts expected webgpu')
  // Next/Vue helpers expose a main native cell, not a public-main-policy option.
  // They force common GL when actualBackend is GL. Do not mislabel it auto/GL.
  if (
    values.framework !== 'react' &&
    values.backend === 'auto' &&
    values['expect-backend'] === 'webgl2'
  )
    throw new Error(
      'This helper forces its main GL cell; use --backend webgl2 (auto/GL policy is unsupported)'
    )
  if (
    values['expect-auto-backend'] !== undefined &&
    values.framework === 'react'
  )
    throw new Error(
      'React helper does not consume an independent auto expectation'
    )
  if (
    values.backend === 'auto' &&
    values['expect-auto-backend'] !== undefined &&
    values['expect-auto-backend'] !== values['expect-backend']
  )
    throw new Error(
      'Auto policy and independent auto expectation contradict each other'
    )
  const url = new URL(values.url)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    values.url.length > 2048 ||
    /[\x00-\x20]/.test(values.url)
  )
    throw new Error('URL must be HTTP(S), without credentials or whitespace')
  if (
    !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(values.session) ||
    values.session === 'default'
  )
    throw new Error('Supply an existing dedicated non-default named session')
  for (const key of ['session-cwd', 'out']) {
    if (
      !isAbsolute(values[key]) ||
      values[key].length > 1800 ||
      /[\x00-\x1f]/.test(values[key]) ||
      values[key].split('/').includes('..')
    )
      throw new Error(`--${key} must be a clean absolute path`)
    values[key] = resolve(values[key])
  }
  const timeout = values['timeout-ms'] ?? '30000'
  if (
    !/^\d+$/.test(timeout) ||
    !Number.isSafeInteger(Number(timeout)) ||
    Number(timeout) < 1000 ||
    Number(timeout) > 120000
  )
    throw new Error('timeout-ms must be an integer in 1000..120000')
  // Mirrors the helpers' frozen, private public-UI manifests. Exact validation is
  // repeated in the source-hashed helper before any owned page acquisition.
  const react = [
    'client-ssr-smoke',
    'presets',
    'shader-shape-variants',
    'backend-retirement',
    'pause-resume',
    'time-controls',
    'camera-controls',
    'surface-light',
    'paused-resize',
    'source-views',
    'classic-comparison',
    'hdr-failure-recovery',
    'hdr-late-completion',
    'lazy-visibility',
    'reduced-motion-mobile-keyboard',
  ]
  const next = [
    'ssr-hydration',
    'glass-geometries-comparator',
    'glass-material-backdrops',
    'glass-camera-buffer-resize',
    'glass-pause-resume',
    'backend-selection-retirement',
    'canvas-study',
    'time-study-shaders-shapes',
    'time-study-sampling',
    'hdr-failure-recovery',
    'hdr-late-cancellation',
    'reduced-motion-mobile-keyboard-navigation',
  ]
  const vue = [
    'initial-output',
    ...[
      'halo',
      'pensive',
      'mint',
      'interstella',
      'nightyNight',
      'violaOrientalis',
      'universe',
      'sunset',
      'mandarin',
      'cottonCandy',
    ].map((name) => `preset-${name}`),
    ...['plane', 'waterPlane', 'sphere'].flatMap((shape) =>
      ['defaults', 'positionMix', 'cosmic', 'glass'].map(
        (shader) => `combination-${shape}-${shader}`
      )
    ),
    'color-query',
    'time-loop-range',
    'camera-reset-fov-dpr',
    'pause-edit-resize',
    'backend-lanes',
    'glass-study',
    'source-crops',
    'source-lifecycle',
    'hdr-failure-recovery',
    'hdr-cancellation',
    'responsive-keyboard',
    'reduced-motion',
    'teardown-navigation',
    ...(values.framework === 'vue'
      ? ['glass-context-toggle', 'glass-clear-study']
      : []),
    ...(values.framework === 'nuxt'
      ? ['ssr-hydration-isolation', 'neutral-material-study']
      : []),
  ]
  const manifest =
    values.framework === 'react'
      ? react
      : values.framework === 'next'
      ? next
      : vue
  for (const name of cases)
    if (!manifest.includes(name))
      throw new Error(`Unknown exact case for ${values.framework}: ${name}`)
  const selected = cases.length ? cases : manifest
  const autoCases =
    values.framework === 'next'
      ? [
          'backend-selection-retirement',
          'time-study-sampling',
          'hdr-late-cancellation',
        ]
      : [
          'backend-lanes',
          'source-crops',
          'source-lifecycle',
          'responsive-keyboard',
          ...(values.framework === 'vue' ? ['teardown-navigation'] : []),
        ]
  if (
    ['next', 'vue', 'nuxt'].includes(values.framework) &&
    values['expect-backend'] === 'webgl2' &&
    !values['expect-auto-backend'] &&
    selected.some((name) => autoCases.includes(name))
  )
    throw new Error(
      'Forced-main-GL auto/Source cases require independent --expect-auto-backend'
    )
  return {
    ...values,
    url: url.href,
    timeoutMs: Number(timeout),
    cases: selected,
  }
}

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const boundedError = (error) => ({
  name: String(error?.name ?? 'Error').slice(0, 128),
  message: String(error?.message ?? error)
    .replace(/data:[^\s]*/gi, '[data omitted]')
    .replace(/[A-Za-z0-9+/]{100,}={0,2}/g, '[encoded data omitted]')
    .slice(0, 1536),
})

async function main(options) {
  const cwd = await realpath(options['session-cwd'])
  if (!(await stat(cwd)).isDirectory())
    throw new Error('Session cwd is not a directory')
  const root = options.out
  // Refuse even an empty pre-existing directory, including dangling symlinks.
  try {
    await lstat(root)
    throw new Error('Owned output root must not already exist')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const parent = await realpath(dirname(root))
  if (parent !== dirname(root))
    throw new Error('Output parent must be canonical (no symlink ancestors)')
  const directory = dirname(fileURLToPath(import.meta.url))
  const helperFile =
    options.framework === 'react'
      ? 'react-studio-qualify.mjs'
      : options.framework === 'next'
      ? 'next-studio-qualify.mjs'
      : 'vue-studio-qualify.mjs'
  const helperPath = join(directory, helperFile)
  const helperBytes = await readFile(helperPath)
  const helper = await import(new URL(helperFile, import.meta.url))
  const qualify =
    helper.qualifyReactStudio ??
    helper.qualifyNextStudio ??
    helper.qualifyVueStudio
  if (typeof qualify !== 'function')
    throw new Error('Qualification helper export is unavailable')
  const identity = {
    runID: randomUUID(),
    framework: options.framework,
    sourceHelper: {
      path: `tests/parity/${helperFile}`,
      sha256: hash(helperBytes),
      functionSha256: hash(qualify.toString()),
    },
    target: `${new URL(options.url).origin}${new URL(options.url).pathname}`,
    backendPolicy: options.backend,
    expectedBackend: options['expect-backend'],
    expectedAutoBackend: options['expect-auto-backend'] ?? null,
    session: options.session,
    sessionCwd: cwd,
  }
  const token = randomBytes(32).toString('hex')
  const script = join(root, 'driver.js')
  const summaryPath = join(root, 'summary.json')
  let sink
  let child
  let terminateClient = null
  let scriptRemoved = false
  let sinkClosed = false
  let driverWritten = false
  let signalled = null
  let remoteSummary = null
  let cliResult = null
  let failure = null
  let hostCleanup = 'pending'
  let cancellationWait = null
  let finishCancellation = null
  let cancellationTimer = null
  let cancellationAcknowledged = false
  let cancellationExpired = false
  const logs = []
  let saveTail = Promise.resolve()
  let rootCreated = false
  const initial = {
    schemaVersion: 1,
    ...identity,
    status: 'partial',
    complete: false,
    startedAt: new Date().toISOString(),
    helper: { state: 'not-observed', settled: false },
    backend: {
      policy: options.backend,
      expected: options['expect-backend'],
      expectedAuto: options['expect-auto-backend'] ?? null,
      observedInitialized: [],
      hardwareCertification: 'unknown',
    },
    cases: options.cases.map((name) => ({
      name,
      status: 'unexercised',
      checks: { total: 0, passed: 0, failed: 0, unknown: 0, notApplicable: 0 },
      ownership: { status: 'unknown' },
      firstError: null,
    })),
    counts: {
      selectedCases: options.cases.length,
      failedCases: 0,
      unknownCases: options.cases.length,
      checks: { total: 0, passed: 0, failed: 0, unknown: 0, notApplicable: 0 },
    },
    ownership: {
      status: 'unknown',
      callerPreserved: null,
      borrowedSession: 'never opened, closed or detached by runner',
    },
    limitations: [
      'No successful helper report observed yet.',
      'Hardware certification and raw elapsed clock are unknown.',
      'Termination of a CLI client is not owned browser-page cleanup proof.',
      'Forced-main-GL auto-consuming selections require an independent auto backend expectation.',
      'Host interruption waits at most 120s for authenticated helper cleanup/final-summary evidence; missing proof remains unverified.',
      ...(options.framework === 'react'
        ? []
        : [
            'This helper forces the main GL policy when expectedBackend is webgl2; genuine auto-fallback/no-adapter coverage remains separately required.',
          ]),
    ],
    unsupportedCapabilities: [
      'automatic browser acquisition',
      'hardware certification',
      'automatic artistic parity adjudication',
      ...(options.framework === 'react'
        ? []
        : ['main auto-to-webgl2 fallback/no-adapter qualification']),
    ],
    originalArtifacts: [],
    firstError: null,
  }
  function atomicSummary(summary) {
    const pending = saveTail.then(async () => {
      const bytes = Buffer.from(JSON.stringify(summary, null, 2) + '\n')
      if (bytes.length > 256 * 1024)
        throw new Error('Compact summary exceeds 256KiB')
      const temporary = join(root, `summary-${randomUUID()}.partial`)
      try {
        await writeFile(temporary, bytes, { flag: 'wx', mode: 0o600 })
        await rename(temporary, summaryPath)
      } finally {
        await unlink(temporary).catch(() => {})
      }
    })
    saveTail = pending.catch(() => {})
    return pending
  }
  function interrupt(signal) {
    if (signalled) return
    signalled = signal
    // Keep the sink and CLI client alive while the remote Node transport aborts
    // its qualifier and observes the original owned cleanup promises.
    sink?.cancel(signal)
    if (!terminateClient) return
    cancellationWait = new Promise((resolveWait) => {
      finishCancellation = () => {
        clearTimeout(cancellationTimer)
        resolveWait()
      }
      cancellationTimer = setTimeout(() => {
        cancellationExpired = true
        terminateClient?.()
        finishCancellation()
      }, 120000)
    })
  }
  const onINT = () => interrupt('SIGINT')
  const onTERM = () => interrupt('SIGTERM')
  process.on('SIGINT', onINT)
  process.on('SIGTERM', onTERM)
  try {
    await mkdir(root, { mode: 0o700 })
    rootCreated = true
    await atomicSummary(initial)
    await mkdir(join(root, 'captures'), { mode: 0o700 })
    sink = await createStudioEvidenceSink({
      root,
      token,
      onSummary: async (summary) => {
        if (
          summary.runID !== identity.runID ||
          summary.sourceHelper?.sha256 !== identity.sourceHelper.sha256
        )
          throw new Error('Compact summary identity mismatch')
        remoteSummary = summary
        await atomicSummary({
          ...summary,
          complete: false,
          status: summary.status === 'passed' ? 'partial' : summary.status,
          runner: { state: 'settling', hostCleanup: 'pending' },
        })
      },
      onSummaryPersisted: (summary) => {
        if (!signalled || !finishCancellation || cancellationExpired) return
        // Called only after the authenticated compact-summary HTTP response
        // finishes. The transport retires control I/O before posting it.
        cancellationAcknowledged =
          summary.helper?.settled === true &&
          summary.helper?.controlRetired === true
        finishCancellation()
        terminateClient?.()
      },
    })
    const sinkURL = await sink.listen()
    const common = {
      baseURL: options.url,
      timeoutMs: options.timeoutMs,
      cases: options.cases,
      captureDirectory: join(root, 'captures'),
    }
    const qualification =
      options.framework === 'react'
        ? {
            ...common,
            backend: options.backend,
            expectedBackend: options['expect-backend'],
          }
        : options.framework === 'next'
        ? {
            ...common,
            actualBackend: options['expect-backend'],
            ...(options['expect-auto-backend']
              ? { actualAutoBackend: options['expect-auto-backend'] }
              : {}),
          }
        : {
            ...common,
            kind: options.framework,
            actualBackend: options['expect-backend'],
            ...(options['expect-auto-backend']
              ? { actualAutoBackend: options['expect-auto-backend'] }
              : {}),
          }
    const source = buildStudioCLITransport({
      qualifierSource: qualify.toString(),
      options: qualification,
      identity,
      token,
      sinkURL,
    })
    const handle = await open(script, 'wx', 0o600)
    driverWritten = true
    try {
      await handle.writeFile(source)
    } finally {
      await handle.close()
    }
    if (signalled)
      throw new Error(`Interrupted by ${signalled} before CLI execution`)
    cliResult = await runCLI(script)
    if (
      cliResult.code !== 0 ||
      cliResult.signal ||
      cliResult.timedOut ||
      signalled
    )
      throw new Error(
        signalled
          ? `Interrupted by ${signalled}; owned cleanup is reported from authenticated final evidence when available`
          : `CLI ended without success (exit ${cliResult.code}, signal ${
              cliResult.signal ?? 'none'
            }, deadline ${cliResult.timedOut})`
      )
    if (!remoteSummary)
      throw new Error(
        'No transport-derived compact summary was persisted; CLI/browser capability may be unavailable'
      )
    if (!cliResult.completionObserved)
      throw new Error(
        'CLI did not confirm the transport finished after summary persistence'
      )
  } catch (error) {
    failure = boundedError(error)
  } finally {
    const cleanupErrors = []
    if (cancellationWait) await cancellationWait
    clearTimeout(cancellationTimer)
    if (sink) {
      try {
        await sink.stop()
        sinkClosed = true
      } catch (error) {
        cleanupErrors.push(error)
      }
    }
    if (driverWritten) {
      try {
        await unlink(script)
        scriptRemoved = true
      } catch (error) {
        cleanupErrors.push(error)
      }
    }
    hostCleanup = cleanupErrors.length ? 'unverified' : 'settled'
    if (cleanupErrors.length) failure ??= boundedError(cleanupErrors[0])
  }
  if (!rootCreated)
    throw new Error(failure?.message ?? 'Output acquisition failed')
  const artifacts = [...(sink?.artifacts ?? []), ...logs]
  // Screenshots already written by actual helpers: stream hashes, never load or
  // parse large reports to construct the summary. Do not follow symlinks.
  try {
    const captures = join(root, 'captures')
    let bytes = artifacts.reduce((sum, artifact) => sum + artifact.bytes, 0)
    for (const entry of await readdir(captures, { withFileTypes: true })) {
      if (!entry.isFile() || !/^[A-Za-z0-9_.-]+\.png$/.test(entry.name))
        throw new Error('Unexpected non-owned capture entry')
      if (artifacts.length >= 256)
        throw new Error('Total owned artifact count exceeds 256')
      const path = join(captures, entry.name)
      const info = await lstat(path)
      if (
        !info.isFile() ||
        info.size > 200 * 1024 * 1024 ||
        bytes + info.size > 2 * 1024 * 1024 * 1024
      )
        throw new Error('Total owned artifact byte budget exceeded')
      const digest = createHash('sha256')
      for await (const chunk of createReadStream(path)) digest.update(chunk)
      artifacts.push({
        path: relative(root, path),
        bytes: info.size,
        sha256: digest.digest('hex'),
      })
      bytes += info.size
    }
  } catch (error) {
    failure ??= boundedError(error)
  }
  const summary = remoteSummary ?? initial
  const complete =
    summary.complete === true &&
    !failure &&
    !signalled &&
    hostCleanup === 'settled' &&
    cliResult?.code === 0 &&
    cliResult.completionObserved === true
  const final = {
    ...summary,
    status: signalled
      ? 'interrupted'
      : complete
      ? 'passed'
      : summary.status === 'passed'
      ? 'partial'
      : summary.status,
    complete,
    finishedAt: new Date().toISOString(),
    firstError: summary.firstError ?? failure,
    ownership: {
      ...summary.ownership,
      ...((signalled &&
        cancellationWait &&
        (!cancellationAcknowledged || cancellationExpired)) ||
      cliResult?.timedOut
        ? { status: 'unverified' }
        : {}),
    },
    originalArtifacts: artifacts,
    runner: {
      state: 'finished',
      hostCleanup,
      generatedScriptRemoved: scriptRemoved,
      sinkClosed,
      cli: cliResult,
      signal: signalled,
      cancellation: signalled
        ? {
            requested: true,
            finalSummaryAcknowledged: cancellationAcknowledged,
            deadlineExceeded: cancellationExpired,
            waitLimitMs: 120000,
            helperAbortObserved:
              summary.cancellation?.deliveredToHelper === true,
          }
        : null,
      error: failure,
      retention:
        'Owned output is intentionally retained; remove only this run root when no longer needed.',
    },
  }
  await atomicSummary(final)
  process.off('SIGINT', onINT)
  process.off('SIGTERM', onTERM)
  console.log(
    JSON.stringify({
      schemaVersion: 1,
      runID: identity.runID,
      status: final.status,
      complete,
      summary: summaryPath,
      counts: final.counts,
    })
  )
  if (!complete) process.exitCode = signalled ? 130 : 1

  function runCLI(filename) {
    return new Promise((resolveResult, reject) => {
      const streams = {
        stdout: { chunks: [], retained: 0, total: 0 },
        stderr: { chunks: [], retained: 0, total: 0 },
      }
      const logLimit = 1024 * 1024
      let timedOut = false
      let settled = false
      let killTimer
      // Cell 900s + cleanup120s + at most60 independently capped5s writes,
      // followed by host grace. Killing this client never proves remote cleanup.
      const deadline = setTimeout(() => {
        timedOut = true
        interrupt('runner-deadline')
      }, 1330000)
      child = spawn(
        'playwright-cli',
        [
          `-s=${options.session}`,
          '--raw',
          'run-code',
          `--filename=${filename}`,
        ],
        { cwd, stdio: ['ignore', 'pipe', 'pipe'] }
      )
      terminateClient = () => {
        child.kill('SIGTERM')
        if (!killTimer)
          killTimer = setTimeout(() => child.kill('SIGKILL'), 2000)
      }
      for (const key of ['stdout', 'stderr'])
        child[key].on('data', (chunk) => {
          const stream = streams[key]
          stream.total += chunk.length
          const take = Math.min(chunk.length, logLimit - stream.retained)
          if (take > 0) {
            stream.chunks.push(Buffer.from(chunk.subarray(0, take)))
            stream.retained += take
          }
        })
      child.once('error', (error) => {
        if (!settled) {
          settled = true
          terminateClient = null
          clearTimeout(deadline)
          clearTimeout(killTimer)
          reject(error)
        }
      })
      child.once('close', async (code, signal) => {
        if (settled) return
        settled = true
        terminateClient = null
        clearTimeout(deadline)
        clearTimeout(killTimer)
        try {
          const logCounts = {}
          const completionObserved =
            Buffer.concat(streams.stdout.chunks)
              .toString('utf8')
              .includes(`SG_STUDIO_FINISHED:${identity.runID}:passed`) ||
            Buffer.concat(streams.stdout.chunks)
              .toString('utf8')
              .includes(`SG_STUDIO_FINISHED:${identity.runID}:failed`)
          for (const key of ['stdout', 'stderr']) {
            const stream = streams[key]
            const bytes = Buffer.from(
              Buffer.concat(stream.chunks)
                .toString('utf8')
                .replaceAll(token, '[redacted token]')
            )
            const path = `cli-${key}.log`
            await writeFile(join(root, path), bytes, {
              flag: 'wx',
              mode: 0o600,
            })
            logs.push({ path, bytes: bytes.length, sha256: hash(bytes) })
            logCounts[key] = {
              totalBytes: stream.total,
              retainedBytes: bytes.length,
              truncated: stream.total > stream.retained,
            }
          }
          resolveResult({
            code,
            signal,
            timedOut,
            completionObserved,
            logs: logCounts,
          })
        } catch (error) {
          reject(error)
        }
      })
    })
  }
}

try {
  const options = parse(process.argv.slice(2))
  if (options === null) process.stdout.write(HELP)
  else await main(options)
} catch (error) {
  // Validation failures occur before resource acquisition; no token is printed.
  console.error(
    JSON.stringify({
      schemaVersion: 1,
      status: 'failed',
      error: boundedError(error),
    })
  )
  process.exitCode = 1
}

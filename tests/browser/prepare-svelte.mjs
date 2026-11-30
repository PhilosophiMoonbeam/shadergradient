import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  lstat,
  mkdir,
  open,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  loadPreparedNativeConsumers,
  prepareNativeConsumers,
  fingerprintPackedConsumerVerification,
} from '../svelte/package-consumers.mjs'
import { navigateAndCaptureBackendCapabilities } from './backend-capabilities.mjs'
import { chromiumLaunchOptions } from './chromium.mjs'
import { preparedRuntimeLaunch } from './prepared-runtime-launch.mjs'
import { qualifyCanvas } from '../parity/canvas-qualify.mjs'
import {
  frameworkConsumerCells,
  qualifyPackedFrameworkPage,
} from '../parity/package-consumers.mjs'
import { qualifyNativeRetirement } from '../parity/native-retirement-qualify.mjs'
import { qualifyStarterControls } from '../parity/starter-qualify.mjs'
import { originalStarterCells } from '../parity/original-starters.mjs'
import {
  belongsToOriginalPhase,
  claimStarterControlSlot,
  packedStarterBackends,
  packedStarterTargetId,
  starterArchiveBudgetBytes,
  starterCaptureLimit,
  starterControlSlots,
  starterLogicalReportLimit,
} from './starter-evidence-policy.mjs'

// F28 prepares once, then passes this exact manifest to its webServer/projects.
// Importing this facade does not pack, install, launch a server, or launch a browser.
// Verification launches the original prepared starter snapshots as well as the
// full-feature consumers; neither path performs another install or build.
export async function prepareSvelteBrowserConsumers(options = {}) {
  return await prepareNativeConsumers(options)
}

const cells = [
  ['plain-current', 'plain', '5.57.3', 3112],
  ['kit-current', 'kit', '5.57.3', 3113],
  ['plain-lower', 'plain', '5.40.0', 3115],
  ['kit-lower', 'kit', '5.57.1', 3116],
]
const mainViews = ['square', 'wide', 'tall']
const allViews = [...mainViews, 'independent']
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const errorText = (error) => {
  // Diagnostic formatting must not replace a frozen/primitive original reason,
  // even when stack/message or the value's coercion hooks themselves throw.
  try {
    const stack = error?.stack
    if (typeof stack === 'string') return stack
  } catch {}
  try {
    const message = error?.message
    if (typeof message === 'string') return message
  } catch {}
  try {
    return String(error)
  } catch {
    return '[Thrown value cannot be safely formatted]'
  }
}
const noFailure = Symbol('no original runtime failure')
const inside = (root, path) => {
  const child = relative(root, path)
  return (
    child === '' ||
    (!child.startsWith(`..${sep}`) && child !== '..' && !isAbsolute(child))
  )
}

// This is a real Node preload, not an SSR approximation. Both compiled plain SSR
// and the production Kit process run with fetch denied before any app imports.
const ssrGuard = `import { writeFileSync } from 'node:fs';
const path = process.env.SHADERGRADIENT_SSR_GUARD;
if (!path) throw new Error('Missing owned SSR guard evidence path');
const evidence = { armed: true, pid: process.pid, node: process.version, attempts: 0, firstURL: null };
const save = () => writeFileSync(path, JSON.stringify(evidence));
save();
Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value(input) {
  evidence.attempts++;
  evidence.firstURL ??= String(input?.url ?? input).slice(0, 2048);
  save();
  throw new Error('Packed native SSR attempted an asset/network fetch: ' + evidence.firstURL);
} });
`

class OwnedResources {
  entries = []
  closing = false
  register(name, stop) {
    const entry = { name, status: 'registered', promise: null }
    const release = () => {
      // Defer stop until the acquisition's promise has been assigned, including
      // when an abort is delivered synchronously by the acquisition itself.
      entry.promise ??= Promise.resolve()
        .then(stop)
        .then(
          () => {
            entry.status = 'released'
          },
          (error) => {
            entry.status = 'failed'
            entry.error = errorText(error)
            throw error
          }
        )
      return entry.promise
    }
    entry.release = release
    this.entries.push(entry)
    // A pending operation may register its owned result while cleanup awaits
    // another resource. Release it too, rather than throwing away its handle.
    if (this.closing) void release().catch(() => {})
    return release
  }
  async close() {
    this.closing = true
    const errors = []
    const visited = new Set()
    for (;;) {
      const entry = this.entries.findLast((item) => !visited.has(item))
      if (!entry) return errors
      visited.add(entry)
      try {
        await entry.release()
      } catch (error) {
        errors.push(error)
      }
    }
  }
  snapshot() {
    return this.entries.map(({ name, status, error }) => ({
      name,
      status,
      ...(error ? { error } : {}),
    }))
  }
}

async function assertFreePort(run, port) {
  run.signal.throwIfAborted()
  const server = createServer()
  let listening
  const close = run.resources.register(`port-probe:${port}`, async () => {
    await listening?.catch(() => {})
    if (server.listening)
      await new Promise((accept, reject) =>
        server.close((error) => (error ? reject(error) : accept()))
      )
  })
  try {
    run.signal.throwIfAborted()
    listening = new Promise((accept, reject) => {
      server.once('error', reject)
      server.listen({ host: '127.0.0.1', port, exclusive: true }, accept)
    })
    await listening
    run.signal.throwIfAborted()
  } catch (error) {
    run.fail(error)
    throw error
  } finally {
    await close()
  }
}

async function within(action, timeout, description, signal) {
  signal?.throwIfAborted()
  let timer
  let onAbort
  const cancelled = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${description}: exceeded ${timeout}ms`)),
      timeout
    )
    if (signal) {
      onAbort = () => reject(signal.reason)
      if (signal.aborted) onAbort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }
  })
  try {
    const value = await Promise.race([
      Promise.resolve().then(() => {
        signal?.throwIfAborted()
        return action()
      }),
      cancelled,
    ])
    signal?.throwIfAborted()
    return value
  } finally {
    clearTimeout(timer)
    if (onAbort) signal.removeEventListener('abort', onAbort)
  }
}

async function releaseOwned(releases, primary, description) {
  const errors = []
  for (const release of releases) {
    try {
      await release()
    } catch (error) {
      errors.push(error)
    }
  }
  if (errors.length) {
    // The registered release journal retains every cleanup failure. Never
    // replace an original rejection, including undefined/null/frozen reasons.
    if (primary !== noFailure) throw primary
    throw new AggregateError(errors, description)
  }
}

async function poll(
  run,
  description,
  observe,
  predicate,
  timeout = run.timeout
) {
  const deadline = Date.now() + timeout
  let value
  while (Date.now() < deadline) {
    run.signal.throwIfAborted()
    value = await within(
      observe,
      Math.max(1, deadline - Date.now()),
      description,
      run.signal
    )
    if (predicate(value)) return value
    await delay(60, undefined, { signal: run.signal })
  }
  throw new Error(
    `${description}: timed out; last actual observation: ${JSON.stringify(
      value
    )}`
  )
}

export function startProcess(run, name, launch, env = {}) {
  run.signal.throwIfAborted()
  let child
  let exited = false
  let closed = false
  let failure = noFailure
  let exit
  let output = ''
  let omittedBytes = 0
  let finish
  const completion = new Promise((accept) => {
    finish = accept
  })
  const logPath = resolve(run.root, `${name}.log`)
  const args = [...launch.args]
  // spawn(detached:true) already gives this exact owned child its own session.
  // A second setsid inside bwrap escapes that group and leaves Node/stdio alive.
  let removedNewSession = false
  if (
    process.platform !== 'win32' &&
    launch.command.split('/').at(-1) === 'bwrap'
  ) {
    const option = args.indexOf('--new-session')
    const command = args.indexOf('--')
    if (option >= 0 && (command < 0 || option < command)) {
      args.splice(option, 1)
      removedNewSession = true
    }
  }
  const termination = {
    signals: [],
    pipesDetached: false,
    group: { status: 'not-acquired', pid: null },
  }
  const observeGroup = () => {
    if (!child?.pid) return 'not-acquired'
    const group = termination.group
    if (group.status === 'gone') return 'gone'
    group.pid = process.platform === 'win32' ? null : child.pid
    group.checkedAt = new Date().toISOString()
    if (process.platform === 'win32') {
      group.status = 'unverified'
      group.observationError =
        'This platform cannot verify a detached POSIX process group.'
      return group.status
    }
    try {
      process.kill(-child.pid, 0)
      group.status = 'present'
    } catch (error) {
      group.status = error.code === 'ESRCH' ? 'gone' : 'unverified'
      if (error.code !== 'ESRCH') group.observationError = errorText(error)
    }
    return group.status
  }
  const settleGroup = async () => {
    const deadline = Date.now() + 4000
    while (observeGroup() === 'present' && Date.now() < deadline)
      // Cleanup must finish its own bounded drain even after caller abort.
      await delay(100)
    const group = termination.group
    if (group.status === 'present') {
      group.observedPresentAfterDeadline = true
      group.status = 'unverified'
    }
    if (!['gone', 'not-acquired'].includes(group.status))
      throw new Error(
        `${name}: owned process group ${
          child?.pid ?? 'unavailable'
        } disappearance is ${group.status}`
      )
  }
  const sendChild = (signal) => {
    if (!exited && child.exitCode === null && child.signalCode === null) {
      const delivered = child.kill(signal)
      termination.signals.push({ signal, target: child.pid, delivered })
    }
  }
  const send = (signal) => {
    if (!child?.pid) return
    if (process.platform !== 'win32' && termination.group.status === 'gone') {
      sendChild(signal)
      return
    }
    try {
      if (process.platform !== 'win32') process.kill(-child.pid, signal)
      else child.kill(signal)
      termination.signals.push({
        signal,
        target: process.platform !== 'win32' ? -child.pid : child.pid,
      })
    } catch (error) {
      if (error.code !== 'ESRCH') throw error
      termination.group.status =
        process.platform === 'win32' ? 'unverified' : 'gone'
      termination.group.pid = process.platform === 'win32' ? null : child.pid
      termination.group.checkedAt = new Date().toISOString()
      // The direct child is still owned even if setup failed before its group
      // existed. Never search for or signal an unrelated PID/name/port.
      sendChild(signal)
    }
  }
  const stop = run.resources.register(`process:${name}`, async () => {
    try {
      if (child?.pid) {
        // A reaped leader and closed pipes do not prove that its descendants
        // exited. The registered release resolves only after PGID disappearance.
        send('SIGTERM')
        let graceful = closed
        if (!graceful) {
          try {
            await within(
              () => completion,
              4000,
              `${name}: graceful exit and stdio drain`
            )
            graceful = true
          } catch (error) {
            termination.gracefulError = errorText(error)
          }
        }
        if (!graceful || observeGroup() !== 'gone') {
          send('SIGKILL')
          if (!closed)
            await within(
              () => completion,
              4000,
              `${name}: forced exit and stdio drain`
            )
        }
        await settleGroup()
        if (!exited && failure === noFailure)
          throw new Error(
            `${name}: stdio closed without an observed process exit`
          )
      } else if (child && !closed) {
        // Failed spawn still owns its ChildProcess streams until real close.
        await within(
          () => completion,
          4000,
          `${name}: failed-spawn stdio drain`
        )
      }
    } finally {
      // A cleanup defect must never retain the controller event loop or erase
      // the log/real PID evidence needed to clean up that exact owned process.
      child?.stdout?.destroy()
      child?.stderr?.destroy()
      child?.unref()
      termination.pipesDetached = true
      await run.save(`${name}.log`, output)
    }
  })
  const environment = { ...process.env, ...launch.env, ...env }
  delete environment.NODE_PATH
  environment.NODE_OPTIONS = env.NODE_OPTIONS ?? ''
  try {
    run.signal.throwIfAborted()
    child = spawn(launch.command, args, {
      cwd: launch.cwd,
      env: environment,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    if (child.pid) {
      termination.group.pid = process.platform === 'win32' ? null : child.pid
      termination.group.status = 'unverified'
    }
    const append = (chunk) => {
      const available = Math.max(0, 1024 * 1024 - Buffer.byteLength(output))
      const bytes = Buffer.from(chunk)
      output += bytes.subarray(0, available).toString()
      omittedBytes += Math.max(0, bytes.length - available)
    }
    child.once('error', (error) => {
      failure = error
      // Node emits close after a failed spawn as well. An error alone is not
      // evidence of leader exit or stdio closure.
    })
    child.once('exit', (code, signal) => {
      exit = { code, signal }
      exited = true
    })
    child.once('close', (code, signal) => {
      exit ??= { code, signal }
      closed = true
      finish()
    })
    child.stdout?.on('data', append)
    child.stderr?.on('data', append)
  } catch (error) {
    failure = error
    if (!child) finish()
  }
  return {
    stop,
    completion,
    get output() {
      return output
    },
    assertRunning() {
      if (failure !== noFailure) throw failure
      if (exited || closed)
        throw new Error(
          `${name}: production process exited ${JSON.stringify(
            exit
          )}\n${output}`
        )
    },
    assertSuccess() {
      if (failure !== noFailure) throw failure
      assert.equal(
        exit?.code,
        0,
        `${name}: command failed ${JSON.stringify(exit)}\n${output}`
      )
      assert.equal(
        omittedBytes,
        0,
        `${name}: command output exceeded evidence budget`
      )
    },
    evidence() {
      return {
        command: launch.command,
        declaredArgs: launch.args,
        args,
        removedNewSession,
        cwd: launch.cwd,
        pid: child?.pid ?? null,
        processGroup:
          process.platform !== 'win32' ? (child?.pid ?? null) : null,
        exited,
        closed,
        exit: exit ?? null,
        termination,
        logPath,
        omittedBytes,
      }
    },
  }
}

async function readGuard(path) {
  const evidence = JSON.parse(await readFile(path, 'utf8'))
  assert.equal(
    evidence.armed,
    true,
    'The actual server process must arm the SSR fetch guard'
  )
  assert.equal(
    evidence.attempts,
    0,
    `Actual SSR attempted asset fetch: ${JSON.stringify(evidence)}`
  )
  return evidence
}

async function requestDocument(run, url) {
  const response = await fetch(url, {
    signal: AbortSignal.any([run.signal, AbortSignal.timeout(run.timeout)]),
  })
  assert.equal(response.status, 200, `${url}: production HTTP response`)
  assert.match(response.headers.get('content-type') ?? '', /text\/html/i)
  const html = await response.text()
  assert.ok(
    Buffer.byteLength(html) <= 2 * 1024 * 1024,
    'Production document exceeds owned evidence budget'
  )
  return html
}

async function inspectNativeSSRCanvases(
  run,
  browser,
  consumer,
  html,
  { starter = false } = {}
) {
  run.signal.throwIfAborted()
  let creating
  let creatingPage
  let primary = noFailure
  const close = run.resources.register(
    `context:${consumer.id}:ssr-dom`,
    async () => {
      await within(
        async () => {
          const context = await creating?.catch(() => null)
          await context?.close()
          const page = await creatingPage?.catch(() => null)
          await page?.close()
        },
        5000,
        `${consumer.id}: close SSR DOM parser context`
      )
    }
  )
  try {
    run.signal.throwIfAborted()
    creating = browser.newContext({
      javaScriptEnabled: false,
      offline: true,
      serviceWorkers: 'block',
    })
    const context = await within(
      () => creating,
      run.timeout,
      'create SSR DOM parser context',
      run.signal
    )
    run.signal.throwIfAborted()
    creatingPage = context.newPage()
    const page = await within(
      () => creatingPage,
      run.timeout,
      'create SSR DOM parser page',
      run.signal
    )
    page.setDefaultTimeout(run.timeout)
    await page.setContent(html, {
      waitUntil: 'domcontentloaded',
      timeout: run.timeout,
    })
    const observation = await within(
      () =>
        page.evaluate(() => {
          const all = [...document.querySelectorAll('canvas')]
          const external = all.filter((canvas) =>
            canvas.closest('[data-testid="external-host"]')
          )
          return {
            totalCanvasCount: all.length,
            nativeCanvasCount: all.length - external.length,
            consumerOwnedThrelteHostCanvasCount: external.length,
            externalHostHTML:
              document.querySelector('[data-testid="external-host"]')
                ?.outerHTML ?? null,
            starter: {
              heading: document.querySelector('main h1')?.textContent ?? null,
              text: document.querySelector('main')?.textContent?.trim() ?? '',
              controls: document.querySelectorAll(
                'main input, main select, main button'
              ).length,
              deferredFallbacks: document.querySelectorAll(
                '[data-fallback-status="deferred"]'
              ).length,
              request:
                document
                  .querySelector('[data-request-label]')
                  ?.getAttribute('data-request-label') ?? null,
              preset:
                document
                  .querySelector('[data-request-preset]')
                  ?.getAttribute('data-request-preset') ?? null,
            },
            oracle:
              'actual compiled SSR HTML parsed with JavaScript disabled; only the explicit consumer-owned external Threlte host is a non-native canvas surface',
          }
        }),
      run.timeout,
      'inspect actual SSR canvas DOM',
      run.signal
    )
    assert.equal(
      observation.nativeCanvasCount,
      0,
      'Native Canvas/Source/View must not SSR a canvas'
    )
    assert.equal(
      observation.consumerOwnedThrelteHostCanvasCount,
      starter ? 0 : consumer.kind === 'plain' ? 1 : 0,
      'Preserve the actual consumer-owned Threlte SSR host markup, not a fabricated native canvas'
    )
    if (starter) {
      assert.ok(
        observation.starter.heading?.trim(),
        'Original SSR must preserve a useful page heading'
      )
      assert.ok(
        observation.starter.text.length > 150,
        'Original SSR must preserve useful page content'
      )
      assert.ok(
        observation.starter.controls >= 20,
        'Original controls must arrive in actual compiled SSR HTML'
      )
      assert.ok(
        observation.starter.deferredFallbacks > 0,
        'Original native SSR must preserve its real deferred palette'
      )
    } else delete observation.starter
    return observation
  } catch (error) {
    primary = error
    run.fail(error)
    throw error
  } finally {
    await releaseOwned([close], primary, 'SSR DOM parser cleanup failed')
  }
}

async function verifySSR(
  run,
  consumer,
  serverGuardPath,
  browser,
  { starter = false, evidence, launchCell } = {}
) {
  run.signal.throwIfAborted()
  if (starter && consumer.kind === 'kit')
    return await verifyStarterKitSSR(
      run,
      browser,
      consumer,
      serverGuardPath,
      evidence
    )
  if (consumer.kind === 'plain') {
    const entry = consumer.artifacts.ssr?.entry
    assert.ok(
      isAbsolute(entry ?? ''),
      `${consumer.id}: missing actual compiled Svelte SSR entry`
    )
    assert.ok(
      inside(consumer.root, await realpath(entry)),
      'Compiled SSR entry must belong to the isolated consumer'
    )
    run.signal.throwIfAborted()
    const runnerName = `${consumer.id}-render.mjs`
    const runner = resolve(run.root, runnerName)
    const compiledPath = resolve(run.root, `${consumer.id}-compiled-ssr.json`)
    let runnerWrite
    const stopRunner = run.resources.register(
      `temporary:${runnerName}`,
      async () => {
        await runnerWrite?.catch(() => {})
        await rm(runner, { force: true })
      }
    )
    runnerWrite = run.save(
      runnerName,
      `import { writeFileSync } from 'node:fs';
const names = ['window','document','HTMLElement','HTMLCanvasElement','WebGLRenderingContext','WebGL2RenderingContext','ResizeObserver','IntersectionObserver','requestAnimationFrame'];
if (names.some(name => name in globalThis)) throw new Error('Compiled SSR is not running without browser globals');
const { render, App } = await import(${JSON.stringify(
        pathToFileURL(entry).href
      )});
if (typeof render !== 'function' || !App) throw new Error('Compiled SSR entry must publicly export render and App');
const first = render(App); const html = first.body; const head = first.head;
const second = render(App); const repeated = second.body;
if (html !== repeated) throw new Error('Separate compiled Svelte SSR renders leaked instance state');
writeFileSync(${JSON.stringify(compiledPath)}, JSON.stringify({ html, head, browserGlobalsAbsent: true, node: process.version, renders: 2 }));
`
    )
    await runnerWrite
    run.signal.throwIfAborted()
    const guardPath = resolve(
      run.root,
      `${consumer.id}-compiled-ssr-guard.json`
    )
    const child = await run.startPrepared(
      launchCell ?? consumer,
      launchCell ? 'starter' : 'consumer',
      `${consumer.id}-compiled-ssr`,
      { guardPath, compiledSSR: { entry: runner, output: compiledPath } }
    )
    let primary = noFailure
    try {
      await poll(
        run,
        'compiled Svelte SSR process completion',
        async () =>
          await Promise.race([
            child.completion.then(() => true),
            delay(30).then(() => false),
          ]),
        Boolean
      )
      child.assertSuccess()
      const rendered = JSON.parse(await readFile(compiledPath, 'utf8'))
      assert.ok(
        Buffer.byteLength(rendered.html) <= 2 * 1024 * 1024,
        'Compiled SSR HTML exceeds the owned document budget'
      )
      if (evidence)
        Object.assign(evidence, {
          entry,
          htmlSha256: digest(rendered.html),
          htmlBytes: Buffer.byteLength(rendered.html),
          renders: rendered.renders,
          browserGlobalsAbsent: rendered.browserGlobalsAbsent,
        })
      if (!starter) {
        assert.match(rendered.html, /data-gradient-fallback="deferred"/)
        assert.match(rendered.html, /data-testid="mirror-view-square"/)
      }
      const canvasDOM = await inspectNativeSSRCanvases(
        run,
        browser,
        consumer,
        rendered.html,
        { starter }
      )
      const htmlPath = starter
        ? await run.save(`${consumer.id}-compiled-ssr.html`, rendered.html)
        : undefined
      const result = {
        kind: 'installed-native-vite-compiled-svelte-server-render',
        entry,
        htmlSha256: digest(rendered.html),
        ...(htmlPath ? { htmlPath } : {}),
        htmlBytes: Buffer.byteLength(rendered.html),
        ...canvasDOM,
        renders: rendered.renders,
        browserGlobalsAbsent: rendered.browserGlobalsAbsent,
        fetch: await readGuard(guardPath),
        process: child.evidence(),
      }
      if (evidence) Object.assign(evidence, result)
      return result
    } catch (error) {
      primary = error
      run.fail(error)
      throw error
    } finally {
      try {
        await releaseOwned(
          [child.stop, stopRunner],
          primary,
          'Compiled SSR process/runner cleanup failed'
        )
      } finally {
        if (evidence) evidence.process = child.evidence()
      }
    }
  }
  const cases = [
    { request: `packed-alpha-${randomUUID()}`, color: '#1122ee' },
    { request: `packed-beta-${randomUUID()}`, color: '#ee2211' },
  ]
  const documents = await Promise.all(
    [...cases, cases[0]].map(async ({ request, color }) => {
      const url = new URL('/', consumer.baseURL)
      url.searchParams.set('request', request)
      url.searchParams.set('color1', color)
      const html = await requestDocument(run, url)
      assert.match(html, /data-testid="ssr-content"/)
      assert.ok(
        html.includes(`data-request="${request}"`),
        'SSR must render this actual request label'
      )
      assert.ok(
        html.includes(`data-color1="${color}"`),
        'SSR must render this actual request color'
      )
      assert.match(html, /data-native-fallback="deferred"/)
      assert.match(html, /data-testid="mirror-view-square"/)
      assert.doesNotMatch(html, /<canvas(?:\s|>)/i)
      return { request, color, html, url: url.href }
    })
  )
  assert.equal(
    documents[0].html,
    documents[2].html,
    'Repeated request must not retain another request settings'
  )
  assert.ok(
    !documents[0].html.includes(cases[1].request),
    'Concurrent SSR requests must not share labels'
  )
  assert.ok(
    !documents[1].html.includes(cases[0].request),
    'Concurrent SSR requests must not share labels'
  )
  const requestEvidence = []
  for (const [index, item] of documents.entries()) {
    const path = await run.save(`${consumer.id}-ssr-${index}.html`, item.html)
    requestEvidence.push({
      url: item.url,
      request: item.request,
      color: item.color,
      path,
      sha256: digest(item.html),
      bytes: Buffer.byteLength(item.html),
      canvasCount: 0,
    })
  }
  const away = await requestDocument(run, new URL('/away', consumer.baseURL))
  assert.doesNotMatch(away, /<canvas(?:\s|>)/i)
  return {
    kind: 'compiled-kit-adapter-production-http',
    concurrentRequests: requestEvidence,
    fallback: 'useful server-rendered content and deferred native fallback',
    fetch: await readGuard(serverGuardPath),
    away: { sha256: digest(away), canvasCount: 0 },
  }
}

async function verifyStarterKitSSR(run, browser, consumer, guard, evidence) {
  const result = evidence ?? {}
  Object.assign(result, {
    kind: 'original-kit-adapter-node-snapshot-http',
    status: 'running',
    requests: [],
  })
  const cases = [
    { request: `starter-alpha-${run.id}`, preset: 'halo' },
    { request: `starter-beta-${run.id}`, preset: 'mint' },
  ]
  const documents = await Promise.all(
    [...cases, cases[0]].map(async (item, index) => {
      const url = new URL('/', consumer.baseURL)
      for (const [key, value] of Object.entries(item))
        url.searchParams.set(key, value)
      const html = await requestDocument(run, url)
      result.requests[index] = {
        ...item,
        url: url.href,
        path: await run.save(`${consumer.id}-ssr-${index}.html`, html),
        sha256: digest(html),
        bytes: Buffer.byteLength(html),
      }
      return html
    })
  )
  for (const [index, html] of documents.entries()) {
    const item = result.requests[index]
    item.dom = await inspectNativeSSRCanvases(run, browser, consumer, html, {
      starter: true,
    })
    assert.equal(item.dom.starter.request, item.request)
    assert.equal(item.dom.starter.preset, item.preset)
    for (const other of cases)
      if (other.request !== item.request)
        assert.ok(
          !html.includes(other.request),
          'Original Kit SSR request state leaked'
        )
  }
  assert.equal(
    documents[0],
    documents[2],
    'Original repeated Kit SSR must remain stable across another request'
  )
  const away = await requestDocument(run, new URL('/away', consumer.baseURL))
  result.away = {
    path: await run.save(`${consumer.id}-away-ssr.html`, away),
    sha256: digest(away),
    bytes: Buffer.byteLength(away),
  }
  assert.match(away, /A quiet page without a canvas/)
  assert.doesNotMatch(away, /<canvas(?:\s|>)/i)
  result.fetch = await readGuard(guard)
  result.status = 'passed'
  return result
}

async function acquireStarterPage(run, browser, name) {
  let acquiring
  let creatingPage
  const close = run.resources.register(`context:${name}`, async () => {
    await within(
      async () => {
        const context = await acquiring?.catch(() => null)
        await context?.close()
        const page = await creatingPage?.catch(() => null)
        await page?.close()
      },
      5000,
      `${name}: close owned starter context`
    )
  })
  run.signal.throwIfAborted()
  acquiring = browser.newContext({
    viewport: { width: 1000, height: 800 },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  })
  const context = await within(
    () => acquiring,
    run.timeout,
    `${name}: create starter context`,
    run.signal
  )
  run.signal.throwIfAborted()
  creatingPage = context.newPage()
  const page = await within(
    () => creatingPage,
    run.timeout,
    `${name}: create starter page`,
    run.signal
  )
  page.setDefaultTimeout(run.timeout)
  page.setDefaultNavigationTimeout(run.timeout)
  return { page, close }
}

async function starterReady(run, page, evidence) {
  return await poll(
    run,
    'original starter current-generation final output',
    async () => {
      const state = await page.evaluate(() =>
        window.packedGradientStarter?.observe()
      )
      evidence.currentObservation = state ?? null
      if (state?.rendererState.status === 'unsupported')
        evidence.unsupported = { observed: true, observation: state }
      if (
        state?.errors.length ||
        state?.readiness.status === 'failed' ||
        ['unsupported', 'error', 'lost'].includes(state?.rendererState.status)
      )
        throw new Error(
          `Original starter rendering failed: ${JSON.stringify(state)}`
        )
      return state
    },
    (state) =>
      state?.rendererState.status === 'ready' &&
      state.readiness.status === 'final-ready' &&
      state.finalFrame?.completed === true &&
      state.finalFrame.generation === state.rendererState.generation &&
      state.finalFrame.generation === state.readiness.generation &&
      state.finalFrame.sequence === state.readiness.sequence
  )
}

function assertStarterRetired(observation) {
  assert.equal(observation.rendererState.status, 'disposed')
  assert.equal(observation.disposal.authority, 'canvas')
  assert.equal(observation.disposal.requested, true)
  assert.equal(observation.disposal.settled, true)
  assert.equal(observation.disposal.ownedRendererDisposed, true)
  assert.equal(observation.disposal.lateFrames, 0)
  assert.equal(observation.disposal.lateReadyTransitions, 0)
  assert.deepEqual(observation.errors, [])
}

async function retireStarter(run, page, evidence, navigation = false) {
  const observe = () =>
    page.evaluate(
      (navigation) =>
        (navigation
          ? window.__packedStarterNavigation.hook
          : window.packedGradientStarter
        ).observe(),
      navigation
    )
  try {
    await within(
      () =>
        page.evaluate(async (navigation) => {
          const hook = navigation
            ? window.__packedStarterNavigation.hook
            : window.packedGradientStarter
          await hook.unmount()
        }, navigation),
      run.timeout,
      'await original starter aggregate owned retirement',
      run.signal
    )
  } catch (error) {
    try {
      evidence.retirementFailure = await within(
        observe,
        2000,
        'capture original starter retirement failure'
      )
    } catch (captureError) {
      evidence.retirementCaptureError = errorText(captureError)
    }
    throw error
  }
  evidence.retired = await observe()
  assertStarterRetired(evidence.retired)
  await page.waitForTimeout(250)
  evidence.terminal = await observe()
  assertStarterRetired(evidence.terminal)
  assert.equal(
    evidence.terminal.counters.completedFinalFrames,
    evidence.retired.counters.completedFinalFrames
  )
}

async function verifyStarterKitHydration(run, browser, page, target, evidence) {
  const hydration = { status: 'running' }
  evidence.hydration = hydration
  hydration.before = await starterReady(run, page, hydration)
  hydration.request = await page
    .locator('[data-request-label]')
    .getAttribute('data-request-label')
  hydration.preset = await page
    .locator('[data-request-preset]')
    .getAttribute('data-request-preset')
  assert.ok(
    hydration.request,
    'Original SSR request label must survive real Kit hydration'
  )
  const isolation = { status: 'running', errors: [] }
  hydration.isolation = isolation
  const secondary = await acquireStarterPage(
    run,
    browser,
    `${target.id}:starter:${evidence.preference}:isolation`
  )
  let primary = noFailure
  try {
    const other = secondary.page
    const observeError = (message) => {
      if (isolation.errors.length < 128) isolation.errors.push(message)
      else isolation.overflow = true
    }
    other.on('pageerror', (error) => observeError(errorText(error)))
    other.on('console', (message) => {
      if (
        message.type() === 'error' ||
        /hydrat|mismatch|derived_inert|shader error/i.test(message.text())
      )
        observeError(message.text().slice(0, 8192))
    })
    other.on('requestfailed', (request) =>
      observeError(`${request.url()}: ${request.failure()?.errorText}`)
    )
    const url = new URL('/', target.baseURL)
    url.searchParams.set('request', `starter-isolated-${run.id}`)
    url.searchParams.set('preset', 'mint')
    url.searchParams.set('backend', evidence.preference)
    url.searchParams.set('animate', 'off')
    isolation.url = url.href
    assert.equal(
      (await other.goto(url.href, { waitUntil: 'networkidle' }))?.status(),
      200
    )
    isolation.before = await starterReady(run, other, isolation)
    assert.equal(
      await other
        .locator('[data-request-label]')
        .getAttribute('data-request-label'),
      `starter-isolated-${run.id}`
    )
    assert.equal(
      await other
        .locator('[data-request-preset]')
        .getAttribute('data-request-preset'),
      'mint'
    )
    const pause = other.getByRole('button', {
      name: 'Pause animation',
      exact: true,
    })
    if (await pause.count()) await pause.click()
    await other
      .getByRole('button', { name: 'Resume animation', exact: true })
      .waitFor()
    const before = await pixels(
      run,
      other,
      other.locator('canvas').first(),
      `${target.id}-${evidence.preference}-isolation-before`
    )
    const firstBefore = await pixels(
      run,
      page,
      page.locator('canvas').first(),
      `${target.id}-${evidence.preference}-primary-before`
    )
    const firstColor = await page
      .getByLabel('Color 1', { exact: true })
      .inputValue()
    const otherColor = await other
      .getByLabel('Color 1', { exact: true })
      .inputValue()
    const color = otherColor === '#ff44aa' ? '#22cc88' : '#ff44aa'
    isolation.editBefore = await starterReady(run, other, isolation)
    await other.getByLabel('Color 1', { exact: true }).fill(color)
    await other.getByLabel('Color 1', { exact: true }).press('Tab')
    isolation.after = await poll(
      run,
      'isolated original request renders its own color edit',
      () => starterReady(run, other, isolation),
      (state) =>
        state.counters.completedFinalFrames >
        isolation.editBefore.counters.completedFinalFrames
    )
    const after = await pixels(
      run,
      other,
      other.locator('canvas').first(),
      `${target.id}-${evidence.preference}-isolation-after`
    )
    const firstAfter = await pixels(
      run,
      page,
      page.locator('canvas').first(),
      `${target.id}-${evidence.preference}-primary-after`
    )
    isolation.raster = {
      before: imageEvidence(before),
      after: imageEvidence(after),
      changedFraction: changedPixels(before.image, after.image),
      primaryBefore: imageEvidence(firstBefore),
      primaryAfter: imageEvidence(firstAfter),
      primaryChangedFraction: changedPixels(
        firstBefore.image,
        firstAfter.image
      ),
    }
    assert.ok(
      isolation.raster.changedFraction > 0.001,
      'Secondary request must really render its own edit'
    )
    assert.equal(
      isolation.raster.primaryChangedFraction,
      0,
      'Editing a second request must not alter the paused original output'
    )
    assert.equal(
      await page.getByLabel('Color 1', { exact: true }).inputValue(),
      firstColor
    )
    assert.equal(
      await page
        .locator('[data-request-label]')
        .getAttribute('data-request-label'),
      hydration.request
    )
    await retireStarter(run, other, isolation)
    assert.deepEqual(isolation.errors, [])
    assert.ok(!isolation.overflow)
    isolation.status = 'passed'
  } catch (error) {
    primary = error
    isolation.status = 'failed'
    isolation.error = errorText(error)
    throw error
  } finally {
    await releaseOwned(
      [secondary.close],
      primary,
      'Original Kit isolation context cleanup failed'
    )
  }
  const navigation = {
    status: 'running',
    documentId: randomUUID(),
  }
  hydration.navigation = navigation
  await page.evaluate((documentId) => {
    window.__packedStarterNavigation = {
      documentId,
      hook: window.packedGradientStarter,
    }
  }, navigation.documentId)
  await page
    .getByRole('link', { name: 'Visit the away route', exact: true })
    .click()
  await page.waitForURL((url) => url.pathname === '/away')
  assert.equal(
    await page.evaluate(() => window.__packedStarterNavigation?.documentId),
    navigation.documentId
  )
  assert.equal(await page.locator('canvas').count(), 0)
  await retireStarter(run, page, navigation, true)
  await page
    .getByRole('link', { name: 'Return to the gradient', exact: true })
    .click()
  await page.waitForURL((url) => url.pathname === '/')
  await page.waitForFunction(
    () =>
      window.packedGradientStarter !== window.__packedStarterNavigation?.hook
  )
  assert.equal(
    await page.evaluate(() => window.__packedStarterNavigation?.documentId),
    navigation.documentId
  )
  // Match the original starter qualifier's select contract: its wrapping label
  // also contains option text, so use the combobox's exact accessible name.
  const backend = page.getByRole('combobox', {
    name: 'Backend preference',
    exact: true,
  })
  await backend.selectOption(evidence.preference)
  navigation.backendPreference = {
    requested: evidence.preference,
    selected: await backend.inputValue(),
  }
  assert.equal(navigation.backendPreference.selected, evidence.preference)
  navigation.fresh = await poll(
    run,
    'returned original Kit renders the selected actual backend',
    () => starterReady(run, page, navigation),
    (state) => evidence.preference !== 'webgl2' || state.backend === 'webgl2'
  )
  assert.equal(navigation.fresh.rendererState.backend, navigation.fresh.backend)
  assert.equal(
    await page
      .locator('[data-request-label]')
      .getAttribute('data-request-label'),
    hydration.request
  )
  assert.equal(
    await page
      .locator('[data-request-preset]')
      .getAttribute('data-request-preset'),
    hydration.preset
  )
  navigation.sameDocument = true
  navigation.status = 'passed'
  hydration.status = 'passed'
}

async function verifyStarterPage(run, browser, page, cell, target, evidence) {
  evidence.status = 'running'
  evidence.errors = []
  evidence.requests = []
  const recordError = (message) => {
    if (evidence.errors.length < 256) evidence.errors.push(message)
    else evidence.overflow = true
  }
  page.on('pageerror', (error) => recordError(errorText(error)))
  page.on('console', (message) => {
    if (
      message.type() === 'error' ||
      /hydrat|mismatch|derived_inert|shader error/i.test(message.text())
    )
      recordError(message.text().slice(0, 8192))
  })
  page.on('requestfailed', (request) =>
    recordError(`${request.url()}: ${request.failure()?.errorText}`)
  )
  page.on('request', (request) => {
    if (evidence.requests.length < 2048) evidence.requests.push(request.url())
    else evidence.overflow = true
  })
  let primary
  try {
    const owner = {
      consumerId: cell.id,
      targetId: target.id,
      preference: evidence.preference,
    }
    run.claimStarterControlSlot(owner)
    const url = new URL(target.baseURL)
    if (cell.kind === 'kit') {
      url.searchParams.set('request', `starter-hydrated-${run.id}`)
      url.searchParams.set('preset', 'halo')
    }
    if (['plain', 'kit'].includes(cell.kind))
      url.searchParams.set('backend', evidence.preference)
    evidence.url = url.href
    const initial = await navigateAndCaptureBackendCapabilities(
      page,
      url.href,
      {
        navigation: { waitUntil: 'networkidle' },
        timeoutMs: Math.min(run.timeout, 30_000),
      }
    )
    assert.equal(initial.navigationStatus, 200)
    evidence.capabilities = initial.capabilities
    await page.waitForFunction(
      () =>
        typeof window.packedGradientStarter?.observe === 'function' &&
        typeof window.packedGradientStarter?.unmount === 'function'
    )
    evidence.controls = await within(
      () =>
        qualifyStarterControls(page, {
          framework:
            cell.framework ??
            (['plain', 'kit'].includes(cell.kind) ? 'svelte' : cell.kind),
          backend: evidence.preference,
          timeoutMs: run.timeout,
        }),
      run.timeout * 12,
      `${cell.id}: original ${evidence.preference} UI control qualification`,
      run.signal
    )
    evidence.actualBackend = evidence.controls.observation?.backend ?? null
    await run.retainStarterControls(evidence.controls, owner)
    if (evidence.controls.observation?.rendererState.status === 'unsupported')
      evidence.unsupported = {
        observed: true,
        observation: evidence.controls.observation,
      }
    assert.equal(
      evidence.controls.status,
      'pass',
      JSON.stringify(evidence.controls.failures)
    )
    const observation = await starterReady(run, page, evidence)
    evidence.observation = observation
    evidence.actualBackend = observation.backend
    assert.equal(observation.contractVersion, 1)
    assert.equal(
      observation.framework,
      ['plain', 'kit'].includes(cell.kind) ? 'svelte' : cell.kind
    )
    assert.equal(observation.binding, 'common')
    assert.ok(
      ['webgpu', 'webgl2'].includes(observation.backend),
      'Unknown actual initialized starter backend cannot pass'
    )
    if (evidence.preference === 'webgl2')
      assert.equal(observation.backend, 'webgl2')
    assert.equal(observation.rendererState.backend, observation.backend)
    assert.equal(
      observation.readiness.generation,
      observation.rendererState.generation
    )
    assert.equal(
      observation.finalFrame?.generation,
      observation.readiness.generation
    )
    assert.equal(
      observation.finalFrame?.sequence,
      observation.readiness.sequence
    )
    assert.equal(observation.finalFrame?.completed, true)
    assert.ok(observation.finalFrame.sequence > 0)
    assert.ok(
      ['disabled', 'ready'].includes(observation.finalFrame.environment)
    )
    assert.ok((observation.counters.completedFinalFrames ?? 0) > 0)
    assert.ok(
      (observation.counters.actualRendererCalls ?? 0) +
        (observation.counters.actualPipelineCalls ?? 0) >
        0,
      'Starter must observe actual selected public render/pipeline calls, not just routing'
    )
    if (['plain', 'kit'].includes(cell.kind)) {
      assert.equal(observation.finalFrame.rawElapsed, null)
      evidence.limitations = [
        'Raw scheduler elapsed time and universal private allocation counts are not publicly observable.',
      ]
    }
    assert.deepEqual(observation.errors, [])
    const canvas = page.locator('canvas').first()
    await canvas.waitFor({ state: 'visible' })
    evidence.raster = await poll(
      run,
      `${cell.id} original ${evidence.preference} starter gradient`,
      async () => {
        try {
          return imageEvidence(
            await pixels(
              run,
              page,
              canvas,
              `${cell.id}-starter-${evidence.preference}`
            )
          )
        } catch (error) {
          run.signal.throwIfAborted()
          evidence.rasterAttemptError = errorText(error)
          return null
        }
      },
      Boolean
    )
    if (cell.kind === 'kit')
      await verifyStarterKitHydration(run, browser, page, target, evidence)
    else if (cell.kind === 'plain')
      evidence.navigation = {
        available: false,
        reason:
          'The original Vite starter has no router; original Kit snapshots exercise actual hydrated navigation and request isolation.',
      }
    await retireStarter(run, page, evidence)
    assert.deepEqual(evidence.errors, [])
    assert.ok(
      !evidence.overflow,
      'Original starter diagnostics exceeded the bounded evidence budget'
    )
    assert.deepEqual(
      evidence.requests.filter(
        (url) =>
          /^https?:/.test(url) &&
          new URL(url).origin !== new URL(target.baseURL).origin &&
          !evidence.runtimeAssets?.some(
            (asset) => asset.url === url && asset.fulfilled > 0
          )
      ),
      [],
      'Original installed starter must not fetch checkout servers or remote runtime assets'
    )
    evidence.acceptance =
      'Original installed UI controls, actual backend/current-generation native final output, original raster, aggregate Canvas retirement and late-frame/error checks'
    evidence.status = 'passed'
  } catch (error) {
    primary = error
    evidence.status = 'failed'
    evidence.error = errorText(error)
    try {
      evidence.failureObservation = await within(
        () =>
          page.evaluate(() => window.packedGradientStarter?.observe() ?? null),
        2000,
        'capture original starter partial observation'
      )
      if (evidence.failureObservation?.rendererState.status === 'unsupported')
        evidence.unsupported = {
          observed: true,
          observation: evidence.failureObservation,
        }
    } catch (captureError) {
      evidence.captureError = errorText(captureError)
    }
    throw primary
  }
}

async function verifyNativeStarter(run, browser, consumer, result) {
  const starter = {
    status: 'running',
    baseURL: consumer.starter?.baseURL ?? null,
    snapshot: consumer.artifacts.starter,
    descriptor: consumer.starter,
    backends: [],
    startedAt: new Date().toISOString(),
  }
  result.starter = starter
  result.status = 'running'
  let server
  let primary = noFailure
  try {
    const descriptor = consumer.starter
    assert.ok(
      descriptor?.launch,
      `${consumer.id}: missing original prepared native starter preview`
    )
    assert.equal(descriptor.port, consumer.port + 80)
    assert.equal(descriptor.baseURL, `http://127.0.0.1:${descriptor.port}`)
    assert.equal(descriptor.launch.cwd, consumer.root)
    assert.equal(descriptor.launch.command.split('/').at(-1), 'bwrap')
    assert.equal(
      consumer.artifacts.starter.root,
      resolve(consumer.root, '.qualification/starter-build')
    )
    assert.ok(consumer.artifacts.starter.files.length > 0)
    assert.ok(
      inside(consumer.root, await realpath(consumer.artifacts.starter.root))
    )
    const target = {
      ...consumer,
      ...descriptor,
      id: packedStarterTargetId(consumer.id),
      artifacts: { ...consumer.artifacts, ssr: descriptor.ssr },
    }
    if (consumer.kind === 'plain') {
      assert.ok(
        descriptor.ssr?.entry,
        'Original plain starter requires its own pre-replacement compiled SSR'
      )
      assert.notEqual(descriptor.ssr.root, consumer.artifacts.ssr.root)
      assert.equal(
        descriptor.ssr.root,
        resolve(consumer.root, '.qualification/starter-ssr')
      )
      assert.ok(
        inside(descriptor.ssr.root, await realpath(descriptor.ssr.entry))
      )
    }
    await assertFreePort(run, descriptor.port)
    const guard = resolve(run.root, `${target.id}-server-ssr-guard.json`)
    server = await run.startPrepared(consumer, 'starter', target.id, {
      guardPath: guard,
    })
    const html = await poll(
      run,
      `${consumer.id}: original snapshot HTTP readiness`,
      async () => {
        server.assertRunning()
        try {
          return await requestDocument(run, descriptor.baseURL)
        } catch (error) {
          run.signal.throwIfAborted()
          if (
            error.cause?.code === 'ECONNREFUSED' ||
            error.name === 'TimeoutError'
          )
            return null
          throw error
        }
      },
      (document) => typeof document === 'string'
    )
    starter.http = {
      url: descriptor.baseURL,
      status: 200,
      path: await run.save(`${target.id}-http.html`, html),
      sha256: digest(html),
      bytes: Buffer.byteLength(html),
    }
    starter.ssr = { status: 'running' }
    await verifySSR(run, target, guard, browser, {
      starter: true,
      launchCell: consumer,
      evidence: starter.ssr,
    })
    starter.ssr.status = 'passed'
    for (const backend of packedStarterBackends) {
      const evidence = { preference: backend, status: 'running' }
      starter.backends.push(evidence)
      const { page, close } = await acquireStarterPage(
        run,
        browser,
        `${consumer.id}:original-starter:${backend}`
      )
      let contextFailure = noFailure
      try {
        await verifyStarterPage(run, browser, page, consumer, target, evidence)
        server.assertRunning()
      } catch (error) {
        contextFailure = error
        throw error
      } finally {
        await releaseOwned(
          [close],
          contextFailure,
          `${consumer.id}: original starter context cleanup failed`
        )
      }
    }
    starter.ssr.finalServerFetchEvidence = await readGuard(guard)
    server.assertRunning()
    starter.status = 'passed'
    result.status = 'passed'
  } catch (error) {
    primary = error
    starter.status = 'failed'
    starter.error = errorText(error)
    for (const item of starter.backends)
      if (item.status === 'running') {
        item.status = 'failed'
        item.error = errorText(error)
      }
    if (starter.ssr?.status === 'running') {
      starter.ssr.status = 'failed'
      starter.ssr.error = errorText(error)
    }
    result.status = 'failed'
    result.error = errorText(error)
    throw error
  } finally {
    try {
      if (server)
        await releaseOwned(
          [server.stop],
          primary,
          `${consumer.id}: original starter preview cleanup failed`
        )
    } finally {
      starter.server = server?.evidence() ?? null
      starter.finishedAt = new Date().toISOString()
      result.finishedAt = starter.finishedAt
    }
  }
}

// Observe real rendering without replacing GL, forcing preservation, or retaining
// completed canvases. The bounded held contexts exist solely to test actual loss.
async function installBrowserProbe(page) {
  await page.addInitScript(() => {
    const records = []
    const byContext = new WeakMap()
    const gpu = { records: [], pending: new Set() }
    const probe = {
      documentId: crypto.randomUUID(),
      records,
      gpu,
      overflow: false,
    }
    window.__packedNativeProbe = probe
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (...args) {
      const context = Reflect.apply(original, this, args)
      if (
        (args[0] === 'webgl2' || args[0] === 'webgl') &&
        context &&
        !byContext.has(context)
      ) {
        if (records.length >= 32) probe.overflow = true
        else {
          const record = {
            gl: context,
            canvas: this,
            draws: 0,
            linked: null,
            time: null,
          }
          byContext.set(context, record)
          records.push(record)
        }
      }
      return context
    }
    // Observe actual compilation and submitted current textures, not API/class
    // availability. No pixel readback or extra rendering is injected per frame.
    const byDevice = new WeakMap()
    const byQueue = new WeakMap()
    const gpuContexts = new WeakMap()
    const gpuDevice = (device) => {
      let record = byDevice.get(device)
      if (record) return record
      if (gpu.records.length >= 32) {
        probe.overflow = true
        return null
      }
      record = {
        createdModules: 0,
        compiledModules: 0,
        compilationErrors: [],
        validationErrors: [],
        submissions: 0,
        presentedSubmissions: 0,
        submittedBuffers: 0,
        acquired: new Set(),
        scopes: new Set(),
      }
      byDevice.set(device, record)
      byQueue.set(device.queue, record)
      gpu.records.push(record)
      device.addEventListener('uncapturederror', (event) => {
        if (record.validationErrors.length >= 16) probe.overflow = true
        else
          record.validationErrors.push(
            String(event.error?.message ?? event.error).slice(0, 2048)
          )
      })
      return record
    }
    const devicePrototype = globalThis.GPUDevice?.prototype
    if (devicePrototype) {
      const createShaderModule = devicePrototype.createShaderModule
      devicePrototype.createShaderModule = function (...args) {
        const module = Reflect.apply(createShaderModule, this, args)
        const record = gpuDevice(this)
        if (!record) return module
        record.createdModules++
        if (record.createdModules > 1024) {
          probe.overflow = true
          return module
        }
        const pending = module.getCompilationInfo().then(
          (info) => {
            record.compiledModules++
            for (const message of info.messages)
              if (message.type === 'error') {
                if (record.compilationErrors.length >= 16) probe.overflow = true
                else
                  record.compilationErrors.push(
                    String(message.message).slice(0, 2048)
                  )
              }
          },
          (error) => {
            if (record.compilationErrors.length >= 16) probe.overflow = true
            else record.compilationErrors.push(String(error).slice(0, 2048))
          }
        )
        gpu.pending.add(pending)
        void pending.finally(() => gpu.pending.delete(pending))
        return module
      }
    }
    const gpuContext = globalThis.GPUCanvasContext?.prototype
    const gpuQueue = globalThis.GPUQueue?.prototype
    if (gpuContext && gpuQueue) {
      const configure = gpuContext.configure
      gpuContext.configure = function (options) {
        const result = Reflect.apply(configure, this, arguments)
        const record = gpuDevice(options.device)
        if (record) {
          gpuContexts.set(this, record)
          record.scopes.add(
            this.canvas.closest('[data-testid]')?.getAttribute('data-testid') ??
              null
          )
        }
        return result
      }
      const getCurrentTexture = gpuContext.getCurrentTexture
      gpuContext.getCurrentTexture = function () {
        const result = Reflect.apply(getCurrentTexture, this, arguments)
        gpuContexts.get(this)?.acquired.add(this.canvas)
        return result
      }
      const submit = gpuQueue.submit
      gpuQueue.submit = function (buffers) {
        const result = Reflect.apply(submit, this, arguments)
        const record = byQueue.get(this)
        if (record) {
          record.submissions++
          if (Array.isArray(buffers)) {
            record.submittedBuffers += buffers.length
            if (buffers.length > 0 && record.acquired.size > 0)
              record.presentedSubmissions++
          }
          record.acquired.clear()
        }
        return result
      }
    }
    for (const prototype of [
      globalThis.WebGLRenderingContext?.prototype,
      globalThis.WebGL2RenderingContext?.prototype,
    ]) {
      if (!prototype) continue
      for (const method of [
        'drawArrays',
        'drawElements',
        'drawArraysInstanced',
        'drawElementsInstanced',
      ]) {
        const draw = prototype[method]
        if (typeof draw !== 'function') continue
        prototype[method] = function (...args) {
          const result = Reflect.apply(draw, this, args)
          const record = byContext.get(this)
          if (record && !this.isContextLost()) {
            record.draws++
            const program = this.getParameter(this.CURRENT_PROGRAM)
            if (program) {
              record.linked = !!this.getProgramParameter(
                program,
                this.LINK_STATUS
              )
              const location = this.getUniformLocation(program, 'uTime')
              if (location) record.time = this.getUniform(program, location)
            }
          }
          return result
        }
      }
    }
  })
}

async function fixture(page, method, ...args) {
  return await page.evaluate(
    async ({ method, args }) => {
      let owner = window.gradientFixture
      const parts = method.split('.')
      for (const name of parts.slice(0, -1)) owner = owner[name]
      return await owner[parts.at(-1)](...args)
    },
    { method, args }
  )
}
const snapshot = (page) => fixture(page, 'snapshot')
const mirrorSnapshot = (page) =>
  page.evaluate(() => {
    const api = window.gradientFixture.mirrors
    const state = api.snapshot()
    return {
      ...state,
      observedRendererStates:
        window.__packedMirrorObservation?.snapshot() ?? null,
      nativeRenderers: Object.fromEntries(
        Object.keys(state.sources).map((id) => {
          const renderer = api.renderer(id)
          const refs = api.refs(id)
          return [
            id,
            renderer
              ? {
                  publicRefsMatch: renderer === refs?.renderer,
                  common: renderer.isWebGPURenderer === true,
                  width: renderer.domElement.width,
                  height: renderer.domElement.height,
                  defaultOutput: renderer.getRenderTarget() === null,
                }
              : null,
          ]
        })
      ),
    }
  })
const mirrorCall = (page, method, ...args) =>
  fixture(page, `mirrors.${method}`, ...args)

async function settledMirrors(run, page) {
  let previous
  let since = Date.now()
  return await poll(
    run,
    'paused sources settle without a continuing copy/frame ticker',
    () => mirrorSnapshot(page),
    (state) => {
      const current = JSON.stringify({
        sources: Object.values(state.sources).map((s) => ({
          frames: s.frames,
          status: s.state.status,
          generation: s.state.generation,
          visibleViews: s.demand.visibleViews,
          pendingFrames: s.demand.pendingFrames,
        })),
        views: Object.values(state.views).map((v) => ({
          copies: v.copies,
          clears: v.clears,
          width: v.buffer?.width ?? null,
          height: v.buffer?.height ?? null,
        })),
      })
      if (current !== previous) {
        previous = current
        since = Date.now()
      }
      return (
        Date.now() - since >= 400 &&
        state.instrumentation.pendingRequests === 0 &&
        Object.values(state.sources).every(
          (source) =>
            source.state.status !== 'ready' || source.demand.pendingFrames === 0
        )
      )
    }
  )
}

async function observeMirrorRendererStates(run, page, consumer, evidence) {
  if (consumer.kind === 'plain') return undefined
  assert.equal(consumer.kind, 'kit')
  const owner = `${run.id}:${consumer.id}:source-renderer-states`
  const close = run.resources.register(
    `observation:${consumer.id}:source-renderer-states`,
    async () => {
      evidence.cleanup = await page.evaluate(async (owner) => {
        const observer = window.__packedMirrorObservation
        if (!observer || observer.owner !== owner)
          return { status: 'not-installed' }
        return await observer.restore()
      }, owner)
      if (evidence.cleanup.status !== 'not-installed') {
        assert.equal(evidence.cleanup.configureSourceDescriptorRestored, true)
        assert.equal(evidence.cleanup.callbackValuesRestored, true)
        assert.equal(evidence.cleanup.activeCallbacks, 0)
        assert.equal(evidence.cleanup.observationRemoved, true)
      }
    }
  )
  try {
    await page.evaluate(async (owner) => {
      if (Object.hasOwn(window, '__packedMirrorObservation'))
        throw new Error('A Source renderer-state observation already exists')
      const api = window.gradientFixture.mirrors
      const descriptor = Object.getOwnPropertyDescriptor(api, 'configureSource')
      if (!descriptor || typeof descriptor.value !== 'function')
        throw new Error('Expected the current Kit own configureSource method')
      const original = descriptor.value
      const records = new Map()
      const states = {}
      let active = true
      function configureSource(tree, patch, ...rest) {
        if (!active || !['main', 'independent'].includes(tree))
          return Reflect.apply(original, this, arguments)
        const previous = records.get(tree)
        const forwarded = { ...patch, canvas: { ...patch?.canvas } }
        const supplied = Object.hasOwn(forwarded.canvas, 'onRendererState')
        const current = api.snapshot().trees[tree]
        const successor =
          (patch?.mounted === true && !current.mounted) ||
          (Object.hasOwn(patch ?? {}, 'source') &&
            patch.source !== current.source)
        // Current Kit mirrorTrees canvas literals have no callback (+page.svelte
        // main/independent initializers). JSON cannot prove function absence.
        let record = previous
        if (!record || supplied || successor) {
          record = {
            callbackPresent: supplied
              ? true
              : previous?.callbackPresent === true,
            callback: supplied
              ? forwarded.canvas.onRendererState
              : previous?.callback,
          }
          records.set(tree, record)
          delete states[tree]
          record.wrapped = function (state) {
            if (active && records.get(tree) === record)
              states[tree] = {
                status: state.status,
                generation: state.generation,
                ...(state.backend ? { backend: state.backend } : {}),
              }
            // A retired callback cannot update a successor, but must still
            // forward its caller's exact receiver/arguments/result/error.
            if (record.callback != null)
              return Reflect.apply(record.callback, this, arguments)
          }
        }
        // Unmount must retain the outgoing callback until real disposal settles.
        forwarded.canvas.onRendererState = record.wrapped
        return Reflect.apply(original, this, [tree, forwarded, ...rest])
      }
      const installed = { ...descriptor, value: configureSource }
      const observer = {
        owner,
        snapshot: () => ({ ...states }),
        async restore() {
          active = false
          const callbacks = [...records.entries()]
          records.clear()
          const failures = []
          try {
            const restored = await Promise.allSettled(
              callbacks.map(async ([tree, record]) =>
                Reflect.apply(original, api, [
                  tree,
                  {
                    canvas: {
                      onRendererState: record.callbackPresent
                        ? record.callback
                        : undefined,
                    },
                  },
                ])
              )
            )
            for (const result of restored)
              if (result.status === 'rejected') failures.push(result.reason)
          } finally {
            const current = Object.getOwnPropertyDescriptor(
              api,
              'configureSource'
            )
            const unchanged =
              current?.value === installed.value &&
              current.configurable === installed.configurable &&
              current.enumerable === installed.enumerable &&
              current.writable === installed.writable
            if (unchanged)
              Object.defineProperty(api, 'configureSource', descriptor)
            else
              failures.push(
                new Error('Source configureSource descriptor changed')
              )
            delete window.__packedMirrorObservation
          }
          if (failures.length)
            throw new AggregateError(
              failures,
              'Source observation restoration failed'
            )
          return {
            status: 'restored',
            configureSourceDescriptorRestored: (() => {
              const restored = Object.getOwnPropertyDescriptor(
                api,
                'configureSource'
              )
              return (
                !!restored &&
                Reflect.ownKeys(restored).length ===
                  Reflect.ownKeys(descriptor).length &&
                Reflect.ownKeys(descriptor).every(
                  (key) => restored[key] === descriptor[key]
                )
              )
            })(),
            callbackValuesRestored: failures.length === 0,
            callbackRestorations: callbacks.map(([tree, record]) => ({
              tree,
              callbackPresent: record.callbackPresent,
              restoredValue: record.callbackPresent
                ? 'caller-value'
                : 'undefined',
            })),
            activeCallbacks: records.size,
            observationRemoved: !Object.hasOwn(
              window,
              '__packedMirrorObservation'
            ),
            configurationKeyAbsenceRestored: false,
            limitation:
              'The public canvas merge restores callback values to undefined but cannot delete initially absent keys; the owned page close retires that configuration.',
          }
        },
      }
      window.__packedMirrorObservation = observer
      Object.defineProperty(api, 'configureSource', installed)
      for (const tree of ['main', 'independent'])
        await api.configureSource(tree, {})
    }, owner)
    return close
  } catch (error) {
    await releaseOwned(
      [close],
      error,
      'Source observation setup cleanup failed'
    )
    throw error
  }
}

function mirrorRendererState(state, kind, tree = 'main') {
  assert.ok(kind === 'plain' || kind === 'kit', 'Known native fixture contract')
  return kind === 'kit'
    ? state.observedRendererStates?.[tree]
    : state.rendererStates[tree]
}

function mirrorRenderer(state, kind, source = 'A') {
  assert.ok(kind === 'plain' || kind === 'kit', 'Known native fixture contract')
  const producer = state.sources[source]
  // These are two current public consumer observations, not Core handle fields.
  return kind === 'kit'
    ? producer.renderer
    : { identity: producer.rendererIdentity, backend: producer.backend }
}

function checkCopies(state, kind, ids = mainViews, source = 'A') {
  try {
    const producer = state.sources[source]
    assert.equal(producer.state.status, 'ready')
    const renderer = mirrorRenderer(state, kind, source)
    assert.ok(
      Number.isSafeInteger(renderer?.identity) && renderer.identity > 0,
      'Ready Source must expose its actual initialized renderer identity'
    )
    assert.ok(['webgpu', 'webgl2'].includes(renderer.backend))
    assert.equal(producer.lastFrame?.backend, renderer.backend)
    assert.equal(producer.lastFrame.rendererIdentity, renderer.identity)
    const tree = Object.keys(state.trees).find(
      (id) => state.trees[id].mounted && state.trees[id].source === source
    )
    assert.ok(tree, 'Ready Source has its current mounted producer')
    const phase = mirrorRendererState(state, kind, tree)
    assert.equal(phase?.status, 'ready')
    assert.equal(phase.backend, renderer.backend)
    // Canvas lifecycle generation and Core producer generation are distinct
    // epochs; join completed Source frames to the producer, not the Canvas.
    assert.ok(Number.isSafeInteger(phase.generation) && phase.generation > 0)
    assert.equal(producer.lastFrame.generation, producer.state.generation)
    assert.ok(
      Number.isSafeInteger(producer.lastFrame.sequence) &&
        producer.lastFrame.sequence > 0
    )
    const native = state.nativeRenderers[source]
    assert.equal(native?.publicRefsMatch, true)
    assert.equal(native.common, true)
    assert.equal(native.defaultOutput, true)
    assert.equal(producer.lastFrame.width, native.width)
    assert.equal(producer.lastFrame.height, native.height)
    if (kind === 'kit')
      assert.equal(producer.lastFrame.canvasIdentity, renderer.canvasIdentity)
    if (producer.lastFrame.backend === 'webgl2')
      assert.equal(
        producer.lastFrame.preserveDrawingBuffer,
        false,
        'GL Source must copy synchronous final frames without preservation'
      )
    for (const id of ids) {
      const view = state.views[id]
      assert.ok(
        view.attached && view.copies > 0 && view.pixels?.nonzeroAlpha > 100,
        `${id}: actual nonblank 2D copy`
      )
      assert.equal(
        view.lastCopy?.source,
        source,
        `${id}: actual drawImage source provenance`
      )
      assert.equal(
        view.lastCopy?.generation,
        producer.state.generation,
        `${id}: actual generation provenance`
      )
      assert.equal(
        view.lastCopy?.width,
        view.buffer?.width,
        `${id}: copied buffer width is current`
      )
      assert.equal(
        view.lastCopy?.height,
        view.buffer?.height,
        `${id}: copied buffer height is current`
      )
      assert.equal(view.lastCopy.sourceWidth, producer.lastFrame.width)
      assert.equal(view.lastCopy.sourceHeight, producer.lastFrame.height)
      const scale = Math.max(
        view.buffer.width / producer.lastFrame.width,
        view.buffer.height / producer.lastFrame.height
      )
      const cropWidth = view.buffer.width / scale
      const cropHeight = view.buffer.height / scale
      const crop = [
        (producer.lastFrame.width - cropWidth) / 2,
        (producer.lastFrame.height - cropHeight) / 2,
        cropWidth,
        cropHeight,
        0,
        0,
        view.buffer.width,
        view.buffer.height,
      ]
      assert.equal(view.lastCopy.crop.length, crop.length)
      for (const [index, expected] of crop.entries())
        assert.ok(
          Math.abs(view.lastCopy.crop[index] - expected) <= 1e-9,
          `${id}: actual centered cover crop argument ${index}`
        )
      assert.equal(
        view.oracle?.width,
        view.buffer?.width,
        `${id}: oracle buffer width is current`
      )
      assert.equal(
        view.oracle?.height,
        view.buffer?.height,
        `${id}: oracle buffer height is current`
      )
      assert.equal(
        view.oracle?.differingBytes,
        0,
        `${id}: same-final-frame grain/cover oracle`
      )
      assert.equal(view.oracle?.maxChannelError, 0)
      assert.equal(view.error, null)
    }
  } catch (error) {
    // Preserve the exact assertion input, not only a later observation after
    // another asynchronous resize/frame might already have completed.
    error.mirrorFailure = {
      source,
      ids,
      observation: state,
      nonblankTerms: Object.fromEntries(
        ids.map((id) => [
          id,
          {
            attached: state.views[id].attached,
            copies: state.views[id].copies,
            nonzeroAlpha: state.views[id].pixels?.nonzeroAlpha ?? null,
            attachedPass: state.views[id].attached === true,
            copiesPass: state.views[id].copies > 0,
            alphaPass: state.views[id].pixels?.nonzeroAlpha > 100,
          },
        ])
      ),
    }
    throw error
  }
}

async function pixels(run, page, locator, name) {
  await locator.scrollIntoViewIfNeeded()
  const bytes = await locator.screenshot({ timeout: run.timeout })
  const image = run.PNG.sync.read(bytes)
  const startX = Math.max(1, Math.floor(image.width * 0.05))
  const startY = Math.max(1, Math.floor(image.height * 0.05))
  const anchor = (startY * image.width + startX) * 4
  let count = 0,
    colored = 0,
    contrast = 0
  for (let y = startY; y < image.height - startY; y++) {
    for (let x = startX; x < image.width - startX; x++) {
      const i = (y * image.width + x) * 4
      count++
      if (
        image.data[i + 3] > 0 &&
        Math.max(...image.data.subarray(i, i + 3)) > 0
      )
        colored++
      if (
        [0, 1, 2].some(
          (c) => Math.abs(image.data[i + c] - image.data[anchor + c]) >= 2
        )
      )
        contrast++
    }
  }
  assert.ok(
    count > 100 && colored / count > 0.01 && contrast / count > 0.01,
    `${name}: real raster interior must contain spatially nonuniform gradient pixels`
  )
  const path = await run.save(`${name}.png`, bytes)
  return {
    path,
    sha256: digest(bytes),
    width: image.width,
    height: image.height,
    interiorPixels: count,
    coloredFraction: colored / count,
    contrastFraction: contrast / count,
    image,
  }
}
function imageEvidence({ image, ...evidence }) {
  return evidence
}
function changedPixels(left, right) {
  assert.equal(left.width, right.width)
  assert.equal(left.height, right.height)
  let changed = 0
  for (let i = 0; i < left.data.length; i += 4) {
    if (
      [0, 1, 2].some((c) => Math.abs(left.data[i + c] - right.data[i + c]) > 8)
    )
      changed++
  }
  return changed / (left.width * left.height)
}

async function verifyManaged(run, page, consumer, core) {
  const main = page.locator(
    consumer.kind === 'plain'
      ? '[data-testid="gradient-wrapper"]'
      : '[data-testid="managed-placement"]'
  )
  await main.scrollIntoViewIfNeeded()
  await fixture(page, 'configureCanvas', {
    lazyLoad: false,
    pixelDensity: 1,
    envBasePath: '/native-feature-hdr',
    respectReducedMotion: false,
  })
  const frozen = {
    ...core.presets.halo.props,
    control: 'props',
    urlString: '',
    lightType: '3d',
    animate: 'off',
    grain: 'off',
    loop: 'off',
    range: 'disabled',
    uTime: 2,
    enableTransition: false,
    zoomOut: false,
  }
  await fixture(page, 'update', frozen)
  const initial = await poll(
    run,
    'managed native scene completes actual rendering',
    () => snapshot(page),
    (s) =>
      !!s.canvas &&
      !s.canvas.contextLost &&
      !!s.scene?.meshes.length &&
      s.counters.completedFrames > 0
  )
  const canvas = main.locator('canvas')
  assert.equal(await canvas.count(), 1)
  const first = await pixels(run, page, canvas, `${consumer.id}-managed-halo`)
  const presets = []
  for (const name of ['sunset', 'halo']) {
    const beforeSelection = await snapshot(page)
    await page
      .getByRole('combobox', { name: /^(?:Core )?preset$/i })
      .selectOption(name)
    await fixture(page, 'update', {
      control: 'props',
      lightType: '3d',
      animate: 'off',
      grain: 'off',
      loop: 'off',
      range: 'disabled',
      zoomOut: false,
      enableTransition: false,
      uTime: 2,
    })
    const actual = await poll(
      run,
      `real ${name} preset controls update the native mesh`,
      () => snapshot(page),
      (s) =>
        s.counters.completedFrames > beforeSelection.counters.completedFrames &&
        s.scene?.meshes[0]?.materialFamily === 'node' &&
        s.scene.meshes[0].time === 2
    )
    const raster = await pixels(
      run,
      page,
      canvas,
      `${consumer.id}-preset-${name}`
    )
    const changedFraction = changedPixels(first.image, raster.image)
    if (name === 'sunset')
      assert.ok(
        changedFraction > 0.005,
        'Actual preset selection must change visible native pixels'
      )
    else
      assert.ok(
        changedFraction <= 0.005,
        'Selecting Halo again must replay the original fixed-phase native pixels'
      )
    presets.push({
      name,
      mesh: actual.scene.meshes[0],
      pixels: imageEvidence(raster),
      changedFractionFromHalo: changedFraction,
    })
  }
  // Exercise the actual pause control, not an observation that happens to stand still.
  await fixture(page, 'update', { ...frozen, animate: 'on', uSpeed: 1 })
  await poll(
    run,
    'animation really advances time',
    () => snapshot(page),
    (s) => s.scene?.meshes[0]?.time > 2.1
  )
  if (consumer.kind === 'plain')
    await page
      .getByRole('button', { name: 'Pause motion', exact: true })
      .click()
  else
    await page.getByRole('checkbox', { name: 'Animate', exact: true }).uncheck()
  await fixture(page, 'update', { uTime: -2 })
  const paused = await poll(
    run,
    'pause and negative seek reach the real mesh',
    () => snapshot(page),
    (s) => Math.abs((s.scene?.meshes[0]?.time ?? Infinity) + 2) < 1e-6
  )
  await delay(350, undefined, { signal: run.signal })
  const pausedLater = await snapshot(page)
  assert.equal(
    pausedLater.scene.meshes[0].time,
    paused.scene.meshes[0].time,
    'Paused native animation cannot continue advancing'
  )
  await fixture(page, 'update', {
    cAzimuthAngle: 47.2,
    cPolarAngle: 63.7,
    cDistance: 5.12345,
    cameraZoom: 1.23456,
    enableTransition: false,
    type: 'plane',
  })
  const camera = await poll(
    run,
    'typed camera callback reports actual rounded camera controls',
    () => snapshot(page),
    (s) =>
      s.cameraUpdates.some(
        (u) =>
          u.cAzimuthAngle === 47 && u.cPolarAngle === 64 && u.cDistance === 5.12
      )
  )
  const position = camera.scene.camera.position
  assert.ok(
    Math.abs(Math.hypot(...position) - 5.12345) < 0.001,
    'Camera callback must correspond to actual scene camera'
  )
  await fixture(page, 'configureCanvas', { pointerEvents: 'auto' })
  const beforeDrag = await snapshot(page)
  await canvas.scrollIntoViewIfNeeded()
  const box = await canvas.boundingBox()
  assert.ok(box)
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.57, {
    steps: 12,
  })
  await page.mouse.up()
  const controls = await poll(
    run,
    'real trusted mouse drag changes controlled camera and callback',
    () => snapshot(page),
    (s) =>
      s.cameraUpdates.length > beforeDrag.cameraUpdates.length &&
      s.scene.camera.position.some(
        (v, i) => Math.abs(v - beforeDrag.scene.camera.position[i]) > 0.01
      )
  )
  await fixture(page, 'update', frozen)
  await fixture(page, 'configureCanvas', { pixelDensity: 1 })
  const ambient = await pixels(run, page, canvas, `${consumer.id}-ambient`)
  const environments = []
  for (const envPreset of ['city', 'dawn', 'lobby']) {
    const previous = (await snapshot(page)).scene.environmentUuid
    await fixture(page, 'update', { lightType: 'env', envPreset })
    const loaded = await poll(
      run,
      `real self-hosted ${envPreset} HDR decodes into the scene`,
      () => snapshot(page),
      (s) => !!s.scene?.environmentUuid && s.scene.environmentUuid !== previous
    )
    const rendered = await pixels(
      run,
      page,
      canvas,
      `${consumer.id}-hdr-${envPreset}`
    )
    const changedFraction = changedPixels(ambient.image, rendered.image)
    assert.ok(
      changedFraction > 0.005,
      `${envPreset}: actually decoded HDR must affect rendered pixels`
    )
    environments.push({
      preset: envPreset,
      environmentUuid: loaded.scene.environmentUuid,
      pixels: imageEvidence(rendered),
      changedFraction,
    })
  }
  const beforeUnmount = await snapshot(page)
  await page.evaluate(
    ({ selector, backend }) => {
      const canvas = document.querySelector(selector).querySelector('canvas')
      window.__packedManagedGL =
        backend === 'webgl2' ? canvas.getContext('webgl2') : null
    },
    {
      selector:
        consumer.kind === 'plain'
          ? '[data-testid="gradient-wrapper"]'
          : '[data-testid="managed-placement"]',
      backend: beforeUnmount.canvas.backend,
    }
  )
  await fixture(page, 'lifecycle.setMounted', false)
  const unmounted = await poll(
    run,
    'owned managed native original disposal actually settles',
    () =>
      page.evaluate(() => ({
        state: window.gradientFixture.snapshot(),
        lost: window.__packedManagedGL?.isContextLost() ?? null,
      })),
    (s) =>
      !s.state.canvas &&
      (beforeUnmount.canvas.backend !== 'webgl2' || s.lost === true) &&
      typeof s.state.counters.rendererDisposals === 'number' &&
      typeof s.state.counters.rendererDisposalSettlements === 'number' &&
      s.state.counters.rendererDisposals >
        beforeUnmount.counters.rendererDisposals &&
      s.state.counters.rendererDisposalSettlements >
        beforeUnmount.counters.rendererDisposalSettlements &&
      s.state.counters.rendererDisposals ===
        s.state.counters.rendererDisposalSettlements &&
      s.state.counters.rendererDisposalErrors ===
        beforeUnmount.counters.rendererDisposalErrors
  )
  assert.equal(await canvas.count(), 0)
  await fixture(page, 'lifecycle.setMounted', true)
  const remounted = await poll(
    run,
    'managed renderer remount creates fresh actual identity',
    () => snapshot(page),
    (s) =>
      !!s.canvas &&
      s.canvas.rendererIdentity !== beforeUnmount.canvas.rendererIdentity &&
      s.counters.completedFrames > beforeUnmount.counters.completedFrames
  )
  assert.deepEqual(remounted.errors, [])
  return {
    initial,
    pixels: imageEvidence(first),
    presets,
    pause: {
      time: pausedLater.scene.meshes[0].time,
      actualAdvanceBeforePause: true,
    },
    camera: {
      callbacks: camera.cameraUpdates,
      dragCallbacks: controls.cameraUpdates.length,
      positionAfterDrag: controls.scene.camera.position,
    },
    environments,
    lifecycle: { beforeUnmount, unmounted, remounted },
  }
}

async function verifyMirrors(run, page, consumer, diagnostics, evidence) {
  await page.getByTestId('mirror-view-square').scrollIntoViewIfNeeded()
  await poll(
    run,
    'late Source has genuinely waiting visible Views',
    () => mirrorSnapshot(page),
    (s) =>
      s.sources.A.state.status === 'absent' &&
      s.sources.A.demand.visibleViews === 3 &&
      s.sources.B.state.status === 'ready'
  )
  await mirrorCall(page, 'setOracle', true)
  await mirrorCall(page, 'configureSource', 'main', { mounted: true })
  const initial = await poll(
    run,
    'all three aspect-ratio Views copy a real final frame',
    () => mirrorSnapshot(page),
    (s) =>
      mainViews.every(
        (id) =>
          s.views[id].copies > 0 &&
          s.views[id].oracle &&
          s.views[id].pixels?.nonzeroAlpha > 100
      ) && s.sources.A.state.status === 'ready'
  )
  evidence.initial = initial
  checkCopies(initial, consumer.kind)
  const initialPixels = []
  for (const id of mainViews)
    initialPixels.push(
      imageEvidence(
        await pixels(
          run,
          page,
          page.getByTestId(`mirror-view-${id}`).locator('canvas'),
          `${consumer.id}-mirror-${id}`
        )
      )
    )
  const independentBefore = (await settledMirrors(run, page)).sources.B
  await mirrorCall(page, 'configureSource', 'main', {
    gradient: { color1: '#12ee30', uTime: 11, grain: 'on' },
  })
  await mirrorCall(page, 'requestFrame', 'A')
  const changed = await poll(
    run,
    'source mutation delivers fresh synchronous final-grain copies',
    () => mirrorSnapshot(page),
    (s) =>
      mainViews.every(
        (id) =>
          s.views[id].copies > initial.views[id].copies &&
          s.views[id].pixels?.hash !== initial.views[id].pixels?.hash
      )
  )
  evidence.changed = changed
  checkCopies(changed, consumer.kind)
  assert.equal(
    changed.sources.A.state.generation,
    initial.sources.A.state.generation
  )
  assert.equal(
    mirrorRenderer(changed, consumer.kind).identity,
    mirrorRenderer(initial, consumer.kind).identity
  )
  assert.equal(
    changed.sources.B.state.generation,
    independentBefore.state.generation
  )
  assert.equal(
    changed.sources.B.lastFrame.sequence,
    independentBefore.lastFrame.sequence
  )
  const beforeResize = await settledMirrors(run, page)
  evidence.resize = {
    before: beforeResize,
    requested: { width: 240, height: 120, pixelDensity: 2, maxDimension: 300 },
    expectedBuffer: { width: 300, height: 150 },
    sampleCount: 0,
    samples: [],
  }
  await mirrorCall(page, 'configureView', 'wide', {
    width: 240,
    height: 120,
    pixelDensity: 2,
    maxDimension: 300,
  })
  const completedResize = await poll(
    run,
    'View DPR and buffer cap perform a fresh actual copy',
    async () => {
      const state = await mirrorSnapshot(page)
      const resize = evidence.resize
      resize.sampleCount++
      resize.lastObservation = state
      resize.samples.push({ observedAt: new Date().toISOString(), state })
      // Retain first8/last8 actual samples, not fabricated intermediates.
      if (resize.samples.length > 16) resize.samples.splice(8, 1)
      return state
    },
    (s) => {
      const producer = s.sources.A
      const view = s.views.wide
      return (
        producer.state.status === 'ready' &&
        producer.frames > beforeResize.sources.A.frames &&
        producer.lastFrame?.generation === producer.state.generation &&
        view.attached &&
        view.copies > beforeResize.views.wide.copies &&
        view.buffer?.width === 300 &&
        view.buffer?.height === 150 &&
        view.lastCopy?.source === 'A' &&
        view.lastCopy?.generation === producer.state.generation &&
        view.lastCopy?.width === 300 &&
        view.lastCopy?.height === 150 &&
        view.oracle?.width === 300 &&
        view.oracle?.height === 150 &&
        view.oracle?.differingBytes === 0 &&
        view.oracle?.maxChannelError === 0 &&
        view.pixels?.nonzeroAlpha > 100 &&
        view.error === null
      )
    }
  )
  evidence.resize.completed = completedResize
  const resized = await settledMirrors(run, page)
  evidence.resize.settled = resized
  checkCopies(resized, consumer.kind)
  assert.equal(
    resized.sources.A.state.generation,
    beforeResize.sources.A.state.generation,
    'Paused View resize must not rotate the Source generation'
  )
  assert.equal(
    mirrorRenderer(resized, consumer.kind).identity,
    mirrorRenderer(initial, consumer.kind).identity
  )
  await mirrorCall(page, 'configureView', 'wide', { source: 'B' })
  await mirrorCall(page, 'requestFrame', 'B')
  const rebound = await poll(
    run,
    'View rebind observes B provenance, not old A pixels',
    () => mirrorSnapshot(page),
    (s) =>
      s.views.wide.lastCopy?.source === 'B' &&
      s.views.wide.copies > resized.views.wide.copies
  )
  checkCopies(rebound, consumer.kind, ['wide'], 'B')
  await mirrorCall(page, 'configureView', 'wide', { source: 'A' })
  await mirrorCall(page, 'requestFrame', 'A')
  const duplicateBefore = (await mirrorSnapshot(page)).duplicate.errors.length
  const attemptId = diagnostics.negativeAttempts.length + 1
  const duplicateAttempt = {
    id: attemptId,
    kind: 'duplicate-producer',
    phase: `negative-duplicate-producer-${attemptId}`,
    startedAt: new Date().toISOString(),
    startConsoleIndex: diagnostics.console.length,
    typedFailures: [],
    confirmed: false,
  }
  diagnostics.negativeAttempts.push(duplicateAttempt)
  diagnostics.activeNegativeAttemptId = attemptId
  diagnostics.phase = duplicateAttempt.phase
  await mirrorCall(page, 'setDuplicate', true)
  const duplicate = await poll(
    run,
    'actual duplicate Source fails through its own typed boundary',
    () => mirrorSnapshot(page),
    (s) => s.duplicate.errors.length === duplicateBefore + 1
  )
  assert.equal(duplicate.duplicate.errors.at(-1).code, 'duplicate-producer')
  duplicateAttempt.typedFailures =
    duplicate.duplicate.errors.slice(duplicateBefore)
  assert.equal(
    duplicateAttempt.typedFailures.length,
    1,
    'Each deliberate duplicate mount must yield exactly its own typed failure'
  )
  await page.getByTestId('mirror-duplicate-error').waitFor()
  assert.equal(duplicate.sources.A.state.status, 'ready')
  assert.deepEqual(duplicate.errors, [])
  await mirrorCall(page, 'setDuplicate', false)
  const originalAfterDuplicate = await mirrorCall(page, 'requestFrame', 'A')
  assert.ok(
    originalAfterDuplicate.sources.A.frames > duplicate.sources.A.frames,
    'Original producer must complete a real frame after rejecting the duplicate'
  )
  duplicateAttempt.originalProducerAfter = originalAfterDuplicate.sources.A
  duplicateAttempt.confirmed = true
  duplicateAttempt.endConsoleIndex = diagnostics.console.length
  duplicateAttempt.finishedAt = new Date().toISOString()
  diagnostics.activeNegativeAttemptId = null
  diagnostics.phase = 'mirrors'
  // Request a genuinely absent asset. Kit returns404; a plain SPA server may
  // return its HTML document, which must genuinely fail HDR decoding instead.
  const missingURL = new URL(
    `/missing-packed-hdr-${run.id}/city.hdr`,
    consumer.baseURL
  ).href
  diagnostics.expectedMissingURL = missingURL
  diagnostics.phase = 'hdr-failure'
  await mirrorCall(page, 'configureSource', 'main', {
    canvas: { envBasePath: new URL('.', missingURL).pathname },
    gradient: { lightType: 'env', envPreset: 'city' },
  })
  const failedHDR = await poll(
    run,
    'missing real HDR becomes typed Source error and clears Views',
    () => mirrorSnapshot(page),
    (s) =>
      s.sources.A.state.status === 'error' &&
      s.sources.A.state.error?.code === 'environment' &&
      mainViews.every((id) => s.views[id].pixels?.nonzeroAlpha === 0)
  )
  assert.ok(
    failedHDR.errors.some(
      (e) =>
        e.code === 'environment' &&
        e.message.includes(
          missingURL.slice(new URL(consumer.baseURL).origin.length)
        )
    )
  )
  assert.equal(failedHDR.sources.B.state.status, 'ready')
  const missingResponse = await poll(
    run,
    'missing self-hosted HDR has an observed real response/body',
    async () => diagnostics.responses.find((r) => r.url === missingURL),
    (response) => !!response?.bodySha256
  )
  assert.ok(
    missingResponse.status === 404 ||
      (consumer.kind === 'plain' &&
        missingResponse.status === 200 &&
        /text\/html/i.test(missingResponse.contentType ?? '')),
    `Unexpected missing-HDR HTTP semantics: ${JSON.stringify(missingResponse)}`
  )
  diagnostics.missingHDREvidence = {
    ...missingResponse,
    failure:
      missingResponse.status === 404
        ? 'http-not-found'
        : 'actual-spa-html-hdr-decode-failure',
    sourceError: failedHDR.sources.A.state.error,
  }
  await mirrorCall(page, 'configureSource', 'main', {
    canvas: { envBasePath: '/native-feature-hdr' },
  })
  await mirrorCall(page, 'requestFrame', 'A')
  const recovered = await poll(
    run,
    'successful actual HDR decode recovers Source readiness and copies',
    () => mirrorSnapshot(page),
    (s) =>
      s.sources.A.state.status === 'ready' &&
      mainViews.every((id) => s.views[id].pixels?.nonzeroAlpha > 100)
  )
  checkCopies(recovered, consumer.kind)
  diagnostics.phase = 'mirrors'
  await mirrorCall(page, 'configureSource', 'main', {
    gradient: { lightType: '3d' },
  })
  await mirrorCall(page, 'requestFrame', 'A')
  const beforeHidden = await settledMirrors(run, page)
  await page.evaluate(() => {
    window.__packedSourceGL = window.gradientFixture.mirrors.context('A')
  })
  for (const id of mainViews)
    await mirrorCall(page, 'configureView', id, { visible: false })
  const hidden = await poll(
    run,
    'real offscreen demand releases the owned Source renderer',
    () =>
      page.evaluate(() => ({
        state: {
          ...window.gradientFixture.mirrors.snapshot(),
          observedRendererStates:
            window.__packedMirrorObservation?.snapshot() ?? null,
        },
        lost: window.__packedSourceGL?.isContextLost() ?? null,
      })),
    (s) =>
      s.state.sources.A.demand.visibleViews === 0 &&
      s.state.sources.A.demand.pendingFrames === 0 &&
      s.state.sources.A.state.status === 'loading' &&
      mirrorRendererState(s.state, consumer.kind)?.status === 'disposed' &&
      (mirrorRenderer(beforeHidden, consumer.kind).backend !== 'webgl2' ||
        s.lost === true)
  )
  await mirrorCall(page, 'requestFrame', 'A')
  const oneShot = await poll(
    run,
    'hidden one-shot publishes then releases its actual lease',
    () => mirrorSnapshot(page),
    (s) =>
      s.sources.A.frames > hidden.state.sources.A.frames &&
      s.sources.A.state.status === 'loading' &&
      s.sources.A.demand.pendingFrames === 0 &&
      s.instrumentation.pendingRequests === 0 &&
      mirrorRendererState(s, consumer.kind)?.status === 'disposed'
  )
  if (oneShot.sources.A.lastFrame.backend === 'webgl2')
    assert.equal(oneShot.sources.A.lastFrame.preserveDrawingBuffer, false)
  for (const id of mainViews)
    assert.equal(
      oneShot.views[id].copies,
      hidden.state.views[id].copies,
      'Offscreen View cannot copy a hidden one-shot'
    )
  for (const id of mainViews)
    await mirrorCall(page, 'configureView', id, { visible: true })
  await page.getByTestId('mirror-view-square').scrollIntoViewIfNeeded()
  const reentered = await poll(
    run,
    'viewport reentry creates a fresh Source generation',
    () => mirrorSnapshot(page),
    (s) =>
      s.sources.A.state.status === 'ready' &&
      s.sources.A.state.generation > beforeHidden.sources.A.state.generation &&
      mainViews.every(
        (id) =>
          s.views[id].copies > oneShot.views[id].copies &&
          s.views[id].pixels?.nonzeroAlpha > 100
      )
  )
  checkCopies(reentered, consumer.kind)
  assert.notEqual(
    mirrorRenderer(reentered, consumer.kind).identity,
    mirrorRenderer(beforeHidden, consumer.kind).identity
  )
  await mirrorCall(page, 'configureSource', 'main', { source: 'C' })
  for (const id of mainViews)
    await mirrorCall(page, 'configureView', id, { source: 'C' })
  await mirrorCall(page, 'requestFrame', 'C')
  const sourceRebound = await poll(
    run,
    'Source and Views rebind through the third public handle',
    () => mirrorSnapshot(page),
    (s) =>
      s.sources.A.state.status === 'absent' &&
      s.sources.C.state.status === 'ready' &&
      mainViews.every(
        (id) =>
          s.views[id].lastCopy?.source === 'C' &&
          s.views[id].pixels?.nonzeroAlpha > 100
      )
  )
  checkCopies(sourceRebound, consumer.kind, mainViews, 'C')
  await mirrorCall(page, 'configureSource', 'main', { mounted: false })
  const detached = await poll(
    run,
    'Source detach clears actual buffers without disposing caller handle',
    () => mirrorSnapshot(page),
    (s) =>
      s.sources.C.state.status === 'absent' &&
      mainViews.every((id) => s.views[id].pixels?.nonzeroAlpha === 0)
  )
  for (const tree of ['main', 'independent'])
    await mirrorCall(page, 'configureSource', tree, { mounted: false })
  for (const id of allViews)
    await mirrorCall(page, 'configureView', id, { mounted: false })
  for (const id of ['A', 'B', 'C']) await mirrorCall(page, 'disposeHandle', id)
  const terminal = await poll(
    run,
    'caller-owned handles dispose and release demand/wrappers/requests',
    () => mirrorSnapshot(page),
    (s) =>
      ['A', 'B', 'C'].every(
        (id) =>
          s.sources[id].state.status === 'disposed' &&
          s.sources[id].demand.visibleViews === 0 &&
          s.sources[id].demand.pendingFrames === 0
      ) &&
      ['main', 'independent'].every(
        (tree) =>
          mirrorRendererState(s, consumer.kind, tree)?.status === 'disposed'
      ) &&
      Object.values(s.nativeRenderers).every((renderer) => renderer === null) &&
      s.instrumentation.viewWrappers === 0 &&
      s.instrumentation.pendingRequests === 0
  )
  const rejected = await page.evaluate(async () => {
    try {
      await window.gradientFixture.mirrors.requestFrame('C')
      return null
    } catch (error) {
      return { code: error.code, message: error.message }
    }
  })
  assert.equal(
    rejected?.code,
    'source-disposed',
    'Disposed handle must fail meaningfully, not silently no-op'
  )
  assert.ok(terminal.contexts.entries.length <= 3)
  assert.ok(
    terminal.errors.every(
      (error) =>
        error.code === 'environment' &&
        error.message.includes(`/missing-packed-hdr-${run.id}/`)
    ),
    'No unexpected mirror callback errors'
  )
  assert.equal(
    terminal.errors.length,
    failedHDR.errors.length,
    'Recovery/lifecycle must not manufacture further environment errors'
  )
  return {
    initial,
    initialPixels,
    changed,
    resized,
    rebound,
    duplicate,
    failedHDR,
    recovered,
    hidden,
    oneShot,
    reentered,
    sourceRebound,
    detached,
    terminal,
    rejected,
    stable: await settledMirrors(run, page),
    unavailable: {
      privateRendererAllocationAndDisposalTotals:
        'Not exposed by the public fixture; resources fields remain null, not invented zero counts.',
    },
  }
}

async function verifyNavigation(run, page, consumer) {
  if (consumer.kind !== 'kit') {
    await fixture(page, 'lifecycle.setMounted', false)
    return {
      kind: 'plain-client',
      managedUnmounted: !(await snapshot(page)).canvas,
      routeNavigation: {
        available: false,
        reason:
          'Independent plain starter has no router; Kit consumers exercise real client navigation.',
      },
    }
  }
  const documentId = await page.evaluate(() => {
    window.__packedOldMirrors = window.gradientFixture.mirrors
    return window.__packedNativeProbe.documentId
  })
  await page.getByTestId('away-link').click()
  await page.waitForURL(new URL('/away', consumer.baseURL).href)
  const destroyed = await poll(
    run,
    'Kit client navigation destroys previous request handles and registration',
    () =>
      page.evaluate(() => ({
        documentId: window.__packedNativeProbe.documentId,
        fixturePresent: !!window.gradientFixture,
        state: window.__packedOldMirrors.snapshot(),
        canvasCount: document.querySelectorAll('canvas').length,
      })),
    (s) =>
      !s.fixturePresent &&
      s.canvasCount === 0 &&
      s.state.instrumentation.frameSubscriptions === 0 &&
      s.state.instrumentation.viewWrappers === 0 &&
      s.state.instrumentation.pendingRequests === 0 &&
      s.state.contexts.entries.length === 0
  )
  assert.equal(
    destroyed.documentId,
    documentId,
    'Kit navigation must be hydrated client routing, not a document reload'
  )
  assert.ok(
    Object.values(destroyed.state.sources).every(
      (s) => s.state.status === 'disposed'
    )
  )
  const rejected = await page.evaluate(async () => {
    try {
      await window.__packedOldMirrors.requestFrame('A')
      return null
    } catch (error) {
      return { code: error.code, message: error.message }
    }
  })
  assert.equal(rejected?.code, 'mirror-fixture-disposed')
  await page.getByTestId('back-link').click()
  await page.waitForURL(new URL('/', consumer.baseURL).href)
  await page.waitForFunction(
    () => window.gradientFixture?.mirrors?.version === 1
  )
  assert.equal(
    await page.evaluate(() => window.__packedNativeProbe.documentId),
    documentId
  )
  const fresh = await mirrorSnapshot(page)
  assert.equal(
    fresh.sources.A.state.status,
    'absent',
    'Returning route creates fresh request-owned handles'
  )
  assert.equal(fresh.sources.A.frames, 0)
  await page.getByTestId('mirror-view-square').scrollIntoViewIfNeeded()
  await mirrorCall(page, 'configureSource', 'main', { mounted: true })
  await mirrorCall(page, 'requestFrame', 'A')
  await poll(
    run,
    'return navigation renders a genuine new public Source/View frame',
    () => mirrorSnapshot(page),
    (s) =>
      s.sources.A.state.status === 'ready' &&
      s.views.square.pixels?.nonzeroAlpha > 100
  )
  await page.getByTestId('away-link').click()
  await page.waitForURL(new URL('/away', consumer.baseURL).href)
  await poll(
    run,
    'second navigation removes all actual scene canvases',
    () => page.locator('canvas').count(),
    (count) => count === 0
  )
  return {
    kind: 'compiled-kit-hydration-and-client-navigation',
    sameDocument: true,
    destroyed,
    rejected,
    fresh,
    secondTeardownCanvasCount: 0,
  }
}

async function verifyKitHydratedIsolation(
  run,
  browser,
  page,
  consumer,
  evidence
) {
  run.signal.throwIfAborted()
  let creating
  let creatingPage
  let second
  let primary = noFailure
  const close = run.resources.register(
    `context:${consumer.id}:request-isolation`,
    async () => {
      await within(
        async () => {
          const acquired = await creating?.catch(() => null)
          await acquired?.close()
          const page = await creatingPage?.catch(() => null)
          await page?.close()
        },
        5000,
        `${consumer.id}: close request-isolation context`
      )
    }
  )
  try {
    run.signal.throwIfAborted()
    creating = browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
      reducedMotion: 'no-preference',
      serviceWorkers: 'block',
    })
    const context = await within(
      () => creating,
      run.timeout,
      `${consumer.id}: create request-isolation context`,
      run.signal
    )
    run.signal.throwIfAborted()
    creatingPage = context.newPage()
    second = await within(
      () => creatingPage,
      run.timeout,
      `${consumer.id}: create request-isolation page`,
      run.signal
    )
    second.setDefaultTimeout(run.timeout)
    second.setDefaultNavigationTimeout(run.timeout)
    const errors = []
    evidence.errors = errors
    evidence.stage = 'hydrate-secondary-request'
    let overflow = false
    const observeError = (error) => {
      if (errors.length < 256) errors.push(error)
      else overflow = true
    }
    second.on('pageerror', (error) => observeError(errorText(error)))
    second.on('console', (message) => {
      if (
        message.type() === 'error' ||
        /hydrat|mismatch|derived_inert|shader error/i.test(message.text())
      )
        observeError(message.text())
    })
    second.on('requestfailed', (request) =>
      observeError(`${request.url()}: ${request.failure()?.errorText}`)
    )
    const beta = new URL('/', consumer.baseURL)
    beta.searchParams.set('request', `packed-hydrated-beta-${run.id}`)
    beta.searchParams.set('color1', '#ee2211')
    evidence.secondURL = beta.href
    assert.equal(
      (await second.goto(beta.href, { waitUntil: 'networkidle' }))?.status(),
      200
    )
    await second.waitForFunction(
      () => window.gradientFixture?.mirrors?.version === 1
    )
    assert.equal(
      await second.getByTestId('request-settings').getAttribute('data-request'),
      `packed-hydrated-beta-${run.id}`
    )
    assert.equal(
      await second.getByTestId('request-settings').getAttribute('data-color1'),
      '#ee2211'
    )
    await second.getByTestId('mirror-view-square').scrollIntoViewIfNeeded()
    await page.getByTestId('mirror-view-square').scrollIntoViewIfNeeded()
    const firstInitial = await mirrorSnapshot(page)
    const secondInitial = await mirrorSnapshot(second)
    Object.assign(evidence, {
      firstInitial,
      secondInitial,
      stage: 'mount-primary-source',
    })
    assert.equal(firstInitial.sources.A.state.status, 'absent')
    assert.equal(secondInitial.sources.A.state.status, 'absent')
    await mirrorCall(page, 'configureSource', 'main', {
      mounted: true,
      gradient: { color1: '#12ee30', uTime: 11 },
    })
    await mirrorCall(page, 'requestFrame', 'A')
    const firstPublished = await poll(
      run,
      'first hydrated request renders its own Source frame',
      () => mirrorSnapshot(page),
      (s) =>
        s.sources.A.state.status === 'ready' &&
        s.views.square.pixels?.nonzeroAlpha > 100
    )
    evidence.firstPublished = firstPublished
    const secondUnchanged = await mirrorSnapshot(second)
    evidence.secondUnchanged = secondUnchanged
    assert.equal(secondUnchanged.sources.A.state.status, 'absent')
    assert.equal(
      secondUnchanged.sources.A.frames,
      secondInitial.sources.A.frames
    )
    assert.equal(secondUnchanged.views.square.pixels?.nonzeroAlpha ?? 0, 0)
    await mirrorCall(second, 'configureSource', 'main', {
      mounted: true,
      gradient: { color1: '#ee1230', uTime: 23 },
    })
    await mirrorCall(second, 'requestFrame', 'A')
    evidence.stage = 'mount-secondary-source'
    const secondPublished = await poll(
      run,
      'second hydrated request renders its different real Source frame',
      () => mirrorSnapshot(second),
      (s) =>
        s.sources.A.state.status === 'ready' &&
        s.views.square.pixels?.nonzeroAlpha > 100
    )
    evidence.secondPublished = secondPublished
    evidence.stage = 'settle-both-request-owned-trees'
    const firstReady = await settledMirrors(run, page)
    evidence.firstReady = firstReady
    const secondReady = await settledMirrors(run, second)
    evidence.secondReady = secondReady
    for (const [label, state] of [
      ['first', firstReady],
      ['second', secondReady],
    ]) {
      assert.equal(
        state.sources.A.state.status,
        'ready',
        `${label} request Source A is ready at settled baseline`
      )
      assert.equal(
        state.sources.A.demand.pendingFrames,
        0,
        `${label} request Source A has no unfinished View/frame leases at baseline`
      )
      assert.ok(
        state.views.square.pixels?.nonzeroAlpha > 100,
        `${label} request baseline retains actual rendered pixels`
      )
    }
    assert.notEqual(
      firstReady.views.square.pixels.hash,
      secondReady.views.square.pixels.hash,
      'Separately hydrated request settings must produce different actual pixels'
    )
    evidence.stage = 'teardown-primary-with-secondary-settled'
    await mirrorCall(page, 'configureSource', 'main', {
      ...firstInitial.trees.main,
      mounted: false,
    })
    await poll(
      run,
      'first request teardown returns its Views to waiting',
      () => mirrorSnapshot(page),
      (s) =>
        s.sources.A.state.status === 'absent' &&
        s.views.square.pixels?.nonzeroAlpha === 0
    )
    const secondAfterFirstTeardown = await settledMirrors(run, second)
    evidence.secondAfterFirstTeardown = secondAfterFirstTeardown
    evidence.stage = 'assert-request-owned-isolation-after-teardown'
    assert.equal(secondAfterFirstTeardown.sources.A.state.status, 'ready')
    assert.equal(
      secondAfterFirstTeardown.sources.A.frames,
      secondReady.sources.A.frames,
      'Tearing down the first request must not advance the already settled second request Source A'
    )
    assert.equal(
      secondAfterFirstTeardown.views.square.pixels.hash,
      secondReady.views.square.pixels.hash
    )
    for (const id of ['A', 'B', 'C']) {
      assert.deepEqual(
        secondAfterFirstTeardown.sources[id],
        secondReady.sources[id],
        `Second request source ${id} retains its own generation/context/frames/demand after first request teardown`
      )
    }
    for (const tree of ['main', 'independent']) {
      assert.deepEqual(
        secondAfterFirstTeardown.trees[tree],
        secondReady.trees[tree],
        `Second request ${tree} settings remain request-owned`
      )
    }
    for (const id of allViews) {
      assert.deepEqual(
        secondAfterFirstTeardown.views[id],
        secondReady.views[id],
        `Second request View ${id} retains its actual pixels/copy provenance/counters`
      )
    }
    for (const tree of ['main', 'independent'])
      await mirrorCall(second, 'configureSource', tree, { mounted: false })
    for (const id of allViews)
      await mirrorCall(second, 'configureView', id, { mounted: false })
    for (const id of ['A', 'B', 'C'])
      await mirrorCall(second, 'disposeHandle', id)
    assert.equal(overflow, false)
    assert.deepEqual(
      errors,
      [],
      'Second independently hydrated request must not hide browser/HTTP/hydration failures'
    )
    return {
      kind: 'two-independent-hydrated-kit-requests-one-browser',
      secondURL: beta.href,
      firstInitial,
      secondInitial,
      secondUnchanged,
      firstReady,
      secondReady,
      secondAfterFirstTeardown,
      errors,
    }
  } catch (error) {
    primary = error
    run.fail(error)
    evidence.status = 'failed'
    evidence.failureBeforeClose = {
      capturedAt: new Date().toISOString(),
      error: errorText(error),
      stage: evidence.stage,
    }
    for (const [label, target] of [
      ['first', page],
      ['second', second],
    ]) {
      if (!target || target.isClosed()) {
        evidence.failureBeforeClose[label] = {
          unavailable: 'Owned request page already closed or unavailable.',
        }
        continue
      }
      try {
        evidence.failureBeforeClose[label] = await within(
          () =>
            target.evaluate(() => ({
              url: location.href,
              fixture: window.gradientFixture?.snapshot() ?? null,
              mirrors: window.gradientFixture?.mirrors?.snapshot() ?? null,
              request:
                document
                  .querySelector('[data-testid="request-settings"]')
                  ?.getAttribute('data-request') ?? null,
              viewport: {
                width: innerWidth,
                height: innerHeight,
                scrollX,
                scrollY,
                dpr: devicePixelRatio,
              },
            })),
          1500,
          `${consumer.id}: capture ${label} hydrated request before secondary context close`
        )
      } catch (captureError) {
        evidence.failureBeforeClose[label] = {
          captureError: errorText(captureError),
        }
      }
    }
    throw error
  } finally {
    await releaseOwned(
      [close],
      primary,
      'Request-isolation context cleanup failed'
    )
  }
}

async function verifyBrowser(run, browser, consumer, core, result) {
  run.signal.throwIfAborted()
  let context
  let page
  let primary = noFailure
  let creatingContext
  let creatingPage
  let stopMirrorObservation
  const close = run.resources.register(`context:${consumer.id}`, async () => {
    await within(
      async () => {
        const acquired = await creatingContext?.catch(() => null)
        await acquired?.close()
        const acquiredPage = await creatingPage?.catch(() => null)
        await acquiredPage?.close()
      },
      5000,
      `${consumer.id}: close production browser context`
    )
  })
  try {
    run.signal.throwIfAborted()
    creatingContext = browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
      reducedMotion: 'no-preference',
      serviceWorkers: 'block',
    })
    context = await within(
      () => creatingContext,
      run.timeout,
      `${consumer.id}: create production browser context`,
      run.signal
    )
    run.signal.throwIfAborted()
    creatingPage = context.newPage()
    page = await within(
      () => creatingPage,
      run.timeout,
      `${consumer.id}: create production browser page`,
      run.signal
    )
    page.setDefaultTimeout(run.timeout)
    page.setDefaultNavigationTimeout(run.timeout)
    const diagnostics = {
      phase: 'hydration',
      pageErrors: [],
      console: [],
      failedRequests: [],
      requests: [],
      responses: [],
      hdr: [],
      expectedMissingURL: null,
      negativeAttempts: [],
      activeNegativeAttemptId: null,
      overflow: [],
    }
    const appendDiagnostic = (key, value) => {
      if (diagnostics[key].length < 2048) diagnostics[key].push(value)
      else if (!diagnostics.overflow.includes(key))
        diagnostics.overflow.push(key)
    }
    result.diagnostics = diagnostics
    const bodies = new Set()
    page.on('pageerror', (error) =>
      appendDiagnostic('pageErrors', errorText(error))
    )
    page.on('console', (message) =>
      appendDiagnostic('console', {
        type: message.type(),
        text: message.text().slice(0, 8192),
        location: message.location(),
        phase: diagnostics.phase,
        negativeAttemptId: diagnostics.activeNegativeAttemptId,
      })
    )
    page.on('request', (request) =>
      appendDiagnostic('requests', {
        url: request.url(),
        type: request.resourceType(),
        phase: diagnostics.phase,
      })
    )
    page.on('requestfailed', (request) =>
      appendDiagnostic('failedRequests', {
        url: request.url(),
        failure: request.failure(),
        phase: diagnostics.phase,
      })
    )
    page.on('response', (response) => {
      const record = {
        url: response.url(),
        status: response.status(),
        contentType: response.headers()['content-type'] ?? null,
        phase: diagnostics.phase,
      }
      appendDiagnostic('responses', record)
      if (record.url === diagnostics.expectedMissingURL) {
        const task = response
          .body()
          .then((bytes) => {
            assert.ok(
              bytes.length <= 2 * 1024 * 1024,
              'Intentional missing-HDR response exceeds evidence budget'
            )
            record.bodyBytes = bytes.length
            record.bodySha256 = digest(bytes)
          })
          .catch((error) => {
            record.bodyError = errorText(error)
          })
        bodies.add(task)
        task.finally(() => bodies.delete(task))
      }
      if (
        record.status === 200 &&
        /\/native-feature-hdr\/(city|dawn|lobby)\.hdr$/.test(record.url)
      ) {
        const task = response
          .body()
          .then((bytes) => {
            const name = new URL(record.url).pathname.slice(1)
            const expected = consumer.artifacts.publicAssets?.files?.find(
              (file) => file.path === name || file.path.endsWith(`/${name}`)
            )
            assert.ok(
              expected,
              `Actual HDR response ${name} must occur in the prepared public asset hash manifest`
            )
            assert.equal(
              digest(bytes),
              expected.sha256,
              `Actual HTTP HDR bytes must match prepared candidate ${name}`
            )
            diagnostics.hdr.push({
              ...record,
              bytes: bytes.length,
              sha256: digest(bytes),
              manifestFile: expected.path,
            })
          })
          .catch((error) => {
            record.bodyError = errorText(error)
          })
        bodies.add(task)
        task.finally(() => bodies.delete(task))
      }
    })
    await installBrowserProbe(page)
    const browserURL = new URL('/', consumer.baseURL)
    if (consumer.kind === 'kit') {
      browserURL.searchParams.set('request', `packed-hydrated-alpha-${run.id}`)
      browserURL.searchParams.set('color1', '#1122ee')
    }
    const initial = await navigateAndCaptureBackendCapabilities(
      page,
      browserURL.href,
      {
        navigation: { waitUntil: 'networkidle' },
        timeoutMs: Math.min(run.timeout, 10_000),
      }
    )
    assert.equal(initial.navigationStatus, 200)
    result.backendCapabilities = initial.capabilities
    await page.waitForFunction(
      () =>
        window.gradientFixture?.version === 1 &&
        window.gradientFixture.mirrors?.version === 1
    )
    if (consumer.kind === 'kit') {
      assert.equal(await page.getByTestId('ssr-content').count(), 1)
      assert.equal(
        await page.getByTestId('request-settings').getAttribute('data-request'),
        `packed-hydrated-alpha-${run.id}`
      )
      assert.equal(
        await page.getByTestId('request-settings').getAttribute('data-color1'),
        '#1122ee'
      )
      diagnostics.phase = 'request-isolation'
      result.requestIsolation = { status: 'running' }
      const isolated = await verifyKitHydratedIsolation(
        run,
        browser,
        page,
        consumer,
        result.requestIsolation
      )
      Object.assign(result.requestIsolation, isolated, { status: 'passed' })
    }
    result.managed = await verifyManaged(run, page, consumer, core)
    diagnostics.phase = 'mirrors'
    result.mirrors = { status: 'running' }
    result.mirrorRendererObservation = {}
    stopMirrorObservation = await observeMirrorRendererStates(
      run,
      page,
      consumer,
      result.mirrorRendererObservation
    )
    const mirrors = await verifyMirrors(
      run,
      page,
      consumer,
      diagnostics,
      result.mirrors
    )
    Object.assign(result.mirrors, mirrors, { status: 'passed' })
    if (stopMirrorObservation) await stopMirrorObservation()
    result.backend = await page.evaluate(async () => {
      const probe = window.__packedNativeProbe
      await Promise.all([...probe.gpu.pending])
      return {
        overflow: probe.overflow,
        contexts: probe.records.map(({ gl, canvas, draws, linked, time }) => {
          const lost = gl.isContextLost()
          const extension = lost
            ? null
            : gl.getExtension('WEBGL_debug_renderer_info')
          return {
            scope:
              canvas.closest('[data-testid]')?.getAttribute('data-testid') ??
              null,
            draws,
            linked,
            gradientTime: time,
            lost,
            attributes: lost ? null : gl.getContextAttributes(),
            vendor: lost ? null : gl.getParameter(gl.VENDOR),
            renderer: lost ? null : gl.getParameter(gl.RENDERER),
            unmaskedVendor: extension
              ? gl.getParameter(extension.UNMASKED_VENDOR_WEBGL)
              : null,
            unmaskedRenderer: extension
              ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)
              : null,
          }
        }),
        gpu: probe.gpu.records.map((record) => ({
          scopes: [...record.scopes],
          createdModules: record.createdModules,
          compiledModules: record.compiledModules,
          compilationErrors: record.compilationErrors,
          validationErrors: record.validationErrors,
          submissions: record.submissions,
          presentedSubmissions: record.presentedSubmissions,
          submittedBuffers: record.submittedBuffers,
        })),
      }
    })
    assert.equal(result.backend.overflow, false)
    result.backend.actualBackend = result.managed.initial.canvas.backend
    assert.ok(['webgpu', 'webgl2'].includes(result.backend.actualBackend))
    if (result.backend.actualBackend === 'webgl2')
      assert.ok(
        result.backend.contexts.some(
          (context) => context.draws > 0 && context.linked === true
        ),
        'At least one actual linked GL program must draw'
      )
    else {
      assert.ok(
        result.backend.gpu.some(
          (device) =>
            device.compiledModules > 0 &&
            device.presentedSubmissions > 0 &&
            device.submittedBuffers > 0
        ),
        'Actual compiled native shaders must submit an acquired current canvas texture'
      )
      assert.deepEqual(
        result.backend.gpu.flatMap((device) => [
          ...device.compilationErrors,
          ...device.validationErrors,
        ]),
        [],
        'Native compilation and validation must actually succeed'
      )
    }
    assert.ok(
      result.backend.contexts.every(
        (context) =>
          !context.attributes ||
          context.attributes.preserveDrawingBuffer === false
      ),
      'No blanket preserveDrawingBuffer opt-in'
    )
    diagnostics.phase = 'navigation'
    result.navigation = await verifyNavigation(run, page, consumer)
    await Promise.all([...bodies])
    assert.deepEqual(
      diagnostics.overflow,
      [],
      'Browser diagnostics must remain within their bounded evidence budget'
    )
    assert.ok(
      diagnostics.responses.every((response) => !response.bodyError),
      'HTTP HDR bodies must be hashed and match actual prepared artifacts'
    )
    for (const preset of ['city', 'dawn', 'lobby'])
      assert.ok(
        diagnostics.hdr.some(
          (asset) => asset.url.endsWith(`/${preset}.hdr`) && asset.bytes > 100
        ),
        `Real self-hosted ${preset} HDR must be fetched, hashed and decoded`
      )
    assert.deepEqual(
      diagnostics.pageErrors,
      [],
      'No uncaught browser errors, including hydration/lifecycle failures'
    )
    assert.deepEqual(
      diagnostics.failedRequests,
      [],
      'No failed requests may be hidden as successful runtime qualification'
    )
    assert.deepEqual(
      diagnostics.console.filter((entry) =>
        /hydrat|mismatch|derived_inert|shader error|VALIDATE_STATUS/i.test(
          entry.text
        )
      ),
      [],
      'No hydration, reactive teardown, or GPU diagnostics'
    )
    const acceptedNegativeConsole = new Set()
    for (const attempt of diagnostics.negativeAttempts) {
      assert.equal(
        attempt.confirmed,
        true,
        'An expected diagnostic must belong to a completed deliberate negative attempt'
      )
      assert.ok(attempt.typedFailures.length > 0)
      assert.ok(
        attempt.typedFailures.every(
          (failure) =>
            failure.code === 'duplicate-producer' &&
            typeof failure.message === 'string' &&
            failure.message.length > 0
        )
      )
      const matched = diagnostics.console.flatMap((entry, index) => {
        const firstLine = entry.text.split(/\r?\n/, 1)[0]
        const sameTypedMessage = attempt.typedFailures.some((failure) => {
          const typedFirstLine = failure.message.split(/\r?\n/, 1)[0]
          return (
            firstLine === typedFirstLine ||
            firstLine === `Error: ${typedFirstLine}`
          )
        })
        return entry.type === 'error' &&
          entry.phase === attempt.phase &&
          entry.negativeAttemptId === attempt.id &&
          index >= attempt.startConsoleIndex &&
          index < attempt.endConsoleIndex &&
          entry.location.url.startsWith(
            `${new URL(consumer.baseURL).origin}/`
          ) &&
          sameTypedMessage
          ? [{ index, entry }]
          : []
      })
      attempt.consoleEvidence = {
        typedFailureCount: attempt.typedFailures.length,
        observedCount: matched.length,
        eventIndices: matched.map(({ index }) => index),
        boundaryLogged: matched.length > 0,
        policy:
          consumer.kind === 'kit'
            ? 'Production Kit boundary logs exactly one original diagnostic per captured typed failure.'
            : 'Plain boundary may omit console logging; any emitted diagnostic must still match its captured typed failure exactly once.',
      }
      if (consumer.kind === 'kit') {
        assert.equal(
          matched.length,
          attempt.typedFailures.length,
          'Controlled Kit duplicate diagnostic count must match its actual typed failure count'
        )
      } else {
        assert.ok(
          matched.length <= attempt.typedFailures.length,
          'Plain duplicate boundary cannot log more diagnostics than actual typed failures'
        )
      }
      for (const { entry } of matched) acceptedNegativeConsole.add(entry)
    }
    const unexpectedConsole = diagnostics.console.filter(
      (entry) =>
        entry.type === 'error' &&
        !acceptedNegativeConsole.has(entry) &&
        !(
          entry.phase === 'hdr-failure' &&
          entry.location.url === diagnostics.expectedMissingURL &&
          /404|not found/i.test(entry.text)
        )
    )
    assert.deepEqual(
      unexpectedConsole,
      [],
      'Only individually correlated controlled duplicate diagnostics and the exact asserted missing-HDR HTTP 404 console error are expected'
    )
    assert.deepEqual(
      diagnostics.responses.filter(
        (response) =>
          response.status >= 400 &&
          !(
            response.url === diagnostics.expectedMissingURL &&
            response.status === 404
          )
      ),
      [],
      'No unexplained HTTP failure responses'
    )
    const origin = new URL(consumer.baseURL).origin
    assert.deepEqual(
      diagnostics.requests.filter(
        (request) =>
          /^https?:/.test(request.url) && new URL(request.url).origin !== origin
      ),
      [],
      'Packed production consumer must not depend on checkout dev servers or remote runtime/HDR assets'
    )
    if (consumer.kind === 'plain') {
      assert.equal(
        consumer.retirement?.framework,
        'svelte',
        'Standalone native cells require the prepared original-retirement protocol'
      )
      diagnostics.phase = 'native-retirement'
      result.nativeRetirement = await within(
        () =>
          qualifyNativeRetirement(page, {
            framework: 'svelte',
            actualBackend: result.managed.initial.canvas.backend,
            baseURL: consumer.baseURL,
            preference:
              new URL(page.url()).searchParams.get('backend') ?? 'auto',
            timeoutMs: run.timeout,
          }),
        run.timeout * 6,
        `${consumer.id}: actual original-retirement qualification`,
        run.signal
      )
      assert.equal(
        result.nativeRetirement.status,
        'passed',
        JSON.stringify(result.nativeRetirement.failures)
      )
    }
    result.hydration = {
      actualProductionDocument: true,
      usefulKitSSRPreserved: consumer.kind === 'kit',
      noHydrationDiagnostics: true,
    }
  } catch (error) {
    primary = error
    run.fail(error)
    if (result.mirrors?.status === 'running') result.mirrors.status = 'failed'
    if (result.requestIsolation?.status === 'running')
      result.requestIsolation.status = 'failed'
    const failure = {
      capturedAt: new Date().toISOString(),
      phase: result.diagnostics?.phase ?? null,
      error: errorText(error),
      assertionMirrorState: error?.mirrorFailure ?? null,
      requestIsolationBeforeClose:
        result.requestIsolation?.failureBeforeClose ?? null,
    }
    result.failureSnapshot = failure
    if (page && !page.isClosed()) {
      try {
        failure.current = await within(
          () =>
            page.evaluate(() => {
              const fixture = window.gradientFixture
              const probe = window.__packedNativeProbe
              return {
                url: location.href,
                viewport: {
                  width: innerWidth,
                  height: innerHeight,
                  scrollX,
                  scrollY,
                  dpr: devicePixelRatio,
                },
                fixture: fixture?.snapshot() ?? null,
                mirrors: fixture?.mirrors?.snapshot() ?? null,
                mirrorRects: Object.fromEntries(
                  ['square', 'wide', 'tall', 'independent'].map((id) => {
                    const node = document.querySelector(
                      `[data-testid="mirror-view-${id}"]`
                    )
                    const rect = node?.getBoundingClientRect()
                    return [
                      id,
                      rect
                        ? {
                            x: rect.x,
                            y: rect.y,
                            width: rect.width,
                            height: rect.height,
                          }
                        : null,
                    ]
                  })
                ),
                contexts:
                  probe?.records.map(
                    ({ gl, canvas, draws, linked, time }, index) => {
                      const lost = gl.isContextLost()
                      return {
                        identity: index + 1,
                        scope:
                          canvas
                            .closest('[data-testid]')
                            ?.getAttribute('data-testid') ?? null,
                        width: canvas.width,
                        height: canvas.height,
                        draws,
                        linked,
                        time,
                        lost,
                        attributes: lost ? null : gl.getContextAttributes(),
                      }
                    }
                  ) ?? null,
              }
            }),
          2000,
          `${consumer.id}: capture actual failure state before context close`
        )
      } catch (captureError) {
        failure.captureError = errorText(captureError)
      }
    } else
      failure.captureUnavailable = 'Owned page already closed or unavailable.'
    try {
      failure.path = await run.save(
        `${consumer.id}-browser-failure.json`,
        `${JSON.stringify(failure, null, 2)}\n`
      )
    } catch (saveError) {
      failure.saveError = errorText(saveError)
    }
    throw error
  } finally {
    await releaseOwned(
      [...(stopMirrorObservation ? [stopMirrorObservation] : []), close],
      primary,
      'Production browser context cleanup failed'
    )
  }
}

/**
 * Actual packed desktop-Chromium qualification; never prepares a second time.
 * options: timeoutMs (per operation, default 30s), totalTimeoutMs (default 30min),
 * launchOptions (real Chromium launch options), reportPath (inside the owned runtime root),
 * signal (optional caller AbortSignal, observed before manifest validation).
 * Original snapshots and full-feature production servers are owned and serial.
 * Original starter policies exercise both auto and forced common WebGL2.
 * F28's broader multi-engine specs remain separate and consume the same manifest.
 * Reports retain real failures and honest unobservable resource counts.
 */
async function verifyOriginalStarters(
  run,
  browser,
  prepared,
  report,
  frameworks
) {
  assert.equal(prepared.originalStarters?.length, originalStarterCells.length)
  report.originalStarters = []
  for (const spec of originalStarterCells.filter(
    (cell) => belongsToOriginalPhase(cell, frameworks)
  )) {
    const cell = prepared.originalStarters.find((cell) => cell.id === spec.id)
    assert.ok(cell, `Missing unchanged original application ${spec.id}`)
    const result = {
      id: cell.id,
      framework: cell.framework,
      kind: cell.kind,
      status: 'running',
      root: cell.root,
      baseURL: cell.baseURL,
      sourceManifestSHA256: cell.sourceManifestSHA256,
      sourceInventory: cell.sourceInventory,
      packedArtifacts: cell.packedArtifacts,
      lock: cell.lock,
      artifacts: cell.artifacts,
      isolation: cell.evidence.isolation,
      backends: [],
    }
    report.originalStarters.push(result)
    await assertFreePort(run, cell.port)
    const guard = resolve(run.root, `${cell.id}-server-ssr-guard.json`)
    const server = await run.startPrepared(cell, 'consumer', cell.id, {
      guardPath: guard,
    })
    let primary = noFailure
    try {
      const html = await poll(
        run,
        `${cell.id}: unchanged production HTTP readiness`,
        async () => {
          server.assertRunning()
          try {
            return await requestDocument(run, cell.baseURL)
          } catch (error) {
            run.signal.throwIfAborted()
            if (
              error.cause?.code === 'ECONNREFUSED' ||
              error.name === 'TimeoutError'
            )
              return null
            throw error
          }
        },
        (html) => typeof html === 'string'
      )
      result.http = {
        path: await run.save(`${cell.id}-http.html`, html),
        sha256: digest(html),
        bytes: Buffer.byteLength(html),
      }
      if (cell.framework === 'svelte') {
        result.ssr = { status: 'running' }
        await verifySSR(run, cell, guard, browser, {
          starter: true,
          evidence: result.ssr,
        })
        result.ssr.status = 'passed'
      } else {
        // Already executed DOM-free by the command owner; loader validates the
        // exact App graph, proof, installed bytes and complete emitted inventory.
        result.ssr = {
          kind: 'original-compiled-dom-free-node',
          ...cell.artifacts.ssr.proof,
        }
      }
      for (const backend of cell.runtimeContract.options.backends) {
        const evidence = {
          preference: backend,
          status: 'running',
          runtimeAssets: cell.runtimeAssets.map((asset) => ({
            ...asset,
            fulfilled: 0,
          })),
        }
        result.backends.push(evidence)
        const { page, close } = await acquireStarterPage(
          run,
          browser,
          `${cell.id}:${backend}`
        )
        let contextFailure = noFailure
        // Registration precedes route acquisition. The page's context is the
        // sole owner of requests; close aborts all pending requests on failure.
        const routes = []
        const pendingRoutes = new Set()
        const unroute = run.resources.register(
          `routes:${cell.id}:${backend}`,
          async () => {
            for (const [url, handler] of routes)
              await page.unroute(url, handler)
            await within(
              () => Promise.all([...pendingRoutes]),
              run.timeout,
              `${cell.id}: settle owned HDR requests`
            )
            routes.length = 0
          }
        )
        try {
          for (const asset of evidence.runtimeAssets) {
            const bytes = await readFile(asset.path)
            assert.equal(
              digest(bytes),
              asset.sha256,
              'Real original HDR payload changed'
            )
            const handler = (route) => {
              const pending = route
                .fulfill({
                  status: 200,
                  contentType: 'application/octet-stream',
                  headers: {
                    'access-control-allow-origin': new URL(cell.baseURL).origin,
                  },
                  body: bytes,
                })
                .then(() => {
                  asset.fulfilled++
                })
                .catch(async (error) => {
                  evidence.assetErrors ??= []
                  evidence.assetErrors.push(errorText(error))
                  run.fail(error)
                  await route.abort().catch((error) => {
                    evidence.assetErrors.push(errorText(error))
                    run.fail(error)
                  })
                })
                .finally(() => pendingRoutes.delete(pending))
              pendingRoutes.add(pending)
              return pending
            }
            routes.push([asset.url, handler])
            await page.route(asset.url, handler)
          }
          await verifyStarterPage(run, browser, page, cell, cell, evidence)
          assert.deepEqual(
            evidence.assetErrors ?? [],
            [],
            'Original HDR delivery failed'
          )
          server.assertRunning()
        } catch (error) {
          contextFailure = error
          throw error
        } finally {
          await releaseOwned(
            [
              async () => {
                // Even an assertion/control failure must retire the real public
                // owner before its page/context and native resources disappear.
                if (evidence.retired) return
                await within(
                  () =>
                    page.evaluate(async () => {
                      const hook = window.packedGradientStarter
                      if (!hook) return
                      await hook.unmount()
                    }),
                  run.timeout,
                  `${cell.id}: final public starter retirement`
                )
              },
              unroute,
              close,
            ],
            contextFailure,
            `${cell.id}: unchanged original page cleanup failed`
          )
        }
      }
      result.serverFetch = await readGuard(guard)
      server.assertRunning()
      result.status = 'passed'
    } catch (error) {
      primary = error
      result.status = 'failed'
      result.error = errorText(error)
      throw error
    } finally {
      try {
        await releaseOwned(
          [server.stop],
          primary,
          `${cell.id}: original production server cleanup failed`
        )
      } finally {
        result.server = server.evidence()
        result.finishedAt = new Date().toISOString()
      }
    }
  }
}

const frameworkCanvasCells = new Set([
  'modern-react',
  'modern-react19-floor',
  'modern-vue',
])
const frameworkCanvasCases = [
  'owned-canvas-target',
  'borrowed-canvas-target',
  'borrowed-loan-revocation',
]

async function verifyFrameworkCanvas(
  run,
  browser,
  cell,
  result,
  expectedBackend
) {
  const { canvas } = cell
  const preference = expectedBackend === 'webgpu' ? 'auto' : 'webgl2'
  const evidence = {
    status: 'running',
    baseURL: canvas?.baseURL,
    preference,
    expectedBackend,
    cases: frameworkCanvasCases,
    network: { allowed: 0, blocked: [], errors: [] },
  }
  result.canvas = evidence
  let server, close, qualification
  let closingContext = false
  let primary = noFailure
  try {
    assert.ok(
      canvas?.launch && cell.artifacts?.canvas,
      `${cell.id}: missing compiled Canvas evidence; prepare a fresh canonical manifest`
    )
    assert.equal(canvas.port, cell.port)
    const origin = `http://127.0.0.1:${cell.port}`
    assert.equal(canvas.baseURL, `${origin}/?framework=${cell.kind}`)
    assert.equal(canvas.launch.cwd, resolve(cell.root, '.qualification/canvas'))
    assert.equal(
      canvas.launch.command.split('/').at(-1),
      'bwrap',
      `${cell.id}: Canvas must retain checkout-hidden launch`
    )
    evidence.preparedReport = cell.artifacts.canvas.report
    await assertFreePort(run, canvas.port)
    const guard = resolve(run.root, `${cell.id}-canvas-ssr-guard.json`)
    server = await run.startPrepared(cell, 'canvas', `${cell.id}-canvas`, {
      guardPath: guard,
    })
    // Only a refused connection is retried. Verify the first raw HTTP
    // response, including any server rejection, before opening a browser page.
    const response = await poll(
      run,
      `${cell.id}: Canvas first document`,
      async () => {
        server.assertRunning()
        try {
          return await fetch(canvas.baseURL, {
            redirect: 'manual',
            signal: AbortSignal.any([
              run.signal,
              AbortSignal.timeout(run.timeout),
            ]),
          })
        } catch (error) {
          run.signal.throwIfAborted()
          if (error?.cause?.code === 'ECONNREFUSED') return null
          throw error
        }
      },
      (response) => response !== null
    )
    const http = {
      url: response.url,
      status: response.status,
      contentType: response.headers.get('content-type'),
    }
    evidence.http = http
    const html = await response.text()
    http.bytes = Buffer.byteLength(html)
    assert.ok(
      http.bytes <= 2 * 1024 * 1024,
      'Canvas SSR document exceeds evidence budget'
    )
    http.sha256 = digest(html)
    http.path = await run.save(`${cell.id}-canvas-ssr.html`, html)
    assert.equal(http.url, canvas.baseURL)
    assert.equal(http.status, 200, `${cell.id}: Canvas SSR HTTP response`)
    assert.match(http.contentType ?? '', /text\/html/i)

    const ownedPage = await acquireStarterPage(
      run,
      browser,
      `${cell.id}:canvas`
    )
    const { page } = ownedPage
    close = ownedPage.close
    await within(
      () =>
        page.context().route('**/*', async (route) => {
          const url = route.request().url()
          const allowed = new URL(url).origin === origin
          if (allowed) evidence.network.allowed++
          else evidence.network.blocked.push(url)
          try {
            if (allowed) await route.continue()
            else await route.abort('blockedbyclient')
          } catch (error) {
            if (!closingContext && !run.signal.aborted)
              evidence.network.errors.push(errorText(error))
          }
        }),
      run.timeout,
      `${cell.id}: guard Canvas context loopback routes`,
      run.signal
    )
    const ssr = await within(
      () =>
        page.evaluate((html) => {
          const document = new DOMParser().parseFromString(html, 'text/html')
          const app = document.querySelector('#app')
          const fallback = app?.querySelector('.fallback[data-fallback]')
          return {
            serverSSR: app?.getAttribute('data-ssr'),
            canvasCount: document.querySelectorAll('canvas').length,
            fallback: fallback?.getAttribute('data-fallback'),
            fallbackText: fallback?.textContent,
            state: JSON.parse(
              document.querySelector('#fixture-state[type="application/json"]')
                ?.textContent ?? 'null'
            ),
          }
        }, html),
      run.timeout,
      `${cell.id}: inspect raw Canvas SSR`,
      run.signal
    )
    evidence.ssr = ssr
    assert.equal(ssr.serverSSR, 'true')
    assert.equal(ssr.canvasCount, 0, 'Raw Canvas SSR must be canvas-free')
    assert.equal(ssr.fallback, 'deferred')
    assert.equal(ssr.fallbackText, 'deferred')
    assert.equal(
      ssr.state?.kind,
      cell.kind,
      'SSR state must bind the selected framework'
    )
    assert.equal(ssr.state.model?.host, 'owned')
    assert.equal(ssr.state.model?.present, true)
    assert.equal(ssr.state.model?.backend, 'auto')

    evidence.qualification = await within(
      () => {
        qualification = qualifyCanvas(page, {
          baseURL: canvas.baseURL,
          framework: cell.kind,
          backend: preference,
          cases: frameworkCanvasCases,
          timeoutMs: Math.floor(run.timeout),
        })
        return qualification
      },
      run.timeout * frameworkCanvasCases.length,
      `${cell.id}: physical Canvas qualification`,
      run.signal
    )
    const observed = evidence.qualification
    assert.equal(observed.framework, cell.kind)
    assert.equal(observed.backend, preference)
    assert.equal(observed.status, 'passed', 'Canvas capability is not a pass')
    assert.deepEqual(
      observed.outcomes.map(({ case: name }) => name),
      frameworkCanvasCases
    )
    for (const outcome of observed.outcomes) {
      assert.equal(
        outcome.status,
        'passed',
        `${cell.id}: ${outcome.case} did not pass`
      )
      assert.equal(
        outcome.actualBackend,
        expectedBackend,
        `${cell.id}: ${outcome.case} did not select actual ${expectedBackend}`
      )
    }
    evidence.serverFetch = await readGuard(guard)
    server.assertRunning()
  } catch (error) {
    primary = error
    run.fail(error)
  } finally {
    closingContext = true
    try {
      await releaseOwned(
        [close, server?.stop].filter(Boolean),
        primary,
        `${cell.id}: Canvas cleanup failed`
      )
    } catch (error) {
      if (primary === noFailure) primary = error
    }
    if (server) evidence.server = server.evidence()
    if (qualification && !evidence.qualification) {
      // Cancellation closes the owned context; let the qualifier retain its
      // actual completed checks and page-close failures before publishing.
      try {
        evidence.qualification = await within(
          () => qualification.catch((error) => error?.partialEvidence),
          5000,
          `${cell.id}: drain Canvas partial evidence`
        )
      } catch (error) {
        evidence.qualificationDrainError = errorText(error)
        if (primary === noFailure) primary = error
      }
    }
  }
  if (primary === noFailure) {
    try {
      run.signal.throwIfAborted()
      assert.ok(
        evidence.network.allowed > 0,
        'Canvas used no guarded HTTP routes'
      )
      assert.deepEqual(
        evidence.network.blocked,
        [],
        'Canvas attempted off-origin traffic'
      )
      assert.deepEqual(
        evidence.network.errors,
        [],
        'Canvas loopback routing failed'
      )
    } catch (error) {
      primary = error
    }
  }
  if (primary !== noFailure) {
    evidence.status = 'failed'
    evidence.error = errorText(primary)
    throw primary
  }
  evidence.status = 'passed'
}

async function verifyFrameworkCells(
  run,
  browser,
  prepared,
  report,
  canvasOnly
) {
  assert.equal(
    prepared.frameworkConsumers?.length,
    frameworkConsumerCells.length,
    'Missing packed framework matrix; prepare M8.3 once with the canonical command'
  )
  for (const spec of frameworkConsumerCells) {
    const canvasSelected = frameworkCanvasCells.has(spec.id)
    if (canvasOnly && !canvasSelected) continue
    const cell = prepared.frameworkConsumers.find((item) => item.id === spec.id)
    assert.ok(cell, `Missing selected packed consumer ${spec.id}`)
    for (const [key, value] of Object.entries(spec))
      assert.equal(cell[key], value)
    const result = {
      id: cell.id,
      status: 'running',
      isolation: cell.evidence.isolation,
    }
    report.consumers.push(result)
    assert.equal(
      cell.runtimeContract?.fixture,
      spec.entry === 'webgpu'
        ? 'window.packedGradientFixture'
        : spec.kind === 'vue'
          ? 'window.__legacySource'
          : 'window.__legacy',
      `${cell.id}: missing selected runtime contract; regenerate the actual packed consumer`
    )
    assert.equal(cell.evidence.isolation.kind, 'bubblewrap-checkout-hidden')
    assert.ok(
      spec.entry === 'root' || (cell.starter?.launch && cell.starter?.port),
      `${cell.id}: missing actual M6.6 starter preview; preparation must build the real application`
    )
    assert.ok(
      spec.entry === 'root' ||
        cell.evidence.starter?.graph?.graph?.some((part) =>
          part.publicEntries.some(
            (entry) => entry.specifier === `@shadergradient/${cell.kind}/webgpu`
          )
        ),
      `${cell.id}: real starter must consume the public modern entry`
    )
    const targets = canvasOnly ? [] : [{ ...cell, role: 'consumer' }]
    if (!canvasOnly && spec.entry === 'webgpu')
      targets.push({ ...cell.starter, id: cell.id, role: 'starter' })
    for (const target of targets) {
      await assertFreePort(run, target.port)
      assert.equal(target.launch.cwd, cell.root)
      assert.equal(
        target.launch.command.split('/').at(-1),
        'bwrap',
        `${cell.id}: ${target.role} must retain checkout-hidden launch`
      )
      const server = await run.startPrepared(
        cell,
        target.role,
        `${cell.id}-${target.role}`
      )
      let primary = noFailure
      try {
        const document = await poll(
          run,
          `${cell.id} ${target.role} HTTP`,
          async () => {
            try {
              return await requestDocument(run, target.baseURL)
            } catch (error) {
              server.assertRunning()
              run.signal.throwIfAborted()
              return null
            }
          },
          (html) => typeof html === 'string'
        )
        if (target.role === 'starter') {
          result.starter = {
            status: 'running',
            baseURL: target.baseURL,
            backends: [],
            http: {
              url: target.baseURL,
              status: 200,
              path: await run.save(
                `${cell.id}-original-starter-http.html`,
                document
              ),
              sha256: digest(document),
              bytes: Buffer.byteLength(document),
            },
          }
        }
        if (target.role === 'consumer' && spec.entry === 'webgpu') {
          result.requests = []
          for (const label of ['request-A', 'request-B', 'request-C']) {
            const url = new URL(target.baseURL)
            url.searchParams.set('request', label)
            const html = await requestDocument(run, url)
            assert.ok(html.includes(`data-packed-request="${label}"`))
            assert.ok(
              !/<canvas[\s>]/i.test(html),
              'SSR must remain canvas-free'
            )
            assert.match(html, /data-canvas-fallback="deferred"/)
            assert.match(html, /data-source-fallback="absent"/)
            for (const other of ['request-A', 'request-B', 'request-C'])
              if (other !== label)
                assert.ok(!html.includes(other), 'SSR request state leaked')
            result.requests.push({ label, sha256: digest(html) })
          }
        }
        for (const backend of spec.entry === 'root'
          ? ['webgl2']
          : packedStarterBackends) {
          run.signal.throwIfAborted()
          const { page, close } = await acquireStarterPage(
            run,
            browser,
            `${cell.id}:${target.role}:${backend}`
          )
          let contextFailure = noFailure
          try {
            if (target.role === 'consumer') {
              const evidence = {
                preference: backend,
                // Document capability is separate from selected renderer,
                // lifecycle readiness and pixels established by qualification.
                capabilities: {
                  phase: 'first-document',
                  status: 'unavailable',
                },
                qualification: null,
              }
              result.backends ??= []
              result.backends.push(evidence)
              evidence.qualification = await qualifyPackedFrameworkPage(
                page,
                cell,
                {
                  backend,
                  timeout: run.timeout,
                  signal: run.signal,
                  onFirstDocument: ({
                    navigationURL,
                    navigationStatus,
                    capabilities,
                  }) => {
                    evidence.capabilities = {
                      phase: 'first-document',
                      status: 'present',
                      navigationURL,
                      navigationStatus,
                      ...capabilities,
                    }
                  },
                }
              )
            } else {
              const evidence = { preference: backend, status: 'running' }
              result.starter.backends.push(evidence)
              await verifyStarterPage(
                run,
                browser,
                page,
                cell,
                target,
                evidence
              )
            }
            server.assertRunning()
          } catch (error) {
            contextFailure = error
            throw error
          } finally {
            await releaseOwned(
              [close],
              contextFailure,
              `${cell.id}: ${target.role} context cleanup failed`
            )
          }
        }
        if (target.role === 'starter') result.starter.status = 'passed'
      } catch (error) {
        primary = error
        if (target.role === 'starter' && result.starter) {
          result.starter.status = 'failed'
          result.starter.error = errorText(error)
        }
        result.status = 'failed'
        result.error = errorText(error)
        if (error.evidence !== undefined)
          result.failureEvidence = error.evidence
        throw error
      } finally {
        try {
          await releaseOwned(
            [server.stop],
            primary,
            `${cell.id}: ${target.role} cleanup failed`
          )
        } finally {
          result.servers ??= []
          result.servers.push({
            role: target.role,
            ...server.evidence(),
          })
        }
      }
    }
    if (canvasSelected) {
      try {
        await verifyFrameworkCanvas(
          run,
          browser,
          cell,
          result,
          canvasOnly ?? 'webgl2'
        )
      } catch (error) {
        result.status = 'failed'
        result.error = errorText(error)
        throw error
      }
    }
    result.status = 'passed'
  }
}

// Both entrypoints optionally await onCleanup(ledger) once after real finalizers
// and evidence writes. Cleanup status is independent of qualification success;
// retainedArtifacts carries owned evidence paths without altering thrown reasons.
export async function verifyPreparedNativeConsumers(prepared, options = {}) {
  return verifyPreparedConsumers(prepared, options, false)
}

// Internal Canvas-only runs consume the same validated production manifest.
// A WebGPU selection uses auto negotiation but requires actual WebGPU output.
export async function verifyPreparedFrameworkConsumers(prepared, options = {}) {
  return verifyPreparedConsumers(prepared, options, true)
}

async function verifyPreparedConsumers(prepared, options, frameworks) {
  const resources = new OwnedResources()
  const abort = new AbortController()
  let failed = false
  let failure
  let report
  const fail = (error) => {
    if (failed) return
    failed = true
    failure = error
  }
  // Re-drain the same journal, not a second cleanup implementation: abort may
  // have started release before a pending acquisition registered its result.
  const cleanup = () => resources.close()
  const cancel = (reason) => {
    fail(reason)
    abort.abort(reason)
    void cleanup()
  }
  const onAbort = () => cancel(options.signal.reason)
  const interrupt = (signal) => {
    const error = new Error(
      `Packed runtime verification interrupted by ${signal}`
    )
    error.code = signal
    cancel(error)
  }
  const onINT = () => interrupt('SIGINT')
  const onTERM = () => interrupt('SIGTERM')
  const lifecycle = {
    resources,
    abort,
    cleanup,
    interrupt,
    fail,
    retainedArtifacts: [],
    report: null,
    reportPath: null,
    reportWritten: false,
    publishReport: null,
    async invalidateReport(reason, ledger) {
      if (!lifecycle.reportWritten) return
      lifecycle.reportWritten = false
      const originalPath = lifecycle.reportPath
      const diagnosticPath = `${originalPath}.UNFINALIZED-${randomUUID()}.json`
      const artifacts = lifecycle.retainedArtifacts.filter(
        (artifact) =>
          artifact.kind === 'runtime-report' && artifact.path === originalPath
      )
      for (const artifact of artifacts) {
        artifact.kind = 'runtime-report-unfinalized'
        artifact.status = 'invalidating'
      }
      const finalization = {
        status: 'invalidating',
        originalPath,
        error: errorText(reason),
      }
      lifecycle.report.reportFinalization = finalization
      if (ledger) ledger.reportFinalization = finalization
      try {
        // This exact published file belongs to this operation. Preserve its
        // previous bytes as a diagnostic, never as a stale passed final receipt.
        await rename(originalPath, diagnosticPath)
        lifecycle.reportPath = diagnosticPath
        finalization.status = 'unfinalized'
        finalization.path = diagnosticPath
        for (const artifact of artifacts) {
          artifact.path = diagnosticPath
          artifact.status = 'unfinalized'
        }
      } catch (error) {
        fail(error)
        finalization.status = 'unverified'
        finalization.invalidationError = errorText(error)
        for (const artifact of artifacts) {
          artifact.kind = 'runtime-report-invalidation-failed'
          artifact.status = 'unverified'
        }
        resources.register(
          `runtime-report-invalidation:${originalPath}`,
          async () => {
            throw error
          }
        )
        if (ledger) {
          ledger.status = 'unverified'
          ledger.cleanupErrors.push(errorText(error))
          ledger.resources = resources.snapshot()
        }
      }
    },
    get failed() {
      return failed
    },
    get failure() {
      return failure
    },
  }
  // A callback rejection happens after the first evidence write. Persist that
  // additional cleanup failure only into this operation's already-owned report.
  const persistCleanupFailure = async (ledger) => {
    if (!lifecycle.report) return
    lifecycle.report.status = 'failed'
    lifecycle.report.error = errorText(failure)
    lifecycle.report.cleanupErrors = [
      ...new Set([
        ...(lifecycle.report.cleanupErrors ?? []),
        ...ledger.cleanupErrors,
      ]),
    ]
    if (!lifecycle.reportWritten) return
    try {
      await lifecycle.publishReport()
    } catch (error) {
      fail(error)
      ledger.status = 'failed'
      ledger.cleanupErrors.push(errorText(error))
      lifecycle.report.reportWriteError = errorText(error)
      await lifecycle.invalidateReport(error, ledger)
    }
  }
  try {
    process.once('SIGINT', onINT)
    process.once('SIGTERM', onTERM)
    options.signal?.addEventListener('abort', onAbort, { once: true })
    if (options.signal?.aborted) onAbort()
    abort.signal.throwIfAborted()
    report = await verifyPreparedNativeConsumersOwned(
      prepared,
      options,
      lifecycle,
      frameworks
    )
  } catch (error) {
    fail(error)
  } finally {
    const errors = await cleanup()
    options.signal?.removeEventListener('abort', onAbort)
    process.removeListener('SIGINT', onINT)
    process.removeListener('SIGTERM', onTERM)
    for (const error of errors) fail(error)
    const released = resources.snapshot()
    const cleanupErrors = errors.map(errorText)
    if (Object.hasOwn(lifecycle.report ?? {}, 'reportWriteError'))
      cleanupErrors.push(lifecycle.report.reportWriteError)
    const ledger = {
      schemaVersion: 1,
      status:
        cleanupErrors.length ||
        released.some((entry) => entry.status === 'failed')
          ? 'failed'
          : released.every((entry) => entry.status === 'released')
            ? 'released'
            : 'unverified',
      resources: released,
      cleanupErrors,
      retainedArtifacts: lifecycle.retainedArtifacts,
    }
    if (ledger.status !== 'released') {
      fail(new Error(`Packed runtime cleanup is ${ledger.status}`))
      await persistCleanupFailure(ledger)
    }
    if (failed && lifecycle.report?.status !== 'failed')
      await persistCleanupFailure(ledger)
    try {
      await options.onCleanup?.(ledger)
    } catch (error) {
      fail(error)
      ledger.status = 'failed'
      ledger.cleanupErrors.push(errorText(error))
      await persistCleanupFailure(ledger)
    }
    // A caller can cancel while its completion callback is writing evidence.
    // No owned resource is reacquired, and the first rejection remains intact.
    if (options.signal?.aborted) {
      fail(options.signal.reason)
      if (lifecycle.report?.status !== 'failed')
        await persistCleanupFailure(ledger)
    }
  }
  if (failed) throw failure
  return report
}

async function verifyPreparedNativeConsumersOwned(
  prepared,
  options,
  lifecycle,
  frameworks
) {
  const { resources, abort, cleanup, interrupt } = lifecycle
  abort.signal.throwIfAborted()
  const { canvasOnly } = options
  assert.ok(
    canvasOnly === undefined ||
      (frameworks && (canvasOnly === 'webgl2' || canvasOnly === 'webgpu')),
    "canvasOnly requires framework verification and must be 'webgl2' or 'webgpu'"
  )
  const launchOptions =
    options.launchOptions ?? (canvasOnly ? chromiumLaunchOptions : {})
  assert.equal(prepared?.schemaVersion, 2)
  assert.ok(
    isAbsolute(prepared.manifestPath ?? ''),
    'Pass the actual disk-backed prepared manifest, not an invented consumer object'
  )
  const verified = await loadPreparedNativeConsumers(prepared.manifestPath, {
    signal: abort.signal,
  })
  abort.signal.throwIfAborted()
  assert.equal(
    prepared.candidate.fingerprint,
    verified.candidate.fingerprint,
    'Prepared candidate identity changed'
  )
  for (const key of [
    'artifactRoot',
    'packages',
    'consumers',
    'frameworkConsumers',
    'originalStarters',
  ])
    assert.deepEqual(
      prepared[key],
      verified[key],
      `Prepared ${key} must match the validated actual manifest`
    )
  prepared = verified
  const verificationInputs = await fingerprintPackedConsumerVerification(
    prepared,
    { signal: abort.signal }
  )
  assert.equal(
    prepared.packages.three?.name,
    '@shadergradient/three',
    'Modern native qualification requires the freshly packed public Three kernel'
  )
  assert.equal(prepared.consumers.length, cells.length)
  for (const [id, kind, version, port] of cells) {
    const consumer = prepared.consumers.find((item) => item.id === id)
    assert.ok(consumer, `Missing actual independent consumer ${id}`)
    assert.equal(consumer.kind, kind)
    assert.equal(consumer.svelteVersion, version)
    assert.equal(consumer.port, port)
    assert.equal(consumer.mode, 'production')
    const url = new URL(consumer.baseURL)
    assert.equal(url.origin, `http://127.0.0.1:${port}`)
    assert.equal(consumer.launch.cwd, consumer.root)
    assert.ok(
      isAbsolute(consumer.root) && inside(prepared.artifactRoot, consumer.root)
    )
    assert.equal(
      consumer.evidence.isolation.kind,
      'bubblewrap-checkout-hidden',
      'Unavailable checkout isolation must be explicit failure, never reported as independent runtime success'
    )
  }
  const id = `${Date.now()}-${randomUUID()}`
  const root = resolve(prepared.artifactRoot, 'runtime-runs', id)
  const reportPath = options.reportPath
    ? resolve(options.reportPath)
    : resolve(root, 'report.json')
  assert.ok(
    inside(prepared.artifactRoot, reportPath),
    'Runtime evidence must remain inside the owned artifact namespace'
  )
  assert.equal(
    dirname(reportPath),
    root,
    'Runtime report and relative original PNG references must share their owned root'
  )
  const timeout = options.timeoutMs ?? 30_000
  // Four native current/lower cells and their originals fit the 30-minute phase.
  // The separate 11-cell framework matrix plus two originals needs its own
  // bounded reservation; sharing the native cap interrupted a progressing matrix.
  // Per-boundary limits, membership and the root five-hour guard stay unchanged.
  const totalTimeoutLimit = (frameworks ? 90 : 30) * 60_000
  const totalTimeout = options.totalTimeoutMs ?? totalTimeoutLimit
  assert.ok(Number.isFinite(timeout) && timeout >= 1000 && timeout <= 120_000)
  assert.ok(
    Number.isFinite(totalTimeout) &&
      totalTimeout >= timeout &&
      totalTimeout <= totalTimeoutLimit
  )
  const starterSlots = starterControlSlots(prepared, frameworks, canvasOnly)
  const report = {
    schemaVersion: 1,
    kind: canvasOnly
      ? 'actual-packed-framework-canvas-runtime'
      : frameworks
        ? 'actual-packed-framework-production-runtime'
        : 'actual-packed-native-production-runtime',
    ...(canvasOnly ? { canvasOnly } : {}),
    id,
    status: 'running',
    startedAt: new Date().toISOString(),
    manifestPath: prepared.manifestPath,
    candidateFingerprint: prepared.candidate.fingerprint,
    verificationInputs,
    packages: Object.fromEntries(
      Object.entries(prepared.packages).map(([key, pkg]) => [
        key,
        {
          name: pkg.name,
          version: pkg.version,
          sha256: pkg.sha256,
          tarball: pkg.tarball,
        },
      ])
    ),
    controller: {
      node: process.version,
      platform: process.platform,
      architecture: process.arch,
    },
    workerLimit: 1,
    consumers: [],
    resources: {
      owner: frameworks
        ? 'verifyPreparedFrameworkConsumers'
        : 'verifyPreparedNativeConsumers',
      root,
      budgetBytes: 128 * 1024 * 1024,
      deadline: {
        perBoundaryTimeoutMs: timeout,
        totalTimeoutMs: totalTimeout,
        maximumTotalTimeoutMs: totalTimeoutLimit,
      },
      originalStarterArchive: {
        schemaVersion: 1,
        directory: 'starter-controls-originals',
        budgetBytes: starterArchiveBudgetBytes,
        maxReports: starterSlots.size,
        maxCapturesPerReport: starterCaptureLimit,
        maxReferences: starterSlots.size * starterCaptureLimit,
        maxLogicalJSONBytesPerReport: starterLogicalReportLimit,
        reports: 0,
        retainedReports: 0,
        references: 0,
        retainedReferences: 0,
        uniqueFiles: 0,
        bytes: 0,
        logicalJSONBytes: 0,
        logicalPNGBytes: 0,
        logicalBase64Bytes: 0,
        files: [],
      },
      cleanup: [],
      unavailable: {
        universalSDKPrivateAllocationCounts:
          'Not publicly observable; actual held context loss, owned processes, browser contexts, fixture leases and wrapper/subscriber counters are reported instead.',
      },
    },
  }
  lifecycle.report = report
  lifecycle.reportPath = reportPath
  let savedBytes = 0
  let retainedStarterBytes = 0
  let pendingStructuredBytes = 0
  let pendingOriginalBytes = 0
  const originalArchive = report.resources.originalStarterArchive
  const retainedOriginals = new Map()
  const structuredFiles = new Map()
  const writeFailures = []
  report.resources.evidenceWriteFailures = writeFailures
  async function removeFailedOwnedWrite(path, pool, primary) {
    lifecycle.fail(primary)
    let cleanupError = noFailure
    try {
      await rm(path)
    } catch (error) {
      if (error?.code !== 'ENOENT') cleanupError = error
    }
    let persistedBytes = null
    let regular = null
    try {
      const stats = await lstat(path)
      persistedBytes = stats.size
      regular = stats.isFile()
      if (cleanupError === noFailure)
        cleanupError = new Error(
          `Failed owned evidence write still exists: ${path}`
        )
      // Incomplete bytes are ordinary failure diagnostics, never verified PNG
      // archive entries. The failure receipt below declares their exact source.
      savedBytes += persistedBytes
      report.resources.incompleteEvidenceBytes =
        (report.resources.incompleteEvidenceBytes ?? 0) + persistedBytes
    } catch (error) {
      if (error?.code === 'ENOENT') persistedBytes = 0
      else {
        report.resources.evidenceAccountingUnverified = true
        if (cleanupError === noFailure) cleanupError = error
      }
    }
    const receipt = {
      path,
      pool,
      error: errorText(primary),
      cleanup: cleanupError === noFailure ? 'removed' : 'failed',
      persistedBytes,
      regular,
    }
    if (cleanupError !== noFailure) {
      receipt.cleanupError = errorText(cleanupError)
      // Keep a failed cleanup in the owned ledger even when the primary write
      // rejection remains the operation's first failure.
      resources.register(`failed-evidence-removal:${path}`, async () => {
        throw cleanupError
      })
    }
    writeFailures.push(receipt)
  }
  async function writeExclusiveEvidence(path, bytes, pool) {
    let handle
    let primary = noFailure
    try {
      // The acquired exclusive handle, not a rejected writeFile call, proves
      // ownership. EEXIST never authorizes removing someone else's pathname.
      handle = await open(path, 'wx')
      await handle.writeFile(bytes)
    } catch (error) {
      primary = error
    } finally {
      if (handle) {
        try {
          await handle.close()
        } catch (error) {
          if (primary === noFailure) primary = error
          else
            writeFailures.push({
              path,
              pool,
              error: errorText(error),
              cleanup: 'filehandle-close-failed',
            })
          resources.register(`failed-evidence-handle-close:${path}`, () =>
            handle.close()
          )
        }
      }
    }
    if (primary !== noFailure) {
      lifecycle.fail(primary)
      if (handle) await removeFailedOwnedWrite(path, pool, primary)
      else
        writeFailures.push({
          path,
          pool,
          error: errorText(primary),
          cleanup: 'not-owned',
        })
      throw primary
    }
  }
  const run = {
    id,
    root,
    resources,
    timeout,
    signal: abort.signal,
    fail: lifecycle.fail,
    claimStarterControlSlot(owner) {
      claimStarterControlSlot(starterSlots, owner)
    },
    async retainStarterControls(controls, owner) {
      assert.ok(!Object.hasOwn(controls, 'evidenceRetention'))
      const originalJSON = JSON.stringify(controls)
      const originalJSONBytes = Buffer.byteLength(originalJSON)
      const originalJSONSha256 = digest(originalJSON)
      const originalControls = controls
      controls = {
        ...controls,
        originals: controls.originals.map((original) => ({ ...original })),
      }
      assert.ok(
        originalJSONBytes <= originalArchive.maxLogicalJSONBytesPerReport,
        'Original starter control report exceeds its unchanged 64 MiB logical bound'
      )
      assert.ok(
        controls.originals.length <= originalArchive.maxCapturesPerReport
      )
      assert.ok(
        originalArchive.references + controls.originals.length <=
          originalArchive.maxReferences
      )
      originalArchive.reports++
      originalArchive.references += controls.originals.length
      originalArchive.logicalJSONBytes += originalJSONBytes
      const payloads = new Map()
      const encodedByReference = new WeakMap()
      let logicalPNGBytes = 0
      let logicalBase64Bytes = 0
      for (const original of controls.originals) {
        assert.equal(original.mime, 'image/png')
        assert.equal(typeof original.base64, 'string')
        const encoded = original.base64
        const bytes = Buffer.from(encoded, 'base64')
        assert.equal(
          bytes.toString('base64'),
          encoded,
          'Original PNG base64 must round-trip byte-for-byte without another encoder'
        )
        const sha256 = digest(bytes)
        const reference = {
          path: `${originalArchive.directory}/${sha256}.png`,
          sha256,
          bytes: bytes.length,
        }
        logicalPNGBytes += bytes.length
        logicalBase64Bytes += Buffer.byteLength(encoded)
        encodedByReference.set(reference, encoded)
        if (!payloads.has(sha256)) payloads.set(sha256, { reference, bytes })
        // Keep every original scalar/crop/frame/identity field and its key order.
        // Only the large payload changes representation after qualification.
        original.base64 = reference
      }
      assert.ok(
        logicalPNGBytes <=
          (originalArchive.maxLogicalJSONBytesPerReport * 3) / 4
      )
      originalArchive.logicalPNGBytes += logicalPNGBytes
      originalArchive.logicalBase64Bytes += logicalBase64Bytes
      const metadataName = `starter-controls-${String(
        originalArchive.reports
      ).padStart(2, '0')}-${originalJSONSha256}.json`
      const reconstruction =
        'Paths are relative to the owned runtime artifact root. Clone compact controls, delete evidenceRetention, replace each originals[i].base64 reference in place with Buffer.from(original PNG bytes).toString("base64"), then JSON.stringify with no spacing. Key order and canonical padded base64 reproduce the exact original JSON SHA-256 and UTF-8 byte count; PNGs are never decoded as pixels, resampled, masked or re-encoded.'
      const metadata = `${JSON.stringify({
        schemaVersion: 1,
        kind: 'lossless-original-starter-controls-index',
        owner,
        originalJSON: {
          sha256: originalJSONSha256,
          bytes: originalJSONBytes,
        },
        captureCount: controls.originals.length,
        logicalPNGBytes,
        logicalBase64Bytes,
        originals: controls.originals.map((original) => ({
          case: original.case,
          label: original.label,
          base64: original.base64,
        })),
        reconstruction,
      })}\n`
      const retention = {
        schemaVersion: 1,
        status: 'retaining',
        representation: 'content-addressed-original-png',
        originalJSON: { sha256: originalJSONSha256, bytes: originalJSONBytes },
        captureCount: controls.originals.length,
        logicalPNGBytes,
        logicalBase64Bytes,
        metadata: {
          path: metadataName,
          sha256: digest(metadata),
          bytes: Buffer.byteLength(metadata),
        },
        reconstruction,
      }
      controls.evidenceRetention = retention
      const reconstructedJSON = JSON.stringify(controls, (key, value) => {
        if (value === retention) return undefined
        if (
          value !== null &&
          typeof value === 'object' &&
          encodedByReference.has(value)
        )
          return encodedByReference.get(value)
        return value
      })
      assert.equal(Buffer.byteLength(reconstructedJSON), originalJSONBytes)
      assert.equal(digest(reconstructedJSON), originalJSONSha256)
      const compactBytes = Buffer.byteLength(JSON.stringify(controls))
      retainedStarterBytes += compactBytes
      try {
        assert.ok(
          savedBytes + pendingStructuredBytes + retainedStarterBytes <=
            report.resources.budgetBytes,
          'Compact original starter proof exceeds the structured evidence budget'
        )
        for (const [sha256, { reference, bytes }] of payloads) {
          const existing = retainedOriginals.get(sha256)
          if (existing) assert.deepEqual(reference, existing)
          else {
            await run.save(reference.path, bytes, { originalPNG: true })
            retainedOriginals.set(sha256, reference)
            originalArchive.files.push(reference)
          }
          // Join actual stored original bytes, never image labels or re-renders.
          const stored = await readFile(resolve(root, reference.path))
          assert.equal(stored.length, reference.bytes)
          assert.equal(digest(stored), reference.sha256)
        }
        const metadataPath = await run.save(metadataName, metadata)
        const storedMetadata = await readFile(metadataPath)
        assert.equal(storedMetadata.length, retention.metadata.bytes)
        assert.equal(digest(storedMetadata), retention.metadata.sha256)
        retention.status = 'retained'
        // Commit only after every PNG and metadata write/readback has verified.
        // Until then the caller retains every original payload and failed check.
        for (const [index, original] of originalControls.originals.entries())
          original.base64 = controls.originals[index].base64
        originalControls.evidenceRetention = retention
        retainedStarterBytes +=
          Buffer.byteLength(JSON.stringify(controls)) - compactBytes
        originalArchive.retainedReports++
        originalArchive.retainedReferences += controls.originals.length
      } catch (error) {
        retainedStarterBytes += originalJSONBytes - compactBytes
        originalArchive.failedReports ??= []
        originalArchive.failedReports.push({
          owner,
          error: errorText(error),
          originalJSON: {
            sha256: originalJSONSha256,
            bytes: originalJSONBytes,
          },
          captureCount: originalControls.originals.length,
          inlineOriginalPayloads: originalControls.originals.every(
            (original) => typeof original.base64 === 'string'
          ),
        })
        throw error
      }
    },
    async save(name, bytes, { originalPNG = false } = {}) {
      const path = resolve(root, name)
      assert.ok(
        inside(root, path),
        'Evidence path escaped owned runtime directory'
      )
      const size = Buffer.byteLength(bytes)
      if (originalPNG) {
        assert.equal(dirname(path), resolve(root, originalArchive.directory))
        assert.equal(name, `${originalArchive.directory}/${digest(bytes)}.png`)
        assert.ok(originalArchive.uniqueFiles < originalArchive.maxReferences)
        assert.ok(
          originalArchive.bytes + pendingOriginalBytes + size <=
            originalArchive.budgetBytes,
          'Lossless original PNG archive exceeds its matrix-derived storage bound'
        )
        pendingOriginalBytes += size
        try {
          await mkdir(dirname(path), { recursive: true })
          await writeExclusiveEvidence(path, bytes, 'originalPNG')
          originalArchive.bytes += size
          originalArchive.uniqueFiles++
        } finally {
          pendingOriginalBytes -= size
        }
      } else {
        assert.ok(
          savedBytes + pendingStructuredBytes + retainedStarterBytes + size <=
            report.resources.budgetBytes,
          'Owned structured runtime evidence budget exceeded'
        )
        pendingStructuredBytes += size
        try {
          const staging = `${path}.pending-${randomUUID()}`
          await writeExclusiveEvidence(staging, bytes, 'structured')
          try {
            await rename(staging, path)
          } catch (error) {
            await removeFailedOwnedWrite(staging, 'structured', error)
            throw error
          }
          savedBytes += size - (structuredFiles.get(path) ?? 0)
          structuredFiles.set(path, size)
        } finally {
          pendingStructuredBytes -= size
        }
      }
      return path
    },
    async startPrepared(cell, role, name, { guardPath, compiledSSR } = {}) {
      // Start only after each exact output has an exclusively owned inode.
      // The preload, compiled runner, other cells and all logs stay read-only.
      const outputs = guardPath === undefined ? [] : [guardPath]
      if (compiledSSR) outputs.push(compiledSSR.output)
      for (const path of outputs) {
        run.signal.throwIfAborted()
        assert.equal(dirname(path), root, 'SSR output escaped its owned run')
        await writeExclusiveEvidence(path, '', 'structured')
      }
      const launch = await preparedRuntimeLaunch(prepared, cell, role, {
        name,
        evidenceRoot: root,
        guardPath,
        compiledSSR,
      })
      const env = guardPath
        ? {
            SHADERGRADIENT_SSR_GUARD: guardPath,
            NODE_OPTIONS: `--import=${
              pathToFileURL(resolve(root, 'ssr-guard.mjs')).href
            }`,
          }
        : undefined
      return startProcess(run, name, launch, env)
    },
  }
  let browser
  const deadline = setTimeout(() => interrupt('runtime-deadline'), totalTimeout)
  try {
    run.signal.throwIfAborted()
    await mkdir(root, { recursive: true })
    lifecycle.retainedArtifacts.push({ kind: 'artifact-root', path: root })
    run.signal.throwIfAborted()
    await mkdir(dirname(reportPath), { recursive: true })
    run.signal.throwIfAborted()
    const guardPath = resolve(root, 'ssr-guard.mjs')
    let guardWrite
    resources.register('temporary:ssr-guard.mjs', async () => {
      await guardWrite?.catch(() => {})
      await rm(guardPath, { force: true })
    })
    guardWrite = run.save('ssr-guard.mjs', ssrGuard)
    await guardWrite
    run.signal.throwIfAborted()
    const require = createRequire(import.meta.url)
    const playwrightPath = require.resolve('@playwright/test')
    const playwrightPackage = require.resolve('@playwright/test/package.json')
    const { chromium } = require('@playwright/test')
    const { PNG } = require('pngjs')
    run.PNG = PNG
    report.controller.playwright = {
      entry: playwrightPath,
      version: JSON.parse(await readFile(playwrightPackage, 'utf8')).version,
    }
    report.controller.pngjs = {
      version: JSON.parse(
        await readFile(require.resolve('pngjs/package.json'), 'utf8')
      ).version,
    }
    report.controller.verifier = {
      path: fileURLToPath(import.meta.url),
      sha256: digest(await readFile(fileURLToPath(import.meta.url))),
    }
    run.signal.throwIfAborted()
    let launchingBrowser
    const closeBrowser = resources.register('browser:chromium', async () => {
      const acquired = await launchingBrowser?.catch(() => null)
      if (!acquired) return
      const process = acquired.process()
      report.controller.browserCleanup = { pid: process.pid, forced: false }
      try {
        await within(
          () => acquired.close(),
          5000,
          'close sole Chromium BrowserServer'
        )
      } catch (error) {
        report.controller.browserCleanup.forced = true
        report.controller.browserCleanup.gracefulError = errorText(error)
        try {
          await within(
            () => acquired.kill(),
            5000,
            'kill sole owned Chromium BrowserServer'
          )
        } catch (killError) {
          if (process.exitCode === null && process.signalCode === null)
            process.kill('SIGKILL')
          try {
            await within(
              () =>
                new Promise((accept) => {
                  if (process.exitCode !== null || process.signalCode !== null)
                    accept()
                  else process.once('exit', accept)
                }),
              3000,
              'reap exact owned Chromium process'
            )
          } finally {
            process.stdout?.destroy()
            process.stderr?.destroy()
            process.unref()
          }
          throw new AggregateError(
            [error, killError],
            'Chromium graceful and public forced cleanup failed',
            { cause: error }
          )
        }
      }
      report.controller.browserCleanup.exitCode = process.exitCode
      report.controller.browserCleanup.signalCode = process.signalCode
    })
    run.signal.throwIfAborted()
    launchingBrowser = chromium.launchServer({
      ...launchOptions,
      headless: true,
      timeout,
    })
    const browserServer = await within(
      () => launchingBrowser,
      timeout,
      'launch sole Chromium BrowserServer',
      run.signal
    )
    run.signal.throwIfAborted()
    let connectingBrowser
    const closeConnection = resources.register(
      'browser:chromium-connection',
      async () => {
        await within(
          async () => {
            const connected = await connectingBrowser?.catch(() => null)
            await connected?.close()
          },
          5000,
          'close sole owned Chromium connection'
        )
      }
    )
    run.signal.throwIfAborted()
    connectingBrowser = chromium.connect(browserServer.wsEndpoint(), {
      timeout,
    })
    browser = await within(
      () => connectingBrowser,
      timeout,
      'connect to sole Chromium BrowserServer',
      run.signal
    )
    run.signal.throwIfAborted()
    report.controller.browser = {
      name: 'chromium',
      version: browser.version(),
      transport: 'one-owned-BrowserServer',
      pid: browserServer.process().pid,
      executable: launchOptions.executablePath ?? chromium.executablePath(),
      launchOptions,
      scope: 'desktop packed smoke, not F28 multi-engine acceptance',
    }
    if (frameworks)
      await verifyFrameworkCells(run, browser, prepared, report, canvasOnly)
    for (const [consumerId] of frameworks ? [] : cells) {
      run.signal.throwIfAborted()
      const consumer = prepared.consumers.find((item) => item.id === consumerId)
      const result = {
        id: consumer.id,
        kind: consumer.kind,
        svelteVersion: consumer.svelteVersion,
        status: 'running',
        baseURL: consumer.baseURL,
        root: consumer.root,
        isolation: consumer.evidence.isolation,
        toolchain: consumer.evidence.toolchain,
        artifacts: consumer.artifacts,
        startedAt: new Date().toISOString(),
      }
      report.consumers.push(result)
      await assertFreePort(run, consumer.port)
      run.signal.throwIfAborted()
      const guard = resolve(root, `${consumer.id}-server-ssr-guard.json`)
      const server = await run.startPrepared(
        consumer,
        'consumer',
        `${consumer.id}-production`,
        { guardPath: guard }
      )
      let primary = noFailure
      try {
        await poll(
          run,
          `${consumer.id}: actual production HTTP readiness`,
          async () => {
            server.assertRunning()
            try {
              const response = await fetch(consumer.baseURL, {
                signal: AbortSignal.any([run.signal, AbortSignal.timeout(800)]),
              })
              await response.arrayBuffer()
              assert.equal(
                response.status,
                200,
                `${consumer.id}: actual production readiness HTTP failure must not be retried`
              )
              return response.status
            } catch (error) {
              run.signal.throwIfAborted()
              if (
                error.cause?.code === 'ECONNREFUSED' ||
                error.name === 'TimeoutError'
              )
                return null
              throw error
            }
          },
          (status) => status === 200
        )
        result.ssr = await verifySSR(run, consumer, guard, browser)
        const coreRoot = await realpath(consumer.artifacts.installed.core.root)
        const coreManifest = JSON.parse(
          await readFile(resolve(coreRoot, 'package.json'), 'utf8')
        )
        assert.equal(coreManifest.name, prepared.packages.core.name)
        const publicImport = coreManifest.exports?.['.']?.import
        assert.ok(
          typeof publicImport === 'string' && publicImport.startsWith('./'),
          'Use the installed pure-core public ESM import condition, not a CJS/private entry'
        )
        const corePath = await realpath(resolve(coreRoot, publicImport))
        assert.ok(
          inside(coreRoot, corePath),
          'Controller reads public core data from this installed candidate, not the checkout'
        )
        const core = await import(pathToFileURL(corePath).href)
        await verifyBrowser(run, browser, consumer, core, result)
        result.ssr.finalServerFetchEvidence = await readGuard(guard)
        server.assertRunning()
        result.status = 'passed'
      } catch (error) {
        primary = error
        run.fail(error)
        result.status = 'failed'
        result.error = errorText(error)
        throw error
      } finally {
        try {
          await releaseOwned(
            [server.stop],
            primary,
            `${consumer.id}: production server cleanup failed`
          )
        } finally {
          result.server = server.evidence()
          result.finishedAt = new Date().toISOString()
        }
      }
      await verifyNativeStarter(run, browser, consumer, result)
    }
    if (!canvasOnly)
      await verifyOriginalStarters(run, browser, prepared, report, frameworks)
    assert.equal(
      browser.contexts().length,
      0,
      'All per-consumer browser contexts must close before releasing the sole worker'
    )
    await closeConnection()
    await closeBrowser()
    assert.deepEqual(
      await fingerprintPackedConsumerVerification(prepared, {
        signal: run.signal,
      }),
      verificationInputs,
      'Packed verification inputs changed during browser execution'
    )
    assert.equal(starterSlots.size, 0, 'Scheduled original controls are missing')
    assert.equal(originalArchive.reports, originalArchive.maxReports)
    assert.equal(originalArchive.retainedReports, originalArchive.reports)
    assert.equal(originalArchive.retainedReferences, originalArchive.references)
    assert.equal(originalArchive.uniqueFiles, originalArchive.files.length)
    assert.equal(
      originalArchive.bytes,
      originalArchive.files.reduce((bytes, file) => bytes + file.bytes, 0)
    )
    assert.equal(pendingStructuredBytes, 0)
    assert.equal(pendingOriginalBytes, 0)
    run.signal.throwIfAborted()
    report.status = 'passed'
  } catch (error) {
    lifecycle.fail(error)
    report.status = 'failed'
    report.error = errorText(error)
  } finally {
    clearTimeout(deadline)
    const errors = await cleanup()
    report.resources.cleanup = resources.snapshot()
    report.resources.evidenceBytesWritten = savedBytes
    report.resources.embeddedStarterEvidenceBytes = retainedStarterBytes
    report.finishedAt = new Date().toISOString()
    report.reportPath = reportPath
    if (errors.length) {
      lifecycle.fail(
        new AggregateError(errors, 'Packed runtime cleanup failed')
      )
      report.status = 'failed'
      report.cleanupErrors = errors.map(errorText)
    }
    if (lifecycle.failed) {
      report.status = 'failed'
      report.error = errorText(lifecycle.failure)
    }
    const serializeReport = () => {
      for (;;) {
        const serialized = `${JSON.stringify(report, null, 2)}\n`
        const bytes = Buffer.byteLength(serialized)
        const structuredBytes = savedBytes + bytes
        const totalBytes = structuredBytes + originalArchive.bytes
        if (
          report.resources.reportBytes === bytes &&
          report.resources.structuredEvidenceBytesWritten === structuredBytes &&
          report.resources.totalEvidenceBytesWritten === totalBytes
        ) {
          assert.ok(
            structuredBytes <= report.resources.budgetBytes,
            'Final structured report and sidecars exceed the runtime evidence budget'
          )
          return serialized
        }
        // Include this receipt's own UTF-8 bytes, not only its embedded subset.
        report.resources.reportBytes = bytes
        report.resources.structuredEvidenceBytesWritten = structuredBytes
        report.resources.totalEvidenceBytesWritten = totalBytes
      }
    }
    lifecycle.publishReport = async ({ initial = false } = {}) => {
      const serialized = serializeReport()
      if (initial) {
        await writeExclusiveEvidence(reportPath, serialized, 'structured')
        return
      }
      // A failed rewrite must leave the previous published bytes available for
      // explicit invalidation, rather than truncating them in place.
      const staging = `${reportPath}.pending-${randomUUID()}`
      await writeExclusiveEvidence(staging, serialized, 'structured')
      try {
        await rename(staging, reportPath)
      } catch (error) {
        await removeFailedOwnedWrite(staging, 'structured', error)
        throw error
      }
    }
    try {
      await lifecycle.publishReport({ initial: true })
      lifecycle.reportWritten = true
      lifecycle.retainedArtifacts.push({
        kind: 'runtime-report',
        path: reportPath,
      })
      // Cancellation can arrive during the final filesystem write. Never
      // publish passed evidence for that call, or replace its original reason.
      if (lifecycle.failed && report.status === 'passed') {
        report.status = 'failed'
        report.error = errorText(lifecycle.failure)
        await lifecycle.publishReport()
      }
    } catch (error) {
      lifecycle.fail(error)
      report.status = 'failed'
      report.error = errorText(lifecycle.failure)
      report.reportWriteError = errorText(error)
      await lifecycle.invalidateReport(error)
    }
  }
  if (lifecycle.failed) throw lifecycle.failure
  return report
}

async function main(args) {
  const options = {}
  let verify = false
  for (let index = 0; index < args.length; index++) {
    const argument = args[index]
    if (argument === '--verify') verify = true
    else if (argument === '--prepare-only') verify = false
    else if (
      argument === '--reuse-manifest' ||
      argument === '--artifact-root' ||
      argument === '--manifest'
    ) {
      const value = args[++index]
      assert.ok(
        value && !value.startsWith('--'),
        `${argument} requires an absolute path`
      )
      assert.ok(isAbsolute(value), `${argument} requires an absolute path`)
      options[
        argument === '--reuse-manifest'
          ? 'reuseManifest'
          : argument === '--artifact-root'
            ? 'artifactRoot'
            : 'manifestPath'
      ] = value
    } else if (argument === '--help') {
      console.log(
        'node tests/browser/prepare-svelte.mjs [--prepare-only|--verify] [--reuse-manifest ABSOLUTE_PATH] [--artifact-root ABSOLUTE_PATH] [--manifest ABSOLUTE_PATH]\nDefault: prepare only. --verify reuses one actual manifest for serial native and modern framework HTTP/SSR/Chromium/Source/View/lifecycle qualification, including original native/React/Vue starter UI controls under auto and forced common WebGL2. Original native compiled SSR snapshots and Kit hydration/navigation/request isolation are exercised without another prepare or build. Legacy packed roots remain resolution-only, not legacy render acceptance. Existing evidence is retained inside the owned artifact root; no import starts services.'
      )
      return
    } else
      throw new Error(`Unknown packed Svelte preparation argument: ${argument}`)
  }
  const abort = new AbortController()
  const interrupt = (signal) => {
    const error = new Error(
      `Packed Svelte qualification interrupted by ${signal}`
    )
    error.code = signal
    abort.abort(error)
  }
  const onINT = () => interrupt('SIGINT')
  const onTERM = () => interrupt('SIGTERM')
  process.once('SIGINT', onINT)
  process.once('SIGTERM', onTERM)
  options.signal = abort.signal
  let runtimeReportPath
  const onRuntimeCleanup = (ledger) => {
    const retained = ledger.retainedArtifacts.find(
      (entry) => entry.kind === 'runtime-report'
    )
    if (retained) runtimeReportPath = retained.path
  }
  try {
    const prepared = await prepareSvelteBrowserConsumers(options)
    abort.signal.throwIfAborted()
    let report = null
    if (verify) {
      const inputs = await fingerprintPackedConsumerVerification(prepared, {
        signal: abort.signal,
      })
      const native = await verifyPreparedNativeConsumers(prepared, {
        signal: abort.signal,
        onCleanup: onRuntimeCleanup,
      })
      const frameworks = await verifyPreparedFrameworkConsumers(prepared, {
        signal: abort.signal,
        onCleanup: onRuntimeCleanup,
      })
      assert.deepEqual(
        await fingerprintPackedConsumerVerification(prepared, {
          signal: abort.signal,
        }),
        inputs,
        'Packed verification inputs changed during standalone browser execution'
      )
      report = { status: 'passed', inputs, native, frameworks }
    }
    abort.signal.throwIfAborted()
    console.log(
      JSON.stringify(
        {
          schemaVersion: 1,
          mode: verify ? 'verified' : 'prepared',
          manifestPath: prepared.manifestPath,
          candidateFingerprint: prepared.candidate.fingerprint,
          ...(report
            ? {
                reportPath: report.native.reportPath,
                frameworkReportPath: report.frameworks.reportPath,
                status: report.status,
                verification: report,
              }
            : {}),
          consumers: prepared.consumers.map(({ id, baseURL, launch }) => ({
            id,
            baseURL,
            launch,
          })),
        },
        null,
        2
      )
    )
  } catch (error) {
    if (runtimeReportPath)
      console.error(
        `Actual packed runtime failure evidence: ${runtimeReportPath}`
      )
    throw error
  } finally {
    process.removeListener('SIGINT', onINT)
    process.removeListener('SIGTERM', onTERM)
  }
}

function printFailure(error, seen = new Set()) {
  if (seen.has(error)) return
  seen.add(error)
  console.error(errorText(error))
  if (error?.reportPath)
    console.error(`Actual packed runtime failure evidence: ${error.reportPath}`)
  if (error?.cause) {
    console.error('Original cause:')
    printFailure(error.cause, seen)
  }
  for (const nested of error?.errors ?? []) {
    if (seen.has(nested)) continue
    console.error('Failure/cleanup member:')
    printFailure(nested, seen)
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main(process.argv.slice(2)).catch((error) => {
    printFailure(error)
    process.exitCode =
      error?.code === 'SIGINT' ? 130 : error?.code === 'SIGTERM' ? 143 : 1
  })
}

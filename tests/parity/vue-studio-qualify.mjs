// Parent-run only. No imports or module state: Function.toString transport is supported.
// Frozen public-UI manifest is returned in every valid report; cases selects exact names.
// Optional signal/onCheckpoint/onOutcome persist plain immutable actual evidence.
// Every original protocol operation is observed and bounded by timeoutMs + 1000;
// cleanup and persistence use at most 5000ms. No whole-case deadline is imposed.
// Only acquired pages are owned; unresolved acquisition/cleanup is never success.
// onCheckpoint({schemaVersion:1,stage,caseName,framework,preference,outcome?,error?})
// receives copied metadata only. onOutcome(outcome,newOriginals) runs after
// attempted owned cleanup and receives immutable copies, including real PNG
// paths (or original PNG base64 when no capture directory was requested).
// Unexpected page/network/hydration events publish first cause on arrival;
// expected HDR exclusions remain identical during final event aggregation.
// actualAutoBackend supplies the independently expected auto/Source backend.
// It defaults to webgpu for a webgpu main cell. A forced-main-webgl2 subset
// exercising auto/Source must supply it explicitly; no accept-either mode exists.
export async function qualifyVueStudio(page, options = {}) {
  const report = {
    framework: 'vue',
    kind: null,
    actualBackend: null,
    hardwareClaim: false,
    status: 'failed',
    cases: [],
    captures: [],
    failures: [],
    errors: [],
    limitations: [],
    callerPreserved: false,
  }
  const presets = [
    ['halo', 'Halo', 'plane'],
    ['pensive', 'Pensive', 'sphere'],
    ['mint', 'Mint', 'waterPlane'],
    ['interstella', 'Interstella', 'sphere'],
    ['nightyNight', 'Nighty night', 'waterPlane'],
    ['violaOrientalis', 'Viola', 'sphere'],
    ['universe', 'Universe', 'waterPlane'],
    ['sunset', 'Sunset', 'sphere'],
    ['mandarin', 'Mandarin', 'waterPlane'],
    ['cottonCandy', 'Cotton Candy', 'waterPlane'],
  ]
  const shapes = ['plane', 'waterPlane', 'sphere']
  const shaders = ['defaults', 'positionMix', 'cosmic', 'glass']
  const manifest = [
    'initial-output',
    ...presets.map(([name]) => 'preset-' + name),
    ...shapes.flatMap((shape) =>
      shaders.map((shader) => 'combination-' + shape + '-' + shader)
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
  ]
  const failOptions = (message) => {
    report.failures.push({ case: 'options', check: message })
    return report
  }
  if (!options || typeof options !== 'object' || Array.isArray(options))
    return failOptions('options must be an object')
  const {
    kind,
    actualBackend,
    actualAutoBackend,
    baseURL,
    timeoutMs = 30000,
    captureDirectory,
  } = options
  report.kind = kind ?? null
  report.actualBackend = actualBackend ?? null
  if (!['vue', 'nuxt'].includes(kind))
    return failOptions('kind must be vue or nuxt')
  if (!['webgpu', 'webgl2'].includes(actualBackend))
    return failOptions(
      'actualBackend must be webgpu or webgl2; it is an inspected cell, not a preference'
    )
  if (
    actualAutoBackend !== undefined &&
    !['webgpu', 'webgl2'].includes(actualAutoBackend)
  )
    return failOptions(
      'actualAutoBackend must be webgpu or webgl2 when supplied'
    )
  const autoExpectedBackend =
    actualAutoBackend ?? (actualBackend === 'webgpu' ? 'webgpu' : null)
  report.expectedAutoBackend = autoExpectedBackend
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000)
    return failOptions('timeoutMs must be an integer in 1000..120000')
  if (
    captureDirectory !== undefined &&
    (typeof captureDirectory !== 'string' ||
      !captureDirectory.startsWith('/') ||
      captureDirectory.length > 2048 ||
      /[\x00-\x1f]/.test(captureDirectory) ||
      captureDirectory.split('/').includes('..'))
  )
    return failOptions(
      'captureDirectory must be an absolute parent-owned existing directory'
    )
  if (
    options.signal !== undefined &&
    (!options.signal ||
      typeof options.signal.aborted !== 'boolean' ||
      typeof options.signal.addEventListener !== 'function' ||
      typeof options.signal.removeEventListener !== 'function')
  )
    return failOptions('signal must be an AbortSignal')
  for (const key of ['onCheckpoint', 'onOutcome'])
    if (options[key] !== undefined && typeof options[key] !== 'function')
      return failOptions(key + ' must be a function')
  if (kind === 'vue') manifest.push('glass-context-toggle', 'glass-clear-study')
  if (kind === 'nuxt')
    manifest.push('ssr-hydration-isolation', 'neutral-material-study')
  report.manifest = [...manifest]
  let selected = manifest
  if (options.cases !== undefined) {
    if (
      !Array.isArray(options.cases) ||
      !options.cases.length ||
      options.cases.length > manifest.length ||
      options.cases.some(
        (name) => typeof name !== 'string' || !manifest.includes(name)
      ) ||
      new Set(options.cases).size !== options.cases.length
    )
      return failOptions(
        'cases must be a nonempty unique list of exact applicable manifest names'
      )
    selected = manifest.filter((name) => options.cases.includes(name))
  }
  const independentAutoCases = [
    'backend-lanes',
    'source-crops',
    'source-lifecycle',
    'responsive-keyboard',
    ...(kind === 'vue' ? ['teardown-navigation'] : []),
  ]
  if (
    autoExpectedBackend === null &&
    selected.some((name) => independentAutoCases.includes(name))
  )
    return failOptions(
      'actualAutoBackend is required for forced-main-webgl2 cases exercising auto/Source: ' +
        selected
          .filter((name) => independentAutoCases.includes(name))
          .join(', ')
    )
  const owned = new Set(),
    acquisitions = new Set(),
    pageOwners = new WeakMap(),
    rowOwners = new WeakMap()
  let activeCase = null,
    cleaningUp = false,
    stopped = false,
    stopReason
  const cleanupMs = Math.min(timeoutMs + 1000, 5000)
  report.caseCoverage = {
    selectedCaseIds: [...selected],
    startedCaseIds: [],
    finishedCaseIds: [],
    remainingCaseIds: [...selected],
  }
  let context, callerURL, base, callerBefore
  function callerSnapshot() {
    const storage = (name) => {
      try {
        return {
          accessible: true,
          entries: Object.entries(window[name]).sort(),
        }
      } catch (error) {
        if (error?.name !== 'SecurityError') throw error
        return { accessible: false, error: 'SecurityError' }
      }
    }
    return {
      url: location.href,
      x: scrollX,
      y: scrollY,
      focus: document.activeElement?.outerHTML?.slice(0, 1024) ?? null,
      session: storage('sessionStorage'),
      local: storage('localStorage'),
    }
  }
  try {
    if (typeof baseURL !== 'string' || baseURL.length > 2048)
      throw Error('baseURL is required')
    base = new URL(baseURL)
    if (
      !['http:', 'https:'].includes(base.protocol) ||
      base.username ||
      base.password
    )
      throw Error('baseURL must be HTTP(S), without credentials')
    context = page.context()
    callerURL = page.url()
    if (page.isClosed()) throw Error('caller page must remain open')
    await checkpoint('run-started')
    callerBefore = await bounded(
      () => page.evaluate(callerSnapshot),
      'snapshot caller before run',
      { record: null }
    )
    if (!callerBefore.session.accessible || !callerBefore.local.accessible)
      report.limitations.push(
        'Caller origin denies storage access. Preservation compares observable URL, scroll, focus and unchanged access denial, not inaccessible storage contents.'
      )
  } catch (error) {
    await checkpoint('run-finished', null, error)
    return failOptions(message(error))
  }
  report.provenance = {
    baseURL: base.href,
    timeoutMs,
    manifestVersion: 1,
    visualRubric: 'studio-native-visual-rubric-v1',
    mainRequestedBackend: actualBackend === 'webgl2' ? 'webgl2' : 'auto',
    autoExpectedBackend,
    phase:
      'preset and combination captures use public pause + seek 1.25; other preset fields are untouched',
    nativeProof:
      'original GL draws or canvas-acquired GPU texture in original submitted command buffers, plus browser surface pixels',
    documentation: [
      'https://playwright.dev/docs/api/class-page',
      'https://playwright.dev/docs/api/class-locator#locator-screenshot',
      'https://developer.mozilla.org/en-US/docs/Web/API/GPUCanvasContext/getCurrentTexture',
    ],
  }
  report.limitations.push(
    'One inspected browser/backend cell; no hardware certification or cross-framework same-recipe equivalence.',
    'The app exposes actual material/time/camera/frame metadata, but not actual geometry identity. Shape proof includes native output and labeled captures for parent visual inspection; selection text alone is not geometry proof.',
    kind === 'vue'
      ? 'The non-glass comparator also removes app-owned backing; the separate glass-context-toggle case holds the glass material, camera and time while independently changing only opaque context visibility.'
      : 'No public independent backdrop toggle or alternate-backdrop control exists. The non-glass comparator also removes app-owned opaque backing, so it is NOT an isolated transmission/backdrop causal experiment.',
    'Native quietness after unmount is observable; these studios do not expose aggregate async disposer acknowledgements. This helper does not claim retirement completion from DOM removal.',
    'Source backend is independently observed: its public UI always requests auto, even when the main Canvas is forced to common GL.',
    'Main webgl2 cells explicitly request common GL before native admission; this is not automatic GL fallback proof. Auto-toggle and Source outputs must separately match actualAutoBackend; the backend-lanes case restores the selected main cell.',
    'Screenshots are real browser-composited surfaces. Model visual judgments and parent direct adjudication remain separate from this executable report.'
  )
  if (kind === 'vue')
    report.limitations.push(
      'SSR and route-state persistence are not applicable to the Vite Vue SPA; Nuxt has the separate SSR manifest case.'
    )
  let captureBytes = 0,
    captureIndex = 0
  const maxEvidenceBytes = 64 * 1024 * 1024
  const probeKey = '__sgVueStudioNativeQualificationV1'
  function field(value, key) {
    try {
      return value == null ? undefined : value[key]
    } catch {
      return undefined
    }
  }
  function text(value, fallback = '[unprintable reason]', max = 8000) {
    try {
      return String(value).slice(0, max)
    } catch {
      return fallback
    }
  }
  function errorFact(error) {
    return {
      name: field(error, 'name') == null ? null : text(field(error, 'name')),
      message: text(field(error, 'message') ?? error),
      stack: field(error, 'stack') == null ? null : text(field(error, 'stack')),
      code: field(error, 'code') == null ? null : text(field(error, 'code')),
      cause:
        field(error, 'cause') === undefined
          ? null
          : text(field(error, 'cause')),
    }
  }
  function message(error) {
    return errorFact(error).message
  }
  function operationError(code, label) {
    const error = Error(label)
    error.code = code
    return error
  }
  function plain(value, metadataOnly = false, seen = new Set(), depth = 0) {
    if (value == null || typeof value === 'boolean') return value
    if (typeof value === 'number') return Number.isFinite(value) ? value : null
    if (typeof value === 'string')
      return metadataOnly
        ? value.includes('data:')
          ? '[data omitted]'
          : value.slice(0, 2048)
        : value
    if (
      typeof value !== 'object' ||
      seen.has(value) ||
      depth > (metadataOnly ? 5 : 40)
    )
      return null
    seen.add(value)
    try {
      if (Array.isArray(value))
        return (metadataOnly ? value.slice(0, 32) : value).map((entry) =>
          plain(entry, metadataOnly, seen, depth + 1)
        )
      const prototype = Object.getPrototypeOf(value)
      if (prototype !== Object.prototype && prototype !== null) return null
      const entries = Object.keys(value).filter(
        (key) =>
          !metadataOnly ||
          !/png|dataurl|canvas|scene|renderer|native|evidence/i.test(key)
      )
      return Object.fromEntries(
        (metadataOnly ? entries.slice(0, 32) : entries).map((key) => [
          key,
          plain(field(value, key), metadataOnly, seen, depth + 1),
        ])
      )
    } catch {
      return null
    } finally {
      seen.delete(value)
    }
  }
  function immutable(value) {
    const copy = plain(value)
    function freeze(entry) {
      if (entry && typeof entry === 'object') {
        for (const value of Object.values(entry)) freeze(value)
        Object.freeze(entry)
      }
      return entry
    }
    return freeze(copy)
  }
  function stop(error) {
    if (!stopped) {
      stopped = true
      stopReason = error
    }
  }
  function firstError(record, error) {
    if (!record || record.finalized) return Promise.resolve()
    if (!Object.prototype.hasOwnProperty.call(record.row, 'firstError')) {
      record.firstReason = error
      record.row.firstError = errorFact(error)
    }
    record.errorCheckpoint ??= checkpoint(
      'case-error',
      record.row,
      record.firstReason
    )
    return record.errorCheckpoint
  }
  function interrupt(record, error) {
    if (!record || record.cancelled || record.finalized) return
    record.cancelled = true
    record.cancelReason = error
    firstError(record, error)
    record.rejectInterrupt(error)
  }
  async function checkpoint(stage, row = null, ...errors) {
    const fact = {
      schemaVersion: 1,
      stage,
      caseName: row?.name ?? null,
      framework: report.framework,
      preference: actualBackend,
    }
    if (row)
      fact.outcome = plain(
        {
          name: row.name,
          status: row.status,
          checks: row.checks.length,
          failedChecks: row.checks.filter((value) => !value.passed).length,
          captures:
            rowOwners
              .get(row)
              ?.originals.map(({ title, path }) => ({ title, path })) ?? [],
          firstError: row.firstError ?? null,
          consoleErrorCount: row.consoleErrorCount ?? 0,
          firstConsoleError: row.firstConsoleError ?? null,
          ownership: row.ownership ?? null,
          retirementStatus: row.nativeRetirementStatus ?? null,
        },
        true
      )
    if (errors.length) fact.error = plain(errorFact(errors[0]), true)
    if (options.onCheckpoint)
      try {
        await bounded(
          () => options.onCheckpoint(immutable(fact)),
          'checkpoint ' + stage,
          {
            cleanup: true,
            record: null,
          }
        )
      } catch (error) {
        const value = {
          case: row?.name ?? 'qualification',
          stage: 'checkpoint ' + stage,
          error: errorFact(error),
        }
        report.errors.push(value)
        report.failures.push(value)
        if (row) {
          row.errors.push(value)
          row.status = 'failed'
        }
        stop(error)
      }
  }
  async function beginRetirement(record) {
    record.cleaning = true
    for (const response of record.responses) response.retire = true
    await record.errorCheckpoint
    record.row.nativeRetirementStatus = 'unknown'
    record.row.nativeRetirementReason =
      'The studios expose no aggregate SDK disposer acknowledgement; owned page closure is not SDK retirement proof.'
    if (!record.retirementStarted) {
      record.retirementStarted = true
      await checkpoint('retirement-started', record.row)
    }
  }
  function check(row, name, passed, evidence) {
    const value = { name, passed: Boolean(passed) }
    if (evidence !== undefined) value.evidence = evidence
    row.checks.push(value)
    if (!passed) report.failures.push({ case: row.name, ...value })
    if (!passed)
      firstError(rowOwners.get(row), operationError('check-failed', name))
    return Boolean(passed)
  }
  function limitation(row, value) {
    row.limitations.push(value)
  }
  async function bounded(operation, label, settings = {}) {
    const record = settings.record === undefined ? activeCase : settings.record
    const cleanup =
      settings.cleanup ?? (cleaningUp || record?.cleaning || false)
    const limitMs = cleanup ? cleanupMs : timeoutMs + 1000
    if (!cleanup && record?.finalized)
      throw operationError(
        'case-finalized',
        'Late operation after case finalization: ' + label
      )
    if (!cleanup && record?.cancelled) throw record.cancelReason
    if (!cleanup && options.signal?.aborted) {
      interrupt(record, options.signal.reason)
      throw options.signal.reason
    }
    const pending = { label, state: 'pending' }
    const original = Promise.resolve().then(() => {
      if (!cleanup && record?.cancelled) throw record.cancelReason
      if (!cleanup && record?.finalized)
        throw operationError(
          'case-finalized',
          'Late operation after case finalization: ' + label
        )
      return typeof operation === 'function' ? operation() : operation
    })
    record?.pending.set(original, pending)
    original.then(
      () => {
        pending.state = 'fulfilled'
        record?.pending.delete(original)
      },
      (error) => {
        pending.state = 'rejected'
        pending.error = errorFact(error)
        record?.pending.delete(original)
      }
    )
    let timer,
      onAbort,
      deadline = false
    const races = [
      original,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          deadline = true
          reject(operationError('operation-timeout', 'Timed out: ' + label))
        }, limitMs)
      }),
    ]
    if (!cleanup) {
      if (record) races.push(record.interrupted)
      if (options.signal)
        races.push(
          new Promise((_, reject) => {
            onAbort = () => {
              interrupt(record, options.signal.reason)
              reject(options.signal.reason)
            }
            options.signal.addEventListener('abort', onAbort, { once: true })
            if (options.signal.aborted) onAbort()
          })
        )
    }
    try {
      return await Promise.race(races)
    } catch (error) {
      if (!cleanup) {
        if (deadline || field(error, 'name') === 'TimeoutError')
          interrupt(record, error)
        await firstError(record, error)
      }
      throw error
    } finally {
      clearTimeout(timer)
      if (onAbort) options.signal.removeEventListener('abort', onAbort)
    }
  }
  function protocol(operation, label, record = activeCase) {
    return bounded(operation, label, {
      record,
      cleanup: ['unroute', 'dispose'].includes(label) || undefined,
    })
  }
  async function until(tab, predicate, arg = null) {
    const record = pageOwners.get(tab)
    const handle = await bounded(
      () =>
        tab
          .waitForFunction(predicate, arg, {
            timeout: timeoutMs,
            polling: 40,
          })
          .then(async (handle) => {
            if (record?.cancelled || record?.finalized) {
              try {
                await bounded(
                  () => handle.dispose(),
                  'dispose late condition handle',
                  {
                    cleanup: true,
                    record,
                  }
                )
              } catch (error) {
                record.unverified = true
                if (!record.finalized)
                  cleanupFailure(record, 'late-condition-handle-release', error)
              }
              return null
            }
            return handle
          }),
      'waitForFunction',
      { record }
    )
    if (handle)
      await bounded(() => handle.dispose(), 'dispose condition handle', {
        cleanup: true,
        record,
      })
  }
  function expectedPageEvent(row, event) {
    const expected404 =
      row.name === 'hdr-failure-recovery' &&
      row.expectedHDRURL &&
      (event.url === row.expectedHDRURL ||
        event.message?.includes(row.expectedHDRURL)) &&
      ['http', 'console-error', 'requestfailed'].includes(event.type)
    const canceledHDR =
      row.name === 'hdr-cancellation' &&
      event.type === 'requestfailed' &&
      event.url === row.expectedHDRURL &&
      /ABORTED|CANCEL/i.test(event.message)
    return Boolean(expected404 || canceledHDR)
  }
  async function makePage(row) {
    const record = rowOwners.get(row)
    if (record.cancelled) throw record.cancelReason
    if (options.signal?.aborted) throw options.signal.reason
    const events = []
    const eventSink = {
      push(value) {
        if (value.type === 'console-error') {
          row.consoleErrorCount = (row.consoleErrorCount ?? 0) + 1
          row.firstConsoleError ??= plain(value)
        }
        if (!expectedPageEvent(row, value))
          firstError(
            record,
            operationError(
              value.type,
              value.message ?? 'HTTP ' + value.status + ': ' + value.url
            )
          )
        if (events.length < 256) events.push(value)
        else if (events.length === 256) {
          const bound = {
            type: 'event-bound',
            message: 'Page error evidence exceeded 256 entries',
          }
          firstError(record, operationError(bound.type, bound.message))
          events.push(bound)
        }
      },
    }
    row.pageEvents ??= []
    row.pageEvents.push(events)
    const acquisition = { pending: true, timedOut: false, record, page: null }
    acquisitions.add(acquisition)
    // Ownership is registered on the original acquisition, not after its deadline race.
    const acquired = (acquisition.promise = Promise.resolve()
      .then(() => {
        if (record.cancelled || record.finalized || options.signal?.aborted)
          throw record.cancelled ? record.cancelReason : options.signal?.reason
        return context.newPage()
      })
      .then(
        async (tab) => {
          acquisition.pending = false
          owned.add(tab)
          acquisition.page = tab
          record.pages.add(tab)
          pageOwners.set(tab, record)
          const crashed = () => {
            const error = operationError(
              'actual-page-crash',
              'Owned target crashed'
            )
            interrupt(record, error)
            eventSink.push({ type: 'crash', message: message(error) })
          }
          const closed = () => {
            if (
              !record.closingPages.has(tab) &&
              !record.cleaning &&
              !record.finalized
            )
              interrupt(
                record,
                operationError(
                  'owned-page-closed',
                  'Owned target closed unexpectedly'
                )
              )
          }
          tab.on('crash', crashed)
          tab.on('close', closed)
          record.listeners.push([tab, 'crash', crashed], [tab, 'close', closed])
          if (
            acquisition.timedOut ||
            cleaningUp ||
            record.cancelled ||
            record.cleaning ||
            record.finalized
          ) {
            try {
              await closeOwned(tab)
            } catch (error) {
              report.errors.push({
                stage: 'late-page-close',
                message: message(error),
              })
            }
            return null
          }
          return tab
        },
        (error) => {
          acquisition.pending = false
          throw error
        }
      ))
    acquired.catch(() => {})
    let tab
    try {
      tab = await bounded(acquired, 'create owned page', { record })
    } catch (error) {
      acquisition.timedOut = true
      throw error
    }
    if (!tab) throw Error('Owned page acquisition completed after its deadline')
    tab.setDefaultTimeout(timeoutMs)
    tab.setDefaultNavigationTimeout(timeoutMs)
    function listen(event, listener) {
      tab.on(event, listener)
      record.listeners.push([tab, event, listener])
    }
    listen('pageerror', (error) =>
      eventSink.push({ type: 'pageerror', message: message(error) })
    )
    listen('console', (event) => {
      if (event.type() === 'error' || /hydrat/i.test(event.text()))
        eventSink.push({
          type: 'console-' + event.type(),
          message: event.text().slice(0, 8000),
          url: event.location().url,
        })
    })
    listen('requestfailed', (request) =>
      eventSink.push({
        type: 'requestfailed',
        url: request.url(),
        message: request.failure()?.errorText ?? 'request failed',
      })
    )
    listen('response', (response) => {
      if (response.status() >= 400)
        eventSink.push({
          type: 'http',
          url: response.url(),
          status: response.status(),
        })
    })
    await checkpoint('page-created', row)
    await protocol(
      () => tab.setViewportSize({ width: 1100, height: 900 }),
      'setViewportSize',
      record
    )
    await protocol(
      () =>
        tab.emulateMedia({
          reducedMotion: 'no-preference',
          colorScheme: 'dark',
        }),
      'emulateMedia',
      record
    )
    await protocol(
      () =>
        tab.addInitScript(
          ({ key }) => {
            window.__SG_STUDIO_COMPLETED_FRAME_PROBE__ = true
            if (window[key]) return
            const ids = new WeakMap(),
              records = new Map(),
              contexts = new WeakMap()
            const textures = new WeakMap(),
              views = new WeakMap(),
              encoders = new WeakMap(),
              buffers = new WeakMap()
            const configured = new WeakMap(),
              queueDevices = new WeakMap(),
              deviceIds = new WeakMap()
            let serial = 0,
              nextDevice = 0,
              copySerial = 0
            const copies = [],
              errors = [],
              instrumentation = []
            const receipts = []
            let action = null,
              completedAction = null,
              environmentWatch = null
            function currentBoundary() {
              const canvas = document.querySelector(
                '.palette-preview canvas, .journal-preview canvas'
              )
              const row = canvas && records.get(ids.get(canvas))
              return {
                id: row?.id ?? null,
                generation: row?.receipt?.generation ?? null,
                sequence: row?.receipt?.sequence ?? null,
                work: row?.work ?? 0,
                at: performance.now(),
              }
            }
            function actionEvent(event) {
              if (!action) return
              const target = event.target
              const control =
                target instanceof Element &&
                (target.closest('.studio-controls') ||
                  target.closest('.studio-panel-footer'))
              const pointerCanvas =
                target instanceof Element &&
                target.closest('.palette-preview, .journal-preview')
              if (
                (event.type === 'input' && control) ||
                (event.type === 'click' &&
                  target instanceof Element &&
                  target.closest('button')) ||
                (['pointerdown', 'pointerup', 'pointermove', 'wheel'].includes(
                  event.type
                ) &&
                  pointerCanvas) ||
                event.type === 'resize'
              ) {
                action.boundary = currentBoundary()
                action.firstReceipt = null
              }
            }
            for (const name of [
              'input',
              'click',
              'pointerdown',
              'pointerup',
              'pointermove',
              'wheel',
            ])
              document.addEventListener(name, actionEvent, {
                capture: true,
                passive: true,
              })
            window.addEventListener('resize', actionEvent, {
              capture: true,
              passive: true,
            })
            function record(canvas, backend = null) {
              if (!canvas || typeof canvas !== 'object') return null
              let id = ids.get(canvas)
              if (!id) {
                id = ++serial
                ids.set(canvas, id)
                records.set(id, {
                  id,
                  backend,
                  draws: 0,
                  defaultDraws: 0,
                  acquired: 0,
                  submits: 0,
                  work: 0,
                  lastWork: null,
                  configured: false,
                  device: null,
                  width: canvas.width,
                  height: canvas.height,
                  canvasRef: new WeakRef(canvas),
                })
                if (canvas instanceof HTMLCanvasElement)
                  canvas.addEventListener(
                    'sg-studio-completed-frame',
                    (event) => {
                      const detail = event.detail
                      const row = records.get(id)
                      if (
                        !detail ||
                        !Number.isFinite(detail.generation) ||
                        !Number.isFinite(detail.sequence) ||
                        !(
                          detail.time === null || Number.isFinite(detail.time)
                        ) ||
                        !(
                          detail.frame?.environmentTextureUUID === null ||
                          typeof detail.frame?.environmentTextureUUID ===
                            'string'
                        )
                      ) {
                        noteError(
                          'Invalid private completed-frame scalar receipt'
                        )
                        return
                      }
                      const receipt = {
                        id,
                        generation: detail.generation,
                        sequence: detail.sequence,
                        time: detail.time,
                        frame: {
                          environmentTextureUUID:
                            detail.frame.environmentTextureUUID,
                        },
                        work: row.work,
                        at: performance.now(),
                      }
                      row.receipt = receipt
                      const mainFrame =
                        event.currentTarget ===
                        document.querySelector(
                          '.palette-preview canvas, .journal-preview canvas'
                        )
                      const tracking = action ?? completedAction
                      const boundary = tracking?.boundary
                      if (
                        mainFrame &&
                        boundary &&
                        !tracking.firstReceipt &&
                        receipt.at > boundary.at &&
                        (id !== boundary.id
                          ? receipt.work > 0
                          : receipt.work > boundary.work &&
                            (receipt.generation !== boundary.generation ||
                              receipt.sequence > boundary.sequence))
                      )
                        tracking.firstReceipt = receipt
                      // Sticky scalar evidence survives eviction of the bounded recent-receipt ring.
                      if (environmentWatch && mainFrame) {
                        environmentWatch.frames++
                        environmentWatch.lastReceipt = receipt
                        if (
                          id !== environmentWatch.baseline.id ||
                          receipt.generation !==
                            environmentWatch.baseline.generation ||
                          receipt.frame.environmentTextureUUID !==
                            environmentWatch.expectedUUID
                        ) {
                          environmentWatch.mismatch = true
                          environmentWatch.firstMismatch ??= receipt
                        }
                      }
                      receipts.push(receipt)
                      if (receipts.length > 512) receipts.shift()
                    }
                  )
              }
              const row = records.get(id)
              if (backend) row.backend = backend
              return row
            }
            function noteError(error) {
              if (errors.length < 64)
                errors.push(String(error?.message ?? error).slice(0, 2000))
            }
            function patch(proto, name, after) {
              if (!proto || typeof proto[name] !== 'function') return
              const original = proto[name]
              try {
                Object.defineProperty(proto, name, {
                  ...Object.getOwnPropertyDescriptor(proto, name),
                  value: function (...args) {
                    const result = Reflect.apply(original, this, args)
                    try {
                      after(this, args, result)
                    } catch (error) {
                      noteError(error)
                    }
                    return result
                  },
                })
                instrumentation.push(name)
              } catch (error) {
                noteError(error)
              }
            }
            const observeContext = (canvas, args, result) => {
              if (!result) return
              const backend =
                args[0] === 'webgpu'
                  ? 'webgpu'
                  : args[0] === 'webgl2'
                  ? 'webgl2'
                  : ['webgl', 'experimental-webgl'].includes(args[0])
                  ? 'webgl'
                  : args[0] === '2d'
                  ? '2d'
                  : null
              if (backend) contexts.set(result, record(canvas, backend))
            }
            patch(
              globalThis.HTMLCanvasElement?.prototype,
              'getContext',
              observeContext
            )
            patch(
              globalThis.OffscreenCanvas?.prototype,
              'getContext',
              observeContext
            )
            for (const proto of [
              globalThis.WebGLRenderingContext?.prototype,
              globalThis.WebGL2RenderingContext?.prototype,
            ]) {
              for (const name of [
                'drawArrays',
                'drawElements',
                'drawArraysInstanced',
                'drawElementsInstanced',
              ])
                patch(proto, name, (gl) => {
                  const row =
                    contexts.get(gl) ??
                    record(
                      gl.canvas,
                      gl instanceof WebGL2RenderingContext ? 'webgl2' : 'webgl'
                    )
                  row.draws++
                  row.work++
                  row.lastWork = performance.now()
                  if (
                    gl.getParameter(
                      gl.DRAW_FRAMEBUFFER_BINDING ?? gl.FRAMEBUFFER_BINDING
                    ) === null
                  )
                    row.defaultDraws++
                })
            }
            patch(
              globalThis.GPUCanvasContext?.prototype,
              'configure',
              (canvasContext, args) => {
                const row =
                  contexts.get(canvasContext) ??
                  record(canvasContext.canvas, 'webgpu')
                const device = args[0]?.device
                if (device && !deviceIds.has(device)) {
                  deviceIds.set(device, ++nextDevice)
                  queueDevices.set(device.queue, nextDevice)
                  device.addEventListener('uncapturederror', (event) =>
                    noteError(event.error)
                  )
                  device.lost.then((info) => {
                    if (info.reason !== 'destroyed')
                      noteError('GPU device lost: ' + info.message)
                  }, noteError)
                }
                row.configured = true
                row.device = device ? deviceIds.get(device) : null
                configured.set(canvasContext, row)
              }
            )
            patch(
              globalThis.GPUCanvasContext?.prototype,
              'getCurrentTexture',
              (canvasContext, _args, texture) => {
                const row =
                  configured.get(canvasContext) ?? contexts.get(canvasContext)
                if (!row) return
                row.acquired++
                textures.set(texture, row)
              }
            )
            patch(
              globalThis.GPUTexture?.prototype,
              'createView',
              (texture, _args, view) => {
                const row = textures.get(texture)
                if (row) views.set(view, row)
              }
            )
            patch(
              globalThis.GPUCommandEncoder?.prototype,
              'beginRenderPass',
              (encoder, args) => {
                let rows = encoders.get(encoder)
                if (!rows) {
                  rows = new Set()
                  encoders.set(encoder, rows)
                }
                for (const attachment of args[0]?.colorAttachments ?? []) {
                  for (const view of [
                    attachment?.view,
                    attachment?.resolveTarget,
                  ]) {
                    const row = view && views.get(view)
                    if (row) rows.add(row)
                  }
                }
              }
            )
            patch(
              globalThis.GPUCommandEncoder?.prototype,
              'finish',
              (encoder, _args, buffer) => {
                buffers.set(buffer, encoders.get(encoder) ?? new Set())
              }
            )
            patch(globalThis.GPUQueue?.prototype, 'submit', (queue, args) => {
              if (!Array.isArray(args[0])) {
                noteError(
                  'Cannot inspect non-array native submit without consuming caller iterator'
                )
                return
              }
              const rows = new Set()
              for (const buffer of args[0])
                for (const row of buffers.get(buffer) ?? []) rows.add(row)
              for (const row of rows) {
                if (row.device !== queueDevices.get(queue)) {
                  noteError(
                    'Canvas output submitted on an unmatched device queue'
                  )
                  continue
                }
                row.submits++
                row.work++
                row.lastWork = performance.now()
              }
            })
            patch(
              globalThis.CanvasRenderingContext2D?.prototype,
              'drawImage',
              (target, args) => {
                const source = args[0],
                  original = source && ids.get(source),
                  destination = record(target.canvas, '2d')
                if (!original || !destination) return
                const native = records.get(original)
                if (!['webgpu', 'webgl2', 'webgl'].includes(native.backend))
                  return
                const numbers = args
                  .slice(1)
                  .map((value) => (typeof value === 'number' ? value : null))
                copies.push({
                  sequence: ++copySerial,
                  source: original,
                  destination: destination.id,
                  sourceBackend: native.backend,
                  sourceWork: native.work,
                  sourceWidth: source.width,
                  sourceHeight: source.height,
                  width: target.canvas.width,
                  height: target.canvas.height,
                  args: numbers,
                  at: performance.now(),
                })
                if (copies.length > 256) copies.shift()
              }
            )
            window[key] = {
              snapshot() {
                return {
                  records: [...records.values()].map(
                    ({ canvasRef, ...row }) => {
                      const canvas = canvasRef.deref()
                      return {
                        ...row,
                        width: canvas?.width ?? row.width,
                        height: canvas?.height ?? row.height,
                        connected: canvas?.isConnected ?? false,
                      }
                    }
                  ),
                  copies: copies.slice(),
                  receipts: receipts.slice(),
                  environmentWatch: environmentWatch
                    ? { ...environmentWatch }
                    : null,
                  errors: errors.slice(),
                  instrumentation: instrumentation.slice(),
                  capabilities: {
                    webgpu: typeof GPUCanvasContext !== 'undefined',
                    webgl2: typeof WebGL2RenderingContext !== 'undefined',
                  },
                }
              },
              id(canvas) {
                return ids.get(canvas) ?? null
              },
              boundary() {
                return currentBoundary()
              },
              watchEnvironment() {
                if (environmentWatch)
                  throw Error(
                    'Environment observation interval is already armed'
                  )
                const boundary = currentBoundary()
                const baseline = records.get(boundary.id)?.receipt
                if (
                  !baseline ||
                  typeof baseline.frame.environmentTextureUUID !== 'string'
                )
                  throw Error(
                    'An actual completed non-null environment is required before observing its successor interval'
                  )
                // Baseline sampling and watch installation share this one browser task.
                environmentWatch = {
                  baseline,
                  expectedUUID: baseline.frame.environmentTextureUUID,
                  frames: 0,
                  mismatch: false,
                  firstMismatch: null,
                  lastReceipt: baseline,
                }
                return { ...environmentWatch }
              },
              armAction() {
                if (action) throw Error('Overlapping qualification UI actions')
                completedAction = null
                action = { boundary: currentBoundary(), firstReceipt: null }
              },
              finishAction() {
                if (!action)
                  throw Error('Missing qualification UI action boundary')
                const boundary = action.boundary
                completedAction = action
                action = null
                return boundary
              },
              firstActionReceipt() {
                return (action ?? completedAction)?.firstReceipt ?? null
              },
            }
          },
          { key: probeKey }
        ),
      'addInitScript'
    )
    return tab
  }
  const preview = (tab) =>
    tab.locator(kind === 'nuxt' ? '.journal-preview' : '.palette-preview')
  const mainCanvas = (tab) => preview(tab).locator('canvas').first()
  const sourceDesk = (tab) => tab.locator('.source-desk')
  const studioForm = (tab) =>
    tab.getByRole('form', {
      name:
        kind === 'nuxt' ? 'Gradient settings' : 'Palette and material controls',
      exact: true,
    })
  // Exact label text includes descendant options/outputs. Keep the exact
  // accessible names observed in the studio, but select by semantic role.
  const formControlRoles = {
    [kind === 'nuxt' ? 'Original Core preset' : 'Core preset']: 'combobox',
    'Rendering lane': 'combobox',
    'Requested backend': 'combobox',
    Shape: 'combobox',
    Shader: 'combobox',
    Lighting: 'combobox',
    'HDR environment': 'combobox',
    'Canvas pixel density': 'combobox',
    'Time range': 'combobox',
    'Settings authority': 'combobox',
    'Seek shader time': 'spinbutton',
    'Loop duration': 'spinbutton',
    'Range start': 'spinbutton',
    'Range end': 'spinbutton',
    'Field of view': 'slider',
    'Seamless loop': 'checkbox',
    'Show opaque glass context': 'checkbox',
    'Customizer URL or query': 'textbox',
  }
  const sourceControlRoles = {
    'Producer size': 'combobox',
    'Pixel density': 'combobox',
    'Pause Source time': 'checkbox',
    'Show Views': 'checkbox',
    'Show second View': 'checkbox',
    'Wide View layout': 'checkbox',
  }
  // Color inputs have no portable implicit ARIA role. These are their actual
  // public form IDs, not SDK state or requested-output observation.
  const colorControlIds =
    kind === 'nuxt'
      ? {
          First: 'journal-color-1',
          Second: 'journal-color-2',
          Third: 'journal-color-3',
        }
      : { Foundation: 'color1', Counterpoint: 'color2', Highlight: 'color3' }
  const label = (tab, name) => {
    if (Object.hasOwn(colorControlIds, name))
      return studioForm(tab).locator(
        'input[type="color"]#' + colorControlIds[name]
      )
    if (name === 'Pause animation')
      return tab.getByRole('checkbox', { name, exact: true })
    if (Object.hasOwn(sourceControlRoles, name))
      return sourceDesk(tab).getByRole(sourceControlRoles[name], {
        name,
        exact: true,
      })
    if (Object.hasOwn(formControlRoles, name))
      return studioForm(tab).getByRole(formControlRoles[name], {
        name,
        exact: true,
      })
    throw Error('Unmapped public studio control: ' + name)
  }
  const presetControl = (tab) =>
    label(tab, kind === 'nuxt' ? 'Original Core preset' : 'Core preset')
  async function observe(tab) {
    return protocol(
      () =>
        tab.evaluate(
          ({ key, kind }) => {
            const text =
              document
                .querySelector(
                  kind === 'nuxt'
                    ? '.journal-native-observations'
                    : '.palette-status'
                )
                ?.textContent?.replace(/\s+/g, ' ')
                .trim() ?? ''
            const dimensions = text.match(
              /Actual\s+([^·]+)·\s*(\d+)\s*×\s*(\d+)\s*(?:physical\s*)?px\s*·\s*DPR\s*([\d.]+)/
            )
            const frame = text.match(/frame\s*(\d+)/),
              generation = text.match(/generation\s*(\d+)/)
            const timeMaterial = text.match(
              /Shader time\s*([\d.-]+|unavailable)\s*·\s*([^·]+?)(?=Camera|$)/
            )
            const camera = text.match(/Camera\s*(.*)/)
            const canvas = document.querySelector(
              kind === 'nuxt'
                ? '.journal-preview canvas'
                : '.palette-preview canvas'
            )
            const probe = window[key]?.snapshot()
            const id = canvas ? window[key]?.id(canvas) : null
            const receipt =
              probe?.records.find((row) => row.id === id)?.receipt ?? null
            return {
              text,
              backend: dimensions?.[1]?.trim() ?? null,
              width: dimensions ? Number(dimensions[2]) : null,
              height: dimensions ? Number(dimensions[3]) : null,
              dpr: dimensions ? Number(dimensions[4]) : null,
              frame: receipt?.sequence ?? (frame ? Number(frame[1]) : null),
              generation:
                receipt?.generation ??
                (generation ? Number(generation[1]) : null),
              time: receipt
                ? receipt.time
                : timeMaterial && timeMaterial[1] !== 'unavailable'
                ? Number(timeMaterial[1])
                : null,
              receipt,
              material: timeMaterial?.[2]?.trim() ?? null,
              camera: camera?.[1]?.trim() ?? null,
              id,
              native: probe?.records.find((row) => row.id === id) ?? null,
              probe,
              alerts: [...document.querySelectorAll('[role="alert"]')].map(
                (node) => node.textContent.trim()
              ),
            }
          },
          { key: probeKey, kind }
        ),
      'evaluate'
    )
  }
  async function settledCameraObservation(tab) {
    await ready(tab)
    // Match receipt identity, not the desired pose. A throttled DOM camera
    // sample cannot describe a newer completed frame merely because time matches.
    await until(
      tab,
      ({ key, kind, expected }) => {
        const canvas = document.querySelector(
          kind === 'nuxt'
            ? '.journal-preview canvas'
            : '.palette-preview canvas'
        )
        const probe = window[key],
          id = canvas && probe?.id(canvas)
        const native = probe
          ?.snapshot()
          .records.find((value) => value.id === id)
        const receipt = native?.receipt
        const text =
          document.querySelector(
            kind === 'nuxt' ? '.journal-native-observations' : '.palette-status'
          )?.textContent ?? ''
        const sequence = text.match(/frame\s*(\d+)/)
        const generation = text.match(/generation\s*(\d+)/)
        return (
          native?.backend === expected &&
          receipt &&
          sequence &&
          generation &&
          Number(sequence[1]) === receipt.sequence &&
          Number(generation[1]) === receipt.generation &&
          /Camera\s*\S+/.test(text) &&
          Number.isFinite(native.lastWork) &&
          performance.now() - native.lastWork >= 600
        )
      },
      { key: probeKey, kind, expected: actualBackend }
    )
    const value = await observe(tab)
    const sequence = value.text.match(/frame\s*(\d+)/)
    const generation = value.text.match(/generation\s*(\d+)/)
    if (
      !sequence ||
      !generation ||
      Number(sequence[1]) !== value.frame ||
      Number(generation[1]) !== value.generation
    )
      throw Error(
        'Camera observation does not describe the current completed native frame'
      )
    return {
      ...value,
      cameraSampleFrame: {
        sequence: Number(sequence[1]),
        generation: Number(generation[1]),
      },
    }
  }
  async function ready(
    tab,
    expected = actualBackend,
    allowAlerts = false,
    boundary = null
  ) {
    await protocol(
      () => preview(tab).scrollIntoViewIfNeeded(),
      'scrollIntoViewIfNeeded'
    )
    await until(
      tab,
      ({ key, kind, expected, allowAlerts, boundary }) => {
        const canvas = document.querySelector(
          kind === 'nuxt'
            ? '.journal-preview canvas'
            : '.palette-preview canvas'
        )
        const probe = window[key],
          id = canvas && probe?.id(canvas)
        const row = probe?.snapshot().records.find((item) => item.id === id)
        const text =
          document.querySelector(
            kind === 'nuxt' ? '.journal-native-observations' : '.palette-status'
          )?.textContent ?? ''
        const stateText =
          document.querySelector(
            kind === 'nuxt' ? '.journal-status' : '.palette-status'
          )?.textContent ?? ''
        const classic = /Actual\s+classic\s/.test(text)
        const receipt = row?.receipt
        const fresh =
          !boundary ||
          (classic
            ? id !== boundary.id && row?.defaultDraws > 0
            : receipt &&
              receipt.at > boundary.at &&
              (id !== boundary.id
                ? receipt.work > 0
                : receipt.work > boundary.work &&
                  (receipt.generation !== boundary.generation ||
                    receipt.sequence > boundary.sequence)))
        return Boolean(
          row &&
            row.backend === expected &&
            row.width > 0 &&
            row.height > 0 &&
            (row.backend === 'webgpu'
              ? row.configured && row.acquired > 0 && row.submits > 0
              : row.defaultDraws > 0) &&
            /Actual\s/.test(text) &&
            (classic ? /Shader time/.test(text) : /frame\s*\d+/.test(text)) &&
            (classic || (receipt && Number.isFinite(receipt.sequence))) &&
            fresh &&
            !/loading.*HDR|HDR.*loading/i.test(stateText) &&
            (allowAlerts || !document.querySelector('[role="alert"]'))
        )
      },
      { key: probeKey, kind, expected, allowAlerts, boundary }
    )
    return observe(tab)
  }
  async function mutate(tab, action, expected = actualBackend) {
    await protocol(
      () => tab.evaluate((key) => window[key].armAction(), probeKey),
      'evaluate'
    )
    let boundary,
      actionError,
      actionFailed = false
    try {
      await action()
    } catch (error) {
      actionError = error
      actionFailed = true
      await firstError(pageOwners.get(tab), error)
    }
    try {
      boundary = await protocol(
        () => tab.evaluate((key) => window[key].finishAction(), probeKey),
        'evaluate'
      )
    } catch (error) {
      if (!actionFailed) throw error
      report.errors.push({
        stage: 'action-boundary-cleanup',
        message: message(error),
      })
      throw actionError
    }
    if (actionFailed) throw actionError
    const value = await ready(tab, expected, false, boundary)
    const firstCompletedReceipt = await protocol(
      () => tab.evaluate((key) => window[key].firstActionReceipt(), probeKey),
      'evaluate'
    )
    return { ...value, actionBoundary: boundary, firstCompletedReceipt }
  }
  async function selectScene(tab, locator, value, expected = actualBackend) {
    if ((await protocol(() => locator.inputValue(), 'inputValue')) === value)
      return ready(tab, expected)
    return mutate(
      tab,
      () => protocol(() => locator.selectOption(value), 'selectOption'),
      expected
    )
  }
  function studioURL(value = base.href) {
    const url = new URL(value)
    if (kind === 'nuxt') {
      // These are the journal's public request-local SSR route controls.
      url.searchParams.set('lane', 'modern')
      url.searchParams.set(
        'backend',
        actualBackend === 'webgl2' ? 'webgl2' : 'auto'
      )
    }
    return url
  }
  async function admitMainBackend(tab) {
    // Vue starts in auto, regardless of browser hardware. Request common GL
    // through its real UI BEFORE waiting for a GL frame. Nuxt also exposes the
    // same control; its SSR URL above seeds it before hydration can begin.
    return selectScene(
      tab,
      label(tab, 'Requested backend'),
      actualBackend === 'webgl2' ? 'webgl2' : 'auto',
      actualBackend
    )
  }
  async function open(tab, url = base.href) {
    await checkpoint('navigating', pageOwners.get(tab)?.row)
    const response = await protocol(
      () => tab.goto(studioURL(url).href, { waitUntil: 'domcontentloaded' }),
      'goto'
    )
    if (!response?.ok())
      throw Error('Studio document failed: ' + response?.status())
    const value = await admitMainBackend(tab)
    await checkpoint('fixture-booted', pageOwners.get(tab)?.row)
    return value
  }
  async function extras(tab, section) {
    const summary = tab.locator('summary').filter({
      hasText: section === 'time' ? 'Time, loops' : 'Camera, deformation',
    })
    if (
      !(await protocol(
        () => summary.evaluate((node) => node.parentElement.open),
        'evaluate'
      ))
    )
      await protocol(() => summary.click(), 'click')
  }
  async function number(tab, name, value) {
    const input = label(tab, name)
    if (
      Number(await protocol(() => input.inputValue(), 'inputValue')) === value
    )
      return ready(tab)
    return mutate(tab, async () => {
      if (
        (await protocol(() => input.getAttribute('type'), 'getAttribute')) ===
        'range'
      ) {
        await protocol(() => input.focus(), 'focus')
        await protocol(() => input.press('Home'), 'press')
        const bounds = await protocol(
          () =>
            input.evaluate((node) => ({
              min: Number(node.min),
              step: Number(node.step || 1),
            })),
          'evaluate'
        )
        const steps = Math.round((value - bounds.min) / bounds.step)
        if (steps < 0 || steps > 600)
          throw Error('Keyboard range outside bounded supported steps: ' + name)
        for (let index = 0; index < steps; index++)
          await protocol(() => input.press('ArrowRight'), 'press')
      } else {
        await protocol(() => input.fill(String(value)), 'fill')
        await protocol(() => input.press('Tab'), 'press')
      }
    })
  }
  async function freeze(tab, time = 1.25, materialTime = time) {
    // A raw seek and its expected rendered phase differ under loop/range projection.
    if (
      !(await protocol(
        () => label(tab, 'Pause animation').isChecked(),
        'isChecked'
      ))
    )
      await mutate(tab, () =>
        protocol(
          () => label(tab, 'Pause animation').setChecked(true),
          'setChecked'
        )
      )
    await extras(tab, 'time')
    await number(tab, 'Seek shader time', time)
    await ready(tab)
    await protocol(() => tab.waitForTimeout(450), 'waitForTimeout')
    await until(
      tab,
      ({ kind, time }) => {
        const text =
          document.querySelector(
            kind === 'nuxt' ? '.journal-native-observations' : '.palette-status'
          )?.textContent ?? ''
        const match = text.match(/Shader time\s*([\d.-]+)/)
        return match && Math.abs(Number(match[1]) - time) <= 0.002
      },
      { kind, time: materialTime }
    )
    return observe(tab)
  }
  // Palette uniforms are not exposed here: compare only real, joined native
  // surfaces under the same explicit neutral recipe, phase, camera and DPR.
  async function paletteProvenanceProof(tab, row, queryEdit = false) {
    const names =
      kind === 'nuxt'
        ? ['First', 'Second', 'Third']
        : ['Foundation', 'Counterpoint', 'Highlight']
    const paletteB = ['#ff2040', '#1040ff', '#20ef60']
    const clear = async () => {
      // Vue exposes its clear-optics CTA only in the glass controls, as in
      // the original glass-clear-study case. This selection is real authoring.
      if (kind === 'vue') await selectScene(tab, label(tab, 'Shader'), 'glass')
      return mutate(tab, () =>
        protocol(
          () =>
            tab
              .getByRole('button', {
                name:
                  kind === 'nuxt'
                    ? 'Open the clear optics study ↗'
                    : 'Clear glass study',
                exact: true,
              })
              .click(),
          'click'
        )
      )
    }
    const reset = async () => {
      await mutate(tab, () =>
        protocol(
          () =>
            tab
              .getByRole('button', {
                name: kind === 'nuxt' ? 'Restore this preset' : /^Reset to /,
              })
              .click(),
          'click'
        )
      )
      await freeze(tab)
    }
    const editB = async () => {
      for (let index = 0; index < names.length; index++)
        await mutate(tab, () =>
          protocol(() => label(tab, names[index]).fill(paletteB[index]), 'fill')
        )
    }
    const normalized = async (title) => {
      await selectScene(tab, label(tab, 'Shape'), 'plane')
      // Force a real non-glass study action, even if defaults was selected.
      await selectScene(tab, label(tab, 'Shader'), 'positionMix')
      await selectScene(tab, label(tab, 'Shader'), 'defaults')
      await extras(tab, 'time')
      await protocol(
        () => label(tab, 'Seamless loop').setChecked(false),
        'setChecked'
      )
      await selectScene(tab, label(tab, 'Time range'), 'disabled')
      await selectScene(tab, label(tab, 'Canvas pixel density'), '1')
      await freeze(tab, 0)
      const actual = await settledCameraObservation(tab)
      const pixels = await image(tab, row, title)
      const captured = row.images.at(-1)?.surface?.native
      check(
        row,
        title + ': normalized pixels join the actual completed frame',
        actual.camera &&
          Math.abs(actual.time) < 0.002 &&
          captured?.id === actual.id &&
          captured?.receipt?.generation === actual.generation &&
          captured?.receipt?.sequence === actual.frame &&
          captured?.work === actual.native?.work,
        { actual, captured, resolvedColorUniforms: null }
      )
      return { actual, pixels }
    }
    await reset()
    const a = await normalized('palette-provenance-A')
    await clear()
    if (kind === 'nuxt' && !queryEdit) {
      await mutate(tab, () =>
        protocol(
          () =>
            tab
              .getByRole('button', {
                name: 'Keep this study in the URL',
                exact: true,
              })
              .click(),
          'click'
        )
      )
      const restored = await normalized('palette-clear-shared-restored-A')
      check(
        row,
        'Sharing an unchanged clear study restores the original actual palette on non-glass exit',
        restored.actual.camera === a.actual.camera &&
          restored.actual.width === a.actual.width &&
          restored.actual.height === a.actual.height &&
          difference(a.pixels, restored.pixels) < 0.05,
        {
          before: a.actual,
          restored: restored.actual,
          pixelDifference: difference(a.pixels, restored.pixels),
          resolvedColorUniforms: null,
        }
      )
    }
    await clear()
    await editB()
    const b = await normalized('palette-provenance-user-B-reference')
    await reset()
    await normalized('palette-provenance-reset-A')
    await clear()
    if (queryEdit) {
      await extras(tab, 'time')
      await protocol(
        () =>
          label(tab, 'Customizer URL or query').fill(
            'color1=%23ff2040&color2=%231040ff&color3=%2320ef60'
          ),
        'fill'
      )
      await selectScene(tab, label(tab, 'Settings authority'), 'query')
    } else await editB()
    await clear()
    const restored = await normalized('palette-repeated-clear-restored-B')
    check(
      row,
      'A → clear → ' +
        (queryEdit ? 'query palette B' : 'user palette B') +
        ' → clear → non-glass restores actual B, not stale A',
      restored.actual.camera === b.actual.camera &&
        restored.actual.width === b.actual.width &&
        restored.actual.height === b.actual.height &&
        difference(b.pixels, restored.pixels) < 0.05 &&
        difference(a.pixels, restored.pixels) > 0.15,
      {
        reference: b.actual,
        restored: restored.actual,
        restoredPixelDifference: difference(b.pixels, restored.pixels),
        originalPalettePixelDifference: difference(a.pixels, restored.pixels),
        resolvedColorUniforms: null,
      }
    )
  }
  async function captureOriginal(operation, row, evidence, path, collection) {
    const record = rowOwners.get(row)
    return bounded(
      () =>
        Promise.resolve()
          .then(operation)
          .then((bytes) => {
            // Retain the actual PNG path/receipt before decoding or native inspection can stall.
            evidence.bytes = bytes.length
            const original = {
              case: row.name,
              ...evidence,
              ...(path ? { path } : {}),
              label: evidence.title,
              framework: 'vue',
              kind,
              backendCell: actualBackend,
              rubric: 'studio-native-visual-rubric-v1',
              ...(path ? {} : { pngBase64: bytes.toString('base64') }),
            }
            row[collection] ??= []
            row[collection].push(evidence)
            record.originals.push(original)
            if (path) report.captures.push(original)
            captureBytes += bytes.length
            if (captureBytes > maxEvidenceBytes)
              throw Error('Screenshot evidence exceeds 64 MiB bound')
            return { bytes, original }
          }),
      'original PNG capture',
      { record }
    )
  }
  async function image(
    tab,
    row,
    title,
    target = mainCanvas(tab),
    save = true,
    provePixels = true
  ) {
    await protocol(
      () => target.scrollIntoViewIfNeeded(),
      'scrollIntoViewIfNeeded'
    )
    const box = await protocol(() => target.boundingBox(), 'boundingBox')
    if (
      !box ||
      box.width < 1 ||
      box.height < 1 ||
      box.width * box.height > 3 * 1024 * 1024
    )
      throw Error('Native screenshot surface outside bounded pixel budget')
    if (
      captureBytes +
        Math.ceil(box.width) * Math.ceil(box.height) * 4 +
        1048576 >
      maxEvidenceBytes
    )
      throw Error('Insufficient remaining bounded screenshot evidence capacity')
    const path =
      captureDirectory && save
        ? captureDirectory.replace(/\/$/, '') +
          '/' +
          kind +
          '-' +
          actualBackend +
          '-' +
          row.name +
          '-' +
          String(++captureIndex).padStart(3, '0') +
          '-' +
          title.replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 48) +
          '.png'
        : undefined
    const evidence = { title, box, viewport: tab.viewportSize() }
    const { bytes, original } = await captureOriginal(
      () =>
        target.screenshot({
          type: 'png',
          scale: 'css',
          timeout: timeoutMs,
          ...(path ? { path } : {}),
        }),
      row,
      evidence,
      path,
      'images'
    )
    const pixels = await protocol(
      () =>
        tab.evaluate(async (bytes) => {
          const bitmap = await createImageBitmap(
            new Blob([new Uint8Array(bytes)], { type: 'image/png' })
          )
          const canvas = new OffscreenCanvas(48, 48),
            context = canvas.getContext('2d', { willReadFrequently: true })
          if (!context) throw Error('Screenshot decoder has no real 2D API')
          context.drawImage(bitmap, 0, 0, 48, 48)
          const data = context.getImageData(0, 0, 48, 48).data
          bitmap.close()
          let sum = 0,
            hash = 2166136261,
            opaque = 0
          const sums = [0, 0, 0],
            squares = [0, 0, 0]
          const rgb = []
          for (let index = 0; index < data.length; index += 4) {
            opaque += data[index + 3] > 0 ? 1 : 0
            for (let channel = 0; channel < 3; channel++) {
              const value = data[index + channel]
              rgb.push(value)
              sum += value
              sums[channel] += value
              squares[channel] += value * value
              hash = Math.imul(hash ^ value, 16777619) >>> 0
            }
          }
          const mean = sum / rgb.length
          const count = data.length / 4
          const variance =
            squares.reduce(
              (total, value, channel) =>
                total + value / count - (sums[channel] / count) ** 2,
              0
            ) / 3
          return { hash, mean, variance, opaque, rgb }
        }, Array.from(bytes)),
      'evaluate'
    )
    Object.assign(evidence, {
      hash: pixels.hash,
      mean: pixels.mean,
      variance: pixels.variance,
    })
    Object.assign(original, evidence)
    const surface = await protocol(
      () =>
        target.evaluate((node, key) => {
          const canvas =
            node instanceof HTMLCanvasElement
              ? node
              : node.querySelector('canvas')
          const probe = window[key]?.snapshot(),
            id = canvas && window[key]?.id(canvas)
          const copy =
            probe?.copies.filter((value) => value.destination === id).at(-1) ??
            null
          return {
            id: id ?? null,
            native: probe?.records.find((value) => value.id === id) ?? null,
            copy,
            original: copy
              ? probe?.records.find((value) => value.id === copy.source) ?? null
              : null,
            observedText:
              document
                .querySelector('.palette-status, .journal-native-observations')
                ?.textContent?.replace(/\s+/g, ' ')
                .trim()
                .slice(0, 2000) ?? null,
          }
        }, probeKey),
      'evaluate'
    )
    evidence.surface = surface
    original.surface = surface
    if (provePixels)
      check(
        row,
        title + ': actual surface has opaque spatially varied pixels',
        pixels.opaque > 0 && pixels.variance > 0.3,
        evidence
      )
    return pixels
  }
  async function viewportImage(tab, row, title) {
    const viewport = tab.viewportSize()
    if (
      !viewport ||
      viewport.width * viewport.height > 3 * 1024 * 1024 ||
      captureBytes + viewport.width * viewport.height * 4 + 1048576 >
        maxEvidenceBytes
    )
      throw Error('Viewport capture exceeds bounded screenshot capacity')
    const path = captureDirectory
      ? captureDirectory.replace(/\/$/, '') +
        '/' +
        kind +
        '-' +
        actualBackend +
        '-' +
        row.name +
        '-' +
        String(++captureIndex).padStart(3, '0') +
        '-' +
        title.replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 48) +
        '.png'
      : undefined
    const evidence = {
      case: row.name,
      title,
      label: title,
      viewport,
      rubric: 'studio-native-visual-rubric-v1',
      framework: 'vue',
      kind,
      backendCell: actualBackend,
    }
    await captureOriginal(
      () =>
        tab.screenshot({
          fullPage: false,
          scale: 'css',
          type: 'png',
          timeout: timeoutMs,
          ...(path ? { path } : {}),
        }),
      row,
      evidence,
      path,
      'viewports'
    )
  }
  function difference(a, b) {
    return (
      a.rgb.reduce(
        (sum, value, index) => sum + Math.abs(value - b.rgb[index]),
        0
      ) / a.rgb.length
    )
  }
  function nativeCheck(row, value, expected = actualBackend, classic = false) {
    check(
      row,
      'Initialized native context performs real selected-output work',
      value.native?.backend === expected &&
        value.width > 0 &&
        value.height > 0 &&
        (value.native?.backend === 'webgpu'
          ? value.native.configured &&
            value.native.acquired > 0 &&
            value.native.submits > 0
          : value.native.defaultDraws > 0),
      {
        expectedBackend: expected,
        backend: value.backend,
        native: value.native,
        frame: value.frame,
        generation: value.generation,
        time: value.time,
        camera: value.camera,
        material: value.material,
      }
    )
    check(
      row,
      classic
        ? 'Classic material is observed independently of modern backend claims'
        : 'Real final-frame observation exposes a node material and finite shader time',
      Boolean(
        value.material &&
          (classic
            ? !/NodeMaterial/.test(value.material)
            : /NodeMaterial/.test(value.material))
      ) &&
        Number.isFinite(value.time) &&
        Boolean(value.camera) &&
        (classic ? value.native?.work > 0 : value.frame > 0),
      {
        material: value.material,
        time: value.time,
        frame: value.frame,
        camera: value.camera,
      }
    )
    check(
      row,
      'Native observer records no instrumentation/device errors',
      value.probe?.errors.length === 0,
      value.probe?.errors
    )
  }
  async function sourceSnapshot(tab) {
    return protocol(
      () =>
        tab.evaluate((key) => {
          const desk = document.querySelector('.source-desk'),
            probe = window[key]?.snapshot()
          const canvases = [
            ...(desk?.querySelectorAll('.source-views canvas') ?? []),
          ]
          const ids = canvases.map((canvas) => window[key]?.id(canvas) ?? null)
          const copies =
            probe?.copies.filter((copy) => ids.includes(copy.destination)) ?? []
          const text =
            desk
              ?.querySelector('.source-observations')
              ?.textContent?.replace(/\s+/g, ' ')
              .trim() ?? ''
          const match = text.match(/observed shader time\s*([\d.-]+)/)
          const bindingState = text.match(
            /Binding\s+([AB])\s*·\s*Core\s+([a-z]+)\s*\/\s*(\d+)/
          )
          return {
            ids,
            copies,
            // Unlike `copies`, this actual drawImage sequence remains observable
            // after the current Views have been removed from the DOM.
            copySequence: probe?.copies.at(-1)?.sequence ?? null,
            copySequenceScope: 'owned-page-native-to-2d',
            mainCanvasId: (() => {
              const main = document.querySelector(
                '.palette-preview canvas, .journal-preview canvas'
              )
              return main ? window[key]?.id(main) ?? null : null
            })(),
            binding: bindingState?.[1] ?? null,
            coreState: bindingState?.[2] ?? null,
            sourceGeneration: bindingState ? Number(bindingState[3]) : null,
            text,
            time: match ? Number(match[1]) : null,
            records: probe?.records ?? [],
            errors: probe?.errors ?? [],
            sizes: canvases.map((canvas) => ({
              width: canvas.width,
              height: canvas.height,
            })),
          }
        }, probeKey),
      'evaluate'
    )
  }
  async function sourceReady(tab, binding = 'A') {
    await protocol(
      () => sourceDesk(tab).scrollIntoViewIfNeeded(),
      'scrollIntoViewIfNeeded'
    )
    await until(
      tab,
      ({ key, binding }) => {
        const desk = document.querySelector('.source-desk'),
          probe = window[key]?.snapshot()
        const text =
          desk?.querySelector('.source-observations')?.textContent ?? ''
        const canvases = [
          ...(desk?.querySelectorAll('.source-views canvas') ?? []),
        ]
        return (
          text.includes('Binding ' + binding) &&
          /Core ready/.test(text.replace(/\s+/g, ' ')) &&
          canvases.length > 0 &&
          canvases.every((canvas) => {
            const copy = probe?.copies
              .filter((value) => value.destination === window[key]?.id(canvas))
              .at(-1)
            const original =
              copy && probe?.records.find((value) => value.id === copy.source)
            return (
              copy &&
              copy.sourceWork > 0 &&
              copy.width === canvas.width &&
              copy.height === canvas.height &&
              copy.sourceWidth === original?.width &&
              copy.sourceHeight === original?.height
            )
          }) &&
          !desk.querySelector('[role="alert"]')
        )
      },
      { key: probeKey, binding }
    )
    const value = await sourceSnapshot(tab)
    const originals = [
      ...new Set(
        value.ids.map(
          (id) =>
            value.copies.filter((copy) => copy.destination === id).at(-1)
              ?.source
        )
      ),
    ].map((id) => value.records.find((original) => original.id === id))
    check(
      pageOwners.get(tab).row,
      'Independently auto-requested Source completes on the separately expected initialized backend',
      originals.length > 0 &&
        originals.every(
          (original) =>
            original?.backend === autoExpectedBackend &&
            (original.backend === 'webgpu'
              ? original.configured &&
                original.acquired > 0 &&
                original.submits > 0
              : original.defaultDraws > 0)
        ),
      { expectedBackend: autoExpectedBackend, originals }
    )
    return value
  }
  function cropValid(copy) {
    if (copy.args.length !== 8 || !copy.sourceWidth || !copy.sourceHeight)
      return false
    const [sx, sy, sw, sh, dx, dy, dw, dh] = copy.args
    const scale = Math.max(
      copy.width / copy.sourceWidth,
      copy.height / copy.sourceHeight
    )
    const ew = copy.width / scale,
      eh = copy.height / scale
    return (
      Math.abs(sw - ew) < 1 &&
      Math.abs(sh - eh) < 1 &&
      Math.abs(sx - (copy.sourceWidth - ew) / 2) < 1 &&
      Math.abs(sy - (copy.sourceHeight - eh) / 2) < 1 &&
      dx === 0 &&
      dy === 0 &&
      dw === copy.width &&
      dh === copy.height
    )
  }
  async function sourceProof(
    tab,
    row,
    title,
    expectedSize = null,
    afterSequence = null
  ) {
    await sourceReady(tab)
    if (expectedSize !== null || afterSequence !== null) {
      await until(
        tab,
        ({ key, expectedSize, afterSequence }) => {
          const probe = window[key]?.snapshot()
          const canvases = [
            ...document.querySelectorAll('.source-views canvas'),
          ]
          return (
            canvases.length === 2 &&
            canvases.every((canvas) => {
              const copy = probe?.copies
                .filter(
                  (value) => value.destination === window[key]?.id(canvas)
                )
                .at(-1)
              return (
                copy &&
                copy.width === canvas.width &&
                copy.height === canvas.height &&
                (expectedSize === null ||
                  (copy.sourceWidth === expectedSize &&
                    copy.sourceHeight === expectedSize)) &&
                (afterSequence === null || copy.sequence > afterSequence)
              )
            })
          )
        },
        { key: probeKey, expectedSize, afterSequence }
      )
    }
    const value = await sourceSnapshot(tab)
    const last = value.ids.map((id) =>
      value.copies.filter((copy) => copy.destination === id).at(-1)
    )
    const original =
      last[0] && value.records.find((record) => record.id === last[0].source)
    check(
      row,
      title + ': two real 2D copies share exactly one native original',
      last.length === 2 &&
        last.every(
          (copy) =>
            copy &&
            copy.source === last[0].source &&
            copy.sourceWork > 0 &&
            copy.sourceWork === last[0].sourceWork
        ) &&
        original?.backend === autoExpectedBackend &&
        original.work > 0,
      { copies: last, original }
    )
    check(
      row,
      title + ': cover crop follows actual physical source and View rasters',
      last.length === 2 &&
        last.every((copy) => copy && cropValid(copy)) &&
        (last[0].args[2] !== last[1].args[2] ||
          last[0].args[3] !== last[1].args[3]),
      last
    )
    for (const name of [
      'Landscape View of the shared Source',
      'Portrait View of the shared Source',
    ])
      await image(
        tab,
        row,
        title + '-' + name.split(' ')[0].toLowerCase(),
        tab.getByRole('img', { name, exact: true })
      )
    return { ...value, original }
  }
  async function closeOwned(tab) {
    if (!tab || !owned.has(tab)) return
    const record = pageOwners.get(tab)
    record?.closingPages.add(tab)
    await checkpoint('page-close-started', record?.row)
    try {
      if (!tab.isClosed())
        await bounded(
          () => tab.close({ runBeforeUnload: false }),
          'close owned page',
          {
            cleanup: true,
            record,
          }
        )
      if (!tab.isClosed())
        throw operationError(
          'cleanup-unverified',
          'Owned page close did not confirm closure'
        )
    } catch (error) {
      if (record) record.unverified = true
      throw error
    } finally {
      if (tab.isClosed()) owned.delete(tab)
    }
  }
  function cleanupFailure(record, stage, error) {
    const value = {
      case: record.row.name,
      stage,
      message: message(error),
      error: errorFact(error),
    }
    record.row.errors.push(value)
    report.errors.push(value)
    report.failures.push(value)
    firstError(record, error)
  }
  async function settlePending(record) {
    const pending = [...record.pending.keys()]
    if (!pending.length) return
    try {
      await bounded(
        () => Promise.allSettled(pending),
        'settle original owned operations',
        {
          cleanup: true,
          record: null,
        }
      )
    } catch (error) {
      record.unverified = true
      cleanupFailure(record, 'original-operation-settlement', error)
    }
  }
  async function routeOwned(tab, pattern, handler) {
    const record = pageOwners.get(tab)
    await protocol(
      () =>
        tab.route(pattern, (route) => {
          const pending = {
            label: 'original owned route handler',
            state: 'pending',
          }
          const task = Promise.resolve().then(() =>
            handler(route, (operation, label) =>
              protocol(operation, label, record)
            )
          )
          record.pending.set(task, pending)
          task.then(
            () => {
              record.pending.delete(task)
            },
            (error) => {
              record.pending.delete(task)
              if (!record.finalized)
                cleanupFailure(record, 'owned-route-handler', error)
            }
          )
          return task
        }),
      'route',
      record
    )
    record.routes.push([tab, pattern])
  }
  function ownedSSRResponse(route, record) {
    const acquisition = {
      state: 'pending',
      response: null,
      retire: false,
      promise: null,
      disposalPromise: null,
      disposalWait: null,
    }
    record.responses.add(acquisition)
    acquisition.dispose = async () => {
      acquisition.retire = true
      if (!acquisition.response) return
      if (!acquisition.disposalPromise) {
        acquisition.state = 'disposing'
        acquisition.disposalPromise = Promise.resolve()
          .then(() => acquisition.response.dispose())
          .then(
            () => {
              acquisition.state = 'disposed'
            },
            (error) => {
              acquisition.state = 'unverified'
              acquisition.disposalError = errorFact(error)
              throw error
            }
          )
        acquisition.disposalPromise.catch(() => {})
      }
      acquisition.disposalWait ??= bounded(
        () => acquisition.disposalPromise,
        'dispose original SSR APIResponse',
        { cleanup: true, record }
      )
      return acquisition.disposalWait
    }
    // Own the original acquisition before its deadline race, including late success.
    acquisition.promise = Promise.resolve()
      .then(() => {
        if (
          acquisition.retire ||
          record.cancelled ||
          record.cleaning ||
          record.finalized ||
          cleaningUp ||
          options.signal?.aborted
        )
          throw (
            record.cancelReason ??
            operationError(
              'qualification-aborted',
              'Original SSR response acquisition was interrupted'
            )
          )
        return route.fetch({
          timeout: timeoutMs,
          maxRetries: 0,
          maxRedirects: 0,
        })
      })
      .then(
        async (response) => {
          acquisition.response = response
          acquisition.state = 'acquired'
          if (
            acquisition.retire ||
            record.cancelled ||
            record.cleaning ||
            record.finalized ||
            cleaningUp ||
            options.signal?.aborted
          ) {
            await acquisition.dispose()
            throw (
              record.cancelReason ??
              operationError(
                'late-response-acquisition',
                'Late original SSR APIResponse was disposed'
              )
            )
          }
          return response
        },
        (error) => {
          acquisition.state = 'rejected'
          acquisition.error = errorFact(error)
          throw error
        }
      )
    acquisition.promise.catch(() => {})
    return acquisition
  }
  function holdNuxtHydrationMarkup(html, origin, token) {
    const pieces = [],
      scripts = [],
      insertions = []
    const space = (character) => /[\t\n\f\r ]/.test(character)
    function tagEnd(start) {
      let quote = null
      for (let index = start; index < html.length; index++) {
        const character = html[index]
        if (quote) {
          if (character === quote) quote = null
        } else if (character === '"' || character === "'") quote = character
        else if (character === '>') return index + 1
      }
      throw Error('Unterminated original SSR HTML tag')
    }
    function attributes(start, end) {
      const values = Object.create(null)
      let index = start
      while (index < end - 1) {
        while (index < end - 1 && (space(html[index]) || html[index] === '/'))
          index++
        const nameStart = index
        while (
          index < end - 1 &&
          !space(html[index]) &&
          !['=', '/', '>', '"', "'"].includes(html[index])
        )
          index++
        if (nameStart === index) break
        const name = html.slice(nameStart, index).toLowerCase()
        while (index < end - 1 && space(html[index])) index++
        let value = ''
        if (html[index] === '=') {
          index++
          while (index < end - 1 && space(html[index])) index++
          const quote =
            html[index] === '"' || html[index] === "'" ? html[index++] : null
          const valueStart = index
          if (quote) {
            while (index < end - 1 && html[index] !== quote) index++
            value = html.slice(valueStart, index++)
          } else {
            while (
              index < end - 1 &&
              !space(html[index]) &&
              html[index] !== '>'
            )
              index++
            value = html.slice(valueStart, index)
          }
        }
        if (!(name in values)) values[name] = value
      }
      return values
    }
    let cursor = 0,
      copied = 0,
      inserted = 0
    while (cursor < html.length) {
      const start = html.indexOf('<', cursor)
      if (start < 0) break
      if (html.startsWith('<!--', start)) {
        const end = html.indexOf('-->', start + 4)
        cursor = end < 0 ? html.length : end + 3
        continue
      }
      if (html.startsWith('<![CDATA[', start)) {
        const end = html.indexOf(']]>', start + 9)
        cursor = end < 0 ? html.length : end + 3
        continue
      }
      const opening = /^<([a-z][a-z0-9:-]*)(?=[\t\n\f\r />])/i.exec(
        html.slice(start)
      )
      if (!opening) {
        cursor = start + 1
        continue
      }
      const name = opening[1].toLowerCase()
      const nameEnd = start + 1 + opening[1].length
      const end = tagEnd(nameEnd)
      if (name === 'script') {
        const values = attributes(nameEnd, end)
        if (values.src) {
          const url = new URL(values.src, origin)
          if (
            url.origin === new URL(origin).origin &&
            url.pathname.includes('/_nuxt/') &&
            /\.m?js$/i.test(url.pathname)
          ) {
            if (
              scripts.length >= 128 ||
              url.href.length > 2048 ||
              'data-sg-studio-ssr-held' in values
            )
              throw Error(
                'Original Nuxt hydration-script receipt exceeds its bound or was already modified'
              )
            const original = Buffer.from(
              html.slice(start, end),
              'utf8'
            ).toString('base64')
            const injection =
              ' type="application/x-sg-studio-held" data-sg-studio-ssr-held="' +
              token +
              '" data-sg-studio-ssr-original="' +
              original +
              '"'
            insertions.push({ offset: nameEnd + inserted, text: injection })
            inserted += injection.length
            pieces.push(
              html.slice(copied, start),
              html.slice(start, nameEnd) + injection + html.slice(nameEnd, end)
            )
            copied = end
            scripts.push(url.href)
          }
        }
      }
      // Raw-text/RCDATA content is not markup. Do not change script bodies,
      // CSS, inline configuration/payload data, titles, comments or text areas.
      if (
        [
          'script',
          'style',
          'textarea',
          'title',
          'xmp',
          'iframe',
          'noembed',
          'noframes',
          'noscript',
        ].includes(name)
      ) {
        const closing = new RegExp('</' + name + '(?=[\\t\\n\\f\\r />])', 'ig')
        closing.lastIndex = end
        const match = closing.exec(html)
        cursor = match ? tagEnd(match.index + name.length + 2) : html.length
      } else cursor = end
    }
    pieces.push(html.slice(copied))
    if (!scripts.length)
      throw Error(
        'Original SSR document contains no matching same-origin Nuxt hydration scripts'
      )
    return { html: pieces.join(''), scripts, insertions }
  }
  let ssrBarrierSequence = 0
  async function hydrationBarrier(tab, row, target, beforeFetch) {
    const record = rowOwners.get(row)
    const token = 'sg-nuxt-ssr-' + String(++ssrBarrierSequence)
    const match = (url) => url.href === target.href
    let receipt = null,
      digestInput = null,
      released = false
    await routeOwned(tab, match, async (route, routeProtocol) => {
      const request = route.request()
      if (
        !request.isNavigationRequest() ||
        request.resourceType() !== 'document' ||
        request.frame() !== tab.mainFrame() ||
        released
      ) {
        await routeProtocol(() => route.continue(), 'continue')
        return
      }
      await beforeFetch(request)
      const acquisition = ownedSSRResponse(route, record)
      try {
        const response = await routeProtocol(
          () => acquisition.promise,
          'fetch original SSR document'
        )
        const headers = { ...response.headers() }
        if (!response.ok()) {
          await routeProtocol(() => route.fulfill({ response }), 'fulfill')
          return
        }
        if (
          !/text\/html/i.test(headers['content-type'] ?? '') ||
          Number(headers['content-length'] ?? 0) > 4 * 1024 * 1024
        )
          throw Error('Original SSR response is not bounded HTML')
        const body = await routeProtocol(
          () => response.body(),
          'read original SSR body'
        )
        if (!ArrayBuffer.isView(body) || body.byteLength > 4 * 1024 * 1024)
          throw Error('Original SSR HTML exceeds the 4 MiB body bound')
        const originalBytes = Buffer.from(
          body.buffer,
          body.byteOffset,
          body.byteLength
        )
        const originalHTML = originalBytes.toString('utf8')
        if (!originalBytes.equals(Buffer.from(originalHTML, 'utf8')))
          throw Error(
            'Original SSR body is not losslessly representable as UTF-8'
          )
        const held = holdNuxtHydrationMarkup(originalHTML, target.href, token)
        let normalized = held.html
        for (const insertion of [...held.insertions].reverse()) {
          if (
            normalized.slice(
              insertion.offset,
              insertion.offset + insertion.text.length
            ) !== insertion.text
          )
            throw Error(
              'SSR normalization did not match its exact inserted attributes'
            )
          normalized =
            normalized.slice(0, insertion.offset) +
            normalized.slice(insertion.offset + insertion.text.length)
        }
        if (normalized !== originalHTML)
          throw Error(
            'SSR execution barrier changed non-barrier original document bytes'
          )
        const originalBase64 = originalBytes.toString('base64')
        if (captureBytes + originalBase64.length > maxEvidenceBytes)
          throw Error('Original SSR document evidence exceeds the 64 MiB bound')
        captureBytes += originalBase64.length
        const barrierBytes = Buffer.from(held.html, 'utf8')
        digestInput = {
          original: originalBase64,
          barrier: barrierBytes.toString('base64'),
          normalized: Buffer.from(normalized, 'utf8').toString('base64'),
        }
        receipt = {
          url: target.href,
          originalStatus: response.status(),
          originalHTTPBody: {
            encoding: 'base64 of original APIResponse.body() bytes',
            bytes: originalBytes.length,
            base64: originalBase64,
            sha256: null,
          },
          barrierDocument: { bytes: barrierBytes.length, sha256: null },
          bodyComparison: null,
          heldScripts: held.scripts,
          restoredScripts: null,
          boundary:
            'Only exact inserted external-script execution attributes differ; original body, inline payload/configuration, CSS, fonts and preloads are unchanged',
        }
        row.ssrDocuments ??= []
        row.ssrDocuments.push(receipt)
        delete headers['content-length']
        delete headers['content-encoding']
        delete headers['transfer-encoding']
        await routeProtocol(
          () => route.fulfill({ response, headers, body: held.html }),
          'fulfill'
        )
      } finally {
        await acquisition.dispose()
      }
    })
    return {
      async verify() {
        if (!receipt || !digestInput)
          throw Error('Original SSR document provenance was not acquired')
        const hashes = await protocol(
          () =>
            tab.evaluate(
              async ({ input, token }) => {
                if (typeof crypto?.subtle?.digest !== 'function')
                  throw Error('Native SHA-256 digest capability is unavailable')
                const digest = async (base64) => {
                  const bytes = Uint8Array.from(atob(base64), (character) =>
                    character.charCodeAt(0)
                  )
                  const value = await crypto.subtle.digest('SHA-256', bytes)
                  return Array.from(new Uint8Array(value), (byte) =>
                    byte.toString(16).padStart(2, '0')
                  ).join('')
                }
                const [original, barrier, normalized] = await Promise.all([
                  digest(input.original),
                  digest(input.barrier),
                  digest(input.normalized),
                ])
                return {
                  original,
                  barrier,
                  normalized,
                  heldScriptCount: [
                    ...document.querySelectorAll(
                      'script[data-sg-studio-ssr-held]'
                    ),
                  ].filter(
                    (script) =>
                      script.getAttribute('data-sg-studio-ssr-held') === token
                  ).length,
                  documentReadyState: document.readyState,
                  fontStatus: document.fonts.status,
                }
              },
              { input: digestInput, token }
            ),
          'verify original SSR document SHA-256'
        )
        receipt.originalHTTPBody.sha256 = hashes.original
        receipt.barrierDocument.sha256 = hashes.barrier
        receipt.bodyComparison = {
          identical: hashes.original === hashes.normalized,
          normalizedSHA256: hashes.normalized,
          normalization:
            'Remove only the exact recorded inserted type/data-sg-studio-ssr-* attribute strings in reverse insertion order',
        }
        receipt.documentReadyState = hashes.documentReadyState
        receipt.fontStatusBeforeCapture = hashes.fontStatus
        if (
          !receipt.bodyComparison.identical ||
          hashes.original === hashes.barrier ||
          hashes.heldScriptCount !== receipt.heldScripts.length ||
          hashes.documentReadyState !== 'complete'
        )
          throw Error(
            'Original SSR body or its controlled hydration barrier was not preserved'
          )
        digestInput = null
        return {
          url: target.href,
          originalSHA256: hashes.original,
          barrierSHA256: hashes.barrier,
          bodyComparison: receipt.bodyComparison,
          heldScripts: receipt.heldScripts,
          documentReadyState: hashes.documentReadyState,
          fontStatusBeforeCapture: hashes.fontStatus,
        }
      },
      async release() {
        if (
          record.cancelled ||
          record.cleaning ||
          record.finalized ||
          options.signal?.aborted
        )
          throw (
            record.cancelReason ??
            operationError(
              'qualification-aborted',
              'SSR hydration restoration interrupted'
            )
          )
        if (released)
          throw Error('Original hydration scripts cannot be restored twice')
        released = true
        const restored = await protocol(
          () =>
            tab.evaluate((token) => {
              const scripts = [
                ...document.querySelectorAll('script[data-sg-studio-ssr-held]'),
              ].filter(
                (script) =>
                  script.getAttribute('data-sg-studio-ssr-held') === token
              )
              const urls = []
              for (const held of scripts) {
                const encoded = held.getAttribute('data-sg-studio-ssr-original')
                if (!encoded)
                  throw Error('Missing original hydration script attributes')
                const originalTag = new TextDecoder().decode(
                  Uint8Array.from(atob(encoded), (character) =>
                    character.charCodeAt(0)
                  )
                )
                const original = new DOMParser()
                  .parseFromString(originalTag + '</script>', 'text/html')
                  .querySelector('script')
                if (!original)
                  throw Error('Original hydration script could not be restored')
                const script = document.createElement('script')
                if (!original.hasAttribute('async')) script.async = false
                for (const attribute of original.attributes)
                  script.setAttribute(
                    attribute.name,
                    attribute.name === 'nonce'
                      ? original.nonce
                      : attribute.value
                  )
                const attrs = (element) =>
                  [...element.attributes].map((attribute) => [
                    attribute.name,
                    attribute.name === 'nonce'
                      ? element.nonce
                      : attribute.value,
                  ])
                if (
                  JSON.stringify(attrs(script)) !==
                    JSON.stringify(attrs(original)) ||
                  script.type !== original.type ||
                  script.async !== original.hasAttribute('async') ||
                  script.defer !== original.defer
                )
                  throw Error(
                    'Original script attributes or execution ordering were not preserved'
                  )
                script.textContent = held.textContent
                urls.push(
                  new URL(original.getAttribute('src'), document.baseURI).href
                )
                held.replaceWith(script)
              }
              return { count: scripts.length, urls }
            }, token),
          'restore original Nuxt hydration scripts once'
        )
        if (
          !receipt ||
          restored.count !== receipt.heldScripts.length ||
          JSON.stringify(restored.urls) !== JSON.stringify(receipt.heldScripts)
        )
          throw Error(
            'Hydration restoration did not preserve every original script URL'
          )
        receipt.restoredScripts = restored.count
        receipt.restoredURLs = restored.urls
        receipt.restoration =
          'Once, original DOM order, exact original attributes/URLs and async/defer flags'
      },
      async dispose() {
        await protocol(() => tab.unroute(match), 'unroute')
      },
    }
  }
  async function ssrCase(row) {
    const tabs = [],
      barriers = [],
      names = ['mint', 'mandarin'],
      documents = []
    const record = rowOwners.get(row)
    async function foreground(tab, stage) {
      // Real tab selection keeps native/headful animation frames available to
      // ordinary Playwright stability checks; no scheduler/API is overridden.
      await protocol(() => tab.bringToFront(), 'bringToFront')
      const fact = await protocol(
        () =>
          tab.evaluate(() => ({
            visibilityState: document.visibilityState,
            hasFocus: document.hasFocus(),
          })),
        'evaluate'
      )
      row.foregroundTransitions ??= []
      row.foregroundTransitions.push({ stage, ...fact })
      check(
        row,
        'Owned SSR tab is visible before ' + stage,
        fact.visibilityState === 'visible',
        fact
      )
    }
    let releaseDocuments
    const bothDocuments = new Promise((resolve) => {
      releaseDocuments = resolve
    })
    try {
      // Prepare both owned pages before issuing either original SSR request.
      for (const name of names) {
        const tab = await makePage(row)
        tabs.push(tab)
        const target = studioURL()
        target.searchParams.set('preset', name)
        barriers.push(
          await hydrationBarrier(tab, row, target, async (request) => {
            documents.push({ name, url: request.url(), observedAt: Date.now() })
            if (documents.length === names.length) releaseDocuments()
            await protocol(
              () => bothDocuments,
              'both original SSR document requests arrive',
              record
            )
          })
        )
      }
      await checkpoint('navigating', row)
      row.pendingNavigations = tabs.map((tab, index) => {
        const url = studioURL()
        url.searchParams.set('preset', names[index])
        // Inert external execution attributes do not hold DCL/load or fonts.
        const navigation = protocol(
          () => tab.goto(url.href, { waitUntil: 'load' }),
          'goto'
        )
        navigation.catch(() => {})
        return navigation
      })
      await bounded(
        () => bothDocuments,
        'observe both co-issued original SSR requests'
      )
      check(
        row,
        'Both original SSR document requests are pending before either is forwarded',
        documents.length === 2 &&
          new Set(documents.map((value) => value.name)).size === 2,
        documents
      )
      const responses = await bounded(
        () => Promise.all(row.pendingNavigations),
        'both original inert-document navigations reach natural load'
      )
      check(
        row,
        'Both co-issued original SSR HTTP responses complete successfully',
        responses.every((response) => response?.ok()),
        responses.map((response) => ({
          url: response?.url() ?? null,
          status: response?.status() ?? null,
        }))
      )
      delete row.pendingNavigations
      for (let index = 0; index < tabs.length; index++) {
        const tab = tabs[index],
          name = names[index]
        await foreground(tab, 'server-fallback-' + name)
        const provenance = await barriers[index].verify()
        await protocol(
          () =>
            tab
              .getByRole('heading', { level: 1 })
              .waitFor({ state: 'visible' }),
          'waitFor'
        )
        await protocol(
          () => presetControl(tab).waitFor({ state: 'attached' }),
          'waitFor'
        )
        const facts = {
          preset: await protocol(
            () => presetControl(tab).inputValue(),
            'inputValue'
          ),
          firstColor: await protocol(
            () => label(tab, 'First').inputValue(),
            'inputValue'
          ),
          fallbackCount: await protocol(
            () => tab.locator('[data-journal-palette]').count(),
            'count'
          ),
          canvasCount: await protocol(
            () => tab.locator('canvas').count(),
            'count'
          ),
          native: await protocol(
            () =>
              tab.evaluate((key) => window[key]?.snapshot() ?? null, probeKey),
            'evaluate'
          ),
          provenance,
        }
        check(
          row,
          name +
            ': useful server controls and fallback exist before original hydration scripts execute',
          facts.preset === name &&
            facts.firstColor === (name === 'mint' ? '#94ffd1' : '#ff6a1a') &&
            facts.fallbackCount === 1 &&
            facts.canvasCount === 0 &&
            facts.native !== null &&
            facts.native.records.every((value) => value.work === 0) &&
            facts.native.copies.length === 0,
          facts
        )
        // Default Playwright font readiness remains enabled for the real SSR view.
        await image(tab, row, 'server-fallback-' + name, preview(tab))
      }
      check(
        row,
        'Co-issued original SSR documents retain independent request-local palette state',
        (await protocol(
          () => presetControl(tabs[0]).inputValue(),
          'inputValue'
        )) === 'mint' &&
          (await protocol(
            () => presetControl(tabs[1]).inputValue(),
            'inputValue'
          )) === 'mandarin',
        documents
      )
      for (let index = 0; index < tabs.length; index++) {
        const tab = tabs[index]
        await foreground(tab, 'hydration-' + names[index])
        await barriers[index].release()
        nativeCheck(row, await admitMainBackend(tab))
        await checkpoint('fixture-booted', row)
        await image(
          tab,
          row,
          'hydrated-' +
            (await protocol(
              () => presetControl(tab).inputValue(),
              'inputValue'
            ))
        )
      }
      await foreground(tabs[0], 'hydrated-preset-edit')
      await selectScene(tabs[0], presetControl(tabs[0]), 'pensive')
      await foreground(tabs[1], 'independent-request-inspection')
      check(
        row,
        'A hydrated edit does not mutate another request',
        (await protocol(
          () => presetControl(tabs[1]).inputValue(),
          'inputValue'
        )) === 'mandarin'
      )
      const reload = studioURL()
      reload.searchParams.set('preset', 'mint')
      await checkpoint('navigating', row)
      await foreground(tabs[0], 'new-original-document')
      // Released barriers forward the genuine new document without re-inerting it.
      await protocol(
        () => tabs[0].goto(reload.href, { waitUntil: 'domcontentloaded' }),
        'goto'
      )
      await admitMainBackend(tabs[0])
      check(
        row,
        'A new document starts its own request-local state rather than module-global edited state',
        (await protocol(
          () => presetControl(tabs[0]).inputValue(),
          'inputValue'
        )) === 'mint'
      )
    } catch (error) {
      await firstError(record, error)
      throw error
    } finally {
      releaseDocuments()
      await beginRetirement(record)
      // Never start hydration merely to clean up a cancelled or failed page.
      for (const barrier of barriers) {
        try {
          await barrier.dispose()
        } catch (error) {
          record.unverified = true
          cleanupFailure(record, 'SSR document route release', error)
        }
      }
      for (const tab of tabs) {
        try {
          await closeOwned(tab)
        } catch (error) {
          cleanupFailure(record, 'SSR owned page close', error)
        }
      }
      if (row.pendingNavigations) {
        try {
          await bounded(
            () => Promise.allSettled(row.pendingNavigations),
            'settle original SSR navigations',
            { cleanup: true, record: null }
          )
        } catch (error) {
          record.unverified = true
          cleanupFailure(record, 'SSR navigation settlement', error)
        }
        delete row.pendingNavigations
      }
    }
  }
  try {
    for (const name of selected) {
      if (stopped || options.signal?.aborted) {
        if (options.signal?.aborted) stop(options.signal.reason)
        break
      }
      const row = {
        name,
        status: 'failed',
        checks: [],
        limitations: [],
        errors: [],
        consoleErrorCount: 0,
        firstConsoleError: null,
        expectedErrors: [],
      }
      report.cases.push(row)
      let rejectInterrupt
      const record = {
        row,
        pages: new Set(),
        closingPages: new Set(),
        pending: new Map(),
        responses: new Set(),
        originals: [],
        routes: [],
        listeners: [],
        cleaning: false,
        cancelled: false,
        finalized: false,
        unverified: false,
        interrupted: new Promise((_, reject) => {
          rejectInterrupt = reject
        }),
      }
      record.rejectInterrupt = rejectInterrupt
      record.interrupted.catch(() => {})
      rowOwners.set(row, record)
      activeCase = record
      report.caseCoverage.startedCaseIds.push(name)
      report.caseCoverage.remainingCaseIds = selected.filter(
        (id) => !report.caseCoverage.startedCaseIds.includes(id)
      )
      let tab
      try {
        await checkpoint('case-started', row)
        if (stopped) throw stopReason
        if (name === 'ssr-hydration-isolation') {
          await ssrCase(row)
        } else {
          tab = await makePage(row)
          if (name === 'reduced-motion')
            await protocol(
              () =>
                tab.emulateMedia({
                  reducedMotion: 'reduce',
                  colorScheme: 'dark',
                }),
              'emulateMedia'
            )
          const initial = await open(tab)
          nativeCheck(row, initial)
          if (name === 'initial-output') {
            const a = await image(tab, row, 'original-initial')
            await viewportImage(tab, row, 'original-desktop-viewport')
            await protocol(() => tab.waitForTimeout(650), 'waitForTimeout')
            const b = await image(tab, row, 'original-motion')
            const after = await observe(tab)
            check(
              row,
              'Native work, final frame and shader time advance with visible motion',
              after.native.work > initial.native.work &&
                after.frame > initial.frame &&
                after.time > initial.time &&
                difference(a, b) > 0.15,
              {
                before: initial.time,
                after: after.time,
                pixelDifference: difference(a, b),
              }
            )
          } else if (name.startsWith('preset-')) {
            const preset = presets.find(([key]) => name === 'preset-' + key)
            const values = await protocol(
              () =>
                presetControl(tab)
                  .locator('option')
                  .evaluateAll((nodes) => nodes.map((node) => node.value)),
              'evaluateAll'
            )
            check(
              row,
              'All ten Core presets are reachable through the public selector',
              values.length === 10 &&
                presets.every(([key]) => values.includes(key)),
              values
            )
            await selectScene(tab, presetControl(tab), preset[0])
            await freeze(tab)
            const value = await observe(tab)
            nativeCheck(row, value)
            check(
              row,
              'Public pause and seek establish the same finite 1.25 phase',
              Math.abs(value.time - 1.25) <= 0.002,
              { time: value.time }
            )
            check(
              row,
              'Full preset selection restores its shape and material controls',
              (await protocol(
                () => label(tab, 'Shape').inputValue(),
                'inputValue'
              )) === preset[2] &&
                (await protocol(
                  () => label(tab, 'Shader').inputValue(),
                  'inputValue'
                )) === 'defaults'
            )
            await image(tab, row, 'original-' + preset[0] + '-phase-1-25')
          } else if (name.startsWith('combination-')) {
            const [, shape, shader] = name.split('-')
            await selectScene(tab, label(tab, 'Shape'), shape)
            await selectScene(tab, label(tab, 'Shader'), shader)
            await freeze(tab)
            const value = await observe(tab)
            nativeCheck(row, value)
            check(
              row,
              'Frozen-phase combination has the appropriate actual native material',
              Math.abs(value.time - 1.25) <= 0.002 &&
                (shader === 'glass'
                  ? /PhysicalNodeMaterial/.test(value.material)
                  : /NodeMaterial/.test(value.material)),
              { shape, shader, material: value.material, time: value.time }
            )
            await image(
              tab,
              row,
              'original-' + shape + '-' + shader + '-phase-1-25'
            )
          } else if (name === 'color-query') {
            async function queryStage(title) {
              // Scrolling is an explicit user action, so finish it before joining
              // a quiet completed frame to its public diagnostics and screenshot.
              await protocol(
                () => mainCanvas(tab).scrollIntoViewIfNeeded(),
                'scrollIntoViewIfNeeded'
              )
              const observation = await settledCameraObservation(tab)
              const publicDesk = await protocol(
                () =>
                  studioForm(tab).evaluate((form) => {
                    const controls = [
                      ...form.querySelectorAll('input, select, textarea'),
                    ]
                    if (controls.length > 128)
                      throw Error(
                        'Public editing-desk evidence exceeds its control bound'
                      )
                    return {
                      propsControls: controls
                        .filter((control) => {
                          if (control instanceof HTMLTextAreaElement)
                            return false
                          // Authority/query text choose the layer; they are not the
                          // adopted fallback props whose preservation is being tested.
                          return !(
                            control instanceof HTMLSelectElement &&
                            [...control.options].some(
                              (option) => option.value === 'props'
                            ) &&
                            [...control.options].some(
                              (option) => option.value === 'query'
                            )
                          )
                        })
                        .map((control, index) => ({
                          index,
                          id: control.id,
                          name: control.name,
                          type: control.type,
                          label: [...(control.labels ?? [])]
                            .map((label) =>
                              label.textContent.replace(/\s+/g, ' ').trim()
                            )
                            .join(' / ')
                            .slice(0, 512),
                          value: control.value,
                          checked:
                            control instanceof HTMLInputElement &&
                            ['checkbox', 'radio'].includes(control.type)
                              ? control.checked
                              : null,
                        })),
                    }
                  }),
                'evaluate'
              )
              const speedControl = publicDesk.propsControls.find(
                (control) =>
                  control.id === (kind === 'nuxt' ? 'journal-speed' : 'speed')
              )
              const publicSpeed = speedControl?.value?.trim()
              publicDesk.uSpeed =
                publicSpeed && Number.isFinite(Number(publicSpeed))
                  ? Number(publicSpeed)
                  : null
              publicDesk.paused = await protocol(
                () => label(tab, 'Pause animation').isChecked(),
                'isChecked'
              )
              publicDesk.authority = await protocol(
                () => label(tab, 'Settings authority').inputValue(),
                'inputValue'
              )
              publicDesk.query = await protocol(
                () => label(tab, 'Customizer URL or query').inputValue(),
                'inputValue'
              )
              const completed = {
                id: observation.id,
                backend: observation.backend,
                generation: observation.generation,
                frame: observation.frame,
                time: observation.time,
                camera: observation.camera,
                projectedMaterialTime: Number.isFinite(
                  observation.receipt?.time
                )
                  ? observation.receipt.time
                  : null,
                projectedMaterialTimeSource:
                  'Actual mesh material userData.uTime.value sampled by the completed-frame reporter',
                uSpeed: null,
                cameraSampleFrame: observation.cameraSampleFrame,
                material: observation.material,
                width: observation.width,
                height: observation.height,
                dpr: observation.dpr,
                native: observation.native,
                resolvedMaterialUniforms: null,
                uniformObservability:
                  'Completed-frame material uTime is observed; native uSpeed and other material-uniform values are not exposed by the frozen public/scalar interface',
              }
              const pixels = await image(tab, row, title)
              const captured = row.images.at(-1)?.surface?.native
              check(
                row,
                title + ': pixels join the same quiet native completed frame',
                captured?.id === completed.id &&
                  captured?.receipt?.generation === completed.generation &&
                  captured?.receipt?.sequence === completed.frame &&
                  captured?.work === completed.native?.work,
                { completed, captured }
              )
              const state = { stage: title, publicDesk, completed }
              row.queryStages ??= []
              row.queryStages.push(state)
              return { pixels, state }
            }
            await freeze(tab)
            const before = await image(tab, row, 'before-color')
            const prior = await observe(tab)
            const value = await mutate(tab, () =>
              protocol(
                () =>
                  label(tab, kind === 'nuxt' ? 'First' : 'Foundation').fill(
                    '#00ff40'
                  ),
                'fill'
              )
            )
            const after = await image(tab, row, 'edited-color')
            check(
              row,
              'A user color edit changes actual paused output, not just a requested setting',
              difference(before, after) > 0.15 &&
                Math.abs(value.time - prior.time) < 0.002,
              {
                pixelDifference: difference(before, after),
                before: prior.time,
                after: value.time,
              }
            )
            await extras(tab, 'time')
            await protocol(
              () =>
                label(tab, 'Customizer URL or query').fill(
                  'type=sphere&shader=cosmic&color1=%2300ff40&uTime=2.5&animate=off&grain=off'
                ),
              'fill'
            )
            await selectScene(tab, label(tab, 'Settings authority'), 'query')
            await until(
              tab,
              (kind) => {
                const text =
                  document.querySelector(
                    kind === 'nuxt'
                      ? '.journal-native-observations'
                      : '.palette-status'
                  )?.textContent ?? ''
                const match = text.match(/Shader time\s*([\d.-]+)/)
                return match && Math.abs(Number(match[1]) - 2.5) < 0.002
              },
              kind
            )
            const queryStageResult = await queryStage('resolved-query')
            const query = queryStageResult.state.completed
            const queryPixels = queryStageResult.pixels
            check(
              row,
              'Query authority causally changes observed time and native pixels',
              Math.abs(query.time - 2.5) < 0.002 &&
                difference(after, queryPixels) > 0.15,
              {
                actualTime: query.time,
                pixelDifference: difference(after, queryPixels),
              }
            )
            await extras(tab, 'time')
            await mutate(tab, () =>
              protocol(
                () =>
                  tab
                    .getByRole('button', {
                      name: 'Bring resolved query into editing desk',
                      exact: true,
                    })
                    .click(),
                'click'
              )
            )
            const adoptedStage = await queryStage('adopted-query-props')
            check(
              row,
              'Query adoption preserves the same real paused output and joined camera/material',
              Math.abs(adoptedStage.state.completed.time - query.time) <
                0.002 &&
                adoptedStage.state.completed.camera === query.camera &&
                adoptedStage.state.completed.material === query.material &&
                difference(queryPixels, adoptedStage.pixels) < 0.05,
              {
                query: queryStageResult.state,
                adopted: adoptedStage.state,
                pixelDifference: difference(queryPixels, adoptedStage.pixels),
              }
            )
            check(
              row,
              'Adoption migrates resolved query into editable public controls',
              (await protocol(
                () => label(tab, 'Shape').inputValue(),
                'inputValue'
              )) === 'sphere' &&
                (await protocol(
                  () => label(tab, 'Shader').inputValue(),
                  'inputValue'
                )) === 'cosmic' &&
                (await protocol(
                  () => label(tab, 'Settings authority').inputValue(),
                  'inputValue'
                )) === 'props'
            )
            await extras(tab, 'time')
            await protocol(
              () =>
                label(tab, 'Customizer URL or query').fill(
                  'type=not-a-geometry&uTime=not-a-number&color1=invalid'
                ),
              'fill'
            )
            await selectScene(tab, label(tab, 'Settings authority'), 'query')
            const invalidStage = await queryStage(
              'invalid-query-keeps-resolved-props'
            )
            const invalid = invalidStage.state.completed
            const invalidPixels = invalidStage.pixels
            check(
              row,
              'Invalid query values keep real resolved props without crashing',
              Math.abs(invalid.time - 2.5) < 0.002 &&
                invalid.camera === adoptedStage.state.completed.camera &&
                invalid.material === adoptedStage.state.completed.material &&
                JSON.stringify(invalidStage.state.publicDesk.propsControls) ===
                  JSON.stringify(adoptedStage.state.publicDesk.propsControls) &&
                difference(adoptedStage.pixels, invalidPixels) < 0.05,
              {
                actualTime: invalid.time,
                expected: adoptedStage.state,
                actual: invalidStage.state,
                pixelDifference: difference(adoptedStage.pixels, invalidPixels),
                originalQueryToInvalidPixelDifference: difference(
                  queryPixels,
                  invalidPixels
                ),
              }
            )
            limitation(
              row,
              'Query-stage props evidence is the public editing desk after actual adoption; completed native receipts/public observations prove output, time, camera and material type. Private material-uniform values are not exposed and remain null.'
            )
            await paletteProvenanceProof(tab, row, true)
          } else if (name === 'time-loop-range') {
            // Establish a distinct seed before the explicit seek-to-zero below:
            // leaving an already-zero input unchanged cannot reset elapsed time.
            await freeze(tab)
            await extras(tab, 'time')
            await protocol(
              () => label(tab, 'Seamless loop').setChecked(true),
              'setChecked'
            )
            await number(tab, 'Loop duration', 0.5)
            await number(tab, 'Seek shader time', 0)
            await mutate(tab, () =>
              protocol(
                () => label(tab, 'Pause animation').setChecked(false),
                'setChecked'
              )
            )
            const samples = []
            for (let index = 0; index < 12; index++) {
              await protocol(() => tab.waitForTimeout(140), 'waitForTimeout')
              samples.push((await observe(tab)).time)
            }
            check(
              row,
              'Actual native loop time advances and wraps inside its selected duration',
              samples.every(
                (time) => Number.isFinite(time) && time >= 0 && time <= 0.501
              ) &&
                samples.some(
                  (time, index) => index > 0 && time < samples[index - 1]
                ),
              samples
            )
            await mutate(tab, () =>
              protocol(
                () => label(tab, 'Pause animation').setChecked(true),
                'setChecked'
              )
            )
            await extras(tab, 'time')
            await protocol(
              () => label(tab, 'Seamless loop').setChecked(false),
              'setChecked'
            )
            await protocol(
              () => label(tab, 'Time range').selectOption('enabled'),
              'selectOption'
            )
            await number(tab, 'Range start', 1)
            await number(tab, 'Range end', 1.4)
            await number(tab, 'Seek shader time', 1)
            await mutate(tab, () =>
              protocol(
                () => label(tab, 'Pause animation').setChecked(false),
                'setChecked'
              )
            )
            const ranged = []
            for (let index = 0; index < 10; index++) {
              await protocol(() => tab.waitForTimeout(140), 'waitForTimeout')
              ranged.push((await observe(tab)).time)
            }
            check(
              row,
              'Actual range output stays within both selected boundaries and moves',
              ranged.every(
                (time) =>
                  Number.isFinite(time) && time >= 0.999 && time <= 1.401
              ) && new Set(ranged).size > 1,
              ranged
            )
            await mutate(tab, () =>
              protocol(
                () => label(tab, 'Pause animation').setChecked(true),
                'setChecked'
              )
            )
            await image(tab, row, 'range-final-native-frame')
          } else if (name === 'camera-reset-fov-dpr') {
            // The initial route is an explicit neutral study, not Core Halo.
            // Establish the original recipe through public preset actions.
            await selectScene(tab, presetControl(tab), 'mint')
            await selectScene(tab, presetControl(tab), 'halo')
            await freeze(tab)
            const before = await settledCameraObservation(tab),
              beforePixels = await image(tab, row, 'camera-original')
            const box = await protocol(
              () => mainCanvas(tab).boundingBox(),
              'boundingBox'
            )
            await mutate(tab, async () => {
              await protocol(
                () =>
                  tab.mouse.move(
                    box.x + box.width * 0.5,
                    box.y + box.height * 0.5
                  ),
                'move'
              )
              await protocol(() => tab.mouse.down(), 'down')
              await protocol(
                () =>
                  tab.mouse.move(
                    box.x + box.width * 0.68,
                    box.y + box.height * 0.58,
                    { steps: 12 }
                  ),
                'move'
              )
              await protocol(() => tab.mouse.up(), 'up')
            })
            const dragged = await settledCameraObservation(tab)
            const dragPixels = await image(tab, row, 'camera-drag')
            check(
              row,
              'Pointer orbit changes real camera and physical output while paused',
              dragged.camera !== before.camera &&
                difference(beforePixels, dragPixels) > 0.15,
              {
                before: before.camera,
                after: dragged.camera,
                beforeSampleFrame: before.cameraSampleFrame,
                afterSampleFrame: dragged.cameraSampleFrame,
                pixelDifference: difference(beforePixels, dragPixels),
              }
            )
            await mutate(tab, () =>
              protocol(
                () =>
                  tab
                    .getByRole('button', {
                      name:
                        kind === 'nuxt' ? 'Restore this preset' : /^Reset to /,
                    })
                    .click(),
                'click'
              )
            )
            await freeze(tab)
            const reset = await settledCameraObservation(tab),
              resetPixels = await image(tab, row, 'camera-reset')
            check(
              row,
              'Preset reset restores actual camera and its frozen output',
              reset.camera === before.camera &&
                difference(beforePixels, resetPixels) < 0.05,
              {
                before: before.camera,
                reset: reset.camera,
                beforeSampleFrame: before.cameraSampleFrame,
                resetSampleFrame: reset.cameraSampleFrame,
                pixelDifference: difference(beforePixels, resetPixels),
              }
            )
            const fov = await number(tab, 'Field of view', 65),
              fovPixels = await image(tab, row, 'fov-65')
            check(
              row,
              'FOV edit changes actual physical composition',
              difference(resetPixels, fovPixels) > 0.15 && Boolean(fov.camera),
              { pixelDifference: difference(resetPixels, fovPixels) }
            )
            await selectScene(tab, label(tab, 'Canvas pixel density'), '2')
            await until(
              tab,
              ({ kind, before }) => {
                const text =
                  document.querySelector(
                    kind === 'nuxt'
                      ? '.journal-native-observations'
                      : '.palette-status'
                  )?.textContent ?? ''
                const match = text.match(
                  /(\d+)\s*×\s*(\d+)\s*(?:physical\s*)?px\s*·\s*DPR\s*([\d.]+)/
                )
                return (
                  match &&
                  Number(match[1]) > before.width &&
                  Number(match[2]) > before.height &&
                  Number(match[3]) > before.dpr
                )
              },
              {
                kind,
                before: { width: fov.width, height: fov.height, dpr: fov.dpr },
              }
            )
            const dense = await observe(tab)
            check(
              row,
              'DPR edit changes actual native buffer density',
              dense.dpr > fov.dpr &&
                dense.width > fov.width &&
                dense.height > fov.height,
              {
                before: { width: fov.width, height: fov.height, dpr: fov.dpr },
                after: {
                  width: dense.width,
                  height: dense.height,
                  dpr: dense.dpr,
                },
              }
            )
            await image(tab, row, 'dpr-2-native-output')
            await extras(tab, 'time')
            const transitionQuery = (enabled, azimuth) =>
              'type=plane&animate=off&uTime=1.25&grain=off&cDistance=10' +
              '&cPolarAngle=70&cAzimuthAngle=' +
              azimuth +
              '&enableTransition=' +
              enabled +
              '&smoothTime=0.6'
            await protocol(
              () =>
                label(tab, 'Customizer URL or query').fill(
                  transitionQuery(false, -80)
                ),
              'fill'
            )
            await selectScene(tab, label(tab, 'Settings authority'), 'query')
            const transitionStart = await settledCameraObservation(tab)
            const motionKey = probeKey + '-camera-motion'
            await protocol(
              () =>
                tab.evaluate(
                  ({ key, motionKey, kind }) => {
                    const status = document.querySelector(
                      kind === 'nuxt'
                        ? '.journal-native-observations'
                        : '.palette-status'
                    )
                    if (!status)
                      throw Error(
                        'Actual camera observation surface is missing'
                      )
                    const samples = []
                    const deadline = performance.now() + 2400
                    const observer = new MutationObserver(() => {
                      if (samples.length >= 24 || performance.now() > deadline)
                        return
                      const text = status.textContent ?? ''
                      const sequence = text.match(/frame\s*(\d+)/)
                      const generation = text.match(/generation\s*(\d+)/)
                      const camera = text.match(/Camera\s*(.*)/)?.[1]?.trim()
                      const canvas = document.querySelector(
                        kind === 'nuxt'
                          ? '.journal-preview canvas'
                          : '.palette-preview canvas'
                      )
                      const probe = window[key]
                      const id = canvas && probe?.id(canvas)
                      const native = probe
                        ?.snapshot()
                        .records.find((value) => value.id === id)
                      const receipt = native?.receipt
                      if (
                        !sequence ||
                        !generation ||
                        !camera ||
                        !receipt ||
                        Number(sequence[1]) !== receipt.sequence ||
                        Number(generation[1]) !== receipt.generation ||
                        samples.some(
                          (sample) =>
                            sample.id === id &&
                            sample.frame === receipt.sequence &&
                            sample.generation === receipt.generation
                        )
                      )
                        return
                      samples.push({
                        id,
                        frame: receipt.sequence,
                        generation: receipt.generation,
                        camera,
                        work: native.work,
                        time: receipt.time,
                      })
                    })
                    observer.observe(status, {
                      subtree: true,
                      childList: true,
                      characterData: true,
                    })
                    window[motionKey] = { observer, samples }
                  },
                  { key: probeKey, motionKey, kind }
                ),
              'evaluate'
            )
            let motion = []
            try {
              // Start collecting before the UI action; never wait for a quiet
              // camera before observing motion. DOM mutations join each actual
              // throttled camera report to its matching native frame receipt.
              await mutate(tab, () =>
                protocol(
                  () =>
                    label(tab, 'Customizer URL or query').fill(
                      transitionQuery(true, 100)
                    ),
                  'fill'
                )
              )
              await protocol(() => tab.waitForTimeout(2400), 'waitForTimeout')
            } finally {
              motion = await protocol(
                () =>
                  tab.evaluate((motionKey) => {
                    const recording = window[motionKey]
                    if (!recording)
                      throw Error('Actual camera motion recording is missing')
                    recording.observer.disconnect()
                    delete window[motionKey]
                    return recording.samples
                  }, motionKey),
                'evaluate'
              )
            }
            const transitioned = await settledCameraObservation(tab)
            await protocol(
              () =>
                label(tab, 'Customizer URL or query').fill(
                  transitionQuery(false, 100)
                ),
              'fill'
            )
            const snappedTarget = await settledCameraObservation(tab)
            const intermediate = motion.filter(
              (sample) =>
                sample.id === transitionStart.id &&
                sample.camera &&
                sample.camera !== transitionStart.camera &&
                sample.camera !== transitioned.camera &&
                sample.work > transitionStart.native.work &&
                Math.abs(sample.time - 1.25) < 0.002
            )
            check(
              row,
              'Query enableTransition=true produces actual intermediate camera motion toward the same native target as false',
              transitioned.camera !== transitionStart.camera &&
                transitioned.camera === snappedTarget.camera &&
                new Set(intermediate.map((sample) => sample.camera)).size >= 3,
              {
                start: transitionStart,
                intermediate,
                transitioned,
                snappedTarget,
                boundedSampleCount: motion.length,
              }
            )
          } else if (
            name === 'pause-edit-resize' ||
            name === 'reduced-motion'
          ) {
            if (name === 'pause-edit-resize') {
              await freeze(tab)
              await mutate(tab, () =>
                protocol(
                  () => label(tab, 'Pause animation').setChecked(false),
                  'setChecked'
                )
              )
              await until(
                tab,
                (key) => {
                  const canvas = document.querySelector(
                    '.palette-preview canvas, .journal-preview canvas'
                  )
                  const probe = window[key],
                    id = canvas && probe?.id(canvas)
                  return (
                    probe?.snapshot().records.find((value) => value.id === id)
                      ?.receipt?.time > 1.5
                  )
                },
                probeKey
              )
              const accumulated = await mutate(tab, () =>
                protocol(
                  () => label(tab, 'Pause animation').setChecked(true),
                  'setChecked'
                )
              )
              check(
                row,
                'Pause holds an actually accumulated phase distinct from the explicit 1.25 seek seed',
                accumulated.time > 1.5,
                { seed: 1.25, held: accumulated.receipt }
              )
            } else
              check(
                row,
                'Reduced-motion preference disables and checks public animation pause',
                (await protocol(
                  () => label(tab, 'Pause animation').isChecked(),
                  'isChecked'
                )) &&
                  (await protocol(
                    () => label(tab, 'Pause animation').isDisabled(),
                    'isDisabled'
                  ))
              )
            await ready(tab)
            await protocol(() => tab.waitForTimeout(650), 'waitForTimeout')
            const a = await observe(tab),
              pa = await image(tab, row, 'paused-stable-a')
            await protocol(() => tab.waitForTimeout(650), 'waitForTimeout')
            const b = await observe(tab),
              pb = await image(tab, row, 'paused-stable-b')
            check(
              row,
              'Settled paused SDK output has stable native time, pixels and actual work',
              a.time === b.time &&
                a.native.work === b.native.work &&
                difference(pa, pb) === 0,
              {
                time: [a.time, b.time],
                nativeWork: [a.native.work, b.native.work],
                pixelDifference: difference(pa, pb),
              }
            )
            const edited = await mutate(tab, () =>
                protocol(
                  () =>
                    label(
                      tab,
                      kind === 'nuxt' ? 'Second' : 'Counterpoint'
                    ).fill('#0044ff'),
                  'fill'
                )
              ),
              pe = await image(tab, row, 'paused-explicit-edit')
            check(
              row,
              'Explicit paused color edit produces a new final frame without time advance',
              edited.time === b.time && difference(pb, pe) > 0.15,
              {
                time: edited.time,
                frame: edited.frame,
                pixelDifference: difference(pb, pe),
              }
            )
            const resized = await mutate(tab, () =>
              protocol(
                () => tab.setViewportSize({ width: 1250, height: 900 }),
                'setViewportSize'
              )
            )
            check(
              row,
              'Explicit paused resize produces new physical raster while preserving time',
              resized.time === edited.time &&
                (resized.width !== edited.width ||
                  resized.height !== edited.height),
              {
                before: [edited.width, edited.height],
                after: [resized.width, resized.height],
                time: resized.time,
              }
            )
            const pausedResizedPixels = await image(
              tab,
              row,
              'paused-resized-final'
            )
            if (name === 'pause-edit-resize') {
              const held = await observe(tab)
              const firstCompleted = await mutate(tab, () =>
                protocol(
                  () => label(tab, 'Pause animation').setChecked(false),
                  'setChecked'
                )
              )
              const firstReceipt = firstCompleted.firstCompletedReceipt
              const firstWindow = firstReceipt
                ? (firstReceipt.at - firstCompleted.actionBoundary.at) / 1000
                : null
              check(
                row,
                'The FIRST post-resume completed frame preserves the held actual phase before any catch-up wait',
                firstReceipt !== null &&
                  firstReceipt.id === held.id &&
                  firstReceipt.generation === held.generation &&
                  firstReceipt.sequence > held.frame &&
                  Number.isFinite(firstReceipt.time) &&
                  firstReceipt.time >= held.time &&
                  firstReceipt.time - held.time <= firstWindow + 0.03,
                {
                  held: held.receipt,
                  firstPostAction: firstReceipt,
                  latestReturned: firstCompleted.receipt,
                  actionBoundary: firstCompleted.actionBoundary,
                }
              )
              await until(
                tab,
                ({ key, held }) => {
                  const canvas = document.querySelector(
                    '.palette-preview canvas, .journal-preview canvas'
                  )
                  const probe = window[key],
                    id = canvas && probe?.id(canvas)
                  const receipt = probe
                    ?.snapshot()
                    .records.find((value) => value.id === id)?.receipt
                  return (
                    receipt &&
                    receipt.time > held.time &&
                    receipt.sequence > held.frame
                  )
                },
                { key: probeKey, held: { time: held.time, frame: held.frame } }
              )
              const resumed = {
                ...(await observe(tab)),
                actionBoundary: firstCompleted.actionBoundary,
              }
              const firstElapsed =
                (resumed.receipt.at - resumed.actionBoundary.at) / 1000
              check(
                row,
                'Resume continues the held actual phase on the same native generation without rebasing',
                resumed.id === held.id &&
                  resumed.generation === held.generation &&
                  resumed.time > held.time &&
                  resumed.time - held.time <= firstElapsed + 0.03,
                {
                  held: held.receipt,
                  firstResumed: resumed.receipt,
                  actionBoundary: resumed.actionBoundary,
                }
              )
              await protocol(() => tab.waitForTimeout(650), 'waitForTimeout')
              const advancing = await observe(tab)
              const motionPixels = await image(
                tab,
                row,
                'resumed-phase-continuity'
              )
              check(
                row,
                'Resumed real frames, native time and physical output continue advancing from the held phase',
                advancing.id === held.id &&
                  advancing.generation === held.generation &&
                  advancing.frame > resumed.frame &&
                  advancing.time > resumed.time &&
                  advancing.time - held.time <=
                    (advancing.receipt.at - resumed.actionBoundary.at) / 1000 +
                      0.03 &&
                  difference(pausedResizedPixels, motionPixels) > 0.15,
                {
                  held: held.receipt,
                  firstResumed: resumed.receipt,
                  advancing: advancing.receipt,
                  pixelDifference: difference(
                    pausedResizedPixels,
                    motionPixels
                  ),
                }
              )
            }
          } else if (name === 'backend-lanes') {
            const autoExpected = autoExpectedBackend
            const automaticBefore = await selectScene(
              tab,
              label(tab, 'Requested backend'),
              'auto',
              autoExpected
            )
            nativeCheck(row, automaticBefore, autoExpected)
            await image(
              tab,
              row,
              'modern-auto-inspected-' + automaticBefore.native.backend
            )
            const common = await selectScene(
              tab,
              label(tab, 'Requested backend'),
              'webgl2',
              'webgl2'
            )
            nativeCheck(row, common, 'webgl2')
            await image(tab, row, 'modern-forced-common-gl')
            const classic = await selectScene(
              tab,
              label(tab, 'Rendering lane'),
              'classic',
              'webgl2'
            )
            nativeCheck(row, classic, 'webgl2', true)
            await image(tab, row, 'explicit-classic-comparison-not-modern')
            const modernCommon = await selectScene(
              tab,
              label(tab, 'Rendering lane'),
              'modern',
              'webgl2'
            )
            const automatic = await selectScene(
              tab,
              label(tab, 'Requested backend'),
              'auto',
              autoExpected
            )
            nativeCheck(row, automatic, autoExpected)
            check(
              row,
              'Each explicit auto/common/classic transition completes on a distinct actual native Canvas',
              new Set([
                automaticBefore.id,
                common.id,
                classic.id,
                modernCommon.id,
                automatic.id,
              ]).size === 5,
              {
                auto: automaticBefore.id,
                common: common.id,
                classic: classic.id,
                modernCommon: modernCommon.id,
                returnedAuto: automatic.id,
              }
            )
            await image(tab, row, 'returned-modern-auto')
            const restored = await admitMainBackend(tab)
            nativeCheck(row, restored)
          } else if (name === 'neutral-material-study') {
            await freeze(tab)
            await extras(tab, 'time')
            await protocol(
              () => label(tab, 'Seamless loop').setChecked(false),
              'setChecked'
            )
            await number(tab, 'Loop duration', 4)
            await protocol(
              () => label(tab, 'Time range').selectOption('enabled'),
              'selectOption'
            )
            await number(tab, 'Range start', 1)
            await number(tab, 'Range end', 3)
            async function heldControls() {
              const values = {}
              for (const name of [
                'Shape',
                'Shader',
                'First',
                'Second',
                'Third',
                'Seek shader time',
                'Loop duration',
                'Time range',
                'Range start',
                'Range end',
              ])
                values[name] = await protocol(
                  () => label(tab, name).inputValue(),
                  'inputValue'
                )
              for (const name of ['Pause animation', 'Seamless loop'])
                values[name] = await protocol(
                  () => label(tab, name).isChecked(),
                  'isChecked'
                )
              values.speed = await protocol(
                () => studioForm(tab).locator('#journal-speed').inputValue(),
                'inputValue'
              )
              return values
            }
            const controlsBefore = await heldControls()
            const held = await settledCameraObservation(tab)
            check(
              row,
              'Loop-off offset-origin range projects raw seek 1.25 to actual material time 2.25',
              Math.abs(held.time - 2.25) < 0.002,
              { actual: held, rawSeek: controlsBefore['Seek shader time'] }
            )
            const neutral = await mutate(tab, () =>
              protocol(
                () =>
                  tab
                    .getByRole('button', {
                      name: 'Neutral material study',
                      exact: true,
                    })
                    .click(),
                'click'
              )
            )
            check(
              row,
              'Explicit neutral composition preserves palette, selected variant and playback controls',
              JSON.stringify(controlsBefore) ===
                JSON.stringify(await heldControls()),
              { before: controlsBefore, after: await heldControls() }
            )
            check(
              row,
              'Explicit neutral composition preserves actual paused projected material time',
              neutral.id === held.id &&
                Math.abs(neutral.time - held.time) < 0.002,
              { before: held, after: neutral }
            )
            await protocol(
              () => label(tab, 'Seamless loop').setChecked(false),
              'setChecked'
            )
            await protocol(
              () => label(tab, 'Time range').selectOption('disabled'),
              'selectOption'
            )
            for (const shape of shapes)
              for (const shader of shaders) {
                await selectScene(tab, label(tab, 'Shape'), shape)
                await selectScene(tab, label(tab, 'Shader'), shader)
                await mutate(tab, () =>
                  protocol(
                    () =>
                      tab
                        .getByRole('button', {
                          name: 'Neutral material study',
                          exact: true,
                        })
                        .click(),
                    'click'
                  )
                )
                const actual = await freeze(tab)
                nativeCheck(row, actual)
                await image(
                  tab,
                  row,
                  'authored-neutral-' + shape + '-' + shader
                )
              }
          } else if (name === 'glass-study') {
            let heldGlassTime
            if (kind === 'nuxt') {
              await freeze(tab)
              await extras(tab, 'time')
              await protocol(
                () => label(tab, 'Seamless loop').setChecked(false),
                'setChecked'
              )
              await protocol(
                () => label(tab, 'Time range').selectOption('enabled'),
                'selectOption'
              )
              await number(tab, 'Range start', 1)
              await number(tab, 'Range end', 3)
              heldGlassTime = (await settledCameraObservation(tab)).time
              check(
                row,
                'Glass study starts from actual offset-origin ranged time, not its raw seek',
                Math.abs(heldGlassTime - 2.25) < 0.002,
                { actualMaterialTime: heldGlassTime, rawSeek: 1.25 }
              )
            }
            const authoredGlass = await mutate(tab, () =>
              protocol(
                () =>
                  tab
                    .getByRole('button', {
                      name:
                        kind === 'nuxt'
                          ? 'Open the clear optics study ↗'
                          : 'Explore glass study',
                      exact: true,
                    })
                    .click(),
                'click'
              )
            )
            if (kind === 'nuxt')
              check(
                row,
                'Explicit glass authoring preserves raw playback without projecting ranged material time twice',
                Math.abs(authoredGlass.time - heldGlassTime) < 0.002,
                { beforeMaterialTime: heldGlassTime, after: authoredGlass }
              )
            await freeze(tab, 1.25, kind === 'nuxt' ? heldGlassTime : 1.25)
            const glass = await settledCameraObservation(tab)
            nativeCheck(row, glass)
            check(
              row,
              'Glass study completes actual physical transmission material output',
              /PhysicalNodeMaterial/.test(glass.material),
              { material: glass.material }
            )
            const gp = await image(
              tab,
              row,
              'original-glass-opaque-stripe-scene'
            )
            await selectScene(tab, label(tab, 'Shader'), 'defaults')
            const comparator = await image(
              tab,
              row,
              'no-glass-comparator-backing-also-removed'
            )
            check(
              row,
              'Controlled public non-glass comparison changes actual output',
              difference(gp, comparator) > 0.15,
              { pixelDifference: difference(gp, comparator) }
            )
            limitation(
              row,
              kind === 'vue'
                ? 'This non-glass comparison is confounded by backing visibility; the separate glass-context-toggle case provides the isolated opaque-context experiment.'
                : 'No isolated alternateBackdrop/noGlass toggle: this comparator is explicitly confounded by backing visibility. Parent must inspect labeled original and comparator; no independent refraction-causality pass is asserted.'
            )
            if (kind === 'nuxt') await paletteProvenanceProof(tab, row)
          } else if (
            name === 'glass-context-toggle' ||
            name === 'glass-clear-study'
          ) {
            await selectScene(tab, label(tab, 'Shader'), 'glass')
            for (const shape of shapes) {
              await selectScene(tab, label(tab, 'Shape'), shape)
              const clearStudy = name === 'glass-clear-study'
              await freeze(tab)
              if (clearStudy) {
                const held = await settledCameraObservation(tab)
                const authored = await mutate(tab, () =>
                  protocol(
                    () =>
                      tab
                        .getByRole('button', {
                          name: 'Clear glass study',
                          exact: true,
                        })
                        .click(),
                    'click'
                  )
                )
                check(
                  row,
                  shape + ': explicit clear study preserves paused shader time',
                  authored.id === held.id &&
                    Math.abs(authored.time - held.time) < 0.002 &&
                    Math.abs(authored.time - 1.25) < 0.002,
                  { before: held, after: authored }
                )
              }
              const captureShape = shape + (clearStudy ? '-clear-study' : '')
              const before = await settledCameraObservation(tab)
              const original = await image(
                tab,
                row,
                captureShape + '-opaque-context-on'
              )
              const hidden = await mutate(tab, () =>
                protocol(
                  () =>
                    label(tab, 'Show opaque glass context').setChecked(false),
                  'setChecked'
                )
              )
              // With the sole opaque context hidden, a rough pane can be uniform.
              // Positive on/restored scenes still require real varied pixels.
              const without = await image(
                tab,
                row,
                captureShape + '-opaque-context-off',
                mainCanvas(tab),
                true,
                false
              )
              const restored = await mutate(tab, () =>
                protocol(
                  () =>
                    label(tab, 'Show opaque glass context').setChecked(true),
                  'setChecked'
                )
              )
              await settledCameraObservation(tab)
              const again = await image(
                tab,
                row,
                captureShape + '-opaque-context-restored'
              )
              nativeCheck(row, hidden)
              nativeCheck(row, restored)
              check(
                row,
                shape +
                  ': independent opaque context changes actual glass output',
                difference(original, without) > 0.15,
                { pixelDifference: difference(original, without) }
              )
              check(
                row,
                shape +
                  ': restoring the same context restores exact paused output',
                difference(original, again) === 0,
                { restoredPixelDifference: difference(original, again) }
              )
              check(
                row,
                shape +
                  ': explicit context redraw preserves renderer, camera, material and time',
                before.id === hidden.id &&
                  before.id === restored.id &&
                  before.generation === hidden.generation &&
                  before.generation === restored.generation &&
                  before.camera === hidden.camera &&
                  before.camera === restored.camera &&
                  before.material === hidden.material &&
                  before.material === restored.material &&
                  [before, hidden, restored].every(
                    (value) => Math.abs(value.time - 1.25) < 0.002
                  ) &&
                  hidden.frame > before.frame &&
                  restored.frame > hidden.frame,
                {
                  before,
                  hidden,
                  restored,
                  geometryIdentity: null,
                  materialIdentity: null,
                }
              )
            }
            limitation(
              row,
              'Actual renderer identity and completed material type/time/camera are observed. Private geometry/material identities are not exposed by the studio interface; no identity claim is inferred from selection text.'
            )
            if (name === 'glass-clear-study')
              await paletteProvenanceProof(tab, row)
          } else if (name === 'source-crops') {
            const mainId = initial.id
            const first = await sourceProof(tab, row, 'original-source')
            check(
              row,
              'Source native identity is isolated from the main Canvas',
              first.original?.id !== mainId,
              { main: mainId, source: first.original?.id }
            )
            await protocol(
              () => label(tab, 'Producer size').selectOption('512'),
              'selectOption'
            )
            await protocol(
              () => label(tab, 'Pixel density').selectOption('2'),
              'selectOption'
            )
            const resized = await sourceProof(
              tab,
              row,
              'source-512-dpr-2',
              1024,
              first.copies.at(-1)?.sequence ?? 0
            )
            check(
              row,
              'Producer DPR and View caps apply to real physical rasters',
              resized.original?.width === 1024 &&
                resized.original?.height === 1024 &&
                resized.sizes.every(
                  (size) =>
                    size.width > 0 &&
                    size.height > 0 &&
                    size.width <= 1024 &&
                    size.height <= 1024
                ),
              { producer: resized.original, views: resized.sizes }
            )
            await protocol(
              () => label(tab, 'Wide View layout').setChecked(false),
              'setChecked'
            )
            const compact = await sourceProof(
              tab,
              row,
              'source-compact-layout',
              1024,
              resized.copies.at(-1)?.sequence ?? 0
            )
            check(
              row,
              'Layout change commits fresh centered physical cover crops',
              compact.copies.at(-1)?.sequence >
                resized.copies.at(-1)?.sequence &&
                compact.sizes.some(
                  (size, index) => size.width !== resized.sizes[index].width
                ),
              { before: resized.sizes, after: compact.sizes }
            )
          } else if (name === 'source-lifecycle') {
            await sourceReady(tab)
            await protocol(() => tab.waitForTimeout(500), 'waitForTimeout')
            const a = await sourceSnapshot(tab)
            const sourcePixelsA = await image(
              tab,
              row,
              'source-paused-stable-a',
              tab.getByRole('img', {
                name: 'Landscape View of the shared Source',
                exact: true,
              })
            )
            await protocol(() => tab.waitForTimeout(600), 'waitForTimeout')
            const b = await sourceSnapshot(tab)
            const sourcePixelsB = await image(
              tab,
              row,
              'source-paused-stable-b',
              tab.getByRole('img', {
                name: 'Landscape View of the shared Source',
                exact: true,
              })
            )
            const sourceId = b.copies.at(-1)?.source
            check(
              row,
              'Default paused Source holds real shader time, copied pixels and native work',
              a.time !== null &&
                a.time === b.time &&
                a.records.find((value) => value.id === sourceId)?.work ===
                  b.records.find((value) => value.id === sourceId)?.work &&
                difference(sourcePixelsA, sourcePixelsB) === 0,
              {
                times: [a.time, b.time],
                original: sourceId,
                pixelDifference: difference(sourcePixelsA, sourcePixelsB),
              }
            )
            await protocol(
              () => label(tab, 'Pause Source time').setChecked(false),
              'setChecked'
            )
            await sourceReady(tab)
            const movingA = await sourceSnapshot(tab)
            await protocol(() => tab.waitForTimeout(650), 'waitForTimeout')
            const movingB = await sourceSnapshot(tab)
            check(
              row,
              'Unpausing Source advances its observed time and completed copies',
              movingB.time > movingA.time &&
                movingB.copies.at(-1)?.sequence >
                  movingA.copies.at(-1)?.sequence,
              { before: movingA.time, after: movingB.time }
            )
            await protocol(
              () => label(tab, 'Pause Source time').setChecked(true),
              'setChecked'
            )
            await protocol(
              () =>
                tab
                  .getByRole('button', { name: /^Rebind producer \+ Views/ })
                  .click(),
              'click'
            )
            const rebound = await sourceReady(tab, 'B')
            const reboundId = rebound.copies.at(-1)?.source
            check(
              row,
              'A to B rebind uses a fresh original and replaces both View bindings',
              reboundId !== sourceId &&
                rebound.binding === 'B' &&
                rebound.coreState === 'ready' &&
                Number.isSafeInteger(rebound.sourceGeneration) &&
                rebound.ids.every(
                  (id) =>
                    rebound.copies
                      .filter((copy) => copy.destination === id)
                      .at(-1)?.source === reboundId
                ),
              { previous: sourceId, successor: reboundId, text: rebound.text }
            )
            await protocol(
              () => label(tab, 'Show second View').setChecked(false),
              'setChecked'
            )
            await until(
              tab,
              () =>
                document.querySelectorAll('.source-views canvas').length === 1
            )
            check(
              row,
              'Individual View removal changes actual demand without losing the remaining View',
              (await sourceSnapshot(tab)).ids.length === 1
            )
            const preIdle = await sourceSnapshot(tab)
            const preIdleViewCopy = preIdle.copies.at(-1)
            const mainBefore = a.records.find(
              (value) => value.id === initial.id
            )
            const mainAfter = b.records.find((value) => value.id === initial.id)
            const mainPreIdle = preIdle.records.find(
              (value) => value.id === initial.id
            )
            check(
              row,
              'This isolated case establishes a finite real-View copy baseline after main Canvas quiescence',
              preIdle.binding === 'B' &&
                preIdle.coreState === 'ready' &&
                preIdleViewCopy?.source === reboundId &&
                preIdleViewCopy.sourceWork > 0 &&
                Number.isSafeInteger(preIdleViewCopy.sequence) &&
                Number.isSafeInteger(preIdle.copySequence) &&
                preIdle.copySequence >= preIdleViewCopy.sequence &&
                mainBefore &&
                mainAfter &&
                mainPreIdle &&
                Number.isFinite(mainBefore.work) &&
                mainBefore.work === mainAfter.work &&
                mainAfter.work === mainPreIdle.work &&
                (preIdle.mainCanvasId === null ||
                  preIdle.mainCanvasId === initial.id),
              {
                scope: preIdle.copySequenceScope,
                preIdleViewCopy,
                copySequence: preIdle.copySequence,
                mainOriginal: initial.id,
                mainWork: [
                  mainBefore?.work ?? null,
                  mainAfter?.work ?? null,
                  mainPreIdle?.work ?? null,
                ],
              }
            )
            await protocol(
              () => label(tab, 'Show Views').setChecked(false),
              'setChecked'
            )
            await until(
              tab,
              ({ previousGeneration }) => {
                const desk = document.querySelector('.source-desk')
                const text =
                  desk?.querySelector('.source-observations')?.textContent ?? ''
                const state = text.match(
                  /Binding\s+([AB])\s*·\s*Core\s+([a-z]+)\s*\/\s*(\d+)/
                )
                // With its producer still reserved, no-demand retirement rotates
                // this SAME B handle to loading; Core has no `idle` state.
                return (
                  state &&
                  state[1] === 'B' &&
                  state[2] === 'loading' &&
                  Number.isSafeInteger(previousGeneration) &&
                  Number(state[3]) > previousGeneration &&
                  desk.querySelectorAll('.source-views canvas').length === 0 &&
                  !desk.querySelector('[role="alert"]')
                )
              },
              { previousGeneration: rebound.sourceGeneration }
            )
            await protocol(() => tab.waitForTimeout(500), 'waitForTimeout')
            const idleA = await sourceSnapshot(tab)
            await protocol(() => tab.waitForTimeout(600), 'waitForTimeout')
            const idleB = await sourceSnapshot(tab)
            check(
              row,
              'Within this isolated case, no Views leaves B reserved with A/B native work and copy ledger quiet',
              idleA.ids.length === 0 &&
                idleB.ids.length === 0 &&
                idleA.binding === 'B' &&
                idleB.binding === 'B' &&
                idleA.coreState === 'loading' &&
                idleB.coreState === 'loading' &&
                idleA.sourceGeneration > rebound.sourceGeneration &&
                idleB.sourceGeneration > rebound.sourceGeneration &&
                [sourceId, reboundId].every((id) => {
                  const before = idleA.records.find((value) => value.id === id)
                  const after = idleB.records.find((value) => value.id === id)
                  return (
                    before &&
                    after &&
                    Number.isFinite(before.work) &&
                    before.work === after.work
                  )
                }) &&
                [idleA, idleB].every((value) => {
                  const main = value.records.find(
                    (native) => native.id === initial.id
                  )
                  return (
                    main &&
                    mainPreIdle &&
                    main.work === mainPreIdle.work &&
                    (value.mainCanvasId === null ||
                      value.mainCanvasId === initial.id)
                  )
                }) &&
                Number.isSafeInteger(idleA.copySequence) &&
                Number.isSafeInteger(preIdle.copySequence) &&
                idleA.copySequence >= preIdle.copySequence &&
                idleA.copySequence === idleB.copySequence,
              {
                before: idleA,
                after: idleB,
                retiredOriginals: [sourceId, reboundId],
                preIdleCopySequence: preIdle.copySequence,
                copySequenceScope: preIdle.copySequenceScope,
                quiescedMainOriginal: initial.id,
                sameHandleReadyGeneration: rebound.sourceGeneration,
              }
            )
            await protocol(
              () => label(tab, 'Show second View').setChecked(true),
              'setChecked'
            )
            await protocol(
              () => label(tab, 'Show Views').setChecked(true),
              'setChecked'
            )
            const reentry = await sourceReady(tab, 'B')
            check(
              row,
              'Reentry completes fresh actual output without stale retired-binding errors',
              reentry.binding === 'B' &&
                reentry.coreState === 'ready' &&
                reentry.sourceGeneration >= idleB.sourceGeneration &&
                reentry.ids.length === 2 &&
                reentry.copies.at(-1)?.source !== reboundId &&
                Number.isSafeInteger(reentry.copySequence) &&
                reentry.copySequence > idleB.copySequence &&
                (await protocol(
                  () => sourceDesk(tab).getByRole('alert').count(),
                  'count'
                )) === 0,
              {
                text: reentry.text,
                latestCopy: reentry.copies.at(-1),
                idleCopySequence: idleB.copySequence,
                freshCopySequence: reentry.copySequence,
                sameHandleGenerations: [
                  rebound.sourceGeneration,
                  idleB.sourceGeneration,
                  reentry.sourceGeneration,
                ],
              }
            )
            await image(
              tab,
              row,
              'source-reentry-landscape',
              tab.getByRole('img', {
                name: 'Landscape View of the shared Source',
                exact: true,
              })
            )
            const returned = await ready(tab)
            nativeCheck(row, returned)
            check(
              row,
              'Source demand/rebind does not poison the independent main Canvas',
              returned.native.id !== reentry.copies.at(-1)?.source
            )
            limitation(
              row,
              'With no Views the attached B producer remains publicly loading at a rotated same-handle generation. Operational idle uses absent Views and unchanged A/B native work plus this isolated owned-page copy ledger after main Canvas quiescence. It proves neither global Source GPU leak freedom nor aggregate native retirement acknowledgement.'
            )
          } else if (
            name === 'hdr-failure-recovery' ||
            name === 'hdr-cancellation'
          ) {
            let intercepted = null,
              release = () => {},
              heldResponse = null,
              responseRetiring = false,
              responseDisposal = null
            function disposeResponse(response) {
              responseDisposal ??= bounded(
                () => response.dispose(),
                'dispose original HTTP HDR response',
                {
                  cleanup: true,
                  record,
                }
              )
              return responseDisposal
            }
            let signal, finishRoute
            const seen = new Promise((resolve) => {
              signal = resolve
            })
            const routeFinished = new Promise((resolve) => {
              finishRoute = resolve
            })
            let active = true
            const routePattern = /\.hdr(?:\?|$)/i
            await routeOwned(
              tab,
              routePattern,
              async (route, routeProtocol) => {
                if (!active || intercepted) {
                  await routeProtocol(() => route.continue(), 'continue')
                  return
                }
                intercepted = route.request().url()
                row.expectedHDRURL = intercepted
                try {
                  if (name === 'hdr-failure-recovery') {
                    await routeProtocol(
                      () =>
                        route.fulfill({
                          status: 404,
                          contentType: 'text/plain',
                          body: 'Qualification: selected HDR missing',
                        }),
                      'fulfill'
                    )
                    signal()
                  } else {
                    const hold = new Promise((resolve) => {
                      release = resolve
                    })
                    const fetched = Promise.resolve().then(() => {
                      if (record.cancelled) throw record.cancelReason
                      if (record.finalized)
                        throw operationError(
                          'case-finalized',
                          'Late original HDR fetch'
                        )
                      return route.fetch({ timeout: timeoutMs })
                    })
                    fetched.then(
                      (response) => {
                        heldResponse = response
                        if (responseRetiring || record.finalized)
                          disposeResponse(response).catch((error) => {
                            record.unverified = true
                            if (!record.finalized)
                              cleanupFailure(
                                record,
                                'late HDR original response release',
                                error
                              )
                          })
                      },
                      () => {}
                    )
                    heldResponse = await routeProtocol(() => fetched, 'fetch')
                    signal()
                    await routeProtocol(
                      () => hold,
                      'original HDR response hold'
                    )
                    await routeProtocol(
                      () => route.fulfill({ response: heldResponse }),
                      'fulfill'
                    )
                  }
                } catch (error) {
                  await firstError(record, error)
                  const value = {
                    stage: 'original-http-route',
                    message: message(error),
                  }
                  row.errors.push(value)
                  report.errors.push({ case: name, ...value })
                  report.failures.push({ case: name, ...value })
                  signal()
                } finally {
                  finishRoute()
                }
              }
            )
            try {
              await protocol(
                () => label(tab, 'Lighting').selectOption('env'),
                'selectOption'
              )
              await protocol(
                () => preview(tab).scrollIntoViewIfNeeded(),
                'scrollIntoViewIfNeeded'
              )
              await bounded(seen, 'real routed HTTP HDR request')
              check(
                row,
                'A genuine selected HDR HTTP request is intercepted',
                /^https?:/.test(intercepted ?? ''),
                { url: intercepted }
              )
              if (name === 'hdr-failure-recovery') {
                await until(tab, () =>
                  /HDR|environment/i.test(
                    document.querySelector('[role="alert"]')?.textContent ?? ''
                  )
                )
                check(
                  row,
                  'Real HDR 404 produces accessible failure rather than fake success',
                  (await protocol(
                    () => tab.getByRole('alert').count(),
                    'count'
                  )) > 0,
                  {
                    alerts: await protocol(
                      () => tab.getByRole('alert').allTextContents(),
                      'allTextContents'
                    ),
                  }
                )
                await image(
                  tab,
                  row,
                  'expected-hdr-404-state',
                  preview(tab),
                  true,
                  false
                )
                active = false
                await selectScene(tab, label(tab, 'HDR environment'), 'dawn')
                check(
                  row,
                  'Selecting another real HDR recovers without stale failure',
                  (await protocol(
                    () => tab.getByRole('alert').count(),
                    'count'
                  )) === 0
                )
                await image(tab, row, 'hdr-real-recovery')
              } else {
                check(
                  row,
                  'Delayed response is the original fetched HTTP HDR, not synthetic renderer success',
                  heldResponse?.ok() === true,
                  { url: intercepted, status: heldResponse?.status() ?? null }
                )
                let successor = await selectScene(
                  tab,
                  label(tab, 'HDR environment'),
                  'dawn'
                )
                await until(
                  tab,
                  (key) => {
                    const canvas = document.querySelector(
                      '.palette-preview canvas, .journal-preview canvas'
                    )
                    const probe = window[key],
                      id = canvas && probe?.id(canvas)
                    return (
                      typeof probe
                        ?.snapshot()
                        .records.find((value) => value.id === id)?.receipt
                        ?.frame.environmentTextureUUID === 'string'
                    )
                  },
                  probeKey
                )
                const environmentInterval = await protocol(
                  () =>
                    tab.evaluate(
                      (key) => window[key].watchEnvironment(),
                      probeKey
                    ),
                  'evaluate'
                )
                successor = await observe(tab)
                await image(tab, row, 'hdr-successor-before-retired-response')
                release()
                await bounded(
                  routeFinished,
                  'original delayed HTTP HDR response forwarding'
                )
                const forwardedBoundary = await protocol(
                  () => tab.evaluate((key) => window[key].boundary(), probeKey),
                  'evaluate'
                )
                await protocol(() => tab.waitForTimeout(700), 'waitForTimeout')
                const after = await ready(
                  tab,
                  actualBackend,
                  false,
                  forwardedBoundary
                )
                const environmentUUID = environmentInterval.expectedUUID
                const watched = after.probe.environmentWatch
                const completedAfterSuccessor = after.probe.receipts.filter(
                  (value) =>
                    value.id === successor.id &&
                    value.sequence > successor.frame
                )
                const afterForwarding = completedAfterSuccessor.filter(
                  (value) => value.at > forwardedBoundary.at
                )
                check(
                  row,
                  'Retired delayed HDR completion never clobbers successor UI/output',
                  typeof environmentUUID === 'string' &&
                    after.id === successor.id &&
                    after.receipt?.frame.environmentTextureUUID ===
                      environmentUUID &&
                    watched !== null &&
                    watched.mismatch === false &&
                    watched.baseline.id === environmentInterval.baseline.id &&
                    watched.baseline.sequence ===
                      environmentInterval.baseline.sequence &&
                    watched.frames > 0 &&
                    watched.lastReceipt.at > forwardedBoundary.at &&
                    (await protocol(
                      () => tab.getByRole('alert').count(),
                      'count'
                    )) === 0,
                  {
                    successor: successor.receipt,
                    after: after.receipt,
                    completedAfterSuccessor,
                    forwardedBoundary,
                    afterForwarding,
                    environmentInterval: watched,
                  }
                )
                await image(tab, row, 'hdr-successor-after-retired-response')
              }
            } catch (error) {
              await firstError(record, error)
              throw error
            } finally {
              active = false
              responseRetiring = true
              release()
              if (intercepted) {
                try {
                  await bounded(() => routeFinished, 'settle owned HDR route', {
                    cleanup: true,
                    record,
                  })
                } catch (error) {
                  record.unverified = true
                  cleanupFailure(record, 'HDR route settlement', error)
                }
              }
              try {
                await bounded(
                  () => tab.unroute(routePattern),
                  'remove owned HDR route',
                  { cleanup: true, record }
                )
              } catch (error) {
                record.unverified = true
                cleanupFailure(record, 'HDR route release', error)
              }
              // Only the fetched original HTTP response is owned; never infer SDK disposal.
              if (heldResponse) {
                try {
                  await disposeResponse(heldResponse)
                } catch (error) {
                  record.unverified = true
                  cleanupFailure(record, 'HDR original response release', error)
                }
              }
            }
          } else if (name === 'responsive-keyboard') {
            await mutate(tab, () =>
              protocol(
                () => tab.setViewportSize({ width: 390, height: 844 }),
                'setViewportSize'
              )
            )
            await image(tab, row, 'mobile-original-native')
            check(
              row,
              'Mobile document has no horizontal overflow',
              await protocol(
                () =>
                  tab.evaluate(
                    () => document.documentElement.scrollWidth <= innerWidth + 1
                  ),
                'evaluate'
              )
            )
            await viewportImage(tab, row, 'original-mobile-viewport')
            const select = presetControl(tab)
            await mutate(tab, async () => {
              await protocol(() => select.focus(), 'focus')
              await protocol(() => select.press('Home'), 'press')
              await protocol(() => select.press('ArrowDown'), 'press')
              await protocol(() => select.press('Enter'), 'press')
            })
            check(
              row,
              'Keyboard preset interaction changes actual selection and renders',
              (await protocol(() => select.inputValue(), 'inputValue')) ===
                'pensive'
            )
            await protocol(() => label(tab, 'Pause animation').focus(), 'focus')
            await protocol(() => tab.keyboard.press('Space'), 'press')
            check(
              row,
              'Keyboard activates the labeled pause control',
              await protocol(
                () => label(tab, 'Pause animation').isChecked(),
                'isChecked'
              )
            )
            await protocol(
              () => sourceDesk(tab).scrollIntoViewIfNeeded(),
              'scrollIntoViewIfNeeded'
            )
            await sourceReady(tab)
            await image(
              tab,
              row,
              'mobile-source-landscape',
              tab.getByRole('img', {
                name: 'Landscape View of the shared Source',
                exact: true,
              })
            )
            await protocol(
              () =>
                tab.emulateMedia({
                  colorScheme: 'light',
                  reducedMotion: 'no-preference',
                }),
              'emulateMedia'
            )
            await ready(tab)
            await image(tab, row, 'light-mode-native-surface')
            await viewportImage(tab, row, 'original-light-mobile-viewport')
            limitation(
              row,
              'Keyboard reachability and overflow are checked; contrast, focus appearance and reading order require parent inspection of viewport captures.'
            )
          } else if (name === 'teardown-navigation') {
            if (kind === 'nuxt')
              await selectScene(tab, presetControl(tab), 'mint')
            await freeze(tab)
            await extras(tab, 'time')
            await protocol(
              () => label(tab, 'Seamless loop').setChecked(false),
              'setChecked'
            )
            await protocol(
              () => label(tab, 'Time range').selectOption('enabled'),
              'selectOption'
            )
            await number(tab, 'Range start', 1)
            await number(tab, 'Range end', 3)
            const seeded = await settledCameraObservation(tab)
            check(
              row,
              'Retirement fixture projects raw seek 1.25 to actual material time 2.25',
              Math.abs(seeded.time - 2.25) < 0.002,
              seeded
            )
            await mutate(tab, () =>
              protocol(
                () => label(tab, 'Pause animation').setChecked(false),
                'setChecked'
              )
            )
            await protocol(() => tab.waitForTimeout(300), 'waitForTimeout')
            await mutate(tab, () =>
              protocol(
                () => label(tab, 'Pause animation').setChecked(true),
                'setChecked'
              )
            )
            const prior = await settledCameraObservation(tab)
            check(
              row,
              'Retirement starts from actual advanced paused ranged playback',
              Math.abs(prior.time - 2.25) > 0.02 &&
                prior.time >= 1 &&
                prior.time < 3,
              { actual: prior, declaredRawSeek: 1.25 }
            )
            await selectScene(tab, label(tab, 'Time range'), 'disabled')
            const rawBefore = await settledCameraObservation(tab)
            await selectScene(tab, label(tab, 'Time range'), 'enabled')
            const projectedBefore = await settledCameraObservation(tab)
            check(
              row,
              'Removing range without seeking exposes the advanced unprojected material clock',
              Number.isFinite(rawBefore.time) &&
                rawBefore.time > 1.27 &&
                Math.abs(projectedBefore.time - prior.time) < 0.002 &&
                Math.abs(rawBefore.time - projectedBefore.time) > 0.02,
              { rawBefore, projectedBefore }
            )
            if (kind === 'nuxt') {
              const old = prior
              check(
                row,
                'Navigation starts from actual advanced paused ranged playback, not the declarative seed',
                Math.abs(old.time - 2.25) > 0.02 &&
                  old.time >= 1 &&
                  old.time < 3,
                { actual: old, declaredRawSeek: 1.25 }
              )
              await protocol(
                () =>
                  tab
                    .getByRole('link', {
                      name: 'Read the field notes ↗',
                      exact: true,
                    })
                    .click(),
                'click'
              )
              await protocol(
                () =>
                  tab
                    .getByRole('heading', { level: 1 })
                    .waitFor({ state: 'visible' }),
                'waitFor'
              )
              await until(
                tab,
                () =>
                  location.pathname.endsWith('/away') &&
                  document.querySelectorAll('canvas').length === 0
              )
              await protocol(() => tab.waitForTimeout(500), 'waitForTimeout')
              const a = await protocol(
                () => tab.evaluate((key) => window[key].snapshot(), probeKey),
                'evaluate'
              )
              await protocol(() => tab.waitForTimeout(650), 'waitForTimeout')
              const b = await protocol(
                () => tab.evaluate((key) => window[key].snapshot(), probeKey),
                'evaluate'
              )
              check(
                row,
                'Actual client navigation unmounts canvases and stops old native output work',
                a.records.every(
                  (record) =>
                    record.work ===
                    b.records.find((value) => value.id === record.id)?.work
                ),
                { before: a.records, after: b.records }
              )
              await protocol(
                () =>
                  tab
                    .getByRole('link', {
                      name: 'Back to gradient ↗',
                      exact: true,
                    })
                    .click(),
                'click'
              )
              const returned = await ready(tab)
              check(
                row,
                'Real away/back navigation preserves request-local selected state and creates fresh native output',
                (await protocol(
                  () => presetControl(tab).inputValue(),
                  'inputValue'
                )) === 'mint' &&
                  returned.id !== old.id &&
                  (await protocol(
                    () => label(tab, 'Pause animation').isChecked(),
                    'isChecked'
                  )),
                { old: old.id, returned: returned.id, time: returned.time }
              )
              check(
                row,
                'Away/back restores the saved raw elapsed clock without resetting or double-projecting its range',
                Math.abs(returned.time - old.time) < 0.002,
                { before: old, returned }
              )
              await extras(tab, 'time')
              await selectScene(tab, label(tab, 'Time range'), 'disabled')
              const rawReturned = await settledCameraObservation(tab)
              check(
                row,
                'Away/back retains actual unprojected elapsed time without a new seek',
                Math.abs(rawReturned.time - rawBefore.time) < 0.002,
                { rawBefore, rawReturned }
              )
              await image(tab, row, 'nuxt-returned-request-local-study')
            } else {
              await protocol(
                () => sourceDesk(tab).scrollIntoViewIfNeeded(),
                'scrollIntoViewIfNeeded'
              )
              await sourceReady(tab)
              await protocol(() => tab.waitForTimeout(500), 'waitForTimeout')
              const hidden = await sourceSnapshot(tab)
              const old = hidden.records.find((value) => value.id === prior.id)
              await protocol(() => tab.waitForTimeout(600), 'waitForTimeout')
              const after = await sourceSnapshot(tab)
              check(
                row,
                'Scrolling out releases main native render demand rather than continuing invisible output',
                old?.work ===
                  after.records.find((value) => value.id === prior.id)?.work,
                {
                  before: old,
                  after: after.records.find((value) => value.id === prior.id),
                }
              )
              const returned = await ready(tab)
              check(
                row,
                'Viewport reentry initializes fresh real native output',
                returned.id !== prior.id,
                { previous: prior.id, successor: returned.id }
              )
              check(
                row,
                'Lazy Canvas retirement restores advanced projected material time',
                Math.abs(returned.time - prior.time) < 0.002,
                { before: prior, returned }
              )
              await selectScene(tab, label(tab, 'Time range'), 'disabled')
              const rawReturned = await settledCameraObservation(tab)
              check(
                row,
                'Lazy Canvas reentry retains actual unprojected elapsed time without a new seek',
                Math.abs(rawReturned.time - rawBefore.time) < 0.002,
                { rawBefore, rawReturned }
              )
              await image(tab, row, 'vue-reentered-native-output')
            }
            await protocol(
              () => tab.goto('about:blank', { waitUntil: 'load' }),
              'goto'
            )
            check(
              row,
              'Owned document navigation removes the entire studio without touching caller',
              (await protocol(() => tab.locator('canvas').count(), 'count')) ===
                0 && page.url() === callerURL
            )
          }
        }
      } catch (error) {
        await firstError(record, error)
        const value = { case: name, message: message(error) }
        row.errors.push(value)
        report.errors.push(value)
        report.failures.push(value)
      } finally {
        await beginRetirement(record)
        if (tab && !tab.isClosed()) {
          try {
            if (tab.url() !== 'about:blank') {
              const probe = await protocol(
                () =>
                  tab.evaluate(
                    (key) => window[key]?.snapshot() ?? null,
                    probeKey
                  ),
                'evaluate'
              )
              if (probe)
                check(
                  row,
                  'Native observer records no instrumentation/device errors',
                  probe.errors.length === 0,
                  probe.errors
                )
              check(
                row,
                'No unrelated accessible app errors remain',
                (await protocol(
                  () => tab.getByRole('alert').count(),
                  'count'
                )) === 0,
                await protocol(
                  () => tab.getByRole('alert').allTextContents(),
                  'allTextContents'
                )
              )
            }
          } catch (error) {
            cleanupFailure(record, 'final-native-observation', error)
          }
        }
        await checkpoint('diagnostics-release-started', row)
        for (const [routeTab, pattern] of record.routes) {
          if (routeTab.isClosed()) continue
          try {
            await bounded(
              () => routeTab.unroute(pattern),
              'remove owned route',
              {
                cleanup: true,
                record,
              }
            )
          } catch (error) {
            record.unverified = true
            cleanupFailure(record, 'owned-route-release', error)
          }
        }
        for (const ownedTab of record.pages) {
          try {
            await closeOwned(ownedTab)
          } catch (error) {
            cleanupFailure(record, 'owned-page-close', error)
          }
        }
        await settlePending(record)
        for (const response of record.responses) {
          try {
            await response.dispose()
          } catch (error) {
            record.unverified = true
            cleanupFailure(record, 'original SSR response release', error)
          }
        }
        const events = row.pageEvents?.flat() ?? []
        const unexpected = []
        for (const event of events) {
          if (expectedPageEvent(row, event)) row.expectedErrors.push(event)
          else unexpected.push(event)
        }
        check(
          row,
          'No unrelated console, hydration, target or network failures occur',
          unexpected.length === 0,
          unexpected
        )
        delete row.pageEvents
        row.status =
          row.errors.length || row.checks.some((value) => !value.passed)
            ? 'failed'
            : 'passed'
        row.ownership = {
          acquiredPages: record.pages.size,
          closedPages: [...record.pages].filter((value) => value.isClosed())
            .length,
          unresolvedAcquisitions: [...acquisitions].filter(
            (value) => value.record === record && value.pending
          ).length,
          unresolvedActions: [...record.pending.values()].map(
            ({ label, state }) => ({ label, state })
          ),
          fetchedResponses: [...record.responses].map((value) => ({
            state: value.state,
            error: value.error ?? null,
            disposalError: value.disposalError ?? null,
          })),
          cleanupStatus:
            record.unverified ||
            record.pending.size ||
            [...record.responses].some(
              (value) => !['disposed', 'rejected'].includes(value.state)
            ) ||
            [...record.pages].some((value) => !value.isClosed()) ||
            [...acquisitions].some(
              (value) => value.record === record && value.pending
            )
              ? 'unverified'
              : 'settled',
        }
        if (row.ownership.cleanupStatus !== 'settled') {
          const error = operationError(
            'cleanup-unverified',
            'Owned cleanup remains unverified; remaining cases were not started'
          )
          cleanupFailure(record, 'owned-cleanup', error)
          stop(
            Object.prototype.hasOwnProperty.call(record, 'firstReason')
              ? record.firstReason
              : error
          )
          row.status = 'failed'
        }
        if (options.signal?.aborted) stop(options.signal.reason)
        report.caseCoverage.finishedCaseIds.push(name)
        row.remainingCaseIds = [...report.caseCoverage.remainingCaseIds]
        await record.errorCheckpoint
        await checkpoint('case-finished', row)
        if (options.onOutcome) {
          try {
            await bounded(
              () =>
                options.onOutcome(immutable(row), immutable(record.originals)),
              'final outcome persistence',
              {
                cleanup: true,
                record: null,
              }
            )
          } catch (error) {
            cleanupFailure(record, 'outcome-persistence', error)
            row.status = 'failed'
            stop(error)
          }
        }
        await record.errorCheckpoint
        record.finalized = true
        for (const [eventTab, event, listener] of record.listeners)
          eventTab.off(event, listener)
        activeCase = null
      }
    }
  } finally {
    cleaningUp = true
    for (const tab of [...owned]) {
      try {
        await closeOwned(tab)
      } catch (error) {
        report.errors.push({ stage: 'cleanup', message: message(error) })
      }
    }
    report.unresolvedAcquisitions = [...acquisitions].filter(
      (value) => value.pending
    ).length
    if (report.unresolvedAcquisitions)
      report.errors.push({
        stage: 'cleanup',
        message:
          'Owned page acquisition remains unresolved; late-resolution close is registered, not claimed complete',
        count: report.unresolvedAcquisitions,
      })
    try {
      const after = await protocol(
        () => page.evaluate(callerSnapshot),
        'evaluate'
      )
      report.callerPreserved =
        !page.isClosed() &&
        page.url() === callerURL &&
        owned.size === 0 &&
        report.unresolvedAcquisitions === 0 &&
        JSON.stringify(after) === JSON.stringify(callerBefore)
    } catch (error) {
      report.errors.push({
        stage: 'caller-preservation',
        message: message(error),
      })
    }
  }
  if (!report.callerPreserved)
    report.failures.push({
      case: 'cleanup',
      check:
        'Caller URL, focus, scroll, storage and page ownership remain unchanged',
    })
  if (stopped) report.interruption = errorFact(stopReason)
  if (options.signal?.aborted) report.aborted = true
  report.ownership = {
    remainingOwnedPages: owned.size,
    unresolvedAcquisitions: report.unresolvedAcquisitions,
    cleanupStatus:
      owned.size ||
      report.unresolvedAcquisitions ||
      report.cases.some((row) => row.ownership?.cleanupStatus !== 'settled')
        ? 'unverified'
        : 'settled',
  }
  report.evidenceBytes = captureBytes
  report.status =
    report.failures.length ||
    report.errors.length ||
    report.caseCoverage.remainingCaseIds.length ||
    report.cases.some((row) => row.status !== 'passed')
      ? 'failed'
      : selected.length === manifest.length
      ? 'passed'
      : 'partial'
  await checkpoint('run-finished')
  if (report.errors.length) report.status = 'failed'
  return report
}

// Parent-run only: serialize qualifyReactStudio.toString() into playwright-cli.
// No module state, browser acquisition, filesystem access or imported helpers.
// options.signal?: AbortSignal; onCheckpoint?: (plainCheckpoint) => Promise<void>;
// onOutcome?: (plainCaseAggregate, newOriginals) => Promise<void>, after cleanup.
// Full existing rows and PNG originals remain in the final report/aggregate.
// Callbacks/cleanup use at most 5s; protocol operations use timeoutMs + 1000ms.
// Variant loops have no body deadline. Page close is never SDK disposal proof.
// Pending/unresponsive actions or late acquisitions remain failed/unverified.
export async function qualifyReactStudio(page, options = {}) {
  const manifest = [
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
  const report = {
    status: 'failed',
    outcomes: [],
    checks: [],
    failures: [],
    originals: [],
    capabilities: {
      manifest,
      selectedCases: [],
      actualBackends: [],
      rawElapsed: null,
      ssr: null,
      nativeGPUHardware: null,
      visualAdjudication: 'parent-required',
    },
    limitations: [
      'One parent-owned browser cell; native backend observations do not certify hardware.',
      'Projected completed-frame shaderTime is not raw elapsed; raw elapsed remains unknown.',
      'Images and native copies establish rendered causality, never artistic equivalence. Parent applies the frozen studio visual rubric.',
      'Vite client HTML may not provide SSR. HTTP shell and client rendering are reported separately; this helper does not invent server rendering.',
      'Only same-document replacements can acknowledge retirement through a retained facade; page close is not a disposal acknowledgement.',
      'Public Source snapshots and successful native drawImage calls are observed; no Source/renderer/canvas reference is retained by the facade.',
      'The readonly facade covers the modern main Canvas. Classic uses its original completed-render UI diagnostics; its native RendererState remains null.',
      'Installed environment fingerprints sample at most 4096 decoded image-data bytes; they are neither complete image hashes nor raw HDR file SHA256. Actual HTTP URL/body SHA256 is separate evidence joined to a fresh installed texture and completed frame.',
    ],
  }
  const originalErrors = []
  const owned = new Set(),
    acquisitions = new Set(),
    owners = new WeakMap()
  let activeCase = null,
    runFinished = false,
    stopped = false,
    stopReason,
    hasFirstReason = false,
    firstReason
  const timeoutMs = options?.timeoutMs ?? 30000
  const idleMs = options?.idleMs ?? 450
  const operationMs =
    Number.isInteger(timeoutMs) && timeoutMs >= 1000 && timeoutMs <= 120000
      ? timeoutMs + 1000
      : 31000
  const cleanupMs = Math.min(operationMs, 5000)
  const backend = options?.backend ?? 'auto'
  const expectedBackend =
    options?.expectedBackend ?? (backend === 'webgl2' ? 'webgl2' : null)
  let selected,
    baseURL,
    originalURL,
    context,
    captureBytes = 0
  const evidenceLimit = 64 * 1024 * 1024
  const key =
    '__reactStudioQualification_' +
    Date.now().toString(36) +
    Math.random().toString(36).slice(2)
  function field(value, name) {
    try {
      return value == null ? undefined : value[name]
    } catch {
      return undefined
    }
  }
  function text(value, fallback = '[unprintable reason]', limit = 6000) {
    try {
      return String(value).slice(0, limit)
    } catch {
      return fallback
    }
  }
  const describe = (error) => ({
    name: text(field(error, 'name') ?? 'Error'),
    message: text(field(error, 'message') ?? error),
    stack: text(field(error, 'stack') ?? '', '', 12000),
  })
  function operationError(code, message) {
    const error = Error(message)
    error.code = code
    return error
  }
  function stop(error) {
    if (stopped) return
    stopped = true
    stopReason = error
  }
  function cancel(record, error) {
    if (!record || record.cancelled) return
    record.cancelled = true
    record.cancelReason = error
    record.rejectInterrupt(error)
  }
  function retainError(record, error) {
    if (!hasFirstReason) {
      hasFirstReason = true
      firstReason = error
    }
    if (record && !record.hasFirstError) {
      record.hasFirstError = true
      record.firstReason = error
      record.firstError = describe(error)
    }
  }
  function track(record, promise, label) {
    const pending = { label, state: 'pending' }
    record?.pending.set(promise, pending)
    promise.then(
      () => {
        pending.state = 'fulfilled'
        record?.pending.delete(promise)
      },
      (error) => {
        pending.state = 'rejected'
        pending.original = describe(error)
        if (record) record.actionErrors.push({ ...pending })
        record?.pending.delete(promise)
      }
    )
    return promise
  }
  async function bounded(
    operation,
    label,
    {
      cleanup = false,
      record = activeCase,
      limitMs = cleanup ? cleanupMs : operationMs,
    } = {}
  ) {
    const admitted = () => {
      if (cleanup) return
      if (record?.finalized)
        throw operationError(
          'case-finalized',
          'Late actual operation: ' + label
        )
      if (record?.cancelled) throw record.cancelReason
      if (options.signal?.aborted) throw options.signal.reason
    }
    admitted()
    if (!cleanup && record?.errorCheckpoint) await record.errorCheckpoint
    let timer, onAbort
    const original = track(
      record,
      Promise.resolve().then(() => {
        admitted()
        return operation()
      }),
      label
    )
    const races = [original]
    if (limitMs !== null)
      races.push(
        new Promise((resolve, reject) => {
          timer = setTimeout(
            () =>
              reject(
                operationError(
                  'operation-timeout',
                  'Actual operation timed out: ' + label
                )
              ),
            limitMs
          )
        })
      )
    if (!cleanup) {
      if (record) races.push(record.interrupted)
      if (options.signal)
        races.push(
          new Promise((resolve, reject) => {
            onAbort = () => reject(options.signal.reason)
            options.signal.addEventListener('abort', onAbort, { once: true })
            if (options.signal.aborted) onAbort()
          })
        )
    }
    try {
      return await Promise.race(races)
    } catch (error) {
      if (!cleanup) {
        retainError(record, error)
        // Interrupt parallel/late body starts before publishing the immutable
        // first-error checkpoint, which itself has an independent cleanup cap.
        if (
          options.signal?.aborted ||
          field(error, 'name') === 'TimeoutError' ||
          [
            'operation-timeout',
            'actual-page-crash',
            'owned-page-closed',
            'context-closed',
            'browser-disconnected',
          ].includes(field(error, 'code'))
        )
          cancel(record, error)
        await checkpoint('case-error', record, error)
      }
      throw error
    } finally {
      clearTimeout(timer)
      if (onAbort) options.signal.removeEventListener('abort', onAbort)
    }
  }
  function checkpoint(stage, record = activeCase, ...errors) {
    if (stage === 'case-error' && record) {
      if (!record.errorCheckpoint)
        record.errorCheckpoint = publishCheckpoint(stage, record, errors)
      return record.errorCheckpoint
    }
    return publishCheckpoint(stage, record, errors)
  }
  async function publishCheckpoint(stage, record, errors) {
    const fact = {
      schemaVersion: 1,
      stage,
      caseName: record?.name ?? null,
      framework: 'react',
      preference: backend,
    }
    if (record)
      fact.outcome = {
        name: record.name,
        status: record.status ?? (record.hasFirstError ? 'failed' : 'running'),
        checks: report.checks.filter((row) => row.case === record.name).length,
        failedChecks: report.checks.filter(
          (row) => row.case === record.name && row.passed === false
        ).length,
        outcomeCount: report.outcomes.filter((row) => row.case === record.name)
          .length,
        originalCount: report.originals.filter(
          (row) => row.case === record.name
        ).length,
        firstError: checkpointError(record.firstError),
        firstConsoleError: record.firstConsoleError
          ? {
              ...record.firstConsoleError,
              message: checkpointText(record.firstConsoleError.message),
            }
          : null,
        consoleErrorCount: record.consoleErrorCount,
        ownership: record.ownership ?? {
          acquisition: record.acquisition?.state ?? 'not-started',
          pageClosed: record.acquisition?.page?.isClosed() ?? null,
          unresolvedActionCount: record.pending.size,
        },
        lastCompletedFrame: record.lastObservation?.frame
          ? {
              generation: record.lastObservation.frame.generation ?? null,
              sequence: record.lastObservation.frame.sequence ?? null,
              width: record.lastObservation.frame.width ?? null,
              height: record.lastObservation.frame.height ?? null,
              shaderTime: record.lastObservation.frame.shaderTime ?? null,
              cameraIdentity:
                record.lastObservation.frame.camera?.identity ?? null,
            }
          : null,
        remainingCases: (Array.isArray(selected) ? selected : []).filter(
          (id) => !startedCases.has(id)
        ),
      }
    else
      fact.outcome = {
        status: stage === 'run-finished' ? report.status : 'running',
        selectedCases: Array.isArray(selected) ? [...selected] : [],
        remainingCases: (Array.isArray(selected) ? selected : []).filter(
          (id) => !startedCases.has(id)
        ),
        firstError: hasFirstReason
          ? checkpointError(describe(firstReason))
          : null,
        ownership: report.ownership ?? {
          openOwnedPages: owned.size,
          pendingAcquisitions: [...acquisitions]
            .filter((entry) => entry.state === 'pending')
            .map((entry) => entry.caseName),
        },
      }
    if (errors.length) fact.error = checkpointError(describe(errors[0]))
    if (typeof options?.onCheckpoint !== 'function') return
    try {
      await bounded(() => options.onCheckpoint(fact), 'checkpoint ' + stage, {
        cleanup: true,
        record: null,
      })
    } catch (error) {
      originalErrors.push(error)
      report.failures.push({
        case: record?.name ?? 'qualification',
        phase: 'checkpoint ' + stage,
        original: describe(error),
      })
      retainError(record, error)
      stop(error)
    }
  }
  function checkpointText(value) {
    return text(value).replace(/data:[^\s"'<>)]*/gi, '[data omitted]')
  }
  function checkpointError(fact) {
    return fact
      ? {
          name: checkpointText(fact.name),
          message: checkpointText(fact.message),
          stack: checkpointText(fact.stack),
        }
      : null
  }
  function cleanupIssue(record, phase, error, unverified = true) {
    retainError(record, error)
    void checkpoint('case-error', record, error)
    originalErrors.push(error)
    report.failures.push({
      case: record?.name ?? 'cleanup',
      cleanup: describe(error),
      phase,
    })
    record?.cleanupErrors.push({ phase, original: describe(error) })
    if (unverified) {
      if (record) record.unverified = true
      stop(error)
    }
  }
  async function cleanupAttempt(record, phase, action) {
    try {
      return await bounded(action, phase, { cleanup: true, record })
    } catch (error) {
      cleanupIssue(record, phase, error)
      return null
    }
  }
  async function closeOwned(tab, record) {
    if (!owned.has(tab)) return
    if (!tab.isClosed()) {
      record.closing = true
      await cleanupAttempt(record, 'owned page close', () =>
        tab.close({ runBeforeUnload: false })
      )
    }
    if (tab.isClosed()) {
      owned.delete(tab)
      if (record.acquisition?.page === tab) record.acquisition.state = 'closed'
    } else {
      if (record.acquisition) record.acquisition.state = 'unverified'
      cleanupIssue(
        record,
        'owned page closure verification',
        operationError(
          'cleanup-unverified',
          'Owned page is not verified closed'
        )
      )
    }
  }
  function check(name, passed, evidence) {
    const entry = {
      case: currentCase,
      name,
      passed: passed === null ? null : !!passed,
      evidence: evidence ?? null,
    }
    report.checks.push(entry)
    if (entry.passed === false) report.failures.push(entry)
    if (entry.passed === false && activeCase) {
      const error = operationError('actual-check-failed', name)
      retainError(activeCase, error)
      void checkpoint('case-error', activeCase, error)
    }
    return entry.passed
  }
  let currentCase = 'options'
  try {
    if (!options || typeof options !== 'object' || Array.isArray(options))
      throw Error('options must be an object')
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000)
      throw Error('timeoutMs must be in 1000..120000')
    if (!Number.isInteger(idleMs) || idleMs < 100 || idleMs > 5000)
      throw Error('idleMs must be in 100..5000')
    if (!['auto', 'webgl2'].includes(backend))
      throw Error(
        'backend is the public policy auto|webgl2; use expectedBackend for an actual webgpu|webgl2 requirement'
      )
    if (
      expectedBackend !== null &&
      !['webgpu', 'webgl2'].includes(expectedBackend)
    )
      throw Error('expectedBackend must be null, webgpu or webgl2')
    if (
      options.signal !== undefined &&
      (!options.signal ||
        typeof options.signal.aborted !== 'boolean' ||
        typeof options.signal.addEventListener !== 'function' ||
        typeof options.signal.removeEventListener !== 'function')
    )
      throw Error('signal must be an AbortSignal')
    for (const name of ['onCheckpoint', 'onOutcome'])
      if (options[name] !== undefined && typeof options[name] !== 'function')
        throw Error(name + ' must be a function')
    selected = options.cases ?? manifest
    if (
      !Array.isArray(selected) ||
      !selected.length ||
      selected.some((name) => !manifest.includes(name)) ||
      new Set(selected).size !== selected.length
    )
      throw Error(
        'cases must be a nonempty unique subset of capabilities.manifest'
      )
    baseURL = new URL(options.baseURL ?? page.url())
    if (
      !['http:', 'https:'].includes(baseURL.protocol) ||
      baseURL.username ||
      baseURL.password
    )
      throw Error('baseURL must be HTTP(S) without credentials')
    if (!page || page.isClosed()) throw Error('caller page must be open')
    originalURL = page.url()
    context = page.context()
    report.capabilities.selectedCases = [...selected]
    report.capabilities.backendPolicy = backend
    report.capabilities.expectedBackend = expectedBackend
  } catch (error) {
    retainError(null, error)
    originalErrors.push(error)
    report.failures.push({ case: 'options', original: describe(error) })
  }
  async function observe(tab) {
    const value = await bounded(
      () => tab.evaluate(() => window.shadergradientStudy?.observe() ?? null),
      'actual public observation',
      { record: owners.get(tab) }
    )
    const record = owners.get(tab)
    if (record) record.lastObservation = value
    return value
  }
  async function until(tab, predicate, argument) {
    const record = owners.get(tab)
    // Retain the original wait before awaiting; a late handle is still released.
    const waiting = Promise.resolve()
      .then(() => {
        if (record.cancelled) throw record.cancelReason
        if (options.signal?.aborted) throw options.signal.reason
        if (record.finalized)
          throw operationError('case-finalized', 'Late actual condition wait')
        return tab.waitForFunction(predicate, argument, {
          timeout: timeoutMs,
          polling: 50,
        })
      })
      .then(async (handle) => {
        await cleanupAttempt(record, 'actual condition handle release', () =>
          handle.dispose()
        )
      })
    waiting.catch(() => {})
    await bounded(() => waiting, 'actual condition wait', { record })
  }
  async function completed(tab, previous = null) {
    await until(
      tab,
      (previous) => {
        const value = window.shadergradientStudy?.observe()
        const state = value?.rendererState,
          frame = value?.frame
        return (
          value?.version === 1 &&
          ['ready', 'initialized'].includes(state?.status) &&
          frame?.generation === state.generation &&
          frame.width > 0 &&
          frame.height > 0 &&
          (!previous ||
            frame.generation !== previous.generation ||
            frame.sequence > previous.sequence)
        )
      },
      previous
    )
    const value = await observe(tab)
    const actual = value.rendererState.backend
    if (!report.capabilities.actualBackends.includes(actual))
      report.capabilities.actualBackends.push(actual)
    return value
  }
  async function completedMatching(tab, previous, matches, label) {
    const deadline = Date.now() + timeoutMs
    let value
    do {
      value = await observe(tab)
      const state = value?.rendererState,
        frame = value?.frame
      const current =
        value?.version === 1 &&
        ['ready', 'initialized'].includes(state?.status) &&
        frame?.generation === state.generation &&
        frame.width > 0 &&
        frame.height > 0 &&
        (!previous ||
          frame.generation !== previous.generation ||
          frame.sequence > previous.sequence)
      if (current && (await matches(value))) {
        if (!report.capabilities.actualBackends.includes(state.backend))
          report.capabilities.actualBackends.push(state.backend)
        return value
      }
      await bounded(() => tab.waitForTimeout(50), 'actual waitForTimeout')
    } while (Date.now() < deadline)
    const evidence = {
      previous,
      lastObserved: value,
      native: await metadata(tab),
    }
    check(label, false, evidence)
    report.outcomes.push({
      case: currentCase,
      label: 'unmet-completed-condition-' + label,
      ...evidence,
    })
    throw Error('Timed out waiting for actual completed condition: ' + label)
  }
  function positionNear(actual, expected) {
    return (
      actual?.length === expected?.length &&
      actual.every(
        (coordinate, index) => Math.abs(coordinate - expected[index]) <= 1e-4
      )
    )
  }
  async function details(tab, text) {
    const summary = tab.locator('summary').filter({ hasText: text }).first()
    if (
      !(await bounded(
        () => summary.evaluate((node) => node.parentElement.open),
        'actual evaluate'
      ))
    )
      await bounded(() => summary.click(), 'actual click')
  }
  async function range(tab, id, keyName) {
    const control = tab.locator('#' + id)
    await bounded(
      () => control.scrollIntoViewIfNeeded(),
      'actual scrollIntoViewIfNeeded'
    )
    await bounded(() => control.focus(), 'actual focus')
    await bounded(() => control.press(keyName), 'actual press')
    if (keyName === 'Home' || keyName === 'End') {
      const bound = await bounded(
        () => control.getAttribute(keyName === 'Home' ? 'min' : 'max'),
        'actual getAttribute'
      )
      await until(
        tab,
        ({ id, bound }) => {
          const input = document.getElementById(id)
          return (
            input instanceof HTMLInputElement &&
            Number(input.value) === Number(bound)
          )
        },
        { id, bound }
      )
    }
  }
  async function pause(tab) {
    const button = tab.getByRole('button', { name: /^(Pause|Resume) motion$/ })
    if (
      (await bounded(
        () => button.getAttribute('aria-pressed'),
        'actual getAttribute'
      )) !== 'true'
    )
      await bounded(() => button.click(), 'actual click')
    await bounded(() => tab.waitForTimeout(idleMs), 'actual waitForTimeout')
    return observe(tab)
  }
  async function stablePhase(tab, before, label) {
    await bounded(() => tab.waitForTimeout(idleMs), 'actual waitForTimeout')
    const after = await observe(tab)
    const a = before?.frame,
      b = after?.frame
    check(
      label,
      Number.isFinite(a?.shaderTime) && Number.isFinite(b?.shaderTime)
        ? a.generation === b.generation &&
            Math.abs(a.shaderTime - b.shaderTime) <= 1e-6
        : null,
      { before, after, quantity: 'projected shaderTime', rawElapsed: null }
    )
    return after
  }
  async function metadata(tab) {
    const value = await bounded(
      () => tab.evaluate((key) => window[key]?.snapshot() ?? null, key),
      'actual native metadata',
      { record: owners.get(tab) }
    )
    const record = owners.get(tab)
    if (record) record.lastNative = value
    return value
  }
  async function instrument(tab) {
    await bounded(
      () =>
        tab.addInitScript(
          ({ key }) => {
            const ids = new WeakMap(),
              copies = [],
              contexts = [],
              http = [],
              calls = { drawImage: 0, gpuPresent: 0, glDraw: 0 }
            let serial = 0
            const id = (value) => {
              if (!ids.has(value)) ids.set(value, ++serial)
              return ids.get(value)
            }
            function wrap(prototype, name, after) {
              const descriptor =
                prototype && Object.getOwnPropertyDescriptor(prototype, name)
              if (
                !descriptor ||
                typeof descriptor.value !== 'function' ||
                !descriptor.configurable
              )
                return false
              const original = descriptor.value
              Object.defineProperty(prototype, name, {
                ...descriptor,
                value: function (...args) {
                  const result = Reflect.apply(original, this, args)
                  after(this, args, result)
                  return result
                },
              })
              return true
            }
            const wrapped = {
              getContext: wrap(
                globalThis.HTMLCanvasElement?.prototype,
                'getContext',
                (canvas, args, result) => {
                  if (!result || contexts.length >= 128) return
                  contexts.push({
                    canvas: id(canvas),
                    kind: String(args[0]),
                    width: canvas.width,
                    height: canvas.height,
                  })
                }
              ),
              drawImage: wrap(
                globalThis.CanvasRenderingContext2D?.prototype,
                'drawImage',
                (target, args) => {
                  calls.drawImage++
                  const source = args[0]
                  if (!source || source === target.canvas) return
                  if (copies.length === 256) copies.shift()
                  copies.push({
                    sequence: calls.drawImage,
                    source: id(source),
                    target: id(target.canvas),
                    sourceWidth: source.width ?? null,
                    sourceHeight: source.height ?? null,
                    width: target.canvas.width,
                    height: target.canvas.height,
                    arguments: args
                      .slice(1)
                      .map((value) =>
                        typeof value === 'number' ? value : null
                      ),
                  })
                }
              ),
              gpuPresent: wrap(
                globalThis.GPUCanvasContext?.prototype,
                'getCurrentTexture',
                () => {
                  calls.gpuPresent++
                }
              ),
              glDraw: wrap(
                globalThis.WebGL2RenderingContext?.prototype,
                'drawElements',
                () => {
                  calls.glDraw++
                }
              ),
              glDrawArrays: wrap(
                globalThis.WebGL2RenderingContext?.prototype,
                'drawArrays',
                () => {
                  calls.glDraw++
                }
              ),
              glDrawInstanced: wrap(
                globalThis.WebGL2RenderingContext?.prototype,
                'drawElementsInstanced',
                () => {
                  calls.glDraw++
                }
              ),
              glArraysInstanced: wrap(
                globalThis.WebGL2RenderingContext?.prototype,
                'drawArraysInstanced',
                () => {
                  calls.glDraw++
                }
              ),
              fetchAbort: wrap(globalThis, 'fetch', (_target, args) => {
                const input = args[0]
                const url =
                  typeof input === 'string'
                    ? input
                    : input?.url ?? String(input)
                if (!/\.hdr(?:\?|$)/i.test(url) || http.length >= 128) return
                const signal = args[1]?.signal ?? input?.signal
                const entry = {
                  identity: http.length + 1,
                  url: new URL(url, location.href).href,
                  signalObserved: !!signal,
                  abortedAt: signal?.aborted ? performance.now() : null,
                }
                http.push(entry)
                signal?.addEventListener(
                  'abort',
                  () => {
                    entry.abortedAt = performance.now()
                  },
                  { once: true }
                )
              }),
            }
            Object.defineProperty(window, key, {
              value: {
                snapshot: () => ({
                  wrapped: { ...wrapped },
                  calls: { ...calls },
                  http: http.map((item) => ({ ...item })),
                  main: [
                    ...document.querySelectorAll('.react-preview canvas'),
                  ].map((canvas) => ({
                    identity: id(canvas),
                    width: canvas.width,
                    height: canvas.height,
                  })),
                  views: [
                    ...document.querySelectorAll('.react-source-views canvas'),
                  ].map((canvas) => ({
                    identity: id(canvas),
                    width: canvas.width,
                    height: canvas.height,
                  })),
                  contexts: contexts.map((item) => ({ ...item })),
                  copies: copies.map((item) => ({
                    ...item,
                    arguments: [...item.arguments],
                  })),
                }),
              },
            })
          },
          { key }
        ),
      'actual addInitScript'
    )
  }
  async function tabFor({ reduced = false, mobile = false } = {}) {
    const record = activeCase
    const acquisition = {
      caseName: record.name,
      state: 'pending',
      page: null,
      retire: false,
      promise: null,
    }
    acquisitions.add(acquisition)
    record.acquisition = acquisition
    // Registration precedes newPage invocation; late fulfillment remains owned.
    acquisition.promise = Promise.resolve()
      .then(() => {
        if (record.cancelled) throw record.cancelReason
        if (options.signal?.aborted) throw options.signal.reason
        if (record.finalized || acquisition.retire || runFinished)
          throw operationError(
            'late-page-acquisition',
            'Owned page acquisition was retired before invocation'
          )
        return context.newPage()
      })
      .then(
        async (created) => {
          if (created === page || record.callerPages.has(created)) {
            acquisition.state = 'rejected'
            throw operationError(
              'caller-page-returned',
              'Acquisition returned a caller-owned page; it will not be closed'
            )
          }
          acquisition.page = created
          acquisition.state = 'acquired'
          owned.add(created)
          owners.set(created, record)
          if (
            record.cancelled ||
            record.finalized ||
            acquisition.retire ||
            runFinished ||
            options.signal?.aborted
          ) {
            await closeOwned(created, record)
            if (record.cancelled) throw record.cancelReason
            if (options.signal?.aborted) throw options.signal.reason
            throw operationError(
              'late-page-acquisition',
              'Late acquired owned page was retired'
            )
          }
          return created
        },
        (error) => {
          acquisition.state = 'rejected'
          acquisition.original = describe(error)
          throw error
        }
      )
    acquisition.promise.catch(() => {})
    const tab = await bounded(
      () => acquisition.promise,
      'owned page acquisition',
      { record }
    )
    const tabCase = record.name
    tab.setDefaultTimeout(timeoutMs)
    tab.setDefaultNavigationTimeout(timeoutMs)
    const actualError = (error, kind, interrupt = false) => {
      if (record.finalized || (record.closing && kind === 'close')) return
      originalErrors.push(error)
      retainError(record, error)
      report.originals.push({ case: tabCase, kind, ...describe(error) })
      report.failures.push({ case: tabCase, original: describe(error) })
      void checkpoint('case-error', record, error)
      if (interrupt) cancel(record, error)
    }
    tab.on('pageerror', (error) => actualError(error, 'pageerror'))
    tab.on('crash', () =>
      actualError(
        operationError('actual-page-crash', 'Actual owned page crash event'),
        'crash',
        true
      )
    )
    tab.on('close', () =>
      actualError(
        operationError(
          'owned-page-closed',
          'Actual owned page closed before cleanup'
        ),
        'close',
        true
      )
    )
    const contextClosed = () => {
      if (!record.closing)
        actualError(
          operationError('context-closed', 'Actual browser context closed'),
          'context-close',
          true
        )
    }
    context.on('close', contextClosed)
    record.releaseListeners.push(() => context.off('close', contextClosed))
    const browser = context.browser()
    if (browser) {
      const disconnected = () =>
        actualError(
          operationError('browser-disconnected', 'Actual browser disconnected'),
          'browser-disconnected',
          true
        )
      browser.on('disconnected', disconnected)
      record.releaseListeners.push(() =>
        browser.off('disconnected', disconnected)
      )
    }
    tab.on('console', (message) => {
      if (message.type() !== 'error') return
      const row = {
        case: tabCase,
        kind: 'console',
        message: text(message.text()),
      }
      record.consoleErrorCount++
      // Other diagnostic caps can never suppress this case's first real error.
      if (record.firstConsoleError === null || report.originals.length < 128)
        report.originals.push(row)
      record.firstConsoleError ??= { ...row }
    })
    tab.on('requestfailed', (request) => {
      if (report.originals.length < 128)
        report.originals.push({
          case: tabCase,
          kind: 'requestfailed',
          url: request.url().slice(0, 2048),
          failure: request.failure(),
        })
    })
    await checkpoint('page-created', record)
    await bounded(
      () =>
        tab.setViewportSize(
          mobile ? { width: 390, height: 844 } : { width: 1365, height: 1000 }
        ),
      'actual setViewportSize'
    )
    await bounded(
      () =>
        tab.emulateMedia({
          reducedMotion: reduced ? 'reduce' : 'no-preference',
        }),
      'actual emulateMedia'
    )
    await instrument(tab)
    await checkpoint('navigating', record)
    await bounded(
      () =>
        tab.goto(baseURL.href, {
          waitUntil: 'domcontentloaded',
          timeout: timeoutMs,
        }),
      'actual goto'
    )
    await bounded(() => tab.locator('#render-lane').waitFor(), 'actual waitFor')
    const initial = await completed(tab)
    await checkpoint('fixture-booted', record)
    check(
      'modern public lane initializes actual completed output',
      (await bounded(
        () => tab.locator('#render-lane').inputValue(),
        'actual inputValue'
      )) === 'modern' &&
        initial.frame.generation === initial.rendererState.generation,
      initial
    )
    if (backend === 'webgl2') {
      await bounded(
        () => tab.locator('#backend').selectOption('webgl2'),
        'actual selectOption'
      )
      await completed(tab)
    }
    if (expectedBackend !== null)
      check(
        'measured backend meets actual requirement (not a forced-GPU policy)',
        (await observe(tab)).rendererState.backend === expectedBackend,
        { policy: backend, expectedBackend, observed: await observe(tab) }
      )
    return tab
  }
  async function capture(tab, label, target = tab.locator('.react-preview')) {
    await bounded(
      () => target.scrollIntoViewIfNeeded(),
      'actual scrollIntoViewIfNeeded'
    )
    const box = await bounded(() => target.boundingBox(), 'actual boundingBox')
    if (
      !box ||
      box.width <= 0 ||
      box.height <= 0 ||
      box.width * box.height > 4e6 ||
      captureBytes + box.width * box.height * 4 > evidenceLimit
    )
      throw Error('Screenshot exceeds bounded evidence capacity')
    const record = owners.get(tab)
    let original
    const screenshot = Promise.resolve()
      .then(() => {
        if (record.cancelled) throw record.cancelReason
        if (options.signal?.aborted) throw options.signal.reason
        if (record.finalized)
          throw operationError('case-finalized', 'Late actual screenshot')
        return target.screenshot({
          type: 'png',
          scale: 'css',
          timeout: timeoutMs,
          animations: 'disabled',
        })
      })
      .then((bytes) => {
        captureBytes += bytes.length
        if (captureBytes > evidenceLimit)
          throw Error('Encoded screenshots exceed bounded evidence capacity')
        original = {
          case: record.name,
          kind: 'capture',
          label,
          dimensions: null,
          dataURL:
            'data:image/png;base64,' + Buffer.from(bytes).toString('base64'),
        }
        // Preserve obtained PNGs before any decoder/observation can become stuck.
        report.originals.push(original)
        return bytes
      })
    screenshot.catch(() => {})
    await bounded(() => screenshot, 'actual screenshot', { record })
    const dataURL = original.dataURL
    const pixels = await bounded(
      () =>
        tab.evaluate(async (dataURL) => {
          const image = await createImageBitmap(
            await (await fetch(dataURL)).blob()
          )
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 24
          const ctx = canvas.getContext('2d')
          if (!ctx) throw Error('Native 2D decoder unavailable')
          ctx.drawImage(image, 0, 0, 24, 24)
          const rgba = ctx.getImageData(0, 0, 24, 24).data
          const dimensions = { width: image.width, height: image.height }
          image.close()
          let min = 255,
            max = 0,
            sum = 0
          for (let i = 0; i < rgba.length; i += 4) {
            const value = (rgba[i] + rgba[i + 1] + rgba[i + 2]) / 3
            min = Math.min(min, value)
            max = Math.max(max, value)
            sum += value
          }
          return {
            ...dimensions,
            min,
            max,
            mean: sum / (rgba.length / 4),
            samples: Array.from(rgba),
          }
        }, dataURL),
      'actual evaluate'
    )
    original.dimensions = { width: pixels.width, height: pixels.height }
    original.pixels = pixels
    const lane = await bounded(
      () => tab.locator('#render-lane').inputValue(),
      'actual inputValue'
    )
    const entry = {
      case: currentCase,
      label,
      dimensions: { width: pixels.width, height: pixels.height },
      dataURL,
      pixels,
      lane,
      observation: lane === 'modern' ? await observe(tab) : null,
      classicObservation:
        lane === 'classic'
          ? JSON.parse(
              await bounded(
                () => tab.locator('.react-observe pre').textContent(),
                'actual textContent'
              )
            )
          : null,
    }
    report.outcomes.push(entry)
    check(
      'actual screenshot has nonuniform rendered content: ' + label,
      pixels.max - pixels.min > 2,
      pixels
    )
    return entry
  }
  function pixelDelta(a, b) {
    const left = a.pixels.samples,
      right = b.pixels.samples
    let sum = 0
    for (let index = 0; index < left.length; index++)
      sum += Math.abs(left[index] - right[index])
    return sum / left.length
  }
  async function advanceBy(
    tab,
    action,
    matches = null,
    label = 'requested control effect'
  ) {
    const before = await observe(tab)
    await bounded(action, 'actual requested control action', {
      record: owners.get(tab),
    })
    return matches
      ? completedMatching(tab, before.frame, matches, label)
      : completed(tab, before.frame)
  }
  function projectedPhaseIs(value, expected) {
    return (
      Number.isFinite(value.frame?.shaderTime) &&
      Math.abs(value.frame.shaderTime - expected) < 1e-6
    )
  }
  async function seekProjected(tab, declared, projected = declared) {
    return advanceBy(
      tab,
      () => tab.locator('#time').fill(String(declared)),
      (value) => projectedPhaseIs(value, projected),
      'finite declaration ' +
        declared +
        ' completes actual projected shaderTime ' +
        projected
    )
  }
  async function sceneDiagnostics(tab) {
    return JSON.parse(
      await bounded(
        () => tab.locator('.react-observe pre').textContent(),
        'actual completed scene diagnostics'
      )
    )
  }
  async function completedSceneMatches(tab, value, matches) {
    const diagnostics = await sceneDiagnostics(tab)
    return (
      diagnostics.frame?.generation === value.frame.generation &&
      diagnostics.frame.sequence === value.frame.sequence &&
      diagnostics.camera?.identity === value.frame.camera.identity &&
      matches(diagnostics)
    )
  }
  async function sourceSnapshot(tab) {
    const value = JSON.parse(
      await bounded(
        () =>
          tab
            .locator('.react-source-study pre.react-diagnostics')
            .textContent(),
        'actual textContent'
      )
    )
    const record = owners.get(tab)
    if (record) record.lastSource = value
    if (Array.isArray(value.errors) && value.errors.length) {
      check(
        'actual Source and View diagnostics remain error-free',
        false,
        value.errors
      )
      report.originals.push({
        case: currentCase,
        kind: 'source-view-diagnostics',
        diagnostics: value.errors,
      })
      const error = Error('Actual Source/View diagnostics reported failures')
      error.sourceSnapshot = value
      throw error
    }
    return value
  }
  async function waitSource(tab, predicate) {
    const deadline = Date.now() + timeoutMs
    let value
    do {
      value = await sourceSnapshot(tab)
      if (predicate(value)) return value
      await bounded(() => tab.waitForTimeout(50), 'actual waitForTimeout')
    } while (Date.now() < deadline)
    const error = Error('Timed out waiting for actual Source state')
    error.sourceSnapshot = value
    throw error
  }
  async function freshSourceCopies(tab, index, targetIndexes, label) {
    // A paused, explicit public frame request defines a new causal copy window.
    // Native rows retain their own drawImage sequence, never a fabricated Core
    // token. Join them to the independently observed stable public frame tuple.
    await bounded(() => tab.locator('#source-paused').check(), 'actual check')
    await bounded(() => tab.waitForTimeout(idleMs), 'actual waitForTimeout')
    const before = await sourceSnapshot(tab)
    const baseline = await metadata(tab)
    await bounded(
      () =>
        tab
          .getByRole('button', {
            name: 'Request one completed Source frame',
            exact: true,
          })
          .click(),
      'actual click'
    )
    await bounded(
      () => tab.locator('.react-source-views').scrollIntoViewIfNeeded(),
      'actual scrollIntoViewIfNeeded'
    )
    let source,
      native,
      copies = [],
      targets = []
    const deadline = Date.now() + timeoutMs
    do {
      source = await sourceSnapshot(tab)
      native = await metadata(tab)
      const frame = source.sources[index].frame
      const previous = before.sources[index].frame
      targets = targetIndexes.map(
        (position) => native.views[position]?.identity
      )
      const current =
        frame &&
        source.sources[index].state.status === 'ready' &&
        frame.generation === source.sources[index].state.generation &&
        (!previous ||
          frame.generation !== previous.generation ||
          frame.sequence > previous.sequence)
      copies = native.copies.filter((copy) => {
        const view = native.views.find((view) => view.identity === copy.target)
        return (
          copy.sequence > baseline.calls.drawImage &&
          targets.includes(copy.target) &&
          copy.sourceWidth === frame?.width &&
          copy.sourceHeight === frame?.height &&
          copy.width === view?.width &&
          copy.height === view?.height
        )
      })
      const latest = targets.map((target) =>
        copies.filter((copy) => copy.target === target).at(-1)
      )
      const after = await sourceSnapshot(tab)
      const stable =
        frame &&
        JSON.stringify(after.sources[index].frame) === JSON.stringify(frame)
      const copied =
        targets.every((target) => target !== undefined) &&
        latest.every(Boolean) &&
        new Set(latest.filter(Boolean).map((copy) => copy.source)).size === 1
      if (
        current &&
        stable &&
        source.sources[index].pendingFrames === 0 &&
        (!native.wrapped.drawImage || copied)
      ) {
        const evidence = {
          source: after,
          sourceFrameBaseline: previous && { ...previous },
          sourceFrame: { ...frame },
          actualViewCanvases: native.views,
          copyWindow: {
            afterNativeSequence: baseline.calls.drawImage,
            throughNativeSequence: native.calls.drawImage,
          },
          copies: latest.filter(Boolean),
          join: 'fresh paused explicit-frame window; advanced, stable actual Core generation/sequence and matching native source dimensions',
        }
        check(label, native.wrapped.drawImage ? copied : null, evidence)
        report.outcomes.push({ case: currentCase, label, ...evidence })
        return {
          source: after,
          native,
          copies: latest.filter(Boolean),
          copySource: copied ? latest[0].source : null,
          baselineNativeSequence: baseline.calls.drawImage,
        }
      }
      await bounded(() => tab.waitForTimeout(50), 'actual waitForTimeout')
    } while (Date.now() < deadline)
    check(label, false, {
      source,
      native,
      copies,
      targets,
      baseline: baseline.calls,
    })
    const error = Error(
      'Fresh native View copies did not join the current public Source frame'
    )
    error.sourceSnapshot = source
    throw error
  }
  async function rememberFacade(tab) {
    await bounded(
      () =>
        tab.evaluate((key) => {
          window[key + '_retained'] = window.shadergradientStudy
        }, key),
      'actual evaluate'
    )
  }
  async function retired(tab) {
    await until(
      tab,
      (key) => window[key + '_retained']?.observe().retirement.settled === true,
      key
    )
    const value = await bounded(
      () => tab.evaluate((key) => window[key + '_retained'].observe(), key),
      'actual evaluate'
    )
    check(
      'retained old facade acknowledges actual aggregate disposal',
      value.retirement.requested &&
        value.retirement.settled &&
        !value.retirement.failed &&
        value.pendingGenerations.length === 0,
      value
    )
    return value
  }
  const handlers = {
    async 'client-ssr-smoke'(tab) {
      const response = await bounded(
        () =>
          tab.request.get(baseURL.href, {
            timeout: timeoutMs,
          }),
        'actual HTTP get'
      )
      const html = await bounded(() => response.text(), 'actual response text')
      const shell = await bounded(
        () =>
          tab.evaluate((html) => {
            const document = new DOMParser().parseFromString(html, 'text/html')
            return {
              root: document.documentElement.localName,
              controls: document.querySelectorAll(
                'input,select,button,textarea'
              ).length,
              main: document.querySelector('main') !== null,
              scripts: document.scripts.length,
            }
          }, html),
        'actual evaluate'
      )
      const serverControls = shell.main && shell.controls > 0
      report.capabilities.ssr = serverControls
        ? 'server-controls-present'
        : null
      check(
        'real HTTP application shell is available',
        response.ok() &&
          shell.root === 'html' &&
          (shell.main || shell.scripts > 0),
        { status: response.status(), shell }
      )
      check('server rendered controls', serverControls ? true : null, {
        shell,
        reason: serverControls
          ? null
          : 'This client application serves an HTML mount shell, not SSR controls.',
      })
      check(
        'client has accessible named controls',
        (await bounded(
          () =>
            tab
              .getByRole('combobox', { name: 'Public entry', exact: true })
              .count(),
          'actual count'
        )) > 0 &&
          (await bounded(
            () =>
              tab
                .getByRole('button', { name: /^(Pause|Resume) motion$/ })
                .isEnabled(),
            'actual isEnabled'
          ))
      )
      await capture(tab, 'client-native-preview')
    },
    async presets(tab) {
      const choices = await bounded(
        () =>
          tab
            .locator('#preset option')
            .evaluateAll((nodes) =>
              nodes
                .filter((node) => !node.disabled)
                .map((node) => ({ value: node.value, label: node.textContent }))
            ),
        'actual evaluateAll'
      )
      report.capabilities.presets = choices
      for (const choice of choices) {
        await advanceBy(tab, () =>
          tab.locator('#preset').selectOption(choice.value)
        )
        await pause(tab)
        await capture(tab, 'preset-' + choice.value)
      }
    },
    async 'shader-shape-variants'(tab) {
      const shaders = await bounded(
        () =>
          tab
            .locator('#shader option')
            .evaluateAll((nodes) => nodes.map((node) => node.value)),
        'actual evaluateAll'
      )
      const shapes = await bounded(
        () =>
          tab
            .locator('#shape option')
            .evaluateAll((nodes) => nodes.map((node) => node.value)),
        'actual evaluateAll'
      )
      report.capabilities.variants = { shaders, shapes }
      for (const shader of shaders)
        for (const shape of shapes) {
          await pause(tab)
          await advanceBy(tab, () =>
            tab.locator('#shader').selectOption(shader)
          )
          await advanceBy(tab, () => tab.locator('#shape').selectOption(shape))
          await capture(tab, shader + '-' + shape)
        }
    },
    async 'backend-retirement'(tab) {
      for (const preference of ['webgl2', 'auto']) {
        // Recreate even when selecting the already-current preference.
        await rememberFacade(tab)
        if (
          (await bounded(
            () => tab.locator('#backend').inputValue(),
            'actual inputValue'
          )) === preference
        )
          await bounded(
            () =>
              tab
                .getByRole('button', {
                  name: 'Recreate selected Canvas',
                  exact: true,
                })
                .click(),
            'actual click'
          )
        else
          await bounded(
            () => tab.locator('#backend').selectOption(preference),
            'actual selectOption'
          )
        await retired(tab)
        const value = await completed(tab)
        check(
          'actual backend is supported for preference ' + preference,
          preference === 'webgl2'
            ? value.rendererState.backend === 'webgl2'
            : ['webgpu', 'webgl2'].includes(value.rendererState.backend),
          value
        )
        await capture(tab, 'backend-' + preference)
      }
      report.capabilities.autoFallback =
        (await observe(tab)).rendererState.backend === 'webgl2'
          ? 'observed-common-webgl2'
          : null
      if (report.capabilities.autoFallback === null)
        report.limitations.push(
          'This cell selected native WebGPU in auto mode; unavailable-WebGPU auto fallback must be exercised in the parent fallback cell.'
        )
    },
    async 'pause-resume'(tab) {
      await details(tab, 'Time, loop, range')
      await bounded(() => tab.locator('#loop').uncheck(), 'actual uncheck')
      await bounded(() => tab.locator('#range').uncheck(), 'actual uncheck')
      await pause(tab)
      await seekProjected(tab, 7.3)
      for (let cycle = 0; cycle < 2; cycle++) {
        const held = await stablePhase(
          tab,
          await observe(tab),
          'paused phase holds cycle ' + cycle
        )
        const pausedNative = await metadata(tab)
        await bounded(() => tab.waitForTimeout(idleMs), 'actual waitForTimeout')
        const idleNative = await metadata(tab)
        check(
          'paused scheduler does not perform native scene draws cycle ' + cycle,
          held.rendererState.backend === 'webgpu'
            ? pausedNative.wrapped.gpuPresent
              ? pausedNative.calls.gpuPresent === idleNative.calls.gpuPresent
              : null
            : [
                pausedNative.wrapped.glDraw,
                pausedNative.wrapped.glDrawArrays,
                pausedNative.wrapped.glDrawInstanced,
                pausedNative.wrapped.glArraysInstanced,
              ].every(Boolean)
            ? pausedNative.calls.glDraw === idleNative.calls.glDraw
            : null,
          { before: pausedNative.calls, after: idleNative.calls }
        )
        await bounded(
          () =>
            tab
              .getByRole('button', { name: 'Resume motion', exact: true })
              .click(),
          'actual click'
        )
        const resumed = await completedMatching(
          tab,
          held.frame,
          (value) =>
            value.frame.generation === held.frame.generation &&
            value.frame.camera.identity === held.frame.camera.identity &&
            value.frame.shaderTime > held.frame.shaderTime &&
            value.frame.shaderTime - held.frame.shaderTime < 2,
          'resume completes phase-continuous actual shaderTime advancement'
        )
        const running = await completedMatching(
          tab,
          resumed.frame,
          (value) =>
            value.frame.generation === resumed.frame.generation &&
            value.frame.camera.identity === resumed.frame.camera.identity &&
            value.frame.shaderTime > resumed.frame.shaderTime,
          'resumed native timeline continues actual shaderTime advancement'
        )
        check(
          'resume preserves timeline and advances cycle ' + cycle,
          running.frame.generation === held.frame.generation &&
            running.frame.camera.identity === held.frame.camera.identity &&
            running.frame.shaderTime > held.frame.shaderTime &&
            resumed.frame.shaderTime >= held.frame.shaderTime &&
            resumed.frame.shaderTime - held.frame.shaderTime < 2,
          { held, resumed, running, rawElapsed: null }
        )
        await pause(tab)
      }
      await capture(tab, 'twice-resumed-held-phase')
    },
    async 'time-controls'(tab) {
      await pause(tab)
      await details(tab, 'Time, loop, range')
      await bounded(() => tab.locator('#loop').uncheck(), 'actual uncheck')
      await bounded(() => tab.locator('#range').uncheck(), 'actual uncheck')
      let value = await seekProjected(tab, 8.7)
      await advanceBy(
        tab,
        () => tab.locator('#grain').uncheck(),
        (value) =>
          completedSceneMatches(
            tab,
            value,
            (diagnostics) => diagnostics.frame.path === 'direct'
          ),
        'grain off completes the actual direct native path before time sampling'
      )
      check(
        'finite explicit seek is projected without mapping',
        Math.abs(value.frame.shaderTime - 8.7) < 1e-6,
        value
      )
      value = await advanceBy(
        tab,
        () => range(tab, 'speed', 'Home'),
        (value) =>
          value.frame.shaderSpeed === 0 && projectedPhaseIs(value, 8.7),
        'zero speed reaches the actual completed material uSpeed uniform at held phase'
      )
      const zeroStill = await capture(
        tab,
        'zero-speed-held-native-image',
        tab.locator('.react-preview canvas').first()
      )
      await bounded(
        () =>
          tab
            .getByRole('button', { name: 'Resume motion', exact: true })
            .click(),
        'actual click'
      )
      const zeroSpeed = await completedMatching(
        tab,
        value.frame,
        (current) =>
          current.frame.shaderSpeed === 0 &&
          current.frame.generation === value.frame.generation &&
          current.frame.camera.identity === value.frame.camera.identity &&
          current.frame.shaderTime > value.frame.shaderTime,
        'zero-speed playback completes actual input shaderTime advancement with uSpeed zero'
      )
      check(
        'zero shader speed does not pause completed input shaderTime',
        zeroSpeed.frame.shaderTime > value.frame.shaderTime,
        { before: value, after: zeroSpeed, rawElapsed: null }
      )
      const zeroRunning = await capture(
        tab,
        'zero-speed-running-native-image',
        tab.locator('.react-preview canvas').first()
      )
      check(
        'zero speed holds actual rendered pixels while the input uniform advances',
        pixelDelta(zeroStill, zeroRunning) <= 1,
        {
          meanAbsoluteSampleDelta: pixelDelta(zeroStill, zeroRunning),
          rawElapsed: null,
        }
      )
      await pause(tab)
      // Playback advanced the held uniform, but not the declared prop. An
      // unchanged declaration is intentionally not a seek.
      await seekProjected(tab, 8.6)
      await seekProjected(tab, 8.7)
      const maxSpeed = Number(
        await bounded(
          () => tab.locator('#speed').getAttribute('max'),
          'actual speed endpoint'
        )
      )
      const nonzero = await advanceBy(
        tab,
        () => range(tab, 'speed', 'End'),
        (value) =>
          value.frame.shaderSpeed === maxSpeed && projectedPhaseIs(value, 8.7),
        'nonzero speed reaches the actual completed material uSpeed uniform without changing held phase'
      )
      const movingInput = await capture(
        tab,
        'nonzero-speed-same-seek-native-image',
        tab.locator('.react-preview canvas').first()
      )
      check(
        'speed changes actual pixels, not the observed input time uniform',
        Math.abs(nonzero.frame.shaderTime - 8.7) < 1e-6 &&
          pixelDelta(zeroStill, movingInput) > 1,
        {
          meanAbsoluteSampleDelta: pixelDelta(zeroStill, movingInput),
          nonzero,
          meaning: 'causality only, not artistic equivalence',
        }
      )
      await bounded(
        () => tab.locator('#loop-duration').fill('3'),
        'actual fill'
      )
      await advanceBy(
        tab,
        () => tab.locator('#loop').check(),
        (value) => projectedPhaseIs(value, 2.7),
        'enabled three-second loop projects the held declaration 8.7 to actual 2.7'
      )
      value = await seekProjected(tab, -1, 2)
      check(
        'negative seek wraps positively in loop',
        Math.abs(value.frame.shaderTime - 2) < 1e-6,
        value
      )
      await bounded(() => tab.locator('#rangeStart').fill('10'), 'actual fill')
      await bounded(() => tab.locator('#rangeEnd').fill('14'), 'actual fill')
      await bounded(() => tab.locator('#range').check(), 'actual check')
      value = await seekProjected(tab, 7, 1)
      check(
        'loop wins over range',
        Math.abs(value.frame.shaderTime - 1) < 1e-6,
        value
      )
      value = await advanceBy(
        tab,
        () => tab.locator('#loop').uncheck(),
        (value) => projectedPhaseIs(value, 13),
        'loop off completes actual offset-origin range projection at 13'
      )
      check(
        'range uses offset origin',
        Math.abs(value.frame.shaderTime - 13) < 1e-6,
        value
      )
      value = await advanceBy(
        tab,
        () => tab.locator('#rangeEnd').fill('9'),
        (value) => projectedPhaseIs(value, 7),
        'invalid range completes actual unmapped projected shaderTime 7'
      )
      check(
        'invalid range falls through to unchanged projected seek',
        Math.abs(value.frame.shaderTime - 7) < 1e-6,
        value
      )
      await bounded(
        () => tab.locator('#query').fill('?uTime=5&uSpeed=0&shader=cosmic'),
        'actual fill'
      )
      value = await advanceBy(
        tab,
        () => tab.locator('#query-mode').check(),
        (value) => projectedPhaseIs(value, 5) && value.frame.shaderSpeed === 0,
        'query finite seek reaches actual shader material at 5'
      )
      check(
        'query finite seek reaches actual shader material',
        Math.abs(value.frame.shaderTime - 5) < 1e-6,
        value
      )
      await capture(tab, 'seek-loop-range-query')
    },
    async 'camera-controls'(tab) {
      await pause(tab)
      await details(tab, 'Camera & light')
      const before = await observe(tab)
      let expectedOrbit
      const orbit = await advanceBy(
        tab,
        async () => {
          await range(tab, 'azimuth', 'End')
          const azimuth =
            (Number(
              await bounded(
                () => tab.locator('#azimuth').inputValue(),
                'actual inputValue'
              )
            ) *
              Math.PI) /
            180
          const polar =
            (Number(
              await bounded(
                () => tab.locator('#polar').inputValue(),
                'actual inputValue'
              )
            ) *
              Math.PI) /
            180
          const radius = Math.hypot(...before.frame.camera.position)
          expectedOrbit = [
            radius * Math.sin(polar) * Math.sin(azimuth),
            radius * Math.cos(polar),
            radius * Math.sin(polar) * Math.cos(azimuth),
          ]
        },
        (value) =>
          value.frame.camera.identity === before.frame.camera.identity &&
          value.frame.generation === before.frame.generation &&
          positionNear(value.frame.camera.position, expectedOrbit) &&
          !positionNear(
            value.frame.camera.position,
            before.frame.camera.position
          ) &&
          Math.abs(value.frame.shaderTime - before.frame.shaderTime) < 1e-6,
        'keyboard orbit completes the requested actual camera pose at held phase'
      )
      check(
        'keyboard orbit changes actual camera pose at held phase',
        orbit.frame.camera.identity === before.frame.camera.identity &&
          JSON.stringify(orbit.frame.camera.position) !==
            JSON.stringify(before.frame.camera.position) &&
          Math.abs(orbit.frame.shaderTime - before.frame.shaderTime) < 1e-6,
        { before, orbit }
      )
      let expectedFov
      const fov = await advanceBy(
        tab,
        async () => {
          await range(tab, 'fov', 'End')
          expectedFov = Number(
            await bounded(
              () => tab.locator('#fov').inputValue(),
              'actual inputValue'
            )
          )
        },
        (value) =>
          value.frame.camera.fov === null ||
          (value.frame.camera.identity === orbit.frame.camera.identity &&
            value.frame.camera.fov === expectedFov &&
            Math.abs(value.frame.shaderTime - orbit.frame.shaderTime) < 1e-6),
        'FOV reaches actual completed camera projection'
      )
      check(
        'FOV changes actual perspective camera or is explicitly unsupported',
        fov.frame.camera.fov === null
          ? null
          : fov.frame.camera.fov !== orbit.frame.camera.fov,
        { orbit, fov }
      )
      const canvas = tab.locator('.react-preview canvas').first()
      await bounded(
        () => canvas.scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      const box = await bounded(
        () => canvas.boundingBox(),
        'actual boundingBox'
      )
      const admission = await bounded(
        () =>
          canvas.evaluate((node) => {
            const box = node.getBoundingClientRect()
            const hit = document.elementFromPoint(
              box.x + box.width * 0.5,
              box.y + box.height * 0.5
            )
            return {
              pointerEvents: getComputedStyle(node).pointerEvents,
              hitCanvas: hit === node,
              hitTag: hit?.tagName ?? null,
              hitRole: hit?.getAttribute('role') ?? null,
            }
          }),
        'actual evaluate'
      )
      check(
        'public Canvas admits the real pointer gesture',
        admission.pointerEvents !== 'none' && admission.hitCanvas,
        admission
      )
      if (admission.pointerEvents === 'none' || !admission.hitCanvas)
        throw Error('Public studio Canvas does not admit pointer interaction')
      await bounded(
        () =>
          tab.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.45),
        'actual mouse move'
      )
      await bounded(() => tab.mouse.down(), 'actual mouse down')
      await bounded(
        () =>
          tab.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.52, {
            steps: 8,
          }),
        'actual mouse move'
      )
      await bounded(() => tab.mouse.up(), 'actual mouse up')
      const dragged = await completedMatching(
        tab,
        fov.frame,
        (value) =>
          value.frame.camera.identity === fov.frame.camera.identity &&
          value.frame.generation === fov.frame.generation &&
          !positionNear(
            value.frame.camera.position,
            fov.frame.camera.position
          ) &&
          Math.abs(value.frame.shaderTime - fov.frame.shaderTime) < 1e-6,
        'real pointer orbit completes a changed actual camera pose at held phase'
      )
      check(
        'pointer orbit changes actual camera',
        JSON.stringify(dragged.frame.camera.position) !==
          JSON.stringify(fov.frame.camera.position),
        { fov, dragged }
      )
      const reset = await advanceBy(
        tab,
        () => tab.getByRole('button', { name: /^Reset to / }).click(),
        (value) =>
          positionNear(
            value.frame.camera.position,
            before.frame.camera.position
          ) && value.frame.camera.fov === before.frame.camera.fov,
        'reset restores the observed preset camera pose and projection'
      )
      check(
        'reset changes actual camera projection or pose',
        JSON.stringify(reset.frame.camera) !==
          JSON.stringify(dragged.frame.camera),
        { dragged, reset }
      )
      await capture(tab, 'orbit-fov-reset')
    },
    async 'surface-light'(tab) {
      await pause(tab)
      await bounded(() => tab.locator('#grain').uncheck(), 'actual uncheck')
      let value = await advanceBy(
        tab,
        () => tab.locator('#grain').check(),
        (value) =>
          completedSceneMatches(
            tab,
            value,
            (diagnostics) => diagnostics.frame.path === 'grain'
          ),
        'grain on completes the actual final native grain path'
      )
      await details(tab, 'Actual renderer, frame')
      let diagnostics = await sceneDiagnostics(tab)
      check(
        'grain reaches actual completed output path',
        diagnostics.frame?.path === 'grain',
        diagnostics
      )
      value = await advanceBy(
        tab,
        () => tab.locator('#axes').check(),
        (current) =>
          projectedPhaseIs(current, value.frame.shaderTime) &&
          completedSceneMatches(
            tab,
            current,
            (diagnostics) => diagnostics.frame.path === 'grain'
          ),
        'axes edit completes native grain output at the held phase'
      )
      await capture(tab, 'grain-and-axes')
      await details(tab, 'Camera & light')
      const record = owners.get(tab)
      const http = [],
        tasks = new Set()
      let httpOverflow = false
      const finished = (request) => {
        if (!/\.hdr(?:\?|$)/i.test(request.url())) return
        if (http.length >= 64) {
          if (!httpOverflow) {
            httpOverflow = true
            const error = operationError(
              'hdr-evidence-capacity',
              'Actual HDR response metadata capacity exceeded'
            )
            retainError(record, error)
            originalErrors.push(error)
            report.failures.push({
              case: 'surface-light',
              original: describe(error),
            })
          }
          return
        }
        const row = {
          sequence: http.length + 1,
          url: request.url(),
          requestFinished: true,
          status: null,
          bodyBytes: null,
          bodySHA256: null,
          original: null,
        }
        http.push(row)
        const task = (async () => {
          try {
            const response = await bounded(
              () => request.response(),
              'actual finished HDR response',
              { record }
            )
            if (!response)
              throw Error('Finished HDR request has no actual browser response')
            row.status = response.status()
            const bytes = await bounded(
              () => response.body(),
              'actual finished HDR response body',
              { record }
            )
            row.bodyBytes = bytes.length
            if (bytes.length > evidenceLimit)
              throw Error('HDR response body exceeds bounded evidence capacity')
            const digest = await bounded(
              () => crypto.subtle.digest('SHA-256', bytes),
              'actual HDR response body digest',
              { record }
            )
            row.bodySHA256 = Buffer.from(digest).toString('hex')
          } catch (error) {
            row.original = describe(error)
            retainError(record, error)
            originalErrors.push(error)
            report.originals.push({
              case: 'surface-light',
              kind: 'actual-hdr-body',
              ...row.original,
            })
            check(
              'actual HDR response body remains observable without dispatch errors',
              false,
              row
            )
          }
        })()
        tasks.add(task)
        task.then(
          () => tasks.delete(task),
          (error) => {
            tasks.delete(task)
            retainError(record, error)
            originalErrors.push(error)
            report.failures.push({
              case: 'surface-light',
              original: describe(error),
            })
          }
        )
      }
      tab.on('requestfinished', finished)
      try {
        const environments = await bounded(
          () =>
            tab
              .locator('#environment option')
              .evaluateAll((nodes) => nodes.map((node) => node.value)),
          'actual environment options'
        )
        let first = true
        for (const env of environments) {
          const before = await observe(tab)
          const priorTexture = before.frame.environment.textureUUID
          const httpBoundary = http.length
          // Current public Core environmentManifest maps each exposed key to
          // its same-named .hdr file. The observed URL still comes only from
          // the original browser Request, never from this expected selector.
          const expectedFilename = env + '.hdr'
          const matchingResponse = () =>
            http.find(
              (row) =>
                row.sequence > httpBoundary &&
                new URL(row.url).pathname.endsWith('/' + expectedFilename) &&
                row.requestFinished &&
                row.status >= 200 &&
                row.status < 300 &&
                row.bodyBytes > 0 &&
                typeof row.bodySHA256 === 'string' &&
                !row.original
            )
          value = await advanceBy(
            tab,
            async () => {
              if (first)
                await bounded(
                  () => tab.locator('#light').selectOption('env'),
                  'actual selectOption'
                )
              await bounded(
                () => tab.locator('#environment').selectOption(env),
                'actual selectOption'
              )
            },
            (current) => {
              const environment = current.frame.environment
              return (
                environment.status === 'ready' &&
                environment.textureUUID !== null &&
                environment.textureUUID !== priorTexture &&
                environment.width > 0 &&
                environment.height > 0 &&
                typeof environment.dataFingerprint === 'string' &&
                environment.fingerprintScope ===
                  'sampled-image-data-max4096-bytes' &&
                projectedPhaseIs(current, before.frame.shaderTime) &&
                matchingResponse() !== undefined &&
                completedSceneMatches(
                  tab,
                  current,
                  (diagnostics) =>
                    diagnostics.frame.path === 'grain' &&
                    diagnostics.frame.environment === 'ready'
                )
              )
            },
            'selected HDR ' +
              env +
              ' completes a fresh installed texture and matching actual HTTP body at held grain phase'
          )
          first = false
          diagnostics = await sceneDiagnostics(tab)
          const response = matchingResponse()
          const evidence = {
            observation: value,
            diagnostics,
            response,
            previousTextureUUID: priorTexture,
            join: 'actual finished HTTP URL/raw body SHA256 plus new installed decoded-texture UUID/fingerprint and the same current completed grain frame; decoded fingerprint is not the raw file hash',
          }
          check(
            'HDR completes with actual environment ' + env,
            value.frame.environment.status === 'ready' &&
              diagnostics.frame.environment === 'ready' &&
              value.frame.environment.textureUUID !== priorTexture &&
              !!response,
            evidence
          )
          report.outcomes.push({
            case: currentCase,
            label: 'actual-hdr-installation-' + env,
            ...evidence,
          })
          await capture(tab, 'hdr-' + env)
        }
        const held = value.frame.shaderTime
        await advanceBy(
          tab,
          () => tab.locator('#grain').uncheck(),
          (current) =>
            projectedPhaseIs(current, held) &&
            completedSceneMatches(
              tab,
              current,
              (diagnostics) => diagnostics.frame.path === 'direct'
            ),
          'grain off completes the actual final native direct path'
        )
        diagnostics = await sceneDiagnostics(tab)
        check(
          'grain off restores actual direct completed path',
          diagnostics.frame?.path === 'direct',
          diagnostics
        )
        value = await advanceBy(
          tab,
          () => tab.locator('#light').selectOption('3d'),
          (current) =>
            projectedPhaseIs(current, held) &&
            current.frame.environment.status === 'disabled' &&
            current.frame.environment.textureUUID === null &&
            completedSceneMatches(
              tab,
              current,
              (diagnostics) =>
                diagnostics.frame.path === 'direct' &&
                diagnostics.frame.environment === 'disabled'
            ),
          'ambient light completes actual HDR removal at held direct phase'
        )
        check(
          'ambient light retires the installed HDR selection without seeking',
          value.frame.environment.status === 'disabled' &&
            value.frame.environment.textureUUID === null &&
            projectedPhaseIs(value, held),
          value
        )
      } finally {
        tab.off('requestfinished', finished)
        await cleanupAttempt(
          record,
          'actual HDR response evidence settlement',
          () => Promise.allSettled([...tasks])
        )
        report.outcomes.push({
          case: 'surface-light',
          label: 'original-finished-hdr-responses',
          http,
        })
      }
    },
    async 'paused-resize'(tab) {
      const before = await pause(tab)
      const height = await advanceBy(
        tab,
        () => range(tab, 'preview-size', 'End'),
        (value) =>
          value.frame.height !== before.frame.height &&
          value.frame.generation === before.frame.generation &&
          projectedPhaseIs(value, before.frame.shaderTime),
        'paused preview resize completes changed actual native height at held phase'
      )
      check(
        'paused preview resize changes real drawing buffer without seeking',
        height.frame.height !== before.frame.height &&
          height.frame.generation === before.frame.generation &&
          Math.abs(height.frame.shaderTime - before.frame.shaderTime) < 1e-6,
        { before, height }
      )
      const density = await advanceBy(
        tab,
        () => tab.locator('#pixel-density').selectOption('0.5'),
        (value) =>
          value.frame.width !== height.frame.width &&
          value.frame.height !== height.frame.height &&
          value.frame.generation === height.frame.generation &&
          projectedPhaseIs(value, height.frame.shaderTime),
        'paused DPR resize completes changed actual native dimensions at held phase'
      )
      check(
        'paused DPR resize updates completed native dimensions',
        density.frame.width !== height.frame.width &&
          density.frame.height !== height.frame.height &&
          Math.abs(density.frame.shaderTime - height.frame.shaderTime) < 1e-6,
        { height, density }
      )
      const old = await observe(tab)
      await bounded(
        () => tab.setViewportSize({ width: 1050, height: 800 }),
        'actual setViewportSize'
      )
      await completed(tab, old.frame)
      await stablePhase(
        tab,
        await observe(tab),
        'paused viewport resize holds projected phase'
      )
      await capture(tab, 'paused-resized-native-buffer')
    },
    async 'source-views'(tab) {
      await pause(tab)
      await details(tab, 'Actual Source observations')
      await bounded(
        () => tab.locator('.react-source-views').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      let source = await waitSource(
        tab,
        (value) => value.sources[0].frame && value.sources[0].visibleViews >= 2
      )
      let presentation = await freshSourceCopies(
        tab,
        0,
        [0, 1],
        'initial Views copy a fresh current Source A frame'
      )
      source = presentation.source
      await capture(tab, 'source-two-crops', tab.locator('.react-source-views'))
      const offscreenGeneration = source.sources[0].frame.generation
      await bounded(
        () => tab.locator('.studio-footer').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      source = await waitSource(
        tab,
        (value) =>
          value.sources.every(
            (item) => item.visibleViews === 0 && item.pendingFrames === 0
          ) &&
          Object.values(value.canvasOwners).length > 0 &&
          Object.values(value.canvasOwners).every((state) =>
            ['disposed', 'deferred'].includes(state.status)
          )
      )
      check(
        'mounted offscreen Views release genuine native demand and resources',
        true,
        source
      )
      await bounded(
        () => tab.locator('.react-source-views').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      source = await waitSource(
        tab,
        (value) =>
          value.sources[0].visibleViews >= 2 &&
          value.sources[0].frame?.generation !== offscreenGeneration &&
          value.sources[0].frame?.generation ===
            value.sources[0].state.generation &&
          value.sources[0].state.status === 'ready'
      )
      check(
        'mounted View visibility reentry obtains a fresh actual Source generation',
        true,
        source
      )
      presentation = await freshSourceCopies(
        tab,
        0,
        [0, 1],
        'visible View reentry copies a fresh current Source A frame'
      )
      source = presentation.source
      const oldSequence = source.sources[0].frame.sequence
      await range(tab, 'source-width', 'End')
      await bounded(
        () => tab.locator('.react-source-views').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      source = await waitSource(
        tab,
        (value) =>
          value.sources[0].frame?.sequence > oldSequence &&
          value.sources[0].frame.width !== source.sources[0].frame.width
      )
      check(
        'paused Source resize produces a new actual frame',
        !!source.sources[0].frame,
        source
      )
      presentation = await freshSourceCopies(
        tab,
        0,
        [0, 1],
        'paused Source resize reaches both actual View copies'
      )
      source = presentation.source
      const sourceACopyIdentity = presentation.copySource
      await bounded(
        () => tab.locator('#source-binding').selectOption('1'),
        'actual selectOption'
      )
      await bounded(
        () => tab.locator('.react-source-views').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      source = await waitSource(
        tab,
        (value) => value.sources[1].frame && value.sources[1].visibleViews > 0
      )
      check(
        'rebind initializes actual Source B independently',
        source.sources[1].frame.generation !== null,
        source
      )
      presentation = await freshSourceCopies(
        tab,
        1,
        [0],
        'producer rebind presents a fresh current Source B copy'
      )
      source = presentation.source
      check(
        'View 2 remains isolated from newly bound Source B',
        presentation.native.wrapped.drawImage
          ? presentation.copySource !== sourceACopyIdentity &&
              !presentation.native.copies.some(
                (copy) =>
                  copy.sequence > presentation.baselineNativeSequence &&
                  copy.target === presentation.native.views[1]?.identity &&
                  copy.source === presentation.copySource
              )
          : null,
        { source, sourceACopyIdentity, presentation }
      )
      await capture(
        tab,
        'source-isolated-rebinding',
        tab.locator('.react-source-views')
      )
      await bounded(
        () => tab.locator('#view-binding').selectOption('1'),
        'actual selectOption'
      )
      await bounded(
        () => tab.locator('.react-source-views').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      source = await waitSource(
        tab,
        (value) => value.sources[1].visibleViews >= 2
      )
      presentation = await freshSourceCopies(
        tab,
        1,
        [0, 1],
        'View 2 rebind copies a fresh current Source B frame'
      )
      source = presentation.source
      const preRetirement = source.sources[1].frame
      await bounded(
        () => tab.locator('#source-views').uncheck(),
        'actual uncheck'
      )
      source = await waitSource(
        tab,
        (value) =>
          value.sources.every(
            (item) => item.visibleViews === 0 && item.pendingFrames === 0
          ) &&
          Object.values(value.canvasOwners).length > 0 &&
          Object.values(value.canvasOwners).every((state) =>
            ['disposed', 'deferred'].includes(state.status)
          )
      )
      check(
        'zero View demand acknowledges actual owner retirement',
        true,
        source
      )
      await bounded(() => tab.locator('#source-views').check(), 'actual check')
      await bounded(
        () => tab.locator('.react-source-views').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      source = await waitSource(
        tab,
        (value) =>
          value.sources[1].visibleViews >= 2 &&
          value.sources[1].frame?.generation !== preRetirement.generation &&
          value.sources[1].frame?.generation ===
            value.sources[1].state.generation &&
          value.sources[1].state.status === 'ready'
      )
      presentation = await freshSourceCopies(
        tab,
        1,
        [0, 1],
        'remounted Views copy a fresh current Source B generation'
      )
      source = presentation.source
      await capture(
        tab,
        'source-reentry-two-crops',
        tab.locator('.react-source-views')
      )
      await bounded(
        () =>
          tab
            .getByRole('button', { name: 'Retire producer', exact: true })
            .click(),
        'actual click'
      )
      source = await waitSource(tab, (value) =>
        Object.values(value.canvasOwners).every((state) =>
          ['disposed', 'deferred'].includes(state.status)
        )
      )
      check('producer unmount waits for real disposal callbacks', true, source)
      const retiredGeneration = source.sources[1].frame?.generation
      await bounded(
        () => tab.locator('#source-views').uncheck(),
        'actual uncheck'
      )
      await bounded(
        () =>
          tab
            .getByRole('button', { name: 'Mount producer', exact: true })
            .click(),
        'actual click'
      )
      await bounded(
        () =>
          tab
            .getByRole('button', {
              name: 'Request one completed Source frame',
              exact: true,
            })
            .click(),
        'actual click'
      )
      source = await waitSource(
        tab,
        (value) =>
          value.sources[1].frame?.generation !== retiredGeneration &&
          value.sources[1].pendingFrames === 0 &&
          value.sources.every((item) => item.visibleViews === 0) &&
          Object.values(value.canvasOwners).every((state) =>
            ['disposed', 'deferred'].includes(state.status)
          )
      )
      check(
        'explicit no-View lease obtains a genuine frame and retires after release',
        true,
        source
      )
      await bounded(() => tab.locator('#source-views').check(), 'actual check')
      await bounded(
        () => tab.locator('.react-source-views').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      source = await waitSource(
        tab,
        (value) =>
          value.sources[1].visibleViews >= 2 &&
          value.sources[1].state.status === 'ready' &&
          value.sources[1].frame?.generation ===
            value.sources[1].state.generation
      )
      presentation = await freshSourceCopies(
        tab,
        1,
        [0, 1],
        'Views after no-View lease copy a fresh current Source B frame'
      )
      source = presentation.source
      await capture(
        tab,
        'source-after-no-view-explicit-frame',
        tab.locator('.react-source-views')
      )
      source = await sourceSnapshot(tab)
      check(
        'all Source and View presentations finish without diagnostics',
        source.errors.length === 0,
        source.errors
      )
      report.outcomes.push({
        case: currentCase,
        label: 'native-source-metadata',
        source,
        native: await metadata(tab),
      })
    },
    async 'classic-comparison'(tab) {
      await pause(tab)
      await rememberFacade(tab)
      await bounded(
        () => tab.locator('#render-lane').selectOption('classic'),
        'actual selectOption'
      )
      await retired(tab)
      await details(tab, 'Actual renderer, frame')
      await until(tab, () => {
        const text = document.querySelector('.react-observe pre')?.textContent
        if (!text) return false
        const value = JSON.parse(text)
        return (
          value.binding === 'classic' &&
          value.backend === 'webgl2' &&
          value.frame?.width > 0
        )
      })
      const classic = JSON.parse(
        await bounded(
          () => tab.locator('.react-observe pre').textContent(),
          'actual textContent'
        )
      )
      check(
        'explicit classic entry survives with real WebGL2 completed frame',
        classic.binding === 'classic' && classic.rendererState === null,
        classic
      )
      await capture(tab, 'explicit-classic-comparison')
      await bounded(
        () => tab.locator('#render-lane').selectOption('modern'),
        'actual selectOption'
      )
      await completed(tab)
      await capture(tab, 'modern-after-classic')
    },
    async 'hdr-failure-recovery'(tab) {
      let failures = 0
      const record = owners.get(tab)
      const routePattern = /\.hdr(?:\?|$)/i
      record.routes.add(routePattern)
      await bounded(
        () =>
          tab.route(routePattern, async (route) => {
            failures++
            await bounded(
              () =>
                route.fulfill({
                  status: 503,
                  contentType: 'text/plain',
                  body: 'Qualification: original HDR HTTP service unavailable',
                }),
              'actual route fulfill',
              { record }
            )
          }),
        'actual route installation',
        { record }
      )
      await bounded(
        () => tab.locator('#shader').selectOption('glass'),
        'actual selectOption'
      )
      await bounded(
        () =>
          tab
            .getByRole('button', { name: 'Reload studio', exact: true })
            .waitFor(),
        'actual waitFor'
      )
      const alerts = await bounded(
        () => tab.getByRole('alert').allTextContents(),
        'actual allTextContents'
      )
      const observation = await observe(tab)
      check(
        'actual HTTP HDR failure is actionable and retains original diagnostic',
        failures > 0 &&
          alerts.some((text) => text.trim().length > 20) &&
          observation.errors.length > 0,
        { failures, alerts, observation }
      )
      await capture(tab, 'hdr-http-failure', tab.locator('.react-scene-panel'))
      await bounded(() => tab.unroute(routePattern), 'actual route removal', {
        record,
      })
      record.routes.delete(routePattern)
      await bounded(
        () =>
          tab
            .getByRole('button', { name: 'Reload studio', exact: true })
            .click(),
        'actual click'
      )
      await completed(tab)
      await bounded(
        () => tab.locator('#shader').selectOption('glass'),
        'actual selectOption'
      )
      await completed(tab)
      await capture(tab, 'hdr-real-network-recovery')
    },
    async 'hdr-late-completion'(tab) {
      const record = owners.get(tab)
      const routePattern = /\.hdr(?:\?|$)/i
      let release,
        requested = false,
        responseStatus = null,
        completionError = null
      let retirementRequested = false,
        retirementAcknowledged = false,
        released = false
      const gate = new Promise((resolve) => {
        release = resolve
      })
      const routeTasks = new Set(),
        networkErrors = [],
        delivery = [],
        requests = []
      const failedRequests = new Map(),
        responses = new Map(),
        finishedRequests = new Set(),
        urlOrdinals = new Map()
      const baselineHTTP = (await metadata(tab)).http.length
      const failed = (request) => {
        if (/\.hdr(?:\?|$)/i.test(request.url()))
          failedRequests.set(request, {
            failure: request.failure(),
            afterRetirementRequest: retirementRequested,
            beforeGateRelease: !released,
          })
      }
      const responded = (response) => {
        if (/\.hdr(?:\?|$)/i.test(response.url()))
          responses.set(response.request(), {
            url: response.url(),
            status: response.status(),
          })
      }
      const finished = (request) => {
        if (/\.hdr(?:\?|$)/i.test(request.url())) finishedRequests.add(request)
      }
      tab.on('requestfailed', failed)
      tab.on('response', responded)
      tab.on('requestfinished', finished)
      async function cancellation(request, row) {
        const native = await metadata(tab)
        const signal = native.http.filter(
          (entry) => entry.identity > baselineHTTP && entry.url === row.url
        )[row.urlOrdinal]
        const failure = failedRequests.get(request)
        return {
          verified:
            retirementAcknowledged &&
            native.wrapped.fetchAbort &&
            signal?.signalObserved === true &&
            Number.isFinite(signal.abortedAt) &&
            failure?.afterRetirementRequest === true &&
            failure.beforeGateRelease === true &&
            !row.helperAbortAttempted,
          nativeSignal: signal ?? null,
          browserFailure: failure ?? null,
          retirementAcknowledged,
        }
      }
      record.routes.add(routePattern)
      await bounded(
        () =>
          tab.route(routePattern, (route) => {
            const request = route.request()
            const url = request.url()
            const ordinal = urlOrdinals.get(url) ?? 0
            urlOrdinals.set(url, ordinal + 1)
            const row = {
              url,
              urlOrdinal: ordinal,
              status: 'fetching',
              responseStatus: null,
              original: null,
              helperAbortAttempted: false,
            }
            delivery.push(row)
            requests.push({ request, row })
            const task = (async () => {
              requested = true
              let phase = 'fetch'
              try {
                const response = await bounded(
                  () => route.fetch({ timeout: timeoutMs }),
                  'actual route fetch',
                  { record }
                )
                row.responseStatus = response.status()
                responseStatus = row.responseStatus
                row.status = 'held-original-response'
                await bounded(() => gate, 'held original HDR response gate', {
                  record,
                  limitMs: null,
                })
                phase = 'delivery'
                await bounded(
                  () => route.fulfill({ response }),
                  'actual route fulfill',
                  { record }
                )
                row.status = 'fulfilled'
              } catch (error) {
                networkErrors.push(error)
                completionError = describe(error)
                row.original = completionError
                row.phase = phase
                const original = {
                  case: 'hdr-late-completion',
                  kind: 'route',
                  ...completionError,
                  classification: 'pending-native-cancellation-observation',
                  cancellation: null,
                }
                report.originals.push(original)
                // Keep the original error before any native diagnostic can stall.
                // Cancellation still requires the unchanged independent predicates.
                try {
                  if (
                    record.cancelled ||
                    record.finalized ||
                    options.signal?.aborted
                  )
                    throw record.cancelled
                      ? record.cancelReason
                      : options.signal?.reason
                  await bounded(
                    () => tab.waitForTimeout(idleMs),
                    'actual HDR cancellation observation delay',
                    { record }
                  )
                  row.cancellation = await cancellation(request, row)
                } catch (observationError) {
                  networkErrors.push(observationError)
                  row.cancellationObservationError = describe(observationError)
                  row.cancellation = {
                    verified: false,
                    unavailable: describe(observationError),
                  }
                }
                row.status =
                  phase === 'delivery' && row.cancellation.verified
                    ? 'expected-cancellation'
                    : 'unexpected-error'
                original.classification = row.status
                original.cancellation = row.cancellation
                if (row.status !== 'expected-cancellation') {
                  row.helperAbortAttempted = true
                  try {
                    await bounded(() => route.abort(), 'actual route abort', {
                      cleanup: true,
                      record,
                    })
                  } catch (abortError) {
                    networkErrors.push(abortError)
                    row.cleanupOriginal = describe(abortError)
                    report.originals.push({
                      case: 'hdr-late-completion',
                      kind: 'route-cleanup',
                      ...row.cleanupOriginal,
                    })
                  }
                }
              }
            })()
            track(record, task, 'original held HDR route task')
            routeTasks.add(task)
            task.then(
              () => routeTasks.delete(task),
              (error) => {
                routeTasks.delete(task)
                networkErrors.push(error)
                row.status = 'unexpected-error'
                row.original = describe(error)
                retainError(record, error)
                void checkpoint('case-error', record, error)
                report.failures.push({
                  case: 'hdr-late-completion',
                  original: row.original,
                  delivery: row,
                })
              }
            )
            return task
          }),
        'actual held HDR route installation',
        { record }
      )
      try {
        await bounded(
          () => tab.locator('#shader').selectOption('glass'),
          'actual selectOption'
        )
        const deadline = Date.now() + timeoutMs
        while (!requested && Date.now() < deadline)
          await bounded(() => tab.waitForTimeout(50), 'actual waitForTimeout')
        if (!requested) throw Error('No real HDR request was intercepted')
        while (
          responseStatus === null &&
          !completionError &&
          Date.now() < deadline
        )
          await bounded(() => tab.waitForTimeout(50), 'actual waitForTimeout')
        if (responseStatus === null)
          throw networkErrors.length
            ? networkErrors[0]
            : Error(
                'Original HTTP HDR response did not complete before the bounded deadline'
              )
        await rememberFacade(tab)
        retirementRequested = true
        await bounded(
          () =>
            tab
              .getByRole('button', {
                name: 'Recreate selected Canvas',
                exact: true,
              })
              .click(),
          'actual click'
        )
        await retired(tab)
        retirementAcknowledged = true
        await details(tab, 'Camera & light')
        await bounded(
          () => tab.locator('#light').selectOption('3d'),
          'actual selectOption'
        )
        const replacement = await completed(tab)
        released = true
        release()
        await bounded(
          () => Promise.all([...routeTasks]),
          'actual held HDR delivery settlement',
          { record }
        )
        const deliveryDeadline = Date.now() + timeoutMs
        while (
          requests.some(
            ({ request, row }) =>
              row.status === 'fulfilled' &&
              !finishedRequests.has(request) &&
              !failedRequests.has(request)
          ) &&
          Date.now() < deliveryDeadline
        )
          await bounded(() => tab.waitForTimeout(50), 'actual waitForTimeout')
        for (const { request, row } of requests) {
          row.browserResponse = responses.get(request) ?? null
          row.browserFinished = finishedRequests.has(request)
          row.cancellation = await cancellation(request, row)
          const delivered =
            row.status === 'fulfilled' &&
            row.browserFinished &&
            !failedRequests.has(request) &&
            row.browserResponse?.status >= 200 &&
            row.browserResponse?.status < 300
          const canceled =
            ['fulfilled', 'expected-cancellation'].includes(row.status) &&
            row.cancellation.verified
          row.disposition = delivered
            ? 'actual-browser-delivery'
            : canceled
            ? 'independently-observed-cancellation'
            : 'unverified-or-unrelated-failure'
          check(
            'each held HDR response reaches actual delivery or independently observed expected cancellation',
            row.responseStatus >= 200 &&
              row.responseStatus < 300 &&
              (delivered || canceled),
            row
          )
        }
        await bounded(() => tab.waitForTimeout(idleMs), 'actual waitForTimeout')
        const after = await observe(tab)
        const old = await bounded(
          () => tab.evaluate((key) => window[key + '_retained'].observe(), key),
          'actual evaluate'
        )
        check(
          'late original HDR completion cannot promote retired scope',
          after.rendererState.generation ===
            replacement.rendererState.generation &&
            after.frame?.camera.identity ===
              replacement.frame.camera.identity &&
            !after.retirement.requested &&
            after.frame?.generation === after.rendererState.generation &&
            old.retirement.settled &&
            old.rendererState.status === 'disposed' &&
            old.frame === null,
          { replacement, after, old, responseStatus, completionError, delivery }
        )
        check(
          'every intercepted HDR response has a verified browser disposition',
          delivery.length > 0 &&
            delivery.every((row) =>
              [
                'actual-browser-delivery',
                'independently-observed-cancellation',
              ].includes(row.disposition)
            ),
          delivery
        )
        await capture(tab, 'late-hdr-current-generation')
      } catch (error) {
        retainError(record, error)
        await checkpoint('case-error', record, error)
        throw error
      } finally {
        released = true
        release()
        await cleanupAttempt(record, 'original held HDR route settlement', () =>
          Promise.all([...routeTasks])
        )
        originalErrors.push(...networkErrors)
        report.outcomes.push({
          case: record.name,
          label: 'original-held-hdr-deliveries',
          delivery,
        })
        await cleanupAttempt(
          record,
          'owned held HDR route removal',
          async () => {
            await tab.unroute(routePattern)
            record.routes.delete(routePattern)
          }
        )
        await cleanupAttempt(record, 'owned HDR event listener release', () => {
          tab.off('requestfailed', failed)
          tab.off('response', responded)
          tab.off('requestfinished', finished)
        })
      }
    },
    async 'lazy-visibility'(tab) {
      await pause(tab)
      await bounded(() => tab.locator('#lazy-load').check(), 'actual check')
      await bounded(
        () => tab.locator('.react-preview').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      const visible = await completed(tab)
      const visibleNative = await metadata(tab)
      await bounded(
        () => tab.locator('.studio-footer').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      await until(
        tab,
        () =>
          window.shadergradientStudy?.observe().rendererState?.status ===
          'disposed'
      )
      const offscreen = await observe(tab)
      check(
        'native lazy offscreen aggregate disposal is acknowledged',
        offscreen.rendererState.status === 'disposed' &&
          offscreen.retirement.settled &&
          !offscreen.retirement.failed,
        offscreen
      )
      await bounded(
        () => tab.locator('.react-preview').scrollIntoViewIfNeeded(),
        'actual scrollIntoViewIfNeeded'
      )
      const reentry = await completedMatching(
        tab,
        null,
        async (value) => {
          const native = await metadata(tab)
          return (
            native.main.length > 0 &&
            visibleNative.main.length > 0 &&
            native.main[0].identity !== visibleNative.main[0].identity &&
            value.frame.camera.identity !== visible.frame.camera.identity
          )
        },
        'lazy reentry completes a new actual native canvas and camera scope'
      )
      const reentryNative = await metadata(tab)
      check(
        'lazy reentry owns a new completed native canvas and camera scope',
        reentryNative.main[0].identity !== visibleNative.main[0].identity &&
          reentry.frame.camera.identity !== visible.frame.camera.identity &&
          reentry.frame.generation === reentry.rendererState.generation,
        {
          visible,
          visibleNative,
          offscreen,
          reentry,
          reentryNative,
          generationScope: 'actual owner-local Core value; not a global epoch',
        }
      )
      await capture(tab, 'lazy-real-generation-reentry')
    },
    async 'reduced-motion-mobile-keyboard'(tab) {
      const before = await observe(tab)
      check(
        'reduced-motion starts paused with explicit resume opt-in',
        (await bounded(
          () =>
            tab
              .getByRole('button', { name: 'Resume motion', exact: true })
              .getAttribute('aria-pressed'),
          'actual getAttribute'
        )) === 'true',
        before
      )
      await stablePhase(tab, before, 'reduced-motion remains held')
      await bounded(
        () =>
          tab
            .getByRole('button', { name: 'Resume motion', exact: true })
            .focus(),
        'actual focus'
      )
      check(
        'keyboard can reach motion control',
        await bounded(
          () =>
            tab
              .getByRole('button', { name: 'Resume motion', exact: true })
              .evaluate((node) => document.activeElement === node),
          'actual evaluate'
        )
      )
      await bounded(() => tab.keyboard.press('Enter'), 'actual press')
      const running = await completedMatching(
        tab,
        before.frame,
        (value) =>
          value.frame.generation === before.frame.generation &&
          value.frame.camera.identity === before.frame.camera.identity &&
          value.frame.shaderTime > before.frame.shaderTime,
        'keyboard opt-in completes actual projected shaderTime advancement'
      )
      check(
        'keyboard opt-in advances actual projected phase',
        running.frame.shaderTime > before.frame.shaderTime,
        { before, running }
      )
      await pause(tab)
      await bounded(() => tab.locator('#preset').focus(), 'actual focus')
      const preset = await bounded(
        () => tab.locator('#preset').inputValue(),
        'actual inputValue'
      )
      await bounded(() => tab.keyboard.press('ArrowDown'), 'actual press')
      await bounded(() => tab.keyboard.press('Enter'), 'actual press')
      const changed = await completed(tab)
      check(
        'native select is keyboard operable',
        (await bounded(
          () => tab.locator('#preset').inputValue(),
          'actual inputValue'
        )) !== preset,
        changed
      )
      const layout = await bounded(
        () =>
          tab.evaluate(() => ({
            width: innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            named: [
              ...document.querySelectorAll('select,input,textarea,button'),
            ]
              .filter((node) => !node.closest('[hidden]'))
              .map((node) => ({
                tag: node.tagName,
                id: node.id,
                name:
                  node.getAttribute('aria-label') ||
                  node.labels?.[0]?.textContent?.trim() ||
                  node.textContent?.trim(),
              }))
              .slice(0, 100),
          })),
        'actual evaluate'
      )
      check(
        'mobile essential controls do not force horizontal page overflow',
        layout.scrollWidth <= layout.width + 2,
        layout
      )
      await capture(tab, 'mobile-reduced-motion-preview')
      await capture(
        tab,
        'mobile-reachable-controls',
        tab.locator('.studio-controls')
      )
    },
  }
  report.caseOutcomes = []
  const startedCases = new Set()
  await checkpoint('run-started', null)
  if (!report.failures.length) {
    for (const name of selected) {
      if (options.signal?.aborted) {
        const reason = options.signal.reason
        retainError(null, reason)
        originalErrors.push(reason)
        report.failures.push({
          case: 'interruption',
          original: describe(reason),
        })
        stop(reason)
      }
      if (stopped) break
      currentCase = name
      startedCases.add(name)
      let rejectInterrupt
      const record = {
        name,
        pending: new Map(),
        cleanupErrors: [],
        actionErrors: [],
        releaseListeners: [],
        callerPages: new Set(context.pages()),
        routes: new Set(),
        acquisition: null,
        cancelled: false,
        cancelReason: undefined,
        finalized: false,
        closing: false,
        unverified: false,
        hasFirstError: false,
        firstReason: undefined,
        firstError: null,
        firstConsoleError: null,
        consoleErrorCount: 0,
        lastObservation: null,
        lastNative: null,
        interrupted: new Promise((resolve, reject) => {
          rejectInterrupt = reject
        }),
      }
      record.rejectInterrupt = rejectInterrupt
      record.interrupted.catch(() => {})
      activeCase = record
      let tab
      const start = report.checks.length
      const firstOriginal = report.originals.length
      try {
        await checkpoint('case-started', record)
        if (stopped) throw stopReason
        tab = await tabFor(
          name === 'reduced-motion-mobile-keyboard'
            ? { reduced: true, mobile: true }
            : {}
        )
        // Only protocol operations have deadlines. Full 12/10-variant loops
        // retain their existing duration and can be interrupted by the signal.
        await bounded(
          () => handlers[name](tab),
          'actual case action settlement',
          {
            record,
            limitMs: null,
          }
        )
        report.outcomes.push({
          case: name,
          label: 'case-completion',
          observation: await observe(tab),
          native: await metadata(tab),
          status: report.checks
            .slice(start)
            .some((item) => item.passed === false)
            ? 'failed'
            : 'passed',
        })
      } catch (error) {
        originalErrors.push(error)
        retainError(record, error)
        // This publication precedes every partial snapshot and finally action.
        await checkpoint('case-error', record, error)
        tab ??= record.acquisition?.page
        report.failures.push({
          case: name,
          original: describe(error),
          sourceSnapshot: field(error, 'sourceSnapshot') ?? null,
        })
        const partial = {
          case: name,
          kind: 'partial-native-metadata',
          observation: record.lastObservation,
          native: record.lastNative,
          source: record.lastSource ?? null,
          provenance:
            'last successfully returned actual observation/native metadata',
        }
        report.originals.push(partial)
        // Interrupted work closes first; another evaluate on a crashed/stalled
        // target is not a prerequisite to retaining its existing actual rows.
        if (
          tab &&
          !tab.isClosed() &&
          !record.cancelled &&
          !options.signal?.aborted
        ) {
          partial.observation =
            (await cleanupAttempt(
              record,
              'partial actual public observation',
              () =>
                tab.evaluate(
                  () => window.shadergradientStudy?.observe() ?? null
                )
            )) ?? partial.observation
          if (!record.unverified)
            partial.native =
              (await cleanupAttempt(
                record,
                'partial actual native metadata',
                () =>
                  tab.evaluate((key) => window[key]?.snapshot() ?? null, key)
              )) ?? partial.native
          partial.provenance =
            'bounded partial snapshot; cached actual metadata retained if unavailable'
        }
      } finally {
        if (record.acquisition) record.acquisition.retire = true
        await checkpoint('retirement-started', record)
        tab ??= record.acquisition?.page
        if (tab && (record.cancelled || options.signal?.aborted)) {
          await checkpoint('page-close-started', record)
          await closeOwned(tab, record)
        }
        await checkpoint('diagnostics-release-started', record)
        for (const release of record.releaseListeners)
          await cleanupAttempt(
            record,
            'owned diagnostic listener release',
            release
          )
        if (tab && !tab.isClosed())
          for (const pattern of record.routes)
            await cleanupAttempt(record, 'owned route cleanup', async () => {
              await tab.unroute(pattern)
              record.routes.delete(pattern)
            })
        if (tab && owned.has(tab)) {
          await checkpoint('page-close-started', record)
          await closeOwned(tab, record)
        }
        const pending = [...record.pending.keys()]
        if (pending.length)
          try {
            await bounded(
              () => Promise.allSettled(pending),
              'original actual action/acquisition settlement',
              {
                cleanup: true,
                record: null,
              }
            )
          } catch (error) {
            cleanupIssue(
              record,
              'original actual action/acquisition settlement',
              error
            )
          }
        if (record.pending.size || record.acquisition?.state === 'pending')
          cleanupIssue(
            record,
            'remaining actual work verification',
            operationError(
              'cleanup-unverified',
              'Original owned actions/acquisition remain pending; late acquisition will still close'
            )
          )
        record.ownership = {
          acquisition: record.acquisition?.state ?? 'not-started',
          pageClosed: record.acquisition?.page?.isClosed() ?? null,
          unresolvedActions: [...record.pending.values()].map(
            ({ label, state }) => ({ label, state })
          ),
          cleanupStatus:
            record.unverified || record.pending.size || owned.has(tab)
              ? 'unverified'
              : 'settled',
          sdkRetirementStatus:
            'unknown: page close is not a native disposal acknowledgement',
          callerOwned: false,
        }
        record.status =
          report.failures.some((row) => row.case === name) ||
          record.ownership.cleanupStatus !== 'settled'
            ? 'failed'
            : 'passed'
        record.finalized = true
        const outcome = {
          case: name,
          name,
          status: record.status,
          checks: report.checks.filter((row) => row.case === name),
          outcomes: report.outcomes.filter((row) => row.case === name),
          failures: report.failures.filter((row) => row.case === name),
          originals: report.originals.slice(firstOriginal),
          firstError: record.firstError,
          firstConsoleError: record.firstConsoleError,
          consoleErrorCount: record.consoleErrorCount,
          actionErrors: record.actionErrors,
          cleanupErrors: record.cleanupErrors,
          ownership: record.ownership,
          remainingCases: selected.filter((id) => !startedCases.has(id)),
        }
        report.caseOutcomes.push(outcome)
        await checkpoint('case-finished', record)
        outcome.failures = report.failures.filter((row) => row.case === name)
        if (outcome.failures.length) outcome.status = record.status = 'failed'
        if (typeof options.onOutcome === 'function')
          try {
            await bounded(
              () =>
                options.onOutcome(
                  outcome,
                  report.originals.slice(firstOriginal)
                ),
              'actual per-case outcome persistence',
              { cleanup: true, record: null }
            )
          } catch (error) {
            retainError(record, error)
            originalErrors.push(error)
            const failure = {
              case: name,
              phase: 'outcome persistence',
              original: describe(error),
            }
            report.failures.push(failure)
            outcome.failures.push(failure)
            outcome.status = record.status = 'failed'
            stop(error)
          }
        activeCase = null
      }
    }
  }
  runFinished = true
  for (const tab of [...owned]) await closeOwned(tab, owners.get(tab))
  report.remainingCases = (Array.isArray(selected) ? selected : []).filter(
    (name) => !startedCases.has(name)
  )
  report.ownership = {
    status:
      owned.size ||
      [...acquisitions].some((entry) =>
        ['pending', 'unverified'].includes(entry.state)
      ) ||
      report.caseOutcomes.some(
        (outcome) => outcome.ownership.cleanupStatus !== 'settled'
      )
        ? 'unverified'
        : 'settled',
    openOwnedPages: owned.size,
    acquisitions: [...acquisitions].map((entry) => ({
      caseName: entry.caseName,
      state: entry.state,
      pageClosed: entry.page?.isClosed() ?? null,
    })),
    remainingCases: [...report.remainingCases],
  }
  if (stopped) report.interruption = describe(stopReason)
  const callerOpen =
    !!page && typeof page.isClosed === 'function' && !page.isClosed()
  check(
    'caller page and URL preserved',
    callerOpen && (originalURL === undefined || page.url() === originalURL),
    {
      originalURL: originalURL ?? null,
      finalURL: callerOpen ? page.url() : null,
    }
  )
  report.status = report.failures.length ? 'failed' : 'passed'
  await checkpoint('run-finished', null)
  report.status = report.failures.length ? 'failed' : 'passed'
  if (report.failures.length) {
    const error = new AggregateError(
      originalErrors,
      'React studio qualification failed: ' +
        report.failures
          .map(
            (item) =>
              item.case +
              ':' +
              (item.name ?? item.original?.message ?? 'cleanup')
          )
          .join('; ')
          .slice(0, 6000)
    )
    error.partialEvidence = report
    if (hasFirstReason) error.cause = firstReason
    throw error
  }
  return report
}

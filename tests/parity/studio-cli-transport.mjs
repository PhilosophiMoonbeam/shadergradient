// Migrated from the proven lab-cli-transport-v8 driver. This generator does not
// inspect/evaluate qualifier source. The returned function uses CLI Node globals
// only: the first sink write precedes any qualifier-owned browser acquisition.
export function buildStudioCLITransport({
  qualifierSource,
  options,
  identity,
  token,
  sinkURL,
  maxCellMs = 900000,
}) {
  if (typeof qualifierSource !== 'string' || !qualifierSource)
    throw new TypeError('qualifierSource is required')
  if (typeof token !== 'string' || !token)
    throw new TypeError('token is required')
  const sink = new URL(sinkURL)
  if (
    sink.protocol !== 'http:' ||
    sink.hostname !== '127.0.0.1' ||
    sink.search ||
    sink.hash ||
    sink.username ||
    sink.password
  )
    throw new TypeError('Expected owned loopback HTTP sink')
  if (!Number.isSafeInteger(maxCellMs) || maxCellMs < 1 || maxCellMs > 900000)
    throw new RangeError('Cell budget must be in 1..900000ms')
  if (!sink.pathname.endsWith('/')) sink.pathname += '/'
  const config = JSON.stringify({
    options,
    identity,
    token,
    sinkURL: sink.href,
    maxCellMs,
  })
  return `async (page) => {\nconst qualify = (${qualifierSource}\n);\nreturn (${runStudioCLITransport.toString()})(page, ${config}, qualify);\n}`
}

async function runStudioCLITransport(page, config, qualify) {
  const RECORD_LIMIT = 60
  const BODY_LIMIT = 200 * 1024 * 1024
  const REQUEST_MS = 5000
  const CLEANUP_MS = 120000
  const timers = new Set()
  const requests = new Set()
  const checkpoints = []
  const records = []
  const outcomes = []
  const transportErrors = []
  const driverErrors = []
  const controller = new AbortController()
  let droppedCheckpoints = 0
  let counter = 0
  let writeTail = Promise.resolve()
  let accepting = true
  let firstPage = false
  let firstCaseError = false
  let firstFailure
  let hasFirstFailure = false
  let helperState = 'not-started'
  let helperReport
  let helperError
  let partialEvidence
  let hasPartialEvidence = false
  let helperObserved
  let cellTimer
  let interruption
  let resolveInterrupt
  let controlTask
  let controlRequest
  let controlStopped = false
  let hostCancellation = null
  const interruptPromise = new Promise((resolve) => {
    resolveInterrupt = resolve
  })
  const prefix = `studio-${config.identity.runID}`
  const startedAt = new Date().toISOString()

  function property(value, key) {
    if (
      value === null ||
      (typeof value !== 'object' && typeof value !== 'function')
    )
      return undefined
    try {
      return value[key]
    } catch {
      return undefined
    }
  }
  function remember(reason) {
    // A false/zero/null original is still the first failure, not an empty slot.
    if (!hasFirstFailure) {
      hasFirstFailure = true
      firstFailure = reason
    }
  }
  function text(value, maximum = 1024) {
    if (typeof value !== 'string') return null
    return value
      .replace(/data:[^\s]*/gi, '[data omitted]')
      .replace(/[A-Za-z0-9+/]{100,}={0,2}/g, '[encoded data omitted]')
      .replace(/https?:\/\/[^\s"'<>]+/g, (url) => {
        try {
          const parsed = new URL(url)
          return `${parsed.origin}${parsed.pathname}`
        } catch {
          return '[URL omitted]'
        }
      })
      .slice(0, maximum)
  }
  function errorFact(reason, depth = 0) {
    const type = reason === null ? 'null' : typeof reason
    const fact = { type }
    if (reason === null || type === 'boolean' || type === 'number')
      fact.reason = reason
    else if (type === 'undefined') fact.reason = 'undefined'
    else if (type === 'string') fact.message = reason
    else if (type === 'bigint') fact.reason = reason.toString()
    for (const key of ['name', 'message', 'stack', 'code']) {
      const value = property(reason, key)
      if (typeof value === 'string') fact[key] = value
    }
    const cause = property(reason, 'cause')
    if (depth < 2 && cause !== undefined && cause !== reason)
      fact.cause = errorFact(cause, depth + 1)
    return fact
  }
  function smallError(reason) {
    const fact = errorFact(reason)
    // Error facts supplied by helpers can encode primitive originals themselves.
    const originalType = property(reason, 'type')
    return {
      type:
        typeof originalType === 'string' ? text(originalType, 64) : fact.type,
      name: text(fact.name, 128),
      message: text(fact.message, 1536),
      ...(Object.hasOwn(fact, 'reason')
        ? { reason: fact.reason }
        : ['null', 'boolean', 'number', 'undefined'].includes(originalType)
          ? {
              reason:
                property(reason, 'reason') ?? property(reason, 'value') ?? null,
            }
          : {}),
    }
  }
  function metadata(value) {
    let nodes = 0
    let characters = 8192
    const seen = new Set()
    function visit(input, depth) {
      if (++nodes > 256 || depth > 7 || characters <= 0) return 'unknown'
      if (input === null || typeof input === 'boolean') return input
      if (typeof input === 'number')
        return Number.isFinite(input) ? input : 'unknown'
      if (typeof input === 'string') {
        const result = text(input, Math.min(1024, characters))
        characters -= result.length
        return result
      }
      if (typeof input !== 'object' || seen.has(input)) return 'unknown'
      try {
        if (
          !Array.isArray(input) &&
          ![null, Object.prototype].includes(Object.getPrototypeOf(input))
        )
          return 'unknown'
        seen.add(input)
        const descriptors = Object.getOwnPropertyDescriptors(input)
        const result = Array.isArray(input) ? [] : {}
        for (const key of Object.keys(descriptors)
          .filter((name) => descriptors[name].enumerable)
          .slice(0, 32)) {
          if (
            /png|dataurl|base64|canvas|scene|renderer|material|geometry|texture|original|capture|storage|cookie|token|secret|authorization/i.test(
              key
            )
          )
            continue
          const descriptor = descriptors[key]
          result[key] = Object.hasOwn(descriptor, 'value')
            ? visit(descriptor.value, depth + 1)
            : 'unknown'
        }
        return result
      } catch {
        return 'unknown'
      }
    }
    return visit(value, 0)
  }
  function arm(callback, ms) {
    const timer = setTimeout(() => {
      timers.delete(timer)
      callback()
    }, ms)
    timers.add(timer)
    return timer
  }
  function disarm(timer) {
    if (timer !== undefined) {
      clearTimeout(timer)
      timers.delete(timer)
    }
  }
  function interrupt(reason, kind) {
    remember(reason)
    if (!interruption) {
      interruption = { kind, error: errorFact(reason) }
      resolveInterrupt()
    }
    if (!controller.signal.aborted) controller.abort(reason)
  }
  async function readControl() {
    const requestController = new AbortController()
    controlRequest = requestController
    requests.add(requestController)
    let timer
    const deadline = new Promise((resolve, reject) => {
      timer = arm(() => {
        const reason = new Error('Owned control request exceeded 5000ms')
        requestController.abort(reason)
        reject(reason)
      }, REQUEST_MS)
    })
    const original = (async () => {
      const response = await fetch(new URL('control', config.sinkURL), {
        headers: { 'x-owned-evidence-token': config.token },
        signal: requestController.signal,
        redirect: 'error',
      })
      const body = await response.text()
      if (!response.ok || body.length > 4096)
        throw new Error(
          'Owned cancellation control failed or exceeded its bound'
        )
      const value = JSON.parse(body)
      if (typeof value.cancelled !== 'boolean')
        throw new Error('Invalid owned cancellation control response')
      if (value.cancelled && !controlStopped) {
        hostCancellation = metadata(value.cancellation)
        const reason = new Error(
          `Runner requested cancellation: ${
            text(property(value.cancellation, 'reason'), 128) ?? 'unknown'
          }`
        )
        reason.name = 'StudioHostCancellationError'
        interrupt(reason, 'host-cancelled')
      }
    })()
    original.catch(() => {})
    try {
      await Promise.race([original, deadline])
    } finally {
      disarm(timer)
      requestController.abort()
      requests.delete(requestController)
      if (controlRequest === requestController) controlRequest = undefined
    }
  }
  async function pollControl() {
    try {
      // Each authenticated long poll waits up to one second on the owned host.
      // Finite Node I/O only; no page evaluation, render loop, or SDK RAF.
      for (
        let count = 0;
        count < 1500 && !controlStopped && !hostCancellation;
        count++
      )
        await readControl()
      if (!controlStopped && !hostCancellation)
        throw new Error('Owned control polling budget exhausted')
    } catch (reason) {
      if (!controlStopped) {
        driverErrors.push(errorFact(reason))
        interrupt(reason, 'control-failed')
      }
    }
  }
  async function stopControl() {
    controlStopped = true
    controlRequest?.abort()
    if (controlTask) await controlTask
  }
  async function post(name, body, contentType) {
    const requestController = new AbortController()
    requests.add(requestController)
    let timer
    const deadline = new Promise((resolve, reject) => {
      timer = arm(() => {
        const error = new Error(
          `Evidence sink request exceeded ${REQUEST_MS}ms`
        )
        requestController.abort(error)
        reject(error)
      }, REQUEST_MS)
    })
    const original = (async () => {
      const response = await fetch(new URL(name, config.sinkURL), {
        method: 'POST',
        headers: {
          'content-type': contentType,
          'x-owned-evidence-token': config.token,
        },
        body,
        signal: requestController.signal,
        redirect: 'error',
      })
      const responseBody = await response.text()
      if (responseBody.length > 8192)
        throw new Error('Evidence receipt exceeds bound')
      if (!response.ok)
        throw new Error(
          `Evidence sink HTTP ${response.status}: ${responseBody}`
        )
      const receipt = JSON.parse(responseBody)
      if (
        receipt.name !== name ||
        !Number.isSafeInteger(receipt.bytes) ||
        !/^[a-f0-9]{64}$/.test(receipt.sha256)
      )
        throw new Error('Invalid immutable evidence receipt')
      return receipt
    })()
    // Observe original exchange even when its deadline wins.
    original.catch(() => {})
    try {
      return await Promise.race([original, deadline])
    } finally {
      disarm(timer)
      requestController.abort()
      requests.delete(requestController)
    }
  }
  function persist(kind, value, limit = BODY_LIMIT, binary = false) {
    try {
      const reserved = ['deadline', 'full', 'summary'].includes(kind) ? 0 : 3
      if (counter >= RECORD_LIMIT - reserved)
        throw new Error('Owned cell evidence record cap exceeded')
      const body = binary ? value : JSON.stringify(value)
      if (body === undefined || Buffer.byteLength(body) > limit)
        throw new Error(
          `Evidence ${kind} exceeds ${limit} bytes or has no JSON representation`
        )
      const record = {
        name: `${prefix}-${String(++counter).padStart(4, '0')}-${kind}`,
        kind,
        state: 'queued',
      }
      records.push(record)
      const pending = writeTail
        .then(async () => {
          record.state = 'sending'
          record.receipt = await post(
            record.name,
            body,
            binary ? 'application/x-tar' : 'application/json'
          )
          record.state = 'persisted'
          return record.receipt
        })
        .catch((reason) => {
          record.state = 'failed'
          record.error = errorFact(reason)
          transportErrors.push(record.error)
          interrupt(reason, 'transport-failed')
          throw reason
        })
      writeTail = pending.then(
        () => undefined,
        () => undefined
      )
      return pending
    } catch (reason) {
      transportErrors.push(errorFact(reason))
      interrupt(reason, 'transport-failed')
      const rejected = Promise.reject(reason)
      rejected.catch(() => {})
      return rejected
    }
  }
  async function onCheckpoint(value) {
    if (!accepting) return
    const stage = property(value, 'stage')
    // Preserve the helper's original first cause before any additional work.
    if (stage === 'case-error') {
      const errors = property(value, 'error')
      const reason = property(property(value, 'outcome'), 'firstError')
      if (reason !== undefined && reason !== null) remember(reason)
      else if (errors !== undefined) remember(errors)
    }
    const fact = metadata(value)
    checkpoints.push(fact)
    if (checkpoints.length > 32) {
      checkpoints.shift()
      droppedCheckpoints++
    }
    const pageEntry = stage === 'page-created' && !firstPage
    const errorEntry = stage === 'case-error' && !firstCaseError
    if (pageEntry) firstPage = true
    if (errorEntry) firstCaseError = true
    if (pageEntry || errorEntry)
      await persist(
        pageEntry ? 'page-created' : 'case-error',
        {
          checkpoint: fact,
          checkpoints: checkpoints.slice(),
          droppedCheckpoints,
        },
        4 * 1024 * 1024
      )
  }
  // React currently returns original PNG data URLs. Preserve those exact values
  // in its outcome JSON AND export real PNG bytes in one standard tar per case.
  // One archive avoids spending one of the 60 immutable records per screenshot.
  function pngArchive(originals) {
    if (!Array.isArray(originals)) return null
    const chunks = []
    let count = 0
    let size = 1024
    for (const original of originals) {
      const data = property(original, 'dataURL')
      if (
        typeof data !== 'string' ||
        !data.startsWith('data:image/png;base64,')
      )
        continue
      const bytes = Buffer.from(data.slice(22), 'base64')
      const header = Buffer.alloc(512)
      const name = `capture-${String(++count).padStart(4, '0')}.png`
      header.write(name, 0, 100, 'ascii')
      const octal = (value, offset, length) =>
        header.write(
          value.toString(8).padStart(length - 1, '0') + '\0',
          offset,
          length,
          'ascii'
        )
      octal(0o600, 100, 8)
      octal(0, 108, 8)
      octal(0, 116, 8)
      octal(bytes.length, 124, 12)
      octal(0, 136, 12)
      header.fill(32, 148, 156)
      header[156] = 48
      header.write('ustar\0', 257, 6, 'ascii')
      header.write('00', 263, 2, 'ascii')
      const checksum = header.reduce((sum, byte) => sum + byte, 0)
      header.write(
        checksum.toString(8).padStart(6, '0') + '\0 ',
        148,
        8,
        'ascii'
      )
      const padding = Buffer.alloc((512 - (bytes.length % 512)) % 512)
      size += header.length + bytes.length + padding.length
      if (size > BODY_LIMIT)
        throw new Error('Original PNG archive exceeds owned body limit')
      chunks.push(header, bytes, padding)
    }
    return count ? Buffer.concat([...chunks, Buffer.alloc(1024)], size) : null
  }
  async function onOutcome(outcome, originals) {
    if (!accepting) return
    const reason = property(outcome, 'firstError')
    if (reason !== undefined && reason !== null) remember(reason)
    const entry = { outcome, originals }
    outcomes.push(entry)
    // This is exactly the helper's post-owned-cleanup callback, not a transport
    // snapshot or an invented cleanup acknowledgement.
    entry.receipt = await persist('outcome', { outcome, originals })
    const archive = pngArchive(originals)
    if (archive)
      entry.images = await persist('images', archive, BODY_LIMIT, true)
  }
  async function awaitCleanup() {
    if (helperState !== 'running' || !helperObserved) return
    let timer
    try {
      await Promise.race([
        helperObserved,
        new Promise((resolve) => {
          timer = arm(resolve, CLEANUP_MS)
        }),
      ])
    } finally {
      disarm(timer)
    }
  }
  function compactSummary() {
    const report =
      helperState === 'fulfilled'
        ? helperReport
        : hasPartialEvidence
          ? partialEvidence
          : undefined
    const reportedCases =
      property(report, 'caseOutcomes') ?? property(report, 'cases')
    const rows = Array.isArray(reportedCases)
      ? reportedCases
      : outcomes.map((entry) => entry.outcome)
    const selected =
      config.options.cases ??
      property(property(report, 'capabilities'), 'selectedCases') ??
      property(property(report, 'manifest'), 'selectedCases') ??
      property(property(report, 'caseCoverage'), 'selectedCaseIds') ??
      rows.map((row) => property(row, 'name') ?? property(row, 'case'))
    const allChecks = Array.isArray(property(report, 'checks'))
      ? report.checks
      : rows.flatMap((row) =>
          Array.isArray(property(row, 'checks')) ? row.checks : []
        )
    function counts(checks) {
      const result = {
        total: checks.length,
        passed: 0,
        failed: 0,
        unknown: 0,
        notApplicable: 0,
      }
      for (const check of checks) {
        if (property(check, 'passed') === true) result.passed++
        else if (property(check, 'passed') === false) result.failed++
        else {
          const evidence = property(check, 'evidence')
          const status = property(evidence, 'status')
          const clientShellNotSSR =
            config.identity.framework === 'react' &&
            property(check, 'name') === 'server rendered controls' &&
            property(property(report, 'capabilities'), 'ssr') === null &&
            property(evidence, 'reason') ===
              'This client application serves an HTML mount shell, not SSR controls.'
          if (
            ['not-applicable', 'not applicable', 'N/A'].includes(status) ||
            property(evidence, 'applicable') === false ||
            clientShellNotSSR
          )
            result.notApplicable++
          else result.unknown++
        }
      }
      return result
    }
    function nextRetirement(value) {
      const retirement = property(value, 'sdkRetirement')
      if (!retirement || typeof retirement !== 'object') return null
      const documents = property(retirement, 'documents')
      return {
        status: property(retirement, 'status') ?? 'unknown',
        boundary: property(retirement, 'boundary') ?? null,
        documents: Array.isArray(documents)
          ? documents.map((document) => ({
              reason: property(document, 'reason') ?? null,
              status: property(document, 'status') ?? 'unknown',
              href: property(property(document, 'before'), 'href') ?? null,
              acquisitionBoundary:
                property(document, 'acquisitionBoundary') ?? null,
              quiescent: property(document, 'quiescent') ?? null,
              owners: Array.isArray(
                property(property(document, 'acknowledged'), 'owners')
              )
                ? document.acknowledged.owners.map((owner) => ({
                    rendererState: property(owner, 'rendererState') ?? null,
                    retirement: property(owner, 'retirement') ?? null,
                  }))
                : [],
            }))
          : [],
      }
    }
    function ownership(value) {
      const owned = property(value, 'ownership')
      return {
        status:
          property(owned, 'cleanupStatus') ??
          property(owned, 'status') ??
          'unknown',
        pageClosed: property(owned, 'pageClosed') ?? null,
        openOwnedPages:
          property(owned, 'openOwnedPages') ??
          property(owned, 'remainingOwnedPages') ??
          null,
        unresolvedActions: Array.isArray(property(owned, 'unresolvedActions'))
          ? owned.unresolvedActions.length
          : null,
        unresolvedAcquisitions:
          property(owned, 'unresolvedAcquisitions') ??
          (Array.isArray(property(owned, 'pendingAcquisitions'))
            ? owned.pendingAcquisitions.length
            : null),
        sdkRetirement:
          config.identity.framework === 'next'
            ? nextRetirement(value)
            : 'unknown: page closure is not SDK retirement proof',
      }
    }
    // Only literal initialized RendererState and actual native work count. Never
    // report.actualBackend (an expectation), material class or renderer class.
    const observed = new Map()
    let visited = 0
    const seen = new Set()
    function scan(value, path, depth = 0) {
      if (
        !value ||
        typeof value !== 'object' ||
        seen.has(value) ||
        depth > 18 ||
        ++visited > 200000
      )
        return
      seen.add(value)
      const state = property(value, 'rendererState')
      if (
        state &&
        ['initialized', 'ready'].includes(property(state, 'status')) &&
        ['webgpu', 'webgl2'].includes(property(state, 'backend'))
      ) {
        const backend = state.backend
        if (!observed.has(backend))
          observed.set(backend, {
            backend,
            basis: 'literal initialized RendererState',
            evidencePath: `${path}.rendererState`,
          })
      }
      const backend = property(value, 'backend')
      if (
        ['webgpu', 'webgl2'].includes(backend) &&
        (backend === 'webgpu'
          ? property(value, 'configured') === true &&
            property(value, 'acquired') > 0 &&
            property(value, 'submits') > 0
          : property(value, 'defaultDraws') > 0)
      ) {
        if (!observed.has(backend))
          observed.set(backend, {
            backend,
            basis: 'native initialized context and real output work',
            evidencePath: path,
          })
      }
      for (const key of Object.keys(value)) {
        if (
          /dataurl|base64|png|pixels|storage|cookie|token|secret|authorization/i.test(
            key
          )
        )
          continue
        const descriptor = Object.getOwnPropertyDescriptor(value, key)
        if (
          descriptor &&
          Object.hasOwn(descriptor, 'value') &&
          descriptor.value &&
          typeof descriptor.value === 'object'
        )
          scan(descriptor.value, `${path}.${key}`, depth + 1)
      }
    }
    scan(report, 'report')
    if (!report)
      outcomes.forEach((entry, index) => {
        scan(entry.outcome, `outcomes.${index}`)
      })
    const cases = (Array.isArray(selected) ? selected : [])
      .slice(0, 64)
      .map((name) => {
        const row = rows.find(
          (value) =>
            (property(value, 'name') ?? property(value, 'case')) === name
        )
        const checks =
          row && Array.isArray(property(row, 'checks')) ? row.checks : []
        const checkCounts = counts(checks)
        const cleanup = ownership(row)
        return {
          name: text(name, 128),
          status: row ? (property(row, 'status') ?? 'unknown') : 'unexercised',
          checks: checkCounts,
          ownership: cleanup,
          ...(config.identity.framework === 'next'
            ? {
                sdkRetirement: cleanup.sdkRetirement,
                automatedEvidence: {
                  status:
                    property(property(row, 'automatedEvidence'), 'status') ??
                    'unknown',
                  boundary:
                    property(property(row, 'automatedEvidence'), 'boundary') ??
                    null,
                },
                visualAdjudication: {
                  status:
                    property(property(row, 'visualAdjudication'), 'status') ??
                    'unknown',
                  rubricSHA256:
                    property(
                      property(
                        property(
                          property(row, 'visualAdjudication'),
                          'request'
                        ),
                        'rubric'
                      ),
                      'sha256'
                    ) ?? null,
                },
              }
            : {}),
          firstError:
            property(row, 'firstError') != null
              ? smallError(row.firstError)
              : checkCounts.failed
                ? {
                    type: 'check',
                    name: text(
                      property(
                        checks.find(
                          (check) => property(check, 'passed') === false
                        ),
                        'name'
                      ),
                      512
                    ),
                    message: null,
                  }
                : null,
        }
      })
    const checks = counts(allChecks)
    const cleanup = ownership(report)
    const callerCheck = allChecks.find(
      (check) => property(check, 'name') === 'caller page and URL preserved'
    )
    const callerPreserved =
      property(report, 'callerPreserved') === true ||
      property(callerCheck, 'passed') === true
    const helperSettled = ['fulfilled', 'rejected'].includes(helperState)
    const failedCases = cases.filter((row) => row.status === 'failed').length
    const unknownCases = cases.filter(
      (row) => !['passed', 'failed'].includes(row.status)
    ).length
    const reportFailures = Array.isArray(property(report, 'failures'))
      ? report.failures.length
      : 0
    const reportErrors = Array.isArray(property(report, 'errors'))
      ? report.errors.length
      : 0
    const consumedAutoExpectation = property(report, 'expectedAutoBackend')
    const autoExpectationEnforced =
      config.identity.expectedAutoBackend == null ||
      consumedAutoExpectation === config.identity.expectedAutoBackend
    const selectedPassed =
      cases.length > 0 &&
      cases.every(
        (row) =>
          row.status === 'passed' &&
          row.checks.total > 0 &&
          row.checks.failed === 0 &&
          row.checks.unknown === 0 &&
          row.ownership.status === 'settled'
      )
    // Next's literal full acceptance remains separate from automated evidence;
    // a partial helper result must never become a successful CLI completion.
    // Other framework helpers retain their existing selected-subset contract.
    const complete =
      helperState === 'fulfilled' &&
      !interruption &&
      !transportErrors.length &&
      !driverErrors.length &&
      !reportFailures &&
      !reportErrors &&
      selectedPassed &&
      cleanup.status === 'settled' &&
      callerPreserved &&
      checks.failed === 0 &&
      checks.unknown === 0 &&
      autoExpectationEnforced &&
      (config.identity.framework !== 'next' ||
        (property(report, 'status') === 'passed' &&
          cases.every(
            (row) =>
              row.sdkRetirement?.status === 'verified' &&
              row.automatedEvidence?.status === 'passed' &&
              row.visualAdjudication?.status === 'accepted'
          )))
    const nextSDKRetirement =
      config.identity.framework === 'next'
        ? {
            status:
              cases.length &&
              cases.every((row) => row.sdkRetirement?.status === 'verified')
                ? 'verified'
                : 'unverified',
            cases: cases.map((row) => ({
              name: row.name,
              ...row.sdkRetirement,
            })),
            boundary:
              'Aggregated actual same-document Canvas receipts; page closure alone never establishes SDK retirement',
          }
        : null
    return {
      schemaVersion: 1,
      ...config.identity,
      startedAt,
      finishedAt: new Date().toISOString(),
      status:
        interruption?.kind === 'host-cancelled'
          ? 'interrupted'
          : complete
            ? 'passed'
            : !helperSettled ||
                interruption?.kind === 'deadline' ||
                unknownCases
              ? 'partial'
              : 'failed',
      complete,
      cancellation: hostCancellation
        ? {
            requested: hostCancellation,
            deliveredToHelper: controller.signal.aborted,
            helperSettled,
            controlRetired: controlStopped,
          }
        : null,
      reportedStatus: text(property(report, 'status'), 64),
      helper: {
        state: helperState,
        settled: helperSettled,
        maxCellMs: config.maxCellMs,
        cleanupGraceMs: CLEANUP_MS,
        controlRetired: controlStopped,
      },
      backend: {
        policy: config.identity.backendPolicy,
        expected: config.identity.expectedBackend,
        expectedAuto: config.identity.expectedAutoBackend ?? null,
        helperExpectedAuto: ['webgpu', 'webgl2'].includes(
          consumedAutoExpectation
        )
          ? consumedAutoExpectation
          : null,
        independentAutoExpectationConsumed:
          config.identity.expectedAutoBackend == null
            ? null
            : autoExpectationEnforced,
        observedInitialized: [...observed.values()],
        hardwareCertification: 'unknown',
        rendererClassIsHardwareProof: false,
        scanTruncated: visited > 200000,
      },
      cases,
      ...(config.identity.framework === 'next'
        ? {
            automatedEvidence: {
              status:
                cases.length &&
                cases.every((row) => row.automatedEvidence.status === 'passed')
                  ? 'passed'
                  : cases.some(
                        (row) => row.automatedEvidence.status === 'failed'
                      )
                    ? 'failed'
                    : 'partial',
              boundary:
                'Only the helper-reported functional/camera/uniform/lifecycle evidence; not full optical acceptance',
            },
            visualAdjudication: {
              status:
                cases.length &&
                cases.every(
                  (row) => row.visualAdjudication.status === 'accepted'
                )
                  ? 'accepted'
                  : cases.some(
                        (row) => row.visualAdjudication.status === 'failed'
                      )
                    ? 'failed'
                    : 'pending',
            },
            sdkRetirement: nextSDKRetirement,
          }
        : {}),
      counts: {
        selectedCases: cases.length,
        failedCases,
        unknownCases,
        checks,
        reportFailures,
        reportErrors,
      },
      ownership: {
        ...cleanup,
        ...(config.identity.framework === 'next'
          ? { sdkRetirement: nextSDKRetirement }
          : {}),
        callerPreserved,
        borrowedSession:
          'untouched: never opened, closed or detached by runner',
      },
      firstError: hasFirstFailure
        ? smallError(firstFailure)
        : helperState === 'rejected'
          ? smallError(helperError)
          : null,
      interruption: interruption
        ? { kind: interruption.kind, error: smallError(interruption.error) }
        : null,
      checkpointMetadata: {
        retained: checkpoints.length,
        dropped: droppedCheckpoints,
      },
      limitations: [
        'Hardware certification is unknown; no unsafe GPU or software flags are added.',
        'Projected shaderTime/uTime is not raw elapsed; raw elapsed is unknown.',
        config.identity.framework === 'next'
          ? 'Full Next acceptance requires exhaustive original-image host judge_batch receipts; ordinary automated evidence remains separate and partial exits remain nonzero.'
          : 'Visual/optical parity requires human adjudication of original captures.',
        'The existing CLI daemon must share access to the absolute capture directory and loopback sink.',
        'Host interruption uses authenticated bounded Node long polling, aborts the qualifier before terminating the owned CLI client, and waits at most 120s for cleanup/final-summary evidence; missing proof remains unverified.',
        ...(config.identity.framework === 'next'
          ? [
              'Forced-main-GL backend-selection-retirement, time-study-sampling and hdr-late-cancellation require an independently supplied auto backend expectation.',
            ]
          : []),
        ...(config.identity.framework === 'react'
          ? []
          : [
              'This helper forces the main GL policy when expectedBackend is webgl2; genuine auto-fallback/no-adapter coverage remains separately required.',
            ]),
        ...(autoExpectationEnforced
          ? []
          : [
              'The helper did not confirm consumption of the requested independent auto expectation; enforcement is unverified and this run cannot pass.',
            ]),
        ...(Array.isArray(property(report, 'limitations'))
          ? report.limitations.slice(0, 20).map((value) => text(value, 1024))
          : []),
      ],
      unsupportedCapabilities: [
        'hardware certification',
        'raw elapsed clock',
        'automatic artistic parity adjudication',
        'post-document-unload SDK retirement acknowledgement',
        ...(config.identity.framework === 'react'
          ? []
          : ['main auto-to-webgl2 fallback/no-adapter qualification']),
      ],
      originalArtifacts: records
        .filter((record) => record.state === 'persisted')
        .map((record) => ({
          kind: record.kind,
          path: record.receipt.path,
          bytes: record.receipt.bytes,
          sha256: record.receipt.sha256,
        })),
      transportErrors: transportErrors.slice(0, 4).map(smallError),
      driverErrors: driverErrors.slice(0, 4).map(smallError),
    }
  }

  try {
    await persist('run-entered', {
      schemaVersion: 1,
      identity: config.identity,
      startedAt,
      maxCellMs: config.maxCellMs,
      cleanupGraceMs: CLEANUP_MS,
    })
    // Confirm the authenticated native-Node control channel before acquiring
    // qualifier pages. A cancellation queued before startup wins this gate.
    await readControl()
    if (controller.signal.aborted) throw controller.signal.reason
    controlTask = pollControl()
    cellTimer = arm(() => {
      const reason = new Error(`Studio cell exceeded ${config.maxCellMs}ms`)
      remember(reason)
      // Reserve immutable deadline evidence before synchronous abort listeners.
      void persist(
        'deadline',
        {
          status: 'partial',
          error: errorFact(reason),
          helperState,
          ownership: 'unknown',
          checkpoints: checkpoints.slice(),
          droppedCheckpoints,
        },
        4 * 1024 * 1024
      ).catch(() => {})
      interrupt(reason, 'deadline')
    }, config.maxCellMs)
    helperState = 'running'
    helperObserved = Promise.resolve()
      .then(() =>
        qualify(page, {
          ...config.options,
          signal: controller.signal,
          onCheckpoint,
          onOutcome,
        })
      )
      .then(
        (report) => {
          helperReport = report
          helperState = 'fulfilled'
        },
        (reason) => {
          remember(reason)
          helperError = reason
          helperState = 'rejected'
          // React's AggregateError.cause is its original first rejection, including
          // false/null/zero. Prefer that original over copied checkpoint metadata.
          try {
            const cause =
              reason != null
                ? Object.getOwnPropertyDescriptor(Object(reason), 'cause')
                : undefined
            if (cause && Object.hasOwn(cause, 'value')) {
              firstFailure = cause.value
              hasFirstFailure = true
            }
          } catch {
            /* The actual thrown reason remains retained. */
          }
          try {
            const descriptor =
              reason != null
                ? Object.getOwnPropertyDescriptor(
                    Object(reason),
                    'partialEvidence'
                  )
                : undefined
            if (descriptor && Object.hasOwn(descriptor, 'value')) {
              hasPartialEvidence = true
              partialEvidence = descriptor.value
            }
          } catch {
            /* Unreadable original is not a successful report. */
          }
        }
      )
    await Promise.race([helperObserved, interruptPromise])
    disarm(cellTimer)
    if (interruption) await awaitCleanup()
  } catch (reason) {
    remember(reason)
    driverErrors.push(errorFact(reason))
    interrupt(reason, 'driver-failed')
    disarm(cellTimer)
    await awaitCleanup()
  } finally {
    disarm(cellTimer)
    accepting = false
    await stopControl()
  }

  try {
    await writeTail
    try {
      await persist('full', {
        schemaVersion: 1,
        identity: config.identity,
        helperState,
        ...(helperState === 'fulfilled' ? { report: helperReport } : {}),
        ...(helperState === 'rejected'
          ? { helperError: errorFact(helperError) }
          : {}),
        ...(hasPartialEvidence ? { partialEvidence } : {}),
        ...(hasFirstFailure ? { firstFailure: errorFact(firstFailure) } : {}),
        interruption,
        hostCancellation,
        checkpoints,
        droppedCheckpoints,
        unpersistedOutcomes: outcomes.filter((entry) => !entry.receipt),
        records,
        transportErrors,
        driverErrors,
      })
    } catch {
      /* Compact failure still gets an independent persistence attempt. */
    }
    const summary = compactSummary()
    await persist('summary', summary, 256 * 1024)
    return `SG_STUDIO_FINISHED:${config.identity.runID}:${
      summary.complete ? 'passed' : 'failed'
    }`
  } finally {
    accepting = false
    await stopControl()
    for (const timer of timers) clearTimeout(timer)
    for (const request of requests) request.abort()
    if (!controller.signal.aborted) controller.abort()
  }
}

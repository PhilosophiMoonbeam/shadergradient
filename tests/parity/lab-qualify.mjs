// Parent-executed only. Import-safe; all helpers are inside this export so
// `(${qualifyLab.toString()})(page, options)` is a standalone transport.
// options: {baseURL,framework:'react'|'svelte'|'vue',backend:'auto'|'webgl2'|'webgpu',recipes,
// timeoutMs:30000 (1000..120000),idleMs:500 (500..5000),
// cases:['managed','paused','source','external','lifecycle','elapsed'],recipeIds?:[IDs],
// requireNativeOwnershipObserver?:boolean (default false; use prepared ownershipEntryPath as baseURL),
// signal?:AbortSignal,onCheckpoint?:(plainCheckpoint)=>Promise<void>,
// onOutcome?:(outcome,newOriginals)=>Promise<void> (after attempted owned cleanup)}.
// recipeIds batches ONLY managed execution; all 22 input records are still
// validated unchanged. Default all 22. Batched reports remain partial and must
// be unioned by the parent on one unchanged candidate/backend/profile.
// Owns/tears down/closes ONLY created pages. No server/install/browser launch.
// Startup/actions use timeoutMs+1000; CDP release/close/settlement and persistence
// waits use at most 5000ms. A timeout observes the original promise, but cannot
// prove an unresponsive transport settled: ownership stays explicitly unverified.
// Abort stops new cases; late acquisition is closed, never assigned to caller.
// Strict mode adds schema-v1 nativeOwnership samples/restoration to each outcome;
// nativeOwnership: {schemaVersion:1,authority,samples:[{label,rows,bindingHistory,captureJoin?}],
// restoration:{snapshot,exactNativeRenderRestored,exactNativeDisposeRestored,
// releasedStrongRendererReferences,remainingStrongRendererReferences},retirementVerified,status}.
// counts are original common-prototype call-through, joined to cold public native
// bindings and DOM canvases. Ownership adds completed-frame sibling/last-View
// captures; frozen recipe thresholds and selected case count do not change.
export async function qualifyLab(page, options = {}) {
  const report = {
    status: 'partial',
    framework: options?.framework,
    preference: options?.backend ?? 'auto',
    policyId: 'm1.7-common-engine-fixed-phase-2026-11-10-neutral-optics-r2',
    recipeDesignId: 'm1.7-neutral-optics-r2-2026-11-10',
    outcomes: [],
    checks: [],
    failures: [],
    capabilities: [],
    originals: [],
    differences: [],
    sourceSelections: [],
    errors: [],
    unmeasured: [],
    acceptance: {
      hardwareClaim: false,
      crossFrameworkClaim: false,
      visualReviewRequired: true,
      visualVerdict: 'pending-parent-original-image-review',
      parentEarlyUnderlyingRendererDisposalProofRequired: false,
    },
    limitations: [
      'One actual framework/browser/backend/execution cell, not cross-framework or hardware coverage. Auto common GL and presenting software WebGPU require separate parent invocations.',
      'Raw elapsed is measured only by the optional installed public Gradient callback in elapsed cases; sdk tick/pipeline/RAF metrics otherwise remain null, never invented zeroes.',
      'Managed/Source late public binding cannot see the kernel-captured original renderer disposer. Null disposal counts require parent independent early lifetime-scoped underlying-disposal proof; public terminal disposed and actual resource events remain local evidence, not a fabricated once-count.',
      'Numeric checks do not replace direct review of the original canvas, full viewport and unamplified difference PNGs.',
      'No context-loss/device-loss injection API is part of MountLabAdapter; lifecycle here proves actual awaited owned teardown and host preservation, not unspecified fault injection.',
      'External fault coverage is one original public elapsed callback Error from an attributed native host scheduler frame, not context/device loss or a native-error control.',
      'External no-extra-render checks attribute all observed original native backend draw-entry deltas, including quad/offscreen work, after completed warmup; dependency housekeeping and compile-only scene hooks remain separate, not universal zero-RAF, GPU-compute, or GPU-leak proof.',
      'External renderer API-call counts remain null because an instance render wrapper would violate the SDK borrowed-render guard. External physical gates instead require original backend work and matching completed host receipts.',
    ],
  }
  const timeoutMs = options?.timeoutMs ?? 30000,
    idleMs = options?.idleMs ?? 500
  const allCases = [
    'managed',
    'paused',
    'source',
    'external',
    'lifecycle',
    'elapsed',
  ]
  const selected = options?.cases ?? allCases,
    recipes = options?.recipes
  const owned = new Set(),
    acquisitions = new Set(),
    pageOwners = new WeakMap(),
    outcomeOwners = new WeakMap()
  let activeCase = null,
    stopReason = null,
    runFinished = false
  let managedRecipes = []
  let base,
    context,
    callerURL,
    browserVersion = null,
    originalBytes = 0
  // Preserve the 28-case capacity, plus the three new elapsed cases: 15 managed
  // and 16 external snapshots (canvas + viewport), 15 Source snapshots (producer,
  // four views, four crop references + viewport). Pixel and byte limits do not change.
  const maxOriginalBytes = 256 * 1024 * 1024,
    maxOriginalCount =
      512 + (selected.includes('elapsed') ? (15 + 16) * 2 + 15 * 10 : 0)
  report.evidenceLimits = {
    maxOriginalBytes,
    maxOriginalCount,
    basis:
      '512 original slots plus 212 slots only when the three elapsed cases are selected',
  }
  const hdrHashes = {
    city: '7afe4c2f9700ee78c7477c53fa355463d7dda1fdede401432d6b5f9ff0a95696',
    dawn: 'ee70fb8c8fb3e34566802191d83b299e179ecc392b97639e6c750f66e161c8e2',
    lobby: '8b73849c956e2d97e7a6cfacbe9396d90a84fcbd9b24327a37a6629150055cca',
  }
  function field(value, key) {
    try {
      return value == null ? undefined : value[key]
    } catch {
      return undefined
    }
  }
  function text(value, fallback = '[unprintable reason]', limit = 32768) {
    try {
      return String(value).slice(0, limit)
    } catch {
      return fallback
    }
  }
  function errorFact(error) {
    const cause = field(error, 'cause')
    return {
      name: field(error, 'name') == null ? null : text(field(error, 'name')),
      message: text(field(error, 'message') ?? error),
      stack: field(error, 'stack') == null ? null : text(field(error, 'stack')),
      code: field(error, 'code') == null ? null : text(field(error, 'code')),
      evidence: field(error, 'evidence') ?? null,
      cause: cause === undefined ? null : text(field(cause, 'stack') ?? cause),
    }
  }
  // Checkpoints deliberately contain only bounded copied metadata, never images
  // or live browser/native objects. Full actual evidence stays in the report.
  function metadata(value, depth = 0, seen = new Set()) {
    if (value == null || typeof value === 'boolean') return value
    if (typeof value === 'number') return Number.isFinite(value) ? value : null
    if (typeof value === 'string')
      return value.includes('data:') ? '[data omitted]' : value.slice(0, 2048)
    if (typeof value !== 'object' || depth >= 5 || seen.has(value)) return null
    seen.add(value)
    try {
      if (Array.isArray(value))
        return value
          .slice(0, 16)
          .map((entry) => metadata(entry, depth + 1, seen))
      const prototype = Object.getPrototypeOf(value)
      if (prototype !== Object.prototype && prototype !== null) return null
      return Object.fromEntries(
        Object.keys(value)
          .filter(
            (key) =>
              !/png|dataurl|originals|canvas|scene|renderer|native|evidence/i.test(
                key
              )
          )
          .slice(0, 32)
          .map((key) => [key, metadata(field(value, key), depth + 1, seen)])
      )
    } catch {
      return null
    }
  }
  function operationError(code, label, reason) {
    const error = new Error(label)
    error.code = code
    if (reason !== undefined) error.cause = reason
    return error
  }
  function cancelCase(record, error) {
    if (!record || record.cancelled) return
    record.cancelled = true
    record.cancelReason = error
    record.rejectInterrupt(error)
  }
  function checkpoint(stage, outcome = null, ...errors) {
    const record = outcomeOwners.get(outcome)
    // One awaited first-error checkpoint per case also bounds immutable parent
    // records: one case error and one outcome per selected manifest case.
    if (stage === 'case-error' && record) {
      record.errorCheckpoint ??= publishCheckpoint(stage, outcome, ...errors)
      return record.errorCheckpoint
    }
    return publishCheckpoint(stage, outcome, ...errors)
  }
  async function publishCheckpoint(stage, outcome = null, error) {
    const fact = {
      schemaVersion: 1,
      stage,
      caseName: outcome?.name ?? null,
      framework: report.framework,
      preference: report.preference,
    }
    if (outcome)
      fact.outcome = metadata({
        name: outcome.name,
        status: outcome.status,
        recipeId: outcome.recipeId,
        mode: outcome.mode,
        url: outcome.url ?? null,
        checks: outcome.checks.length,
        failedChecks: outcome.checks.filter((row) => row.status === 'failed')
          .length,
        captures: outcome.captures?.map(({ label, boundary }) => ({
          label,
          boundary,
        })),
        originalCount: report.originals.filter(
          (row) => row.case === outcome.name
        ).length,
        firstError: outcome.firstError ?? null,
        consoleErrorCount: outcome.consoleErrorCount ?? 0,
        firstConsoleError: outcome.firstConsoleError ?? null,
        ownership: outcome.ownership ?? null,
        retirementStatus: outcome.nativeRetirementStatus ?? null,
        crashDiagnostics: outcome.crashDiagnostics ?? null,
      })
    if (arguments.length > 2) fact.error = metadata(errorFact(error))
    if (options.onCheckpoint)
      try {
        await bounded(() => options.onCheckpoint(fact), 'checkpoint ' + stage, {
          cleanup: true,
          record: null,
        })
      } catch (checkpointError) {
        const row = {
          case: outcome?.name ?? 'qualification',
          phase: 'checkpoint ' + stage,
          error: errorFact(checkpointError),
        }
        report.errors.push(row)
        report.failures.push(row)
        if (outcome) outcome.status = 'failed'
        stopReason ??= operationError(
          'checkpoint-failed',
          'Checkpoint persistence failed',
          checkpointError
        )
      }
  }
  function failure(message) {
    const error = new Error(message)
    error.partialEvidence = report
    return error
  }
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const freshSourceFrame = (after, before) =>
    Number.isInteger(after?.generation) &&
    Number.isInteger(before?.generation) &&
    Number.isInteger(after?.sequence) &&
    Number.isInteger(before?.sequence) &&
    after.sequence >= 0 &&
    before.sequence >= 0 &&
    (!after.sourceId ||
      !before.sourceId ||
      after.sourceId === before.sourceId) &&
    (after.generation > before.generation ||
      (after.generation === before.generation &&
        after.sequence > before.sequence))
  const noObservedHostDisposal = (host) =>
    host?.rendererDisposeCalls === 0 || host?.rendererDisposeCalls === null
  function same(a, b, tolerance = 1e-6) {
    if (Array.isArray(a) || Array.isArray(b))
      return (
        Array.isArray(a) &&
        Array.isArray(b) &&
        a.length === b.length &&
        a.every((v, i) => same(v, b[i], tolerance))
      )
    return typeof a === 'number' && typeof b === 'number'
      ? Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tolerance
      : a === b
  }
  function check(outcome, name, passed, evidence = null) {
    if (outcomeOwners.get(outcome)?.finalized)
      throw operationError(
        'case-finalized',
        'Late action after case finalization'
      )
    if (report.checks.length >= 8192)
      throw new Error('Bounded check capacity exceeded')
    const row = {
      case: outcome.name,
      name,
      status: passed ? 'passed' : 'failed',
      evidence,
      provenance: {
        framework: report.framework,
        preference: report.preference,
        policyId: report.policyId,
        recipeDesignId: report.recipeDesignId,
        browserVersion,
        url: outcome.url ?? null,
        recipeId: outcome.recipeId ?? null,
        latestOwnedCapture: outcome.latestOwnedCapture ?? null,
      },
    }
    outcome.checks.push(row)
    report.checks.push(row)
    if (!passed) {
      report.failures.push(row)
      outcome.status = 'failed'
    }
    return Boolean(passed)
  }
  function caught(outcome, phase, error) {
    if (outcomeOwners.get(outcome)?.finalized)
      throw operationError(
        'case-finalized',
        'Late error after case finalization'
      )
    const fact = errorFact(error)
    if (!Object.prototype.hasOwnProperty.call(outcome, 'firstError'))
      outcome.firstError = fact
    report.errors.push({ case: outcome.name, phase, error: fact })
    check(outcome, phase, false, fact)
  }
  try {
    if (!options || typeof options !== 'object' || Array.isArray(options))
      throw new Error('options object required')
    if (!['react', 'svelte', 'vue'].includes(report.framework))
      throw new Error(
        'Unsupported real lab adapter: ' +
          report.framework +
          '; no fallback or stub is installed'
      )
    if (!['auto', 'webgl2', 'webgpu'].includes(report.preference))
      throw new Error('backend must be auto, webgl2 or actual-webgpu-required')
    for (const [key, value, min, max] of [
      ['timeoutMs', timeoutMs, 1000, 120000],
      ['idleMs', idleMs, 500, 5000],
    ])
      if (!Number.isInteger(value) || value < min || value > max)
        throw new Error(key + ' must be an integer in ' + min + '..' + max)
    if (
      options.signal !== undefined &&
      (!options.signal ||
        typeof options.signal.aborted !== 'boolean' ||
        typeof options.signal.addEventListener !== 'function' ||
        typeof options.signal.removeEventListener !== 'function')
    )
      throw new Error('signal must be an AbortSignal')
    for (const key of ['onCheckpoint', 'onOutcome'])
      if (options[key] !== undefined && typeof options[key] !== 'function')
        throw new Error(key + ' must be a function')
    if (
      options.requireNativeOwnershipObserver !== undefined &&
      typeof options.requireNativeOwnershipObserver !== 'boolean'
    )
      throw new Error('requireNativeOwnershipObserver must be a boolean')
    if (
      !Array.isArray(selected) ||
      !selected.length ||
      selected.length > allCases.length ||
      new Set(selected).size !== selected.length ||
      selected.some((v) => !allCases.includes(v))
    )
      throw new Error(
        'cases must uniquely select managed/paused/source/external/lifecycle/elapsed'
      )
    const expectedIds = [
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
      ].map((v) => 'preset:' + v),
      ...['defaults', 'positionMix', 'cosmic', 'glass'].flatMap((s) =>
        ['plane', 'sphere', 'waterPlane'].map((t) => 'variant:' + s + ':' + t)
      ),
    ].sort()
    if (
      !Array.isArray(recipes) ||
      recipes.length !== 22 ||
      !equal(recipes.map((r) => r?.id).sort(), expectedIds) ||
      JSON.stringify(recipes).length > 1024 * 1024
    )
      throw new Error(
        'Exact bounded 22 independently observed public Core recipes required'
      )
    for (const r of recipes) {
      const s = r.settings,
        c = r.capture
      if (
        !s ||
        !r.authoredSettings ||
        !r.externalSettings ||
        !r.geometry ||
        !c ||
        s.animate !== 'off' ||
        s.uTime !== 2.5 ||
        s.loop !== 'off' ||
        s.range !== 'disabled' ||
        s.enableTransition !== false ||
        c.elapsed !== 2.5 ||
        c.fov !== 45 ||
        c.active !== false ||
        c.respectReducedMotion !== false ||
        c.lazyLoad !== false ||
        !equal(c.viewport, { width: 512, height: 512, dpr: 1 })
      )
        throw new Error('Not a frozen fixed-phase Lab recipe: ' + r.id)
    }
    const recipeIds = options.recipeIds
    if (
      recipeIds !== undefined &&
      (!Array.isArray(recipeIds) ||
        recipeIds.length === 0 ||
        recipeIds.length > 22 ||
        new Set(recipeIds).size !== recipeIds.length ||
        recipeIds.some(
          (id) => typeof id !== 'string' || !expectedIds.includes(id)
        ))
    )
      throw new Error(
        'recipeIds must be a nonempty unique subset of the full unchanged 22 recipe IDs'
      )
    managedRecipes =
      recipeIds === undefined
        ? recipes
        : recipes.filter((recipe) => recipeIds.includes(recipe.id))
    const selectedManagedIds = selected.includes('managed')
      ? managedRecipes.map((recipe) => recipe.id)
      : []
    report.managedCoverage = {
      fullManagedIds: recipes.map((recipe) => recipe.id),
      selectedManagedIds,
      unselectedManagedIds: recipes
        .map((recipe) => recipe.id)
        .filter((id) => !selectedManagedIds.includes(id)),
      passedManagedIds: [],
      remainingManagedIds: recipes.map((recipe) => recipe.id),
      defaultAll22: recipeIds === undefined,
      batching:
        'partial evidence only; parent unions all 22 on unchanged candidate/backend/profile; no input, policy, phase, pixel or failure gates relaxed',
    }
    callerURL = page.url()
    context = page.context()
    base = new URL(options.baseURL ?? callerURL)
    if (
      !['http:', 'https:'].includes(base.protocol) ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)
    )
      throw new Error(
        'Parent-controlled loopback HTTP(S) Vite consumer required'
      )
    base.search = ''
    base.hash = ''
    browserVersion = context.browser()?.version() ?? null
  } catch (error) {
    report.status = 'failed'
    report.failures.push({ case: 'options', error: errorFact(error) })
    throw failure(
      'Invalid native lab qualification input: ' + errorFact(error).message
    )
  }
  const neutral = recipes.find((r) => r.id === 'variant:defaults:plane')
  const cleanupMs = Math.min(timeoutMs + 1000, 5000)
  async function bounded(
    operation,
    label,
    {
      cleanup = false,
      record = activeCase,
      limitMs = cleanup ? cleanupMs : timeoutMs + 1000,
    } = {}
  ) {
    if (!cleanup && record?.finalized)
      throw operationError(
        'case-finalized',
        'Late operation after case finalization: ' + label
      )
    if (!cleanup && (record?.cancelled || options.signal?.aborted))
      throw (
        record?.cancelReason ??
        operationError(
          'qualification-aborted',
          'Qualification aborted: ' + label,
          options.signal?.reason
        )
      )
    let timer, onAbort
    const pending = { label, state: 'pending', error: null }
    const action = Promise.resolve().then(() => {
      if (!cleanup && record?.finalized)
        throw operationError(
          'case-finalized',
          'Late operation after case finalization: ' + label
        )
      if (!cleanup && (record?.cancelled || options.signal?.aborted))
        throw (
          record?.cancelReason ??
          operationError(
            'qualification-aborted',
            'Qualification aborted: ' + label,
            options.signal?.reason
          )
        )
      return typeof operation === 'function' ? operation() : operation
    })
    record?.pending.set(action, pending)
    // Observe the ORIGINAL promise even if a deadline/cancellation wins.
    action.then(
      () => {
        pending.state = 'fulfilled'
        record?.pending.delete(action)
      },
      (error) => {
        pending.state = 'rejected'
        pending.error = errorFact(error)
        if (record && !record.finalized && record.actionErrors.length < 32)
          record.actionErrors.push({ label, error: pending.error })
        record?.pending.delete(action)
      }
    )
    const races = [action]
    if (limitMs !== null)
      races.push(
        new Promise((resolve, reject) => {
          timer = setTimeout(
            () =>
              reject(
                operationError(
                  'operation-timeout',
                  'Bounded actual operation timed out: ' + label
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
            onAbort = () =>
              reject(
                operationError(
                  'qualification-aborted',
                  'Qualification aborted: ' + label,
                  options.signal.reason
                )
              )
            options.signal.addEventListener('abort', onAbort, { once: true })
            if (options.signal.aborted) onAbort()
          })
        )
    }
    try {
      return await Promise.race(races)
    } catch (error) {
      if (
        !cleanup &&
        (field(error, 'name') === 'TimeoutError' ||
          [
            'operation-timeout',
            'qualification-aborted',
            'actual-page-crash',
            'browser-disconnected',
            'context-closed',
          ].includes(field(error, 'code')))
      )
        cancelCase(record, error)
      throw error
    } finally {
      clearTimeout(timer)
      if (onAbort) options.signal.removeEventListener('abort', onAbort)
    }
  }
  const call = (tab, method, args, cleanup = false) =>
    bounded(
      () =>
        tab.evaluate(
          async ({ method, args }) => {
            const api = window.__lab
            if (!api || typeof api[method] !== 'function')
              throw new Error('Missing actual lab operation: ' + method)
            return await api[method](...args)
          },
          { method, args }
        ),
      method,
      { cleanup, record: pageOwners.get(tab), limitMs: timeoutMs + 1000 }
    )
  const op = (tab, method, ...args) => call(tab, method, args)
  const cleanupOp = (tab, method, ...args) => call(tab, method, args, true)
  const snapshot = (tab) => op(tab, 'snapshot')
  const cleanupSnapshot = (tab) => cleanupOp(tab, 'snapshot')
  const root = (entry, role = null) =>
    entry?.native?.roots?.find((r) => !role || r.role === role)
  const mesh = (entry, role = null) => root(entry, role)?.meshes?.[0]
  const strictNative = options.requireNativeOwnershipObserver === true
  if (strictNative) {
    // The default late facade counters are never promoted to native measurements.
    report.nativeOwnership = {
      schemaVersion: 1,
      required: true,
      authority:
        'early-public-three-webgpu-common-prototype-original-call-through',
      scope:
        'owned case pages only; temporary instrumentation, not universal GPU leak proof',
    }
    report.limitations[2] =
      'Strict opt-in observes original public common-renderer calls before SDK import and joins actual native bindings/canvases. Late adapter facade counters remain separate and may be null; no null-as-zero inference.'
  }
  // Reused at live samples AND the final restore boundary: an earlier settled
  // sample cannot certify counters that changed during awaited cleanup work.
  function validateNativeOwnershipSample(
    outcome,
    label,
    sample,
    { retired = false, empty = false } = {}
  ) {
    const rows = sample?.rows
    const history = sample?.bindingHistory
    const measured = Array.isArray(rows) && Array.isArray(history)
    const instrumentationSound =
      Array.isArray(sample?.instrumentationErrors) &&
      sample.instrumentationErrors.length === 0
    const joined =
      measured &&
      history.every((binding) =>
        rows.some(
          (row) =>
            binding.nativeOwnership?.actualNativeRendererID ===
              row.actualNativeRendererID &&
            binding.nativeOwnership?.actualDOMCanvasID ===
              row.actualDOMCanvasID &&
            Array.isArray(row.joins) &&
            row.joins.some(
              (join) =>
                join.bindingID === binding.id &&
                join.consumerRendererID === binding.renderer &&
                join.role === binding.role
            )
        )
      )
    const provenanceValid = check(
      outcome,
      label +
        ': early original native observer and actual binding/canvas joins',
      sample?.schemaVersion === 1 &&
        sample.beforePublicSDKImport === true &&
        sample.authority ===
          'early-public-three-webgpu-common-prototype-original-call-through' &&
        sample.descriptorsIntact === true &&
        instrumentationSound &&
        joined &&
        rows.every((row) => Array.isArray(row.joins) && row.joins.length > 0) &&
        (empty ? rows.length === 0 : rows.length > 0),
      sample
    )
    const callsValid = check(
      outcome,
      label +
        ': original renderer errors/reentrancy/late renders remain visible and absent',
      measured &&
        rows.every(
          (row) =>
            Array.isArray(row.disposeErrors) &&
            row.disposeErrors.length === 0 &&
            Array.isArray(row.renderErrors) &&
            row.renderErrors.length === 0 &&
            row.reentrantDisposals === 0 &&
            row.rendersAfterDispose === 0 &&
            Number.isInteger(row.originalDisposeCalls) &&
            row.originalDisposeCalls >= 0 &&
            row.originalDisposeCalls <= 1 &&
            Number.isInteger(row.disposeSettlements) &&
            row.disposeSettlements >= 0 &&
            row.disposeSettlements <= row.originalDisposeCalls
        ),
      rows
    )
    const retirementValid =
      !retired ||
      check(
        outcome,
        label +
          ': every actual owned native lifetime original disposal settles exactly once',
        measured &&
          rows.length > 0 &&
          rows.every(
            (row) =>
              row.originalDisposeCalls === 1 && row.disposeSettlements === 1
          ),
        rows
      )
    return provenanceValid && callsValid && retirementValid
  }
  async function nativeSample(
    tab,
    outcome,
    label,
    { entry = null, retired = false, empty = false, cleanup = false } = {}
  ) {
    if (!strictNative) return null
    const record = pageOwners.get(tab)
    if (retired || empty)
      await bounded(
        () =>
          tab.waitForFunction(
            ({ empty }) => {
              const observer = window.__labNativeOwnership
              if (!observer)
                throw new Error('Missing early original native observer')
              const rows = observer.snapshot().rows
              return empty
                ? rows.length === 0
                : rows.length > 0 &&
                    rows.every(
                      (row) =>
                        row.originalDisposeCalls >= 1 &&
                        row.disposeSettlements === row.originalDisposeCalls
                    )
            },
            { empty },
            { timeout: cleanup ? cleanupMs : timeoutMs, polling: 50 }
          ),
        'native original settlement: ' + label,
        { cleanup, record }
      )
    if (entry)
      await bounded(
        () =>
          tab.waitForFunction(
            (id) => {
              const row = window.__labNativeOwnership
                .snapshot()
                .rows.find(
                  (candidate) => candidate.actualNativeRendererID === id
                )
              const binding = window.__lab
                .fixture()
                .bindingHistory.find(
                  (candidate) =>
                    candidate.nativeOwnership?.actualNativeRendererID === id &&
                    candidate.unbound === false
                )
              return (
                !row ||
                binding ||
                (row.originalDisposeCalls >= 1 &&
                  row.disposeSettlements === row.originalDisposeCalls)
              )
            },
            root(entry)?.renderer.nativeOwnership?.actualNativeRendererID,
            { timeout: cleanup ? cleanupMs : timeoutMs, polling: 50 }
          ),
        'captured original native settlement: ' + label,
        { cleanup, record }
      )
    const sample = await bounded(
      () =>
        tab.evaluate(() => ({
          ...window.__labNativeOwnership.snapshot(),
          bindingHistory: window.__lab.fixture().bindingHistory,
        })),
      'native original ownership: ' + label,
      { cleanup, record }
    )
    outcome.nativeOwnership ??= {
      schemaVersion: 1,
      authority: sample.authority,
      samples: [],
      restoration: null,
      status: 'unverified',
      scope:
        'temporary app/test original call-through; not universal GPU leak proof',
    }
    outcome.nativeOwnership.samples.push({
      label,
      ...sample,
      ...(entry
        ? {
            captureJoin: {
              actualNativeRendererID:
                root(entry)?.renderer.nativeOwnership?.actualNativeRendererID ??
                null,
              actualDOMCanvasID:
                root(entry)?.renderer.nativeOwnership?.actualDOMCanvasID ??
                null,
              rendererGeneration: entry.observation.rendererState.generation,
              completion: entry.completion,
              actualBackend: entry.observation.backend,
              boundary: entry.boundary,
            },
          }
        : {}),
    })
    const rows = sample.rows
    const history = sample.bindingHistory
    validateNativeOwnershipSample(outcome, label, sample, { retired, empty })
    if (entry) {
      const renderer = root(entry)?.renderer
      const native = renderer?.nativeOwnership
      const row = rows.find(
        (candidate) =>
          candidate.actualNativeRendererID === native?.actualNativeRendererID
      )
      const binding = history.find(
        (candidate) =>
          candidate.renderer === renderer?.identity &&
          candidate.nativeOwnership?.actualNativeRendererID ===
            row?.actualNativeRendererID
      )
      check(
        outcome,
        label +
          ': captured actual common renderer/canvas/backend original ownership',
        Boolean(
          row &&
            binding &&
            native &&
            row.actualDOMCanvasID === native.actualDOMCanvasID &&
            row.actualBackend === entry.observation.backend &&
            row.initialized === true &&
            native.initialized === true &&
            native.originalRenderCalls > 0 &&
            native.originalDisposeCalls === 0 &&
            native.canvas.width === entry.completion.width &&
            native.canvas.height === entry.completion.height &&
            (binding.unbound
              ? row.originalDisposeCalls === 1 && row.disposeSettlements === 1
              : row.originalDisposeCalls === 0 && row.disposeSettlements === 0)
        ),
        { captured: native, current: row, binding }
      )
    }
    return sample
  }
  async function restoreNativeObserver(tab, outcome, record) {
    if (!strictNative || outcome.nativeOwnership?.restoration) return
    const earlierRetirementVerified =
      outcome.nativeOwnership?.retirementVerified === true
    if (outcome.nativeOwnership)
      outcome.nativeOwnership.retirementVerified = false
    const restoration = await bounded(
      () =>
        tab.evaluate(() => {
          const restoration = window.__labNativeOwnership?.restore() ?? null
          return (
            restoration && {
              ...restoration,
              snapshot: {
                ...restoration.snapshot,
                bindingHistory: window.__lab.fixture().bindingHistory,
              },
            }
          )
        }),
      'early original native descriptor restore',
      { cleanup: true, record }
    )
    outcome.nativeOwnership ??= {
      schemaVersion: 1,
      samples: [],
      status: 'unverified',
    }
    outcome.nativeOwnership.restoration = restoration
    const terminalRetirementValid = validateNativeOwnershipSample(
      outcome,
      'final restoration boundary',
      restoration?.snapshot,
      { retired: true }
    )
    outcome.nativeOwnership.retirementVerified =
      earlierRetirementVerified && terminalRetirementValid
    const exact =
      restoration?.exactNativeRenderRestored === true &&
      restoration?.exactNativeDisposeRestored === true &&
      restoration?.snapshot?.descriptorsIntact === true &&
      restoration?.remainingStrongRendererReferences === 0
    check(
      outcome,
      'early original native descriptors restored exactly and strong renderer references released',
      exact,
      restoration
    )
    if (!exact)
      cleanupIssue(
        record,
        'early original native observer restore',
        operationError(
          'cleanup-unverified',
          'Original native descriptor restoration unverified'
        ),
        true
      )
    outcome.nativeOwnership.status =
      exact && outcome.nativeOwnership.retirementVerified === true
        ? 'settled'
        : 'unverified'
  }
  async function until(tab, predicate, label) {
    const deadline = Date.now() + timeoutMs
    let value
    do {
      const boot = await bounded(
        () => tab.evaluate(() => window.__lab?.bootError ?? null),
        'actual fixture boot error',
        { record: pageOwners.get(tab) }
      )
      if (boot) {
        const error = new Error('Actual native mount failed')
        error.evidence = boot
        throw error
      }
      value = await snapshot(tab)
      if (value && predicate(value)) return value
      if (
        value?.readiness?.status === 'failed' ||
        value?.readiness?.status === 'unavailable'
      ) {
        const error = new Error(
          'Actual lab ' + value.readiness.status + ': ' + label
        )
        error.code =
          value.readiness.status === 'unavailable'
            ? 'capability-unavailable'
            : 'actual-native-failure'
        error.evidence = value
        throw error
      }
      await bounded(() => tab.waitForTimeout(25), 'observation polling', {
        record: pageOwners.get(tab),
      })
    } while (Date.now() < deadline)
    const error = new Error('No actual observation before deadline: ' + label)
    error.code = 'operation-timeout'
    error.evidence = value
    throw error
  }
  async function ready(tab) {
    return until(
      tab,
      (s) =>
        s.readiness.status === 'final-ready' &&
        s.finalFrame?.completed === true &&
        s.finalFrame.generation === s.readiness.generation &&
        s.finalFrame.sequence === s.readiness.sequence &&
        ['disabled', 'ready'].includes(s.environment.status),
      'current successful selected final frame'
    )
  }
  function installObservation() {
    const q = {
      adapters: [],
      adapterErrors: [],
      hdr: [],
      errors: [],
      deviceLosses: [],
      pending: new Set(),
      restores: [],
    }
    const errorText = (error) => {
      try {
        return String(error?.stack ?? error).slice(0, 32768)
      } catch {
        return '[unprintable browser reason]'
      }
    }
    const hash = async (bytes) =>
      Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        (v) => v.toString(16).padStart(2, '0')
      ).join('')
    if (navigator.gpu) {
      const target = navigator.gpu,
        original = target.requestAdapter
      const own = Object.getOwnPropertyDescriptor(target, 'requestAdapter')
      const wrapper = async function (...args) {
        try {
          const actual = await Reflect.apply(original, this, args)
          const info = actual?.info
          q.adapters.push({
            available: actual !== null,
            info: info
              ? {
                  vendor: info.vendor,
                  architecture: info.architecture,
                  device: info.device,
                  description: info.description,
                  isFallbackAdapter: actual.isFallbackAdapter ?? null,
                }
              : null,
          })
          return actual
        } catch (error) {
          q.adapterErrors.push(errorText(error))
          throw error
        }
      }
      try {
        Object.defineProperty(target, 'requestAdapter', {
          configurable: true,
          writable: true,
          value: wrapper,
        })
        q.restores.push(() => {
          if (target.requestAdapter === wrapper) {
            if (own) Object.defineProperty(target, 'requestAdapter', own)
            else delete target.requestAdapter
          }
        })
      } catch (error) {
        q.errors.push({
          phase: 'transparent adapter observer installation',
          error: errorText(error),
        })
      }
    }
    const configuredDevices = new WeakSet()
    const gpuContext = globalThis.GPUCanvasContext?.prototype
    if (gpuContext) {
      const descriptor = Object.getOwnPropertyDescriptor(
        gpuContext,
        'configure'
      )
      const original = gpuContext.configure
      const wrapper = function (options) {
        const result = Reflect.apply(original, this, arguments)
        const device = options.device
        if (!configuredDevices.has(device)) {
          configuredDevices.add(device)
          void device.lost.then(
            (info) => {
              if (q.deviceLosses.length < 32)
                q.deviceLosses.push({
                  reason: info.reason,
                  message: String(info.message).slice(0, 4096),
                  at: performance.now(),
                })
            },
            (error) => {
              q.errors.push({
                phase: 'actual GPUDevice.lost',
                error: errorText(error),
              })
            }
          )
        }
        return result
      }
      Object.defineProperty(gpuContext, 'configure', {
        configurable: descriptor?.configurable ?? true,
        enumerable: descriptor?.enumerable ?? false,
        writable: descriptor?.writable ?? true,
        value: wrapper,
      })
      q.restores.push(() => {
        if (gpuContext.configure !== wrapper) return
        if (descriptor)
          Object.defineProperty(gpuContext, 'configure', descriptor)
        else delete gpuContext.configure
      })
    }
    const fetchOriginal = window.fetch
    const fetchWrapper = function (...args) {
      const promise = Reflect.apply(fetchOriginal, this, args)
      const observe = promise
        .then(async (response) => {
          if (!/\/hdr\/[^/?]+\.hdr(?:\?|$)/i.test(response.url)) return
          const row = {
            url: response.url,
            status: response.status,
            contentType: response.headers.get('content-type'),
            sha256: null,
            bytes: null,
            radiance: null,
            error: null,
          }
          q.hdr.push(row)
          try {
            const bytes = new Uint8Array(await response.clone().arrayBuffer())
            if (bytes.length > 16 * 1024 * 1024)
              throw new Error('HDR response exceeds 16 MiB observation bound')
            row.bytes = bytes.length
            row.radiance = new TextDecoder()
              .decode(bytes.subarray(0, 32))
              .includes('#?RADIANCE')
            row.sha256 = await hash(bytes)
          } catch (error) {
            row.error = errorText(error)
          }
        })
        .catch((error) =>
          q.errors.push({
            phase: 'actual fetch observation',
            error: errorText(error),
          })
        )
      q.pending.add(observe)
      observe.finally(() => q.pending.delete(observe))
      return promise
    }
    window.fetch = fetchWrapper
    q.restores.push(() => {
      if (window.fetch === fetchWrapper) window.fetch = fetchOriginal
    })
    window.__labQualification = {
      facts: () => ({
        adapters: q.adapters,
        adapterErrors: q.adapterErrors,
        hdr: q.hdr,
        deviceLosses: q.deviceLosses,
        jsHeap: performance.memory
          ? {
              used: performance.memory.usedJSHeapSize,
              total: performance.memory.totalJSHeapSize,
              limit: performance.memory.jsHeapSizeLimit,
              precision: 'browser-reported; not GPU memory',
            }
          : null,
        errors: q.errors,
        userAgent: navigator.userAgent,
        platform: navigator.platform,
        devicePixelRatio: devicePixelRatio,
      }),
      settle: async () => {
        await Promise.all([...q.pending])
      },
      restore: () => {
        for (const restore of q.restores.reverse()) restore()
        q.restores.length = 0
      },
    }
  }
  const browserFacts = (tab, cleanup = false) =>
    bounded(
      () =>
        tab.evaluate(async () => {
          await window.__labQualification?.settle()
          return window.__labQualification?.facts() ?? null
        }),
      'transparent browser/HDR observations',
      { cleanup, record: pageOwners.get(tab), limitMs: timeoutMs + 1000 }
    )
  function palette(text) {
    if (/^#[\da-f]{3}$/i.test(text))
      return [...text.slice(1)].map((v) => parseInt(v + v, 16) / 255)
    if (/^#[\da-f]{6}$/i.test(text))
      return [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16) / 255)
    const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(text)
    if (rgb) return rgb.slice(1).map((v) => Number(v) / 255)
    const hsl =
      /^hsl\(\s*([+\-\d.eE]+)\s*,\s*([+\-\d.eE]+)%\s*,\s*([+\-\d.eE]+)%\s*\)$/.exec(
        text
      )
    if (!hsl) throw new Error('Unsupported frozen Core color: ' + text)
    const h = (((Number(hsl[1]) / 360) % 1) + 1) % 1,
      s = Number(hsl[2]) / 100,
      l = Number(hsl[3]) / 100
    const c = (1 - Math.abs(2 * l - 1)) * s,
      x = c * (1 - Math.abs(((h * 6) % 2) - 1)),
      m = l - c / 2
    return (
      h < 1 / 6
        ? [c, x, 0]
        : h < 2 / 6
          ? [x, c, 0]
          : h < 3 / 6
            ? [0, c, x]
            : h < 4 / 6
              ? [0, x, c]
              : h < 5 / 6
                ? [x, 0, c]
                : [c, 0, x]
    ).map((v) => v + m)
  }
  const linear = (v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  function actual(
    outcome,
    label,
    entry,
    settings,
    geometry,
    expectedTime = settings.uTime,
    managed = true
  ) {
    const r = root(entry),
      m = mesh(entry),
      material = m?.material,
      u = material?.uniforms
    check(
      outcome,
      label + ': actual native gradient mesh and material',
      r?.meshes?.length === 1 &&
        m.visible === true &&
        material.type === 'MeshPhysicalNodeMaterial',
      { root: r, measuredBoundary: entry.native?.boundary }
    )
    if (!m) return
    const p = m.geometry.parameters,
      args = geometry.args
    check(
      outcome,
      label + ': actual canonical topology',
      geometry.kind === 'IcosahedronGeometry'
        ? m.geometry.type === geometry.kind &&
            p.radius === args[0] &&
            p.detail === args[1] &&
            m.geometry.positionCount > 0
        : m.geometry.type === geometry.kind &&
            p.width === args[0] &&
            p.height === args[1] &&
            p.widthSegments === args[2] &&
            p.heightSegments === args[3] &&
            m.geometry.positionCount === (args[2] + 1) * (args[3] + 1),
      m.geometry
    )
    check(
      outcome,
      label + ': actual material uniforms and transforms',
      [
        ['uSpeed', 'uSpeed'],
        ['uNoiseStrength', 'uStrength'],
        ['uNoiseDensity', 'uDensity'],
        ['uFrequency', 'uFrequency'],
        ['uAmplitude', 'uAmplitude'],
      ].every(([slot, key]) => same(u?.[slot], settings[key])) &&
        same(m.position, [
          settings.positionX,
          settings.positionY,
          settings.positionZ,
        ]) &&
        same(m.rotation, [
          (settings.rotationX * Math.PI) / 180,
          (settings.rotationY * Math.PI) / 180,
          (settings.rotationZ * Math.PI) / 180,
          'XYZ',
        ]) &&
        same(material.roughness, 1 - settings.reflection) &&
        material.wireframe === settings.wireframe,
      { mesh: m, settings }
    )
    check(
      outcome,
      label + ': actual uniform resolved time, not requested echo',
      same(u?.uTime, expectedTime) &&
        same(entry.observation.resolvedTime, expectedTime),
      {
        uniform: u?.uTime,
        adapterResolvedTime: entry.observation.resolvedTime,
        rawElapsed: entry.observation.rawElapsed,
        expectedTime,
      }
    )
    for (let i = 1; i <= 3; i++) {
      const channels = palette(settings['color' + i])
      check(
        outcome,
        label + ': actual palette ' + i,
        same(
          ['r', 'g', 'b'].map((c) => u?.['uC' + i + c]),
          channels
        ) &&
          same(
            u?.['uColor' + i],
            settings.shader === 'glass' ? channels.map(linear) : channels
          ),
        {
          scalar: ['r', 'g', 'b'].map((c) => u?.['uC' + i + c]),
          vector: u?.['uColor' + i],
          authored: settings['color' + i],
        }
      )
    }
    check(
      outcome,
      label + ': actual physical optics',
      material.side === 2 &&
        same(material.metalness, settings.shader === 'glass' ? 0 : 0.2) &&
        (settings.shader !== 'glass' ||
          (material.transmission === 1 &&
            material.thickness === 0.6 &&
            material.ior === 1.5 &&
            material.opacity === 1 &&
            material.transparent === false)),
      material
    )
    const loopValid =
      settings.loop === 'on' &&
      Number.isFinite(settings.loopDuration) &&
      settings.loopDuration > 0
    check(
      outcome,
      label + ': actual stable loop slots and scalar/vector aliases',
      u?.uLoop === Number(loopValid) &&
        same(u?.uLoopDuration, loopValid ? settings.loopDuration : 5) &&
        material.aliases?.scalar === true &&
        material.aliases?.vector === true,
      {
        uLoop: u?.uLoop,
        uLoopDuration: u?.uLoopDuration,
        aliases: material.aliases,
        slots: material.slots,
      }
    )
    if (managed) {
      const c = r.camera
      const distance =
        settings.zoomOut || settings.type === 'sphere' ? 14 : settings.cDistance
      const zoom =
        settings.type === 'sphere'
          ? settings.zoomOut
            ? 5
            : settings.cameraZoom
          : 1
      const azimuth = (settings.cAzimuthAngle * Math.PI) / 180
      const polar = Math.max(
        1e-6,
        Math.min(Math.PI - 1e-6, (settings.cPolarAngle * Math.PI) / 180)
      )
      const position = [
        distance * Math.sin(polar) * Math.sin(azimuth),
        distance * Math.cos(polar),
        distance * Math.sin(polar) * Math.cos(azimuth),
      ]
      check(
        outcome,
        label + ': actual camera projection and spherical pose',
        c?.projectionMatrix?.length === 16 &&
          c.projectionMatrix.every(Number.isFinite) &&
          same(c.position, position, 1e-5) &&
          same(c.fov, entry.fixture.request.recipe.capture.fov) &&
          same(c.zoom, zoom),
        {
          actual: c,
          expected: { position, zoom },
          adapterCamera: entry.observation.camera,
        }
      )
    }
  }
  function preserve(outcome, label, before, after, keys) {
    check(
      outcome,
      label,
      keys.every(
        (key) =>
          before?.[key] !== undefined &&
          (before[key] !== null || key === 'environment') &&
          before[key] === after?.[key]
      ),
      { before, after, keys }
    )
  }
  function base64(bytes) {
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    const parts = []
    for (let i = 0; i < bytes.length; i += 3) {
      const n =
        (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
      parts.push(
        alphabet[n >>> 18] +
          alphabet[(n >>> 12) & 63] +
          (i + 1 < bytes.length ? alphabet[(n >>> 6) & 63] : '=') +
          (i + 2 < bytes.length ? alphabet[n & 63] : '=')
      )
    }
    return parts.join('')
  }
  function viewportBytes(original) {
    const transport = {
      brand: Object.prototype.toString.call(original),
      arrayBufferView: ArrayBuffer.isView(original),
      sameRealmUint8Array: original instanceof Uint8Array,
      byteLength: original?.byteLength ?? null,
      byteOffset: original?.byteOffset ?? null,
      bufferBrand: Object.prototype.toString.call(original?.buffer),
      bufferByteLength: original?.buffer?.byteLength ?? null,
    }
    // Playwright CLI executes this function in an isolated realm. A genuine
    // screenshot Buffer/Uint8Array need not inherit THIS realm's Uint8Array.
    // Accept only a branded unsigned-byte view; never coerce JSON, strings,
    // arbitrary arrays, signed/clamped arrays or image-like objects into bytes.
    if (
      !transport.arrayBufferView ||
      transport.brand !== '[object Uint8Array]' ||
      !Number.isInteger(transport.byteLength) ||
      !Number.isInteger(transport.byteOffset) ||
      transport.byteOffset < 0 ||
      transport.bufferBrand !== '[object ArrayBuffer]' ||
      !Number.isInteger(transport.bufferByteLength) ||
      transport.byteOffset + transport.byteLength >
        transport.bufferByteLength ||
      original.length !== transport.byteLength ||
      transport.byteLength < 33 ||
      transport.byteLength > 8 * 1024 * 1024
    ) {
      const error = new Error(
        'Full viewport original PNG exceeds bound or is not an original unsigned-byte view'
      )
      error.evidence = transport
      throw error
    }
    // Zero-copy realm-local view of the EXACT returned buffer slice. No
    // decoding/re-encoding, image conversion, resampling or relaxed byte limit.
    const bytes = new Uint8Array(
      original.buffer,
      original.byteOffset,
      original.byteLength
    )
    if (
      !equal(
        Array.from(bytes.subarray(0, 8)),
        [137, 80, 78, 71, 13, 10, 26, 10]
      ) ||
      new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
        8
      ) !== 13 ||
      !equal(Array.from(bytes.subarray(12, 16)), [73, 72, 68, 82])
    ) {
      const error = new Error(
        'Full viewport original bytes lack the PNG signature and first IHDR chunk'
      )
      error.evidence = transport
      throw error
    }
    return { bytes, transport }
  }
  function retainOriginal(outcome, label, target, image, provenance) {
    if (outcomeOwners.get(outcome)?.finalized)
      throw operationError(
        'case-finalized',
        'Late original after case finalization'
      )
    if (
      typeof image.png !== 'string' ||
      !image.png.startsWith('data:image/png;base64,') ||
      image.pngBytes > 8 * 1024 * 1024 ||
      image.png.length > 12 * 1024 * 1024
    )
      throw new Error('Invalid or oversized original PNG')
    if (
      report.originals.length >= maxOriginalCount ||
      originalBytes + image.png.length > maxOriginalBytes
    )
      throw new Error(
        'Original evidence capacity exceeded; existing originals preserved'
      )
    originalBytes += image.png.length
    report.originals.push({
      case: outcome.name,
      label,
      target,
      ...image,
      provenance,
    })
  }
  function retainSourceSelection(outcome, label, captureData) {
    if (outcomeOwners.get(outcome)?.finalized)
      throw operationError(
        'case-finalized',
        'Late source evidence after case finalization'
      )
    if (
      !captureData?.selection ||
      report.sourceSelections.some(
        (row) => row.case === outcome.name && row.label === label
      )
    )
      return
    const pending = captureData.firstPendingOriginal
    report.sourceSelections.push({
      case: outcome.name,
      label,
      ...captureData.selection,
      firstPendingOriginal: pending
        ? {
            label: pending.label,
            completion: pending.completion,
            observation: pending.observation,
            originals: Object.fromEntries(
              Object.entries(pending.originals).map(([target, image]) => [
                target,
                {
                  width: image.width,
                  height: image.height,
                  pngSHA256: image.pngSHA256,
                  rgbaSHA256: image.rgbaSHA256,
                },
              ])
            ),
          }
        : null,
    })
    if (pending)
      for (const [target, image] of Object.entries(pending.originals))
        retainOriginal(outcome, pending.label, target, image, {
          policyId: report.policyId,
          recipeDesignId: report.recipeDesignId,
          framework: report.framework,
          preference: report.preference,
          browserVersion,
          acceptedForQualification: false,
          boundary: pending.boundary,
          reason:
            'first rejected pending publication; never reused as qualified output or paired with newer metadata',
          observation: pending.observation,
          completion: pending.completion,
          fullRequest: pending.fixture.request,
          publicArtifactHashes: pending.fixture.metadata.artifacts,
        })
  }
  async function capture(
    tab,
    outcome,
    label,
    recipe = null,
    { hostOnly = false, viewport = true } = {}
  ) {
    let entry
    try {
      entry = await op(tab, 'capture', label, { timeoutMs })
    } catch (error) {
      if (outcomeOwners.get(outcome)?.finalized) throw error
      if (!Object.prototype.hasOwnProperty.call(outcome, 'firstError'))
        outcome.firstError = errorFact(error)
      await checkpoint('case-error', outcome, error)
      // Preserve bounded pending-publication evidence even when no actual
      // contract-ready publication ever arrives. The ORIGINAL failure remains.
      try {
        retainSourceSelection(
          outcome,
          label,
          await op(tab, 'captureEvidence', label)
        )
      } catch (evidenceError) {
        if (outcomeOwners.get(outcome)?.finalized) throw error
        report.errors.push({
          case: outcome.name,
          phase: 'failed capture pending-evidence retention',
          error: errorFact(evidenceError),
        })
      }
      throw error
    }
    retainSourceSelection(outcome, label, entry)
    const observation = entry.observation,
      native = root(entry)
    const request = entry.fixture.request
    const joined = entry.completion.joinedPhysicalFrame
    const generation = joined?.rendererGeneration ?? entry.completion.generation
    const sequence = joined?.rendererSequence ?? entry.completion.sequence
    const projection = entry.settingsProjection
    const observedUniforms = mesh(entry)?.material.uniforms ?? null
    let evidence = null
    const provenance = {
      policyId: report.policyId,
      recipeDesignId: report.recipeDesignId,
      framework: report.framework,
      preference: report.preference,
      recipeId: recipe?.id ?? observation?.requested.recipeId,
      fullRequestedSettings: request.gradient,
      fullRequest: request,
      frozenRecipe: recipe,
      publicArtifactHashes: entry.fixture.metadata.artifacts,
      contractSHA256: entry.fixture.metadata.contractSHA256,
      actualBackend: observation?.backend,
      initializedBackendEvidence: native?.renderer ?? null,
      capabilityAndExecutionClass: observation?.capability,
      browserVersion,
      osAndGraphicsAdapterEvidence: evidence,
      rendererGeneration: observation?.rendererState.generation,
      finalFrameSequence: sequence,
      rawElapsed: observation?.rawElapsed,
      resolvedTime: observedUniforms?.uTime ?? null,
      logicalCSSDimensions: observation?.size,
      effectiveDPR: observation?.size?.dpr ?? null,
      actualRasterDimensions: {
        width: entry.completion.width,
        height: entry.completion.height,
      },
      cameraProjectionAndPose: native?.camera ?? null,
      environmentState: observation?.environment,
      HDRResponseURLStatusSHA256: evidence?.hdr ?? [],
      actualOutputColorSpace: native?.renderer.outputColorSpace ?? null,
      actualToneMapping: native?.renderer.toneMapping ?? null,
      actualToneMappingExposure: native?.renderer.toneMappingExposure ?? null,
      selectedFinalPath:
        observation?.requested.mode === 'external'
          ? (observation.host?.completedFrame?.selectedPath ?? null)
          : (observation?.finalFrame?.selectedPath ?? null),
      actualDrawCounters: observation?.counters,
      boundary: entry.boundary,
      consoleErrors: outcome.console,
      pageErrors: outcome.pageErrors,
    }
    const nativeProvenance = {
      ...provenance,
      resolvedSettings: projection?.settings ?? null,
      resolvedSettingsProvenance: projection
        ? {
            authority:
              'deterministic-public-core-resolution-of-captured-request',
            resolver: projection.resolver,
            revision: projection.revision,
            rendererGeneration: projection.generation,
            finalFrameSequence: projection.sequence,
          }
        : { authority: 'no-gradient-after-unmount' },
      observedUniforms,
      observedUniformsAuthority:
        'selected native Three material.userData slots; not a GPU readback',
    }
    // Preserve originals BEFORE any later numeric assertion can fail.
    for (const [target, image] of Object.entries(entry.originals))
      retainOriginal(outcome, label, target, image, nativeProvenance)
    outcome.captures.push({
      label,
      boundary: entry.boundary,
      completion: entry.completion,
      observation,
      native: entry.native,
      views: entry.views,
      sourceSelection: entry.selection ?? null,
    })
    outcome.latestOwnedCapture = {
      label,
      boundary: entry.boundary,
      completion: entry.completion,
      originalTargets: Object.fromEntries(
        Object.entries(entry.originals).map(([id, image]) => [
          id,
          {
            pngSHA256: image.pngSHA256,
            rgbaSHA256: image.rgbaSHA256,
            width: image.width,
            height: image.height,
          },
        ])
      ),
      actualBackend: observation.backend,
      rendererState: observation.rendererState,
      actualUniformTime: mesh(entry)?.material.uniforms.uTime ?? null,
      actualCamera: native?.camera ?? null,
      size: observation.size,
      actualOutput: native?.renderer ?? null,
      environment: observation.environment,
      actualCounters: observation.counters,
      publicArtifactHashes: entry.fixture.metadata.artifacts,
      fullProvenanceLookup: { case: outcome.name, originalLabel: label },
    }
    // Even transparent network/capability collection can fail: retain every
    // successful original and completion first, never discard them on that path.
    await nativeSample(tab, outcome, label, { entry })
    evidence = await browserFacts(tab)
    provenance.osAndGraphicsAdapterEvidence = evidence
    provenance.HDRResponseURLStatusSHA256 = evidence?.hdr ?? []
    Object.assign(nativeProvenance, provenance)
    if (viewport) {
      const originalBytes = await bounded(
        () =>
          tab.screenshot({
            type: 'png',
            fullPage: false,
            animations: 'allow',
            timeout: timeoutMs,
          }),
        'actual full viewport original',
        { record: pageOwners.get(tab) }
      )
      const { bytes, transport } = viewportBytes(originalBytes)
      const dimensions = tab.viewportSize(),
        header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      const viewportImage = {
        png: 'data:image/png;base64,' + base64(bytes),
        pngBytes: bytes.length,
        width: header.getUint32(16),
        height: header.getUint32(20),
        pngSignature: Array.from(bytes.subarray(0, 8)),
        logicalViewport: dimensions,
        pngSHA256: null,
        transport,
        captureKind:
          'unmodified browser viewport PNG; contextual, not canvas comparison',
      }
      // Preserve the original even if its optional subsequent digest fails.
      retainOriginal(outcome, label, 'full-viewport', viewportImage, provenance)
      const retained = report.originals[report.originals.length - 1]
      retained.pngSHA256 = await bounded(
        () =>
          tab.evaluate(
            async (ownedBytes) =>
              Array.from(
                new Uint8Array(
                  await crypto.subtle.digest(
                    'SHA-256',
                    Uint8Array.from(ownedBytes)
                  )
                ),
                (v) => v.toString(16).padStart(2, '0')
              ).join(''),
            Array.from(bytes)
          ),
        'owned full-viewport PNG digest',
        { record: pageOwners.get(tab) }
      )
      check(
        outcome,
        label + ': full viewport original raster metadata',
        equal(viewportImage.pngSignature, [137, 80, 78, 71, 13, 10, 26, 10]) &&
          viewportImage.width > 0 &&
          viewportImage.height > 0 &&
          viewportImage.width * viewportImage.height <= 16777216 &&
          /^[a-f0-9]{64}$/.test(retained.pngSHA256),
        {
          width: viewportImage.width,
          height: viewportImage.height,
          logicalViewport: dimensions,
          pngSHA256: retained.pngSHA256,
        }
      )
    }
    const images = Object.values(entry.originals)
    check(
      outcome,
      label + ': settings provenance and original physical-frame identity',
      request.revision === observation.revision &&
        request.mode === observation.requested.mode &&
        generation === observation.rendererState.generation &&
        (hostOnly
          ? entry.fixture.gradientUnmounted === true && !projection
          : projection?.revision === request.revision &&
            projection.generation === generation &&
            projection.sequence === sequence &&
            projection.resolver ===
              (request.mode === 'external'
                ? 'resolveExternalSettings'
                : 'resolveGradientSettings') &&
            !!projection.settings &&
            Number.isFinite(observedUniforms?.uTime)) &&
        Object.entries(entry.originals).every(
          ([target, image]) =>
            (target !== 'canvas' && target !== 'producer') ||
            (image.width === entry.completion.width &&
              image.height === entry.completion.height)
        ),
      {
        requestRevision: request.revision,
        observedRevision: observation.revision,
        physicalFrame: { generation, sequence },
        settings: nativeProvenance.resolvedSettingsProvenance,
        selectedUniformTime: provenance.resolvedTime,
      }
    )
    check(
      outcome,
      label + ': original PNG/IHDR and actual raster integrity',
      images.length > 0 &&
        images.every(
          (v) =>
            equal(v.pngSignature, [137, 80, 78, 71, 13, 10, 26, 10]) &&
            v.ihdr.width === v.width &&
            v.ihdr.height === v.height &&
            /^[a-f0-9]{64}$/.test(v.pngSHA256) &&
            /^[a-f0-9]{64}$/.test(v.rgbaSHA256) &&
            v.pixels.nonzeroRGB > 0 &&
            v.pixels.max > v.pixels.min &&
            v.pixels.opaquePixels === v.width * v.height
        ),
      images.map(({ png, ...rest }) => rest)
    )
    check(
      outcome,
      label + ': actual initialized common backend',
      native?.renderer.initialized === true &&
        native.renderer.backend === observation.backend &&
        ['webgl2', 'webgpu'].includes(observation.backend) &&
        observation.binding === 'common',
      {
        native: native?.renderer,
        state: observation.rendererState,
        capability: observation.capability,
      }
    )
    const available =
      report.preference === 'auto' ||
      native?.renderer.backend === report.preference
    report.capabilities.push({
      case: outcome.name,
      label,
      requested: report.preference,
      actualBackend: native?.renderer.backend ?? null,
      available,
      capability: observation.capability,
      actualAdapterRequests: evidence?.adapters,
      adapterErrors: evidence?.adapterErrors,
    })
    if (!available) {
      const error = new Error(
        'Required actual ' +
          report.preference +
          ' backend unavailable; real result retained'
      )
      error.code = 'capability-unavailable'
      error.evidence = { observation, adapters: evidence?.adapters }
      throw error
    }
    if (observation.requested.mode === 'external') {
      const baseline = outcome.hostDispatchBaseline ?? null
      hostDispatchChecks(outcome, label, baseline, observation, {
        beforeCapture: baseline !== null,
        afterCapture: true,
      })
      if (!baseline) outcome.hostDispatchBaseline = observation
      const hostFrame = observation.host?.completedFrame
      check(
        outcome,
        label +
          ': matching actual current-revision HOST physical output, not SDK readiness',
        hostFrame?.completed === true &&
          hostFrame.generation === entry.completion.generation &&
          hostFrame.sequence === entry.completion.sequence &&
          hostFrame.width === entry.completion.width &&
          hostFrame.height === entry.completion.height &&
          observation.host.frameRevision === observation.revision &&
          entry.completion.frameRevision === observation.revision &&
          observation.host.hostRenderCalls ===
            entry.completion.hostRenderCalls &&
          observation.counters.completedFinalFrames > 0 &&
          observation.counters.actualBackendDrawCalls > 0,
        {
          host: observation.host,
          completion: entry.completion,
          counters: observation.counters,
          sdkReadinessNotUsedAsHostAuthority: observation.readiness,
        }
      )
    }
    if (!hostOnly) {
      if (observation.requested.mode !== 'external')
        check(
          outcome,
          label + ': current successful physical final output',
          observation.readiness.status === 'final-ready' &&
            observation.finalFrame?.completed === true &&
            observation.finalFrame.generation ===
              observation.readiness.generation &&
            observation.finalFrame.sequence ===
              observation.readiness.sequence &&
            ['disabled', 'ready'].includes(observation.environment.status) &&
            observation.counters.completedFinalFrames > 0 &&
            observation.counters.actualBackendDrawCalls > 0 &&
            observation.counters.actualRendererCalls > 0,
          {
            readiness: observation.readiness,
            finalFrame: observation.finalFrame,
            counters: observation.counters,
          }
        )
      if (observation.requested.mode !== 'external')
        check(
          outcome,
          label + ': actual linear renderer output policy',
          native?.renderer.outputColorSpace === 'srgb-linear' &&
            native.renderer.toneMapping === 0 &&
            native.renderer.toneMappingExposure === 1,
          native?.renderer
        )
      const s = entry.fixture.request.gradient
      if (observation.requested.mode !== 'external')
        check(
          outcome,
          label + ': actual selected direct/grain path',
          observation.finalFrame?.selectedPath ===
            (s.grain === 'on' ? 'grain' : 'direct'),
          { final: observation.finalFrame, counters: observation.counters }
        )
      if (s.lightType === 'env' && observation.requested.mode !== 'external') {
        const matching =
          evidence?.hdr.filter((h) =>
            h.url.endsWith('/hdr/' + s.envPreset + '.hdr')
          ) ?? []
        check(
          outcome,
          label + ': actual selected unmodified HDR bytes',
          observation.environment.status === 'ready' &&
            matching.some(
              (h) =>
                h.status === 200 &&
                h.radiance === true &&
                h.sha256 === hdrHashes[s.envPreset] &&
                !h.error
            ),
          {
            expectedSHA256: hdrHashes[s.envPreset],
            responses: matching,
            output: observation.output,
          }
        )
      }
    }
    for (const key of [
      'rawElapsed',
      'sdkTicks',
      'actualPipelineCalls',
      'actualRendererCalls',
      'rendererDisposeCalls',
      'ownedSDKRafs',
      'ownedMirrorRafs',
      'dependencyHousekeepingRafs',
    ]) {
      const value =
        key === 'rawElapsed'
          ? observation.rawElapsed
          : observation.counters[key]
      if (value === null)
        report.unmeasured.push({
          case: outcome.name,
          label,
          metric: key,
          value: null,
          claim:
            'not measured; never asserted zero or counted as success evidence',
        })
      if (key === 'rendererDisposeCalls' && value === null && !strictNative) {
        report.acceptance.parentEarlyUnderlyingRendererDisposalProofRequired = true
        if (observation.requested.mode === 'external')
          outcome.hostDisposalCount = {
            value: null,
            status: 'unmeasured',
            authority:
              'parent early lifetime-scoped underlying renderer disposal spy',
            localEvidence:
              'actual same-identity healthy host frames continue; no inferred zero-disposal count',
          }
      }
    }
    return entry
  }
  async function difference(
    tab,
    outcome,
    a,
    b,
    target = 'canvas',
    samePixels = false
  ) {
    const missingOriginals = [a, b].filter(
      (label) =>
        !report.originals.some(
          (original) =>
            original.case === outcome.name &&
            original.label === label &&
            original.target === target
        )
    )
    // Missing same-loan View evidence is a FAILED comparison, never an empty
    // image or a reason to recapture. Keep later independent lifecycle checks
    // reachable instead of throwing on the absent raster DTO.
    const d = missingOriginals.length
      ? {
          dimensionsEqual: false,
          reason: 'missing-original-raster',
          missingOriginals,
          target,
          currentLoanEvidence: outcome.captures
            .filter((capture) => missingOriginals.includes(capture.label))
            .map((capture) => ({
              label: capture.label,
              completion: capture.completion,
              actualViews: capture.observation.source?.views ?? null,
              capturedViewIds: Object.keys(capture.views ?? {}),
            })),
        }
      : await op(tab, 'difference', a, b, target)
    report.differences.push({
      case: outcome.name,
      a,
      b,
      target,
      ...d,
      provenance: {
        policyId: report.policyId,
        comparison: samePixels
          ? 'sameBackendSameExecution'
          : 'causal-pixel-change',
        originalLabels: [a, b],
      },
    })
    check(
      outcome,
      a +
        ' → ' +
        b +
        (samePixels
          ? ': frozen same-backend pixel limits'
          : ': real causal pixels change'),
      d.dimensionsEqual === true &&
        (samePixels
          ? d.meanAbsoluteChannelError <= 0.1 &&
            d.p99PixelError <= 2 &&
            d.differingPixelFraction <= 0.001 &&
            d.alphaDifferences === 0
          : d.changedPixels > 0),
      { ...d, diffPNG: undefined }
    )
    return d
  }
  function hostDispatchChecks(
    outcome,
    label,
    before,
    after,
    { beforeCapture = false, afterCapture = false } = {}
  ) {
    // A saved synchronous completion loan is inside its stamped dispatch.
    // Ordinary page snapshots must be outside every scheduler invocation.
    const valid = (s, captured) => {
      const dispatch = s?.host?.dispatch
      const frame = s?.host?.completedFrame
      return (
        dispatch !== null &&
        dispatch !== undefined &&
        [
          'issued',
          'nativeRenderEntries',
          'outsideDispatchRenderEntries',
          'backendDrawCalls',
          'outsideDispatchBackendDrawCalls',
          'completedFrames',
        ].every(
          (key) => Number.isInteger(dispatch[key]) && dispatch[key] >= 0
        ) &&
        dispatch.issued > 0 &&
        dispatch.nativeRenderEntries > 0 &&
        dispatch.backendDrawCalls > 0 &&
        ['main-scene-onBeforeRender', 'main-scene-render-call'].includes(
          dispatch.nativeRenderEntryScope
        ) &&
        dispatch.completedFrames > 0 &&
        dispatch.completedFrames <= dispatch.issued &&
        Number.isInteger(dispatch.lastCompletedDispatch) &&
        dispatch.lastCompletedDispatch > 0 &&
        dispatch.lastCompletedDispatch <= dispatch.issued &&
        (captured
          ? dispatch.activeDispatch === dispatch.lastCompletedDispatch
          : dispatch.activeDispatch === null) &&
        typeof dispatch.renderFunction === 'string' &&
        dispatch.renderFunction.length > 0 &&
        typeof dispatch.callerRenderFunction === 'string' &&
        dispatch.callerRenderFunction.length > 0 &&
        Number.isFinite(s.counters.actualBackendDrawCalls) &&
        s.counters.actualBackendDrawCalls > 0 &&
        frame?.completed === true &&
        Number.isInteger(frame.sequence) &&
        frame.sequence > 0 &&
        frame.width > 0 &&
        frame.height > 0 &&
        s.host.frameRevision === s.revision
      )
    }
    const a = before?.host?.dispatch
    const b = after?.host?.dispatch
    return check(
      outcome,
      label +
        ': all observed original native backend draw attempts belong to caller-issued host dispatches',
      valid(after, afterCapture) &&
        (after.host.hostContinuesAfterGradientUnmount !== true ||
          b.renderFunction === b.callerRenderFunction) &&
        (!before ||
          (valid(before, beforeCapture) &&
            b.callerRenderFunction === a.callerRenderFunction &&
            b.nativeRenderEntryScope === a.nativeRenderEntryScope &&
            b.issued > a.issued &&
            b.completedFrames > a.completedFrames &&
            b.lastCompletedDispatch > a.lastCompletedDispatch &&
            b.backendDrawCalls > a.backendDrawCalls &&
            b.outsideDispatchBackendDrawCalls ===
              a.outsideDispatchBackendDrawCalls &&
            after.counters.actualBackendDrawCalls >
              before.counters.actualBackendDrawCalls)),
      {
        before: a ?? null,
        after: b ?? null,
        beforeCapture,
        afterCapture,
        beforeActualRendererCalls: before?.counters.actualRendererCalls ?? null,
        afterActualRendererCalls: after?.counters.actualRendererCalls ?? null,
        beforeActualBackendDrawCalls:
          before?.counters.actualBackendDrawCalls ?? null,
        afterActualBackendDrawCalls:
          after?.counters.actualBackendDrawCalls ?? null,
        scope:
          'all original native backend draw-entry deltas and matching physical host receipts after completed warmup; captures must carry their current completion token, out-of-cycle snapshots must carry no active token. Renderer API and compile-only scene-hook counts remain diagnostic, not fabricated zeros or GPU-leak proof.',
      }
    )
  }
  async function idle(
    tab,
    outcome,
    label,
    sourceMode = false,
    foreignHost = false
  ) {
    // Settling is evidence-driven: two identical temporal snapshots (physical
    // snapshots too for owned modes), THEN the frozen 500+ms no-demand sample.
    // External host draws may continue, but every new native backend draw attempt
    // must be attributed to a caller-issued host dispatch, not an extra loop.
    const keys = foreignHost
      ? []
      : [
          'actualRendererCalls',
          'actualBackendDrawCalls',
          'completedFinalFrames',
          ...(sourceMode ? ['sourcePublications', 'viewCopies'] : []),
        ]
    const signature = (s) => ({
      counters: Object.fromEntries(keys.map((k) => [k, s.counters[k]])),
      time: s.resolvedTime,
      elapsedTimeUpdates: s.elapsedTimeUpdates,
    })
    const deadline = Date.now() + timeoutMs
    let before = await snapshot(tab),
      settled = false
    do {
      await bounded(
        () => tab.waitForTimeout(50),
        'actual physical work settling interval',
        { record: pageOwners.get(tab) }
      )
      const next = await snapshot(tab)
      if (equal(signature(before), signature(next))) {
        before = next
        settled = true
        break
      }
      before = next
    } while (Date.now() < deadline)
    check(
      outcome,
      label +
        (foreignHost
          ? ': public time/callback work settles independently of foreign host draws'
          : ': actual physical work settles'),
      settled &&
        keys.every((key) => Number.isFinite(before.counters[key])) &&
        Number.isFinite(before.resolvedTime),
      before
    )
    await bounded(
      () => tab.waitForTimeout(idleMs),
      'actual paused idle observation',
      {
        record: pageOwners.get(tab),
        limitMs: Math.max(timeoutMs, idleMs) + 1000,
      }
    )
    const after = await snapshot(tab)
    check(
      outcome,
      label +
        (foreignHost
          ? ': paused time/callbacks remain unchanged while foreign host may draw'
          : ': paused time/draws/publications/copies remain unchanged'),
      settled &&
        equal(signature(before), signature(after)) &&
        (!foreignHost ||
          (after.host?.hostRenderCalls > before.host?.hostRenderCalls &&
            before.host?.completedFrame?.completed === true &&
            after.host?.completedFrame?.completed === true &&
            after.host.completedFrame.generation ===
              before.host.completedFrame.generation &&
            after.host.completedFrame.sequence >
              before.host.completedFrame.sequence &&
            after.host.frameRevision === after.revision &&
            after.counters.actualBackendDrawCalls >
              before.counters.actualBackendDrawCalls)),
      {
        durationMs: idleMs,
        before: signature(before),
        after: signature(after),
        ...(foreignHost
          ? {
              beforeHostDraws: before.host?.hostRenderCalls,
              afterHostDraws: after.host?.hostRenderCalls,
              beforePhysicalWork: before.counters,
              afterPhysicalWork: after.counters,
            }
          : {}),
        unmeasuredNotAssumedZero: {
          sdkTicks: after.counters.sdkTicks,
          rawElapsed: after.rawElapsed,
          pipeline: after.counters.actualPipelineCalls,
        },
        dependencyHousekeeping: after.counters.dependencyHousekeepingRafs,
      }
    )
    if (foreignHost)
      hostDispatchChecks(outcome, label + ' idle interval', before, after)
    if (foreignHost)
      check(
        outcome,
        label +
          ': stable mounted host keeps its current render callable through idle',
        typeof before.host?.dispatch?.renderFunction === 'string' &&
          before.host.dispatch.renderFunction ===
            after.host?.dispatch?.renderFunction,
        { before: before.host?.dispatch, after: after.host?.dispatch }
      )
    return after
  }
  function sourceChecks(outcome, entry, expectedIds) {
    const selection = entry.selection
    check(
      outcome,
      entry.label +
        ': first fully-contract-ready current-revision SAME-LOAN selection',
      selection?.policy ===
        'first-fully-contract-ready-current-revision-synchronous-source-loan' &&
        selection.status === 'qualified' &&
        selection.requestedRevision === entry.observation.revision &&
        selection.qualifiedLoan?.generation === entry.completion.generation &&
        selection.qualifiedLoan?.sequence === entry.completion.sequence &&
        selection.qualifiedLoan?.joinedPhysicalFrame?.rendererGeneration ===
          entry.observation.finalFrame?.generation &&
        selection.qualifiedLoan?.joinedPhysicalFrame?.rendererSequence ===
          entry.observation.finalFrame?.sequence,
      {
        selection,
        selectedLoan: entry.completion,
        rule: 'Only an existing native/RO-issued current publication may satisfy capture; rejected pending metadata and the first owned pending PNG remain separate, never salvaged or relabeled',
      }
    )
    actual(
      outcome,
      entry.label + ': source native',
      entry,
      entry.fixture.request.gradient,
      entry.fixture.request.recipe.geometry
    )
    check(
      outcome,
      entry.label + ': actual synchronous Source publication',
      entry.boundary === 'public-source-synchronous-loan' &&
        entry.observation.source?.state.status === 'ready' &&
        entry.completion.generation ===
          entry.observation.source.state.generation,
      { completion: entry.completion, source: entry.observation.source }
    )
    const joined = entry.completion.joinedPhysicalFrame
    check(
      outcome,
      entry.label +
        ': same-loan pixels join the actual matching completed physical frame',
      joined !== null &&
        joined !== undefined &&
        joined.sourceGeneration === entry.completion.generation &&
        joined.sourceSequence === entry.completion.sequence &&
        joined.rendererGeneration ===
          entry.observation.finalFrame?.generation &&
        joined.rendererSequence === entry.observation.finalFrame?.sequence &&
        entry.observation.readiness.status === 'final-ready' &&
        entry.observation.readiness.generation === joined.rendererGeneration &&
        entry.observation.readiness.sequence === joined.rendererSequence &&
        entry.observation.finalFrame?.width === entry.completion.width &&
        entry.observation.finalFrame?.height === entry.completion.height,
      {
        joined,
        publicLoan: entry.completion,
        finalFrame: entry.observation.finalFrame,
        readiness: entry.observation.readiness,
      }
    )
    check(
      outcome,
      entry.label + ': every expected View captured',
      equal(Object.keys(entry.views ?? {}).sort(), [...expectedIds].sort()),
      { actual: Object.keys(entry.views ?? {}), expectedIds }
    )
    for (const id of expectedIds) {
      const view = entry.views?.[id],
        d = view?.difference,
        state = view?.observation
      check(
        outcome,
        entry.label + ': ' + id + ' same-loan default-2D crop pixels',
        view &&
          d.dimensionsEqual === true &&
          d.changedPixels === 0 &&
          d.alphaDifferences === 0 &&
          state.copiedReady === true &&
          state.visible === true &&
          state.sourceGeneration === entry.completion.generation &&
          state.frameSequence === entry.completion.sequence &&
          same(state.crop?.x, view.referenceCrop.x) &&
          same(state.crop?.y, view.referenceCrop.y) &&
          same(state.crop?.width, view.referenceCrop.width) &&
          same(state.crop?.height, view.referenceCrop.height),
        view ? { ...view, difference: { ...d, diffPNG: undefined } } : null
      )
      if (view)
        report.differences.push({
          case: outcome.name,
          label: entry.label,
          target: id,
          ...d,
          provenance: {
            policyId: report.policyId,
            boundary: view.oracle,
            sourceId: view.sourceId,
            generation: view.generation,
            sequence: view.sequence,
          },
        })
    }
  }
  async function clearViews(tab, outcome, label) {
    const facts = await op(tab, 'viewFacts'),
      s = await snapshot(tab)
    check(
      outcome,
      label + ': actual View pixels clear and copied-ready revokes',
      facts.every(
        (v) =>
          !v.pixels ||
          (v.pixels.nonzeroAlpha === 0 && v.pixels.nonzeroRGB === 0)
      ) && s.source?.views.every((v) => v.copiedReady === false),
      { facts, source: s.source }
    )
  }
  function cleanupIssue(record, phase, error, unverified = false) {
    record.cleanupErrors.push({ phase, error })
    if (unverified) {
      record.unverified = true
      stopReason ??= operationError(
        'cleanup-unverified',
        'Owned cleanup is unverified: ' + phase,
        error
      )
    }
  }
  async function closeOwned(tab, record) {
    if (tab.isClosed()) {
      owned.delete(tab)
      if (record.acquisition?.page === tab) record.acquisition.state = 'closed'
      return
    }
    try {
      await bounded(
        () => tab.close({ runBeforeUnload: false }),
        'owned page close',
        {
          cleanup: true,
          record,
        }
      )
      if (!tab.isClosed())
        throw operationError(
          'cleanup-unverified',
          'Page close returned without a closed page'
        )
      owned.delete(tab)
      if (record.acquisition?.page === tab) record.acquisition.state = 'closed'
    } catch (error) {
      if (tab.isClosed()) owned.delete(tab)
      cleanupIssue(record, 'finally owned page close', error, !tab.isClosed())
    }
  }
  async function settlePending(record, label) {
    const pending = [...record.pending.keys()]
    if (!pending.length) return
    try {
      await bounded(() => Promise.allSettled(pending), label, {
        cleanup: true,
        record: null,
      })
    } catch (error) {
      cleanupIssue(record, label, error, true)
    }
  }
  function attachCrashDiagnostics(tab, outcome, record) {
    const diagnostics = {
      available: false,
      targetId: null,
      targetCrashes: [],
      pageCrashes: [],
      browserDisconnections: [],
      contextClosures: [],
      samples: [],
      samplingError: null,
      unavailable: null,
      cleanupErrors: [],
      cleanupStatus: 'pending',
      limits:
        'CDP crash listeners stay live for the case. JS heap/DOM snapshots bracket navigation and verified native retirement; they are not GPU memory.',
    }
    outcome.crashDiagnostics = diagnostics
    let target,
      browser,
      released = false,
      releasePromise
    const sessions = new Set()
    const browserInstance = context.browser()
    const onPageCrash = () => {
      if (diagnostics.pageCrashes.length < 16)
        diagnostics.pageCrashes.push({ at: Date.now() })
      cancelCase(
        record,
        operationError('actual-page-crash', 'Actual owned lab page crashed')
      )
    }
    const onDisconnect = () => {
      if (diagnostics.browserDisconnections.length < 16)
        diagnostics.browserDisconnections.push({ at: Date.now() })
      cancelCase(
        record,
        operationError(
          'browser-disconnected',
          'Browser disconnected during actual lab case'
        )
      )
    }
    const onContextClose = () => {
      if (diagnostics.contextClosures.length < 16)
        diagnostics.contextClosures.push({ at: Date.now() })
      cancelCase(
        record,
        operationError(
          'context-closed',
          'Caller context closed during actual lab case'
        )
      )
    }
    const onTargetCrash = (event) => {
      if (
        event.targetId === diagnostics.targetId &&
        diagnostics.targetCrashes.length < 16
      )
        diagnostics.targetCrashes.push({
          targetId: event.targetId,
          status: event.status,
          errorCode: event.errorCode,
          at: Date.now(),
        })
    }
    tab.on('crash', onPageCrash)
    browserInstance?.on('disconnected', onDisconnect)
    context.on('close', onContextClose)
    async function sample(boundary) {
      if (!diagnostics.available || released || diagnostics.samplingError)
        return
      try {
        const { metrics } = await bounded(
          () => target.send('Performance.getMetrics'),
          'owned target metrics: ' + boundary,
          {
            cleanup: boundary === 'after-retirement',
            limitMs: cleanupMs,
            record,
          }
        )
        diagnostics.samples.push({
          boundary,
          at: Date.now(),
          metrics: Object.fromEntries(
            metrics
              .filter(({ name }) =>
                [
                  'JSHeapUsedSize',
                  'JSHeapTotalSize',
                  'Documents',
                  'Nodes',
                  'Frames',
                ].includes(name)
              )
              .map(({ name, value }) => [name, value])
          ),
        })
      } catch (error) {
        diagnostics.samplingError = errorFact(error)
      }
    }
    const issue = (phase, error) => {
      diagnostics.cleanupErrors.push(errorFact(error))
      cleanupIssue(record, phase, error, true)
    }
    const detach = async (entry) => {
      if (!entry.session || entry.detaching || entry.state === 'detached')
        return
      entry.detaching = true
      try {
        await bounded(
          () => entry.session.detach(),
          'owned ' + entry.kind + ' CDP detach',
          {
            cleanup: true,
            record,
          }
        )
        entry.state = 'detached'
      } catch (error) {
        entry.state = 'unverified'
        issue('owned ' + entry.kind + ' CDP detach', error)
      }
    }
    const acquire = (kind, create) => {
      const entry = { kind, state: 'pending', session: null, detaching: false }
      sessions.add(entry)
      entry.promise = Promise.resolve()
        .then(() => {
          if (released)
            throw operationError(
              'late-cdp-acquisition',
              'Owned CDP acquisition cancelled before invocation'
            )
          return create()
        })
        .then(
          async (session) => {
            entry.session = session
            entry.state = 'acquired'
            if (released) {
              await detach(entry)
              throw operationError(
                'late-cdp-acquisition',
                'Late owned CDP acquisition was retired'
              )
            }
            return session
          },
          (error) => {
            entry.state = 'rejected'
            throw error
          }
        )
      return bounded(
        () => entry.promise,
        'owned ' + kind + ' CDP acquisition',
        { record }
      )
    }
    const release = () => {
      if (releasePromise) return releasePromise
      released = true
      tab.off('crash', onPageCrash)
      browserInstance?.off('disconnected', onDisconnect)
      context.off('close', onContextClose)
      browser?.off('Target.targetCrashed', onTargetCrash)
      releasePromise = (async () => {
        if (browser)
          try {
            await bounded(
              () =>
                browser.send('Target.setDiscoverTargets', { discover: false }),
              'owned target discovery release',
              {
                cleanup: true,
                record,
              }
            )
          } catch (error) {
            issue('owned target discovery release', error)
          }
        await Promise.all([...sessions].map(detach))
        for (const entry of sessions)
          if (entry.state === 'pending')
            issue(
              'owned ' + entry.kind + ' CDP acquisition settlement',
              operationError(
                'cleanup-unverified',
                'Owned CDP acquisition remains pending'
              )
            )
        diagnostics.cleanupStatus =
          [...sessions].every((entry) =>
            ['detached', 'rejected'].includes(entry.state)
          ) && diagnostics.cleanupErrors.length === 0
            ? 'released'
            : 'unverified'
      })()
      return releasePromise
    }
    const start = async () => {
      try {
        target = await acquire('target', () => context.newCDPSession(tab))
        browser = await acquire('browser', () =>
          browserInstance.newBrowserCDPSession()
        )
        const { targetInfo } = await bounded(
          () => target.send('Target.getTargetInfo'),
          'owned target identity',
          { record }
        )
        diagnostics.targetId = targetInfo.targetId
        browser.on('Target.targetCrashed', onTargetCrash)
        await bounded(
          () => browser.send('Target.setDiscoverTargets', { discover: true }),
          'owned target discovery',
          { record }
        )
        await bounded(
          () => target.send('Performance.enable'),
          'owned target metrics enable',
          { record }
        )
        diagnostics.available = true
        // A timer-driven CDP sample can queue behind a software GPU draw or
        // synchronous native readback. Measure at quiet lifetime boundaries.
        await sample('before-navigation')
      } catch (error) {
        diagnostics.unavailable = errorFact(error)
        if (record.cancelled) throw record.cancelReason
        await release()
      }
    }
    return { start, sample, release }
  }
  async function withPage(
    name,
    run,
    { mode = 'managed', recipe = neutral, producer = true, hidden = false } = {}
  ) {
    if (stopReason || options.signal?.aborted) {
      if (options.signal?.aborted) {
        report.aborted = true
        stopReason ??= operationError(
          'qualification-aborted',
          'Qualification aborted before starting ' + name,
          options.signal.reason
        )
      }
      return
    }
    const outcome = {
      name,
      recipeId: recipe.id,
      mode,
      status: 'running',
      checks: [],
      captures: [],
      console: [],
      consoleErrorCount: 0,
      firstConsoleError: null,
      pageErrors: [],
      networkErrors: [],
      cleanup: null,
    }
    report.outcomes.push(outcome)
    const firstOriginal = report.originals.length
    let rejectInterrupt, resolveInterrupt
    const record = {
      outcome,
      pending: new Map(),
      cleanupErrors: [],
      cancelled: false,
      cancelReason: null,
      finalized: false,
      unverified: false,
      acquisition: null,
      interrupted: new Promise((resolve, reject) => {
        resolveInterrupt = resolve
        rejectInterrupt = reject
      }),
    }
    record.rejectInterrupt = rejectInterrupt
    record.resolveInterrupt = resolveInterrupt
    record.actionErrors = []
    record.interrupted.catch(() => {})
    activeCase = record
    outcomeOwners.set(outcome, record)
    report.caseCoverage.startedCaseIds.push(name)
    let tab, diagnostics
    const listeners = []
    const listen = (event, listener) => {
      tab.on(event, listener)
      listeners.push([event, listener])
    }
    try {
      await checkpoint('case-started', outcome)
      if (stopReason) throw stopReason
      // Register the unresolved acquisition BEFORE invoking newPage. Its late
      // fulfillment still belongs to this helper and always attempts closure.
      const acquisition = {
        caseName: name,
        state: 'pending',
        page: null,
        retire: false,
        record,
      }
      acquisitions.add(acquisition)
      record.acquisition = acquisition
      acquisition.promise = Promise.resolve()
        .then(() => {
          if (record.cancelled || options.signal?.aborted)
            throw (
              record.cancelReason ??
              operationError(
                'qualification-aborted',
                'Qualification aborted before owned page acquisition',
                options.signal?.reason
              )
            )
          return context.newPage()
        })
        .then(
          async (created) => {
            acquisition.page = created
            acquisition.state = 'acquired'
            owned.add(created)
            pageOwners.set(created, record)
            if (
              acquisition.retire ||
              record.cancelled ||
              options.signal?.aborted ||
              runFinished
            ) {
              await closeOwned(created, record)
              acquisition.state = created.isClosed() ? 'closed' : 'unverified'
              throw (
                record.cancelReason ??
                operationError(
                  'late-page-acquisition',
                  'Late acquired owned page was retired'
                )
              )
            }
            return created
          },
          (error) => {
            acquisition.state = 'rejected'
            acquisition.error = errorFact(error)
            throw error
          }
        )
      acquisition.promise.catch(() => {})
      tab = await bounded(() => acquisition.promise, 'owned page acquisition', {
        record,
      })
      diagnostics = attachCrashDiagnostics(tab, outcome, record)
      await checkpoint('page-created', outcome)
      await diagnostics.start()
      tab.setDefaultTimeout(timeoutMs)
      tab.setDefaultNavigationTimeout(timeoutMs)
      await bounded(
        () => tab.setViewportSize({ width: 1920, height: 1200 }),
        'owned viewport setup',
        { record }
      )
      listen('console', (m) => {
        const type = m.type()
        if (!['error', 'warning'].includes(type)) return
        if (type === 'error') outcome.consoleErrorCount++
        const firstError =
          type === 'error' && outcome.firstConsoleError === null
        if (outcome.console.length >= 256 && !firstError) return
        const fact = {
          type,
          text: m.text(),
          location: m.location(),
        }
        if (firstError) outcome.firstConsoleError = fact
        if (outcome.console.length < 256) outcome.console.push(fact)
      })
      listen('pageerror', (e) => {
        if (outcome.pageErrors.length < 256)
          outcome.pageErrors.push(errorFact(e))
      })
      listen('requestfailed', (r) => {
        if (outcome.networkErrors.length < 256)
          outcome.networkErrors.push({ url: r.url(), error: r.failure() })
      })
      await bounded(
        () => tab.addInitScript(installObservation),
        'owned observation initialization',
        { record }
      )
      const url = new URL(base.href)
      url.searchParams.set('framework', report.framework)
      url.searchParams.set('backend', report.preference)
      url.searchParams.set('mode', mode)
      url.searchParams.set('recipe', recipe.id)
      if (!producer) url.searchParams.set('producer', 'false')
      if (hidden) url.searchParams.set('views', 'hidden')
      outcome.url = url.href
      await checkpoint('navigating', outcome)
      await bounded(
        () => tab.goto(url.href, { waitUntil: 'domcontentloaded' }),
        'actual consumer navigation',
        { record }
      )
      await bounded(
        () =>
          tab.waitForFunction(() => Boolean(window.__lab), null, {
            timeout: timeoutMs,
          }),
        'actual fixture API boot',
        { record }
      )
      await checkpoint('fixture-booted', outcome)
      // This is only fixture boot; no ready inference from an exported API.
      await until(
        tab,
        (s) => s.framework === report.framework,
        'actual native adapter observation'
      )
      const inputs = await op(tab, 'fixture')
      check(
        outcome,
        'consumer frozen input and actual public entry provenance',
        inputs.metadata.policyId === report.policyId &&
          inputs.metadata.recipeDesignId === report.recipeDesignId &&
          inputs.metadata.framework === report.framework &&
          inputs.request.recipe.id === recipe.id &&
          inputs.metadata.artifacts['@shadergradient/core'].sha256.length ===
            64,
        inputs.metadata
      )
      if (strictNative) {
        const boot = await bounded(
          () =>
            tab.evaluate(() => ({
              metadata:
                window.__lab.fixture().metadata.nativeOwnershipObserver ?? null,
              observer: window.__labNativeOwnership?.snapshot() ?? null,
            })),
          'required early native observer boot',
          { record }
        )
        if (
          !check(
            outcome,
            'required opt-in original native observer booted before public SDK',
            boot.metadata?.schemaVersion === 1 &&
              /^[a-f0-9]{64}$/.test(boot.metadata?.bootstrapSHA256 ?? '') &&
              boot.observer?.beforePublicSDKImport === true &&
              boot.observer?.descriptorsIntact === true,
            boot
          )
        )
          throw operationError(
            'missing-native-original-observer',
            'Strict qualification requires prepareLabFixture nativeOwnershipObserver and ownershipEntryPath'
          )
      }
      await bounded(() => run(tab, outcome), 'actual case action settlement', {
        record,
        limitMs: null,
      })
      if (outcome.status === 'failed')
        await checkpoint(
          'case-error',
          outcome,
          operationError(
            'actual-check-failed',
            'Actual qualification checks failed; see retained checks'
          )
        )
    } catch (error) {
      if (!Object.prototype.hasOwnProperty.call(outcome, 'firstError'))
        outcome.firstError = errorFact(error)
      if (field(error, 'code') === 'capability-unavailable') {
        outcome.status =
          outcome.status === 'failed' ? 'failed' : 'capability-unavailable'
        outcome.unavailable = errorFact(error)
        report.capabilities.push({
          case: name,
          available: false,
          preference: report.preference,
          evidence: field(error, 'evidence'),
        })
      } else caught(outcome, 'actual execution', error)
      await checkpoint('case-error', outcome, error)
      if (
        options.signal?.aborted ||
        field(error, 'code') === 'qualification-aborted'
      ) {
        report.aborted = true
        stopReason ??= error
        cancelCase(record, error)
      }
      if (tab && !tab.isClosed() && !record.cancelled) {
        try {
          outcome.partial = {
            observation: await cleanupSnapshot(tab),
            fixture: await cleanupOp(tab, 'fixture'),
            native: await cleanupOp(tab, 'facts'),
            browser: await browserFacts(tab, true),
          }
        } catch (snapshotError) {
          outcome.snapshotError = errorFact(snapshotError)
        }
      }
    } finally {
      if (record.acquisition) record.acquisition.retire = true
      await checkpoint('retirement-started', outcome)
      tab ??= record.acquisition?.page
      if (record.cancelled && tab) {
        if (strictNative && !tab.isClosed()) {
          try {
            await cleanupOp(tab, 'unmount')
            await nativeSample(
              tab,
              outcome,
              'cancelled caller/native awaited retirement',
              {
                retired: true,
                cleanup: true,
              }
            )
            outcome.nativeOwnership.retirementVerified = outcome.checks
              .filter((row) =>
                row.name.startsWith(
                  'cancelled caller/native awaited retirement:'
                )
              )
              .every((row) => row.status === 'passed')
          } catch (error) {
            caught(outcome, 'cancelled original native retirement', error)
            cleanupIssue(
              record,
              'cancelled original native retirement',
              error,
              true
            )
          } finally {
            try {
              await restoreNativeObserver(tab, outcome, record)
            } catch (error) {
              caught(
                outcome,
                'cancelled original native descriptor restore',
                error
              )
              cleanupIssue(
                record,
                'cancelled original native descriptor restore',
                error,
                true
              )
            }
          }
        }
        await checkpoint('page-close-started', outcome)
        await closeOwned(tab, record)
        await settlePending(record, 'cancelled actual action settlement')
      }
      if (tab) {
        try {
          if (!tab.isClosed() && !record.cancelled) {
            const before = await cleanupSnapshot(tab)
            await cleanupOp(tab, 'unmount')
            const after = await cleanupSnapshot(tab)
            await cleanupOp(tab, 'unmount')
            await bounded(
              () => tab.waitForTimeout(idleMs),
              'owned retirement idle observation',
              { cleanup: true, record, limitMs: idleMs + 1000 }
            )
            const late = await cleanupSnapshot(tab),
              fixture = await cleanupOp(tab, 'fixture')
            outcome.cleanup = { before, after, late, fixture }
            if (strictNative) {
              await nativeSample(
                tab,
                outcome,
                'caller/native awaited final retirement',
                {
                  retired: true,
                  cleanup: true,
                }
              )
              outcome.nativeOwnership.retirementVerified = outcome.checks
                .filter((row) =>
                  row.name.startsWith('caller/native awaited final retirement:')
                )
                .every((row) => row.status === 'passed')
            }
            outcome.nativeRetirementStatus =
              after?.disposal?.settled === true &&
              late?.disposal?.settled === true &&
              after?.rendererState?.status === 'disposed'
                ? 'settled'
                : 'unverified'
            if (outcome.nativeRetirementStatus !== 'settled')
              cleanupIssue(
                record,
                'actual native retirement verification',
                operationError(
                  'cleanup-unverified',
                  'Actual native retirement did not report settled disposal'
                ),
                true
              )
            if (after) {
              check(
                outcome,
                'awaited actual native disposal settles and is idempotent',
                after.disposal.requested === true &&
                  after.disposal.settled === true &&
                  late.disposal.settled === true &&
                  after.rendererState.status === 'disposed' &&
                  equal(after.counters, late.counters) &&
                  late.disposal.lateFrames === 0 &&
                  late.disposal.lateReadyTransitions === 0,
                { after, late }
              )
              const ownedRoots = fixture.bindingHistory.filter(
                (r) => r.role !== 'external'
              )
              const rendererCount = new Set(ownedRoots.map((r) => r.renderer))
                .size
              if (mode !== 'external' && rendererCount) {
                const known = outcome.captures.flatMap(
                  (capture) => capture.native?.resources ?? []
                )
                const geometryCount = new Set(
                  known.filter((r) => r.kind === 'geometry').map((r) => r.id)
                ).size
                const materialCount = new Set(
                  known.filter((r) => r.kind === 'material').map((r) => r.id)
                ).size
                check(
                  outcome,
                  'actual owned public terminal retirement and all observed shader resource disposal events settle',
                  late.disposal.authority === 'canvas' &&
                    late.disposal.ownedRendererDisposed === true &&
                    ownedRoots.every((r) => r.unbound) &&
                    geometryCount > 0 &&
                    materialCount > 0 &&
                    late.counters.geometryDisposeCalls >= geometryCount &&
                    late.counters.materialDisposeCalls >= materialCount,
                  {
                    observation: late,
                    actualRootHistory: fixture.bindingHistory,
                    knownGeometryCount: geometryCount,
                    knownMaterialCount: materialCount,
                  }
                )
                if (
                  late.counters.rendererDisposeCalls === null &&
                  !strictNative
                ) {
                  report.acceptance.parentEarlyUnderlyingRendererDisposalProofRequired = true
                  outcome.disposalCount = {
                    value: null,
                    status: 'unmeasured',
                    expectedActualLifetimes: rendererCount,
                    authority:
                      'parent early lifetime-scoped underlying renderer disposal spy; no local exact-once claim',
                  }
                } else if (late.counters.rendererDisposeCalls !== null)
                  check(
                    outcome,
                    'observed owned renderer disposal call count matches actual bound lifetimes',
                    late.counters.rendererDisposeCalls === rendererCount,
                    {
                      actual: late.counters.rendererDisposeCalls,
                      expectedActualLifetimes: rendererCount,
                    }
                  )
              }
              check(
                outcome,
                'caller Source handles disposed only after native teardown',
                Object.values(fixture.sources).every(
                  (s) =>
                    s.state.status === 'disposed' &&
                    s.demand.visibleViews === 0 &&
                    s.demand.pendingFrames === 0
                ),
                fixture.sources
              )
            }
            const finalBrowser = await browserFacts(tab, true)
            outcome.browser = finalBrowser
            const actualErrors = fixture.errors
            if (!outcome.unavailable)
              check(
                outcome,
                'no hidden actual page/render/copy/HDR errors',
                outcome.pageErrors.length === 0 &&
                  outcome.consoleErrorCount === 0 &&
                  outcome.networkErrors.length === 0 &&
                  actualErrors.length === 0 &&
                  (finalBrowser?.errors.length ?? 0) === 0 &&
                  (late?.errors.length ?? 0) === 0,
                {
                  pageErrors: outcome.pageErrors,
                  console: outcome.console,
                  consoleErrorCount: outcome.consoleErrorCount,
                  firstConsoleError: outcome.firstConsoleError,
                  networkErrors: outcome.networkErrors,
                  adapterErrors: actualErrors,
                  observationErrors: late?.errors,
                  browser: finalBrowser,
                }
              )
            else
              outcome.unavailableErrors = {
                pageErrors: outcome.pageErrors,
                console: outcome.console,
                consoleErrorCount: outcome.consoleErrorCount,
                firstConsoleError: outcome.firstConsoleError,
                networkErrors: outcome.networkErrors,
                adapterErrors: actualErrors,
                observationErrors: late?.errors,
                browser: finalBrowser,
              }
            await bounded(
              () => tab.evaluate(() => window.__labQualification?.restore()),
              'owned browser observer restore',
              { cleanup: true, record }
            )
          } else {
            const error = operationError(
              'retirement-unverified',
              'Actual native retirement could not be observed after owned page interruption/closure'
            )
            caught(outcome, 'finally actual retirement', error)
            outcome.nativeRetirementStatus = 'unverified'
            cleanupIssue(
              record,
              'actual native retirement verification',
              error,
              true
            )
            await checkpoint('case-error', outcome, error)
          }
        } catch (error) {
          caught(outcome, 'finally actual retirement', error)
          outcome.nativeRetirementStatus = 'unverified'
          cleanupIssue(
            record,
            'actual native retirement verification',
            error,
            true
          )
          await checkpoint('case-error', outcome, error)
        } finally {
          if (strictNative && !tab.isClosed()) {
            try {
              await restoreNativeObserver(tab, outcome, record)
            } catch (error) {
              caught(
                outcome,
                'early original native observer final restore',
                error
              )
              cleanupIssue(
                record,
                'early original native observer final restore',
                error,
                true
              )
            }
          }
          if (!record.cancelled && outcome.nativeRetirementStatus === 'settled')
            await diagnostics?.sample('after-retirement')
          await checkpoint('diagnostics-release-started', outcome)
          await diagnostics?.release()
          await checkpoint('page-close-started', outcome)
          await closeOwned(tab, record)
          for (const [event, listener] of listeners) tab.off(event, listener)
        }
      }
      await settlePending(record, 'final actual action/acquisition settlement')
      if (record.acquisition?.state === 'pending')
        cleanupIssue(
          record,
          'owned page acquisition settlement',
          operationError(
            'cleanup-unverified',
            'Owned page acquisition remains pending; any late page will be closed'
          ),
          true
        )
      if (strictNative && tab && outcome.nativeOwnership?.status !== 'settled')
        cleanupIssue(
          record,
          'strict original native retirement/restoration handoff',
          operationError(
            'cleanup-unverified',
            'Original native retirement and exact descriptor restoration were not both verified before owned page closure'
          ),
          true
        )
      for (const { phase, error } of record.cleanupErrors)
        caught(outcome, phase, error)
      if (outcome.crashDiagnostics?.samplingError)
        caught(
          outcome,
          'owned diagnostic sampling',
          outcome.crashDiagnostics.samplingError
        )
      if (
        !outcome.unavailable &&
        outcome.status !== 'failed' &&
        (outcome.pageErrors.length ||
          outcome.networkErrors.length ||
          outcome.consoleErrorCount !== 0)
      ) {
        const error = operationError(
          'actual-page-errors',
          'Actual page/network/compiler errors observed through owned cleanup'
        )
        error.evidence = {
          pageErrors: outcome.pageErrors,
          networkErrors: outcome.networkErrors,
          console: outcome.console,
          consoleErrorCount: outcome.consoleErrorCount,
          firstConsoleError: outcome.firstConsoleError,
        }
        caught(outcome, 'actual errors through owned page close', error)
        await checkpoint('case-error', outcome, error)
      }
      outcome.actionErrors = record.actionErrors.slice()
      outcome.ownership = {
        acquisition: record.acquisition?.state ?? 'not-started',
        pageClosed: tab
          ? tab.isClosed()
          : (record.acquisition?.page?.isClosed() ?? null),
        unresolvedActions: [...record.pending.values()].map(
          ({ label, state }) => ({ label, state })
        ),
        cleanupStatus:
          record.unverified || record.pending.size || owned.has(tab)
            ? 'unverified'
            : 'settled',
      }
      if (outcome.status === 'running') outcome.status = 'passed'
      report.caseCoverage.finishedCaseIds.push(name)
      await checkpoint('case-finished', outcome)
      if (options.onOutcome)
        try {
          await bounded(
            () =>
              options.onOutcome(outcome, report.originals.slice(firstOriginal)),
            'final outcome persistence',
            {
              cleanup: true,
              record: null,
            }
          )
        } catch (error) {
          caught(outcome, 'final outcome persistence', error)
          stopReason ??= operationError(
            'outcome-persistence-failed',
            'Final outcome persistence failed',
            error
          )
          await checkpoint('case-error', outcome, error)
        }
      record.finalized = true
      record.resolveInterrupt()
      activeCase = null
    }
  }
  const caseIds = [
    ...(selected.includes('managed')
      ? managedRecipes.map((recipe) => 'managed:' + recipe.id)
      : []),
    ...(selected.includes('paused') ? ['paused:explicit-edits-resize'] : []),
    ...(selected.includes('source')
      ? [
          'source:center-cover-pause-reentry-reset-isolation',
          'source:late-first-producer-cancelled-request',
          'source:portable-glass-at-odd-raster',
        ]
      : []),
    ...(selected.includes('external')
      ? ['external:host-preservation-actual-render-survival']
      : []),
    ...(selected.includes('lifecycle')
      ? [
          'lifecycle:owned-current-frame-retirement',
          'lifecycle:source-caller-ownership-retirement',
        ]
      : []),
    ...(selected.includes('elapsed')
      ? ['managed', 'external', 'source'].map(
          (mode) => 'elapsed:' + mode + ':public-raw-clock-native-final'
        )
      : []),
  ]
  report.caseCoverage = {
    selectedCaseIds: caseIds,
    startedCaseIds: [],
    finishedCaseIds: [],
    passedCaseIds: [],
    remainingCaseIds: [...caseIds],
    unstartedCaseIds: [...caseIds],
  }
  try {
    await checkpoint('run-started')
    if (selected.includes('managed'))
      for (const recipe of managedRecipes) {
        await withPage(
          'managed:' + recipe.id,
          async (tab, outcome) => {
            await ready(tab)
            const original = await capture(
              tab,
              outcome,
              recipe.id + ':original',
              recipe
            )
            actual(
              outcome,
              recipe.id,
              original,
              recipe.settings,
              recipe.geometry
            )
            const editedSettings = {
              ...recipe.settings,
              color1: '#00ff48',
              color2: '#1b08ff',
              color3: '#ff00b3',
            }
            await op(tab, 'update', { gradient: editedSettings })
            const edited = await capture(
              tab,
              outcome,
              recipe.id + ':palette',
              recipe
            )
            actual(
              outcome,
              recipe.id + ':palette',
              edited,
              editedSettings,
              recipe.geometry
            )
            await difference(tab, outcome, original.label, edited.label)
            preserve(
              outcome,
              'palette edit retains real mesh/material/uniforms',
              original.observation.identities,
              edited.observation.identities,
              [
                'renderer',
                'scene',
                'camera',
                'mesh',
                'geometry',
                'material',
                'uniforms',
              ]
            )
            await op(tab, 'update', {
              gradient: { control: 'query', urlString: recipe.query },
            })
            const query = await capture(
              tab,
              outcome,
              recipe.id + ':query-restored',
              recipe
            )
            actual(
              outcome,
              recipe.id + ':query',
              query,
              recipe.settings,
              recipe.geometry
            )
            await difference(
              tab,
              outcome,
              original.label,
              query.label,
              'canvas',
              true
            )
          },
          { recipe }
        )
      }
    if (selected.includes('paused'))
      await withPage('paused:explicit-edits-resize', async (tab, outcome) => {
        await ready(tab)
        let previous = await capture(tab, outcome, 'paused:base', neutral)
        await idle(tab, outcome, 'paused baseline')
        let settings = { ...neutral.settings }
        for (const [label, patch, expectedTime] of [
          ['negative-seek', { uTime: -1.25 }, -1.25],
          ['loop-offset', { uTime: -1, loop: 'on', loopDuration: 5 }, 4],
          [
            'range-offset-origin',
            {
              uTime: -1,
              loop: 'off',
              range: 'enabled',
              rangeStart: 10,
              rangeEnd: 20,
            },
            19,
          ],
          [
            'restore-phase',
            { uTime: 2.5, loop: 'off', range: 'disabled' },
            2.5,
          ],
          [
            'palette',
            { color1: '#12ff32', color2: '#ef125a', color3: '#5c1aff' },
            2.5,
          ],
          ['grain-on', { grain: 'on' }, 2.5],
          ['grain-off', { grain: 'off' }, 2.5],
        ]) {
          settings = { ...settings, ...patch }
          await op(tab, 'update', { gradient: settings })
          const current = await capture(
            tab,
            outcome,
            'paused:' + label,
            neutral
          )
          actual(
            outcome,
            label,
            current,
            settings,
            neutral.geometry,
            expectedTime
          )
          await difference(tab, outcome, previous.label, current.label)
          preserve(
            outcome,
            label + ': real object identities stable',
            previous.observation.identities,
            current.observation.identities,
            [
              'renderer',
              'scene',
              'camera',
              'mesh',
              'geometry',
              'material',
              'uniforms',
            ]
          )
          await idle(tab, outcome, label)
          previous = current
        }
        for (const [label, viewport] of [
          ['wide-dpr2', { width: 640, height: 360, dpr: 2 }],
          ['tall-fractional', { width: 320, height: 480, dpr: 1.25 }],
          ['restore', { width: 512, height: 512, dpr: 1 }],
        ]) {
          await op(tab, 'update', { viewport })
          const current = await capture(
            tab,
            outcome,
            'resize:' + label,
            neutral
          )
          const size = current.observation.size,
            image = current.originals.canvas
          check(
            outcome,
            label + ': actual resized raster and settled paused phase',
            size?.width === viewport.width &&
              size.height === viewport.height &&
              same(size.dpr, viewport.dpr) &&
              image.width === Math.floor(viewport.width * viewport.dpr) &&
              image.height === Math.floor(viewport.height * viewport.dpr) &&
              same(mesh(current)?.material.uniforms.uTime, 2.5),
            {
              size,
              image: { width: image.width, height: image.height },
              actualCamera: root(current).camera,
            }
          )
          preserve(
            outcome,
            label + ': resize does not recreate native owners',
            previous.observation.identities,
            current.observation.identities,
            [
              'renderer',
              'scene',
              'camera',
              'mesh',
              'geometry',
              'material',
              'uniforms',
            ]
          )
          await idle(tab, outcome, 'resize ' + label)
          previous = current
        }
        for (const fov of [62, 45]) {
          const explicit = { ...neutral, capture: { ...neutral.capture, fov } }
          await op(tab, 'update', { recipe: explicit, gradient: settings })
          const current = await capture(
            tab,
            outcome,
            'paused:fov-' + fov,
            neutral
          )
          actual(
            outcome,
            'explicit-fov-' + fov,
            current,
            settings,
            neutral.geometry,
            2.5
          )
          await difference(tab, outcome, previous.label, current.label)
          preserve(
            outcome,
            'explicit FOV edit preserves actual native owners',
            previous.observation.identities,
            current.observation.identities,
            [
              'renderer',
              'scene',
              'camera',
              'mesh',
              'geometry',
              'material',
              'uniforms',
            ]
          )
          await idle(tab, outcome, 'explicit-fov-' + fov)
          previous = current
        }
        // Exercise all real variant crossings on the SAME native mesh, including
        // glass-plane topology, not only fresh-mount fixture requested values.
        for (const recipe of recipes.filter(
          (r) => r.kind === 'shader-geometry'
        )) {
          await op(tab, 'update', {
            recipeId: recipe.id,
            gradient: recipe.settings,
          })
          const current = await capture(
            tab,
            outcome,
            'switch:' + recipe.id,
            recipe
          )
          actual(outcome, recipe.id, current, recipe.settings, recipe.geometry)
          preserve(
            outcome,
            recipe.id + ': topology/variant switch preserves owner and mesh',
            previous.observation.identities,
            current.observation.identities,
            ['renderer', 'scene', 'camera', 'mesh']
          )
          if (
            previous.observation.requested.gradient.shader !== recipe.shader ||
            previous.observation.requested.gradient.type !== recipe.type
          )
            await difference(tab, outcome, previous.label, current.label)
          previous = current
        }
      })
    if (selected.includes('source')) {
      await withPage(
        'source:center-cover-pause-reentry-reset-isolation',
        async (tab, outcome) => {
          const expected = ['square', 'wide', 'tall', 'capped']
          await until(
            tab,
            (s) =>
              s.source?.demand.visibleViews === 0 &&
              s.source.demand.pendingFrames === 0 &&
              s.source.hiddenCanvasMounted === false,
            'zero-demand producer has no hidden GPU Canvas'
          )
          const initial = await snapshot(tab)
          check(
            outcome,
            'zero demand is actual absent hidden Canvas, not a hidden rendering loop',
            initial.source.producerMounted === true &&
              initial.source.hiddenCanvasMounted === false,
            initial.source
          )
          await nativeSample(
            tab,
            outcome,
            'Source initial zero demand has no native lifetime',
            { empty: true }
          )
          const request = await op(tab, 'request')
          const visible = request.source.views.map((v) => ({
            ...v,
            visible: true,
          }))
          await op(tab, 'update', { source: { views: visible } })
          await ready(tab)
          let current = await capture(tab, outcome, 'source:initial', neutral)
          sourceChecks(outcome, current, expected)
          for (const [id, width, height] of [
            ['square', 256, 256],
            ['wide', 320, 160],
            ['tall', 160, 320],
            ['capped', 512, 288],
          ])
            check(
              outcome,
              id + ': actual bounded View raster',
              current.originals['view:' + id]?.width === width &&
                current.originals['view:' + id]?.height === height,
              current.originals['view:' + id]
                ? {
                    width: current.originals['view:' + id].width,
                    height: current.originals['view:' + id].height,
                  }
                : null
            )
          await idle(tab, outcome, 'Source with visible paused Views', true)
          const resized = visible.map((v) =>
            v.id === 'wide'
              ? { ...v, width: 300, height: 200, pixelDensity: 1.25 }
              : v
          )
          await op(tab, 'update', { source: { views: resized } })
          const resize = await capture(tab, outcome, 'source:resize', neutral)
          sourceChecks(outcome, resize, expected)
          check(
            outcome,
            'View resize requests a fresh actual sequence',
            resize.completion.sequence > current.completion.sequence &&
              resize.completion.generation === current.completion.generation &&
              resize.originals['view:wide']?.width === 375 &&
              resize.originals['view:wide']?.height === 250,
            {
              before: current.completion,
              after: resize.completion,
              expected: { id: 'wide', width: 375, height: 250 },
              capturedOriginal: resize.originals['view:wide']
                ? {
                    width: resize.originals['view:wide'].width,
                    height: resize.originals['view:wide'].height,
                  }
                : null,
              currentLoanViews: resize.observation.source?.views ?? null,
              capturedViewIds: Object.keys(resize.views ?? {}),
            }
          )
          await op(tab, 'update', {
            source: {
              width: 640,
              height: 360,
              pixelDensity: 1.25,
              maxDimension: 512,
            },
          })
          const producerResize = await capture(
            tab,
            outcome,
            'source:producer-resize',
            neutral
          )
          sourceChecks(outcome, producerResize, expected)
          check(
            outcome,
            'Source producer resize uses actual edge-capped non-square raster without phase advance',
            producerResize.originals.producer.width === 512 &&
              producerResize.originals.producer.height === 288 &&
              producerResize.completion.sequence > resize.completion.sequence &&
              producerResize.completion.generation ===
                resize.completion.generation &&
              same(mesh(producerResize)?.material.uniforms.uTime, 2.5),
            {
              completion: producerResize.completion,
              native: producerResize.native,
            }
          )
          preserve(
            outcome,
            'Source producer resize retains native renderer and mesh',
            resize.observation.identities,
            producerResize.observation.identities,
            [
              'renderer',
              'scene',
              'camera',
              'mesh',
              'geometry',
              'material',
              'uniforms',
            ]
          )
          const survivorId = 'capped'
          const survivorViews = resized.map((v) => ({
            ...v,
            visible: v.id === survivorId,
          }))
          const beforeUnsubscribe = await op(tab, 'fixture')
          await op(tab, 'update', { source: { views: survivorViews } })
          await until(
            tab,
            (s) =>
              s.source?.demand.visibleViews === 1 &&
              s.source.demand.pendingFrames === 0 &&
              s.source.hiddenCanvasMounted === true &&
              s.source.state.status === 'ready',
            'one remaining View keeps the existing producer live without one-shot demand'
          )
          const survivorBefore = await idle(
            tab,
            outcome,
            'Source with only its last subscribed View',
            true
          )
          // Invalidate the live native producer, not requestFrame(): a one-shot
          // lease could conceal shutdown caused by removing the other Views.
          await op(tab, 'invalidate')
          const survivorFrame = await until(
            tab,
            (s) => {
              const view = s.source?.views.find((v) => v.id === survivorId)
              const beforeView = survivorBefore.source.views.find(
                (v) => v.id === survivorId
              )
              return (
                s.source?.demand.visibleViews === 1 &&
                s.source.demand.pendingFrames === 0 &&
                s.source.hiddenCanvasMounted === true &&
                s.source.state.status === 'ready' &&
                s.source.state.generation ===
                  producerResize.completion.generation &&
                s.counters.sourcePublications >
                  survivorBefore.counters.sourcePublications &&
                s.counters.actualRendererCalls >
                  survivorBefore.counters.actualRendererCalls &&
                s.counters.actualBackendDrawCalls >
                  survivorBefore.counters.actualBackendDrawCalls &&
                view?.copiedReady === true &&
                view.sourceGeneration === s.source.state.generation &&
                view.frameSequence > beforeView.frameSequence &&
                view.frameSequence ===
                  s.source.completedFrame?.sourceSequence &&
                view.copies > beforeView.copies
              )
            },
            'last surviving View copies a fresh explicit producer frame in its same publication'
          )
          const survivor = await capture(
            tab,
            outcome,
            'source:last-surviving-view',
            neutral
          )
          sourceChecks(outcome, survivor, [survivorId])
          const afterUnsubscribe = await op(tab, 'fixture')
          check(
            outcome,
            'removing earlier Views never retires or replaces the producer needed by its last subscriber',
            equal(
              beforeUnsubscribe.bindingHistory,
              afterUnsubscribe.bindingHistory
            ) &&
              survivorFrame.source.producerMounted === true &&
              survivor.completion.generation ===
                producerResize.completion.generation &&
              survivor.completion.sequence >
                producerResize.completion.sequence &&
              same(mesh(survivor)?.material.uniforms.uTime, 2.5),
            {
              beforeUnsubscribe: beforeUnsubscribe.bindingHistory,
              afterUnsubscribe: afterUnsubscribe.bindingHistory,
              beforeExplicitFrame: survivorBefore,
              afterExplicitFrame: survivorFrame,
              capturedPublication: survivor.completion,
            }
          )
          preserve(
            outcome,
            'last View retains the same live native producer owners',
            producerResize.observation.identities,
            survivor.observation.identities,
            [
              'renderer',
              'scene',
              'camera',
              'mesh',
              'geometry',
              'material',
              'uniforms',
            ]
          )
          await op(tab, 'update', {
            source: { views: resized.map((v) => ({ ...v, visible: false })) },
          })
          await until(
            tab,
            (s) =>
              s.source?.demand.visibleViews === 0 &&
              s.source.demand.pendingFrames === 0 &&
              s.source.hiddenCanvasMounted === false,
            'last View hidden with zero pending demand retires hidden producer Canvas'
          )
          await nativeSample(
            tab,
            outcome,
            'Source zero demand retires each original native lifetime',
            { retired: true }
          )
          const dormantKeys = [
            'actualRendererCalls',
            'actualBackendDrawCalls',
            'completedFinalFrames',
            'sourcePublications',
            'viewCopies',
          ]
          const dormantSignature = (s) => ({
            demand: s.source?.demand,
            hiddenCanvasMounted: s.source?.hiddenCanvasMounted,
            counters: Object.fromEntries(
              dormantKeys.map((key) => [key, s.counters[key]])
            ),
          })
          let dormantBefore = await snapshot(tab)
          const dormantDeadline = Date.now() + timeoutMs
          let dormantSettled = false
          do {
            await bounded(
              () => tab.waitForTimeout(50),
              'last-subscriber physical work settling interval',
              { record: pageOwners.get(tab) }
            )
            const next = await snapshot(tab)
            if (
              equal(dormantSignature(dormantBefore), dormantSignature(next))
            ) {
              dormantBefore = next
              dormantSettled = true
              break
            }
            dormantBefore = next
          } while (Date.now() < dormantDeadline)
          await bounded(
            () => tab.waitForTimeout(idleMs),
            'last-subscriber zero-demand idle observation before intentional one-shot',
            {
              record: pageOwners.get(tab),
              limitMs: Math.max(timeoutMs, idleMs) + 1000,
            }
          )
          const dormantAfter = await snapshot(tab)
          check(
            outcome,
            'last unsubscription leaves zero pending demand and no actual renders/publications/copies throughout idle before one-shot',
            dormantSettled &&
              dormantKeys.every((key) =>
                Number.isFinite(dormantBefore.counters[key])
              ) &&
              dormantBefore.source.demand.visibleViews === 0 &&
              dormantBefore.source.demand.pendingFrames === 0 &&
              dormantBefore.source.hiddenCanvasMounted === false &&
              equal(
                dormantSignature(dormantBefore),
                dormantSignature(dormantAfter)
              ),
            {
              durationMs: idleMs,
              before: dormantSignature(dormantBefore),
              after: dormantSignature(dormantAfter),
              dependencyHousekeeping:
                dormantAfter.counters.dependencyHousekeepingRafs,
              scope:
                'actual observed native work only; not a universal RAF or GPU leak claim',
            }
          )
          const hidden = await capture(
            tab,
            outcome,
            'source:hidden-one-shot',
            neutral
          )
          sourceChecks(outcome, hidden, [])
          check(
            outcome,
            'hidden one-shot uses actual frame without advancing material phase',
            same(mesh(hidden)?.material.uniforms.uTime, 2.5),
            hidden.native
          )
          await op(tab, 'update', { source: { views: resized } })
          await ready(tab)
          current = await capture(tab, outcome, 'source:reentry', neutral)
          sourceChecks(outcome, current, expected)
          check(
            outcome,
            'reentry obtains a new actual source generation/sequence, never stale replay',
            freshSourceFrame(current.completion, producerResize.completion),
            { before: producerResize.completion, after: current.completion }
          )
          await idle(
            tab,
            outcome,
            'before request-local handle isolation',
            true
          )
          const beforeA = await op(tab, 'fixture')
          await op(tab, 'update', {
            sourceId: 'B',
            source: { producerMounted: false },
          })
          await until(
            tab,
            (s) =>
              s.source?.state.status === 'absent' &&
              s.source.producerMounted === false,
            'rebound handle B with no producer'
          )
          await clearViews(tab, outcome, 'source handle rebind')
          const rebound = await op(tab, 'fixture')
          check(
            outcome,
            'caller A remains alive and B has an independent absent state',
            rebound.sources.A.state.status !== 'disposed' &&
              rebound.sources.B.state.status === 'absent' &&
              rebound.sources.B.publications === 0,
            rebound.sources
          )
          await op(tab, 'update', {
            source: { producerMounted: true },
            gradient: {
              color1: '#00ff48',
              color2: '#1b08ff',
              color3: '#ff00b3',
            },
          })
          await ready(tab)
          const b = await capture(
            tab,
            outcome,
            'source:B-late-producer',
            neutral
          )
          sourceChecks(outcome, b, expected)
          await difference(
            tab,
            outcome,
            'source:reentry',
            b.label,
            'view:square'
          )
          const afterB = await op(tab, 'fixture')
          check(
            outcome,
            'late B producer publishes only to B, not retired A consumers',
            b.completion.sourceId === 'B' &&
              afterB.sources.A.publications ===
                beforeA.sources.A.publications &&
              afterB.sources.B.publications > 0,
            { before: beforeA.sources, after: afterB.sources }
          )
          const stableB = await idle(
            tab,
            outcome,
            'late old-A retirement while actual B remains current',
            true
          )
          check(
            outcome,
            'late A callbacks never overwrite current actual B renderer/source generation',
            stableB.rendererState.status === 'ready' &&
              stableB.rendererState.generation ===
                b.observation.rendererState.generation &&
              stableB.backend === b.observation.backend &&
              stableB.source.state.status === 'ready' &&
              stableB.source.state.generation === b.completion.generation &&
              stableB.finalFrame?.generation ===
                b.observation.finalFrame?.generation,
            {
              currentBAtCapture: b.observation,
              afterOldRetirementWindow: stableB,
            }
          )
          await op(tab, 'update', { source: { producerMounted: false } })
          await until(
            tab,
            (s) =>
              s.source?.state.status === 'absent' &&
              s.source.hiddenCanvasMounted === false,
            'actual producer detach'
          )
          await nativeSample(
            tab,
            outcome,
            'Source producer detach retires each original native lifetime',
            { retired: true }
          )
          await clearViews(tab, outcome, 'actual producer detach')
          const detached = await op(tab, 'fixture')
          check(
            outcome,
            'SDK detach never disposes caller-owned B',
            detached.sources.B.state.status === 'absent',
            detached.sources.B
          )
          await op(tab, 'update', { source: { producerMounted: true } })
          await ready(tab)
          const reset = await capture(tab, outcome, 'source:B-reset', neutral)
          sourceChecks(outcome, reset, expected)
          check(
            outcome,
            'actual producer reset revokes generation and never replays old frames',
            freshSourceFrame(reset.completion, b.completion),
            { before: b.completion, after: reset.completion }
          )
          await op(tab, 'update', { sourceId: 'A', gradient: neutral.settings })
          await ready(tab)
          const a = await capture(tab, outcome, 'source:A-rebound', neutral)
          sourceChecks(outcome, a, expected)
          await difference(
            tab,
            outcome,
            'source:reentry',
            a.label,
            'view:square',
            true
          )
          check(
            outcome,
            'caller-owned A rebind remains usable with a fresh generation',
            a.completion.sourceId === 'A' &&
              freshSourceFrame(a.completion, beforeA.sources.A.lastFrame),
            { before: beforeA.sources.A, after: a.completion }
          )
        },
        { mode: 'source', hidden: true }
      )
      await withPage(
        'source:late-first-producer-cancelled-request',
        async (tab, outcome) => {
          await until(
            tab,
            (s) =>
              s.source?.producerMounted === false &&
              s.source.state.status === 'absent',
            'Views before any producer'
          )
          await clearViews(tab, outcome, 'initial absent producer')
          const request = await bounded(
            () =>
              tab.evaluate(() => {
                const api = window.__lab,
                  lease = api.requestFrame()
                const during = api.source('A').demand
                lease.release()
                lease.release()
                return {
                  during,
                  after: api.source('A').demand,
                  state: api.source('A').state,
                }
              }),
            'actual absent-producer request cancellation',
            { record: pageOwners.get(tab) }
          )
          check(
            outcome,
            'real absent-producer request lease is independently cancellable/idempotent',
            request.during.pendingFrames === request.after.pendingFrames + 1 &&
              request.after.pendingFrames >= 0 &&
              request.state.status === 'absent',
            request
          )
          await op(tab, 'update', { source: { producerMounted: true } })
          await ready(tab)
          const entry = await capture(
            tab,
            outcome,
            'source:first-late-producer',
            neutral
          )
          sourceChecks(outcome, entry, ['square', 'wide', 'tall', 'capped'])
        },
        { mode: 'source', producer: false }
      )
      const glass = recipes.find(
        (recipe) => recipe.id === 'variant:glass:waterPlane'
      )
      await withPage(
        'source:portable-glass-at-odd-raster',
        async (tab, outcome) => {
          const width = 513
          const height = 509
          await op(tab, 'update', { source: { width, height } })
          const sourceFrame = await capture(
            tab,
            outcome,
            'source:portable-glass',
            glass
          )
          sourceChecks(outcome, sourceFrame, [
            'square',
            'wide',
            'tall',
            'capped',
          ])

          await op(tab, 'update', {
            mode: 'managed',
            viewport: { width, height, dpr: 1 },
          })
          await ready(tab)
          const canvasFrame = await capture(
            tab,
            outcome,
            'managed:portable-glass',
            glass
          )
          actual(
            outcome,
            canvasFrame.label,
            canvasFrame,
            glass.settings,
            glass.geometry
          )
          const producer = sourceFrame.originals.producer
          const canvas = canvasFrame.originals.canvas
          check(
            outcome,
            'The odd-sized Source publishes the same portable glass as its independently mounted managed Canvas',
            producer?.width === width &&
              producer.height === height &&
              canvas?.width === width &&
              canvas.height === height &&
              typeof producer.rgbaSHA256 === 'string' &&
              producer.rgbaSHA256 === canvas.rgbaSHA256,
            { producer: sourceFrame.completion, canvas: canvasFrame.completion }
          )
        },
        { mode: 'source', recipe: glass }
      )
    }
    if (selected.includes('external'))
      await withPage(
        'external:host-preservation-actual-render-survival',
        async (tab, outcome) => {
          await ready(tab)
          const initial = await capture(tab, outcome, 'external:base', neutral)
          const host = initial.observation.host
          if (strictNative) {
            const baseline = await nativeSample(
              tab,
              outcome,
              'external baseline original native preservation',
              { entry: initial }
            )
            outcome.nativeOwnership.externalBaseline = baseline
          }
          check(
            outcome,
            'real native host identities/output/camera preserved before and during Gradient',
            host &&
              equal(host.before, host.current) &&
              noObservedHostDisposal(host) &&
              host.outputColorSpace === 'srgb-linear' &&
              host.toneMapping === 0 &&
              host.controlsEnabled === true &&
              host.hostRenderCalls > 0 &&
              same(host.camera.position, [0, 0, 8]) &&
              same(host.camera.zoom, 1),
            host
          )
          let previous = initial
          for (const recipe of recipes.filter(
            (r) => r.kind === 'shader-geometry'
          )) {
            await op(tab, 'update', {
              recipeId: recipe.id,
              gradient: recipe.externalSettings,
            })
            const entry = await capture(
              tab,
              outcome,
              'external:' + recipe.id,
              recipe
            )
            actual(
              outcome,
              recipe.id,
              entry,
              recipe.externalSettings,
              recipe.geometry,
              2.5,
              false
            )
            const current = entry.observation.host
            preserve(
              outcome,
              recipe.id +
                ': actual host object identities survive external edit',
              host.current,
              current.current,
              ['renderer', 'scene', 'camera', 'environment', 'controls']
            )
            check(
              outcome,
              recipe.id +
                ': external Gradient never changes host camera/output/controls',
              equal(current.camera, host.camera) &&
                current.outputColorSpace === host.outputColorSpace &&
                current.toneMapping === host.toneMapping &&
                current.controlsEnabled === host.controlsEnabled &&
                noObservedHostDisposal(current),
              current
            )
            if (
              previous.observation.requested.gradient.shader !==
                recipe.shader ||
              previous.observation.requested.gradient.type !== recipe.type
            )
              await difference(tab, outcome, previous.label, entry.label)
            previous = entry
          }
          // Reuse the already-retained genuine no-fog recipe frames as the
          // reference. Only planar positionMix writes raw fragment color; this
          // paired check intentionally establishes no fog policy for lit assets.
          // Ownership-only foreground siblings leave all frozen recipe
          // comparisons above unchanged. Copy only completed native host output.
          const siblingRecipe = {
            ...neutral,
            capture: {
              ...neutral.capture,
              scene: {
                ...neutral.capture.scene,
                opaqueBackdrop: [
                  ...neutral.capture.scene.opaqueBackdrop,
                  ...[
                    { id: 'ownership-left', x: -1.2, color: '#ff2000' },
                    { id: 'ownership-right', x: 1.2, color: '#00a0ff' },
                  ].map(({ id, x, color }) => ({
                    id,
                    geometry: 'plane',
                    size: [0.35, 0.35, 1],
                    position: [x, 1.2, 4],
                    color,
                    material: 'MeshBasicMaterial',
                    opaque: true,
                  })),
                ],
              },
            },
          }
          const requestedFog = {
            type: 'exp2',
            color: '#05070b',
            density: 0.22,
          }
          await op(tab, 'unmountGradient')
          await op(tab, 'update', {
            mounted: false,
            recipe: siblingRecipe,
            host: { fog: requestedFog },
          })
          // update() keeps Gradient absent; the public idempotent removal also
          // records that absence for the fixture's host-only capture boundary.
          await op(tab, 'unmountGradient')
          const callerFogHost = await capture(
            tab,
            outcome,
            'external:caller-fog-before-gradient',
            null,
            { hostOnly: true }
          )
          const callerFog = callerFogHost.observation.host?.fog
          const absentFogSnapshot = await snapshot(tab)
          check(
            outcome,
            'actual caller FogExp2 identity/state is recorded on the same completed native host before Gradient mounts',
            callerFog !== null &&
              callerFog !== undefined &&
              typeof callerFog.identity === 'string' &&
              callerFog.identity.length > 0 &&
              callerFog.type === requestedFog.type &&
              same(callerFog.density, requestedFog.density) &&
              Array.isArray(callerFog.color) &&
              same(callerFog.color, palette(requestedFog.color).map(linear)) &&
              callerFog.near === null &&
              callerFog.far === null &&
              callerFogHost.fixture.request.mounted === false &&
              callerFogHost.fixture.gradientUnmounted === true &&
              callerFogHost.boundary ===
                'actual-external-host-after-gradient-unmount' &&
              root(callerFogHost).meshes.length === 0 &&
              equal(callerFogHost.observation.host.current, host.current) &&
              equal(callerFogHost.observation.host.camera, host.camera) &&
              absentFogSnapshot.host?.dispatch?.activeDispatch === null &&
              equal(absentFogSnapshot.host.fog, callerFog),
            {
              requestedFog,
              callerFog,
              requestMounted: callerFogHost.fixture.request.mounted,
              gradientUnmounted: callerFogHost.fixture.gradientUnmounted,
              boundary: callerFogHost.boundary,
              completedFrame: callerFogHost.completion,
              native: callerFogHost.native,
              absentFogSnapshot,
            }
          )
          for (const type of ['plane', 'waterPlane']) {
            const recipe = recipes.find(
              (r) => r.id === 'variant:positionMix:' + type
            )
            const referenceLabel = 'external:' + recipe.id
            const reference = outcome.captures.find(
              (entry) => entry.label === referenceLabel
            )
            await op(tab, 'update', {
              recipeId: recipe.id,
              gradient: recipe.externalSettings,
              mounted: true,
            })
            const fogged = await capture(
              tab,
              outcome,
              'external:fogged:' + recipe.id,
              recipe
            )
            actual(
              outcome,
              'caller-fog ' + recipe.id,
              fogged,
              recipe.externalSettings,
              recipe.geometry,
              2.5,
              false
            )
            check(
              outcome,
              type +
                ': paired completed raw-color output uses a real caller fog without changing its borrowed host',
              reference?.observation.host.fog === null &&
                fogged.observation.host.fog !== null &&
                fogged.observation.host.fog !== undefined &&
                typeof fogged.observation.host.fog.identity === 'string' &&
                fogged.observation.host.fog.identity.length > 0 &&
                fogged.observation.host.fog.type === requestedFog.type &&
                same(
                  fogged.observation.host.fog.density,
                  requestedFog.density
                ) &&
                Array.isArray(fogged.observation.host.fog.color) &&
                same(
                  fogged.observation.host.fog.color,
                  palette(requestedFog.color).map(linear)
                ) &&
                fogged.observation.host.fog.near === null &&
                fogged.observation.host.fog.far === null &&
                equal(fogged.observation.host.current, host.current) &&
                equal(fogged.observation.host.camera, host.camera) &&
                fogged.completion.generation ===
                  reference.completion.generation &&
                fogged.completion.sequence > reference.completion.sequence &&
                mesh(fogged)?.material.fog === false &&
                equal(fogged.observation.host.fog, callerFog),
              {
                requestedFog,
                noFog: reference,
                fogged: fogged.observation.host,
                completedFrame: fogged.completion,
                scope:
                  'positionMix plane and waterPlane raw output only; no new lit-material fog policy',
              }
            )
            await difference(
              tab,
              outcome,
              referenceLabel,
              fogged.label,
              'canvas',
              true
            )
          }
          await op(tab, 'update', {
            recipe: siblingRecipe,
            gradient: neutral.externalSettings,
            elapsedTimeHandler: 'ownership-failure',
            active: true,
          })
          const siblingBaseline = await capture(
            tab,
            outcome,
            'external:ownership-siblings-before-failure',
            neutral
          )
          const siblingPixels = async (entry) => {
            const pixels = await op(tab, 'pixels', entry.label)
            const camera = entry.observation.host.camera
            const crops = [-1.2, 1.2].map((x) => {
              const centerX = Math.round(
                (pixels.width / 2) * (1 + (camera.projectionMatrix[0] * x) / 4)
              )
              const centerY = Math.round(
                (pixels.height / 2) *
                  (1 - (camera.projectionMatrix[5] * 1.2) / 4)
              )
              const rgba = []
              for (let y = centerY - 4; y < centerY + 4; y++)
                for (let column = centerX - 4; column < centerX + 4; column++) {
                  const index = (y * pixels.width + column) * 4
                  rgba.push(...pixels.rgba.slice(index, index + 4))
                }
              return { centerX, centerY, width: 8, height: 8, rgba }
            })
            check(
              outcome,
              entry.label +
                ': completed native host has both real colored sibling interiors',
              pixels.width === entry.completion.width &&
                pixels.height === entry.completion.height &&
                crops.every(
                  (crop, side) =>
                    crop.centerX >= 4 &&
                    crop.centerX + 4 <= pixels.width &&
                    crop.centerY >= 4 &&
                    crop.centerY + 4 <= pixels.height &&
                    crop.rgba.length === 8 * 8 * 4 &&
                    crop.rgba.every((channel, index, rgba) => {
                      if (index % 4 !== 0) return true
                      return (
                        rgba[index + 3] === 255 &&
                        (side === 0
                          ? channel > rgba[index + 1] &&
                            channel > rgba[index + 2]
                          : rgba[index + 2] > channel &&
                            rgba[index + 1] > channel)
                      )
                    })
                ),
              { completion: entry.completion, crops }
            )
            return crops
          }
          const baselineSiblingPixels = await siblingPixels(siblingBaseline)
          const beforeGradientSiblingPixels = await siblingPixels(callerFogHost)
          check(
            outcome,
            'caller siblings retain their pre-Gradient completed pixels through both fogged raw-color variants',
            equal(beforeGradientSiblingPixels, baselineSiblingPixels),
            {
              beforeGradient: callerFogHost.completion,
              afterVariants: siblingBaseline.completion,
              beforeGradientSiblingPixels,
              baselineSiblingPixels,
            }
          )
          const beforeFault = await idle(
            tab,
            outcome,
            'external borrowed host before scheduled consumer failure',
            false,
            true
          )
          await op(tab, 'armElapsedTimeException')
          // The handler is already committed and initially notified. Changing
          // only animate makes a later native temporal tick throw, not a seek
          // or the initial prop-binding callback.
          await op(tab, 'update', { gradient: { animate: 'on' } })
          const faultObserved = await until(
            tab,
            (s) => s.elapsedTimeException?.caught === 1,
            'scheduled external public callback Error reaches its real consumer boundary'
          )
          check(
            outcome,
            'scheduled public integration failure is the original consumer callback Error, not a native error control',
            faultObserved.elapsedTimeException?.thrown === 1 &&
              faultObserved.elapsedTimeException.originalErrorCaught === true &&
              [
                'window-error-event',
                'vue-app-error-handler',
                'vue-error-captured',
              ].includes(faultObserved.elapsedTimeException.boundary) &&
              faultObserved.elapsedTimeUpdates.find(
                (row) => row.handler === 'ownership-failure'
              )?.count >
                beforeFault.elapsedTimeUpdates.find(
                  (row) => row.handler === 'ownership-failure'
                )?.count &&
              faultObserved.elapsedTimeUpdates.find(
                (row) => row.handler === 'ownership-failure'
              )?.rawElapsed >
                beforeFault.elapsedTimeUpdates.find(
                  (row) => row.handler === 'ownership-failure'
                )?.rawElapsed &&
              Number.isInteger(
                faultObserved.elapsedTimeException.hostDispatch
              ) &&
              faultObserved.elapsedTimeException.hostDispatch >
                beforeFault.host.dispatch.issued &&
              faultObserved.elapsedTimeException.hostDispatch <=
                faultObserved.host.dispatch.issued &&
              faultObserved.host.dispatch.renderFunction ===
                beforeFault.host.dispatch.renderFunction &&
              faultObserved.host.dispatch.activeDispatch === null &&
              faultObserved.errors.length === 0 &&
              faultObserved.rendererState.generation ===
                beforeFault.rendererState.generation,
            { beforeFault, faultObserved }
          )
          if (strictNative) {
            const failedHost = await nativeSample(
              tab,
              outcome,
              'external classified scheduled failure preserves original native host'
            )
            const baseline = outcome.nativeOwnership.externalBaseline
            check(
              outcome,
              'classified scheduled failure never calls the borrowed host original disposer or replaces its native lifetime',
              failedHost.rows.length === 1 &&
                baseline.rows.length === 1 &&
                failedHost.rows[0].actualNativeRendererID ===
                  baseline.rows[0].actualNativeRendererID &&
                failedHost.rows[0].actualDOMCanvasID ===
                  baseline.rows[0].actualDOMCanvasID &&
                failedHost.rows[0].originalDisposeCalls === 0 &&
                failedHost.rows[0].disposeSettlements === 0,
              { baseline, failedHost }
            )
          }
          for (const [label, current] of [
            ['before failure', beforeFault.host],
            ['at classified failure', faultObserved.host],
          ]) {
            preserve(
              outcome,
              label + ': borrowed native host identities remain unchanged',
              host.current,
              current.current,
              ['renderer', 'scene', 'camera', 'environment', 'controls']
            )
            check(
              outcome,
              label +
                ': borrowed camera/environment/fog/output/controls survive',
              equal(current.camera, host.camera) &&
                equal(current.fog, callerFog) &&
                current.environmentIntensity === host.environmentIntensity &&
                current.outputColorSpace === host.outputColorSpace &&
                current.toneMapping === host.toneMapping &&
                current.controlsEnabled === host.controlsEnabled &&
                noObservedHostDisposal(current),
              current
            )
          }
          await op(tab, 'update', {
            elapsedTimeHandler: null,
            gradient: { animate: 'off', uTime: 2.5 },
          })
          const recovered = await capture(
            tab,
            outcome,
            'external:completed-siblings-after-scheduled-failure',
            neutral
          )
          check(
            outcome,
            'failure recovery completes a fresh same-host frame with unchanged sibling pixels',
            recovered.completion.generation ===
              siblingBaseline.completion.generation &&
              recovered.completion.sequence >
                siblingBaseline.completion.sequence &&
              equal(baselineSiblingPixels, await siblingPixels(recovered)) &&
              equal(recovered.observation.host.fog, callerFog) &&
              recovered.observation.elapsedTimeException?.caught === 1 &&
              recovered.observation.rendererState.generation ===
                beforeFault.rendererState.generation &&
              equal(recovered.observation.host.camera, host.camera) &&
              equal(recovered.observation.host.current, host.current) &&
              recovered.observation.host.environmentIntensity ===
                host.environmentIntensity &&
              recovered.observation.host.outputColorSpace ===
                host.outputColorSpace &&
              recovered.observation.host.toneMapping === host.toneMapping &&
              recovered.observation.host.controlsEnabled ===
                host.controlsEnabled &&
              noObservedHostDisposal(recovered.observation.host),
            {
              beforeFault,
              faultObserved,
              recovered: recovered.observation,
              completedFrame: recovered.completion,
            }
          )
          await idle(
            tab,
            outcome,
            'external borrowed host after scheduled failure recovery',
            false,
            true
          )
          const before = await snapshot(tab)
          await op(tab, 'unmountGradient')
          const after = await until(
            tab,
            (s) =>
              s.host?.hostContinuesAfterGradientUnmount === true &&
              s.host.hostRenderCalls > before.host.hostRenderCalls,
            'actual host render after Gradient removal'
          )
          const image = await capture(
            tab,
            outcome,
            'external:after-gradient-unmount',
            null,
            { hostOnly: true }
          )
          const finalHost = image.observation.host
          if (strictNative) {
            const survived = await nativeSample(
              tab,
              outcome,
              'external successful actual sibling render after Gradient removal',
              { entry: image }
            )
            const baseline = outcome.nativeOwnership.externalBaseline
            check(
              outcome,
              'external same actual native host original disposer remains zero through successful sibling output',
              survived.rows.length === 1 &&
                baseline.rows.length === 1 &&
                survived.rows[0].actualNativeRendererID ===
                  baseline.rows[0].actualNativeRendererID &&
                survived.rows[0].actualDOMCanvasID ===
                  baseline.rows[0].actualDOMCanvasID &&
                survived.rows[0].originalDisposeCalls === 0 &&
                survived.rows[0].disposeSettlements === 0 &&
                survived.rows[0].originalRenderCalls >
                  baseline.rows[0].originalRenderCalls,
              { baseline, survived }
            )
          }
          preserve(
            outcome,
            'actual host survives Gradient teardown identities intact',
            host.current,
            finalHost.afterGradientUnmount,
            ['renderer', 'scene', 'camera', 'environment', 'controls']
          )
          check(
            outcome,
            'completed sibling output and exact external camera/environment/output/controls survive failure followed by Gradient removal',
            equal(baselineSiblingPixels, await siblingPixels(image)) &&
              equal(finalHost.camera, host.camera) &&
              equal(finalHost.fog, callerFog) &&
              finalHost.environmentIntensity === host.environmentIntensity &&
              finalHost.outputColorSpace === host.outputColorSpace &&
              finalHost.toneMapping === host.toneMapping &&
              finalHost.controlsEnabled === host.controlsEnabled &&
              image.completion.sequence > recovered.completion.sequence &&
              image.completion.generation === recovered.completion.generation,
            { baseline: host, recovered: recovered.observation.host, finalHost }
          )
          check(
            outcome,
            'actual foreign host remains healthy and renders owned pixels after Gradient removal',
            image.boundary === 'actual-external-host-after-gradient-unmount' &&
              finalHost.hostRenderCalls > before.host.hostRenderCalls &&
              noObservedHostDisposal(finalHost) &&
              before.host?.dispatch?.activeDispatch === null &&
              after.host?.dispatch?.activeDispatch === null &&
              after.disposal.borrowedRendererPreserved !== false &&
              root(image).meshes.length === 0,
            {
              before: before.host,
              after: finalHost,
              native: image.native,
              underlyingDisposalCount: finalHost.rendererDisposeCalls,
              nullRequiresIndependentParentEarlyProof:
                finalHost.rendererDisposeCalls === null,
            }
          )
          await bounded(
            () => tab.waitForTimeout(idleMs),
            'borrowed host dispatch observation after Gradient removal',
            {
              record: pageOwners.get(tab),
              limitMs: Math.max(timeoutMs, idleMs) + 1000,
            }
          )
          const lateHost = await snapshot(tab)
          hostDispatchChecks(
            outcome,
            'external after Gradient removal idle interval',
            image.observation,
            lateHost,
            { beforeCapture: true }
          )
          check(
            outcome,
            'removed Gradient leaves the same borrowed host healthy through further caller-dispatched native output',
            equal(lateHost.host.current, host.current) &&
              equal(lateHost.host.camera, host.camera) &&
              equal(lateHost.host.fog, callerFog) &&
              lateHost.host.environmentIntensity ===
                host.environmentIntensity &&
              lateHost.host.outputColorSpace === host.outputColorSpace &&
              lateHost.host.toneMapping === host.toneMapping &&
              lateHost.host.controlsEnabled === host.controlsEnabled &&
              lateHost.disposal.borrowedRendererPreserved === true &&
              noObservedHostDisposal(lateHost.host) &&
              equal(
                lateHost.elapsedTimeUpdates,
                recovered.observation.elapsedTimeUpdates
              ),
            { durationMs: idleMs, before: image.observation, after: lateHost }
          )
        },
        { mode: 'external' }
      )
    if (selected.includes('lifecycle')) {
      await withPage(
        'lifecycle:owned-current-frame-retirement',
        async (tab, outcome) => {
          await ready(tab)
          await capture(tab, outcome, 'lifecycle:owned-final', neutral)
          const before = await snapshot(tab)
          await op(tab, 'unmount')
          const after = await snapshot(tab)
          await bounded(
            () => tab.waitForTimeout(idleMs),
            'actual lifecycle retirement idle observation',
            {
              record: pageOwners.get(tab),
              limitMs: Math.max(timeoutMs, idleMs) + 1000,
            }
          )
          const late = await snapshot(tab)
          check(
            outcome,
            'owned actual ready generation retires without late work or readiness revival',
            before.readiness.status === 'final-ready' &&
              after.rendererState.status === 'disposed' &&
              after.rendererState.generation >
                before.rendererState.generation &&
              after.disposal.ownedRendererDisposed === true &&
              (after.counters.rendererDisposeCalls === null ||
                after.counters.rendererDisposeCalls === 1) &&
              after.disposal.lateFrames === 0 &&
              after.disposal.lateReadyTransitions === 0 &&
              equal(after, late),
            {
              before,
              after,
              late,
              exactUnderlyingDisposalCount: after.counters.rendererDisposeCalls,
              nullRequiresIndependentParentEarlyProof:
                after.counters.rendererDisposeCalls === null,
            }
          )
        }
      )
      await withPage(
        'lifecycle:source-caller-ownership-retirement',
        async (tab, outcome) => {
          await ready(tab)
          await capture(tab, outcome, 'lifecycle:source-final', neutral)
          const live = await op(tab, 'fixture')
          check(
            outcome,
            'Source handle is actual caller-owned live before fixture final cleanup',
            live.sources.A.state.status === 'ready',
            live.sources.A
          )
          await op(tab, 'unmountGradient')
          const afterGradient = await op(tab, 'fixture')
          check(
            outcome,
            'native Gradient-only unmount does not dispose caller source',
            afterGradient.sources.A.state.status !== 'disposed',
            afterGradient.sources.A
          )
        },
        { mode: 'source' }
      )
    }
    if (selected.includes('elapsed'))
      for (const mode of ['managed', 'external', 'source']) {
        await withPage(
          'elapsed:' + mode + ':public-raw-clock-native-final',
          async (tab, outcome) => {
            await ready(tab)
            const record = (observation, id) =>
              observation.elapsedTimeUpdates?.find((row) => row.handler === id)
            const sample = async (label, id, rawElapsed, materialTime) => {
              const entry = await capture(
                tab,
                outcome,
                'elapsed:' + label,
                neutral
              )
              const observation = await snapshot(tab)
              const callback = record(observation, id)
              const native = root(entry)
              const binding = entry.native.bindingHistory.find(
                (row) =>
                  row.role === mode &&
                  row.renderer === native?.renderer.identity &&
                  row.canvas === native?.renderer.canvas &&
                  !row.unbound
              )
              const frame = entry.observation.finalFrame
              check(
                outcome,
                label +
                  ': public raw clock state agrees with independently completed native output',
                callback?.count > 0 &&
                  callback.lateCount === 0 &&
                  callback.rawElapsed === rawElapsed &&
                  same(mesh(entry)?.material.uniforms.uTime, materialTime) &&
                  same(observation.resolvedTime, materialTime) &&
                  binding?.role === mode &&
                  binding.renderer === native?.renderer.identity &&
                  binding.canvas === native.renderer.canvas &&
                  frame.generation === entry.observation.readiness.generation &&
                  frame.sequence === entry.observation.readiness.sequence &&
                  Number.isInteger(frame.sequence) &&
                  frame.sequence > 0 &&
                  frame.completed === true &&
                  native.renderer.initialized === true &&
                  native.renderer.backend === observation.backend &&
                  (mode === 'external'
                    ? entry.observation.host?.completedFrame?.completed ===
                        true &&
                      entry.observation.host.completedFrame.generation ===
                        entry.completion.generation &&
                      entry.observation.host.completedFrame.sequence ===
                        entry.completion.sequence &&
                      Number.isInteger(
                        observation.host?.dispatch?.backendDrawCalls
                      ) &&
                      observation.host.dispatch.backendDrawCalls > 0 &&
                      observation.host.dispatch.activeDispatch === null
                    : observation.counters.actualRendererCalls > 0) &&
                  observation.counters.actualBackendDrawCalls > 0,
                { callback, binding, frame, native: entry.native, observation }
              )
              return { entry, observation, callback }
            }
            const paused = (label) =>
              idle(tab, outcome, label, mode === 'source', mode === 'external')
            // Keep caller-owned geometry in the host from the first sample.
            // A background clear alone does not submit a backend draw.
            const backdrop =
              mode === 'external'
                ? {
                    id: 'elapsed-host-sibling',
                    geometry: 'plane',
                    size: [0.35, 0.35, 1],
                    position: [-1.2, 1.2, 4],
                    color: '#ff2000',
                    material: 'MeshBasicMaterial',
                    opaque: true,
                  }
                : null
            await op(tab, 'update', {
              // Source/external have no Canvas active option: animate='off'
              // genuinely pauses their existing native temporal owner.
              active: true,
              elapsedTimeHandler: 'first',
              ...(backdrop
                ? {
                    recipe: {
                      ...neutral,
                      capture: {
                        ...neutral.capture,
                        scene: {
                          ...neutral.capture.scene,
                          opaqueBackdrop: [backdrop],
                        },
                      },
                    },
                  }
                : {}),
              gradient: {
                animate: 'off',
                uTime: 1.25,
                loop: 'off',
                range: 'enabled',
                rangeStart: 1,
                rangeEnd: 3,
                uSpeed: 0.63,
              },
            })
            const initial = await sample(
              'raw-1.25-material-2.25',
              'first',
              1.25,
              2.25
            )
            check(
              outcome,
              'initial committed clock state is raw before range projection and uSpeed',
              initial.callback?.count === 1 &&
                !same(
                  initial.callback.rawElapsed,
                  mesh(initial.entry)?.material.uniforms.uTime
                ) &&
                same(mesh(initial.entry)?.material.uniforms.uSpeed, 0.63),
              initial
            )
            await paused('raw callback held paused')
            await op(tab, 'update', {
              viewport: { width: 640, height: 360, dpr: 1 },
              ...(mode === 'source'
                ? { source: { width: 640, height: 360 } }
                : {}),
            })
            const resized = await sample('paused-resize', 'first', 1.25, 2.25)
            check(
              outcome,
              'real paused resize completes without advancing raw elapsed or emitting unchanged ticks',
              resized.callback?.count === initial.callback?.count &&
                resized.entry.completion.width === 640 &&
                resized.entry.completion.height === 360 &&
                resized.entry.observation.finalFrame.sequence >
                  initial.entry.observation.finalFrame.sequence,
              { initial: initial.callback, resized }
            )
            await paused('raw callback after resize')
            await op(tab, 'update', { gradient: { uTime: -0.5 } })
            const sought = await sample(
              'explicit-negative-seek',
              'first',
              -0.5,
              2.5
            )
            check(
              outcome,
              'changed explicit seek publishes the new raw clock state exactly once',
              sought.callback?.count === resized.callback?.count + 1 &&
                sought.callback.revision === sought.observation.revision,
              sought
            )
            for (const [label, gradient, projected] of [
              ['loop-priority', { loop: 'on', loopDuration: 5 }, 4.5],
              [
                'range-switch',
                { loop: 'off', rangeStart: 10, rangeEnd: 20 },
                19.5,
              ],
              ['projection-off', { range: 'disabled' }, -0.5],
            ]) {
              await op(tab, 'update', { gradient })
              const switched = await sample(label, 'first', -0.5, projected)
              check(
                outcome,
                label +
                  ': projection changes preserve raw authority without unchanged callback events',
                switched.callback?.count === sought.callback?.count,
                switched
              )
            }
            await paused('settled before callback-only replacement')
            const callbackBinding = await op(
              tab,
              'setElapsedHandler',
              'replacement'
            )
            const workKeys = [
              ...(mode === 'external' ? [] : ['actualRendererCalls']),
              'actualBackendDrawCalls',
              'completedFinalFrames',
              'selectedDirect',
              'selectedGrain',
              ...(mode === 'source'
                ? ['sourcePublications', 'viewCopies']
                : []),
            ]
            const unchangedWork = (before, after) =>
              workKeys.every(
                (key) =>
                  Number.isFinite(before.counters[key]) &&
                  before.counters[key] === after.counters[key]
              ) &&
              (mode !== 'external' ||
                (before.host?.dispatch?.activeDispatch === null &&
                  after.host?.dispatch?.activeDispatch === null &&
                  Number.isInteger(before.host.dispatch.backendDrawCalls) &&
                  before.host.dispatch.backendDrawCalls ===
                    after.host.dispatch.backendDrawCalls &&
                  Number.isInteger(
                    before.host.dispatch.outsideDispatchBackendDrawCalls
                  ) &&
                  before.host.dispatch.outsideDispatchBackendDrawCalls ===
                    after.host.dispatch.outsideDispatchBackendDrawCalls))
            check(
              outcome,
              'callback-only committed binding emits initial raw state without actual native work or request/settings/owner changes',
              callbackBinding.boundary ===
                'actual-committed-public-handler-notification-without-explicit-draw' &&
                unchangedWork(callbackBinding.before, callbackBinding.after) &&
                callbackBinding.before.revision ===
                  callbackBinding.after.revision &&
                equal(
                  callbackBinding.requestBefore,
                  callbackBinding.requestAfter
                ) &&
                equal(
                  callbackBinding.before.identities,
                  callbackBinding.after.identities
                ) &&
                equal(
                  callbackBinding.nativeBefore.roots,
                  callbackBinding.nativeAfter.roots
                ) &&
                equal(
                  callbackBinding.demandBefore,
                  callbackBinding.demandAfter
                ) &&
                record(callbackBinding.after, 'replacement')?.count === 1 &&
                record(callbackBinding.after, 'replacement').rawElapsed ===
                  -0.5 &&
                record(callbackBinding.after, 'first')?.count ===
                  sought.callback?.count,
              {
                ...callbackBinding,
                physicalBoundary:
                  mode === 'external'
                    ? 'committed handler notification only; foreign always-host subsequent draws remain independent'
                    : 'quiescent native consumer; no invalidation/capture/frame request in binding operation',
                sourceBoundary:
                  mode === 'source'
                    ? 'same existing caller Source demand and visible Views; no new lease or explicit request'
                    : null,
              }
            )
            const afterBindingPause = await paused(
              'callback-only binding has no queued Gradient work'
            )
            if (mode !== 'external')
              check(
                outcome,
                'callback-only binding queues no later native draws/publications/copies while paused',
                unchangedWork(callbackBinding.before, afterBindingPause),
                { before: callbackBinding.before, after: afterBindingPause }
              )
            const replaced = await sample(
              'replacement-initial',
              'replacement',
              -0.5,
              -0.5
            )
            check(
              outcome,
              'replacement receives initial committed clock state and releases the old handler without recreating native owners',
              replaced.callback?.count === 1 &&
                record(replaced.observation, 'first')?.count ===
                  sought.callback?.count &&
                replaced.callback.revision === replaced.observation.revision &&
                replaced.observation.identities.mesh ===
                  sought.observation.identities.mesh &&
                replaced.observation.identities.renderer ===
                  sought.observation.identities.renderer,
              replaced
            )
            // Actual advancement makes a props-uTime echo insufficient. A
            // separate native capture proves output; the clock event does not.
            await op(tab, 'update', { gradient: { animate: 'on' } })
            await until(
              tab,
              (observation) =>
                record(observation, 'replacement')?.rawElapsed > -0.45 &&
                observation.readiness.status === 'final-ready',
              'public actual clock advances beyond unchanged uTime'
            )
            const runningCapture = await capture(
              tab,
              outcome,
              'elapsed:running-clock',
              neutral
            )
            const running = runningCapture.observation
            check(
              outcome,
              'running public callback is actual advancing raw time, not an authored uTime echo',
              record(running, 'replacement')?.rawElapsed > -0.45 &&
                record(running, 'replacement').rawElapsed !==
                  running.requested.gradient.uTime &&
                same(
                  record(running, 'replacement').rawElapsed,
                  mesh(runningCapture)?.material.uniforms.uTime
                ),
              running
            )
            await op(tab, 'update', { gradient: { animate: 'off' } })
            const held = await paused('advanced clock held paused')
            const heldRaw = record(held, 'replacement')?.rawElapsed
            await op(tab, 'update', {
              gradient: { range: 'enabled', rangeStart: 1, rangeEnd: 3 },
            })
            const heldProjected = 1 + (((heldRaw % 2) + 2) % 2)
            const projected = await sample(
              'advanced-raw-projection',
              'replacement',
              heldRaw,
              heldProjected
            )
            check(
              outcome,
              'range switch preserves the advanced actual clock rather than resetting from unchanged props',
              Number.isFinite(heldRaw) &&
                heldRaw > -0.45 &&
                projected.callback?.count ===
                  record(held, 'replacement')?.count &&
                record(projected.observation, 'first')?.count ===
                  sought.callback?.count,
              { held, projected }
            )
            // Establish a deterministic old clock so an incoming listener can
            // never pass by observing a coincidentally identical running value.
            await op(tab, 'update', { gradient: { uTime: -2 } })
            const beforeMixed = await sample(
              'mixed-props-baseline',
              'replacement',
              -2,
              1
            )
            const probeOnce = report.framework === 'vue' && mode !== 'source'
            await op(tab, 'update', {
              elapsedTimeHandler: 'mixed-commit',
              ...(probeOnce ? { elapsedTimeOnceHandler: 'mixed-once' } : {}),
              gradient: { color1: '#12c4ab', uTime: 0.625 },
            })
            const mixed = await sample(
              'mixed-color-seek-listener-commit',
              'mixed-commit',
              0.625,
              1.625
            )
            actual(
              outcome,
              'mixed public color/seek/listener commit',
              mixed.entry,
              mixed.entry.fixture.request.gradient,
              neutral.geometry,
              1.625,
              mode !== 'external'
            )
            check(
              outcome,
              'mixed color-first public props notify only the incoming handler once with the final committed seek',
              mixed.callback?.count === 1 &&
                mixed.callback.rawElapsed === 0.625 &&
                mixed.callback.revision === mixed.observation.revision &&
                record(mixed.observation, 'replacement')?.count ===
                  beforeMixed.callback?.count &&
                record(mixed.observation, 'first')?.count ===
                  sought.callback?.count &&
                (!probeOnce ||
                  (record(mixed.observation, 'mixed-once')?.count === 1 &&
                    record(mixed.observation, 'mixed-once').rawElapsed ===
                      0.625)),
              {
                beforeMixed,
                mixed,
                onceBoundary: probeOnce
                  ? 'actual Vue Gradient onElapsedTimeUpdateOnce VNode prop'
                  : 'not claimed outside the direct Vue Gradient public VNode boundary',
              }
            )
            await op(tab, 'update', {
              elapsedTimeHandler: null,
              ...(probeOnce ? { elapsedTimeOnceHandler: null } : {}),
              gradient: { uTime: 0.75 },
            })
            await capture(tab, outcome, 'elapsed:callback-removed', neutral)
            const removed = await paused('removed callback stays released')
            check(
              outcome,
              'optional callback removal neither revives old handlers nor blocks actual projected seek',
              equal(
                removed.elapsedTimeUpdates,
                mixed.observation.elapsedTimeUpdates
              ) && same(removed.resolvedTime, 1.75),
              removed
            )
            await op(tab, 'update', { elapsedTimeHandler: 'retirement' })
            const beforeRetire = await sample(
              'retirement-initial',
              'retirement',
              0.75,
              1.75
            )
            await op(tab, 'unmountGradient')
            await op(tab, 'invalidate')
            if (backdrop) {
              const hostOnly = await capture(
                tab,
                outcome,
                'elapsed:host-after-removal',
                null,
                { hostOnly: true }
              )
              const before = root(beforeRetire.entry, 'external')
              const after = root(hostOnly, 'external')
              const siblingPixel = async (entry, camera) => {
                const { width, height, rgba } = await op(
                  tab,
                  'pixels',
                  entry.label
                )
                const [x, y, z] = backdrop.position
                const depth = camera.position[2] - z
                const column = Math.round(
                  (width / 2) * (1 + (camera.projectionMatrix[0] * x) / depth)
                )
                const row = Math.round(
                  (height / 2) * (1 - (camera.projectionMatrix[5] * y) / depth)
                )
                if (column < 0 || column >= width || row < 0 || row >= height)
                  return []
                const index = (row * width + column) * 4
                return rgba.slice(index, index + 4)
              }
              const beforePixel = await siblingPixel(
                beforeRetire.entry,
                before.camera
              )
              const afterPixel = await siblingPixel(hostOnly, after.camera)
              check(
                outcome,
                'same native caller completes a fresh draw of its opaque sibling after Gradient retirement',
                hostOnly.boundary ===
                  'actual-external-host-after-gradient-unmount' &&
                  after.meshes.length === 0 &&
                  after.renderer.identity === before.renderer.identity &&
                  after.renderer.canvas === before.renderer.canvas &&
                  after.scene === before.scene &&
                  after.camera.identity === before.camera.identity &&
                  hostOnly.completion.generation ===
                    beforeRetire.entry.completion.generation &&
                  hostOnly.completion.sequence >
                    beforeRetire.entry.completion.sequence &&
                  afterPixel[0] > afterPixel[1] &&
                  afterPixel[0] > afterPixel[2] &&
                  afterPixel[3] === 255 &&
                  equal(beforePixel, afterPixel),
                {
                  before: beforeRetire.entry.completion,
                  after: hostOnly.completion,
                  beforePixel,
                  afterPixel,
                }
              )
            }
            const afterRemoval = await snapshot(tab)
            check(
              outcome,
              'Gradient retirement releases all public callback handlers while external host may still draw',
              equal(
                afterRemoval.elapsedTimeUpdates,
                beforeRetire.observation.elapsedTimeUpdates
              ),
              { beforeRetire: beforeRetire.observation, afterRemoval }
            )
            await op(tab, 'update', { mounted: true })
            const remounted = await sample(
              'successor-generation',
              'retirement',
              0.75,
              1.75
            )
            check(
              outcome,
              'successor native Gradient gets one initial callback without retired listener duplication',
              remounted.callback?.count === beforeRetire.callback?.count + 1 &&
                remounted.observation.identities.material !==
                  beforeRetire.observation.identities.material &&
                (mode === 'external'
                  ? remounted.entry.native.roots[0].renderer.canvas ===
                    beforeRetire.entry.native.roots[0].renderer.canvas
                  : remounted.entry.native.roots[0].renderer.canvas !==
                    beforeRetire.entry.native.roots[0].renderer.canvas),
              { beforeRetire, remounted }
            )
            await op(tab, 'armElapsedTimeException')
            await op(tab, 'update', { gradient: { uTime: 1 } })
            const faultObserved = await until(
              tab,
              (observation) => observation.elapsedTimeException?.caught === 1,
              'exact original elapsed consumer Error reaches a public browser/framework boundary'
            )
            const afterFault = await sample(
              'native-frame-after-consumer-exception',
              'retirement',
              1,
              2
            )
            check(
              outcome,
              'original callback Error is not wrapped as an SDK renderer failure or retirement; native rendering continues',
              faultObserved.elapsedTimeException?.thrown === 1 &&
                faultObserved.elapsedTimeException.originalErrorCaught ===
                  true &&
                [
                  'window-error-event',
                  'vue-app-error-handler',
                  'vue-error-captured',
                ].includes(faultObserved.elapsedTimeException.boundary) &&
                (mode !== 'external' ||
                  faultObserved.host?.dispatch?.activeDispatch === null) &&
                afterFault.observation.elapsedTimeException?.caught === 1 &&
                afterFault.callback?.count === remounted.callback?.count + 1 &&
                afterFault.observation.errors.length === 0 &&
                afterFault.observation.rendererState.generation ===
                  remounted.observation.rendererState.generation &&
                afterFault.observation.identities.renderer ===
                  remounted.observation.identities.renderer &&
                afterFault.observation.identities.mesh ===
                  remounted.observation.identities.mesh &&
                afterFault.entry.observation.finalFrame.sequence >
                  remounted.entry.observation.finalFrame.sequence &&
                afterFault.observation.counters.rendererDisposeCalls ===
                  remounted.observation.counters.rendererDisposeCalls &&
                afterFault.observation.counters.geometryDisposeCalls ===
                  remounted.observation.counters.geometryDisposeCalls &&
                afterFault.observation.counters.materialDisposeCalls ===
                  remounted.observation.counters.materialDisposeCalls,
              { faultObserved, afterFault, beforeFault: remounted.observation }
            )
            await op(tab, 'unmount')
            const retired = await snapshot(tab)
            await bounded(
              () => tab.waitForTimeout(idleMs),
              'public callback retirement idle observation',
              {
                record: pageOwners.get(tab),
                limitMs: Math.max(timeoutMs, idleMs) + 1000,
              }
            )
            const late = await snapshot(tab)
            check(
              outcome,
              'awaited native unmount has no stale callbacks or raw tick stream',
              equal(
                retired.elapsedTimeUpdates,
                afterFault.observation.elapsedTimeUpdates
              ) &&
                equal(retired.elapsedTimeUpdates, late.elapsedTimeUpdates) &&
                late.elapsedTimeUpdates.every((row) => row.lateCount === 0),
              { retired, late }
            )
          },
          { mode }
        )
      }
  } catch (error) {
    const outcome = { name: 'qualification', checks: [], status: 'failed' }
    caught(outcome, 'unexpected qualification failure', error)
    report.outcomes.push(outcome)
    await checkpoint('case-error', outcome, error)
  } finally {
    // Never touch caller/context ownership. A pending acquisition keeps its
    // late-close continuation, and is explicitly unverified in the full report.
    runFinished = true
    for (const tab of [...owned]) {
      const record = pageOwners.get(tab),
        previousErrors = record.cleanupErrors.length
      await closeOwned(tab, record)
      for (const { phase, error } of record.cleanupErrors.slice(
        previousErrors
      )) {
        const row = {
          case: record.outcome.name,
          phase,
          error: errorFact(error),
        }
        report.errors.push(row)
        report.failures.push(row)
      }
      if (owned.has(tab))
        report.failures.push({
          case: record.outcome.name,
          phase: 'owned-page-close-fence',
          error: {
            message: 'Owned page remains open or closure is unverified',
          },
        })
    }
  }
  report.callerPreserved = !page.isClosed() && page.url() === callerURL
  if (!report.callerPreserved)
    report.failures.push({
      case: 'caller',
      error: { message: 'Caller page was modified or closed' },
    })
  report.counts = Object.fromEntries(
    ['passed', 'failed', 'capability-unavailable'].map((status) => [
      status,
      report.outcomes.filter((o) => o.status === status).length,
    ])
  )
  report.originalEvidence = {
    images: report.originals.length,
    encodedBytes: originalBytes,
    maxEncodedBytes: maxOriginalBytes,
    maxImages: maxOriginalCount,
    originalsNeverEvicted: true,
  }
  report.managedCoverage.passedManagedIds = report.outcomes
    .filter(
      (outcome) =>
        outcome.name.startsWith('managed:') && outcome.status === 'passed'
    )
    .map((outcome) => outcome.name.slice('managed:'.length))
  report.managedCoverage.remainingManagedIds =
    report.managedCoverage.fullManagedIds.filter(
      (id) => !report.managedCoverage.passedManagedIds.includes(id)
    )
  report.caseCoverage.passedCaseIds = report.outcomes
    .filter((outcome) => outcome.status === 'passed')
    .map((outcome) => outcome.name)
  report.caseCoverage.remainingCaseIds = caseIds.filter(
    (name) => !report.caseCoverage.passedCaseIds.includes(name)
  )
  report.caseCoverage.unstartedCaseIds = caseIds.filter(
    (name) => !report.caseCoverage.startedCaseIds.includes(name)
  )
  report.ownership = {
    status:
      owned.size ||
      [...acquisitions].some(
        (entry) =>
          entry.state === 'pending' ||
          entry.record.unverified ||
          entry.record.pending.size
      )
        ? 'unverified'
        : 'settled',
    openOwnedPages: owned.size,
    pendingAcquisitions: [...acquisitions]
      .filter((entry) => entry.state === 'pending')
      .map((entry) => entry.caseName),
    acquisitions: [...acquisitions].map((entry) => ({
      caseName: entry.caseName,
      state: entry.state,
      pageClosed: entry.page?.isClosed() ?? null,
      unresolvedActions: [...entry.record.pending.values()].map(
        ({ label, state }) => ({ label, state })
      ),
      error: entry.error ?? null,
    })),
  }
  if (report.ownership.status === 'unverified')
    report.failures.push({
      case: 'ownership',
      error: {
        message:
          'Owned cleanup remains explicitly unverified; no closed/retired claim',
      },
    })
  if (stopReason) report.interruption = errorFact(stopReason)
  if (options.signal?.aborted) report.aborted = true
  report.status = report.failures.length
    ? 'failed'
    : report.aborted ||
        stopReason ||
        report.caseCoverage.remainingCaseIds.length ||
        report.counts['capability-unavailable'] ||
        selected.length !== allCases.length ||
        managedRecipes.length !== 22
      ? 'partial'
      : 'passed'
  await checkpoint('run-finished')
  if (report.failures.length) report.status = 'failed'
  if (report.status === 'failed')
    throw failure(
      'Native lab qualification found actual failures; complete failed outcomes/originals retained; inspect ownership for verified closure versus explicitly unverified cleanup'
    )
  return report
}

// Parent-run packed-consumer qualification; importing this module has no effects.
// Keep every helper inside the export for Function.toString transport.
export async function qualifyNativeRetirement(page, options = {}) {
  const report = {
    status: 'failed',
    framework: null,
    actualBackend: null,
    hardwareClaim: false,
    cases: [],
    failures: [],
    provenance: {
      schemaVersion: 1,
      fixture: 'native-retirement-fixtures',
      preparationOwner: 'parent canonical packed-consumer preparation',
      preference: 'auto',
      boundary:
        'actual native originals, public lifecycle and committed callbacks',
      injectedFailure:
        'cleanup-reject rejects only after original native base disposal settles',
      limitations: [
        'One parent-selected browser/backend cell; inspected backend is not a hardware claim.',
        'Source absence, DOM removal and elapsed time do not establish GPU retirement.',
      ],
    },
  }
  function invalid(message) {
    report.failures.push({ case: 'options', check: message })
    return report
  }
  if (!options || typeof options !== 'object' || Array.isArray(options))
    return invalid('options must be an object')
  const {
    framework,
    actualBackend,
    baseURL,
    preference = 'auto',
    timeoutMs = 30000,
  } = options
  report.framework = framework ?? null
  report.actualBackend = actualBackend ?? null
  if (!['svelte', 'react', 'vue'].includes(framework))
    return invalid('framework must be svelte, react or vue')
  if (!['webgpu', 'webgl2'].includes(actualBackend))
    return invalid(
      'actualBackend must be the expected inspected webgpu or webgl2 backend'
    )
  if (!['auto', 'webgl2'].includes(preference))
    return invalid('preference must be auto or webgl2')
  report.provenance.preference = preference
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000)
    return invalid('timeoutMs must be an integer in 1000..120000')
  let base, context, callerURL
  try {
    if (typeof baseURL !== 'string' || !baseURL || baseURL.length > 2048)
      throw Error('baseURL must be a bounded HTTP(S) consumer URL')
    base = new URL(baseURL)
    if (
      !['http:', 'https:'].includes(base.protocol) ||
      base.username ||
      base.password
    )
      throw Error('baseURL must be an HTTP(S) consumer URL without credentials')
    base.search = ''
    base.hash = ''
    if (!base.pathname.endsWith('/')) base.pathname += '/'
    context = page.context()
    callerURL = page.url()
    if (page.isClosed()) throw Error('caller page must be open')
  } catch (error) {
    return invalid(String(error?.message ?? error))
  }

  const sourceAPI = '__ownedSourceRetirementProbe'
  const svelteCanvasAPI = '__ownedCanvasCancellation'
  const manifest = [
    'init-cancel',
    'overlap',
    'overlap-active',
    'cleanup-reject',
  ].map((mode) => ({
    name: 'source-' + mode,
    entry: 'retirement.html',
    query: { mode },
    api: sourceAPI,
    type: 'source',
    mode,
  }))
  if (framework === 'svelte')
    manifest.push(
      {
        name: 'svelte-canceled-waiting',
        entry: 'retirement-canvas.html',
        query: { mode: 'init-cancel' },
        api: svelteCanvasAPI,
        type: 'svelte',
      },
      {
        name: 'svelte-lazy-retirement-error-not-replayed',
        entry: 'retirement-canvas.html',
        query: { mode: 'cleanup-reject' },
        api: svelteCanvasAPI,
        type: 'svelte-lazy',
      },
      {
        name: 'svelte-lazy-generation-reentry',
        entry: 'retirement-canvas.html',
        query: { mode: 'lazy-success' },
        api: svelteCanvasAPI,
        type: 'svelte-lazy',
      }
    )
  if (framework === 'react')
    manifest.push({
      name: 'react-suspended-commit',
      entry: 'retirement-react-commit.html',
      query: { mode: 'init-cancel' },
      api: '__ownedCanvasSpeculation',
      type: 'react',
    })
  if (framework === 'vue')
    for (const kind of ['source', 'canvas'])
      manifest.push({
        name: 'vue-' + kind + '-listeners',
        entry: 'retirement-vue-listeners.html',
        query: { mode: 'cleanup-reject', kind },
        api: '__ownedVueListeners',
        type: 'vue',
        kind,
      })
  let selected = manifest
  if (options.cases !== undefined) {
    if (!Array.isArray(options.cases) || options.cases.length === 0)
      return invalid('cases must be a non-empty array of applicable case names')
    const names = new Set(options.cases)
    selected = manifest.filter((entry) => names.has(entry.name))
    if (names.size !== options.cases.length || selected.length !== names.size)
      return invalid('cases must contain unique applicable case names')
  }
  report.provenance.baseURL = base.href
  report.provenance.timeoutMs = timeoutMs
  report.provenance.applicableCases = manifest.map((entry) => entry.name)
  report.provenance.selectedCases = selected.map((entry) => entry.name)
  report.provenance.entries = [...new Set(manifest.map((entry) => entry.entry))]
  const owned = new Set()
  const inspectedBackends = new Set()

  function errorRecord(error, seen = new Set()) {
    if (!error || typeof error !== 'object')
      return { name: typeof error, message: String(error) }
    if (seen.has(error))
      return { name: 'RepeatedError', message: 'Repeated error identity' }
    if (seen.size >= 32)
      return {
        name: 'ErrorChainLimit',
        message: 'Error chain exceeds receipt bound',
      }
    seen.add(error)
    const result = {
      name: String(error.name ?? 'Error'),
      message: String(error.message ?? error),
      stack: typeof error.stack === 'string' ? error.stack : null,
    }
    if (error.cause !== undefined) result.cause = errorRecord(error.cause, seen)
    if (Array.isArray(error.errors))
      result.errors = error.errors.map((value) => errorRecord(value, seen))
    return result
  }
  function check(row, name, ok, evidence) {
    const result = { name, status: ok ? 'passed' : 'failed', ok: Boolean(ok) }
    if (evidence !== undefined) result.evidence = evidence
    row.checks.push(result)
    if (!ok) report.failures.push({ case: row.name, ...result })
    return Boolean(ok)
  }
  function failure(row, stage, error) {
    const result = { stage, error: errorRecord(error) }
    row.errors.push(result)
    report.failures.push({ case: row.name, ...result })
  }
  // Deadlines bound transport only; a timer never counts as native completion.
  async function bounded(promise, label) {
    let timer
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(Error('Timed out: ' + label)),
            timeoutMs
          )
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  async function until(tab, predicate, arg = null) {
    const handle = await tab.waitForFunction(predicate, arg, {
      timeout: timeoutMs,
      polling: 25,
    })
    await handle.dispose()
  }
  const invoke = (tab, api, method, ...args) =>
    bounded(
      tab.evaluate(
        ({ api, method, args }) => {
          const target = window[api]
          if (!target || typeof target[method] !== 'function')
            throw Error(
              'Missing retirement fixture operation ' + api + '.' + method
            )
          return target[method](...args)
        },
        { api, method, args }
      ),
      api + '.' + method
    )
  async function take(tab, row, name) {
    const snapshot = await invoke(tab, row.api, 'snapshot')
    row.snapshots[name] = snapshot
    return snapshot
  }
  const native = (snapshot, id) =>
    snapshot.native.find((value) => value.id === id)
  const disposed = (snapshot) =>
    snapshot.events.filter((value) => value.status === 'disposed')
  const roots = (snapshot) =>
    snapshot.errors.filter((value) => value.origin === 'source')
  const noFinalAck = (snapshot) =>
    disposed(snapshot).length === 0 && roots(snapshot).length === 0
  const initHeld = (value) =>
    value.initCalls === 1 &&
    value.initSettled === 0 &&
    value.initOriginalCalls === 0 &&
    value.initOriginalSettled === 0 &&
    value.disposeCalls === 0 &&
    value.disposeOriginalCalls === 0
  const disposalHeld = (value) =>
    value.disposeCalls === 1 &&
    value.disposeSettled === 0 &&
    value.disposeOriginalCalls === 0 &&
    value.disposeOriginalSettled === 0 &&
    value.baseDisposeSettled === 0
  const settled = (value) =>
    value.initCalls === 1 &&
    value.initSettled === 1 &&
    value.initOriginalCalls === 1 &&
    value.initOriginalSettled === 1 &&
    value.initOriginalReceiverMatches === 1 &&
    value.disposeCalls === 1 &&
    value.disposeSettled === 1 &&
    value.disposeOriginalCalls === 1 &&
    value.disposeOriginalSettled === 1 &&
    value.disposeOriginalReceiverMatches === 1 &&
    value.baseDisposeSettled === 1
  function nativeChecks(row, snapshot, ids, snapshotName) {
    for (const value of snapshot.native)
      if (typeof value.backend === 'string')
        inspectedBackends.add(value.backend)
    check(
      row,
      'Every owned original init and base disposer settles exactly once with its original receiver',
      snapshot.native.length === ids.length &&
        new Set(ids).size === ids.length &&
        ids.every((id) =>
          snapshot.native.some((value) => value.id === id && settled(value))
        ),
      { snapshot: snapshotName, nativeIds: ids }
    )
    check(
      row,
      'Every actual nativeBackend inspection matches the parent-selected cell',
      snapshot.native.length > 0 &&
        snapshot.native.every((value) => value.backend === actualBackend),
      { snapshot: snapshotName, expected: actualBackend }
    )
    check(
      row,
      'Actual native renderers retain a finite positive physical raster',
      snapshot.native.length > 0 &&
        snapshot.native.every(
          (value) =>
            Number.isFinite(value.width) &&
            value.width > 0 &&
            Number.isFinite(value.height) &&
            value.height > 0
        ),
      { snapshot: snapshotName }
    )
  }
  function retirementChecks(row, snapshot, snapshotName, failed) {
    const retiring = snapshot.events.findIndex(
      (value) => value.status === 'retiring'
    )
    check(
      row,
      'A genuine public retiring phase precedes final acknowledgement',
      retiring >= 0 &&
        (failed ||
          snapshot.events.findIndex((value) => value.status === 'disposed') >
            retiring),
      { snapshot: snapshotName }
    )
    check(
      row,
      'Final fixture UI is unmounted independently of native settlement evidence',
      snapshot.unmounted && snapshot.canvases === 0,
      { snapshot: snapshotName }
    )
    if (failed) {
      check(
        row,
        'Rejected actual native cleanup never fabricates disposed success',
        disposed(snapshot).length === 0,
        { snapshot: snapshotName }
      )
    } else {
      check(
        row,
        'One final successful acknowledgement follows all owned native work',
        disposed(snapshot).length === 1 &&
          snapshot.events.at(-1)?.status === 'disposed',
        { snapshot: snapshotName }
      )
      check(
        row,
        'Successful actual native retirement has no cleanup errors',
        snapshot.errors.length === 0 &&
          snapshot.native.every((value) => value.errors === 0),
        { snapshot: snapshotName }
      )
    }
  }
  function rejectionChecks(row, snapshot, id, rootExpected, snapshotName) {
    const underlying = native(snapshot, id)
    const canvasErrors = snapshot.errors.filter(
      (value) => value.origin === 'canvas'
    )
    const sourceErrors = roots(snapshot)
    check(
      row,
      'Injected rejection is evidence only after the real original base disposer settled once',
      underlying &&
        settled(underlying) &&
        underlying.errors === 1 &&
        snapshot.native.every((value) => value.id === id || value.errors === 0),
      { snapshot: snapshotName, nativeId: id, expectedInjectedFailure: true }
    )
    check(
      row,
      'The actual typed native error preserves its original bounded cause identity through every channel',
      canvasErrors.length === 1 &&
        sourceErrors.length === (rootExpected ? 1 : 0) &&
        snapshot.errors.every(
          (value) =>
            value.nativeId === id &&
            value.sameActualRejection &&
            value.samePublicNativeError &&
            value.isGradientError &&
            value.hasCause &&
            Array.isArray(value.causeNames) &&
            value.causeNames.length > 0
        ),
      { snapshot: snapshotName, expectedInjectedFailure: true }
    )
    if (rootExpected)
      check(
        row,
        'The final root reports the same actual typed rejection once while genuinely retiring',
        sourceErrors.length === 1 &&
          sourceErrors[0].phase === 'retiring' &&
          sourceErrors[0].sameActualRejection &&
          sourceErrors[0].samePublicNativeError,
        { snapshot: snapshotName }
      )
    else
      check(
        row,
        'The final Canvas reports the actual typed rejection once while genuinely retiring',
        canvasErrors.length === 1 && canvasErrors[0].phase === 'retiring',
        { snapshot: snapshotName }
      )
  }
  async function waitNative(tab, id, phase) {
    await until(
      tab,
      ({ id, phase }) => {
        const api = window.__ownedSourceRetirementProbe
        if (!api) return false
        const value = api.snapshot().native.find((entry) => entry.id === id)
        if (!value) return false
        if (phase === 'dispose-started') return value.disposeCalls === 1
        if (phase === 'disposed') return value.disposeSettled === 1
        return (
          value.initSettled === 1 &&
          value.disposeCalls === 1 &&
          value.disposeSettled === 0
        )
      },
      { id, phase }
    )
  }
  async function waitSettled(tab) {
    await until(tab, () => {
      const snapshot = window.__ownedSourceRetirementProbe?.snapshot()
      return (
        snapshot &&
        snapshot.native.length > 0 &&
        snapshot.native.every(
          (value) =>
            value.initSettled === 1 &&
            value.disposeSettled === 1 &&
            value.baseDisposeSettled === 1
        )
      )
    })
  }
  async function waitDisposed(tab) {
    await until(tab, () =>
      window.__ownedSourceRetirementProbe
        .snapshot()
        .events.some((value) => value.status === 'disposed')
    )
  }
  async function waitHeldInit(tab, api) {
    await until(
      tab,
      (api) => {
        const snapshot = window[api].snapshot()
        return (
          snapshot.native.length === 1 &&
          snapshot.native[0].initCalls === 1 &&
          snapshot.native[0].initSettled === 0
        )
      },
      api
    )
  }

  async function runSource(tab, row, entry) {
    const ids = []
    if (entry.mode === 'init-cancel') {
      await waitHeldInit(tab, row.api)
      const held = await take(tab, row, 'heldBeforeOriginalInit')
      const id = held.native[0].id
      ids.push(id)
      check(
        row,
        'Initial native initialization is held before invoking the genuine original',
        initHeld(held.native[0]) &&
          noFinalAck(held) &&
          !held.events.some((value) =>
            ['initialized', 'ready'].includes(value.status)
          ),
        { snapshot: 'heldBeforeOriginalInit' }
      )
      await invoke(tab, sourceAPI, 'remove')
      const removed = await take(tab, row, 'removedWhileOriginalInitHeld')
      check(
        row,
        'Unmount cannot acknowledge retirement while original native initialization remains held',
        removed.unmounted &&
          removed.canvases === 0 &&
          initHeld(native(removed, id)) &&
          noFinalAck(removed),
        { snapshot: 'removedWhileOriginalInitHeld' }
      )
      await invoke(tab, sourceAPI, 'releaseInit', id)
      await waitNative(tab, id, 'init-settled-dispose-held')
      const pending = await take(
        tab,
        row,
        'realInitSettledOriginalBaseDisposalHeld'
      )
      const value = native(pending, id)
      check(
        row,
        'Late actual initialization cannot bypass held original base disposal',
        value.initOriginalCalls === 1 &&
          value.initOriginalSettled === 1 &&
          value.initOriginalReceiverMatches === 1 &&
          disposalHeld(value) &&
          noFinalAck(pending),
        { snapshot: 'realInitSettledOriginalBaseDisposalHeld' }
      )
      await invoke(tab, sourceAPI, 'releaseDispose', id)
    } else {
      await until(tab, () => {
        const snapshot = window.__ownedSourceRetirementProbe.snapshot()
        return (
          snapshot.sourceA.state.status === 'ready' &&
          snapshot.native.length === 1 &&
          snapshot.native[0].initSettled === 1
        )
      })
      const readyA = await take(tab, row, 'actualAReady')
      const a = readyA.native[0].id
      ids.push(a)
      check(
        row,
        'Initial Source is genuinely native-ready with a mounted consumer surface',
        readyA.sourceA.state.status === 'ready' &&
          readyA.canvases > 0 &&
          native(readyA, a).initOriginalCalls === 1 &&
          native(readyA, a).initOriginalSettled === 1 &&
          native(readyA, a).backend === actualBackend,
        { snapshot: 'actualAReady' }
      )
      await invoke(tab, sourceAPI, 'switchToB')
      await until(tab, () => {
        const snapshot = window.__ownedSourceRetirementProbe.snapshot()
        return (
          snapshot.sourceB.state.status === 'ready' &&
          snapshot.native.length === 2 &&
          snapshot.native[0].disposeCalls === 1 &&
          snapshot.native[0].disposeSettled === 0 &&
          snapshot.native[1].initSettled === 1
        )
      })
      const readyB = await take(tab, row, 'actualBReadyWhileABaseDisposalHeld')
      const b = readyB.native.find((value) => value.id !== a).id
      ids.push(b)
      const readyBEvent = readyB.events.findLast(
        (value) => value.status === 'ready'
      )
      const generationB = readyBEvent?.generation
      check(
        row,
        'Successor native B becomes ready without serializing behind revoked A base disposal',
        readyB.current === 'B' &&
          readyB.sourceB.state.status === 'ready' &&
          readyB.canvases > 0 &&
          disposalHeld(native(readyB, a)) &&
          native(readyB, b).initOriginalCalls === 1 &&
          native(readyB, b).initOriginalSettled === 1 &&
          native(readyB, b).disposeCalls === 0 &&
          native(readyB, b).backend === actualBackend &&
          generationB !== undefined &&
          noFinalAck(readyB),
        { snapshot: 'actualBReadyWhileABaseDisposalHeld' }
      )
      const checkReactCallbackOwners =
        framework === 'react' && entry.mode === 'cleanup-reject'
      if (checkReactCallbackOwners)
        check(
          row,
          'A and its live successor B publish real ready states to distinct committed Canvas callbacks',
          readyA.events.findLast((value) => value.status === 'ready')
            ?.callbackOwner === 'A' && readyBEvent?.callbackOwner === 'B',
          { snapshots: ['actualAReady', 'actualBReadyWhileABaseDisposalHeld'] }
        )
      if (entry.mode !== 'overlap') {
        await invoke(tab, sourceAPI, 'releaseDispose', a)
        await waitNative(tab, a, 'disposed')
        const active = await take(tab, row, 'oldASuccessOrFailureWhileBLive')
        check(
          row,
          'Retired A completion cannot overwrite, fail or dispose live B public UI',
          active.current === 'B' &&
            active.sourceB.state.status === 'ready' &&
            active.canvases > 0 &&
            active.events.at(-1)?.status === 'ready' &&
            active.events.at(-1)?.generation === generationB &&
            native(active, b).disposeCalls === 0 &&
            noFinalAck(active),
          { snapshot: 'oldASuccessOrFailureWhileBLive' }
        )
        if (entry.mode === 'cleanup-reject') {
          const value = native(active, a)
          check(
            row,
            'Revoked A failure follows actual original cleanup without reaching the live successor root',
            settled(value) &&
              value.errors === 1 &&
              roots(active).length === 0 &&
              active.errors.length === 1 &&
              active.errors[0].origin === 'canvas' &&
              active.errors[0].sameActualRejection &&
              active.errors[0].samePublicNativeError &&
              active.errors[0].isGradientError,
            {
              snapshot: 'oldASuccessOrFailureWhileBLive',
              expectedInjectedFailure: true,
            }
          )
          if (checkReactCallbackOwners)
            check(
              row,
              'While committed B is live, the preserved native cleanup diagnostic reaches A Canvas, not B',
              active.errors[0]?.origin === 'canvas' &&
                active.errors[0]?.callbackOwner === 'A' &&
                active.errors.every((value) => value.callbackOwner !== 'B'),
              { snapshot: 'oldASuccessOrFailureWhileBLive' }
            )
        } else {
          check(
            row,
            'Successful revoked A completion has no error channel',
            settled(native(active, a)) && active.errors.length === 0,
            { snapshot: 'oldASuccessOrFailureWhileBLive' }
          )
        }
      }
      await invoke(tab, sourceAPI, 'remove')
      await waitNative(tab, b, 'dispose-started')
      const removed = await take(
        tab,
        row,
        'finalScopeRemovedCurrentBOriginalDisposalHeld'
      )
      check(
        row,
        'Final removal cannot acknowledge success or root failure before current B original disposal',
        removed.unmounted &&
          removed.canvases === 0 &&
          disposalHeld(native(removed, b)) &&
          noFinalAck(removed),
        { snapshot: 'finalScopeRemovedCurrentBOriginalDisposalHeld' }
      )
      await invoke(tab, sourceAPI, 'releaseDispose', b)
      await waitNative(tab, b, 'disposed')
      if (entry.mode === 'overlap') {
        const reverse = await take(
          tab,
          row,
          'BActuallyDisposedButPredecessorAStillHeld'
        )
        check(
          row,
          'Reversed B-before-A completion cannot finish the aggregate while owned A remains unsettled',
          settled(native(reverse, b)) &&
            disposalHeld(native(reverse, a)) &&
            noFinalAck(reverse),
          { snapshot: 'BActuallyDisposedButPredecessorAStillHeld' }
        )
        await invoke(tab, sourceAPI, 'releaseDispose', a)
      }
    }
    await waitSettled(tab)
    if (entry.mode === 'cleanup-reject')
      await until(tab, () =>
        window.__ownedSourceRetirementProbe
          .snapshot()
          .errors.some(
            (value) => value.origin === 'source' && value.sameActualRejection
          )
      )
    else await waitDisposed(tab)
    const final = await take(
      tab,
      row,
      'allActualNativeWorkSettledAndPublicAckObserved'
    )
    nativeChecks(
      row,
      final,
      ids,
      'allActualNativeWorkSettledAndPublicAckObserved'
    )
    retirementChecks(
      row,
      final,
      'allActualNativeWorkSettledAndPublicAckObserved',
      entry.mode === 'cleanup-reject'
    )
    if (entry.mode === 'cleanup-reject')
      rejectionChecks(
        row,
        final,
        ids[0],
        true,
        'allActualNativeWorkSettledAndPublicAckObserved'
      )
    if (framework === 'react' && entry.mode === 'cleanup-reject')
      check(
        row,
        'At aggregate retirement the original cleanup error reaches A Source as well, never B callbacks',
        roots(final)[0]?.callbackOwner === 'A' &&
          final.errors.every((value) => value.callbackOwner === 'A'),
        { snapshot: 'allActualNativeWorkSettledAndPublicAckObserved' }
      )
  }

  async function runSvelte(tab, row) {
    await waitHeldInit(tab, row.api)
    const held = await take(tab, row, 'AOriginalNativeInitializationHeld')
    const id = held.native[0].id
    check(
      row,
      'Same Canvas A is held before its real original native initialization',
      initHeld(held.native[0]) && noFinalAck(held),
      { snapshot: 'AOriginalNativeInitializationHeld' }
    )
    await invoke(
      tab,
      row.api,
      'changeBackend',
      preference === 'auto' ? 'webgl2' : 'auto'
    )
    const waiting = await take(tab, row, 'BWaitingForOwnedA')
    check(
      row,
      'Committed B waits for owned A without starting another native renderer or acknowledging cleanup',
      waiting.native.length === 1 &&
        initHeld(native(waiting, id)) &&
        noFinalAck(waiting),
      { snapshot: 'BWaitingForOwnedA' }
    )
    await invoke(tab, row.api, 'changeBackend', preference)
    const canceled = await take(tab, row, 'BActuallyCanceledByC')
    check(
      row,
      'Committed C cancels waiting B without bypassing held predecessor A',
      canceled.native.length === 1 &&
        initHeld(native(canceled, id)) &&
        noFinalAck(canceled),
      { snapshot: 'BActuallyCanceledByC' }
    )
    await invoke(tab, sourceAPI, 'remove')
    const removed = await take(
      tab,
      row,
      'FinalUnmountWhileOldAOriginalInitStillHeld'
    )
    check(
      row,
      'Final same-component unmount still waits for canceled predecessor original initialization',
      removed.unmounted &&
        removed.canvases === 0 &&
        removed.native.length === 1 &&
        initHeld(native(removed, id)) &&
        noFinalAck(removed),
      { snapshot: 'FinalUnmountWhileOldAOriginalInitStillHeld' }
    )
    await invoke(tab, sourceAPI, 'releaseInit', id)
    await waitNative(tab, id, 'init-settled-dispose-held')
    const pending = await take(
      tab,
      row,
      'LateRealInitFinishedButOriginalBaseDisposalHeld'
    )
    check(
      row,
      'Canceled generations cannot bypass the late actual original base disposer',
      native(pending, id).initOriginalSettled === 1 &&
        disposalHeld(native(pending, id)) &&
        noFinalAck(pending),
      { snapshot: 'LateRealInitFinishedButOriginalBaseDisposalHeld' }
    )
    await invoke(tab, sourceAPI, 'releaseDispose', id)
    await waitSettled(tab)
    await waitDisposed(tab)
    const final = await take(tab, row, 'FinalActualOwnedAck')
    nativeChecks(row, final, [id], 'FinalActualOwnedAck')
    retirementChecks(row, final, 'FinalActualOwnedAck', false)
    check(
      row,
      'Canceled waiting generations never publish ready or allocate a successor native renderer',
      final.native.length === 1 &&
        !final.events.some((value) => value.status === 'ready'),
      { snapshot: 'FinalActualOwnedAck' }
    )
  }

  async function runSvelteLazy(tab, row, entry) {
    const scroll = (visible) =>
      bounded(
        tab.evaluate(
          (visible) => window.scrollTo(0, visible ? 0 : window.innerHeight),
          visible
        ),
        'scroll the real lazy Canvas ' + (visible ? 'into' : 'out of') + ' view'
      )
    const matchesIntersections = (snapshot, expected) =>
      snapshot.lazy.intersections.length === expected.length &&
      snapshot.lazy.intersections.every((entry, index) =>
        expected[index]
          ? entry.isIntersecting && entry.ratio > 0
          : !entry.isIntersecting && entry.ratio === 0 && entry.bottom < 0
      )

    await until(
      tab,
      (api) => {
        const snapshot = window[api].snapshot()
        return (
          snapshot.lazy.intersections[0]?.isIntersecting &&
          snapshot.events.at(-1)?.status === 'ready'
        )
      },
      row.api
    )
    const ready = await take(tab, row, 'initialIntersectionAndNativeReady')
    const id = ready.native[0].id
    check(
      row,
      'A real intersection starts one native renderer and produces its first successful output',
      matchesIntersections(ready, [true]) &&
        ready.lazy.sameWrapper &&
        ready.lazy.firstCanvas &&
        ready.lazy.fallback === null &&
        ready.native.length === 1 &&
        native(ready, id).initOriginalSettled === 1 &&
        native(ready, id).backend === actualBackend &&
        ready.errors.length === 0,
      { snapshot: 'initialIntersectionAndNativeReady' }
    )

    await scroll(false)
    await waitNative(tab, id, 'dispose-started')
    await until(
      tab,
      (api) => {
        const { lazy, canvases } = window[api].snapshot()
        return (
          lazy.intersections[1]?.isIntersecting === false &&
          lazy.fallback === 'deferred' &&
          canvases === 0
        )
      },
      row.api
    )
    const held = await take(tab, row, 'firstExitWithNativeDisposalHeld')
    check(
      row,
      'Real offscreen exit removes the original canvas without acknowledging held disposal',
      matchesIntersections(held, [true, false]) &&
        held.lazy.sameWrapper &&
        held.errors.length === 0 &&
        noFinalAck(held) &&
        disposalHeld(native(held, id)),
      { snapshot: 'firstExitWithNativeDisposalHeld' }
    )
    if (entry.query.mode === 'lazy-success') {
      await runSvelteLazyReentry(tab, row, {
        scroll,
        matchesIntersections,
        held,
        id,
      })
      return
    }
    await invoke(tab, sourceAPI, 'releaseDispose', id)
    await waitNative(tab, id, 'disposed')
    await until(tab, (api) => window[api].snapshot().errors.length > 0, row.api)
    const rejected = await take(tab, row, 'originalCleanupRejection')
    const originalError = rejected.errors[0]
    check(
      row,
      'The first retiring snapshot precedes the typed cleanup error carrying the exact injected rejection',
      settled(native(rejected, id)) &&
        native(rejected, id).errors === 1 &&
        noFinalAck(rejected) &&
        rejected.lazy.firstErrorOnOriginalRetiring &&
        rejected.errors.length === 1 &&
        originalError.origin === 'canvas' &&
        originalError.code === 'renderer' &&
        originalError.isGradientError &&
        rejected.lazy.cleanupNotifications === 1 &&
        originalError.samePublicNativeError &&
        originalError.nativeId === id &&
        originalError.phase === 'retiring',
      { snapshot: 'originalCleanupRejection' }
    )

    await scroll(true)
    await until(
      tab,
      (api) => {
        const { lazy } = window[api].snapshot()
        return (
          lazy.intersections[2]?.isIntersecting === true &&
          lazy.fallback === 'error'
        )
      },
      row.api
    )
    const reentered = await take(tab, row, 'reentryPrerequisiteFailed')
    check(
      row,
      'The same wrapper reenters with a different canvas, whose predecessor rejection prevents native initialization',
      matchesIntersections(reentered, [true, false, true]) &&
        reentered.lazy.sameWrapper &&
        reentered.lazy.successorCanvas &&
        reentered.native.length === 1 &&
        reentered.events.at(-1)?.status === 'error' &&
        !reentered.events
          .slice(rejected.events.length)
          .some(
            (event) =>
              event.status === 'initialized' || event.status === 'ready'
          ) &&
        noFinalAck(reentered),
      { snapshot: 'reentryPrerequisiteFailed' }
    )

    await scroll(false)
    await until(
      tab,
      (api) => {
        const { lazy, canvases } = window[api].snapshot()
        return (
          lazy.intersections[3]?.isIntersecting === false &&
          lazy.fallback === 'deferred' &&
          canvases === 0 &&
          lazy.differentRetiringSnapshot
        )
      },
      row.api
    )
    const exited = await take(tab, row, 'secondExitOfSupersedingGeneration')
    check(
      row,
      'Second real exit observes the distinct retiring snapshot before final unmount',
      matchesIntersections(exited, [true, false, true, false]) &&
        exited.lazy.sameWrapper &&
        exited.lazy.differentRetiringSnapshot &&
        exited.events.length > reentered.events.length &&
        exited.events.at(-1)?.status === 'retiring' &&
        !exited.unmounted,
      { snapshot: 'secondExitOfSupersedingGeneration' }
    )
    await invoke(tab, sourceAPI, 'remove')
    const final = await take(tab, row, 'finalUnmountAfterBothLazyRetirements')
    nativeChecks(row, final, [id], 'finalUnmountAfterBothLazyRetirements')
    retirementChecks(row, final, 'finalUnmountAfterBothLazyRetirements', true)
    check(
      row,
      'The original typed cleanup object is delivered exactly once, even if reentry reports a distinct prerequisite error',
      final.lazy.cleanupNotifications === 1 &&
        final.lazy.prerequisiteNotifications <= 1 &&
        final.lazy.prerequisiteNotifications ===
          reentered.lazy.prerequisiteNotifications &&
        final.errors.length === 1 + final.lazy.prerequisiteNotifications &&
        !final.events
          .slice(ready.events.length)
          .some(
            (event) =>
              event.status === 'initialized' || event.status === 'ready'
          ),
      { snapshot: 'finalUnmountAfterBothLazyRetirements' }
    )
  }

  async function runSvelteLazyReentry(
    tab,
    row,
    { scroll, matchesIntersections, held, id }
  ) {
    const matches = (observed, id) =>
      observed.length === 1 && observed[0] === id
    await scroll(true)
    await until(
      tab,
      (api) => {
        const { lazy, canvases } = window[api].snapshot()
        return (
          lazy.intersections[2]?.isIntersecting === true &&
          lazy.successorCanvas &&
          canvases === 1
        )
      },
      row.api
    )
    const introduced = await take(
      tab,
      row,
      'successorCanvasWhileOriginalDisposalHeld'
    )
    check(
      row,
      'Reentry introduces a distinct physical canvas without borrowing or acknowledging the outgoing owner',
      matchesIntersections(introduced, [true, false, true]) &&
        introduced.lazy.sameWrapper &&
        !introduced.lazy.firstCanvasConnected &&
        introduced.lazy.sameIntroducedCanvas &&
        introduced.lazy.fallback === 'loading' &&
        matches(introduced.lazy.firstNative.initialized, id) &&
        introduced.lazy.firstNative.disposed.length === 0 &&
        introduced.lazy.successorNative.initialized.length === 0 &&
        introduced.lazy.successorNative.disposed.length === 0 &&
        introduced.native.length === 1 &&
        disposalHeld(native(introduced, id)) &&
        noFinalAck(introduced) &&
        introduced.errors.length === 0 &&
        !introduced.events
          .slice(held.events.length)
          .some(({ status }) => status === 'initialized' || status === 'ready'),
      { snapshot: 'successorCanvasWhileOriginalDisposalHeld' }
    )

    await invoke(tab, sourceAPI, 'releaseDispose', id)
    await waitNative(tab, id, 'disposed')
    await until(
      tab,
      (api) => {
        const snapshot = window[api].snapshot()
        return (
          snapshot.native.length === 2 &&
          snapshot.events.at(-1)?.status === 'ready'
        )
      },
      row.api
    )
    const ready = await take(tab, row, 'successorReadyOnItsIntroducedCanvas')
    const successor = ready.native[1]
    check(
      row,
      'The original disposer retains its detached canvas and the successor initializes and renders on its own introduced canvas',
      ready.lazy.sameWrapper &&
        ready.lazy.sameIntroducedCanvas &&
        !ready.lazy.firstCanvasConnected &&
        ready.lazy.fallback === null &&
        ready.canvases === 1 &&
        settled(native(ready, id)) &&
        matches(ready.lazy.firstNative.disposed, id) &&
        successor.id !== id &&
        matches(ready.lazy.successorNative.initialized, successor.id) &&
        successor.initOriginalSettled === 1 &&
        successor.backend === actualBackend &&
        successor.disposeCalls === 0 &&
        noFinalAck(ready) &&
        ready.errors.length === 0,
      { snapshot: 'successorReadyOnItsIntroducedCanvas' }
    )

    await scroll(false)
    await waitNative(tab, successor.id, 'dispose-started')
    await until(
      tab,
      (api) => {
        const { lazy, canvases } = window[api].snapshot()
        return (
          lazy.intersections[3]?.isIntersecting === false &&
          lazy.fallback === 'deferred' &&
          canvases === 0
        )
      },
      row.api
    )
    const exited = await take(tab, row, 'successorExitWithItsDisposalHeld')
    check(
      row,
      'The successor exits through its own retiring snapshot, without early acknowledgement',
      matchesIntersections(exited, [true, false, true, false]) &&
        exited.lazy.sameWrapper &&
        exited.lazy.differentRetiringSnapshot &&
        disposalHeld(native(exited, successor.id)) &&
        exited.lazy.successorNative.disposed.length === 0 &&
        noFinalAck(exited) &&
        exited.errors.length === 0,
      { snapshot: 'successorExitWithItsDisposalHeld' }
    )
    await invoke(tab, sourceAPI, 'releaseDispose', successor.id)
    await waitNative(tab, successor.id, 'disposed')
    await waitDisposed(tab)
    await invoke(tab, sourceAPI, 'remove')
    const final = await take(tab, row, 'bothLazyGenerationsRetired')
    nativeChecks(row, final, [id, successor.id], 'bothLazyGenerationsRetired')
    retirementChecks(row, final, 'bothLazyGenerationsRetired', false)
    check(
      row,
      'Exactly one original initializer and disposer used each of the two physical canvases',
      matches(final.lazy.firstNative.initialized, id) &&
        matches(final.lazy.firstNative.disposed, id) &&
        matches(final.lazy.successorNative.initialized, successor.id) &&
        matches(final.lazy.successorNative.disposed, successor.id),
      { snapshot: 'bothLazyGenerationsRetired' }
    )
  }

  async function runReact(tab, row) {
    await waitHeldInit(tab, row.api)
    const held = await take(
      tab,
      row,
      'ACommittedActualNativeInitHeldBeforeOriginal'
    )
    const id = held.native[0].id
    check(
      row,
      'Committed A DOM owns native initialization held before the original',
      held.committedStage === 'A' &&
        initHeld(held.native[0]) &&
        noFinalAck(held),
      { snapshot: 'ACommittedActualNativeInitHeldBeforeOriginal' }
    )
    await invoke(tab, row.api, 'startSuspended')
    await until(
      tab,
      () => window.__ownedCanvasSpeculation.snapshot().suspendedRenderReached
    )
    const candidate = await take(
      tab,
      row,
      'BCandidateActuallyRenderedButSuspended'
    )
    check(
      row,
      'Replacement B actually renders and suspends while committed DOM remains A',
      candidate.suspendedRenderReached &&
        candidate.committedStage === 'A' &&
        candidate.native.length === 1 &&
        initHeld(native(candidate, id)) &&
        !candidate.trace.some((value) => value.callback === 'B') &&
        !candidate.nativeMarkers.includes('B'),
      { snapshot: 'BCandidateActuallyRenderedButSuspended' }
    )
    await invoke(tab, sourceAPI, 'releaseInit', id)
    await until(tab, () => {
      const snapshot = window.__ownedCanvasSpeculation.snapshot()
      return (
        snapshot.nativeMarkers.length > 0 &&
        snapshot.events.some((value) => value.status === 'ready')
      )
    })
    const ready = await take(
      tab,
      row,
      'ActualNativeReadyWhileCandidateStillSuspended'
    )
    check(
      row,
      'Actual native initialization resumes using committed A callbacks, never speculative B',
      ready.trace.some(
        (value) => value.callback === 'A' && value.status === 'initialized'
      ) &&
        ready.trace.some(
          (value) => value.callback === 'A' && value.status === 'ready'
        ) &&
        !ready.trace.some((value) => value.callback === 'B') &&
        native(ready, id).initOriginalCalls === 1 &&
        native(ready, id).initOriginalSettled === 1,
      { snapshot: 'ActualNativeReadyWhileCandidateStillSuspended' }
    )
    check(
      row,
      'Real native Fiber scene mounts committed A content only while B remains suspended',
      ready.suspendedRenderReached &&
        ready.committedStage === 'A' &&
        ready.nativeMarkers.includes('A') &&
        ready.nativeMarkers.every((value) => value === 'A') &&
        ready.canvases > 0,
      { snapshot: 'ActualNativeReadyWhileCandidateStillSuspended' }
    )
    await invoke(tab, row.api, 'abort')
    const aborted = await take(
      tab,
      row,
      'SuspendedReplacementAbortedWithoutCommit'
    )
    check(
      row,
      'Aborting the suspended transition never commits B callbacks, scene content or DOM',
      aborted.committedStage === 'A' &&
        !aborted.trace.some((value) => value.callback === 'B') &&
        aborted.nativeMarkers.every((value) => value === 'A') &&
        aborted.native.length === 1,
      { snapshot: 'SuspendedReplacementAbortedWithoutCommit' }
    )
    await invoke(tab, sourceAPI, 'remove')
    await waitNative(tab, id, 'dispose-started')
    const pending = await take(
      tab,
      row,
      'ActualNativeDisposalHeldBeforeOriginal'
    )
    check(
      row,
      'Genuine unmount waits for held original native base disposal',
      pending.unmounted &&
        pending.canvases === 0 &&
        disposalHeld(native(pending, id)) &&
        noFinalAck(pending),
      { snapshot: 'ActualNativeDisposalHeldBeforeOriginal' }
    )
    await invoke(tab, sourceAPI, 'releaseDispose', id)
    await waitSettled(tab)
    await waitDisposed(tab)
    const final = await take(tab, row, 'FinalGenuineAck')
    check(
      row,
      'Final retirement invokes committed A callbacks only, exactly once for disposed',
      final.trace.filter(
        (value) => value.callback === 'A' && value.status === 'disposed'
      ).length === 1 &&
        !final.trace.some((value) => value.callback === 'B') &&
        final.nativeMarkers.every((value) => value === 'A'),
      { snapshot: 'FinalGenuineAck' }
    )
    nativeChecks(row, final, [id], 'FinalGenuineAck')
    retirementChecks(row, final, 'FinalGenuineAck', false)
  }

  async function runVue(tab, row, entry) {
    await until(tab, () => {
      const snapshot = window.__ownedVueListeners.snapshot()
      return (
        snapshot.native.length === 1 &&
        snapshot.native[0].initSettled === 1 &&
        snapshot.events.some((value) => value.status === 'ready')
      )
    })
    const ready = await take(tab, row, 'ActualNativeReadyWithAListeners')
    const id = ready.native[0].id
    check(
      row,
      'Original A listeners observe a real initialized native generation',
      ready.version === 'A' &&
        native(ready, id).initOriginalCalls === 1 &&
        native(ready, id).initOriginalSettled === 1 &&
        native(ready, id).backend === actualBackend &&
        ready.canvases > 0 &&
        ready.errors.length === 0,
      { snapshot: 'ActualNativeReadyWithAListeners' }
    )
    await invoke(tab, row.api, 'replaceOnlyListeners')
    const replaced = await take(
      tab,
      row,
      'OnlyListenerPropsReplacedNoOtherSourceOrCanvasChange'
    )
    const before = replaced.trace.length
    check(
      row,
      'Callback-only committed A-to-B replacement preserves the actual native generation and live UI',
      replaced.version === 'B' &&
        replaced.kind === entry.kind &&
        replaced.native.length === 1 &&
        native(replaced, id).initCalls === 1 &&
        native(replaced, id).initOriginalCalls === 1 &&
        native(replaced, id).disposeCalls === 0 &&
        replaced.canvases === ready.canvases &&
        replaced.events.at(-1)?.status === 'ready' &&
        replaced.events.at(-1)?.generation ===
          ready.events.at(-1)?.generation &&
        replaced.errors.length === 0,
      { snapshot: 'OnlyListenerPropsReplacedNoOtherSourceOrCanvasChange' }
    )
    if (entry.kind === 'canvas')
      check(
        row,
        'Already consumed real state.once is not replayed by callback replacement',
        ready.trace.filter((value) => value.listener === 'AstateOnce')
          .length === 1 &&
          replaced.trace.filter((value) => value.listener === 'AstateOnce')
            .length === 1 &&
          !replaced.trace.some((value) => value.listener === 'BstateOnce'),
        { snapshot: 'OnlyListenerPropsReplacedNoOtherSourceOrCanvasChange' }
      )
    await invoke(tab, sourceAPI, 'remove')
    await waitNative(tab, id, 'dispose-started')
    const pending = await take(
      tab,
      row,
      'RemovedCurrentNativeOriginalDisposerStillHeld'
    )
    check(
      row,
      'Ordinary and once error listeners cannot run before genuine native base disposal',
      pending.unmounted &&
        pending.canvases === 0 &&
        disposalHeld(native(pending, id)) &&
        pending.errors.length === 0 &&
        !pending.trace.some((value) => value.listener.includes('error')) &&
        disposed(pending).length === 0,
      { snapshot: 'RemovedCurrentNativeOriginalDisposerStillHeld' }
    )
    await invoke(tab, sourceAPI, 'releaseDispose', id)
    await until(tab, () =>
      window.__ownedVueListeners
        .snapshot()
        .trace.some((value) => value.listener === 'BerrorOnce')
    )
    await waitSettled(tab)
    const final = await take(
      tab,
      row,
      'ActualOriginalBaseCleanupThenOriginalInjectedRejectionDelivered'
    )
    const tail = final.trace.slice(before)
    check(
      row,
      'Post-unmount ordinary listener arrays deliver latest B1 and B2 once each without stale A',
      tail.filter((value) => value.listener === 'Berror1').length === 1 &&
        tail.filter((value) => value.listener === 'Berror2').length === 1 &&
        !tail.some((value) => value.listener.startsWith('A')),
      {
        snapshot:
          'ActualOriginalBaseCleanupThenOriginalInjectedRejectionDelivered',
        traceFrom: before,
      }
    )
    check(
      row,
      'Pending error.once uses replacement B exactly once after actual original cleanup rejection',
      final.trace.filter((value) => value.listener === 'BerrorOnce').length ===
        1 && !final.trace.some((value) => value.listener === 'AerrorOnce'),
      {
        snapshot:
          'ActualOriginalBaseCleanupThenOriginalInjectedRejectionDelivered',
      }
    )
    if (entry.kind === 'canvas') {
      check(
        row,
        'Both latest B state listeners observe actual retiring exactly once',
        tail.filter(
          (value) => value.listener === 'Bstate1' && value.status === 'retiring'
        ).length === 1 &&
          tail.filter(
            (value) =>
              value.listener === 'Bstate2' && value.status === 'retiring'
          ).length === 1,
        {
          snapshot:
            'ActualOriginalBaseCleanupThenOriginalInjectedRejectionDelivered',
          traceFrom: before,
        }
      )
      check(
        row,
        'Consumed state.once remains consumed through replacement and failed actual retirement',
        final.trace.filter((value) => value.listener === 'AstateOnce')
          .length === 1 &&
          !final.trace.some((value) => value.listener === 'BstateOnce'),
        {
          snapshot:
            'ActualOriginalBaseCleanupThenOriginalInjectedRejectionDelivered',
        }
      )
    }
    const finalName =
      'ActualOriginalBaseCleanupThenOriginalInjectedRejectionDelivered'
    nativeChecks(row, final, [id], finalName)
    retirementChecks(row, final, finalName, true)
    rejectionChecks(row, final, id, entry.kind === 'source', finalName)
  }

  async function cleanup(tab, row, entry) {
    if (entry.type === 'react') {
      try {
        await bounded(
          tab.evaluate(() => {
            if (window.__ownedCanvasSpeculation)
              window.__ownedCanvasSpeculation.abort()
          }),
          'abort suspended React transition during finally'
        )
      } catch (error) {
        failure(row, 'finally-abort', error)
      }
    }
    try {
      await bounded(
        tab.evaluate(async () => {
          const api = window.__ownedSourceRetirementProbe
          if (!api)
            throw Error(
              'Missing retirement runtime during finally release/unmount'
            )
          for (const value of api.snapshot().native) {
            api.releaseInit(value.id)
            api.releaseDispose(value.id)
          }
          await api.remove()
        }),
        'finally release every observed native gate and unmount'
      )
    } catch (error) {
      failure(row, 'finally-release-unmount', error)
    }
    // Cleanup itself releases future gates, awaits actual work and conditionally
    // restores descriptors in its finally. Run it even if the prior step failed.
    try {
      row.cleanup = await invoke(tab, sourceAPI, 'cleanup')
      const value = row.cleanup
      check(
        row,
        'Finally waits for every actual original native operation to settle',
        value.native.length > 0 &&
          value.native.every(settled) &&
          value.unmounted,
        { cleanup: true }
      )
      check(
        row,
        'Finally restores the exact original native init and dispose descriptors',
        value.restored === true &&
          value.exactRestoration?.init === true &&
          value.exactRestoration?.dispose === true,
        { cleanup: true }
      )
      const restored = await take(tab, row, 'afterExactNativeRestoration')
      check(
        row,
        'Restored inspection retains actual settled backend evidence and no mounted fixture canvas',
        restored.restored === true &&
          restored.unmounted &&
          restored.canvases === 0 &&
          restored.native.length === value.native.length &&
          restored.native.every(
            (record) => settled(record) && record.backend === actualBackend
          ),
        { snapshot: 'afterExactNativeRestoration' }
      )
      if (entry.type === 'svelte-lazy')
        check(
          row,
          'Finally leaves neither the observed Canvas wrapper nor its independent intersection observer mounted',
          !restored.lazy.wrapperConnected && !restored.lazy.observing,
          { snapshot: 'afterExactNativeRestoration' }
        )
      if (row.completed) {
        const observed = Object.values(row.snapshots).findLast(
          (snapshot) => snapshot !== restored
        )
        check(
          row,
          'Finally introduces no unasserted late public lifecycle or error callbacks',
          observed &&
            JSON.stringify(restored.events) ===
              JSON.stringify(observed.events) &&
            JSON.stringify(restored.errors) ===
              JSON.stringify(observed.errors) &&
            (restored.trace === undefined ||
              JSON.stringify(restored.trace) ===
                JSON.stringify(observed.trace)),
          { snapshot: 'afterExactNativeRestoration' }
        )
      }
    } catch (error) {
      failure(row, 'finally-native-cleanup', error)
      try {
        await take(tab, row, 'cleanupFailureBoundary')
      } catch (snapshotError) {
        failure(row, 'finally-cleanup-snapshot', snapshotError)
      }
    }
  }

  for (const entry of selected) {
    const url = new URL(entry.entry, base)
    for (const [name, value] of Object.entries(entry.query))
      url.searchParams.set(name, value)
    url.searchParams.set('backend', preference)
    const row = {
      name: entry.name,
      status: 'failed',
      executed: false,
      completed: false,
      api: entry.api,
      url: url.href,
      checks: [],
      snapshots: {},
      errors: [],
      pageErrors: [],
      consoleErrors: [],
      consoleWarnings: [],
      consoleMessages: [],
      failedResponses: [],
      failedRequests: [],
    }
    report.cases.push(row)
    let tab
    try {
      tab = await context.newPage()
      owned.add(tab)
      tab.on('pageerror', (error) => row.pageErrors.push(errorRecord(error)))
      tab.on('crash', () =>
        row.pageErrors.push({
          name: 'PageCrash',
          message: 'Owned qualification page crashed',
        })
      )
      tab.on('console', (message) => {
        const value = {
          type: message.type(),
          text: message.text(),
          location: message.location(),
        }
        row.consoleMessages.push(value)
        if (value.type === 'error') row.consoleErrors.push(value)
        if (value.type === 'warning' || value.type === 'warn')
          row.consoleWarnings.push(value)
      })
      tab.on('response', (response) => {
        if (response.status() >= 400)
          row.failedResponses.push({
            status: response.status(),
            statusText: response.statusText(),
            url: response.url(),
          })
      })
      tab.on('requestfailed', (request) =>
        row.failedRequests.push({
          url: request.url(),
          method: request.method(),
          resourceType: request.resourceType(),
          failure: request.failure(),
        })
      )
      tab.setDefaultTimeout(timeoutMs)
      await bounded(
        tab.setViewportSize({ width: 1280, height: 1000 }),
        'set owned qualification viewport'
      )
      await tab.goto(url.href, {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      })
      await until(
        tab,
        ({ api }) => {
          const shared = window.__ownedSourceRetirementProbe
          const target = window[api]
          return (
            shared &&
            target &&
            [
              'snapshot',
              'switchToB',
              'remove',
              'releaseInit',
              'releaseDispose',
              'cleanup',
            ].every((method) => typeof shared[method] === 'function') &&
            typeof target.snapshot === 'function'
          )
        },
        { api: entry.api }
      )
      row.executed = true
      const loaded = await take(tab, row, 'fixtureLoaded')
      check(
        row,
        'Actual fixture snapshot identifies the requested framework and scenario mode',
        loaded.framework === framework && loaded.mode === entry.query.mode,
        { snapshot: 'fixtureLoaded' }
      )
      const environment = await bounded(
        tab.evaluate(() => ({
          title: document.title,
          lang: document.documentElement.lang,
          viewport:
            document.querySelector('meta[name="viewport"]')?.content ?? null,
          hasDeclaredIcon: Boolean(
            document.querySelector('link[rel~="icon"][href="data:,"]')
          ),
          href: location.href,
        })),
        'inspect real fixture document'
      )
      row.document = environment
      check(
        row,
        'Dedicated generated fixture document is served with its declared metadata',
        environment.href === url.href &&
          Boolean(environment.title.trim()) &&
          Boolean(environment.lang) &&
          Boolean(environment.viewport) &&
          environment.hasDeclaredIcon,
        environment
      )
      if (entry.type === 'source') await runSource(tab, row, entry)
      else if (entry.type === 'svelte') await runSvelte(tab, row)
      else if (entry.type === 'svelte-lazy')
        await runSvelteLazy(tab, row, entry)
      else if (entry.type === 'react') await runReact(tab, row)
      else await runVue(tab, row, entry)
      row.completed = true
    } catch (error) {
      failure(row, 'scenario', error)
      if (tab && !tab.isClosed()) {
        try {
          await take(tab, row, 'failureBoundary')
        } catch (snapshotError) {
          failure(row, 'failure-snapshot', snapshotError)
        }
      }
    } finally {
      if (tab) {
        try {
          await cleanup(tab, row, entry)
        } catch (error) {
          failure(row, 'finally', error)
        } finally {
          try {
            await bounded(tab.close(), 'close owned qualification page')
          } catch (error) {
            failure(row, 'finally-close', error)
          }
          row.closed = tab.isClosed()
          if (row.closed) owned.delete(tab)
          check(
            row,
            'Only the owned case page is closed after cleanup',
            row.closed
          )
        }
      }
      check(
        row,
        'No unfiltered runtime, console, failed HTTP response or failed request errors',
        row.pageErrors.length === 0 &&
          row.consoleErrors.length === 0 &&
          row.failedResponses.length === 0 &&
          row.failedRequests.length === 0,
        {
          pageErrors: row.pageErrors,
          consoleErrors: row.consoleErrors,
          failedResponses: row.failedResponses,
          failedRequests: row.failedRequests,
        }
      )
      row.status =
        row.executed &&
        row.completed &&
        row.errors.length === 0 &&
        row.checks.every((value) => value.ok)
          ? 'passed'
          : 'failed'
    }
  }
  report.provenance.inspectedBackends = [...inspectedBackends]
  report.provenance.caller = {
    beforeURL: callerURL.slice(0, 2048),
    afterURL: page.url().slice(0, 2048),
    closed: page.isClosed(),
    remainingOwnedPages: owned.size,
  }
  if (page.isClosed() || page.url() !== callerURL || owned.size !== 0)
    report.failures.push({
      case: 'caller-ownership',
      check:
        'Caller page/context must remain unchanged and every qualifier-owned page must close',
      evidence: report.provenance.caller,
    })
  const allSelectedExecuted = selected.every((entry) =>
    report.cases.some(
      (row) =>
        row.name === entry.name &&
        row.executed &&
        row.completed &&
        row.status === 'passed'
    )
  )
  if (!allSelectedExecuted)
    report.failures.push({
      case: 'coverage',
      check: 'Every selected named case must execute completely and pass',
    })
  report.status =
    allSelectedExecuted && report.failures.length === 0 ? 'passed' : 'failed'
  return report
}

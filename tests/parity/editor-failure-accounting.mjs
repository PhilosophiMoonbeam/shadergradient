import { qualifyFramerEditorContracts } from './editor-framer.mjs'
import { qualifyFigmaEditorContracts } from './editor-figma.mjs'

// Keep the exported function self-contained for the parent's real-page CLI runner.
export async function qualifyEditorFailureAccounting(page, options = {}) {
  const timeoutMs = options.timeoutMs ?? 30000
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000)
    throw new Error('timeoutMs must be between 1 and 120000')
  const baseURL = new URL(options.baseURL ?? 'http://127.0.0.1:5204/')
  const context = page.context()
  const originalURL = page.url()
  const originalPages = context.pages()
  const owned = new Set()
  const pending = new Set()
  const children = []
  const report = {
    schemaVersion: 1,
    status: 'failed',
    scope: 'actual-editor-helper-failure-accounting',
    checks: [],
    failures: [],
    ownership: {
      openOwnedPages: 0,
      pendingAcquisitions: 0,
      pendingOperations: 0,
      cleanupStatus: 'pending',
      callerPreserved: false,
    },
  }
  const message = (cause) => String(cause?.stack ?? cause).slice(0, 6000)
  const track = (operation) => {
    pending.add(operation)
    operation.then(
      () => pending.delete(operation),
      () => pending.delete(operation)
    )
    return operation
  }
  async function bounded(label, action, milliseconds, interrupt) {
    const operation = track(Promise.resolve().then(action))
    let timer
    try {
      return await Promise.race([
        operation,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            const cause = new Error('Failure-accounting deadline: ' + label)
            if (interrupt) interrupt(cause)
            reject(cause)
          }, milliseconds)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  function preservation(before = originalPages) {
    const after = context.pages()
    return {
      callerOpen: !page.isClosed(),
      callerURLBefore: originalURL,
      callerURLAfter: page.url(),
      callerURLPreserved: page.url() === originalURL,
      callerIdentityPreserved:
        page.context() === context && after.includes(page),
      originalPagesPreserved: before.every((created) =>
        after.includes(created)
      ),
      noExtraPages: after.every((created) => before.includes(created)),
      beforePageCount: before.length,
      afterPageCount: after.length,
    }
  }
  const preserved = (value) =>
    value.callerOpen &&
    value.callerURLPreserved &&
    value.callerIdentityPreserved &&
    value.originalPagesPreserved &&
    value.noExtraPages
  const cases = [
    {
      name: 'Figma pre-aborted false reason',
      editor: 'figma',
      mode: 'pre-aborted',
      reason: false,
      qualify: qualifyFigmaEditorContracts,
    },
    {
      name: 'Figma acquisition-time zero reason',
      editor: 'figma',
      mode: 'acquisition-abort',
      reason: 0,
      qualify: qualifyFigmaEditorContracts,
    },
    {
      name: 'Framer unresolved consumer callback',
      editor: 'framer',
      mode: 'callback-abort',
      reason: new Error('Controlled Framer consumer callback interruption'),
      qualify: qualifyFramerEditorContracts,
    },
  ]
  for (const scenario of cases) {
    if (options.signal?.aborted) {
      report.failures.push(
        'Outer interruption: ' + message(options.signal.reason)
      )
      break
    }
    const editorURL = new URL(baseURL.href)
    editorURL.searchParams.set('editor', scenario.editor)
    const beforePages = context.pages()
    const controller = new AbortController()
    const acquired = new Set()
    const errors = []
    let child
    let childPromise
    let childSettled = false
    let atReturn
    let acquisitionAbortEntered = false
    let callbackEntered = false
    let callbackSettled = false
    let callbackPromise
    let releaseCallback
    let firstNativeOutcome
    let listenerInstalled = false
    const onPage = (created) => {
      if (beforePages.includes(created)) return
      acquired.add(created)
      owned.add(created)
      if (scenario.mode === 'acquisition-abort' && !acquisitionAbortEntered) {
        acquisitionAbortEntered = true
        controller.abort(scenario.reason)
      }
    }
    const interrupt = (cause) => controller.abort(cause)
    const onOuterAbort = () =>
      interrupt(
        options.signal.reason ?? new Error('Outer qualification aborted')
      )
    const childOptions = {
      baseURL: editorURL.href,
      timeoutMs,
      signal: controller.signal,
    }
    if (scenario.mode === 'pre-aborted') controller.abort(scenario.reason)
    if (scenario.mode === 'callback-abort')
      childOptions.onOutcome = (outcome) => {
        if (
          callbackEntered ||
          !outcome.passed ||
          !outcome.evidence?.observation
        )
          return
        firstNativeOutcome = outcome
        callbackEntered = true
        controller.abort(scenario.reason)
        callbackPromise = track(
          new Promise((resolve) => {
            releaseCallback = resolve
          })
        )
        callbackPromise.then(() => {
          callbackSettled = true
        })
        return callbackPromise
      }
    try {
      // Install synchronously, before either real helper can call context.newPage().
      context.on('page', onPage)
      listenerInstalled = true
      if (options.signal) {
        options.signal.addEventListener('abort', onOuterAbort, { once: true })
        if (options.signal.aborted) onOuterAbort()
      }
      childPromise = Promise.resolve().then(() =>
        scenario.qualify(page, childOptions)
      )
      childPromise.then(
        (value) => {
          child = value
          childSettled = true
        },
        () => {
          childSettled = true
        }
      )
      child = await bounded(
        scenario.name,
        () => childPromise,
        timeoutMs + 15000,
        interrupt
      )
      atReturn = {
        preservation: preservation(beforePages),
        acquiredPages: acquired.size,
        openAcquiredPages: [...acquired].filter(
          (created) => !created.isClosed()
        ).length,
        callbackUnsettled: callbackEntered && !callbackSettled,
      }
    } catch (cause) {
      errors.push(message(cause))
    } finally {
      try {
        // The child must report its unresolved callback before the test releases it.
        if (releaseCallback) {
          releaseCallback()
          try {
            await bounded(
              'Settle controlled consumer callback',
              () => callbackPromise,
              5000
            )
          } catch (cause) {
            errors.push(message(cause))
          }
        }
        if (childPromise && !childSettled) {
          interrupt(new Error('Retiring interrupted failure-accounting child'))
          try {
            await bounded('Settle real child helper', () => childPromise, 15000)
          } catch (cause) {
            errors.push(message(cause))
          }
        }
        // Preserve the child's at-return evidence even if a regression leaked a page.
        for (const created of acquired) {
          if (created.isClosed()) continue
          try {
            await bounded(
              'Retire observed child-owned page',
              () => created.close({ runBeforeUnload: false }),
              5000
            )
          } catch (cause) {
            errors.push(message(cause))
          }
        }
      } finally {
        if (listenerInstalled) context.off('page', onPage)
        if (options.signal)
          options.signal.removeEventListener('abort', onOuterAbort)
      }
    }
    children.push({ report: child, settled: childSettled })
    const ownership = child?.ownership
    const afterCleanup = preservation(beforePages)
    const assertions = {
      returnedFailureReport: child?.status === 'failed',
      callerAndPagesPreservedAtReturn:
        Boolean(atReturn) && preserved(atReturn.preservation),
      noOwnedPagesAtReturn:
        ownership?.openOwnedPages === 0 && atReturn?.openAcquiredPages === 0,
      noPendingAcquisitionsAtReturn: ownership?.pendingAcquisitions === 0,
      callerAndPagesPreservedAfterCleanup: preserved(afterCleanup),
      childSettled,
      noUnexpectedErrors: errors.length === 0,
    }
    if (scenario.editor === 'figma') {
      const expected = String(scenario.reason)
      const firstCause = child?.checks?.find(
        (outcome) => outcome.evidence?.firstCause !== undefined
      )?.evidence.firstCause
      Object.assign(assertions, {
        explicitFirstCausePreserved:
          controller.signal.reason === scenario.reason &&
          child?.failures?.[0] === expected &&
          firstCause === expected,
        noPendingOperationsAtReturn: ownership?.pendingOperations === 0,
        cleanupCompleteAtReturn: ownership?.cleanupStatus === 'complete',
      })
      if (scenario.mode === 'acquisition-abort')
        assertions.abortedOnActualPageAcquisition =
          acquisitionAbortEntered && acquired.size === 1
    } else {
      const evidence = firstNativeOutcome?.evidence
      const native = evidence?.observation
      Object.assign(assertions, {
        reachedActualProductAndNativeCheck:
          firstNativeOutcome?.passed === true &&
          evidence?.source === 'same-window' &&
          evidence?.origin === editorURL.origin &&
          evidence?.payload?.message === 'ADD_TO_CANVAS' &&
          typeof evidence?.payload?.color1 === 'string' &&
          native?.backend === 'webgl2' &&
          native?.completedFrames > 0 &&
          native?.width > 0 &&
          native?.height > 0 &&
          Number.isFinite(native?.actualTime) &&
          Array.isArray(native?.errors) &&
          native.errors.length === 0,
        explicitFirstCausePreserved:
          controller.signal.reason === scenario.reason &&
          child?.failures?.[0] === message(scenario.reason),
        unresolvedCallbackTruthfullyReported:
          callbackEntered &&
          atReturn?.callbackUnsettled === true &&
          ownership?.pendingOperations > 0 &&
          ownership?.cleanupStatus === 'incomplete',
        controlledCallbackReleasedAndSettled: callbackSettled,
        oneActualOwnedPageAcquired: acquired.size === 1,
      })
    }
    const outcome = {
      name: scenario.name,
      passed: Object.values(assertions).every((value) => value === true),
      evidence: {
        editorURL: editorURL.href,
        assertions,
        expectedFailure: child ?? null,
        firstNativeOutcome: firstNativeOutcome ?? null,
        atReturn: atReturn ?? null,
        afterCleanup,
        errors,
      },
    }
    report.checks.push(outcome)
    for (const [name, passed] of Object.entries(assertions))
      if (!passed) report.failures.push(scenario.name + ': ' + name)
    if (options.onOutcome)
      try {
        await bounded(
          'Publish outer regression assertion',
          () => options.onOutcome(outcome),
          5000
        )
      } catch (cause) {
        report.failures.push('Outer assertion publication: ' + message(cause))
      }
    if (!childSettled) break
  }
  const finalPreservation = preservation()
  report.ownership = {
    openOwnedPages: [...owned].filter((created) => !created.isClosed()).length,
    pendingAcquisitions: children.reduce(
      (total, child) =>
        total +
        (child.report?.ownership?.pendingAcquisitions ??
          (child.settled ? 0 : 1)),
      0
    ),
    pendingOperations: pending.size,
    cleanupStatus: 'incomplete',
    callerPreserved: preserved(finalPreservation),
    preservation: finalPreservation,
  }
  if (
    report.ownership.openOwnedPages === 0 &&
    report.ownership.pendingAcquisitions === 0 &&
    report.ownership.pendingOperations === 0 &&
    children.every((child) => child.settled) &&
    report.ownership.callerPreserved
  )
    report.ownership.cleanupStatus = 'complete'
  if (report.ownership.cleanupStatus !== 'complete')
    report.failures.push('Outer regression resource cleanup incomplete')
  if (
    report.checks.length === cases.length &&
    report.failures.length === 0 &&
    report.ownership.cleanupStatus === 'complete'
  )
    report.status = 'passed'
  return report
}

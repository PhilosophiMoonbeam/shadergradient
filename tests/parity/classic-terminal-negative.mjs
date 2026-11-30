import { qualifyClassicHostOwnership } from './classic-host-ownership-qualify.mjs'

// Node/Playwright helper: this import deliberately uses the real qualifier. A
// Function.toString() caller must also transport that imported function explicitly.
export async function qualifyClassicTerminalNegative(
  page,
  { framework, baseURL, timeoutMs = 30000 } = {}
) {
  if (
    !['react', 'vue', 'svelte'].includes(framework) ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1000 ||
    timeoutMs > 120000
  )
    throw Error(
      'framework and timeoutMs must satisfy the classic qualifier contract'
    )
  const callerContext = page.context(),
    callerURL = page.url(),
    callerPages = callerContext.pages(),
    browser = callerContext.browser()
  if (!browser) throw Error('An existing Playwright browser is required')
  const callerContexts = browser.contexts()
  const proof = {
    schemaVersion: 1,
    qualification: 'shadergradient-od5.7.6-classic-terminal-negative',
    framework,
    status: 'running',
    qualifierRejected: false,
    qualifier: null,
    probe: null,
    checks: [],
    failures: [],
    cleanup: [],
  }
  const receipts = []
  let context,
    acquisition,
    closing = false
  const message = (error) => String(error?.message ?? error).slice(0, 3000)
  function check(name, passed) {
    proof.checks.push({ name, status: passed ? 'passed' : 'failed' })
    if (!passed) proof.failures.push({ stage: 'negative-proof', message: name })
  }
  async function bounded(promise, label, duration = timeoutMs) {
    let timer
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(Error('Timed out: ' + label)),
            duration
          )
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
  try {
    const url = new URL(baseURL ?? callerURL)
    if (!['http:', 'https:'].includes(url.protocol))
      throw Error('HTTP(S) prepared fixture baseURL required')
    // Register late-acquisition cleanup before awaiting a bounded acquisition.
    acquisition = browser.newContext()
    acquisition
      .then(async (created) => {
        context = created
        if (closing) await created.close()
      })
      .catch((error) => {
        if (closing)
          proof.failures.push({
            stage: 'owned-context-acquisition',
            message: message(error),
          })
      })
    context = await bounded(acquisition, 'create isolated negative context')
    context.setDefaultTimeout(timeoutMs)
    await bounded(
      context.exposeBinding(
        '__classicTerminalNegativeReceipt',
        ({ frame, page: tab }, value) => {
          if (frame !== tab.mainFrame() || receipts.length >= 2)
            throw Error('Unexpected classic negative receipt')
          receipts.push(value)
        }
      ),
      'install negative receipt binding'
    )
    await bounded(
      context.addInitScript(() => {
        if (window !== window.top) return
        const hostKey = '__classicHost',
          probeKey = '__classicTerminalNegativeProbe'
        if (Object.hasOwn(window, hostKey) || Object.hasOwn(window, probeKey))
          throw Error(
            'Classic negative bootstrap requires a pristine owned document'
          )
        let api,
          publicRenderer,
          createDescriptor,
          restoreDescriptor,
          createWrapper,
          restoreWrapper,
          released = false
        const receipt = {
          phase: 'final-restore-after-caller-retirement',
          renderer: null,
          actualWebGLRenderer: false,
          actualWebGL2Context: false,
          attempted: false,
          returned: false,
          disposeError: null,
          probeError: null,
          before: null,
          after: null,
          apiDescriptorsRestored: false,
          globalHostDescriptorRestored: false,
          probeDescriptorRestored: false,
          remainingStrongRendererReferences: null,
        }
        const message = (error) =>
          String(error?.message ?? error).slice(0, 3000)
        const counters = (state) => ({
          renderer: state.native.renderer,
          retired: state.retired,
          restored: state.restored,
          disposeCalls: state.native.disposeCalls,
          disposeReturns: state.native.disposeReturns,
          disposeSettled: state.native.disposeSettled,
          disposeThrew: state.native.disposeThrew,
          disposeRejected: state.native.disposeRejected,
        })
        const descriptorEqual = (left, right) =>
          Boolean(left && right) &&
          [
            'configurable',
            'enumerable',
            'writable',
            'value',
            'get',
            'set',
          ].every((key) => left[key] === right[key])
        function probe_restore() {
          if (released) return structuredClone(receipt)
          released = true
          try {
            let descriptorsRestored = true
            if (api) {
              for (const [key, original, wrapper] of [
                ['createRenderer', createDescriptor, createWrapper],
                ['restore', restoreDescriptor, restoreWrapper],
              ]) {
                if (!original) continue
                const current = Object.getOwnPropertyDescriptor(api, key)
                if (current?.value === wrapper)
                  Object.defineProperty(api, key, original)
                descriptorsRestored &&= descriptorEqual(
                  Object.getOwnPropertyDescriptor(api, key),
                  original
                )
              }
              const global = Object.getOwnPropertyDescriptor(window, hostKey)
              receipt.globalHostDescriptorRestored =
                global?.value === api &&
                global.configurable === true &&
                global.enumerable === true &&
                global.writable === true
            } else {
              if (
                Object.getOwnPropertyDescriptor(window, hostKey)?.set ===
                install
              )
                Reflect.deleteProperty(window, hostKey)
              receipt.globalHostDescriptorRestored = !Object.hasOwn(
                window,
                hostKey
              )
            }
            receipt.apiDescriptorsRestored = descriptorsRestored
            if (
              Object.getOwnPropertyDescriptor(window, probeKey)?.value === probe
            )
              Reflect.deleteProperty(window, probeKey)
            receipt.probeDescriptorRestored = !Object.hasOwn(window, probeKey)
          } finally {
            publicRenderer = undefined
            api = undefined
            createDescriptor = undefined
            restoreDescriptor = undefined
            createWrapper = undefined
            restoreWrapper = undefined
            receipt.remainingStrongRendererReferences = Number(
              publicRenderer !== undefined
            )
          }
          return structuredClone(receipt)
        }
        const probe = { restore: probe_restore }
        Object.defineProperty(window, probeKey, {
          value: probe,
          configurable: true,
        })
        function install(value) {
          // Restore normal assignment semantics immediately; no global API proxy.
          Object.defineProperty(window, hostKey, {
            value,
            configurable: true,
            enumerable: true,
            writable: true,
          })
          api = value
          createDescriptor = Object.getOwnPropertyDescriptor(
            api,
            'createRenderer'
          )
          restoreDescriptor = Object.getOwnPropertyDescriptor(api, 'restore')
          for (const descriptor of [createDescriptor, restoreDescriptor])
            if (
              !descriptor ||
              typeof descriptor.value !== 'function' ||
              (!descriptor.configurable && !descriptor.writable)
            )
              throw Error('Actual classic fixture public API cannot be wrapped')
          createWrapper = function (...args) {
            if (publicRenderer)
              throw Error('Classic negative owns one renderer reference')
            publicRenderer = Reflect.apply(createDescriptor.value, this, args)
            receipt.renderer = api.snapshot().native.renderer
            receipt.actualWebGLRenderer =
              publicRenderer.isWebGLRenderer === true
            receipt.actualWebGL2Context =
              typeof WebGL2RenderingContext === 'function' &&
              publicRenderer.getContext() instanceof WebGL2RenderingContext
            return publicRenderer
          }
          restoreWrapper = async function (...args) {
            let result
            try {
              const before = api.snapshot()
              receipt.before = counters(before)
              if (
                !publicRenderer ||
                !before.retired ||
                before.restored ||
                before.native.renderer !== receipt.renderer ||
                before.native.disposeCalls !== 1 ||
                before.native.disposeReturns !== 1 ||
                before.native.disposeSettled !== 1 ||
                before.native.disposeThrew !== 0 ||
                before.native.disposeRejected !== 0
              )
                throw Error(
                  'Late duplicate requires an already fulfilled first native retirement'
                )
              receipt.attempted = true
              try {
                // This is the actual createRenderer return value. Its existing
                // fixture observer forwards to the original native OWN method.
                await publicRenderer.dispose()
                receipt.returned = true
              } catch (error) {
                receipt.disposeError = message(error)
              }
            } catch (error) {
              receipt.probeError = message(error)
            } finally {
              try {
                result = await Reflect.apply(
                  restoreDescriptor.value,
                  this,
                  args
                )
                receipt.after = counters(result)
              } finally {
                // Release our sole extra strong renderer reference even when
                // disposal or descriptor restoration failed. Publish only data.
                const evidence = probe_restore()
                await window.__classicTerminalNegativeReceipt(evidence)
              }
            }
            return result
          }
          Object.defineProperty(api, 'createRenderer', {
            ...createDescriptor,
            value: createWrapper,
          })
          Object.defineProperty(api, 'restore', {
            ...restoreDescriptor,
            value: restoreWrapper,
          })
        }
        Object.defineProperty(window, hostKey, {
          configurable: true,
          enumerable: true,
          set: install,
        })
      }),
      'install actual public renderer interception'
    )
    const seed = await bounded(context.newPage(), 'create owned seed page')
    proof.qualifier = await bounded(
      qualifyClassicHostOwnership(seed, {
        framework,
        baseURL: url.href,
        timeoutMs,
      }),
      'actual classic ownership qualification',
      timeoutMs * 4
    )
    proof.probe = receipts.length === 1 ? receipts[0] : null
    const report = proof.qualifier,
      probe = proof.probe,
      terminal = report.terminal?.snapshot,
      retirement = report.cleanup.find(
        (row) => row.operation === 'await caller retirement'
      )?.evidence
    proof.qualifierRejected =
      report.status === 'failed' &&
      report.firstFailure?.stage === 'terminal-ownership'
    check(
      'real schema-2 qualifier rejects the final ownership sample',
      report.schemaVersion === 2 &&
        report.framework === framework &&
        proof.qualifierRejected
    )
    check(
      'all earlier product and caller-retirement checks passed',
      report.checks.some((row) => row.stage === 'caller-retirement') &&
        report.checks
          .filter((row) => row.stage !== 'terminal-ownership')
          .every((row) => row.status === 'passed')
    )
    check(
      'the failed check is the final native exact-once ownership assertion',
      report.checks.some(
        (row) =>
          row.stage === 'terminal-ownership' &&
          row.status === 'failed' &&
          row.name ===
            'original host disposal is reached and fulfilled exactly once only after explicit caller retirement'
      )
    )
    check(
      'no unrelated qualifier failure or owned-page cleanup failure is accepted',
      report.failures.length > 0 &&
        report.failures.every(
          (row) =>
            ['terminal-ownership', 'descriptor-restoration'].includes(
              row.stage
            ) && row.message === report.firstFailure.message
        ) &&
        report.cleanup.some(
          (row) => row.operation === 'close owned page' && row.closed === true
        )
    )
    check(
      'earlier actual retirement sample still has exactly one fulfilled original call',
      retirement?.native.disposeCalls === 1 &&
        retirement.native.disposeReturns === 1 &&
        retirement.native.disposeSettled === 1 &&
        retirement.native.disposeThrew === 0 &&
        retirement.native.disposeRejected === 0
    )
    check(
      'post-restoration actual original calls/returns/settlements are two',
      report.terminal?.phase === 'post-restoration-before-owned-page-close' &&
        terminal?.restored === true &&
        terminal.native.disposeCalls === 2 &&
        terminal.native.disposeReturns === 2 &&
        terminal.native.disposeSettled === 2 &&
        terminal.native.disposeThrew === 0 &&
        terminal.native.disposeRejected === 0
    )
    check(
      'only the intentional duplicate changed native retirement observations',
      Boolean(terminal && retirement) &&
        same(
          {
            ...terminal.native,
            disposeCalls: retirement.native.disposeCalls,
            disposeReturns: retirement.native.disposeReturns,
            disposeSettled: retirement.native.disposeSettled,
          },
          retirement.native
        ) &&
        [
          'resources',
          'retirementBoundary',
          'callbackFailures',
          'liveSDKMeshes',
        ].every((key) => same(terminal[key], retirement[key]))
    )
    check(
      'the genuine createRenderer return value was disposed only at final restore',
      receipts.length === 1 &&
        probe?.phase === 'final-restore-after-caller-retirement' &&
        probe.actualWebGLRenderer === true &&
        probe.actualWebGL2Context === true &&
        probe.renderer === terminal?.native.renderer &&
        probe.attempted === true &&
        probe.returned === true &&
        probe.disposeError === null &&
        probe.probeError === null &&
        probe.before?.disposeCalls === 1 &&
        probe.before.restored === false &&
        probe.after?.disposeCalls === 2 &&
        probe.after.restored === true
    )
    check(
      'actual native descriptors and probe descriptors restore without retained renderer references',
      Array.isArray(terminal?.restorations) &&
        terminal.restorations.length > 0 &&
        terminal.restorations.every((row) => row.restored === true) &&
        [
          'host-renderer.dispose',
          'host-renderer.forceContextLoss',
          'host-renderer.render',
        ].every((label) =>
          terminal.restorations.some((row) => row.label === label)
        ) &&
        probe?.apiDescriptorsRestored === true &&
        probe.globalHostDescriptorRestored === true &&
        probe.probeDescriptorRestored === true &&
        probe.remainingStrongRendererReferences === 0
    )
    check(
      'no unrelated GL, fixture or browser failure is accepted as negative success',
      terminal?.errors.length === 0 &&
        report.pageErrors.length === 0 &&
        !report.console.some((row) => row.type === 'error') &&
        report.capabilities.some(
          (row) =>
            row.name === 'actual WebGL2 context' && row.status === 'available'
        )
    )
  } catch (error) {
    proof.failures.push({ stage: 'negative-probe', message: message(error) })
  } finally {
    closing = true
    if (context) {
      for (const tab of context.pages()) {
        if (tab.isClosed()) continue
        try {
          const evidence = await bounded(
            tab.evaluate(async () => {
              let evidence
              try {
                const api = window.__classicHost
                if (api && !api.snapshot().retired) await api.retire()
                if (api && !api.snapshot().restored) await api.restore()
              } finally {
                evidence =
                  window.__classicTerminalNegativeProbe?.restore() ?? null
              }
              return evidence
            }),
            'release owned negative bootstrap'
          )
          proof.cleanup.push({ operation: 'restore owned bootstrap', evidence })
          check(
            'remaining owned document bootstrap releases its renderer reference',
            evidence?.remainingStrongRendererReferences === 0 &&
              evidence.apiDescriptorsRestored === true &&
              evidence.globalHostDescriptorRestored === true &&
              evidence.probeDescriptorRestored === true
          )
        } catch (error) {
          proof.failures.push({
            stage: 'probe-restoration',
            message: message(error),
          })
        }
      }
      try {
        const pages = context.pages()
        await bounded(context.close(), 'close owned negative context')
        const closed =
          !browser.contexts().includes(context) &&
          pages.every((tab) => tab.isClosed())
        proof.cleanup.push({ operation: 'close owned context', closed })
        check('only the newly owned context and its pages are closed', closed)
      } catch (error) {
        proof.failures.push({
          stage: 'owned-context-cleanup',
          message: message(error),
        })
      }
    }
    check(
      'caller browser, context, page and unrelated existing contexts/pages survive',
      browser.isConnected() &&
        !page.isClosed() &&
        page.context() === callerContext &&
        page.url() === callerURL &&
        callerContext.pages().length === callerPages.length &&
        callerPages.every((tab) => callerContext.pages().includes(tab)) &&
        callerPages.every((tab) => !tab.isClosed()) &&
        callerContexts.every((existing) =>
          browser.contexts().includes(existing)
        )
    )
  }
  proof.status =
    proof.failures.length === 0 && proof.qualifierRejected ? 'passed' : 'failed'
  return proof
}

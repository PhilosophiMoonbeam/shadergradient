// Parent-run against prepareClassicHostOwnershipFixture output. Importing does
// nothing. All helpers are nested for direct Function.toString() CLI transport.
export async function qualifyClassicHostOwnership(
  page,
  { baseURL, framework, timeoutMs = 30000 } = {}
) {
  const report = {
    schemaVersion: 2,
    qualification: 'shadergradient-od5.7.6-classic-host-ownership',
    status: 'running',
    framework,
    checks: [],
    captures: [],
    failures: [],
    firstFailure: null,
    capabilities: [],
    cleanup: [],
    terminal: null,
    console: [],
    consoleErrorCount: 0,
    pageErrorCount: 0,
    scheduledFailure: null,
    fogPairs: [],
    pageErrors: [],
    provenance: {
      native:
        'Original own WebGLRenderer methods before framework/SDK mounting; real GL calls and synchronous default-framebuffer sibling readPixels crops',
      failure:
        'Direct native HOST_CALLBACK_RENDER_FAILURE is CONTROL only. SCHEDULED_HOST_CALLBACK_RENDER_FAILURE runs on the supported framework custom-render callback; the caller catches the same native Error, holds failed/not-ready, then explicitly recovers to a completed sibling frame.',
      hardwareClaim: false,
      terminalPolicyVersion: 1,
      callerRetirementForceLossCalls: framework === 'svelte' ? 0 : 1,
      limitations: [
        'Scoped disposal/callback observations are not universal GPU leak proof.',
        'React root is preserved managed composition, not modern mesh-only external. Its camera pose may legitimately change while mounted.',
        'Repaired Vue root under native Tres is implicitly external; native Svelte uses explicit external under Threlte.',
        'No HDR/platform loss/compile/SDK initialization failure is claimed by the caller callback failure.',
        'Rendered SDK geometry/material inventory is not an inventory of unobserved allocations.',
        'Render attribution covers actual native renderer entries on the exercised host, not unobserved dependency housekeeping callbacks.',
      ],
    },
  }
  const message = (error) => String(error?.message ?? error).slice(0, 3000)
  function fail(stage, error, evidence = null) {
    const value = { stage, message: message(error), evidence }
    report.failures.push(value)
    report.firstFailure ??= value
    return value
  }
  function check(stage, name, passed, evidence = null) {
    const row = { stage, name, status: passed ? 'passed' : 'failed', evidence }
    report.checks.push(row)
    if (!passed) {
      fail(stage, name, evidence)
      throw Error(name)
    }
  }
  if (
    !['react', 'svelte', 'vue'].includes(framework) ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1000 ||
    timeoutMs > 120000
  ) {
    fail(
      'options',
      'framework must be react/svelte/vue and timeoutMs an integer in 1000..120000'
    )
    report.status = 'failed'
    return report
  }
  let url, callerURL, context
  try {
    callerURL = page.url()
    context = page.context()
    url = new URL(baseURL ?? callerURL)
    if (!['http:', 'https:'].includes(url.protocol))
      throw Error('HTTP(S) prepared fixture baseURL required')
    url.search = ''
    url.hash = ''
    if (!url.pathname.endsWith('/')) url.pathname += '/'
  } catch (error) {
    fail('options', error)
    report.status = 'failed'
    return report
  }
  const callerPages = context.pages(),
    owned = new Set()
  let tab,
    last,
    stage = 'bootstrap',
    capabilityUnavailable = false,
    completed = false,
    retirementSnapshot
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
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
  const snap = () =>
    bounded(
      tab.evaluate(() => window.__classicHost?.snapshot() ?? null),
      'native snapshot'
    )
  const op = (method, ...args) =>
    bounded(
      tab.evaluate(
        ({ method, args }) => {
          const api = window.__classicHost
          if (!api || typeof api[method] !== 'function')
            throw Error('Missing classic fixture operation: ' + method)
          return api[method](...args)
        },
        { method, args }
      ),
      method
    )
  async function until(predicate, label) {
    const deadline = Date.now() + timeoutMs
    do {
      last = await snap()
      if (last?.errors?.length)
        throw Error('Fixture errors: ' + JSON.stringify(last.errors))
      if (report.pageErrorCount)
        throw Error('Unexpected browser pageerror: ' + report.pageErrors[0])
      if (report.consoleErrorCount)
        throw Error(
          'Unexpected browser console error: ' + report.consoleErrorCount
        )
      if (last && predicate(last)) return last
      await tab.waitForTimeout(25)
    } while (Date.now() < deadline)
    throw Error('Timed out observing ' + label)
  }
  function hostResources(s) {
    return s.resources.filter((row) => row.role.startsWith('host-'))
  }
  function sdkResources(s) {
    return s.resources.filter(
      (row) => row.role === 'sdk-geometry' || row.role === 'sdk-material'
    )
  }
  function hostIntact(s, name) {
    check(
      name,
      'all post-bind native render entries belong to exactly one caller framework scheduler dispatch (except the explicit CONTROL)',
      s.scheduler?.authority === 'framework-custom-render-callback' &&
        s.scheduler.enabled === true &&
        s.scheduler.outsideDispatchEntries === 0 &&
        s.scheduler.multipleEntryDispatches === 0 &&
        s.scheduler.retiredCallbacks === 0 &&
        s.scheduler.controlEntries === s.callbackFailures.length,
      s.scheduler
    )
    check(
      name,
      'actual host observer is installed before SDK work',
      s.native.observerInstalled === true &&
        s.native.webgl2 === true &&
        ['dispose', 'forceContextLoss', 'render'].every(
          (method) =>
            s.native.originalMethods[method]?.own === true &&
            Number.isInteger(s.native.originalMethods[method].id)
        ),
      s.native.originalMethods
    )
    check(
      name,
      'original host dispose/forceContextLoss remain measured zero before caller retirement',
      s.native.disposeCalls === 0 &&
        s.native.disposeSettled === 0 &&
        s.native.forceLossCalls === 0 &&
        s.contextLost === false,
      s.native
    )
    const resources = hostResources(s)
    check(
      name,
      'actual host environment/controls/sibling resource originals have not been disposed',
      resources.length >= 6 &&
        resources.every(
          (row) =>
            Number.isInteger(row.method) &&
            row.calls === 0 &&
            row.returns === 0 &&
            row.threw === 0 &&
            row.events === 0
        ),
      resources
    )
    check(
      name,
      'identical caller siblings remain attached to actual host scene',
      s.facts.siblings.length === 2 &&
        s.facts.siblings.every(
          (mesh) =>
            mesh.parent === s.facts.scene &&
            Number.isInteger(mesh.geometry) &&
            Number.isInteger(mesh.material)
        ),
      s.facts.siblings
    )
  }
  function visible(s, name, afterSequence = -1) {
    const frame = s.native.latest
    const crops = frame?.crops
    check(
      name,
      'new actual default-framebuffer host render and native GL draw',
      Boolean(
        frame &&
          frame.sequence > afterSequence &&
          Number.isInteger(frame.dispatch) &&
          frame.dispatch === s.scheduler.latest?.id &&
          s.scheduler.latest.status === 'completed' &&
          s.scheduler.latest.nativeEntries === 1 &&
          s.scheduler.latest.sequenceAfter === frame.sequence &&
          s.scheduler.latest.screenSequence === frame.sequence &&
          s.scheduler.latest.ready === true &&
          s.scheduler.status === 'ready' &&
          s.scheduler.activeDispatch === null &&
          frame.renderer === s.facts.renderer &&
          frame.scene === s.facts.scene &&
          frame.camera === s.facts.camera &&
          frame.width >= 64 &&
          frame.height >= 64 &&
          frame.nativeDraws >= 2 &&
          frame.contextLost === false &&
          frame.glError === 0 &&
          s.native.siblingDraws.every((count) => count > 0)
      ),
      frame
    )
    check(
      name,
      'red and green caller sibling crops contain real nonblank opaque pixel bytes',
      Array.isArray(crops) &&
        crops.length === 2 &&
        crops.every(
          (crop) =>
            crop.width === 16 &&
            crop.height === 16 &&
            crop.bytes.length === 1024 &&
            crop.nonzeroRGB === 256 &&
            crop.opaque === 256
        ) &&
        crops[0].meanRGBA[0] > 180 &&
        crops[0].meanRGBA[1] < 100 &&
        crops[0].meanRGBA[2] < 120 &&
        crops[1].meanRGBA[1] > 180 &&
        crops[1].meanRGBA[0] < 100 &&
        crops[1].meanRGBA[2] < 130,
      crops
    )
    report.captures.push({ stage: name, facts: s.facts, frame })
    hostIntact(s, name)
  }
  function stableFacts(before, after, keys) {
    return keys.every(
      (key) =>
        before[key] !== null &&
        before[key] !== undefined &&
        same(before[key], after[key])
    )
  }
  function drawnSDK(s) {
    return (
      s.liveSDKMeshes.length > 0 &&
      s.liveSDKMeshes.some((id) =>
        s.meshes.some(
          (mesh) =>
            mesh.id === id &&
            mesh.sibling === -1 &&
            mesh.linkedDraws > 0 &&
            mesh.geometry &&
            mesh.material?.length
        )
      )
    )
  }
  function retiredResources(s, ids) {
    return (
      ids.length >= 2 &&
      ids.every((id) =>
        s.resources.some(
          (row) =>
            row.id === id &&
            row.calls === 1 &&
            row.returns === 1 &&
            row.threw === 0 &&
            row.events === 1
        )
      )
    )
  }
  function validateRetiredOwnership(result, phase) {
    const resources = hostResources(result)
    const sdk = sdkResources(result)
    const boundary = result.retirementBoundary
    const forceLossCalls = framework === 'svelte' ? 0 : 1
    check(
      phase,
      'original host disposal is reached and fulfilled exactly once only after explicit caller retirement',
      result.retired === true &&
        result.retiring === true &&
        result.native.observerInstalled === true &&
        result.native.webgl2 === true &&
        Number.isInteger(result.native.renderer) &&
        boundary?.disposeCalls === 0 &&
        boundary?.forceLossCalls === 0 &&
        Array.isArray(boundary?.resources) &&
        boundary.resources.length >= 6 &&
        boundary.resources.every(
          (row) => Number.isInteger(row.id) && row.calls === 0
        ) &&
        same(
          boundary.resources.map((row) => row.id),
          resources.map((row) => row.id)
        ) &&
        result.native.disposeCalls === 1 &&
        result.native.disposeReturns === 1 &&
        result.native.disposeSettled === 1 &&
        result.native.disposeThrew === 0 &&
        result.native.disposeRejected === 0,
      { boundary, native: result.native }
    )
    check(
      phase,
      'native original disposal owner matches the actual framework contract, never a Threlte/Tres fallback',
      result.disposalOwners?.['outside-retirement'] === 0 &&
        result.disposalOwners?.['framework-retirement'] ===
          (framework === 'react' ? 0 : 1) &&
        result.disposalOwners?.['caller-fallback'] ===
          (framework === 'react' ? 1 : 0),
      result.disposalOwners
    )
    check(
      phase,
      'native draws and framework render dispatches are quiescent before probes are removed',
      result.quiescence?.durationMs >= 250 &&
        same(result.quiescence.before, result.quiescence.after) &&
        result.scheduler.retiredCallbacks === 0 &&
        result.scheduler.activeDispatch === null &&
        result.scheduler.outsideDispatchEntries === 0 &&
        result.scheduler.multipleEntryDispatches === 0,
      { quiescence: result.quiescence, scheduler: result.scheduler }
    )
    check(
      phase,
      'only native framework caller retirement may force context loss, with no extra original calls',
      result.native.forceLossCalls === forceLossCalls &&
        result.native.forceLossReturns === forceLossCalls,
      { expectedCallerForceLossCalls: forceLossCalls, native: result.native }
    )
    check(
      phase,
      'all actual caller-owned native resource disposal methods run once after retirement',
      resources.length >= 6 &&
        resources.every(
          (row) =>
            Number.isInteger(row.method) &&
            row.calls === 1 &&
            row.returns === 1 &&
            row.threw === 0
        ) &&
        sdk.length >= 4 &&
        retiredResources(
          result,
          sdk.map((row) => row.id)
        ) &&
        Array.isArray(result.liveSDKMeshes) &&
        result.liveSDKMeshes.length === 0,
      { host: resources, sdk, liveSDKMeshes: result.liveSDKMeshes }
    )
    check(
      phase,
      'no unexpected fixture/browser errors were hidden',
      Array.isArray(result.errors) &&
        result.errors.length === 0 &&
        report.pageErrorCount === 0 &&
        report.consoleErrorCount === 0,
      {
        fixture: result.errors,
        page: report.pageErrors,
        console: report.console,
        consoleErrorCount: report.consoleErrorCount,
        pageErrorCount: report.pageErrorCount,
      }
    )
  }

  try {
    tab = await context.newPage()
    owned.add(tab)
    tab.on('pageerror', (error) => {
      report.pageErrorCount = Math.min(
        Number.MAX_SAFE_INTEGER,
        report.pageErrorCount + 1
      )
      if (report.pageErrors.length < 20) report.pageErrors.push(message(error))
    })
    tab.on('console', (entry) => {
      if (entry.type() === 'error')
        report.consoleErrorCount = Math.min(
          Number.MAX_SAFE_INTEGER,
          report.consoleErrorCount + 1
        )
      if (
        ['error', 'warning'].includes(entry.type()) &&
        report.console.length < 24
      )
        report.console.push({
          type: entry.type(),
          text: entry.text().slice(0, 1600),
        })
    })
    await tab.goto(url.href, {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    })
    await bounded(
      tab
        .waitForFunction(() => Boolean(window.__classicHost), null, {
          timeout: timeoutMs,
        })
        .then((handle) => handle.dispose()),
      'fixture API'
    )
    await bounded(
      tab
        .waitForFunction(
          () => {
            const state = window.__classicHost?.snapshot()
            return (
              state && (state.native.webgl2 !== null || state.errors.length > 0)
            )
          },
          null,
          { timeout: timeoutMs }
        )
        .then((handle) => handle.dispose()),
      'actual WebGL2 creation observation'
    )
    last = await snap()
    if (last?.native.webgl2 === false) {
      capabilityUnavailable = true
      report.capabilities.push({
        name: 'actual WebGL2 context',
        status: 'unavailable',
        evidence: last,
      })
    } else {
      const baseline = await until(
        (s) => s.bound && s.native.screenReturns > 0,
        'native host before SDK mount'
      )
      check(
        stage,
        'prepared fixture framework matches requested installed public root',
        baseline.framework === framework &&
          baseline.fixtureVersion === 1 &&
          baseline.metadata.artifacts['@shadergradient/' + framework]
            ?.entrySHA256?.length === 64,
        baseline.metadata
      )
      report.provenance.fixture = baseline.metadata
      report.capabilities.push({
        name: 'actual WebGL2 context',
        status: 'available',
        evidence: {
          renderer: baseline.native.renderer,
          nativeDraws: baseline.native.glDraws,
        },
      })
      check(
        stage,
        'baseline contains no SDK gradient',
        baseline.liveSDKMeshes.length === 0 &&
          sdkResources(baseline).length === 0,
        baseline.liveSDKMeshes
      )
      visible(baseline, 'native-before-SDK')
      stage = 'first-mount'
      await op('mountGradient')
      const first = await until(
        (s) =>
          drawnSDK(s) && s.native.screenReturns > baseline.native.screenReturns,
        'real first SDK gradient draw'
      )
      visible(first, stage, baseline.native.screenReturns)
      const stable = [
        'renderer',
        'scene',
        'camera',
        'environment',
        'controls',
        'controlsObject',
        'controlsEnabled',
        'render',
        'toneMapping',
        'outputColorSpace',
        'siblings',
      ]
      const externalStable = [...stable, 'cameraPose']
      const preservationKeys = framework === 'react' ? stable : externalStable
      check(
        stage,
        framework === 'react'
          ? 'legacy managed composition retains host object identities after mount (camera pose intentionally not constrained)'
          : 'actual external root leaves host camera/environment/controls/output/render unchanged',
        stableFacts(
          baseline.facts,
          first.facts,
          framework === 'react' ? stable : externalStable
        ),
        { before: baseline.facts, after: first.facts }
      )
      const firstIds = sdkResources(first).map((row) => row.id)
      stage = 'normal-removal'
      const removalBoundary = await op('removeGradient')
      const removed = await until(
        (s) =>
          s.liveSDKMeshes.length === 0 &&
          retiredResources(s, firstIds) &&
          s.native.screenReturns > removalBoundary.native.screenReturns,
        'first gradient native resource retirement and host screen recovery'
      )
      visible(removed, stage, removalBoundary.native.screenReturns)
      check(
        stage,
        'all observed first-generation SDK material/geometry originals retire exactly once',
        retiredResources(removed, firstIds),
        sdkResources(removed)
      )
      check(
        stage,
        'normal SDK cleanup retains host identities and exact sibling crop bytes',
        stableFacts(baseline.facts, removed.facts, preservationKeys) &&
          same(
            baseline.native.latest.crops.map((crop) => crop.bytes),
            removed.native.latest.crops.map((crop) => crop.bytes)
          ),
        { before: baseline.facts, after: removed.facts }
      )
      stage = 'replacement'
      await op('mountGradient')
      const replacement = await until(
        (s) =>
          drawnSDK(s) &&
          s.liveSDKMeshes.every((id) => !first.liveSDKMeshes.includes(id)) &&
          s.native.screenReturns > removed.native.screenReturns,
        'real replacement gradient generation'
      )
      visible(replacement, stage, removed.native.screenReturns)
      check(
        stage,
        'replacement preserves the external camera pose and host ownership baseline',
        stableFacts(baseline.facts, replacement.facts, preservationKeys),
        { before: baseline.facts, after: replacement.facts }
      )
      const replacementIds = sdkResources(replacement)
        .filter((row) => !firstIds.includes(row.id))
        .map((row) => row.id)
      check(
        stage,
        'replacement uses newly observed native geometry/material while old generation stays retired',
        replacementIds.length >= 2 && retiredResources(replacement, firstIds),
        {
          old: firstIds,
          replacement: replacementIds,
          liveMeshes: replacement.liveSDKMeshes,
        }
      )
      stage = 'CONTROL:HOST_CALLBACK_RENDER_FAILURE'
      const receipt = await op('failHostCallback')
      check(
        stage,
        'CONTROL ONLY: original native render executes caller callback and throws the same original Error',
        receipt.kind === 'HOST_CALLBACK_RENDER_FAILURE' &&
          receipt.classification === 'CONTROL-only-not-integration-failure' &&
          receipt.nativeCalls === 1 &&
          receipt.nativeThrows === 1 &&
          receipt.callbackCalls === 1 &&
          receipt.returned === false &&
          Number.isInteger(receipt.originalError) &&
          receipt.originalError === receipt.caughtError &&
          receipt.caughtError === receipt.nativeThrowError &&
          receipt.renderer === replacement.facts.renderer &&
          receipt.scene === replacement.facts.scene &&
          receipt.callbackReceiver === replacement.facts.scene &&
          same(receipt.callbackArguments, [
            replacement.facts.renderer,
            replacement.facts.scene,
            replacement.facts.camera,
          ]) &&
          receipt.sdkMeshes.length > 0 &&
          receipt.descriptorRestored === true &&
          Number.isInteger(receipt.screenSequenceAfter) &&
          receipt.screenSequenceAfter === receipt.screenSequenceBefore,
        receipt
      )
      const recovered = await until(
        (s) =>
          s.native.screenReturns > receipt.screenSequenceAfter &&
          s.native.renderThrew === 1,
        'real framework host screen render after exact callback restoration'
      )
      visible(
        recovered,
        'callback-restored-real-screen',
        receipt.screenSequenceAfter
      )
      check(
        stage,
        'callback restoration permits genuine same-host native sibling pixel recovery',
        stableFacts(replacement.facts, recovered.facts, preservationKeys) &&
          same(
            replacement.native.latest.crops.map((crop) => crop.bytes),
            recovered.native.latest.crops.map((crop) => crop.bytes)
          ),
        { before: replacement.facts, after: recovered.facts }
      )
      stage = 'SCHEDULED_HOST_CALLBACK_RENDER_FAILURE'
      const scheduled = await op('failScheduledHostCallback')
      const failedHost = await snap()
      report.scheduledFailure = { receipt: scheduled, failed: failedHost }
      check(
        stage,
        'real framework-scheduled native callback failure is classified with exact original Error and no completed or stale-ready frame',
        scheduled.kind === stage &&
          scheduled.code === 'renderer' &&
          scheduled.status === 'failed' &&
          scheduled.ready === false &&
          scheduled.nativeCalls === 1 &&
          scheduled.nativeThrows === 1 &&
          scheduled.callbackCalls === 1 &&
          Number.isInteger(scheduled.originalError) &&
          scheduled.originalError === scheduled.caughtError &&
          scheduled.originalError === scheduled.nativeThrowError &&
          scheduled.renderer === replacement.facts.renderer &&
          scheduled.scene === replacement.facts.scene &&
          scheduled.callbackReceiver === replacement.facts.scene &&
          same(scheduled.callbackArguments, [
            replacement.facts.renderer,
            replacement.facts.scene,
            replacement.facts.camera,
          ]) &&
          scheduled.sdkMeshes.length > 0 &&
          scheduled.screenSequenceAfter === scheduled.screenSequenceBefore &&
          failedHost.scheduler.status === 'failed' &&
          failedHost.scheduler.activeDispatch === null &&
          failedHost.scheduler.latest.id === scheduled.dispatch &&
          failedHost.scheduler.latest.status === 'failed' &&
          failedHost.scheduler.latest.nativeEntries === 1 &&
          failedHost.scheduler.latest.screenSequence === null &&
          failedHost.scheduler.latest.ready === false &&
          failedHost.native.screenReturns === scheduled.screenSequenceBefore &&
          stableFacts(replacement.facts, failedHost.facts, preservationKeys),
        report.scheduledFailure
      )
      hostIntact(failedHost, stage)
      await tab.waitForTimeout(100)
      const heldFailure = await snap()
      check(
        stage,
        'failed host stays not-ready and produces no stale completed native frame before explicit recovery',
        heldFailure.scheduler.status === 'failed' &&
          heldFailure.scheduler.activeDispatch === null &&
          heldFailure.native.renderCalls === failedHost.native.renderCalls &&
          heldFailure.native.screenReturns ===
            failedHost.native.screenReturns &&
          stableFacts(failedHost.facts, heldFailure.facts, preservationKeys),
        { failed: failedHost.scheduler, held: heldFailure.scheduler }
      )
      const recoveryBoundary = await op('recoverHostCallback')
      check(
        stage,
        'recovery restores the exact original scene callback without claiming a ready frame',
        recoveryBoundary.scheduler.status === 'recovering' &&
          recoveryBoundary.scheduler.activeDispatch === null &&
          recoveryBoundary.scheduledFailures.at(-1).descriptorRestored ===
            true &&
          recoveryBoundary.native.screenReturns ===
            scheduled.screenSequenceBefore,
        recoveryBoundary.scheduler
      )
      const scheduledRecovery = await until(
        (s) =>
          s.native.screenReturns > scheduled.screenSequenceAfter &&
          s.scheduler.status === 'ready' &&
          s.native.renderThrew === 2,
        'completed scheduled host sibling recovery after original callback restoration'
      )
      visible(
        scheduledRecovery,
        'scheduled-failure-recovered',
        scheduled.screenSequenceAfter
      )
      check(
        stage,
        'scheduled failure recovery preserves host identities, external camera pose and exact sibling pixels',
        stableFacts(
          replacement.facts,
          scheduledRecovery.facts,
          preservationKeys
        ) &&
          same(
            replacement.native.latest.crops.map((crop) => crop.bytes),
            scheduledRecovery.native.latest.crops.map((crop) => crop.bytes)
          ),
        { before: replacement.facts, after: scheduledRecovery.facts }
      )
      report.scheduledFailure.recovered = scheduledRecovery
      stage = 'conditional-foreign-assignment-failure-cleanup'
      const assigned = await op('foreignAssignments')
      check(
        stage,
        'caller genuinely installs newer camera/environment/controls/render owners',
        ['camera', 'environment', 'controls', 'render'].every(
          (key) =>
            assigned[key] !== recovered.facts[key] &&
            Number.isInteger(assigned[key])
        ),
        { before: recovered.facts, assigned }
      )
      const foreignBoundary = await snap()
      const failureRemovalBoundary = await op('removeGradient')
      const finalHost = await until(
        (s) =>
          s.liveSDKMeshes.length === 0 &&
          retiredResources(s, replacementIds) &&
          s.native.screenReturns >
            failureRemovalBoundary.native.screenReturns &&
          s.foreign?.calls > foreignBoundary.foreign.calls &&
          s.native.latest?.foreignCalls > foreignBoundary.foreign.calls,
        'failed-operation gradient removal and surviving foreign-host output'
      )
      visible(finalHost, stage, failureRemovalBoundary.native.screenReturns)
      check(
        stage,
        'SDK failure/removal cleanup cannot overwrite newer caller ownership assignments',
        stableFacts(assigned, finalHost.facts, preservationKeys) &&
          finalHost.foreign.render === assigned.render &&
          finalHost.scheduler.latest.foreignCallsAfter ===
            finalHost.native.latest.foreignCalls &&
          finalHost.scheduler.latest.foreignCallsAfter -
            finalHost.scheduler.latest.foreignCallsBefore ===
            1,
        {
          assigned,
          afterCleanup: finalHost.facts,
          foreign: finalHost.foreign,
          dispatch: finalHost.scheduler.latest,
        }
      )
      check(
        stage,
        'all observed SDK generations retire exactly once and original sibling crop bytes survive failure/removal',
        retiredResources(finalHost, [...firstIds, ...replacementIds]) &&
          same(
            baseline.native.latest.crops.map((crop) => crop.bytes),
            finalHost.native.latest.crops.map((crop) => crop.bytes)
          ),
        sdkResources(finalHost)
      )
      // Only these raw-color planar assets intentionally ignore fog. Do not
      // turn this into a new fog policy for lit/defaults/sphere materials.
      for (const type of ['plane', 'waterPlane']) {
        stage = 'fog:positionMix:' + type
        const props = {
          shader: 'positionMix',
          type,
          animate: 'off',
          uTime: 2,
          enableTransition: false,
        }
        await op('setFog', false)
        await op('mountGradient', props)
        let previousHash = null,
          stableFrames = 0,
          previousSequence = -1
        const reference = await until((s) => {
          const frame = s.native.latest
          if (!drawnSDK(s) || !frame || frame.sequence === previousSequence)
            return false
          previousSequence = frame.sequence
          stableFrames =
            frame.gradientCrop.hash === previousHash ? stableFrames + 1 : 0
          previousHash = frame.gradientCrop.hash
          return stableFrames >= 2
        }, stage + ' completed stable no-fog framebuffer')
        hostIntact(reference, stage)
        const referenceIds = sdkResources(reference)
          .filter((row) => row.calls === 0)
          .map((row) => row.id)
        await op('removeGradient')
        await until(
          (s) => !s.liveSDKMeshes.length && retiredResources(s, referenceIds),
          stage + ' no-fog generation retirement'
        )
        const fogBoundary = await op('setFog', true)
        const fogBaseline = await until(
          (s) => s.native.screenReturns > fogBoundary.native.screenReturns,
          stage + ' caller fog host baseline'
        )
        await op('mountGradient', props)
        previousHash = null
        previousSequence = -1
        stableFrames = 0
        const fogged = await until((s) => {
          const frame = s.native.latest
          if (
            !drawnSDK(s) ||
            !frame ||
            frame.sequence <= fogBaseline.native.screenReturns ||
            frame.sequence === previousSequence
          )
            return false
          previousSequence = frame.sequence
          stableFrames =
            frame.gradientCrop.hash === previousHash ? stableFrames + 1 : 0
          previousHash = frame.gradientCrop.hash
          return stableFrames >= 2
        }, stage + ' completed stable fogged framebuffer')
        hostIntact(fogged, stage)
        const foggedIds = sdkResources(fogged)
          .filter((row) => row.calls === 0)
          .map((row) => row.id)
        const pair = {
          shader: 'positionMix',
          type,
          reference: { facts: reference.facts, frame: reference.native.latest },
          callerFog: fogBoundary.facts.fog,
          fogged: { facts: fogged.facts, frame: fogged.native.latest },
        }
        report.fogPairs.push(pair)
        check(
          stage,
          'completed positionMix planar output ignores genuine caller fog while exact host fog object/state survives',
          reference.facts.fog === null &&
            Number.isInteger(pair.callerFog?.id) &&
            same(pair.callerFog, fogBaseline.facts.fog) &&
            same(pair.callerFog, fogged.facts.fog) &&
            same(pair.callerFog, fogged.native.latest.fog) &&
            reference.native.latest.nativeGradientDraws > 0 &&
            fogged.native.latest.nativeGradientDraws > 0 &&
            reference.native.latest.gradientCrop.nonzeroRGB > 0 &&
            reference.native.latest.gradientCrop.opaque === 256 &&
            same(
              reference.native.latest.gradientCrop.bytes,
              fogged.native.latest.gradientCrop.bytes
            ) &&
            !same(
              reference.native.latest.crops.map((crop) => crop.bytes),
              fogged.native.latest.crops.map((crop) => crop.bytes)
            ),
          pair
        )
        const fogRemoval = await op('removeGradient')
        const fogRemoved = await until(
          (s) =>
            !s.liveSDKMeshes.length &&
            retiredResources(s, foggedIds) &&
            s.native.screenReturns > fogRemoval.native.screenReturns,
          stage + ' fogged generation retirement'
        )
        pair.removed = {
          facts: fogRemoved.facts,
          frame: fogRemoved.native.latest,
        }
        check(
          stage,
          'SDK removal preserves caller fog and external camera pose; the paired crop was actual gradient output, not background',
          same(pair.callerFog, fogRemoved.facts.fog) &&
            stableFacts(
              fogBaseline.facts,
              fogRemoved.facts,
              preservationKeys
            ) &&
            !same(
              reference.native.latest.gradientCrop.bytes,
              fogRemoved.native.latest.gradientCrop.bytes
            ),
          pair
        )
        hostIntact(fogRemoved, stage)
      }
      completed = true
    }
  } catch (error) {
    if (
      !report.firstFailure ||
      report.firstFailure.stage !== stage ||
      report.firstFailure.message !== message(error)
    )
      fail(stage, error, last)
  } finally {
    if (tab && !tab.isClosed()) {
      try {
        await op('retire')
        const result = await op('observeQuiescence')
        retirementSnapshot = result
        report.cleanup.push({
          operation: 'await caller retirement',
          evidence: result,
        })
        if (!capabilityUnavailable)
          validateRetiredOwnership(result, 'caller-retirement')
      } catch (error) {
        fail('caller-retirement', error)
      }
      try {
        const result = await op('restore')
        report.terminal = {
          phase: 'post-restoration-before-owned-page-close',
          status: 'captured',
          snapshot: result,
        }
        if (!capabilityUnavailable) {
          validateRetiredOwnership(result, 'terminal-ownership')
          check(
            'terminal-ownership',
            'terminal native counters, retired resources and foreign-host facts remain unchanged through descriptor restoration',
            Boolean(retirementSnapshot) &&
              same(result.native, retirementSnapshot.native) &&
              same(result.resources, retirementSnapshot.resources) &&
              same(
                result.retirementBoundary,
                retirementSnapshot.retirementBoundary
              ) &&
              same(
                result.callbackFailures,
                retirementSnapshot.callbackFailures
              ) &&
              same(result.liveSDKMeshes, retirementSnapshot.liveSDKMeshes) &&
              same(result.scheduler, retirementSnapshot.scheduler) &&
              same(result.quiescence, retirementSnapshot.quiescence) &&
              same(
                result.scheduledFailures,
                retirementSnapshot.scheduledFailures
              ) &&
              same(result.disposalOwners, retirementSnapshot.disposalOwners) &&
              [
                'renderer',
                'scene',
                'camera',
                'environment',
                'controls',
                'controlsObject',
                'controlsEnabled',
                'cameraPose',
                'fog',
                'toneMapping',
                'outputColorSpace',
                'siblings',
              ].every((key) =>
                same(result.facts[key], retirementSnapshot.facts[key])
              ) &&
              result.facts.renderer === result.native.renderer &&
              result.facts.render === result.native.originalMethods.render.id,
            { retirement: retirementSnapshot, terminal: result }
          )
        }
        report.cleanup.push({
          operation: 'restore exact owned descriptors',
          evidence: result.restorations,
        })
        check(
          'descriptor-restoration',
          'every scoped method and callback descriptor is restored exactly',
          result.restored === true &&
            result.restorations.every((row) => row.restored === true) &&
            (capabilityUnavailable ||
              [
                'host-renderer.dispose',
                'host-renderer.forceContextLoss',
                'host-renderer.render',
              ].every((label) =>
                result.restorations.some((row) => row.label === label)
              )),
          result.restorations
        )
        report.terminal.status = capabilityUnavailable
          ? 'unavailable'
          : 'validated'
      } catch (error) {
        fail('descriptor-restoration', error)
      }
    }
    for (const ownedPage of owned) {
      try {
        if (!ownedPage.isClosed())
          await bounded(ownedPage.close(), 'close qualifier page')
        report.cleanup.push({
          operation: 'close owned page',
          closed: ownedPage.isClosed(),
        })
      } catch (error) {
        fail('owned-page-cleanup', error)
      }
    }
    try {
      check(
        'caller-preservation',
        'caller page/context and unrelated existing pages are preserved',
        !page.isClosed() &&
          page.url() === callerURL &&
          page.context() === context &&
          callerPages.every((existing) => !existing.isClosed()) &&
          [...owned].every((ownedPage) => ownedPage.isClosed()),
        {
          callerURL,
          afterURL: page.isClosed() ? null : page.url(),
          createdPages: owned.size,
        }
      )
    } catch (error) {
      if (
        !report.firstFailure ||
        report.firstFailure.stage !== 'caller-preservation'
      )
        fail('caller-preservation', error)
    }
  }
  if (report.consoleErrorCount || report.pageErrorCount)
    fail(
      'browser-errors',
      'Actual browser errors were observed, including after bounded samples filled',
      {
        consoleErrorCount: report.consoleErrorCount,
        pageErrorCount: report.pageErrorCount,
      }
    )
  report.status = report.failures.length
    ? 'failed'
    : capabilityUnavailable
      ? 'unavailable'
      : completed && report.terminal?.status === 'validated'
        ? 'passed'
        : 'failed'
  return report
}

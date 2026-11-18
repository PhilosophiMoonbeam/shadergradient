// Real adapter/SDK/native-host execution, not a reproduction of their counters.
// No renderer.render (instance OR prototype), backend draw, RAF, lifecycle or
// owner-state replacement. Scene selection/hooks below belong only to this page.
import {
  BoxGeometry,
  InstancedMesh,
  MeshBasicNodeMaterial,
  QuadMesh,
  RenderTarget,
  REVISION,
  WebGPURenderer,
} from 'three/webgpu'
import { getRendererBackend } from '@shadergradient/three'

const copy = (value) => JSON.parse(JSON.stringify(value))

export function installHostAttributionNegative({
  mountAdapter,
  recipes,
  metadata,
}) {
  const framework = metadata.framework
  const element = document.getElementById('lab')
  const waiters = new Set()
  const releases = []
  const resources = []
  const report = {
    schemaVersion: 1,
    framework,
    cell: 'modern-common-webgl2-external',
    checks: [],
    observations: {},
    errors: [],
    executed: false,
  }
  let adapter,
    binding,
    runPromise,
    retirement,
    disposed = false
  let request,
    publications = 0,
    callbackCount = 0,
    rawElapsed = null
  let armed = false,
    armedElapsed = null,
    thrown = 0,
    classified = 0
  let faultDispatch = null,
    classificationBoundary = null,
    afterClassified
  const originalError = new Error(
    'Owned native temporal callback negative control'
  )
  const prototypeRender = WebGPURenderer.prototype.render
  let bindingRender
  let mounting, nativeReadback, terminalFailure
  let probeActive = false

  function failFixture(error, phase) {
    terminalFailure ??= error
    report.errors.push({ phase, message: String(error) })
    report.checks.push({ name: phase, passed: false, details: null })
    probeReject?.(terminalFailure)
    signal()
  }

  const observe = () => adapter?.observe() ?? null
  const signal = () =>
    queueMicrotask(() => {
      for (const listener of [...waiters]) listener()
    })
  const check = (name, condition, details = null) => {
    report.checks.push({
      name,
      passed: condition === true,
      details: copy(details),
    })
    if (condition !== true)
      throw new Error('Host attribution negative: ' + name)
  }
  function waitFor(name, predicate, timeout = 15000) {
    return new Promise((resolve, reject) => {
      const done = (error, value) => {
        clearTimeout(timer)
        waiters.delete(next)
        if (error) reject(error)
        else resolve(value)
      }
      const next = () => {
        try {
          if (terminalFailure) return done(terminalFailure)
          if (disposed)
            return done(new Error('Fixture disposed during ' + name))
          const value = predicate()
          if (value) done(null, value)
        } catch (error) {
          done(error)
        }
      }
      const timer = setTimeout(
        () => done(new Error('Timed out: ' + name)),
        timeout
      )
      waiters.add(next)
      next()
    })
  }
  const snapshot = () => ({
    observation: copy(observe()),
    publications,
    // These are real engine physical draw statistics, never backend attempt counts.
    physicalDrawCalls: binding?.renderer.info.render.drawCalls ?? null,
    rendererAPICalls: binding?.renderer.info.render.calls ?? null,
    callbackCount,
    rawElapsed,
  })
  function sceneHook(scene, key, callback) {
    const descriptor = Object.getOwnPropertyDescriptor(scene, key)
    const original = scene[key]
    const installed = function (...args) {
      const result = original.apply(this, args)
      callback(...args)
      return result
    }
    scene[key] = installed
    const release = () => {
      if (scene[key] !== installed) return
      if (descriptor) Object.defineProperty(scene, key, descriptor)
      else Reflect.deleteProperty(scene, key)
    }
    releases.push(release)
    return release
  }
  function onBinding(event) {
    const detail = event.detail
    if (detail.kind !== 'bind' || detail.role !== 'external') return
    if (binding) {
      failFixture(
        new Error('The isolated fixture received a second native root'),
        'duplicate native binding'
      )
      return
    }
    binding = detail
    bindingRender = detail.renderer.render
    releases.push(
      detail.subscribeCompletedFrames(() => {
        publications++
        signal()
      })
    )
    signal()
  }
  element.addEventListener('shadergradient:lab-binding', onBinding)
  releases.push(() =>
    element.removeEventListener('shadergradient:lab-binding', onBinding)
  )

  function classify(cause, boundary) {
    if (cause !== originalError || thrown !== 1) return false
    if (classified !== 0) {
      report.observations.repeatedOriginalErrorBoundary = boundary
      failFixture(
        new Error(
          'The original callback Error reached another consumer boundary'
        ),
        'repeated original callback Error'
      )
      // In particular, do NOT preventDefault a repeated browser error event.
      // Returning false also preserves the Vue adapter's normal error policy.
      return false
    }
    classified++
    classificationBoundary = boundary
    // The native hook's finally/error boundary must unwind first. This finite
    // microtask is still BEFORE another native host dispatch, not another RAF.
    if (classified === 1)
      queueMicrotask(() => {
        try {
          if (disposed || terminalFailure || !probeActive) return
          afterClassified?.()
        } catch (error) {
          report.errors.push({
            phase: 'classified exception probe',
            message: String(error),
          })
          probeReject?.(error)
        }
      })
    return true
  }
  const onWindowError = (event) => {
    if (classify(event.error, 'window-error-event')) event.preventDefault()
  }
  window.addEventListener('error', onWindowError)
  releases.push(() => window.removeEventListener('error', onWindowError))
  let probeResolve, probeReject

  function elapsedCallback(elapsed) {
    callbackCount++
    rawElapsed = elapsed
    if (armed && elapsed > armedElapsed) {
      armed = false
      thrown++
      faultDispatch = observe()?.host?.dispatch?.activeDispatch ?? null
      throw originalError
    }
  }
  function completedAfter(previous) {
    const current = observe()
    return (
      current?.host?.dispatch?.activeDispatch === null &&
      current.host.dispatch.completedFrames >
        previous.observation.host.dispatch.completedFrames &&
      current.host.completedFrame?.sequence >
        previous.observation.host.completedFrame.sequence &&
      publications > previous.publications &&
      current
    )
  }
  function assertNativeWarmup() {
    const state = observe()
    check(
      'actual pinned common WebGL2 host completed public output',
      REVISION === '186' &&
        binding.renderer.initialized === true &&
        getRendererBackend(binding.renderer) === 'webgl2' &&
        state.requested.mode === 'external' &&
        state.binding === 'common' &&
        state.rendererState.status === 'ready' &&
        state.host.dispatch.activeDispatch === null &&
        state.host.dispatch.completedFrames > 0 &&
        publications > 0 &&
        state.host.completedFrame?.completed === true &&
        state.counters.actualBackendDrawCalls > 0 &&
        state.errors.length === 0,
      snapshot()
    )
  }

  async function vueOffscreenAfterException() {
    const renderer = binding.renderer
    const material = new MeshBasicNodeMaterial({
      color: 0xff00ff,
      depthTest: false,
      depthWrite: false,
    })
    const quad = new QuadMesh(material)
    // QuadMesh's default geometry is shared by Three: own a clone for teardown.
    quad.geometry = quad.geometry.clone()
    const target = new RenderTarget(4, 4, { depthBuffer: false })
    resources.push(() => {
      target.dispose()
      quad.dispose()
      quad.geometry.dispose()
      material.dispose()
    })
    const baseline = snapshot()
    report.observations.warm = baseline
    const probe = new Promise((resolve, reject) => {
      probeResolve = resolve
      probeReject = reject
    })
    probeActive = true
    const timeout = setTimeout(
      () => probeReject(new Error('No classified native temporal exception')),
      15000
    )
    afterClassified = () => {
      const before = snapshot()
      const dispatch = before.observation.host.dispatch
      check(
        'original scheduled public callback exception classified before offscreen draw',
        thrown === 1 &&
          classified === 1 &&
          Number.isInteger(faultDispatch) &&
          faultDispatch > baseline.observation.host.dispatch.issued &&
          dispatch.issued === faultDispatch &&
          dispatch.activeDispatch === null &&
          rawElapsed > armedElapsed,
        { thrown, classified, classificationBoundary, faultDispatch, before }
      )
      report.observations.temporalException = {
        originalErrorCaught: true,
        thrown,
        caught: classified,
        boundary: classificationBoundary,
        hostDispatch: faultDispatch,
      }
      check(
        'Vue untouched native renderer identity retained',
        renderer.render === bindingRender &&
          WebGPURenderer.prototype.render === prototypeRender &&
          before.observation.counters.actualRendererCalls === null,
        { nativeRenderEntryScope: dispatch.nativeRenderEntryScope }
      )
      const previousTarget = renderer.getRenderTarget()
      const previousOutput = renderer.getOutputRenderTarget()
      check(
        'caller returned to final canvas before offscreen control',
        previousTarget === null && previousOutput === null
      )
      const physicalBefore = renderer.info.render.drawCalls
      try {
        renderer.setRenderTarget(target)
        quad.render(renderer)
      } finally {
        renderer.setRenderTarget(previousTarget)
      }
      const after = snapshot()
      const a = before.observation.host.dispatch
      const b = after.observation.host.dispatch
      // Independent consumer assertion of lab-qualify's frozen ownership
      // invariant, NOT an invocation/reimplementation of private hostDispatchChecks.
      // Deliberately evaluate it on a REAL illegal draw, then require REJECTION.
      const ownershipGate =
        b.outsideDispatchBackendDrawCalls === a.outsideDispatchBackendDrawCalls
      report.observations.beforeOffscreen = before
      report.observations.afterOffscreen = after
      report.expectedNegative = {
        classification: 'outside-native-host-dispatch-backend-draw',
        ownershipGateAccepted: ownershipGate,
        outsideBackendDelta:
          b.outsideDispatchBackendDrawCalls - a.outsideDispatchBackendDrawCalls,
        mainSceneHookEntryDelta: b.nativeRenderEntries - a.nativeRenderEntries,
        // Main-scene onBeforeRender includes compileAsync, NOT render-call counts.
        mainSceneEntryScope: b.nativeRenderEntryScope,
        intendedRejectionReason:
          'outsideDispatchBackendDrawCalls increased between native dispatches',
        physicalDrawDelta: after.physicalDrawCalls - physicalBefore,
      }
      check(
        'offscreen QuadMesh physically draws without a main-scene entry or new dispatch',
        after.physicalDrawCalls > physicalBefore &&
          b.issued === a.issued &&
          b.activeDispatch === null &&
          b.nativeRenderEntries === a.nativeRenderEntries &&
          b.backendDrawCalls > a.backendDrawCalls &&
          b.outsideDispatchBackendDrawCalls >
            a.outsideDispatchBackendDrawCalls &&
          b.completedFrames === a.completedFrames &&
          after.publications === before.publications &&
          renderer.render === bindingRender &&
          WebGPURenderer.prototype.render === prototypeRender,
        report.expectedNegative
      )
      check(
        'intended native ownership-attribution gate rejects the genuine illegal draw',
        ownershipGate === false,
        report.expectedNegative
      )
      // The counters cannot manufacture this magenta target pixel. Readback starts
      // only AFTER the synchronous dispatch/counter comparison has been captured.
      nativeReadback = renderer.readRenderTargetPixelsAsync(target, 1, 1, 1, 1)
      nativeReadback.then(
        (pixels) => {
          if (!probeActive || disposed || terminalFailure) return
          try {
            report.observations.offscreenPixel = Array.from(pixels)
            check(
              'offscreen target contains actual QuadMesh magenta output',
              pixels[0] > 200 &&
                pixels[1] < 20 &&
                pixels[2] > 200 &&
                pixels[3] > 200,
              Array.from(pixels)
            )
            probeResolve(after)
          } catch (error) {
            probeReject(error)
          }
        },
        (error) => {
          if (probeActive && !disposed && !terminalFailure) probeReject(error)
        }
      )
    }
    armedElapsed = rawElapsed
    armed = true
    let after
    try {
      after = await probe
    } finally {
      probeActive = false
      clearTimeout(timeout)
      afterClassified = undefined
      armed = false
    }
    request = {
      ...request,
      revision: request.revision + 1,
      gradient: { ...request.gradient, animate: 'off' },
    }
    adapter.update(request)
    await waitFor(
      'same Vue native host recovers after real exception/draw',
      () => completedAfter(after)
    )
    report.observations.recovered = snapshot()
    check(
      'Vue recovery preserves native renderer generation and identity',
      observe().rendererState.generation ===
        baseline.observation.rendererState.generation &&
        renderer.render === bindingRender &&
        observe().errors.length === 0
    )
  }

  async function reactZeroInstanceDispatch() {
    const { scene, renderer } = binding
    const geometry = new BoxGeometry(1, 1, 1)
    const material = new MeshBasicNodeMaterial({ color: 0x00ff00 })
    const zero = new InstancedMesh(geometry, material, 1)
    zero.name = 'host-attribution-negative-zero-instance'
    zero.count = 0
    zero.frustumCulled = false
    resources.push(() => {
      zero.dispose()
      geometry.dispose()
      material.dispose()
    })
    const baseline = snapshot()
    report.observations.warm = baseline
    let entry,
      exit,
      selected = true
    const originalVisibility = scene.children.map((object) => [
      object,
      object.visible,
    ])
    const background = scene.background
    const restore = () => {
      if (!selected) return
      selected = false
      zero.removeFromParent()
      for (const [object, visible] of originalVisibility)
        object.visible = visible
      scene.background = background
    }
    releases.push(restore)
    const releaseBefore = sceneHook(
      scene,
      'onBeforeRender',
      (native, object) => {
        if (native !== renderer || object !== scene || !selected || entry)
          return
        entry = snapshot()
        entry.zeroScene = {
          objectIsInstancedMesh: zero.isInstancedMesh,
          count: zero.count,
          onlyVisibleSceneChild: scene.children.every(
            (child) => child === zero || !child.visible
          ),
          backgroundIsNull: scene.background === null,
        }
      }
    )
    const releaseAfter = sceneHook(scene, 'onAfterRender', (native, object) => {
      if (native !== renderer || object !== scene || !selected || exit) return
      exit = snapshot()
      signal()
    })
    for (const [object] of originalVisibility) object.visible = false
    scene.background = null
    scene.add(zero)
    // The existing caller-owned renderer Animation -> native Fiber advance ->
    // HostDriver -> ReactLabHost.draw performs this dispatch, not this fixture.
    await waitFor(
      'one native zero-instance-only Fiber dispatch',
      () => exit && observe()?.host?.dispatch?.activeDispatch === null
    )
    const after = snapshot()
    // Restore BEFORE yielding to another scheduler callback; exactly one native
    // host dispatch sees only the real zero-instance object.
    restore()
    releaseBefore()
    releaseAfter()
    report.observations.zeroEntry = entry
    report.observations.zeroExit = exit
    report.observations.afterZero = after
    const a = baseline.observation.host.dispatch
    const b = after.observation.host.dispatch
    report.expectedNegative = {
      classification: 'zero-instance-native-attempt-is-not-completion',
      backendAttemptDelta: b.backendDrawCalls - a.backendDrawCalls,
      physicalDrawDelta: exit.physicalDrawCalls - entry.physicalDrawCalls,
      completedFrameDelta: b.completedFrames - a.completedFrames,
      publicationDelta: after.publications - baseline.publications,
    }
    check(
      'one real zero-instance scene reaches native draw attempt but makes no physical draw',
      entry !== undefined &&
        entry.zeroScene.objectIsInstancedMesh === true &&
        entry.zeroScene.count === 0 &&
        entry.zeroScene.onlyVisibleSceneChild &&
        entry.zeroScene.backgroundIsNull &&
        b.issued === a.issued + 1 &&
        b.nativeRenderEntries > a.nativeRenderEntries &&
        b.backendDrawCalls > a.backendDrawCalls &&
        entry.physicalDrawCalls === 0 &&
        exit.physicalDrawCalls === 0 &&
        after.physicalDrawCalls === 0 &&
        b.outsideDispatchBackendDrawCalls === a.outsideDispatchBackendDrawCalls,
      report.expectedNegative
    )
    check(
      'physical-completion gate rejects zero-instance-only native attempt/publication',
      b.completedFrames === a.completedFrames &&
        b.lastCompletedDispatch === a.lastCompletedDispatch &&
        after.publications === baseline.publications &&
        after.observation.host.completedFrame.sequence ===
          baseline.observation.host.completedFrame.sequence,
      { baseline, after }
    )
    await waitFor(
      'restored real Fiber geometry completes fresh native output',
      () => completedAfter(after)
    )
    const recovered = snapshot()
    report.observations.recovered = recovered
    check(
      'real geometry recovery completes and publishes fresh same-host output',
      recovered.physicalDrawCalls > 0 &&
        recovered.observation.host.dispatch.lastCompletedDispatch > b.issued &&
        recovered.observation.rendererState.generation ===
          baseline.observation.rendererState.generation &&
        recovered.observation.host.current.renderer ===
          baseline.observation.host.current.renderer &&
        recovered.observation.errors.length === 0,
      recovered
    )
  }

  async function dispose() {
    if (retirement) return retirement
    disposed = true
    probeActive = false
    armed = false
    afterClassified = undefined
    probeReject?.(new Error('Fixture disposed'))
    signal()
    retirement = (async () => {
      // Neither a fixture timeout nor disposal cancels Three's native fence poll.
      // Keep its renderer/target alive until it really settles. A stuck fence
      // requires the parent's hard page deadline, never invented cancellation.
      const ownedAdapter = await mounting?.catch(() => undefined)
      await nativeReadback?.catch(() => {})
      // Restore fixture scene changes/hooks before native framework retirement.
      for (const release of releases.splice(0).reverse()) release()
      try {
        await ownedAdapter?.unmount()
      } finally {
        for (const release of resources.splice(0).reverse()) release()
        binding = undefined
      }
    })()
    return retirement
  }
  async function execute() {
    try {
      check(
        'fixture is isolated to a single supported real native framework',
        ['react', 'vue'].includes(framework) && element !== null && !disposed
      )
      const recipe = recipes.find((row) => row.id === 'variant:defaults:plane')
      check('frozen external recipe is available', recipe !== undefined)
      request = {
        revision: 1,
        recipe,
        mode: 'external',
        backend: 'webgl2',
        viewport: { width: 320, height: 240, dpr: 1 },
        active: true,
        mounted: true,
        gradient: {
          ...recipe.externalSettings,
          animate: 'on',
          onElapsedTimeUpdate: elapsedCallback,
        },
        host: {
          camera: {
            position: [0, 0, 8],
            target: [0, 0, 0],
            fov: 45,
            near: 0.1,
            far: 1000,
            zoom: 1,
          },
          background: '#171923',
          environment: 'none',
          controlsEnabled: false,
          outputColorSpace: 'srgb-linear',
          toneMapping: 'none',
        },
      }
      mounting = mountAdapter(element, {
        request,
        onObservation: signal,
        onError: (error) => {
          report.errors.push({
            phase: 'native adapter',
            message: error.message,
          })
          signal()
        },
        onConsumerError: classify,
      })
      adapter = await mounting
      await waitFor('actual native caller host/public Gradient warmup', () => {
        const state = observe()
        if (report.errors.length) throw new Error(report.errors[0].message)
        return (
          binding &&
          state?.readiness.status === 'final-ready' &&
          state.host?.dispatch?.activeDispatch === null &&
          publications >= 2 &&
          callbackCount > 0
        )
      })
      assertNativeWarmup()
      if (framework === 'vue') await vueOffscreenAfterException()
      else await reactZeroInstanceDispatch()
      if (terminalFailure) throw terminalFailure
    } catch (error) {
      report.errors.push({ phase: 'negative proof', message: String(error) })
      report.observations.failure = snapshot()
      throw error
    } finally {
      await dispose()
    }
    if (terminalFailure) throw terminalFailure
    report.executed = true
    return copy(report)
  }
  window.__hostAttributionNegative = Object.freeze({
    run() {
      if (!runPromise) runPromise = execute()
      return runPromise
    },
    snapshot: () => copy(report),
    dispose,
  })
}

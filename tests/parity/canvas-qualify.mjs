// Parent-executed qualification of the revision-2 canvas-smoke consumer.
// No execution, imports, globals, or browser ownership at module evaluation time.
// Transport: `(${qualifyCanvas.toString()})(page, options)` also works in run-code.
// Options: baseURL (SSR server URL; defaults to caller URL), framework
// ('svelte'|'react'|'vue', default 'react'), backend ('auto'|'webgl2', default
// 'auto'), cases (case names or groups below; default ['owned','lifecycle',
// 'borrowed']), timeoutMs (30000, 1000..120000), idleMs (180, 60..2000),
// cycles (3, 2..5), navigations (2, 2..3).
// Physical output: owned-canvas-target, borrowed-canvas-target (React/Vue),
// borrowed-loan-revocation (React/Vue). Actual GPU must paint the selected
// swap canvas; actual common GL must keep painting its fixed context canvas.
// Groups: owned = paint,motion,lazy,ssr; lifecycle = init-failure,init-cancel,
// loss,fault-setup,fault-render,cleanup; borrowed = borrowed-default,
// borrowed-postprocess,borrowed-selected,borrowed-zero-raster,
// borrowed-restoration,borrowed-native-error,borrowed-classic,
// borrowed-offscreen-tail,borrowed-opaque-host,borrowed-replacement-throw,
// borrowed-native-reentry-tail,borrowed-selected-postprocess,borrowed-selected-grain,
// borrowed-selected-native-conversion,borrowed-unobservable-native-callback,
// borrowed-callback-descriptor-handoff,borrowed-native-same-root-reentry-tail.
// React/Vue owned also includes owned-frame-registrations and
// owned-selection-authority. React lifecycle adds react-owned-disconnect and
// react-owned-layout; Vue borrowed adds borrowed-vue-stock.
// Each case can also be selected individually.
// Callback cases include legal accessor roots (also after an observed lease) and
// a readonly enclosing root whose real nested-default candidate must be revoked,
// plus a saved SDK callback invoked by a newer host after real offscreen work.
// Grain uses the public Engine factory with a caller-owned structural scene
// lease, not managed-scene exclusion proof. Its nested source pass is attested
// against real GPU-submit/GL-draw order, not render-entry order or pass counts.
// A capability-unavailable result is NOT a pass. In particular this fixture has
// no public Svelte lifecycle hook, and r186 common GL has no native onError
// dispatch. Hardware is never certified. Automatic GL needs its own real
// null-adapter browser profile; backend=webgl2 is only the forced-fallback cell.
export async function qualifyCanvas(page, options = {}) {
  const result = {
    framework: options.framework ?? 'react',
    backend: options.backend ?? 'auto',
    hardwareClaim: false,
    outcomes: [],
    limitations: [
      'Only the selected real browser/profile/backend cell is exercised.',
      'Tres and Three NodeFrame bookkeeping RAF is allowed; idle checks measure native draws, temporal work and completed-frame copies instead.',
      'Svelte owned completion is a forwarded successful native render, not a public SDK frame loan; its fixture-owned useTask is not SDK Gradient temporal proof.',
      'Svelte classic tests the actual public external ShaderGradient path, never modern NodeGradient parity.',
    ],
  }
  function failure(message) {
    const error = new Error(
      message + '\nPARTIAL_EVIDENCE=' + JSON.stringify(result)
    )
    error.partialEvidence = result
    return error
  }
  const framework = result.framework
  const backend = result.backend
  const timeoutMs = options.timeoutMs ?? 30000
  const idleMs = options.idleMs ?? 180
  const cycles = options.cycles ?? 3
  const navigations = options.navigations ?? 2
  for (const [key, value, min, max] of [
    ['timeoutMs', timeoutMs, 1000, 120000],
    ['idleMs', idleMs, 60, 2000],
    ['cycles', cycles, 2, 5],
    ['navigations', navigations, 2, 3],
  ]) {
    if (!Number.isInteger(value) || value < min || value > max)
      throw failure('Invalid bounded option ' + key)
  }
  if (
    !['svelte', 'react', 'vue'].includes(framework) ||
    !['auto', 'webgl2'].includes(backend)
  )
    throw failure('Invalid framework/backend')
  let base
  try {
    base = new URL(options.baseURL ?? page.url())
    if (!['http:', 'https:'].includes(base.protocol))
      throw new Error('HTTP URL required')
  } catch (error) {
    throw failure(
      'baseURL must identify the real revision-2 consumer SSR server: ' +
        error.message
    )
  }
  const canvasHooks = [
    'owned-frame-registrations',
    'owned-selection-authority',
    'owned-canvas-target',
  ]
  const physicalBorrowed = [
    'borrowed-canvas-target',
    'borrowed-loan-revocation',
  ]
  const fiberLifecycle = ['react-owned-disconnect', 'react-owned-layout']
  const tresStock = 'borrowed-vue-stock'
  const groups = {
    owned: [
      'paint',
      'motion',
      'lazy',
      'ssr',
      ...(framework === 'svelte' ? [] : canvasHooks),
    ],
    lifecycle: [
      'init-failure',
      'init-cancel',
      'loss',
      'fault-setup',
      'fault-render',
      'cleanup',
      ...(framework === 'react' ? fiberLifecycle : []),
    ],
    borrowed: [
      'borrowed-default',
      'borrowed-postprocess',
      'borrowed-selected',
      'borrowed-zero-raster',
      'borrowed-restoration',
      'borrowed-native-error',
      'borrowed-classic',
      'borrowed-offscreen-tail',
      'borrowed-opaque-host',
      'borrowed-replacement-throw',
      'borrowed-native-reentry-tail',
      'borrowed-selected-postprocess',
      'borrowed-selected-grain',
      'borrowed-selected-native-conversion',
      'borrowed-unobservable-native-callback',
      'borrowed-callback-descriptor-handoff',
      'borrowed-native-same-root-reentry-tail',
      ...(framework === 'svelte' ? [] : physicalBorrowed),
      ...(framework === 'vue' ? [tresStock] : []),
    ],
  }
  const names = [
    ...Object.values(groups).flat(),
    ...canvasHooks,
    ...fiberLifecycle,
    ...physicalBorrowed,
    tresStock,
  ]
  const requested = options.cases ?? ['owned', 'lifecycle', 'borrowed']
  if (
    !Array.isArray(requested) ||
    !requested.length ||
    requested.some((name) => !names.includes(name) && !(name in groups))
  )
    throw failure(
      'cases must be a nonempty array of documented case/group names'
    )
  const selected = [
    ...new Set(requested.flatMap((name) => groups[name] ?? [name])),
  ]
  const callerURL = page.url()
  const context = page.context()

  // Every browser-side helper is installed in a newly owned page before its
  // application modules execute. Forwarders always invoke real native APIs.
  function installObservation({ occupy2D, offscreen, retainIntersection }) {
    const q = {
      adapterRequests: 0,
      adapterResolved: 0,
      adapterRejected: 0,
      adapters: [],
      occupied: [],
      intersections: [],
      unhandled: [],
      errors: [],
      restores: [],
      observers: [],
    }
    Object.defineProperty(window, '__canvasQualification', {
      configurable: true,
      value: q,
    })
    // Playwright reports non-Error throws (including GradientError records)
    // as "Object". Keep the browser's actual throw/cause in fixture observations
    // and carry only its diagnostic representation across the protocol.
    function describeThrown(value, seen = new WeakSet()) {
      if (value === undefined) return { kind: 'undefined' }
      if (value === null) return { kind: 'null', value }
      const kind = typeof value
      if (kind !== 'object' && kind !== 'function')
        return {
          kind,
          value:
            kind === 'symbol' ||
            kind === 'bigint' ||
            (kind === 'number' && !Number.isFinite(value))
              ? String(value)
              : value,
        }
      if (seen.has(value)) return { kind: 'circular' }
      seen.add(value)
      return {
        kind,
        name: value.name,
        message: value.message,
        code: value.code,
        stack: value.stack,
        ...('cause' in value && { cause: describeThrown(value.cause, seen) }),
      }
    }
    q.fixtureCall = async (call) => {
      try {
        return { ok: true, value: await call() }
      } catch (error) {
        return { ok: false, thrown: describeThrown(error) }
      }
    }
    function forward(target, key, make) {
      const descriptor = Object.getOwnPropertyDescriptor(target, key)
      const original = target[key]
      const wrapper = make(original)
      Object.defineProperty(target, key, {
        configurable: true,
        writable: true,
        value: wrapper,
      })
      q.restores.push(() => {
        if (target[key] !== wrapper)
          throw new Error('Qualification descriptor ownership changed: ' + key)
        if (descriptor) Object.defineProperty(target, key, descriptor)
        else delete target[key]
      })
    }
    if (navigator.gpu) {
      q.nativeRequestAdapter = navigator.gpu.requestAdapter
      forward(
        navigator.gpu,
        'requestAdapter',
        (original) =>
          function (...args) {
            q.adapterRequests++
            const promise = Reflect.apply(original, this, args)
            void Promise.resolve(promise).then(
              (adapter) => {
                q.adapterResolved++
                const info = adapter?.info
                q.adapters.push(
                  adapter
                    ? {
                        vendor: info?.vendor,
                        architecture: info?.architecture,
                        device: info?.device,
                        description: info?.description,
                        isFallbackAdapter: adapter.isFallbackAdapter,
                      }
                    : null
                )
              },
              (error) => {
                q.adapterRejected++
                q.errors.push(String(error))
              }
            )
            return promise
          }
      )
    }
    if (occupy2D) {
      forward(
        HTMLCanvasElement.prototype,
        'getContext',
        (original) =>
          function (kind, ...args) {
            if (kind === 'webgl2') {
              const occupied = Reflect.apply(original, this, ['2d'])
              const returned = Reflect.apply(original, this, [kind, ...args])
              q.occupied.push({
                actual2D: occupied instanceof CanvasRenderingContext2D,
                nativeGLNull: returned === null,
              })
              return returned
            }
            return Reflect.apply(original, this, [kind, ...args])
          }
      )
    }
    if (offscreen) {
      let style
      const observer = new MutationObserver(() => {
        if (!style && document.head) {
          style = document.createElement('style')
          style.textContent =
            'html,body,.stage{overflow-anchor:none!important}html{scroll-behavior:auto!important}.stage{margin-top:200vh!important;margin-bottom:200vh!important}'
          document.head.append(style)
          observer.disconnect()
        }
      })
      observer.observe(document, { childList: true, subtree: true })
      q.observers.push(observer)
      q.restores.push(() => style?.remove())
    }
    if (retainIntersection) {
      const observed = new WeakSet()
      q.visibleIntersections = new WeakMap()
      q.disconnectedIntersections = observed
      forward(
        window.IntersectionObserver.prototype,
        'disconnect',
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args)
            observed.add(this)
            return result
          }
      )
      forward(window, 'IntersectionObserver', (Original) => {
        function RecordingIntersectionObserver(callback, options) {
          return Reflect.construct(
            Original,
            [
              function (entries, observer) {
                const deliver = () =>
                  Reflect.apply(callback, this, [entries, observer])
                for (const entry of entries)
                  if (entry.isIntersecting)
                    q.visibleIntersections.set(entry.target, observer)
                const exit = entries.find(
                  (entry) =>
                    entry.target === q.retainExitFor && !entry.isIntersecting
                )
                if (!exit) return deliver()
                q.retainExitFor = undefined
                q.savedIntersection = { exit, observer, deliver }
                q.intersections.push({
                  intersecting: exit.isIntersecting,
                  ratio: exit.intersectionRatio,
                  top: exit.boundingClientRect.top,
                })
              },
              options,
            ],
            new.target
          )
        }
        Object.setPrototypeOf(RecordingIntersectionObserver, Original)
        RecordingIntersectionObserver.prototype = Original.prototype
        return RecordingIntersectionObserver
      })
    }
    const rejection = (event) =>
      q.unhandled.push(String(event.reason?.stack ?? event.reason))
    window.addEventListener('unhandledrejection', rejection)
    q.restores.push(() =>
      window.removeEventListener('unhandledrejection', rejection)
    )
    q.compact = (snapshot) => {
      if (!snapshot) return null
      return {
        requested: snapshot.requested,
        metrics: snapshot.metrics,
        states: snapshot.states.map((state) => ({
          status: state.status,
          generation: state.generation,
          backend: state.backend,
          error: state.error && {
            code: state.error.code,
            message: state.error.message,
          },
        })),
        renderers: snapshot.renderers.map((renderer) => ({
          id: renderer.id,
          actualBackend: renderer.actualBackend,
          liveBackend: renderer.liveBackend,
          initCalls: renderer.initCalls,
          initResolved: renderer.initResolved,
          initRejected: renderer.initRejected.map((error) => ({
            code: error.code,
            message: error.message,
          })),
          disposeCalls: renderer.disposeCalls,
          disposeSettled: renderer.disposeSettled,
          renderCalls: renderer.renderCalls,
          renderReturns: renderer.renderReturns,
          renderThrows: renderer.renderThrows,
          renderDefaultCalls: renderer.renderDefaultCalls,
          renderDefaultReturns: renderer.renderDefaultReturns,
          renderTargetCalls: renderer.renderTargetCalls,
          renderTargetReturns: renderer.renderTargetReturns,
          renderOutputTargetCalls: renderer.renderOutputTargetCalls,
          renderOutputTargetReturns: renderer.renderOutputTargetReturns,
          renderObservations: renderer.renderObservations.slice(-16),
          nativeWorkObservations: renderer.nativeWorkObservations?.slice(-64),
          submitted: renderer.submitted,
          glDraws: renderer.glDraws,
          glClears: renderer.glClears,
          lost: renderer.lost,
          resourceDisposals: renderer.resourceDisposals,
          ownedDisposables: renderer.ownedDisposables,
        })),
        current: snapshot.current,
        consumers: snapshot.consumers,
        hosts: snapshot.hosts,
        selectedRenders: snapshot.selectedRenders,
        rootCallbacks: snapshot.rootCallbacks,
        renderTargets: snapshot.renderTargets,
        errors: snapshot.errors.map((item) => ({
          origin: item.origin,
          error: Array.isArray(item.error)
            ? item.error.map((error) => ({
                code: error?.code,
                message: error?.message,
                cause: error?.cause && {
                  code: error.cause.code,
                  message: error.cause.message,
                },
              }))
            : {
                code: item.error?.code,
                message: item.error?.message,
                cause: item.error?.cause && {
                  code: item.error.cause.code,
                  message: item.error.cause.message,
                },
              },
        })),
      }
    }
    q.facts = () => ({
      adapterRequests: q.adapterRequests,
      adapterResolved: q.adapterResolved,
      adapterRejected: q.adapterRejected,
      adapters: q.adapters,
      occupied: q.occupied,
      intersections: q.intersections,
      unhandled: q.unhandled,
    })
    q.restore = (baseline) => {
      if (q.restorationResult) return q.restorationResult
      for (const observer of q.observers) observer.disconnect()
      const errors = []
      // The app/framework may legitimately install a console handler while
      // importing. Only the fixture's post-import, pre-install references are
      // authority for retiring fixture-owned hooks.
      const fixture = baseline && {
        raf: window.requestAnimationFrame === baseline.raf,
        cancel: window.cancelAnimationFrame === baseline.cancel,
        warn: console.warn === baseline.warn,
        error: console.error === baseline.error,
        adapter:
          !navigator.gpu || navigator.gpu.requestAdapter === baseline.adapter,
      }
      if (!baseline)
        errors.push(
          'Missing authoritative runtime.raw.preInstrumentationGlobals'
        )
      // Check the fixture before releasing our own requestAdapter forwarder:
      // that forwarder is itself the legitimate pre-fixture adapter baseline.
      for (const restore of q.restores.reverse()) {
        try {
          restore()
        } catch (error) {
          errors.push(String(error))
        }
      }
      q.restores.length = 0
      q.restorationResult = {
        errors,
        baselineAvailable: Boolean(baseline),
        fixture,
        raf: fixture?.raf && window.requestAnimationFrame === baseline.raf,
        cancel:
          fixture?.cancel && window.cancelAnimationFrame === baseline.cancel,
        warn: fixture?.warn && console.warn === baseline.warn,
        error: fixture?.error && console.error === baseline.error,
        adapter:
          fixture?.adapter &&
          (!navigator.gpu ||
            navigator.gpu.requestAdapter === q.nativeRequestAdapter),
      }
      return q.restorationResult
    }
    q.imageStats = (label) => {
      const image = window.__canvas.image(label)
      const data = image.data
      let opaque = 0,
        colored = 0,
        transitions = 0
      for (let index = 0; index < data.length; index += 4) {
        if (data[index + 3] > 0) opaque++
        if (data[index] || data[index + 1] || data[index + 2]) colored++
        if (
          index >= 4 &&
          (data[index] !== data[index - 4] ||
            data[index + 1] !== data[index - 3] ||
            data[index + 2] !== data[index - 2])
        )
          transitions++
      }
      return {
        width: image.width,
        height: image.height,
        opaque,
        colored,
        transitions,
        completion: image.completion,
      }
    }
    q.projectedBounds = (mesh, label) => {
      const { width, height } = window.__canvas.image(label)
      const camera = window.__canvas.raw.current.camera()
      camera.updateWorldMatrix(true, false)
      mesh.updateWorldMatrix(true, false)
      mesh.geometry.computeBoundingBox()
      const { min, max } = mesh.geometry.boundingBox
      const point = mesh.position.clone()
      const vertices = []
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) {
            point.set(x, y, z).applyMatrix4(mesh.matrixWorld).project(camera)
            if (
              ![point.x, point.y, point.z].every(Number.isFinite) ||
              point.z < -1 ||
              point.z > 1
            )
              throw new Error(
                'Projected native geometry is not fully within the camera depth range'
              )
            vertices.push({
              x: ((point.x + 1) * width) / 2,
              y: ((1 - point.y) * height) / 2,
            })
          }
      return {
        x0: Math.min(...vertices.map((point) => point.x)),
        y0: Math.min(...vertices.map((point) => point.y)),
        x1: Math.max(...vertices.map((point) => point.x)),
        y1: Math.max(...vertices.map((point) => point.y)),
      }
    }
    q.isolatedRegion = (target, exclusions, width, height) => {
      // Conservative projected bounds include the complete transformed boxes.
      // Remove both main silhouettes plus their raster-edge footprint, rather
      // than assuming that screen halves separate rotated native geometry.
      let regions = [
        {
          x0: Math.max(0, Math.ceil(target.x0) + 1),
          y0: Math.max(0, Math.ceil(target.y0) + 1),
          x1: Math.min(width, Math.floor(target.x1) - 1),
          y1: Math.min(height, Math.floor(target.y1) - 1),
        },
      ]
      for (const bounds of exclusions) {
        const excluded = {
          x0: Math.floor(bounds.x0) - 2,
          y0: Math.floor(bounds.y0) - 2,
          x1: Math.ceil(bounds.x1) + 2,
          y1: Math.ceil(bounds.y1) + 2,
        }
        regions = regions
          .flatMap((region) => {
            const x0 = Math.max(region.x0, excluded.x0),
              y0 = Math.max(region.y0, excluded.y0)
            const x1 = Math.min(region.x1, excluded.x1),
              y1 = Math.min(region.y1, excluded.y1)
            if (x1 <= x0 || y1 <= y0) return [region]
            return [
              { ...region, y1: y0 },
              { ...region, y0: y1 },
              { x0: region.x0, x1: x0, y0, y1 },
              { x0: x1, x1: region.x1, y0, y1 },
            ]
          })
          .filter((region) => region.x1 > region.x0 && region.y1 > region.y0)
      }
      regions.sort(
        (a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0)
      )
      const region = regions[0]
      if (!region || region.x1 <= region.x0 || region.y1 <= region.y0)
        throw new Error(
          'Actual projected native objects have no disjoint positive pixel region'
        )
      return {
        x: region.x0,
        y: region.y0,
        width: region.x1 - region.x0,
        height: region.y1 - region.y0,
      }
    }
    q.regionPaint = (label, region) => {
      const image = window.__canvas.image(label)
      let opaque = 0,
        colored = 0,
        differentFromFirst = 0
      const first = (region.y * image.width + region.x) * 4
      for (let y = region.y; y < region.y + region.height; y++)
        for (let x = region.x; x < region.x + region.width; x++) {
          const index = (y * image.width + x) * 4
          if (image.data[index + 3] > 0) opaque++
          if (
            image.data[index] ||
            image.data[index + 1] ||
            image.data[index + 2]
          )
            colored++
          if (
            [0, 1, 2, 3].some(
              (channel) =>
                image.data[index + channel] !== image.data[first + channel]
            )
          )
            differentFromFirst++
        }
      return { opaque, colored, differentFromFirst }
    }
    q.resourceFacts = (runtime) =>
      (runtime?.raw.records ?? []).map((record) => {
        const objects = [...new Set(record.resources)]
        const owned = objects.flatMap((objects) => {
          if (!Array.isArray(objects.ownedDisposables))
            throw new Error(
              'Missing authoritative native ownedDisposables identity set'
            )
          return objects.ownedDisposables
        })
        const disposals = objects.flatMap(
          (objects) => objects.resourceDisposals
        )
        const byId = new Map(owned.map((resource) => [resource.id, resource]))
        const identitySetValid =
          byId.size === owned.length &&
          objects.every((objects) => {
            if (
              !objects.ownedDisposables.every(
                (entry) =>
                  entry.resource &&
                  typeof entry.role === 'string' &&
                  entry.type === entry.resource.type &&
                  typeof entry.resource.addEventListener === 'function' &&
                  typeof entry.capturedDispose === 'function'
              )
            )
              return false
            // Box groups have mandatory geometry/material identities; other
            // real allocation groups (for example QuadMesh + material) own
            // exactly their declared callable identities, not borrowed assets.
            if (!('main' in objects) && !('sibling' in objects)) return true
            if (!objects.main || !objects.sibling) return false
            const resources = {
              'main.mesh': objects.main,
              'sibling.mesh': objects.sibling,
              'main.geometry': objects.main.geometry,
              'sibling.geometry': objects.sibling.geometry,
              'main.material': objects.main.material,
              'sibling.material': objects.sibling.material,
            }
            return (
              [
                'main.geometry',
                'sibling.geometry',
                'main.material',
                'sibling.material',
              ].every((role) =>
                objects.ownedDisposables.some(
                  (entry) =>
                    entry.role === role && entry.resource === resources[role]
                )
              ) &&
              objects.ownedDisposables.every(
                (entry) => entry.resource === resources[entry.role]
              )
            )
          })
        const matches = (event, resource) =>
          event.id === resource.id &&
          event.target === resource.id &&
          event.owner === resource.id &&
          event.role === resource.role &&
          event.type === resource.type &&
          event.eventType === 'dispose' &&
          event.nativeTarget === resource.resource
        const expected = owned.map((resource) => ({
          id: resource.id,
          role: resource.role,
          type: resource.type,
          disposeMethod: resource.disposeMethod,
          calls: resource.calls,
          outcome: resource.outcome,
          events: resource.events,
          error:
            resource.error && String(resource.error.message ?? resource.error),
          nativeEvents: disposals.filter((event) => matches(event, resource))
            .length,
        }))
        return {
          renderer: record.id,
          ownedSets: objects.length,
          allDisposed: objects.every((objects) => objects.disposed),
          identitySetValid,
          expected,
          observed: disposals.map((event) => ({
            id: event.id,
            target: event.target,
            owner: event.owner,
            role: event.role,
            type: event.type,
            eventType: event.eventType,
            actualOwnedTarget:
              byId.has(event.id) && matches(event, byId.get(event.id)),
          })),
          exactlyOnce:
            identitySetValid &&
            expected.every(
              (resource) =>
                resource.calls === 1 &&
                resource.outcome === 'fulfilled' &&
                !resource.error &&
                resource.events === 1 &&
                resource.nativeEvents === 1
            ) &&
            disposals.length === expected.length &&
            disposals.every(
              (event) =>
                byId.has(event.id) && matches(event, byId.get(event.id))
            ),
        }
      })
  }
  async function snapshot(tab) {
    return tab.evaluate(() => window.__canvas.snapshot())
  }
  function fixtureResult(result) {
    if (result.ok) return result.value
    const thrown = result.thrown
    const error = new Error(
      [thrown.code ?? thrown.name, thrown.message].filter(Boolean).join(': ') ||
        'Fixture threw ' +
          (Object.hasOwn(thrown, 'value') ? String(thrown.value) : thrown.kind),
      { cause: thrown }
    )
    error.fixtureThrown = thrown
    throw error
  }
  async function invoke(tab, method, ...args) {
    return fixtureResult(
      await tab.evaluate(
        ({ method, args }) =>
          window.__canvasQualification.fixtureCall(() => {
            const runtime = window.__canvas
            if (!runtime || typeof runtime[method] !== 'function')
              throw new Error('Missing revision-2 fixture operation ' + method)
            return runtime[method](...args)
          }),
        { method, args }
      )
    )
  }
  async function waitFor(tab, predicate, arg) {
    await tab.waitForFunction(predicate, arg, {
      timeout: timeoutMs,
      polling: 25,
    })
  }
  async function settle(tab) {
    await invoke(tab, 'frameBoundaries', 3)
    await tab.evaluate(
      (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      idleMs
    )
    return snapshot(tab)
  }
  function check(outcome, name, ok, detail) {
    outcome.checks.push({
      name,
      ok: Boolean(ok),
      ...(detail === undefined ? {} : { detail }),
    })
    if (!ok) throw new Error(name)
  }
  function unavailable(outcome, reason, observed) {
    outcome.status = 'capability-unavailable'
    outcome.reason = reason
    if (observed !== undefined) outcome.capability = observed
  }
  function physical(state) {
    return (
      state.metrics.submitted + state.metrics.glDraws + state.metrics.glClears
    )
  }
  function frameCounts(state) {
    return state.consumers.map((item) => ({
      name: item.name,
      mounted: item.mounted,
      frames: item.frames,
    }))
  }
  function noNewLoans(before, after) {
    return (
      after.metrics.completed === before.metrics.completed &&
      after.consumers.every(
        (consumer) =>
          consumer.frames ===
          before.consumers.find(
            (initial) =>
              initial.name === consumer.name &&
              initial.renderer === consumer.renderer
          )?.frames
      )
    )
  }
  async function idle(tab, outcome, label) {
    const before = await settle(tab)
    await tab.evaluate(
      (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      idleMs
    )
    const after = await snapshot(tab)
    const delta = Object.fromEntries(
      [
        'renderCalls',
        'renderReturns',
        'submitted',
        'glDraws',
        'glClears',
        'workTicks',
        'completed',
        'hostCompleted',
      ].map((key) => [key, after.metrics[key] - before.metrics[key]])
    )
    check(
      outcome,
      label,
      Object.values(delta).every((value) => value === 0),
      {
        delta,
        housekeepingRAF: after.metrics.rafExecuted - before.metrics.rafExecuted,
      }
    )
    return after
  }
  async function ready(tab, outcome) {
    await waitFor(tab, () => {
      const state = window.__canvas?.snapshot()
      return (
        state?.current &&
        state.current.actualBackend &&
        (state.requested.host !== 'owned' ||
          state.states.some((item) => item.status === 'ready'))
      )
    })
    const state = await settle(tab)
    const backendMatches =
      ['webgpu', 'webgl2'].includes(state.current?.actualBackend) &&
      (backend !== 'webgl2' || state.current.actualBackend === 'webgl2')
    check(
      outcome,
      'post-init actual native backend',
      backendMatches,
      state.current?.actualBackend
    )
    check(
      outcome,
      'real native mesh, geometry and material',
      state.current.main.meshIdentity &&
        state.current.main.boxIdentity &&
        (state.current.main.normalMaterialIdentity ||
          state.current.main.classicMaterialIdentity),
      {
        mesh: state.current.main.id,
        geometry: state.current.main.geometry,
        material: state.current.main.material,
      }
    )
    outcome.actualBackend = state.current.actualBackend
    if (state.requested.host === 'owned') {
      const readyEvents = state.stateEvents.filter(
        (item) => item.state.status === 'ready'
      )
      check(
        outcome,
        'readiness follows real successful selected physical output, never init alone',
        readyEvents.length > 0 &&
          readyEvents.every(
            (item) =>
              item.renderReturns > 0 &&
              item.submitted + item.glDraws + item.glClears > 0
          ),
        readyEvents.map((item) => ({
          generation: item.state.generation,
          returns: item.renderReturns,
          submitted: item.submitted,
          glDraws: item.glDraws,
          glClears: item.glClears,
        }))
      )
    }
    return state
  }
  async function capture(
    tab,
    outcome,
    label,
    host = false,
    patch,
    expectedNativeDraws = 1,
    grainPatch
  ) {
    const before = await snapshot(tab)
    const image = await tab.evaluate(
      async ({ label, host, timeoutMs, patch, grainPatch }) => {
        const runtime = window.__canvas
        if (grainPatch) runtime.setGrain(grainPatch)
        if (patch) runtime.edit(patch, host ? 'host' : 'sdk')
        await (host
          ? runtime.captureHost(label, timeoutMs)
          : runtime.capture(label, timeoutMs))
        return window.__canvasQualification.imageStats(label)
      },
      { label, host, timeoutMs, patch, grainPatch }
    )
    const after = await snapshot(tab)
    check(
      outcome,
      label + ': real positive physical raster',
      image.width > 0 &&
        image.height > 0 &&
        image.opaque > 0 &&
        image.colored > 0 &&
        image.transitions > 0 &&
        physical(after) > physical(before),
      {
        ...image,
        physicalDelta: physical(after) - physical(before),
        renderDelta: after.metrics.renderReturns - before.metrics.renderReturns,
      }
    )
    if (!host) {
      const nativeCalls = after.metrics.renderCalls - before.metrics.renderCalls
      const nativeReturns =
        after.metrics.renderReturns - before.metrics.renderReturns
      check(
        outcome,
        label + ': one selected demand with successful expected native passes',
        typeof expectedNativeDraws === 'number'
          ? nativeCalls === expectedNativeDraws &&
              nativeReturns === expectedNativeDraws
          : nativeCalls >= expectedNativeDraws.minimum &&
              (expectedNativeDraws.maximum === undefined ||
                nativeCalls <= expectedNativeDraws.maximum) &&
              nativeReturns === nativeCalls,
        { expected: expectedNativeDraws, nativeCalls, nativeReturns }
      )
      const mounted = before.consumers.filter((item) => item.mounted)
      if (mounted.length) {
        check(
          outcome,
          label + ': one loan per live consumer',
          mounted.every(
            (item) =>
              after.consumers.find(
                (next) => next.name === item.name && next.mounted
              )?.frames ===
              item.frames + 1
          ),
          { before: frameCounts(before), after: frameCounts(after) }
        )
      } else
        check(
          outcome,
          label + ': one completed output',
          after.metrics.completed - before.metrics.completed === 1
        )
    }
    return after
  }
  async function retirement(tab, outcome, ids, label) {
    await waitFor(
      tab,
      (ids) => {
        const state = window.__canvas.snapshot()
        return ids.every((id) =>
          state.renderers.some(
            (item) =>
              item.id === id &&
              item.disposeCalls === 1 &&
              item.disposeSettled === 1
          )
        )
      },
      ids
    )
    const state = await snapshot(tab)
    for (const id of ids) {
      const renderer = state.renderers.find((item) => item.id === id)
      const resources = await tab.evaluate(() =>
        window.__canvasQualification.resourceFacts(window.__canvas)
      )
      const resource = resources.find((resource) => resource.renderer === id)
      check(
        outcome,
        label + ': exact owned renderer retirement ' + id,
        renderer.disposeCalls === 1 && renderer.disposeSettled === 1
      )
      check(
        outcome,
        label + ': every actual owned disposable identity retired once ' + id,
        resource &&
          resource.allDisposed &&
          resource.identitySetValid &&
          resource.exactlyOnce,
        resource
      )
    }
    return state
  }
  async function teardown(tab, outcome) {
    if (tab.isClosed()) return
    const cleaned = await tab.evaluate(async (timeoutMs) => {
      const q = window.__canvasQualification
      if (!q) return null
      const runtime = window.__canvas
      const baseline =
        runtime?.raw.preInstrumentationGlobals ?? q.fixtureBaseline
      if (baseline) q.fixtureBaseline = baseline
      let state, teardownError, timer
      const callbackAccessors = (runtime?.snapshot().rootCallbacks ?? [])
        .filter((root) => root.ownDescriptor?.get != null)
        .map((root) => ({
          scene: root.scene,
          accessorReads: root.accessorReads,
        }))
      try {
        q.nativeTailNewerRelease?.()
      } catch (error) {
        teardownError = String(error.stack ?? error)
      }
      try {
        if (runtime)
          state = await Promise.race([
            runtime.teardown(),
            new Promise((resolve, reject) => {
              timer = setTimeout(
                () =>
                  reject(
                    new Error(
                      'Awaited actual app teardown exceeded bounded deadline'
                    )
                  ),
                timeoutMs
              )
            }),
          ])
      } catch (error) {
        teardownError = String(error.stack ?? error)
      } finally {
        clearTimeout(timer)
      }
      let resources = [],
        resourceAuditError
      try {
        resources = q.resourceFacts(runtime)
      } catch (error) {
        resourceAuditError = String(error.stack ?? error)
      }
      let renderTargets = [],
        renderTargetAuditError
      try {
        const metadata = (state ?? runtime?.snapshot())?.renderTargets ?? []
        renderTargets = (runtime?.raw.renderTargets ?? []).map((entry) => {
          const observed = metadata.find((target) => target.id === entry.id)
          if (!observed)
            throw new Error(
              'Missing native render-target snapshot identity ' + entry.id
            )
          return {
            ...observed,
            nativeIdentity: entry.target?.isRenderTarget === true,
            nativeEventIdentity:
              entry.disposeEventTargets.length === 1 &&
              entry.disposeEventTargets[0] === entry.target &&
              observed.disposeEventIds.length === 1 &&
              observed.disposeEventIds[0] === entry.id,
          }
        })
      } catch (error) {
        renderTargetAuditError = String(error.stack ?? error)
      }
      let borrowedResources = [],
        borrowedResourceAuditError
      try {
        borrowedResources = (runtime?.raw.selectedRenders ?? []).flatMap(
          (selected) => {
            const postprocess = selected.postprocess
            if (!postprocess) return []
            return postprocess.borrowedResources.map((entry) => ({
              id: entry.id,
              role: entry.role,
              disposeEvents: entry.disposeEvents,
              disposeEventIds: [...entry.disposeEventIds],
              listenerRemoved: entry.listenerRemoved,
              actualListenerDetached: !entry.resource.hasEventListener(
                'dispose',
                entry.listener
              ),
              nativeIdentity:
                entry.role === 'postprocess.sharedGeometry'
                  ? entry.resource === postprocess.quad.geometry &&
                    entry.resource.isBufferGeometry === true
                  : entry.role === 'postprocess.sharedCamera' &&
                    entry.resource === postprocess.quad.camera &&
                    entry.resource.isCamera === true,
              neverOwned: !postprocess.resources.ownedDisposables.some(
                (owned) => owned.resource === entry.resource
              ),
            }))
          }
        )
      } catch (error) {
        borrowedResourceAuditError = String(error.stack ?? error)
      }
      let grains = [],
        grainAuditError
      try {
        grains = q.grainFacts?.() ?? []
      } catch (error) {
        grainAuditError = String(error.stack ?? error)
      }
      const observations = q.facts()
      const restored = q.restore(baseline)
      return {
        state: q.compact(state),
        callbackAccessors,
        resources,
        resourceAuditError,
        renderTargets,
        renderTargetAuditError,
        borrowedResources,
        borrowedResourceAuditError,
        grains,
        grainAuditError,
        observations,
        restored,
        teardownError,
        runtimeReleased: !window.__canvas,
      }
    }, timeoutMs)
    if (!cleaned) return
    let cleanups = outcome.cleanups
    if (cleanups == null) {
      cleanups = []
      outcome.cleanups = cleanups
    }
    cleanups.push(cleaned)
    check(
      outcome,
      'awaited app teardown and released fixture ownership',
      !cleaned.teardownError && cleaned.runtimeReleased,
      cleaned.teardownError
    )
    check(
      outcome,
      'conditionally restored all qualification/native global hooks',
      !cleaned.restored.errors.length &&
        ['raf', 'cancel', 'warn', 'error', 'adapter'].every(
          (key) => cleaned.restored[key]
        ),
      cleaned.restored
    )
    check(
      outcome,
      'no native unhandled rejection during teardown',
      cleaned.observations.unhandled.length === 0,
      cleaned.observations.unhandled
    )
    if (cleaned.state) {
      if (cleaned.callbackAccessors.length)
        check(
          outcome,
          'fixture teardown never evaluates native callback getters',
          cleaned.callbackAccessors.every((before) =>
            cleaned.state.rootCallbacks?.some(
              (after) =>
                after.scene === before.scene &&
                after.accessorReads === before.accessorReads
            )
          ),
          {
            before: cleaned.callbackAccessors,
            after: cleaned.state.rootCallbacks,
          }
        )
      check(
        outcome,
        'all real renderers disposed exactly once',
        cleaned.state.renderers.every(
          (item) => item.disposeCalls === 1 && item.disposeSettled === 1
        ),
        cleaned.state.renderers.map((item) => ({
          id: item.id,
          calls: item.disposeCalls,
          settled: item.disposeSettled,
        }))
      )
      check(
        outcome,
        'all attached real native child resources disposed exactly once',
        !cleaned.resourceAuditError &&
          cleaned.resources.every(
            (item) =>
              item.allDisposed && item.identitySetValid && item.exactlyOnce
          ),
        { resources: cleaned.resources, error: cleaned.resourceAuditError }
      )
      check(
        outcome,
        'all actual selected/opaque offscreen targets retire once with their own native dispose event',
        !cleaned.renderTargetAuditError &&
          cleaned.renderTargets.every(
            (target) =>
              target.nativeIdentity &&
              target.nativeEventIdentity &&
              target.disposeCalls === 1 &&
              target.disposeEvents === 1 &&
              target.disposed &&
              target.outcome === 'fulfilled' &&
              !target.error
          ),
        {
          targets: cleaned.renderTargets,
          error: cleaned.renderTargetAuditError,
        }
      )
      check(
        outcome,
        'official shared quad geometry/camera are never disposed and their actual observer listeners are released',
        !cleaned.borrowedResourceAuditError &&
          cleaned.borrowedResources.every(
            (resource) =>
              resource.nativeIdentity &&
              resource.neverOwned &&
              resource.disposeEvents === 0 &&
              resource.disposeEventIds.length === 0 &&
              resource.listenerRemoved &&
              resource.actualListenerDetached
          ),
        {
          resources: cleaned.borrowedResources,
          error: cleaned.borrowedResourceAuditError,
        }
      )
      check(
        outcome,
        'public Engine grain disposal releases its structural lease and actual observed native targets exactly once',
        !cleaned.grainAuditError &&
          cleaned.grains.every(
            (grain) =>
              grain.disposeCalls === 1 &&
              grain.disposeOutcome === 'fulfilled' &&
              !grain.disposeError &&
              !grain.leaseActive &&
              grain.leaseReleaseCalls === 1 &&
              grain.renderErrors.length === 0 &&
              grain.observerErrors.length === 0 &&
              grain.targets.every(
                (target) =>
                  target.nativeIdentity &&
                  target.disposeEvents === 1 &&
                  target.nativeEventIdentity &&
                  target.listenerRemoved &&
                  target.actualListenerDetached &&
                  !target.proofListenerAttached
              )
          ),
        { grains: cleaned.grains, error: cleaned.grainAuditError }
      )
      check(
        outcome,
        'no unhandled rejection',
        !cleaned.observations.unhandled.length &&
          !cleaned.state.errors.some(
            (item) => item.origin === 'unhandled rejection'
          ),
        cleaned.observations.unhandled
      )
      check(
        outcome,
        'no fixture restoration or disposal error',
        !cleaned.state.errors.some((item) =>
          /cleanup|teardown|dispos.*(?:throw|rejection)|retirement/.test(
            item.origin
          )
        ),
        cleaned.state.errors.filter((item) =>
          /cleanup|teardown|dispos.*(?:throw|rejection)|retirement/.test(
            item.origin
          )
        )
      )
    }
  }
  function route(patch = {}) {
    const url = new URL(base.href)
    url.search = ''
    for (const [key, value] of Object.entries({
      framework,
      backend,
      host: 'owned',
      lazyLoad: false,
      play: false,
      active: true,
      ...patch,
    }))
      url.searchParams.set(key, String(value))
    url.hash = ''
    return url.href
  }
  async function open(tab, outcome, patch = {}) {
    const response = await tab.goto(route(patch), {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    })
    if (!response?.ok())
      throw new Error('Real consumer navigation failed: ' + response?.status())
    await waitFor(tab, () =>
      Boolean(
        window.__canvas &&
          window.__canvasQualification &&
          typeof window.__canvas.raw.preInstrumentationGlobals?.error ===
            'function'
      )
    )
    const state = await snapshot(tab)
    check(
      outcome,
      'exact revision-2 fixture and pinned native Three',
      state.fixtureRevision === 2 &&
        state.versions.threeRevision === '186' &&
        /^[a-f0-9]{64}$/.test(state.generatorSha256),
      {
        revision: state.fixtureRevision,
        generatorSha256: state.generatorSha256,
      }
    )
    outcome.provenance = {
      generatorSha256: state.generatorSha256,
      versions: state.versions,
      url: tab.url(),
    }
    return response
  }
  async function ssrEvidence(tab, outcome, response, expected) {
    const html = await response.text()
    const evidence = await tab.evaluate(
      ({ html, expected }) => {
        const documentFromServer = new DOMParser().parseFromString(
          html,
          'text/html'
        )
        const app = documentFromServer.querySelector('#app')
        const state = JSON.parse(
          documentFromServer.querySelector('#fixture-state')?.textContent ??
            'null'
        )
        const before = window.__canvas.raw.events.find(
          (item) => item.type === 'before-hydration-or-mount'
        )
        return {
          serverSSR: app?.dataset.ssr === 'true',
          canvasCount: app?.querySelectorAll('canvas').length,
          fallback: app
            ?.querySelector('[data-fallback]')
            ?.getAttribute('data-fallback'),
          stateMatches:
            state?.kind === expected.framework &&
            Object.entries(expected.model).every(
              ([key, value]) => state.model[key] === value
            ),
          before: before && {
            ssr: before.ssr,
            canvasCount: before.canvasCount,
            fallbacks: before.fallbacks,
            sameHTML: app?.innerHTML === before.initialHTML,
          },
        }
      },
      { html, expected }
    )
    outcome.ssr = evidence
    check(
      outcome,
      'actual server-rendered deferred canvas-free fallback',
      evidence.serverSSR &&
        evidence.canvasCount === 0 &&
        evidence.fallback === 'deferred' &&
        evidence.stateMatches,
      evidence
    )
    check(
      outcome,
      'real client hydrates exact SSR markup without disabling SSR',
      evidence.before?.ssr === true &&
        evidence.before.canvasCount === 0 &&
        evidence.before.fallbacks.includes('deferred') &&
        evidence.before.sameHTML,
      evidence.before
    )
    const state = await snapshot(tab)
    check(
      outcome,
      'no hydration recovery/warning',
      !state.errors.some(
        (item) =>
          /hydration|recoverable/.test(item.origin) ||
          /hydration|did not match|mismatch/i.test(JSON.stringify(item.error))
      ),
      state.errors.map((item) => item.origin)
    )
  }
  async function hostSurvives(tab, outcome, previous, label) {
    await invoke(tab, 'hostAction', 'request')
    await capture(tab, outcome, label, true)
    const next = (await invoke(tab, 'hostFacts')).at(-1)
    check(
      outcome,
      label + ': host ownership and output policy survive',
      !next.closed &&
        next.renderer === previous.renderer &&
        next.scene === previous.scene &&
        next.camera === previous.camera &&
        next.environment === previous.environment &&
        next.controls === previous.controls &&
        next.controlsObject === previous.controlsObject &&
        next.renderFunction === previous.renderFunction &&
        next.onError === previous.onError &&
        next.onDeviceLost === previous.onDeviceLost &&
        JSON.stringify(next.frameworkAuthority) ===
          JSON.stringify(previous.frameworkAuthority) &&
        next.outputColorSpace === previous.outputColorSpace &&
        next.toneMapping === previous.toneMapping &&
        next.autoClear === previous.autoClear &&
        next.path.frames > previous.path.frames &&
        next.path.disposals === 0,
      { before: previous, after: next }
    )
    return next
  }
  async function mountHooks(tab, outcome) {
    await invoke(tab, 'set', { sdkFirst: true, sdkSecond: true })
    await waitFor(tab, () => {
      const state = window.__canvas.snapshot()
      return (
        state.consumers.filter((item) => item.mounted).length === 2 ||
        state.errors.some((item) =>
          /^actual foreign (React|Vue) consumer boundary:/.test(item.origin)
        )
      )
    })
    const state = await settle(tab)
    const pair = state.consumers.filter((item) => item.mounted)
    const admissionErrors = state.errors.filter((item) =>
      /^actual foreign (React|Vue) consumer boundary:/.test(item.origin)
    )
    outcome.consumerAdmission = { consumers: pair, errors: admissionErrors }
    check(
      outcome,
      'public borrowed consumer admission does not throw into its native host',
      admissionErrors.length === 0,
      admissionErrors
    )
    check(
      outcome,
      'two public native hook consumers share real host lifecycle',
      pair.length === 2 &&
        pair.every(
          (item) =>
            item.ownership === 'host' &&
            item.renderer === state.current.renderer
        ) &&
        pair[0].layoutState.status === 'initialized' &&
        pair[1].layoutState.status === 'initialized',
      pair.map((item) => ({
        name: item.name,
        ownership: item.ownership,
        layoutState: item.layoutState,
      }))
    )
    const shared = await tab.evaluate(() => {
      const pair = window.__canvas.raw.consumers.filter((item) => item.mounted)
      return pair.length === 2 && pair[0].lifecycle === pair[1].lifecycle
    })
    check(
      outcome,
      'native public consumers share actual lifecycle identity',
      shared
    )
    return state
  }
  function rootCallback(state) {
    const roots = (state.rootCallbacks ?? []).filter(
      (root) => root.scene === state.current?.scene
    )
    if (roots.length !== 1)
      throw new Error('Missing unique actual host root callback observation')
    return roots[0]
  }
  function preservedCurrent(outcome, before, after, label) {
    check(
      outcome,
      label +
        ': actual native root, child identities and enclosing context survive',
      after.current?.renderer === before.current.renderer &&
        after.current.scene === before.current.scene &&
        after.current.camera === before.current.camera &&
        after.current.context === before.current.context &&
        ['main', 'sibling'].every(
          (key) =>
            after.current[key].id === before.current[key].id &&
            after.current[key].parent === before.current[key].parent &&
            after.current[key].geometry === before.current[key].geometry &&
            after.current[key].material === before.current[key].material
        ),
      { before: before.current, after: after.current }
    )
  }
  function callbackDeliveries(outcome, before, after, label, accessor = false) {
    const previous = rootCallback(before)
    const current = rootCallback(after)
    const lastSequence = Math.max(
      0,
      ...previous.events.map((event) => event.sequence)
    )
    const events = current.events.filter(
      (event) => event.sequence > lastSequence
    )
    const beforeNative = before.renderers.find(
      (renderer) => renderer.id === before.current.renderer
    )
    const native = after.renderers.find(
      (renderer) => renderer.id === after.current.renderer
    )
    const deliveries = native.renderObservations.filter(
      (entry) =>
        entry.enteredOrder > beforeNative.renderObservationOrder &&
        entry.outcome === 'returned' &&
        entry.scene === after.current.scene &&
        entry.camera === after.current.camera
    )
    // Native output conversion can pass its internal target as Scene argument
    // four even though the public render entered (and now finishes) at default.
    const expectedCallbackTarget = previous.events.findLast(
      (entry) =>
        entry.phase === 'baseline' &&
        entry.scene === before.current.scene &&
        entry.camera === before.current.camera
    )?.target
    check(
      outcome,
      label +
        ': native Scene callback preserves its actual receiver and four arguments',
      deliveries.length > 0 &&
        events.length >= deliveries.length &&
        events.every(
          (event) =>
            event.thisId === after.current.scene &&
            event.argsLength === 4 &&
            event.renderer === after.current.renderer &&
            event.scene === after.current.scene &&
            event.camera === after.current.camera &&
            event.target === expectedCallbackTarget
        ),
      { deliveries, events, expectedCallbackTarget }
    )
    if (accessor)
      check(
        outcome,
        label +
          ': exactly one host getter read per actual native root callback delivery',
        current.currentCallback === null &&
          current.ownDescriptor?.get != null &&
          current.ownDescriptor.set === null &&
          current.accessorReads - previous.accessorReads ===
            deliveries.length &&
          events.filter((event) => event.phase === 'baseline').length ===
            deliveries.length &&
          events.filter((event) => event.phase === 'accessor-alternate')
            .length ===
            Math.floor(current.accessorReads / 2) -
              Math.floor(previous.accessorReads / 2),
        {
          before: previous,
          after: current,
          nativeDeliveries: deliveries.length,
        }
      )
    return events
  }
  async function observeSelectedLoans(tab, acquireNormal = false) {
    const result = await tab.evaluate((acquireNormal) => {
      const c = window.__canvas,
        q = window.__canvasQualification
      const lifecycle = c.raw.consumers.find(
        (consumer) => consumer.mounted
      ).lifecycle
      q.nativeCallbackLoans = []
      const initial = c.snapshot()
      const initialNative = initial.renderers.find(
        (renderer) => renderer.id === initial.current.renderer
      )
      let receipt = initialNative.renderObservationOrder
      const release = lifecycle.subscribeAfterRender((frame) => {
        const state = c.snapshot()
        const selected = state.selectedRenders.find(
          (entry) =>
            entry.lease === 'active' &&
            entry.renderer === state.current?.renderer
        )
        const native = state.renderers.find(
          (renderer) => renderer.id === state.current?.renderer
        )
        const work = (native?.nativeWorkObservations ?? []).filter(
          (entry) => entry.outcome === 'returned' && !entry.bindingError
        )
        const latest = (entries) =>
          entries.reduce(
            (result, entry) =>
              !result || entry.returnedOrder > result.returnedOrder
                ? entry
                : result,
            undefined
          )
        const finalWork = latest(work)
        const finalCall = native?.renderObservations.find(
          (entry) => entry.sequence === finalWork?.invocation
        )
        const postprocess = selected?.postprocess
        const source =
          postprocess &&
          latest(
            native.renderObservations.filter(
              (entry) =>
                entry.outcome === 'returned' &&
                entry.scene === state.current.scene &&
                entry.camera === state.current.camera &&
                entry.renderTarget === postprocess.sourceTarget &&
                entry.returnedOrder > receipt
            )
          )
        const sourceWork =
          source &&
          latest(
            work.filter(
              (entry) =>
                entry.invocation === source.sequence &&
                entry.renderTarget === postprocess.sourceTarget
            )
          )
        q.nativeCallbackLoans.push({
          sequence: frame.sequence,
          selected: selected?.id,
          calls: selected?.calls,
          returns: selected?.returns,
          state: lifecycle.rendererState.status,
          actualCanvas: frame.canvas === c.raw.current.renderer.domElement,
          actualDimensions:
            frame.width === c.raw.current.renderer.domElement.width &&
            frame.height === c.raw.current.renderer.domElement.height &&
            frame.width > 0 &&
            frame.height > 0,
          defaultPhysical: Boolean(
            finalWork &&
              finalWork.order > receipt &&
              finalWork.renderTarget === null &&
              finalWork.outputRenderTarget === null &&
              (!Object.hasOwn(finalWork, 'framebuffer') ||
                finalWork.framebuffer === null) &&
              finalCall?.outcome === 'returned' &&
              finalCall.returnedOrder > finalWork.returnedOrder
          ),
          freshSource: Boolean(
            sourceWork &&
              sourceWork.order > receipt &&
              sourceWork.returnedOrder < finalWork?.order &&
              source.returnedOrder < finalWork.order
          ),
          finalWork,
          finalCall,
          sourceWork,
          source,
        })
        receipt = native?.renderObservationOrder ?? receipt
      })
      q.nativeCallbackLoanRelease = release
      c.ownCleanup(release)
      if (acquireNormal)
        return q.fixtureCall(() => {
          // Observe and acquire in one turn; neither an unselected host draw
          // nor a previously published loan can enter the selected baseline.
          c.selectRender({ mode: 'normal' })
          return {
            consumers: initial.consumers.filter((entry) => entry.mounted),
            nativeInvocationSequence: initialNative.renderInvocationSequence,
          }
        })
    }, acquireNormal)
    if (acquireNormal) return fixtureResult(result)
  }
  async function checkSelectedLoans(
    tab,
    outcome,
    state,
    label,
    handoverAfterCalls
  ) {
    const loans = await tab.evaluate(
      () => window.__canvasQualification.nativeCallbackLoans
    )
    const selected = state.selectedRenders.find(
      (entry) =>
        entry.lease === 'active' && entry.renderer === state.current.renderer
    )
    const unpublished = selected ? selected.calls - loans.length : -1
    const missBudget = handoverAfterCalls === undefined ? 0 : 1
    check(
      outcome,
      label +
        ': every real SDK loan follows fresh final-default physical draw/submit',
      loans.length > 0 &&
        unpublished >= 0 &&
        unpublished <= missBudget &&
        loans.at(-1)?.calls === selected?.calls &&
        loans.every(
          (loan, index) =>
            loan.selected === selected.id &&
            loan.calls >= index + 1 &&
            loan.calls <= index + 1 + unpublished &&
            (index === 0 || loan.calls > loans[index - 1].calls) &&
            (loan.calls === index + 1 || index >= handoverAfterCalls) &&
            loan.returns === loan.calls &&
            loan.state === 'ready' &&
            loan.actualCanvas &&
            loan.actualDimensions &&
            loan.defaultPhysical &&
            (!selected.postprocess ||
              (loan.freshSource &&
                loan.finalCall.scene === selected.postprocess.quad &&
                loan.finalCall.camera === selected.postprocess.quadCamera &&
                loan.finalCall.scene !== state.current.scene &&
                loan.finalCall.camera !== state.current.camera))
        ),
      loans
    )
    return loans
  }
  async function qualifyRootCallback(tab, outcome, mode, handoff = false) {
    await open(tab, outcome, {
      host: 'foreign-common',
      sdkFirst: false,
      sdkSecond: false,
      contextValue: 'native-callback-' + mode,
    })
    await ready(tab, outcome)
    await capture(tab, outcome, mode + '-host-before-hooks', true)
    let before = await idle(
      tab,
      outcome,
      mode + ': host demand is initially idle'
    )
    const original = before
    const host = (await invoke(tab, 'hostFacts')).find(
      (entry) => entry.renderer === before.current.renderer && !entry.closed
    )
    if (!handoff) await invoke(tab, 'configureRootCallback', mode)
    const admission = !handoff ? await snapshot(tab) : null
    try {
      await mountHooks(tab, outcome)
    } catch (error) {
      try {
        await hostSurvives(
          tab,
          outcome,
          host,
          mode + '-host-after-admission-failure'
        )
      } catch (survivalError) {
        outcome.hostSurvivalAfterAdmissionError = String(
          survivalError.stack ?? survivalError
        )
      }
      throw error
    }
    const selectionBaseline = handoff
      ? await observeSelectedLoans(tab, true)
      : null
    if (!handoff) await invoke(tab, 'selectRender', { mode: 'normal' })
    if (handoff) {
      await waitFor(
        tab,
        () => window.__canvasQualification.nativeCallbackLoans.length > 0
      )
      const warmup = await idle(
        tab,
        outcome,
        mode +
          ': selection handover settles before a separate explicit capture demand'
      )
      let callbackWarmups = outcome.callbackWarmups
      if (callbackWarmups == null) {
        callbackWarmups = []
        outcome.callbackWarmups = callbackWarmups
      }
      callbackWarmups.push({
        mode,
        selectionBaseline,
        selected: warmup.selectedRenders,
        consumers: warmup.consumers,
        native: warmup.renderers.map((entry) => ({
          renderer: entry.id,
          calls: entry.renderCalls,
          returns: entry.renderReturns,
          observations: entry.renderObservations,
        })),
      })
      const selectedWarmup = warmup.selectedRenders.find(
        (entry) =>
          entry.lease === 'active' && entry.renderer === warmup.current.renderer
      )
      const warmupConsumers = warmup.consumers.filter((entry) => entry.mounted)
      const invocation = selectionBaseline.nativeInvocationSequence + 1
      check(
        outcome,
        mode +
          ': one selection invalidation settles as one callback and one real loan per consumer',
        selectedWarmup?.calls === 1 &&
          selectedWarmup.returns === 1 &&
          selectedWarmup.throws === 0 &&
          selectionBaseline.consumers.length === 2 &&
          warmupConsumers.length === 2 &&
          warmupConsumers.every((entry) => {
            const previous = selectionBaseline.consumers.find(
              (item) =>
                item.name === entry.name && item.renderer === entry.renderer
            )
            return (
              previous &&
              entry.frames === previous.frames + 1 &&
              entry.lastFrame?.sequence > (previous.lastFrame?.sequence ?? 0) &&
              entry.lastFrame.sequence ===
                warmupConsumers[0].lastFrame?.sequence &&
              entry.lastFrame.nativeInvocationSequence === invocation &&
              entry.lastFrame.nativeWork?.invocation === invocation
            )
          }),
        {
          selectionBaseline,
          selected: selectedWarmup,
          consumers: warmupConsumers,
        }
      )
      await checkSelectedLoans(
        tab,
        outcome,
        warmup,
        mode + ': selection warmup'
      )
      await capture(tab, outcome, mode + '-first-sdk-loan')
      before = await idle(
        tab,
        outcome,
        mode + ': first genuine SDK output is idle'
      )
      await checkSelectedLoans(tab, outcome, before, mode + ': initial output')
    } else {
      before = await settle(tab)
      callbackDeliveries(
        outcome,
        admission,
        before,
        mode + ': SDK admission',
        mode === 'accessor-own'
      )
    }
    const callbackBefore = rootCallback(before)
    const configured = handoff
      ? await invoke(tab, 'configureRootCallback', mode)
      : callbackBefore
    check(
      outcome,
      mode + ': actual requested host callback descriptor is installed',
      mode === 'nonextensible-inherited'
        ? !configured.extensible &&
            configured.ownDescriptor === null &&
            configured.currentCallback === configured.baselineCallback
        : mode === 'readonly-own' || mode === 'readonly-own-nested-default'
          ? configured.currentCallback === configured.baselineCallback &&
            configured.ownDescriptor?.configurable === false &&
            configured.ownDescriptor.writable === false
          : mode === 'harden-current' || mode === 'reflag-current'
            ? configured.currentCallback === callbackBefore.currentCallback &&
              configured.currentCallback !== configured.baselineCallback &&
              configured.ownDescriptor?.configurable ===
                (mode === 'reflag-current') &&
              configured.ownDescriptor.writable === true &&
              configured.ownDescriptor.enumerable !==
                callbackBefore.ownDescriptor?.enumerable
            : mode === 'newer-callback' || mode === 'saved-callback-after-tail'
              ? configured.currentCallback !== callbackBefore.currentCallback &&
                configured.currentCallback !== configured.baselineCallback
              : configured.currentCallback === null &&
                configured.ownDescriptor?.get != null &&
                configured.ownDescriptor.set === null,
      { before: callbackBefore, configured }
    )
    before = await snapshot(tab)
    if (mode === 'accessor-own') {
      const repeated = await snapshot(tab)
      check(
        outcome,
        mode + ': descriptor inspection never invokes the host getter',
        rootCallback(repeated).accessorReads ===
          rootCallback(before).accessorReads &&
          JSON.stringify(rootCallback(repeated).ownDescriptor) ===
            JSON.stringify(rootCallback(before).ownDescriptor)
      )
    }
    const observable =
      handoff && !['accessor-own', 'saved-callback-after-tail'].includes(mode)
    await capture(
      tab,
      outcome,
      mode + '-after-callback-change',
      !observable,
      { scale: 1.25, color: '#317be8' },
      // A changed data callback permits one unpublished handover attempt and
      // one coalesced recovery. All subsequent demands remain exactly one.
      mode === 'newer-callback' ? { minimum: 1, maximum: 2 } : 1
    )
    const after = await capture(
      tab,
      outcome,
      mode + '-second-native-delivery',
      !observable
    )
    const pixels = await tab.evaluate(
      ({ mode, handoff }) =>
        window.__canvas.difference(
          mode + (handoff ? '-first-sdk-loan' : '-host-before-hooks'),
          mode + '-after-callback-change'
        ),
      { mode, handoff }
    )
    check(
      outcome,
      mode + ': real host edits causally change the captured native output',
      pixels.changedPixels > 0,
      pixels
    )
    const events = callbackDeliveries(
      outcome,
      before,
      after,
      mode,
      mode === 'accessor-own'
    )
    if (mode === 'newer-callback')
      check(
        outcome,
        'newer host callback genuinely forwards its baseline',
        events.some((event) => event.phase === 'newer-callback') &&
          events.some((event) => event.phase === 'baseline'),
        events
      )
    if (mode === 'accessor-own')
      check(
        outcome,
        'native accessor delivery retains genuine alternating host callback choice',
        events.some((event) => event.phase === 'accessor-alternate') &&
          events.some((event) => event.phase === 'baseline'),
        events
      )
    if (observable)
      await checkSelectedLoans(
        tab,
        outcome,
        after,
        mode,
        mode === 'newer-callback'
          ? before.selectedRenders.find(
              (entry) =>
                entry.lease === 'active' &&
                entry.renderer === before.current.renderer
            )?.calls
          : undefined
      )
    else
      check(
        outcome,
        mode +
          ': unsupported observation never fabricates a new SDK loan/readiness',
        after.metrics.completed === before.metrics.completed &&
          (handoff ||
            (after.metrics.completed === 0 &&
              !after.stateEvents.some(
                (event) => event.state.status === 'ready'
              ))) &&
          after.consumers
            .filter((item) => item.mounted)
            .every((item) => {
              const previous = before.consumers.find(
                (entry) => entry.name === item.name
              )
              return (
                item.frames === previous.frames &&
                item.lastFrame?.sequence === previous.lastFrame?.sequence &&
                (handoff ||
                  (item.frames === 0 && item.state.status !== 'ready'))
              )
            }),
        { before: frameCounts(before), after: after.consumers }
      )
    const native = after.renderers.find(
      (entry) => entry.id === after.current.renderer
    )
    if (mode === 'saved-callback-after-tail') {
      const tail = rootCallback(after).savedCallbackTail
      const installed = configured.savedCallbackTail
      const beforeNative = before.renderers.find(
        (entry) => entry.id === before.current.renderer
      )
      const outers = native.renderObservations.filter(
        (entry) =>
          entry.enteredOrder > beforeNative.renderObservationOrder &&
          entry.scene === after.current.scene &&
          entry.outcome === 'returned'
      )
      const work = native.nativeWorkObservations.filter(
        (entry) => entry.outcome === 'returned' && !entry.bindingError
      )
      const latest = (entries) =>
        entries.reduce(
          (result, entry) =>
            !result || entry.returnedOrder > result.returnedOrder
              ? entry
              : result,
          undefined
        )
      const chronology = outers.map((outer) => {
        const inner = native.renderObservations.find(
          (entry) =>
            entry.parent === outer.sequence &&
            entry.scene === tail.scene &&
            entry.renderTarget === tail.target &&
            entry.outcome === 'returned'
        )
        const outerWork = latest(
          work.filter(
            (entry) =>
              entry.invocation === outer.sequence &&
              entry.renderTarget === null &&
              entry.outputRenderTarget === null
          )
        )
        const innerWork = latest(
          work.filter((entry) => entry.invocation === inner?.sequence)
        )
        const finalWork = latest(
          work.filter(
            (entry) =>
              entry.order > outer.enteredOrder &&
              entry.returnedOrder < outer.returnedOrder
          )
        )
        return { outer, inner, outerWork, innerWork, finalWork }
      })
      const entries = events.filter(
        (event) => event.phase === 'saved-tail-entry'
      )
      const forwarded = events.filter(
        (event) => event.phase === 'saved-callback'
      )
      const baselines = events.filter((event) => event.phase === 'baseline')
      const target = after.renderTargets.find(
        (entry) => entry.id === tail.target
      )
      check(
        outcome,
        'a genuine saved SDK callback invoked after newer native offscreen work cannot re-attest its enclosing output',
        installed.savedCallback === callbackBefore.currentCallback &&
          installed.savedCallback !== configured.baselineCallback &&
          installed.hook === configured.currentCallback &&
          tail.savedCallback === installed.savedCallback &&
          tail.hook === installed.hook &&
          tail.scene !== after.current.scene &&
          tail.active &&
          !tail.restored &&
          !tail.retired &&
          tail.calls - installed.calls === outers.length &&
          tail.calls === tail.returns &&
          tail.throws === 0 &&
          target?.width > 0 &&
          target.height > 0 &&
          target.disposeCalls === 0 &&
          target.disposeEvents === 0 &&
          !target.disposed &&
          tail.ownedDisposableIds.length > 0 &&
          tail.ownedDisposableIds.every((id) =>
            native.ownedDisposables.some(
              (entry) => entry.id === id && entry.calls === 0
            )
          ) &&
          chronology.length > 0 &&
          entries.length === chronology.length &&
          forwarded.length === entries.length &&
          baselines.length === entries.length &&
          entries.every(
            (entry, index) =>
              entry.sequence < forwarded[index].sequence &&
              entry.sequence < baselines[index].sequence
          ) &&
          chronology.every(
            ({ outer, inner, outerWork, innerWork, finalWork }) =>
              outer.renderTarget === null &&
              outer.outputRenderTarget === null &&
              inner?.camera === after.current.camera &&
              inner.depth === outer.depth + 1 &&
              outer.enteredOrder < inner.enteredOrder &&
              outerWork?.returnedOrder < inner.enteredOrder &&
              outerWork.returnedOrder < innerWork?.order &&
              innerWork.renderTarget === tail.target &&
              innerWork.outputRenderTarget === null &&
              innerWork.returnedOrder < outer.returnedOrder &&
              inner.returnedOrder < outer.returnedOrder &&
              finalWork?.sequence === innerWork.sequence &&
              (!Object.hasOwn(outerWork, 'framebuffer') ||
                outerWork.framebuffer === null) &&
              (!Object.hasOwn(innerWork, 'framebuffer') ||
                innerWork.framebuffer !== null)
          ),
        { installed, tail, target, entries, forwarded, baselines, chronology }
      )
    }
    if (mode === 'readonly-own-nested-default') {
      const nested = rootCallback(after).nestedDefault
      const previous = rootCallback(before).nestedDefault
      const marker = Math.max(
        0,
        ...(previous?.events ?? []).map((event) => event.sequence)
      )
      const events = (nested?.events ?? []).filter(
        (event) => event.sequence > marker
      )
      const nestedReturns = events.filter(
        (event) =>
          event.phase === 'nested-default' && event.outcome === 'returned'
      )
      const work = native.nativeWorkObservations.filter(
        (entry) => entry.outcome === 'returned' && !entry.bindingError
      )
      const latest = (entries) =>
        entries.reduce(
          (result, entry) =>
            !result || entry.returnedOrder > result.returnedOrder
              ? entry
              : result,
          undefined
        )
      const chronology = nestedReturns.map((event) => {
        const inner = native.renderObservations.find(
          (entry) => entry.sequence === event.invocation
        )
        const outer = native.renderObservations.find(
          (entry) => entry.sequence === inner?.parent
        )
        const innerWork = latest(
          work.filter((entry) => entry.invocation === inner?.sequence)
        )
        const outerWork = latest(
          work.filter((entry) => entry.invocation === outer?.sequence)
        )
        const finalWork =
          outer &&
          latest(
            work.filter(
              (entry) =>
                entry.order > outer.enteredOrder &&
                entry.returnedOrder < outer.returnedOrder
            )
          )
        return { event, inner, outer, innerWork, outerWork, finalWork }
      })
      check(
        outcome,
        'unobservable enclosing Scene revokes a real nested-default candidate before its later physical output',
        nested?.scene !== after.current.scene &&
          nested.beforeCallback != null &&
          nested.calls > previous.calls &&
          nested.calls === nested.returns &&
          nested.throws === 0 &&
          !nested.retired &&
          nested.ownedDisposableIds.length > 0 &&
          nested.ownedDisposableIds.every((id) =>
            native.ownedDisposables.some(
              (entry) => entry.id === id && entry.calls === 0
            )
          ) &&
          chronology.length > 0 &&
          chronology.every(
            ({ event, inner, outer, innerWork, outerWork, finalWork }) =>
              inner?.scene === nested.scene &&
              inner.camera === after.current.camera &&
              inner.renderTarget === null &&
              inner.outputRenderTarget === null &&
              inner.outcome === 'returned' &&
              inner.parent === event.parent &&
              outer?.scene === after.current.scene &&
              outer.outcome === 'returned' &&
              inner.depth === outer.depth + 1 &&
              inner.enteredOrder > outer.enteredOrder &&
              inner.returnedOrder < outerWork?.order &&
              innerWork?.renderTarget === null &&
              innerWork.outputRenderTarget === null &&
              outerWork?.renderTarget === null &&
              outerWork.outputRenderTarget === null &&
              innerWork.returnedOrder < outerWork.order &&
              outerWork.returnedOrder < outer.returnedOrder &&
              finalWork?.sequence === outerWork.sequence &&
              (!Object.hasOwn(innerWork, 'framebuffer') ||
                innerWork.framebuffer === null) &&
              (!Object.hasOwn(outerWork, 'framebuffer') ||
                outerWork.framebuffer === null) &&
              events.some(
                (entry) =>
                  entry.phase === 'before-callback' &&
                  entry.invocation === outer.sequence &&
                  entry.outcome === 'returned'
              ) &&
              events.some(
                (entry) =>
                  entry.phase === 'outer-return' &&
                  entry.invocation === outer.sequence &&
                  entry.outcome === 'returned'
              )
          ),
        { nested, chronology }
      )
    }
    check(
      outcome,
      mode + ': native host drawing is not suppressed or made to throw',
      native.renderThrows === 0 &&
        after.selectedRenders.every(
          (entry) =>
            entry.calls > 0 &&
            entry.calls === entry.returns &&
            entry.throws === 0
        ) &&
        after.errors.every((entry) => entry.origin === 'console.warn'),
      { native, selected: after.selectedRenders, errors: after.errors }
    )
    preservedCurrent(outcome, original, after, mode)
    await idle(tab, outcome, mode + ': paused native work remains zero')
    if (handoff)
      await tab.evaluate(() =>
        window.__canvasQualification.nativeCallbackLoanRelease()
      )
    await invoke(tab, 'releaseRender')
    await invoke(tab, 'removeAllConsumers')
    await waitFor(tab, () =>
      window.__canvas.snapshot().consumers.every((item) => !item.mounted)
    )
    const retired = await settle(tab)
    const preserved = rootCallback(retired)
    const expectedRetiredCallback =
      mode === 'harden-current' || mode === 'reflag-current'
        ? configured.baselineCallback
        : configured.currentCallback
    check(
      outcome,
      mode +
        ': SDK retirement removes its own hook and preserves host callback identity and descriptor attributes',
      preserved.currentCallback === expectedRetiredCallback &&
        JSON.stringify(preserved.ownDescriptor) ===
          JSON.stringify(configured.ownDescriptor) &&
        preserved.extensible === configured.extensible &&
        retired.renderers.every((entry) => entry.disposeCalls === 0),
      { expected: configured, actual: preserved }
    )
    await hostSurvives(tab, outcome, host, mode + '-host-after-sdk-retirement')
    const survived = await snapshot(tab)
    callbackDeliveries(
      outcome,
      retired,
      survived,
      mode + ': retired host',
      mode === 'accessor-own'
    )
    check(
      outcome,
      mode + ': surviving host preserves the exact callback descriptor',
      rootCallback(survived).currentCallback === expectedRetiredCallback &&
        JSON.stringify(rootCallback(survived).ownDescriptor) ===
          JSON.stringify(configured.ownDescriptor)
    )
    if (mode === 'saved-callback-after-tail') {
      const tail = rootCallback(survived).savedCallbackTail
      const previous = preserved.savedCallbackTail
      const native = survived.renderers.find(
        (entry) => entry.id === survived.current.renderer
      )
      const target = survived.renderTargets.find(
        (entry) => entry.id === tail.target
      )
      check(
        outcome,
        'the newer host wrapper and saved native forwarding survive SDK retirement with all reachable tail resources live',
        tail.hook === configured.currentCallback &&
          tail.savedCallback === configured.savedCallbackTail.savedCallback &&
          tail.scene === previous.scene &&
          tail.target === previous.target &&
          tail.active &&
          !tail.restored &&
          !tail.retired &&
          tail.calls > previous.calls &&
          tail.calls === tail.returns &&
          tail.throws === 0 &&
          target?.disposeCalls === 0 &&
          target.disposeEvents === 0 &&
          !target.disposed &&
          tail.ownedDisposableIds.every((id) =>
            native.ownedDisposables.some(
              (entry) => entry.id === id && entry.calls === 0
            )
          ),
        { tail, target }
      )
    }
    if (mode === 'readonly-own-nested-default') {
      const nested = rootCallback(survived).nestedDefault
      const native = survived.renderers.find(
        (entry) => entry.id === survived.current.renderer
      )
      check(
        outcome,
        'SDK retirement leaves the genuine nested host scene and all its owned resources live',
        !nested.retired &&
          !nested.restored &&
          nested.beforeCallback === configured.nestedDefault.beforeCallback &&
          nested.scene === configured.nestedDefault.scene &&
          nested.calls > preserved.nestedDefault.calls &&
          nested.calls === nested.returns &&
          nested.throws === 0 &&
          nested.ownedDisposableIds.every((id) =>
            native.ownedDisposables.some(
              (entry) => entry.id === id && entry.calls === 0
            )
          ),
        nested
      )
    }
    preservedCurrent(outcome, original, survived, mode + ': retired host')
    let rootCallbackModes = outcome.rootCallbackModes
    if (rootCallbackModes == null) {
      rootCallbackModes = []
      outcome.rootCallbackModes = rootCallbackModes
    }
    rootCallbackModes.push({
      mode,
      handoff,
      configured,
      before: rootCallback(before),
      pixels,
      after: rootCallback(after),
      retired: preserved,
      survived: rootCallback(survived),
    })
  }

  function nativeOutput(state, receipt, expectedOutput = null) {
    const record = state.renderers.find((item) => item.id === receipt.renderer)
    const invocation = record.renderObservations.find(
      (entry) => entry.sequence === receipt.nativeInvocationSequence
    )
    const valid =
      invocation?.outcome === 'returned' &&
      invocation.scene === state.current.scene &&
      invocation.camera === state.current.camera &&
      invocation.renderTarget === null &&
      invocation.outputRenderTarget === expectedOutput &&
      invocation.returnedOrder <= receipt.nativeObservationOrder
    const work = valid
      ? record.nativeWorkObservations.findLast(
          (entry) =>
            entry.invocation === invocation.sequence &&
            entry.outputRenderTarget === expectedOutput &&
            entry.outcome === 'returned' &&
            !entry.bindingError &&
            (entry.kind === 'submit' || entry.kind.startsWith('draw')) &&
            (expectedOutput === null
              ? entry.renderTarget === null &&
                (!Object.hasOwn(entry, 'framebuffer') ||
                  entry.framebuffer === null)
              : !Object.hasOwn(entry, 'framebuffer') ||
                entry.framebuffer !== null) &&
            entry.returnedOrder < invocation.returnedOrder
        )
      : undefined
    return { invocation, work }
  }
  async function selectionTurn(tab, mode, acquire = true) {
    if (acquire)
      fixtureResult(
        await tab.evaluate(
          (mode) =>
            window.__canvasQualification.fixtureCall(() => {
              const c = window.__canvas
              c.releaseRender()
              c.selectRender({ mode })
            }),
          mode
        )
      )
    await waitFor(
      tab,
      (mode) =>
        Boolean(
          window.__canvas.raw.selectedRenders.findLast(
            (entry) => entry.mode === mode
          )?.firstTurn
        ),
      mode
    )
    return (await snapshot(tab)).selectedRenders.findLast(
      (entry) => entry.mode === mode
    )
  }
  async function qualifyCanvasTarget(tab, outcome, owned) {
    if (owned) {
      await open(tab, outcome, { initialSelection: true, active: false })
      await selectionTurn(tab, 'empty', false)
    } else {
      await open(tab, outcome, {
        host: 'foreign-common',
        sdkFirst: false,
        sdkSecond: false,
      })
      await ready(tab, outcome)
      await mountHooks(tab, outcome)
    }
    const baseline = await idle(
      tab,
      outcome,
      'A/B target probes start without pending work'
    )
    const gpu = baseline.current.actualBackend === 'webgpu'
    check(
      outcome,
      'target probe uses the actual common Three backend',
      (gpu || baseline.current.actualBackend === 'webgl2') &&
        (backend !== 'webgl2' || !gpu),
      baseline.current.actualBackend
    )
    outcome.actualBackend = baseline.current.actualBackend
    const red = ([r, g, b, a]) => a === 255 && r > 120 && r > 2 * Math.max(g, b)
    const blue = ([r, g, b, a]) =>
      a === 255 && b > 120 && b > 2 * Math.max(r, g)
    const equalPixel = (a, b) => a.every((value, index) => value === b[index])
    const modes = [
      'canvas-b-at-entry',
      'canvas-b-in-pass',
      'canvas-b-with-nested-a',
      'canvas-conversion',
    ]
    for (const mode of modes) {
      const selected = await selectionTurn(tab, mode)
      const state = await snapshot(tab)
      const { before, after, canvasOutput: raster } = selected.firstTurn
      const conversion = mode === 'canvas-conversion'
      const preselected = mode === 'canvas-b-at-entry'
      const nested = mode === 'canvas-b-with-nested-a'
      const record = state.renderers.find(({ id }) => id === selected.renderer)
      const outer = record.renderObservations.find(
        ({ sequence }) => sequence === raster.entry
      )
      const inner = record.renderObservations.find(
        ({ sequence }) => sequence === raster.nestedInvocation
      )
      const passWork = (invocation) =>
        record.nativeWorkObservations.filter(
          (work) =>
            invocation &&
            work.invocation === invocation.sequence &&
            work.outcome === 'returned' &&
            work.outputRenderTarget === null &&
            (gpu ? work.kind === 'submit' : work.kind.startsWith('draw')) &&
            invocation.enteredOrder < work.order &&
            work.returnedOrder < invocation.returnedOrder
        )
      const defaultWork = (invocation) =>
        passWork(invocation).findLast(
          (work) =>
            work.renderTarget === null &&
            (gpu || (work.framebuffer === null && work.canvas === raster.a))
        )
      const work = defaultWork(outer)
      const nestedWork = defaultWork(inner)
      check(
        outcome,
        mode +
          ': real root invocation draws to the native destination, not the logical selector at return',
        raster.a !== raster.b &&
          raster.entryCanvas === (preselected ? raster.b : raster.a) &&
          raster.exitCanvas === (preselected ? raster.b : raster.a) &&
          (preselected ||
            (raster.objectSawB &&
              raster.switchInvocation === outer?.sequence &&
              raster.restoreInvocation === outer.sequence)) &&
          raster.conversion === conversion &&
          raster.sameNormalTargets &&
          outer?.scene === state.current.scene &&
          outer.camera === state.current.camera &&
          outer.outcome === 'returned' &&
          outer.depth === 1 &&
          outer.renderTarget === null &&
          outer.outputRenderTarget === null &&
          Boolean(work) &&
          after.nativeInvocationSequence === outer.sequence + Number(nested) &&
          (conversion
            ? passWork(outer).some(
                (source) =>
                  source.renderTarget !== null &&
                  (gpu || source.framebuffer !== null) &&
                  source.returnedOrder < work.order
              )
            : true) &&
          (nested
            ? inner?.parent === outer.sequence &&
              inner.scene === raster.nestedScene &&
              inner.camera === outer.camera &&
              inner.outcome === 'returned' &&
              Boolean(nestedWork) &&
              inner.returnedOrder < work.order &&
              blue(raster.nestedA)
            : true) &&
          (gpu && !conversion
            ? red(raster.finalB) &&
              raster.initialB[3] === 0 &&
              equalPixel(
                raster.finalA,
                nested ? raster.nestedA : raster.initialA
              )
            : red(raster.finalA) && equalPixel(raster.finalB, raster.initialB)),
        { raster, outer, inner, work, nestedWork }
      )
      const admitted = !gpu || conversion
      const { loans } = selected.firstTurn
      check(
        outcome,
        mode + ': only physical A earns a loan for the selected invocation',
        (admitted
          ? after.completed === before.completed + loans.length &&
            after.status === 'ready' &&
            loans.length === (owned ? 1 : 2) &&
            loans.every(
              (loan) =>
                loan?.canvas === raster.a &&
                loan.width === raster.width &&
                loan.height === raster.height &&
                loan.nativeInvocationSequence ===
                  after.nativeInvocationSequence &&
                loan.nativeWork?.invocation === outer.sequence &&
                loan.nativeObservationOrder >= outer.returnedOrder
            ) &&
            loans.every((loan) => loan.sequence === loans[0].sequence)
          : after.completed === before.completed &&
            after.ready === before.ready &&
            after.status === before.status) &&
          (!owned ||
            !gpu ||
            (conversion
              ? before.status === 'initialized' &&
                after.ready === before.ready + 1
              : before.status === 'initialized' && after.ready === 0)),
        { before, after, loans }
      )
      await idle(tab, outcome, mode + ': native demand returns to idle')
    }
    await invoke(tab, 'releaseRender')
  }

  async function qualifyLoanRevocation(tab, outcome) {
    await open(tab, outcome, {
      host: 'foreign-common',
      sdkFirst: false,
      sdkSecond: false,
    })
    await ready(tab, outcome)
    await mountHooks(tab, outcome)
    await invoke(tab, 'selectRender', { mode: 'normal' })
    await idle(tab, outcome, 'selected borrowed root starts idle')
    await tab.evaluate(() => {
      const c = window.__canvas
      const session = c.raw.current
      const { lifecycle } = c.raw.consumers.find(({ mounted }) => mounted)
      const { renderer, scene, objects } = session
      const nested = scene.clone(false)
      nested.background = scene.background.clone().set('#e54411')
      nested.environment = null
      nested.add(objects.sibling.clone())
      const proof = {
        nestedScene: c.identify(nested),
        canvas: c.identify(renderer.domElement),
        first: [],
        second: [],
      }
      window.__canvasQualification.loanRevocation = proof
      const sample = (frame) => ({
        sequence: frame.sequence,
        canvas: c.identify(frame.canvas),
        ...c.sampleOutput(session, lifecycle),
      })
      c.ownCleanup(
        lifecycle.subscribeAfterRender((frame) => {
          const receipt = sample(frame)
          proof.first.push(receipt)
          if (proof.first.length === 1) {
            receipt.before = c.copyCanvasCorner(frame.canvas)
            renderer.render(nested, session.camera())
            receipt.after = c.copyCanvasCorner(frame.canvas)
            receipt.redraw = c.sampleOutput(session, lifecycle)
          }
        })
      )
      c.ownCleanup(
        lifecycle.subscribeAfterRender((frame) =>
          proof.second.push(sample(frame))
        )
      )
      lifecycle.invalidate()
    })
    await waitFor(
      tab,
      () => window.__canvasQualification.loanRevocation.first.length > 0
    )
    const state = await idle(
      tab,
      outcome,
      'the revoking draw does not schedule another frame'
    )
    const revoked = await tab.evaluate(
      () => window.__canvasQualification.loanRevocation
    )
    const [first] = revoked.first
    const record = state.renderers.find(({ id }) => id === first.renderer)
    const { invocation: original, work: originalWork } = nativeOutput(
      state,
      first
    )
    const inv = record.renderObservations.find(
      ({ sequence }) => sequence === first.redraw.nativeInvocationSequence
    )
    const work = first.redraw.nativeWork
    check(
      outcome,
      'a later real A draw interrupts publication between synchronous subscribers',
      revoked.first.length === 1 &&
        revoked.second.length === 0 &&
        first.canvas === revoked.canvas &&
        first.after[0] > first.after[2] + 30 &&
        first.after.some((value, index) => value !== first.before[index]) &&
        Boolean(originalWork) &&
        inv?.scene === revoked.nestedScene &&
        inv.camera === original?.camera &&
        inv.renderTarget === null &&
        inv.outputRenderTarget === null &&
        inv.outcome === 'returned' &&
        inv.enteredOrder > original.returnedOrder &&
        work.invocation === inv.sequence &&
        work.outcome === 'returned' &&
        work.order > inv.enteredOrder &&
        work.returnedOrder < inv.returnedOrder &&
        (state.current.actualBackend === 'webgpu'
          ? work.kind === 'submit'
          : work.kind.startsWith('draw') &&
            work.framebuffer === null &&
            work.canvas === revoked.canvas),
      { revoked, original, inv, work }
    )
    await tab.evaluate(() =>
      window.__canvas.raw.consumers
        .find(({ mounted }) => mounted)
        .lifecycle.invalidate()
    )
    await waitFor(
      tab,
      () => window.__canvasQualification.loanRevocation.second.length > 0
    )
    const recovered = await idle(
      tab,
      outcome,
      'the explicitly requested recovery frame returns to idle'
    )
    const { first: firstRows, second: secondRows } = await tab.evaluate(
      () => window.__canvasQualification.loanRevocation
    )
    const [next] = secondRows
    check(
      outcome,
      'both subscribers receive the same newer genuine A loan on explicit demand',
      firstRows.length === 2 &&
        secondRows.length === 1 &&
        next.sequence > first.sequence &&
        next.sequence === firstRows[1].sequence &&
        next.canvas === revoked.canvas &&
        next.nativeInvocationSequence ===
          firstRows[1].nativeInvocationSequence &&
        next.nativeInvocationSequence > inv.sequence &&
        Boolean(nativeOutput(recovered, next).work),
      { firstRows, secondRows }
    )
    await invoke(tab, 'releaseRender')
  }

  async function qualifyOwnedSelection(tab, outcome) {
    await open(tab, outcome, { initialSelection: true, active: false })
    const empty = (await selectionTurn(tab, 'empty', false)).firstTurn
    const loadingFallback = await tab.evaluate(() =>
      Boolean(document.querySelector('.stage [data-fallback="loading"]'))
    )
    check(
      outcome,
      'initial public no-op leaves the real owner initialized without output or a loan',
      loadingFallback &&
        empty.before.status === 'initialized' &&
        empty.after.status === 'initialized' &&
        empty.after.ready === 0 &&
        empty.after.completed === 0 &&
        empty.after.calls === 0 &&
        empty.after.nativeWorkSequence === empty.before.nativeWorkSequence,
      { empty, loadingFallback }
    )
    const offscreen = await selectionTurn(tab, 'output-target')
    const off = offscreen.firstTurn
    const offNative = nativeOutput(
      await snapshot(tab),
      off.after,
      offscreen.target
    )
    check(
      outcome,
      'native output-target-only draw is offscreen and cannot acknowledge a first frame',
      off.before.status === 'initialized' &&
        off.after.status === 'initialized' &&
        off.after.calls === off.before.calls + 1 &&
        off.after.returns === off.before.returns + 1 &&
        off.after.outputReturns === off.before.outputReturns + 1 &&
        off.after.defaultReturns === 0 &&
        off.after.ready === 0 &&
        off.after.completed === 0 &&
        Boolean(offNative.work),
      { turn: off, native: offNative }
    )
    await tab.evaluate(() => {
      const c = window.__canvas
      c.raw.current.onFirstReady = () => {
        window.__canvasQualification.selectionFirstReady = c.sampleOutput()
      }
    })
    const revoked = (await selectionTurn(tab, 'draw-release')).firstTurn
    const revokedNative = nativeOutput(await snapshot(tab), revoked.after)
    check(
      outcome,
      'same-turn lease release discards its own genuine default-output invocation',
      revoked.lease === 'released' &&
        revoked.before.status === 'initialized' &&
        revoked.after.status === 'initialized' &&
        revoked.after.calls === revoked.before.calls + 1 &&
        revoked.after.defaultReturns === revoked.before.defaultReturns + 1 &&
        revoked.after.ready === 0 &&
        revoked.after.completed === 0 &&
        Boolean(revokedNative.work),
      { turn: revoked, native: revokedNative }
    )
    await ready(tab, outcome)
    const recovered = await capture(tab, outcome, 'later-owned-default')
    const firstReady = await tab.evaluate(
      () => window.__canvasQualification.selectionFirstReady
    )
    const firstNative = firstReady && nativeOutput(recovered, firstReady)
    const capturedNative = nativeOutput(
      recovered,
      recovered.current.lastCompletion
    )
    check(
      outcome,
      'first ready and the later copied loan each follow a newer actual default output',
      firstReady?.renderer === revoked.after.renderer &&
        firstReady.generation === revoked.after.generation &&
        firstReady.nativeInvocationSequence >
          revoked.after.nativeInvocationSequence &&
        firstReady.defaultReturns > revoked.after.defaultReturns &&
        Boolean(firstNative.work) &&
        recovered.current.lastCompletion.nativeInvocationSequence >=
          firstReady.nativeInvocationSequence &&
        Boolean(capturedNative.work),
      { firstReady, firstNative, capturedNative }
    )
  }
  async function qualifyOwnedRegistrations(tab, outcome) {
    await open(tab, outcome, { initialSelection: true, active: false })
    await selectionTurn(tab, 'empty', false)
    const image = await tab.evaluate(async (timeoutMs) => {
      const c = window.__canvas,
        q = window.__canvasQualification
      const session = c.raw.current
      const { lifecycle, renderer } = session
      const rows = { self: [], late: [], removed: [], readyAdded: [] }
      const loan = (frame) => ({
        ...c.sampleOutput(),
        sequence: frame.sequence,
        actualCanvas: frame.canvas === renderer.domElement,
        actualDimensions:
          frame.width === renderer.domElement.width &&
          frame.height === renderer.domElement.height,
      })
      let self, late, readyAdded
      const listener = (frame) => {
        rows.self.push(loan(frame))
        self()
        if (rows.self.length < 3) {
          self = lifecycle.subscribeAfterRender(listener)
          lifecycle.invalidate()
        }
        if (rows.self.length === 1) {
          remove()
          late = lifecycle.subscribeAfterRender((next) => {
            rows.late.push(loan(next))
            late()
          })
        }
      }
      self = lifecycle.subscribeAfterRender(listener)
      const remove = lifecycle.subscribeAfterRender((frame) =>
        rows.removed.push(loan(frame))
      )
      session.onFirstReady = () => {
        rows.firstReady = c.sampleOutput()
        readyAdded = lifecycle.subscribeAfterRender((frame) => {
          rows.readyAdded.push(loan(frame))
          readyAdded()
        })
      }
      c.ownCleanup(() => {
        session.onFirstReady = undefined
        self?.()
        remove()
        late?.()
        readyAdded?.()
      })
      q.registrationRows = rows
      // Acquisition and first capture demand are one JS turn, with no
      // intervening native default frame between no-op and the new lease.
      c.releaseRender()
      c.selectRender({ mode: 'normal' })
      await c.capture('first-selected-registration', timeoutMs)
      return q.imageStats('first-selected-registration')
    }, timeoutMs)
    await waitFor(
      tab,
      () => window.__canvasQualification.registrationRows.self.length >= 3
    )
    const state = await ready(tab, outcome)
    const rows = await tab.evaluate(
      () => window.__canvasQualification.registrationRows
    )
    const witnesses = rows.self.map((receipt) => nativeOutput(state, receipt))
    const distinct = rows.self.every(
      (row, index) =>
        row.actualCanvas &&
        row.actualDimensions &&
        (index === 0 ||
          (row.sequence > rows.self[index - 1].sequence &&
            row.nativeInvocationSequence >
              rows.self[index - 1].nativeInvocationSequence))
    )
    const sameLoan = (a, b) =>
      a?.actualCanvas &&
      a.actualDimensions &&
      a.sequence === b.sequence &&
      a.nativeInvocationSequence === b.nativeInvocationSequence
    check(
      outcome,
      'self-reinsert waits for distinct native defaults, late and first-ready adds start next frame, removal skips its turn',
      rows.self.length === 3 &&
        distinct &&
        witnesses.every(({ work }) => Boolean(work)) &&
        rows.firstReady?.nativeInvocationSequence ===
          rows.self[0].nativeInvocationSequence &&
        rows.removed.length === 0 &&
        rows.late.length === 1 &&
        sameLoan(rows.late[0], rows.self[1]) &&
        rows.readyAdded.length === 1 &&
        sameLoan(rows.readyAdded[0], rows.self[1]) &&
        image.opaque > 0 &&
        image.colored > 0 &&
        image.transitions > 0,
      { rows, witnesses, image }
    )
    await invoke(tab, 'releaseRender')
  }

  async function qualifyReactDisconnect(tab, outcome, throwsUndefined) {
    await open(tab, outcome, { active: false })
    await ready(tab, outcome)
    await capture(tab, outcome, 'fiber-connected-before-fault')
    const before = await idle(
      tab,
      outcome,
      'connected Fiber settles before retirement'
    )
    await tab.evaluate((throwsUndefined) => {
      const c = window.__canvas
      const original = throwsUndefined
        ? undefined
        : new Error('Fixture Fiber disconnect original')
      window.__canvasQualification.disconnectFault =
        c.raw.current.armDisconnectFault(original)
      c.unmount()
    }, throwsUndefined)
    await waitFor(tab, () =>
      window.__canvas.raw.errors.some(
        (entry) => entry.origin === 'Canvas onError'
      )
    )
    const state = await retirement(
      tab,
      outcome,
      [before.current.renderer],
      'faulted Fiber retirement'
    )
    const receipt = await tab.evaluate(() => {
      const c = window.__canvas
      const fault = window.__canvasQualification.disconnectFault
      const diagnostic = c.raw.errors.filter(
        (entry) => entry.origin !== 'console.warn'
      )
      return {
        calls: fault.calls,
        childRetiredAt: fault.childRetiredAt,
        disconnectedAt: fault.disconnectedAt,
        nativeDisconnected: fault.nativeDisconnected,
        diagnostics: diagnostic.map(({ error, origin }) => ({
          origin,
          code: error?.code,
          exactCause:
            error != null &&
            Object.hasOwn(error, 'cause') &&
            error.cause === fault.original,
        })),
      }
    })
    const record = state.renderers.find(
      (item) => item.id === before.current.renderer
    )
    const dispose = record.disposeObservations[0]
    const after = await settle(tab)
    check(
      outcome,
      'native child and public Fiber events drain before the captured original disposal; exact typed fault never acknowledges disposed',
      receipt.calls === 1 &&
        receipt.nativeDisconnected &&
        receipt.childRetiredAt <= receipt.disconnectedAt &&
        receipt.disconnectedAt <= dispose.at &&
        dispose.method === record.disposeImplementation &&
        dispose.outcome === 'fulfilled' &&
        receipt.diagnostics.length === 1 &&
        receipt.diagnostics[0].origin === 'Canvas onError' &&
        receipt.diagnostics[0].code === 'renderer' &&
        receipt.diagnostics[0].exactCause &&
        after.states.some((item) => item.status === 'retiring') &&
        after.states.every((item) => item.status !== 'disposed') &&
        !after.current &&
        after.renderers.length === 1 &&
        after.metrics.renderCalls === before.metrics.renderCalls &&
        after.metrics.completed === before.metrics.completed,
      {
        throwsUndefined,
        receipt,
        dispose,
        statuses: after.states.map((item) => item.status),
      }
    )
  }
  async function qualifyReactLayout(tab, outcome) {
    await open(tab, outcome, {
      present: false,
      lazyLoad: true,
      nanThreshold: true,
      active: false,
      play: true,
      width: 201.375,
      height: 127.625,
      pixelDensity: 1.5,
    })
    await tab.evaluate(() => {
      const stage = document.querySelector('.stage')
      stage.style.transform = 'scale(.5)'
      stage.style.transformOrigin = 'top left'
      window.__canvas.mount()
    })
    const initial = await ready(tab, outcome)
    const layout = async (style, label) => {
      const actual = await tab.evaluate(
        ({ style, timeoutMs }) => {
          const q = window.__canvasQualification
          const surface =
            window.__canvas.raw.current.renderer.domElement.parentElement
          return new Promise((resolve, reject) => {
            const observer = new ResizeObserver(([entry]) => {
              clearTimeout(timer)
              observer.disconnect()
              const rect = surface.getBoundingClientRect()
              resolve({
                content: [entry.contentRect.width, entry.contentRect.height],
                visual: [rect.width, rect.height],
                box: getComputedStyle(surface).boxSizing,
              })
            })
            const timer = setTimeout(() => {
              observer.disconnect()
              reject(new Error('No real observation of the Canvas content box'))
            }, timeoutMs)
            q.observers.push(observer)
            if (style) Object.assign(surface.style, style)
            observer.observe(surface)
          })
        },
        { style, timeoutMs }
      )
      const [width, height] = actual.content
      const buffer = [Math.floor(width * 1.5), Math.floor(height * 1.5)]
      await waitFor(
        tab,
        ([width, height, bufferWidth, bufferHeight]) => {
          const { lifecycle, renderer } = window.__canvas.raw.current
          return (
            lifecycle.size.width === width &&
            lifecycle.size.height === height &&
            renderer.domElement.width === bufferWidth &&
            renderer.domElement.height === bufferHeight
          )
        },
        [width, height, ...buffer]
      )
      await idle(
        tab,
        outcome,
        label + ' settles with no temporal or native work'
      )
      const state = await capture(tab, outcome, label)
      const native = nativeOutput(state, state.current.lastCompletion)
      const aspect = await tab.evaluate(
        () => window.__canvas.raw.current.camera().aspect
      )
      check(
        outcome,
        label +
          ': same native renderer uses fractional, untransformed content-box raster and projection',
        state.current.renderer === initial.current.renderer &&
          state.current.nativeSize.dpr === 1.5 &&
          state.current.lifecycle.size.bufferWidth === buffer[0] &&
          state.current.lifecycle.size.bufferHeight === buffer[1] &&
          state.current.lastCompletion.width === buffer[0] &&
          state.current.lastCompletion.height === buffer[1] &&
          Number.isFinite(aspect) &&
          Math.abs(aspect - width / height) < 1e-6 &&
          state.metrics.workTicks === initial.metrics.workTicks &&
          Boolean(native.work),
        { actual, buffer, aspect, native }
      )
      return actual
    }
    const content = await layout(null, 'transformed-content-box')
    const border = await layout(
      {
        boxSizing: 'border-box',
        width: '233.625px',
        height: '151.375px',
        padding: '7.125px 9.25px',
        border: '3px solid transparent',
      },
      'transformed-border-box'
    )
    await tab.evaluate(() => {
      document.querySelector('.stage').style.transform = 'scale(.75)'
    })
    const transformOnly = await layout(null, 'changed-transform-only')
    check(
      outcome,
      'real transform changes visual bounds, not the observed fractional content dimensions',
      content.content[0] === 201.375 &&
        content.content[1] === 127.625 &&
        content.visual[0] === content.content[0] * 0.5 &&
        border.box === 'border-box' &&
        border.content[0] === 209.125 &&
        border.content[1] === 131.125 &&
        transformOnly.visual[0] > border.visual[0] &&
        transformOnly.content.every(
          (size, index) => size === border.content[index]
        ),
      { content, border, transformOnly }
    )
    await tab.evaluate(() => {
      const q = window.__canvasQualification
      q.retainExitFor =
        window.__canvas.raw.current.renderer.domElement.parentElement
      document.querySelector('.stage').style.transform = 'translateY(200vh)'
    })
    await waitFor(tab, () =>
      Boolean(window.__canvasQualification.savedIntersection)
    )
    await invoke(tab, 'set', { lazyLoad: false })
    await waitFor(tab, () => {
      const q = window.__canvasQualification
      return q.disconnectedIntersections.has(q.savedIntersection.observer)
    })
    const evidence = await tab.evaluate(() => {
      const c = window.__canvas
      const q = window.__canvasQualification
      const { exit, observer, deliver } = q.savedIntersection
      q.savedIntersection = undefined
      const before = c.sampleOutput()
      deliver()
      const after = c.sampleOutput()
      return {
        nativeExit:
          exit instanceof IntersectionObserverEntry &&
          !exit.isIntersecting &&
          exit.boundingClientRect.top > innerHeight &&
          exit.target === c.raw.current?.renderer.domElement.parentElement &&
          q.disconnectedIntersections.has(observer),
        before,
        after,
      }
    })
    await settle(tab)
    const after = await capture(
      tab,
      outcome,
      'after-retired-native-intersection'
    )
    check(
      outcome,
      'the disconnected observer’s actual stale exit cannot retire or replace the now-eager owner',
      evidence.nativeExit &&
        evidence.before.renderer === initial.current.renderer &&
        evidence.after.renderer === initial.current.renderer &&
        evidence.after.generation === evidence.before.generation &&
        after.current.renderer === initial.current.renderer &&
        after.renderers.length === 1 &&
        after.renderers[0].disposeCalls === 0 &&
        Boolean(nativeOutput(after, after.current.lastCompletion).work),
      evidence
    )
    await tab.evaluate(() => {
      const c = window.__canvas
      const q = window.__canvasQualification
      const surface = c.raw.current.renderer.domElement.parentElement
      q.retiredObserver = q.visibleIntersections.get(surface)
      document.querySelector('.stage').style.transform = 'scale(.75)'
      c.set({ lazyLoad: true })
    })
    await waitFor(tab, () => {
      const c = window.__canvas
      const q = window.__canvasQualification
      const surface = c.raw.current.renderer.domElement.parentElement
      const observer = q.visibleIntersections.get(surface)
      return observer && observer !== q.retiredObserver
    })
    await tab.evaluate(() => {
      const q = window.__canvasQualification
      q.retainExitFor =
        window.__canvas.raw.current.renderer.domElement.parentElement
      document.querySelector('.stage').style.transform = 'translateY(200vh)'
    })
    await waitFor(tab, () =>
      Boolean(window.__canvasQualification.savedIntersection)
    )
    await invoke(tab, 'unmount')
    await retirement(
      tab,
      outcome,
      [initial.current.renderer],
      'real layout owner unmount'
    )
    const late = await tab.evaluate(() => {
      const c = window.__canvas
      const q = window.__canvasQualification
      const { exit, observer, deliver } = q.savedIntersection
      q.savedIntersection = undefined
      const observed = {
        nativeExit:
          exit instanceof IntersectionObserverEntry && !exit.isIntersecting,
        oldObserver:
          q.disconnectedIntersections.has(observer) &&
          observer !== q.retiredObserver,
        detached: !exit.target.isConnected,
        prior: c.snapshot().metrics,
      }
      deliver()
      return observed
    })
    const retired = await settle(tab)
    check(
      outcome,
      'a second actual stale delivery after unmount cannot revive the retired Canvas',
      late.nativeExit &&
        late.oldObserver &&
        late.detached &&
        !retired.current &&
        retired.renderers.length === 1 &&
        retired.metrics.renderCalls === late.prior.renderCalls &&
        retired.metrics.completed === late.prior.completed,
      late
    )
  }

  async function openVueStock(tab, outcome, continuous = false) {
    await open(tab, outcome, {
      host: 'foreign-common',
      sdkFirst: false,
      sdkSecond: false,
      stockTres: true,
      hostDrive: continuous,
    })
    await ready(tab, outcome)
    await capture(tab, outcome, 'stock-host-before-hooks', true)
    const baseline = (await invoke(tab, 'hostFacts')).at(-1)
    await mountHooks(tab, outcome)
    return baseline
  }
  async function releaseVueStock(tab, outcome, baseline) {
    await invoke(tab, 'removeAllConsumers')
    await waitFor(tab, () => {
      const c = window.__canvas
      return (
        c.raw.consumers.every((consumer) => !consumer.mounted) &&
        !c.raw.current.scene.getObjectByName('shadergradient')
      )
    })
    await settle(tab)
    await hostSurvives(tab, outcome, baseline, 'stock-after-SDK-release')
  }
  async function qualifyVueStock(tab, outcome) {
    const baseline = await openVueStock(tab, outcome)
    await idle(tab, outcome, 'stock on-demand Tres has no pending work')
    const after = await capture(tab, outcome, 'stock-SDK-default', false, {
      color: '#317be8',
    })
    const host = after.hosts.at(-1)
    const { externalGradient, latest } = await tab.evaluate(() => {
      const c = window.__canvas
      const group = c.raw.current.scene.getObjectByName('shadergradient')
      return {
        externalGradient: Boolean(
          group?.children.some((child) => child.isMesh)
        ),
        latest: c.image('stock-SDK-default').completion,
      }
    })
    const native = nativeOutput(after, latest)
    check(
      outcome,
      'the stock Tres WebGPU-entry loop publishes the exact native root/camera without any replacement',
      externalGradient &&
        after.selectedRenders.length === 0 &&
        host.nativeSuccessSource === 'stock tres.renderer.onRender' &&
        host.path.nativeCallerCalls === 0 &&
        host.path.notifySuccessCalls === 0 &&
        after.consumers.every(
          (consumer) =>
            consumer.state.status === 'ready' &&
            consumer.lastFrame.nativeInvocationSequence ===
              latest.nativeInvocationSequence
        ) &&
        Boolean(native.work),
      { externalGradient, host, native }
    )
    const before = await idle(
      tab,
      outcome,
      'stock handover starts without pending demand'
    )
    await tab.evaluate(() => {
      const c = window.__canvas
      const session = c.raw.current
      const { scene, record } = session
      const consumer = c.raw.consumers.find(({ mounted }) => mounted)
      const host = c.raw.hosts.at(-1)
      const initial = Object.getOwnPropertyDescriptor(scene, 'onAfterRender')
      const inherited = Object.getPrototypeOf(scene).onAfterRender
      const beforeDescriptor = Object.getOwnPropertyDescriptor(
        scene,
        'onBeforeRender'
      )
      const beforeRender = scene.onBeforeRender
      const proof = { callbacks: [], installed: false }
      const newer = function (...args) {
        proof.callbacks.push({
          invocation: record.renderActive.at(-1),
          receiver: this === scene,
          root: args[1] === scene,
          camera: args[2] === session.camera(),
          loopBefore: host.path.nativeLoopBefore,
          raster: c.copyCanvasCorner(session.renderer.domElement),
          loans: consumer.frames,
          loopAfter: host.path.nativeLoopAfter,
          hostSuccesses: host.path.nativeRenderSuccesses,
        })
        return Reflect.apply(inherited, this, args)
      }
      const descriptor = {
        configurable: true,
        writable: true,
        enumerable: true,
        value: newer,
      }
      const restoreBefore = () => {
        if (
          Object.getOwnPropertyDescriptor(scene, 'onBeforeRender')?.value !==
          handover
        )
          return
        if (beforeDescriptor)
          Object.defineProperty(scene, 'onBeforeRender', beforeDescriptor)
        else delete scene.onBeforeRender
      }
      const handover = function (...args) {
        Reflect.apply(beforeRender, this, args)
        restoreBefore()
        Object.defineProperty(scene, 'onAfterRender', descriptor)
        proof.installed =
          initial?.writable === true &&
          typeof initial.value === 'function' &&
          initial.value !== inherited
      }
      window.__canvasQualification.stockHandover = {
        proof,
        ownsDescriptor() {
          const current = Object.getOwnPropertyDescriptor(
            scene,
            'onAfterRender'
          )
          return Boolean(
            current &&
              Object.keys(descriptor).every(
                (key) => current[key] === descriptor[key]
              )
          )
        },
      }
      Object.defineProperty(scene, 'onBeforeRender', {
        configurable: true,
        writable: true,
        value: handover,
      })
      c.ownCleanup(() => {
        restoreBefore()
        if (
          Object.getOwnPropertyDescriptor(scene, 'onAfterRender')?.value ===
          newer
        )
          delete scene.onAfterRender
      })
      // Use only the stock public demand path. The handover happens later,
      // inside that exact real draw, before Tres decrements the pending frame.
      consumer.lifecycle.invalidate()
    })
    await waitFor(
      tab,
      () =>
        window.__canvasQualification.stockHandover.proof.callbacks.length > 0
    )
    const recovered = await idle(
      tab,
      outcome,
      'one stock recovery returns to idle'
    )
    const { installed, callbacks } = await tab.evaluate(
      () => window.__canvasQualification.stockHandover.proof
    )
    const path = before.hosts.at(-1).path
    const finalPath = recovered.hosts.at(-1).path
    const record = recovered.renderers.find(
      ({ id }) => id === recovered.current.renderer
    )
    const prior = before.renderers.find(
      ({ id }) => id === recovered.current.renderer
    )
    const chronology = callbacks.map(({ invocation }) =>
      nativeOutput(recovered, {
        renderer: record.id,
        nativeInvocationSequence: invocation,
        nativeObservationOrder: record.renderObservationOrder,
      })
    )
    check(
      outcome,
      'writable data handover inside one stock draw withholds it, then exactly one later stock draw publishes',
      installed &&
        callbacks.length === 2 &&
        chronology.every(({ work }) => Boolean(work)) &&
        callbacks.every(
          (entry, index) =>
            entry.receiver &&
            entry.root &&
            entry.camera &&
            entry.raster[3] === 255 &&
            entry.loans === before.consumers[0].frames &&
            entry.loopBefore === entry.loopAfter + 1 &&
            entry.hostSuccesses === path.nativeRenderSuccesses + index
        ) &&
        callbacks[0].invocation === prior.renderInvocationSequence + 1 &&
        callbacks[1].invocation === callbacks[0].invocation + 1 &&
        callbacks[1].loopAfter > callbacks[0].loopAfter &&
        finalPath.nativeRenderSuccesses === path.nativeRenderSuccesses + 2 &&
        finalPath.notifySuccessCalls === path.notifySuccessCalls &&
        recovered.metrics.completed ===
          before.metrics.completed + before.consumers.length &&
        recovered.consumers.every(
          (consumer, index) =>
            consumer.frames === before.consumers[index].frames + 1 &&
            consumer.lastFrame.nativeInvocationSequence ===
              callbacks[1].invocation &&
            consumer.lastFrame.nativeWork?.invocation ===
              callbacks[1].invocation &&
            consumer.lastFrame.sequence ===
              recovered.consumers[0].lastFrame.sequence
        ),
      {
        installed,
        callbacks,
        chronology,
        path,
        finalPath,
        consumers: recovered.consumers,
      }
    )
    await releaseVueStock(tab, outcome, baseline)
    check(
      outcome,
      'SDK retirement preserves the newer stock host callback and its exact own data flags',
      await tab.evaluate(() =>
        window.__canvasQualification.stockHandover.ownsDescriptor()
      )
    )
  }
  async function qualifyVueLoopThrow(tab, outcome, stopped) {
    const baseline = await openVueStock(tab, outcome, true)
    const mode = stopped ? 'throw-stop' : 'throw'
    const selected = await selectionTurn(tab, mode)
    const turn = selected.firstTurn
    const errors = await tab.evaluate(() => {
      const c = window.__canvas
      const q = window.__canvasQualification
      const sentinel = c.raw.selectedRenders.at(-1).sentinel
      const expected = (entry) =>
        (entry.origin === 'window error' && entry.error === sentinel) ||
        (entry.origin === 'console.error' &&
          Array.isArray(entry.error) &&
          entry.error.some(
            (value) => value?.code === 'renderer' && value.cause === sentinel
          ))
      q.expectedSelectedThrowErrorIndices = () =>
        c.raw.errors.flatMap((entry, index) => (expected(entry) ? [index] : []))
      return {
        escaped: c.raw.errors.filter(
          (entry) => entry.origin === 'window error' && entry.error === sentinel
        ).length,
        original: c.raw.selectedRenders.at(-1).error === sentinel,
        typed: c.raw.consumers.every(
          ({ lifecycle }) =>
            lifecycle.rendererState.status === 'error' &&
            lifecycle.rendererState.error?.code === 'renderer' &&
            lifecycle.rendererState.error?.cause === sentinel
        ),
        unexpected: c.raw.errors
          .filter(
            (entry) => entry.origin !== 'console.warn' && !expected(entry)
          )
          .map((entry) => entry.origin),
      }
    })
    check(
      outcome,
      'a selected Tres failure escapes with exact typed cause and makes no same-turn render-success claim',
      selected.calls === 1 &&
        selected.throws === 1 &&
        selected.returns === 0 &&
        errors.escaped === 1 &&
        errors.original &&
        errors.typed &&
        errors.unexpected.length === 0 &&
        turn.before.loopActive === true &&
        turn.after.loopActive === !stopped &&
        turn.after.status === 'error' &&
        turn.after.generation > turn.before.generation &&
        turn.after.calls === turn.before.calls &&
        turn.after.nativeWorkSequence === turn.before.nativeWorkSequence &&
        turn.after.loopAfter === turn.before.loopAfter &&
        turn.after.hostSuccesses === turn.before.hostSuccesses &&
        turn.after.completed === turn.before.completed,
      { stopped, selected, errors }
    )
    if (stopped) {
      const paused = await settle(tab)
      const host = paused.hosts.at(-1)
      check(
        outcome,
        'an intentional public loop.stop stays authoritative without native work or sibling turns',
        host.path.nativeLoopBefore === turn.after.loopBefore &&
          host.path.nativeLoopAfter === turn.after.loopAfter &&
          host.path.nativeRenderSuccesses === turn.after.hostSuccesses &&
          paused.metrics.completed === turn.after.completed &&
          paused.renderers.find((row) => row.id === turn.after.renderer)
            .nativeWorkSequence === turn.after.nativeWorkSequence,
        { turn, host }
      )
      await tab.evaluate(() =>
        window.__canvas.raw.hosts.at(-1).framework().loopStart()
      )
    }
    await waitFor(
      tab,
      (after) => {
        const c = window.__canvas
        const host = c.raw.hosts.at(-1)
        return (
          host.path.nativeLoopAfter >= after.loopAfter + 2 &&
          host.path.nativeRenderSuccesses >= after.hostSuccesses + 2
        )
      },
      turn.after
    )
    const recovered = await capture(
      tab,
      outcome,
      stopped
        ? 'caller-resumed-stock-output'
        : 'automatically-continued-stock-output',
      true
    )
    const host = recovered.hosts.at(-1)
    check(
      outcome,
      stopped
        ? 'only the caller resumes its same native loop'
        : 'same active Tres loop and siblings continue without a caller restart',
      host.path.nativeLoopBefore > turn.after.loopBefore &&
        host.path.nativeLoopAfter > turn.after.loopAfter &&
        recovered.selectedRenders.at(-1).calls === selected.calls &&
        recovered.consumers.every(
          (consumer) => consumer.state.status === 'error'
        ) &&
        recovered.metrics.completed === turn.after.completed &&
        recovered.renderers.every((renderer) => renderer.disposeCalls === 0) &&
        Boolean(nativeOutput(recovered, recovered.current.lastCompletion).work),
      { host, failedTurn: turn }
    )
    await invoke(tab, 'releaseRender')
    await releaseVueStock(tab, outcome, baseline)
  }
  async function qualifyReactConsumerThrow(tab, outcome) {
    await idle(
      tab,
      outcome,
      'manual Fiber host settles before public invalidation'
    )
    await tab.evaluate(() => {
      const c = window.__canvas
      const q = window.__canvasQualification
      const host = c.raw.hosts.at(-1)
      const session = c.raw.current
      const { lifecycle } = c.raw.consumers.find((consumer) => consumer.mounted)
      const original = new Error('Fixture after-render consumer original')
      const proof = {
        original,
        advance: host.observePublicAdvance(),
        before: c.sampleOutput(session, lifecycle),
        calls: 0,
      }
      const release = lifecycle.subscribeAfterRender((frame) => {
        proof.calls++
        release()
        proof.loan = c.sampleOutput(session, lifecycle)
        proof.canvasMatches = frame.canvas === session.renderer.domElement
        throw original
      })
      q.manualThrow = proof
      c.ownCleanup(release)
      lifecycle.invalidate()
    })
    await waitFor(tab, () => {
      const c = window.__canvas
      const { original } = window.__canvasQualification.manualThrow
      return c.raw.errors.some(
        (entry) => entry.origin === 'window error' && entry.error === original
      )
    })
    const fault = await tab.evaluate(() => {
      const c = window.__canvas
      const q = window.__canvasQualification
      const proof = q.manualThrow
      const live = c.raw.consumers.filter((consumer) => consumer.mounted)
      const expected = (entry) =>
        ['window error', 'real host selected draw throw'].includes(
          entry.origin
        ) && entry.error === proof.original
      q.expectedConsumerThrowErrorIndices = () =>
        c.raw.errors.flatMap((entry, index) => (expected(entry) ? [index] : []))
      const diagnostics = c.raw.errors.filter(
        (entry) =>
          expected(entry) ||
          entry.error?.cause === proof.original ||
          (Array.isArray(entry.error) &&
            entry.error.some((arg) => arg?.cause === proof.original))
      )
      proof.advance.release()
      return {
        before: proof.before,
        loan: proof.loan,
        calls: proof.calls,
        canvasMatches: proof.canvasMatches,
        exactAdvance:
          proof.advance.calls === 1 &&
          proof.advance.returns === 0 &&
          proof.advance.throws.length === 1 &&
          proof.advance.throws[0] === proof.original,
        exactEscapedConsumer:
          diagnostics.every(expected) &&
          diagnostics.filter((entry) => entry.origin === 'window error')
            .length === 1 &&
          c.raw.hosts
            .at(-1)
            .nativeCallerErrors.filter((error) => error === proof.original)
            .length === 1,
        live: live.map(({ lifecycle }) => ({
          status: lifecycle.rendererState.status,
          generation: lifecycle.rendererState.generation,
        })),
      }
    })
    const after = await capture(
      tab,
      outcome,
      'manual-Fiber-after-consumer-throw'
    )
    const native = nativeOutput(after, fault.loan)
    check(
      outcome,
      'public invalidate enters real manual advance, escapes the exact consumer value, and publishes a later same-generation default',
      fault.calls === 1 &&
        fault.exactAdvance &&
        fault.exactEscapedConsumer &&
        fault.canvasMatches &&
        fault.loan.nativeInvocationSequence >
          fault.before.nativeInvocationSequence &&
        Boolean(native.work) &&
        fault.live.length === 2 &&
        fault.live.every(
          ({ status, generation }) =>
            status === 'ready' && generation === fault.before.generation
        ) &&
        after.current.renderer === fault.before.renderer &&
        after.metrics.completed > fault.loan.completed &&
        after.current.lastCompletion.nativeInvocationSequence >
          fault.loan.nativeInvocationSequence &&
        Boolean(nativeOutput(after, after.current.lastCompletion).work) &&
        after.renderers.every((renderer) => renderer.disposeCalls === 0),
      { fault, native }
    )
  }

  for (const name of selected) {
    const outcome = { case: name, status: 'running', checks: [] }
    result.outcomes.push(outcome)
    let tab, primaryError
    try {
      tab = await context.newPage()
      await tab.setViewportSize({ width: 1000, height: 800 })
      tab.setDefaultTimeout(timeoutMs)
      await tab.addInitScript(installObservation, {
        occupy2D: name === 'init-failure',
        offscreen: name === 'lazy',
        retainIntersection:
          name === 'react-owned-layout' && framework === 'react',
      })
      if (
        name === 'owned-selection-authority' ||
        name === 'owned-frame-registrations'
      ) {
        if (framework === 'svelte')
          unavailable(
            outcome,
            'React/Vue public Canvas lifecycle hook required.'
          )
        else if (name === 'owned-selection-authority')
          await qualifyOwnedSelection(tab, outcome)
        else await qualifyOwnedRegistrations(tab, outcome)
      } else if (
        name === 'owned-canvas-target' ||
        physicalBorrowed.includes(name)
      ) {
        if (framework === 'svelte')
          unavailable(
            outcome,
            'React/Vue public Canvas lifecycle hook required.'
          )
        else if (name === 'borrowed-loan-revocation')
          await qualifyLoanRevocation(tab, outcome)
        else
          await qualifyCanvasTarget(
            tab,
            outcome,
            name === 'owned-canvas-target'
          )
      } else if (name === 'react-owned-disconnect') {
        if (framework !== 'react')
          unavailable(outcome, 'Owned Fiber root required.')
        else {
          await qualifyReactDisconnect(tab, outcome, false)
          await teardown(tab, outcome)
          await tab.goto('about:blank', { waitUntil: 'load' })
          await qualifyReactDisconnect(tab, outcome, true)
        }
      } else if (name === 'react-owned-layout') {
        if (framework !== 'react')
          unavailable(outcome, 'Owned Fiber root required.')
        else await qualifyReactLayout(tab, outcome)
      } else if (name === 'borrowed-vue-stock') {
        if (framework !== 'vue')
          unavailable(outcome, 'Stock Tres WebGPU-entry root required.')
        else await qualifyVueStock(tab, outcome)
      } else if (name === 'borrowed-replacement-throw' && framework === 'vue') {
        await qualifyVueLoopThrow(tab, outcome, false)
        await teardown(tab, outcome)
        await tab.goto('about:blank', { waitUntil: 'load' })
        await qualifyVueLoopThrow(tab, outcome, true)
      } else if (name === 'paint' || name === 'ssr') {
        const response = await open(tab, outcome, {
          contextValue: 'qualification-A',
        })
        if (name === 'ssr')
          await ssrEvidence(tab, outcome, response, {
            framework,
            model: { contextValue: 'qualification-A', backend, host: 'owned' },
          })
        let state = await ready(tab, outcome)
        const original = state.current
        await idle(tab, outcome, 'paused native work/draw/copy is zero')
        await capture(tab, outcome, 'owned-before')
        const beforeBounds = await tab.evaluate(() => {
          const c = window.__canvas,
            q = window.__canvasQualification
          return {
            main: q.projectedBounds(c.raw.current.objects.main, 'owned-before'),
            sibling: q.projectedBounds(
              c.raw.current.objects.sibling,
              'owned-before'
            ),
          }
        })
        state = await capture(tab, outcome, 'owned-after', false, {
          scale: 1.25,
          color: '#317be8',
        })
        const changes = await tab.evaluate((before) => {
          const c = window.__canvas,
            q = window.__canvasQualification
          const a = c.image('owned-before')
          const after = {
            main: q.projectedBounds(c.raw.current.objects.main, 'owned-after'),
            sibling: q.projectedBounds(
              c.raw.current.objects.sibling,
              'owned-after'
            ),
          }
          const siblingRegion = q.isolatedRegion(
            after.sibling,
            [before.main, after.main],
            a.width,
            a.height
          )
          const mainBounds = {
            x0: Math.min(before.main.x0, after.main.x0),
            y0: Math.min(before.main.y0, after.main.y0),
            x1: Math.max(before.main.x1, after.main.x1),
            y1: Math.max(before.main.y1, after.main.y1),
          }
          const mainRegion = q.isolatedRegion(
            mainBounds,
            [before.sibling, after.sibling],
            a.width,
            a.height
          )
          return {
            projected: { before, after },
            mainRegion,
            siblingRegion,
            main: c.difference('owned-before', 'owned-after', mainRegion),
            sibling: c.difference('owned-before', 'owned-after', siblingRegion),
            siblingPaint: q.regionPaint('owned-before', siblingRegion),
          }
        }, beforeBounds)
        check(
          outcome,
          'causal actual geometry/tint pixels; untouched sibling exact',
          changes.main.changedPixels > 0 &&
            changes.sibling.changedPixels === 0 &&
            changes.siblingPaint.opaque > 0 &&
            changes.siblingPaint.colored > 0 &&
            changes.siblingPaint.differentFromFirst > 0,
          changes
        )
        check(
          outcome,
          'mesh/material/geometry/attribute/uniform identities stable',
          ['id', 'geometry', 'material', 'positionAttribute'].every(
            (key) => state.current.main[key] === original.main[key]
          ) &&
            state.current.tint.id === original.tint.id &&
            state.current.main.positionVersion >
              original.main.positionVersion &&
            state.current.sibling.id === original.sibling.id
        )
        await invoke(tab, 'set', {
          contextValue: 'qualification-B',
          active: false,
          fov: 61,
          width: 300,
          height: 180,
          pixelDensity: 1.5,
        })
        await waitFor(tab, () => {
          const c = window.__canvas.raw.current
          return (
            c &&
            c.camera().fov === 61 &&
            c.renderer.domElement.width === 450 &&
            c.renderer.domElement.height === 270
          )
        })
        const camera = await tab.evaluate(() => {
          const c = window.__canvas.raw.current
          return {
            fov: c.camera().fov,
            aspect: c.camera().aspect,
            projection: c.camera().projectionMatrix.elements.slice(),
            context: c.contextRead?.() ?? c.context,
          }
        })
        check(
          outcome,
          'native camera projection, DPR raster and enclosing context update',
          camera.fov === 61 &&
            Math.abs(camera.aspect - 300 / 180) < 1e-6 &&
            Math.abs(
              camera.projection[5] - 1 / Math.tan((61 * Math.PI) / 360)
            ) < 1e-6 &&
            camera.context === 'qualification-B',
          camera
        )
        await idle(
          tab,
          outcome,
          'inactive resize demand settles without temporal work'
        )
        await capture(tab, outcome, 'inactive-explicit')
        await invoke(tab, 'set', {
          width: 0.25,
          height: 0.25,
          pixelDensity: 0.5,
        })
        await waitFor(tab, () => {
          const c = window.__canvas.raw.current
          return (
            c &&
            c.renderer.domElement.width === 1 &&
            c.renderer.domElement.height === 1
          )
        })
        const tiny = await snapshot(tab)
        check(
          outcome,
          'positive fractional layout has real 1x1 raster',
          tiny.current.nativeSize.bufferWidth === 1 &&
            tiny.current.nativeSize.bufferHeight === 1,
          tiny.current.nativeSize
        )
        await invoke(tab, 'set', { width: 480, height: 320, pixelDensity: 1 })
        await settle(tab)
        if (name === 'ssr') {
          // A second actual server request has a distinct state/context and is
          // hydrated on an independently owned page, never the caller's page.
          const peer = await context.newPage()
          try {
            await peer.addInitScript(installObservation, {
              occupy2D: false,
              offscreen: false,
            })
            const peerResponse = await open(peer, outcome, {
              contextValue: 'isolated-request',
              fov: 37,
            })
            await ssrEvidence(peer, outcome, peerResponse, {
              framework,
              model: {
                contextValue: 'isolated-request',
                fov: 37,
                backend,
                host: 'owned',
              },
            })
            await ready(peer, outcome)
            const isolated = await snapshot(peer)
            const unchanged = await snapshot(tab)
            check(
              outcome,
              'real SSR requests and hydrated roots remain isolated',
              isolated.current.context === 'isolated-request' &&
                unchanged.current.context === 'qualification-B' &&
                unchanged.requested.fov === 61,
              {
                first: unchanged.current.context,
                second: isolated.current.context,
              }
            )
            await capture(peer, outcome, 'isolated-native-positive')
          } finally {
            try {
              await teardown(peer, outcome)
            } finally {
              await peer.close()
            }
          }
        }
      } else if (name === 'motion') {
        await tab.emulateMedia({ reducedMotion: 'no-preference' })
        await open(tab, outcome)
        await ready(tab, outcome)
        const before = await snapshot(tab)
        await invoke(tab, 'set', { play: true })
        await waitFor(
          tab,
          (before) => {
            const c = window.__canvas.snapshot()
            return (
              c.metrics.workTicks >= before.workTicks + 2 &&
              c.metrics.renderReturns > before.renderReturns
            )
          },
          before.metrics
        )
        await invoke(tab, 'set', { active: false })
        const inactive = await idle(
          tab,
          outcome,
          'active=false stops native temporal work/draw/copy'
        )
        await capture(tab, outcome, 'active-false-explicit', false, {
          color: '#1177d4',
        })
        const explicit = await snapshot(tab)
        check(
          outcome,
          'explicit inactive paint never advances time',
          explicit.metrics.workTicks === inactive.metrics.workTicks &&
            explicit.current.main.rotation[1] ===
              inactive.current.main.rotation[1]
        )
        await invoke(tab, 'set', { active: true })
        await waitFor(
          tab,
          (ticks) => window.__canvas.snapshot().metrics.workTicks > ticks,
          explicit.metrics.workTicks
        )
        await tab.emulateMedia({ reducedMotion: 'reduce' })
        const reduced = await idle(
          tab,
          outcome,
          'real reduced-motion media stops temporal work/draw/copy'
        )
        if (framework !== 'svelte')
          check(
            outcome,
            'public lifecycle observed native reduced motion',
            reduced.current.lifecycle.reducedMotion === true
          )
        await capture(tab, outcome, 'reduced-motion-explicit', false, {
          color: '#a95c33',
        })
        check(
          outcome,
          'explicit reduced-motion paint preserves time',
          (await snapshot(tab)).metrics.workTicks === reduced.metrics.workTicks
        )
        await invoke(tab, 'set', { respectReducedMotion: false })
        await waitFor(
          tab,
          (ticks) => window.__canvas.snapshot().metrics.workTicks > ticks,
          reduced.metrics.workTicks
        )
        await invoke(tab, 'set', { play: false })
        await idle(
          tab,
          outcome,
          'play=false returns to zero-demand native idle'
        )
      } else if (name === 'lazy') {
        await open(tab, outcome, { lazyLoad: true })
        const offscreen = await tab.evaluate(async (timeoutMs) => {
          const c = window.__canvas,
            q = window.__canvasQualification,
            stage = document.querySelector('.stage')
          const rect = stage.getBoundingClientRect()
          await new Promise((resolve, reject) => {
            const timer = setTimeout(
              () =>
                reject(
                  new Error(
                    'Native IntersectionObserver did not report the actual offscreen stage'
                  )
                ),
              timeoutMs
            )
            const observer = new IntersectionObserver((entries) => {
              q.intersections.push(
                ...entries.map((entry) => ({
                  intersecting: entry.isIntersecting,
                  ratio: entry.intersectionRatio,
                  top: entry.boundingClientRect.top,
                }))
              )
              clearTimeout(timer)
              resolve()
            })
            q.observers.push(observer)
            observer.observe(stage)
          })
          const fallback = stage.querySelector('[data-fallback="deferred"]')
          return {
            top: rect.top,
            viewportHeight: innerHeight,
            actualObserver: typeof IntersectionObserver === 'function',
            fallback: fallback?.getAttribute('data-fallback'),
            fallbackDisplayed: Boolean(
              fallback && getComputedStyle(fallback).display !== 'none'
            ),
            canvasCount: stage.querySelectorAll('canvas').length,
            state: c.snapshot(),
          }
        }, timeoutMs)
        await settle(tab)
        let state = await snapshot(tab)
        check(
          outcome,
          'actual CSS offscreen/IntersectionObserver prevents initialization',
          offscreen.top > offscreen.viewportHeight &&
            offscreen.actualObserver &&
            state.renderers.every((item) => item.initCalls === 0) &&
            offscreen.fallback === 'deferred' &&
            offscreen.fallbackDisplayed &&
            offscreen.canvasCount === 0 &&
            !state.current,
          {
            top: offscreen.top,
            viewportHeight: offscreen.viewportHeight,
            states: state.states,
            fallback: offscreen.fallback,
            fallbackDisplayed: offscreen.fallbackDisplayed,
            canvasCount: offscreen.canvasCount,
          }
        )
        await tab.locator('.stage').scrollIntoViewIfNeeded()
        state = await ready(tab, outcome)
        const old = state.current.renderer
        await capture(tab, outcome, 'lazy-visible')
        await tab.evaluate(() => {
          document.documentElement.style.overflowAnchor = 'none'
          document.body.style.overflowAnchor = 'none'
          scrollTo({ top: 0, left: 0, behavior: 'instant' })
        })
        await invoke(tab, 'frameBoundaries', 2)
        const exited = await tab.evaluate(() => {
          const bounds = document
            .querySelector('.stage')
            .getBoundingClientRect()
          return {
            top: bounds.top,
            bottom: bounds.bottom,
            viewportHeight: innerHeight,
            scrollY,
          }
        })
        check(
          outcome,
          'real scroll places actual lazy stage wholly offscreen before expecting retirement',
          exited.top >= exited.viewportHeight || exited.bottom <= 0,
          exited
        )
        await waitFor(tab, () => {
          const c = window.__canvas.snapshot()
          const fallback = document.querySelector(
            '.stage [data-fallback="deferred"]'
          )
          return (
            !c.current &&
            fallback &&
            getComputedStyle(fallback).display !== 'none'
          )
        })
        const retired = await retirement(tab, outcome, [old], 'lazy exit')
        const readyIndex = retired.states.findLastIndex(
          (item) => item.status === 'ready'
        )
        const retiringIndex = retired.states.findIndex(
          (item, index) => index > readyIndex && item.status === 'retiring'
        )
        const disposedIndex = retired.states.findIndex(
          (item, index) => index > retiringIndex && item.status === 'disposed'
        )
        check(
          outcome,
          'lazy exit forwards actual owner retiring/disposed transitions without conflating fallback presentation',
          readyIndex >= 0 &&
            retiringIndex > readyIndex &&
            disposedIndex > retiringIndex &&
            retired.states[retiringIndex].generation >
              retired.states[readyIndex].generation &&
            retired.states[disposedIndex].generation ===
              retired.states[retiringIndex].generation,
          retired.states.slice(readyIndex)
        )
        const deferred = await tab.evaluate(() => {
          const stage = document.querySelector('.stage')
          const fallback = stage.querySelector('[data-fallback="deferred"]')
          return {
            fallback: fallback?.getAttribute('data-fallback'),
            displayed: Boolean(
              fallback && getComputedStyle(fallback).display !== 'none'
            ),
            canvasCount: stage.querySelectorAll('canvas').length,
            hasCurrent: Boolean(window.__canvas.snapshot().current),
          }
        })
        check(
          outcome,
          'retired offscreen Canvas presents actual deferred fallback with no live scene/canvas',
          deferred.fallback === 'deferred' &&
            deferred.displayed &&
            deferred.canvasCount === 0 &&
            !deferred.hasCurrent,
          deferred
        )
        await idle(
          tab,
          outcome,
          'retired offscreen owner has zero SDK work/draw/copy'
        )
        await tab.locator('.stage').scrollIntoViewIfNeeded()
        state = await ready(tab, outcome)
        check(
          outcome,
          'real scroll reentry creates fresh native owner',
          state.current.renderer !== old
        )
        const intersections = await tab.evaluate(
          () => window.__canvasQualification.intersections
        )
        check(
          outcome,
          'real native observer observed exit and entry',
          intersections.some((item) => item.intersecting) &&
            intersections.some((item) => !item.intersecting),
          intersections
        )
        await capture(tab, outcome, 'lazy-reentered')
      } else if (name === 'init-failure') {
        await open(tab, outcome, { backend: 'webgl2' })
        await waitFor(tab, () =>
          window.__canvas
            .snapshot()
            .states.some((item) =>
              ['error', 'unsupported'].includes(item.status)
            )
        )
        const state = await settle(tab)
        const native = await tab.evaluate(() =>
          window.__canvasQualification.facts()
        )
        check(
          outcome,
          'genuinely 2D-occupied canvas forwards original native GL failure',
          native.occupied.some((item) => item.actual2D && item.nativeGLNull),
          native.occupied
        )
        const failed = state.states.find((item) =>
          ['error', 'unsupported'].includes(item.status)
        )
        check(
          outcome,
          'actual init rejection is typed failure, never ready',
          failed &&
            typeof failed.error?.code === 'string' &&
            failed.error.message &&
            state.renderers.some((item) => item.initRejected.length > 0) &&
            !state.states.some((item) => item.status === 'ready') &&
            state.metrics.completed === 0 &&
            state.metrics.renderReturns === 0,
          { failed, rejected: state.renderers.map((item) => item.initRejected) }
        )
        check(
          outcome,
          'failure fallback is real client state',
          (await tab
            .locator('[data-fallback="' + failed.status + '"]')
            .count()) > 0
        )
      } else if (name === 'init-cancel') {
        await open(tab, outcome, { present: false })
        const gpu = await tab.evaluate(() => Boolean(navigator.gpu))
        if (backend !== 'auto' || !gpu)
          unavailable(
            outcome,
            'Holding native requestAdapter requires backend=auto and an actual navigator.gpu API.',
            { navigatorGPU: gpu, backend }
          )
        else {
          await invoke(tab, 'holdInitialization')
          await invoke(tab, 'mount')
          await waitFor(tab, () =>
            window.__canvas
              .snapshot()
              .events.some(
                (item) => item.type === 'native-adapter-completion-held'
              )
          )
          const held = await snapshot(tab)
          await invoke(tab, 'unmount')
          await waitFor(tab, () =>
            window.__canvas
              .snapshot()
              .states.some((item) => item.status === 'retiring')
          )
          const retired = await snapshot(tab)
          check(
            outcome,
            'unmount immediately revokes pending generation before adapter completion',
            !retired.states.some((item) => item.status === 'ready') &&
              retired.states.at(-1).generation >
                held.states.find((item) => item.status === 'initializing')
                  .generation &&
              retired.metrics.completed === 0 &&
              retired.renderers.every((item) => item.disposeCalls === 0),
            { states: retired.states }
          )
          await invoke(tab, 'releaseInitialization')
          await retirement(
            tab,
            outcome,
            held.renderers.map((item) => item.id),
            'late initialization'
          )
          const late = await idle(
            tab,
            outcome,
            'cancelled late completion cannot schedule native work'
          )
          const native = await tab.evaluate(() =>
            window.__canvasQualification.facts()
          )
          check(
            outcome,
            'original adapter promise completes once; no late ready/frame',
            native.adapterRequests === 1 &&
              native.adapterResolved + native.adapterRejected === 1 &&
              late.renderers.every(
                (item) =>
                  item.initCalls > 0 &&
                  item.initResolved + item.initRejected.length ===
                    item.initCalls
              ) &&
              !late.states.some((item) => item.status === 'ready') &&
              !late.current &&
              late.metrics.renderReturns === 0 &&
              late.metrics.completed === 0,
            { native, states: late.states }
          )
          outcome.nativeAdapter = native.adapters
          await invoke(tab, 'mount')
          const fresh = await ready(tab, outcome)
          check(
            outcome,
            'explicit remount after cancellation owns fresh renderer',
            !held.renderers.some((item) => item.id === fresh.current.renderer)
          )
          await capture(tab, outcome, 'post-cancellation-new-owner')
        }
      } else if (name === 'loss') {
        await open(tab, outcome)
        const initial = await ready(tab, outcome)
        await capture(tab, outcome, 'before-real-loss')
        const canLose = await tab.evaluate(() => {
          const c = window.__canvas.raw.current
          return (
            c.renderer.backend.isWebGPUBackend ||
            Boolean(c.renderer.backend.gl.getExtension('WEBGL_lose_context'))
          )
        })
        if (!canLose)
          unavailable(
            outcome,
            'Actual WEBGL_lose_context extension is unavailable.',
            { actualBackend: initial.current.actualBackend }
          )
        else {
          const old = initial.current.renderer
          const generation = initial.states.findLast(
            (item) => item.status === 'ready'
          ).generation
          await invoke(tab, 'lose')
          await waitFor(tab, () =>
            window.__canvas
              .snapshot()
              .states.some((item) => item.status === 'lost')
          )
          let state = await settle(tab)
          const lost = state.states.findLast((item) => item.status === 'lost')
          check(
            outcome,
            'native device/context loss revokes typed generation',
            lost.generation > generation &&
              lost.error?.code === 'context-lost' &&
              state.renderers
                .find((item) => item.id === old)
                .lost.some((item) =>
                  ['GPUDevice.lost', 'webglcontextlost'].includes(item.type)
                ),
            {
              lost,
              native: state.renderers.find((item) => item.id === old).lost,
            }
          )
          await idle(tab, outcome, 'lost owner stops work/draw/copy')
          check(
            outcome,
            'old loss token never returns ready',
            !state.states
              .slice(
                state.states.findLastIndex((item) => item.status === 'lost') + 1
              )
              .some((item) => item.status === 'ready')
          )
          if (initial.current.actualBackend === 'webgl2') {
            const nativeLoss = state.renderers
              .find((item) => item.id === old)
              .lost.find((item) => item.type === 'webglcontextlost')
            check(
              outcome,
              'owned native GL loss prevents default for actual restoration',
              nativeLoss.defaultPrevented === true
            )
            await invoke(tab, 'restoreGL')
            await waitFor(
              tab,
              (old) => {
                const s = window.__canvas.snapshot()
                return (
                  s.current?.renderer !== old &&
                  s.current &&
                  s.states.at(-1)?.status === 'ready'
                )
              },
              old
            )
            state = await ready(tab, outcome)
            check(
              outcome,
              'actual GL restored event creates fresh owner',
              state.renderers
                .find((item) => item.id === old)
                .lost.some((item) => item.type === 'webglcontextrestored') &&
                state.current.renderer !== old
            )
          } else {
            await invoke(tab, 'reconfigure')
            state = await ready(tab, outcome)
            check(
              outcome,
              'destroyed real device recovers only through explicit fresh owner',
              state.current.renderer !== old
            )
          }
          await retirement(tab, outcome, [old], 'lost old owner')
          await capture(tab, outcome, 'fresh-after-real-loss')
        }
      } else if (name === 'fault-setup' || name === 'fault-render') {
        const fault = name === 'fault-setup' ? 'setup' : 'render'
        await open(tab, outcome, { fault })
        await waitFor(tab, () =>
          window.__canvas
            .snapshot()
            .states.some((item) =>
              ['error', 'unsupported'].includes(item.status)
            )
        )
        const state = await settle(tab)
        const failed = state.states.findLast((item) =>
          ['error', 'unsupported'].includes(item.status)
        )
        const causal =
          JSON.stringify(state.errors) + JSON.stringify(failed.error)
        check(
          outcome,
          'actual native child ' +
            fault +
            ' throws and reaches typed failed state',
          typeof failed.error?.code === 'string' &&
            /Actual native .*child|native child onBeforeRender failure/.test(
              causal
            ),
          { failed, origins: state.errors.map((item) => item.origin) }
        )
        check(
          outcome,
          'failed child never publishes fake ready/completion',
          !state.states.some((item) => item.status === 'ready') &&
            state.metrics.completed === 0
        )
        check(
          outcome,
          'no unhandled native child failure',
          !state.errors.some((item) => item.origin === 'unhandled rejection') &&
            !(await tab.evaluate(
              () => window.__canvasQualification.unhandled.length
            ))
        )
      } else if (name === 'cleanup') {
        for (let navigation = 0; navigation < navigations; navigation++) {
          await open(tab, outcome)
          for (let cycle = 0; cycle < cycles; cycle++) {
            const state = await ready(tab, outcome)
            await capture(tab, outcome, 'cleanup-' + navigation + '-' + cycle)
            const id = state.current.renderer
            await invoke(tab, 'unmount')
            await waitFor(tab, () => !window.__canvas.snapshot().current)
            await retirement(
              tab,
              outcome,
              [id],
              'mount/unmount ' + navigation + '/' + cycle
            )
            await idle(
              tab,
              outcome,
              'unmounted root cannot draw/tick/copy ' + navigation + '/' + cycle
            )
            if (cycle + 1 < cycles) await invoke(tab, 'mount')
          }
          await teardown(tab, outcome)
          if (navigation + 1 < navigations)
            await tab.goto('about:blank', { waitUntil: 'load' })
        }
      } else if (
        name === 'borrowed-unobservable-native-callback' ||
        name === 'borrowed-callback-descriptor-handoff'
      ) {
        if (framework === 'svelte') {
          unavailable(
            outcome,
            'Revision-2 Svelte consumer has no public SDK lifecycle hook.'
          )
        } else {
          const handoff = name === 'borrowed-callback-descriptor-handoff'
          const modes = handoff
            ? [
                'harden-current',
                'reflag-current',
                'newer-callback',
                'accessor-own',
                'saved-callback-after-tail',
              ]
            : [
                'nonextensible-inherited',
                'readonly-own',
                'accessor-own',
                'readonly-own-nested-default',
              ]
          for (const [index, mode] of modes.entries()) {
            if (index) {
              await teardown(tab, outcome)
              await tab.goto('about:blank', { waitUntil: 'load' })
            }
            await qualifyRootCallback(tab, outcome, mode, handoff)
          }
        }
      } else if (name.startsWith('borrowed-')) {
        const classic = name === 'borrowed-classic'
        const nativeConversion = name === 'borrowed-selected-native-conversion'
        const sameRootReentry =
          name === 'borrowed-native-same-root-reentry-tail'
        const nativeReentry =
          name === 'borrowed-native-reentry-tail' || sameRootReentry
        if (framework === 'svelte' && !classic) {
          unavailable(
            outcome,
            'Revision-2 Svelte consumer has no public SDK lifecycle hook; common hook publication is not observable through this fixture.'
          )
        } else {
          const postprocessing = name === 'borrowed-postprocess'
          await open(tab, outcome, {
            host: classic ? 'foreign-classic' : 'foreign-common',
            sdkFirst: classic,
            sdkSecond: classic,
            postprocessing,
          })
          await ready(tab, outcome)
          if (classic) {
            if (framework === 'svelte') {
              const gradientFacts = await tab.evaluate(() => {
                const c = window.__canvas,
                  q = window.__canvasQualification,
                  current = c.raw.current
                const gradients = []
                current.scene.traverse((object) => {
                  if (
                    object.isMesh &&
                    object !== current.objects.main &&
                    object !== current.objects.sibling &&
                    object.material?.userData?.uTime
                  ) {
                    const record = {
                      object,
                      material: object.material,
                      geometry: object.geometry,
                      meshDisposed: 0,
                      materialDisposed: 0,
                      geometryDisposed: 0,
                    }
                    for (const [resource, key] of [
                      [object, 'meshDisposed'],
                      [object.material, 'materialDisposed'],
                      [object.geometry, 'geometryDisposed'],
                    ]) {
                      const listener = () => record[key]++
                      resource.addEventListener('dispose', listener)
                      c.ownCleanup(() =>
                        resource.removeEventListener('dispose', listener)
                      )
                    }
                    gradients.push(record)
                  }
                })
                q.gradients = gradients
                return gradients.map((item) => ({
                  uuid: item.object.uuid,
                  material: item.material.type,
                  time: item.material.userData.uTime.value,
                }))
              })
              check(
                outcome,
                'actual Svelte public classic external Gradient meshes',
                gradientFacts.length === 2 &&
                  gradientFacts.every((item) => Number.isFinite(item.time)),
                gradientFacts
              )
              await capture(tab, outcome, 'classic-external-before', true)
              const host = (await invoke(tab, 'hostFacts')).at(-1)
              await invoke(tab, 'removeFirstConsumer')
              check(
                outcome,
                'classic external gradients preserve initial host camera/environment/controls',
                host.camera === host.baseline.camera &&
                  host.environment === host.baseline.environment &&
                  host.controls === host.baseline.controls &&
                  host.controlsObject === host.baseline.controlsObject,
                { baseline: host.baseline, current: host }
              )
              await waitFor(
                tab,
                () =>
                  window.__canvasQualification.gradients.filter(
                    (item) => item.object.parent
                  ).length === 1
              )
              const removal = await tab.evaluate(() =>
                window.__canvasQualification.gradients.map((item) => ({
                  uuid: item.object.uuid,
                  attached: Boolean(item.object.parent),
                  meshDisposed: item.meshDisposed,
                  materialDisposed: item.materialDisposed,
                  geometryDisposed: item.geometryDisposed,
                }))
              )
              check(
                outcome,
                'one actual classic Gradient retired; other remains live',
                removal.filter(
                  (item) =>
                    !item.attached &&
                    item.meshDisposed === 1 &&
                    item.materialDisposed === 1 &&
                    item.geometryDisposed === 1
                ).length === 1 &&
                  removal.filter(
                    (item) =>
                      item.attached &&
                      item.meshDisposed === 0 &&
                      item.materialDisposed === 0 &&
                      item.geometryDisposed === 0
                  ).length === 1,
                removal
              )
              await hostSurvives(
                tab,
                outcome,
                host,
                'classic-host-after-one-remove'
              )
              await invoke(tab, 'removeAllConsumers')
              const oneRemoved = await tab.evaluate(() =>
                window.__canvas.difference(
                  'classic-external-before',
                  'classic-host-after-one-remove'
                )
              )
              check(
                outcome,
                'actual external Gradient removal changes physical host pixels',
                oneRemoved.changedPixels > 0,
                oneRemoved
              )
              await settle(tab)
              await hostSurvives(
                tab,
                outcome,
                host,
                'classic-host-after-all-remove'
              )
              const allRemoved = await tab.evaluate(() => ({
                pixels: window.__canvas.difference(
                  'classic-host-after-one-remove',
                  'classic-host-after-all-remove'
                ),
                resources: window.__canvasQualification.gradients.map(
                  (item) => ({
                    attached: Boolean(item.object.parent),
                    mesh: item.meshDisposed,
                    material: item.materialDisposed,
                    geometry: item.geometryDisposed,
                  })
                ),
              }))
              check(
                outcome,
                'both actual classic Gradients retire exactly once with causal final pixels',
                allRemoved.pixels.changedPixels > 0 &&
                  allRemoved.resources.every(
                    (item) =>
                      !item.attached &&
                      item.mesh === 1 &&
                      item.material === 1 &&
                      item.geometry === 1
                  ),
                allRemoved
              )
            } else {
              await waitFor(tab, () =>
                window.__canvas
                  .snapshot()
                  .errors.some((item) =>
                    JSON.stringify(item.error).includes('unsupported-renderer')
                  )
              )
              const state = await settle(tab)
              check(
                outcome,
                'classic modern hooks reject incompatible renderer without fake ready',
                state.errors.some((item) =>
                  JSON.stringify(item.error).includes('unsupported-renderer')
                ) &&
                  state.consumers.length === 0 &&
                  state.metrics.completed === 0,
                { origins: state.errors.map((item) => item.origin) }
              )
              const host = (await invoke(tab, 'hostFacts')).at(-1)
              await hostSurvives(
                tab,
                outcome,
                host,
                'classic-unsupported-host-survives'
              )
            }
          } else {
            await capture(tab, outcome, 'host-before-hooks', true)
            await idle(
              tab,
              outcome,
              'host native demand settles before SDK hook retention'
            )
            let originalHost = (await invoke(tab, 'hostFacts')).at(-1)
            const originalCurrent = await snapshot(tab)
            if (nativeConversion) {
              const output = await invoke(tab, 'setNativeOutput', {
                toneMapping: 'aces',
                outputColorSpace: 'srgb',
              })
              originalHost = (await invoke(tab, 'hostFacts')).find(
                (host) => host.renderer === output.renderer && !host.closed
              )
              check(
                outcome,
                'host owns actual native ACES and sRGB conversion',
                output.renderer === originalHost.renderer &&
                  output.toneMapping === 4 &&
                  output.outputColorSpace === 'srgb' &&
                  originalHost.toneMapping === output.toneMapping &&
                  originalHost.outputColorSpace === output.outputColorSpace,
                output
              )
            }
            let opaqueHostBaseline
            let opaqueNativeBaseline
            await tab.evaluate(() => {
              const renderer = window.__canvas.raw.current.renderer
              window.__canvasQualification.originalHostCallbacks = {
                error: renderer.onError,
                lost: renderer.onDeviceLost,
              }
            })
            if (name === 'borrowed-native-error') {
              await tab.evaluate(() => {
                const c = window.__canvas,
                  q = window.__canvasQualification,
                  renderer = c.raw.current.renderer
                const previous = renderer.onError
                q.errorCalls = []
                const hostError = function (info) {
                  q.errorCalls.push({ sameReceiver: this === renderer, info })
                  return Reflect.apply(previous, this, [info])
                }
                renderer.onError = hostError
                q.hostError = hostError
                c.ownCleanup(() => {
                  if (renderer.onError === hostError)
                    renderer.onError = previous
                })
              })
              originalHost = (await invoke(tab, 'hostFacts')).at(-1)
            }
            if (name === 'borrowed-opaque-host') {
              opaqueHostBaseline = originalHost
              opaqueNativeBaseline = await snapshot(tab)
              await invoke(tab, 'installOpaqueHostRender')
              originalHost = (await invoke(tab, 'hostFacts')).at(-1)
              check(
                outcome,
                'real opaque host render wrapper is installed before public SDK retention',
                originalHost.renderFunction !==
                  opaqueHostBaseline.renderFunction &&
                  originalHost.renderer === opaqueHostBaseline.renderer &&
                  originalHost.camera === opaqueHostBaseline.camera &&
                  originalHost.environment === opaqueHostBaseline.environment,
                { original: opaqueHostBaseline, opaque: originalHost }
              )
            }
            if (nativeReentry) {
              const installed = await tab.evaluate((sameRoot) => {
                const c = window.__canvas
                c.installNativeAfterRenderTail({ sameRoot })
                const host = c.raw.hosts.findLast((host) => !host.closed)
                const tail = host.nativeAfterRenderTails.at(-1)
                return {
                  rootIdentity: tail.rootScene === c.raw.current.scene,
                  renderScene: tail.sameRoot
                    ? tail.renderScene === tail.rootScene &&
                      tail.otherScene === null &&
                      !tail.objects &&
                      !tail.sceneResources
                    : tail.otherScene.isScene &&
                      tail.otherScene !== tail.rootScene,
                  callbackIdentity: tail.rootScene.onAfterRender === tail.hook,
                  nativeTarget: tail.target.target.isRenderTarget === true,
                }
              }, sameRootReentry)
              check(
                outcome,
                'real root onAfterRender owns the requested native offscreen reentry before SDK retention',
                installed.rootIdentity &&
                  installed.renderScene &&
                  installed.callbackIdentity &&
                  installed.nativeTarget,
                installed
              )
            }
            let state = await mountHooks(tab, outcome)
            if (nativeConversion || sameRootReentry)
              preservedCurrent(
                outcome,
                originalCurrent,
                state,
                'SDK hook retention'
              )
            const retainedHost = (await invoke(tab, 'hostFacts')).at(-1)
            check(
              outcome,
              'hook retention preserves foreign camera/environment/controls/render/output authority',
              retainedHost.renderer === originalHost.renderer &&
                retainedHost.scene === originalHost.scene &&
                retainedHost.camera === originalHost.camera &&
                retainedHost.environment === originalHost.environment &&
                retainedHost.controls === originalHost.controls &&
                retainedHost.controlsObject === originalHost.controlsObject &&
                ((framework === 'vue' && name !== 'borrowed-opaque-host') ||
                  retainedHost.renderFunction ===
                    originalHost.renderFunction) &&
                JSON.stringify(retainedHost.frameworkAuthority) ===
                  JSON.stringify(originalHost.frameworkAuthority) &&
                retainedHost.outputColorSpace ===
                  originalHost.outputColorSpace &&
                retainedHost.toneMapping === originalHost.toneMapping &&
                retainedHost.autoClear === originalHost.autoClear,
              { before: originalHost, retained: retainedHost }
            )
            if (
              name === 'borrowed-default' ||
              name === 'borrowed-postprocess'
            ) {
              const directTres = framework === 'vue' && !postprocessing
              check(
                outcome,
                'pre-retain invalidation reaches actual host with only attributable SDK readiness',
                state.hosts.at(-1).path.frames > originalHost.path.frames &&
                  state.consumers
                    .filter((item) => item.mounted)
                    .every((item) =>
                      directTres
                        ? item.frames > 0 && item.state.status === 'ready'
                        : item.frames === 0 &&
                          item.state.status === 'initialized'
                    ),
                state.consumers
              )
              if (directTres) {
                await idle(tab, outcome, 'Vue direct root demand settles')
                state = await capture(
                  tab,
                  outcome,
                  'tres-observed-host-default',
                  false,
                  {
                    color: '#317be8',
                  }
                )
                check(
                  outcome,
                  'foreign Tres manager callback reaches the actual root default with no selected lease',
                  state.selectedRenders.length === 0 &&
                    Boolean(
                      nativeOutput(state, state.current.lastCompletion).work
                    ),
                  state.current.lastCompletion
                )
              } else {
                await capture(tab, outcome, 'unknown-host-final', true, {
                  color: '#317be8',
                })
                const after = await snapshot(tab)
                check(
                  outcome,
                  'unknown foreign/default/postprocess output never masquerades as SDK final',
                  noNewLoans(state, after) &&
                    after.consumers.every(
                      (item) => item.state.status === 'initialized'
                    ),
                  after.consumers
                )
                state = after
              }
              if (postprocessing)
                check(
                  outcome,
                  'genuine native host final postprocessing executed',
                  state.hosts.at(-1).path.processedFrames > 0 &&
                    Boolean(
                      state.hosts.at(-1).pipeline || state.hosts.at(-1).composer
                    ),
                  state.hosts.at(-1)
                )
              await invoke(tab, 'set', { play: true, hostDrive: true })
              await waitFor(tab, () =>
                window.__canvas
                  .snapshot()
                  .consumers.filter((item) => item.mounted)
                  .every(
                    (item) =>
                      item.controlsTicks >= 2 && item.animationTicks >= 2
                  )
              )
              const first = (await snapshot(tab)).consumers.find(
                (item) => item.name === 'first' && item.mounted
              )
              const second = (await snapshot(tab)).consumers.find(
                (item) => item.name === 'second' && item.mounted
              )
              await invoke(tab, 'removeFirstConsumer')
              await waitFor(
                tab,
                () =>
                  !window.__canvas
                    .snapshot()
                    .consumers.find((item) => item.name === 'first')?.mounted
              )
              const removed = await snapshot(tab)
              await waitFor(
                tab,
                (ticks) =>
                  window.__canvas
                    .snapshot()
                    .consumers.find(
                      (item) => item.name === 'second' && item.mounted
                    )?.animationTicks >=
                  ticks + 2,
                second.animationTicks
              )
              state = await snapshot(tab)
              check(
                outcome,
                'first consumer release leaves second native work alive',
                !state.consumers.find((item) => item.name === 'first')
                  .mounted &&
                  state.consumers.find((item) => item.name === 'first')
                    .animationTicks ===
                    removed.consumers.find((item) => item.name === 'first')
                      .animationTicks &&
                  state.consumers.find((item) => item.name === 'second')
                    .animationTicks > second.animationTicks &&
                  state.consumers.find((item) => item.name === 'second')
                    .controlsTicks > second.controlsTicks,
                {
                  firstBefore: first.animationTicks,
                  removed: removed.consumers,
                  after: state.consumers,
                }
              )
              await invoke(tab, 'set', { play: false, hostDrive: false })
              await idle(
                tab,
                outcome,
                'remaining borrowed consumer returns to zero native idle'
              )
            } else if (name === 'borrowed-selected-grain') {
              const initial = await idle(
                tab,
                outcome,
                'native host is idle before selecting the actual Engine grain pipeline'
              )
              if (framework === 'react') {
                check(
                  outcome,
                  'grain does not inherit SDK readiness from unselected host drawing',
                  initial.metrics.completed === 0 &&
                    initial.consumers.every(
                      (consumer) =>
                        consumer.frames === 0 &&
                        consumer.state.status === 'initialized'
                    )
                )
              }
              await tab.evaluate(() => {
                const c = window.__canvas,
                  q = window.__canvasQualification
                const lifecycle = c.raw.consumers.findLast(
                  (consumer) => consumer.mounted
                ).lifecycle
                const targetProofs = new Map()
                q.grainLoans = []
                q.observeGrainTargets = () => {
                  for (const selected of c.raw.selectedRenders) {
                    const grain = selected.grain
                    if (!grain?.leaseActive) continue
                    for (const entry of grain.observedTargets) {
                      if (targetProofs.has(entry.target) || entry.disposeEvents)
                        continue
                      const proof = { events: [], listener: null }
                      proof.listener = (event) =>
                        proof.events.push(event.target)
                      entry.target.addEventListener('dispose', proof.listener)
                      targetProofs.set(entry.target, proof)
                      c.ownCleanup(() =>
                        entry.target.removeEventListener(
                          'dispose',
                          proof.listener
                        )
                      )
                    }
                  }
                }
                q.grainFacts = () =>
                  c.raw.selectedRenders
                    .filter((selected) => selected.grain)
                    .map((selected) => {
                      const grain = selected.grain
                      return {
                        disposeCalls: grain.disposeCalls,
                        disposeOutcome: grain.disposeOutcome,
                        disposeError:
                          grain.disposeError && String(grain.disposeError),
                        leaseActive: grain.leaseActive,
                        leaseReleaseCalls: grain.leaseReleaseCalls,
                        renderErrors: grain.renderErrors.map(String),
                        observerErrors: grain.observerErrors.map(String),
                        targets: grain.observedTargets.map((entry) => {
                          const proof = targetProofs.get(entry.target)
                          return {
                            id: entry.id,
                            nativeIdentity:
                              entry.target.isRenderTarget === true,
                            disposeEvents: entry.disposeEvents,
                            nativeEventIdentity:
                              entry.disposeEventIds.length === 1 &&
                              entry.disposeEventIds[0] === entry.id &&
                              proof?.events.length === 1 &&
                              proof.events[0] === entry.target,
                            listenerRemoved: entry.listenerRemoved,
                            actualListenerDetached:
                              !entry.target.hasEventListener(
                                'dispose',
                                entry.listener
                              ),
                            proofListenerAttached: Boolean(
                              proof &&
                                entry.target.hasEventListener(
                                  'dispose',
                                  proof.listener
                                )
                            ),
                          }
                        }),
                      }
                    })
                q.grainRelease = lifecycle.subscribeAfterRender((frame) => {
                  q.observeGrainTargets()
                  const snapshot = c.snapshot()
                  const selected = snapshot.selectedRenders.at(-1)
                  const grain = selected?.grain
                  const raw = c.raw.selectedRenders.at(-1)?.grain
                  const native = snapshot.renderers.find(
                    (renderer) => renderer.id === snapshot.current?.renderer
                  )
                  const work = (native?.nativeWorkObservations ?? []).filter(
                    (entry) =>
                      entry.outcome === 'returned' && !entry.bindingError
                  )
                  // Entry order cannot attest this pipeline: the final quad
                  // enters BEFORE PassNode's genuine nested source rendering.
                  const finalWork = work.reduce(
                    (latest, entry) =>
                      !latest || entry.returnedOrder > latest.returnedOrder
                        ? entry
                        : latest,
                    undefined
                  )
                  const finalCall = native?.renderObservations.find(
                    (entry) => entry.sequence === finalWork?.invocation
                  )
                  const source = (grain?.nativeInvocations ?? [])
                    .filter(
                      (entry) =>
                        entry.parent === finalCall?.sequence &&
                        entry.depth === finalCall.depth + 1 &&
                        entry.outcome === 'returned' &&
                        entry.scene === snapshot.current?.scene &&
                        entry.camera === snapshot.current?.camera &&
                        entry.renderTarget !== null &&
                        grain.observedTargets.some(
                          (target) => target.id === entry.renderTarget
                        )
                    )
                    .reduce(
                      (latest, entry) =>
                        !latest || entry.returnedOrder > latest.returnedOrder
                          ? entry
                          : latest,
                      undefined
                    )
                  const sourceWork = work
                    .filter(
                      (entry) =>
                        entry.invocation === source?.sequence &&
                        entry.renderTarget === source.renderTarget
                    )
                    .reduce(
                      (latest, entry) =>
                        !latest || entry.returnedOrder > latest.returnedOrder
                          ? entry
                          : latest,
                      undefined
                    )
                  const rawFinal = raw?.nativeInvocations.find(
                    (entry) =>
                      entry.observation.sequence === finalCall?.sequence
                  )
                  const previous = q.grainLoans.at(-1)
                  q.grainLoans.push({
                    sequence: frame.sequence,
                    width: frame.width,
                    height: frame.height,
                    actualCanvas:
                      frame.canvas === c.raw.current?.renderer.domElement,
                    actualDimensions:
                      frame.width ===
                        c.raw.current?.renderer.domElement.width &&
                      frame.height ===
                        c.raw.current?.renderer.domElement.height,
                    state: lifecycle.rendererState.status,
                    callbackCalls: selected?.calls,
                    callbackReturns: selected?.returns,
                    callbacksAdvancedOnce:
                      selected?.calls === (previous?.callbackCalls ?? 0) + 1,
                    grainCalls: grain?.renderCalls,
                    grainReturns: grain?.renderReturns,
                    finalDefaultPhysical: Boolean(
                      finalWork &&
                        finalWork.renderTarget === null &&
                        finalWork.outputRenderTarget === null &&
                        (!Object.hasOwn(finalWork, 'framebuffer') ||
                          finalWork.framebuffer === null) &&
                        finalCall?.outcome === 'returned' &&
                        finalCall.renderTarget === null &&
                        finalCall.outputRenderTarget === null &&
                        finalCall.returnedOrder > finalWork.returnedOrder &&
                        rawFinal?.scene?.isMesh === true &&
                        rawFinal.camera?.isCamera === true &&
                        rawFinal.scene !== c.raw.current?.scene &&
                        rawFinal.camera !== c.raw.current?.camera()
                    ),
                    freshNestedSourceBeforeOutput: Boolean(
                      source &&
                        sourceWork &&
                        finalCall &&
                        finalWork &&
                        finalCall.enteredOrder < source.enteredOrder &&
                        source.returnedOrder < finalWork.order &&
                        sourceWork.returnedOrder < finalWork.order &&
                        sourceWork.returnedOrder >
                          (previous?.finalWork?.returnedOrder ?? -1)
                    ),
                    finalCall,
                    finalWork,
                    source,
                    sourceWork,
                  })
                })
                c.ownCleanup(q.grainRelease)
              })
              await invoke(tab, 'selectRender', { mode: 'grain' })
              // Independent host capture proves a genuine Engine shader output
              // even when an incorrect SDK lease rejects its nested prepass.
              const warm = await capture(
                tab,
                outcome,
                'engine-grain-host-warmup',
                true
              )
              await tab.evaluate(() =>
                window.__canvasQualification.observeGrainTargets()
              )
              outcome.grainHostWarmup = {
                selected: warm.selectedRenders.at(-1),
                current: warm.current,
                source:
                  'actual selected Engine pipeline; host capture, not an SDK loan',
              }
              await waitFor(tab, () =>
                window.__canvas
                  .snapshot()
                  .consumers.filter((consumer) => consumer.mounted)
                  .every(
                    (consumer) =>
                      consumer.state.status === 'ready' && consumer.frames > 0
                  )
              )
              await idle(
                tab,
                outcome,
                'actual selected grain has zero work/draw/copy while paused'
              )
              const before = await snapshot(tab)
              for (const [label, blend] of [
                ['engine-grain-zero-a', 0],
                ['engine-grain-half', 0.5],
                ['engine-grain-one', 1],
                ['engine-grain-zero-b', 0],
              ])
                await capture(
                  tab,
                  outcome,
                  label,
                  false,
                  undefined,
                  { minimum: 2 },
                  { grain: 'on', grainBlending: blend }
                )
              const after = await capture(
                tab,
                outcome,
                'engine-grain-source-edit',
                false,
                { scale: 1.25, color: '#317be8' },
                { minimum: 2 }
              )
              const selected = after.selectedRenders.at(-1),
                grain = selected.grain,
                previousGrain = before.selectedRenders.at(-1).grain
              const pixels = await tab.evaluate(() => {
                const c = window.__canvas
                return {
                  zeroHalf: c.difference(
                    'engine-grain-zero-a',
                    'engine-grain-half'
                  ),
                  halfOne: c.difference(
                    'engine-grain-half',
                    'engine-grain-one'
                  ),
                  zeroOne: c.difference(
                    'engine-grain-zero-a',
                    'engine-grain-one'
                  ),
                  reversible: c.difference(
                    'engine-grain-zero-a',
                    'engine-grain-zero-b'
                  ),
                  hostMatchesLoan: c.difference(
                    'engine-grain-host-warmup',
                    'engine-grain-half'
                  ),
                  sourceEdit: c.difference(
                    'engine-grain-zero-b',
                    'engine-grain-source-edit'
                  ),
                }
              })
              check(
                outcome,
                'real grain coefficients 0/.5/1 alter final loan pixels, are reversible, and preserve fresh source edits',
                pixels.zeroHalf.changedPixels > 0 &&
                  pixels.halfOne.changedPixels > 0 &&
                  pixels.zeroOne.changedPixels > 0 &&
                  pixels.reversible.changedPixels === 0 &&
                  pixels.hostMatchesLoan.changedPixels === 0 &&
                  pixels.sourceEdit.changedPixels > 0,
                pixels
              )
              const loans = await tab.evaluate(
                () => window.__canvasQualification.grainLoans
              )
              check(
                outcome,
                'every grain SDK loan follows actual nested source work BEFORE physical final-default submission/draw',
                loans.length === selected.calls &&
                  loans.every(
                    (loan) =>
                      loan.actualCanvas &&
                      loan.actualDimensions &&
                      loan.width > 0 &&
                      loan.height > 0 &&
                      loan.state === 'ready' &&
                      loan.callbacksAdvancedOnce &&
                      loan.callbackCalls === loan.callbackReturns &&
                      loan.grainCalls === loan.grainReturns &&
                      loan.grainCalls === loan.callbackCalls &&
                      loan.finalDefaultPhysical &&
                      loan.freshNestedSourceBeforeOutput
                  ),
                loans
              )
              const identities = await tab.evaluate(() => {
                const c = window.__canvas
                const grain = c.raw.selectedRenders.at(-1).grain
                return {
                  actualRenderer: grain.renderer === c.raw.current.renderer,
                  actualScene: grain.lease.scene === c.raw.current.scene,
                  actualHandle:
                    typeof grain.handle.update === 'function' &&
                    typeof grain.handle.render === 'function' &&
                    typeof grain.handle.dispose === 'function',
                  targets: grain.observedTargets.map((entry) => ({
                    native: entry.target.isRenderTarget === true,
                    live:
                      entry.disposeEvents === 0 &&
                      !entry.listenerRemoved &&
                      entry.target.hasEventListener('dispose', entry.listener),
                  })),
                }
              })
              check(
                outcome,
                'one selected public factory invocation per explicit demand reuses its live handle/targets without temporal work',
                selected.mode === 'grain' &&
                  selected.calls - before.selectedRenders.at(-1).calls === 5 &&
                  selected.calls === selected.returns &&
                  selected.throws === 0 &&
                  grain.handle === previousGrain.handle &&
                  grain.renderer === previousGrain.renderer &&
                  grain.scene === previousGrain.scene &&
                  grain.environment === previousGrain.environment &&
                  grain.leaseActive &&
                  grain.leaseReleaseCalls === 0 &&
                  grain.disposeCalls === 0 &&
                  grain.renderThrows === 0 &&
                  grain.renderErrors.length === 0 &&
                  grain.observerErrors.length === 0 &&
                  grain.observedTargets.length > 0 &&
                  grain.observedTargets.every((target) =>
                    previousGrain.observedTargets.some(
                      (previous) => previous.id === target.id
                    )
                  ) &&
                  identities.actualRenderer &&
                  identities.actualScene &&
                  identities.actualHandle &&
                  identities.targets.every(
                    (target) => target.native && target.live
                  ) &&
                  after.metrics.workTicks === before.metrics.workTicks,
                { selected, identities, before: previousGrain }
              )
              await idle(
                tab,
                outcome,
                'grain remains zero-work/draw/copy after repeated explicit updates'
              )
              outcome.selectedGrain = {
                selected,
                pixels,
                loans,
                leaseLimit:
                  'caller-owned structural public ManagedSceneLease; not managed-scene exclusion qualification',
              }
              await tab.evaluate(() =>
                window.__canvasQualification.grainRelease()
              )
              await invoke(tab, 'releaseRender')
              const retired = await tab.evaluate(() =>
                window.__canvasQualification.grainFacts()
              )
              check(
                outcome,
                'releasing selected grain calls original public dispose once and releases only its owned targets/structural lease',
                retired.length === 1 &&
                  retired.every(
                    (entry) =>
                      entry.disposeCalls === 1 &&
                      entry.disposeOutcome === 'fulfilled' &&
                      !entry.disposeError &&
                      !entry.leaseActive &&
                      entry.leaseReleaseCalls === 1 &&
                      entry.targets.length > 0 &&
                      entry.targets.every(
                        (target) =>
                          target.nativeIdentity &&
                          target.nativeEventIdentity &&
                          target.disposeEvents === 1 &&
                          target.listenerRemoved &&
                          target.actualListenerDetached
                      )
                  ),
                retired
              )
            } else if (
              name === 'borrowed-selected-postprocess' ||
              nativeConversion
            ) {
              const initial = await idle(
                tab,
                outcome,
                'unselected host is idle before explicit postprocess lease'
              )
              if (framework === 'react') {
                check(
                  outcome,
                  'postprocess readiness is not inherited from unknown host output',
                  initial.metrics.completed === 0 &&
                    initial.consumers.every(
                      (consumer) =>
                        consumer.frames === 0 &&
                        consumer.state.status === 'initialized'
                    )
                )
              }
              if (nativeConversion) await observeSelectedLoans(tab)
              else
                await tab.evaluate(() => {
                  const c = window.__canvas,
                    q = window.__canvasQualification
                  const lifecycle = c.raw.consumers.findLast(
                    (consumer) => consumer.mounted
                  ).lifecycle
                  q.postprocessLoans = []
                  q.postprocessRelease = lifecycle.subscribeAfterRender(
                    (frame) => {
                      const snapshot = c.snapshot()
                      const selected = snapshot.selectedRenders.at(-1)
                      const postprocess = selected?.postprocess
                      const native = snapshot.renderers.find(
                        (renderer) => renderer.id === snapshot.current?.renderer
                      )
                      const returned = (
                        native?.renderObservations ?? []
                      ).filter(
                        (observation) => observation.outcome === 'returned'
                      )
                      const finalCall = returned.reduce(
                        (latest, observation) =>
                          !latest ||
                          observation.enteredOrder > latest.enteredOrder
                            ? observation
                            : latest,
                        undefined
                      )
                      const previous = q.postprocessLoans.at(-1)
                      const source = returned.reduce(
                        (latest, observation) =>
                          observation.scene === snapshot.current?.scene &&
                          observation.camera === snapshot.current?.camera &&
                          observation.renderTarget ===
                            postprocess?.sourceTarget &&
                          (!latest ||
                            observation.enteredOrder > latest.enteredOrder)
                            ? observation
                            : latest,
                        undefined
                      )
                      q.postprocessLoans.push({
                        sequence: frame.sequence,
                        width: frame.width,
                        height: frame.height,
                        actualCanvas:
                          frame.canvas === c.raw.current?.renderer.domElement,
                        actualDimensions:
                          frame.width ===
                            c.raw.current?.renderer.domElement.width &&
                          frame.height ===
                            c.raw.current?.renderer.domElement.height,
                        state: lifecycle.rendererState.status,
                        callbackCalls: selected?.calls,
                        callbackReturns: selected?.returns,
                        callbacksAdvancedOnce:
                          selected?.calls ===
                          (previous?.callbackCalls ?? 0) + 1,
                        finalDefaultQuad:
                          finalCall?.scene === postprocess?.quad &&
                          finalCall?.camera === postprocess?.quadCamera &&
                          finalCall?.renderTarget === null &&
                          finalCall?.outputRenderTarget === null,
                        freshSourceBeforeFinal: Boolean(
                          source &&
                            finalCall &&
                            source.returnedOrder < finalCall.enteredOrder &&
                            source.returnedOrder >
                              (previous?.finalCall?.returnedOrder ?? -1)
                        ),
                        physical: native
                          ? native.submitted + native.glDraws
                          : 0,
                        finalCall: finalCall && {
                          scene: finalCall.scene,
                          camera: finalCall.camera,
                          renderTarget: finalCall.renderTarget,
                          outputRenderTarget: finalCall.outputRenderTarget,
                          sequence: finalCall.sequence,
                          enteredOrder: finalCall.enteredOrder,
                          returnedOrder: finalCall.returnedOrder,
                        },
                      })
                    }
                  )
                  c.ownCleanup(q.postprocessRelease)
                })
              fixtureResult(
                await tab.evaluate(
                  (observeQuad) =>
                    window.__canvasQualification.fixtureCall(() => {
                      const c = window.__canvas,
                        q = window.__canvasQualification
                      c.selectRender({ mode: 'postprocess' })
                      if (!observeQuad) return
                      const selected = c.raw.selectedRenders.find(
                        (entry) =>
                          entry.lease === 'active' &&
                          entry.renderer === c.identify(c.raw.current.renderer)
                      )
                      const quad = selected.postprocess.quad
                      const descriptor = Object.getOwnPropertyDescriptor(
                        quad,
                        'onAfterRender'
                      )
                      const previous = quad.onAfterRender
                      q.nativeQuadCallbacks = []
                      const hook = function (...args) {
                        const state = c.snapshot()
                        const native = state.renderers.find(
                          (entry) => entry.id === state.current.renderer
                        )
                        q.nativeQuadCallbacks.push({
                          thisId: c.identify(this),
                          argsLength: args.length,
                          renderer: c.identify(args[0]),
                          scene: c.identify(args[1]),
                          sceneIsScene: args[1]?.isScene === true,
                          camera: c.identify(args[2]),
                          geometry: c.identify(args[3]),
                          material: c.identify(args[4]),
                          group: c.identify(args[5]),
                          nativeOrder: native.renderObservationOrder,
                          nativeConversion:
                            args[0].toneMapping === 4 &&
                            args[0].outputColorSpace === 'srgb',
                        })
                        return Reflect.apply(previous, this, args)
                      }
                      Object.defineProperty(quad, 'onAfterRender', {
                        configurable: true,
                        enumerable: descriptor?.enumerable ?? true,
                        writable: true,
                        value: hook,
                      })
                      c.ownCleanup(() => {
                        if (
                          Object.getOwnPropertyDescriptor(quad, 'onAfterRender')
                            ?.value !== hook
                        )
                          return
                        if (descriptor)
                          Object.defineProperty(
                            quad,
                            'onAfterRender',
                            descriptor
                          )
                        else delete quad.onAfterRender
                      })
                    }),
                  nativeConversion
                )
              )
              await waitFor(tab, () =>
                window.__canvas
                  .snapshot()
                  .consumers.filter((consumer) => consumer.mounted)
                  .every(
                    (consumer) =>
                      consumer.state.status === 'ready' && consumer.frames > 0
                  )
              )
              await idle(
                tab,
                outcome,
                'selected postprocess is zero-work/draw/copy while paused'
              )
              const beforeCaptures = await snapshot(tab)
              await capture(
                tab,
                outcome,
                'selected-postprocess-before',
                false,
                undefined,
                { minimum: 2 }
              )
              let after = await capture(
                tab,
                outcome,
                'selected-postprocess-after',
                false,
                { scale: 1.25, color: '#317be8' },
                { minimum: 2 }
              )
              if (nativeConversion) {
                await invoke(tab, 'setNativeOutput', {
                  toneMapping: 'none',
                  outputColorSpace: 'linear-srgb',
                })
                await capture(
                  tab,
                  outcome,
                  'selected-native-linear',
                  false,
                  undefined,
                  { minimum: 2 }
                )
                await invoke(tab, 'setNativeOutput', {
                  toneMapping: 'aces',
                  outputColorSpace: 'srgb',
                })
                after = await capture(
                  tab,
                  outcome,
                  'selected-native-aces-restored',
                  false,
                  undefined,
                  { minimum: 2 }
                )
                const conversion = await tab.evaluate(() => ({
                  changed: window.__canvas.difference(
                    'selected-postprocess-after',
                    'selected-native-linear'
                  ),
                  reversible: window.__canvas.difference(
                    'selected-postprocess-after',
                    'selected-native-aces-restored'
                  ),
                }))
                check(
                  outcome,
                  'real native ACES/sRGB output changes loan pixels and restores reversibly',
                  conversion.changed.changedPixels > 0 &&
                    conversion.reversible.changedPixels === 0,
                  conversion
                )
                preservedCurrent(
                  outcome,
                  beforeCaptures,
                  after,
                  'native conversion'
                )
                await idle(
                  tab,
                  outcome,
                  'native conversion has zero paused work/draw/copy'
                )
                outcome.nativeConversionPixels = conversion
              }
              const selected = after.selectedRenders.find(
                (entry) =>
                  entry.lease === 'active' &&
                  entry.renderer === after.current.renderer
              )
              const postprocess = selected.postprocess
              const target = after.renderTargets.find(
                (target) => target.id === postprocess.sourceTarget
              )
              const nativeOwnership = await tab.evaluate(() => {
                const c = window.__canvas
                const selected = c.raw.selectedRenders.find(
                  (entry) =>
                    entry.lease === 'active' &&
                    entry.renderer === c.identify(c.raw.current.renderer)
                )
                const postprocess = selected.postprocess
                const owned = postprocess.resources.ownedDisposables
                return {
                  quad: postprocess.quad.isMesh === true,
                  material: postprocess.quad.material === postprocess.material,
                  sourceTarget:
                    postprocess.sourceTarget.target.isRenderTarget === true,
                  ownsQuadAndMaterial:
                    owned.some(
                      (entry) =>
                        entry.role === 'postprocess.quad' &&
                        entry.resource === postprocess.quad
                    ) &&
                    owned.some(
                      (entry) =>
                        entry.role === 'postprocess.material' &&
                        entry.resource === postprocess.material
                    ),
                  borrowsSharedAssets:
                    postprocess.borrowedResources.every(
                      (entry) =>
                        !owned.some(
                          (owned) => owned.resource === entry.resource
                        )
                    ) &&
                    postprocess.borrowedResources.some(
                      (entry) =>
                        entry.role === 'postprocess.sharedGeometry' &&
                        entry.resource === postprocess.quad.geometry &&
                        entry.resource.isBufferGeometry
                    ) &&
                    postprocess.borrowedResources.some(
                      (entry) =>
                        entry.role === 'postprocess.sharedCamera' &&
                        entry.resource === postprocess.quad.camera &&
                        entry.resource.isCamera
                    ),
                  actualBorrowObservers: postprocess.borrowedResources.every(
                    (entry) =>
                      !entry.listenerRemoved &&
                      entry.resource.hasEventListener(
                        'dispose',
                        entry.listener
                      ) &&
                      entry.disposeEvents === 0 &&
                      entry.disposeEventIds.length === 0
                  ),
                }
              })
              check(
                outcome,
                'explicit selected postprocess uses real source target and an owned native quad/material with borrowed geometry/camera',
                selected.mode === 'postprocess' &&
                  selected.target === postprocess.sourceTarget &&
                  target?.role === 'selected-postprocess' &&
                  target.width > 0 &&
                  target.height > 0 &&
                  postprocess.quad !== after.current.scene &&
                  postprocess.quadCamera !== after.current.camera &&
                  nativeOwnership.quad &&
                  nativeOwnership.material &&
                  nativeOwnership.sourceTarget &&
                  nativeOwnership.ownsQuadAndMaterial &&
                  nativeOwnership.borrowsSharedAssets &&
                  nativeOwnership.actualBorrowObservers,
                { selected, target, nativeOwnership }
              )
              const pixels = await tab.evaluate(() => {
                const c = window.__canvas
                return {
                  actualPostprocess: c.difference(
                    'host-before-hooks',
                    'selected-postprocess-before'
                  ),
                  freshInput: c.difference(
                    'selected-postprocess-before',
                    'selected-postprocess-after'
                  ),
                }
              })
              check(
                outcome,
                'actual final-quad loan pixels contain postprocessing and fresh causal source edits',
                pixels.actualPostprocess.changedPixels > 0 &&
                  pixels.freshInput.changedPixels > 0,
                pixels
              )
              const loans = nativeConversion
                ? await checkSelectedLoans(
                    tab,
                    outcome,
                    after,
                    'native conversion'
                  )
                : await tab.evaluate(
                    () => window.__canvasQualification.postprocessLoans
                  )
              if (!nativeConversion)
                check(
                  outcome,
                  'every public loan follows fresh source work and the actual final default quad, including its different camera',
                  loans.length === selected.calls &&
                    loans.every(
                      (loan) =>
                        loan.actualCanvas &&
                        loan.actualDimensions &&
                        loan.width > 0 &&
                        loan.height > 0 &&
                        loan.state === 'ready' &&
                        loan.callbacksAdvancedOnce &&
                        loan.callbackCalls === loan.callbackReturns &&
                        loan.finalDefaultQuad &&
                        loan.freshSourceBeforeFinal &&
                        loan.physical > 0
                    ),
                  loans
                )
              if (nativeConversion) {
                const callbacks = await tab.evaluate(
                  () => window.__canvasQualification.nativeQuadCallbacks
                )
                const marker = Math.max(
                  0,
                  ...rootCallback(beforeCaptures).events.map(
                    (event) => event.sequence
                  )
                )
                const sourceCallbacks = rootCallback(after).events.filter(
                  (event) => event.sequence > marker
                )
                check(
                  outcome,
                  'real source Scene callbacks retain four arguments and their actual offscreen target',
                  sourceCallbacks.length > 0 &&
                    sourceCallbacks.every(
                      (event) =>
                        event.thisId === after.current.scene &&
                        event.argsLength === 4 &&
                        event.renderer === after.current.renderer &&
                        event.scene === after.current.scene &&
                        event.camera === after.current.camera &&
                        event.target === postprocess.sourceTarget
                    ),
                  sourceCallbacks
                )
                check(
                  outcome,
                  'actual selected Object3D callback keeps six arguments/receiver before later native output conversion',
                  callbacks.length === selected.calls &&
                    callbacks.some((event) => event.nativeConversion) &&
                    callbacks.every(
                      (event, index) =>
                        event.thisId === postprocess.quad &&
                        event.argsLength === 6 &&
                        event.renderer === after.current.renderer &&
                        event.sceneIsScene &&
                        event.scene !== after.current.scene &&
                        event.camera === postprocess.quadCamera &&
                        event.geometry === postprocess.geometry &&
                        event.material === postprocess.material &&
                        event.nativeOrder <
                          loans[index]?.finalCall.returnedOrder &&
                        (!event.nativeConversion ||
                          event.nativeOrder < loans[index]?.finalWork.order)
                    ),
                  callbacks
                )
                outcome.nativeConversionCallbacks = callbacks
              }
              check(
                outcome,
                'each explicit capture advances one selected pipeline demand without temporal work',
                selected.calls -
                  beforeCaptures.selectedRenders.find(
                    (entry) => entry.id === selected.id
                  ).calls ===
                  (nativeConversion ? 4 : 2) &&
                  selected.returns === selected.calls &&
                  selected.throws === 0 &&
                  after.metrics.workTicks === beforeCaptures.metrics.workTicks,
                {
                  before: beforeCaptures.selectedRenders.find(
                    (entry) => entry.id === selected.id
                  ),
                  after: selected,
                }
              )
              outcome.selectedPostprocess = { selected, target, pixels, loans }
              await tab.evaluate((nativeConversion) => {
                const q = window.__canvasQualification
                if (nativeConversion) q.nativeCallbackLoanRelease()
                else q.postprocessRelease()
              }, nativeConversion)
              await invoke(tab, 'releaseRender')
            } else if (
              [
                'borrowed-offscreen-tail',
                'borrowed-opaque-host',
                'borrowed-replacement-throw',
                'borrowed-native-reentry-tail',
                'borrowed-native-same-root-reentry-tail',
              ].includes(name)
            ) {
              const before = await idle(
                tab,
                outcome,
                'borrowed edge has no pending native demand before lease'
              )
              const beforeRenderer = before.renderers.find(
                (renderer) => renderer.id === before.current.renderer
              )
              const beforeHost = before.hosts.at(-1)
              const mode =
                name === 'borrowed-offscreen-tail'
                  ? 'offscreen-tail'
                  : name === 'borrowed-replacement-throw'
                    ? 'throw'
                    : 'normal'
              const acquisition = await tab.evaluate((mode) => {
                const c = window.__canvas,
                  q = window.__canvasQualification
                q.edgeRenderBefore = c.raw.current.renderer.render
                if (mode === 'throw')
                  q.selectedFaultAdvance = c.raw.hosts
                    .at(-1)
                    .observePublicAdvance()
                try {
                  c.selectRender({ mode })
                  return { accepted: true }
                } catch (error) {
                  const selected = c.raw.selectedRenders.at(-1)
                  const relates = (value, seen = new Set()) => {
                    if (value === error) return true
                    if (typeof value === 'string')
                      return Boolean(
                        error.message && value.includes(error.message)
                      )
                    if (!value || typeof value !== 'object' || seen.has(value))
                      return false
                    seen.add(value)
                    if (Array.isArray(value))
                      return value.some((item) => relates(item, seen))
                    return relates(value.cause, seen)
                  }
                  q.expectedRejectedLeaseErrorIndices = () =>
                    c.raw.errors.flatMap((entry, index) =>
                      !['unhandled rejection', 'window error'].includes(
                        entry.origin
                      ) && relates(entry.error)
                        ? [index]
                        : []
                    )
                  return {
                    accepted: false,
                    code: error.code,
                    message: error.message,
                    exactLeaseError: selected?.error === error,
                    renderUnchanged:
                      c.raw.current.renderer.render === q.edgeRenderBefore,
                  }
                }
              }, mode)
              outcome.leaseAcquisition = acquisition
              if (!acquisition.accepted) {
                check(
                  outcome,
                  'only the opaque host may reject its unsafe lease, before renderer mutation',
                  name === 'borrowed-opaque-host' &&
                    acquisition.code === 'unsupported-renderer' &&
                    acquisition.exactLeaseError &&
                    acquisition.renderUnchanged,
                  acquisition
                )
              } else {
                await waitFor(
                  tab,
                  () => window.__canvas.raw.selectedRenders.at(-1)?.calls > 0
                )
              }
              await settle(tab)
              await tab.evaluate(async () => {
                const renderer = window.__canvas.raw.current.renderer
                if (renderer.backend.isWebGPUBackend)
                  await renderer.backend.device.queue.onSubmittedWorkDone()
              })
              const after = await snapshot(tab)
              const native = after.renderers.find(
                (renderer) => renderer.id === after.current.renderer
              )
              const selected = sameRootReentry
                ? after.selectedRenders.find(
                    (entry) =>
                      entry.lease === 'active' &&
                      entry.renderer === after.current.renderer
                  )
                : after.selectedRenders.at(-1)
              const returned = sameRootReentry
                ? native.renderObservations.filter(
                    (entry) =>
                      entry.enteredOrder >
                        beforeRenderer.renderObservationOrder &&
                      entry.outcome === 'returned'
                  )
                : native.renderObservations
                    .slice(beforeRenderer.renderObservations.length)
                    .filter((observation) => observation.outcome === 'returned')
              const last = sameRootReentry ? undefined : returned.at(-1)
              const delta = {
                calls: native.renderCalls - beforeRenderer.renderCalls,
                returns: native.renderReturns - beforeRenderer.renderReturns,
                defaultReturns:
                  native.renderDefaultReturns -
                  beforeRenderer.renderDefaultReturns,
                targetReturns:
                  native.renderTargetReturns -
                  beforeRenderer.renderTargetReturns,
                physical: physical(after) - physical(before),
                nativeSuccesses:
                  after.hosts.at(-1).path.nativeRenderSuccesses -
                  beforeHost.path.nativeRenderSuccesses,
                nativeCallerThrows:
                  after.hosts.at(-1).path.nativeCallerThrows -
                  beforeHost.path.nativeCallerThrows,
                notifySuccessCalls:
                  after.hosts.at(-1).path.notifySuccessCalls -
                  beforeHost.path.notifySuccessCalls,
              }
              outcome.selectedEdge = { selected, delta, returned }
              check(
                outcome,
                'edge callback belongs to the actual public host renderer and requested lease',
                selected.mode === mode &&
                  selected.renderer === after.current.renderer &&
                  selected.lease ===
                    (acquisition.accepted ? 'active' : 'rejected'),
                selected
              )
              check(
                outcome,
                'unsafe final output or callback failure never publishes a new SDK loan',
                noNewLoans(before, after),
                after.consumers
              )
              if (name === 'borrowed-offscreen-tail') {
                const target = after.renderTargets.find(
                  (target) => target.id === selected.target
                )
                const rawTarget = await tab.evaluate(() => {
                  const c = window.__canvas,
                    selected = c.raw.selectedRenders.at(-1)
                  const target = c.raw.renderTargets.find(
                    (target) => target.id === selected.target
                  )
                  return target?.target.isRenderTarget === true
                })
                check(
                  outcome,
                  'actual default draw is followed by an actual owned offscreen draw, never a stale earlier final',
                  acquisition.accepted &&
                    selected.calls === 1 &&
                    selected.returns === 1 &&
                    selected.throws === 0 &&
                    target?.role === 'selected-offscreen-tail' &&
                    rawTarget &&
                    target.width > 0 &&
                    target.height > 0 &&
                    delta.defaultReturns === 1 &&
                    delta.targetReturns === 1 &&
                    delta.physical > 0 &&
                    returned.every(
                      (observation) =>
                        observation.scene === after.current.scene &&
                        observation.camera === after.current.camera
                    ) &&
                    returned[0]?.renderTarget === null &&
                    returned[0]?.outputRenderTarget === null &&
                    last?.renderTarget === selected.target &&
                    last.outputRenderTarget === null,
                  { target, delta, returned }
                )
                check(
                  outcome,
                  'offscreen-tail restoring null does not itself attest a fresh canvas output',
                  after.hosts.at(-1).renderTarget === null &&
                    after.hosts.at(-1).outputRenderTarget === null
                )
              } else if (name === 'borrowed-opaque-host') {
                const opaque = after.hosts.at(-1).opaqueRender
                const target = after.renderTargets.find(
                  (target) => target.id === opaque.target
                )
                const opaqueNative = native.renderObservations.filter(
                  (observation) =>
                    observation.outcome === 'returned' &&
                    observation.renderTarget === opaque.target
                )
                const rawTarget = await tab.evaluate(() => {
                  const c = window.__canvas,
                    host = c.raw.hosts.findLast((host) => !host.closed)
                  const target = c.raw.renderTargets.find(
                    (target) =>
                      target.id === host.snapshot().opaqueRender.target
                  )
                  return target?.target.isRenderTarget === true
                })
                check(
                  outcome,
                  'captured opaque host wrapper genuinely draws only to its real target and restores null',
                  opaque.active &&
                    opaque.calls > 0 &&
                    opaque.returns > 0 &&
                    opaque.restores === opaque.calls &&
                    opaque.throws === 0 &&
                    target?.role === 'opaque-host' &&
                    rawTarget &&
                    opaqueNative.some(
                      (observation) =>
                        observation.scene === after.current.scene &&
                        observation.camera === after.current.camera &&
                        observation.outputRenderTarget === null
                    ) &&
                    physical(after) > physical(opaqueNativeBaseline) &&
                    native.renderTargetReturns >
                      opaqueNativeBaseline.renderers.find(
                        (renderer) => renderer.id === after.current.renderer
                      ).renderTargetReturns &&
                    after.hosts.at(-1).renderTarget === null &&
                    after.hosts.at(-1).outputRenderTarget === null,
                  { opaque, target, opaqueNative }
                )
                if (acquisition.accepted)
                  check(
                    outcome,
                    'accepted opaque lease attests actual native output instead of trusting wrapper return',
                    selected.calls === 1 &&
                      selected.returns === 1 &&
                      selected.throws === 0 &&
                      delta.defaultReturns === 0 &&
                      delta.targetReturns === 1 &&
                      delta.physical > 0 &&
                      last?.renderTarget === opaque.target,
                    { selected, delta, returned }
                  )
                else
                  check(
                    outcome,
                    'rejected opaque lease never executes the offered selected callback',
                    selected.calls === 0 &&
                      selected.returns === 0 &&
                      selected.throws === 0,
                    selected
                  )
              } else if (nativeReentry) {
                const tail = after.hosts.at(-1).nativeAfterRenderTail
                const initialTail = beforeHost.nativeAfterRenderTail
                const callbacks = tail.callbacks.slice(
                  initialTail.callbacks.length
                )
                const callback = sameRootReentry
                  ? callbacks.find(
                      (entry) =>
                        entry.rootScene === after.current.scene &&
                        entry.outcome === 'returned'
                    )
                  : callbacks.at(-1)
                const outer = returned.find(
                  (observation) =>
                    observation.sequence === callback?.outerInvocation
                )
                const inner = returned.find(
                  (observation) =>
                    observation.parent === outer?.sequence &&
                    observation.scene === tail.renderScene &&
                    observation.renderTarget === tail.target
                )
                const lastEntry =
                  !sameRootReentry &&
                  returned.reduce(
                    (latest, observation) =>
                      !latest || observation.enteredOrder > latest.enteredOrder
                        ? observation
                        : latest,
                    undefined
                  )
                const target = after.renderTargets.find(
                  (target) => target.id === tail.target
                )
                const physicalWork = after.renderers
                  .find((renderer) => renderer.id === after.current.renderer)
                  .nativeWorkObservations.filter(
                    (work) => work.outcome === 'returned' && !work.bindingError
                  )
                const latestWork = (entries) =>
                  entries.reduce(
                    (latest, work) =>
                      !latest || work.returnedOrder > latest.returnedOrder
                        ? work
                        : latest,
                    undefined
                  )
                const outerWork = latestWork(
                  physicalWork.filter(
                    (work) =>
                      (work.kind === 'submit' ||
                        work.kind.startsWith('draw')) &&
                      work.invocation === outer?.sequence &&
                      work.renderTarget === null &&
                      work.outputRenderTarget === null
                  )
                )
                const innerWork = latestWork(
                  physicalWork.filter(
                    (work) =>
                      (work.kind === 'submit' ||
                        work.kind.startsWith('draw')) &&
                      work.invocation === inner?.sequence &&
                      work.renderTarget === tail.target
                  )
                )
                const finalWork = latestWork(physicalWork)
                const native = await tab.evaluate(() => {
                  const c = window.__canvas,
                    host = c.raw.hosts.findLast((host) => !host.closed)
                  const tail = host.nativeAfterRenderTails.at(-1)
                  return {
                    target: tail.target.target.isRenderTarget === true,
                    renderScene: tail.sameRoot
                      ? tail.renderScene === tail.rootScene &&
                        tail.otherScene === null &&
                        !tail.objects &&
                        !tail.sceneResources
                      : tail.otherScene !== tail.rootScene &&
                        tail.otherScene.isScene,
                  }
                })
                outcome.nativeReentry = {
                  tail,
                  callbacks,
                  outer,
                  inner,
                  lastEntry,
                  target,
                  outerWork,
                  innerWork,
                  finalWork,
                  delta,
                }
                check(
                  outcome,
                  'actual native onAfterRender reentry performs newer offscreen work before the older default call returns',
                  acquisition.accepted &&
                    selected.calls === 1 &&
                    selected.returns === 1 &&
                    selected.throws === 0 &&
                    native.target &&
                    tail.active &&
                    native.renderScene &&
                    target?.role === 'native-after-render-tail' &&
                    tail.rootScene === after.current.scene &&
                    (sameRootReentry
                      ? tail.sameRoot && tail.renderScene === tail.rootScene
                      : tail.otherScene !== tail.rootScene) &&
                    tail.calls - initialTail.calls === 1 &&
                    tail.returns - initialTail.returns === 1 &&
                    tail.throws === 0 &&
                    callback?.outcome === 'returned' &&
                    callback.outerPendingAfter &&
                    callback.nativeSequenceAfter >
                      callback.nativeSequenceBefore &&
                    callback.restoredTarget === null &&
                    callback.restoredOutputTarget === null &&
                    outer?.renderTarget === null &&
                    outer.outputRenderTarget === null &&
                    inner?.depth === outer.depth + 1 &&
                    inner.parent === outer.sequence &&
                    outer.enteredOrder < inner.enteredOrder &&
                    inner.returnedOrder < outer.returnedOrder &&
                    outerWork &&
                    innerWork &&
                    finalWork &&
                    outerWork.returnedOrder < inner.enteredOrder &&
                    outerWork.returnedOrder < innerWork.order &&
                    innerWork.returnedOrder < outer.returnedOrder &&
                    finalWork.sequence === innerWork.sequence &&
                    (!Object.hasOwn(outerWork, 'framebuffer') ||
                      outerWork.framebuffer === null) &&
                    (!Object.hasOwn(innerWork, 'framebuffer') ||
                      innerWork.framebuffer !== null) &&
                    delta.defaultReturns > 0 &&
                    delta.targetReturns > 0 &&
                    delta.physical > 0,
                  outcome.nativeReentry
                )
                check(
                  outcome,
                  'nested native work leaves the borrowed root objects and default target intact',
                  after.current.main.id === before.current.main.id &&
                    after.current.main.parent === before.current.main.parent &&
                    after.current.sibling.id === before.current.sibling.id &&
                    after.current.sibling.parent ===
                      before.current.sibling.parent &&
                    after.hosts.at(-1).renderTarget === null &&
                    after.hosts.at(-1).outputRenderTarget === null
                )
                if (sameRootReentry) {
                  const guards = tail.guardedCallbacks.slice(
                    initialTail.guardedCallbacks.length
                  )
                  const previousCallback = rootCallback(before)
                  const marker = Math.max(
                    0,
                    ...previousCallback.events.map((event) => event.sequence)
                  )
                  const callbacks = rootCallback(after).events.filter(
                    (event) => event.sequence > marker
                  )
                  const outerCallbackTarget = rootCallback(
                    originalCurrent
                  ).events.findLast(
                    (event) =>
                      event.phase === 'baseline' &&
                      event.scene === originalCurrent.current.scene &&
                      event.camera === originalCurrent.current.camera
                  )?.target
                  check(
                    outcome,
                    'same-root reentry borrows exact native objects and forwards the genuine guarded callbacks without new scene/material ownership',
                    tail.ownedDisposableIds.length === 0 &&
                      after.renderers.find(
                        (entry) => entry.id === after.current.renderer
                      ).ownedDisposables.length ===
                        beforeRenderer.ownedDisposables.length &&
                      tail.forwardedCalls - initialTail.forwardedCalls ===
                        tail.calls -
                          initialTail.calls +
                          (tail.guardedReentries -
                            initialTail.guardedReentries) &&
                      tail.guardedReentries > initialTail.guardedReentries &&
                      guards.length > 0 &&
                      guards.every(
                        (event) =>
                          event.callbackReceiver === after.current.scene &&
                          event.rootScene === after.current.scene &&
                          event.renderer === after.current.renderer &&
                          event.camera === after.current.camera &&
                          event.invocation === inner.sequence &&
                          event.renderTarget === tail.target &&
                          event.outputRenderTarget === null
                      ) &&
                      callbacks.length > 0 &&
                      callbacks.every(
                        (event) =>
                          event.thisId === after.current.scene &&
                          event.argsLength === 4 &&
                          event.renderer === after.current.renderer &&
                          event.scene === after.current.scene &&
                          event.camera === after.current.camera &&
                          (event.target === outerCallbackTarget ||
                            event.target === tail.target)
                      ),
                    { tail, guards, callbacks, outerCallbackTarget }
                  )
                  preservedCurrent(outcome, before, after, 'same-root reentry')
                }
              } else {
                const propagation = await tab.evaluate(() => {
                  const c = window.__canvas,
                    q = window.__canvasQualification
                  const selected = c.raw.selectedRenders.at(-1)
                  const host = c.raw.hosts.findLast((host) => !host.closed)
                  const sentinel = selected.sentinel
                  const consumers = c.raw.consumers.filter(
                    (consumer) => consumer.mounted
                  )
                  const relates = (value, seen = new Set()) => {
                    if (value === sentinel) return true
                    if (typeof value === 'string')
                      return Boolean(
                        sentinel?.message && value.includes(sentinel.message)
                      )
                    if (!value || typeof value !== 'object' || seen.has(value))
                      return false
                    seen.add(value)
                    if (Array.isArray(value))
                      return value.some((item) => relates(item, seen))
                    return relates(value.cause, seen)
                  }
                  q.expectedSelectedThrowErrorIndices = () =>
                    c.raw.errors.flatMap((entry, index) =>
                      entry.origin !== 'unhandled rejection' &&
                      relates(entry.error)
                        ? [index]
                        : []
                    )
                  const advance = q.selectedFaultAdvance
                  advance.release()
                  return {
                    actualConsumerError:
                      sentinel instanceof Error && selected.error === sentinel,
                    exactSDKCause:
                      consumers.length === 2 &&
                      consumers.every(
                        (consumer) =>
                          consumer.lifecycle.rendererState.status === 'error' &&
                          consumer.lifecycle.rendererState.error?.code ===
                            'renderer' &&
                          consumer.lifecycle.rendererState.error?.cause ===
                            sentinel
                      ),
                    callerSentinel: host.nativeCallerErrors.some(
                      (error) => error === sentinel
                    ),
                    windowSentinel: c.raw.errors.some(
                      (entry) =>
                        entry.origin === 'window error' &&
                        entry.error === sentinel
                    ),
                    exactAdvance:
                      advance.calls === 1 &&
                      advance.returns === 0 &&
                      advance.throws.length === 1 &&
                      advance.throws[0] === sentinel,
                  }
                })
                outcome.replacementThrow = propagation
                check(
                  outcome,
                  'actual selected consumer throw revokes the shared typed lifecycle with its original Error',
                  acquisition.accepted &&
                    selected.calls === 1 &&
                    selected.throws === 1 &&
                    selected.returns === 0 &&
                    propagation.actualConsumerError &&
                    propagation.exactSDKCause &&
                    after.consumers
                      .filter((consumer) => consumer.mounted)
                      .every(
                        (consumer) =>
                          consumer.state.generation >
                          before.consumers.find(
                            (initial) =>
                              initial.name === consumer.name && initial.mounted
                          ).state.generation
                      ),
                  { selected, propagation }
                )
                check(
                  outcome,
                  'selected throw reaches the real native caller rather than returning synthetic success',
                  delta.nativeCallerThrows === 1 &&
                    propagation.callerSentinel &&
                    propagation.windowSentinel &&
                    propagation.exactAdvance &&
                    selected.firstTurn.after.status === 'error' &&
                    selected.firstTurn.after.calls ===
                      selected.firstTurn.before.calls &&
                    selected.firstTurn.after.completed ===
                      selected.firstTurn.before.completed,
                  { delta, propagation }
                )
              }
              if (nativeReentry) {
                await tab.evaluate(() => {
                  const c = window.__canvas,
                    q = window.__canvasQualification
                  const host = c.raw.hosts.findLast((host) => !host.closed)
                  const tail = host.nativeAfterRenderTails.at(-1)
                  const descriptor = Object.getOwnPropertyDescriptor(
                    tail.rootScene,
                    'onAfterRender'
                  )
                  if (!descriptor || typeof descriptor.value !== 'function')
                    throw new Error(
                      'Native tail handover requires its actual data callback'
                    )
                  const previous = descriptor.value
                  const newer = {
                    scene: tail.rootScene,
                    previous,
                    calls: 0,
                    released: false,
                  }
                  newer.hook = function (...args) {
                    newer.calls++
                    newer.lastCall = {
                      thisId: c.identify(this),
                      argsLength: args.length,
                      renderer: c.identify(args[0]),
                      scene: c.identify(args[1]),
                      camera: c.identify(args[2]),
                      target: c.identify(args[3]),
                    }
                    return Reflect.apply(previous, this, args)
                  }
                  newer.release = () => {
                    if (newer.released) return true
                    const current = Object.getOwnPropertyDescriptor(
                      newer.scene,
                      'onAfterRender'
                    )
                    if (current?.value !== newer.hook) return false
                    Object.defineProperty(newer.scene, 'onAfterRender', {
                      value: previous,
                    })
                    newer.released = true
                    return true
                  }
                  Object.defineProperty(newer.scene, 'onAfterRender', {
                    ...descriptor,
                    value: newer.hook,
                  })
                  q.nativeTailNewer = newer
                  q.nativeTailNewerRelease = newer.release
                  q.nativeTailFacts = () => {
                    let current = Object.getOwnPropertyDescriptor(
                      tail.rootScene,
                      'onAfterRender'
                    )
                    for (
                      let prototype = Object.getPrototypeOf(tail.rootScene);
                      !current && prototype;
                      prototype = Object.getPrototypeOf(prototype)
                    )
                      current = Object.getOwnPropertyDescriptor(
                        prototype,
                        'onAfterRender'
                      )
                    const sets = [tail.objects, tail.sceneResources].filter(
                      Boolean
                    )
                    const owned = sets.flatMap((set) =>
                      set.ownedDisposables.map((entry) => ({
                        id: entry.id,
                        calls: entry.calls,
                        outcome: entry.outcome,
                        events: entry.events,
                        nativeEvents: set.resourceDisposals.filter(
                          (event) =>
                            event.owner === entry.id &&
                            event.nativeTarget === entry.resource
                        ).length,
                      }))
                    )
                    return {
                      currentCallback: c.identify(current?.value),
                      newerPreserved: current?.value === newer.hook,
                      callbackOriginal: current?.value === tail.previous,
                      active: tail.active,
                      retired: tail.retired,
                      restored: tail.restored,
                      restoreBlocked: tail.restoreBlocked,
                      targetDisposed:
                        tail.target.disposed &&
                        tail.target.disposeCalls === 1 &&
                        tail.target.disposeEvents === 1 &&
                        tail.target.outcome === 'fulfilled',
                      nativeTargetIdentity:
                        tail.target.disposeEventTargets[0] ===
                          tail.target.target &&
                        tail.target.disposeEventIds[0] === tail.target.id,
                      objectsDisposed:
                        sets.length === (tail.sameRoot ? 0 : 2) &&
                        sets.every((set) => set.disposed) &&
                        owned.every(
                          (entry) =>
                            entry.calls === 1 &&
                            entry.outcome === 'fulfilled' &&
                            entry.events === 1 &&
                            entry.nativeEvents === 1
                        ),
                      owned,
                      forwardedCalls: tail.forwardedCalls,
                      calls: tail.calls,
                      reentries: tail.reentries,
                      throws: tail.throws,
                      newerCalls: newer.calls,
                      lastCall: newer.lastCall,
                    }
                  }
                  c.ownCleanup(newer.release)
                })
              }
              await invoke(tab, 'releaseRender')
            } else if (name === 'borrowed-native-error') {
              if (state.current.actualBackend !== 'webgpu') {
                unavailable(
                  outcome,
                  'r186 common WebGL has no native renderer.onError dispatch; no synthetic callback is substituted.',
                  { actualBackend: state.current.actualBackend }
                )
              } else {
                await tab.evaluate(async () => {
                  const c = window.__canvas,
                    q = window.__canvasQualification
                  const device = c.raw.current.renderer.backend.device
                  // MAP_READ may only be combined with COPY_DST, never STORAGE.
                  // Require the resulting real native validation event below;
                  // descriptor rejection alone is not SDK handling evidence.
                  // https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/createBuffer#validation
                  const buffer = device.createBuffer({
                    label: 'qualification-native-validation-fault',
                    size: 4,
                    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.STORAGE,
                  })
                  q.invalidBuffer = buffer
                  c.ownCleanup(() => buffer.destroy())
                  await device.queue.onSubmittedWorkDone()
                })
                await waitFor(tab, () =>
                  window.__canvas
                    .snapshot()
                    .consumers.filter((item) => item.mounted)
                    .every((item) => item.state.status === 'error')
                )
                const causal = await tab.evaluate(() => {
                  const c = window.__canvas,
                    q = window.__canvasQualification
                  return {
                    calls: q.errorCalls.map((item) => ({
                      sameReceiver: item.sameReceiver,
                      api: item.info.api,
                      type: item.info.type,
                      message: item.info.message,
                      nativeError:
                        item.info.originalEvent?.error instanceof
                        GPUValidationError,
                      exactPayload: c.raw.consumers
                        .filter((consumer) => consumer.mounted)
                        .every(
                          (consumer) =>
                            consumer.lifecycle.rendererState.error?.cause ===
                            item.info
                        ),
                    })),
                    state: c.snapshot(),
                  }
                })
                check(
                  outcome,
                  'real native onError chains original host receiver/payload once',
                  causal.calls.length === 1 &&
                    causal.calls[0].sameReceiver &&
                    causal.calls[0].api === 'WebGPU' &&
                    /Validation/.test(causal.calls[0].type) &&
                    causal.calls[0].nativeError &&
                    causal.calls[0].exactPayload,
                  causal.calls
                )
                check(
                  outcome,
                  'native backend error revokes both public consumer states without a new loan',
                  noNewLoans(state, causal.state) &&
                    causal.state.consumers
                      .filter((item) => item.mounted)
                      .every(
                        (item) =>
                          item.state.status === 'error' &&
                          item.state.error?.code === 'renderer'
                      ),
                  causal.state.consumers
                )
              }
            } else if (name === 'borrowed-zero-raster') {
              const beforeZero = await idle(
                tab,
                outcome,
                'native demand settles before forcing zero raster'
              )
              await tab.evaluate(() => {
                const c = window.__canvas,
                  q = window.__canvasQualification
                const renderer = c.raw.current.renderer
                const fault = {
                  active: true,
                  errorStart: c.raw.errors.length,
                  completed: c.snapshot().metrics.completed,
                  device: renderer.backend.isWebGPUBackend
                    ? renderer.backend.device
                    : undefined,
                  consumers: c.raw.consumers
                    .filter((consumer) => consumer.mounted)
                    .map((consumer) => ({
                      consumer,
                      frames: consumer.frames,
                      status: consumer.lifecycle.rendererState.status,
                      generation: consumer.lifecycle.rendererState.generation,
                    })),
                  nativeErrors: new Set(),
                  observations: [],
                }
                // Arm before the real fault, independently of whether any early
                // state snapshot has already observed its asynchronous failure.
                fault.observe = (phase, event) => {
                  fault.observations.push({
                    phase,
                    error: event?.error,
                    nativeDevice: event
                      ? event.currentTarget === fault.device
                      : undefined,
                    samples: fault.consumers.map(({ consumer }) => ({
                      consumer,
                      state: consumer.lifecycle.rendererState,
                      mounted: consumer.mounted,
                      frames: consumer.frames,
                    })),
                  })
                }
                const native = (event) => {
                  if (
                    !fault.active ||
                    !(event.error instanceof GPUValidationError)
                  )
                    return
                  fault.nativeErrors.add(event.error)
                  fault.observe('native-validation', event)
                }
                fault.detach = () => {
                  fault.active = false
                  fault.device?.removeEventListener('uncapturederror', native)
                }
                fault.device?.addEventListener('uncapturederror', native)
                c.ownCleanup(fault.detach)
                const relates = (value, seen = new Set()) => {
                  if (fault.nativeErrors.has(value)) return true
                  if (typeof value === 'string')
                    return [...fault.nativeErrors].some(
                      (error) => error.message && value.includes(error.message)
                    )
                  if (!value || typeof value !== 'object' || seen.has(value))
                    return false
                  seen.add(value)
                  if (Array.isArray(value))
                    return value.some((item) => relates(item, seen))
                  return (
                    fault.nativeErrors.has(value.originalEvent?.error) ||
                    relates(value.cause, seen)
                  )
                }
                q.zeroRasterExpectedErrorIndices = () =>
                  c.raw.errors.flatMap((entry, index) =>
                    index >= fault.errorStart &&
                    !['unhandled rejection', 'window error'].includes(
                      entry.origin
                    ) &&
                    relates(entry.error)
                      ? [index]
                      : []
                  )
                q.zeroRasterFault = fault
                fault.observe('armed')
                // Preserve positive native CSS size; create a genuinely zero
                // framebuffer through the borrowed host's public renderer API.
                renderer.setSize(0, 0, false)
              })
              await settle(tab)
              const zero = await snapshot(tab)
              check(
                outcome,
                'borrowed host really has zero physical raster',
                zero.current.nativeSize.bufferWidth === 0 &&
                  zero.current.nativeSize.bufferHeight === 0,
                zero.current.nativeSize
              )
              await invoke(tab, 'selectRender')
              await settle(tab)
              const noFrame = await snapshot(tab)
              check(
                outcome,
                'selected zero raster cannot publish a new ready state or frame',
                noNewLoans(beforeZero, noFrame) &&
                  noFrame.consumers.every(
                    (consumer) =>
                      consumer.state.status === 'error' ||
                      consumer.state.status ===
                        beforeZero.consumers.find(
                          (initial) => initial.name === consumer.name
                        )?.state.status
                  ),
                noFrame.consumers
              )
              await tab.evaluate(() =>
                window.__canvasQualification.zeroRasterFault.observe(
                  'zero-selected'
                )
              )
              await invoke(tab, 'releaseRender')
              await invoke(tab, 'removeAllConsumers')
              await waitFor(tab, () =>
                window.__canvas.raw.consumers.every(
                  (consumer) => !consumer.mounted
                )
              )
              await tab.evaluate(() => {
                window.__canvas.raw.current.renderer.setSize(480, 320, false)
              })
              await settle(tab)
              await tab.evaluate(() =>
                window.__canvasQualification.zeroRasterFault.observe(
                  'positive-size-restored'
                )
              )
              // Final causal inspection follows host survival and the public
              // queue barrier below, not this potentially pre-error snapshot.
              // Positive selected SDK output has its own borrowed-selected case.
            } else {
              await invoke(tab, 'selectRender')
              await waitFor(tab, () =>
                window.__canvas
                  .snapshot()
                  .consumers.filter((item) => item.mounted)
                  .every(
                    (item) => item.state.status === 'ready' && item.frames > 0
                  )
              )
              await idle(
                tab,
                outcome,
                'explicit selected borrowed lease is zero-demand idle'
              )
              await capture(tab, outcome, 'known-selected-before')
              await capture(tab, outcome, 'known-selected-after', false, {
                color: '#317be8',
              })
              if (name === 'borrowed-selected' && framework === 'react')
                await qualifyReactConsumerThrow(tab, outcome)
              const difference = await tab.evaluate(() =>
                window.__canvas.difference(
                  'known-selected-before',
                  'known-selected-after'
                )
              )
              check(
                outcome,
                'known selected default-target loan carries causal physical pixels',
                difference.changedPixels > 0,
                difference
              )
              state = await snapshot(tab)
              check(
                outcome,
                'selected loan observes actual default targets',
                state.consumers
                  .filter((item) => item.mounted)
                  .every(
                    (item) =>
                      item.lastFrame.renderTarget === null &&
                      item.lastFrame.outputRenderTarget === null &&
                      item.lastFrame.width > 0 &&
                      item.lastFrame.height > 0
                  ),
                state.consumers.map((item) => item.lastFrame)
              )
              if (name === 'borrowed-restoration') {
                const requestedTarget = [0.35, 0.1, 0]
                await invoke(tab, 'hostAction', 'replaceCamera')
                await invoke(tab, 'hostAction', 'replaceEnvironment')
                await invoke(
                  tab,
                  'hostAction',
                  'moveControls',
                  ...requestedTarget
                )
                await settle(tab)
                await invoke(tab, 'replaceHostRender')
                await tab.evaluate(() => {
                  const c = window.__canvas,
                    q = window.__canvasQualification,
                    renderer = c.raw.current.renderer
                  const previousError = renderer.onError,
                    previousLost = renderer.onDeviceLost
                  const error = function (...args) {
                    return Reflect.apply(previousError, this, args)
                  }
                  const lost = function (...args) {
                    return Reflect.apply(previousLost, this, args)
                  }
                  renderer.onError = error
                  renderer.onDeviceLost = lost
                  q.newerHostCallbacks = { error, lost }
                  c.ownCleanup(() => {
                    if (renderer.onError === error)
                      renderer.onError = q.originalHostCallbacks.error
                    if (renderer.onDeviceLost === lost)
                      renderer.onDeviceLost = q.originalHostCallbacks.lost
                  })
                })
                const newer = (await invoke(tab, 'hostFacts')).at(-1)
                check(
                  outcome,
                  'host really installed newer camera/environment/controls/render authority',
                  newer.camera !== originalHost.camera &&
                    newer.environment !== originalHost.environment &&
                    newer.controlsObject === newer.camera &&
                    newer.renderFunction !== originalHost.renderFunction &&
                    newer.controlsTarget.every(
                      (value, index) =>
                        value === requestedTarget[index] ||
                        Math.abs(value - requestedTarget[index]) <=
                          2 *
                            Number.EPSILON *
                            Math.max(
                              Math.abs(value),
                              Math.abs(requestedTarget[index])
                            )
                    ),
                  { original: originalHost, newer }
                )
                await invoke(tab, 'releaseRender')
                await invoke(tab, 'removeAllConsumers')
                await waitFor(tab, () =>
                  window.__canvas
                    .snapshot()
                    .consumers.every((item) => !item.mounted)
                )
                await settle(tab)
                await hostSurvives(
                  tab,
                  outcome,
                  newer,
                  'newer-host-authority-after-SDK-release'
                )
                const preserved = await tab.evaluate(() => {
                  const q = window.__canvasQualification,
                    renderer = window.__canvas.raw.current.renderer
                  return (
                    renderer.onError === q.newerHostCallbacks.error &&
                    renderer.onDeviceLost === q.newerHostCallbacks.lost
                  )
                })
                check(
                  outcome,
                  'conditional callback restoration preserves newer host ownership',
                  preserved
                )
                await invoke(tab, 'restoreHostRender')
              } else await invoke(tab, 'releaseRender')
            }
            if (name !== 'borrowed-restoration') {
              await invoke(tab, 'set', { play: false, hostDrive: false })
              if (name === 'borrowed-zero-raster')
                await tab.evaluate(() =>
                  window.__canvasQualification.zeroRasterFault.observe(
                    'before-sdk-release'
                  )
                )
              await invoke(tab, 'removeAllConsumers')
              await waitFor(tab, () =>
                window.__canvas
                  .snapshot()
                  .consumers.every((item) => !item.mounted)
              )
              await settle(tab)
              if (name === 'borrowed-opaque-host') {
                const preserved = (await invoke(tab, 'hostFacts')).at(-1)
                const ownedTarget = (await snapshot(tab)).renderTargets.find(
                  (target) => target.id === preserved.opaqueRender.target
                )
                check(
                  outcome,
                  'SDK release preserves the opaque host wrapper and its live owned target',
                  preserved.renderFunction === originalHost.renderFunction &&
                    preserved.opaqueRender.active &&
                    !preserved.opaqueRender.restoreBlocked &&
                    ownedTarget &&
                    !ownedTarget.disposed &&
                    ownedTarget.outcome === 'live' &&
                    ownedTarget.disposeCalls === 0 &&
                    ownedTarget.disposeEvents === 0 &&
                    preserved.camera === originalHost.camera &&
                    preserved.environment === originalHost.environment &&
                    preserved.controls === originalHost.controls &&
                    preserved.controlsObject === originalHost.controlsObject,
                  { expected: originalHost, preserved, ownedTarget }
                )
                const restored = await invoke(tab, 'restoreOpaqueHostRender')
                const released = (await invoke(tab, 'hostFacts')).at(-1)
                check(
                  outcome,
                  'only the host conditionally restores its own opaque render loan',
                  restored === true &&
                    released.opaqueRender.restored &&
                    !released.opaqueRender.active &&
                    !released.opaqueRender.restoreBlocked &&
                    released.renderFunction ===
                      opaqueHostBaseline.renderFunction,
                  released
                )
                originalHost = opaqueHostBaseline
              }
              if (nativeReentry) {
                const beforeNewer = await snapshot(tab)
                const beforeNative = beforeNewer.renderers.find(
                  (renderer) => renderer.id === beforeNewer.current.renderer
                )
                const blocked = await tab.evaluate(() => {
                  const c = window.__canvas,
                    q = window.__canvasQualification
                  const restored = c.restoreNativeAfterRenderTail()
                  return { restoredProperty: restored, ...q.nativeTailFacts() }
                })
                check(
                  outcome,
                  'host tail retirement preserves the newer callback while deactivating its captured forwarder and disposing exact owned resources',
                  blocked.restoredProperty === false &&
                    blocked.newerPreserved &&
                    !blocked.active &&
                    blocked.retired &&
                    blocked.restoreBlocked &&
                    blocked.targetDisposed &&
                    blocked.nativeTargetIdentity &&
                    blocked.objectsDisposed,
                  blocked
                )
                await capture(
                  tab,
                  outcome,
                  'host-after-captured-native-tail-retirement',
                  true
                )
                const newerFrame = await settle(tab)
                const newerNative = newerFrame.renderers.find(
                  (renderer) => renderer.id === newerFrame.current.renderer
                )
                const inert = await tab.evaluate(() =>
                  window.__canvasQualification.nativeTailFacts()
                )
                const tail = newerFrame.hosts.at(-1).nativeAfterRenderTail
                const baseline = newerFrame.rootCallbacks
                  .find((entry) => entry.scene === newerFrame.current.scene)
                  ?.events.findLast((entry) => entry.phase === 'baseline')
                const retiredTargetWork =
                  newerNative.nativeWorkObservations.filter(
                    (work) =>
                      work.sequence > beforeNative.nativeWorkSequence &&
                      work.renderTarget === tail.target
                  )
                check(
                  outcome,
                  'newer host and captured inert callback forward exact native arguments and keep drawing without retired-target work',
                  inert.newerPreserved &&
                    inert.newerCalls > blocked.newerCalls &&
                    inert.forwardedCalls > blocked.forwardedCalls &&
                    inert.calls === blocked.calls &&
                    inert.reentries === blocked.reentries &&
                    inert.throws === 0 &&
                    !inert.active &&
                    inert.retired &&
                    inert.targetDisposed &&
                    inert.nativeTargetIdentity &&
                    inert.objectsDisposed &&
                    inert.lastCall.thisId === newerFrame.current.scene &&
                    inert.lastCall.argsLength === 4 &&
                    inert.lastCall.renderer === newerFrame.current.renderer &&
                    inert.lastCall.scene === newerFrame.current.scene &&
                    inert.lastCall.camera === newerFrame.current.camera &&
                    inert.lastCall.target === baseline?.target &&
                    baseline?.thisId === newerFrame.current.scene &&
                    baseline.argsLength === 4 &&
                    baseline.renderer === newerFrame.current.renderer &&
                    baseline.scene === newerFrame.current.scene &&
                    baseline.camera === newerFrame.current.camera &&
                    baseline.target !== tail.target &&
                    physical(newerFrame) > physical(beforeNewer) &&
                    newerFrame.metrics.hostCompleted >
                      beforeNewer.metrics.hostCompleted &&
                    newerFrame.metrics.completed === 0 &&
                    newerNative.renderThrows === beforeNative.renderThrows &&
                    newerNative.renderTargetReturns ===
                      beforeNative.renderTargetReturns &&
                    retiredTargetWork.length === 0,
                  {
                    before: beforeNewer.metrics,
                    after: newerFrame.metrics,
                    inert,
                    baseline,
                    retiredTargetWork,
                  }
                )
                const released = await tab.evaluate(() => {
                  const c = window.__canvas,
                    q = window.__canvasQualification
                  const newerReleased = q.nativeTailNewer.release()
                  const host = c.raw.hosts.findLast((host) => !host.closed)
                  const tail = host.nativeAfterRenderTails.at(-1)
                  const before = Object.getOwnPropertyDescriptor(
                    tail.rootScene,
                    'onAfterRender'
                  )
                  const directOwner = before?.value === tail.hook
                  const ownerRestored = c.restoreNativeAfterRenderTail()
                  const after = Object.getOwnPropertyDescriptor(
                    tail.rootScene,
                    'onAfterRender'
                  )
                  return {
                    ...q.nativeTailFacts(),
                    newerReleased,
                    directOwner,
                    ownerRestored,
                    callbackPreserved: after?.value === before?.value,
                    previousPreserved:
                      after?.value === q.nativeTailNewer.previous,
                  }
                })
                check(
                  outcome,
                  'outer-owner release reconciles only direct host-hook ownership and otherwise preserves the actual captured callback',
                  released.newerReleased &&
                    released.ownerRestored === released.directOwner &&
                    (released.directOwner
                      ? released.restored &&
                        !released.restoreBlocked &&
                        released.callbackOriginal
                      : !released.restored &&
                        released.restoreBlocked &&
                        released.callbackPreserved &&
                        released.previousPreserved) &&
                    !released.active &&
                    released.retired &&
                    released.targetDisposed &&
                    released.nativeTargetIdentity &&
                    released.objectsDisposed,
                  released
                )
                outcome.nativeHookOwnership = {
                  blocked,
                  inert,
                  released,
                  nativeInvocationSequence:
                    newerNative.renderInvocationSequence,
                  nativeWorkSequence: newerNative.nativeWorkSequence,
                  renderTargetReturns: newerNative.renderTargetReturns,
                }
              }
              await hostSurvives(
                tab,
                outcome,
                originalHost,
                'host-final-after-all-SDK-consumers'
              )
              const afterState = await snapshot(tab)
              if (nativeReentry) {
                const ownership = outcome.nativeHookOwnership
                const native = afterState.renderers.find(
                  (renderer) => renderer.id === afterState.current.renderer
                )
                const tail = afterState.hosts.at(-1).nativeAfterRenderTail
                const retiredTargetWork = native.nativeWorkObservations.filter(
                  (work) =>
                    work.sequence > ownership.nativeWorkSequence &&
                    work.renderTarget === tail.target
                )
                const retired = await tab.evaluate(() =>
                  window.__canvasQualification.nativeTailFacts()
                )
                check(
                  outcome,
                  'native host survives outer callback release without reviving disposed tail resources or publishing an SDK frame',
                  !retired.active &&
                    retired.retired &&
                    retired.targetDisposed &&
                    retired.nativeTargetIdentity &&
                    retired.objectsDisposed &&
                    retired.calls === ownership.inert.calls &&
                    retired.reentries === ownership.inert.reentries &&
                    (ownership.released.ownerRestored
                      ? retired.forwardedCalls ===
                        ownership.inert.forwardedCalls
                      : retired.forwardedCalls >
                        ownership.inert.forwardedCalls) &&
                    retired.throws === 0 &&
                    afterState.metrics.completed === 0 &&
                    native.renderTargetReturns ===
                      ownership.renderTargetReturns &&
                    retiredTargetWork.length === 0,
                  { retired, retiredTargetWork }
                )
                ownership.final = retired
              }
              if (nativeConversion || sameRootReentry)
                preservedCurrent(
                  outcome,
                  state,
                  afterState,
                  'SDK-only retirement'
                )
              check(
                outcome,
                'SDK releases never dispose foreign renderer',
                afterState.renderers.every((item) => item.disposeCalls === 0),
                afterState.renderers.map((item) => ({
                  id: item.id,
                  disposeCalls: item.disposeCalls,
                }))
              )
              if (name === 'borrowed-zero-raster') {
                const final = await tab.evaluate(async () => {
                  const c = window.__canvas,
                    q = window.__canvasQualification
                  const fault = q.zeroRasterFault
                  if (fault.device) {
                    await fault.device.queue.onSubmittedWorkDone()
                    await new Promise((resolve) => setTimeout(resolve, 0))
                  }
                  fault.observe('after-host-survival')
                  fault.detach()
                  const nativeErrors = [...fault.nativeErrors]
                  const nativeRecords = c.raw.errors
                    .slice(fault.errorStart)
                    .filter(
                      (entry) => entry.origin === 'native GPU uncapturederror'
                    )
                  const capturedNativeIdentities =
                    nativeRecords.every((entry) =>
                      fault.nativeErrors.has(entry.error)
                    ) &&
                    nativeErrors.every((error) =>
                      nativeRecords.some((entry) => entry.error === error)
                    )
                  const exactFailure = (sample, initial) =>
                    sample.state.error?.code === 'renderer' &&
                    sample.state.generation > initial.generation &&
                    fault.nativeErrors.has(
                      sample.state.error?.cause?.originalEvent?.error
                    )
                  let nativeTerminalObserved = false
                  const lifecycleValid = fault.consumers.every(
                    (initial, index) => {
                      let failureGeneration
                      return fault.observations.every((observation) => {
                        const sample = observation.samples[index]
                        if (
                          ![
                            initial.status,
                            'error',
                            'retiring',
                            'disposed',
                          ].includes(sample.state.status) ||
                          sample.frames !== initial.frames
                        )
                          return false
                        if (
                          observation.error &&
                          sample.mounted &&
                          (sample.state.status !== 'error' ||
                            !exactFailure(sample, initial))
                        )
                          return false
                        if (sample.state.status === 'error') {
                          nativeTerminalObserved = true
                          if (
                            !exactFailure(sample, initial) ||
                            (failureGeneration !== undefined &&
                              sample.state.generation !== failureGeneration)
                          )
                            return false
                          failureGeneration = sample.state.generation
                        } else if (
                          failureGeneration !== undefined &&
                          !['retiring', 'disposed'].includes(
                            sample.state.status
                          )
                        )
                          return false
                        return true
                      })
                    }
                  )
                  const completed = c.snapshot().metrics.completed
                  return {
                    capturedNativeIdentities,
                    lifecycleValid,
                    nativeTerminalObserved,
                    completed,
                    neverPublished:
                      completed === fault.completed &&
                      fault.consumers.every(
                        ({ consumer, frames }) => consumer.frames === frames
                      ),
                    nativeDeviceIdentity: fault.observations
                      .filter((item) => item.error)
                      .every((item) => item.nativeDevice),
                    nativeErrors: nativeErrors.map((error) => ({
                      name: error.constructor.name,
                      message: error.message,
                    })),
                    observations: fault.observations.map((observation) => ({
                      phase: observation.phase,
                      nativeErrorIndex: observation.error
                        ? nativeErrors.indexOf(observation.error)
                        : null,
                      consumers: observation.samples.map((sample) => ({
                        name: sample.consumer.name,
                        mounted: sample.mounted,
                        frames: sample.frames,
                        status: sample.state.status,
                        generation: sample.state.generation,
                        code: sample.state.error?.code,
                        nativeCauseIndex: nativeErrors.indexOf(
                          sample.state.error?.cause?.originalEvent?.error
                        ),
                      })),
                    })),
                    expectedErrorIndices: q.zeroRasterExpectedErrorIndices(),
                  }
                })
                outcome.zeroRasterEvidence = final
                if (final.nativeTerminalObserved)
                  outcome.zeroRasterNativeFailure = final
                check(
                  outcome,
                  'final zero-fault interval records exact actual native validation identities and terminal causes',
                  final.capturedNativeIdentities &&
                    final.nativeDeviceIdentity &&
                    final.lifecycleValid,
                  final
                )
                check(
                  outcome,
                  'zero-raster fault never publishes or revives the old bridge through host survival and release',
                  final.neverPublished,
                  {
                    completed: final.completed,
                    observations: final.observations,
                  }
                )
              }
            }
          }
        }
      }
      if (tab && !tab.isClosed()) {
        const evidence = await tab.evaluate(() =>
          window.__canvas
            ? {
                state: window.__canvasQualification.compact(
                  window.__canvas.snapshot()
                ),
                native: window.__canvasQualification.facts(),
              }
            : null
        )
        if (evidence) outcome.observed = evidence
        if (
          evidence &&
          ![
            'init-failure',
            'init-cancel',
            'loss',
            'fault-setup',
            'fault-render',
            'react-owned-disconnect',
            'borrowed-native-error',
          ].includes(name) &&
          !(name === 'borrowed-classic' && framework !== 'svelte')
        ) {
          const expectedZeroNativeErrors =
            name === 'borrowed-zero-raster'
              ? await tab.evaluate(() =>
                  window.__canvasQualification.zeroRasterExpectedErrorIndices()
                )
              : []
          const expectedSelectedThrowErrors =
            name === 'borrowed-replacement-throw'
              ? await tab.evaluate(() =>
                  window.__canvasQualification.expectedSelectedThrowErrorIndices()
                )
              : []
          const expectedConsumerThrowErrors =
            name === 'borrowed-selected' && framework === 'react'
              ? await tab.evaluate(() =>
                  window.__canvasQualification.expectedConsumerThrowErrorIndices()
                )
              : []
          const expectedRejectedLeaseErrors =
            name === 'borrowed-opaque-host' &&
            !outcome.leaseAcquisition.accepted
              ? await tab.evaluate(() =>
                  window.__canvasQualification.expectedRejectedLeaseErrorIndices()
                )
              : []
          const unexpected = evidence.state.errors.filter(
            (item, index) =>
              item.origin !== 'console.warn' &&
              !expectedZeroNativeErrors.includes(index) &&
              !expectedSelectedThrowErrors.includes(index) &&
              !expectedConsumerThrowErrors.includes(index) &&
              !expectedRejectedLeaseErrors.includes(index)
          )
          check(
            outcome,
            'healthy native case has no unexpected error',
            unexpected.length === 0,
            unexpected
          )
        }
      }
      if (outcome.status === 'running') outcome.status = 'passed'
    } catch (error) {
      primaryError = error
      if (error?.fixtureThrown) outcome.fixtureThrown = error.fixtureThrown
      outcome.status = 'failed'
      outcome.error = String(error?.stack ?? error)
      if (tab && !tab.isClosed()) {
        try {
          outcome.partial = await tab.evaluate(() =>
            window.__canvas
              ? {
                  state: window.__canvasQualification?.compact(
                    window.__canvas.snapshot()
                  ),
                  native: window.__canvasQualification?.facts(),
                }
              : null
          )
        } catch (snapshotError) {
          outcome.snapshotError = String(snapshotError)
        }
      }
    } finally {
      if (tab) {
        try {
          await teardown(tab, outcome)
        } catch (error) {
          outcome.status = 'failed'
          outcome.cleanupError = String(error.stack ?? error)
          primaryError ??= error
        } finally {
          try {
            await tab.close()
          } catch (error) {
            outcome.status = 'failed'
            outcome.closeError = String(error)
            primaryError ??= error
          }
        }
      }
      if (primaryError) outcome.status = 'failed'
    }
  }
  result.callerPreserved = !page.isClosed() && page.url() === callerURL
  result.counts = Object.fromEntries(
    ['passed', 'failed', 'capability-unavailable'].map((status) => [
      status,
      result.outcomes.filter((item) => item.status === status).length,
    ])
  )
  result.status =
    result.counts.failed || !result.callerPreserved
      ? 'failed'
      : result.counts['capability-unavailable']
        ? 'partial'
        : 'passed'
  if (result.status === 'failed')
    throw failure(
      'Canvas qualification found an actual failure; every owned page was retired/closed in finally'
    )
  return result
}

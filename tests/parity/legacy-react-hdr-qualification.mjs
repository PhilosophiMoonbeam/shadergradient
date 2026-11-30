/**
 * Parent-run, packed public React/r150 or r169 fixture qualification; no import-time work.
 * Extract qualifyLegacyReactHDR.toString() for playwright-cli run-code.
 *
 * options: initialURL (otherwise page.url()), caseURLs keyed by the case names
 * below, envBasePath (otherwise the fixture's configured real asset base),
 * missingBasePath (default /__missing_actual_hdr__/; MUST really return 404),
 * timeoutMs (per boundary, default 20000), installForeignDuringRace (default
 * true), cases (default all four names below). Every new case retires the live
 * fixture before navigation. Served city.hdr/dawn.hdr/lobby.hdr must be genuine.
 * expectedThreeRevision defaults to '169'; supported exact values are '150' and '169'.
 * All requested independent cases are attempted. Failures throw with bounded
 * structured error.evidence; pixel samples/shader logs are review evidence,
 * never a nonblank/compilation-only optical-success claim.
 * No route manufactures a successful payload, callback, renderer, or GPU.
 */
export async function qualifyLegacyReactHDR(page, options = {}) {
  const names = ['selected-assets', 'stale-race', 'pending-unmount', 'http-404']
  const cases = options.cases ?? names
  const timeoutMs = options.timeoutMs ?? 20000
  const expectedThreeRevision = options.expectedThreeRevision ?? '169'
  const key = '__legacyReactHDRQualification'
  const report = {
    ok: false,
    scope: `Packed public legacy React Root, installed Fiber, native Three r${expectedThreeRevision} HDR ownership/rendering`,
    excludes: [
      'Editor bundle gate',
      'Framer bundle gate',
      'SDK lifecycle-ready callback',
    ],
    cases: [],
    assertions: [],
    failures: [],
    browser: {
      console: [],
      pageErrors: [],
      requests: [],
      responses: [],
      failures: [],
      dropped: 0,
    },
    cleanup: [],
    ownership: {
      sdk: 'A decoded DataTexture actually published to the observed native scene is the SDK environment, not its renderer-generated PMREM.',
      placeholder:
        'Request attribution uses the sole empty DataTexture constructed synchronously before the forwarded HDR fetch. Ambiguous candidates fail; no global Source registry or loader callback replacement is used.',
      borrowed:
        'Fixture replaceEnvironment() creates a borrowed generated equirectangular DataTexture, identified by the captured native object/UUID, never by dimensions. It is not a decoded HDR or PMREM; only native host cleanup owns its disposal.',
      pmrem:
        'Public renderer.getRenderTarget().texture with CubeUV mapping 306 is recorded as a PMREM/render-target observation; no claim about renderer-private cache identities or exact PMREM generation counts.',
      disposal:
        'DataTexture dispose CALLS are observed by a scoped forwarding prototype method. Render-target textures have dispose EVENTS only; unclassified DataTextures are never silently counted as SDK HDR.',
      retirement:
        'Installed legacy Fiber owns Canvas retirement: one forwarded framework forceContextLoss, actual native context loss, detached host, and no subsequent native draws, completed copies, or SDK texture publication. Renderer.dispose counts are diagnostic only here; modern Owner gates are unchanged.',
    },
  }
  const routes = new Set()
  const timers = new Set()
  let activeCase = 'setup'
  let activeResult
  let installed = false
  let failure
  let firstNavigation = true
  let caseCleaned = true
  const boundedText = (value, max = 6000) => String(value).slice(0, max)
  function append(list, value, max = 64) {
    if (list.length < max) list.push(value)
    else report.browser.dropped++
  }
  const listeners = {
    console(message) {
      if (['error', 'warning'].includes(message.type()))
        append(report.browser.console, {
          case: activeCase,
          type: message.type(),
          text: boundedText(message.text()),
          location: message.location(),
        })
    },
    pageerror(error) {
      append(report.browser.pageErrors, {
        case: activeCase,
        name: error.name,
        message: boundedText(error.message),
        stack: boundedText(error.stack),
      })
    },
    request(request) {
      if (/\.hdr(?:[?#]|$)/i.test(request.url()))
        append(report.browser.requests, {
          case: activeCase,
          url: request.url(),
          method: request.method(),
        })
    },
    response(response) {
      if (/\.hdr(?:[?#]|$)/i.test(response.url()))
        append(report.browser.responses, {
          case: activeCase,
          url: response.url(),
          status: response.status(),
        })
    },
    requestfailed(request) {
      if (/\.hdr(?:[?#]|$)/i.test(request.url()))
        append(report.browser.failures, {
          case: activeCase,
          url: request.url(),
          failure: request.failure(),
        })
    },
  }
  function expect(name, pass, evidence) {
    report.assertions.push({
      case: activeCase,
      name,
      pass: Boolean(pass),
      ...(evidence === undefined ? {} : { evidence }),
    })
    if (!pass) throw new Error(`Legacy React HDR qualification: ${name}`)
  }
  async function bounded(promise, label) {
    let timer
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Boundary timed out: ${label}`)),
            timeoutMs
          )
          timers.add(timer)
        }),
      ])
    } finally {
      clearTimeout(timer)
      timers.delete(timer)
    }
  }
  async function wait(predicate, arg, label) {
    try {
      const handle = await page.waitForFunction(
        predicate,
        { key, ...arg },
        { timeout: timeoutMs, polling: 'raf' }
      )
      await handle.dispose()
    } catch (error) {
      throw new Error(`${label}: ${error.message}`)
    }
  }
  async function evidence(label) {
    const value = await page.evaluate(
      ({ key, label }) => window[key]?.summary(label),
      { key, label }
    )
    if (value && activeResult) {
      const {
        fetches,
        textures,
        publications,
        renderCounts,
        errors,
        fixtureLoads,
        reportedErrors,
        observed,
        renders,
        ...checkpoint
      } = value
      activeResult.resources = {
        fetches,
        textures,
        publications,
        renderCounts,
        errors,
        fixtureLoads,
        reportedErrors,
      }
      activeResult.shaders ??= {}
      for (const program of observed.programs ?? []) {
        const entry = (activeResult.shaders[program.id] ??= {
          observations: [],
        })
        const latest = entry.observations.at(-1)
        if (
          !latest ||
          latest.linked !== program.linked ||
          JSON.stringify(latest.diagnostics) !==
            JSON.stringify(program.diagnostics)
        ) {
          if (entry.observations.length < 8)
            entry.observations.push({ checkpoint: label, ...program })
          else report.browser.dropped++
        }
      }
      activeResult.checkpoints.push({
        ...checkpoint,
        observed: {
          ...observed,
          programs: observed.programs?.map((row) => row.id),
        },
        renders: renders.slice(-2),
      })
    }
    return value
  }
  async function quietRetirement(label) {
    const state = await bounded(
      page.evaluate(async (key) => {
        const api = window.__legacy
        const probe = window[key]
        const read = () => ({
          counters: api.snapshot().counters,
          draws: probe?.nativeDraws() ?? null,
          publications: probe?.publications.length ?? null,
        })
        const before = read()
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
        return {
          observedNativeDraws: Boolean(probe?.nativeDraws),
          before,
          after: read(),
        }
      }, key),
      label + ' quiet post-retirement observation'
    )
    expect(
      label +
        (state.observedNativeDraws
          ? ' no native draw, completed copy, or publication after retirement'
          : ' no further completed copy after already-retired Canvas'),
      state.before.draws === state.after.draws &&
        state.before.counters.nativeCalls ===
          state.after.counters.nativeCalls &&
        state.before.counters.copies === state.after.counters.copies &&
        state.before.counters.selectedCompletions ===
          state.after.counters.selectedCompletions &&
        state.before.publications === state.after.publications,
      state
    )
    return state
  }
  async function retire(label) {
    const hasFixture = await page.evaluate(() =>
      Boolean(window.__legacy?.teardown)
    )
    if (!hasFixture) return
    await bounded(
      page.evaluate(async (key) => {
        window[key]?.beforeTeardown?.()
        await window.__legacy.teardown()
      }, key),
      label + ' teardown'
    )
    await wait(
      () => {
        const api = window.__legacy
        const snapshot = api.snapshot()
        return (
          snapshot.stopped &&
          snapshot.contexts.some(
            (context) => context.renderer === snapshot.observed?.renderer
          ) &&
          snapshot.contexts.every(
            (context) => context.detached && context.forceContextLossCalls === 1
          ) &&
          api.nativeContext.renderer.getContext().isContextLost()
        )
      },
      {},
      label + ' actual Fiber-owned context retirement'
    )
    const state = await page.evaluate(() => {
      const snapshot = window.__legacy.snapshot()
      return {
        stopped: snapshot.stopped,
        contexts: snapshot.contexts,
        contextLost: window.__legacy.nativeContext.renderer
          .getContext()
          .isContextLost(),
        errors: snapshot.errors.slice(-8),
      }
    })
    report.cleanup.push({ case: activeCase, label, ...state })
    expect(
      label + ' Fiber retires its Canvas through one actual owned context loss',
      state.contextLost &&
        state.contexts.every(
          (context) => context.detached && context.forceContextLossCalls === 1
        ),
      state
    )
    await quietRetirement(label)
  }
  async function removeObserver() {
    if (!installed) return
    const restored = await page.evaluate(
      (key) =>
        window[key]?.cleanup() ?? { restored: true, noObserverInstalled: true },
      key
    )
    installed = false
    report.cleanup.push({ case: activeCase, observer: restored })
    expect(
      'Scoped prototype/fetch/scene/render observation restored',
      restored?.restored === true,
      restored
    )
  }
  async function begin(name) {
    activeCase = name
    activeResult = { name, ok: false, checkpoints: [], gates: [] }
    report.cases.push(activeResult)
    caseCleaned = false
    if (firstNavigation) {
      firstNavigation = false
      await retire('before fresh case')
      await removeObserver()
    }
    const url = new URL(
      options.caseURLs?.[name] ?? options.initialURL ?? page.url(),
      page.url()
    )
    url.searchParams.set('host', 'owned')
    url.searchParams.set('preset', 'halo')
    await page.goto(url.href, {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    })
    await wait(
      () => {
        const api = window.__legacy
        if (!api?.nativeContext) return false
        const state = api.snapshot()
        const completion = state.selectedCompletionEvents?.at(-1)
        return (
          state.observed?.meshVisible &&
          state.counters.copies > 0 &&
          completion?.lastScreenRender?.success === true &&
          completion.hostSceneCalls > 0 &&
          completion.nativeDraws > 0 &&
          !api.nativeContext.renderer.getContext().isContextLost()
        )
      },
      {},
      'Initial genuine packed React render'
    )
    const cell = await page.evaluate(() => window.__legacy.snapshot().cell)
    expect(
      'Actual public React fixture uses the expected supported native revision',
      cell.kind === 'react' &&
        cell.observedThreeRevision === expectedThreeRevision,
      cell
    )
    activeResult.cell = cell
    installed = true
    await page.evaluate(
      ({ key, envBasePath }) => {
        const api = window.__legacy
        if (window[key])
          throw new Error('Exclusive HDR observer already present')
        api.set({
          lightType: '3d',
          animate: 'off',
          grain: 'off',
          uTime: 4.5,
          reflection: 1,
          brightness: 1,
        })
        if (envBasePath) api.setEnvBasePath(envBasePath)
        const { scene, renderer, camera } = api.nativeContext
        // Obtain the constructor from an actual loaded native public object.
        api.replaceEnvironment()
        const fixtureHost = scene.environment
        if (!fixtureHost?.isDataTexture)
          throw new Error('Fixture did not create a native DataTexture')
        api.restoreEnvironment()
        const DataTexture = fixtureHost.constructor
        const proto = DataTexture.prototype
        const rows = new Map()
        const textures = new Map()
        const fetches = []
        const publications = []
        const renders = []
        const renderCounts = new Map()
        const listeners = []
        const originals = new Map()
        const nativeObservers = []
        const reportedErrors = []
        const errorIdentities = new WeakMap()
        let nextErrorIdentity = 0
        let nativeDrawCalls = 0
        const empty = []
        let sequence = 0
        let dropped = 0
        let phase = 'setup'
        let closed = false
        const push = (array, value, max = 160) => {
          if (array.length < max) array.push(value)
          else dropped++
        }
        function decode(texture) {
          const image = texture?.image
          const data = image?.data
          let hash = 2166136261
          let nonzero = 0
          if (ArrayBuffer.isView(data)) {
            const bytes = new Uint8Array(
              data.buffer,
              data.byteOffset,
              data.byteLength
            )
            for (let index = 0; index < bytes.length; index++) {
              hash = Math.imul(hash ^ bytes[index], 16777619) >>> 0
              if (bytes[index]) nonzero++
            }
          }
          return {
            width: image?.width ?? 0,
            height: image?.height ?? 0,
            elements: data?.length ?? 0,
            bytes: data?.byteLength ?? 0,
            arrayType: data?.constructor?.name ?? null,
            nonzeroBytes: nonzero,
            byteHash: hash,
            valid:
              ArrayBuffer.isView(data) &&
              image.width > 1 &&
              image.height > 1 &&
              data.length === image.width * image.height * 4 &&
              nonzero > 0,
          }
        }
        function watch(texture, role = 'unattributed DataTexture') {
          if (!texture?.isTexture) return null
          let row = rows.get(texture)
          if (row) return row
          if (rows.size >= 160)
            throw new Error('HDR texture observation bound exceeded')
          row = {
            uuid: texture.uuid,
            role,
            created: ++sequence,
            phase,
            isDataTexture: texture instanceof DataTexture,
            renderTarget: texture.isRenderTargetTexture === true,
            mapping: texture.mapping,
            initial: decode(texture),
            disposeCalls: 0,
            disposeEvents: 0,
            updates: 0,
            decoded: null,
            request: null,
            firstDispose: null,
          }
          rows.set(texture, row)
          textures.set(texture.uuid, texture)
          const listener = () => {
            row.disposeEvents++
            row.lastDisposeEvent = ++sequence
          }
          texture.addEventListener('dispose', listener)
          listeners.push(() => texture.removeEventListener('dispose', listener))
          return row
        }
        function descriptor(name) {
          let cursor = proto
          while (cursor) {
            const value = Object.getOwnPropertyDescriptor(cursor, name)
            if (value) return value
            cursor = Object.getPrototypeOf(cursor)
          }
          throw new Error('Missing native Texture descriptor ' + name)
        }
        function install(name, value) {
          originals.set(name, Object.getOwnPropertyDescriptor(proto, name))
          Object.defineProperty(proto, name, { configurable: true, ...value })
        }
        const image = descriptor('image')
        const update = descriptor('needsUpdate')
        const dispose = proto.dispose
        if (
          !image.get ||
          !image.set ||
          !update.set ||
          typeof dispose !== 'function' ||
          !Object.isExtensible(proto)
        )
          throw new Error(
            'Native DataTexture public descriptors cannot be observed'
          )
        const originalFetch = window.fetch
        const originalRender = renderer.render
        const reportDescriptor = Object.getOwnPropertyDescriptor(api, 'report')
        const originalReport = api.report
        let wrappedReport
        const environmentDescriptor = Object.getOwnPropertyDescriptor(
          scene,
          'environment'
        )
        if (
          !environmentDescriptor ||
          !('value' in environmentDescriptor) ||
          !environmentDescriptor.configurable
        )
          throw new Error(
            'Native Scene.environment is not an observable configurable data property'
          )
        let environment = scene.environment
        let wrappedFetch
        let wrappedRender
        let sceneWrapped = false
        let fetchReturnedForTeardown = false
        function beforeTeardown() {
          // Let the fixture's own teardown see and restore its fetch wrapper.
          // Already-started forwarded fetch promises remain observed through decode.
          if (wrappedFetch && window.fetch === wrappedFetch) {
            window.fetch = originalFetch
            fetchReturnedForTeardown = true
          }
        }
        function cleanup() {
          if (closed) return { restored: true, alreadyClosed: true }
          closed = true
          const result = {
            restored: true,
            descriptors: [],
            fetch: false,
            render: false,
            scene: false,
            native: false,
            report: false,
          }
          for (const [name, original] of originals) {
            if (original) Object.defineProperty(proto, name, original)
            else delete proto[name]
            result.descriptors.push(name)
          }
          if (wrappedFetch && window.fetch === wrappedFetch) {
            window.fetch = originalFetch
            result.fetch = true
          } else {
            result.fetch =
              !wrappedFetch ||
              window.fetch === originalFetch ||
              (fetchReturnedForTeardown &&
                api.snapshot().stopped &&
                window.fetch !== wrappedFetch)
          }
          if (wrappedRender && renderer.render === wrappedRender)
            renderer.render = originalRender
          result.render = renderer.render === originalRender
          result.native = nativeObservers
            .map((entry) => {
              if (entry.gl[entry.method] !== entry.wrapped) return false
              // Fixture detach cannot unwrap through this observer. Finish its
              // restoration to the actual native prototype function after detach;
              // otherwise restore the still-live fixture counter unchanged.
              const state = api.snapshot()
              const detached = state.contexts.find(
                (context) => context.renderer === state.observed?.renderer
              )?.detached
              const restored = detached ? entry.native : entry.original
              Object.defineProperty(entry.gl, entry.method, {
                ...entry.descriptor,
                value: restored,
              })
              return entry.gl[entry.method] === restored
            })
            .every(Boolean)
          if (wrappedReport && api.report === wrappedReport)
            Object.defineProperty(api, 'report', reportDescriptor)
          result.report = api.report === originalReport
          if (sceneWrapped)
            Object.defineProperty(scene, 'environment', {
              ...environmentDescriptor,
              value: environment,
            })
          result.scene = true
          listeners.forEach((off) => off())
          result.restored =
            result.fetch &&
            result.render &&
            result.scene &&
            result.native &&
            result.report
          delete window[key]
          return result
        }
        window[key] = { cleanup, beforeTeardown }
        try {
          const gl = renderer.getContext()
          for (const method of [
            'drawArrays',
            'drawElements',
            'drawArraysInstanced',
            'drawElementsInstanced',
          ]) {
            const descriptor = Object.getOwnPropertyDescriptor(gl, method)
            const original = gl[method]
            let owner = Object.getPrototypeOf(gl)
            while (owner && !Object.hasOwn(owner, method))
              owner = Object.getPrototypeOf(owner)
            const native =
              owner && Object.getOwnPropertyDescriptor(owner, method)?.value
            if (
              !descriptor ||
              !('value' in descriptor) ||
              typeof original !== 'function' ||
              typeof native !== 'function'
            )
              throw new Error('Cannot scope native draw observer: ' + method)
            const wrapped = function (...args) {
              nativeDrawCalls++
              return original.apply(this, args)
            }
            nativeObservers.push({
              gl,
              method,
              descriptor,
              original,
              native,
              wrapped,
            })
            Object.defineProperty(gl, method, { ...descriptor, value: wrapped })
          }
          if (!reportDescriptor || typeof originalReport !== 'function')
            throw new Error('Actual fixture boundary reporting is unavailable')
          wrappedReport = function (error, ...args) {
            const object =
              error !== null &&
              (typeof error === 'object' || typeof error === 'function')
            if (object && !errorIdentities.has(error))
              errorIdentities.set(error, ++nextErrorIdentity)
            push(
              reportedErrors,
              {
                identity: object ? errorIdentities.get(error) : null,
                isError: error instanceof Error,
                name: String(error?.name ?? typeof error).slice(0, 100),
                message: String(error?.message ?? error).slice(0, 6000),
                response: error?.response
                  ? { status: error.response.status, url: error.response.url }
                  : null,
              },
              24
            )
            return originalReport.call(this, error, ...args)
          }
          Object.defineProperty(api, 'report', {
            ...reportDescriptor,
            value: wrappedReport,
          })
          install('image', {
            get() {
              return image.get.call(this)
            },
            set(value) {
              image.set.call(this, value)
              if (this.isDataTexture) {
                const row = watch(this)
                if (
                  value?.data == null &&
                  value?.width === 1 &&
                  value?.height === 1 &&
                  !row.request &&
                  !empty.includes(this)
                )
                  empty.push(this)
              }
            },
          })
          install('needsUpdate', {
            get: update.get
              ? function () {
                  return update.get.call(this)
                }
              : undefined,
            set(value) {
              update.set.call(this, value)
              if (this.isDataTexture && value === true) {
                const row = watch(this)
                row.updates++
                const decoded = decode(this)
                if (decoded.valid && row.request != null) {
                  row.decoded = decoded
                  row.decodedAt = ++sequence
                }
              }
            },
          })
          install('dispose', {
            writable: true,
            value: function (...args) {
              const row = watch(this)
              row.disposeCalls++
              if (!row.firstDispose)
                row.firstDispose = {
                  sequence: ++sequence,
                  phase,
                  decoded: decode(this),
                  stopped: api.snapshot().stopped,
                }
              return dispose.apply(this, args)
            },
          })
          watch(
            fixtureHost,
            'fixture borrowed replacement (captured native object)'
          )
          wrappedFetch = function (input, init) {
            const url =
              typeof input === 'string' ? input : input.url ?? String(input)
            if (!/\.hdr(?:[?#]|$)/i.test(url))
              return originalFetch.call(this, input, init)
            const candidates = empty.filter(
              (texture) =>
                !rows.get(texture).request && rows.get(texture).phase === phase
            )
            const row = {
              id: fetches.length + 1,
              url: new URL(url, location.href).href,
              phase,
              candidates: candidates.map((texture) => texture.uuid),
              status: null,
              completed: false,
              failure: null,
            }
            push(fetches, row)
            // Attribution is explicit and bounded, not a claim to intercept a constructor.
            if (candidates.length === 1) {
              const textureRow = rows.get(candidates[0])
              textureRow.request = row.id
              textureRow.role =
                'SDK HDR placeholder / eventual decoded same object'
              row.placeholder = textureRow.uuid
            }
            let forwarded
            try {
              forwarded = originalFetch.call(this, input, init)
            } catch (error) {
              row.failure = String(error)
              throw error
            }
            return Promise.resolve(forwarded).then(
              (response) => {
                row.status = response.status
                row.responseURL = response.url
                row.completed = true
                row.completedAt = ++sequence
                return response
              },
              (error) => {
                row.failure = String(error)
                throw error
              }
            )
          }
          window.fetch = wrappedFetch
          Object.defineProperty(scene, 'environment', {
            configurable: true,
            enumerable: environmentDescriptor.enumerable,
            get() {
              return environment
            },
            set(texture) {
              const previous = environment
              environment = texture
              const row = texture
                ? watch(
                    texture,
                    texture.isRenderTargetTexture
                      ? 'renderer render-target texture'
                      : 'unattributed native environment'
                  )
                : null
              if (row?.decoded && row.request != null)
                row.role = 'SDK decoded HDR published to scene'
              push(publications, {
                sequence: ++sequence,
                phase,
                previous: previous?.uuid ?? null,
                uuid: texture?.uuid ?? null,
                decoded: Boolean(row?.decoded),
                stopped: api.snapshot().stopped,
              })
            },
          })
          sceneWrapped = true
          wrappedRender = function (renderScene, renderCamera) {
            const target = renderer.getRenderTarget()
            if (target?.texture)
              watch(
                target.texture,
                target.texture.mapping === 306
                  ? 'renderer PMREM CubeUV render-target texture'
                  : 'renderer render-target texture (not assumed PMREM)'
              )
            const environmentTexture = scene.environment
            const uuid = environmentTexture?.uuid ?? null
            const beforeDraws = nativeDrawCalls
            const result = originalRender.call(this, renderScene, renderCamera)
            if (renderScene === scene && target === null) {
              renderCounts.set(uuid, (renderCounts.get(uuid) ?? 0) + 1)
              renders.push({
                sequence: ++sequence,
                phase,
                environment: uuid,
                frame: renderer.info.render.frame,
                calls: renderer.info.render.calls,
                camera: renderCamera.uuid,
                nativeDraws: nativeDrawCalls - beforeDraws,
                environmentSameObject: scene.environment === environmentTexture,
                borrowedHost: environmentTexture === fixtureHost,
                stopped: api.snapshot().stopped,
              })
              if (renders.length > 24) renders.shift()
            }
            return result
          }
          renderer.render = wrappedRender
          function pixels() {
            const pixel = api.pixels('mirror')
            const data = pixel.rgba
            let hash = 2166136261
            let centerHash = 2166136261
            let nonzeroAlpha = 0
            let min = 255
            let max = 0
            for (let index = 0; index < data.length; index += 4) {
              const x = (index / 4) % pixel.width
              const y = Math.floor(index / 4 / pixel.width)
              const center =
                x >= pixel.width / 4 &&
                x < (pixel.width * 3) / 4 &&
                y >= pixel.height / 4 &&
                y < (pixel.height * 3) / 4
              if (data[index + 3]) nonzeroAlpha++
              for (let channel = 0; channel < 4; channel++) {
                hash = Math.imul(hash ^ data[index + channel], 16777619) >>> 0
                if (center)
                  centerHash =
                    Math.imul(centerHash ^ data[index + channel], 16777619) >>>
                    0
                if (channel < 3) {
                  min = Math.min(min, data[index + channel])
                  max = Math.max(max, data[index + channel])
                }
              }
            }
            return {
              width: pixel.width,
              height: pixel.height,
              hash,
              centerHash,
              nonzeroAlpha,
              min,
              max,
              sampleGrid: { columns: 16, rows: 12 },
              samples: Array.from({ length: 12 * 16 }, (_, index) => {
                const x = Math.min(
                  pixel.width - 1,
                  Math.floor((((index % 16) + 0.5) * pixel.width) / 16)
                )
                const y = Math.min(
                  pixel.height - 1,
                  Math.floor(
                    ((Math.floor(index / 16) + 0.5) * pixel.height) / 12
                  )
                )
                return Array.from(
                  data.slice(
                    (y * pixel.width + x) * 4,
                    (y * pixel.width + x) * 4 + 4
                  )
                )
              }),
            }
          }
          function summary(label) {
            const state = api.snapshot()
            return {
              label,
              phase,
              stopped: state.stopped,
              dropped,
              requested: {
                envPreset: state.requested.settings.envPreset,
                lightType: state.requested.settings.lightType,
                brightness: state.requested.settings.brightness,
                present: state.requested.present,
                envBasePath: state.requested.envBasePath,
              },
              observed: {
                scene: scene.uuid,
                camera: camera.uuid,
                renderer: state.observed?.renderer,
                mesh: state.observed?.mesh,
                material: state.observed?.material?.id,
                uTime: state.observed?.material?.uniforms?.uTime?.value,
                environment: scene.environment?.uuid ?? null,
                meshVisible: state.observed?.meshVisible,
                programs: state.observed?.shaderPrograms
                  ?.slice(0, 32)
                  .map((program) => ({
                    ...program,
                    diagnostics: program.diagnostics
                      ? Object.fromEntries(
                          Object.entries(program.diagnostics).map(
                            ([name, value]) => [
                              name,
                              typeof value === 'string'
                                ? value.slice(0, 6000)
                                : value,
                            ]
                          )
                        )
                      : null,
                  })),
                contextLost: renderer.getContext().isContextLost(),
                environmentSameObject:
                  scene.environment == null ||
                  textures.get(scene.environment.uuid) === scene.environment,
                borrowedHost: scene.environment === fixtureHost,
                fixtureHost: fixtureHost.uuid,
                boundaryVisible: Boolean(
                  document.querySelector('[role="alert"]')
                ),
              },
              counters: state.counters,
              contexts: state.contexts,
              nativeDraws: nativeDrawCalls,
              completion: state.selectedCompletionEvents?.at(-1) ?? null,
              reportedErrors: reportedErrors.slice(),
              fetches: fetches.map((row) => ({ ...row })),
              textures: [...rows.values()].map((row) => ({ ...row })),
              publications: publications.slice(),
              renders: renders.slice(-12),
              renderCounts: Object.fromEntries(renderCounts),
              errors: state.errors.slice(-12).map((row) => ({
                ...row,
                message: String(row.message).slice(0, 6000),
              })),
              fixtureLoads: state.loads.slice(-12),
              pixels: pixels(),
            }
          }
          window[key] = {
            scene,
            renderer,
            camera,
            nativeDraws: () => nativeDrawCalls,
            fixtureHost,
            fetches,
            reportedErrors,
            rows,
            textures,
            publications,
            renders,
            renderCounts,
            phase(value) {
              phase = value
            },
            summary,
            beforeTeardown,
            cleanup,
          }
        } catch (error) {
          cleanup()
          throw error
        }
      },
      { key, envBasePath: options.envBasePath }
    )
    const checkpoint = await frame('3d baseline', null)
    expect(
      'Fresh baseline makes no HDR requests',
      checkpoint.fetches.length === 0,
      checkpoint.fetches
    )
    expect(
      'Fresh baseline has no SDK/window errors',
      checkpoint.errors.length === 0,
      checkpoint.errors
    )
    return checkpoint
  }
  async function phase(value) {
    await page.evaluate(({ key, value }) => window[key].phase(value), {
      key,
      value,
    })
  }
  async function frame(label, expectedEnvironment, mutate) {
    const before = await page.evaluate(
      (key) => ({
        ...window.__legacy.snapshot().counters,
        renderSequence: window[key].renders.at(-1)?.sequence ?? 0,
        nativeDraws: window[key].nativeDraws(),
      }),
      key
    )
    if (mutate) await mutate()
    await page.evaluate(() => window.__legacy.invalidate())
    await wait(
      ({ key, before, expectedEnvironment }) => {
        const probe = window[key]
        const state = window.__legacy.snapshot()
        const render = probe.renders.at(-1)
        const completion = state.selectedCompletionEvents?.at(-1)
        return (
          state.counters.copies > before.copies &&
          state.counters.nativeCalls > before.nativeCalls &&
          state.counters.hostSceneCalls > before.hostSceneCalls &&
          state.counters.selectedCompletions > before.selectedCompletions &&
          probe.nativeDraws() > before.nativeDraws &&
          render?.sequence > before.renderSequence &&
          render.nativeDraws > 0 &&
          render.environmentSameObject &&
          render.camera === probe.camera.uuid &&
          render.environment === (probe.scene.environment?.uuid ?? null) &&
          completion?.lastScreenRender?.success === true &&
          completion.lastScreenRender.hostScene &&
          completion.lastScreenRender.renderer === state.observed?.renderer &&
          completion.nativeDraws > 0 &&
          (expectedEnvironment === undefined ||
            render.environment === expectedEnvironment)
        )
      },
      { before, expectedEnvironment },
      label + ' actual completed native frame'
    )
    const value = await evidence(label)
    expect(
      label +
        ' completes a real selected host frame using the actual live environment',
      value.observed.environmentSameObject &&
        !value.observed.contextLost &&
        value.nativeDraws > before.nativeDraws &&
        value.counters.copies > before.copies &&
        value.completion?.lastScreenRender?.success === true &&
        !value.observed.programs?.some(
          (program) =>
            program.linked === false || program.diagnostics?.runnable === false
        ),
      {
        checkpoint: label,
        environment: value.observed.environment,
        borrowedHost: value.observed.borrowedHost,
        nativeDrawsBefore: before.nativeDraws,
        nativeDrawsAfter: value.nativeDraws,
        copiesBefore: before.copies,
        copiesAfter: value.counters.copies,
        render: value.renders.at(-1),
        completion: value.completion,
      }
    )
    return value
  }
  async function selected(preset) {
    await phase('select-' + preset)
    const before = await page.evaluate(
      () => window.__legacy.snapshot().counters.copies
    )
    await page.evaluate(
      (preset) => window.__legacy.set({ lightType: 'env', envPreset: preset }),
      preset
    )
    await wait(
      ({ key, preset, before }) => {
        const probe = window[key]
        const state = window.__legacy.snapshot()
        const texture = probe.scene.environment
        const row = probe.rows.get(texture)
        const request =
          row && probe.fetches.find((fetch) => fetch.id === row.request)
        return (
          row?.decoded?.valid &&
          request?.completed &&
          request.status === 200 &&
          new URL(request.url).pathname.endsWith('/' + preset + '.hdr') &&
          state.counters.copies > before &&
          probe.renders.some(
            (render) =>
              render.environment === texture.uuid &&
              render.nativeDraws > 0 &&
              render.environmentSameObject
          )
        )
      },
      { preset, before },
      preset + ' genuine selected decode and native render'
    )
    const value = await frame(preset + ' decoded output', undefined)
    const texture = value.textures.find(
      (row) => row.uuid === value.observed.environment
    )
    expect(
      preset + ' published native decoded HDR aliases its observed placeholder',
      texture?.decoded?.valid &&
        texture.initial.bytes === 0 &&
        texture.request != null &&
        texture.disposeCalls === 0 &&
        !texture.renderTarget &&
        value.observed.environment === texture.uuid &&
        value.observed.environmentSameObject &&
        !value.observed.borrowedHost &&
        value.fetches.some(
          (fetch) =>
            fetch.id === texture.request &&
            fetch.placeholder === texture.uuid &&
            fetch.status === 200 &&
            fetch.completed
        ),
      texture
    )
    expect(
      preset + ' request attribution is unambiguous',
      value.fetches.every((fetch) => fetch.candidates.length === 1),
      value.fetches
    )
    expect(
      preset + ' has no SDK/window errors',
      value.errors.length === 0,
      value.errors
    )
    return { value, texture }
  }
  async function hold(preset, label) {
    const base = await page.evaluate(
      () => window.__legacy.snapshot().requested.envBasePath
    )
    const url = new URL(
      preset + '.hdr',
      new URL(base.replace(/\/?$/, '/'), page.url())
    ).href
    let readyResolve
    let deliveredResolve
    let releaseResolve
    const ready = new Promise((resolve) => {
      readyResolve = resolve
    })
    const delivered = new Promise((resolve) => {
      deliveredResolve = resolve
    })
    const released = new Promise((resolve) => {
      releaseResolve = resolve
    })
    const gate = {
      url,
      label,
      calls: 0,
      released: false,
      ready,
      delivered,
      evidence: null,
      failure: null,
    }
    const matcher = (candidate) => candidate.href === url
    const handler = async (route) => {
      gate.calls++
      try {
        if (gate.calls !== 1)
          throw new Error('Expected exactly one held selected request: ' + url)
        const response = await route.fetch({ timeout: timeoutMs })
        try {
          const bytes = await response.body()
          let hash = 2166136261
          for (const byte of bytes)
            hash = Math.imul(hash ^ byte, 16777619) >>> 0
          const header = Array.from(bytes.subarray(0, 16), (byte) =>
            String.fromCharCode(byte)
          ).join('')
          gate.evidence = {
            url,
            status: response.status(),
            bytes: bytes.length,
            byteHash: hash,
            header,
            unchanged: true,
          }
          readyResolve(gate.evidence)
          await released
          await route.fulfill({ response })
        } finally {
          await response.dispose()
        }
        deliveredResolve({ delivered: true })
      } catch (error) {
        gate.failure = String(error)
        readyResolve({ error: gate.failure })
        deliveredResolve({ error: gate.failure })
        try {
          await route.abort()
        } catch {
          /* Request can already be retired. */
        }
      }
    }
    gate.release = async () => {
      if (!gate.released) {
        gate.released = true
        releaseResolve()
      }
      const delivery = await bounded(
        delivered,
        label + ' unchanged response forwarding'
      )
      expect(
        label + ' forwards the genuine unchanged response',
        delivery.delivered === true,
        delivery
      )
    }
    gate.cleanup = async () => {
      gate.released = true
      releaseResolve()
      await page.unroute(matcher, handler)
      if (gate.calls) await bounded(delivered, label + ' held route cleanup')
      routes.delete(gate)
    }
    routes.add(gate)
    await page.route(matcher, handler)
    return gate
  }
  async function held(gate) {
    const value = await bounded(
      gate.ready,
      gate.label + ' real server response'
    )
    activeResult.gates.push(value)
    expect(
      gate.label +
        ' holds a genuinely fetched HDR 200, not an invented successful body',
      value.status === 200 &&
        value.bytes > 32 &&
        /^#\?(RADIANCE|RGBE)/.test(value.header),
      value
    )
    await wait(
      ({ key, url }) =>
        window[key].fetches.some(
          (fetch) => fetch.url === url && fetch.placeholder
        ),
      { url: gate.url },
      gate.label + ' actual pending placeholder'
    )
    const valueAtHold = await evidence(gate.label + ' pending')
    const request = valueAtHold.fetches.findLast(
      (fetch) => fetch.url === gate.url
    )
    const texture = valueAtHold.textures.find(
      (row) => row.uuid === request.placeholder
    )
    expect(
      gate.label + ' is still undecoded pending same-object texture',
      request.candidates.length === 1 &&
        !request.completed &&
        texture.initial.bytes === 0 &&
        !texture.decoded &&
        texture.disposeCalls === 0,
      { request, texture }
    )
    return texture.uuid
  }
  async function disposed(uuid, label, decoded = false) {
    await wait(
      ({ key, uuid, decoded }) => {
        const row = [...window[key].rows.values()].find(
          (row) => row.uuid === uuid
        )
        return (
          row?.disposeCalls === 1 &&
          row.disposeEvents === 1 &&
          (!decoded || row.decoded?.valid)
        )
      },
      { uuid, decoded },
      label
    )
  }
  function textureAt(value, uuid) {
    return value.textures.find((row) => row.uuid === uuid)
  }
  async function finish() {
    await retire('case native teardown')
    const value = await evidence('after complete native teardown')
    const expectedRequests = {
      'selected-assets': ['city', 'dawn', 'lobby', 'city'],
      'stale-race': ['city', 'dawn'],
      'pending-unmount': ['city'],
      'http-404': ['city'],
    }[activeCase]
    expect(
      'Entire case acquires only its explicitly selected real HDR resources',
      value.fetches.length === expectedRequests.length &&
        value.fetches.every(
          (request, index) =>
            new URL(request.url).pathname.endsWith(
              '/' + expectedRequests[index] + '.hdr'
            ) &&
            request.completed &&
            request.candidates.length === 1 &&
            request.status === (activeCase === 'http-404' ? 404 : 200)
        ),
      value.fetches
    )
    expect(
      'Root teardown never publishes an owned decoded HDR into the retired host',
      !value.publications.some(
        (publication) =>
          publication.stopped &&
          publication.decoded &&
          textureAt(value, publication.uuid)?.request != null
      ),
      value.publications.filter((publication) => publication.stopped)
    )
    expect(
      'All attributed SDK HDR textures disposed exactly once',
      value.textures
        .filter((row) => row.request != null)
        .every((row) => row.disposeCalls === 1 && row.disposeEvents === 1),
      value.textures.filter((row) => row.request != null)
    )
    expect(
      'No bounded observation overflow',
      value.dropped === 0 && report.browser.dropped === 0,
      {
        observer: value.dropped,
        browserAndShaderHistory: report.browser.dropped,
      }
    )
    const hostUUID = await page.evaluate(
      (key) => window[key].fixtureHost.uuid,
      key
    )
    const host = textureAt(value, hostUUID)
    expect(
      'Fixture alone retires its captured borrowed native test texture once',
      host?.uuid === hostUUID &&
        host.disposeCalls === 1 &&
        host.disposeEvents === 1 &&
        host.request === null &&
        !host.renderTarget &&
        !host.decoded,
      host
    )
    if (activeCase !== 'http-404') {
      expect(
        'No unexpected SDK/window errors in successful/race case',
        value.errors.length === 0,
        value.errors
      )
      const errors = report.browser.pageErrors.filter(
        (error) => error.case === activeCase
      )
      expect(
        'No unexpected browser page errors in successful/race case',
        errors.length === 0,
        errors
      )
    }
    await removeObserver()
    activeResult.ok = true
  }
  async function recordFailure(error, stage = 'case') {
    failure ??= error
    const detail = {
      case: activeCase,
      stage,
      name: error.name ?? 'Error',
      message: boundedText(error.message ?? error),
      stack: boundedText(error.stack),
    }
    report.failure ??= detail
    report.failures.push(detail)
    if (activeResult) {
      activeResult.ok = false
      activeResult.failures ??= []
      activeResult.failures.push(detail)
    }
    if (installed) {
      try {
        await evidence('Partial evidence at ' + stage + ' failure')
      } catch (partialError) {
        detail.partialEvidenceError = boundedText(partialError)
      }
    } else if (activeResult) {
      try {
        const state = await page.evaluate(() => {
          const state = window.__legacy?.snapshot()
          return state
            ? {
                cell: state.cell,
                requested: state.requested,
                stopped: state.stopped,
                observed: state.observed,
                counters: state.counters,
                contexts: state.contexts,
                loads: state.loads.slice(-12),
                errors: state.errors.slice(-12),
              }
            : null
        })
        activeResult.partialFixture = JSON.parse(
          JSON.stringify(state, (_, value) =>
            typeof value === 'string'
              ? value.slice(0, 6000)
              : Array.isArray(value)
              ? value.slice(0, 32)
              : value
          )
        )
      } catch (partialError) {
        detail.partialEvidenceError = boundedText(partialError)
      }
    }
  }
  async function cleanupCase() {
    if (caseCleaned) return
    caseCleaned = true
    if (activeResult?.ok && !installed && routes.size === 0) return
    // Retirement and genuine held-response settlement precede observer removal,
    // including when an assertion fails. Never manufacture renderer disposal.
    try {
      await retire('failed-case cleanup')
    } catch (error) {
      await recordFailure(error, 'framework retirement cleanup')
    }
    const settling = [...routes].filter(
      (gate) => gate.calls && gate.evidence?.status === 200 && !gate.failure
    )
    try {
      for (const gate of [...routes]) {
        try {
          await gate.cleanup()
        } catch (error) {
          await recordFailure(error, 'held response cleanup')
        }
      }
      if (installed && settling.length) {
        try {
          await wait(
            ({ key, urls }) => {
              const probe = window[key]
              return urls.every((url) => {
                const request = probe.fetches.findLast((row) => row.url === url)
                const row =
                  request &&
                  probe.rows.get(probe.textures.get(request.placeholder))
                return request?.completed && row?.decoded?.valid
              })
            },
            { urls: settling.map((gate) => gate.url) },
            'Failure cleanup observes genuine decode settlement'
          )
        } catch (error) {
          await recordFailure(error, 'late decode cleanup')
        }
      }
      if (installed) {
        try {
          await evidence('Partial evidence after failed-case cleanup')
        } catch (error) {
          await recordFailure(error, 'cleanup evidence')
        }
      }
    } finally {
      try {
        await removeObserver()
      } catch (error) {
        await recordFailure(error, 'observer restoration')
      }
    }
  }
  try {
    expect(
      'Expected native revision is explicitly supported',
      ['150', '169'].includes(expectedThreeRevision),
      expectedThreeRevision
    )
    expect(
      'Requested cases are known and unique',
      Array.isArray(cases) &&
        cases.length > 0 &&
        new Set(cases).size === cases.length &&
        cases.every((name) => names.includes(name)),
      cases
    )
    expect(
      'Boundary deadline is finite and positive',
      Number.isFinite(timeoutMs) && timeoutMs > 0,
      timeoutMs
    )
    for (const [event, listener] of Object.entries(listeners))
      page.on(event, listener)
    for (const name of cases) {
      try {
        await begin(name)
        if (name === 'selected-assets') {
          const chosen = []
          for (const preset of ['city', 'dawn', 'lobby']) {
            const result = await selected(preset)
            for (const previous of chosen)
              await disposed(
                previous.texture.uuid,
                'Previous selected HDR disposes once'
              )
            chosen.push(result)
          }
          const last = chosen[2]
          expect(
            'Exactly selected city/dawn/lobby requests, no unconditional preload',
            last.value.fetches.length === 3 &&
              ['city', 'dawn', 'lobby'].every(
                (preset) =>
                  last.value.fetches.filter((fetch) =>
                    new URL(fetch.url).pathname.endsWith('/' + preset + '.hdr')
                  ).length === 1
              ),
            last.value.fetches
          )
          expect(
            'Changing only the selected genuine HDR causally changes the same native scene output',
            new Set(chosen.map((result) => result.texture.decoded.byteHash))
              .size === 3 &&
              new Set(chosen.map((result) => result.value.pixels.centerHash))
                .size === 3 &&
              chosen.every(
                ({ value }) =>
                  value.observed.scene === last.value.observed.scene &&
                  value.observed.camera === last.value.observed.camera &&
                  value.observed.renderer === last.value.observed.renderer &&
                  value.observed.mesh === last.value.observed.mesh &&
                  value.observed.material === last.value.observed.material &&
                  value.observed.uTime === 4.5 &&
                  value.pixels.width === last.value.pixels.width &&
                  value.pixels.height === last.value.pixels.height
              ),
            chosen.map((result) => ({
              checkpoint: result.value.label,
              environment: result.texture.uuid,
              decodedHash: result.texture.decoded.byteHash,
              outputHash: result.value.pixels.centerHash,
              observed: { ...result.value.observed, programs: undefined },
            }))
          )
          await phase('brightness-only')
          for (const brightness of [0.25, 1.75]) {
            const value = await frame(
              'brightness ' + brightness,
              last.texture.uuid,
              () =>
                page.evaluate(
                  (brightness) => window.__legacy.set({ brightness }),
                  brightness
                )
            )
            expect(
              'Brightness-only edit retains environment and makes no HDR request',
              value.fetches.length === 3 &&
                textureAt(value, last.texture.uuid).disposeCalls === 0 &&
                value.observed.mesh === last.value.observed.mesh &&
                value.observed.material === last.value.observed.material,
              {
                fetches: value.fetches.length,
                environment: value.observed.environment,
                checkpoint: value.label,
              }
            )
          }
          await phase('host-replacement-before-selection')
          const host = await page.evaluate((key) => {
            window.__legacy.replaceEnvironment()
            return window[key].fixtureHost.uuid
          }, key)
          await frame('Actual host replacement', host)
          const gate = await hold(
            'city',
            'host retained during pending selection'
          )
          await phase('host-pending-city')
          await page.evaluate(() => window.__legacy.set({ envPreset: 'city' }))
          const pending = await held(gate)
          await disposed(
            last.texture.uuid,
            'Old selected lobby disposed, borrowed replacement retained'
          )
          const retained = await frame(
            'Borrowed host survives selection cleanup',
            host
          )
          expect(
            'Pending selection neither disposes nor overwrites the newer borrowed host',
            retained.observed.borrowedHost &&
              textureAt(retained, host).disposeCalls === 0 &&
              textureAt(retained, host).request === null &&
              !retained.publications.some((row) => row.uuid === pending),
            retained.observed
          )
          await gate.release()
          await wait(
            ({ key, pending }) =>
              window[key].scene.environment?.uuid === pending &&
              [...window[key].rows.values()].some(
                (row) => row.uuid === pending && row.decoded?.valid
              ),
            { pending },
            'Current held city genuinely decodes and publishes'
          )
          await frame('Current held city renders after decode', pending)
          await gate.cleanup()
          await phase('host-replacement-before-gradient-teardown')
          await page.evaluate(() => window.__legacy.replaceEnvironment())
          const beforeRemove = await page.evaluate(
            () => window.__legacy.snapshot().counters.copies
          )
          await page.evaluate(() => window.__legacy.removeGradient())
          await wait(
            ({ key, host, beforeRemove }) => {
              const state = window.__legacy.snapshot()
              return (
                !state.observed.mesh &&
                window[key].scene.environment?.uuid === host &&
                state.counters.copies > beforeRemove
              )
            },
            { host, beforeRemove },
            'Gradient unmount leaves host output/environment intact'
          )
          await disposed(
            pending,
            'SDK current HDR disposed on Gradient unmount'
          )
          const removed = await frame(
            'Host frame after Gradient teardown',
            host
          )
          expect(
            'Gradient teardown preserves the borrowed replacement, not the obsolete saved environment',
            removed.observed.borrowedHost &&
              textureAt(removed, host).disposeCalls === 0 &&
              !removed.observed.mesh &&
              removed.contexts.every(
                (context) =>
                  !context.detached && context.forceContextLossCalls === 0
              ) &&
              !removed.observed.contextLost,
            { observed: removed.observed, borrowed: textureAt(removed, host) }
          )
        } else if (name === 'stale-race') {
          const gate = await hold('city', 'old city race')
          await phase('old-city-pending')
          await page.evaluate(() =>
            window.__legacy.set({ lightType: 'env', envPreset: 'city' })
          )
          const old = await held(gate)
          const newer = await selected('dawn')
          await disposed(old, 'Old pending city disposed by newer selection')
          let expected = newer.texture.uuid
          if (options.installForeignDuringRace !== false) {
            await phase('newer-foreign-environment')
            expected = await page.evaluate((key) => {
              window.__legacy.replaceEnvironment()
              return window[key].fixtureHost.uuid
            }, key)
            await frame('Newer actual foreign environment', expected)
          }
          await phase('release-stale-city')
          await gate.release()
          await disposed(
            old,
            'Released old city actually decodes but remains disposed once',
            true
          )
          const late = await frame('Scene after real late old decode', expected)
          const oldRow = textureAt(late, old)
          expect(
            'Old placeholder and eventual populated texture are the same native object',
            oldRow.initial.bytes === 0 &&
              oldRow.decoded.valid &&
              oldRow.firstDispose.decoded.bytes === 0 &&
              oldRow.decodedAt > oldRow.firstDispose.sequence &&
              oldRow.disposeCalls === 1 &&
              oldRow.disposeEvents === 1,
            oldRow
          )
          expect(
            'Real stale decoded HDR never publishes or renders over the newer environment',
            !late.publications.some((row) => row.uuid === old) &&
              !late.renderCounts[old] &&
              late.observed.environment === expected &&
              textureAt(late, newer.texture.uuid).disposeCalls === 0,
            {
              old,
              expected,
              publications: late.publications,
              renderCounts: late.renderCounts,
            }
          )
          expect(
            'Race forwards exactly old city and newer dawn, both genuine HTTP200',
            late.fetches.length === 2 &&
              late.fetches.every(
                (fetch) =>
                  fetch.completed &&
                  fetch.status === 200 &&
                  fetch.candidates.length === 1
              ),
            late.fetches
          )
          await gate.cleanup()
        } else if (name === 'pending-unmount') {
          const gate = await hold('city', 'unmount pending city')
          await phase('pending-root-unmount')
          await page.evaluate(() =>
            window.__legacy.set({ lightType: 'env', envPreset: 'city' })
          )
          const pending = await held(gate)
          await page.evaluate(() => window.__legacy.replaceEnvironment())
          await retire(
            'Root unmounted while genuine city response remains held'
          )
          await disposed(
            pending,
            'Pending placeholder released by actual Root unmount'
          )
          const unmounted = await evidence(
            'Root retired before response release'
          )
          const environment = unmounted.observed.environment
          const calls = unmounted.counters.nativeCalls
          const nativeDraws = unmounted.nativeDraws
          const copies = unmounted.counters.copies
          const completions = unmounted.counters.selectedCompletions
          const publications = unmounted.publications.length
          await phase('late-city-after-root-unmount')
          await gate.release()
          await disposed(
            pending,
            'Actual decode settles after Root unmount without double disposal',
            true
          )
          await quietRetirement('Released late decode after Root retirement')
          const late = await evidence('Late actual decode after Root unmount')
          const row = textureAt(late, pending)
          expect(
            'Actual Root unmount precedes genuine same-object decode settlement',
            late.stopped &&
              late.contexts.every(
                (context) =>
                  context.detached && context.forceContextLossCalls === 1
              ) &&
              late.observed.contextLost &&
              row.firstDispose.decoded.bytes === 0 &&
              row.decodedAt > row.firstDispose.sequence &&
              row.disposeCalls === 1 &&
              row.disposeEvents === 1,
            row
          )
          expect(
            'Post-unmount decoded HDR never publishes or draws',
            late.observed.environment === environment &&
              late.counters.nativeCalls === calls &&
              late.nativeDraws === nativeDraws &&
              late.counters.copies === copies &&
              late.counters.selectedCompletions === completions &&
              late.publications.length === publications &&
              !late.publications.some(
                (publication) => publication.uuid === pending
              ) &&
              !late.renderCounts[pending],
            {
              environment,
              callsBeforeRelease: calls,
              callsAfterRelease: late.counters.nativeCalls,
              nativeDrawsBeforeRelease: nativeDraws,
              nativeDrawsAfterRelease: late.nativeDraws,
              copiesBeforeRelease: copies,
              copiesAfterRelease: late.counters.copies,
              publications: late.publications,
              renderCounts: late.renderCounts,
            }
          )
          await gate.cleanup()
        } else {
          await phase('actual-http-404')
          const missingBasePath =
            options.missingBasePath ?? '/__missing_actual_hdr__/'
          const missingURL = new URL(
            'city.hdr',
            new URL(missingBasePath.replace(/\/?$/, '/'), page.url())
          ).href
          await page.evaluate((missingBasePath) => {
            window.__legacy.setEnvBasePath(missingBasePath)
            window.__legacy.set({ lightType: 'env', envPreset: 'city' })
          }, missingBasePath)
          await wait(
            ({ key, missingURL }) => {
              const probe = window[key]
              const state = window.__legacy.snapshot()
              return (
                probe.fetches.some(
                  (fetch) =>
                    fetch.url === missingURL &&
                    fetch.completed &&
                    fetch.status === 404
                ) &&
                probe.reportedErrors.some(
                  (error) => error.isError && error.identity
                ) &&
                document.querySelector('[role="alert"]') !== null &&
                state.contexts.every(
                  (context) =>
                    context.detached && context.forceContextLossCalls === 1
                ) &&
                probe.renderer.getContext().isContextLost()
              )
            },
            { missingURL },
            'Real HTTP404 reaches real React error boundary and retires failed native Canvas'
          )
          const failed = await evidence(
            'Expected actual HTTP404 boundary, NOT HDR-ready'
          )
          const requests = failed.fetches
          expect(
            'Actual selected missing HDR request returns HTTP404',
            requests.length === 1 &&
              requests[0].status === 404 &&
              requests[0].url === missingURL &&
              requests[0].responseURL === missingURL &&
              requests[0].completed &&
              requests[0].candidates.length === 1,
            requests
          )
          const placeholder = textureAt(failed, requests[0].placeholder)
          expect(
            'Failed HDR placeholder disposes once without decoded success/publication',
            placeholder.disposeCalls === 1 &&
              placeholder.disposeEvents === 1 &&
              !placeholder.decoded &&
              !failed.publications.some((row) => row.uuid === placeholder.uuid),
            placeholder
          )
          expect(
            'Legacy Root surfaces raw real failure at React boundary, never a fabricated ready result',
            failed.reportedErrors.some(
              (error) => error.isError && error.identity
            ) &&
              failed.observed.boundaryVisible &&
              !failed.observed.mesh &&
              failed.observed.contextLost &&
              failed.contexts.every(
                (context) =>
                  context.detached && context.forceContextLossCalls === 1
              ),
            { ready: false, errors: failed.errors, contexts: failed.contexts }
          )
          activeResult.expectedFailure = {
            status: 404,
            ready: false,
            surface: 'React actual error boundary',
            errorIdentities: failed.reportedErrors,
            browserErrors: report.browser.pageErrors.filter(
              (error) => error.case === activeCase
            ),
          }
        }
        await finish()
      } catch (error) {
        await recordFailure(error)
      } finally {
        await cleanupCase()
      }
    }
    report.ok = !failure
  } catch (error) {
    await recordFailure(error, 'setup')
  } finally {
    await cleanupCase()
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
    for (const [event, listener] of Object.entries(listeners))
      page.off(event, listener)
  }
  if (failure) {
    report.ok = false
    const error = new Error(
      `Legacy React HDR qualification failed in ${report.failures
        .map((row) => row.case)
        .filter((name, index, all) => all.indexOf(name) === index)
        .join(', ')}: ${boundedText(failure.message, 1000)}; see error.evidence`
    )
    error.evidence = report
    throw error
  }
  return report
}

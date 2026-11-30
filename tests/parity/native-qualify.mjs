// Parent-run qualification of the independently installed native-smoke consumer.
// No preparation, package imports, execution or caller-page mutations on import.
// All helpers are inside the export so fn.toString() is a transportable program.
// This is feature qualification, NOT frozen Lab composition/pixel parity or
// Source/CompletedFrame acceptance. Keep original captures and failed evidence.
export async function qualifyNativeGradient(page, options = {}) {
  const invalidOptions =
    options === null || typeof options !== 'object' || Array.isArray(options)
  if (invalidOptions) options = {}
  const report = {
    status: 'partial',
    checks: [],
    observations: {
      boundary:
        'Fixture synchronous successful native DEFAULT-target render return; not an SDK Source frame.',
      policyId: 'm1.7-common-engine-fixed-phase-2026-11-10-neutral-optics-r2',
      recipeDesignId: 'm1.7-neutral-optics-r2-2026-11-10',
      canonicalComposition: false,
      limitations: [
        'The feature fixture opaque backdrop/sibling differs from frozen recipes.glassScene/matteScene. No matched-framework or canonical-composition pixel parity is claimed.',
        'Only this real browser/profile/backend cell is exercised. Forced webgl2 is not proof of automatic fallback; software WebGPU is not hardware coverage.',
        'Private animated raw elapsed is not observable. Fixed-phase proof uses the actual uTime uniform with loop off/range disabled; requested elapsed is never reported as observed raw elapsed.',
        'Native root exports no public lifecycle/environment subscription hook. SDK environment labels are explicitly unavailable; readiness uses actual selected HDRLoader completion, original texture identity, genuine response bytes and typed failures.',
        'Three housekeeping RAF is not an SDK temporal-work counter. Pause checks measure actual native render returns, draws/submits and live time uniforms.',
        'Original native endpoint images support causal grain blending; they are not an independent original-Halftone algorithm reference.',
        'Original PNGs are returned for parent retention and direct visual review; automation does not replace that review.',
      ],
      captures: [],
      groups: [],
    },
    cases: [],
    failures: [],
    capability: {
      preference: options.backend ?? 'auto',
      status: 'unavailable',
      cells: [],
      hardwareClaim: false,
    },
  }
  const backend = options.backend ?? 'auto'
  const timeoutMs = options.timeoutMs ?? 30000
  const idleMs = options.idleMs ?? 500
  const selected = options.cases ?? [
    'matrix',
    'interaction',
    'environment',
    'ownership',
  ]
  const recipes = options.recipes
  let base
  const presetNames = [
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
  ]
  const shaders = ['defaults', 'positionMix', 'cosmic', 'glass']
  const geometries = ['plane', 'sphere', 'waterPlane']
  const frozenHDR = {
    city: '7afe4c2f9700ee78c7477c53fa355463d7dda1fdede401432d6b5f9ff0a95696',
    dawn: 'ee70fb8c8fb3e34566802191d83b299e179ecc392b97639e6c750f66e161c8e2',
    lobby: '8b73849c956e2d97e7a6cfacbe9396d90a84fcbd9b24327a37a6629150055cca',
  }
  function check(group, name, pass, evidence = null) {
    const row = {
      case: group.name,
      name,
      status: pass ? 'passed' : 'failed',
      evidence,
    }
    report.checks.push(row)
    group.checks.push(row)
    if (!pass) report.failures.push({ case: group.name, check: name, evidence })
    return Boolean(pass)
  }
  function blocked(group, name, observable) {
    const row = {
      case: group.name,
      name,
      status: 'blocked',
      missingObservable: observable,
    }
    report.checks.push(row)
    group.checks.push(row)
    group.blockers.push({ name, missingObservable: observable })
  }
  function same(a, b, tolerance = 1e-7) {
    if (Array.isArray(a) || Array.isArray(b))
      return (
        Array.isArray(a) &&
        Array.isArray(b) &&
        a.length === b.length &&
        a.every((value, i) => same(value, b[i], tolerance))
      )
    return typeof a === 'number' && typeof b === 'number'
      ? Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tolerance
      : a === b
  }
  function mesh(snapshot) {
    return snapshot?.observed?.meshes?.[0]
  }
  function renderer(snapshot) {
    return snapshot?.renderers?.find(
      (row) => row.id === snapshot.observed?.renderer
    )
  }
  function disposal(snapshot, id) {
    return snapshot?.resources?.find((row) => row.id === id)?.disposals
  }
  function liveMeshResources(snapshot) {
    return snapshot.resources
      .filter(
        (row) => row.owner === 'native ShaderGradient' && row.disposals === 0
      )
      .map((row) => row.id)
      .sort((a, b) => a - b)
  }
  function palette(text) {
    if (typeof text !== 'string')
      throw new Error('Recipe palette must use public Core color strings')
    const color = text.trim()
    if (/^#[\da-f]{3}$/i.test(color))
      return [...color.slice(1)].map((v) => parseInt(v + v, 16) / 255)
    if (/^#[\da-f]{6}$/i.test(color))
      return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(color)
    if (rgb) return rgb.slice(1).map((v) => Number(v) / 255)
    const hsl =
      /^hsl\(\s*([+\-\d.eE]+)\s*,\s*([+\-\d.eE]+)%\s*,\s*([+\-\d.eE]+)%\s*\)$/.exec(
        color
      )
    if (!hsl)
      throw new Error('Unrecognized supplied public Core color: ' + color)
    const h = (((Number(hsl[1]) / 360) % 1) + 1) % 1,
      s = Number(hsl[2]) / 100,
      l = Number(hsl[3]) / 100
    const c = (1 - Math.abs(2 * l - 1)) * s,
      x = c * (1 - Math.abs(((h * 6) % 2) - 1)),
      m = l - c / 2
    const channels =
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
    return channels.map((v) => v + m)
  }
  function linear(v) {
    return v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  function validation(message) {
    report.status = 'failed'
    report.failures.push({ case: 'options', check: message })
    return report
  }
  if (invalidOptions) return validation('options must be an object')
  if (!['auto', 'webgl2'].includes(backend))
    return validation('backend must be auto or webgl2')
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000)
    return validation('timeoutMs must be an integer in 1000..120000')
  if (!Number.isInteger(idleMs) || idleMs < 500 || idleMs > 5000)
    return validation(
      'idleMs must be an integer in 500..5000 (frozen pause policy requires at least 500ms)'
    )
  if (
    !Array.isArray(selected) ||
    !selected.length ||
    selected.some(
      (name) =>
        !['matrix', 'interaction', 'environment', 'ownership'].includes(name)
    )
  )
    return validation(
      'cases must select matrix, interaction, environment and/or ownership'
    )
  try {
    base = new URL(options.baseURL ?? page.url())
    if (!['http:', 'https:'].includes(base.protocol))
      throw new Error('HTTP(S) consumer URL required')
    if (!Array.isArray(recipes) || recipes.length !== 22)
      throw new Error(
        'Pass all 22 actual public Core createParityRecipes records; no recipe regeneration/fallback is performed'
      )
    const expectedIds = [
      ...presetNames.map((name) => 'preset:' + name),
      ...shaders.flatMap((shader) =>
        geometries.map((type) => 'variant:' + shader + ':' + type)
      ),
    ].sort()
    if (
      JSON.stringify(recipes.map((r) => r?.id).sort()) !==
      JSON.stringify(expectedIds)
    )
      throw new Error(
        'Supplied public recipe inventory must be the exact 10 presets and 12 shader/geometry records'
      )
    for (const recipe of recipes) {
      const s = recipe.settings,
        c = recipe.capture
      if (
        !s ||
        !recipe.authoredSettings ||
        !recipe.externalSettings ||
        !recipe.geometry ||
        !c ||
        !shaders.includes(s.shader) ||
        !geometries.includes(s.type) ||
        recipe.shader !== s.shader ||
        recipe.type !== s.type ||
        s.animate !== 'off' ||
        s.uTime !== 2.5 ||
        s.loop !== 'off' ||
        s.range !== 'disabled' ||
        s.enableTransition !== false ||
        s.toggleAxis !== false ||
        c.elapsed !== 2.5 ||
        c.active !== false ||
        c.respectReducedMotion !== false ||
        c.lazyLoad !== false ||
        c.fov !== 45 ||
        c.viewport?.width !== 512 ||
        c.viewport?.height !== 512 ||
        c.viewport?.dpr !== 1
      )
        throw new Error(
          'Not the frozen fixed-phase public recipe: ' + recipe.id
        )
      for (const key of ['color1', 'color2', 'color3'])
        if (
          !palette(s[key]).every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
        )
          throw new Error(
            'Nonfinite/out-of-domain authored palette: ' + recipe.id
          )
      const geometry =
        s.type === 'sphere'
          ? { kind: 'IcosahedronGeometry', args: [1, 64] }
          : {
              kind: 'PlaneGeometry',
              args: [
                10,
                10,
                s.type === 'waterPlane' || s.shader === 'glass' ? 192 : 1,
                192,
              ],
            }
      if (JSON.stringify(recipe.geometry) !== JSON.stringify(geometry))
        throw new Error('Frozen geometry recipe changed: ' + recipe.id)
      if (
        recipe.kind === 'core-preset' &&
        recipe.id !== 'preset:' + recipe.preset
      )
        throw new Error('Authored public preset identity changed: ' + recipe.id)
    }
  } catch (error) {
    return validation(String(error.message ?? error))
  }
  const neutral = recipes.find((r) => r.id === 'variant:defaults:plane')
  const context = page.context()
  const callerURL = page.url()
  let browserVersion = null
  try {
    browserVersion = context.browser()?.version() ?? null
  } catch {
    /* Remote browser may not expose version. */
  }

  // Observation only: forward original APIs and return their original results.
  // Response.clone hashes the bytes of the SAME genuine request; no extra fetch,
  // response substitution, adapter replacement, fake GPU, or SDK hooks.
  function installObservation() {
    const q = {
      adapters: [],
      adapterErrors: [],
      hdrResponses: [],
      environmentWrites: [],
      pageErrors: [],
      restores: [],
      scene: null,
    }
    Object.defineProperty(window, '__nativeQualification', {
      configurable: true,
      value: q,
    })
    function forward(target, key, make) {
      const original = target[key],
        descriptor = Object.getOwnPropertyDescriptor(target, key),
        wrapper = make(original)
      Object.defineProperty(target, key, {
        configurable: true,
        writable: true,
        value: wrapper,
      })
      q.restores.push(() => {
        if (target[key] !== wrapper)
          throw new Error('Observation ownership changed: ' + key)
        if (descriptor) Object.defineProperty(target, key, descriptor)
        else delete target[key]
      })
    }
    if (navigator.gpu)
      forward(
        navigator.gpu,
        'requestAdapter',
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args)
            void Promise.resolve(result).then(
              (adapter) => {
                const info = adapter?.info
                q.adapters.push(
                  adapter
                    ? {
                        vendor: info?.vendor ?? null,
                        architecture: info?.architecture ?? null,
                        device: info?.device ?? null,
                        description: info?.description ?? null,
                        isFallbackAdapter: adapter.isFallbackAdapter ?? null,
                      }
                    : null
                )
              },
              (error) => q.adapterErrors.push(String(error?.stack ?? error))
            )
            return result
          }
      )
    forward(
      window,
      'fetch',
      (original) =>
        function (input, init) {
          const url =
            typeof input === 'string' ? input : input?.url ?? String(input)
          const result = Reflect.apply(original, this, [input, init])
          if (/\.hdr(?:[?#]|$)/i.test(url))
            void Promise.resolve(result).then(
              async (response) => {
                const row = {
                  requestedURL: url,
                  url: response.url,
                  status: response.status,
                  ok: response.ok,
                  sha256: null,
                  bytes: null,
                  radiance: null,
                  error: null,
                }
                q.hdrResponses.push(row)
                try {
                  const bytes = await response.clone().arrayBuffer()
                  row.bytes = bytes.byteLength
                  row.radiance = /^#\?(?:RADIANCE|RGBE)/.test(
                    new TextDecoder().decode(
                      new Uint8Array(bytes, 0, Math.min(32, bytes.byteLength))
                    )
                  )
                  row.sha256 = Array.from(
                    new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
                  )
                    .map((v) => v.toString(16).padStart(2, '0'))
                    .join('')
                } catch (error) {
                  row.error = String(error?.stack ?? error)
                }
              },
              (error) =>
                q.hdrResponses.push({
                  requestedURL: url,
                  error: String(error?.stack ?? error),
                  status: null,
                  sha256: null,
                })
            )
          return result
        }
    )
    const onError = (event) =>
      q.pageErrors.push(String(event.error?.stack ?? event.message))
    const onRejection = (event) =>
      q.pageErrors.push(String(event.reason?.stack ?? event.reason))
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    q.restores.push(
      () => window.removeEventListener('error', onError),
      () => window.removeEventListener('unhandledrejection', onRejection)
    )
    q.watchEnvironment = () => {
      const api = window.__nativeGradient,
        scene = api?.raw.current?.scene
      if (!scene || q.scene === scene) return Boolean(scene)
      const descriptor = Object.getOwnPropertyDescriptor(scene, 'environment')
      if (
        !descriptor?.configurable ||
        !('value' in descriptor) ||
        !descriptor.writable
      )
        return false
      let value = descriptor.value
      const get = () => value
      const set = (next) => {
        value = next
        q.environmentWrites.push({
          id: api.raw.resources.find((r) => r.object === next)?.id ?? null,
          uuid: next?.uuid ?? null,
          type: next?.type ?? null,
          at: performance.now(),
        })
      }
      Object.defineProperty(scene, 'environment', {
        configurable: true,
        enumerable: descriptor.enumerable,
        get,
        set,
      })
      q.scene = scene
      q.restores.push(() => {
        const current = Object.getOwnPropertyDescriptor(scene, 'environment')
        if (current?.get !== get || current?.set !== set)
          throw new Error('Environment observer ownership changed')
        Object.defineProperty(scene, 'environment', { ...descriptor, value })
      })
      return true
    }
    q.read = () => {
      const api = window.__nativeGradient,
        snapshot = api?.snapshot() ?? null,
        actual = api?.raw.current?.renderer
      let gl = null
      try {
        const context = actual?.isWebGLRenderer
          ? actual.getContext()
          : actual?.backend?.gl
        if (context instanceof WebGL2RenderingContext) {
          const ext = context.getExtension('WEBGL_debug_renderer_info')
          gl = {
            version: context.getParameter(context.VERSION),
            vendor: context.getParameter(context.VENDOR),
            renderer: context.getParameter(context.RENDERER),
            unmaskedVendor: ext
              ? context.getParameter(ext.UNMASKED_VENDOR_WEBGL)
              : null,
            unmaskedRenderer: ext
              ? context.getParameter(ext.UNMASKED_RENDERER_WEBGL)
              : null,
            contextLost: context.isContextLost(),
          }
        }
      } catch (error) {
        gl = { observationError: String(error) }
      }
      const description = JSON.stringify({ adapters: q.adapters, gl })
      const software =
        /swiftshader|llvmpipe|lavapipe|software raster|microsoft basic render|warp\b/i.test(
          description
        )
      return {
        snapshot,
        capability: {
          navigatorGPU: Boolean(navigator.gpu),
          adapters: [...q.adapters],
          adapterErrors: [...q.adapterErrors],
          gl,
          executionClass: software ? 'software' : 'unknown',
          userAgent: navigator.userAgent,
          platform: navigator.userAgentData?.platform ?? navigator.platform,
          devicePixelRatio: devicePixelRatio,
        },
        output: actual
          ? {
              colorSpace: actual.outputColorSpace,
              toneMapping: actual.toneMapping,
              toneMappingExposure: actual.toneMappingExposure,
            }
          : null,
        hdrResponses: q.hdrResponses.map((r) => ({ ...r })),
        environmentWrites: [...q.environmentWrites],
        pageErrors: [...q.pageErrors],
      }
    }
    q.restore = () => {
      for (const restore of q.restores.splice(0).reverse()) restore()
      delete window.__nativeQualification
    }
  }
  async function read(tab) {
    return tab.evaluate(() => window.__nativeQualification?.read() ?? null)
  }
  async function snapshot(tab) {
    return (await read(tab))?.snapshot
  }
  async function wait(tab, predicate, arg, label) {
    try {
      const handle = await tab.waitForFunction(predicate, arg, {
        timeout: timeoutMs,
        polling: 'raf',
      })
      await handle.dispose()
    } catch (error) {
      const observed = await read(tab).catch(() => null)
      const wrapped = new Error(label + ': ' + String(error.message ?? error))
      wrapped.evidence = observed
      throw wrapped
    }
  }
  function urlFor(recipe, canvas = {}, extra = {}) {
    const url = new URL(base.href)
    url.search = ''
    url.hash = ''
    for (const [key, value] of Object.entries({
      ...recipe.settings,
      backend,
      width: recipe.capture.viewport.width,
      height: recipe.capture.viewport.height,
      pixelDensity: recipe.capture.viewport.dpr,
      active: recipe.capture.active,
      respectReducedMotion: recipe.capture.respectReducedMotion,
      lazyLoad: recipe.capture.lazyLoad,
      fov: recipe.capture.fov,
      envBasePath: recipe.capture.envBasePath,
      ...canvas,
      ...extra,
    }))
      url.searchParams.set(key, String(value))
    return url.href
  }
  async function initial(tab, group, host = 'owned') {
    await wait(
      tab,
      () => {
        const s = window.__nativeGradient?.snapshot()
        return Boolean(
          s?.observed ||
            ['error', 'unsupported', 'lost'].includes(s?.states.at(-1)?.status)
        )
      },
      undefined,
      'Actual native scene attachment/terminal initialization'
    )
    const evidence = await read(tab),
      s = evidence?.snapshot
    if (!s?.observed) {
      const error = new Error('No initialized actual native scene/backend')
      error.evidence = evidence
      error.capabilityUnavailable =
        s?.states.at(-1)?.status === 'unsupported' ||
        /no (?:gpu|adapter)|adapter.*(?:null|unavailable)|webgpu.*not supported|error creating webgl context/i.test(
          JSON.stringify(evidence)
        )
      throw error
    }
    check(
      group,
      'independent revision-2/3/4 public consumer',
      [2, 3, 4].includes(s.fixtureRevision) &&
        ['core', 'engine', 'native'].every((name) =>
          /^[a-f0-9]{64}$/.test(s.packs?.[name]?.sha256)
        ),
      {
        fixtureRevision: s.fixtureRevision,
        generatorSha256: s.generatorSha256,
        packs: s.packs,
        versions: s.versions,
      }
    )
    const backendOK =
      ['webgpu', 'webgl2'].includes(s.observed.backend) &&
      (backend !== 'webgl2' || s.observed.backend === 'webgl2') &&
      (host !== 'foreign-classic' || s.observed.backend === 'webgl2')
    check(
      group,
      'actual initialized backend, not constructor/preference',
      backendOK,
      {
        backend: s.observed.backend,
        renderer: renderer(s),
        capability: evidence.capability,
      }
    )
    group.host = host
    return s
  }
  function expectation(settings, time = settings.uTime) {
    return {
      settings,
      time,
      palettes: ['color1', 'color2', 'color3'].map((key) =>
        palette(settings[key])
      ),
    }
  }
  async function apply(tab, settings, canvas = {}, extras = {}) {
    const before = await snapshot(tab),
      old = mesh(before)
    await tab.evaluate(
      ({ settings, canvas }) => {
        const api = window.__nativeGradient
        if (Object.keys(canvas).length) api.setCanvas(canvas)
        api.setGradient(settings)
      },
      { settings, canvas }
    )
    const previousSettings = before?.requested?.gradient
    const changed =
      old &&
      previousSettings &&
      (previousSettings.shader !== settings.shader ||
        previousSettings.type !== settings.type)
    await wait(
      tab,
      ({ settings, time, palettes, previousMaterial, changed, meshCount }) => {
        const s = window.__nativeGradient?.snapshot(),
          m = s?.observed?.meshes?.[0]
        if (
          !m ||
          s.observed.meshes.length !== meshCount ||
          (changed && m.material.id === previousMaterial)
        )
          return false
        const values = m.material.values,
          close = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-6
        if (
          !close(values.uTime, time) ||
          !close(m.material.roughness, 1 - settings.reflection) ||
          m.material.wireframe !== settings.wireframe
        )
          return false
        for (const [slot, key] of [
          ['uSpeed', 'uSpeed'],
          ['uNoiseDensity', 'uDensity'],
          ['uNoiseStrength', 'uStrength'],
          ['uFrequency', 'uFrequency'],
          ['uAmplitude', 'uAmplitude'],
        ])
          if (!close(values[slot], settings[key])) return false
        if (
          !m.position.every((v, i) =>
            close(v, settings[['positionX', 'positionY', 'positionZ'][i]])
          ) ||
          !m.rotation.every((v, i) =>
            close(
              v,
              (settings[['rotationX', 'rotationY', 'rotationZ'][i]] * Math.PI) /
                180
            )
          )
        )
          return false
        const actual = m.material.scalarRGB
        return Boolean(
          actual &&
            actual.every((group, i) =>
              group.every((slot, j) => close(slot.value, palettes[i][j]))
            )
        )
      },
      {
        ...expectation(settings, extras.time ?? settings.uTime),
        previousMaterial: old?.material.id,
        changed,
        meshCount: extras.meshCount ?? 1,
      },
      'Actual live mesh/material/uniform synchronization'
    )
  }
  async function selectedReady(
    tab,
    group,
    settings,
    { noMesh = false, failedEnvironment = false } = {}
  ) {
    await wait(
      tab,
      ({ owned, settings, noMesh, failedEnvironment }) => {
        const s = window.__nativeGradient?.snapshot(),
          o = s?.observed
        if (
          !o ||
          !['webgpu', 'webgl2'].includes(o.backend) ||
          o.renderTarget !== null ||
          o.outputRenderTarget !== null ||
          o.meshes.length !== (noMesh ? 0 : 1)
        )
          return false
        const r = s.renderers.find((r) => r.id === o.renderer)
        if (
          !r ||
          r.disposeCalls !== 0 ||
          r.defaultReturns < 1 ||
          (o.backend === 'webgpu' ? r.gpuSubmits < 1 : r.glDraws < 1)
        )
          return false
        if (!owned)
          return s.hosts.some(
            (host) =>
              host.renderer === o.renderer &&
              !host.closed &&
              host.rendererDisposeCalls === 0
          )
        if (
          s.states.at(-1)?.status !== 'ready' ||
          s.states.at(-1)?.backend !== o.backend
        )
          return false
        if (noMesh || settings.lightType !== 'env')
          return o.environment === null
        if (failedEnvironment) return false
        const url =
          s.requested.canvas.envBasePath.replace(/\/+$/, '') +
          '/' +
          settings.envPreset +
          '.hdr'
        const decode = s.hdrDecodes.findLast((row) => row.url === url)
        const response = window.__nativeQualification.hdrResponses.findLast(
          (row) => row.requestedURL.endsWith(url)
        )
        return Boolean(
          decode &&
            !decode.error &&
            decode.completed != null &&
            decode.texture === o.environment?.id &&
            o.environment.width > 0 &&
            o.environment.height > 0 &&
            response?.ok &&
            response.radiance &&
            response.sha256
        )
      },
      { owned: group.host === 'owned', settings, noMesh, failedEnvironment },
      'Current selected native final/environment readiness'
    )
  }
  async function capture(tab, group, label, settings, options = {}) {
    await selectedReady(tab, group, settings, options)
    const before = await snapshot(tab),
      previous = renderer(before)
    const captured = await tab.evaluate(
      ({ label, timeoutMs }) =>
        window.__nativeGradient.capture(label, timeoutMs),
      { label, timeoutMs }
    )
    // The fixture capture resolves INSIDE render(). Await the real following
    // lifecycle ready callback, not a guessed timer or initialization label.
    await selectedReady(tab, group, settings, options)
    const evidence = await read(tab),
      after = evidence.snapshot,
      current = renderer(after)
    const actualWork =
      after.observed.backend === 'webgpu'
        ? captured.frame.nativeSubmits > previous.gpuSubmits
        : captured.frame.nativeDraws > previous.glDraws
    check(
      group,
      label + ' successful fresh DEFAULT return with native work',
      current?.id === previous?.id &&
        current.disposeCalls === 0 &&
        current.defaultReturns > previous.defaultReturns &&
        captured.frame.sequence > (previous.lastFrame?.sequence ?? 0) &&
        actualWork &&
        captured.observed.renderTarget === null &&
        captured.observed.outputRenderTarget === null,
      { before: previous, frame: captured.frame, after: current }
    )
    const pixels = await tab.evaluate(async (label) => {
      const image = window.__nativeGradient.image(label),
        data = image.data
      let min = 255,
        max = 0,
        total = 0,
        totalSquared = 0,
        alphaNotOpaque = 0
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] !== 255) alphaNotOpaque++
        for (let c = 0; c < 3; c++) {
          const v = data[i + c]
          min = Math.min(min, v)
          max = Math.max(max, v)
          total += v
          totalSquared += v * v
        }
      }
      const channels = image.width * image.height * 3,
        mean = total / channels
      return {
        min,
        max,
        mean,
        variance: totalSquared / channels - mean * mean,
        alphaNotOpaque,
        pixels: image.width * image.height,
        rgbaSHA256: Array.from(
          new Uint8Array(
            await crypto.subtle.digest('SHA-256', new Uint8Array(data))
          )
        )
          .map((v) => v.toString(16).padStart(2, '0'))
          .join(''),
      }
    }, label)
    const actual = captured.observed
    const selectedPath =
      captured.frame.scene === actual.scene
        ? 'actual-scene-default-return'
        : 'actual-final-quad-default-return'
    const entry = {
      case: group.name,
      label,
      png: captured.png,
      pixels,
      frame: captured.frame,
      observed: actual,
      provenance: {
        policyId: report.observations.policyId,
        recipeDesignId: report.observations.recipeDesignId,
        requestedSettings: { ...settings },
        publicArtifactHashes: after.packs,
        actualBackend: actual.backend,
        initializedBackendEvidence: current,
        capabilityAndExecutionClass: evidence.capability,
        browserVersion,
        rendererGeneration: {
          rendererIdentity: actual.renderer,
          publicState: group.host === 'owned' ? after.states.at(-1) : null,
        },
        finalFrameSequence: captured.frame.sequence,
        rawElapsed: null,
        resolvedTime: actual.meshes[0]?.material.values.uTime ?? null,
        logicalCSSDimensions: {
          width: actual.size.cssWidth,
          height: actual.size.cssHeight,
        },
        effectiveDPR: actual.size.pixelRatio,
        actualRasterDimensions: {
          width: captured.width,
          height: captured.height,
        },
        cameraProjectionAndPose: actual.camera,
        HDRResponseURLStatusSHA256: evidence.hdrResponses,
        environment: {
          actualTexture: actual.environment,
          loaderEvents: after.hdrDecodes,
          publicState: null,
          publicStateUnavailable:
            'No public native environment-state subscription export; no requested-model/renderer-ready label is substituted.',
        },
        output: evidence.output,
        selectedFinalPath: selectedPath,
        actualDrawCounters: {
          submits: captured.frame.nativeSubmits,
          draws: captured.frame.nativeDraws,
        },
        consoleErrors: after.errors,
        pageErrors: evidence.pageErrors,
        composition:
          'native feature opaque backdrop/sibling; NOT frozen Lab composition',
        sourceFrame: false,
      },
    }
    entry.viewportPNG =
      'data:image/png;base64,' +
      (
        await tab.screenshot({
          fullPage: false,
          animations: 'allow',
          timeout: timeoutMs,
        })
      ).toString('base64')
    report.observations.captures.push(entry)
    return { captured, snapshot: after, evidence, entry }
  }
  function actualMesh(
    group,
    label,
    state,
    recipe,
    { classic = false, managed = true } = {}
  ) {
    const m = mesh(state),
      settings = managed ? recipe.settings : recipe.externalSettings
    if (
      !check(
        group,
        label + ' one actual visible native mesh',
        state.observed?.meshes.length === 1 &&
          m?.name === 'shadergradient-mesh' &&
          m.visible,
        state.observed?.meshes
      )
    )
      return
    check(
      group,
      label + ' actual renderer-compatible material',
      m.material.type ===
        (classic ? 'MeshPhysicalMaterial' : 'MeshPhysicalNodeMaterial') &&
        m.material.node === !classic,
      m.material
    )
    const p = m.geometry.parameters,
      args = recipe.geometry.args
    check(
      group,
      label + ' canonical live geometry parameters',
      m.geometry.type === recipe.geometry.kind &&
        (recipe.type === 'sphere'
          ? p?.radius === args[0] && p?.detail === args[1]
          : p?.width === args[0] &&
            p?.height === args[1] &&
            p?.widthSegments === args[2] &&
            p?.heightSegments === args[3]),
      m.geometry
    )
    check(
      group,
      label + ' actual pose/degrees',
      same(m.position, [
        settings.positionX,
        settings.positionY,
        settings.positionZ,
      ]) &&
        same(
          m.rotation,
          [settings.rotationX, settings.rotationY, settings.rotationZ].map(
            (v) => (v * Math.PI) / 180
          )
        ),
      { position: m.position, rotation: m.rotation }
    )
    check(
      group,
      label + ' actual fixed-phase uniform/disabled loop',
      m.material.values.uTime === recipe.capture.elapsed &&
        m.material.values.uLoop === 0,
      {
        rawElapsed: null,
        actualUniform: m.material.values.uTime,
        actualLoopUniform: m.material.values.uLoop,
        configuredRange: recipe.settings.range,
      }
    )
    check(
      group,
      label + ' actual scalar/material settings',
      same(m.material.roughness, 1 - settings.reflection) &&
        m.material.wireframe === settings.wireframe &&
        [
          ['uSpeed', 'uSpeed'],
          ['uNoiseDensity', 'uDensity'],
          ['uNoiseStrength', 'uStrength'],
          ['uFrequency', 'uFrequency'],
          ['uAmplitude', 'uAmplitude'],
        ].every(([slot, key]) => same(m.material.values[slot], settings[key])),
      { material: m.material, expected: settings }
    )
    check(
      group,
      label + ' live scalar/vector aliases',
      m.material.aliases?.scalar === true &&
        m.material.aliases?.vector === true,
      m.material.aliases
    )
    for (let i = 0; i < 3; i++) {
      const expected = palette(settings['color' + (i + 1)]),
        scalar = m.material.scalarRGB?.[i]?.map((slot) => slot.value),
        vector = m.material.vectorRGB?.[i]?.value
      check(
        group,
        label + ' finite authored RGB ' + (i + 1),
        same(scalar, expected, 1e-6) &&
          same(
            vector,
            settings.shader === 'glass' ? expected.map(linear) : expected,
            1e-6
          ),
        {
          authored: settings['color' + (i + 1)],
          expectedEncodedRGB: expected,
          scalar,
          vector,
          vectorColorSpace:
            settings.shader === 'glass'
              ? 'linear-srgb'
              : 'authored-encoded-rgb',
        }
      )
    }
    if (managed)
      cameraCheck(
        group,
        label,
        state.observed.camera,
        settings,
        recipe.capture.fov,
        recipe.capture.viewport.width / recipe.capture.viewport.height
      )
  }
  function cameraCheck(group, label, camera, settings, fov, aspect) {
    // Frozen public Core camera domain constants (14/1/5), not SDK private state.
    const distance =
      settings.zoomOut || settings.type === 'sphere' ? 14 : settings.cDistance
    const zoom = settings.zoomOut
      ? settings.type === 'sphere'
        ? 5
        : 1
      : settings.type === 'sphere'
      ? settings.cameraZoom
      : 1
    // CameraControls2.9.0 rotateTo()/update() apply r186 Spherical.makeSafe()
    // before setFromSpherical(): clamp phi to [1e-6, PI-1e-6]. This is the
    // dependency's expected pose transformation, not a numeric/image tolerance.
    const azimuth = (settings.cAzimuthAngle * Math.PI) / 180,
      authoredPolar = (settings.cPolarAngle * Math.PI) / 180,
      polar = Math.max(1e-6, Math.min(Math.PI - 1e-6, authoredPolar))
    const position = [
      distance * Math.sin(polar) * Math.sin(azimuth),
      distance * Math.cos(polar),
      distance * Math.sin(polar) * Math.cos(azimuth),
    ]
    check(
      group,
      label + ' actual camera pose/zoom',
      same(camera.position, position, 1e-5) && same(camera.zoom, zoom),
      {
        camera,
        authoredPolarRadians: authoredPolar,
        expectedSafePolarRadians: polar,
        expectedPosition: position,
        expectedZoom: zoom,
      }
    )
    projectionCheck(group, label, camera, fov, aspect)
  }
  function projectionCheck(group, label, camera, fov, aspect) {
    const coordinateSystemName = camera.coordinateSystemName
    if (
      !Number.isFinite(camera.coordinateSystem) ||
      !['WebGPUCoordinateSystem', 'WebGLCoordinateSystem'].includes(
        coordinateSystemName
      )
    ) {
      check(
        group,
        label + ' actual FOV/aspect',
        same(camera.fov, fov) && same(camera.aspect, aspect),
        { actual: camera, expectedFov: fov, expectedAspect: aspect }
      )
      blocked(group, label + ' projection coordinate-system observation', {
        needed:
          'Actual camera.coordinateSystem plus coordinateSystemName derived by comparison with the public native Three coordinate-system constants.',
        actual: {
          coordinateSystem: camera.coordinateSystem ?? null,
          coordinateSystemName: coordinateSystemName ?? null,
        },
      })
      return
    }
    const expected = Array(16).fill(0),
      scale = camera.zoom / Math.tan((fov * Math.PI) / 360)
    expected[0] = scale / aspect
    expected[5] = scale
    expected[10] =
      coordinateSystemName === 'WebGPUCoordinateSystem'
        ? -camera.far / (camera.far - camera.near)
        : -(camera.far + camera.near) / (camera.far - camera.near)
    expected[11] = -1
    expected[14] =
      coordinateSystemName === 'WebGPUCoordinateSystem'
        ? (-camera.far * camera.near) / (camera.far - camera.near)
        : (-2 * camera.far * camera.near) / (camera.far - camera.near)
    check(
      group,
      label + ' actual FOV/aspect/projection matrix',
      same(camera.fov, fov) &&
        same(camera.aspect, aspect) &&
        same(camera.projection, expected, 1e-5),
      { actual: camera, expectedProjection: expected }
    )
  }
  function identityCheck(
    group,
    label,
    before,
    after,
    { replacement = false, geometryReplacement = false } = {}
  ) {
    const a = mesh(before),
      b = mesh(after)
    if (!a || !b) {
      check(group, label + ' observable meshes for identities', false, {
        before: a,
        after: b,
      })
      return
    }
    check(
      group,
      label + ' stable mesh/renderer/scene',
      a.id === b.id &&
        before.observed.renderer === after.observed.renderer &&
        before.observed.scene === after.observed.scene,
      { before: a.id, after: b.id }
    )
    check(
      group,
      label + ' material replacement or stability',
      replacement
        ? a.material.id !== b.material.id &&
            disposal(after, a.material.id) === 1 &&
            disposal(after, b.material.id) === 0
        : a.material.id === b.material.id &&
            a.material.uniforms === b.material.uniforms &&
            JSON.stringify(a.material.slots) ===
              JSON.stringify(b.material.slots) &&
            disposal(after, b.material.id) === 0,
      {
        before: a.material,
        after: b.material,
        oldDisposals: disposal(after, a.material.id),
        newDisposals: disposal(after, b.material.id),
      }
    )
    check(
      group,
      label + ' geometry replacement or stability',
      geometryReplacement
        ? a.geometry.id !== b.geometry.id &&
            disposal(after, a.geometry.id) === 1 &&
            disposal(after, b.geometry.id) === 0
        : a.geometry.id === b.geometry.id &&
            disposal(after, b.geometry.id) === 0,
      {
        before: a.geometry,
        after: b.geometry,
        oldDisposals: disposal(after, a.geometry.id),
        newDisposals: disposal(after, b.geometry.id),
      }
    )
    check(
      group,
      label + ' one live mesh/geometry/material set',
      liveMeshResources(after).length === 3,
      liveMeshResources(after)
    )
    if (!replacement && !geometryReplacement)
      check(
        group,
        label + ' stable live owned objects',
        JSON.stringify(liveMeshResources(before)) ===
          JSON.stringify(liveMeshResources(after)),
        { before: liveMeshResources(before), after: liveMeshResources(after) }
      )
    check(
      group,
      label + ' fixture sibling identity/material/color preserved',
      JSON.stringify(before.observed.objects) ===
        JSON.stringify(after.observed.objects),
      { before: before.observed.objects, after: after.observed.objects }
    )
  }
  async function quiet(tab) {
    // Scheduling boundaries, not time-based readiness. Explicit capture already
    // established a successful final return; wait out queued invalidations.
    await wait(
      tab,
      () => {
        const s = window.__nativeGradient?.snapshot()
        if (!s?.observed) return false
        const signature = JSON.stringify([
          s.metrics.renderCalls,
          s.metrics.defaultReturns,
          s.metrics.gpuSubmits,
          s.metrics.glDraws,
          s.observed.meshes.map((m) => m.material.values.uTime),
        ])
        const q = window.__nativeQualification
        if (q.quietSignature === signature)
          q.quietFrames = (q.quietFrames ?? 0) + 1
        else {
          q.quietSignature = signature
          q.quietFrames = 0
        }
        return q.quietFrames >= 3
      },
      undefined,
      'Settled native frame boundary without temporal demand'
    )
  }
  async function idle(tab, group, label) {
    await quiet(tab)
    const before = await snapshot(tab)
    // A bounded idle observation is deliberately the ONLY timer wait here.
    await tab.evaluate(
      (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      idleMs
    )
    const after = await snapshot(tab),
      keys = [
        'renderCalls',
        'renderReturns',
        'defaultReturns',
        'gpuSubmits',
        'glDraws',
      ]
    check(
      group,
      label + ' stops native draws/submits/returns for ' + idleMs + 'ms',
      keys.every((key) => after.metrics[key] === before.metrics[key]) &&
        same(
          mesh(after)?.material.values.uTime,
          mesh(before)?.material.values.uTime
        ),
      {
        durationMs: idleMs,
        before: {
          metrics: before.metrics,
          time: mesh(before)?.material.values.uTime,
        },
        after: {
          metrics: after.metrics,
          time: mesh(after)?.material.values.uTime,
        },
      }
    )
    return after
  }
  async function differences(tab, labels) {
    return tab.evaluate(({ a, b, midpoint }) => {
      const api = window.__nativeGradient,
        x = api.image(a),
        y = api.image(b),
        z = midpoint ? api.image(midpoint) : null
      if (
        x.width !== y.width ||
        x.height !== y.height ||
        (z && (z.width !== x.width || z.height !== x.height))
      )
        throw new Error(
          'Original native raster dimensions differ; no resampling allowed'
        )
      let total = 0,
        maximum = 0,
        changed = 0,
        midpointTotal = 0,
        midpointMaximum = 0,
        alphaMismatches = 0
      for (let i = 0; i < x.data.length; i += 4) {
        let any = false
        if (
          x.data[i + 3] !== y.data[i + 3] ||
          (z && z.data[i + 3] !== x.data[i + 3])
        )
          alphaMismatches++
        for (let c = 0; c < 3; c++) {
          const delta = Math.abs(x.data[i + c] - y.data[i + c])
          total += delta
          maximum = Math.max(maximum, delta)
          any ||= delta !== 0
          if (z) {
            const d = Math.abs(
              z.data[i + c] - (x.data[i + c] + y.data[i + c]) / 2
            )
            midpointTotal += d
            midpointMaximum = Math.max(midpointMaximum, d)
          }
        }
        if (any) changed++
      }
      const pixels = x.width * x.height
      return {
        a,
        b,
        midpoint,
        pixels,
        changedPixels: changed,
        meanAbsoluteRGB: total / (pixels * 3),
        maximumRGB: maximum,
        midpointMeanAbsoluteRGB: z ? midpointTotal / (pixels * 3) : null,
        midpointMaximumRGB: z ? midpointMaximum : null,
        alphaMismatches,
      }
    }, labels)
  }
  async function causalSurface(tab, group, recipe, originalLabel) {
    // Diagnostic intervention on the actual public Three Mesh.visible property,
    // not SDK private state or a canonical recipe capture. Hide ONLY the mesh:
    // camera, environment, sibling, grain, time and selected renderer stay live.
    const before = await snapshot(tab)
    const borrowed = await tab.evaluateHandle(() =>
      window.__nativeGradient.raw.current.scene.getObjectByName(
        'shadergradient-mesh'
      )
    )
    let visible,
      colorAttempted = false
    const alternate = {
      ...recipe.settings,
      color1: '#12a4e8',
      color2: '#f13b65',
      color3: '#4bd21c',
    }
    try {
      visible = await borrowed.evaluate((object) => object.visible)
      await borrowed.evaluate((object) => {
        object.visible = false
        window.__nativeGradient.invalidate()
      })
      const without = await capture(
        tab,
        group,
        recipe.id + ':without-gradient',
        recipe.settings
      )
      without.entry.provenance.observationMutation = {
        actualThreeMeshVisible: false,
        diagnosticOnly: true,
        canonicalRecord: false,
      }
      const visibility = await differences(tab, {
        a: originalLabel,
        b: without.entry.label,
      })
      check(
        group,
        recipe.id +
          ' actual gradient contributes visible pixels (not backdrop-only variance)',
        visibility.changedPixels > 0,
        visibility
      )
      await borrowed.evaluate((object, value) => {
        object.visible = value
        window.__nativeGradient.invalidate()
      }, visible)
      colorAttempted = true
      await apply(tab, alternate)
      const colored = await capture(
        tab,
        group,
        recipe.id + ':causal-palette',
        alternate
      )
      colored.entry.provenance.observationMutation = {
        alternatePalette: ['#12a4e8', '#f13b65', '#4bd21c'],
        diagnosticOnly: true,
        canonicalRecord: false,
      }
      const color = await differences(tab, {
        a: originalLabel,
        b: colored.entry.label,
      })
      check(
        group,
        recipe.id +
          ' public palette edit causally changes actual native RGB pixels',
        color.changedPixels > 0,
        color
      )
      identityCheck(
        group,
        recipe.id + ' causal palette',
        before,
        colored.snapshot
      )
      check(
        group,
        recipe.id + ' palette intervention preserves actual phase',
        mesh(colored.snapshot).material.values.uTime === recipe.capture.elapsed,
        mesh(colored.snapshot).material.values.uTime
      )
      await borrowed.evaluate((object) => {
        object.visible = false
        window.__nativeGradient.invalidate()
      })
      const independent = await capture(
        tab,
        group,
        recipe.id + ':palette-scene-independent',
        alternate
      )
      independent.entry.provenance.observationMutation = {
        actualThreeMeshVisible: false,
        alternatePalette: true,
        diagnosticOnly: true,
        canonicalRecord: false,
      }
      const sibling = await differences(tab, {
        a: without.entry.label,
        b: independent.entry.label,
      })
      check(
        group,
        recipe.id +
          ' palette leaves actual scene-independent opaque sibling/backdrop pixels unchanged',
        sibling.changedPixels === 0 && sibling.alphaMismatches === 0,
        sibling
      )
    } finally {
      try {
        if (visible !== undefined)
          await borrowed.evaluate((object, value) => {
            object.visible = value
            window.__nativeGradient.invalidate()
          }, visible)
        if (colorAttempted) await apply(tab, recipe.settings)
      } finally {
        await borrowed.dispose()
      }
    }
    const restored = await capture(
      tab,
      group,
      recipe.id + ':causal-restored',
      recipe.settings
    )
    restored.entry.provenance.observationMutation = {
      restoredOriginalInputs: true,
      diagnosticOnly: true,
      canonicalRecord: false,
    }
    actualMesh(group, recipe.id + ' restored', restored.snapshot, recipe)
    identityCheck(group, recipe.id + ' restored', before, restored.snapshot)
  }
  function allowExpectedErrors(group, state, start, predicate, reason) {
    for (let i = start; i < state.errors.length; i++)
      if (predicate(state.errors[i])) group.expectedErrors.set(i, reason)
  }
  async function withPage(name, recipe, canvas, work, extra = {}) {
    const group = {
      name,
      status: 'partial',
      host: canvas.host ?? 'owned',
      checks: [],
      blockers: [],
      coverage: [],
      expectedErrors: new Map(),
    }
    report.cases.push(group)
    let tab, lastEvidence
    try {
      tab = await context.newPage()
      tab.setDefaultTimeout(timeoutMs)
      await tab.setViewportSize({ width: 1100, height: 1300 })
      await tab.addInitScript(installObservation)
      await tab.emulateMedia({ reducedMotion: 'no-preference' })
      await tab.goto(urlFor(recipe, canvas, extra), {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      })
      if (canvas.missingContext) {
        await wait(
          tab,
          () => {
            const s = window.__nativeGradient?.snapshot()
            return Boolean(
              s &&
                (!Object.hasOwn(s.requested.canvas, 'missingContext') ||
                  s.errors.some((row) => row.error.code === 'missing-context'))
            )
          },
          undefined,
          'Actual standalone public Gradient missing-context result'
        )
      } else await initial(tab, group, group.host)
      await work(tab, group)
    } catch (error) {
      lastEvidence =
        error.evidence ?? (tab ? await read(tab).catch(() => null) : null)
      if (error.capabilityUnavailable)
        blocked(group, 'GPU capability unavailable (NOT passed)', {
          exactInitializationEvidence: lastEvidence,
          message: String(error.message ?? error),
        })
      else
        check(
          group,
          'scenario completed without unhandled qualification failure',
          false,
          { message: String(error.stack ?? error), actual: lastEvidence }
        )
    } finally {
      if (tab) {
        try {
          lastEvidence =
            (await read(tab).catch((error) => {
              check(
                group,
                'final observation remained readable',
                false,
                String(error.stack ?? error)
              )
              return null
            })) ?? lastEvidence
          const state = lastEvidence?.snapshot
          if (state) {
            const actualErrors = state.errors
              .map((row, index) => ({ ...row, index }))
              .filter(
                (row) =>
                  row.origin !== 'console.warn' &&
                  !group.expectedErrors.has(row.index)
              )
            check(
              group,
              'no unexpected native/console errors',
              actualErrors.length === 0 && lastEvidence.pageErrors.length === 0,
              {
                unexpected: actualErrors,
                pageErrors: lastEvidence.pageErrors,
                expected: [...group.expectedErrors],
                allErrors: state.errors,
              }
            )
            const r = renderer(state),
              available = Boolean(
                r &&
                  ['webgpu', 'webgl2'].includes(r.backend) &&
                  r.defaultReturns > 0 &&
                  (r.backend === 'webgpu' ? r.gpuSubmits > 0 : r.glDraws > 0)
              )
            report.capability.cells.push({
              case: name,
              available,
              actualBackend: state.observed?.backend ?? r?.backend ?? null,
              actualNativeRenderer: r ?? null,
              evidence: lastEvidence.capability,
              browserVersion,
              terminalStates: state.states,
            })
          }
          // Observation failure must not bypass awaited owner teardown.
          const retirement = await tab.evaluate(async () => {
            const api = window.__nativeGradient,
              q = window.__nativeQualification,
              failures = []
            const serialize = (error) => ({
              message: String(error?.message ?? error),
              stack: error?.stack,
              causes: error?.errors?.map((cause) =>
                String(cause?.stack ?? cause)
              ),
            })
            let snapshot = null
            try {
              if (api) {
                api.releaseDisposal?.()
                snapshot = await api.teardown()
              }
            } catch (error) {
              failures.push(serialize(error))
              try {
                snapshot = api?.snapshot() ?? null
              } catch (observation) {
                failures.push(serialize(observation))
              }
            } finally {
              try {
                q?.restore()
              } catch (error) {
                failures.push(serialize(error))
              }
            }
            return {
              snapshot,
              failures,
              pageErrors: q ? [...q.pageErrors] : null,
            }
          })
          const retired = retirement.snapshot
          if (retirement.failures.length)
            check(
              group,
              'actual owner/observer teardown failures',
              false,
              retirement
            )
          if (retired) {
            check(
              group,
              'awaited owners dispose each real renderer exactly once',
              retired.stopped &&
                retired.pendingCaptures === 0 &&
                retired.heldHDR === 0 &&
                retired.renderers.every(
                  (r) => r.disposeCalls === 1 && r.disposeSettled === 1
                ),
              {
                renderers: retired.renderers,
                stopped: retired.stopped,
                pendingCaptures: retired.pendingCaptures,
                heldHDR: retired.heldHDR,
                errors: retired.errors,
              }
            )
            const unexpected = retired.errors
              .map((row, index) => ({ ...row, index }))
              .filter(
                (row) =>
                  row.origin !== 'console.warn' &&
                  !group.expectedErrors.has(row.index)
              )
            check(
              group,
              'no asynchronous native/page errors through actual teardown',
              unexpected.length === 0 && retirement.pageErrors?.length === 0,
              {
                unexpected,
                pageErrors: retirement.pageErrors,
                allErrors: retired.errors,
              }
            )
            if (Object.hasOwn(retired, 'heldDisposals'))
              check(
                group,
                'awaited teardown releases every genuine native disposal gate',
                retired.heldDisposals === 0,
                {
                  heldDisposals: retired.heldDisposals,
                  disposalRecords: retired.disposalRecords,
                }
              )
            if (group.callbackRetirementExpectation) {
              const expected = group.callbackRetirementExpectation
              const finalDisposed = retired.callbackEvents
                .slice(expected.beforeFinalTeardownIndex)
                .filter(
                  (row) =>
                    row.kind === 'state' && row.state?.status === 'disposed'
                )
              const finalNative = retired.disposalRecords.filter(
                (row) => row.rendererId === expected.newRendererId
              )
              const afterSwitch = retired.callbackEvents.slice(
                expected.afterSwitchIndex
              )
              check(
                group,
                'latest callbacks survive genuine final Canvas destruction and native completion',
                retired.heldDisposals === 0 &&
                  finalNative.length === 1 &&
                  finalNative[0].nativeCalled === true &&
                  finalNative[0].nativePromise === true &&
                  finalNative[0].nativeStatus === 'fulfilled' &&
                  finalNative[0].forwardedStatus === 'fulfilled' &&
                  finalDisposed.length === 1 &&
                  finalDisposed[0].listenerTag === expected.listenerTag &&
                  finalDisposed[0].listenerId === expected.stateListenerId &&
                  finalDisposed[0].at >= finalNative[0].nativeSettledAt &&
                  afterSwitch.every(
                    (row) => row.listenerTag === expected.listenerTag
                  ),
                { expected, finalDisposed, finalNative, afterSwitch }
              )
            }
          }
          if (
            retired?.resources.some(
              (row) => row.owner === 'native ShaderGradient'
            )
          )
            check(
              group,
              'every observed native-owned mesh/material/geometry retires exactly once',
              retired.resources
                .filter((row) => row.owner === 'native ShaderGradient')
                .every((row) => row.disposals === 1),
              retired.resources.filter(
                (row) => row.owner === 'native ShaderGradient'
              )
            )
          if (retired?.resources.some((row) => row.owner === 'native axes'))
            check(
              group,
              'observed owned axes geometry/material dispose once at final retirement',
              retired.resources
                .filter((row) => row.owner === 'native axes')
                .every((row) => row.disposals === 1),
              retired.resources.filter((row) => row.owner === 'native axes')
            )
          report.observations.groups.push({
            case: name,
            last: lastEvidence,
            teardown: retired,
            teardownFailures: retirement.failures,
            pageErrorsThroughTeardown: retirement.pageErrors,
          })
        } catch (error) {
          check(group, 'actual fixture teardown completed', false, {
            message: String(error.stack ?? error),
            actual: lastEvidence,
          })
        } finally {
          try {
            await tab.close({ runBeforeUnload: false })
          } catch (error) {
            check(group, 'isolated page closed', false, String(error))
          }
        }
      }
      group.status = group.checks.some((row) => row.status === 'failed')
        ? 'failed'
        : group.blockers.length
        ? 'partial'
        : 'passed'
      delete group.expectedErrors
    }
  }

  if (selected.includes('matrix'))
    await withPage(
      'matrix',
      recipes[0],
      { host: 'owned' },
      async (tab, group) => {
        let previous = null,
          previousRecipe = null
        for (const recipe of recipes) {
          try {
            await apply(tab, recipe.settings, {
              width: recipe.capture.viewport.width,
              height: recipe.capture.viewport.height,
              pixelDensity: recipe.capture.viewport.dpr,
              fov: recipe.capture.fov,
              active: recipe.capture.active,
              respectReducedMotion: recipe.capture.respectReducedMotion,
              lazyLoad: recipe.capture.lazyLoad,
              envBasePath: recipe.capture.envBasePath,
            })
            const output = await capture(
                tab,
                group,
                recipe.id,
                recipe.settings
              ),
              state = output.snapshot
            output.entry.provenance.recipeId = recipe.id
            output.entry.provenance.authoredPublicPresetProjection =
              recipe.authoredSettings
            output.entry.provenance.fixedPhasePublicProjection = recipe.settings
            output.entry.provenance.externalPublicProjection =
              recipe.externalSettings
            output.entry.provenance.frozenRecipe = recipe
            output.entry.provenance.resolvedSettings = {
              suppliedPublicCoreProjection: recipe.settings,
              actualAdapterMesh: state.observed.meshes,
              actualCamera: state.observed.camera,
            }
            actualMesh(group, recipe.id, state, recipe)
            output.entry.provenance.canonicalRecord = false
            output.entry.provenance.capturePurpose =
              'exact supplied public Core record in noncanonical feature composition'
            check(
              group,
              recipe.id + ' actual frozen renderer color policy',
              output.evidence.output?.colorSpace ===
                recipe.capture.color.rendererOutputColorSpace &&
                output.evidence.output?.toneMapping === 0 &&
                output.evidence.output?.toneMappingExposure ===
                  recipe.capture.color.toneMappingExposure,
              output.evidence.output
            )
            await causalSurface(tab, group, recipe, output.entry.label)
            check(
              group,
              recipe.id + ' actual exact raster/CSS/DPR',
              output.captured.width === recipe.capture.viewport.width &&
                output.captured.height === recipe.capture.viewport.height &&
                state.observed.size.cssWidth ===
                  recipe.capture.viewport.width &&
                state.observed.size.cssHeight ===
                  recipe.capture.viewport.height &&
                state.observed.size.pixelRatio === 1,
              state.observed.size
            )
            if (previous)
              identityCheck(group, recipe.id + ' transition', previous, state, {
                replacement:
                  previousRecipe.shader !== recipe.shader ||
                  previousRecipe.type !== recipe.type,
                geometryReplacement:
                  previousRecipe.type !== recipe.type ||
                  (recipe.type === 'plane' &&
                    (previousRecipe.shader === 'glass') !==
                      (recipe.shader === 'glass')),
              })
            previous = state
            previousRecipe = recipe
            group.coverage.push({
              recipeId: recipe.id,
              nativeCapture: output.entry.label,
              actualBackend: state.observed.backend,
              material: mesh(state).material.type,
            })
          } catch (error) {
            check(group, recipe.id + ' actual recipe capture', false, {
              message: String(error.stack ?? error),
              actual: error.evidence ?? (await read(tab)),
            })
          }
        }
        check(
          group,
          'all 22 supplied public records exercised',
          group.coverage.length === 22 &&
            new Set(group.coverage.map((row) => row.recipeId)).size === 22,
          group.coverage
        )
        await apply(tab, neutral.settings)
        let reference = (
          await capture(tab, group, 'scalar-reference', neutral.settings)
        ).snapshot
        const edits = [
          [
            'palette',
            {
              color1: '#1369e7',
              color2: 'rgb(230, 62, 41)',
              color3: 'hsl(135, 60%, 45%)',
            },
          ],
          ['reflection', { reflection: 0.74 }],
          [
            'noise',
            {
              uDensity: 1.72,
              uStrength: 0.61,
              uFrequency: 4.25,
              uAmplitude: 1.12,
            },
          ],
          ['wireframe', { wireframe: true }],
          ['seek', { uTime: 3.75 }],
        ]
        let settings = { ...neutral.settings },
          previousLabel = 'scalar-reference'
        for (const [name, patch] of edits) {
          settings = { ...settings, ...patch }
          await apply(tab, settings)
          const output = await capture(tab, group, 'scalar-' + name, settings)
          identityCheck(group, name, reference, output.snapshot)
          check(
            group,
            name + ' actual time ownership',
            mesh(output.snapshot).material.values.uTime ===
              (patch.uTime ?? mesh(reference).material.values.uTime),
            {
              before: mesh(reference).material.values.uTime,
              after: mesh(output.snapshot).material.values.uTime,
            }
          )
          const difference = await differences(tab, {
            a: previousLabel,
            b: 'scalar-' + name,
          })
          check(
            group,
            name + ' causal original raster change',
            difference.changedPixels > 0,
            difference
          )
          reference = output.snapshot
          previousLabel = 'scalar-' + name
        }
        // Explicitly cross glass/plane topology in both directions at a non-default
        // seek. Each old owned object must retire once, without resetting uTime.
        for (const [shader, type] of [
          ['glass', 'plane'],
          ['glass', 'sphere'],
          ['defaults', 'plane'],
        ]) {
          const next = {
            ...settings,
            shader,
            type,
            wireframe: false,
            grain: 'off',
          }
          await apply(tab, next)
          const output = await capture(
            tab,
            group,
            'replacement-' + shader + '-' + type,
            next
          )
          identityCheck(
            group,
            shader + ':' + type + ' replacement',
            reference,
            output.snapshot,
            { replacement: true, geometryReplacement: true }
          )
          check(
            group,
            shader + ':' + type + ' replacement preserves uTime',
            mesh(output.snapshot).material.values.uTime === 3.75,
            mesh(output.snapshot).material.values.uTime
          )
          reference = output.snapshot
          settings = next
        }
        group.coverage.push({
          scenario:
            'paused scalar palette/reflection/noise/wireframe/seek + glass/plane/sphere replacements',
        })
      }
    )

  if (selected.includes('interaction'))
    await withPage(
      'interaction',
      neutral,
      { host: 'owned' },
      async (tab, group) => {
        let settings = { ...neutral.settings }
        const original = (
          await capture(tab, group, 'interaction-initial', settings)
        ).snapshot
        await idle(tab, group, 'initial animate=off/active=false')
        await tab.evaluate(() =>
          window.__nativeGradient.setCanvas({ active: true })
        )
        await apply(tab, { ...settings, animate: 'off' })
        await capture(tab, group, 'paused-active', settings)
        await idle(tab, group, 'animate=off with active=true')
        settings = { ...settings, animate: 'on' }
        const paused = await snapshot(tab),
          pausedTime = mesh(paused).material.values.uTime
        await tab.evaluate(
          (settings) => window.__nativeGradient.setGradient(settings),
          settings
        )
        await wait(
          tab,
          ({ time, submits, draws }) => {
            const s = window.__nativeGradient.snapshot()
            return (
              s.observed.meshes[0].material.values.uTime > time &&
              (s.metrics.gpuSubmits > submits || s.metrics.glDraws > draws)
            )
          },
          {
            time: pausedTime,
            submits: paused.metrics.gpuSubmits,
            draws: paused.metrics.glDraws,
          },
          'Real play advances native time and actual work'
        )
        const playing = await snapshot(tab)
        check(
          group,
          'play advances native time with stable material/uniforms',
          mesh(playing).material.values.uTime > pausedTime,
          { before: pausedTime, after: mesh(playing).material.values.uTime }
        )
        identityCheck(group, 'play', original, playing)
        settings = { ...settings, animate: 'off' }
        await tab.evaluate(
          (settings) => window.__nativeGradient.setGradient(settings),
          settings
        )
        await capture(tab, group, 'interaction-paused', settings)
        await idle(tab, group, 'pause after play')
        // Frozen public consumer boundary values; never use SDK resolveTime() as its
        // own oracle and never inspect source text to decide success.
        const boundaries = [
          {
            name: 'loop-wins-over-range',
            raw: 7.25,
            loop: 'on',
            loopDuration: 3,
            range: 'enabled',
            rangeStart: 10,
            rangeEnd: 14,
            expected: 1.25,
          },
          {
            name: 'negative-loop-wrap',
            raw: -1.25,
            loop: 'on',
            loopDuration: 3,
            range: 'disabled',
            rangeStart: 0,
            rangeEnd: 4,
            expected: 1.75,
          },
          {
            name: 'exact-loop-end',
            raw: 3,
            loop: 'on',
            loopDuration: 3,
            range: 'disabled',
            rangeStart: 0,
            rangeEnd: 4,
            expected: 0,
          },
          {
            name: 'zero-period-range-origin',
            raw: 4,
            loop: 'on',
            loopDuration: 0,
            range: 'enabled',
            rangeStart: 10,
            rangeEnd: 14,
            expected: 10,
          },
          {
            name: 'negative-period-range-wrap',
            raw: -1.25,
            loop: 'on',
            loopDuration: -3,
            range: 'enabled',
            rangeStart: 10,
            rangeEnd: 14,
            expected: 12.75,
          },
          {
            name: 'range-is-offset-not-input-origin',
            raw: 7.25,
            loop: 'off',
            loopDuration: 3,
            range: 'enabled',
            rangeStart: 10,
            rangeEnd: 14,
            expected: 13.25,
          },
          {
            name: 'zero-range-preserves-negative-raw',
            raw: -1.25,
            loop: 'off',
            loopDuration: 3,
            range: 'enabled',
            rangeStart: 4,
            rangeEnd: 4,
            expected: -1.25,
          },
          {
            name: 'reversed-range-preserves-raw',
            raw: -1.25,
            loop: 'off',
            loopDuration: 3,
            range: 'enabled',
            rangeStart: 8,
            rangeEnd: 2,
            expected: -1.25,
          },
        ]
        let reference = await snapshot(tab)
        for (const row of boundaries) {
          const { name, raw, expected, ...domain } = row
          settings = { ...settings, ...domain, uTime: raw }
          await apply(tab, settings, {}, { time: expected })
          const output = await capture(tab, group, 'boundary-' + name, settings)
          check(
            group,
            name + ' actual resolved uniform',
            mesh(output.snapshot).material.values.uTime === expected,
            {
              input: row,
              actualUniform: mesh(output.snapshot).material.values.uTime,
              rawElapsed: null,
            }
          )
          identityCheck(group, name, reference, output.snapshot)
          reference = output.snapshot
        }
        settings = { ...neutral.settings, uTime: 4.125, animate: 'on' }
        await apply(tab, settings, { active: false })
        const inactive = (
          await capture(tab, group, 'inactive-explicit', settings)
        ).snapshot
        await idle(tab, group, 'active=false even with animate=on')
        const invalidated = await capture(
          tab,
          group,
          'inactive-invalidate',
          settings
        )
        check(
          group,
          'active=false explicit invalidation redraws without time advance',
          mesh(invalidated.snapshot).material.values.uTime ===
            mesh(inactive).material.values.uTime,
          {
            before: mesh(inactive).material.values.uTime,
            after: mesh(invalidated.snapshot).material.values.uTime,
          }
        )
        settings = {
          ...settings,
          animate: 'off',
          cAzimuthAngle: 37,
          cPolarAngle: 68,
          cDistance: 7.25,
        }
        const callbacks = (await snapshot(tab)).cameraUpdates.length
        await apply(tab, settings, { fov: 62 })
        const cameraOutput = await capture(
          tab,
          group,
          'camera-fov-pose',
          settings
        )
        cameraCheck(
          group,
          'camera edit',
          cameraOutput.snapshot.observed.camera,
          settings,
          62,
          1
        )
        await wait(
          tab,
          (start) =>
            window.__nativeGradient
              .snapshot()
              .cameraUpdates.slice(start)
              .some(
                (u) =>
                  u.cAzimuthAngle === 37 &&
                  u.cPolarAngle === 68 &&
                  u.cDistance === 7.25
              ),
          callbacks,
          'Actual camera rest callback values'
        )
        check(
          group,
          'actual precision callback after camera edit',
          true,
          (await snapshot(tab)).cameraUpdates.slice(callbacks)
        )
        const target = tab.locator('.stage canvas').first()
        await target.scrollIntoViewIfNeeded()
        const box = await target.boundingBox()
        if (!box || box.width < 40 || box.height < 40)
          throw new Error(
            'Actual visible native canvas unavailable for user drag'
          )
        const dragBefore = await snapshot(tab)
        await tab.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5)
        await tab.mouse.down()
        try {
          await tab.mouse.move(
            box.x + box.width * 0.65,
            box.y + box.height * 0.62,
            { steps: 12 }
          )
        } finally {
          await tab.mouse.up()
        }
        await wait(
          tab,
          (previous) => {
            const s = window.__nativeGradient.snapshot()
            return (
              s.cameraUpdates.length > previous.callbacks &&
              s.observed.camera.position.some(
                (v, i) => Math.abs(v - previous.position[i]) > 1e-5
              )
            )
          },
          {
            callbacks: dragBefore.cameraUpdates.length,
            position: dragBefore.observed.camera.position,
          },
          'Real user drag changes actual camera and callback'
        )
        const dragged = (
          await capture(tab, group, 'camera-user-drag', settings)
        ).snapshot
        const control = dragged.controls.findLast((c) => c.disposals === 0),
          update = dragged.cameraUpdates.at(-1)
        check(
          group,
          'user drag callback agrees with actual controls precision',
          Boolean(control) &&
            update.cAzimuthAngle ===
              Math.round((control.azimuthAngle * 180) / Math.PI) &&
            update.cPolarAngle ===
              Math.round((control.polarAngle * 180) / Math.PI) &&
            update.cDistance === Number(control.distance.toFixed(2)),
          { control, update, camera: dragged.observed.camera }
        )
        identityCheck(
          group,
          'user drag preserves material/uniforms',
          cameraOutput.snapshot,
          dragged
        )
        settings = { ...settings, toggleAxis: true }
        await apply(tab, settings)
        const axesOn = (await capture(tab, group, 'axes-on', settings)).snapshot
        check(
          group,
          'actual axes attached and visible',
          axesOn.observed.axes.length === 1 && axesOn.observed.axes[0].visible,
          axesOn.observed.axes
        )
        settings = { ...settings, toggleAxis: false }
        await apply(tab, settings)
        const axesOff = (await capture(tab, group, 'axes-off', settings))
          .snapshot
        const axesPixels = await differences(tab, {
          a: 'axes-on',
          b: 'axes-off',
        })
        check(
          group,
          'axes off leaves no actual visible helper and causally removes its raster contribution',
          axesOff.observed.axes.every((axis) => axis.visible === false) &&
            axesPixels.changedPixels > 0,
          {
            before: axesOn.observed.axes,
            after: axesOff.observed.axes,
            originalRasterDifference: axesPixels,
          }
        )
        const sphereCallbacks = (await snapshot(tab)).cameraUpdates.length
        settings = {
          ...settings,
          type: 'sphere',
          cAzimuthAngle: 23,
          cPolarAngle: 74,
          cameraZoom: 3.25,
        }
        await apply(tab, settings)
        const sphereCamera = (
          await capture(tab, group, 'camera-sphere-zoom', settings)
        ).snapshot
        cameraCheck(
          group,
          'sphere camera edit',
          sphereCamera.observed.camera,
          settings,
          62,
          1
        )
        await wait(
          tab,
          (start) =>
            window.__nativeGradient
              .snapshot()
              .cameraUpdates.slice(start)
              .some(
                (u) =>
                  u.cAzimuthAngle === 23 &&
                  u.cPolarAngle === 74 &&
                  u.cameraZoom === 3.25
              ),
          sphereCallbacks,
          'Actual sphere camera zoom/angle callback precision'
        )
        check(
          group,
          'sphere callback agrees with actual camera zoom',
          sphereCamera.observed.camera.zoom === 3.25,
          {
            camera: sphereCamera.observed.camera,
            updates: (await snapshot(tab)).cameraUpdates.slice(sphereCallbacks),
          }
        )
        identityCheck(
          group,
          'sphere camera geometry replacement',
          axesOff,
          sphereCamera,
          { replacement: true, geometryReplacement: true }
        )
        settings = { ...neutral.settings }
        await apply(tab, settings, { fov: 45, active: false })
        const grainOff = await capture(tab, group, 'grain-off', settings)
        const grainStates = []
        for (const [label, amount] of [
          ['zero', 0],
          ['full', 1],
          ['half', 0.5],
        ]) {
          settings = { ...settings, grain: 'on', grainBlending: amount }
          await apply(tab, settings)
          const output = await capture(tab, group, 'grain-' + label, settings)
          grainStates.push(output)
          identityCheck(
            group,
            'grain-' + label + ' stable gradient objects',
            grainOff.snapshot,
            output.snapshot
          )
          check(
            group,
            'grain-' +
              label +
              ' actual selected final quad not trailing raw output',
            output.captured.frame.scene !== output.snapshot.observed.scene,
            {
              finalFrame: output.captured.frame,
              gradientScene: output.snapshot.observed.scene,
            }
          )
        }
        const zero = await differences(tab, { a: 'grain-off', b: 'grain-zero' })
        const midpoint = await differences(tab, {
          a: 'grain-zero',
          b: 'grain-full',
          midpoint: 'grain-half',
        })
        check(
          group,
          'grain zero original endpoint mean RGB <= 2',
          zero.meanAbsoluteRGB <= 2 && zero.alphaMismatches === 0,
          zero
        )
        check(
          group,
          'grain full causally changes original raster',
          midpoint.changedPixels > 0 && midpoint.meanAbsoluteRGB > 0,
          midpoint
        )
        const linearOutput = grainStates.every(
          (o) =>
            o.evidence.output?.colorSpace === 'srgb-linear' &&
            o.evidence.output.toneMapping === 0 &&
            o.evidence.output.toneMappingExposure === 1
        )
        if (linearOutput)
          check(
            group,
            'grain half original endpoint midpoint mean RGB <= 1',
            midpoint.midpointMeanAbsoluteRGB <= 1 &&
              midpoint.alphaMismatches === 0,
            { output: grainStates.map((o) => o.evidence.output), ...midpoint }
          )
        else
          blocked(group, 'grain midpoint byte-linear oracle', {
            needed:
              'Observed linear output, NoToneMapping and exposure1; do not apply a byte midpoint across a nonlinear output conversion.',
            actual: grainStates.map((o) => o.evidence.output),
          })
        group.coverage.push({
          scenario: 'grain original native endpoints/midpoint',
          independentCanonicalHalftoneReference: false,
          zero,
          midpoint,
        })
        const grainBeforeRelease = await snapshot(tab)
        settings = { ...settings, grain: 'off' }
        await apply(tab, settings)
        const grainReleased = await capture(
          tab,
          group,
          'grain-released-direct',
          settings
        )
        const previousDisposals = new Map(
          grainBeforeRelease.resources.map((row) => [row.id, row.disposals])
        )
        const releasedResources = grainReleased.snapshot.resources
          .filter((row) => row.disposals > (previousDisposals.get(row.id) ?? 0))
          .map((row) => ({
            ...row,
            disposalsBeforeRelease: previousDisposals.get(row.id) ?? 0,
            releaseDisposalDelta:
              row.disposals - (previousDisposals.get(row.id) ?? 0),
          }))
        check(
          group,
          'disabling grain returns to actual direct scene output',
          grainReleased.captured.frame.scene ===
            grainReleased.snapshot.observed.scene,
          {
            frame: grainReleased.captured.frame,
            scene: grainReleased.snapshot.observed.scene,
          }
        )
        check(
          group,
          'disabling grain adds exactly one final disposal per released owned resource',
          releasedResources.some((row) => row.isRenderTarget === true) &&
            releasedResources.every((row) => row.releaseDisposalDelta === 1),
          {
            boundary:
              'Release delta only; prior same-ID resize/reallocation disposals remain in lifetime totals.',
            releasedResources,
          }
        )
        identityCheck(
          group,
          'grain release preserves live gradient objects/time',
          grainBeforeRelease,
          grainReleased.snapshot
        )
        check(
          group,
          'grain release preserves actual paused time',
          mesh(grainBeforeRelease).material.values.uTime ===
            mesh(grainReleased.snapshot).material.values.uTime,
          {
            before: mesh(grainBeforeRelease).material.values.uTime,
            after: mesh(grainReleased.snapshot).material.values.uTime,
          }
        )
        settings = { ...neutral.settings, animate: 'on' }
        await tab.evaluate(
          ({ settings }) => {
            window.__nativeGradient.setGradient(settings)
            window.__nativeGradient.setCanvas({
              active: true,
              respectReducedMotion: true,
            })
          },
          { settings }
        )
        const motionBefore = await snapshot(tab)
        await wait(
          tab,
          (time) =>
            window.__nativeGradient.snapshot().observed.meshes[0].material
              .values.uTime > time,
          mesh(motionBefore).material.values.uTime,
          'Live motion before reduced-motion change'
        )
        await tab.emulateMedia({ reducedMotion: 'reduce' })
        await quiet(tab)
        await capture(tab, group, 'reduced-motion', settings)
        const reduced = await idle(tab, group, 'live respectReducedMotion=true')
        await tab.emulateMedia({ reducedMotion: 'no-preference' })
        await wait(
          tab,
          (time) =>
            window.__nativeGradient.snapshot().observed.meshes[0].material
              .values.uTime > time,
          mesh(reduced).material.values.uTime,
          'Resume after live reduced-motion removal'
        )
        await tab.emulateMedia({ reducedMotion: 'reduce' })
        await quiet(tab)
        const respectOff = await snapshot(tab)
        await tab.evaluate(() =>
          window.__nativeGradient.setCanvas({ respectReducedMotion: false })
        )
        await wait(
          tab,
          (time) =>
            window.__nativeGradient.snapshot().observed.meshes[0].material
              .values.uTime > time,
          mesh(respectOff).material.values.uTime,
          'Live respectReducedMotion=false resumes despite reduced media'
        )
        check(
          group,
          'live reduced-motion enable/remove/opt-out observed',
          true,
          {
            reducedTime: mesh(reduced).material.values.uTime,
            resumed: mesh(await snapshot(tab)).material.values.uTime,
          }
        )
        settings = {
          ...neutral.settings,
          grain: 'on',
          grainBlending: 0.5,
          uTime: 5.25,
        }
        await apply(tab, settings, {
          active: false,
          respectReducedMotion: true,
        })
        let resizeReference = (
          await capture(tab, group, 'resize-reference', settings)
        ).snapshot
        for (const size of [
          { width: 640, height: 360, pixelDensity: 2 },
          { width: 320, height: 480, pixelDensity: 1.25 },
        ]) {
          await tab.evaluate(
            (size) => window.__nativeGradient.setCanvas(size),
            size
          )
          await wait(
            tab,
            (size) => {
              const o = window.__nativeGradient.snapshot().observed
              return (
                o.size.width === Math.floor(size.width * size.pixelDensity) &&
                o.size.height === Math.floor(size.height * size.pixelDensity) &&
                o.size.cssWidth === size.width &&
                o.size.cssHeight === size.height &&
                o.size.pixelRatio === size.pixelDensity
              )
            },
            size,
            'Actual paused CSS/raster/effective DPR resize'
          )
          const output = await capture(
            tab,
            group,
            'resize-' + size.width + '-' + size.pixelDensity,
            settings
          )
          check(
            group,
            'paused actual raster at DPR ' + size.pixelDensity,
            output.captured.width ===
              Math.floor(size.width * size.pixelDensity) &&
              output.captured.height ===
                Math.floor(size.height * size.pixelDensity) &&
              mesh(output.snapshot).material.values.uTime === 5.25,
            {
              size: output.snapshot.observed.size,
              time: mesh(output.snapshot).material.values.uTime,
            }
          )
          projectionCheck(
            group,
            'resize ' + size.pixelDensity,
            output.snapshot.observed.camera,
            45,
            size.width / size.height
          )
          identityCheck(
            group,
            'resize ' + size.pixelDensity,
            resizeReference,
            output.snapshot
          )
          await idle(tab, group, 'paused resized raster ' + size.pixelDensity)
          resizeReference = output.snapshot
        }
        group.coverage.push({
          scenario:
            'pause/seek/play, active=false invalidation, public loop/range boundaries, real drag/callback/FOV, axes, grain, live motion preference, paused fractional/high-DPR resize',
        })
      }
    )

  if (selected.includes('environment'))
    await withPage(
      'environment',
      neutral,
      { host: 'owned' },
      async (tab, group) => {
        let settings = { ...neutral.settings }
        const initialOutput = await capture(
          tab,
          group,
          'environment-disabled',
          settings
        )
        check(
          group,
          'disabled lighting makes no HDR request or parse',
          initialOutput.snapshot.hdr.length === 0 &&
            initialOutput.snapshot.hdrDecodes.length === 0 &&
            initialOutput.snapshot.observed.environment === null,
          {
            hdr: initialOutput.snapshot.hdr,
            decodes: initialOutput.snapshot.hdrDecodes,
            environment: initialOutput.snapshot.observed.environment,
          }
        )
        const watched = await tab.evaluate(() =>
          window.__nativeQualification.watchEnvironment()
        )
        if (!watched)
          blocked(
            group,
            'late-adoption assignment witness',
            'A configurable actual Three scene.environment property is needed to forward and journal every genuine environment assignment, not just sample its final value.'
          )
        let previousTexture = null
        for (const name of ['city', 'dawn', 'lobby']) {
          const before = await snapshot(tab)
          settings = { ...settings, lightType: 'env', envPreset: name }
          await apply(tab, settings)
          const output = await capture(
              tab,
              group,
              'environment-' + name,
              settings
            ),
            state = output.snapshot
          const url =
            state.requested.canvas.envBasePath.replace(/\/+$/, '') +
            '/' +
            name +
            '.hdr'
          const requests = state.hdr.slice(before.hdr.length),
            decodes = state.hdrDecodes.slice(before.hdrDecodes.length)
          const response = output.evidence.hdrResponses.findLast((r) =>
            r.requestedURL.endsWith(url)
          )
          const asset = state.hdrAssets.find(
            (a) => a.filename === name + '.hdr'
          )
          check(
            group,
            name + ' only selected real request/parse',
            requests.length === 1 &&
              requests[0].url.endsWith(url) &&
              requests[0].response?.ok &&
              requests[0].response.status === 200 &&
              decodes.length === 1 &&
              decodes[0].url === url &&
              decodes[0].texture === state.observed.environment?.id &&
              !decodes[0].error,
            { requests, decodes, environment: state.observed.environment }
          )
          check(
            group,
            name + ' genuine frozen Radiance bytes/URL/status/SHA256',
            response?.ok &&
              response.status === 200 &&
              response.radiance &&
              response.sha256 === frozenHDR[name] &&
              asset?.sha256 === frozenHDR[name] &&
              response.bytes === asset.bytes,
            { response, asset, frozenSHA256: frozenHDR[name] }
          )
          check(
            group,
            name + ' original selected texture live',
            disposal(state, state.observed.environment?.id) === 0,
            {
              environment: state.observed.environment,
              resources: state.resources,
            }
          )
          if (previousTexture)
            check(
              group,
              name + ' previous original texture disposed once',
              disposal(state, previousTexture) === 1,
              {
                texture: previousTexture,
                disposals: disposal(state, previousTexture),
              }
            )
          previousTexture = state.observed.environment.id
          group.coverage.push({
            asset: name,
            texture: previousTexture,
            response,
          })
        }
        settings = { ...settings, lightType: '3d' }
        await apply(tab, settings)
        const disabled = (
          await capture(tab, group, 'environment-disabled-again', settings)
        ).snapshot
        check(
          group,
          'disable detaches and disposes original selected texture',
          disabled.observed.environment === null &&
            disposal(disabled, previousTexture) === 1,
          {
            environment: disabled.observed.environment,
            texture: previousTexture,
            disposals: disposal(disabled, previousTexture),
          }
        )
        await tab.evaluate(() => window.__nativeGradient.holdHDR('city.hdr'))
        const beforeHeld = await snapshot(tab)
        settings = { ...settings, lightType: 'env', envPreset: 'city' }
        await apply(tab, settings)
        await wait(
          tab,
          (start) => {
            const s = window.__nativeGradient.snapshot()
            return (
              s.heldHDR === 1 &&
              s.hdr.length > start &&
              s.hdr.at(-1).held &&
              s.hdr.at(-1).response?.status === 200
            )
          },
          beforeHeld.hdr.length,
          'Genuine city HTTP response held before HDR decoding'
        )
        const held = await read(tab),
          cityIndex = held.snapshot.hdrDecodes.length - 1
        check(
          group,
          'held actual response not parsed/adopted',
          held.snapshot.hdrDecodes[cityIndex]?.url.endsWith('/city.hdr') &&
            held.snapshot.hdrDecodes[cityIndex].completed === null &&
            held.snapshot.observed.environment === null,
          held
        )
        settings = { ...settings, envPreset: 'dawn' }
        await apply(tab, settings)
        const changed = await capture(
            tab,
            group,
            'environment-new-selection-before-release',
            settings
          ),
          selectedTexture = changed.snapshot.observed.environment.id
        const writesBeforeRelease = changed.evidence.environmentWrites.length
        await tab.evaluate(() => window.__nativeGradient.releaseHDR('city.hdr'))
        await wait(
          tab,
          (index) =>
            typeof window.__nativeGradient.snapshot().hdrDecodes[index]
              ?.completed === 'number',
          cityIndex,
          'Genuine late city parse completion after selection change'
        )
        const late = await read(tab),
          lateDecode = late.snapshot.hdrDecodes[cityIndex]
        const lateIds = [
          ...new Set(
            [lateDecode.placeholder, lateDecode.texture].filter(
              (v) => v != null
            )
          ),
        ]
        check(
          group,
          'late old selection never adopted and retired textures disposed once',
          lateDecode.texture != null &&
            lateDecode.error == null &&
            late.snapshot.observed.environment?.id === selectedTexture &&
            lateIds.every((id) => disposal(late.snapshot, id) === 1) &&
            late.environmentWrites
              .slice(writesBeforeRelease)
              .every((row) => !lateIds.includes(row.id)),
          {
            lateDecode,
            lateIds,
            current: late.snapshot.observed.environment,
            assignments: late.environmentWrites.slice(writesBeforeRelease),
            resources: late.snapshot.resources,
          }
        )
        await tab.evaluate(() => window.__nativeGradient.releaseHDR())
        await tab.evaluate(() => window.__nativeGradient.holdHDR('lobby.hdr'))
        const heldUnmountStart = await snapshot(tab)
        settings = { ...settings, envPreset: 'lobby' }
        await apply(tab, settings)
        await wait(
          tab,
          (start) => {
            const s = window.__nativeGradient.snapshot()
            return (
              s.heldHDR === 1 &&
              s.hdr.length > start &&
              s.hdr.at(-1).response?.status === 200
            )
          },
          heldUnmountStart.hdr.length,
          'Genuine lobby response held before unmount'
        )
        const unmountIndex = (await snapshot(tab)).hdrDecodes.length - 1
        await tab.evaluate(() => window.__nativeGradient.unmount())
        await wait(
          tab,
          () =>
            window.__nativeGradient.snapshot().observed?.meshes.length === 0,
          undefined,
          'Actual gradient unmounted with HDR in flight'
        )
        const removed = await read(tab),
          removedWriteStart = removed.environmentWrites.length
        await tab.evaluate(() => window.__nativeGradient.releaseHDR())
        await wait(
          tab,
          (index) =>
            typeof window.__nativeGradient.snapshot().hdrDecodes[index]
              ?.completed === 'number',
          unmountIndex,
          'Genuine late lobby parse after unmount'
        )
        const unmountedLate = await read(tab),
          removedDecode = unmountedLate.snapshot.hdrDecodes[unmountIndex],
          removedIds = [
            ...new Set(
              [removedDecode.placeholder, removedDecode.texture].filter(
                (v) => v != null
              )
            ),
          ]
        check(
          group,
          'unmounted late result never adopted and disposed once',
          removedDecode.texture != null &&
            removedDecode.error == null &&
            unmountedLate.snapshot.observed.meshes.length === 0 &&
            unmountedLate.snapshot.observed.environment === null &&
            removedIds.every(
              (id) => disposal(unmountedLate.snapshot, id) === 1
            ) &&
            unmountedLate.environmentWrites
              .slice(removedWriteStart)
              .every((row) => !removedIds.includes(row.id)),
          {
            removedDecode,
            assignments:
              unmountedLate.environmentWrites.slice(removedWriteStart),
            resources: unmountedLate.snapshot.resources,
          }
        )
        await tab.evaluate(() => window.__nativeGradient.mount())
        await capture(tab, group, 'environment-remount-after-late', settings)
        const before404 = await snapshot(tab),
          originalBase = before404.requested.canvas.envBasePath
        await tab.evaluate(() => window.__nativeGradient.failHDR())
        await wait(
          tab,
          (start) => {
            const s = window.__nativeGradient.snapshot()
            return (
              s.hdr
                .slice(start)
                .some(
                  (row) =>
                    row.url.includes('/__actual_missing_native_hdr__/') &&
                    row.response?.status === 404
                ) &&
              s.hdrDecodes.some(
                (row) =>
                  row.url.includes('/__actual_missing_native_hdr__/') &&
                  row.error != null
              ) &&
              s.errors.some((row) => row.error.code === 'environment')
            )
          },
          before404.hdr.length,
          'Real HTTP404, actual HDRLoader failure and typed environment callback'
        )
        const failed = await read(tab)
        check(
          group,
          'real missing asset revokes selected texture',
          failed.snapshot.observed.environment === null &&
            failed.snapshot.hdr
              .slice(before404.hdr.length)
              .every((row) =>
                row.url.includes('/__actual_missing_native_hdr__/')
              ),
          failed
        )
        allowExpectedErrors(
          group,
          failed.snapshot,
          before404.errors.length,
          (row) =>
            row.error.code === 'environment' ||
            /__actual_missing_native_hdr__|404|not found/i.test(
              JSON.stringify(row.error)
            ),
          'Deliberate genuine missing HDR HTTP404/loader error'
        )
        // No capture/ready claim is made while the selected environment has failed.
        await tab.evaluate(
          (envBasePath) => window.__nativeGradient.setCanvas({ envBasePath }),
          originalBase
        )
        const recovered = await capture(
          tab,
          group,
          'environment-recovered',
          settings
        )
        check(
          group,
          'genuine environment recovery adopts only live original texture',
          recovered.snapshot.observed.environment != null &&
            disposal(
              recovered.snapshot,
              recovered.snapshot.observed.environment.id
            ) === 0,
          {
            environment: recovered.snapshot.observed.environment,
            hdrDecodes: recovered.snapshot.hdrDecodes,
          }
        )
        group.coverage.push({
          scenario:
            'selected-only city/dawn/lobby; genuine held response then selection change/unmount; late original texture disposal; real 404 and recovery',
          sdkEnvironmentState:
            'not inferred from requested model or Canvas renderer-ready state',
        })
      }
    )

  if (selected.includes('ownership')) {
    await withPage(
      'ownership-held-retirement-callbacks',
      neutral,
      { host: 'owned' },
      async (tab, group) => {
        const available = await tab.evaluate(() => {
          const api = window.__nativeGradient
          const s = api.snapshot()
          return (
            typeof api.holdDisposal === 'function' &&
            typeof api.releaseDisposal === 'function' &&
            typeof api.setCallbacks === 'function' &&
            Array.isArray(s.callbackEvents) &&
            Array.isArray(s.disposalRecords)
          )
        })
        if (!available) {
          blocked(
            group,
            'genuine held-retirement/live-callback fixture seam',
            'Revision4 holdDisposal()/releaseDisposal(), actual native Promise disposalRecords, setCallbacks({listenerTag}) replacing real Canvas callback props, callbackEvents with actual typed state identities, and same-component owned powerPreference updates are required.'
          )
          return
        }
        const first = (
          await capture(tab, group, 'held-retirement-initial', neutral.settings)
        ).snapshot
        const wrapper = await tab.evaluateHandle(
          () => document.querySelector('.stage')?.firstElementChild
        )
        try {
          await tab.evaluate(() =>
            window.__nativeGradient.setCallbacks({ listenerTag: 'A' })
          )
          await wait(
            tab,
            () => {
              const s = window.__nativeGradient.snapshot()
              return s.callbackEvents.some(
                (row) =>
                  row.listenerTag === 'A' &&
                  row.listenerId === s.callbacks.stateListenerId &&
                  row.kind === 'state' &&
                  row.state?.status === 'ready'
              )
            },
            undefined,
            'Actual mounted Canvas delivers its current typed ready state to callback A'
          )
          const a = await snapshot(tab)
          const oldRenderer = renderer(a)
          const retirementStart = a.callbackEvents.length
          const nextPowerPreference =
            a.requested.canvas.powerPreference === 'high-performance'
              ? 'low-power'
              : 'high-performance'
          await tab.evaluate((powerPreference) => {
            const api = window.__nativeGradient
            api.holdDisposal()
            api.setCanvas({ powerPreference })
          }, nextPowerPreference)
          await wait(
            tab,
            ({ oldRendererId, retirementStart }) => {
              const s = window.__nativeGradient.snapshot()
              const native = s.disposalRecords.find(
                (row) => row.rendererId === oldRendererId
              )
              const renderer = s.renderers.find(
                (row) => row.id === oldRendererId
              )
              return (
                s.heldDisposals === 1 &&
                native?.nativeCalled === true &&
                native.nativePromise === true &&
                native.nativeStatus === 'fulfilled' &&
                native.gate === 'held' &&
                native.forwardedStatus === 'pending' &&
                renderer?.disposeCalls === 1 &&
                renderer.disposeSettled === 0 &&
                s.callbackEvents
                  .slice(retirementStart)
                  .some(
                    (row) =>
                      row.listenerTag === 'A' &&
                      row.kind === 'state' &&
                      row.state?.status === 'retiring'
                  )
              )
            },
            { oldRendererId: oldRenderer.id, retirementStart },
            'Actual old native dispose resolves once while its real owner completion remains held'
          )
          const held = await snapshot(tab)
          const oldRetiring = held.callbackEvents
            .slice(retirementStart)
            .find(
              (row) =>
                row.kind === 'state' &&
                row.listenerTag === 'A' &&
                row.state?.status === 'retiring'
            )
          const heldNative = held.disposalRecords.filter(
            (row) => row.rendererId === oldRenderer.id
          )
          check(
            group,
            'genuine native disposal is held after one call while typed owner retirement is live',
            heldNative.length === 1 &&
              heldNative[0].nativeCalled === true &&
              heldNative[0].nativePromise === true &&
              heldNative[0].nativeStatus === 'fulfilled' &&
              heldNative[0].forwardedStatus === 'pending' &&
              held.heldDisposals === 1 &&
              !held.callbackEvents
                .slice(retirementStart)
                .some(
                  (row) =>
                    row.kind === 'state' &&
                    row.state?.status === 'disposed' &&
                    row.state.generation === oldRetiring.state.generation
                ),
            {
              native: heldNative,
              retiring: oldRetiring,
              renderer: held.renderers.find((row) => row.id === oldRenderer.id),
            }
          )
          const beforeSwitch = held.callbackEvents.length
          await tab.evaluate(() =>
            window.__nativeGradient.setCallbacks({ listenerTag: 'B' })
          )
          await wait(
            tab,
            ({ oldRendererId, beforeSwitch }) => {
              const s = window.__nativeGradient.snapshot()
              const native = s.disposalRecords.find(
                (row) => row.rendererId === oldRendererId
              )
              return (
                s.heldDisposals === 1 &&
                native?.gate === 'held' &&
                native.forwardedStatus === 'pending' &&
                s.callbackEvents
                  .slice(beforeSwitch)
                  .some(
                    (row) =>
                      row.listenerTag === 'B' &&
                      row.listenerId === s.callbacks.stateListenerId &&
                      row.kind === 'state' &&
                      typeof row.state?.status === 'string'
                  )
              )
            },
            { oldRendererId: oldRenderer.id, beforeSwitch },
            'Replacement real Canvas callback B receives typed state while old native completion is still held'
          )
          const b = await snapshot(tab)
          const sameWrapperWhileHeld = await wrapper.evaluate((node) =>
            Boolean(
              node?.isConnected &&
                node === document.querySelector('.stage')?.firstElementChild
            )
          )
          check(
            group,
            'callback replacement occurs on the same live Canvas component, not a fixture remount',
            sameWrapperWhileHeld &&
              b.requested.canvas.epoch === first.requested.canvas.epoch &&
              b.disposalRecords.filter(
                (row) => row.rendererId === oldRenderer.id
              ).length === 1 &&
              b.heldDisposals === 1,
            {
              sameWrapperWhileHeld,
              initialEpoch: first.requested.canvas.epoch,
              currentEpoch: b.requested.canvas.epoch,
              actualCallbacksA: a.callbacks,
              actualCallbacksB: b.callbacks,
              actualDelivered: b.callbackEvents.slice(beforeSwitch),
              disposalRecords: b.disposalRecords,
            }
          )
          const afterSwitchIndex = b.callbackEvents.length
          await tab.evaluate(() => window.__nativeGradient.releaseDisposal())
          await wait(
            tab,
            ({ oldRendererId, generation, retirementStart }) => {
              const s = window.__nativeGradient.snapshot()
              const native = s.disposalRecords.find(
                (row) => row.rendererId === oldRendererId
              )
              return (
                s.heldDisposals === 0 &&
                native?.gate === 'released' &&
                native.nativeStatus === 'fulfilled' &&
                native.forwardedStatus === 'fulfilled' &&
                s.renderers.find((row) => row.id === oldRendererId)
                  ?.disposeSettled === 1 &&
                s.callbackEvents
                  .slice(retirementStart)
                  .some(
                    (row) =>
                      row.kind === 'state' &&
                      row.state?.status === 'disposed' &&
                      row.state.generation === generation
                  )
              )
            },
            {
              oldRendererId: oldRenderer.id,
              generation: oldRetiring.state.generation,
              retirementStart,
            },
            'Released genuine native completion delivers the actual old generation disposed state'
          )
          const completed = await snapshot(tab)
          const nativeCompleted = completed.disposalRecords.find(
            (row) => row.rendererId === oldRenderer.id
          )
          const disposed = completed.callbackEvents
            .slice(retirementStart)
            .filter(
              (row) =>
                row.kind === 'state' &&
                row.state?.status === 'disposed' &&
                row.state.generation === oldRetiring.state.generation
            )
          check(
            group,
            'only replacement callback B receives the late old-generation disposed state',
            disposed.length === 1 &&
              disposed[0].listenerTag === 'B' &&
              disposed[0].listenerId === b.callbacks.stateListenerId &&
              disposed[0].at >= nativeCompleted.gateReleasedAt &&
              completed.callbackEvents
                .slice(afterSwitchIndex)
                .every((row) => row.listenerTag === 'B') &&
              completed.disposalRecords.length === 1,
            {
              nativeCompleted,
              retiring: oldRetiring,
              disposed,
              actualCallbacksA: a.callbacks,
              actualCallbacksB: b.callbacks,
              afterSwitch: completed.callbackEvents.slice(afterSwitchIndex),
            }
          )
          const recovered = (
            await capture(
              tab,
              group,
              'held-retirement-new-owner-ready',
              neutral.settings
            )
          ).snapshot
          const newerRenderer = renderer(recovered)
          const oldAfter = recovered.renderers.find(
            (row) => row.id === oldRenderer.id
          )
          const oldHeld = held.renderers.find(
            (row) => row.id === oldRenderer.id
          )
          const sameWrapperAfterRelease = await wrapper.evaluate((node) =>
            Boolean(
              node?.isConnected &&
                node === document.querySelector('.stage')?.firstElementChild
            )
          )
          check(
            group,
            'new owned generation renders healthy while retired renderer remains exactly-once and silent',
            sameWrapperAfterRelease &&
              recovered.requested.canvas.epoch ===
                first.requested.canvas.epoch &&
              newerRenderer.id !== oldRenderer.id &&
              newerRenderer.disposeCalls === 0 &&
              oldAfter.disposeCalls === 1 &&
              oldAfter.disposeSettled === 1 &&
              oldAfter.defaultReturns === oldHeld.defaultReturns &&
              oldAfter.glDraws === oldHeld.glDraws &&
              oldAfter.gpuSubmits === oldHeld.gpuSubmits,
            {
              sameWrapperAfterRelease,
              oldHeld,
              oldAfter,
              newerRenderer,
              callbacks: recovered.callbackEvents,
            }
          )
          actualMesh(group, 'held-retirement recovered', recovered, neutral)
          group.callbackRetirementExpectation = {
            listenerTag: 'B',
            stateListenerId: b.callbacks.stateListenerId,
            errorListenerId: b.callbacks.errorListenerId,
            afterSwitchIndex,
            beforeFinalTeardownIndex: recovered.callbackEvents.length,
            oldRendererId: oldRenderer.id,
            oldDisposedStateId: disposed[0]?.stateId ?? null,
            newRendererId: newerRenderer.id,
          }
          group.coverage.push({
            scenario:
              'Actual same-component owned powerPreference retirement; genuine native dispose Promise held after completion; live callback props A to B; old disposed state only B; fresh healthy owner; final owner teardown also latest B.',
            errorCallbackDispatch:
              'Not exercised: no synthetic error is injected.',
            actualNativeDisposal: nativeCompleted,
            actualDisposedCallbacks: disposed,
          })
        } finally {
          try {
            await tab.evaluate(() => window.__nativeGradient?.releaseDisposal())
          } finally {
            await wrapper.dispose()
          }
        }
      }
    )
    await withPage(
      'ownership-managed',
      neutral,
      { host: 'owned' },
      async (tab, group) => {
        const first = (
          await capture(tab, group, 'managed-before-unmount', neutral.settings)
        ).snapshot
        const owned = mesh(first),
          controls = first.controls.filter((c) => c.disposals === 0)
        await tab.evaluate(() => window.__nativeGradient.unmount())
        await wait(
          tab,
          () =>
            window.__nativeGradient.snapshot().observed?.meshes.length === 0,
          undefined,
          'Actual managed gradient removal'
        )
        const removed = (
          await capture(tab, group, 'managed-removed', neutral.settings, {
            noMesh: true,
          })
        ).snapshot
        check(
          group,
          'managed removal retires mesh/material/geometry once, not Canvas',
          [owned.id, owned.geometry.id, owned.material.id].every(
            (id) => disposal(removed, id) === 1
          ) &&
            controls.every(
              (c) =>
                removed.controls.find((r) => r.id === c.id)?.disposals === 1
            ) &&
            removed.observed.renderer === first.observed.renderer &&
            removed.observed.scene === first.observed.scene &&
            renderer(removed).disposeCalls === 0,
          { before: first, after: removed }
        )
        await tab.evaluate(() => window.__nativeGradient.mount())
        const remounted = (
          await capture(tab, group, 'managed-remounted', neutral.settings)
        ).snapshot
        check(
          group,
          'remount creates one live managed helper set and fresh mesh',
          remounted.observed.meshes.length === 1 &&
            mesh(remounted).id !== owned.id &&
            liveMeshResources(remounted).length === 3 &&
            remounted.controls.filter((c) => c.disposals === 0).length === 1 &&
            renderer(remounted).id === renderer(first).id &&
            renderer(remounted).disposeCalls === 0,
          remounted
        )
        group.coverage.push({
          scenario: 'actual managed unmount/remount exactly once',
        })
        // Revision-2's initial generator has no duplicate/outside-Canvas scenario.
        // A fixture extension must instantiate actual public components, never a
        // fake context or a call to SDK internals. Only use it when actually present.
        const fields = Object.keys(remounted.requested.canvas)
        if (!fields.includes('gradientCount'))
          blocked(
            group,
            'duplicate-managed typed context error',
            'setCanvas({gradientCount:2}) must mount a second actual managed public ShaderGradient in the SAME scene under an isolated real Svelte boundary, preserving the incumbent; snapshot must retain its typed onError.'
          )
        else {
          const start = (await snapshot(tab)).errors.length
          await tab.evaluate(() =>
            window.__nativeGradient.setCanvas({ gradientCount: 2 })
          )
          await wait(
            tab,
            (start) =>
              window.__nativeGradient
                .snapshot()
                .errors.slice(start)
                .some((row) => row.error.code === 'duplicate-managed'),
            start,
            'Actual duplicate-managed typed callback'
          )
          const duplicate = await snapshot(tab)
          check(
            group,
            'duplicate-managed reports typed error without disposing incumbent/renderer',
            duplicate.errors
              .slice(start)
              .some((row) => row.error.code === 'duplicate-managed') &&
              duplicate.observed.meshes.some(
                (m) => m.id === mesh(remounted).id
              ) &&
              renderer(duplicate).disposeCalls === 0 &&
              disposal(duplicate, mesh(remounted).material.id) === 0,
            duplicate
          )
          allowExpectedErrors(
            group,
            duplicate,
            start,
            (row) =>
              row.error.code === 'duplicate-managed' ||
              /only one managed|already.*managed|duplicate-managed/i.test(
                JSON.stringify(row.error)
              ),
            'Deliberate second actual managed Gradient'
          )
          await tab.evaluate(() =>
            window.__nativeGradient.setCanvas({ gradientCount: 1 })
          )
          await capture(tab, group, 'managed-after-duplicate', neutral.settings)
        }
        group.coverage.push({
          scenario:
            'missing-context is isolated in its own page; the actual fixture removes its Canvas branch for that negative case',
        })
      }
    )
    await withPage(
      'ownership-missing-context',
      neutral,
      { host: 'owned', missingContext: true },
      async (tab, group) => {
        const missing = await snapshot(tab)
        if (!Object.hasOwn(missing.requested.canvas, 'missingContext')) {
          blocked(
            group,
            'missing-context typed error',
            'Revision3 setCanvas/query missingContext:true must mount an actual public ShaderGradient outside all Canvas/Threlte contexts in its own real Svelte boundary, retaining its typed onError.'
          )
          return
        }
        check(
          group,
          'actual standalone Gradient reports typed missing-context without acquiring a renderer',
          missing.errors.some((row) => row.error.code === 'missing-context') &&
            missing.observed === null &&
            missing.renderers.length === 0 &&
            missing.hosts.length === 0,
          missing
        )
        allowExpectedErrors(
          group,
          missing,
          0,
          (row) =>
            row.error.code === 'missing-context' ||
            /require.*(?:threlte|canvas)|inside.*canvas|missing-context/i.test(
              JSON.stringify(row.error)
            ),
          'Actual standalone public Gradient outside all native Canvas contexts'
        )
        group.coverage.push({
          scenario:
            'real standalone public Gradient; typed missing-context; zero native renderer acquisition',
        })
      }
    )
    for (const host of ['foreign-classic', 'foreign-common'])
      await withPage(
        'ownership-' + host,
        neutral,
        { host },
        async (tab, group) => {
          const baseline = (
            await capture(
              tab,
              group,
              host + '-initial',
              neutral.externalSettings
            )
          ).snapshot
          const originalHost = (
            await tab.evaluate(() => window.__nativeGradient.hostFacts())
          ).at(-1)
          check(
            group,
            host + ' genuine host starts owning scene state',
            originalHost.activeCameraIsOriginal &&
              originalHost.environmentIsOriginal &&
              originalHost.controlsEnabled &&
              originalHost.rendererDisposeCalls === 0 &&
              baseline.controls.length === 0 &&
              baseline.hdr.length === 0,
            { host: originalHost, observed: baseline.observed }
          )
          let previous = baseline,
            previousRecipe = neutral
          for (const recipe of recipes) {
            await apply(tab, recipe.settings)
            const output = await capture(
                tab,
                group,
                host + '-' + recipe.id,
                recipe.externalSettings
              ),
              state = output.snapshot
            actualMesh(group, host + ':' + recipe.id, state, recipe, {
              classic: host === 'foreign-classic',
              managed: false,
            })
            const facts = (
              await tab.evaluate(() => window.__nativeGradient.hostFacts())
            ).at(-1)
            check(
              group,
              host + ':' + recipe.id + ' host authority/identities untouched',
              facts.renderer === originalHost.renderer &&
                facts.scene === originalHost.scene &&
                facts.activeCamera === originalHost.activeCamera &&
                facts.currentEnvironment === originalHost.currentEnvironment &&
                facts.controls === originalHost.controls &&
                facts.controlsCamera === originalHost.controlsCamera &&
                facts.renderMethod === originalHost.renderMethod &&
                facts.autoRenderTask === originalHost.autoRenderTask &&
                facts.controlsEnabled === originalHost.controlsEnabled &&
                facts.rendererDisposeCalls === 0 &&
                facts.disposeRequests === 0 &&
                state.controls.length === 0 &&
                state.hdr.length === 0 &&
                state.observed.axes.length === 0 &&
                same(
                  state.observed.camera.projection,
                  baseline.observed.camera.projection
                ),
              {
                baseline: originalHost,
                actual: facts,
                observed: state.observed,
              }
            )
            identityCheck(group, host + ':' + recipe.id, previous, state, {
              replacement:
                previousRecipe.shader !== recipe.shader ||
                previousRecipe.type !== recipe.type,
              geometryReplacement:
                previousRecipe.type !== recipe.type ||
                (recipe.type === 'plane' &&
                  (previousRecipe.shader === 'glass') !==
                    (recipe.shader === 'glass')),
            })
            group.coverage.push({
              recipeId: recipe.id,
              material: mesh(state).material.type,
              actualBackend: state.observed.backend,
            })
            previous = state
            previousRecipe = recipe
          }
          for (const [action, value] of [
            ['replaceCamera', 0.75],
            ['replaceEnvironment', undefined],
            ['replaceRender', undefined],
            ['moveControls', 0.35],
          ]) {
            const before = await snapshot(tab)
            await tab.evaluate(
              ({ action, value }) =>
                window.__nativeGradient.hostAction(action, value),
              { action, value }
            )
            const currentSettings = before.requested.gradient
            await capture(tab, group, host + '-' + action, currentSettings)
            const facts = (
              await tab.evaluate(() => window.__nativeGradient.hostFacts())
            ).at(-1)
            check(
              group,
              host + ' live replacement ' + action + ' is current',
              facts.renderer === originalHost.renderer &&
                facts.scene === originalHost.scene &&
                facts.rendererDisposeCalls === 0 &&
                facts.disposeRequests === 0 &&
                facts.controls === originalHost.controls &&
                facts.controlsEnabled === originalHost.controlsEnabled &&
                (action !== 'replaceCamera' ||
                  (facts.activeCamera === facts.replacementCamera &&
                    facts.controlsCamera === facts.replacementCamera)) &&
                (action !== 'replaceEnvironment' ||
                  facts.currentEnvironment === facts.replacementEnvironment) &&
                (action !== 'replaceRender' ||
                  (facts.renderMethod === facts.replacementRender &&
                    facts.newerRenderCalls > 0)),
              facts
            )
          }
          const newer = (
            await tab.evaluate(() => window.__nativeGradient.hostFacts())
          ).at(-1)
          // Managed-looking changes must remain inert in external mode while mesh
          // settings still update. Check actual host facts, not projected settings.
          const edit = {
            ...neutral.settings,
            lightType: 'env',
            envPreset: 'lobby',
            grain: 'on',
            grainBlending: 1,
            toggleAxis: true,
            cAzimuthAngle: 125,
            cPolarAngle: 42,
            cDistance: 3,
            cameraZoom: 7,
            reflection: 0.66,
            uTime: 6.5,
            color1: '#21b8da',
          }
          await apply(tab, edit)
          const edited = (
            await capture(
              tab,
              group,
              host + '-external-managed-looking-edits',
              edit
            )
          ).snapshot
          const afterEdit = (
            await tab.evaluate(() => window.__nativeGradient.hostFacts())
          ).at(-1)
          check(
            group,
            host + ' newer host authority survives external changes',
            [
              'renderer',
              'scene',
              'activeCamera',
              'currentEnvironment',
              'controls',
              'controlsCamera',
              'controlsEnabled',
              'renderMethod',
              'autoRenderTask',
            ].every((key) => afterEdit[key] === newer[key]) &&
              afterEdit.rendererDisposeCalls === 0 &&
              afterEdit.disposeRequests === 0 &&
              afterEdit.newerRenderCalls > newer.newerRenderCalls &&
              edited.hdr.length === 0 &&
              edited.observed.axes.length === 0 &&
              edited.controls.length === 0,
            { newer, afterEdit, observed: edited.observed }
          )
          const nativeOwned = mesh(edited),
            hostResourceIds = edited.resources
              .filter(
                (r) =>
                  r.owner === 'fixture' ||
                  r.owner === 'fixture host environment' ||
                  r.owner === 'fixture replacement environment'
              )
              .map((r) => r.id)
          await tab.evaluate(() => window.__nativeGradient.unmount())
          await wait(
            tab,
            () =>
              window.__nativeGradient.snapshot().observed?.meshes.length === 0,
            undefined,
            'External Gradient removed; host remains mounted'
          )
          await tab.evaluate(() =>
            window.__nativeGradient.hostAction('request')
          )
          const removed = (
            await capture(
              tab,
              group,
              host + '-removed-host-still-draws',
              edit,
              { noMesh: true }
            )
          ).snapshot
          const afterRemoval = (
            await tab.evaluate(() => window.__nativeGradient.hostFacts())
          ).at(-1)
          check(
            group,
            host + ' removal preserves current/live replacement ownership',
            [
              'renderer',
              'scene',
              'activeCamera',
              'currentEnvironment',
              'controls',
              'controlsCamera',
              'controlsEnabled',
              'renderMethod',
              'autoRenderTask',
            ].every((key) => afterRemoval[key] === newer[key]) &&
              afterRemoval.rendererDisposeCalls === 0 &&
              afterRemoval.disposeRequests === 0 &&
              afterRemoval.newerRenderCalls > afterEdit.newerRenderCalls &&
              !afterRemoval.closed &&
              hostResourceIds.every((id) => disposal(removed, id) === 0),
            {
              before: newer,
              after: afterRemoval,
              hostResourceIds,
              resources: removed.resources,
            }
          )
          check(
            group,
            host + ' removal disposes only native owned mesh resources once',
            [
              nativeOwned.id,
              nativeOwned.geometry.id,
              nativeOwned.material.id,
            ].every((id) => disposal(removed, id) === 1),
            { owned: nativeOwned, resources: removed.resources }
          )
          await tab.evaluate(() =>
            window.__nativeGradient.hostAction('moveControls', 0.25)
          )
          const live = (
            await capture(tab, group, host + '-controls-after-unmount', edit, {
              noMesh: true,
            })
          ).snapshot
          check(
            group,
            host + ' host controls remain effective after SDK unmount',
            !same(
              live.observed.camera.position,
              removed.observed.camera.position
            ) &&
              live.observed.camera.id === removed.observed.camera.id &&
              live.observed.environment.id === removed.observed.environment.id,
            { before: removed.observed, after: live.observed }
          )
          const inputCanvas = tab.locator('.stage canvas').first()
          await inputCanvas.scrollIntoViewIfNeeded()
          const inputBox = await inputCanvas.boundingBox()
          if (!inputBox || inputBox.width < 40 || inputBox.height < 40)
            throw new Error(
              'Actual borrowed host canvas unavailable for native controls input'
            )
          await tab.mouse.move(
            inputBox.x + inputBox.width * 0.45,
            inputBox.y + inputBox.height * 0.5
          )
          await tab.mouse.down()
          try {
            await tab.mouse.move(
              inputBox.x + inputBox.width * 0.6,
              inputBox.y + inputBox.height * 0.57,
              { steps: 8 }
            )
          } finally {
            await tab.mouse.up()
          }
          await wait(
            tab,
            (position) =>
              window.__nativeGradient
                .snapshot()
                .observed.camera.position.some(
                  (value, i) => Math.abs(value - position[i]) > 1e-5
                ),
            live.observed.camera.position,
            'Actual borrowed OrbitControls DOM input remains live after SDK removal'
          )
          const input = (
            await capture(
              tab,
              group,
              host + '-real-input-after-unmount',
              edit,
              { noMesh: true }
            )
          ).snapshot
          check(
            group,
            host +
              ' actual host DOM controls retain listeners after SDK unmount',
            input.observed.camera.id === live.observed.camera.id &&
              !same(
                input.observed.camera.position,
                live.observed.camera.position
              ) &&
              hostResourceIds.every((id) => disposal(input, id) === 0),
            {
              before: live.observed.camera,
              after: input.observed.camera,
              hostResourceIds,
              resources: input.resources,
            }
          )
          group.coverage.push({
            scenario:
              'all22 external variants/presets + current/live replacement camera/environment/controls/render authority + actual host output after SDK removal; no borrowed resource disposal',
          })
        }
      )
  }
  report.capability.status = report.capability.cells.some(
    (cell) => cell.available
  )
    ? 'available'
    : 'unavailable'
  const caller = { beforeURL: callerURL, afterURL: page.url() }
  if (caller.beforeURL !== caller.afterURL)
    report.failures.push({
      case: 'caller',
      check: 'Caller page unexpectedly navigated',
      evidence: caller,
    })
  report.observations.caller = caller
  report.status = report.failures.length
    ? 'failed'
    : report.cases.some((group) => group.status !== 'passed') ||
      report.capability.status !== 'available'
    ? 'partial'
    : 'passed'
  return report
}

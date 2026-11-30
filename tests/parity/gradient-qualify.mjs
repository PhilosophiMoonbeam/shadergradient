// Parent-executed qualification of the independently packed modern consumers.
// Import-safe; every helper lives inside the export for CLI .toString transport.
// options: baseURL, framework ('react'|'vue'), backend ('auto'|'webgl2'),
// recipes (the independently observed public Core createParityRecipes array),
// cases (matrix/interaction/environment/ownership), timeoutMs (1000..120000),
// idleMs (500..5000), cycles (2..5). No package preparation or browser launch.
// Interaction includes consecutive paused native drags without camera feedback.
// Ownership includes host-authored saved-controller state and live Fiber scene
// replacement; Tres scene replacement is explicitly outside this API scope.
export async function qualifyGradient(page, options = {}) {
  const report = {
    status: 'partial',
    framework: options?.framework ?? 'react',
    preference: options?.backend ?? 'auto',
    policyId: 'm1.7-common-engine-fixed-phase-2026-11-10-neutral-optics-r2',
    designId: 'm1.7-neutral-optics-r2-2026-11-10',
    checks: [],
    failures: [],
    cases: [],
    capabilities: [],
    originals: [],
    errors: [],
    limitations: [
      'Each invocation exercises one actual framework/browser/profile/backend cell; run both react and vue and independent real GPU/adapter-null-auto profiles.',
      'Forced webgl2 is not automatic fallback. Neither navigator.gpu nor a renderer class is backend evidence. No hardware, Firefox or WebKit claim is made.',
      'Private raw elapsed is unavailable; observed time below is the actual material uniform, never the requested uTime.',
      'Dependency housekeeping RAF is excluded from SDK temporal-work claims; idle observations measure native renders/draws/submissions and selected publications.',
      'Feature composition is not frozen Lab composition or cross-framework pixel parity. Original PNG retention and parent bulk/direct visual adjudication remain required.',
      'Source/View, independent packed type/client/SSR consumers and full canonical acceptance remain separate parent gates.',
    ],
    acceptance: {
      hardwareClaim: false,
      visualReviewRequired: true,
      sourceOnlyIsAcceptance: false,
    },
  }
  const timeoutMs = options?.timeoutMs ?? 30000
  const idleMs = options?.idleMs ?? 500
  const cycles = options?.cycles ?? 3
  const groups = ['matrix', 'interaction', 'environment', 'ownership']
  const selected = options?.cases ?? groups
  const recipes = options?.recipes
  const shaders = ['defaults', 'positionMix', 'cosmic', 'glass']
  const types = ['plane', 'sphere', 'waterPlane']
  const presets = [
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
  const hdrHashes = {
    city: '7afe4c2f9700ee78c7477c53fa355463d7dda1fdede401432d6b5f9ff0a95696',
    dawn: 'ee70fb8c8fb3e34566802191d83b299e179ecc392b97639e6c750f66e161c8e2',
    lobby: '8b73849c956e2d97e7a6cfacbe9396d90a84fcbd9b24327a37a6629150055cca',
  }
  let base
  function errorFact(error, seen = new Set()) {
    if (error === null || typeof error !== 'object')
      return { value: String(error) }
    if (seen.has(error)) return { circular: true }
    seen.add(error)
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
      code: error.code,
      cause:
        error.cause === undefined ? undefined : errorFact(error.cause, seen),
      errors: error.errors
        ? Array.from(error.errors, (e) => errorFact(e, seen))
        : undefined,
      evidence: error.evidence,
    }
  }
  function check(group, name, pass, evidence = null) {
    if (report.checks.length >= 4096)
      throw new Error('Bounded qualification check capacity exceeded')
    const row = {
      case: group.name,
      name,
      status: pass ? 'passed' : 'failed',
      evidence,
    }
    report.checks.push(row)
    group.checks.push(row)
    if (!pass) report.failures.push(row)
    return Boolean(pass)
  }
  function fail(group, name, error) {
    const original = errorFact(error)
    report.errors.push({ case: group.name, phase: name, error: original })
    check(group, name, false, original)
  }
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
  function equal(a, b) {
    return JSON.stringify(a) === JSON.stringify(b)
  }
  function palette(text) {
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
    if (!hsl) throw new Error('Unsupported public recipe color: ' + text)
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
  function linear(v) {
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  try {
    if (!options || typeof options !== 'object' || Array.isArray(options))
      throw new Error('options must be an object')
    if (
      !['react', 'vue'].includes(report.framework) ||
      !['auto', 'webgl2'].includes(report.preference)
    )
      throw new Error('Invalid framework/backend')
    for (const [name, value, min, max] of [
      ['timeoutMs', timeoutMs, 1000, 120000],
      ['idleMs', idleMs, 500, 5000],
      ['cycles', cycles, 2, 5],
    ])
      if (!Number.isInteger(value) || value < min || value > max)
        throw new Error(name + ' must be an integer in ' + min + '..' + max)
    if (
      !Array.isArray(selected) ||
      !selected.length ||
      selected.length > 4 ||
      new Set(selected).size !== selected.length ||
      selected.some((v) => !groups.includes(v))
    )
      throw new Error(
        'cases must uniquely select matrix/interaction/environment/ownership'
      )
    const baseURL = options.baseURL ?? page.url()
    if (typeof baseURL !== 'string' || baseURL.length > 4096)
      throw new Error('Bounded HTTP(S) baseURL required')
    base = new URL(baseURL)
    if (!['http:', 'https:'].includes(base.protocol))
      throw new Error('Real independent consumer HTTP(S) server required')
    const ids = [
      ...presets.map((v) => 'preset:' + v),
      ...shaders.flatMap((s) => types.map((t) => 'variant:' + s + ':' + t)),
    ].sort()
    if (
      !Array.isArray(recipes) ||
      recipes.length !== 22 ||
      !equal(recipes.map((r) => r?.id).sort(), ids)
    )
      throw new Error(
        'recipes must contain the exact independently observed 10 public Core presets and 12 variant records; no regeneration/fallback'
      )
    if (JSON.stringify(recipes).length > 1024 * 1024)
      throw new Error(
        'Public recipe metadata exceeds the 1 MiB transport bound'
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
        recipe.shader !== s.shader ||
        recipe.type !== s.type ||
        !shaders.includes(s.shader) ||
        !types.includes(s.type) ||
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
        !equal(c.viewport, { width: 512, height: 512, dpr: 1 }) ||
        typeof recipe.query !== 'string'
      )
        throw new Error('Not a frozen public Core recipe: ' + recipe.id)
      for (const key of ['color1', 'color2', 'color3'])
        if (
          !palette(s[key]).every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
        )
          throw new Error('Invalid recipe palette: ' + recipe.id)
    }
  } catch (error) {
    report.status = 'failed'
    report.failures.push({ case: 'options', error: errorFact(error) })
    return report
  }
  const neutral = recipes.find((r) => r.id === 'variant:defaults:plane')
  const context = page.context(),
    callerURL = page.url()
  let browserVersion = null
  try {
    browserVersion = context.browser()?.version() ?? null
  } catch (error) {
    report.errors.push({
      phase: 'browser-version observation',
      error: errorFact(error),
    })
  }

  // Transparent observations only. The original adapter, response and errors
  // remain authoritative; no request is substituted and no extra HDR is fetched.
  function installObservation() {
    const q = {
      adapters: [],
      adapterErrors: [],
      hdrResponses: [],
      pageErrors: [],
      pending: new Set(),
      restores: [],
    }
    function serialize(error, seen = new Set()) {
      if (error === null || typeof error !== 'object')
        return { value: String(error) }
      if (seen.has(error)) return { circular: true }
      seen.add(error)
      return {
        name: error.name,
        message: error.message,
        stack: error.stack,
        code: error.code,
        cause:
          error.cause === undefined ? undefined : serialize(error.cause, seen),
        errors: error.errors
          ? Array.from(error.errors, (e) => serialize(e, seen))
          : undefined,
      }
    }
    function forward(target, key, make) {
      const descriptor = Object.getOwnPropertyDescriptor(target, key),
        original = target[key],
        wrapper = make(original)
      Object.defineProperty(target, key, {
        configurable: true,
        writable: true,
        value: wrapper,
      })
      q.restores.push(() => {
        if (target[key] !== wrapper) return
        if (descriptor) Object.defineProperty(target, key, descriptor)
        else delete target[key]
      })
    }
    function observe(promise) {
      q.pending.add(promise)
      void promise.then(
        () => q.pending.delete(promise),
        (error) => {
          q.pageErrors.push(serialize(error))
          q.pending.delete(promise)
        }
      )
    }
    if (navigator.gpu)
      forward(
        navigator.gpu,
        'requestAdapter',
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args)
            observe(
              Promise.resolve(result).then(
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
                (error) => {
                  q.adapterErrors.push(serialize(error))
                }
              )
            )
            return result
          }
      )
    forward(
      window,
      'fetch',
      (original) =>
        function (...args) {
          const input = args[0],
            url =
              typeof input === 'string' ? input : input?.url ?? String(input)
          const result = Reflect.apply(original, this, args)
          if (/\.hdr(?:[?#]|$)/i.test(url))
            observe(
              Promise.resolve(result).then(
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
                      new Uint8Array(
                        await crypto.subtle.digest('SHA-256', bytes)
                      )
                    )
                      .map((v) => v.toString(16).padStart(2, '0'))
                      .join('')
                  } catch (error) {
                    row.error = serialize(error)
                  }
                },
                (error) => {
                  q.hdrResponses.push({
                    requestedURL: url,
                    error: serialize(error),
                  })
                }
              )
            )
          return result
        }
    )
    const onError = (event) =>
      q.pageErrors.push(serialize(event.error ?? event.message))
    const onRejection = (event) => q.pageErrors.push(serialize(event.reason))
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    q.restores.push(
      () => window.removeEventListener('error', onError),
      () => window.removeEventListener('unhandledrejection', onRejection)
    )
    q.read = () => ({
      adapters: q.adapters,
      adapterErrors: q.adapterErrors,
      hdrResponses: q.hdrResponses,
      pageErrors: q.pageErrors,
    })
    q.teardown = async () => {
      await Promise.allSettled([...q.pending])
      const facts = q.read()
      for (const restore of q.restores.reverse()) restore()
      delete window.__gradientQualification
      return facts
    }
    Object.defineProperty(window, '__gradientQualification', {
      configurable: true,
      value: q,
    })
  }
  async function snapshot(tab) {
    return tab.evaluate(() => window.__gradientFeature?.snapshot() ?? null)
  }
  async function observation(tab) {
    return tab.evaluate(() => window.__gradientQualification.read())
  }
  async function wait(tab, predicate, label, refreshHDR = false) {
    const deadline = Date.now() + timeoutMs
    let last
    do {
      if (refreshHDR) await operation(tab, 'refreshHDR')
      last = await snapshot(tab)
      if (predicate(last)) return last
      await new Promise((resolve) => setTimeout(resolve, 25))
    } while (Date.now() < deadline)
    const error = new Error('Timed out observing ' + label)
    error.evidence = last
    throw error
  }
  function mesh(s) {
    return s?.observed?.meshes?.[0]
  }
  function uniforms(s) {
    return mesh(s)?.material?.uniforms
  }
  function time(s) {
    return uniforms(s)?.values?.uTime
  }
  function renderer(s) {
    return s?.native?.renderers?.find(
      (r) => r.id === s.native.current?.renderer
    )
  }
  function disposal(s, id) {
    return s?.observed?.resources?.find((r) => r.id === id)?.disposeEvents
  }
  async function operation(tab, name, value) {
    return tab.evaluate(
      async ({ name, value }) => {
        const api = window.__gradientFeature
        if (typeof api?.[name] !== 'function')
          throw new Error('Missing agreed __gradientFeature operation: ' + name)
        return await api[name](value)
      },
      { name, value }
    )
  }
  function synchronized(s, settings) {
    const m = mesh(s),
      v = uniforms(s)?.values
    if (!m || !v || s.observed.meshes.length !== 1) return false
    const geometry = m.geometry.parameters
    const geometryMatches =
      settings.type === 'sphere'
        ? m.geometry.type === 'IcosahedronGeometry' &&
          geometry.radius === 1 &&
          geometry.detail === 64
        : m.geometry.type === 'PlaneGeometry' &&
          geometry.widthSegments ===
            (settings.type === 'waterPlane' || settings.shader === 'glass'
              ? 192
              : 1) &&
          geometry.heightSegments === 192
    return (
      geometryMatches &&
      same(m.material.roughness, 1 - settings.reflection) &&
      m.material.wireframe === settings.wireframe &&
      [
        ['uSpeed', 'uSpeed'],
        ['uNoiseDensity', 'uDensity'],
        ['uNoiseStrength', 'uStrength'],
        ['uFrequency', 'uFrequency'],
        ['uAmplitude', 'uAmplitude'],
      ].every(([slot, key]) => same(v[slot], settings[key])) &&
      [1, 2, 3].every((i) =>
        same(
          ['r', 'g', 'b'].map((c) => v['uC' + i + c]),
          palette(settings['color' + i])
        )
      ) &&
      same(m.position, [
        settings.positionX,
        settings.positionY,
        settings.positionZ,
      ]) &&
      same(m.rotation, [
        ...[settings.rotationX, settings.rotationY, settings.rotationZ].map(
          (v) => (v * Math.PI) / 180
        ),
        'XYZ',
      ])
    )
  }
  async function apply(tab, settings, canvas = null) {
    if (canvas) await operation(tab, 'setCanvas', canvas)
    await operation(tab, 'setGradient', {
      control: 'props',
      urlString: '',
      ...settings,
    })
    return wait(
      tab,
      (s) => synchronized(s, settings),
      'actual mesh/geometry/scalar/palette/transform synchronization'
    )
  }
  async function ready(tab, external = false) {
    return wait(
      tab,
      (s) => {
        const r = renderer(s),
          state = s?.observed?.rendererState,
          env = s?.observed?.environmentState
        return (
          s?.schemaVersion === 1 &&
          s.framework === report.framework &&
          r?.initialized &&
          ['webgpu', 'webgl2'].includes(r.liveBackend) &&
          r.actualBackend === r.liveBackend &&
          r.disposeCalls === 0 &&
          ['initialized', 'ready'].includes(state?.status) &&
          state.backend === r.liveBackend &&
          (external || ['disabled', 'ready'].includes(env?.status))
        )
      },
      'public renderer/environment health and actual initialized native backend'
    )
  }
  async function boundaries(tab, count = 3) {
    await operation(tab, 'frameBoundaries', count)
  }
  async function pointer(tab, button, perform) {
    await tab.mouse.down({ button })
    const failures = []
    try {
      await perform()
    } catch (error) {
      failures.push(error)
    }
    try {
      await tab.mouse.up({ button })
    } catch (error) {
      failures.push(error)
    }
    if (failures.length)
      throw new AggregateError(
        failures,
        'Actual pointer interaction/release failed'
      )
  }
  async function quiet(tab) {
    let previous,
      consecutive = 0
    const deadline = Date.now() + timeoutMs
    do {
      await boundaries(tab)
      const s = await snapshot(tab)
      const signature = JSON.stringify([
        s?.native?.metrics?.renderCalls,
        s?.native?.metrics?.renderReturns,
        s?.native?.metrics?.submitted,
        s?.native?.metrics?.glDraws,
        s?.observed?.frame?.sequence,
        time(s),
      ])
      consecutive = signature === previous ? consecutive + 1 : 0
      previous = signature
      if (consecutive >= 2) return s
    } while (Date.now() < deadline)
    throw new Error(
      'Actual final/native work did not settle without temporal demand'
    )
  }
  async function idle(tab, group, label) {
    const before = await quiet(tab)
    await tab.evaluate(
      (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      idleMs
    )
    const after = await snapshot(tab)
    const keys = [
      'renderCalls',
      'renderReturns',
      'renderThrows',
      'submitted',
      'glDraws',
      'glClears',
      'workTicks',
      'completed',
    ]
    check(
      group,
      label +
        ' no temporal uniforms/native work/selected copies during bounded idle',
      same(time(before), time(after)) &&
        keys.every(
          (key) => before.native.metrics[key] === after.native.metrics[key]
        ) &&
        before.observed.frame?.sequence === after.observed.frame?.sequence,
      {
        durationMs: idleMs,
        before: {
          time: time(before),
          metrics: before.native.metrics,
          frame: before.observed.frame,
        },
        after: {
          time: time(after),
          metrics: after.native.metrics,
          frame: after.observed.frame,
        },
      }
    )
    return after
  }
  function identity(
    group,
    label,
    a,
    b,
    { variant = false, geometry = false } = {}
  ) {
    const x = mesh(a),
      y = mesh(b)
    if (!x || !y) {
      check(group, label + ' observable identities', false, {
        before: x,
        after: y,
      })
      return
    }
    check(
      group,
      label + ' stable real mesh/scene/renderer/camera',
      x.id === y.id &&
        a.native.current.renderer === b.native.current.renderer &&
        a.native.current.scene === b.native.current.scene &&
        a.observed.camera?.id === b.observed.camera?.id,
      {
        before: {
          mesh: x.id,
          renderer: a.native.current.renderer,
          scene: a.native.current.scene,
          camera: a.observed.camera?.id,
        },
        after: {
          mesh: y.id,
          renderer: b.native.current.renderer,
          scene: b.native.current.scene,
          camera: b.observed.camera?.id,
        },
      }
    )
    check(
      group,
      label + ' material/slot identities and final retirement',
      variant
        ? x.material.id !== y.material.id &&
            disposal(b, x.material.id) === 1 &&
            disposal(b, y.material.id) === 0
        : x.material.id === y.material.id &&
            uniforms(a)?.id === uniforms(b)?.id &&
            equal(uniforms(a)?.slots, uniforms(b)?.slots) &&
            disposal(b, y.material.id) === 0,
      {
        before: x.material.id,
        after: y.material.id,
        beforeUniforms: uniforms(a),
        afterUniforms: uniforms(b),
        retired: disposal(b, x.material.id),
      }
    )
    check(
      group,
      label + ' geometry identity/retirement',
      geometry
        ? x.geometry.id !== y.geometry.id &&
            disposal(b, x.geometry.id) === 1 &&
            disposal(b, y.geometry.id) === 0
        : x.geometry.id === y.geometry.id && disposal(b, y.geometry.id) === 0,
      {
        before: x.geometry,
        after: y.geometry,
        retired: disposal(b, x.geometry.id),
      }
    )
    check(
      group,
      label + ' opaque fixture sibling unchanged',
      equal(a.native.current.sibling, b.native.current.sibling),
      { before: a.native.current.sibling, after: b.native.current.sibling }
    )
  }
  function projection(group, label, s, fov, aspect) {
    const c = s.observed.camera,
      constants = s.constants
    const isGPU = c?.coordinateSystem === constants?.WebGPUCoordinateSystem,
      isGL = c?.coordinateSystem === constants?.WebGLCoordinateSystem
    const matrix = Array(16).fill(0),
      scale = c?.zoom / Math.tan((fov * Math.PI) / 360)
    matrix[0] = scale / aspect
    matrix[5] = scale
    matrix[11] = -1
    matrix[10] = isGPU
      ? -c.far / (c.far - c.near)
      : -(c.far + c.near) / (c.far - c.near)
    matrix[14] = isGPU
      ? (-c.far * c.near) / (c.far - c.near)
      : (-2 * c.far * c.near) / (c.far - c.near)
    check(
      group,
      label + ' actual public-coordinate-system FOV/aspect/projection',
      (isGPU || isGL) &&
        same(c.fov, fov) &&
        same(c.aspect, aspect) &&
        same(c.projectionMatrix, matrix, 1e-5),
      { actual: c, constants, expected: matrix }
    )
  }
  function camera(group, label, s, settings, fov = 45, aspect = 1) {
    const c = s.observed.camera
    const distance =
      settings.zoomOut || settings.type === 'sphere' ? 14 : settings.cDistance
    const zoom =
      settings.type === 'sphere'
        ? settings.zoomOut
          ? 5
          : settings.cameraZoom
        : 1
    const azimuth = (settings.cAzimuthAngle * Math.PI) / 180,
      polar = Math.max(
        1e-6,
        Math.min(Math.PI - 1e-6, (settings.cPolarAngle * Math.PI) / 180)
      )
    const position = [
      distance * Math.sin(polar) * Math.sin(azimuth),
      distance * Math.cos(polar),
      distance * Math.sin(polar) * Math.cos(azimuth),
    ]
    check(
      group,
      label + ' actual camera spherical pose and zoom',
      same(c?.position, position, 1e-5) && same(c?.zoom, zoom),
      { actual: c, expected: { position, zoom } }
    )
    projection(group, label, s, fov, aspect)
  }
  function actual(
    group,
    label,
    s,
    settings,
    expectedTime,
    geometryRecipe = null,
    managed = true
  ) {
    const m = mesh(s),
      u = uniforms(s),
      v = u?.values
    if (
      !check(
        group,
        label + ' one actual visible node-material gradient mesh',
        s.observed.meshes.length === 1 &&
          m?.visible &&
          m.material.type === 'MeshPhysicalNodeMaterial',
        m
      )
    )
      return
    const args =
        geometryRecipe?.args ??
        (settings.type === 'sphere'
          ? [1, 64]
          : [
              10,
              10,
              settings.type === 'waterPlane' || settings.shader === 'glass'
                ? 192
                : 1,
              192,
            ]),
      p = m.geometry.parameters
    check(
      group,
      label + ' actual canonical geometry parameters',
      settings.type === 'sphere'
        ? m.geometry.type === 'IcosahedronGeometry' &&
            p.radius === args[0] &&
            p.detail === args[1]
        : m.geometry.type === 'PlaneGeometry' &&
            p.width === args[0] &&
            p.height === args[1] &&
            p.widthSegments === args[2] &&
            p.heightSegments === args[3],
      m.geometry
    )
    check(
      group,
      label + ' actual transform/material/scalar settings',
      same(m.position, [
        settings.positionX,
        settings.positionY,
        settings.positionZ,
      ]) &&
        same(m.rotation, [
          ...[settings.rotationX, settings.rotationY, settings.rotationZ].map(
            (v) => (v * Math.PI) / 180
          ),
          'XYZ',
        ]) &&
        same(m.material.roughness, 1 - settings.reflection) &&
        m.material.wireframe === settings.wireframe &&
        [
          ['uSpeed', 'uSpeed'],
          ['uNoiseDensity', 'uDensity'],
          ['uNoiseStrength', 'uStrength'],
          ['uFrequency', 'uFrequency'],
          ['uAmplitude', 'uAmplitude'],
        ].every(([slot, key]) => same(v?.[slot], settings[key])),
      { mesh: m, uniforms: u }
    )
    check(
      group,
      label + ' actual resolved time, not requested raw elapsed',
      same(v?.uTime, expectedTime) && s.observed.rawElapsed === null,
      {
        observedUniform: v?.uTime,
        expectedResolvedTime: expectedTime,
        rawElapsed: s.observed.rawElapsed,
      }
    )
    const validLoop =
      settings.loop === 'on' &&
      Number.isFinite(settings.loopDuration) &&
      settings.loopDuration > 0
    check(
      group,
      label + ' actual stable loop slots',
      v?.uLoop === Number(validLoop) &&
        same(v?.uLoopDuration, validLoop ? settings.loopDuration : 5),
      { uLoop: v?.uLoop, uLoopDuration: v?.uLoopDuration }
    )
    check(
      group,
      label + ' actual scalar/vector slot alias identities',
      u &&
        ['1', '2', '3'].every(
          (n, i) =>
            equal(
              u.scalarRGB?.[i],
              ['r', 'g', 'b'].map((c) => u.slots['uC' + n + c])
            ) && u.vectorRGB?.[i] === u.slots['uColor' + n]
        ),
      u
    )
    for (let i = 1; i <= 3; i++) {
      const channels = palette(settings['color' + i])
      check(
        group,
        label + ' actual encoded/linear palette ' + i,
        same(
          ['r', 'g', 'b'].map((c) => v?.['uC' + i + c]),
          channels
        ) &&
          same(
            v?.['uColor' + i],
            settings.shader === 'glass' ? channels.map(linear) : channels
          ),
        {
          authored: settings['color' + i],
          scalar: ['r', 'g', 'b'].map((c) => v?.['uC' + i + c]),
          vector: v?.['uColor' + i],
          expected: channels,
        }
      )
    }
    check(
      group,
      label + ' actual physical material optics',
      m.material.side === 2 &&
        same(m.material.metalness, settings.shader === 'glass' ? 0 : 0.2) &&
        (settings.shader !== 'glass' ||
          (m.material.transparent === false &&
            m.material.opacity === 1 &&
            m.material.transmission === 1 &&
            m.material.thickness === 0.6 &&
            m.material.ior === 1.5)),
      m.material
    )
    if (managed) camera(group, label, s, settings)
  }
  async function capture(
    tab,
    group,
    label,
    settings,
    recipe = null,
    external = false
  ) {
    if (report.originals.length >= 256)
      throw new Error('Bounded original PNG capacity exceeded')
    await ready(tab, external)
    const before = await snapshot(tab),
      old = renderer(before)
    const image = await tab.evaluate(
      ({ label, timeoutMs, external }) =>
        window.__gradientFeature[external ? 'captureHost' : 'capture'](
          label,
          timeoutMs
        ),
      { label, timeoutMs, external }
    )
    const completion = image.completion
    // Retain the original before any later observation/check can fail.
    const entry = {
      case: group.name,
      label,
      png: image.png,
      completion,
      observed: image.observed,
      provenance: {
        framework: report.framework,
        preference: report.preference,
        browserVersion,
        policyId: report.policyId,
        designId: report.designId,
        recipe,
        requestedSettings: { ...settings },
        actualBackend: completion.backend,
        rendererIdentity: completion.renderer,
        publicRendererState: image.observed.rendererState,
        publicEnvironmentState: image.observed.environmentState,
        nativeAtCapture: {
          renderCalls: completion.renderCalls,
          renderReturns: completion.renderReturns,
          submitted: completion.submitted,
          glDraws: completion.glDraws,
          glClears: completion.glClears,
        },
        rawElapsed: null,
        actualResolvedUniformTime:
          image.observed.meshes[0]?.material?.uniforms?.values?.uTime ?? null,
        actualCamera: image.observed.camera,
        actualSize: image.observed.size,
        output: image.observed.output,
        sourceFrame: false,
        canonicalComposition: false,
        boundary: external
          ? 'Synchronous copy inside genuine caller-owned host selected-final completion; no SDK publication or ready claim'
          : 'Synchronous copy inside real public subscribeAfterRender loan, after selected final output',
      },
    }
    report.originals.push(entry)
    await ready(tab, external)
    if (!external)
      await wait(
        tab,
        (s) => s?.observed?.rendererState?.status === 'ready',
        'real public ready transition after selected output'
      )
    const after = await snapshot(tab),
      native = renderer(after)
    const pixels = await tab.evaluate(async (label) => {
      const image = window.__gradientFeature.image(label),
        data = image.data
      if (
        !Array.isArray(data) ||
        data.length !== image.width * image.height * 4
      )
        throw new Error('Original selected-frame RGBA shape mismatch')
      const raw = Uint8Array.from(data)
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', raw))
      )
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
      const bytes = Uint8Array.from(atob(image.png.split(',')[1]), (c) =>
          c.charCodeAt(0)
        ),
        header = new DataView(bytes.buffer)
      return {
        width: image.width,
        height: image.height,
        rgbaSHA256: hash,
        pngSignature: Array.from(bytes.slice(0, 8)),
        pngWidth: header.getUint32(16),
        pngHeight: header.getUint32(20),
        frame: image.completion,
      }
    }, label)
    let evidence = await observation(tab)
    if (!external && image.observed.environmentState?.status === 'ready') {
      const load = image.observed.hdrLoads.findLast(
        (row) =>
          row.texture === image.observed.environment?.id &&
          row.completed !== null &&
          !row.error
      )
      let response = null
      if (load) {
        const url = new URL(load.url, base),
          deadline = Date.now() + timeoutMs
        do {
          evidence = await observation(tab)
          response = evidence.hdrResponses.findLast(
            (row) => new URL(row.requestedURL, base).href === url.href
          )
          if (response?.sha256 || response?.error) break
          await new Promise((resolve) => setTimeout(resolve, 25))
        } while (Date.now() < deadline)
        const name = url.pathname
          .split('/')
          .at(-1)
          .replace(/\.hdr$/, '')
        check(
          group,
          label +
            ' original selected HDR provenance matches actual response and frozen bytes',
          response?.status === 200 &&
            response.ok === true &&
            response.radiance === true &&
            response.sha256 === hdrHashes[name] &&
            response.error === null,
          {
            actualLoad: load,
            actualEnvironment: image.observed.environment,
            response,
            expectedSHA256: hdrHashes[name],
          }
        )
      } else {
        check(
          group,
          label +
            ' actual ready HDR has original decoded texture ownership evidence',
          false,
          {
            environment: image.observed.environment,
            loads: image.observed.hdrLoads,
          }
        )
      }
      entry.provenance.selectedHDR = { load, response }
    }
    entry.pixels = pixels
    Object.assign(entry.provenance, {
      publicArtifactIdentity: after.native.versions,
      generatorSha256: after.native.generatorSha256,
      hdrResponses: evidence.hdrResponses,
      adapters: evidence.adapters,
    })
    check(
      group,
      label +
        ' fresh authorized healthy selected final frame and native GPU/GL work',
      completion.origin ===
        (external
          ? 'host selected final path returned'
          : 'public subscribeAfterRender loan') &&
        completion.sequence > (before.observed.frame?.sequence ?? 0) &&
        completion.renderer === old.id &&
        native.id === old.id &&
        native.disposeCalls === 0 &&
        completion.backend === native.liveBackend &&
        completion.renderReturns > old.renderReturns &&
        (native.liveBackend === 'webgpu'
          ? completion.submitted > old.submitted
          : completion.glDraws > old.glDraws ||
            completion.glClears > old.glClears) &&
        completion.stateGeneration ===
          image.observed.rendererState?.generation &&
        ['disabled', 'ready'].includes(
          image.observed.environmentState?.status
        ) &&
        ['initialized', 'ready'].includes(image.observed.rendererState?.status),
      {
        before: {
          renderer: old.id,
          returns: old.renderReturns,
          submitted: old.submitted,
          glDraws: old.glDraws,
          glClears: old.glClears,
          frame: before.observed.frame,
        },
        completion,
        publicState: image.observed.rendererState,
        environment: image.observed.environmentState,
      }
    )
    check(
      group,
      label + ' original PNG/IHDR/raster identity',
      equal(pixels.pngSignature, [137, 80, 78, 71, 13, 10, 26, 10]) &&
        pixels.pngWidth === image.width &&
        pixels.pngHeight === image.height &&
        completion.width === image.width &&
        completion.height === image.height &&
        equal(pixels.frame, completion),
      pixels
    )
    if (recipe)
      check(
        group,
        label + ' exact independently supplied recipe provenance',
        equal(completion.recipe, recipe),
        { expectedId: recipe.id, capturedRecipe: completion.recipe }
      )
    return { image, snapshot: after, entry }
  }
  async function difference(tab, a, b, region = null) {
    return tab.evaluate(
      ({ a, b, region }) =>
        window.__gradientFeature.difference(a, b, region ?? undefined),
      { a, b, region }
    )
  }
  async function causal(tab, group, recipe, initial) {
    const handle = await tab.evaluateHandle(() => {
      const api = window.__gradientFeature,
        id = api.snapshot().observed.meshes[0]?.id
      let found
      api.raw.current.scene.traverse((object) => {
        if (object.isMesh && api.raw.identify(object) === id) found = object
      })
      if (!found)
        throw new Error('Actual observed Gradient Mesh identity is unavailable')
      return found
    })
    let visible
    const failures = []
    try {
      visible = await handle.evaluate((object) => {
        const value = object.visible
        object.visible = false
        window.__gradientFeature.invalidate()
        return value
      })
      const hidden = await capture(
        tab,
        group,
        recipe.id + ':hidden',
        recipe.settings
      )
      hidden.entry.provenance.diagnostic = {
        actualMeshVisible: false,
        canonicalRecord: false,
      }
      const visibility = await difference(
        tab,
        initial.entry.label,
        hidden.entry.label
      )
      check(
        group,
        recipe.id +
          ' actual Gradient contributes visible pixels, not only backdrop',
        visibility.changedPixels > 0,
        visibility
      )
    } catch (error) {
      failures.push(error)
    } finally {
      try {
        if (visible !== undefined)
          await handle.evaluate((object, value) => {
            object.visible = value
            window.__gradientFeature.invalidate()
          }, visible)
      } catch (error) {
        failures.push(error)
      }
      try {
        await handle.dispose()
      } catch (error) {
        failures.push(error)
      }
    }
    if (failures.length)
      throw new AggregateError(
        failures,
        'Actual mesh visibility intervention/restoration failed'
      )
    const edited = {
      ...recipe.settings,
      color1: '#12a4e8',
      color2: '#f13b65',
      color3: '#4bd21c',
    }
    await apply(tab, edited)
    const changed = await capture(tab, group, recipe.id + ':palette', edited)
    const delta = await difference(
      tab,
      initial.entry.label,
      changed.entry.label
    )
    check(
      group,
      recipe.id + ' causal public palette changes actual final raster',
      delta.changedPixels > 0,
      delta
    )
    identity(group, recipe.id + ':palette', initial.snapshot, changed.snapshot)
    actual(
      group,
      recipe.id + ':palette',
      changed.snapshot,
      edited,
      2.5,
      recipe.geometry
    )
    await apply(tab, recipe.settings)
  }
  async function capability(tab, group) {
    const s = await ready(tab, group.external),
      r = renderer(s),
      q = await observation(tab)
    const selectedBackend = r.liveBackend
    const row = {
      case: group.name,
      framework: report.framework,
      preference: report.preference,
      actualBackend: selectedBackend,
      initializedBackend: r.actualBackend,
      publicState: s.observed.rendererState,
      adapters: q.adapters,
      adapterErrors: q.adapterErrors,
      nativeSubmissions: r.submitted,
      nativeGLDraws: r.glDraws,
      browserVersion,
      hardwareClaim: false,
      automaticFallbackObserved:
        report.preference === 'auto' &&
        selectedBackend === 'webgl2' &&
        q.adapters.some((a) => a === null),
      webGPUObserved: selectedBackend === 'webgpu' && r.submitted > 0,
      forcedGLObserved:
        report.preference === 'webgl2' &&
        selectedBackend === 'webgl2' &&
        r.glDraws > 0,
    }
    report.capabilities.push(row)
    check(
      group,
      'actual selected backend, not requested preference or constructor',
      r.initialized &&
        r.actualBackend === selectedBackend &&
        s.observed.rendererState.backend === selectedBackend &&
        (selectedBackend === 'webgpu' ? r.submitted > 0 : r.glDraws > 0) &&
        (report.preference !== 'webgl2' || selectedBackend === 'webgl2'),
      row
    )
  }
  async function nativeHostError(tab, group, phase) {
    const before = await snapshot(tab)
    for (const mode of ['return', 'throw']) {
      const result = await tab.evaluate(
        ({ mode, timeoutMs }) =>
          window.__gradientFeature.injectNativeHostError(mode, timeoutMs),
        { mode, timeoutMs }
      )
      if (!result.supported) {
        report.capabilities.push({
          case: group.name,
          feature: 'genuine native renderer.onError across scene replacement',
          phase,
          status: 'capability-unavailable',
          actualBackend: renderer(before).liveBackend,
          reason: result.reason,
        })
        check(
          group,
          phase + ' native onError unavailable only on actual common WebGL',
          renderer(before).liveBackend === 'webgl2',
          result
        )
        return
      }
      const row = result.calls[0]
      check(
        group,
        phase +
          ' real native validation forwards original host receiver/payload and exact ' +
          mode,
        result.nativeEvents === 1 &&
          result.calls.length === 1 &&
          result.outerCalls === 1 &&
          result.outerReceiver &&
          row.receiver &&
          row.nativeError &&
          row.api === 'WebGPU' &&
          /Validation/.test(row.type) &&
          row.originalReturned &&
          row.exactOuterPayload &&
          (mode === 'return'
            ? row.exactOuterReturn &&
              row.exactSDKCause &&
              result.windowErrors.length === 0
            : row.exactOuterThrow &&
              result.windowErrors.length === 1 &&
              result.windowErrors[0].exactNativeThrow),
        result
      )
      // Only the browser event carrying the identical native GPU error thrown
      // by the real host callback can authorize a deliberate exception.
      for (const error of result.windowErrors) {
        if (!error.exactNativeThrow) continue
        group.nativeHostThrows ??= []
        group.nativeHostThrows.push(error)
      }
    }
  }
  async function withPage(
    name,
    run,
    {
      host = 'owned',
      scenario = 'normal',
      external = false,
      initialize = true,
    } = {}
  ) {
    const group = {
      name,
      host,
      external,
      checks: [],
      errors: [],
      coverage: [],
      status: 'partial',
      teardown: null,
    }
    report.cases.push(group)
    let tab, beforeTeardown
    const consoleEvents = [],
      pageErrors = []
    try {
      tab = await context.newPage()
      tab.setDefaultTimeout(timeoutMs)
      tab.on('console', (message) => {
        if (['error', 'warning'].includes(message.type()))
          consoleEvents.push({
            type: message.type(),
            text: message.text(),
            location: message.location(),
          })
      })
      tab.on('pageerror', (error) => pageErrors.push(errorFact(error)))
      await tab.addInitScript(installObservation)
      await tab.setViewportSize({ width: 1000, height: 900 })
      await tab.emulateMedia({ reducedMotion: 'no-preference' })
      const url = new URL(base)
      for (const [key, value] of Object.entries({
        framework: report.framework,
        backend: report.preference,
        host,
        scenario,
        width: 512,
        height: 512,
        pixelDensity: 1,
        active: false,
        respectReducedMotion: false,
        lazyLoad: false,
      }))
        url.searchParams.set(key, String(value))
      const response = await tab.goto(url.href, {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      })
      const status = response?.status() ?? null
      if (status === null || status < 200 || status >= 300) {
        let body = null,
          bodyError = null
        if (response) {
          try {
            body = await response.text()
          } catch (error) {
            bodyError = error
          }
        }
        group.httpFailure = {
          requestedURL: url.href,
          responseURL: response?.url() ?? null,
          status,
          statusText: response?.statusText() ?? null,
          body: body === null ? null : body.slice(0, 8192),
          bodyCharacters: body?.length ?? null,
          bodyTruncated: body !== null && body.length > 8192,
          bodyError: bodyError === null ? null : errorFact(bodyError),
        }
        const error = new Error(
          'Consumer document navigation failed: HTTP ' +
            (status === null ? 'response unavailable' : status) +
            ' at ' +
            (response?.url() ?? url.href)
        )
        error.evidence = group.httpFailure
        if (bodyError !== null) error.cause = bodyError
        throw error
      }
      await wait(
        tab,
        (s) => s?.schemaVersion === 1,
        'agreed public feature observer'
      )
      if (initialize) {
        await apply(tab, neutral.settings)
        await capture(
          tab,
          group,
          name + ':initial',
          neutral.settings,
          null,
          external
        )
        await capability(tab, group)
      }
      await run(tab, group)
    } catch (error) {
      fail(group, 'case execution', error)
    } finally {
      if (tab) {
        try {
          beforeTeardown = await snapshot(tab)
          group.beforeTeardown = beforeTeardown
        } catch (error) {
          fail(group, 'pre-teardown evidence', error)
        }
        try {
          group.teardown = await tab.evaluate(async () => {
            const api = window.__gradientFeature
            if (!api || typeof api.teardown !== 'function')
              throw new Error('Actual awaited consumer teardown is unavailable')
            return await api.teardown()
          })
          const n = group.teardown?.native ?? group.teardown
          check(
            group,
            'awaited actual owned renderer retirement before closing page',
            Array.isArray(n?.renderers) &&
              n.renderers.length > 0 &&
              n.renderers.every(
                (r) =>
                  r.disposeCalls === 1 &&
                  r.disposeSettled === 1 &&
                  r.disposeRejected === 0 &&
                  r.disposeThrew === 0
              ),
            n?.renderers
          )
          const live = beforeTeardown?.observed?.meshes ?? []
          const ownedIds = live.flatMap((m) => [m.material.id, m.geometry.id])
          check(
            group,
            'each last live Gradient material/geometry retires once beyond its observed baseline',
            ownedIds.every(
              (id) =>
                disposal(group.teardown, id) ===
                (disposal(beforeTeardown, id) ?? 0) + 1
            ),
            {
              resources: ownedIds.map((id) => ({
                id,
                before: disposal(beforeTeardown, id),
                after: disposal(group.teardown, id),
              })),
            }
          )
          if (group.grainTargets) {
            check(
              group,
              'grain-owned targets retire exactly once beyond their last selected-frame resize baseline',
              group.grainTargets.length > 0 &&
                group.grainTargets.every(
                  (target) =>
                    disposal(group.teardown, target.id) ===
                    target.disposeEvents + 1
                ),
              group.grainTargets.map((target) => ({
                ...target,
                retiredDisposeEvents: disposal(group.teardown, target.id),
              }))
            )
          }
          check(
            group,
            'no native init/render/disposal failure is hidden by readiness',
            Array.isArray(n?.renderers) &&
              n.renderers.every(
                (r) =>
                  r.initRejected.length === 0 &&
                  r.renderThrows === 0 &&
                  r.disposeRejected === 0 &&
                  r.disposeThrew === 0
              ),
            n?.renderers.map((r) => ({
              id: r.id,
              initRejected: r.initRejected,
              renderThrows: r.renderThrows,
              disposeRejected: r.disposeRejected,
              disposeThrew: r.disposeThrew,
            }))
          )
        } catch (error) {
          fail(group, 'awaited actual teardown', error)
        }
        try {
          group.observation = await tab.evaluate(() =>
            window.__gradientQualification.teardown()
          )
        } catch (error) {
          fail(group, 'observation teardown', error)
        }
        const finalSnapshot = group.teardown?.native
          ? group.teardown
          : beforeTeardown
        group.errors = {
          console: consoleEvents,
          page: pageErrors,
          fixture: finalSnapshot?.errors ?? [],
          native: finalSnapshot?.native?.errors ?? [],
          observation: group.observation?.pageErrors ?? [],
        }
        report.errors.push({
          case: name,
          phase:
            'original browser/fixture errors (including deliberate rejection evidence)',
          ...group.errors,
        })
        const expectedThrows = group.nativeHostThrows ?? [],
          observedErrors = group.observation?.pageErrors ?? [],
          expectedIndices = new Set(
            expectedThrows.map((row) => row.observationIndex)
          ),
          exactObservedThrows = expectedThrows.every(
            (row) =>
              observedErrors[row.observationIndex]?.message ===
              row.error.message
          ),
          remaining = [...expectedThrows]
        // Chromium transports a thrown native GPUError as its interface name
        // with blank name/stack. Match only the identical native object already
        // observed in a specific window event, exactly once per event.
        const exactPageThrows = pageErrors.every((error) => {
          const index = remaining.findIndex(
            (row) =>
              error.message === row.error.message ||
              error.message === row.eventMessage ||
              (row.exactNativeThrow &&
                row.nativeType &&
                row.eventMessage ===
                  'Uncaught [object ' + row.nativeType + ']' &&
                error.name === '' &&
                error.stack === '' &&
                error.message === row.nativeType)
          )
          if (index < 0) return false
          remaining.splice(index, 1)
          return true
        })
        check(
          group,
          'no unexpected unhandled window/rejection or Playwright page errors',
          exactObservedThrows &&
            exactPageThrows &&
            expectedIndices.size === expectedThrows.length &&
            observedErrors.length === expectedThrows.length &&
            remaining.length === 0 &&
            pageErrors.length === expectedThrows.length &&
            observedErrors.every((_, index) => expectedIndices.has(index)),
          {
            pageErrors,
            observed: observedErrors,
            exactNativeHostThrows: expectedThrows,
          }
        )
        try {
          await tab.close()
        } catch (error) {
          fail(group, 'closing only owned page', error)
        }
      }
      group.status = group.checks.some((r) => r.status === 'failed')
        ? 'failed'
        : 'passed'
    }
  }

  if (selected.includes('matrix'))
    await withPage('matrix', async (tab, group) => {
      let previous = null,
        previousRecipe = null
      for (const recipe of recipes) {
        try {
          if (recipe.preset) {
            await operation(tab, 'preset', recipe.preset)
            const authored = {
              ...recipe.authoredSettings,
              animate: 'off',
              uTime: 2.5,
            }
            const authoredTime =
              authored.loop === 'on' && authored.loopDuration > 0
                ? ((2.5 % authored.loopDuration) + authored.loopDuration) %
                  authored.loopDuration
                : authored.range === 'enabled' &&
                  authored.rangeEnd > authored.rangeStart
                ? authored.rangeStart +
                  (((2.5 % (authored.rangeEnd - authored.rangeStart)) +
                    authored.rangeEnd -
                    authored.rangeStart) %
                    (authored.rangeEnd - authored.rangeStart))
                : 2.5
            await wait(
              tab,
              (s) => synchronized(s, authored) && same(time(s), authoredTime),
              'actual public preset application'
            )
            const authoredOutput = await capture(
              tab,
              group,
              recipe.id + ':authored',
              authored
            )
            actual(
              group,
              recipe.id + ':authored',
              authoredOutput.snapshot,
              authored,
              authoredTime
            )
          }
          await apply(tab, recipe.settings, {
            width: 512,
            height: 512,
            pixelDensity: 1,
            fov: 45,
            active: false,
            respectReducedMotion: false,
            lazyLoad: false,
          })
          await operation(tab, 'setRecipe', recipe)
          const output = await capture(
            tab,
            group,
            recipe.id,
            recipe.settings,
            recipe
          )
          actual(
            group,
            recipe.id,
            output.snapshot,
            recipe.settings,
            2.5,
            recipe.geometry
          )
          const size = output.snapshot.observed.size,
            nativeSize = output.snapshot.native.current.nativeSize
          check(
            group,
            recipe.id + ' exact actual CSS/DPR/buffer and frozen output policy',
            size?.width === 512 &&
              size.height === 512 &&
              size.dpr === 1 &&
              size.bufferWidth === 512 &&
              size.bufferHeight === 512 &&
              nativeSize.bufferWidth === 512 &&
              nativeSize.bufferHeight === 512 &&
              output.image.width === 512 &&
              output.image.height === 512 &&
              output.snapshot.observed.output?.outputColorSpace ===
                recipe.capture.color.rendererOutputColorSpace &&
              output.snapshot.observed.output?.toneMapping === 0 &&
              output.snapshot.observed.output?.toneMappingExposure === 1,
            { size, nativeSize, output: output.snapshot.observed.output }
          )
          if (previous && !recipe.preset)
            identity(
              group,
              recipe.id + ':transition',
              previous,
              output.snapshot,
              {
                variant:
                  previousRecipe.shader !== recipe.shader ||
                  previousRecipe.type !== recipe.type,
                geometry:
                  previousRecipe.type !== recipe.type ||
                  (recipe.type === 'plane' &&
                    (previousRecipe.shader === 'glass') !==
                      (recipe.shader === 'glass')),
              }
            )
          await causal(tab, group, recipe, output)
          previous = output.snapshot
          previousRecipe = recipe
          group.coverage.push({
            id: recipe.id,
            actualBackend: output.entry.provenance.actualBackend,
            material: mesh(output.snapshot).material.id,
            geometry: mesh(output.snapshot).geometry.id,
            original: output.entry.label,
          })
        } catch (error) {
          fail(group, recipe.id, error)
        }
      }
      check(
        group,
        'all 10 presets and all 12 shader/geometry variants rendered causally',
        equal(
          group.coverage.map((r) => r.id).sort(),
          recipes.map((r) => r.id).sort()
        ),
        group.coverage
      )
      const scalarRecipe = recipes.find(
        (r) => r.id === 'variant:defaults:sphere'
      )
      let settings = { ...scalarRecipe.settings },
        prior
      await operation(tab, 'setRecipe', scalarRecipe)
      await apply(tab, settings)
      prior = await capture(tab, group, 'scalar:base', settings)
      for (const [name, patch] of [
        [
          'palette',
          {
            color1: '#1369e7',
            color2: 'rgb(230, 62, 41)',
            color3: 'hsl(135, 60%, 45%)',
          },
        ],
        ['reflection', { reflection: 0.74 }],
        ['density', { uDensity: 1.72 }],
        ['strength', { uStrength: 0.61 }],
        ['frequency', { uFrequency: 4.25 }],
        ['amplitude', { uAmplitude: 1.12 }],
        ['speed', { uSpeed: 0.73 }],
        ['wireframe', { wireframe: true }],
        ['transform', { positionX: 0.35, rotationZ: 19 }],
        ['seek', { uTime: 3.75 }],
      ]) {
        settings = { ...settings, ...patch }
        await apply(tab, settings)
        const output = await capture(tab, group, 'scalar:' + name, settings)
        actual(
          group,
          'scalar:' + name,
          output.snapshot,
          settings,
          settings.uTime
        )
        identity(group, name, prior.snapshot, output.snapshot)
        const delta = await difference(
          tab,
          prior.entry.label,
          output.entry.label
        )
        check(
          group,
          name + ' causal actual pixel update without material reconstruction',
          delta.changedPixels > 0,
          delta
        )
        prior = output
      }
      settings = { ...settings, wireframe: false }
      await apply(tab, settings)
      prior = await capture(tab, group, 'variant:transition-base', settings)
      for (const shader of shaders)
        for (const type of types) {
          const oldSettings = settings
          settings = { ...settings, shader, type }
          await tab.evaluate(
            ({ shader, type }) =>
              window.__gradientFeature.variant(shader, type),
            { shader, type }
          )
          await apply(tab, settings)
          const output = await capture(
            tab,
            group,
            'variant:update:' + shader + ':' + type,
            settings
          )
          const changed =
            oldSettings.shader !== shader || oldSettings.type !== type
          identity(
            group,
            shader + ':' + type,
            prior.snapshot,
            output.snapshot,
            {
              variant: changed,
              geometry:
                oldSettings.type !== type ||
                (type === 'plane' &&
                  (oldSettings.shader === 'glass') !== (shader === 'glass')),
            }
          )
          actual(
            group,
            'variant:update:' + shader + ':' + type,
            output.snapshot,
            settings,
            3.75
          )
          const delta = await difference(
            tab,
            prior.entry.label,
            output.entry.label
          )
          check(
            group,
            shader +
              ':' +
              type +
              ' causal variant pixels or same-variant stability',
            changed ? delta.changedPixels > 0 : delta.changedPixels === 0,
            delta
          )
          prior = output
        }
      // Exact Core query rows exercise query precedence without reimplementing Core.
      for (const recipe of recipes) {
        await operation(tab, 'setRecipe', recipe)
        await operation(tab, 'setGradient', {
          ...neutral.settings,
          control: 'query',
          urlString: recipe.query,
        })
        await wait(
          tab,
          (s) => synchronized(s, recipe.settings) && same(time(s), 2.5),
          'actual full Core query projection'
        )
        const output = await capture(
          tab,
          group,
          'query:' + recipe.id,
          recipe.settings,
          recipe
        )
        actual(
          group,
          'query:' + recipe.id,
          output.snapshot,
          recipe.settings,
          2.5,
          recipe.geometry
        )
        const reference = report.originals.find(
          (row) => row.case === 'matrix' && row.label === recipe.id
        )
        check(
          group,
          'query:' +
            recipe.id +
            ' reproduces exact prior fixed-phase original pixels',
          reference?.pixels?.rgbaSHA256 === output.entry.pixels.rgbaSHA256,
          { original: reference?.pixels, query: output.entry.pixels }
        )
      }
      const querySettings = {
        ...neutral.settings,
        uSpeed: 0,
        uStrength: 0.37,
        wireframe: false,
        color1: '#123abc',
      }
      await operation(tab, 'setGradient', {
        ...neutral.settings,
        uSpeed: 9,
        uStrength: 0.37,
        wireframe: true,
        control: 'query',
        urlString:
          '?uSpeed=0&uSpeed=8&uStrength=invalid&uStrength=9&wireframe=false&color1=%23123abc',
      })
      await wait(
        tab,
        (s) => synchronized(s, querySettings) && same(time(s), 2.5),
        'actual first-query-entry precedence including zero/false/invalid'
      )
      const query = await capture(
        tab,
        group,
        'query:first-invalid-zero-false',
        querySettings
      )
      actual(group, 'query first entries', query.snapshot, querySettings, 2.5)
    })

  if (selected.includes('interaction'))
    await withPage('interaction', async (tab, group) => {
      let settings = { ...neutral.settings }
      let output = await capture(tab, group, 'pause:baseline', settings)
      await idle(tab, group, 'animate off/active false')
      for (const [label, patch, expected] of [
        ['negative-seek', { uTime: -1.25 }, -1.25],
        ['negative-loop', { loop: 'on', loopDuration: 5, uTime: -1 }, 4],
        ['loop-boundary', { uTime: 5 }, 0],
        [
          'offset-range',
          {
            loop: 'off',
            range: 'enabled',
            rangeStart: 10,
            rangeEnd: 20,
            uTime: -2,
          },
          18,
        ],
        ['range-origin', { uTime: 0 }, 10],
        ['range-boundary', { uTime: 10 }, 10],
        ['loop-precedes-range', { loop: 'on', loopDuration: 5, uTime: 11 }, 1],
        ['invalid-loop-valid-range', { loopDuration: 0, uTime: -1 }, 19],
        [
          'reversed-range',
          { loop: 'off', rangeStart: 20, rangeEnd: 10, uTime: -2.5 },
          -2.5,
        ],
        ['equal-range', { rangeStart: 10, rangeEnd: 10, uTime: 1.25 }, 1.25],
      ]) {
        settings = { ...settings, ...patch }
        await apply(tab, settings)
        const next = await capture(tab, group, 'time:' + label, settings)
        check(
          group,
          label + ' actual resolved uniform on explicit redraw',
          same(time(next.snapshot), expected),
          { expected, actual: time(next.snapshot) }
        )
        const validLoop = settings.loop === 'on' && settings.loopDuration > 0
        check(
          group,
          label + ' actual loop enable/period slots',
          uniforms(next.snapshot)?.values.uLoop === Number(validLoop) &&
            same(
              uniforms(next.snapshot)?.values.uLoopDuration,
              validLoop ? settings.loopDuration : 5
            ),
          uniforms(next.snapshot)?.values
        )
        identity(group, label, output.snapshot, next.snapshot)
        output = next
        await idle(tab, group, label)
      }
      settings = { ...neutral.settings, animate: 'on', uTime: 2.5 }
      await apply(tab, settings, { active: true })
      await wait(
        tab,
        (s) =>
          time(s) > 2.5 &&
          renderer(s)?.renderReturns > renderer(output.snapshot).renderReturns,
        'genuine active animated time/native work'
      )
      await operation(tab, 'setGradient', { animate: 'off' })
      settings.animate = 'off'
      const paused = await quiet(tab),
        heldTime = time(paused)
      await idle(tab, group, 'live animate off')
      settings = { ...settings, color1: '#21b8da' }
      await apply(tab, settings)
      output = await capture(tab, group, 'pause:palette-after-play', settings)
      check(
        group,
        'unchanged declarative uTime is not a seek and palette preserves current phase',
        same(time(output.snapshot), heldTime),
        {
          before: heldTime,
          after: time(output.snapshot),
          declarativeUTime: settings.uTime,
        }
      )
      settings = { ...settings, animate: 'on' }
      await apply(tab, settings, { active: false })
      await idle(tab, group, 'active false gates animation')
      const beforeResume = await snapshot(tab)
      const resumeAt = await tab.evaluate(() => {
        const at = performance.now()
        window.__gradientFeature.setCanvas({ active: true })
        return at
      })
      output = await capture(tab, group, 'pause:resume-no-catchup', settings)
      const resumeTime =
        output.image.observed.meshes[0]?.material?.uniforms?.values?.uTime
      check(
        group,
        'resuming excludes paused wall-clock catch-up',
        Number.isFinite(resumeTime) &&
          resumeTime >= time(beforeResume) &&
          resumeTime - time(beforeResume) <=
            (output.image.completion.at - resumeAt) / 1000 + 0.05,
        {
          before: time(beforeResume),
          after: resumeTime,
          laterLiveSnapshot: time(output.snapshot),
          resumeAt,
          completionAt: output.image.completion.at,
        }
      )
      await operation(tab, 'setCanvas', { respectReducedMotion: true })
      await tab.emulateMedia({ reducedMotion: 'reduce' })
      await wait(
        tab,
        (s) => s?.observed?.reducedMotion === true,
        'live public reduced-motion preference'
      )
      await idle(tab, group, 'reduced motion gates temporal work')
      settings = { ...settings, uTime: 7.25 }
      await apply(tab, settings)
      output = await capture(tab, group, 'motion:explicit-seek', settings)
      check(
        group,
        'reduced motion permits explicit seek redraw without temporal advancement',
        same(time(output.snapshot), 7.25),
        {
          actualUniform: time(output.snapshot),
          reducedMotion: output.snapshot.observed.reducedMotion,
        }
      )
      await tab.emulateMedia({ reducedMotion: 'no-preference' })
      await wait(
        tab,
        (s) => s?.observed?.reducedMotion === false && time(s) > 7.25,
        'live motion restoration resumes actual time'
      )
      await operation(tab, 'setCanvas', {
        active: false,
        respectReducedMotion: false,
      })
      settings = { ...neutral.settings, uTime: 5.25 }
      await apply(tab, settings)
      output = await capture(tab, group, 'resize:base', settings)
      await operation(tab, 'setCanvas', {
        width: 0,
        height: 0,
        pixelDensity: 2,
      })
      const zero = await wait(
        tab,
        (s) => s.observed.size?.width === 0 && s.observed.size?.height === 0,
        'actual zero CSS layout'
      )
      const zeroIdle = await idle(
        tab,
        group,
        'zero CSS layout cannot render or advance time'
      )
      check(
        group,
        'zero CSS layout preserves renderer/camera and never fabricates a drawable output',
        renderer(zero).id === renderer(output.snapshot).id &&
          zero.observed.camera.id === output.snapshot.observed.camera.id &&
          zero.observed.size.width === 0 &&
          zero.observed.size.height === 0 &&
          mesh(zero).id === mesh(output.snapshot).id &&
          mesh(zero).geometry.id === mesh(output.snapshot).geometry.id &&
          mesh(zero).material.id === mesh(output.snapshot).material.id &&
          same(time(zero), time(output.snapshot)) &&
          zero.observed.frame?.sequence ===
            output.snapshot.observed.frame?.sequence &&
          zero.observed.frame?.sequence === zeroIdle.observed.frame?.sequence &&
          [
            'renderCalls',
            'renderReturns',
            'submitted',
            'glDraws',
            'glClears',
            'workTicks',
            'completed',
          ].every(
            (key) =>
              zero.native.metrics[key] === output.snapshot.native.metrics[key]
          ),
        {
          size: zero.observed.size,
          actualNativeCanvasSize: zero.native.current.nativeSize,
          beforeFrame: output.snapshot.observed.frame,
          zeroFrame: zero.observed.frame,
          afterIdleFrame: zeroIdle.observed.frame,
        }
      )
      for (const [label, width, height, dpr, fov] of [
        ['wide-dpr2', 640, 360, 2, 62],
        ['fractional-dpr', 320.5, 480.25, 1.25, 45],
        ['subpixel-minimum', 0.25, 0.5, 1, 45],
        ['restore', 512, 512, 1, 45],
      ]) {
        await operation(tab, 'setCanvas', {
          width,
          height,
          pixelDensity: dpr,
          fov,
        })
        const resized = await capture(tab, group, 'resize:' + label, settings)
        const size = resized.snapshot.observed.size
        check(
          group,
          label + ' actual paused CSS/DPR and exact positive raster',
          same(size?.width, width, 0.02) &&
            same(size?.height, height, 0.02) &&
            size.dpr === dpr &&
            size.bufferWidth === Math.max(1, Math.floor(width * dpr)) &&
            size.bufferHeight === Math.max(1, Math.floor(height * dpr)) &&
            resized.image.width === size.bufferWidth &&
            resized.image.height === size.bufferHeight &&
            same(time(resized.snapshot), 5.25),
          {
            size,
            requestedLayout: { width, height, dpr },
            image: { width: resized.image.width, height: resized.image.height },
            time: time(resized.snapshot),
          }
        )
        identity(group, label, output.snapshot, resized.snapshot)
        projection(group, label, resized.snapshot, fov, width / height)
        await idle(tab, group, 'paused resize ' + label)
        output = resized
      }
      // Camera callbacks are checked against real controls at rest, not prop echoes.
      settings = {
        ...settings,
        cAzimuthAngle: 37,
        cPolarAngle: 68,
        cDistance: 7.35,
        smoothTime: 0.08,
        enableTransition: false,
      }
      await apply(tab, settings, { active: true })
      output = await capture(tab, group, 'camera:plane-props', settings)
      camera(group, 'plane props', output.snapshot, settings)
      const target = tab.locator('.stage canvas').first()
      await target.scrollIntoViewIfNeeded()
      const bounds = await target.boundingBox()
      if (!bounds || bounds.width <= 0 || bounds.height <= 0)
        throw new Error('Real interactive native canvas has no pointer bounds')
      let before = await snapshot(tab)
      await tab.mouse.move(
        bounds.x + bounds.width * 0.5,
        bounds.y + bounds.height * 0.5
      )
      await pointer(tab, 'left', async () => {
        await tab.mouse.move(
          bounds.x + bounds.width * 0.68,
          bounds.y + bounds.height * 0.59,
          { steps: 12 }
        )
        const dragging = await snapshot(tab)
        check(
          group,
          'real drag switches actual controls smoothing to zero',
          dragging.observed.controls?.smoothTime === 0,
          dragging.observed.controls
        )
      })
      await wait(
        tab,
        (s) =>
          s.observed.cameraUpdates.length >
            before.observed.cameraUpdates.length &&
          !same(s.observed.camera.position, before.observed.camera.position) &&
          same(s.observed.controls?.smoothTime, settings.smoothTime),
        'actual drag camera change and rest callback'
      )
      let rested = await quiet(tab)
      function restCheck(label, s, start, sphere) {
        const rows = s.observed.cameraUpdates.slice(start),
          c = s.observed.controls,
          update = rows.at(-1)?.update
        const expected = {
          cAzimuthAngle: Math.round((c.azimuthAngle * 180) / Math.PI),
          cPolarAngle: Math.round((c.polarAngle * 180) / Math.PI),
        }
        if (sphere)
          expected.cameraZoom = Number(
            (Number.isFinite(c.zoom) ? c.zoom : s.observed.camera.zoom).toFixed(
              2
            )
          )
        else expected.cDistance = Number(c.distance.toFixed(2))
        check(
          group,
          label +
            ' rest callback agrees with actual control precision and omits irrelevant scalar',
          rows.length > 0 &&
            update &&
            Object.entries(expected).every(([key, value]) =>
              same(update[key], value)
            ) &&
            (sphere ? !('cDistance' in update) : !('cameraZoom' in update)),
          {
            updates: rows,
            actualControls: c,
            actualCamera: s.observed.camera,
            expected,
          }
        )
      }
      restCheck(
        'plane drag',
        rested,
        before.observed.cameraUpdates.length,
        false
      )
      await operation(tab, 'setCanvas', { active: false })
      await wait(
        tab,
        (s) => s.observed.active === false,
        'paused native controls'
      )
      // Preserve the original active drag above, then exercise TWO distinct
      // paused drags. No props, captures, or explicit invalidation rearm the
      // native camera-controls gate between these two pointer sequences.
      for (let drag = 0; drag < 2; drag++) {
        before = await quiet(tab)
        await tab.mouse.move(
          bounds.x + bounds.width * 0.43,
          bounds.y + bounds.height * 0.47
        )
        await pointer(tab, 'left', async () => {
          await tab.mouse.move(
            bounds.x + bounds.width * (drag === 0 ? 0.57 : 0.31),
            bounds.y + bounds.height * (drag === 0 ? 0.38 : 0.58),
            { steps: 12 }
          )
          const dragging = await snapshot(tab)
          check(
            group,
            'paused native drag ' +
              (drag + 1) +
              ' retains actual controller and zero drag smoothing',
            dragging.observed.controls.id === before.observed.controls.id &&
              dragging.observed.controls.smoothTime === 0,
            {
              before: before.observed.controls,
              dragging: dragging.observed.controls,
            }
          )
        })
        await wait(
          tab,
          (s) =>
            s.observed.cameraUpdates.length >
              before.observed.cameraUpdates.length &&
            !same(s.observed.camera.position, before.observed.camera.position),
          'paused native drag ' +
            (drag + 1) +
            ' independently changes camera and settles'
        )
        rested = await quiet(tab)
        restCheck(
          'paused plane drag ' + (drag + 1) + ' without camera-prop feedback',
          rested,
          before.observed.cameraUpdates.length,
          false
        )
        check(
          group,
          'paused native drag ' +
            (drag + 1) +
            ' changes actual camera with frozen time and unchanged camera props',
          rested.observed.active === false &&
            same(time(rested), time(before)) &&
            equal(rested.requested.gradient, before.requested.gradient) &&
            rested.observed.camera.id === before.observed.camera.id &&
            rested.observed.controls.id === before.observed.controls.id &&
            !same(
              rested.observed.camera.position,
              before.observed.camera.position
            ),
          { before: before.observed, after: rested.observed }
        )
      }
      await operation(tab, 'setCanvas', { active: true })
      before = rested
      await tab.mouse.move(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2
      )
      await tab.mouse.wheel(0, 120)
      await wait(
        tab,
        (s) =>
          s.observed.cameraUpdates.length >
            before.observed.cameraUpdates.length &&
          !same(
            s.observed.controls?.distance,
            before.observed.controls?.distance
          ),
        'real plane wheel dolly/rest'
      )
      rested = await quiet(tab)
      restCheck(
        'plane wheel',
        rested,
        before.observed.cameraUpdates.length,
        false
      )
      check(
        group,
        'plane controls preserve public target/limits/dolly bindings',
        same(rested.observed.controls.target, [0, 0, 0]) &&
          rested.observed.controls.maxDistance === 1000 &&
          rested.observed.controls.restThreshold === 0.01 &&
          rested.observed.controls.dollySpeed === 5,
        rested.observed.controls
      )
      before = rested
      await pointer(tab, 'right', () =>
        tab.mouse.move(
          bounds.x + bounds.width * 0.6,
          bounds.y + bounds.height * 0.55,
          { steps: 6 }
        )
      )
      await boundaries(tab, 5)
      rested = await snapshot(tab)
      check(
        group,
        'right-button pointer does not pan/rotate camera or target',
        same(
          rested.observed.camera.position,
          before.observed.camera.position
        ) &&
          same(
            rested.observed.controls.target,
            before.observed.controls.target
          ),
        {
          before: before.observed.camera,
          after: rested.observed.camera,
          controls: rested.observed.controls,
        }
      )
      // Public prop edits must preserve a real user-authored orbit, not replay
      // stale declarative angles. Smoothing/mode edits are not camera commands.
      const draggedAngles = [
        rested.observed.controls.azimuthAngle,
        rested.observed.controls.polarAngle,
      ]
      const beforeDistance = rested
      await operation(tab, 'setGradient', { cDistance: 8.15 })
      await wait(
        tab,
        (s) =>
          same(s.observed.controls?.distance, 8.15, 1e-5) &&
          s.observed.cameraUpdates.length >
            beforeDistance.observed.cameraUpdates.length,
        'distance-only prop after real user drag'
      )
      rested = await quiet(tab)
      check(
        group,
        'distance-only change preserves actual dragged azimuth/polar and emits one fresh rest update',
        same(
          [
            rested.observed.controls.azimuthAngle,
            rested.observed.controls.polarAngle,
          ],
          draggedAngles,
          1e-5
        ) &&
          same(rested.observed.controls.distance, 8.15, 1e-5) &&
          rested.observed.cameraUpdates.length ===
            beforeDistance.observed.cameraUpdates.length + 1,
        {
          before: beforeDistance.observed.controls,
          after: rested.observed.controls,
          callbacks: rested.observed.cameraUpdates.slice(
            beforeDistance.observed.cameraUpdates.length
          ),
        }
      )
      restCheck(
        'distance-only after drag',
        rested,
        beforeDistance.observed.cameraUpdates.length,
        false
      )
      for (const [label, patch] of [
        ['smoothing-only', { smoothTime: 0.12 }],
        ['transition-on-only', { enableTransition: true }],
        ['transition-off-only', { enableTransition: false }],
      ]) {
        const priorPose = rested
        await operation(tab, 'setGradient', patch)
        await boundaries(tab, 6)
        rested = await quiet(tab)
        check(
          group,
          label +
            ' does not reset actual user pose/distance/zoom or replace control/camera',
          same(
            rested.observed.camera.position,
            priorPose.observed.camera.position
          ) &&
            same(
              rested.observed.camera.quaternion,
              priorPose.observed.camera.quaternion
            ) &&
            same(rested.observed.camera.zoom, priorPose.observed.camera.zoom) &&
            same(
              rested.observed.controls.distance,
              priorPose.observed.controls.distance
            ) &&
            same(
              [
                rested.observed.controls.azimuthAngle,
                rested.observed.controls.polarAngle,
              ],
              [
                priorPose.observed.controls.azimuthAngle,
                priorPose.observed.controls.polarAngle,
              ]
            ) &&
            rested.observed.controls.id === priorPose.observed.controls.id &&
            rested.observed.camera.id === priorPose.observed.camera.id,
          {
            before: {
              camera: priorPose.observed.camera,
              controls: priorPose.observed.controls,
            },
            after: {
              camera: rested.observed.camera,
              controls: rested.observed.controls,
            },
          }
        )
      }
      async function oneSnap(label, patch, observedTarget) {
        const prior = await quiet(tab),
          start = prior.observed.cameraUpdates.length
        await operation(tab, 'setGradient', patch)
        await wait(
          tab,
          (s) => s.observed.cameraUpdates.length > start && observedTarget(s),
          label + ' actual immediate camera update'
        )
        const snapped = await quiet(tab)
        restCheck(label, snapped, start, false)
        const original = await capture(tab, group, label, {
          ...settings,
          ...patch,
        })
        await boundaries(tab, 5)
        const settled = await snapshot(tab)
        check(
          group,
          label +
            ' emits exactly one fresh actual-controls callback, not a per-frame/replayed callback',
          settled.observed.cameraUpdates.length === start + 1 &&
            observedTarget(settled) &&
            settled.observed.cameraUpdates.at(-1).at >=
              prior.observed.cameraUpdates.at(-1).at,
          {
            beforeCount: start,
            after: settled.observed.cameraUpdates.slice(start),
            actualControls: settled.observed.controls,
            original: original.entry.label,
          }
        )
      }
      await oneSnap('camera:later-nontransition', { cAzimuthAngle: 52 }, (s) =>
        same(s.observed.controls?.azimuthAngle, (52 * Math.PI) / 180)
      )
      await operation(tab, 'setCanvas', { active: false })
      await oneSnap('camera:later-paused', { cPolarAngle: 76 }, (s) =>
        same(s.observed.controls?.polarAngle, (76 * Math.PI) / 180)
      )
      await operation(tab, 'setCanvas', {
        active: true,
        respectReducedMotion: true,
      })
      await tab.emulateMedia({ reducedMotion: 'reduce' })
      await wait(
        tab,
        (s) => s.observed.reducedMotion === true,
        'actual reduced-motion camera gate'
      )
      await operation(tab, 'setGradient', { enableTransition: true })
      await oneSnap('camera:later-reduced-motion', { cDistance: 8.65 }, (s) =>
        same(s.observed.controls?.distance, 8.65, 1e-5)
      )
      await tab.emulateMedia({ reducedMotion: 'no-preference' })
      await operation(tab, 'setCanvas', { respectReducedMotion: false })
      settings = {
        ...settings,
        type: 'sphere',
        cameraZoom: 4.35,
        cAzimuthAngle: 23,
        cPolarAngle: 75,
      }
      await apply(tab, settings)
      output = await capture(tab, group, 'camera:sphere-props', settings)
      camera(group, 'sphere props', output.snapshot, settings)
      before = await quiet(tab)
      await tab.mouse.move(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2
      )
      await tab.mouse.wheel(0, 120)
      await wait(
        tab,
        (s) =>
          s.observed.cameraUpdates.length >
            before.observed.cameraUpdates.length &&
          !same(s.observed.camera.zoom, before.observed.camera.zoom),
        'real sphere wheel zoom/rest'
      )
      rested = await quiet(tab)
      restCheck(
        'sphere wheel',
        rested,
        before.observed.cameraUpdates.length,
        true
      )
      check(
        group,
        'sphere actual wheel zoom/dolly speed and fixed distance',
        rested.observed.controls.dollySpeed === 10 &&
          same(rested.observed.controls.distance, 14, 1e-5),
        rested.observed.controls
      )
      for (const type of ['sphere', 'plane']) {
        settings = { ...settings, type, zoomOut: true }
        await apply(tab, settings)
        const zoomed = await capture(
          tab,
          group,
          'camera:zoomOut:' + type,
          settings
        )
        camera(group, 'zoomOut ' + type, zoomed.snapshot, settings)
      }
      settings = { ...neutral.settings, uTime: 5.25 }
      await apply(tab, settings, { active: false })
      const direct = await capture(tab, group, 'grain:off', settings)
      await quiet(tab)
      const selectedFrames = []
      for (const [label, amount] of [
        ['zero', 0],
        ['half', 0.5],
        ['full', 1],
      ]) {
        settings = { ...settings, grain: 'on', grainBlending: amount }
        await apply(tab, settings)
        const grain = await capture(tab, group, 'grain:' + label, settings)
        const settled = await quiet(tab),
          r = renderer(settled)
        const final = r.renderObservations
          .filter(
            (row) =>
              row.outcome === 'returned' &&
              row.renderTarget === null &&
              row.outputRenderTarget === null
          )
          .at(-1)
        check(
          group,
          label +
            ' actual selected pipeline final quad, not trailing raw scene render',
          final &&
            final.scene !== settled.native.current.scene &&
            final.depth === 1 &&
            same(time(settled), 5.25),
          {
            final,
            scene: settled.native.current.scene,
            completion: grain.image.completion,
          }
        )
        identity(group, 'grain ' + label, direct.snapshot, grain.snapshot)
        selectedFrames.push(grain)
      }
      const grainEvidence = await tab.evaluate(() => {
        const api = window.__gradientFeature,
          off = api.image('grain:off'),
          a = api.image('grain:zero'),
          b = api.image('grain:half'),
          c = api.image('grain:full')
        const decode = (v) => {
          const n = v / 255
          return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
        }
        const encode = (v) =>
          255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
        const regions = [
          { name: 'full', x: 0, y: 0, width: a.width, height: a.height },
          {
            name: 'center-crop',
            x: Math.floor(a.width / 4),
            y: Math.floor(a.height / 4),
            width: Math.floor(a.width / 2),
            height: Math.floor(a.height / 2),
          },
        ]
        return regions.map((region) => {
          let zero = 0,
            midpoint = 0,
            linearMidpoint = 0,
            changedFull = 0,
            changedHalf = 0,
            alphaMismatches = 0
          for (let y = region.y; y < region.y + region.height; y++)
            for (let x = region.x; x < region.x + region.width; x++) {
              const i = (y * a.width + x) * 4
              let full = false,
                half = false
              if (
                a.data[i + 3] !== b.data[i + 3] ||
                a.data[i + 3] !== c.data[i + 3] ||
                a.data[i + 3] !== off.data[i + 3]
              )
                alphaMismatches++
              for (let k = 0; k < 3; k++) {
                zero += Math.abs(a.data[i + k] - off.data[i + k])
                midpoint += Math.abs(
                  b.data[i + k] - (a.data[i + k] + c.data[i + k]) / 2
                )
                linearMidpoint += Math.abs(
                  b.data[i + k] -
                    encode((decode(a.data[i + k]) + decode(c.data[i + k])) / 2)
                )
                full ||= a.data[i + k] !== c.data[i + k]
                half ||= a.data[i + k] !== b.data[i + k]
              }
              changedFull += Number(full)
              changedHalf += Number(half)
            }
          const channels = region.width * region.height * 3
          return {
            region,
            zeroMeanRGB: zero / channels,
            byteMidpointMeanRGB: midpoint / channels,
            srgbDecodedMidpointMeanRGB: linearMidpoint / channels,
            changedFull,
            changedHalf,
            alphaMismatches,
          }
        })
      })
      for (const evidence of grainEvidence) {
        check(
          group,
          evidence.region.name +
            ' grain zero matches direct and half/full cause original selected raster changes',
          evidence.zeroMeanRGB <= 2 &&
            evidence.changedFull > 0 &&
            evidence.changedHalf > 0 &&
            evidence.alphaMismatches === 0,
          evidence
        )
        check(
          group,
          evidence.region.name +
            ' fixed grain half midpoint mean RGB <= 1 under observed linear output policy',
          selectedFrames.every(
            (row) =>
              row.snapshot.observed.output?.outputColorSpace ===
                'srgb-linear' &&
              row.snapshot.observed.output?.toneMapping === 0 &&
              row.snapshot.observed.output?.toneMappingExposure === 1
          ) && evidence.byteMidpointMeanRGB <= 1,
          evidence
        )
      }
      const beforeOff = await snapshot(tab)
      settings = { ...settings, grain: 'off' }
      await apply(tab, settings)
      const back = await capture(tab, group, 'grain:released', settings)
      await quiet(tab)
      const lastDirect = renderer(await snapshot(tab))
        .renderObservations.filter(
          (row) =>
            row.outcome === 'returned' &&
            row.renderTarget === null &&
            row.outputRenderTarget === null
        )
        .at(-1)
      check(
        group,
        'grain release selects exactly final direct scene output',
        lastDirect?.scene === back.snapshot.native.current.scene,
        lastDirect
      )
      // Off is a direct-render bypass, not removal of the managed lease.
      // A bounded pipeline may be reused; its owned targets must retire once
      // when that lease ends, regardless of whether off released them earlier.
      group.grainTargets = beforeOff.observed.resources
        .filter(
          (resource) =>
            resource.isRenderTarget &&
            !direct.snapshot.observed.resources.some(
              (before) => before.id === resource.id
            )
        )
        .map(({ id, disposeEvents }) => ({ id, disposeEvents }))
      const noAxes = back
      settings = { ...settings, toggleAxis: true }
      await apply(tab, settings)
      const axes = await capture(tab, group, 'axes:on', settings)
      const axesDelta = await difference(
        tab,
        noAxes.entry.label,
        axes.entry.label
      )
      check(
        group,
        'actual visible owned axes contribute final pixels',
        axes.snapshot.observed.axes.some((a) => a.visible) &&
          axesDelta.changedPixels > 0,
        { axes: axes.snapshot.observed.axes, difference: axesDelta }
      )
      settings.toggleAxis = false
      await apply(tab, settings)
      const removed = await capture(tab, group, 'axes:off', settings)
      const axesIds = axes.snapshot.observed.axes.flatMap((a) => [
        a.geometry,
        ...(Array.isArray(a.material) ? a.material : [a.material]),
      ])
      check(
        group,
        'axes release removes objects and disposes only owned geometry/material once',
        removed.snapshot.observed.axes.length === 0 &&
          axesIds.length > 0 &&
          axesIds.every((id) => disposal(removed.snapshot, id) === 1),
        {
          before: axes.snapshot.observed.axes,
          after: removed.snapshot.observed.axes,
          resources: removed.snapshot.observed.resources.filter((r) =>
            axesIds.includes(r.id)
          ),
        }
      )
      identity(group, 'axes toggles', noAxes.snapshot, removed.snapshot)
      await idle(tab, group, 'grain and axes released')
    })

  if (selected.includes('environment'))
    await withPage('environment', async (tab, group) => {
      let settings = { ...neutral.settings },
        previousTexture = null,
        prior = await snapshot(tab)
      check(
        group,
        '3d starts disabled without any HDR fetch/decode and uses brightness PI',
        prior.observed.environmentState?.status === 'disabled' &&
          prior.observed.hdrLoads.length === 0 &&
          prior.observed.environment === null &&
          prior.observed.lights.some(
            (l) =>
              l.type === 'AmbientLight' &&
              same(l.intensity, settings.brightness * Math.PI)
          ),
        {
          environment: prior.observed.environmentState,
          hdrLoads: prior.observed.hdrLoads,
          lights: prior.observed.lights,
        }
      )
      for (const name of ['city', 'dawn', 'lobby']) {
        const start = (await snapshot(tab)).observed.hdrLoads.length
        settings = { ...settings, lightType: 'env', envPreset: name }
        await apply(tab, settings)
        const output = await capture(tab, group, 'hdr:' + name, settings),
          s = output.snapshot
        const deadline = Date.now() + timeoutMs
        let q
        do {
          q = await observation(tab)
          if (
            q.hdrResponses.some(
              (r) =>
                r.requestedURL.split('?')[0].endsWith('/' + name + '.hdr') &&
                r.sha256 === hdrHashes[name]
            )
          )
            break
          await new Promise((resolve) => setTimeout(resolve, 25))
        } while (Date.now() < deadline)
        const response = q.hdrResponses.findLast((r) =>
          r.requestedURL.split('?')[0].endsWith('/' + name + '.hdr')
        )
        const loads = s.observed.hdrLoads.slice(start)
        check(
          group,
          name +
            ' only selected HDRLoader decode installs original live texture and emits real ready',
          loads.length === 1 &&
            loads[0].url.split('?')[0].endsWith('/' + name + '.hdr') &&
            loads[0].completed != null &&
            !loads[0].error &&
            loads[0].texture === s.observed.environment?.id &&
            disposal(s, loads[0].texture) === 0 &&
            s.observed.environmentState?.status === 'ready' &&
            s.observed.environmentEvents.some(
              (e) => e.state.status === 'loading'
            ) &&
            s.observed.lights.some(
              (l) => l.type === 'AmbientLight' && l.intensity === 0
            ),
          {
            loads,
            environment: s.observed.environment,
            publicState: s.observed.environmentState,
            events: s.observed.environmentEvents,
            lights: s.observed.lights,
          }
        )
        check(
          group,
          name + ' actual response URL/status/frozen Radiance SHA256',
          response?.status === 200 &&
            response.ok === true &&
            response.radiance === true &&
            response.sha256 === hdrHashes[name] &&
            response.error === null,
          { response, frozenSHA256: hdrHashes[name] }
        )
        if (previousTexture)
          check(
            group,
            name + ' previous selected texture disposes once',
            disposal(s, previousTexture) === 1,
            {
              texture: previousTexture,
              disposals: disposal(s, previousTexture),
            }
          )
        previousTexture = s.observed.environment.id
        const beforeBrightness = s.observed.hdrLoads.length
        settings = { ...settings, brightness: settings.brightness + 0.1 }
        await apply(tab, settings)
        const bright = await capture(
          tab,
          group,
          'hdr:' + name + ':brightness',
          settings
        )
        check(
          group,
          name +
            ' brightness-only edit neither reloads nor replaces original HDR',
          bright.snapshot.observed.hdrLoads.length === beforeBrightness &&
            bright.snapshot.observed.environment.id === previousTexture,
          {
            environment: bright.snapshot.observed.environment,
            loads: bright.snapshot.observed.hdrLoads,
          }
        )
        group.coverage.push({ asset: name, texture: previousTexture, response })
      }
      settings = { ...settings, lightType: '3d' }
      await apply(tab, settings)
      prior = (await capture(tab, group, 'hdr:disabled', settings)).snapshot
      check(
        group,
        'disable returns actual environment disabled and retires selected texture',
        prior.observed.environment === null &&
          prior.observed.environmentState.status === 'disabled' &&
          disposal(prior, previousTexture) === 1,
        {
          environment: prior.observed.environment,
          state: prior.observed.environmentState,
          disposals: disposal(prior, previousTexture),
        }
      )
      for (const name of ['city', 'dawn', 'lobby']) {
        await operation(tab, 'holdHDR', name + '.hdr')
        const start = (await snapshot(tab)).observed.hdrLoads.length
        settings = { ...settings, lightType: 'env', envPreset: name }
        await apply(tab, settings)
        const held = await wait(
          tab,
          (s) =>
            s.hdr.pending > 0 &&
            s.observed.environmentState?.status === 'loading' &&
            s.observed.hdrLoads.length > start,
          'actual held ' + name + ' response',
          true
        )
        const heldLoad = held.observed.hdrLoads.at(-1),
          frameBefore = held.observed.frame?.sequence
        check(
          group,
          name + ' actual loading never labels environment ready',
          heldLoad.completed === null &&
            held.observed.environmentState.status === 'loading' &&
            held.observed.lights.some(
              (l) => l.type === 'AmbientLight' && l.intensity === 0.4
            ),
          {
            load: heldLoad,
            environment: held.observed.environmentState,
            lights: held.observed.lights,
          }
        )
        const nextName = name === 'lobby' ? 'city' : 'lobby'
        settings = { ...settings, lightType: 'env', envPreset: nextName }
        await apply(tab, settings)
        const changed = await capture(
          tab,
          group,
          'hdr:' + name + ':replacement-before-release',
          settings
        )
        const selectedTexture = changed.snapshot.observed.environment?.id
        const writesBefore = changed.snapshot.observed.environmentWrites.length,
          eventsBefore = changed.snapshot.observed.environmentEvents.length
        check(
          group,
          name +
            ' different real HDR is ready before releasing the held old asset',
          selectedTexture != null &&
            selectedTexture !== heldLoad.placeholder &&
            changed.snapshot.observed.environmentState.status === 'ready' &&
            changed.snapshot.observed.hdrLoads.some(
              (l) =>
                l.url.split('?')[0].endsWith('/' + nextName + '.hdr') &&
                l.texture === selectedTexture &&
                l.completed !== null &&
                !l.error
            ),
          {
            selectedTexture,
            held: heldLoad,
            loads: changed.snapshot.observed.hdrLoads,
          }
        )
        await operation(tab, 'releaseHDR', name + '.hdr')
        const late = await wait(
          tab,
          (s) =>
            s.observed.hdrLoads.some(
              (l) => l.started === heldLoad.started && l.completed !== null
            ),
          'late actual ' + name + ' decode completion'
        )
        const load = late.observed.hdrLoads.find(
          (l) => l.started === heldLoad.started
        )
        check(
          group,
          name +
            ' obsolete real decoded texture/placeholder dispose exactly once without overwriting newer HDR or state',
          load &&
            !load.error &&
            disposal(late, load.texture) === 1 &&
            (load.placeholder === load.texture ||
              disposal(late, load.placeholder) === 1) &&
            late.observed.environment?.id === selectedTexture &&
            disposal(late, selectedTexture) === 0 &&
            late.observed.environmentState.status === 'ready' &&
            late.observed.environmentWrites
              .slice(writesBefore)
              .every(
                (w) =>
                  w.texture !== load.texture && w.texture !== load.placeholder
              ) &&
            late.observed.environmentEvents.length === eventsBefore,
          {
            load,
            newer: late.observed.environment,
            resources: late.observed.resources.filter((r) =>
              [load?.texture, load?.placeholder, selectedTexture].includes(r.id)
            ),
            writes: late.observed.environmentWrites.slice(writesBefore),
            environmentEvents:
              late.observed.environmentEvents.slice(eventsBefore),
            previousFrame: frameBefore,
          }
        )
        settings = { ...settings, lightType: '3d' }
        await apply(tab, settings)
        const disabled = await capture(
          tab,
          group,
          'hdr:' + name + ':late-race-disabled',
          settings
        )
        check(
          group,
          name + ' newer HDR is also disposed once on actual disable',
          disposal(disabled.snapshot, selectedTexture) === 1 &&
            disabled.snapshot.observed.environment === null,
          {
            texture: selectedTexture,
            disposals: disposal(disabled.snapshot, selectedTexture),
          }
        )
      }
      for (const name of ['city', 'dawn', 'lobby']) {
        await operation(tab, 'failHDR', true)
        settings = { ...settings, lightType: 'env', envPreset: name }
        await apply(tab, settings)
        const failed = await wait(
          tab,
          (s) =>
            s.observed.environmentState?.status === 'error' &&
            s.observed.environmentState.error?.code === 'environment',
          'real ' + name + ' HTTP404 typed environment failure',
          true
        )
        await quiet(tab)
        const beforeColor = await snapshot(tab),
          failedEvents = beforeColor.observed.environmentEvents.length
        await operation(tab, 'setGradient', { color1: '#a831de' })
        await boundaries(tab, 5)
        const color = await snapshot(tab)
        check(
          group,
          name +
            ' genuine HTTP404/decode failure preserves original error through scalar edit',
          failed.observed.hdrLoads.at(-1)?.error &&
            failed.hdr.events.some(
              (e) => e.status === 404 && e.filename === name + '.hdr'
            ) &&
            color.observed.environmentState?.status === 'error' &&
            color.observed.environmentState.error.id ===
              failed.observed.environmentState.error.id &&
            color.observed.environmentState.error.causeId ===
              failed.observed.hdrLoads.at(-1).errorId &&
            color.observed.environmentState.error.cause.message ===
              failed.observed.hdrLoads.at(-1).error.message &&
            equal(
              color.observed.environmentState.error,
              failed.observed.environmentState.error
            ) &&
            color.observed.environmentEvents.length === failedEvents &&
            (color.observed.frame?.sequence ===
              beforeColor.observed.frame?.sequence ||
              (color.observed.frame?.environmentState?.status === 'error' &&
                color.observed.frame.environmentState.error.id ===
                  failed.observed.environmentState.error.id)),
          {
            state: failed.observed.environmentState,
            load: failed.observed.hdrLoads.at(-1),
            events: failed.hdr.events,
            afterScalar: color.observed.environmentState,
            frameBefore: beforeColor.observed.frame,
            frameAfter: color.observed.frame,
          }
        )
        const failedLoad = failed.observed.hdrLoads.at(-1)
        check(
          group,
          name + ' current real failed HDR placeholder disposes once',
          failedLoad?.placeholder != null &&
            disposal(failed, failedLoad.placeholder) === 1,
          {
            load: failedLoad,
            resources: failed.observed.resources.filter(
              (r) => r.id === failedLoad?.placeholder
            ),
          }
        )
        await operation(tab, 'failHDR', false)
        settings = { ...settings, lightType: '3d' }
        await apply(tab, settings)
        await capture(tab, group, 'hdr:' + name + ':404-recovered', settings)
      }
      // Late completion after actual Gradient unmount, while Canvas remains alive.
      for (const name of ['city', 'dawn', 'lobby']) {
        await operation(tab, 'holdHDR', name + '.hdr')
        settings = { ...settings, lightType: 'env', envPreset: name }
        await apply(tab, settings)
        const pending = await wait(
          tab,
          (s) =>
            s.hdr.pending > 0 &&
            s.observed.environmentState?.status === 'loading',
          'real held unmount ' + name,
          true
        )
        const loadBefore = pending.observed.hdrLoads.at(-1),
          rendererId = renderer(pending).id
        await operation(tab, 'unmount')
        await wait(
          tab,
          (s) => s.observed.meshes.length === 0,
          'actual Gradient-only unmount'
        )
        const unmounted = await snapshot(tab),
          writesBefore = unmounted.observed.environmentWrites.length,
          eventsBefore = unmounted.observed.environmentEvents.length
        await operation(tab, 'releaseHDR', name + '.hdr')
        const late = await wait(
          tab,
          (s) =>
            s.observed.hdrLoads.some(
              (l) => l.started === loadBefore.started && l.completed !== null
            ),
          'real decode settles after unmount ' + name
        )
        const loaded = late.observed.hdrLoads.find(
          (l) => l.started === loadBefore.started
        )
        check(
          group,
          name +
            ' unmounted lease cannot publish/install and owns only late texture disposal',
          loaded &&
            disposal(late, loaded.texture) === 1 &&
            (loaded.placeholder === loaded.texture ||
              disposal(late, loaded.placeholder) === 1) &&
            late.observed.meshes.length === 0 &&
            late.observed.environment === null &&
            late.observed.environmentWrites
              .slice(writesBefore)
              .every(
                (w) =>
                  w.texture !== loaded.texture &&
                  w.texture !== loaded.placeholder
              ) &&
            late.observed.environmentEvents.length === eventsBefore &&
            renderer(late).id === rendererId &&
            renderer(late).disposeCalls === 0,
          {
            load: loaded,
            writes: late.observed.environmentWrites.slice(writesBefore),
            publicEnvironment: late.observed.environmentState,
            renderer: renderer(late),
          }
        )
        settings = { ...neutral.settings }
        await operation(tab, 'setGradient', settings)
        await operation(tab, 'mount')
        await apply(tab, settings)
        await capture(tab, group, 'hdr:' + name + ':remounted', settings)
      }
    })

  if (selected.includes('ownership')) {
    await withPage('ownership:managed', async (tab, group) => {
      let settings = {
        ...neutral.settings,
        toggleAxis: true,
        grain: 'on',
        grainBlending: 0.5,
        lightType: 'env',
        envPreset: 'city',
      }
      await apply(tab, settings)
      let incumbent = await capture(tab, group, 'ownership:incumbent', settings)
      await operation(tab, 'scenario', 'duplicate')
      const duplicate = await wait(
        tab,
        (s) => s.errors.some((e) => e.error?.code === 'duplicate-managed'),
        'actual duplicate managed component typed rejection'
      )
      check(
        group,
        'duplicate managed component preserves incumbent actual resource/camera/environment/render ownership',
        duplicate.observed.meshes.length === 1 &&
          mesh(duplicate).id === mesh(incumbent.snapshot).id &&
          mesh(duplicate).material.id ===
            mesh(incumbent.snapshot).material.id &&
          duplicate.observed.camera.id ===
            incumbent.snapshot.observed.camera.id &&
          duplicate.observed.environment.id ===
            incumbent.snapshot.observed.environment.id &&
          renderer(duplicate).disposeCalls === 0,
        {
          errors: duplicate.errors,
          incumbent: incumbent.snapshot.observed,
          after: duplicate.observed,
        }
      )
      await capture(
        tab,
        group,
        'ownership:duplicate-incumbent-still-renders',
        settings
      )
      await operation(tab, 'scenario', 'normal')
      await operation(tab, 'scenario', 'missing')
      const missing = await wait(
        tab,
        (s) => s.errors.some((e) => e.error?.code === 'missing-context'),
        'actual outside-native-root Gradient typed missing-context'
      )
      check(
        group,
        'missing actual context rejects without disposing live Canvas',
        renderer(missing)?.disposeCalls === 0 && renderer(missing)?.initialized,
        { errors: missing.errors, renderer: renderer(missing) }
      )
      await operation(tab, 'scenario', 'normal')
      await operation(tab, 'mount')
      settings = { ...neutral.settings }
      await apply(tab, settings)
      incumbent = await capture(
        tab,
        group,
        'ownership:normal-restored',
        settings
      )
      for (let cycle = 0; cycle < cycles; cycle++) {
        const before = await snapshot(tab),
          m = mesh(before),
          cameraId = before.observed.camera.id
        const ids = [m.material.id, m.geometry.id]
        await operation(tab, 'unmount')
        const removed = await wait(
          tab,
          (s) =>
            s.observed.meshes.length === 0 &&
            ids.every((id) => disposal(s, id) === 1),
          'actual Gradient resources retire exactly once'
        )
        check(
          group,
          'cycle ' +
            cycle +
            ' Gradient retirement preserves Canvas/sibling and releases managed resources',
          renderer(removed).id === renderer(before).id &&
            renderer(removed).disposeCalls === 0 &&
            equal(
              before.native.current.sibling,
              removed.native.current.sibling
            ) &&
            removed.observed.axes.length === 0 &&
            removed.observed.environment === null &&
            removed.observed.controls === null,
          {
            material: {
              id: m.material.id,
              disposeEvents: disposal(removed, m.material.id),
            },
            geometry: {
              id: m.geometry.id,
              disposeEvents: disposal(removed, m.geometry.id),
            },
            renderer: renderer(removed),
            previousCamera: cameraId,
          }
        )
        await operation(tab, 'mount')
        await apply(tab, settings)
        const mounted = await capture(
          tab,
          group,
          'ownership:cycle:' + cycle,
          settings
        )
        check(
          group,
          'cycle ' +
            cycle +
            ' fresh Gradient resource identities with same native renderer',
          mesh(mounted.snapshot).id !== m.id &&
            mesh(mounted.snapshot).material.id !== m.material.id &&
            mesh(mounted.snapshot).geometry.id !== m.geometry.id &&
            renderer(mounted.snapshot).id === renderer(before).id &&
            same(time(mounted.snapshot), settings.uTime),
          {
            before: m,
            after: mesh(mounted.snapshot),
            renderer: renderer(mounted.snapshot).id,
          }
        )
      }
    })
    await withPage('ownership:camera-controls-handoff', async (tab, group) => {
      const settings = { ...neutral.settings, smoothTime: 0.08 }
      await operation(tab, 'setCanvas', {
        active: true,
        respectReducedMotion: false,
      })
      await operation(tab, 'unmount')
      await wait(
        tab,
        (s) => s.observed.meshes.length === 0,
        'initial Gradient retirement before real host controls installation'
      )
      const empty = await snapshot(tab)
      const styleKeys = ['touchAction', 'userSelect', 'webkitUserSelect']
      const stylesEqual = (a, b) =>
        Boolean(a && b && styleKeys.every((key) => a[key] === b[key]))
      const hostAction = (action, value) =>
        tab.evaluate(
          ({ action, value }) =>
            window.__gradientFeature.hostAction(action, value),
          { action, value }
        )
      await hostAction('replaceCameraControls')
      const priorHost = await wait(
        tab,
        (s) => s.observed.nativeControls?.enabled === true,
        'actual pre-Gradient host CameraControls in native store'
      )
      const priorControl = priorHost.observed.nativeControls
      const lastSequence = Math.max(
        0,
        ...priorHost.observed.controlRecords.flatMap((r) =>
          r.trace.map((e) => e.sequence)
        )
      )
      await operation(tab, 'mount')
      await apply(tab, settings)
      const mounted = await capture(
        tab,
        group,
        'ownership:host-controls-managed',
        settings
      )
      const managed = mounted.snapshot.observed.nativeControls
      const previous = mounted.snapshot.observed.previousControls
      const oldRecord = mounted.snapshot.observed.controlRecords.find(
        (r) => r.id === priorControl.id
      )
      const managedRecord = mounted.snapshot.observed.controlRecords.find(
        (r) => r.id === managed?.id
      )
      const disabled = oldRecord?.trace.find(
        (e) =>
          e.sequence > lastSequence &&
          e.operation === 'enabled' &&
          e.phase === 'after' &&
          e.requestedEnabled === false
      )
      const connected = managedRecord?.trace.find(
        (e) =>
          e.sequence > lastSequence &&
          e.operation === 'connect' &&
          e.phase === 'before'
      )
      check(
        group,
        'actual prior host controls disable and clear DOM styles before managed controls connect',
        previous?.id === priorControl.id &&
          previous.enabled === false &&
          managed?.id !== priorControl.id &&
          managed?.enabled === true &&
          disabled?.enabled === false &&
          connected &&
          disabled.sequence < connected.sequence &&
          stylesEqual(managed.domStyles, priorControl.domStyles) &&
          stylesEqual(connected.domStyles, disabled.domStyles) &&
          oldRecord.disposeCalls === 0,
        {
          prior: priorControl,
          previous,
          managed,
          disabled,
          connected,
          oldRecord,
          managedRecord,
          emptyStyles: empty.observed.domStyles,
        }
      )
      const managedCameraId = mounted.snapshot.observed.camera.id
      let registry = mounted.snapshot.observed.cameraRegistry
      if (report.framework === 'vue') {
        check(
          group,
          'actual saved previous native Tres camera is initially registered',
          registry?.previousCamera != null &&
            registry.previousRegistered === true &&
            registry.activeCamera === managedCameraId,
          registry
        )
        await hostAction('deregisterPreviousCamera')
        registry = (await snapshot(tab)).observed.cameraRegistry
        check(
          group,
          'public native registry removal leaves managed camera active and previous camera absent',
          registry?.previousRegistered === false &&
            !registry.registered.includes(registry.previousCamera) &&
            registry.activeCamera === managedCameraId,
          registry
        )
      } else {
        report.capabilities.push({
          case: group.name,
          feature: 'native camera registry removal',
          status: 'inapplicable',
          framework: 'react',
          reason:
            'Fiber exposes no native Tres camera registry; no registry or passing removal result is fabricated.',
        })
      }
      const removedPreviousCamera = registry?.previousCamera ?? null
      await hostAction('replaceCamera')
      const newerCamera = await wait(
        tab,
        (s) => s.observed.camera?.id !== managedCameraId,
        'actual newer host camera becomes active through public native setter'
      )
      await hostAction('replaceCameraControls')
      const newer = await wait(
        tab,
        (s) =>
          s.observed.nativeControls?.enabled === true &&
          s.observed.nativeControls.id !== managed.id,
        'actual newer native host controls connected'
      )
      const newerControl = newer.observed.nativeControls,
        newerCameraId = newerCamera.observed.camera.id
      check(
        group,
        'genuine newer host control targets current newer actual camera',
        newerControl.object === newerCameraId &&
          newer.observed.camera.id === newerCameraId &&
          newerControl.id !== managed.id,
        {
          camera: newer.observed.camera,
          controls: newerControl,
          domStyles: newer.observed.domStyles,
        }
      )
      const sdkIds = [mesh(newer).material.id, mesh(newer).geometry.id]
      await operation(tab, 'unmount')
      const released = await wait(
        tab,
        (s) =>
          s.observed.meshes.length === 0 &&
          sdkIds.every((id) => disposal(s, id) === 1),
        'managed SDK subtree releases under newer host control/camera'
      )
      const retiredControl = released.observed.controlRecords.find(
        (r) => r.id === managed.id
      )
      check(
        group,
        'managed teardown preserves newer actual camera/native control identity, enabled state and DOM styles',
        released.observed.camera.id === newerCameraId &&
          released.observed.nativeControls?.id === newerControl.id &&
          released.observed.nativeControls.enabled === true &&
          stylesEqual(released.observed.domStyles, newer.observed.domStyles) &&
          stylesEqual(
            released.observed.nativeControls.domStyles,
            newerControl.domStyles
          ) &&
          retiredControl?.disposeCalls === 1 &&
          retiredControl.disposeReturns === 1 &&
          released.observed.controlRecords.find((r) => r.id === priorControl.id)
            ?.disposeCalls === 0,
        {
          newer: {
            camera: newer.observed.camera,
            controls: newerControl,
            styles: newer.observed.domStyles,
          },
          after: {
            camera: released.observed.camera,
            controls: released.observed.nativeControls,
            styles: released.observed.domStyles,
          },
          retiredControl,
        }
      )
      if (report.framework === 'vue') {
        const afterRegistry = released.observed.cameraRegistry
        check(
          group,
          'removed previous native Tres camera is never resurrected by managed teardown',
          removedPreviousCamera != null &&
            afterRegistry?.activeCamera === newerCameraId &&
            !afterRegistry.registered.includes(removedPreviousCamera) &&
            afterRegistry.previousRegistered === false,
          afterRegistry
        )
      }
      async function realHostPointer(label) {
        const before = await snapshot(tab),
          target = tab.locator('.stage canvas').first()
        await target.scrollIntoViewIfNeeded()
        const box = await target.boundingBox()
        if (!box || box.width <= 0 || box.height <= 0)
          throw new Error('Actual host canvas pointer bounds unavailable')
        const controlId = before.observed.nativeControls?.id
        await tab.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5)
        await pointer(tab, 'left', () =>
          tab.mouse.move(box.x + box.width * 0.63, box.y + box.height * 0.59, {
            steps: 12,
          })
        )
        const moved = await wait(
          tab,
          (s) =>
            s.observed.nativeControls?.id === controlId &&
            !same(
              s.observed.camera.position,
              before.observed.camera.position
            ) &&
            renderer(s).renderReturns > renderer(before).renderReturns,
          label + ' genuine pointer camera motion and native rendering'
        )
        const beforeRecord = before.observed.controlRecords.find(
            (r) => r.id === controlId
          ),
          afterRecord = moved.observed.controlRecords.find(
            (r) => r.id === controlId
          )
        check(
          group,
          label +
            ' newer host remains interactive without SDK camera callbacks or control replacement',
          moved.observed.nativeControls.enabled === true &&
            stylesEqual(moved.observed.domStyles, before.observed.domStyles) &&
            afterRecord.updateCalls > beforeRecord.updateCalls &&
            moved.observed.cameraUpdates.length ===
              before.observed.cameraUpdates.length &&
            moved.observed.meshes.length === 0 &&
            renderer(moved).disposeCalls === 0,
          {
            before: {
              camera: before.observed.camera,
              controls: before.observed.nativeControls,
              updates: beforeRecord.updateCalls,
            },
            after: {
              camera: moved.observed.camera,
              controls: moved.observed.nativeControls,
              updates: afterRecord.updateCalls,
            },
          }
        )
        await capture(tab, group, label, settings)
      }
      await realHostPointer('ownership:newer-host-after-sdk-unmount')
      if (report.framework === 'vue') {
        await operation(tab, 'mount')
        await apply(tab, settings)
        const remounted = await capture(
          tab,
          group,
          'ownership:sync-handoff-managed',
          settings
        )
        const sdkControl = remounted.snapshot.observed.nativeControls
        const savedHostControl = remounted.snapshot.observed.previousControls
        const sdkResources = [
          mesh(remounted.snapshot).material.id,
          mesh(remounted.snapshot).geometry.id,
        ]
        const start = remounted.snapshot.observed.ownershipEvents.length
        await hostAction('armControlsHandoffSuccessor')
        await operation(tab, 'unmount')
        const reentered = await wait(
          tab,
          (s) =>
            s.observed.meshes.length === 0 &&
            s.observed.ownershipEvents
              .slice(start)
              .some((e) => e.operation === 'controls-watch-after-successor') &&
            sdkResources.every((id) => disposal(s, id) === 1),
          'genuine Vue flush-sync host controller successor during managed restoration'
        )
        const events = reentered.observed.ownershipEvents.slice(start)
        const arm = events.find(
          (e) => e.operation === 'armControlsHandoffSuccessor'
        )
        const before = events.filter(
          (e) => e.operation === 'controls-watch-before-successor'
        )
        const after = events.filter(
          (e) => e.operation === 'controls-watch-after-successor'
        )
        const successor = reentered.observed.nativeControls
        const sdkRecord = reentered.observed.controlRecords.find(
          (r) => r.id === sdkControl.id
        )
        check(
          group,
          'real synchronous public Vue watcher installs exactly one newer host successor during SDK control handoff',
          arm?.active === sdkControl.id &&
            arm.previous === savedHostControl?.id &&
            before.length === 1 &&
            after.length === 1 &&
            arm.sequence < before[0].sequence &&
            before[0].sequence < after[0].sequence &&
            before[0].previous === sdkControl.id &&
            before[0].next === savedHostControl.id &&
            after[0].previous === sdkControl.id &&
            after[0].successor === successor?.id &&
            successor.id !== sdkControl.id &&
            successor.id !== savedHostControl.id,
          {
            events,
            sdk: sdkControl,
            savedHost: savedHostControl,
            actualSuccessor: successor,
          }
        )
        check(
          group,
          'reentrant SDK cleanup preserves successor enabled/DOM styles/native identity and disposes only its own controller once',
          successor?.enabled === true &&
            successor.id === after[0]?.successor &&
            stylesEqual(reentered.observed.domStyles, after[0]?.domStyles) &&
            stylesEqual(successor.domStyles, after[0]?.domStyles) &&
            reentered.observed.previousControls?.enabled === false &&
            sdkRecord?.disposeCalls === 1 &&
            sdkRecord.disposeReturns === 1 &&
            reentered.observed.controlRecords.find(
              (r) => r.id === savedHostControl.id
            )?.disposeCalls === 0 &&
            reentered.observed.camera.id === newerCameraId,
          {
            actual: successor,
            domStyles: reentered.observed.domStyles,
            watcher: after[0],
            sdkRecord,
            previous: reentered.observed.previousControls,
            camera: reentered.observed.camera,
          }
        )
        await realHostPointer('ownership:sync-successor-after-sdk-unmount')
      } else {
        report.capabilities.push({
          case: group.name,
          feature: 'Vue flush-sync controls handoff successor',
          status: 'inapplicable',
          framework: 'react',
          reason:
            'This regression targets Vue native ref/watch reentry; React newer-host identity/styles/pointer ownership is independently exercised above.',
        })
      }
    })
    await withPage(
      'ownership:saved-disabled-host-state',
      async (tab, group) => {
        const settings = { ...neutral.settings, smoothTime: 0.08 }
        const hostAction = (action, value) =>
          tab.evaluate(
            ({ action, value }) =>
              window.__gradientFeature.hostAction(action, value),
            { action, value }
          )
        await operation(tab, 'unmount')
        await wait(
          tab,
          (s) => s.observed.meshes.length === 0,
          'initial SDK retirement'
        )
        await hostAction('replaceCameraControls')
        await hostAction('setNativeControlsEnabled', false)
        const saved = await snapshot(tab)
        check(
          group,
          'genuine preexisting native host controller starts disabled',
          saved.observed.nativeControls?.enabled === false,
          saved.observed.nativeControls
        )
        await operation(tab, 'mount')
        await apply(tab, settings)
        const mounted = await capture(
          tab,
          group,
          'ownership:saved-disabled-managed',
          settings
        )
        const sdk = mounted.snapshot.observed.nativeControls,
          savedId = saved.observed.nativeControls.id
        check(
          group,
          'managed Gradient takes actual native control authority without disposing disabled saved host',
          sdk.id !== savedId &&
            sdk.enabled === true &&
            mounted.snapshot.observed.previousControls.id === savedId &&
            mounted.snapshot.observed.previousControls.enabled === false &&
            mounted.snapshot.observed.controlRecords.find(
              (r) => r.id === savedId
            )?.disposeCalls === 0,
          mounted.snapshot.observed
        )
        await hostAction('replaceCamera')
        await hostAction('replaceCameraControls')
        const hostStyles = {
          touchAction: 'pan-y',
          userSelect: 'text',
          webkitUserSelect: 'text',
        }
        await hostAction('enableSavedControls', hostStyles)
        const authored = await snapshot(tab),
          newer = authored.observed.nativeControls,
          ids = [mesh(authored).geometry.id, mesh(authored).material.id]
        check(
          group,
          'host explicitly reenables saved controller while SDK stays mounted and authors newer native reference/styles',
          authored.requested.present === true &&
            authored.observed.previousControls.id === savedId &&
            authored.observed.previousControls.enabled === true &&
            newer.id !== sdk.id &&
            newer.id !== savedId &&
            newer.enabled === true &&
            Object.entries(hostStyles).every(
              ([key, value]) => authored.observed.domStyles[key] === value
            ),
          authored.observed
        )
        await operation(tab, 'unmount')
        const released = await wait(
          tab,
          (s) =>
            s.observed.meshes.length === 0 &&
            ids.every((id) => disposal(s, id) === 1),
          'SDK resources retire around host-authored saved-controller changes'
        )
        const old = released.observed.controlRecords.find(
            (r) => r.id === savedId
          ),
          retired = released.observed.controlRecords.find(
            (r) => r.id === sdk.id
          )
        check(
          group,
          'SDK teardown never overwrites newer saved enabled/style values or newer host control/camera reference',
          released.observed.nativeControls.id === newer.id &&
            released.observed.nativeControls.enabled === true &&
            released.observed.camera.id === authored.observed.camera.id &&
            released.observed.previousControls.enabled === true &&
            old?.facts.enabled === true &&
            old.disposeCalls === 0 &&
            released.observed.controlRecords.find((r) => r.id === newer.id)
              ?.disposeCalls === 0 &&
            retired?.disposeCalls === 1 &&
            retired.disposeReturns === 1 &&
            Object.entries(hostStyles).every(
              ([key, value]) => released.observed.domStyles[key] === value
            ),
          { authored: authored.observed, released: released.observed }
        )
        await capture(
          tab,
          group,
          'ownership:saved-disabled-host-survives',
          settings
        )
      }
    )
    await withPage(
      'ownership:foreign-common',
      async (tab, group) => {
        let settings = { ...neutral.settings }
        // The fixture's two public lifecycle consumers already retain the
        // borrowed bridge. Isolate Gradient's effects from those existing hooks.
        await operation(tab, 'setRecipe', neutral)
        await operation(tab, 'unmount')
        await wait(
          tab,
          (state) => state.observed.meshes.length === 0,
          'external host before Gradient mounting'
        )
        const beforeGradient = (await operation(tab, 'hostFacts')).at(-1)
        await operation(tab, 'mount')
        await wait(
          tab,
          (state) => state.observed.meshes.length === 1,
          'external Gradient mounted in the existing native host'
        )
        const baseline = (await operation(tab, 'hostFacts')).at(-1)
        if (!baseline?.baseline)
          throw new Error('Actual host before-Gradient baseline is unavailable')
        function hostPreserved(
          label,
          facts,
          expected,
          sceneObserverTransition = false
        ) {
          const keys = [
            'renderer',
            'scene',
            'camera',
            'cameraPosition',
            'cameraQuaternion',
            'environment',
            'controls',
            'controlsObject',
            'controlsTarget',
            'renderFunction',
            'renderTarget',
            'outputRenderTarget',
            'outputColorSpace',
            'toneMapping',
            'autoClear',
            'onError',
            'onDeviceLost',
            'frameworkAuthority',
          ]
          // onError's scene-bound SDK observation loan may change callable
          // identity. Its authority is separately exercised by native dispatch
          // and exact pre-SDK callback restoration after ALL consumers retire.
          // Never adopt the post-swap observer as the host-owned baseline.
          const identityKeys = sceneObserverTransition
            ? keys.filter((key) => key !== 'onError')
            : keys
          check(
            group,
            label,
            identityKeys.every((key) => equal(facts[key], expected[key])) &&
              facts.closed === false &&
              facts.path.disposals === 0 &&
              facts.path.closeCalls === 0,
            {
              expected,
              actual: facts,
              onErrorPolicy: sceneObserverTransition
                ? 'Genuine native forwarding and final original-host restoration below'
                : 'Exact callable identity',
              originalHostOnError: baseline.baseline.onError,
            }
          )
        }
        hostPreserved(
          'external Gradient preserves the already bridged native host authority',
          baseline,
          beforeGradient
        )
        let prior = await capture(
            tab,
            group,
            'external:base',
            settings,
            null,
            true
          ),
          previousRecipe = neutral
        const originalHostControls = prior.snapshot.observed.controls
        for (const recipe of recipes) {
          await operation(tab, 'setRecipe', recipe)
          await apply(tab, recipe.settings)
          const output = await capture(
            tab,
            group,
            'external:' + recipe.id,
            recipe.externalSettings,
            recipe,
            true
          )
          actual(
            group,
            'external:' + recipe.id,
            output.snapshot,
            recipe.externalSettings,
            2.5,
            recipe.geometry,
            false
          )
          identity(
            group,
            'external:' + recipe.id,
            prior.snapshot,
            output.snapshot,
            {
              variant:
                previousRecipe.shader !== recipe.shader ||
                previousRecipe.type !== recipe.type,
              geometry:
                previousRecipe.type !== recipe.type ||
                (recipe.type === 'plane' &&
                  (previousRecipe.shader === 'glass') !==
                    (recipe.shader === 'glass')),
            }
          )
          hostPreserved(
            'external:' + recipe.id + ' host untouched',
            (await operation(tab, 'hostFacts')).at(-1),
            baseline
          )
          check(
            group,
            'external:' +
              recipe.id +
              ' no managed controls/axes/HDR side effects',
            equal(output.snapshot.observed.controls, originalHostControls) &&
              output.snapshot.observed.axes.length === 0 &&
              output.snapshot.observed.hdrLoads.length === 0 &&
              renderer(output.snapshot).disposeCalls === 0,
            {
              originalHostControls,
              controls: output.snapshot.observed.controls,
              axes: output.snapshot.observed.axes,
              hdrLoads: output.snapshot.observed.hdrLoads,
              renderer: renderer(output.snapshot),
            }
          )
          prior = output
          previousRecipe = recipe
        }
        for (const [action, value] of [
          ['replaceCamera'],
          ['replaceEnvironment'],
          ['replaceControls'],
          ['replaceRender'],
          ['moveControls', [0.35, 0.2, 0]],
        ]) {
          const before = (await operation(tab, 'hostFacts')).at(-1)
          await tab.evaluate(
            ({ action, value }) =>
              window.__gradientFeature.hostAction(action, value),
            { action, value }
          )
          const original = await tab.evaluate(
            ({ label, timeoutMs }) =>
              window.__gradientFeature.captureHost(label, timeoutMs),
            { label: 'host:replacement:' + action, timeoutMs }
          )
          if (report.originals.length >= 256)
            throw new Error('Bounded original PNG capacity exceeded')
          report.originals.push({
            case: group.name,
            label: 'host:replacement:' + action,
            ...original,
            provenance: {
              channel:
                'actual native foreign host completion, not SDK final-frame capture',
              action,
              hostBefore: before,
            },
          })
          const current = (await operation(tab, 'hostFacts')).at(-1)
          check(
            group,
            'host genuinely applies newer ' + action,
            current.renderer === baseline.renderer &&
              current.scene === baseline.scene &&
              current.path.disposals === 0 &&
              current.closed === false &&
              (action === 'replaceCamera'
                ? current.camera !== before.camera &&
                  current.controlsObject === current.camera
                : action === 'replaceEnvironment'
                ? current.environment !== before.environment
                : action === 'replaceControls'
                ? current.controls !== before.controls &&
                  current.controlsObject === current.camera
                : action === 'replaceRender'
                ? current.renderFunction !== before.renderFunction
                : !same(current.controlsTarget, before.controlsTarget)),
            { before, after: current }
          )
        }
        let newer = (await operation(tab, 'hostFacts')).at(-1)
        settings = {
          ...neutral.settings,
          lightType: 'env',
          envPreset: 'lobby',
          grain: 'on',
          toggleAxis: true,
          cAzimuthAngle: 125,
          cPolarAngle: 42,
          cDistance: 3,
          cameraZoom: 7,
          color1: '#21b8da',
          reflection: 0.66,
          uTime: 6.5,
        }
        await apply(tab, settings)
        await capture(
          tab,
          group,
          'external:managed-props-inert',
          settings,
          null,
          true
        )
        hostPreserved(
          'managed-only prop edits cannot overwrite newer foreign state',
          (await operation(tab, 'hostFacts')).at(-1),
          newer
        )
        if (report.framework === 'react') {
          await nativeHostError(tab, group, 'old native scene')
          const beforeScene = await snapshot(tab),
            oldMesh = mesh(beforeScene),
            previousGroup = beforeScene.observed.groups.find(
              (r) => r.id === oldMesh.parent
            ),
            oldIds = [oldMesh.geometry.id, oldMesh.material.id]
          await tab.evaluate(() =>
            window.__gradientFeature.hostAction('replaceScene')
          )
          const rebound = await wait(
            tab,
            (s) =>
              s.observed.sceneReplacement != null &&
              s.observed.scene === s.observed.sceneReplacement.newScene &&
              s.observed.nativeScene === s.observed.scene &&
              s.observed.meshes.length === 1,
            'still-mounted public Gradient follows actual Fiber store.setState scene replacement'
          )
          const replacement = rebound.observed.sceneReplacement,
            fresh = mesh(rebound),
            groupFact = rebound.observed.groups.find(
              (r) => r.id === fresh.parent
            ),
            hostAfterScene = (await operation(tab, 'hostFacts')).at(-1)
          check(
            group,
            'foreign scene replacement attaches Gradient-owned Group/Mesh exclusively to the new real scene',
            rebound.requested.present === true &&
              replacement.oldScene !== replacement.newScene &&
              groupFact?.parent === replacement.newScene &&
              groupFact.children.includes(fresh.id) &&
              replacement.newChildren.includes(groupFact.id) &&
              !replacement.oldChildren.includes(replacement.oldGroup.id) &&
              !replacement.oldChildren.includes(fresh.parent) &&
              equal(fresh.position, oldMesh.position) &&
              equal(fresh.rotation, oldMesh.rotation) &&
              equal(fresh.scale, oldMesh.scale) &&
              equal(groupFact.position, previousGroup?.position) &&
              equal(groupFact.rotation, previousGroup?.rotation) &&
              equal(groupFact.scale, previousGroup?.scale) &&
              disposal(rebound, fresh.geometry.id) === 0 &&
              disposal(rebound, fresh.material.id) === 0 &&
              replacement.oldGroup.parent !== replacement.oldScene &&
              replacement.unrelated.length >= 2 &&
              replacement.unrelated.every(
                (r) =>
                  r.parent === replacement.oldScene &&
                  replacement.oldChildren.includes(r.id)
              ) &&
              replacement.oldEnvironment === replacement.newEnvironment &&
              renderer(rebound).id === renderer(beforeScene).id &&
              renderer(rebound).disposeCalls === 0,
            { before: beforeScene.observed, after: rebound.observed }
          )
          hostPreserved(
            'actual foreign scene swap preserves newer host camera/controls/environment/render intent',
            hostAfterScene,
            { ...newer, scene: hostAfterScene.scene },
            true
          )
          await wait(
            tab,
            (s) => oldIds.every((id) => disposal(s, id) === 1),
            'old Gradient scene resources retire exactly once after scene replacement'
          )
          const visible = await capture(
            tab,
            group,
            'external:new-native-scene-visible',
            settings,
            null,
            true
          )
          check(
            group,
            'new foreign scene physically completes selected host output with its fresh actual Gradient mesh',
            visible.image.completion.scene === replacement.newScene &&
              visible.image.observed.meshes[0]?.id === fresh.id &&
              visible.image.observed.sceneReplacement.newChildren.includes(
                replacement.marker
              ),
            visible.image
          )
          const handle = await tab.evaluateHandle(() => {
            const api = window.__gradientFeature,
              id = api.snapshot().observed.meshes[0].id
            let mesh
            api.raw.current.nativeScene().traverse((object) => {
              if (api.raw.identify(object) === id) mesh = object
            })
            if (!mesh)
              throw new Error('Fresh actual scene Gradient mesh unavailable')
            return mesh
          })
          let visibility
          const failures = []
          try {
            visibility = await handle.evaluate((object) => {
              const previous = object.visible
              object.visible = false
              return previous
            })
            await capture(
              tab,
              group,
              'external:new-native-scene-hidden',
              settings,
              null,
              true
            )
            const pixels = await difference(
              tab,
              visible.entry.label,
              'external:new-native-scene-hidden'
            )
            check(
              group,
              'fresh Gradient mesh contributes actual host physical frame pixels in replacement scene',
              pixels.changedPixels > 0,
              pixels
            )
          } catch (error) {
            failures.push(error)
          } finally {
            try {
              if (visibility !== undefined)
                await handle.evaluate((object, value) => {
                  object.visible = value
                }, visibility)
            } catch (error) {
              failures.push(error)
            }
            try {
              await handle.dispose()
            } catch (error) {
              failures.push(error)
            }
          }
          if (failures.length)
            throw new AggregateError(
              failures,
              'Actual replacement-scene pixel proof'
            )
          newer = hostAfterScene
        } else {
          report.capabilities.push({
            case: group.name,
            feature: 'live foreign native root scene replacement',
            status: 'inapplicable',
            framework: 'vue',
            reason:
              'This proof uses actual public Fiber store.setState({scene}); no interchangeable Tres root-scene API is assumed or simulated. Genuine Vue ref/watch ownership reentry remains independently exercised.',
          })
        }
        const beforeUnmount = await snapshot(tab),
          ids = [
            mesh(beforeUnmount).material.id,
            mesh(beforeUnmount).geometry.id,
          ]
        await operation(tab, 'unmount')
        const unmounted = await wait(
          tab,
          (s) =>
            s.observed.meshes.length === 0 &&
            ids.every((id) => disposal(s, id) === 1),
          'actual external mesh retirement'
        )
        hostPreserved(
          'newer foreign camera/environment/controls/render survive SDK unmount',
          (await operation(tab, 'hostFacts')).at(-1),
          newer
        )
        const hostImage = await tab.evaluate(
          ({ timeoutMs }) =>
            window.__gradientFeature.captureHost(
              'host:after-sdk-unmount',
              timeoutMs
            ),
          { timeoutMs }
        )
        report.originals.push({
          case: group.name,
          label: 'host:after-sdk-unmount',
          ...hostImage,
          provenance: {
            channel:
              'actual native foreign host completion, not SDK final-frame capture',
            actualBackend: renderer(unmounted).liveBackend,
            host: newer,
          },
        })
        const afterHost = await snapshot(tab)
        check(
          group,
          'foreign host continues genuine native drawing after SDK unmount with zero renderer disposal',
          renderer(afterHost).renderReturns >
            renderer(unmounted).renderReturns &&
            renderer(afterHost).disposeCalls === 0 &&
            equal(
              afterHost.native.current.sibling,
              beforeUnmount.native.current.sibling
            ),
          { before: renderer(unmounted), after: renderer(afterHost) }
        )
        if (report.framework === 'react') {
          const replacement = afterHost.observed.sceneReplacement,
            hiddenToHost = await difference(
              tab,
              'external:new-native-scene-hidden',
              'host:after-sdk-unmount'
            )
          check(
            group,
            'replacement native scene retains original host physical output and unrelated old-scene children after Gradient retirement',
            hostImage.completion.scene === replacement.newScene &&
              afterHost.observed.nativeScene === replacement.newScene &&
              replacement.newChildren.includes(replacement.marker) &&
              replacement.unrelated.every(
                (r) =>
                  r.parent === replacement.oldScene &&
                  replacement.oldChildren.includes(r.id)
              ) &&
              !replacement.newChildren.includes(mesh(beforeUnmount).parent) &&
              replacement.oldEnvironment === replacement.newEnvironment &&
              disposal(afterHost, replacement.markerGeometry) === 0 &&
              disposal(afterHost, replacement.markerMaterial) === 0 &&
              hiddenToHost.changedPixels === 0 &&
              renderer(afterHost).disposeCalls === 0,
            { replacement, hiddenToHost, completion: hostImage.completion }
          )
          await nativeHostError(tab, group, 'replacement native scene')
          const beforeRelease = await snapshot(tab)
          await operation(tab, 'releaseForeignObservers')
          await wait(
            tab,
            (s) =>
              s.observed.scene === null &&
              s.native.consumers.every((consumer) => !consumer.mounted),
            'ALL public SDK consumers including the feature observer retire while native host stays mounted'
          )
          await boundaries(tab, 3)
          const releasedHost = (await operation(tab, 'hostFacts')).at(-1)
          hostPreserved(
            'ALL SDK scene observers release back to exact original host callback and preserve every newer host intent',
            releasedHost,
            { ...newer, onError: baseline.baseline.onError }
          )
          check(
            group,
            'actual native RootStore/host renderer retains authority and restores exact host callback after the SDK Probe is gone',
            releasedHost.nativeOwner?.featureObserverMounted === false &&
              releasedHost.nativeOwner.sameRenderer === true &&
              releasedHost.nativeOwner.scene ===
                releasedHost.nativeOwner.hostScene &&
              releasedHost.nativeOwner.camera.id ===
                newer.nativeOwner.camera.id &&
              releasedHost.nativeOwner.controls.id ===
                newer.nativeOwner.controls.id &&
              equal(releasedHost.domStyles, newer.domStyles) &&
              releasedHost.nativeOwner.originalHostOnErrorRestored === true,
            {
              expectedHost: newer.nativeOwner,
              actualHost: releasedHost.nativeOwner,
            }
          )
          const nativeImage = await tab.evaluate(
            ({ timeoutMs }) =>
              window.__gradientFeature.captureNativeHost(
                'host:after-all-sdk-observers-retire',
                timeoutMs
              ),
            { timeoutMs }
          )
          if (report.originals.length >= 256)
            throw new Error('Bounded original PNG capacity exceeded')
          report.originals.push({
            case: group.name,
            label: 'host:after-all-sdk-observers-retire',
            ...nativeImage,
            provenance: {
              channel:
                'Genuine host selected-final completion after ALL SDK hooks retire',
              originalHostOnError: baseline.baseline.onError,
              host: releasedHost,
            },
          })
          const afterRelease = await snapshot(tab),
            hostRecord = renderer(afterRelease),
            beforeRecord = renderer(beforeRelease)
          check(
            group,
            'native host physically submits original output after ALL SDK hooks and observers retire without renderer disposal',
            hostRecord.id === beforeRecord.id &&
              hostRecord.renderReturns > beforeRecord.renderReturns &&
              (hostRecord.liveBackend === 'webgpu'
                ? hostRecord.submitted > beforeRecord.submitted
                : hostRecord.glDraws > beforeRecord.glDraws) &&
              hostRecord.disposeCalls === 0 &&
              nativeImage.completion.channel === 'host' &&
              nativeImage.width > 0 &&
              nativeImage.height > 0,
            {
              before: beforeRecord,
              after: hostRecord,
              completion: nativeImage.completion,
            }
          )
        }
      },
      { host: 'foreign-common', external: true }
    )
    await withPage(
      'ownership:foreign-classic',
      async (tab, group) => {
        const rejected = await wait(
          tab,
          (s) => s.errors.some((e) => e.error?.code === 'unsupported-renderer'),
          'actual classic renderer typed modern node rejection'
        )
        const host = (await operation(tab, 'hostFacts')).at(-1)
        check(
          group,
          'real initialized classic host rejects modern entry, not a timeout or constructor-wording gate',
          host?.classic === true &&
            host.actualBackend === 'webgl2' &&
            host.closed === false &&
            host.path.disposals === 0 &&
            rejected.observed.meshes.length === 0 &&
            rejected.errors.some(
              (e) => e.error.code === 'unsupported-renderer'
            ),
          { host, originalErrors: rejected.errors }
        )
        const before = rejected.native.renderers.find(
          (r) => r.id === host.renderer
        )
        const original = await tab.evaluate(
          ({ timeoutMs }) =>
            window.__gradientFeature.captureHost(
              'classic:host-survives-rejection',
              timeoutMs
            ),
          { timeoutMs }
        )
        report.originals.push({
          case: group.name,
          label: 'classic:host-survives-rejection',
          ...original,
          provenance: {
            channel:
              'actual classic host completed output, never a modern Gradient accepted frame',
            host,
          },
        })
        const after = (await snapshot(tab)).native.renderers.find(
          (r) => r.id === host.renderer
        )
        check(
          group,
          'classic host actually renders and stays live after typed rejection',
          after.renderReturns > before.renderReturns &&
            after.glDraws > before.glDraws &&
            after.disposeCalls === 0,
          { before, after }
        )
      },
      { host: 'foreign-classic', external: true, initialize: false }
    )
  }
  const callerPreserved = !page.isClosed() && page.url() === callerURL
  const finalGroup = { name: 'caller', checks: [] }
  check(
    finalGroup,
    'caller page remains open and unmodified',
    callerPreserved,
    { before: callerURL, after: page.isClosed() ? null : page.url() }
  )
  report.status = report.failures.length
    ? 'failed'
    : selected.length === groups.length
    ? 'passed'
    : 'partial'
  return report
}

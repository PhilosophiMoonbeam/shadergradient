// Parent-run real packed-consumer qualification. Importing this module does nothing.
// All dependencies/helpers live inside the export for CLI Function.toString transport.
// Original PNGs and failed observations are evidence, never a substitute for parent review.
export async function qualifyNativeSource(page, options = {}) {
  const report = {
    status: 'partial',
    checks: [],
    failures: [],
    capabilities: [],
    cases: [],
    captures: [],
    provenance: {
      fixture: 'native-smoke ?mode=source',
      schemaVersion: 1,
      protocol: 'docs/RENDERING-CONTRACT.md section 8',
      boundary:
        'Synchronous public subscribeFrames loan of genuine selected native final output',
      canonicalComposition: false,
      hardwareClaim: false,
      limitations: [
        'One actual browser/backend cell only; auto common-GL and presenting WebGPU require separate parent executions.',
        'Dependency housekeeping RAF is not SDK temporal work. Pause is judged by native draws, submits, publications, copies and live uTime.',
        'PNG originals and exact same-loan crop checks do not establish canonical Lab art parity or hardware coverage.',
      ],
    },
  }
  const invalid = (message) => {
    report.status = 'failed'
    report.failures.push({ case: 'options', check: message })
    return report
  }
  if (!options || typeof options !== 'object' || Array.isArray(options))
    return invalid('options must be an object')
  const {
    backend = 'auto',
    timeoutMs = 30000,
    idleMs = 500,
    cycles = 2,
    framework = 'svelte',
    cases,
  } = options
  if (!['auto', 'webgl2'].includes(backend))
    return invalid('backend must be auto or webgl2')
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000)
    return invalid('timeoutMs must be an integer in 1000..120000')
  if (!Number.isInteger(idleMs) || idleMs < 500 || idleMs > 5000)
    return invalid('idleMs must be an integer in 500..5000')
  if (!Number.isInteger(cycles) || cycles < 1 || cycles > 5)
    return invalid('cycles must be an integer in 1..5')
  if (!['svelte', 'vue', 'react'].includes(framework))
    return invalid('framework must be svelte, vue or react')
  const defaultPeers =
    framework === 'react'
      ? {
          react: '18.3.1',
          'react-dom': '18.3.1',
          '@react-three/fiber': '8.18.0',
          three: '0.186.1',
        }
      : framework === 'vue'
        ? { vue: '3.5.42', '@tresjs/core': '5.9.0', three: '0.186.1' }
        : {}
  if (
    options.expectedPeers !== undefined &&
    (!options.expectedPeers ||
      typeof options.expectedPeers !== 'object' ||
      Array.isArray(options.expectedPeers) ||
      Object.entries(options.expectedPeers).some(
        ([name, version]) =>
          ![
            'vue',
            '@tresjs/core',
            'react',
            'react-dom',
            '@react-three/fiber',
            'three',
            '@shadergradient/core',
            '@shadergradient/three',
            '@shadergradient/vue',
            '@shadergradient/react',
          ].includes(name) ||
          typeof version !== 'string' ||
          !version
      ))
  )
    return invalid(
      'expectedPeers must map public peer/package names to explicit nonempty installed versions'
    )
  const expectedPeers = { ...defaultPeers, ...options.expectedPeers }
  if (framework !== 'svelte')
    report.provenance.expectedPeers = { ...expectedPeers }
  if (
    cases !== undefined &&
    (!Array.isArray(cases) ||
      cases.length < 1 ||
      cases.length > 64 ||
      cases.some((name) => typeof name !== 'string' || !name) ||
      new Set(cases).size !== cases.length)
  )
    return invalid('cases must be a nonempty bounded unique case-name array')
  const encounteredCases = new Set()
  if (cases !== undefined) report.provenance.selectedCases = [...cases]
  report.provenance.framework = framework
  if (framework !== 'svelte') {
    report.provenance.fixture =
      'modern-source-smoke ?mode=source&framework=' + framework
    report.provenance.inapplicable = [
      {
        case: 'native-facade-demand-callback-exceptions-protocol-only',
        reason:
          framework === 'vue'
            ? 'Svelte rune-only getter reactivity is not part of the Vue markRaw Core factory; real Vue components and consumer DOM subscribe to Core.'
            : 'Svelte rune-only getter reactivity is not part of the React plain Core factory; real React components and consumer DOM subscribe to Core.',
        status: 'not-applicable',
      },
    ]
    if (framework === 'vue' && backend !== 'webgl2') {
      report.provenance.inapplicable.push(
        {
          case: 'vue-WebGL2-restore-release-final-demand-in-loading',
          reason:
            'Requires a forced common WebGL2 cell with genuine context restoration.',
          status: 'not-applicable',
        },
        {
          case: 'vue-WebGL2-restore-retained-demand-control',
          reason:
            'Requires a forced common WebGL2 cell with genuine context restoration.',
          status: 'not-applicable',
        }
      )
    }
  }
  let base, context, callerURL
  try {
    callerURL = page.url()
    context = page.context()
    base = new URL(options.baseURL ?? callerURL)
    if (!['http:', 'https:'].includes(base.protocol))
      throw Error('HTTP(S) consumer URL required')
    base.pathname = '/'
    base.search = ''
    base.hash = ''
  } catch (error) {
    return invalid(String(error.message ?? error))
  }
  const owned = new Set()
  const text = (error) => String(error?.stack ?? error)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  function check(group, name, passed, evidence = null) {
    const row = {
      case: group.name,
      name,
      status: passed ? 'passed' : 'failed',
      evidence,
    }
    group.checks.push(row)
    report.checks.push(row)
    if (!passed) report.failures.push(row)
    return Boolean(passed)
  }
  function blocked(group, name, evidence) {
    const row = { case: group.name, name, status: 'blocked', evidence }
    group.checks.push(row)
    report.checks.push(row)
  }
  const snap = (tab) =>
    tab.evaluate(() => window.__nativeSource?.snapshot() ?? null)
  const op = (tab, method, ...args) =>
    tab.evaluate(
      ({ method, args }) => {
        const api = window.__nativeSource
        if (!api || typeof api[method] !== 'function')
          throw Error('Missing fixture operation ' + method)
        return api[method](...args)
      },
      { method, args }
    )
  async function until(tab, predicate, label) {
    const deadline = Date.now() + timeoutMs
    let actual
    do {
      actual = await snap(tab)
      if (actual && predicate(actual)) return actual
      await tab.waitForTimeout(25)
    } while (Date.now() < deadline)
    const error = Error('Timed out observing: ' + label)
    error.evidence = actual
    throw error
  }
  const live = (s, name) =>
    s.native.renderers.filter(
      (r) =>
        (!name || s.handles[name].rendererIds.includes(r.id)) &&
        r.disposeSettled === 0
    )
  const retired = (s, ids) =>
    ids.every((id) =>
      s.native.renderers.some(
        (r) => r.id === id && r.disposeCalls === 1 && r.disposeSettled === 1
      )
    )
  const clear = (s, names) =>
    names.every((name) => {
      const v = s.views[name]
      return (
        v.fallbackVisible &&
        ((v.bufferWidth === 0 && v.bufferHeight === 0 && v.pixels === null) ||
          (v.pixels &&
            v.pixels.nonzeroAlpha === 0 &&
            v.pixels.nonzeroRGB === 0))
      )
    })
  const ready = (s, names) =>
    names.every((name) => s.handles[name].state.status === 'ready')
  function genuine(group, s, name) {
    const h = s.handles[name],
      f = h.lastFrame
    const r = f && s.native.renderers.find((r) => r.id === f.rendererId)
    const available = Boolean(
      f &&
        r &&
        h.rendererIds.includes(r.id) &&
        ['webgpu', 'webgl2'].includes(r.backend) &&
        r.initResolved > 0 &&
        r.defaultReturns > 0 &&
        (r.backend === 'webgpu' ? r.gpuSubmits > 0 : r.glDraws > 0) &&
        Number.isInteger(f.width) &&
        f.width > 0 &&
        Number.isInteger(f.height) &&
        f.height > 0
    )
    report.capabilities.push({
      case: group.name,
      source: name,
      preference: backend,
      available,
      actualBackend: r?.backend ?? null,
      renderer: r ?? null,
      frame: f,
    })
    check(
      group,
      name +
        ' publishes genuine inspected backend output, not constructor/readiness wording',
      available,
      { handle: h, renderer: r }
    )
    if (r && backend === 'webgl2')
      check(
        group,
        'forced webgl2 observes real WebGL2 draws',
        r.backend === 'webgl2',
        r
      )
  }
  async function reactive(tab, group) {
    const s = await snap(tab)
    const dom = await tab.evaluate(() => {
      const node = document.querySelector('[data-source-handle="A"]')
      return (
        node && {
          state: {
            status: node.dataset.nativeStatus,
            generation: Number(node.dataset.nativeGeneration),
          },
          demand: {
            visibleViews: Number(node.dataset.nativeVisibleViews),
            pendingFrames: Number(node.dataset.nativePendingFrames),
          },
        }
      )
    })
    const h = s.handles.A
    check(
      group,
      framework !== 'svelte'
        ? 'public Core subscriptions update real ' +
            (framework === 'react' ? 'React' : 'Vue') +
            ' rendered state/demand display'
        : 'native rune getters update the real rendered state/demand display',
      Boolean(dom) &&
        same(dom.state, {
          status: h.state.status,
          generation: h.state.generation,
        }) &&
        same(dom.demand, h.demand) &&
        same(h.reactive.state, dom.state) &&
        same(h.reactive.demand, dom.demand),
      { dom, handle: h }
    )
  }
  async function idle(tab, group, label, names = ['A', 'B']) {
    // Settle an explicit invalidation first; never call capture during this observation.
    await tab.waitForTimeout(idleMs)
    const a = await snap(tab)
    await tab.waitForTimeout(idleMs)
    const b = await snap(tab)
    const facts = (s, name) => ({
      metrics: s.handles[name].metrics,
      publications: s.handles[name].publications,
      times:
        s.handles[name].observed?.meshes?.map((m) => m.material.values.uTime) ??
        null,
    })
    for (const name of names)
      if (live(b, name).length) {
        const times = facts(b, name).times
        check(
          group,
          label +
            ': ' +
            name +
            ' pause observes real finite native time uniforms',
          Array.isArray(times) &&
            times.length === 1 &&
            times.every(Number.isFinite),
          times
        )
      }
    for (const name of names)
      check(
        group,
        label + ': ' + name + ' paused SDK work remains exactly idle',
        same(facts(a, name), facts(b, name)),
        { before: facts(a, name), after: facts(b, name) }
      )
    return b
  }
  function expectErrors(group, before, after, codes) {
    after.native.errors.forEach((row, index) => {
      if (
        index >= before.native.errors.length &&
        codes.includes(row.error?.code)
      )
        group.expectedErrors.add(index)
    })
  }
  // This runs only in the qualifier-owned alpha case document. The fixture's
  // native draw observer calls through to these WebGL functions. Track the
  // drawn attachment actually sampled by the presentation draw, not another
  // framebuffer of the right size (transmission and HDR have their own).
  function installGrainAlphaObservation() {
    if (typeof WebGL2RenderingContext === 'undefined') return
    const proto = WebGL2RenderingContext.prototype
    let observe
    const hooks = [
      'drawArrays',
      'drawElements',
      'drawArraysInstanced',
      'drawElementsInstanced',
    ].map((name) => {
      const descriptor = Object.getOwnPropertyDescriptor(proto, name)
      const draw = proto[name]
      const wrapper = function (...args) {
        const result = Reflect.apply(draw, this, args)
        observe?.(this)
        return result
      }
      Object.defineProperty(proto, name, {
        configurable: true,
        enumerable: descriptor?.enumerable ?? false,
        writable: true,
        value: wrapper,
      })
      return { name, descriptor, wrapper }
    })

    function sampledTarget(gl, targets) {
      const program = gl.getParameter(gl.CURRENT_PROGRAM)
      const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)
      const oldUnit = gl.getParameter(gl.ACTIVE_TEXTURE)
      const inputs = new Set()
      try {
        for (let i = 0; i < count; i++) {
          const uniform = gl.getActiveUniform(program, i)
          if (uniform.type !== gl.SAMPLER_2D || uniform.size !== 1) continue
          const location = gl.getUniformLocation(program, uniform.name)
          gl.activeTexture(gl.TEXTURE0 + gl.getUniform(program, location))
          const target = targets.get(gl.getParameter(gl.TEXTURE_BINDING_2D))
          if (target) inputs.add(target)
        }
      } finally {
        gl.activeTexture(oldUnit)
      }
      if (inputs.size !== 1)
        throw Error(`Expected one drawn grain input, observed ${inputs.size}`)
      return inputs.values().next().value
    }

    window.__sourceGrainAlpha = {
      async capture(api, args) {
        const records = new WeakMap()
        let native, finalPixels, release
        observe = (gl) => {
          let record = records.get(gl.canvas)
          if (!record) {
            record = {
              gl,
              targets: new Map(),
              framebuffers: new Set(),
              finals: 0,
            }
            records.set(gl.canvas, record)
          }
          try {
            const framebuffer = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)
            if (framebuffer === null) {
              record.finals++
              record.target = sampledTarget(gl, record.targets)
            } else if (!record.framebuffers.has(framebuffer)) {
              record.framebuffers.add(framebuffer)
              const target = gl.DRAW_FRAMEBUFFER,
                color = gl.COLOR_ATTACHMENT0
              const type = gl.getFramebufferAttachmentParameter(
                target,
                color,
                gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE
              )
              if (type === gl.TEXTURE) {
                const texture = gl.getFramebufferAttachmentParameter(
                  target,
                  color,
                  gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME
                )
                record.targets.set(texture, {
                  framebuffer,
                  viewport: Array.from(gl.getParameter(gl.VIEWPORT)),
                  samples: gl.getParameter(gl.SAMPLES),
                })
              }
            }
          } catch (error) {
            record.error = String(error)
          }
        }
        try {
          release = api.handles.A.subscribeFrames((frame, token) => {
            if (native) return
            observe = undefined
            const { width, height, sequence } = frame
            native = { width, height, sequence, generation: token.generation }
            try {
              const record = records.get(frame.canvas)
              if (record?.error) throw Error(record.error)
              const target = record?.target
              if (record?.finals !== 1 || !target)
                throw Error(
                  'No unique grain presentation draw in the public loan'
                )
              const { gl } = record
              const [x, y, w, h] = target.viewport
              if (
                x !== 0 ||
                y !== 0 ||
                w !== width ||
                h !== height ||
                target.samples !== 0
              )
                throw Error(
                  'Grain input is not a full-size single-sample attachment'
                )
              if (
                gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) !== null ||
                gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) !== null
              )
                throw Error(
                  'Public loan has unexpected GL draw or pixel pack bindings'
                )
              const oldRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING)
              try {
                function read(framebuffer, component, bits, formatKey) {
                  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer)
                  const attachment = framebuffer
                    ? gl.COLOR_ATTACHMENT0
                    : gl.BACK
                  const parameter = (key) =>
                    gl.getFramebufferAttachmentParameter(
                      gl.READ_FRAMEBUFFER,
                      attachment,
                      key
                    )
                  const layout = {
                    component: parameter(
                      gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE
                    ),
                    rgbaBits: [
                      gl.FRAMEBUFFER_ATTACHMENT_RED_SIZE,
                      gl.FRAMEBUFFER_ATTACHMENT_GREEN_SIZE,
                      gl.FRAMEBUFFER_ATTACHMENT_BLUE_SIZE,
                      gl.FRAMEBUFFER_ATTACHMENT_ALPHA_SIZE,
                    ].map(parameter),
                  }
                  native[formatKey] = layout
                  if (
                    layout.component !== component ||
                    layout.rgbaBits.some((size) => size !== bits)
                  )
                    throw Error(
                      `Unsupported ${formatKey} attachment: ${JSON.stringify(layout)}`
                    )
                  const float = component === gl.FLOAT
                  const data = float
                    ? new Float32Array(width * height * 4)
                    : new Uint8Array(width * height * 4)
                  gl.readPixels(
                    0,
                    0,
                    width,
                    height,
                    gl.RGBA,
                    float ? gl.FLOAT : gl.UNSIGNED_BYTE,
                    data
                  )
                  const error = gl.getError()
                  if (error !== gl.NO_ERROR)
                    throw Error(
                      `${formatKey} native read has GL error 0x${error.toString(16)}`
                    )
                  return data
                }
                const scene = read(target.framebuffer, gl.FLOAT, 16, 'scene')
                finalPixels = read(null, gl.UNSIGNED_NORMALIZED, 8, 'canvas')
                native.quantizedAlphaMismatches = 0
                for (let i = 3; i < scene.length; i += 4) {
                  const alpha = scene[i]
                  const expected = Math.round(
                    Math.min(1, Math.max(0, alpha)) * 255
                  )
                  if (!Number.isFinite(alpha) || expected !== finalPixels[i])
                    native.quantizedAlphaMismatches++
                }
              } finally {
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, oldRead)
              }
            } catch (error) {
              native.error = String(error)
            }
          })
          const original = await api.captureSources(...args)
          const frame = original.frames.A
          native ??= { error: 'Missing synchronous native alpha loan' }
          if (!native.error) {
            const image = api.imagePixels(args[1], 'A')
            if (
              native.generation !== frame.generation ||
              native.sequence !== frame.sequence ||
              native.width !== frame.width ||
              native.height !== frame.height ||
              image.width !== frame.width ||
              image.height !== frame.height ||
              image.data.length !== finalPixels.length
            ) {
              native.error =
                'Native alpha and Canvas2D captures do not identify one public frame'
            } else {
              native.pixels = frame.width * frame.height
              native.publicAlphaMismatches = 0
              for (let y = 0; y < frame.height; y++) {
                const bottom = y * frame.width
                const top = (frame.height - y - 1) * frame.width
                for (let x = 0; x < frame.width; x++)
                  if (
                    finalPixels[(bottom + x) * 4 + 3] !==
                    image.data[(top + x) * 4 + 3]
                  )
                    native.publicAlphaMismatches++
              }
            }
          }
          return { original, nativeGrainAlpha: native }
        } finally {
          observe = undefined
          release?.()
        }
      },
      dispose() {
        for (const { name, descriptor, wrapper } of hooks) {
          if (proto[name] !== wrapper) continue
          if (descriptor) Object.defineProperty(proto, name, descriptor)
          else Reflect.deleteProperty(proto, name)
        }
        delete window.__sourceGrainAlpha
      },
    }
  }

  async function capture(
    tab,
    group,
    label,
    names,
    dimensions = {},
    resumeOutput = false,
    observeGrainAlpha = false
  ) {
    // Match tests/parity/package-consumers.mjs:1861–1864: same-loan copies allow
    // at most two RGBA8 code values; re-reading the same live View stays exact.
    const maximumCopyChannelDelta = 2
    const beforeCapture = await snap(tab)
    const selectedSources = [
      ...new Set(names.map((name) => beforeCapture.views[name].source)),
    ]
    const args = [selectedSources, label, timeoutMs, resumeOutput]
    const { original, nativeGrainAlpha } = observeGrainAlpha
      ? await tab.evaluate(async (args) => {
          const api = window.__nativeSource
          return window.__sourceGrainAlpha
            ? window.__sourceGrainAlpha.capture(api, args)
            : {
                original: await api.captureSources(...args),
                nativeGrainAlpha: {
                  error: 'Missing WebGL2 grain alpha observer',
                },
              }
        }, args)
      : { original: await op(tab, 'captureSources', ...args) }
    // Keep original full producer, View, reference PNGs and immutable metadata, including failed cells.
    report.captures.push({ case: group.name, ...original })
    const s = await snap(tab)
    for (const name of [...new Set(names.map((n) => s.views[n].source))])
      genuine(group, s, name)
    const oracle = await tab.evaluate(
      ({ label, names }) => {
        const api = window.__nativeSource,
          record = api.image(label),
          results = {}
        const compare = (a, b) => {
          if (
            a.width !== b.width ||
            a.height !== b.height ||
            a.data.length !== b.data.length
          )
            return {
              dimensionsMatch: false,
              maximum: null,
              changedChannels: null,
            }
          let maximum = 0,
            changedChannels = 0
          for (let i = 0; i < a.data.length; i++) {
            const d = Math.abs(a.data[i] - b.data[i])
            maximum = Math.max(maximum, d)
            if (d) changedChannels++
          }
          return { dimensionsMatch: true, maximum, changedChannels }
        }
        for (const name of names) {
          const v = record.views[name]
          if (!v) {
            results[name] = { missing: true }
            continue
          }
          const p = api.imagePixels(label, v.provenance.source)
          const actual = api.imagePixels(label, name),
            fixtureReference = api.imagePixels(label, name, true)
          const directReference = api.imagePixels(label, name, 'direct'),
            directView = api.imagePixels(label, name, 'direct-view')
          const source = document.createElement('canvas'),
            reference = document.createElement('canvas')
          source.width = p.width
          source.height = p.height
          const input = source.getContext('2d', { willReadFrequently: true })
          input.putImageData(
            new ImageData(new Uint8ClampedArray(p.data), p.width, p.height),
            0,
            0
          )
          reference.width = actual.width
          reference.height = actual.height
          const ctx = reference.getContext('2d', { willReadFrequently: true })
          const scale = Math.max(
            actual.width / p.width,
            actual.height / p.height
          )
          const width = actual.width / scale,
            height = actual.height / scale
          const crop = {
            x: (p.width - width) / 2,
            y: (p.height - height) / 2,
            width,
            height,
          }
          ctx.drawImage(
            source,
            crop.x,
            crop.y,
            width,
            height,
            0,
            0,
            actual.width,
            actual.height
          )
          const independent = {
            width: actual.width,
            height: actual.height,
            data: ctx.getImageData(0, 0, actual.width, actual.height).data,
          }
          const canvas = document.querySelector(
            '[data-source-view="' + name + '"] canvas'
          )
          const current = canvas && {
            width: canvas.width,
            height: canvas.height,
            data: canvas
              .getContext('2d')
              .getImageData(0, 0, canvas.width, canvas.height).data,
          }
          results[name] = {
            crop,
            producer: { width: p.width, height: p.height },
            view: { width: actual.width, height: actual.height },
            direct: compare(directView, directReference),
            current: current ? compare(directView, current) : null,
            diagnostics: {
              reconstructedFromProducerImageData: compare(actual, independent),
              legacyReferenceVersusReconstructed: compare(
                fixtureReference,
                independent
              ),
              legacyViewVersusDirectView: compare(actual, directView),
              legacyDifference: v.difference,
              doubleCopyOracleDifference: v.doubleCopyOracle.difference,
            },
          }
        }
        return results
      },
      { label, names }
    )
    for (const name of names) {
      const v = original.views[name],
        o = oracle[name],
        source = s.views[name].source
      const f = original.frames[source],
        p = original.producers[source]
      const provenance = Boolean(
        v &&
          f &&
          p &&
          v.provenance.source === source &&
          v.provenance.kind === 'public-subscribeFrames' &&
          v.provenance.synchronous === true &&
          v.provenance.generation === f.generation &&
          v.provenance.sequence === f.sequence &&
          v.provenance.rendererId === f.rendererId &&
          v.copy.generation === f.generation &&
          v.copy.sequence === f.sequence &&
          p.width === f.width &&
          p.height === f.height
      )
      check(
        group,
        label +
          ': ' +
          name +
          ' belongs to the exact current borrowed final frame',
        provenance,
        {
          frame: f,
          producer: p && {
            width: p.width,
            height: p.height,
            provenance: p.provenance,
          },
          view: v && { provenance: v.provenance, copy: v.copy },
        }
      )
      check(
        group,
        label +
          ': ' +
          name +
          ' exact independent center-cover pixels and live View pixels',
        Boolean(
          o &&
            !o.missing &&
            o.direct.dimensionsMatch &&
            o.direct.maximum <= maximumCopyChannelDelta &&
            o.current?.dimensionsMatch &&
            o.current.changedChannels === 0 &&
            o.current.maximum === 0 &&
            v.directOracle.difference.maximum <= maximumCopyChannelDelta &&
            v.directOracle.provenance.kind === 'direct-borrowed-canvas-cover' &&
            v.directOracle.provenance.synchronous === true &&
            v.directOracle.provenance.context === 'default-2d' &&
            v.directOracle.provenance.input ===
              'original-borrowed-frame.canvas' &&
            v.directOracle.provenance.viewInput === 'live-view.canvas' &&
            v.directOracle.provenance.generation === f.generation &&
            v.directOracle.provenance.sequence === f.sequence &&
            v.directOracle.provenance.rendererId === f.rendererId
        ),
        o
      )
      if (dimensions[name])
        check(
          group,
          label + ': ' + name + ' exact bounded raster dimensions',
          same(o?.view, dimensions[name]),
          { expected: dimensions[name], observed: o?.view }
        )
      check(
        group,
        label +
          ': ' +
          name +
          ' captured valid copy and current fallback matches current source publication',
        provenance &&
          !s.views[name].fallbackVisible &&
          s.views[name].lastGeneration === s.handles[source].state.generation &&
          s.views[name].lastGeneration === f?.generation &&
          s.views[name].lastSequence ===
            s.handles[source].lastFrame?.sequence &&
          s.views[name].lastSequence >= v.copy.sequence,
        {
          capturedFrame: f,
          capturedCopy: v?.copy,
          currentView: s.views[name],
          currentState: s.handles[source].state,
          currentFrame: s.handles[source].lastFrame,
        }
      )
    }
    return { original, snapshot: s, oracle, nativeGrainAlpha }
  }
  async function mountViews(tab, names) {
    for (const name of names)
      await op(tab, 'setView', name, { mounted: true, visible: true })
    return until(
      tab,
      (s) =>
        names.every(
          (name) => s.views[name].visible && !s.views[name].fallbackVisible
        ),
      'real visible fresh Views ' + names
    )
  }
  async function withPage(name, work, preset = null, options = {}) {
    encounteredCases.add(name)
    if (cases !== undefined && !cases.includes(name)) return
    const clientRoot = options.reactRoot === 'client'
    const group = options.group ?? {
      name,
      status: 'partial',
      checks: [],
      evidence: {},
      expectedErrors: new Set(),
    }
    if (!options.group) report.cases.push(group)
    let tab
    try {
      tab = await context.newPage()
      owned.add(tab)
      tab.setDefaultTimeout(timeoutMs)
      if (options.initScript) await tab.addInitScript(options.initScript)
      await tab.setViewportSize({ width: 1100, height: 1300 })
      await tab.emulateMedia({ reducedMotion: 'no-preference' })
      const url = new URL(base)
      if (preset !== null) url.search = ''
      url.searchParams.set('mode', 'source')
      if (framework !== 'svelte') url.searchParams.set('framework', framework)
      url.searchParams.set('backend', backend)
      if (clientRoot) url.searchParams.set('reactRoot', 'client')
      else url.searchParams.delete('reactRoot')
      url.searchParams.set('animate', 'off')
      url.searchParams.set('lightType', '3d')
      url.searchParams.set('grain', 'off')
      if (preset !== null) url.searchParams.set('preset', preset)
      await tab.goto(url.href, {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      })
      const initial = await until(
        tab,
        (s) =>
          s.schemaVersion === 1 &&
          (clientRoot
            ? s.reactMount?.kind === 'client' && s.reactLifetime.setups > 0
            : s.ssr.hydrated),
        clientRoot ? 'real client-root source mount' : 'real source hydration'
      )
      group.evidence[clientRoot ? 'clientInitial' : 'initial'] = initial
      check(
        group,
        framework !== 'svelte'
          ? 'two independently created equal-label ' +
              (framework === 'react' ? 'React' : 'Vue') +
              '/Core handles'
          : 'two independently created equal-label native/Core handles',
        initial.handles.A.factory ===
          (framework !== 'svelte' ? framework : 'native') &&
          initial.handles.B.factory === 'core' &&
          initial.handles.A.label === initial.handles.B.label &&
          initial.handles.A.identity !== initial.handles.B.identity &&
          initial.ssr.handlesDistinct,
        initial.handles
      )
      await until(
        tab,
        (s) => s.handles.A.producerMounted && s.handles.B.producerMounted,
        'actual mounted Source reservations'
      )
      await work(tab, group)
    } catch (error) {
      const actual =
        error.evidence ?? (tab ? await snap(tab).catch(() => null) : null)
      if (
        actual?.native &&
        !actual.native.renderers.some(
          (r) =>
            r.defaultReturns > 0 &&
            (r.backend === 'webgpu'
              ? r.gpuSubmits > 0
              : r.backend === 'webgl2' && r.glDraws > 0)
        )
      )
        report.capabilities.push({
          case: name,
          preference: backend,
          available: false,
          reason:
            'No genuine completed native output observed; scenario failure is not a graphics pass',
          renderers: actual.native.renderers,
          errors: actual.native.errors,
        })
      check(
        group,
        'scenario completes without qualification exception',
        false,
        { error: text(error), actual }
      )
    } finally {
      if (tab) {
        try {
          const beforeCleanup = await snap(tab).catch(() => null)
          // Gates are released BEFORE awaiting component/SDK/host cleanup, including on failure.
          const cleanup = await tab.evaluate(async () => {
            const api = window.__nativeSource
            if (!api) return { missing: true }
            const failures = []
            for (const method of ['releaseHDR', 'releaseDisposal']) {
              try {
                api[method]()
              } catch (error) {
                failures.push(String(error?.stack ?? error))
              }
            }
            let final
            try {
              final = await api.teardown()
            } catch (error) {
              failures.push(String(error?.stack ?? error))
              try {
                final = api.snapshot()
              } catch (observation) {
                failures.push(String(observation?.stack ?? observation))
              }
            }
            return { final, failures }
          })
          group.evidence[clientRoot ? 'clientCleanup' : 'cleanup'] = cleanup
          const s = cleanup.final
          check(
            group,
            'actual owner teardown resolves without swallowed errors',
            !cleanup.missing && cleanup.failures.length === 0,
            cleanup
          )
          if (s) {
            check(
              group,
              'all real renderer retirements settle exactly once before page close',
              s.cleanup.stopped &&
                s.cleanup.retired &&
                s.cleanup.pendingCaptures === 0 &&
                s.cleanup.requests === 0 &&
                s.cleanup.subscriptions === 0 &&
                s.cleanup.gates === 0 &&
                s.native.heldHDR === 0 &&
                s.native.heldDisposals === 0 &&
                s.native.renderers.every(
                  (r) => r.disposeCalls === 1 && r.disposeSettled === 1
                ),
              { cleanup: s.cleanup, renderers: s.native.renderers }
            )
            check(
              group,
              'caller-owned handles are terminal only after explicit caller teardown',
              ['A', 'B'].every(
                (n) =>
                  s.handles[n].state.status === 'disposed' &&
                  s.handles[n].demand.visibleViews === 0 &&
                  s.handles[n].demand.pendingFrames === 0
              ),
              s.handles
            )
            if (framework === 'react') {
              check(
                group,
                'every observed React effect setup and scene lease retires exactly once (' +
                  (clientRoot ? 'createRoot' : 'hydrateRoot') +
                  ')',
                s.reactLifetime.setups > 0 &&
                  s.reactLifetime.setups === s.reactLifetime.cleanups &&
                  s.reactLifetime.scenes.every(
                    (row) => row.setups === 1 && row.cleanups === 1
                  ),
                s.reactLifetime
              )
            }
            const disposable = s.native.resources.filter((r) => r.disposable)
            const retirement = disposable.map((r) => ({
              ...r,
              before:
                beforeCleanup?.native.resources.find((p) => p.id === r.id)
                  ?.disposals ?? 0,
            }))
            check(
              group,
              'all structurally disposable resources released, with exactly one final target retirement independent of resizing',
              Boolean(beforeCleanup) &&
                retirement.every((r) =>
                  r.isRenderTarget
                    ? r.retirementDisposals === 1 &&
                      r.disposals ===
                        r.resizeDisposals + r.retirementDisposals &&
                      r.unattributedDisposals === 0
                    : r.disposals >= 1 && r.disposals - r.before <= 1
                ),
              {
                resources: retirement,
                policy:
                  'Raw totals are retained. Only a synchronous public r186 changed-dimension setSize -> dispose -> dispatch chain counts as resize, including a pending resize after the pre-cleanup snapshot; every target still requires exactly one separate final retirement.',
              }
            )
            const targets = retirement.filter((r) => r.isRenderTarget)
            check(
              group,
              'each real target resize dispatch is attributed to one successful changed-dimension public setSize call',
              targets.every(
                (r) =>
                  r.resizeFailures === 0 &&
                  r.evidenceDropped === 0 &&
                  r.lifecycle
                    .filter((row) => row.kind === 'setSize')
                    .every(
                      (row) =>
                        row.status === 'returned' &&
                        row.disposals === 1 &&
                        (row.before.width !== row.requested.width ||
                          row.before.height !== row.requested.height ||
                          row.before.depth !== row.requested.depth) &&
                        row.after.width === row.requested.width &&
                        row.after.height === row.requested.height &&
                        row.after.depth === row.requested.depth
                    ) &&
                  r.lifecycle
                    .filter((row) => row.kind === 'dispose')
                    .every((row) => row.disposals === 1)
              ),
              {
                targets,
                evidenceLimitPerResource: 32,
                phases: ['live', 'tearing-down', 'terminal'],
              }
            )
            check(
              group,
              'no observed native work follows actual renderer or render-target retirement',
              s.native.renderers.every(
                (r) =>
                  r.nativeTerminal &&
                  Object.values(r.afterTerminalWork).every(
                    (count) => count === 0
                  )
              ) &&
                targets.every(
                  (r) =>
                    r.afterRetirementSizeCalls === 0 &&
                    r.afterRetirementUseCalls === 0
                ),
              {
                renderers: s.native.renderers,
                targets,
                observation:
                  'Call-through observers remain installed through genuine native retirement and in-flight HDR completion, until conditional descriptor restoration; no SDK performance inference.',
              }
            )
            const unexpected = s.native.errors
              .map((row, index) => ({ ...row, index }))
              .filter(
                (r) =>
                  r.origin !== 'console.warn' &&
                  !group.expectedErrors.has(r.index)
              )
            check(
              group,
              'original asynchronous errors are retained and no unexpected error is accepted',
              unexpected.length === 0,
              {
                unexpected,
                all: s.native.errors,
                deliberatelyExercisedErrorIndices: [...group.expectedErrors],
              }
            )
          }
        } catch (error) {
          check(group, 'awaited fixture cleanup succeeds', false, text(error))
        } finally {
          try {
            await tab.close()
            owned.delete(tab)
          } catch (error) {
            check(group, 'only owned page closes', false, text(error))
          }
        }
      }
      if (!options.group) {
        group.expectedErrors = [...group.expectedErrors]
        group.status = group.checks.some((r) => r.status === 'failed')
          ? 'failed'
          : group.checks.some((r) => r.status === 'blocked')
            ? 'partial'
            : 'passed'
      }
    }
    return group
  }

  await withPage('SSR-hydration-isolation-zero-demand', async (tab, group) => {
    const s = await snap(tab)
    check(
      group,
      'real prehydration SSR contains absent fallbacks and no canvases',
      s.ssr.canvasCount === 0 &&
        s.ssr.fallbacks.every((status) => status === 'absent') &&
        typeof s.ssr.initialHTML === 'string',
      s.ssr
    )
    const isolationURL = new URL('/__source_ssr_isolation', base)
    const response = await tab.request.get(isolationURL.href, {
      timeout: timeoutMs,
    })
    const isolation = await response.json()
    group.evidence.ssr = isolation
    check(
      group,
      'concurrent real SSR requests create distinct public handle objects',
      response.ok() &&
        isolation.schemaVersion === 1 &&
        isolation.handlesDistinct &&
        isolation.requestsDistinct,
      isolation
    )
    const html = await tab.evaluate(
      (bodies) =>
        bodies.map((body) => {
          const doc = new DOMParser().parseFromString(body, 'text/html')
          return {
            canvases: doc.querySelectorAll('canvas').length,
            status: doc
              .querySelector('[data-source-handle="A"]')
              ?.getAttribute('data-native-status'),
            pending: doc
              .querySelector('[data-source-handle="A"]')
              ?.getAttribute('data-native-pending-frames'),
            wideFallback: doc
              .querySelector('[data-source-fallback="wide"]')
              ?.getAttribute('data-fallback'),
            tallFallback: doc
              .querySelector('[data-source-fallback="tall"]')
              ?.getAttribute('data-fallback'),
          }
        }),
      isolation.html
    )
    check(
      group,
      'each real SSR render emits stable absent zero-demand fallback DOM',
      html.length === 2 &&
        html.every(
          (h) =>
            h.canvases === 0 &&
            h.status === 'absent' &&
            h.pending === '0' &&
            h.wideFallback === 'absent' &&
            h.tallFallback === 'absent'
        ),
      html
    )
    await tab.waitForTimeout(idleMs)
    const zero = await snap(tab)
    check(
      group,
      'mounted zero-demand Sources initialize no GPU renderer',
      zero.native.renderers.length === 0 &&
        ['A', 'B'].every(
          (n) =>
            zero.handles[n].demand.visibleViews === 0 &&
            zero.handles[n].demand.pendingFrames === 0
        ),
      zero
    )
    await reactive(tab, group)
  })

  if (framework === 'svelte')
    await withPage(
      'native-facade-demand-callback-exceptions-protocol-only',
      async (tab, group) => {
        group.evidence.boundary =
          'Pure public native factory/real Svelte getter regression; no producer canvas, published frame, renderer readiness or GPU acceptance.'
        group.evidence.protocolDemandExceptions = []
        const readProbeDOM = () =>
          tab.evaluate(() => {
            const node = document.querySelector(
              '[data-source-protocol-probe="demand"]'
            )
            return (
              node && {
                visibleViews: Number(node.dataset.probeVisibleViews),
                pendingFrames: Number(node.dataset.probePendingFrames),
              }
            )
          })
        for (const method of ['release', 'setVisible']) {
          const evidence = { method }
          group.evidence.protocolDemandExceptions.push(evidence)
          try {
            evidence.setup = await op(tab, 'setupProtocolProbe')
            await tab.waitForFunction(
              () => {
                const node = document.querySelector(
                  '[data-source-protocol-probe="demand"]'
                )
                return (
                  node?.dataset.probeVisibleViews === '1' &&
                  node.dataset.probePendingFrames === '0'
                )
              },
              undefined,
              { timeout: timeoutMs }
            )
            evidence.beforeDOM = await readProbeDOM()
            const visible = { visibleViews: 1, pendingFrames: 0 }
            const hidden = { visibleViews: 0, pendingFrames: 0 }
            const result = await op(tab, 'triggerProtocolProbe', method)
            evidence.result = result
            // Only read DOM while waiting: no fixture setter, parent refresh, cleanup,
            // subscribe bridge, revision bump or unrelated rune can repair this regression.
            try {
              await tab.waitForFunction(
                () => {
                  const node = document.querySelector(
                    '[data-source-protocol-probe="demand"]'
                  )
                  return (
                    node?.dataset.probeVisibleViews === '0' &&
                    node.dataset.probePendingFrames === '0'
                  )
                },
                undefined,
                { timeout: timeoutMs }
              )
            } catch (error) {
              evidence.waitError = text(error)
            }
            evidence.afterDOM = await readProbeDOM()
            evidence.directObservation = (await snap(tab)).protocolProbe
            check(
              group,
              method +
                ': probe starts from actual committed demand and rune-only DOM visibility',
              evidence.setup.protocolOnly === true &&
                result.protocolOnly === true &&
                result.method === method &&
                same(evidence.setup.direct, visible) &&
                same(result.before.direct, visible) &&
                same(evidence.beforeDOM, visible),
              {
                setup: evidence.setup,
                before: result.before,
                beforeDOM: evidence.beforeDOM,
              }
            )
            check(
              group,
              method +
                ': the exact original producer callback exception propagates to the caller',
              result.originalErrorPropagated === true,
              {
                error: result.error,
                invalidations: result.invalidations,
                demandCallbacks: result.demandCallbacks,
              }
            )
            check(
              group,
              method +
                ': failed callback cannot leave real rune-only DOM behind committed public demand',
              same(result.after.direct, hidden) &&
                same(evidence.afterDOM, hidden) &&
                evidence.directObservation.active === true &&
                same(evidence.directObservation.demand, hidden),
              {
                before: result.before,
                after: result.after,
                beforeDOM: evidence.beforeDOM,
                afterDOM: evidence.afterDOM,
                directObservation: evidence.directObservation,
                waitError: evidence.waitError,
              }
            )
            check(
              group,
              method +
                ': failed native operation leaves the unrelated plain Core handle untouched',
              result.otherSnapshotUnchanged === true &&
                same(evidence.setup.other, visible) &&
                same(result.before.other, visible) &&
                same(result.after.other, visible) &&
                same(evidence.directObservation.otherDemand, visible),
              {
                before: result.before.other,
                after: result.after.other,
                otherSnapshotUnchanged: result.otherSnapshotUnchanged,
              }
            )
            check(
              group,
              method +
                ': protocol exception regression neither constructs GPU renderers nor draws',
              result.nativeBefore.renderers === 0 &&
                result.nativeAfter.renderers === 0 &&
                result.nativeBefore.renderCalls === 0 &&
                result.nativeAfter.renderCalls === 0 &&
                result.nativeBefore.glDraws === 0 &&
                result.nativeAfter.glDraws === 0 &&
                result.nativeBefore.gpuSubmits === 0 &&
                result.nativeAfter.gpuSubmits === 0,
              {
                before: result.nativeBefore,
                after: result.nativeAfter,
                graphicsReadyClaim: false,
              }
            )
          } finally {
            await op(tab, 'cleanupProtocolProbe')
          }
        }
      }
    )

  await withPage('preproducer-cancel-one-shot', async (tab, group) => {
    await op(tab, 'setProducer', 'A', {
      gradient: { animate: 'off', lightType: '3d', grain: 'off', uTime: 4 },
    })
    const cancellation = await tab.evaluate(() => {
      const api = window.__nativeSource,
        leaseId = api.requestFrame('A')
      api.cancelRequest(leaseId)
      api.cancelRequest(leaseId)
      return { leaseId, actual: api.snapshot() }
    })
    await tab.waitForTimeout(idleMs)
    const canceledMounted = await snap(tab)
    check(
      group,
      'canceling mounted-producer demand before work starts leaves no live GPU work',
      canceledMounted.handles.A.demand.pendingFrames === 0 &&
        canceledMounted.native.renderers.length === 0,
      { cancellation, actual: canceledMounted }
    )
    await op(tab, 'setProducer', 'A', { mounted: false })
    await until(
      tab,
      (s) => s.handles.A.state.status === 'absent',
      'unmounted producer'
    )
    const a = await op(tab, 'requestFrame', 'A'),
      b = await op(tab, 'requestFrame', 'A')
    await op(tab, 'cancelRequest', a)
    await op(tab, 'cancelRequest', a)
    const pending = await until(
      tab,
      (s) => s.handles.A.demand.pendingFrames === 1,
      'one retained before-producer request'
    )
    check(
      group,
      'preproducer cancellation is idempotent and creates no GPU work',
      pending.native.renderers.length === 0 &&
        pending.handles.A.state.status === 'absent' &&
        pending.handles.B.demand.pendingFrames === 0,
      pending
    )
    await reactive(tab, group)
    await op(tab, 'setProducer', 'A', { mounted: true })
    const done = await until(
      tab,
      (s) =>
        s.handles.A.lastFrame &&
        s.handles.A.demand.pendingFrames === 0 &&
        live(s, 'A').length === 0,
      'real one-shot fulfillment and awaited hidden retirement'
    )
    genuine(group, done, 'A')
    check(
      group,
      'one-shot frame uses actual configured raster and settles then retires',
      done.handles.A.lastFrame.width === 320 &&
        done.handles.A.lastFrame.height === 240 &&
        retired(done, done.handles.A.rendererIds) &&
        done.handles.A.demand.visibleViews === 0,
      done.handles.A
    )
    check(
      group,
      'hidden one-shot renders fixed native time without temporal advancement',
      done.handles.A.observed?.meshes?.[0]?.material.values.uTime === 4,
      done.handles.A.observed
    )
    await op(tab, 'cancelRequest', b)
    const old = done.handles.A.lastFrame
    await op(tab, 'requestFrame', 'A')
    const again = await until(
      tab,
      (s) =>
        s.handles.A.lastFrame?.generation > old.generation &&
        s.handles.A.demand.pendingFrames === 0 &&
        live(s, 'A').length === 0,
      'fresh later one-shot generation and retirement'
    )
    genuine(group, again, 'A')
    check(
      group,
      'later hidden demand never reuses retired producer canvas identity',
      again.handles.A.lastFrame.rendererId !== old.rendererId &&
        retired(again, again.handles.A.rendererIds),
      { before: old, after: again.handles.A.lastFrame }
    )
    check(
      group,
      'later hidden one-shot also preserves explicit fixed native time',
      again.handles.A.observed?.meshes?.[0]?.material.values.uTime === 4,
      again.handles.A.observed
    )
    await idle(tab, group, 'hidden retired one-shots')
  })

  await withPage(
    'view-first-late-crops-isolation-rebind',
    async (tab, group) => {
      await op(tab, 'setProducer', 'A', { mounted: false })
      await op(tab, 'setView', 'wide', { visible: true })
      await until(
        tab,
        (s) =>
          s.views.wide.visible &&
          s.handles.A.demand.visibleViews === 1 &&
          s.handles.A.state.status === 'absent',
        'View before Source'
      )
      const first = await snap(tab)
      check(
        group,
        'View-first waits with actual cleared fallback and without GPU',
        clear(first, ['wide']) && first.native.renderers.length === 0,
        first
      )
      await op(tab, 'setProducer', 'A', {
        mounted: true,
        gradient: {
          animate: 'off',
          lightType: '3d',
          grain: 'off',
          uTime: 0.75,
        },
      })
      await op(tab, 'setProducer', 'B', {
        gradient: {
          animate: 'off',
          lightType: '3d',
          grain: 'off',
          uTime: 1.25,
          color1: '#ff2200',
          color2: '#00ddff',
          color3: '#4422ff',
        },
      })
      await mountViews(tab, ['wide', 'tall', 'independent'])
      const before = await capture(
        tab,
        group,
        'wide-tall-independent',
        ['wide', 'tall', 'independent'],
        {
          wide: { width: 480, height: 160 },
          tall: { width: 160, height: 320 },
          independent: { width: 320, height: 240 },
        }
      )
      check(
        group,
        'equal-label producers use independent native renderers and source records',
        before.original.frames.A.rendererId !==
          before.original.frames.B.rendererId &&
          before.snapshot.handles.A.identity !==
            before.snapshot.handles.B.identity,
        before.original.frames
      )
      const last = before.original.frames.A
      await mountViews(tab, ['late'])
      const late = await capture(
        tab,
        group,
        'late-full-copy',
        ['wide', 'tall', 'independent', 'late'],
        { late: { width: 320, height: 240 } }
      )
      check(
        group,
        'late same-size View waits for fresh publication rather than cached ready buffer',
        late.original.frames.A.generation > last.generation ||
          late.original.frames.A.sequence > last.sequence,
        { before: last, after: late.original.frames.A }
      )
      const settled = await idle(
        tab,
        group,
        'broad capture demand settles before isolated A edit'
      )
      const independent = settled.handles.B
      await op(tab, 'setProducer', 'A', {
        gradient: { color1: '#116655', color2: '#2266ff', color3: '#ee7722' },
      })
      await until(
        tab,
        (s) =>
          s.handles.A.lastFrame.sequence >
            settled.handles.A.lastFrame.sequence &&
          s.handles.A.observed.meshes[0].material.values.uC1r === 17 / 255,
        'actual A color redraw'
      )
      const edited = await snap(tab)
      check(
        group,
        'changing A neither advances nor replaces same-label B',
        same(independent.state, edited.handles.B.state) &&
          same(independent.lastFrame, edited.handles.B.lastFrame) &&
          same(independent.metrics, edited.handles.B.metrics),
        { before: independent, after: edited.handles.B }
      )
      await op(tab, 'setView', 'wide', { source: 'B' })
      await until(
        tab,
        (s) =>
          s.views.wide.source === 'B' &&
          !s.views.wide.fallbackVisible &&
          s.views.wide.lastGeneration === s.handles.B.state.generation,
        'live View rebind to plain Core handle'
      )
      const rebound = await capture(tab, group, 'live-rebound-core', [
        'wide',
        'tall',
        'late',
        'independent',
      ])
      check(
        group,
        'rebind transfers actual visibility leases without label rendezvous',
        rebound.snapshot.handles.A.demand.visibleViews === 2 &&
          rebound.snapshot.handles.B.demand.visibleViews === 2 &&
          rebound.original.views.wide.provenance.source === 'B',
        rebound.snapshot.handles
      )
      await reactive(tab, group)
      await idle(tab, group, 'paused independent and rebound Views')
    }
  )

  await withPage(
    'pause-size-DPR-minimum-pixel-fresh-views',
    async (tab, group) => {
      await op(tab, 'setProducer', 'A', {
        gradient: { animate: 'off', lightType: '3d', grain: 'off', uTime: 2 },
      })
      await mountViews(tab, ['wide', 'tall'])
      const baseline = await capture(tab, group, 'paused-baseline', [
        'wide',
        'tall',
      ])
      await op(tab, 'setProducer', 'A', { gradient: { animate: 'on' } })
      const running = await until(
        tab,
        (s) =>
          s.handles.A.observed?.meshes?.[0]?.material.values.uTime > 2 &&
          s.handles.A.lastFrame.sequence > baseline.original.frames.A.sequence,
        'actual temporal uniforms advance while running'
      )
      check(
        group,
        'real scheduler animation advances time before pause',
        running.handles.A.metrics.renderReturns >
          baseline.snapshot.handles.A.metrics.renderReturns &&
          running.handles.A.observed.meshes[0].material.values.uTime > 2,
        running.handles.A
      )
      await op(tab, 'setProducer', 'A', { gradient: { animate: 'off' } })
      const paused = await idle(tab, group, 'actual on-to-off pause')
      const id = baseline.original.frames.A.rendererId
      await op(tab, 'setProducer', 'A', {
        width: 257,
        height: 129,
        pixelDensity: 1.75,
      })
      await until(
        tab,
        (s) =>
          s.handles.A.lastFrame?.width === 449 &&
          s.handles.A.lastFrame?.height === 225,
        'paused Source resize and density'
      )
      await op(tab, 'setView', 'wide', {
        width: 187,
        height: 91,
        pixelDensity: 1.75,
      })
      await until(
        tab,
        (s) =>
          s.views.wide.bufferWidth === 327 &&
          s.views.wide.bufferHeight === 159 &&
          !s.views.wide.fallbackVisible,
        'paused View resize and density'
      )
      const resized = await capture(
        tab,
        group,
        'paused-source-view-DPR',
        ['wide', 'tall'],
        { wide: { width: 327, height: 159 } }
      )
      check(
        group,
        'dimension and DPR edits retain the same real producer renderer',
        resized.original.frames.A.rendererId === id,
        { before: id, after: resized.original.frames.A }
      )
      check(
        group,
        'paused source/view size and DPR changes preserve actual time and stable uniform slots',
        same(
          paused.handles.A.observed.meshes[0].material.values.uTime,
          resized.snapshot.handles.A.observed.meshes[0].material.values.uTime
        ) &&
          same(
            paused.handles.A.observed.meshes[0].material.slots,
            resized.snapshot.handles.A.observed.meshes[0].material.slots
          ),
        {
          before: paused.handles.A.observed.meshes[0].material,
          after: resized.snapshot.handles.A.observed.meshes[0].material,
        }
      )
      await op(tab, 'setView', 'tall', { visible: false })
      const hidden = await until(
        tab,
        (s) => !s.views.tall.visible && s.handles.A.demand.visibleViews === 1,
        'actual offscreen View intersection'
      )
      await op(tab, 'setProducer', 'A', { gradient: { uTime: 3 } })
      await until(
        tab,
        (s) =>
          s.handles.A.lastFrame.sequence > hidden.handles.A.lastFrame.sequence,
        'explicit paused seek'
      )
      check(
        group,
        'offscreen Views do not copy actual explicit producer draws',
        (await snap(tab)).views.tall.copies === hidden.views.tall.copies,
        { before: hidden.views.tall, after: (await snap(tab)).views.tall }
      )
      await op(tab, 'setProducer', 'A', {
        width: 4096,
        height: 1,
        pixelDensity: 2,
        maxDimension: 1,
      })
      await op(tab, 'setView', 'wide', {
        width: 4096,
        height: 1,
        pixelDensity: 2,
        maxDimension: 1,
      })
      await until(
        tab,
        (s) =>
          s.handles.A.lastFrame?.width === 1 &&
          s.handles.A.lastFrame?.height === 1 &&
          s.views.wide.bufferWidth === 1 &&
          s.views.wide.bufferHeight === 1 &&
          !s.views.wide.fallbackVisible,
        'extreme cap still genuine positive raster'
      )
      await capture(tab, group, 'extreme-one-pixel', ['wide'], {
        wide: { width: 1, height: 1 },
      })
      await op(tab, 'setProducer', 'A', {
        width: 320,
        height: 240,
        pixelDensity: 1,
        maxDimension: 2048,
      })
      await op(tab, 'setView', 'wide', {
        width: 320,
        height: 240,
        pixelDensity: 1,
        maxDimension: 2048,
      })
      await mountViews(tab, ['tall', 'late'])
      await capture(
        tab,
        group,
        'paused-reentry-fresh-late',
        ['wide', 'tall', 'late'],
        { wide: { width: 320, height: 240 } }
      )
      await op(tab, 'setView', 'wide', { width: 0, height: 0 })
      await until(
        tab,
        (s) => s.handles.A.demand.visibleViews === 2 && clear(s, ['wide']),
        'zero layout stops that View demand and clears its copy'
      )
      await idle(tab, group, 'paused after every explicit size and reentry')
      await reactive(tab, group)
    }
  )

  await withPage('selected-grain-final-output', async (tab, group) => {
    await op(tab, 'setProducer', 'A', {
      gradient: {
        animate: 'off',
        lightType: '3d',
        uTime: 0.75,
        grain: 'on',
        grainBlending: 0,
      },
    })
    await mountViews(tab, ['wide', 'tall', 'late'])
    for (const grain of [0, 0.5, 1]) {
      await op(tab, 'setProducer', 'A', {
        gradient: { grain: 'on', grainBlending: grain },
      })
      await capture(tab, group, 'grain-' + grain, ['wide', 'tall', 'late'])
    }
    const blend = await tab.evaluate(() => {
      const api = window.__nativeSource,
        a = api.imagePixels('grain-0', 'A'),
        b = api.imagePixels('grain-1', 'A'),
        m = api.imagePixels('grain-0.5', 'A')
      if (
        a.width !== b.width ||
        a.height !== b.height ||
        a.width !== m.width ||
        a.height !== m.height
      )
        throw Error('Grain originals have different dimensions')
      let maximumMidpointError = 0,
        midpointTotal = 0,
        alphaMismatches = 0,
        endpointSquared = 0
      for (let i = 0; i < a.data.length; i += 4) {
        if (a.data[i + 3] !== b.data[i + 3] || a.data[i + 3] !== m.data[i + 3])
          alphaMismatches++
        for (let c = 0; c < 3; c++) {
          maximumMidpointError = Math.max(
            maximumMidpointError,
            Math.abs(m.data[i + c] - (a.data[i + c] + b.data[i + c]) / 2)
          )
          midpointTotal += Math.abs(
            m.data[i + c] - (a.data[i + c] + b.data[i + c]) / 2
          )
          endpointSquared += (a.data[i + c] - b.data[i + c]) ** 2
        }
      }
      return {
        maximumMidpointError,
        midpointMeanAbsoluteRGB: midpointTotal / (a.width * a.height * 3),
        alphaMismatches,
        endpointSquared,
        quantizationPolicy:
          'Existing native-qualify RGB8 midpoint mean absolute error <= 1 code value; not fitted to this run',
      }
    })
    check(
      group,
      'actual grain half-strength obeys fixed RGB8 endpoint blend with unchanged alpha',
      blend.midpointMeanAbsoluteRGB <= 1 &&
        blend.alphaMismatches === 0 &&
        blend.endpointSquared > 0,
      blend
    )
    await idle(tab, group, 'selected full grain paused output')
  })

  async function grainAlphaCase(tab, group) {
    const originalProducer = (await snap(tab)).requested.producers.A
    try {
      await op(tab, 'setProducer', 'A', {
        width: 450,
        height: 270,
        pixelDensity: 1,
        gradient: {
          animate: 'off',
          uTime: 6.25,
          loop: 'off',
          range: 'disabled',
          type: 'plane',
          positionX: 0,
          positionY: 0,
          positionZ: 0,
          rotationX: 0,
          rotationY: 0,
          rotationZ: 0,
          cAzimuthAngle: 0,
          cPolarAngle: 90,
          cDistance: 3.6,
          enableTransition: false,
          toggleAxis: false,
          wireframe: false,
          reflection: 0.35,
          grainBlending: 0.5,
        },
      })
      await mountViews(tab, ['wide', 'tall'])
      const hidden = await op(tab, 'setOpaqueContent', 'A', false)
      check(
        group,
        'only actual fixture-owned opaque backing is hidden for alpha observation',
        hidden.source === 'A' &&
          hidden.objects.length === 3 &&
          hidden.objects.every((object) => object.uuid && !object.visible),
        hidden
      )
      const independent = (
        await idle(tab, group, 'before grain alpha comparisons')
      ).handles.B
      for (const recipe of [
        { id: 'black-transmission', shader: 'glass', lightType: '3d' },
        { id: 'opaque-black', shader: 'defaults', lightType: '3d' },
        { id: 'colored-transmission', shader: 'glass', lightType: 'env' },
      ]) {
        await op(tab, 'setProducer', 'A', {
          gradient: {
            shader: recipe.shader,
            lightType: recipe.lightType,
            envPreset: 'city',
            color1: recipe.id === 'opaque-black' ? '#000000' : '#f09020',
            color2: recipe.id === 'opaque-black' ? '#000000' : '#3388ff',
            color3: recipe.id === 'opaque-black' ? '#000000' : '#77dd99',
            grain: 'off',
          },
        })
        await until(
          tab,
          (s) =>
            ready(s, ['A']) &&
            s.handles.A.observed?.meshes?.[0]?.material.values.uTime === 6.25 &&
            s.handles.A.observed.meshes[0].material.transmission ===
              (recipe.shader === 'glass' ? 1 : 0) &&
            (recipe.id !== 'opaque-black' ||
              s.handles.A.observed.meshes[0].material.scalarRGB.every(
                (channels) => channels.every((slot) => slot.value === 0)
              )) &&
            Boolean(s.handles.A.observed.environment) ===
              (recipe.lightType === 'env'),
          recipe.id + ' real native material, held time and environment'
        )
        const labels = [],
          completed = []
        let directBackend, grainBackend
        for (const [stage, grain] of [
          ['direct', 'off'],
          ['grain', 'on'],
          ['restored-direct', 'off'],
        ]) {
          const before = await snap(tab)
          await op(tab, 'setProducer', 'A', { gradient: { grain } })
          const label = 'alpha-' + recipe.id + '-' + stage
          labels.push(label)
          const current = await capture(
            tab,
            group,
            label,
            ['wide', 'tall'],
            {},
            false,
            grain === 'on' && directBackend === 'webgl2'
          )
          completed.push(current)
          const handle = current.snapshot.handles.A,
            observed = handle.observed,
            frame = current.original.frames.A,
            renderer = current.snapshot.native.renderers.find(
              (row) => row.id === frame.rendererId
            ),
            previous = before.native.renderers.find(
              (row) => row.id === frame.rendererId
            ),
            first = completed[0],
            firstObserved = first.snapshot.handles.A.observed
          if (stage === 'direct') directBackend = renderer?.backend
          if (grain === 'on') grainBackend = renderer?.backend
          check(
            group,
            label +
              ' has fresh native work and exactly one selected final path',
            renderer?.disposeCalls === 0 &&
              renderer.defaultReturns > previous?.defaultReturns &&
              renderer.defaultReturns - previous.defaultReturns ===
                handle.publications - before.handles.A.publications &&
              (renderer.backend === 'webgpu'
                ? renderer.gpuSubmits > previous.gpuSubmits
                : renderer.glDraws > previous.glDraws) &&
              frame.sequence > before.handles.A.lastFrame.sequence &&
              (grain === 'off'
                ? renderer.lastFrame.scene === observed.scene
                : renderer.lastFrame.scene !== observed.scene) &&
              observed.renderTarget === null &&
              observed.outputRenderTarget === null,
            { before: before.handles.A, frame, renderer, observed }
          )
          check(
            group,
            label +
              ' retains generation, camera, material slots and native paused time',
            frame.rendererId === first.original.frames.A.rendererId &&
              frame.generation === first.original.frames.A.generation &&
              observed.meshes[0].material.values.uTime === 6.25 &&
              observed.meshes[0].material.transmission ===
                (recipe.shader === 'glass' ? 1 : 0) &&
              observed.meshes[0].material.id ===
                firstObserved.meshes[0].material.id &&
              same(
                observed.meshes[0].material.slots,
                firstObserved.meshes[0].material.slots
              ) &&
              same(observed.camera, firstObserved.camera) &&
              same(current.snapshot.handles.B.metrics, independent.metrics) &&
              same(
                current.snapshot.handles.B.observed?.environment,
                independent.observed?.environment
              ) &&
              current.snapshot.handles.B.publications ===
                independent.publications,
            {
              frame,
              material: observed.meshes[0].material,
              camera: observed.camera,
            }
          )
        }
        const alpha = await tab.evaluate((labels) => {
          const images = labels.map((label) =>
            window.__nativeSource.imagePixels(label, 'A')
          )
          if (
            images.some(
              (image) =>
                image.width !== images[0].width ||
                image.height !== images[0].height ||
                image.data.length !== images[0].data.length
            )
          )
            throw Error('Direct/grain alpha rasters have different dimensions')
          let alphaMismatches = 0,
            directGrainAlphaMismatches = 0,
            restoredRGBAMismatches = 0,
            blackFractional = 0,
            coloredFractional = 0,
            opaqueBlack = 0,
            grainBlackFractional = 0,
            grainColoredFractional = 0,
            grainOpaqueBlack = 0,
            nonzeroRGB = 0,
            grainNonzeroRGB = 0,
            minimumAlpha = 255,
            maximumAlpha = 0
          const [direct, grain, restored] = images.map((image) => image.data)
          for (let at = 0; at < direct.length; at += 4) {
            const value = direct[at + 3],
              colored =
                direct[at] !== 0 || direct[at + 1] !== 0 || direct[at + 2] !== 0
            minimumAlpha = Math.min(minimumAlpha, value)
            maximumAlpha = Math.max(maximumAlpha, value)
            if (colored) nonzeroRGB++
            const grainColored =
              grain[at] !== 0 || grain[at + 1] !== 0 || grain[at + 2] !== 0
            const grainAlpha = grain[at + 3]
            if (grainColored) grainNonzeroRGB++
            if (grainAlpha > 0 && grainAlpha < 255) {
              if (grainColored) grainColoredFractional++
              else grainBlackFractional++
            }
            if (grainAlpha === 255 && !grainColored) grainOpaqueBlack++
            if (value > 0 && value < 255) {
              if (colored) coloredFractional++
              else blackFractional++
            }
            if (value === 255 && !colored) opaqueBlack++
            if (value !== grainAlpha) directGrainAlphaMismatches++
            if (value !== grainAlpha || value !== restored[at + 3])
              alphaMismatches++
            for (let channel = 0; channel < 4; channel++)
              if (direct[at + channel] !== restored[at + channel])
                restoredRGBAMismatches++
          }
          return {
            width: images[0].width,
            height: images[0].height,
            alphaMismatches,
            directGrainAlphaMismatches,
            restoredRGBAMismatches,
            blackFractional,
            coloredFractional,
            opaqueBlack,
            grainBlackFractional,
            grainColoredFractional,
            grainOpaqueBlack,
            nonzeroRGB,
            grainNonzeroRGB,
            minimumAlpha,
            maximumAlpha,
          }
        }, labels)
        check(
          group,
          recipe.id + ' genuinely exercises its native pixel alpha boundary',
          recipe.id === 'black-transmission'
            ? alpha.blackFractional > 0 &&
                alpha.grainBlackFractional > 0 &&
                alpha.nonzeroRGB === 0 &&
                alpha.grainNonzeroRGB === 0
            : recipe.id === 'opaque-black'
              ? alpha.opaqueBlack > 0 &&
                alpha.grainOpaqueBlack > 0 &&
                alpha.nonzeroRGB === 0 &&
                alpha.grainNonzeroRGB === 0
              : alpha.coloredFractional > 0 && alpha.grainColoredFractional > 0,
          alpha
        )
        if (grainBackend === 'webgl2') {
          // Common GL renders directly into UNORM8 with grain off. With grain
          // on, the scene's RGBA16F store can change which side of a byte
          // threshold a value occupies. Compare every final alpha byte to
          // the real scene texel, not to a tolerance around the direct image.
          const native = completed[1].nativeGrainAlpha
          check(
            group,
            recipe.id +
              ' preserves every native RGBA16F→UNORM8 alpha byte through the public grain copy and restores exact direct RGBA',
            Boolean(
              native &&
                !native.error &&
                native.pixels === alpha.width * alpha.height &&
                native.quantizedAlphaMismatches === 0 &&
                native.publicAlphaMismatches === 0 &&
                alpha.restoredRGBAMismatches === 0
            ),
            {
              ...alpha,
              native: native ?? { error: 'Missing matched WebGL2 observation' },
            }
          )
        } else {
          check(
            group,
            recipe.id +
              ' direct→grain→direct preserves every alpha byte and restores exact RGBA',
            grainBackend === 'webgpu' &&
              alpha.alphaMismatches === 0 &&
              alpha.restoredRGBAMismatches === 0,
            { ...alpha, backend: grainBackend ?? 'unknown' }
          )
        }
        await idle(tab, group, recipe.id + ' alpha comparison remains paused')
      }
    } finally {
      try {
        const restored = await op(tab, 'setOpaqueContent', 'A', true)
        check(
          group,
          'selected Source fixture opaque content is restored',
          restored.objects.every((object) => object.visible),
          restored
        )
      } catch (error) {
        check(
          group,
          'selected Source fixture opaque content is restored',
          false,
          text(error)
        )
      }
      try {
        await op(tab, 'setProducer', 'A', originalProducer)
      } catch (error) {
        check(
          group,
          'selected Source original producer settings are restored',
          false,
          text(error)
        )
      }
      try {
        await tab.evaluate(() => window.__sourceGrainAlpha?.dispose())
      } catch (error) {
        check(group, 'grain alpha observer releases', false, text(error))
      }
    }
  }
  await withPage('selected-grain-alpha-preservation', grainAlphaCase, null, {
    initScript: installGrainAlphaObservation,
  })

  await withPage(
    'gpu-displacement-outside-cpu-frustum',
    async (tab, group) => {
      const originalProducer = (await snap(tab)).requested.producers.A
      try {
        const baseline = await mountViews(tab, ['wide', 'tall', 'independent'])
        const originalPalette =
          baseline.handles.A.observed.meshes[0].material.scalarRGB.map(
            (channels) => channels.map((slot) => slot.value)
          )
        await op(tab, 'setProducer', 'A', {
          canvas: { fov: 5 },
          gradient: {
            shader: 'defaults',
            type: 'sphere',
            positionX: 6,
            positionY: 0,
            positionZ: 0,
            rotationX: 0,
            rotationY: 0,
            rotationZ: 0,
            cAzimuthAngle: 0,
            cPolarAngle: 90,
            cDistance: 3.6,
            uStrength: 10,
            uSpeed: 1,
            uTime: 7,
            animate: 'off',
          },
        })
        await until(
          tab,
          (s) => {
            const observed = s.handles.A.observed,
              mesh = observed?.meshes?.[0]
            return (
              ready(s, ['A']) &&
              observed.camera.fov === 5 &&
              mesh?.geometry.type === 'IcosahedronGeometry' &&
              mesh.material.values.uTime === 7 &&
              mesh.material.values.uSpeed === 1 &&
              mesh.material.values.uNoiseStrength === 10 &&
              same(mesh.position, [6, 0, 0]) &&
              same(mesh.rotation, [0, 0, 0])
            )
          },
          'actual adversarial native sphere, camera FOV and material uniforms'
        )
        const hidden = await op(tab, 'setOpaqueContent', 'A', false)
        check(
          group,
          'displacement observation hides only selected Source fixture backing',
          hidden.source === 'A' &&
            hidden.objects.length === 3 &&
            hidden.objects.every((object) => !object.visible),
          hidden
        )
        const settled = await idle(
            tab,
            group,
            'displaced sphere setup is paused'
          ),
          initial = await op(tab, 'inspectGradientFrustum', 'A'),
          independent = settled.handles.B,
          originalMaterial = settled.handles.A.observed.meshes[0].material
        group.evidence.displacement = { initial, hidden }
        for (let iteration = 1; iteration <= 2; iteration++) {
          const before = await snap(tab),
            label = 'outside-cpu-frustum-' + iteration,
            current = await capture(tab, group, label, ['wide', 'tall']),
            actual = await op(tab, 'inspectGradientFrustum', 'A'),
            handle = current.snapshot.handles.A,
            observed = handle.observed,
            frame = current.original.frames.A,
            renderer = current.snapshot.native.renderers.find(
              (row) => row.id === frame.rendererId
            ),
            previous = before.native.renderers.find(
              (row) => row.id === frame.rendererId
            ),
            pixels = await tab.evaluate((label) => {
              const image = window.__nativeSource.imagePixels(label, 'A'),
                channelMin = [255, 255, 255],
                channelMax = [0, 0, 0]
              let covered = 0,
                coloredCovered = 0
              for (let at = 0; at < image.data.length; at += 4) {
                if (image.data[at + 3] > 0) {
                  covered++
                  if (
                    image.data[at] !== 0 ||
                    image.data[at + 1] !== 0 ||
                    image.data[at + 2] !== 0
                  )
                    coloredCovered++
                }
                for (let channel = 0; channel < 3; channel++) {
                  channelMin[channel] = Math.min(
                    channelMin[channel],
                    image.data[at + channel]
                  )
                  channelMax[channel] = Math.max(
                    channelMax[channel],
                    image.data[at + channel]
                  )
                }
              }
              return {
                width: image.width,
                height: image.height,
                covered,
                coloredCovered,
                channelMin,
                channelMax,
                varied: channelMax.some(
                  (value, channel) => value > channelMin[channel]
                ),
              }
            }, label)
          check(
            group,
            label +
              ' actual undeformed CPU sphere is outside the actual camera frustum',
            actual.cpuIntersects === false &&
              actual.camera.type === 'PerspectiveCamera' &&
              actual.camera.fov === 5 &&
              Math.abs(actual.camera.distanceFromOrigin - 14) < 1e-6 &&
              actual.localSphere.radius > 0 &&
              Number.isFinite(actual.worldSphere.radius) &&
              actual.frame.generation === frame.generation &&
              actual.frame.sequence === frame.sequence &&
              same(actual.position, [6, 0, 0]),
            actual
          )
          check(
            group,
            label +
              ' nevertheless renders colored displaced pixels in a fresh selected native frame',
            pixels.covered > 0 &&
              pixels.coloredCovered > 0 &&
              pixels.varied &&
              pixels.width === frame.width &&
              pixels.height === frame.height &&
              frame.sequence > before.handles.A.lastFrame.sequence &&
              renderer?.disposeCalls === 0 &&
              renderer.defaultReturns > previous?.defaultReturns &&
              renderer.defaultReturns - previous.defaultReturns ===
                handle.publications - before.handles.A.publications &&
              (renderer.backend === 'webgpu'
                ? renderer.gpuSubmits > previous.gpuSubmits
                : renderer.glDraws > previous.glDraws) &&
              renderer.lastFrame.scene === observed.scene &&
              observed.renderTarget === null &&
              observed.outputRenderTarget === null,
            { pixels, frame, renderer, previous }
          )
          check(
            group,
            label +
              ' preserves native mesh, geometry, material, camera, palette and held time',
            actual.meshUuid === initial.meshUuid &&
              actual.materialUuid === initial.materialUuid &&
              actual.geometryUuid === initial.geometryUuid &&
              same(actual.camera, initial.camera) &&
              actual.uTime === 7 &&
              actual.uSpeed === 1 &&
              actual.uNoiseStrength === 10 &&
              frame.rendererId === initial.frame.rendererId &&
              frame.generation === initial.frame.generation &&
              same(observed.meshes[0].material.slots, originalMaterial.slots) &&
              same(
                observed.meshes[0].material.scalarRGB.map((channels) =>
                  channels.map((slot) => slot.value)
                ),
                originalPalette
              ),
            { actual, material: observed.meshes[0].material }
          )
          const other = current.snapshot.handles.B
          check(
            group,
            label +
              ' does not render, copy, seek or replace the independent Source',
            other.publications === independent.publications &&
              same(other.metrics, independent.metrics) &&
              same(other.observed.meshes, independent.observed.meshes) &&
              same(other.observed.camera, independent.observed.camera) &&
              same(
                other.observed.environment,
                independent.observed.environment
              ),
            { before: independent, after: other }
          )
        }
        await idle(
          tab,
          group,
          'displaced sphere remains paused after explicit frames'
        )
      } finally {
        try {
          const restored = await op(tab, 'setOpaqueContent', 'A', true)
          check(
            group,
            'displacement selected Source fixture backing is restored',
            restored.objects.every((object) => object.visible),
            restored
          )
        } catch (error) {
          check(
            group,
            'displacement selected Source fixture backing is restored',
            false,
            text(error)
          )
        }
        try {
          await op(tab, 'setProducer', 'A', {
            ...originalProducer,
            canvas: {
              ...originalProducer.canvas,
              fov: originalProducer.canvas.fov,
            },
          })
        } catch (error) {
          check(
            group,
            'displacement original Source producer settings are restored',
            false,
            text(error)
          )
        }
      }
    },
    'cottonCandy'
  )

  await withPage(
    'selected-HDR-held-late-failure-recovery',
    async (tab, group) => {
      await op(tab, 'setProducer', 'A', {
        gradient: { animate: 'off', lightType: '3d', grain: 'off' },
      })
      await mountViews(tab, ['wide', 'tall'])
      await capture(tab, group, 'before-HDR', ['wide', 'tall'])
      const before = await snap(tab)
      await op(tab, 'holdHDR')
      await op(tab, 'setProducer', 'A', {
        gradient: { lightType: 'env', envPreset: 'city' },
      })
      const loading = await until(
        tab,
        (s) =>
          s.native.heldHDR > 0 &&
          s.handles.A.state.status === 'loading' &&
          clear(s, ['wide', 'tall']),
        'real selected HDR completion held and old copied pixels cleared'
      )
      const count = loading.handles.A.publications
      await tab.waitForTimeout(idleMs)
      const held = await snap(tab)
      check(
        group,
        'loading real HDR never publishes ambient fallback as source-ready',
        held.handles.A.publications === count &&
          held.handles.A.state.status === 'loading' &&
          clear(held, ['wide', 'tall']),
        held
      )
      await op(tab, 'releaseHDR')
      const decoded = await until(
        tab,
        (s) =>
          ready(s, ['A']) &&
          s.native.heldHDR === 0 &&
          s.native.hdrDecodes.some((r) => r.completed && !r.error),
        'genuine selected HDR decode and fresh final frame'
      )
      check(
        group,
        'HDR readiness follows actual decode and newer final publication',
        decoded.handles.A.publications > count &&
          decoded.handles.A.lastFrame.sequence >
            before.handles.A.lastFrame.sequence,
        { loading, decoded }
      )
      await capture(tab, group, 'selected-city-HDR', ['wide', 'tall'])
      await op(tab, 'holdHDR')
      await op(tab, 'setProducer', 'A', { gradient: { envPreset: 'dawn' } })
      await until(
        tab,
        (s) => s.native.heldHDR > 0 && s.handles.A.state.status === 'loading',
        'late genuine dawn completion'
      )
      await op(tab, 'setProducer', 'A', { gradient: { lightType: '3d' } })
      await until(
        tab,
        (s) => ready(s, ['A']),
        'HDR disabled selects fresh final output'
      )
      const disabled = await capture(tab, group, 'HDR-disabled-before-late', [
        'wide',
        'tall',
      ])
      await op(tab, 'releaseHDR')
      await tab.waitForTimeout(idleMs)
      const late = await snap(tab)
      check(
        group,
        'late canceled HDR cannot rotate or replace selected disabled source state',
        late.handles.A.state.status === 'ready' &&
          late.handles.A.state.generation ===
            disabled.snapshot.handles.A.state.generation,
        {
          before: disabled.snapshot.handles.A,
          after: late.handles.A,
          hdr: late.native.hdrDecodes,
        }
      )
      await capture(tab, group, 'HDR-disabled-after-late', ['wide', 'tall'])
      const lateDifference = await op(
        tab,
        'difference',
        'HDR-disabled-before-late',
        'HDR-disabled-after-late',
        'A'
      )
      check(
        group,
        'late unselected HDR cannot overwrite actual selected final pixels',
        lateDifference.changedPixels === 0 && lateDifference.maximum === 0,
        lateDifference
      )
      await op(tab, 'setProducer', 'A', {
        gradient: { lightType: 'env', envPreset: 'lobby' },
      })
      const beforeFailure = await until(
        tab,
        (s) =>
          ready(s, ['A']) &&
          s.handles.A.observed.environment !== null &&
          s.native.hdrDecodes.some(
            (r) => r.url.endsWith('/lobby.hdr') && r.completed && !r.error
          ),
        'genuine selected environment is active before changing to the missing HDR path'
      )
      await op(tab, 'failHDR', 'A')
      const failed = await until(
        tab,
        (s) =>
          s.handles.A.state.status === 'error' &&
          s.handles.A.state.error?.code === 'environment' &&
          clear(s, ['wide', 'tall']),
        'genuine missing selected HDR suppresses and clears mirrors'
      )
      expectErrors(group, beforeFailure, failed, ['environment'])
      check(
        group,
        'real HDR request failure preserves typed error and original failed transport',
        failed.native.hdr.some(
          (r) => r.response?.status === 404 && r.response.ok === false
        ) &&
          failed.native.hdrDecodes.some(
            (r) => r.error && r.url.includes('/__actual_missing_native_hdr__/')
          ) &&
          failed.handles.A.state.error.code === 'environment',
        {
          state: failed.handles.A.state,
          requests: failed.native.hdr,
          decodes: failed.native.hdrDecodes,
        }
      )
      await op(tab, 'setProducer', 'A', { gradient: { color1: '#ff0000' } })
      await tab.waitForTimeout(idleMs)
      const sticky = await snap(tab)
      check(
        group,
        'color edit does not falsely clear selected HDR failure',
        sticky.handles.A.state.status === 'error' &&
          sticky.handles.A.state.error?.code === 'environment' &&
          clear(sticky, ['wide', 'tall']),
        sticky.handles.A
      )
      await op(tab, 'setProducer', 'A', { gradient: { lightType: '3d' } })
      await until(
        tab,
        (s) => ready(s, ['A']),
        'real lighting transition clears only prior environment failure'
      )
      await capture(tab, group, 'HDR-failure-recovery', ['wide', 'tall'])
    }
  )

  await withPage(
    'creation-reset-duplicate-caller-ownership',
    async (tab, group) => {
      await op(tab, 'setProducer', 'A', {
        gradient: { animate: 'off', lightType: '3d', grain: 'off' },
      })
      await mountViews(tab, ['wide', 'tall', 'independent'])
      const first = await capture(tab, group, 'before-creation-reset', [
        'wide',
        'tall',
        'independent',
      ])
      for (let cycle = 0; cycle < cycles; cycle++) {
        const before = await idle(
            tab,
            group,
            'capture demand settles before isolated creation reset'
          ),
          old = before.handles.A.lastFrame
        await op(tab, 'holdDisposal')
        await op(tab, 'resetCreation', 'A')
        const resetting = await until(
          tab,
          (s) =>
            s.handles.A.state.generation > old.generation &&
            s.native.heldDisposals > 0,
          'real creation prop rotates authority while native retirement is held'
        )
        check(
          group,
          'creation change revokes old source generation before genuine disposal settles',
          resetting.handles.A.state.generation > old.generation &&
            resetting.native.renderers.some(
              (r) =>
                r.id === old.rendererId &&
                r.disposeCalls === 1 &&
                r.disposeSettled === 0
            ),
          resetting
        )
        check(
          group,
          'creation reset never leaves retired-generation pixels marked copied-ready',
          resetting.handles.A.state.status === 'ready'
            ? ['wide', 'tall'].every(
                (name) =>
                  resetting.views[name].lastGeneration ===
                    resetting.handles.A.state.generation &&
                  !resetting.views[name].fallbackVisible
              )
            : clear(resetting, ['wide', 'tall']),
          {
            state: resetting.handles.A.state,
            wide: resetting.views.wide,
            tall: resetting.views.tall,
          }
        )
        await op(tab, 'releaseDisposal')
        const after = await until(
          tab,
          (s) =>
            ready(s, ['A']) &&
            s.handles.A.lastFrame.rendererId !== old.rendererId &&
            retired(s, [old.rendererId]),
          'fresh replacement producer and old actual disposal resolution'
        )
        check(
          group,
          'creation reset leaves unrelated same-label Core producer untouched',
          same(before.handles.B.state, after.handles.B.state) &&
            same(before.handles.B.lastFrame, after.handles.B.lastFrame),
          { before: before.handles.B, after: after.handles.B }
        )
        await capture(tab, group, 'creation-reset-' + cycle, [
          'wide',
          'tall',
          'independent',
        ])
      }
      const incumbent = await snap(tab)
      await op(tab, 'setProducer', 'A', { duplicate: true })
      const duplicate = await until(
        tab,
        (s) =>
          s.native.errors.some((r) => r.error?.code === 'duplicate-producer'),
        'actual competing Source component'
      )
      expectErrors(group, incumbent, duplicate, ['duplicate-producer'])
      check(
        group,
        'duplicate Source keeps incumbent token/renderer and foreign handle authority',
        duplicate.handles.A.state.generation ===
          incumbent.handles.A.state.generation &&
          duplicate.handles.A.lastFrame.rendererId ===
            incumbent.handles.A.lastFrame.rendererId &&
          same(duplicate.handles.B.state, incumbent.handles.B.state),
        duplicate
      )
      await op(tab, 'setProducer', 'A', { duplicate: false })
      await capture(tab, group, 'duplicate-incumbent-survives', [
        'wide',
        'tall',
        'independent',
      ])
      const ids = (await snap(tab)).handles.A.rendererIds
      await op(tab, 'setProducer', 'A', { mounted: false })
      const unmounted = await until(
        tab,
        (s) =>
          s.handles.A.state.status === 'absent' &&
          retired(s, ids) &&
          clear(s, ['wide', 'tall']),
        'component unmount detaches and retires without terminal caller disposal'
      )
      check(
        group,
        'Source component never disposes caller handle or unrelated producer',
        unmounted.handles.A.state.status === 'absent' &&
          unmounted.handles.B.state.status === 'ready',
        unmounted.handles
      )
      await op(tab, 'setProducer', 'A', { mounted: true })
      await mountViews(tab, ['wide', 'tall'])
      const remounted = await capture(
        tab,
        group,
        'caller-handle-reused-after-unmount',
        ['wide', 'tall']
      )
      check(
        group,
        'same caller handle remount reacquires genuine fresh native generation',
        remounted.snapshot.handles.A.identity ===
          first.snapshot.handles.A.identity &&
          remounted.original.frames.A.generation >
            first.original.frames.A.generation,
        remounted.original.frames.A
      )
    }
  )

  await withPage('genuine-native-loss-clears-views', async (tab, group) => {
    await op(tab, 'setProducer', 'A', {
      gradient: { animate: 'off', lightType: '3d', grain: 'off' },
    })
    await mountViews(tab, ['wide', 'tall', 'independent'])
    const captured = await capture(tab, group, 'before-native-loss', [
      'wide',
      'tall',
      'independent',
    ])
    const before = {
      ...captured,
      snapshot: await idle(
        tab,
        group,
        'capture demand settles before isolated native loss'
      ),
    }
    const capability = await op(tab, 'failNative', 'A')
    report.capabilities.push({
      case: group.name,
      kind: 'native-loss',
      ...capability,
    })
    if (!capability.supported) {
      blocked(
        group,
        'genuine native failure injection unavailable, NOT passed',
        capability
      )
      return
    }
    const lost = await until(
      tab,
      (s) => s.handles.A.state.status === 'error' && clear(s, ['wide', 'tall']),
      'genuine native loss clears every A View'
    )
    expectErrors(group, before.snapshot, lost, ['context-lost', 'renderer'])
    check(
      group,
      'actual native loss, not synthetic dispatch, produces typed source failure',
      ['GPUDevice.destroy', 'WEBGL_lose_context'].includes(
        capability.operation
      ) &&
        capability.rendererId === before.original.frames.A.rendererId &&
        ['context-lost', 'renderer'].includes(
          lost.handles.A.state.error?.code
        ) &&
        lost.native.events.some(
          (e) =>
            ['native-device-lost', 'native-context-lost'].includes(e.type) &&
            e.renderer === capability.rendererId
        ),
      { capability, state: lost.handles.A.state, events: lost.native.events }
    )
    check(
      group,
      'failure of A cannot clear or advance equal-label B',
      same(before.snapshot.handles.B.state, lost.handles.B.state) &&
        same(before.snapshot.handles.B.lastFrame, lost.handles.B.lastFrame) &&
        !lost.views.independent.fallbackVisible,
      {
        before: before.snapshot.handles.B,
        after: lost.handles.B,
        view: lost.views.independent,
      }
    )
  })

  await withPage(
    'source-common-output-target-before-first-frame',
    async (tab, group) => {
      await op(tab, 'armOutputTarget', 'A')
      const request = await op(tab, 'requestFrame', 'A')
      await op(tab, 'setView', 'wide', { visible: true })
      const offscreen = await until(
        tab,
        (s) => {
          const renderer = s.native.renderers.find(
            (row) => row.id === s.outputTarget?.rendererId
          )
          return (
            s.views.wide.visible &&
            s.views.wide.bufferWidth > 0 &&
            s.handles.A.demand.visibleViews === 1 &&
            renderer?.renderReturns > 0 &&
            (renderer.backend === 'webgpu'
              ? renderer.gpuSubmits > 0
              : renderer.glDraws > 0)
          )
        },
        'actual selected common output-target render and visible View'
      )
      group.evidence.offscreen = offscreen
      const renderer = offscreen.native.renderers.find(
        (row) => row.id === offscreen.outputTarget.rendererId
      )
      check(
        group,
        'actual selected frame renders with only the separate output target, not to the canvas',
        offscreen.outputTarget.ordinaryDefault &&
          offscreen.outputTarget.fixtureSelected &&
          renderer.defaultReturns === 0 &&
          renderer.initResolved > 0,
        { target: offscreen.outputTarget, renderer }
      )
      check(
        group,
        'offscreen work cannot acknowledge first Canvas readiness, lend, copy or consume caller pending demand',
        offscreen.native.states.some(
          (state) => state.status === 'initialized'
        ) &&
          !offscreen.native.states.some((state) => state.status === 'ready') &&
          offscreen.handles.A.state.status === 'loading' &&
          offscreen.handles.A.publications === 0 &&
          offscreen.handles.A.lastFrame === null &&
          offscreen.views.wide.copies === 0 &&
          clear(offscreen, ['wide']) &&
          offscreen.handles.A.demand.pendingFrames >= 1 &&
          offscreen.requests.some(
            (row) => row.leaseId === request && !row.released
          ),
        { handle: offscreen.handles.A, view: offscreen.views.wide, request }
      )
      const recovered = await capture(
        tab,
        group,
        'first-default-output-after-target-restore',
        ['wide'],
        {},
        true
      )
      const s = recovered.snapshot
      const target = s.native.resources.find(
        (row) => row.id === offscreen.outputTarget.resourceId
      )
      const receipt = recovered.original.resumedOutput
      check(
        group,
        'restoring the prior output on the same native renderer releases only the fixture target and its first real canvas loan fulfills existing demand',
        receipt?.rendererId === renderer.id &&
          receipt.defaultReturns === 1 &&
          receipt.ordinaryDefault &&
          receipt.outputDefault &&
          receipt.pendingFramesAtLoan >= 1 &&
          recovered.original.frames.A.rendererId === renderer.id &&
          recovered.original.frames.A.generation ===
            offscreen.handles.A.state.generation &&
          s.outputTarget.restored &&
          !s.outputTarget.fixtureSelected &&
          target?.isRenderTarget &&
          target.retirementDisposals === 1 &&
          live(s, 'A').length === 1 &&
          live(s, 'A')[0].disposeCalls === 0 &&
          s.handles.A.demand.pendingFrames === 0 &&
          s.views.wide.pixels?.nonzeroAlpha > 0,
        { receipt, target, handle: s.handles.A, view: s.views.wide }
      )
      await idle(
        tab,
        group,
        'paused native output remains idle after existing leases fulfill',
        ['A']
      )
    }
  )

  async function genuineFailureCommit(tab, group, mode) {
    if (mode === 'rebind') {
      await op(tab, 'setProducer', 'B', { mounted: false })
      await op(tab, 'setView', 'independent', { visible: true })
      await until(
        tab,
        (s) =>
          s.handles.B.state.status === 'absent' &&
          s.handles.B.demand.visibleViews === 1,
        'B has real View demand but no competing producer'
      )
    }
    await mountViews(
      tab,
      mode === 'rebind' ? ['wide'] : ['wide', 'independent']
    )
    const result = await op(tab, 'probeNativeFailure', mode, timeoutMs)
    group.evidence.nativeFailure = result
    for (const index of result.expectedErrorIndices)
      group.expectedErrors.add(index)
    genuine(group, result.before, 'A')
    const { before, after, rendererId } = result
    const old = before.native.renderers.find((row) => row.id === rendererId)
    const stopped = after.native.renderers.find((row) => row.id === rendererId)
    const views = mode === 'layout' ? ['wide', 'independent'] : ['independent']
    await mountViews(tab, views)
    const surviving = await capture(
      tab,
      group,
      mode + '-B-genuine-output-after-native-A-error',
      views
    )
    const {
      diagnostics,
      order,
      states,
      viewDiagnostics,
      expectedErrorIndices,
    } = await op(tab, 'nativeFailureEvidence')
    for (const index of expectedErrorIndices) group.expectedErrors.add(index)
    const stateIndex = order.indexOf('A renderer state')
    const nativeIndex = order.indexOf('A native Scene.onBeforeRender')
    check(
      group,
      'actual selected A render throws the original value before its typed state; only original A channels receive that exact error once',
      result.synchronousCommit &&
        nativeIndex >= 0 &&
        nativeIndex < stateIndex &&
        order.filter((value) => value === 'A native Scene.onBeforeRender')
          .length === 1 &&
        stopped?.renderCalls === old?.renderCalls + 1 &&
        stopped.renderReturns === old.renderReturns &&
        same(states, [{ name: 'A', exactError: true }]) &&
        diagnostics.length === 2 &&
        ['canvas', 'source'].every((channel) =>
          diagnostics.some(
            (row) =>
              row.name === 'A' &&
              row.channel === channel &&
              row.code === 'renderer' &&
              row.exactError &&
              row.exactCause
          )
        ) &&
        (mode === 'rebind'
          ? stateIndex < order.indexOf('B committed') &&
            order.indexOf('B committed') < order.indexOf('A canvas')
          : order.indexOf('earlier layout') === 0) &&
        retired(after, [rendererId]),
      { order, states, diagnostics, old, stopped }
    )
    check(
      group,
      mode === 'layout'
        ? 'earlier layout A error reaches neither callback of the committed switched View'
        : 'committed Source B and its independent View never receive the old A failure',
      !viewDiagnostics.some((row) =>
        mode === 'layout' ? row.name === 'wide' : row.source === 'B'
      ),
      viewDiagnostics
    )
    check(
      group,
      'independent B produces native default output and real View copies without inheriting A retirement',
      surviving.original.frames.B.rendererId !== rendererId &&
        live(surviving.snapshot, 'B').length === 1 &&
        live(surviving.snapshot, 'B')[0].disposeCalls === 0 &&
        (mode === 'rebind'
          ? surviving.snapshot.handles.A.state.status === 'absent' &&
            clear(surviving.snapshot, ['wide'])
          : surviving.original.frames.B.rendererId ===
              before.handles.B.lastFrame.rendererId &&
            surviving.original.frames.B.generation ===
              before.handles.B.state.generation),
      { before: before.handles, after: surviving.snapshot.handles }
    )
  }
  if (framework === 'svelte' || framework === 'react')
    await withPage(
      framework + '-native-A-selected-error-commits-Source-B',
      (tab, group) => genuineFailureCommit(tab, group, 'rebind')
    )
  if (framework === 'react')
    await withPage(
      'react-earlier-layout-native-A-error-after-View-commit',
      (tab, group) => genuineFailureCommit(tab, group, 'layout')
    )

  if (framework === 'react')
    await withPage(
      'react-pending-Source-unmount-reentrant-same-handle-reservation',
      async (tab, group) => {
        const result = await op(tab, 'probePendingSourceUnmount', timeoutMs)
        group.evidence.pendingInitUnmount = result
        const { held, afterUnmount, receipt, after } = result
        const previous = held.native.renderers[0]
        check(
          group,
          'true non-Strict React root unmount releases A before nested initializing Canvas retirement callback',
          held.native.states.at(-1)?.status === 'initializing' &&
            previous.initCalls === 1 &&
            previous.initResolved === 1 &&
            previous.defaultReturns === 0 &&
            held.handles.A.demand.pendingFrames === 1 &&
            !afterUnmount.handles.A.producerMounted &&
            afterUnmount.native.states.at(-1)?.status === 'retiring' &&
            afterUnmount.native.renderers[0].disposeCalls === 0 &&
            receipt?.stateBeforeClaim.status === 'absent' &&
            receipt.noRootCanvas &&
            receipt.claimedGeneration > receipt.stateBeforeClaim.generation &&
            receipt.invalidations === 1 &&
            same(receipt.demand, [{ visibleViews: 0, pendingFrames: 1 }]) &&
            afterUnmount.handles.A.state.status === 'loading' &&
            afterUnmount.handles.A.demand.pendingFrames === 1 &&
            afterUnmount.handles.A.publications === 0,
          {
            previous,
            receipt,
            removed: afterUnmount.handles.A,
            states: afterUnmount.native.states,
          }
        )
        check(
          group,
          'same-handle replacement satisfies the retained one-shot only from independent genuine output; canceled native A never renders',
          retired(after, [previous.id]) &&
            after.native.renderers.length === 2 &&
            after.native.renderers[0].renderCalls === 0 &&
            after.handles.A.identity === held.handles.A.identity &&
            after.handles.A.state.generation > receipt?.claimedGeneration &&
            after.handles.A.lastFrame.rendererId !== previous.id &&
            after.handles.A.demand.pendingFrames === 0 &&
            after.views.wide.copies > 0 &&
            after.views.wide.pixels?.nonzeroAlpha > 0,
          {
            renderers: after.native.renderers,
            handle: after.handles.A,
            view: after.views.wide,
          }
        )
        await capture(
          tab,
          group,
          'react-pending-unmount-replacement-same-handle',
          ['wide']
        )
      }
    )

  if (framework === 'vue' && backend === 'webgl2') {
    for (const keepDemand of [false, true]) {
      await withPage(
        keepDemand
          ? 'vue-WebGL2-restore-retained-demand-control'
          : 'vue-WebGL2-restore-release-final-demand-in-loading',
        async (tab, group) => {
          const r = await op(
            tab,
            'probeWebGLRestoration',
            keepDemand,
            idleMs,
            timeoutMs
          )
          group.evidence.restoration = r
          if (!r.supported) {
            blocked(
              group,
              'actual WEBGL_lose_context loss/restoration extension unavailable',
              r
            )
            return
          }
          for (const index of r.expectedErrorIndices)
            group.expectedErrors.add(index)
          genuine(group, r.before, 'A')
          const { during, settled, after, rendererId, loading, oldGeneration } =
            r
          check(
            group,
            'trusted browser loss and restoration with one pending lease entering the changed-generation subscriber',
            r.lost?.trusted &&
              r.lost.prevented &&
              r.actualContextLost &&
              r.restored?.trusted &&
              during.handles.A.state.status === 'error' &&
              same(during.handles.A.demand, {
                visibleViews: 0,
                pendingFrames: 1,
              }) &&
              oldGeneration === r.before.handles.A.state.generation &&
              loading.length === 1 &&
              loading[0].generation === oldGeneration + 1 &&
              same(loading[0].before, during.handles.A.demand) &&
              after.handles.A.state.generation === oldGeneration + 1 &&
              retired(after, [rendererId]),
            {
              rendererId,
              loading,
              lost: r.lost,
              restored: r.restored,
              during: during.handles.A,
              after: after.handles.A,
            }
          )
          const expected = keepDemand
            ? { visibleViews: 1, pendingFrames: 1 }
            : { visibleViews: 0, pendingFrames: 0 }
          check(
            group,
            keepDemand
              ? 'adding demand during recovery legitimately produces exactly one new renderer and fulfills the retained request'
              : 'releasing the final pending demand during rotation does not initialize a successor, rotate again, or produce a loan',
            same(loading[0]?.after, expected) &&
              after.native.renderers.length === (keepDemand ? 2 : 1) &&
              after.handles.A.demand.pendingFrames === 0 &&
              after.handles.A.demand.visibleViews === expected.visibleViews &&
              (keepDemand
                ? after.handles.A.state.status === 'ready' &&
                  after.handles.A.lastFrame.rendererId !== rendererId &&
                  after.handles.A.lastFrame.generation === oldGeneration + 1
                : after.handles.A.state.status === 'loading' &&
                  after.native.states.at(-1)?.status === 'disposed' &&
                  after.handles.A.publications ===
                    r.before.handles.A.publications) &&
              (keepDemand ||
                same(after.handles.A.metrics, settled.handles.A.metrics)),
            {
              handle: after.handles.A,
              renderers: after.native.renderers,
              loading,
              stoppedAt: settled.handles.A.metrics,
            }
          )
          if (keepDemand) genuine(group, after, 'A')
        }
      )
    }
  }
  if (framework === 'vue')
    await withPage(
      'vue-View-same-token-reentrant-painted-recovery',
      async (tab, group) => {
        const r = await op(
          tab,
          'probeVuePaintedViewRecovery',
          timeoutMs,
          idleMs
        )
        group.evidence.paintedRecovery = r
        const { before, during, after } = r
        check(
          group,
          'real View starts red, then its exact original error handler synchronously paints blue through the same caller token',
          r.callerOwnedCanvas2D &&
            r.acceptedError &&
            same(r.received, [true]) &&
            before.state.status === 'ready' &&
            before.width === 150 &&
            before.height === 90 &&
            before.colors.red === before.width * before.height &&
            !before.fallback &&
            during.state.status === 'ready' &&
            during.colors.blue === during.width * during.height &&
            r.publications.length === 2 &&
            r.publications.every(
              (row, index) =>
                row.accepted &&
                row.generation === before.state.generation &&
                row.sequence === index + 1
            ),
          r
        )
        check(
          group,
          'the genuine recovered blue copy survives Vue commit and idle without a third publish or replacement request',
          after.state.status === 'ready' &&
            after.state.generation === before.state.generation &&
            after.colors.blue === after.width * after.height &&
            !after.fallback &&
            after.png === during.png &&
            after.png !== before.png &&
            after.sequence === 2 &&
            after.invalidations === before.invalidations &&
            same(before.demand, { visibleViews: 1, pendingFrames: 0 }) &&
            same(after.demand, before.demand) &&
            r.afterErrorDemand.length === 0,
          r
        )
      }
    )

  for (const action of [
    'detach-current',
    'dispose-handle',
    'request-another',
  ]) {
    await withPage('reentrant-' + action, async (tab, group) => {
      await op(tab, 'setProducer', 'A', {
        gradient: { animate: 'off', lightType: '3d', grain: 'off' },
      })
      await mountViews(tab, ['independent'])
      const b = (await snap(tab)).handles.B
      // Register BEFORE A Views: real handle listener ordering must interrupt later View delivery.
      const id = await op(tab, 'registerReentrant', 'A', action)
      await op(tab, 'setView', 'wide', { mounted: false })
      await op(tab, 'setView', 'tall', { mounted: false })
      await op(tab, 'setView', 'wide', { mounted: true, visible: true })
      const fired = await until(
        tab,
        (s) => s.reentrant.some((r) => r.id === id && r.calls === 1),
        'real synchronous reentrant frame callback'
      )
      const event = fired.reentrant.find((r) => r.id === id)
      check(
        group,
        'reentrant callback uses generation from genuine borrowed frame',
        event.generations.length === 1 &&
          Number.isInteger(event.generations[0]) &&
          event.generations[0] > 0,
        event
      )
      if (action === 'request-another') {
        const settled = await until(
          tab,
          (s) => {
            const r = s.reentrant.find((r) => r.id === id)
            return (
              r &&
              r.requestFulfilledAfterSequence > r.sequences[0] &&
              s.handles.A.demand.pendingFrames === 0
            )
          },
          'request created during publication is fulfilled only after a later real final frame'
        )
        const request = settled.reentrant.find((r) => r.id === id)
        check(
          group,
          'new frame request owns a real pending lease and cannot settle in its creation publication',
          request.requestLeaseIds.length === 1 &&
            request.requestPendingAfterCreation.length === 1 &&
            request.requestPendingAfterCreation[0] > 0 &&
            request.sequences.length === 1 &&
            request.laterFrameSequences.includes(
              request.requestFulfilledAfterSequence
            ) &&
            request.requestFulfilledAfterSequence > request.sequences[0] &&
            !request.demandTransitions.some(
              (d) =>
                d.pendingFrames === 0 && d.sequence === request.sequences[0]
            ) &&
            settled.requests.some(
              (r) =>
                r.leaseId === request.requestLeaseIds[0] && r.source === 'A'
            ),
          {
            reentrant: request,
            requests: settled.requests,
            frame: settled.handles.A.lastFrame,
          }
        )
        await capture(tab, group, 'after-reentrant-new-request', [
          'wide',
          'independent',
        ])
      } else {
        const expected = action === 'detach-current' ? 'absent' : 'disposed'
        const revoked = await until(
          tab,
          (s) => s.handles.A.state.status === expected && clear(s, ['wide']),
          'reentrant revocation blocks later View loan copying'
        )
        check(
          group,
          'reentrant revocation clears View without delivering stale frame',
          revoked.views.wide.copies === 0 &&
            revoked.handles.A.state.generation > event.generations[0],
          {
            reentrant: event,
            handle: revoked.handles.A,
            view: revoked.views.wide,
          }
        )
        if (action === 'detach-current') {
          await op(tab, 'setProducer', 'A', { mounted: false })
          await op(tab, 'removeReentrant', id)
          await op(tab, 'setProducer', 'A', { mounted: true })
          await mountViews(tab, ['wide'])
          await capture(tab, group, 'after-reentrant-detach-remount', [
            'wide',
            'independent',
          ])
        }
      }
      const after = await snap(tab)
      check(
        group,
        'reentrant A action preserves all unrelated equal-label B authority',
        same(b.state, after.handles.B.state) &&
          b.lastFrame.rendererId === after.handles.B.lastFrame.rendererId,
        { before: b, after: after.handles.B }
      )
      await op(tab, 'removeReentrant', id)
    })
  }
  async function publicConsumerException(tab, group, title) {
    const beforeThrow = await snap(tab)
    const throwing = await op(tab, 'probeConsumerThrow', 'A')
    for (const index of throwing.expectedErrorIndices)
      group.expectedErrors.add(index)
    const healthy = await until(
      tab,
      (s) =>
        ready(s, ['A', 'B']) &&
        !s.views.wide.fallbackVisible &&
        !s.views.independent.fallbackVisible,
      'Core consumer exception leaves healthy Canvas/Source state'
    )
    check(
      group,
      'the exact public Core frame-consumer error escapes instead of becoming a renderer failure',
      throwing.originalErrorPropagated === true &&
        throwing.calls === 1 &&
        healthy.handles.A.state.generation ===
          beforeThrow.handles.A.state.generation &&
        healthy.handles.A.lastFrame.rendererId ===
          beforeThrow.handles.A.lastFrame.rendererId &&
        live(healthy, 'A').every((row) => row.disposeCalls === 0),
      { throwing, healthy }
    )
    await capture(
      tab,
      group,
      framework + '-fresh-frame-after-core-consumer-exception',
      ['wide', 'independent']
    )
    await idle(
      tab,
      group,
      title + ' actual paused recovery after consumer exception'
    )
  }
  if (framework === 'svelte')
    await withPage(
      'svelte-public-frame-consumer-exception',
      async (tab, group) => {
        await op(tab, 'setProducer', 'A', {
          gradient: { animate: 'off', lightType: '3d', grain: 'off' },
        })
        await mountViews(tab, ['wide', 'independent'])
        await publicConsumerException(tab, group, 'Svelte')
      }
    )
  if (framework === 'vue' || framework === 'react') {
    const title = framework === 'react' ? 'React' : 'Vue'
    await withPage(
      framework + '-live-Source-handle-rebind-caller-ownership',
      async (tab, group) => {
        await mountViews(tab, ['wide', 'independent'])
        await capture(tab, group, framework + '-before-live-Source-rebind', [
          'wide',
          'independent',
        ])
        await op(tab, 'setProducer', 'B', { mounted: false })
        await until(
          tab,
          (s) =>
            s.handles.B.state.status === 'absent' && clear(s, ['independent']),
          'real B producer removed before public Source rebind'
        )
        const before = await snap(tab)
        await op(tab, 'setProducer', 'A', { source: 'B' })
        const rebound = await until(
          tab,
          (s) =>
            s.handles.A.state.status === 'absent' &&
            clear(s, ['wide']) &&
            s.handles.B.state.status === 'ready' &&
            !s.views.independent.fallbackVisible,
          'same public ' +
            title +
            ' Source component releases A and acquires caller-owned Core B'
        )
        check(
          group,
          'live Source handle replacement revokes old generation without disposing caller handles',
          rebound.handles.A.state.generation >
            before.handles.A.state.generation &&
            rebound.handles.B.state.generation >
              before.handles.B.state.generation &&
            rebound.handles.A.demand.visibleViews === 1 &&
            rebound.handles.B.demand.visibleViews === 1,
          { before: before.handles, after: rebound.handles }
        )
        await capture(tab, group, framework + '-live-Source-rebound-Core-B', [
          'independent',
        ])
        await op(tab, 'setProducer', 'A', { source: 'A' })
        await op(tab, 'setProducer', 'B', { mounted: true })
        await mountViews(tab, ['wide', 'independent'])
        await capture(
          tab,
          group,
          framework + '-live-Source-rebind-both-callers-recovered',
          ['wide', 'independent']
        )
      }
    )
    await withPage(
      framework + '-content-box-transparent-default-and-consumer-exception',
      async (tab, group) => {
        const versions = await op(tab, 'versions')
        check(
          group,
          'actual installed ' +
            (framework === 'react' ? 'React/Fiber' : 'Vue/Tres') +
            '/Three versions match the frozen consumer cell',
          Object.entries(expectedPeers).every(
            ([name, version]) => versions?.[name] === version
          ),
          versions
        )
        const graphResponse = await tab.request.get(
          new URL('/module-graph.json', base).href,
          { timeout: timeoutMs }
        )
        const graph = await graphResponse.json()
        check(
          group,
          framework === 'react'
            ? 'actual client module graph contains no Svelte runtime/compiler or Vue bridge'
            : 'actual client module graph contains no Svelte runtime/compiler or React bridge',
          graphResponse.ok() &&
            Array.isArray(graph) &&
            graph.length > 0 &&
            !graph.some((id) =>
              (framework === 'react'
                ? /(?:node_modules\/|\.bun\/|\.pnpm\/)(?:svelte(?:\/|@)|@sveltejs|@threlte|vue(?:\/|@)|@vue|@tresjs)/
                : /(?:node_modules\/|\.bun\/|\.pnpm\/)(?:svelte(?:\/|@)|@sveltejs|@threlte|react(?:\/|@|-dom)|@react-three)/
              ).test(id)
            ),
          graph
        )
        await op(tab, 'setProducer', 'A', {
          width: 300,
          height: 150,
          gradient: { animate: 'off', lightType: '3d', grain: 'off' },
        })
        await op(tab, 'setView', 'wide', {
          width: 300,
          height: 150,
          pixelDensity: 1,
        })
        await mountViews(tab, ['wide', 'independent'])
        const opaque = await capture(
          tab,
          group,
          framework + '-default-300x150-opaque',
          ['wide']
        )
        check(
          group,
          'actual default-sized 300x150 View begins with genuine opaque copied pixels',
          opaque.snapshot.views.wide.bufferWidth === 300 &&
            opaque.snapshot.views.wide.bufferHeight === 150 &&
            opaque.snapshot.views.wide.pixels?.nonzeroAlpha > 0,
          opaque.snapshot.views.wide
        )
        let hidden
        try {
          hidden = await op(tab, 'setNativeTransparent', 'A', true)
          const transparent = await capture(
            tab,
            group,
            framework + '-default-300x150-transparent',
            ['wide']
          )
          const facts = transparent.snapshot.views.wide
          check(
            group,
            'same-size opaque to transparent genuine native final clears every View pixel',
            hidden.hiddenMeshes > 0 &&
              hidden.clearAlpha === 0 &&
              facts.bufferWidth === 300 &&
              facts.bufferHeight === 150 &&
              facts.pixels?.nonzeroAlpha === 0 &&
              facts.pixels?.nonzeroRGB === 0 &&
              transparent.snapshot.handles.A.observed.meshes.every(
                (mesh) => !mesh.visible
              ) &&
              transparent.original.frames.A.sequence >
                opaque.original.frames.A.sequence,
            {
              hidden,
              view: facts,
              frame: transparent.original.frames.A,
              meshes: transparent.snapshot.handles.A.observed.meshes,
            }
          )
        } finally {
          await op(tab, 'setNativeTransparent', 'A', false)
        }
        await capture(
          tab,
          group,
          framework + '-restored-after-native-transparent',
          ['wide']
        )
        await op(tab, 'styleView', 'wide', {
          boxSizing: 'content-box',
          width: '210.5px',
          height: '110.25px',
          padding: '13px 17px',
          border: '7px solid transparent',
          transform: 'scale(1.25, .75)',
          transformOrigin: 'top left',
        })
        await until(
          tab,
          (s) =>
            s.views.wide.bufferWidth === 210 &&
            s.views.wide.bufferHeight === 110,
          title +
            ' true content-box dimensions exclude padding/border/transform'
        )
        const layout = await tab.evaluate(() => {
          const node = document.querySelector('[data-modern-view="wide"]'),
            rect = node.getBoundingClientRect(),
            css = getComputedStyle(node)
          return {
            width: css.width,
            height: css.height,
            padding: css.padding,
            border: css.borderWidth,
            transform: css.transform,
            rect: { width: rect.width, height: rect.height },
          }
        })
        await capture(
          tab,
          group,
          framework + '-padding-border-transform-cover',
          ['wide'],
          { wide: { width: 210, height: 110 } }
        )
        check(
          group,
          'actual transformed padded wrapper differs from its untransformed content raster',
          layout.width === '210.5px' &&
            layout.height === '110.25px' &&
            layout.rect.width !== 210 &&
            layout.rect.height !== 110,
          layout
        )
        await op(tab, 'styleView', 'wide', {
          width: '.25px',
          height: '.75px',
          padding: '0',
          border: '0',
          transform: 'none',
        })
        await until(
          tab,
          (s) =>
            s.views.wide.bufferWidth === 1 && s.views.wide.bufferHeight === 1,
          'positive fractional View edges floor to at least one real pixel'
        )
        await capture(
          tab,
          group,
          framework + '-fractional-positive',
          ['wide'],
          {
            wide: { width: 1, height: 1 },
          }
        )
        await op(tab, 'styleView', 'wide', { width: '0px', height: '0px' })
        const zero = await until(
          tab,
          (s) => s.handles.A.demand.visibleViews === 0 && clear(s, ['wide']),
          'zero content removes actual View demand even with an intersecting outer wrapper'
        )
        check(
          group,
          'zero is no fabricated one-pixel visibility',
          zero.handles.A.demand.pendingFrames === 0,
          zero
        )
        await op(tab, 'styleView', 'wide', { width: '300px', height: '150px' })
        await mountViews(tab, ['wide'])
        await publicConsumerException(tab, group, title)
      }
    )
    await withPage(
      framework + '-real-reentrant-view-A-B-cleanup-binds-C',
      async (tab, group) => {
        await mountViews(tab, ['wide', 'independent'])
        const before = await snap(tab)
        const result = await op(tab, 'probeReentrantView')
        group.evidence.originalCView = result
        check(
          group,
          'old A Core lease cleanup synchronously binds real C while outer View rebind targets B; C survives',
          result.reentered &&
            result.releaseCalls === 1 &&
            result.publications > 0 &&
            result.initialC?.state.status === 'ready' &&
            result.initialC.demand.visibleViews === 1 &&
            result.initialC.demand.pendingFrames === 0 &&
            result.initialC.fallback === false &&
            result.state.status === 'ready' &&
            result.demand.visibleViews === 1 &&
            result.demand.pendingFrames === 0 &&
            result.canvas?.width === 300 &&
            result.canvas.height === 150 &&
            result.canvas.nonzeroAlpha > 0 &&
            result.canvas.png.startsWith('data:image/png;base64,'),
          result
        )
        const cFrame = result.loan,
          cRenderer = cFrame?.renderer
        check(
          group,
          'surviving C View equals its actual same-loan native selected-final center-cover pixels',
          cFrame?.synchronous === true &&
            cFrame.generation === result.state.generation &&
            cFrame.changedChannels === 0 &&
            cFrame.maximum === 0 &&
            cFrame.originalReferencePNG.startsWith('data:image/png;base64,') &&
            cFrame.originalViewPNG.startsWith('data:image/png;base64,') &&
            cRenderer?.initResolved > 0 &&
            cRenderer.defaultReturns > 0 &&
            (cRenderer.backend === 'webgpu'
              ? cRenderer.gpuSubmits > 0
              : cRenderer.backend === 'webgl2' && cRenderer.glDraws > 0),
          cFrame
        )
        const after = await snap(tab)
        check(
          group,
          'reentrant View probe restores unrelated actual B lease and caller ownership',
          same(before.handles.B.demand, after.handles.B.demand) &&
            before.handles.B.state.generation ===
              after.handles.B.state.generation &&
            before.handles.B.lastFrame.rendererId ===
              after.handles.B.lastFrame.rendererId,
          { before: before.handles.B, after: after.handles.B }
        )
        await capture(
          tab,
          group,
          framework + '-reentrant-C-retired-main-views-survive',
          ['wide', 'independent']
        )
      }
    )
  }
  if (framework === 'react') {
    await withPage(
      'react-committed-hot-callbacks-before-ancestor-layout-error',
      async (tab, group) => {
        await mountViews(tab, ['wide', 'independent'])
        await capture(
          tab,
          group,
          'react-hot-callback-initial-live-native-source',
          ['wide', 'independent']
        )
        const result = await op(tab, 'probeHotCallbackTransition')
        group.evidence.hotCallbackTransition = result
        for (const index of result.expectedErrorIndices)
          group.expectedErrors.add(index)
        const after = await until(
          tab,
          (s) => s.handles.A.state.status === 'error' && clear(s, ['wide']),
          'explicit public lifecycle error reaches the current Source boundary and revokes its old View loan'
        )
        const ui = await tab.evaluate(() => ({
          producer: document
            .querySelector('[data-source-producer-fallback="A"]')
            ?.getAttribute('data-fallback'),
          view: document
            .querySelector('[data-source-fallback="wide"]')
            ?.getAttribute('data-fallback'),
          renderBoundary:
            document.querySelector('[data-source-error="A"]')?.textContent ??
            null,
          callbacks: [
            ...document.querySelectorAll('[data-react-hot-callback]'),
          ].map((node) => ({
            channel: node.dataset.reactHotCallback,
            handler: node.dataset.handler,
            calls: Number(node.dataset.calls),
            text: node.textContent,
          })),
        }))
        group.evidence.currentConsumerErrorUI = ui
        check(
          group,
          'committed Source.onError and canvas.onError replacement invokes only actual new B handlers with the exact original error and cause',
          result.explicitLifecycleReportOnly === true &&
            result.nativeGPUErrorClaim === false &&
            result.reports === 1 &&
            result.rows.length === 2 &&
            ['source', 'canvas'].every(
              (channel) =>
                result.rows.filter(
                  (row) =>
                    row.channel === channel &&
                    row.producer === 'A' &&
                    row.handler === 'B' &&
                    row.exactError &&
                    row.exactCause &&
                    row.code === 'renderer' &&
                    row.causeMessage === result.original.message
                ).length === 1
            ) &&
            !result.rows.some((row) => row.handler === 'A'),
          result
        )
        check(
          group,
          'real consumer DOM renders B callback receipt and current Source/View error fallback, not a React render exception boundary',
          ui.producer === 'error' &&
            ui.view === 'error' &&
            ui.renderBoundary === null &&
            ui.callbacks.length === 2 &&
            ['source', 'canvas'].every((channel) =>
              ui.callbacks.some(
                (row) =>
                  row.channel === channel &&
                  row.handler === 'B' &&
                  row.calls === 1 &&
                  row.text.includes(result.original.message) &&
                  row.text.includes('Explicit public lifecycle error')
              )
            ),
          ui
        )
        const before = result.before.handles,
          committed = result.committedBeforeReport?.handles
        check(
          group,
          'callback-only commit preserves live root generation and caller identity before explicit error; renderer-error revocation preserves both caller handles and independent source',
          committed?.A.identity === before.A.identity &&
            committed.A.state.status === 'ready' &&
            committed.A.state.generation === before.A.state.generation &&
            committed.A.lastFrame.rendererId ===
              before.A.lastFrame.rendererId &&
            same(committed.A.rendererIds, before.A.rendererIds) &&
            after.handles.A.identity === before.A.identity &&
            after.handles.A.state.status === 'error' &&
            after.handles.A.state.generation ===
              before.A.state.generation + 1 &&
            after.handles.A.state.error?.message === result.rows[0]?.message &&
            after.handles.A.producerMounted &&
            after.handles.A.demand.visibleViews === 1 &&
            after.handles.B.identity === before.B.identity &&
            after.handles.B.state.generation === before.B.state.generation &&
            after.handles.B.state.status === 'ready' &&
            after.handles.B.lastFrame.rendererId ===
              before.B.lastFrame.rendererId,
          { before, committed, after: after.handles }
        )
        await capture(
          tab,
          group,
          'react-independent-native-source-survives-explicit-hot-callback-error',
          ['independent']
        )
        for (const index of await op(tab, 'hotCallbackErrorIndices'))
          group.expectedErrors.add(index)
      }
    )
    await withPage(
      'react-StrictMode-SSR-request-isolation',
      async (tab, group) => {
        const initial = await snap(tab)
        check(
          group,
          'default real SSR hydration preserves zero-demand graphics isolation without assuming initial StrictMode replay',
          initial.reactMount?.kind === 'hydrate' &&
            initial.reactMount.api === 'hydrateRoot' &&
            initial.ssr.hydrated &&
            initial.reactLifetime.setups > 0 &&
            initial.reactLifetime.cleanups ===
              initial.reactLifetime.setups - 1 &&
            initial.native.renderers.length === 0 &&
            initial.ssr.initialHTML.includes(
              'Packed public React Source / View'
            ) &&
            initial.ssr.fallbacks.length >= 3 &&
            initial.ssr.fallbacks.every((status) => status === 'absent'),
          initial
        )
        const response = await tab.request.get(
          new URL('/__source_ssr_isolation', base).href,
          { timeout: timeoutMs }
        )
        const isolation = await response.json()
        check(
          group,
          'server-rendered public React Source/View and explicit Core requests are request-local with no graphics',
          response.ok() &&
            isolation.handlesDistinct &&
            isolation.requestsDistinct &&
            isolation.mutation.firstPending === 1 &&
            isolation.mutation.sameRequestOtherPending === 0 &&
            isolation.mutation.secondPending === 0 &&
            isolation.requests.every(
              (request) => request.native.renderers.length === 0
            ) &&
            isolation.html.length === 2 &&
            isolation.html.every(
              (html) =>
                html.includes('Packed public React Source / View') &&
                html.includes('data-source-fallback="wide"')
            ),
          isolation
        )
        await mountViews(tab, ['wide', 'independent'])
        await capture(
          tab,
          group,
          'react-StrictMode-real-native-source-children',
          ['wide', 'independent']
        )
        const mounted = await snap(tab)
        check(
          group,
          'actual mounted Source children agree with public Fiber native scene and SDK renderer authorities',
          mounted.reactLifetime.scenes.length >= 2 &&
            mounted.reactLifetime.scenes.every(
              (row) => row.rendererMatches && row.sceneMatches
            ) &&
            ['A', 'B'].every(
              (name) => mounted.handles[name].observed?.meshes.length === 1
            ),
          mounted.reactLifetime
        )
        // React 19.2 hydrateRoot does not initially replay StrictMode effects.
        // Exercise replay through an explicit real client root, independently
        // of the unchanged HTTP SSR/concurrent-request/hydration route above.
        await withPage(
          'react-StrictMode-SSR-request-isolation',
          async (clientTab, clientGroup) => {
            const replayed = await until(
              clientTab,
              (s) =>
                s.reactLifetime.setups >= 2 &&
                s.reactLifetime.cleanups === s.reactLifetime.setups - 1,
              'real createRoot StrictMode setup-cleanup-setup'
            )
            check(
              clientGroup,
              'explicit fixture-only createRoot executes real StrictMode setup-cleanup-setup, not hydration metadata',
              replayed.reactMount?.fixtureOnly === true &&
                replayed.reactMount.kind === 'client' &&
                replayed.reactMount.api === 'createRoot' &&
                replayed.ssr.hydrated === false &&
                replayed.reactLifetime.setups >= 2 &&
                replayed.reactLifetime.cleanups ===
                  replayed.reactLifetime.setups - 1,
              replayed
            )
            const quiet = await idle(
              clientTab,
              clientGroup,
              'real createRoot StrictMode zero-demand replay'
            )
            check(
              clientGroup,
              'real client-root replay creates no zero-demand renderer, draw, submit or publication',
              quiet.native.renderers.length === 0 &&
                quiet.native.metrics.renderCalls === 0 &&
                quiet.native.metrics.glDraws === 0 &&
                quiet.native.metrics.gpuSubmits === 0 &&
                quiet.reactLifetime.scenes.length === 0 &&
                ['A', 'B'].every(
                  (source) =>
                    quiet.handles[source].publications === 0 &&
                    quiet.handles[source].demand.visibleViews === 0 &&
                    quiet.handles[source].demand.pendingFrames === 0
                ),
              quiet
            )
          },
          null,
          { reactRoot: 'client', group }
        )
      }
    )
    await withPage(
      'react-StrictMode-caller-handles-independent-host-preservation',
      async (tab, group) => {
        let failure
        let failed = false
        try {
          const host = await op(tab, 'startIndependentHost')
          group.evidence.originalHost = host
          check(
            group,
            'independently owned public Fiber onCreated host presents genuine native default-target output',
            host.scenePreserved &&
              host.cameraPreserved &&
              host.rendererPreserved &&
              host.renderer?.initResolved > 0 &&
              host.renderer.defaultReturns > 0 &&
              (host.renderer.backend === 'webgpu'
                ? host.renderer.gpuSubmits > 0
                : host.renderer.backend === 'webgl2' &&
                  host.renderer.glDraws > 0) &&
              host.png.startsWith('data:image/png;base64,'),
            host
          )
          await mountViews(tab, ['wide', 'independent'])
          await capture(
            tab,
            group,
            'react-caller-owned-handles-before-unmount',
            ['wide', 'independent']
          )
          const before = await snap(tab)
          for (const name of ['A', 'B'])
            await op(tab, 'setProducer', name, { mounted: false })
          const removed = await until(
            tab,
            (s) =>
              ['A', 'B'].every(
                (name) => s.handles[name].state.status === 'absent'
              ) &&
              clear(s, ['wide', 'independent']) &&
              retired(s, [
                ...before.handles.A.rendererIds,
                ...before.handles.B.rendererIds,
              ]),
            'both actual Source renderers retire while independent caller host remains'
          )
          const preserved = await op(tab, 'drawIndependentHost')
          check(
            group,
            'Source unmount preserves caller handles and unrelated host renderer scene camera and pixels',
            ['A', 'B'].every(
              (name) =>
                removed.handles[name].identity ===
                  before.handles[name].identity &&
                removed.handles[name].state.status === 'absent' &&
                removed.handles[name].demand.visibleViews === 1
            ) &&
              preserved.renderer.id === host.renderer.id &&
              preserved.renderer.disposeCalls === 0 &&
              preserved.renderer.defaultReturns >
                host.renderer.defaultReturns &&
              preserved.scenePreserved &&
              preserved.cameraPreserved &&
              preserved.rendererPreserved &&
              preserved.png === host.png,
            { removed, host, preserved }
          )
          for (const name of ['A', 'B'])
            await op(tab, 'setProducer', name, { mounted: true })
          await mountViews(tab, ['wide', 'independent'])
          const recovered = await capture(
            tab,
            group,
            'react-caller-owned-handles-after-remount',
            ['wide', 'independent']
          )
          const surviving = await op(tab, 'drawIndependentHost')
          check(
            group,
            'real Source remount reuses caller handles with fresh native generations without touching independent host',
            ['A', 'B'].every(
              (name) =>
                recovered.snapshot.handles[name].identity ===
                  before.handles[name].identity &&
                recovered.snapshot.handles[name].state.generation >
                  before.handles[name].state.generation &&
                recovered.snapshot.handles[name].lastFrame.rendererId !==
                  before.handles[name].lastFrame.rendererId
            ) &&
              surviving.renderer.id === host.renderer.id &&
              surviving.renderer.disposeCalls === 0 &&
              surviving.scenePreserved &&
              surviving.cameraPreserved &&
              surviving.rendererPreserved &&
              surviving.png === host.png &&
              recovered.snapshot.reactLifetime.hostCreated.length === 1 &&
              recovered.snapshot.reactLifetime.hostCreated.every(
                (row) =>
                  row.rendererMatches && row.sceneMatches && row.cameraMatches
              ),
            { recovered: recovered.snapshot, surviving }
          )
        } catch (error) {
          failed = true
          failure = error
        }
        try {
          await op(tab, 'stopIndependentHost')
        } catch (cleanup) {
          throw new AggregateError(
            failed ? [failure, cleanup] : [cleanup],
            'Independent caller host probe retained original failures'
          )
        }
        if (failed) throw failure
      }
    )
  }
  if (cases !== undefined) {
    const unknown = cases.filter((name) => !encounteredCases.has(name))
    if (unknown.length)
      report.failures.push({
        case: 'options',
        check: 'Unknown or inapplicable selected cases',
        evidence: unknown,
      })
  }
  report.provenance.caller = {
    beforeURL: callerURL,
    afterURL: page.url(),
    closed: page.isClosed(),
    remainingOwnedPages: owned.size,
  }
  const callerGroup = { name: 'caller-ownership', checks: [] }
  check(
    callerGroup,
    'caller page/context preserved and only qualifier-owned pages closed',
    !page.isClosed() && page.url() === callerURL && owned.size === 0,
    report.provenance.caller
  )
  report.status = report.failures.length
    ? 'failed'
    : cases !== undefined ||
        report.checks.some((r) => r.status === 'blocked') ||
        !report.capabilities.some((c) => c.available)
      ? 'partial'
      : 'passed'
  return report
}

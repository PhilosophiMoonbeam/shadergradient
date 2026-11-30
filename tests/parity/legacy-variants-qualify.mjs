// No imports or closure dependencies: qualifyLegacyReactVariants.toString() is transportable.
// options: initialURL (required unless caller already has a non-about URL),
// expectedThreeRevision (required: "150" or "169"),
// timeoutMs=30000, maxPNGBytesPerVariant=4194304, maxPNGBytesTotal=50331648.
// requireStrictReplay=false: require actual live development DOM Strict replay.
// A fresh owned PAGE in the caller's existing context captures native failures
// from first context creation. Neither caller page nor caller context is closed.
export async function qualifyLegacyReactVariants(callerPage, options = {}) {
  const timeout = options.timeoutMs ?? 30000
  const url = options.initialURL ?? callerPage.url()
  const report = {
    ok: false,
    unsupported: false,
    scope:
      'Packed legacy React public Root; every public Core shader/geometry pair, actual native WebGL2 draw/compile/output/retirement',
    variants: [],
    assertions: [],
    failures: [],
    browser: { errors: [], console: [], dropped: 0 },
    cleanup: [],
    strictReplay: {
      required: options.requireStrictReplay === true,
      live: null,
      final: null,
      limitation:
        'DOM Strict Canvas lifecycle qualification is not proof of Fiber Material effect replay; Fiber probe counts are observations only. Ordinary production matrices do not qualify Strict replay.',
    },
    ownership: {
      callerPage: 'untouched',
      callerContext: 'borrowed, never closed',
      page: 'qualifier-created and closed in finally',
      renderer: 'Fiber/SDK alone disposes; observer forwards native calls',
      finalFrame:
        'Fixture public Fiber addAfterEffect after successful native screen render, not SDK ready',
      hdr: 'Separate qualifyLegacyReactHDR required; this matrix does not claim HDR optical qualification',
    },
    excludes: [
      'modern Source lifecycle parity',
      'editor/Framer bundles',
      'SDK lifecycle-ready API',
      'pixel equality across Three revisions',
    ],
  }
  let page,
    failure,
    pngBytes = 0,
    active = 'setup'
  const text = (value) => String(value).slice(0, 6000)
  const record = (list, value) => {
    if (list.length < 128) list.push(value)
    else report.browser.dropped++
  }
  const onError = (error) =>
    record(report.browser.errors, {
      variant: active,
      message: text(error.message),
      stack: text(error.stack),
    })
  const onConsole = (message) => {
    if (['error', 'warning'].includes(message.type()))
      record(report.browser.console, {
        variant: active,
        type: message.type(),
        text: text(message.text()),
      })
  }
  function expect(name, pass, evidence) {
    report.assertions.push({
      variant: active,
      name,
      pass: Boolean(pass),
      ...(evidence === undefined ? {} : { evidence }),
    })
    if (!pass) throw new Error('Legacy React variants: ' + name)
  }
  async function wait(fn, arg, label) {
    try {
      const handle = await page.waitForFunction(fn, arg, {
        timeout,
        polling: 'raf',
      })
      await handle.dispose()
    } catch (error) {
      throw new Error(label + ': ' + error.message)
    }
  }
  async function read() {
    return page.evaluate(() => {
      const api = window.__legacy,
        state = api.snapshot(),
        native = api.nativeContext
      const pixels = api.pixels('mirror')
      let hash = 2166136261,
        sum = 0,
        min = 255,
        max = 0,
        opaque = 0
      for (let i = 0; i < pixels.rgba.length; i++) {
        const value = pixels.rgba[i]
        hash = Math.imul(hash ^ value, 16777619) >>> 0
        if (i % 4 !== 3) {
          sum += value
          min = Math.min(min, value)
          max = Math.max(max, value)
        } else if (value > 0) opaque++
      }
      const gl = native?.renderer.getContext()
      window.__legacyVariantsNative.sample(gl)
      const mesh = native?.scene.getObjectByName('shadergradient-mesh')
      const geometry = mesh?.geometry
      return {
        ...state,
        strictReplay: window.__legacyStrictReplay
          ? {
              rootDOM: { ...window.__legacyStrictReplay.rootDOM },
              fiber: { ...window.__legacyStrictReplay.fiber },
            }
          : null,
        pixel: {
          width: pixels.width,
          height: pixels.height,
          hash,
          mean: sum / (pixels.width * pixels.height * 3),
          min,
          max,
          opaque,
        },
        native: window.__legacyVariantsNative.summary(),
        actualGeometry: geometry
          ? {
              type: geometry.type,
              parameters: { ...geometry.parameters },
              positions: geometry.attributes.position.count,
            }
          : null,
      }
    })
  }
  async function change(operation, value) {
    const before = await page.evaluate(
      ({ operation, value }) => {
        const api = window.__legacy,
          state = api.snapshot()
        api[operation](
          ...(operation === 'variant'
            ? [value.shader, value.type]
            : operation === 'set'
            ? [value]
            : [])
        )
        return {
          copies: state.counters.copies,
          nativeCalls: state.counters.nativeCalls,
        }
      },
      { operation, value }
    )
    await wait(
      (before) => {
        const state = window.__legacy.snapshot()
        const settings = state.requested.settings
        const uniforms = state.observed.material?.uniforms
        const uploadedColors = uniforms?.colors?.value
        // React may commit after an unrelated always-running Fiber frame.
        // Join the actual material upload and completed copy, not a prop echo.
        return (
          (state.requested.present === false
            ? !state.observed.mesh
            : Array.isArray(uploadedColors) &&
              uploadedColors[0] === settings.color1 &&
              uploadedColors[1] === settings.color2 &&
              uploadedColors[2] === settings.color3 &&
              (settings.animate !== 'off' ||
                uniforms.uTime?.value === settings.uTime)) &&
          state.counters.copies > before.copies &&
          state.counters.nativeCalls > before.nativeCalls
        )
      },
      before,
      'committed native material upload, successful screen draw and synchronous completed copy'
    )
    const committed = await page.evaluate(() => {
      const state = window.__legacy.snapshot()
      return {
        copies: state.counters.copies,
        nativeCalls: state.counters.nativeCalls,
      }
    })
    await wait(
      (committed) => {
        const state = window.__legacy.snapshot()
        return (
          state.counters.copies > committed.copies &&
          state.counters.nativeCalls > committed.nativeCalls
        )
      },
      committed,
      'completed native draw and copy after observed uniform commit'
    )
    return read()
  }
  function healthy(state) {
    if (options.requireStrictReplay === true) {
      const root = state.strictReplay?.rootDOM
      expect(
        'actual development DOM Strict replay remains live',
        root?.setups >= 2 &&
          root.cleanups >= 1 &&
          root.setups - root.cleanups === 1,
        state.strictReplay
      )
    }
    expect(
      'no fixture-reported runtime errors',
      state.errors.length === 0,
      state.errors
    )
    expect(
      'no permanent native GL/shader/context errors',
      state.native.errors.length === 0 && state.native.dropped === 0,
      state.native
    )
    expect(
      'all actual renderer programs linked and runnable',
      state.observed.shaderPrograms.length > 0 &&
        state.observed.shaderPrograms.every(
          (p) => p.linked === true && p.diagnostics?.runnable !== false
        ),
      state.observed.shaderPrograms
    )
    expect(
      'gradient actually observed and visible',
      Boolean(
        state.observed.mesh &&
          state.observed.meshVisible &&
          state.observed.geometry &&
          state.observed.material
      )
    )
    expect(
      'unaltered completed output nonblank',
      state.pixel.width > 0 &&
        state.pixel.height > 0 &&
        state.pixel.opaque > 0 &&
        state.pixel.max > state.pixel.min &&
        state.pixel.mean > 0,
      state.pixel
    )
    expect(
      'no browser errors',
      report.browser.errors.length === 0 &&
        !report.browser.console.some((row) => row.type === 'error') &&
        report.browser.dropped === 0,
      report.browser
    )
  }
  function stable(before, after) {
    expect('stable native mesh', before.observed.mesh === after.observed.mesh)
    expect(
      'stable material and userData slots for non-boundary update',
      before.observed.material.id === after.observed.material.id &&
        before.observed.material.userData === after.observed.material.userData
    )
    const entries = Object.entries(before.observed.material.uniforms)
    expect('nonempty observed uniform slots', entries.length > 0)
    expect(
      'stable complete uniform slot identities',
      entries.length === Object.keys(after.observed.material.uniforms).length &&
        entries.every(
          ([name, slot]) =>
            after.observed.material.uniforms[name]?.id === slot.id
        )
    )
  }
  async function disposed(ids, label) {
    if (!ids.length) return
    await wait(
      (ids) => {
        const rows = window.__legacy.snapshot().resourceEvents
        return ids.every(
          (id) => rows.find((row) => row.id === id)?.disposeEvents >= 1
        )
      },
      ids,
      label
    )
    const state = await read()
    expect(
      label + ' exactly one disposal event',
      ids.every(
        (id) =>
          state.resourceEvents.find((row) => row.id === id)?.disposeEvents === 1
      ),
      state.resourceEvents.filter((row) => ids.includes(row.id))
    )
  }
  async function png(variant) {
    const capture = await page.evaluate(async () => {
      const canvas = document.getElementById('mirror')
      const dataURL = canvas.toDataURL('image/png')
      const base64 = dataURL.slice(dataURL.indexOf(',') + 1)
      const binary = atob(base64),
        bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      return {
        mime: 'image/png',
        width: canvas.width,
        height: canvas.height,
        bytes: bytes.length,
        sha256: Array.from(new Uint8Array(digest), (n) =>
          n.toString(16).padStart(2, '0')
        ).join(''),
        base64,
        source:
          'unaltered fixture mirror of actual completed native canvas; no crop/recolor/rescale',
      }
    })
    pngBytes += capture.bytes
    expect(
      'actual PNG within evidence bounds',
      capture.bytes <= (options.maxPNGBytesPerVariant ?? 4194304) &&
        pngBytes <= (options.maxPNGBytesTotal ?? 50331648),
      { bytes: capture.bytes, total: pngBytes }
    )
    variant.png = capture
  }
  async function retire(label) {
    if (!page || page.isClosed()) return
    const exists = await page.evaluate(() => Boolean(window.__legacy))
    if (!exists) return
    await page.evaluate(() => window.__legacy.teardown())
    await wait(
      () => {
        const state = window.__legacy.snapshot()
        return (
          state.stopped &&
          state.contexts.length > 0 &&
          state.contexts.every(
            (row) => row.detached && row.forceContextLossCalls === 1
          ) &&
          window.__legacyVariantsNative
            .summary()
            .contexts.every((row) => row.lost)
        )
      },
      null,
      label + ' actual Fiber context retirement'
    )
    const before = await read()
    await page.waitForTimeout(150)
    const after = await read()
    expect(
      label + ' no native draws or copies after retirement',
      before.native.draws === after.native.draws &&
        before.counters.copies === after.counters.copies &&
        before.counters.selectedCompletions ===
          after.counters.selectedCompletions
    )
    report.cleanup.push({
      label,
      contexts: after.contexts,
      native: after.native,
      quiet: true,
    })
  }
  try {
    expect(
      'explicit supported Three revision supplied',
      ['150', '169'].includes(options.expectedThreeRevision)
    )
    expect('real consumer URL supplied', /^https?:\/\//.test(url))
    page = await callerPage.context().newPage()
    page.on('pageerror', onError)
    page.on('console', onConsole)
    await page.addInitScript(() => {
      const errors = [],
        contexts = [],
        seen = new WeakMap(),
        restores = []
      let dropped = 0,
        draws = 0,
        compiles = 0,
        links = 0,
        allowRetirement = false
      const save = (row) => {
        if (errors.length < 256)
          errors.push({ ...row, time: performance.now() })
        else dropped++
      }
      const context = (gl) => {
        if (!gl) return null
        if (seen.has(gl)) return seen.get(gl)
        const row = {
          id: contexts.length + 1,
          gl,
          pending: [],
          lost: false,
          version: gl.getParameter(gl.VERSION),
          webgl2:
            typeof WebGL2RenderingContext !== 'undefined' &&
            gl instanceof WebGL2RenderingContext,
        }
        contexts.push(row)
        seen.set(gl, row)
        gl.canvas.addEventListener('webglcontextlost', () => {
          row.lost = true
          if (!allowRetirement)
            save({ kind: 'unexpected-context-loss', context: row.id })
        })
        gl.canvas.addEventListener('webglcontextcreationerror', (event) =>
          save({ kind: 'context-creation', message: event.statusMessage })
        )
        return row
      }
      const prototypes = [
        window.WebGLRenderingContext?.prototype,
        window.WebGL2RenderingContext?.prototype,
      ].filter(Boolean)
      const nativeGet = new Map(
        prototypes.map((proto) => [proto, proto.getError])
      )
      const rawError = (gl) =>
        nativeGet.get(Object.getPrototypeOf(gl))?.call(gl) ??
        nativeGet.get(WebGL2RenderingContext.prototype)?.call(gl)
      function sample(gl) {
        const row = context(gl)
        if (!row || row.lost) return
        for (let i = 0; i < 16; i++) {
          const code = rawError(gl)
          if (!code) break
          row.pending.push(code)
          save({ kind: 'gl-error', context: row.id, code })
        }
      }
      for (const proto of prototypes) {
        for (const name of [
          'compileShader',
          'linkProgram',
          'drawArrays',
          'drawElements',
          'drawArraysInstanced',
          'drawElementsInstanced',
          'getError',
        ]) {
          const original = proto[name]
          if (typeof original !== 'function') continue
          const wrapped = function (...args) {
            const row = context(this)
            if (name === 'getError') {
              if (row.pending.length) return row.pending.shift()
              const code = original.apply(this, args)
              if (code) save({ kind: 'caller-gl-error', context: row.id, code })
              return code
            }
            let result
            try {
              result = original.apply(this, args)
            } catch (error) {
              save({
                kind: 'native-exception',
                method: name,
                message: String(error),
                context: row.id,
              })
              throw error
            }
            if (name.startsWith('draw')) {
              draws++
              sample(this)
            }
            if (name === 'compileShader') {
              compiles++
              if (!this.getShaderParameter(args[0], this.COMPILE_STATUS))
                save({
                  kind: 'shader-compile',
                  context: row.id,
                  log: this.getShaderInfoLog(args[0])?.slice(0, 12000),
                  shaderType: this.getShaderParameter(
                    args[0],
                    this.SHADER_TYPE
                  ),
                })
            }
            if (name === 'linkProgram') {
              links++
              if (!this.getProgramParameter(args[0], this.LINK_STATUS))
                save({
                  kind: 'program-link',
                  context: row.id,
                  log: this.getProgramInfoLog(args[0])?.slice(0, 12000),
                })
            }
            return result
          }
          proto[name] = wrapped
          restores.push(() => {
            if (proto[name] === wrapped) proto[name] = original
          })
        }
      }
      window.__legacyVariantsNative = {
        sample,
        allowRetirement() {
          allowRetirement = true
        },
        summary() {
          return {
            errors: errors.slice(),
            dropped,
            draws,
            compiles,
            links,
            contexts: contexts.map(({ id, lost, version, webgl2 }) => ({
              id,
              lost,
              version,
              webgl2,
            })),
          }
        },
        restore() {
          restores.reverse().forEach((fn) => fn())
        },
      }
    })
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout })
    await wait(
      () =>
        window.__legacy?.snapshot().observed?.material &&
        window.__legacyVariantCatalog?.length,
      null,
      'actual packed fixture mounted'
    )
    const catalog = await page.evaluate(() => ({
      public: window.__legacyVariantCatalog,
      advertised: Array.from(
        document.querySelector('#variant').options,
        (option) => option.value
      ),
    }))
    const publicKeys = catalog.public
      .map((row) => row.shader + ':' + row.type)
      .sort()
    const expectedKeys = ['defaults', 'positionMix', 'cosmic', 'glass']
      .flatMap((shader) =>
        ['plane', 'sphere', 'waterPlane'].map((type) => shader + ':' + type)
      )
      .sort()
    expect(
      'complete public and advertised shader geometry sets agree',
      JSON.stringify(publicKeys) === JSON.stringify(expectedKeys) &&
        new Set(publicKeys).size === publicKeys.length &&
        JSON.stringify(publicKeys) ===
          JSON.stringify(catalog.advertised.slice().sort()),
      catalog
    )
    expect('bounded public variant catalog', catalog.public.length <= 32)
    report.catalog = catalog
    if (options.requireStrictReplay === true)
      await wait(
        () => {
          const root = window.__legacyStrictReplay?.rootDOM
          return (
            root?.setups >= 2 &&
            root.cleanups >= 1 &&
            root.setups - root.cleanups === 1
          )
        },
        null,
        'actual development DOM Strict setup-cleanup-setup'
      )
    const initial = await read()
    report.cell = initial.cell
    report.strictReplay.live = initial.strictReplay
    expect(
      'actual packed React Three revision matches declared cell',
      initial.cell.kind === 'react' &&
        initial.cell.observedThreeRevision === options.expectedThreeRevision,
      initial.cell
    )
    const native = await page.evaluate(() => {
      const context = window.__legacy.nativeContext
      const gl = context.renderer.getContext()
      return {
        instance: gl instanceof WebGL2RenderingContext,
        sameCanvas: gl.canvas === context.renderer.domElement,
        version: gl.getParameter(gl.VERSION),
        renderer: gl.getParameter(gl.RENDERER),
      }
    })
    report.backend = {
      kind: 'native-webgl2',
      ...native,
      source:
        'Actual renderer.getContext() on the public fixture native host, no getContext fallback or mocked success',
    }
    if (
      !native.instance ||
      !native.sameCanvas ||
      !native.version.includes('WebGL 2')
    ) {
      report.unsupported = true
      throw new Error(
        'Native WebGL2 unavailable; unsupported, never successful fallback'
      )
    }
    await change('set', {
      control: 'props',
      animate: 'off',
      enableTransition: false,
      grain: 'off',
      lightType: '3d',
      uTime: 4.5,
      cDistance: 8,
      cPolarAngle: 90,
      cAzimuthAngle: 0,
      cameraZoom: 1,
      positionX: 0,
      positionY: 0,
      positionZ: 0,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      color1: '#e83355',
      color2: '#2756d8',
      color3: '#e8ba39',
    })
    let previous = await read()
    let previousCatalog = catalog.public.find(
      (row) =>
        row.shader === previous.requested.settings.shader &&
        row.type === previous.requested.settings.type
    )
    expect(
      'initial legacy preset belongs to public variant catalog',
      Boolean(previousCatalog)
    )
    for (const variant of catalog.public) {
      active = variant.shader + ':' + variant.type
      const row = {
        shader: variant.shader,
        type: variant.type,
        materialBoundary: variant.materialBoundary,
      }
      report.variants.push(row)
      try {
        const state = await change('variant', variant)
        row.first = state
        healthy(state)
        const geometry = state.actualGeometry
        const expectedGeometry =
          variant.type === 'sphere'
            ? geometry?.type === 'IcosahedronGeometry' &&
              geometry.parameters.radius === 1 &&
              geometry.parameters.detail === 64
            : geometry?.type === 'PlaneGeometry' &&
              geometry.parameters.width === 10 &&
              geometry.parameters.height === 10 &&
              geometry.parameters.heightSegments === 192 &&
              geometry.parameters.widthSegments ===
                (variant.type === 'waterPlane' || variant.shader === 'glass'
                  ? 192
                  : 1)
        expect(
          'actual native geometry matches legacy topology contract',
          expectedGeometry && geometry.positions > 0,
          geometry
        )
        if (previous) {
          expect(
            'mesh stable across variant changes',
            previous.observed.mesh === state.observed.mesh
          )
          const retired = []
          if (previousCatalog.materialBoundary === variant.materialBoundary)
            stable(previous, state)
          else {
            expect(
              'real shader boundary replaces material',
              previous.observed.material.id !== state.observed.material.id
            )
            retired.push(previous.observed.material.id)
          }
          if (previous.observed.geometry.id !== state.observed.geometry.id)
            retired.push(previous.observed.geometry.id)
          await disposed(retired, 'variant-retired material/geometry')
        }
        const rerendered = await change('rerender')
        healthy(rerendered)
        stable(state, rerendered)
        expect(
          'geometry stable on ordinary rerender',
          state.observed.geometry.id === rerendered.observed.geometry.id
        )
        const colored = await change('set', { color1: '#12dca3' })
        healthy(colored)
        stable(state, colored)
        expect(
          'actual shader color update changes rendered pixels',
          colored.pixel.hash !== rerendered.pixel.hash,
          { before: rerendered.pixel, after: colored.pixel }
        )
        const restored = await change('set', { color1: '#e83355' })
        healthy(restored)
        stable(state, restored)
        expect(
          'paused observed native time remains exact',
          restored.observed.material.uniforms.uTime?.value === 4.5,
          restored.observed.material.uniforms.uTime
        )
        row.stable = {
          rerender: rerendered.observed,
          color: colored.observed,
          colorPixels: colored.pixel,
          restoredPixels: restored.pixel,
        }
        await png(row)
        row.ok = true
        previous = restored
        previousCatalog = variant
      } catch (error) {
        row.ok = false
        row.failure = text(error.message)
        report.failures.push({ variant: active, message: text(error.message) })
        try {
          if (!row.png) await png(row)
        } catch (captureError) {
          row.pngFailure = text(captureError.message)
          report.failures.push({
            variant: active,
            message: 'PNG evidence: ' + text(captureError.message),
          })
        }
        // Keep every advertised pair in the execution matrix. No failure is
        // discarded; a later pair may recover from a shader compile boundary.
        try {
          previous = await read()
          previousCatalog = variant
        } catch {
          previous = null
          previousCatalog = null
        }
      }
    }
    active = 'gradient-removal'
    const last = await read()
    const background = await change('removeGradient')
    expect('actual native gradient removed', !background.observed.mesh)
    await disposed(
      [last.observed.material?.id, last.observed.geometry?.id].filter(Boolean),
      'final variant retirement'
    )
    for (const row of report.variants)
      if (row.first)
        expect(
          row.shader + ':' + row.type + ' output not foreign siblings alone',
          row.first.pixel.hash !== background.pixel.hash,
          { variant: row.first.pixel, background: background.pixel }
        )
    await page.evaluate(() => window.__legacyVariantsNative.allowRetirement())
    await retire('success-path teardown')
    expect(
      'every advertised variant attempted and passed',
      report.variants.length === catalog.public.length &&
        report.variants.every((row) => row.ok),
      report.failures
    )
    expect(
      'no permanent browser failures through cleanup',
      !report.browser.errors.length &&
        !report.browser.console.some((row) => row.type === 'error') &&
        !report.browser.dropped,
      report.browser
    )
    report.ok = true
  } catch (error) {
    failure = error
    report.failures.push({
      variant: active,
      message: text(error.message),
      stack: text(error.stack),
    })
  } finally {
    if (page && !page.isClosed()) {
      try {
        await page.evaluate(() =>
          window.__legacyVariantsNative?.allowRetirement()
        )
        if (!report.cleanup.length) await retire('failure-path teardown')
      } catch (error) {
        report.ok = false
        report.failures.push({
          variant: 'cleanup',
          message: text(error.message),
        })
      }
      try {
        const final = await read()
        report.finalNative = final.native
        report.strictReplay.final = final.strictReplay
        if (final.native.errors.length || final.native.dropped)
          report.ok = false
      } catch (error) {
        report.cleanup.push({ finalObservationFailure: text(error.message) })
        report.ok = false
      }
      try {
        await page.evaluate(() => window.__legacyVariantsNative?.restore())
      } catch (error) {
        report.ok = false
        report.failures.push({
          variant: 'observer-restoration',
          message: text(error.message),
        })
      }
      page.off('pageerror', onError)
      page.off('console', onConsole)
      try {
        await page.close()
        report.cleanup.push({
          ownedPageClosed: true,
          callerPageClosed: callerPage.isClosed(),
          callerContextClosed: false,
        })
      } catch (error) {
        report.ok = false
        report.failures.push({
          variant: 'owned-page-close',
          message: text(error.message),
        })
      }
    }
  }
  if (!report.ok) {
    const error = new Error(
      'Legacy React full variant matrix failed: ' +
        report.failures
          .map((row) => row.variant + ': ' + row.message)
          .join('; ')
    )
    error.evidence = report
    error.cause = failure
    throw error
  }
  return report
}

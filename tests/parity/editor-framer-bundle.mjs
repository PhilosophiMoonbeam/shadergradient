// Kept self-contained so the CLI runner can embed this function with toString().
export async function qualifyFramerBundle(page, options = {}) {
  const timeoutMs = options.timeoutMs ?? 60000
  const report = {
    schemaVersion: 1,
    status: 'failed',
    scope: 'actual-compiled-framer-output-runtime',
    checks: [],
    failures: [],
    originals: [],
    ownership: {
      openOwnedPages: 0,
      pendingAcquisitions: 0,
      pendingOperations: 0,
      pendingLateHandles: 0,
      cleanupStatus: 'pending',
    },
    limitations: [
      'The fixture imports the actual compiled Framer SDK, not a Framer editor host. No document insertion or editor API mutation is claimed.',
      'Fixture snapshots are explicitly test requests, never native measurements. Native evidence comes from intercepted browser WebGL2 context/draw calls, completed GPU work, framebuffer pixels and active program uniforms.',
      'Draw counts are native draw submissions, not renderer frames. Uniform names below are literal active WebGL program names, not inferred SDK semantics.',
    ],
    host: {
      status: 'unavailable',
      reason:
        'No authorized Framer editor session is available; framer.addComponentInstance is not exercised.',
    },
  }
  const pending = new Set()
  const acquisitions = new Set()
  const owned = new Set()
  const lateHandles = new Set()
  const errors = []
  const deadline = Date.now() + timeoutMs
  const key = '__framerBundleNative_' + Math.random().toString(36).slice(2)
  let tab
  let retiring = false
  let hasCause = false
  const text = (cause) => String(cause?.stack ?? cause).slice(0, 6000)
  const fail = (cause) => {
    if (!hasCause) {
      hasCause = true
      // Retain the original abort value even when it is false, zero or null.
      report.cause = cause
    }
    const message = text(cause)
    if (!report.failures.includes(message)) report.failures.push(message)
  }
  function track(operation, collection = pending) {
    collection.add(operation)
    operation.then(
      () => collection.delete(operation),
      () => collection.delete(operation)
    )
    return operation
  }
  async function bounded(label, action, cleanup = false) {
    if (!cleanup && options.signal?.aborted) throw options.signal.reason
    const remaining = cleanup
      ? 5000
      : Math.min(timeoutMs, deadline - Date.now())
    if (remaining <= 0) throw new Error('Deadline exceeded: ' + label)
    const operation = track(
      Promise.resolve().then(() => {
        if (!cleanup && options.signal?.aborted) throw options.signal.reason
        return action()
      })
    )
    let timer
    let abort
    try {
      return await Promise.race([
        operation,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Deadline exceeded: ' + label)),
            remaining
          )
          if (!cleanup && options.signal) {
            abort = () => reject(options.signal.reason)
            options.signal.addEventListener('abort', abort, { once: true })
            if (options.signal.aborted) abort()
          }
        }),
      ])
    } finally {
      clearTimeout(timer)
      if (abort) options.signal.removeEventListener('abort', abort)
    }
  }
  async function check(name, passed, evidence) {
    const outcome = { name, passed: Boolean(passed), evidence }
    report.checks.push(outcome)
    if (options.onOutcome)
      await bounded('outcome callback', () => options.onOutcome(outcome))
    if (!passed) throw new Error(name + ': ' + JSON.stringify(evidence))
  }
  async function closeOwned(created) {
    if (!created.isClosed()) await created.close({ runBeforeUnload: false })
    if (created.isClosed()) owned.delete(created)
  }
  const read = () =>
    bounded('native observation', () =>
      tab.evaluate(async (key) => {
        const fixture = window.framerBundleFixture
        const request = fixture?.snapshot()
        const native = await window[key]?.snapshot()
        return {
          request,
          committedRevision: Number(
            document
              .querySelector('[data-framer-request-revision]')
              ?.getAttribute('data-framer-request-revision') ?? -1
          ),
          native,
        }
      }, key)
    )
  async function settle(after = -1, revision = -1, dimensions) {
    let previousHash
    let stable = 0
    for (;;) {
      const result = await read()
      const native = result.native
      if (
        native?.completedNativeWork > after &&
        result.committedRevision >= revision &&
        (!dimensions ||
          (native.width === dimensions.width &&
            native.height === dimensions.height))
      ) {
        stable = native.pixelSHA256 === previousHash ? stable + 1 : 0
        previousHash = native.pixelSHA256
        if (stable >= 2) return result
      }
      await bounded(
        'native settling interval',
        () => new Promise((resolve) => setTimeout(resolve, 60))
      )
    }
  }
  async function configure(patch) {
    const before = await read()
    const revision = await bounded('configure compiled output', () =>
      tab.evaluate((patch) => {
        window.framerBundleFixture.configure(patch)
        return window.framerBundleFixture.snapshot().revision
      }, patch)
    )
    return settle(
      before.native?.completedNativeWork ?? -1,
      revision,
      patch.width !== undefined && patch.height !== undefined
        ? patch
        : undefined
    )
  }
  async function capture(label, observation) {
    const path = options.captureDirectory
      ? options.captureDirectory.replace(/\/$/, '') +
        '/framer-bundle-' +
        key.slice(21) +
        '-' +
        label +
        '.png'
      : undefined
    const bytes = await bounded('original PNG capture ' + label, () =>
      tab
        .getByTestId('framer-bundle-preview')
        .locator('canvas')
        .screenshot({
          type: 'png',
          timeout: Math.max(1, deadline - Date.now()),
          ...(path ? { path } : {}),
        })
    )
    if (bytes.length > 4 * 1024 * 1024)
      throw new Error('PNG exceeds 4 MiB evidence budget')
    const pngSHA256 = await bounded('original PNG digest', () =>
      tab.evaluate(async (bytes) => {
        const digest = new Uint8Array(
          await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
        )
        return Array.from(digest, (value) =>
          value.toString(16).padStart(2, '0')
        ).join('')
      }, Array.from(bytes))
    )
    report.originals.push({
      case: label,
      mime: 'image/png',
      bytes: bytes.length,
      pngSHA256,
      ...(path ? { path } : { base64: bytes.toString('base64') }),
      observation,
    })
  }
  const times = (observation) =>
    observation.native.uniforms.flatMap((program) =>
      program.values
        .filter((slot) => slot.name === 'uTime')
        .map((slot) => slot.value)
    )
  const pose = (observation) =>
    observation.native.uniforms.flatMap((program) =>
      program.values.filter((slot) =>
        /^(modelViewMatrix|projectionMatrix|modelMatrix|viewMatrix)$/.test(
          slot.name
        )
      )
    )
  try {
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000)
      throw new Error('timeoutMs must be between 1 and 120000')
    if (options.signal?.aborted) throw options.signal.reason
    const baseURL =
      options.baseURL ?? new URL('/?editor=framer-bundle', page.url()).href
    const destination = new URL(baseURL)
    destination.searchParams.set('editor', 'framer-bundle')
    const acquiring = track(
      Promise.resolve()
        .then(() => {
          if (options.signal?.aborted) throw options.signal.reason
          return page.context().newPage()
        })
        .then(async (created) => {
          owned.add(created)
          if (retiring) {
            const closing = track(closeOwned(created), lateHandles)
            await closing
            return null
          }
          return created
        }),
      acquisitions
    )
    tab = await bounded('owned page acquisition', () => acquiring)
    tab.setDefaultTimeout(Math.min(timeoutMs, 10000))
    tab.on('pageerror', (error) => {
      if (errors.length < 32) errors.push(String(error.message).slice(0, 2000))
    })
    await bounded('install pre-initialization native observer', () =>
      tab.addInitScript(
        ({ key }) => {
          const records = new Map()
          const restorers = []
          let stopped = false
          const originalGetContext = HTMLCanvasElement.prototype.getContext
          function observedGetContext() {
            const context = originalGetContext.apply(this, arguments)
            if (
              context &&
              arguments[0] === 'webgl2' &&
              context instanceof WebGL2RenderingContext &&
              !records.has(context)
            ) {
              records.set(context, {
                context,
                canvas: this,
                submitted: 0,
                currentProgram: null,
                programs: new Set(),
                methods: Object.create(null),
              })
            }
            return context
          }
          HTMLCanvasElement.prototype.getContext = observedGetContext
          restorers.push(() => {
            if (HTMLCanvasElement.prototype.getContext === observedGetContext)
              HTMLCanvasElement.prototype.getContext = originalGetContext
          })
          const prototype = WebGL2RenderingContext.prototype
          function wrap(name, draw) {
            const original = prototype[name]
            const descriptor = Object.getOwnPropertyDescriptor(prototype, name)
            if (typeof original !== 'function') return
            function observed() {
              const result = original.apply(this, arguments)
              const record = records.get(this)
              if (record && !stopped) {
                if (draw) {
                  record.submitted++
                  record.methods[name] = (record.methods[name] ?? 0) + 1
                  if (record.currentProgram && record.programs.size < 64)
                    record.programs.add(record.currentProgram)
                } else record.currentProgram = arguments[0]
              }
              return result
            }
            prototype[name] = observed
            restorers.push(() => {
              if (prototype[name] !== observed) return
              if (descriptor) Object.defineProperty(prototype, name, descriptor)
              else delete prototype[name]
            })
          }
          wrap('useProgram', false)
          for (const name of [
            'drawArrays',
            'drawElements',
            'drawArraysInstanced',
            'drawElementsInstanced',
            'drawRangeElements',
          ])
            wrap(name, true)
          const probe = {
            async snapshot() {
              const canvas = document.querySelector(
                '[data-testid="framer-bundle-preview"] canvas'
              )
              const record = Array.from(records.values()).find(
                (entry) => entry.canvas === canvas
              )
              if (!record || !canvas.width || !canvas.height) return null
              const gl = record.context
              gl.finish()
              const completedNativeWork = record.submitted
              const width = gl.drawingBufferWidth
              const height = gl.drawingBufferHeight
              if (width * height > 1024 * 1024)
                throw new Error('Native readback exceeds evidence budget')
              const pixels = new Uint8Array(width * height * 4)
              const previousFramebuffer = gl.getParameter(
                gl.READ_FRAMEBUFFER_BINDING
              )
              const previousReadBuffer = gl.getParameter(gl.READ_BUFFER)
              try {
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
                gl.readBuffer(gl.BACK)
                gl.readPixels(
                  0,
                  0,
                  width,
                  height,
                  gl.RGBA,
                  gl.UNSIGNED_BYTE,
                  pixels
                )
              } finally {
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previousFramebuffer)
                gl.readBuffer(previousReadBuffer)
              }
              const uniforms = []
              for (const program of record.programs) {
                if (!gl.isProgram(program)) continue
                const values = []
                const count = Math.min(
                  256,
                  gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)
                )
                for (let index = 0; index < count; index++) {
                  const info = gl.getActiveUniform(program, index)
                  const location =
                    info && gl.getUniformLocation(program, info.name)
                  if (!location) continue
                  const value = gl.getUniform(program, location)
                  if (typeof value === 'number' || typeof value === 'boolean')
                    values.push({ name: info.name, value })
                  else if (ArrayBuffer.isView(value) && value.length <= 64)
                    values.push({ name: info.name, value: Array.from(value) })
                }
                uniforms.push({ values })
              }
              record.programs.clear()
              let visiblePixels = 0
              let differingRGBPixels = 0
              for (let index = 0; index < pixels.length; index += 4) {
                if (
                  pixels[index + 3] &&
                  (pixels[index] || pixels[index + 1] || pixels[index + 2])
                )
                  visiblePixels++
                if (
                  pixels[index] !== pixels[0] ||
                  pixels[index + 1] !== pixels[1] ||
                  pixels[index + 2] !== pixels[2]
                )
                  differingRGBPixels++
              }
              const digest = new Uint8Array(
                await crypto.subtle.digest('SHA-256', pixels)
              )
              const debug = gl.getExtension('WEBGL_debug_renderer_info')
              return {
                source: 'actual-browser-webgl2-context-draw-finish-readPixels',
                backend:
                  gl instanceof WebGL2RenderingContext &&
                  /^WebGL 2\.0/.test(gl.getParameter(gl.VERSION))
                    ? 'webgl2'
                    : null,
                version: gl.getParameter(gl.VERSION),
                renderer: debug
                  ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
                  : gl.getParameter(gl.RENDERER),
                completedNativeWork,
                drawMethods: { ...record.methods },
                width,
                height,
                canvasWidth: canvas.width,
                canvasHeight: canvas.height,
                cssWidth: canvas.getBoundingClientRect().width,
                cssHeight: canvas.getBoundingClientRect().height,
                contextLost: gl.isContextLost(),
                glError: gl.getError(),
                visiblePixels,
                differingRGBPixels,
                pixelSHA256: Array.from(digest, (value) =>
                  value.toString(16).padStart(2, '0')
                ).join(''),
                uniforms,
              }
            },
            stop() {
              stopped = true
              for (const restore of restorers.reverse()) restore()
              records.clear()
              if (window[key] === probe) delete window[key]
            },
          }
          window[key] = probe
        },
        { key }
      )
    )
    await bounded('load actual compiled output', () =>
      tab.goto(destination.href, {
        waitUntil: 'domcontentloaded',
        timeout: Math.max(1, deadline - Date.now()),
      })
    )
    const initial = await settle()
    const native = initial.native
    await check(
      'Actual compiled Framer output performs completed native WebGL2 work',
      native.backend === 'webgl2' &&
        native.completedNativeWork > 0 &&
        !native.contextLost &&
        native.glError === 0 &&
        native.width === 320 &&
        native.height === 240 &&
        native.canvasWidth === 320 &&
        native.canvasHeight === 240 &&
        native.visiblePixels > 0 &&
        native.differingRGBPixels > 0,
      initial
    )
    const presets = initial.request.presets
    await check(
      'Ten presets exported by the compiled artifact are available',
      presets.length === 10,
      { presets }
    )
    for (const preset of presets) {
      const result = await configure({ preset: preset.key })
      await check(
        'Compiled-output preset ' + preset.key + ' renders native pixels',
        result.native.backend === 'webgl2' &&
          result.native.visiblePixels > 0 &&
          result.native.differingRGBPixels > 0 &&
          result.native.glError === 0,
        result
      )
      await capture('preset-' + preset.key, result)
    }
    const phase = 0.4
    const red = await configure({
      preset: presets[0].key,
      animate: 'off',
      uTime: phase,
      color1: '#ff0000',
      color2: '#ff0000',
      color3: '#ff0000',
    })
    await capture('palette-red', red)
    const blue = await configure({
      color1: '#0000ff',
      color2: '#0000ff',
      color3: '#0000ff',
    })
    await capture('palette-blue', blue)
    const redTimes = times(red)
    const blueTimes = times(blue)
    const literalTimeExposed = redTimes.length > 0 && blueTimes.length > 0
    if (!literalTimeExposed)
      report.limitations.push(
        'The active native program did not expose a literal uTime uniform. Equal private SDK time is not claimed; palette evidence is limited to stable paused native pixels under unchanged time requests.'
      )
    await check(
      'Palette configuration causally changes native pixels at a frozen phase',
      red.native.pixelSHA256 !== blue.native.pixelSHA256 &&
        red.native.visiblePixels > 0 &&
        blue.native.visiblePixels > 0 &&
        (!literalTimeExposed ||
          (redTimes.every((value) => value === Math.fround(phase)) &&
            blueTimes.every((value) => value === Math.fround(phase)))),
      {
        red,
        blue,
        literalNativeUTime: { red: redTimes, blue: blueTimes },
        privateTimeEqualityMeasured: literalTimeExposed,
      }
    )
    const timeStart = await configure({
      color1: '#ff5005',
      color2: '#dbba95',
      color3: '#d0bce1',
      uTime: phase,
    })
    await capture('time-start', timeStart)
    const timeChanged = await configure({ uTime: 2.4 })
    await capture('time-changed', timeChanged)
    const changedTimes = times(timeChanged)
    await check(
      'Explicit paused time configuration changes actual native pixels',
      timeStart.native.pixelSHA256 !== timeChanged.native.pixelSHA256 &&
        (!literalTimeExposed ||
          (changedTimes.length > 0 &&
            changedTimes.every((value) => value === Math.fround(2.4)))),
      {
        before: timeStart,
        after: timeChanged,
        literalNativeUTime: changedTimes,
      }
    )
    const beforePause = await settle(timeChanged.native.completedNativeWork)
    await bounded(
      'paused observation interval',
      () => new Promise((resolve) => setTimeout(resolve, 240))
    )
    const afterPause = await settle(beforePause.native.completedNativeWork)
    const beforePose = pose(beforePause)
    const afterPose = pose(afterPause)
    await check(
      'Paused native pixels and actual uploaded camera/model pose stay stable',
      beforePause.native.pixelSHA256 === afterPause.native.pixelSHA256 &&
        beforePose.length > 0 &&
        JSON.stringify(beforePose) === JSON.stringify(afterPose),
      { before: beforePause, after: afterPause, beforePose, afterPose }
    )
    const resized = await configure({ width: 400, height: 180 })
    await check(
      'Resize changes the actual native drawing buffer at DPR one',
      resized.native.width === 400 &&
        resized.native.height === 180 &&
        resized.native.canvasWidth === 400 &&
        resized.native.canvasHeight === 180 &&
        resized.native.cssWidth === 400 &&
        resized.native.cssHeight === 180 &&
        resized.native.visiblePixels > 0,
      resized
    )
    await capture('resized', resized)
    await bounded('unmount owned actual-output root', () =>
      tab.evaluate(() => window.framerBundleFixture.unmount())
    )
    await bounded(
      'unmount cleanup interval',
      () => new Promise((resolve) => setTimeout(resolve, 100))
    )
    const unmounted = await bounded('observe root removal', () =>
      tab.evaluate(() => ({
        canvasCount: document.querySelectorAll(
          '[data-testid="framer-bundle-preview"] canvas'
        ).length,
        request: window.framerBundleFixture?.snapshot(),
      }))
    )
    await check(
      'Owned actual-output root unmount removes its canvas without page errors',
      unmounted.canvasCount === 0 && errors.length === 0,
      { ...unmounted, errors }
    )
    report.status = 'passed'
  } catch (cause) {
    fail(cause)
  } finally {
    retiring = true
    if (tab && !tab.isClosed()) {
      try {
        await bounded(
          'restore native observer',
          () =>
            tab.evaluate((key) => {
              window.framerBundleFixture?.unmount()
              window[key]?.stop()
            }, key),
          true
        )
      } catch (cause) {
        fail(cause)
      }
    }
    for (const created of owned) {
      try {
        await bounded('close owned page', () => closeOwned(created), true)
      } catch (cause) {
        fail(cause)
      }
    }
    let timer
    try {
      await Promise.race([
        (async () => {
          // Acquisition continuations can create late close operations. Drain
          // repeatedly, rather than treating one snapshot of the sets as final.
          while (pending.size || acquisitions.size || lateHandles.size)
            await Promise.allSettled([
              ...pending,
              ...acquisitions,
              ...lateHandles,
            ])
        })(),
        new Promise((resolve) => {
          timer = setTimeout(resolve, 5000)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
    for (const created of owned) if (created.isClosed()) owned.delete(created)
    report.ownership.openOwnedPages = owned.size
    report.ownership.pendingAcquisitions = acquisitions.size
    report.ownership.pendingOperations = pending.size
    report.ownership.pendingLateHandles = lateHandles.size
    report.ownership.cleanupStatus =
      owned.size === 0 &&
      acquisitions.size === 0 &&
      pending.size === 0 &&
      lateHandles.size === 0
        ? 'complete'
        : 'incomplete'
    if (
      errors.length &&
      !report.failures.some((failure) => failure.includes('page errors'))
    )
      fail(new Error('Page errors: ' + errors.join('; ')))
    if (hasCause || report.ownership.cleanupStatus !== 'complete')
      report.status = 'failed'
  }
  return report
}

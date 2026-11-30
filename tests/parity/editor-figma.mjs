// Parent-run only. Self-contained so the caller can serialize this function.
export async function qualifyFigmaEditorContracts(page, options = {}) {
  const timeoutMs = options.timeoutMs ?? 30000
  if (!options.baseURL)
    throw new Error('baseURL must identify the Figma fixture page')
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000)
    throw new Error('timeoutMs must be between 1 and 120000')
  const report = {
    schemaVersion: 1,
    status: 'partial',
    scope: 'local-product-export-boundary',
    checks: [],
    failures: [],
    originals: [],
    ownership: {
      openOwnedPages: 0,
      pendingAcquisitions: 0,
      cleanupStatus: 'pending',
    },
    limitations: [
      'Local qualification invokes the actual UI snapshot producer, not Figma document APIs.',
      'Missing-canvas failure is exercised before resize; restoration after a post-resize encoding failure is not claimed.',
      'Image evidence retains actual produced PNG bytes as base64 in originals, bounded to six PNG messages of at most 1 MiB each (6 MiB total before base64 encoding).',
    ],
    host: {
      status: 'unavailable',
      reason:
        'No authorized running Figma editor/plugin session with an editable document is available. Local browser exports cannot exercise figma.createImage or document image-fill mutation; no Figma document mutation is claimed.',
    },
  }
  const deadline = Date.now() + timeoutMs
  const key =
    '__figmaExportQualification_' + Math.random().toString(36).slice(2)
  const pending = new Set()
  const acquisitions = new Set()
  const owned = new Set()
  const retirements = new Map()
  const pageErrors = []
  const consoleErrors = []
  let local
  let retiring = false
  let firstCause
  // Requested targets remain distinct from post-render material observations.
  let requestedColor1 = null
  const message = (cause) => String(cause?.message ?? cause).slice(0, 1600)
  const fail = (cause) => {
    if (!firstCause) firstCause = message(cause)
    const text = message(cause)
    if (report.failures.length < 12 && !report.failures.includes(text))
      report.failures.push(text)
  }
  const check = (name, passed, evidence) => {
    report.checks.push({ name, passed: Boolean(passed), evidence })
    if (!passed) throw new Error(name)
  }
  async function bounded(label, operation, cleanup = false) {
    if (!cleanup && options.signal?.aborted)
      throw options.signal.reason ?? new Error('Aborted: ' + label)
    const milliseconds = cleanup
      ? 5000
      : Math.min(timeoutMs, deadline - Date.now())
    if (milliseconds < 1) throw new Error('Deadline exceeded: ' + label)
    const task = Promise.resolve().then(operation)
    pending.add(task)
    task.then(
      () => pending.delete(task),
      () => pending.delete(task)
    )
    let timer
    let abort
    try {
      const cutoff = new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Deadline exceeded: ' + label)),
          milliseconds
        )
        if (!cleanup && options.signal) {
          abort = () =>
            reject(options.signal.reason ?? new Error('Aborted: ' + label))
          options.signal.addEventListener('abort', abort, { once: true })
          if (options.signal.aborted) abort()
        }
      })
      return await Promise.race([task, cutoff])
    } finally {
      clearTimeout(timer)
      if (abort) options.signal.removeEventListener('abort', abort)
    }
  }
  function retireOwnedPage(created) {
    if (retirements.has(created)) return retirements.get(created)
    const retirement = Promise.resolve().then(async () => {
      if (created === local && !created.isClosed()) {
        try {
          await created.evaluate((key) => window[key]?.dispose(), key)
        } catch (cause) {
          fail(cause)
        }
      }
      await created.close({ runBeforeUnload: false })
      owned.delete(created)
    })
    retirements.set(created, retirement)
    pending.add(retirement)
    retirement.then(
      () => pending.delete(retirement),
      (cause) => {
        pending.delete(retirement)
        fail(cause)
      }
    )
    return retirement
  }
  function recordOwnership() {
    for (const created of [...owned])
      if (created.isClosed()) owned.delete(created)
    report.ownership = {
      openOwnedPages: [...owned].filter((created) => !created.isClosed())
        .length,
      pendingAcquisitions: acquisitions.size,
      pendingOperations: pending.size,
      cleanupStatus:
        owned.size === 0 && acquisitions.size === 0 && pending.size === 0
          ? 'complete'
          : 'incomplete',
    }
    if (report.ownership.cleanupStatus !== 'complete') {
      fail(
        new Error(
          'Owned-resource cleanup incomplete; late acquisitions retain immediate-close retirement handler'
        )
      )
      report.status = 'failed'
    }
  }
  const call = (operation, argument) =>
    bounded(operation, () =>
      local.evaluate(
        ({ key, operation, argument }) => window[key][operation](argument),
        { key, operation, argument }
      )
    )
  async function ready(expectedTime, floor = -1) {
    await bounded('Invalidate actual native renderer', () =>
      local.evaluate(() => window.editorRendererFixture.invalidate())
    )
    const handle = await bounded('Wait for completed native frame', () =>
      local.waitForFunction(
        ({ expectedTime, floor, requestedColor1 }) => {
          const fixture = window.editorRendererFixture
          const value = fixture?.snapshot()
          const paletteApplied =
            requestedColor1 === null ||
            (value?.colorUniformLayout === 'encoded-scalar-rgb' &&
              requestedColor1.every(
                (channel, index) =>
                  Number.isFinite(value.actualColorChannels?.[index]) &&
                  Math.abs(value.actualColorChannels[index] - channel) < 0.00001
              ))
          // Demand-render again while React's material commit is still pending;
          // an unrelated completed frame at the old phase/palette is not proof.
          if (
            !paletteApplied ||
            !value ||
            value.completedFrames <= floor ||
            value.actualTime === null ||
            Math.abs(value.actualTime - expectedTime) >= 0.00001
          )
            fixture?.invalidate()
          return (
            value &&
            value.backend === 'webgl2' &&
            value.completedFrames > floor &&
            paletteApplied &&
            value.actualTime !== null &&
            Math.abs(value.actualTime - expectedTime) < 0.00001 &&
            value.width === 320 &&
            value.height === 240 &&
            !value.errors.length
          )
        },
        { expectedTime, floor, requestedColor1 },
        { timeout: Math.max(1, deadline - Date.now()), polling: 25 }
      )
    )
    await bounded('Dispose native-frame wait handle', () => handle.dispose())
    return bounded('Read actual native renderer metadata', () =>
      local.evaluate(() => window.editorRendererFixture.snapshot())
    )
  }
  async function click(name) {
    await bounded(name, () =>
      local
        .getByRole('button', { name, exact: true })
        .click({ timeout: Math.max(1, deadline - Date.now()) })
    )
  }
  async function snapshot(label, time, expectedCode, resized = false) {
    const before = await call('counts')
    const floor = await bounded('Read native reference frame floor', () =>
      local.evaluate(
        () => window.editorRendererFixture.snapshot().completedFrames
      )
    )
    const native = await ready(time, floor)
    if (!resized) await call('preview', label)
    await click(resized ? 'Export resized PNG' : 'Export PNG')
    const handle = await bounded(
      'Wait for real SNAPSHOT message and producer finally',
      () =>
        local.waitForFunction(
          ({ key, count, sequence }) => {
            const state = window[key]
            const fixture = window.figmaEditorFixture?.snapshot()
            return (
              state &&
              fixture &&
              !fixture.busy &&
              fixture.operations.at(-1)?.sequence > sequence &&
              (state.messages.length > count ||
                fixture.operations.at(-1)?.status === 'rejected' ||
                state.errors.length)
            )
          },
          { key, count: before.messages, sequence: before.sequence },
          { timeout: Math.max(1, deadline - Date.now()), polling: 25 }
        )
    )
    await bounded('Dispose producer wait handle', () => handle.dispose())
    const evidence = await call('decode', { label, resized, expectedCode })
    if (report.originals.length >= 6)
      throw new Error('Original PNG count budget exceeded')
    report.originals.push({
      label: evidence.label,
      base64: await call('original'),
      byteLength: evidence.byteLength,
      pngSHA256: evidence.pngSHA256,
      width: evidence.width,
      height: evidence.height,
      pixelSHA256: evidence.pixelSHA256,
      visiblePixels: evidence.visiblePixels,
      sampledColors: evidence.sampledColors,
      nonuniform: evidence.nonuniform,
      nativeComparison: evidence.nativeComparison,
    })
    check(
      label + ': genuine PNG decoded from product SNAPSHOT',
      evidence.png &&
        evidence.codeMatches &&
        evidence.nonuniform &&
        evidence.dimensionsMatch &&
        evidence.messages === before.messages + 1 &&
        !evidence.captureErrors.length,
      evidence
    )
    check(
      label + ': actual exporting state and canvas style restored',
      evidence.operation.status === 'completed' &&
        !evidence.operation.exportingBefore &&
        !evidence.operation.exportingAfter &&
        evidence.operation.transitions.join(',') === 'true,false' &&
        evidence.operation.canvasRestored &&
        evidence.operation.styleBefore === evidence.operation.styleAfter,
      evidence.operation
    )
    if (!resized)
      check(
        label + ': exported pixels match paused native canvas',
        evidence.nativeComparison?.meanAbsoluteError <= 0.5 &&
          evidence.nativeComparison?.maximumChannelError <= 4,
        {
          requestedTargets: { time, color1EncodedRGB: requestedColor1 },
          native,
          ...evidence.nativeComparison,
        }
      )
    return evidence
  }
  try {
    if (options.signal?.aborted)
      throw (
        options.signal.reason ?? new Error('Aborted before fixture acquisition')
      )
    // Register the entire acquisition/late-close acknowledgement before newPage.
    const acquisition = Promise.resolve()
      .then(() => page.context().newPage())
      .then(async (created) => {
        owned.add(created)
        if (retiring) await retireOwnedPage(created)
        return created
      })
    acquisitions.add(acquisition)
    acquisition.then(
      () => acquisitions.delete(acquisition),
      () => acquisitions.delete(acquisition)
    )
    local = await bounded('Acquire owned fixture page', () => acquisition)
    local.on('pageerror', (error) => {
      if (pageErrors.length < 16) pageErrors.push(message(error))
    })
    local.on('console', (entry) => {
      if (
        entry.type() === 'error' &&
        entry.text() !== 'Canvas not found' &&
        consoleErrors.length < 16
      )
        consoleErrors.push(entry.text().slice(0, 800))
    })
    await bounded('Bound fixture viewport', () =>
      local.setViewportSize({ width: 900, height: 700 })
    )
    await bounded('Install real message observation', () =>
      local.addInitScript(
        ({ key }) => {
          const state = {
            messages: [],
            errors: [],
            previews: new Map(),
            images: new Map(),
            totalBytes: 0,
          }
          const listener = (event) => {
            if (event.source !== window || event.origin !== location.origin)
              return
            const value = event.data?.pluginMessage
            if (value?.type !== 'SNAPSHOT') return
            if (
              !(value.bytes instanceof Uint8Array) ||
              value.bytes.length > 1048576 ||
              state.messages.length >= 6 ||
              state.totalBytes + value.bytes.length > 6291456 ||
              typeof value.code !== 'string' ||
              value.code.length > 4096
            ) {
              if (state.errors.length < 8)
                state.errors.push(
                  'SNAPSHOT shape or bounded-byte budget exceeded'
                )
              return
            }
            state.totalBytes += value.bytes.length
            state.messages.push({ bytes: value.bytes, code: value.code })
          }
          window.addEventListener('message', listener)
          const pixels = (source, width, height) => {
            if (!width || !height || width * height > 1048576)
              throw new Error(
                'Native image dimensions exceed bounded pixel budget'
              )
            const copy = document.createElement('canvas')
            copy.width = width
            copy.height = height
            const context = copy.getContext('2d', { willReadFrequently: true })
            if (!context) throw new Error('2D image decode context unavailable')
            context.drawImage(source, 0, 0)
            return {
              width,
              height,
              data: context.getImageData(0, 0, width, height).data,
            }
          }
          const digest = async (data) =>
            Array.from(
              new Uint8Array(await crypto.subtle.digest('SHA-256', data))
            )
              .map((n) => n.toString(16).padStart(2, '0'))
              .join('')
          const compare = (a, b) => {
            if (!a || !b || a.width !== b.width || a.height !== b.height)
              throw new Error('Native/export image dimensions differ')
            let total = 0,
              maximum = 0,
              changed = 0
            for (let i = 0; i < a.data.length; i += 4) {
              let different = false
              for (let c = 0; c < 4; c++) {
                const delta = Math.abs(a.data[i + c] - b.data[i + c])
                total += delta
                maximum = Math.max(maximum, delta)
                if (delta > 4) different = true
              }
              if (different) changed++
            }
            return {
              meanAbsoluteError: total / a.data.length,
              maximumChannelError: maximum,
              changedPixelFraction: changed / (a.width * a.height),
            }
          }
          const api = {
            counts: () => ({
              messages: state.messages.length,
              sequence:
                window.figmaEditorFixture?.snapshot().operations.at(-1)
                  ?.sequence ?? 0,
            }),
            preview: (label) => {
              const canvas =
                document.getElementById('gradientCanvas')?.children[0]
                  ?.children[0]
              if (!(canvas instanceof HTMLCanvasElement))
                throw new Error(
                  'Product canvas selector does not select actual native canvas'
                )
              if (state.previews.size >= 6)
                throw new Error('Preview count budget exceeded')
              state.previews.set(
                label,
                pixels(canvas, canvas.width, canvas.height)
              )
            },
            decode: async ({ label, resized, expectedCode }) => {
              const received = state.messages.at(-1)
              if (!received)
                throw new Error('Actual producer emitted no SNAPSHOT')
              const signature = [137, 80, 78, 71, 13, 10, 26, 10]
              const png = signature.every(
                (value, index) => received.bytes[index] === value
              )
              let bitmap
              try {
                bitmap = await createImageBitmap(
                  new Blob([received.bytes], { type: 'image/png' })
                )
                const image = pixels(bitmap, bitmap.width, bitmap.height)
                const native = state.previews.get(label)
                let minimum = 255,
                  maximum = 0,
                  visible = 0
                const colors = new Set()
                for (let i = 0; i < image.data.length; i += 4) {
                  if (!image.data[i + 3]) continue
                  visible++
                  for (let c = 0; c < 3; c++) {
                    minimum = Math.min(minimum, image.data[i + c])
                    maximum = Math.max(maximum, image.data[i + c])
                  }
                  if (i % 64 === 0 && colors.size < 256)
                    colors.add(
                      image.data[i] +
                        ',' +
                        image.data[i + 1] +
                        ',' +
                        image.data[i + 2]
                    )
                }
                state.images.set(label, image)
                return {
                  label,
                  png,
                  width: image.width,
                  height: image.height,
                  byteLength: received.bytes.length,
                  pngSHA256: await digest(received.bytes),
                  pixelSHA256: await digest(image.data),
                  dimensionsMatch:
                    image.width === (resized ? 256 : 320) &&
                    image.height === (resized ? 192 : 240),
                  nonuniform:
                    visible > image.width * image.height * 0.25 &&
                    maximum - minimum > 16 &&
                    colors.size > 8,
                  visiblePixels: visible,
                  sampledColors: colors.size,
                  codeMatches: received.code.trim() === expectedCode.trim(),
                  code: received.code.slice(0, 512),
                  messages: state.messages.length,
                  captureErrors: [...state.errors],
                  operation: window.figmaEditorFixture
                    .snapshot()
                    .operations.at(-1),
                  nativeComparison: native
                    ? {
                        ...compare(native, image),
                        nativePixelSHA256: await digest(native.data),
                      }
                    : null,
                }
              } finally {
                bitmap?.close()
              }
            },
            compare: ({ first, second }) =>
              compare(
                state.images.get(first) ?? state.previews.get(first),
                state.images.get(second) ?? state.previews.get(second)
              ),
            comparePreviews: ({ first, second }) =>
              compare(state.previews.get(first), state.previews.get(second)),
            failure: () => ({
              ...api.counts(),
              fixture: window.figmaEditorFixture.snapshot(),
              captureErrors: [...state.errors],
            }),
            original: () => {
              const received = state.messages.at(-1)
              if (!received || received.bytes.length > 1048576)
                throw new Error(
                  'Original PNG unavailable or byte budget exceeded'
                )
              const chunks = []
              for (
                let offset = 0;
                offset < received.bytes.length;
                offset += 32768
              )
                chunks.push(
                  String.fromCharCode(
                    ...received.bytes.subarray(offset, offset + 32768)
                  )
                )
              return btoa(chunks.join(''))
            },
            dispose: () => {
              window.removeEventListener('message', listener)
              state.messages.length = 0
              state.previews.clear()
              state.images.clear()
              delete window[key]
            },
          }
          window[key] = api
          // Expose message count only inside this per-run observation storage.
          Object.defineProperty(api, 'messages', { get: () => state.messages })
          Object.defineProperty(api, 'errors', { get: () => state.errors })
        },
        { key }
      )
    )
    await bounded('Open actual product export fixture', () =>
      local.goto(options.baseURL, {
        waitUntil: 'domcontentloaded',
        timeout: Math.max(1, deadline - Date.now()),
      })
    )
    await bounded('Wait for accessible Figma fixture', () =>
      local
        .getByRole('heading', { name: 'Figma PNG producer boundary' })
        .waitFor({ timeout: Math.max(1, deadline - Date.now()) })
    )
    const firstFrame = await ready(0.4)
    await ready(0.4, firstFrame.completedFrames)
    const code = 'const shaderSnapshot = { label: "qualified-native-png" };'
    await bounded('Edit real code export control', () =>
      local.getByLabel('Figma export code', { exact: true }).fill(code)
    )
    await snapshot('baseline', 0.4, code)
    await snapshot('same-pose-repeat', 0.4, code)
    const repeat = await call('compare', {
      first: 'baseline',
      second: 'same-pose-repeat',
    })
    check(
      'Unchanged paused exports preserve image content',
      repeat.meanAbsoluteError <= 0.5 && repeat.maximumChannelError <= 4,
      repeat
    )
    const paletteFloor = await ready(0.4)
    await bounded('Edit real palette control', () =>
      local.getByLabel('Figma color 1', { exact: true }).fill('#00ff66')
    )
    requestedColor1 = [0, 1, 102 / 255]
    const appliedPalette = await ready(0.4, paletteFloor.completedFrames)
    const confirmedPalette = await ready(0.4, appliedPalette.completedFrames)
    check(
      'Requested palette is present in actual completed native material uniforms',
      confirmedPalette.completedFrames > appliedPalette.completedFrames &&
        confirmedPalette.actualTime === appliedPalette.actualTime,
      {
        requestedTargets: { time: 0.4, color1EncodedRGB: requestedColor1 },
        firstCompleted: appliedPalette,
        secondCompleted: confirmedPalette,
      }
    )
    await snapshot('palette-edit', 0.4, code)
    const paletteDifference = await call('compare', {
      first: 'baseline',
      second: 'palette-edit',
    })
    const nativePaletteDifference = await call('comparePreviews', {
      first: 'baseline',
      second: 'palette-edit',
    })
    check(
      'Palette control causally changes native preview and exported PNG',
      paletteDifference.meanAbsoluteError > 0.5 &&
        paletteDifference.changedPixelFraction > 0.01 &&
        nativePaletteDifference.meanAbsoluteError > 0.5 &&
        nativePaletteDifference.changedPixelFraction > 0.01,
      { exported: paletteDifference, native: nativePaletteDifference }
    )
    const phaseFloor = await ready(0.4)
    await bounded('Edit real phase control', () =>
      local.getByLabel('Figma phase', { exact: true }).fill('2.75')
    )
    await ready(2.75, phaseFloor.completedFrames)
    await snapshot('phase-edit', 2.75, code)
    const phaseDifference = await call('compare', {
      first: 'palette-edit',
      second: 'phase-edit',
    })
    check(
      'Phase control changes actual material time and exported image',
      phaseDifference.meanAbsoluteError > 0.5 &&
        phaseDifference.changedPixelFraction > 0.01,
      phaseDifference
    )
    await snapshot('resized-export', 2.75, code, true)
    await ready(2.75)
    await call('preview', 'after-resize-restoration')
    const resizeRestoration = await call('compare', {
      first: 'phase-edit',
      second: 'after-resize-restoration',
    })
    check(
      'Resized export restores original paused native image',
      resizeRestoration.meanAbsoluteError <= 0.5 &&
        resizeRestoration.maximumChannelError <= 4,
      resizeRestoration
    )
    const beforeFailure = await call('counts')
    await click('Exercise missing canvas')
    const failureHandle = await bounded(
      'Wait for reachable missing-canvas failure',
      () =>
        local.waitForFunction(
          (sequence) => {
            const state = window.figmaEditorFixture?.snapshot()
            return (
              state &&
              !state.busy &&
              state.operations.at(-1)?.sequence > sequence
            )
          },
          beforeFailure.sequence,
          { timeout: Math.max(1, deadline - Date.now()), polling: 25 }
        )
    )
    await bounded('Dispose failure wait handle', () => failureHandle.dispose())
    const failureEvidence = await call('failure')
    const rejected = failureEvidence.fixture.operations.at(-1)
    check(
      'Actual missing-canvas rejection preserves first error and restores exporting state',
      rejected.status === 'rejected' &&
        rejected.error === 'Canvas not found' &&
        rejected.transitions.join(',') === 'true,false' &&
        !rejected.exportingAfter &&
        rejected.canvasRestored &&
        failureEvidence.messages === beforeFailure.messages &&
        !failureEvidence.captureErrors.length,
      {
        operation: rejected,
        messagesBefore: beforeFailure.messages,
        messagesAfter: failureEvidence.messages,
      }
    )
    await ready(2.75)
    await call('preview', 'after-failure-restoration')
    const failureRestoration = await call('compare', {
      first: 'phase-edit',
      second: 'after-failure-restoration',
    })
    check(
      'Reachable failure preserves original paused native image',
      failureRestoration.meanAbsoluteError <= 0.5 &&
        failureRestoration.maximumChannelError <= 4,
      failureRestoration
    )
    check(
      'No unexpected browser or renderer errors',
      !pageErrors.length && !consoleErrors.length,
      { pageErrors, consoleErrors }
    )
    report.status = 'passed'
  } catch (cause) {
    fail(cause)
    report.status = 'failed'
    report.checks.push({
      name: 'Qualification first failure',
      passed: false,
      evidence: { firstCause, pageErrors, consoleErrors },
    })
  } finally {
    retiring = true
    const retirementDeadline = Date.now() + 5000
    for (const created of owned) retireOwnedPage(created)
    if (acquisitions.size || pending.size) {
      let timer
      const timeout = new Error(
        'Deadline exceeded: Settle cancelled owned-page operations'
      )
      try {
        // One grace covers disposal, late acquisition and every close acknowledgement.
        const cutoff = new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(timeout),
            Math.max(1, retirementDeadline - Date.now())
          )
        })
        await Promise.race([
          (async () => {
            while (Date.now() < retirementDeadline) {
              const outstanding = [...acquisitions, ...pending]
              if (!outstanding.length) return
              await Promise.allSettled(outstanding)
            }
            if (acquisitions.size || pending.size) throw timeout
          })(),
          cutoff,
        ])
      } catch (cause) {
        fail(cause)
      } finally {
        clearTimeout(timer)
      }
    }
    recordOwnership()
    if (report.failures.length) report.status = 'failed'
  }
  if (options.onOutcome) {
    try {
      await bounded(
        'Publish qualification outcome',
        () => options.onOutcome(report),
        true
      )
    } catch (cause) {
      fail(cause)
      report.status = 'failed'
    }
    // A caller publication promise can outlive its own bound, too.
    recordOwnership()
  }
  return report
}

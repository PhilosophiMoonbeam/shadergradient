// Deliberately self-contained: the canonical runner serializes this export.
export async function qualifyStarterControls(page, options = {}) {
  const {
    framework,
    backend = 'auto',
    timeoutMs = 30000,
    idleMs = 350,
  } = options
  // webgpu is an observation expectation under public AUTO, never a forced policy.
  const policy = backend === 'webgpu' ? 'auto' : backend
  const expectedBackend =
    options.expectedBackend ?? (backend === 'webgpu' ? 'webgpu' : null)
  const report = {
    status: 'running',
    outcomes: [],
    checks: [],
    failures: [],
    originals: [],
    observation: null,
    limitations: [],
  }
  let activeCase = 'setup'
  let imageBytes = 0
  let originalViewport = null
  let originalReducedMotion = null
  let viewportChanged = false
  let mediaChanged = false
  const native = framework === 'svelte'
  let sourcePresentation = false
  let sourceCropProbeInstalled = false
  let sourceCropAfter = 0
  const sourceCropProbeKey = '__packedStarterSourceCropQualification'
  const sourceViewNames = [
    'First shared source view',
    'Second shared source view',
  ]
  const labels = native
    ? {
        backend: 'Backend preference',
        shader: 'Shader',
        shape: 'Shape',
        color1: 'Color 1',
        color2: 'Color 2',
        color3: 'Color 3',
        light: 'Lighting',
        hdr: 'HDR preset',
        brightness: 'Brightness',
        grain: 'Grain',
        blending: 'Grain blending',
        axes: 'Axes',
        speed: 'Speed',
        seek: 'Seek raw time',
        loop: 'Loop',
        range: 'Time range',
        duration: 'Loop duration',
        start: 'Range start',
        end: 'Range end',
        azimuth: 'Azimuth',
        polar: 'Polar angle',
        distance: 'Distance',
        zoom: 'Camera zoom',
        reflection: 'Reflection',
        wireframe: 'Wireframe',
      }
    : {
        backend: 'Backend',
        shader: 'shader',
        shape: 'type',
        color1: 'color1',
        color2: 'color2',
        color3: 'color3',
        light: 'lightType',
        hdr: 'envPreset',
        brightness: 'brightness',
        grain: 'grain',
        blending: 'grainBlending',
        axes: 'toggleAxis',
        speed: 'uSpeed',
        seek: 'uTime',
        loop: 'loop',
        range: 'range',
        duration: 'loopDuration',
        start: 'rangeStart',
        end: 'rangeEnd',
        azimuth: 'cAzimuthAngle',
        polar: 'cPolarAngle',
        distance: 'cDistance',
        zoom: 'cameraZoom',
        reflection: 'reflection',
        wireframe: 'wireframe',
      }
  const errorRecord = (error) => {
    if (error === null || typeof error !== 'object') return { thrown: error }
    const result = {}
    for (const key of new Set([
      'name',
      'message',
      'stack',
      'code',
      'cause',
      ...Object.getOwnPropertyNames(error),
    ])) {
      try {
        const value = error[key]
        if (value !== undefined)
          result[key] =
            key === 'cause' && value instanceof Error
              ? { name: value.name, message: value.message, stack: value.stack }
              : JSON.parse(JSON.stringify(value))
      } catch {
        result[key] = String(error[key])
      }
    }
    return result
  }
  const assert = (condition, message) => {
    if (!condition) throw new Error(message)
  }
  const limitation = (id, reason) => {
    if (!report.limitations.some((item) => item.id === id))
      report.limitations.push({ id, reason })
  }
  const selectNames = new Set([
    'Preset',
    labels.backend,
    labels.shader,
    labels.shape,
    labels.light,
    labels.hdr,
    labels.grain,
    labels.loop,
    labels.range,
    ...(native ? [] : ['animate']),
  ])
  const control = (name) =>
    selectNames.has(name)
      ? page.getByRole('combobox', { name, exact: true, includeHidden: true })
      : page.getByLabel(name, { exact: true })
  const read = async () => {
    const value = await page.evaluate(() => {
      if (
        !window.packedGradientStarter ||
        typeof window.packedGradientStarter.observe !== 'function'
      )
        throw new Error(
          'Original starter has no packedGradientStarter.observe()'
        )
      return window.packedGradientStarter.observe()
    })
    report.observation = value
    return value
  }
  const validate = (value) => {
    assert(
      value?.contractVersion === 1 && value.framework === framework,
      'Starter observation contract/framework mismatch'
    )
    assert(
      value.disposal?.authority === 'canvas' && !value.disposal.requested,
      'Caller-owned Canvas was retired during qualification'
    )
    assert(Array.isArray(value.errors), 'Missing original native errors array')
    if (value.readiness?.status === 'failed') throw value.readiness.error
    if (value.errors.length) throw value.errors[value.errors.length - 1]
    const frame = value.finalFrame
    return (
      value.rendererState?.status === 'ready' &&
      value.binding === 'common' &&
      ['webgpu', 'webgl2'].includes(value.backend) &&
      value.rendererState.backend === value.backend &&
      value.readiness?.status === 'final-ready' &&
      frame?.completed === true &&
      frame.generation === value.rendererState.generation &&
      frame.generation === value.readiness.generation &&
      frame.sequence === value.readiness.sequence &&
      frame.width > 0 &&
      frame.height > 0 &&
      ['disabled', 'ready'].includes(frame.environment) &&
      ['direct', 'grain'].includes(frame.selectedPath)
    )
  }
  const ready = async (before = null, predicate = () => true) => {
    const deadline = Date.now() + timeoutMs
    do {
      const value = await read()
      if (
        validate(value) &&
        (!before ||
          value.counters.completedFinalFrames >
            before.counters.completedFinalFrames) &&
        (policy !== 'webgl2' || value.backend === 'webgl2') &&
        (!expectedBackend || value.backend === expectedBackend) &&
        predicate(value)
      ) {
        assert(
          Number.isFinite(value.counters?.completedFinalFrames) &&
            value.counters.completedFinalFrames > 0 &&
            Number.isFinite(value.counters.actualRendererCalls) &&
            value.counters.actualRendererCalls > 0,
          'Completed output lacks actual native original-method/frame counters'
        )
        return value
      }
      await page.waitForTimeout(40)
    } while (Date.now() < deadline)
    const error = new Error(
      `Timed out waiting for current-generation completed final output: ${activeCase}`
    )
    error.partialEvidence = report.observation
    throw error
  }
  const reveal = async (locator) => {
    await locator.evaluate((element) => {
      for (
        let parent = element.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        if (parent instanceof HTMLDetailsElement) parent.open = true
      }
    })
  }
  const set = async (name, value) => {
    const locator = control(name)
    assert(
      (await locator.count()) === 1,
      `Expected one actual control labeled ${name}`
    )
    await reveal(locator)
    const kind = await locator.evaluate((element) => ({
      tag: element.tagName,
      type: element.type,
      value: element.value,
    }))
    if (kind.tag === 'SELECT') {
      if (kind.value === String(value)) {
        const other = (await selectOptions(name)).find(
          (option) => !option.disabled && option.value !== String(value)
        )
        if (other) await locator.selectOption(other.value)
      }
      await locator.selectOption(String(value))
    } else if (kind.type === 'checkbox') {
      await locator.setChecked(Boolean(value))
    } else {
      if (kind.value === String(value)) {
        const alternate =
          kind.type === 'color'
            ? value === '#112233'
              ? '#334455'
              : '#112233'
            : kind.type === 'number'
            ? String(Number(value) + 0.01)
            : `${value} `
        await locator.fill(alternate)
        await locator.press('Tab')
      }
      await locator.fill(String(value))
      await locator.press('Tab')
    }
  }
  const selectOptions = async (name) =>
    control(name)
      .locator('option')
      .evaluateAll((nodes) =>
        nodes.map((node) => ({
          value: node.value,
          label: node.label,
          disabled: node.disabled,
        }))
      )
  const pause = async (paused) => {
    if (native) {
      const button = page.getByRole('button', {
        name: paused ? 'Pause animation' : 'Resume animation',
        exact: true,
      })
      if (await button.count()) await button.click()
    } else {
      await set('Run temporal work', true)
      await set('animate', paused ? 'off' : 'on')
    }
  }
  const phase = (value) =>
    Number.isFinite(value?.finalFrame?.resolvedTime)
      ? value.finalFrame.resolvedTime
      : null
  const raw = (value) =>
    Number.isFinite(value?.finalFrame?.rawElapsed)
      ? value.finalFrame.rawElapsed
      : null
  const installSourceCropProbe = async () => {
    await page.evaluate(
      ({ key, names }) => {
        if (Object.prototype.hasOwnProperty.call(window, key))
          throw new Error('Source crop qualification probe is already owned')
        const prototype = CanvasRenderingContext2D.prototype
        const descriptor = Object.getOwnPropertyDescriptor(
          prototype,
          'drawImage'
        )
        if (!descriptor || typeof descriptor.value !== 'function')
          throw new Error('Native 2D drawImage descriptor is unavailable')
        const original = descriptor.value
        const expected = document.createElement('canvas')
        const expectedContext = expected.getContext('2d', {
          willReadFrequently: true,
        })
        if (!expectedContext)
          throw new Error('Independent crop has no 2D context')
        const probe = {
          sequence: 0,
          failureCount: 0,
          records: [],
          errors: [],
          restore() {
            try {
              if (prototype.drawImage !== forwarding)
                throw new Error('Source crop drawImage ownership changed')
              Object.defineProperty(prototype, 'drawImage', descriptor)
            } finally {
              expected.width = 0
              expected.height = 0
              if (window[key] === probe) delete window[key]
            }
          },
        }
        function forwarding(...args) {
          // Preserve native behavior/return/throws. The loan in args is used only
          // synchronously here, after the real copy; never retained in the probe.
          const result = Reflect.apply(original, this, args)
          const target = this.canvas
          const wrapper =
            target instanceof HTMLCanvasElement
              ? target.parentElement?.closest(
                  '[role="img"][aria-hidden="false"]'
                )
              : null
          const name = wrapper?.getAttribute('aria-label')
          if (!names.includes(name)) return result
          try {
            const source = args[0]
            if (!(source instanceof HTMLCanvasElement))
              throw new Error(
                'Named View copy did not borrow an actual source canvas'
              )
            const width = target.width,
              height = target.height
            const sourceWidth = source.width,
              sourceHeight = source.height
            if (
              ![width, height, sourceWidth, sourceHeight].every(
                (edge) => Number.isInteger(edge) && edge > 0
              )
            )
              throw new Error('Named View copy has no positive physical raster')
            const scale = Math.max(width / sourceWidth, height / sourceHeight)
            const cropWidth = width / scale,
              cropHeight = height / scale
            const cropX = (sourceWidth - cropWidth) / 2
            const cropY = (sourceHeight - cropHeight) / 2
            expected.width = width
            expected.height = height
            // Do not reuse the SDK's supplied crop coordinates or call our wrapper.
            Reflect.apply(original, expectedContext, [
              source,
              cropX,
              cropY,
              cropWidth,
              cropHeight,
              0,
              0,
              width,
              height,
            ])
            const actual = this.getImageData(0, 0, width, height).data
            const reference = expectedContext.getImageData(
              0,
              0,
              width,
              height
            ).data
            let maximumChannelDelta = 0,
              violatingChannels = 0,
              opaque = 0
            let actualHash = 2166136261,
              expectedHash = 2166136261
            const min = [255, 255, 255, 255],
              max = [0, 0, 0, 0]
            for (let at = 0; at < actual.length; at++) {
              const delta = Math.abs(actual[at] - reference[at])
              maximumChannelDelta = Math.max(maximumChannelDelta, delta)
              if (delta > 2) violatingChannels++
              actualHash = Math.imul(actualHash ^ actual[at], 16777619) >>> 0
              expectedHash =
                Math.imul(expectedHash ^ reference[at], 16777619) >>> 0
              const channel = at % 4
              min[channel] = Math.min(min[channel], actual[at])
              max[channel] = Math.max(max[channel], actual[at])
              if (channel === 3 && actual[at] > 0) opaque++
            }
            probe.records.push({
              index: ++probe.sequence,
              name,
              sourceWidth,
              sourceHeight,
              width,
              height,
              cropX,
              cropY,
              cropWidth,
              cropHeight,
              maximumChannelDelta,
              violatingChannels,
              opaque,
              spatialVariation: max.some(
                (value, channel) => value > min[channel]
              ),
              actualHash,
              expectedHash,
            })
            // Copy correctness is independent of content: a valid crop may be
            // uniform, transparent, or vary only in transmission alpha.
            if (maximumChannelDelta > 2 || violatingChannels !== 0)
              probe.failureCount++
            if (probe.records.length > 16) probe.records.shift()
          } catch (error) {
            probe.failureCount++
            probe.errors.push({ name, message: String(error) })
            if (probe.errors.length > 16) probe.errors.shift()
          }
          return result
        }
        Object.defineProperty(window, key, { configurable: true, value: probe })
        try {
          Object.defineProperty(prototype, 'drawImage', {
            ...descriptor,
            value: forwarding,
          })
        } catch (error) {
          expected.width = 0
          expected.height = 0
          delete window[key]
          throw error
        }
      },
      { key: sourceCropProbeKey, names: sourceViewNames }
    )
    sourceCropProbeInstalled = true
  }
  // A Source producer has real offscreen layout and may match :visible. Only
  // the public, explicitly presented artwork belongs in user-visible evidence.
  const artworkCanvases = async () => {
    if (!native) {
      const canvases = page.locator('canvas:visible')
      const count = await canvases.count()
      assert(count > 0, 'No visible original native canvas')
      return Array.from({ length: count }, (_, index) => ({
        name: `canvas-${index}`,
        canvas: canvases.nth(index),
      }))
    }
    const managed = page.getByRole('img', {
      name: 'Native shader gradient artwork',
      exact: true,
      includeHidden: true,
    })
    const views = sourceViewNames.map((name) =>
      page.getByRole('img', { name, exact: true, includeHidden: true })
    )
    assert(
      (await managed.count()) === (sourcePresentation ? 0 : 1),
      'Native artwork presentation does not match the selected managed/Source mode'
    )
    for (let index = 0; index < views.length; index++)
      assert(
        (await views[index].count()) === (sourcePresentation ? 1 : 0),
        `Expected ${sourcePresentation ? 'exactly one' : 'no'} presented ${
          sourceViewNames[index]
        }`
      )
    const presentations = sourcePresentation
      ? views.map((wrapper, index) => ({
          name: sourceViewNames[index],
          wrapper,
        }))
      : [{ name: 'Native shader gradient artwork', wrapper: managed }]
    const canvases = []
    for (const { name, wrapper } of presentations) {
      assert(
        await wrapper.evaluate((element) => {
          if (element.getAttribute('aria-hidden') !== 'false') return false
          for (let node = element; node; node = node.parentElement) {
            const style = getComputedStyle(node)
            if (
              node.getAttribute('aria-hidden') === 'true' ||
              style.display === 'none' ||
              style.visibility !== 'visible' ||
              Number(style.opacity) === 0
            )
              return false
          }
          return true
        }),
        `${name} is hidden/decorative rather than presented artwork`
      )
      const canvas = wrapper.locator('canvas')
      assert(
        (await canvas.count()) === 1,
        `${name} must contain exactly one actual artwork canvas`
      )
      canvases.push({ name, canvas })
    }
    if (sourcePresentation)
      assert(
        (await views[0]
          .locator('canvas')
          .or(views[1].locator('canvas'))
          .count()) === 2,
        'Explicit Source example must present exactly two distinct named View canvases'
      )
    return canvases
  }
  const capture = async (id, value) => {
    const canvases = await artworkCanvases()
    const images = []
    const captured = []
    for (let index = 0; index < canvases.length; index++) {
      const { name, canvas } = canvases[index]
      await canvas.scrollIntoViewIfNeeded({ timeout: timeoutMs })
      if (native) value = await ready()
      const bounds = await canvas.boundingBox()
      assert(
        bounds && bounds.width > 0 && bounds.height > 0,
        `${name} has no presented canvas layout`
      )
      const dimensions = await canvas.evaluate((element) => ({
        width: element.width,
        height: element.height,
      }))
      assert(
        dimensions.width > 0 && dimensions.height > 0,
        'Original canvas has no physical raster'
      )
      if (!sourcePresentation && canvases.length === 1)
        assert(
          dimensions.width === value.finalFrame.width &&
            dimensions.height === value.finalFrame.height,
          'Original canvas raster does not match completed current-generation frame'
        )
      const viewRaster =
        native && sourcePresentation
          ? await canvas.evaluate((element, key) => {
              const context = element.getContext('2d', {
                willReadFrequently: true,
              })
              if (!context)
                throw new Error('Presented Source View has no 2D raster')
              const data = context.getImageData(
                0,
                0,
                element.width,
                element.height
              ).data
              let opaque = 0,
                hash = 2166136261
              const min = [255, 255, 255, 255],
                max = [0, 0, 0, 0]
              for (let at = 0; at < data.length; at += 4) {
                if (data[at + 3] > 0) opaque++
                for (let channel = 0; channel < 4; channel++) {
                  min[channel] = Math.min(min[channel], data[at + channel])
                  max[channel] = Math.max(max[channel], data[at + channel])
                  hash = Math.imul(hash ^ data[at + channel], 16777619) >>> 0
                }
              }
              const probe = window[key]
              return {
                opaque,
                hash,
                spatialVariation: max.some(
                  (value, channel) => value > min[channel]
                ),
                channelMin: min,
                channelMax: max,
                crop: probe?.records.findLast(
                  (record) =>
                    record.name ===
                    element.parentElement
                      ?.closest('[role="img"][aria-hidden="false"]')
                      ?.getAttribute('aria-label')
                ),
                probeFailureCount: probe?.failureCount,
                probeErrors: probe?.errors,
              }
            }, sourceCropProbeKey)
          : null
      const png = await canvas.screenshot({ type: 'png', timeout: timeoutMs })
      const base64 = png.toString('base64')
      assert(
        imageBytes + base64.length <= 64 * 1024 * 1024,
        'Original screenshot evidence exceeds 64 MiB bound'
      )
      const pixels = await page.evaluate(async (encoded) => {
        const binary = atob(encoded)
        const bytes = Uint8Array.from(binary, (character) =>
          character.charCodeAt(0)
        )
        const bitmap = await createImageBitmap(
          new Blob([bytes], { type: 'image/png' })
        )
        try {
          const canvas = document.createElement('canvas')
          canvas.width = bitmap.width
          canvas.height = bitmap.height
          const context = canvas.getContext('2d', { willReadFrequently: true })
          if (!context)
            throw new Error('Screenshot pixel decoding has no 2D context')
          context.drawImage(bitmap, 0, 0)
          const data = context.getImageData(
            0,
            0,
            canvas.width,
            canvas.height
          ).data
          const stride = Math.max(1, Math.floor(data.length / 4 / 4096))
          let min = 255,
            max = 0,
            samples = 0,
            opaque = 0
          const channelMin = [255, 255, 255, 255],
            channelMax = [0, 0, 0, 0]
          for (let pixel = 0; pixel < data.length / 4; pixel += stride) {
            const at = pixel * 4
            min = Math.min(min, data[at], data[at + 1], data[at + 2])
            max = Math.max(max, data[at], data[at + 1], data[at + 2])
            for (let channel = 0; channel < 4; channel++) {
              channelMin[channel] = Math.min(
                channelMin[channel],
                data[at + channel]
              )
              channelMax[channel] = Math.max(
                channelMax[channel],
                data[at + channel]
              )
            }
            samples++
            if (data[at + 3] > 0) opaque++
          }
          return {
            width: canvas.width,
            height: canvas.height,
            min,
            max,
            samples,
            opaque,
            spatialVariation: channelMax.some(
              (value, channel) => value > channelMin[channel]
            ),
          }
        } finally {
          bitmap.close()
        }
      }, base64)
      imageBytes += base64.length
      const original = {
        case: id,
        label: `${framework}/${policy}/expected-${
          expectedBackend ?? 'any'
        }/${id}/canvas-${index}`,
        policy,
        expectedBackend,
        actualBackend: value.backend,
        mime: 'image/png',
        base64,
        generation: value.finalFrame.generation,
        sequence: value.finalFrame.sequence,
        dimensions,
        presentation: name,
        bounds,
        pixels,
        viewRaster,
      }
      report.originals.push(original)
      captured.push(original)
      images.push(original.label)
      if (!viewRaster)
        assert(
          pixels.opaque > 0 && pixels.spatialVariation,
          'Original screenshot has blank/uniform raster; inspect preserved evidence'
        )
      if (viewRaster) {
        const crop = viewRaster.crop
        assert(
          viewRaster.probeFailureCount === 0 &&
            crop?.index > sourceCropAfter &&
            crop.width === dimensions.width &&
            crop.height === dimensions.height &&
            crop.sourceWidth === value.finalFrame.width &&
            crop.sourceHeight === value.finalFrame.height &&
            crop.actualHash === viewRaster.hash &&
            crop.maximumChannelDelta <= 2 &&
            crop.violatingChannels === 0,
          `${name} lacks a fresh independently verified same-copy cover crop`
        )
      }
    }
    if (
      sourcePresentation &&
      ['source:two-views', 'source:live-palette'].includes(id)
    ) {
      // These are the deliberate content probes, not a constraint on every
      // legitimate Source crop. Combine all RGBA channels across both Views.
      const channelMin = [255, 255, 255, 255]
      const channelMax = [0, 0, 0, 0]
      let opaque = 0
      for (const { viewRaster } of captured) {
        opaque += viewRaster.opaque
        for (let channel = 0; channel < 4; channel++) {
          channelMin[channel] = Math.min(
            channelMin[channel],
            viewRaster.channelMin[channel]
          )
          channelMax[channel] = Math.max(
            channelMax[channel],
            viewRaster.channelMax[channel]
          )
        }
      }
      const nonUniform = channelMax.some(
        (maximum, channel) => maximum > channelMin[channel]
      )
      report.checks.push({
        case: `${id}:rgba-content`,
        status: opaque > 0 && nonUniform ? 'pass' : 'failed',
        opaque,
        channelMin,
        channelMax,
        nonUniform,
      })
      assert(
        opaque > 0 && nonUniform,
        'Source baseline/palette probe has no aggregate positive nonuniform RGBA content'
      )
    }
    return images
  }
  const run = async (id, action, predicate) => {
    activeCase = id
    const before = await read()
    try {
      if (sourceCropProbeInstalled && id.startsWith('source:'))
        sourceCropAfter = await page.evaluate(
          (key) => window[key].sequence,
          sourceCropProbeKey
        )
      await action()
      await page.waitForTimeout(idleMs)
      const after = await ready(before, predicate)
      const images = await capture(id, after)
      report.outcomes.push({
        case: id,
        status: 'pass',
        before,
        observation: after,
        originals: images,
      })
      return after
    } catch (error) {
      report.failures.push({
        case: id,
        error: errorRecord(error),
        partialEvidence: report.observation,
      })
      report.outcomes.push({
        case: id,
        status: 'failed',
        before,
        observation: report.observation,
      })
      return null
    }
  }
  try {
    assert(
      ['react', 'vue', 'svelte'].includes(framework),
      'framework must be react, vue or svelte'
    )
    assert(
      ['auto', 'webgl2', 'webgpu'].includes(backend),
      'backend must be auto, webgl2 or webgpu'
    )
    assert(
      expectedBackend === null ||
        ['webgpu', 'webgl2'].includes(expectedBackend),
      'expectedBackend must be webgpu or webgl2'
    )
    assert(
      Number.isFinite(timeoutMs) &&
        timeoutMs > 0 &&
        Number.isFinite(idleMs) &&
        idleMs > 0,
      'Timeout and idle intervals must be positive finite numbers'
    )
    originalViewport = page.viewportSize()
    originalReducedMotion = await page.evaluate(
      () => matchMedia('(prefers-reduced-motion: reduce)').matches
    )
    await control(labels.backend).waitFor({
      state: 'visible',
      timeout: timeoutMs,
    })
    const backendChoices = await selectOptions(labels.backend)
    report.checks.push({
      case: 'backend-capabilities',
      options: backendChoices,
      policy,
      expectedBackend,
    })
    if (
      !backendChoices.some(
        (choice) => choice.value === policy && !choice.disabled
      )
    ) {
      limitation(
        'backend-control',
        `Actual backend select does not offer public policy ${policy}`
      )
      report.status = 'unavailable'
      report.observation = await read()
      return report
    }
    // Selecting an option is a real user action even when auto was initially selected.
    const beforePolicy = await read()
    await set(labels.backend, policy)
    if (native) await set('One explicit Source, two Views', false)
    await page.waitForTimeout(idleMs)
    const initial = await ready(beforePolicy)
    report.checks.push({
      case: 'backend-policy',
      status: 'pass',
      policy,
      expectedBackend,
      actual: initial.backend,
      generation: initial.rendererState.generation,
      observation: initial,
    })
    await capture('backend-policy', initial)
    if (phase(initial) === null)
      limitation(
        'projected-uniform',
        'Public observe().finalFrame.resolvedTime is null: paused phase, continuous resume and speed/time mapping cannot be asserted from requested controls or raw elapsed'
      )
    if (raw(initial) === null)
      limitation(
        'raw-time',
        'Public rawElapsed is unknown; no raw clock is reconstructed from the observed projected shader uniform'
      )
    report.checks.push({
      case: 'capabilities',
      sourceView: native,
      backendPolicies: backendChoices.map((item) => item.value),
      projectedUniform: phase(initial) !== null,
      rawTime: raw(initial) !== null,
      pipelineCalls: initial.counters.actualPipelineCalls,
    })
    if (initial.counters.actualPipelineCalls === null)
      limitation(
        'pipeline-calls',
        'Actual pipeline call count is unknown; no synthetic count used'
      )
    await set('Respect reduced motion', false)
    const presets = (await selectOptions('Preset')).filter(
      (item) => !item.disabled
    )
    assert(
      presets.length === 10,
      `Expected ten public presets; actual option count ${presets.length}`
    )
    for (const preset of presets) {
      await run(`preset:${preset.value}`, async () => {
        await set('Preset', preset.value)
        await pause(true)
      })
    }
    for (const shader of ['defaults', 'positionMix', 'cosmic', 'glass']) {
      for (const shape of ['plane', 'sphere', 'waterPlane']) {
        await run(`variant:${shader}/${shape}`, async () => {
          await set(labels.shader, shader)
          await set(labels.shape, shape)
          await pause(true)
        })
      }
    }
    const edits = [
      ['palette:color1', labels.color1, '#ff5005'],
      ['palette:color2', labels.color2, '#3388ff'],
      ['palette:color3', labels.color3, '#77dd99'],
      ['material:reflection', labels.reflection, 0.35],
      ['material:wireframe-on', labels.wireframe, true],
      ['material:wireframe-off', labels.wireframe, false],
      ['light:ambient', labels.light, '3d'],
      ['light:brightness', labels.brightness, 1.3],
      ['light:hdr-city', labels.hdr, 'city'],
      ['light:hdr-enable', labels.light, 'env'],
      ['light:hdr-dawn', labels.hdr, 'dawn'],
      ['light:hdr-lobby', labels.hdr, 'lobby'],
      ['light:hdr-disable', labels.light, '3d'],
      ['camera:azimuth', labels.azimuth, 45],
      ['camera:polar', labels.polar, 65],
      ['camera:distance', labels.distance, 4],
      ['camera:zoom', labels.zoom, 1.2],
      ['grain:off', labels.grain, 'off'],
      ['grain:on', labels.grain, 'on'],
      ['grain:blending', labels.blending, 0.25],
      ['axes:on', labels.axes, true],
      ['axes:off', labels.axes, false],
    ]
    for (const [id, label, value] of edits) {
      await run(
        id,
        () => set(label, value),
        (observation) =>
          id === 'grain:off'
            ? observation.finalFrame.selectedPath === 'direct'
            : id === 'grain:on'
            ? observation.finalFrame.selectedPath === 'grain'
            : id === 'light:ambient' || id === 'light:hdr-disable'
            ? observation.finalFrame.environment === 'disabled'
            : id.startsWith('light:hdr-') && id !== 'light:hdr-city'
            ? observation.finalFrame.environment === 'ready'
            : true
      )
    }
    // Stabilize time policy through actual controls before the two resume transitions.
    await run('time:linear-policy', async () => {
      await set(labels.loop, 'off')
      await set(labels.range, 'disabled')
      await set(labels.speed, 1)
      await pause(true)
      await set(labels.seek, 7)
    })
    const seekObservation = await read()
    report.checks.push({
      case: 'time:seek',
      status:
        phase(seekObservation) === null
          ? 'unavailable'
          : Math.abs(phase(seekObservation) - 7) < 1e-4
          ? 'pass'
          : 'failed',
      requestedRawSeek: 7,
      expectedProjected: 7,
      actualRaw: raw(seekObservation),
      actualProjected: phase(seekObservation),
      observation: seekObservation,
    })
    for (let transition = 1; transition <= 2; transition++) {
      activeCase = `time:resume-${transition}`
      await pause(true)
      await page.waitForTimeout(idleMs)
      const held = await ready()
      await page.waitForTimeout(idleMs)
      const still = await read()
      const heldPhase = phase(held),
        stillPhase = phase(still)
      const stable =
        heldPhase === null || stillPhase === null
          ? null
          : Math.abs(stillPhase - heldPhase) < 1e-6
      report.checks.push({
        case: `time:paused-${transition}`,
        status: stable === null ? 'unavailable' : stable ? 'pass' : 'failed',
        before: held,
        after: still,
        stableProjectedPhase: stable,
      })
      await capture(`time:paused-baseline-${transition}`, still)
      const baselinePixels =
        report.originals[report.originals.length - 1].base64
      const edit = await run(`time:paused-edit-${transition}`, () =>
        set(labels.color1, transition === 1 ? '#f09020' : '#30c0e0')
      )
      if (edit)
        report.checks.push({
          case: `time:paused-edit-pixels-${transition}`,
          status:
            report.originals[report.originals.length - 1].base64 !==
            baselinePixels
              ? 'pass'
              : 'failed',
          baseline: `time:paused-baseline-${transition}`,
          edited: `time:paused-edit-${transition}`,
        })
      if (edit && heldPhase !== null && phase(edit) !== null)
        report.checks.push({
          case: `time:paused-edit-phase-${transition}`,
          status: Math.abs(phase(edit) - heldPhase) < 1e-6 ? 'pass' : 'failed',
          before: heldPhase,
          after: phase(edit),
        })
      const resumed = await run(`time:resume-${transition}`, () => pause(false))
      if (resumed) {
        const later = await ready(resumed)
        const startPhase = phase(resumed),
          laterPhase = phase(later),
          beforePhase = phase(edit || still)
        const continuous = [startPhase, laterPhase, beforePhase].some(
          (value) => value === null
        )
          ? null
          : startPhase >= beforePhase &&
            startPhase - beforePhase < Math.max(1, (idleMs / 1000) * 4) &&
            laterPhase > startPhase
        report.checks.push({
          case: `time:continuous-resume-${transition}`,
          status:
            continuous === null
              ? 'unavailable'
              : continuous
              ? 'pass'
              : 'failed',
          before: edit || still,
          first: resumed,
          next: later,
          continuousProjectedPhase: continuous,
        })
      }
      await pause(true)
    }
    const mapping = async (id, expected, action) => {
      const observation = await run(id, action)
      if (observation)
        report.checks.push({
          case: `${id}:projected-uniform`,
          status:
            phase(observation) === null
              ? 'unavailable'
              : Math.abs(phase(observation) - expected) < 1e-4
              ? 'pass'
              : 'failed',
          expectedProjected: expected,
          actualProjected: phase(observation),
          actualRaw: raw(observation),
          observation,
        })
    }
    // uSpeed is a separate native uniform; it must not rescale/reset uTime.
    await mapping('time:speed', 7, async () => {
      await set(labels.seek, 7)
      await set(labels.speed, 2)
    })
    limitation(
      'speed-uniform',
      'The control and original pixels exercise speed; observe() exposes uTime but not the separate uSpeed uniform, so its native value is not fabricated'
    )
    await mapping('time:loop-priority', 1, async () => {
      await set(labels.speed, 1)
      await set(labels.start, 2)
      await set(labels.end, 6)
      await set(labels.duration, 4)
      await set(labels.loop, 'on')
      await set(labels.range, 'enabled')
      await set(labels.seek, 9)
    })
    await mapping('time:range-offset', 3, () => set(labels.loop, 'off'))
    await run('paused:physical-resize', async () => {
      await pause(true)
      const before = await read()
      const viewport = page.viewportSize()
      assert(viewport, 'Caller page has no resizable viewport')
      const [{ canvas }] = await artworkCanvases()
      const beforeBounds = await canvas.boundingBox()
      assert(
        beforeBounds && beforeBounds.width > 0 && beforeBounds.height > 0,
        'Original rendered canvas has no visible layout bounds'
      )
      // Growing an already max-width studio is not a canvas resize. Cross its
      // current layout width instead; the completed-frame size assertion remains
      // mandatory and will expose a genuinely nonresponsive paused renderer.
      const resizedViewport = {
        width: Math.max(
          320,
          Math.min(viewport.width - 97, Math.floor(beforeBounds.width * 0.75))
        ),
        height: Math.max(320, viewport.height - 61),
      }
      viewportChanged = true
      await page.setViewportSize(resizedViewport)
      const resized = await ready(
        before,
        (value) =>
          value.finalFrame.width !== before.finalFrame.width ||
          value.finalFrame.height !== before.finalFrame.height
      )
      const afterBounds = await canvas.boundingBox()
      assert(
        afterBounds &&
          (afterBounds.width !== beforeBounds.width ||
            afterBounds.height !== beforeBounds.height),
        'Viewport stimulus did not physically resize the original canvas'
      )
      report.checks.push({
        case: 'paused:resize-phase',
        status:
          phase(before) === null || phase(resized) === null
            ? 'unavailable'
            : Math.abs(phase(before) - phase(resized)) < 1e-6
            ? 'pass'
            : 'failed',
        before,
        after: resized,
      })
      report.checks.push({
        case: 'paused:resize-layout',
        status: 'pass',
        beforeViewport: viewport,
        afterViewport: resizedViewport,
        beforeBounds,
        afterBounds,
        beforePhysical: {
          width: before.finalFrame.width,
          height: before.finalFrame.height,
        },
        afterPhysical: {
          width: resized.finalFrame.width,
          height: resized.finalFrame.height,
        },
      })
    })
    if (viewportChanged) {
      await page.setViewportSize(originalViewport)
      viewportChanged = false
      await page.waitForTimeout(idleMs)
    }
    await run('motion:reduced', async () => {
      await set('Respect reduced motion', true)
      mediaChanged = true
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await pause(false)
      await set(labels.color2, '#aa4499')
    })
    await page.waitForTimeout(idleMs)
    const reducedBefore = await read()
    await page.waitForTimeout(idleMs)
    const reducedAfter = await read()
    report.checks.push({
      case: 'motion:reduced-phase',
      status:
        phase(reducedBefore) === null || phase(reducedAfter) === null
          ? 'unavailable'
          : phase(reducedBefore) === phase(reducedAfter)
          ? 'pass'
          : 'failed',
      before: reducedBefore,
      after: reducedAfter,
    })
    await page.emulateMedia({
      reducedMotion: originalReducedMotion ? 'reduce' : 'no-preference',
    })
    mediaChanged = false
    if (native) {
      await pause(true)
      await installSourceCropProbe()
      const sourceViews = await run('source:two-views', async () => {
        sourcePresentation = true
        await set('One explicit Source, two Views', true)
      })
      const sourcePalette = await run('source:live-palette', () =>
        set(labels.color3, '#d0a020')
      )
      if (sourceViews && sourcePalette) {
        for (const name of sourceViewNames) {
          const baseline = report.originals.find(
            (image) =>
              image.case === 'source:two-views' && image.presentation === name
          )
          const edited = report.originals.find(
            (image) =>
              image.case === 'source:live-palette' &&
              image.presentation === name
          )
          report.checks.push({
            case: `source:live-palette-pixels:${name}`,
            status:
              baseline &&
              edited &&
              baseline.base64 !== edited.base64 &&
              baseline.viewRaster?.hash !== edited.viewRaster?.hash
                ? 'pass'
                : 'failed',
            baseline: baseline?.label,
            edited: edited?.label,
          })
        }
        report.checks.push({
          case: 'source:live-palette-phase',
          status:
            phase(sourceViews) === null || phase(sourcePalette) === null
              ? 'unavailable'
              : Math.abs(phase(sourceViews) - phase(sourcePalette)) < 1e-6
              ? 'pass'
              : 'failed',
          before: sourceViews,
          after: sourcePalette,
        })
      }
      await run('source:physical-resize', async () => {
        const before = await ready()
        const viewport = page.viewportSize()
        assert(viewport, 'Caller page has no resizable viewport')
        const canvases = await artworkCanvases()
        const measure = async () => {
          const sizes = []
          for (const { name, canvas } of canvases)
            sizes.push({
              name,
              ...(await canvas.evaluate((element) => {
                const bounds = element.getBoundingClientRect()
                return {
                  width: element.width,
                  height: element.height,
                  cssWidth: bounds.width,
                  cssHeight: bounds.height,
                }
              })),
            })
          return sizes
        }
        const beforeSizes = await measure()
        const resizedViewport = {
          width: Math.max(
            320,
            Math.min(
              viewport.width - 97,
              Math.floor(beforeSizes[0].cssWidth * 0.75)
            )
          ),
          height: Math.max(320, viewport.height - 61),
        }
        viewportChanged = true
        await page.setViewportSize(resizedViewport)
        for (const { canvas } of canvases)
          await canvas.scrollIntoViewIfNeeded({ timeout: timeoutMs })
        const resized = await ready(before)
        const changed = (sizes) =>
          sizes.every(
            (size, index) =>
              size.width > 0 &&
              size.height > 0 &&
              size.cssWidth > 0 &&
              size.cssHeight > 0 &&
              (size.width !== beforeSizes[index].width ||
                size.height !== beforeSizes[index].height) &&
              (size.cssWidth !== beforeSizes[index].cssWidth ||
                size.cssHeight !== beforeSizes[index].cssHeight)
          )
        const deadline = Date.now() + timeoutMs
        let afterSizes
        do {
          afterSizes = await measure()
          if (changed(afterSizes)) break
          await page.waitForTimeout(40)
        } while (Date.now() < deadline)
        assert(
          changed(afterSizes),
          'Both named Source Views must change actual physical raster and CSS bounds'
        )
        assert(
          resized.finalFrame.width === before.finalFrame.width &&
            resized.finalFrame.height === before.finalFrame.height,
          'View-only resize must not change the fixed Source producer raster'
        )
        report.checks.push({
          case: 'source:resize-layout',
          status: 'pass',
          beforeViewport: viewport,
          afterViewport: resizedViewport,
          before: beforeSizes,
          after: afterSizes,
        })
        report.checks.push({
          case: 'source:resize-phase',
          status:
            phase(before) === null || phase(resized) === null
              ? 'unavailable'
              : Math.abs(phase(before) - phase(resized)) < 1e-6
              ? 'pass'
              : 'failed',
          before,
          after: resized,
        })
      })
      if (viewportChanged) {
        await page.setViewportSize(originalViewport)
        viewportChanged = false
        await page.waitForTimeout(idleMs)
      }
      await run('source:return-native-view', async () => {
        sourcePresentation = false
        await set('One explicit Source, two Views', false)
      })
      limitation(
        'source-identity',
        'Named View crops are independently compared synchronously against their real borrowed source pixels; labels, dimensions and hashes do not establish Source handle identity or public per-View frame sequence, which remain covered by separate explicit Source fixtures'
      )
    } else
      limitation(
        'source-view-control',
        'This actual React/Vue starter does not offer a Source/View example selector'
      )
    report.observation = await read()
  } catch (error) {
    report.failures.push({
      case: activeCase,
      error: errorRecord(error),
      partialEvidence: report.observation,
    })
  } finally {
    if (sourceCropProbeInstalled) {
      try {
        const cropEvidence = await page.evaluate((key) => {
          const probe = window[key]
          try {
            return {
              totalCopies: probe.sequence,
              failureCount: probe.failureCount,
              records: probe.records,
              errors: probe.errors,
            }
          } finally {
            probe.restore()
          }
        }, sourceCropProbeKey)
        report.checks.push({
          case: 'source:independent-cover-crops',
          status:
            cropEvidence.failureCount === 0 &&
            sourceViewNames.every((name) =>
              cropEvidence.records.some((record) => record.name === name)
            )
              ? 'pass'
              : 'failed',
          ...cropEvidence,
        })
      } catch (error) {
        report.failures.push({
          case: 'restore-source-crop-probe',
          error: errorRecord(error),
        })
      }
    }
    if (viewportChanged && originalViewport) {
      try {
        await page.setViewportSize(originalViewport)
      } catch (error) {
        report.failures.push({
          case: 'restore-viewport',
          error: errorRecord(error),
        })
      }
    }
    if (mediaChanged) {
      try {
        await page.emulateMedia({
          reducedMotion: originalReducedMotion ? 'reduce' : 'no-preference',
        })
      } catch (error) {
        report.failures.push({
          case: 'restore-reduced-motion',
          error: errorRecord(error),
        })
      }
    }
  }
  for (const check of report.checks) {
    if (check.status === 'failed')
      report.failures.push({
        case: check.case,
        error: { message: 'Actual observation failed control assertion' },
        partialEvidence: check,
      })
  }
  report.status = report.failures.length
    ? 'failed'
    : report.checks.some((check) => check.status === 'unavailable')
    ? 'incomplete'
    : 'pass'
  return report
}

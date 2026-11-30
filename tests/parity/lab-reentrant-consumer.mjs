// Browser-only actual-consumer regression. The parent supplies real public Core,
// the native framework adapter, and an independently installed native draw probe.
// No synthetic producer publications, SDK source aliases, or retained frame loans.
export async function exerciseLabReentrancy({
  mountAdapter,
  createGradientSource,
  recipe,
  backend,
  physicalWork,
  timeoutMs = 15000,
}) {
  if (typeof physicalWork !== 'function')
    throw new Error('An independent actual native draw observer is required.')
  const report = { status: 'running', cases: [], errors: [] }
  const names = [
    'state-subscription-unmount',
    'demand-subscription-unmount',
    'source-a-to-b',
    'source-a-to-b-to-a',
    'same-source-revision',
    'managed-fractional-raster',
    'external-fractional-raster',
    'reentrant-gradient-retirement',
  ]
  async function bounded(promise, label, ms = timeoutMs) {
    let timer
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(label + ' timed out')), ms)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  async function until(predicate, label) {
    const deadline = performance.now() + timeoutMs
    while (!predicate()) {
      if (performance.now() >= deadline) throw new Error(label + ' timed out')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  for (const name of names) {
    const row = { name, status: 'running', checks: [], receipts: [] }
    report.cases.push(row)
    const element = document.createElement('section')
    element.style.cssText =
      'position:relative;width:301px;height:199px;overflow:hidden'
    document.body.append(element)
    const sources = [
      createGradientSource({ label: name + '-a' }),
      createGradientSource({ label: name + '-b' }),
    ]
    const releases = []
    const leases = []
    let handle, retirement, nestedRetirement, action
    let notifications = 0
    const initialWork = physicalWork()
    const request = (revision, source, mode = 'source') => {
      const base = {
        revision,
        recipe,
        backend,
        viewport: { width: 301, height: 199, dpr: 1.5 },
        active: false,
        mounted: true,
        gradient:
          mode === 'external' ? recipe.externalSettings : recipe.settings,
        mode,
      }
      if (mode === 'source')
        base.source = {
          handle: source,
          width: 301,
          height: 199,
          pixelDensity: 1.5,
          maxDimension: 2048,
          producerMounted: true,
          views: [
            {
              id: 'surviving-view',
              width: 129,
              height: 97,
              pixelDensity: 1,
              maxDimension: 2048,
              visible: true,
            },
          ],
        }
      if (mode === 'external')
        base.host = {
          camera: {
            position: [0, 0, 8],
            target: [0, 0, 0],
            fov: 45,
            near: 0.1,
            far: 100,
            zoom: 1,
          },
          background: '#171923',
          environment: 'none',
          controlsEnabled: true,
          outputColorSpace: 'srgb-linear',
          toneMapping: 'none',
        }
      return base
    }
    function check(condition, label) {
      row.checks.push({ name: label, passed: Boolean(condition) })
      if (!condition) throw new Error(label)
    }
    try {
      for (const [index, source] of sources.entries())
        releases.push(
          source.subscribeFrames((frame, token) => {
            // Read the borrowed real native output synchronously; retain primitives only.
            const copy = document.createElement('canvas')
            copy.width = frame.width
            copy.height = frame.height
            const context = copy.getContext('2d', { willReadFrequently: true })
            context.drawImage(frame.canvas, 0, 0)
            const pixels = context.getImageData(
              0,
              0,
              copy.width,
              copy.height
            ).data
            let low = 255,
              high = 0,
              visible = 0
            for (let offset = 0; offset < pixels.length; offset += 4) {
              if (pixels[offset + 3] === 0) continue
              visible += 1
              for (let channel = 0; channel < 3; channel += 1) {
                low = Math.min(low, pixels[offset + channel])
                high = Math.max(high, pixels[offset + channel])
              }
            }
            if (row.receipts.length < 32)
              row.receipts.push({
                source: index,
                generation: token.generation,
                sequence: frame.sequence,
                width: frame.width,
                height: frame.height,
                visiblePixels: visible,
                channelRange: high - low,
              })
            copy.width = copy.height = 0
          })
        )
      handle = await mountAdapter(element, {
        request: { ...request(0, null, 'managed'), mounted: false },
        onObservation(observation) {
          notifications += 1
          if (handle) action?.(observation)
        },
        onError(error) {
          report.errors.push({
            case: name,
            code: error.code,
            message: error.message,
          })
        },
      })
      if (name.endsWith('subscription-unmount')) {
        let sourceNotifications = 0
        const target = name.startsWith('state-') ? 1 : 2
        action = (observation) => {
          if (observation.revision !== 1 || ++sourceNotifications !== target)
            return
          action = undefined
          retirement = handle.unmount()
          nestedRetirement = handle.unmount()
        }
        handle.update(request(1, sources[0]))
        check(
          retirement !== undefined,
          'The real initial subscription reached the caller callback'
        )
        check(
          retirement === nestedRetirement,
          'Reentrant unmount returns the same reserved retirement promise'
        )
        await bounded(retirement, 'Native subscription-triggered retirement')
        check(
          handle.observe().disposal.requested &&
            handle.observe().disposal.settled,
          'Actual aggregate retirement reaches settled disposal'
        )
      } else if (
        name === 'managed-fractional-raster' ||
        name === 'external-fractional-raster'
      ) {
        const mode = name.startsWith('managed-') ? 'managed' : 'external'
        handle.update(request(1, null, mode))
        await until(
          () => handle.observe().readiness.status === 'final-ready',
          'Actual fractional final frame'
        )
        const observation = handle.observe()
        row.observation = observation
        check(
          observation.size?.width === 301 &&
            observation.size?.height === 199 &&
            observation.size?.bufferWidth === 451 &&
            observation.size?.bufferHeight === 298 &&
            observation.size?.dpr === 1.5,
          'Independent CSS and quantized physical dimensions agree'
        )
        check(
          physicalWork() > initialWork,
          'A genuine native submission or GL draw occurred'
        )
      } else {
        const a = request(1, sources[0])
        const b = request(2, sources[1])
        const final = name === 'source-a-to-b' ? b : request(3, sources[0])
        const actions = new Map([
          [1, name === 'same-source-revision' ? final : b],
        ])
        if (name === 'source-a-to-b-to-a') actions.set(2, final)
        if (name === 'reentrant-gradient-retirement') actions.clear()
        action = (observation) => {
          const next = actions.get(observation.revision)
          if (!next) return
          actions.delete(observation.revision)
          handle.update(next)
        }
        handle.update(a)
        const selected = name === 'reentrant-gradient-retirement' ? a : final
        const sourceIndex = selected.source.handle === sources[0] ? 0 : 1
        leases.push(handle.requestFrame())
        await until(
          () =>
            handle.observe().revision === selected.revision &&
            handle.observe().readiness.status === 'final-ready' &&
            row.receipts.some(
              (receipt) =>
                receipt.source === sourceIndex &&
                receipt.width === 451 &&
                receipt.height === 298 &&
                receipt.visiblePixels > 0 &&
                receipt.channelRange > 3
            ),
          'Surviving request and real same-loan native Source pixels'
        )
        check(
          actions.size === 0,
          'Every intended synchronous nested update executed'
        )
        check(
          physicalWork() > initialWork,
          'Surviving Source performs actual native GPU or GL work'
        )
        check(
          handle.observe().revision === selected.revision,
          'The surviving revision owns final readiness'
        )
        if (name !== 'reentrant-gradient-retirement') {
          const foreign = sourceIndex === 0 ? 1 : 0
          check(
            !row.receipts.some((receipt) => receipt.source === foreign),
            'A superseded caller Source cannot publish the surviving native output'
          )
        } else {
          const generation = sources[0].state.generation
          const replacement = request(2, sources[0])
          action = () => {
            action = undefined
            nestedRetirement = handle.unmountGradient()
            handle.update(replacement)
          }
          retirement = handle.unmountGradient()
          check(
            retirement === nestedRetirement,
            'Removal callback sees the reserved gradient retirement promise'
          )
          await bounded(retirement, 'Predecessor-only gradient retirement')
          leases.push(handle.requestFrame())
          await until(
            () =>
              handle.observe().revision === 2 &&
              handle.observe().readiness.status === 'final-ready' &&
              row.receipts.some(
                (receipt) =>
                  receipt.source === 0 &&
                  receipt.generation > generation &&
                  receipt.visiblePixels > 0
              ),
            'Replacement remains live independently of predecessor retirement'
          )
          check(
            handle.observe().revision === 2,
            'Retirement does not consume the caller replacement'
          )
        }
        row.observation = handle.observe()
      }
      action = undefined
      await bounded(
        handle.unmount(),
        'Final actual native aggregate retirement'
      )
      const after = notifications
      for (const source of sources) {
        const view = source.attachView(true)
        view.setVisible(false)
        view.release()
        source.requestFrame().release()
      }
      await new Promise((resolve) => setTimeout(resolve, 50))
      check(
        notifications === after,
        'Caller handle demand after retirement produces no stale observations'
      )
      row.status = 'passed'
    } catch (error) {
      row.error = { name: error.name, message: error.message }
      row.status = 'failed'
    } finally {
      action = undefined
      for (const lease of leases) lease.release()
      for (const release of releases) release()
      if (handle)
        try {
          await bounded(handle.unmount(), 'Owned case cleanup', 5000)
        } catch (error) {
          row.cleanupError = error.message
        }
      for (const source of sources) source.dispose()
      element.remove()
    }
    if (row.cleanupError) break // Do not acquire another renderer after uncertain retirement.
  }
  report.status =
    report.cases.length === names.length &&
    report.cases.every((row) => row.status === 'passed' && !row.cleanupError) &&
    report.errors.length === 0
      ? 'passed'
      : 'failed'
  return report
}

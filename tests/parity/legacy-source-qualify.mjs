// Real public packed Vue/Core/Three consumer behavior; caller owns the isolated page.
// Used after explicit setup of the declared Source fixture; these functions run no preparation.
export async function qualifyLegacySourceInteractions(page) {
  const out = { checks: [], observations: {} }
  const assert = (ok, message, detail) => {
    if (!ok)
      throw Error(
        message + (detail === undefined ? '' : ': ' + JSON.stringify(detail))
      )
    out.checks.push(message)
  }
  const snap = () =>
    page.evaluate(() => window.__legacySource.snapshot().native)
  const row = (s) =>
    s.sources.find((r) => r.app === 'a' && r.name === 'primary')
  const hash = () =>
    page.evaluate(() => {
      const c = document.querySelector(
        '[data-fixture-app=a][data-fixture-lane=explicit] canvas[data-fixture-view]'
      )
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let h = 2166136261,
        opaque = 0,
        varied = false
      for (let i = 0; i < d.length; i++) {
        h = Math.imul(h ^ d[i], 16777619) >>> 0
        if (i % 4 === 3 && d[i]) opaque++
        if (i >= 4 && d[i] !== d[i % 4]) varied = true
      }
      return { width: c.width, height: c.height, hash: h, opaque, varied }
    })
  const exact = async (label) => {
    const c = await page.evaluate(() =>
      window.__legacySource.compare('a', 'explicit', 0)
    )
    assert(
      c &&
        c.dimensionsMatch &&
        c.changedChannels === 0 &&
        c.maximumChannelDelta === 0,
      label + ': original same-loan center-cover pixels are exact',
      c
    )
    out.observations[label] = {
      ...out.observations[label],
      comparison: c,
      image: await hash(),
    }
    return c
  }
  const waitRaster = (width, height) =>
    page.waitForFunction(
      ({ width, height }) => {
        const c = window.__legacySource.compare('a', 'explicit', 0)
        return (
          c?.dimensionsMatch &&
          c.metadata.width === width &&
          c.metadata.height === height
        )
      },
      { width, height },
      { timeout: 15000 }
    )
  const waitIdle = async (label) => {
    await page.waitForTimeout(150)
    const before = await snap()
    await page.waitForTimeout(250)
    const after = await snap()
    assert(
      before.totals.glDraws === after.totals.glDraws &&
        before.totals.copies === after.totals.copies,
      label +
        ': paused native draw and View copy remain idle without explicit demand',
      { before: before.totals, after: after.totals }
    )
    return after
  }
  try {
    await page.waitForFunction(
      () => {
        const f = window.__legacySource,
          r = f
            .snapshot()
            .native.sources.find((r) => r.app === 'a' && r.name === 'primary')
        return (
          r?.state.status === 'ready' &&
          r.demand.visibleViews === 1 &&
          f.compare('a', 'explicit', 0)
        )
      },
      null,
      { timeout: 15000 }
    )
    const initial = await snap()
    out.observations.initial = {
      source: row(initial),
      liveGPU: initial.contexts.filter(
        (c) => /webgl/.test(c.type) && c.connected
      ),
    }
    await exact('initial')
    assert(
      row(initial).lastFrame.nativeDraws > 0 &&
        out.observations.initial.image.opaque > 0 &&
        out.observations.initial.image.varied,
      'Initial Source has genuine native gradient draws and nonblank mirrored pixels',
      out.observations.initial
    )
    await waitIdle('initial')
    const beforeColor = await hash()
    const beforeSequence = row(await snap()).lastFrame.sequence
    await page.evaluate(() =>
      window.__legacySource.setGradient('a', 'explicit', {
        color1: '#16b675',
        color2: '#1769ff',
        color3: '#ed7a16',
      })
    )
    await page.waitForFunction(
      (sequence) => {
        const r = window.__legacySource
          .snapshot()
          .native.sources.find((r) => r.app === 'a' && r.name === 'primary')
        return r?.lastFrame.sequence > sequence
      },
      beforeSequence,
      { timeout: 15000 }
    )
    await exact('reactive-colors')
    const afterColor = await hash()
    assert(
      beforeColor.hash !== afterColor.hash,
      'Changed public Source color props causally change actual mirrored View pixels',
      { beforeColor, afterColor }
    )
    const bindingBefore = row(await snap())
    const liveBefore = (await snap()).contexts
      .filter((c) => /webgl/.test(c.type) && c.connected)
      .map((c) => c.id)
    await page.evaluate(async () => {
      await window.__legacySource.bindSource(
        'a',
        'explicit',
        'primary',
        'ignored-next'
      )
      await window.__legacySource.bindView(
        'a',
        'explicit',
        0,
        'primary',
        'ignored-next'
      )
    })
    await page.waitForTimeout(150)
    const bindingAfter = row(await snap())
    assert(
      bindingAfter.identity === bindingBefore.identity &&
        bindingAfter.state.generation === bindingBefore.state.generation,
      'Changing ignored sourceId while explicit handle is selected preserves producer identity and generation',
      { before: bindingBefore, after: bindingAfter }
    )
    assert(
      JSON.stringify(liveBefore) ===
        JSON.stringify(
          (await snap()).contexts
            .filter((c) => /webgl/.test(c.type) && c.connected)
            .map((c) => c.id)
        ),
      'Ignored sourceId changes do not recreate native producer renderer'
    )
    await exact('ignored-sourceId')
    await page.evaluate(() =>
      window.__legacySource.resizeView('a', 'explicit', 0, 187, 91)
    )
    await waitRaster(187, 91)
    await exact('paused-View-resize')
    await page.evaluate(() =>
      window.__legacySource.setViewDensity('a', 'explicit', 0, 1.75)
    )
    await waitRaster(327, 159)
    await exact('paused-View-DPR')
    await page.evaluate(() =>
      window.__legacySource.styleView('a', 'explicit', 0, {
        boxSizing: 'content-box',
        width: '160px',
        height: '80px',
        borderWidth: '10px',
        padding: '12px',
        transform: 'scale(1.75,0.65)',
      })
    )
    await waitRaster(280, 140)
    await exact('untransformed-content-box')
    const styledLayout = await page.evaluate(() =>
      window.__legacySource.viewLayout('a', 'explicit', 0)
    )
    out.observations.styledLayout = styledLayout
    assert(
      styledLayout.raster.width === 280 && styledLayout.raster.height === 140,
      'Borders padding and CSS transforms do not enter the real content-box raster',
      styledLayout
    )
    const liveStyled = (await snap()).contexts
      .filter((c) => /webgl/.test(c.type) && c.connected)
      .map((c) => c.id)
    await page.evaluate(() =>
      window.__legacySource.styleView('a', 'explicit', 0, {
        width: '0px',
        height: '0px',
      })
    )
    await page.waitForFunction(
      () => {
        const s = window.__legacySource.snapshot().native,
          r = s.sources.find((r) => r.app === 'a' && r.name === 'primary')
        return (
          r.demand.visibleViews === 0 &&
          r.demand.pendingFrames === 0 &&
          s.contexts.every((c) => !c.connected || !/webgl/.test(c.type))
        )
      },
      null,
      { timeout: 15000 }
    )
    const zero = await snap()
    assert(
      liveStyled.every(
        (id) => zero.contexts.find((c) => c.id === id)?.loseCalls === 1
      ),
      'Zero content size retires former owned producer exactly once even while borders remain visible',
      zero.contexts
    )
    const clearZero = await page.evaluate(() => {
      const c = document.querySelector(
        '[data-fixture-app=a][data-fixture-lane=explicit] canvas[data-fixture-view]'
      )
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      return Array.from(d).every((v) => v === 0)
    })
    assert(
      clearZero,
      'Zero-content View clears stale pixels instead of keeping a previous gradient'
    )
    assert(
      row(zero).state.status !== 'disposed',
      'Demand retirement does not dispose caller-owned public source handle'
    )
    await page.evaluate(() =>
      window.__legacySource.styleView('a', 'explicit', 0, {
        width: '160px',
        height: '80px',
      })
    )
    await waitRaster(280, 140)
    await page.waitForFunction(
      () =>
        window.__legacySource
          .snapshot()
          .native.sources.find((r) => r.app === 'a' && r.name === 'primary')
          .state.status === 'ready',
      null,
      { timeout: 15000 }
    )
    await exact('positive-content-remount')
    const duplicateBefore = await snap()
    await page.evaluate(() =>
      window.__legacySource.duplicate('a', 'explicit', true)
    )
    await page.waitForFunction(
      () =>
        window.__legacySource
          .snapshot()
          .native.errors.some((e) => e.error?.code === 'duplicate-producer'),
      null,
      { timeout: 10000 }
    )
    const duplicateAfter = await snap()
    assert(
      row(duplicateAfter).state.status === 'ready' &&
        row(duplicateAfter).state.generation ===
          row(duplicateBefore).state.generation,
      'Rejected duplicate producer leaves incumbent public handle and current frame generation intact'
    )
    assert(
      duplicateAfter.contexts.filter((c) => /webgl/.test(c.type) && c.connected)
        .length === 1,
      'Rejected duplicate producer never mounts a second native renderer'
    )
    await page.evaluate(() =>
      window.__legacySource.duplicate('a', 'explicit', false)
    )
    await exact('incumbent-after-duplicate')
    await waitIdle('after duplicate rejection')
    await page.evaluate(() =>
      window.__legacySource.mountView('a', 'explicit', 0, false)
    )
    await page.waitForFunction(
      () => {
        const s = window.__legacySource.snapshot().native
        const r = s.sources.find((r) => r.app === 'a' && r.name === 'primary')
        return (
          r.demand.visibleViews === 0 &&
          r.demand.pendingFrames === 0 &&
          s.contexts.every((c) => !c.connected || !/webgl/.test(c.type))
        )
      },
      null,
      { timeout: 15000 }
    )
    out.final = await snap()
    assert(
      out.final.pendingRAF.length === 0,
      'Removing last View leaves no pending owned native or mirror RAF'
    )
    out.pass = true
    return out
  } catch (error) {
    out.failure = String(error)
    try {
      out.atFailure = await snap()
    } catch {}
    throw Error(String(error) + '\nPARTIAL_EVIDENCE=' + JSON.stringify(out))
  }
}

export async function qualifyLegacySourceOwnership(page) {
  const out = { checks: [], observations: {} }
  const assert = (value, message, detail) => {
    if (!value)
      throw Error(
        message + (detail === undefined ? '' : ': ' + JSON.stringify(detail))
      )
    out.checks.push(message)
  }
  const snapshot = () =>
    page.evaluate(() => window.__legacySource.snapshot().native)
  const pixel = (app, lane) =>
    page.evaluate(
      ({ app, lane }) => {
        const c = document.querySelector(
          '[data-fixture-app="' +
            app +
            '"][data-fixture-lane="' +
            lane +
            '"] canvas[data-fixture-view]'
        )
        if (!c) throw Error('Actual mounted View is missing')
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        let hash = 2166136261,
          alpha = 0
        for (let i = 0; i < d.length; i++) {
          hash = Math.imul(hash ^ d[i], 16777619) >>> 0
          if (i % 4 === 3) alpha += d[i]
        }
        return { width: c.width, height: c.height, hash, alpha }
      },
      { app, lane }
    )
  const waitView = (app, lane) =>
    page.waitForFunction(
      ({ app, lane }) => {
        const f = window.__legacySource,
          compare = f.compare(app, lane, 0)
        return (
          compare?.dimensionsMatch &&
          compare.changedChannels === 0 &&
          compare.maximumChannelDelta === 0
        )
      },
      { app, lane },
      { timeout: 15000 }
    )
  const quiescentA = () =>
    page.waitForFunction(
      () => {
        const s = window.__legacySource.snapshot().native
        return s.contexts.every(
          (c) => c.app !== 'a' || !/webgl/.test(c.type) || !c.connected
        )
      },
      null,
      { timeout: 15000 }
    )
  try {
    await page.setViewportSize({ width: 1440, height: 4200 })
    await page.evaluate(async () => {
      const f = window.__legacySource
      await f.order('a', 'legacy', true)
      await f.order('b', 'legacy', false)
      await f.mountView('a', 'legacy', 0, true)
      await f.mountView('b', 'legacy', 0, true)
    })
    await waitView('a', 'legacy')
    await waitView('b', 'legacy')
    const a = await pixel('a', 'legacy'),
      b = await pixel('b', 'legacy')
    assert(
      a.hash !== b.hash,
      'Two actual Vue apps using the same legacy sourceId render their own different gradient pixels',
      { a, b }
    )
    const independent = await snapshot()
    const liveLegacy = independent.contexts.filter(
      (c) => /webgl/.test(c.type) && c.connected && c.lane === 'legacy'
    )
    assert(
      liveLegacy.some((c) => c.app === 'a') &&
        liveLegacy.some((c) => c.app === 'b') &&
        liveLegacy.length === 2,
      'Same sourceId reserves an independent real native renderer per Vue application',
      liveLegacy
    )
    const bContext = liveLegacy.find((c) => c.app === 'b').id
    const bHandles = await page.evaluate(
      () =>
        window.__legacySource.snapshot().apps.find((a) => a.id === 'b').handles
    )
    await page
      .getByRole('button', { name: 'Navigate away from app A', exact: true })
      .click()
    await page.waitForFunction(
      () =>
        window.__legacySource.snapshot().apps.find((a) => a.id === 'a')
          .mounted === false,
      null,
      { timeout: 10000 }
    )
    const afterA = await snapshot(),
      bAfter = await pixel('b', 'legacy')
    assert(
      afterA.contexts.find((c) => c.id === bContext)?.connected &&
        afterA.contexts.find((c) => c.id === bContext)?.loseCalls === 0,
      'Unmounting app A preserves app B native renderer ownership'
    )
    assert(
      bAfter.hash === b.hash,
      'Unmounting app A does not clear or replace app B mirrored pixels'
    )
    const bHandlesAfter = await page.evaluate(
      () =>
        window.__legacySource.snapshot().apps.find((a) => a.id === 'b').handles
    )
    assert(
      JSON.stringify(bHandles) === JSON.stringify(bHandlesAfter),
      'Unmounting peer app does not change other caller handle states or demand'
    )
    await page
      .getByRole('button', {
        name: 'Remount app A with caller handles',
        exact: true,
      })
      .click()
    await waitView('a', 'legacy')
    await page.evaluate(async () => {
      const f = window.__legacySource
      await f.mountView('a', 'legacy', 0, false)
      await f.mountView('b', 'legacy', 0, false)
    })
    await quiescentA()
    await page.waitForFunction(
      () =>
        window.__legacySource
          .snapshot()
          .native.contexts.every((c) => !/webgl/.test(c.type) || !c.connected),
      null,
      { timeout: 15000 }
    )
    out.observations.applicationIsolation = { a, b, bAfter, liveLegacy }
    await page.evaluate(() => {
      const f = window.__legacySource,
        source = f.handle('a', 'primary'),
        generation = source.state.generation
      window.__sourceReentryProbe = {
        generation,
        triggered: false,
        handle: source,
        stop: null,
      }
      window.__sourceReentryProbe.stop = source.subscribe((state) => {
        if (
          !window.__sourceReentryProbe.triggered &&
          state.status === 'loading' &&
          state.generation > generation &&
          source.demand.visibleViews === 0 &&
          source.demand.pendingFrames === 0
        ) {
          window.__sourceReentryProbe.triggered = true
          void f.unmount('a')
        }
      })
      f.requestFrame('a', 'primary')
    })
    await page.waitForFunction(
      () =>
        window.__sourceReentryProbe.triggered &&
        !window.__legacySource.snapshot().apps.find((a) => a.id === 'a')
          .mounted,
      null,
      { timeout: 15000 }
    )
    await quiescentA()
    const reentrantUnmount = await page.evaluate(() => {
      const p = window.__sourceReentryProbe
      p.stop()
      return {
        triggered: p.triggered,
        beforeGeneration: p.generation,
        after: p.handle.state,
        demand: p.handle.demand,
        stillSameCallerHandle:
          window.__legacySource.handle('a', 'primary') === p.handle,
      }
    })
    assert(
      reentrantUnmount.stillSameCallerHandle &&
        reentrantUnmount.after.status !== 'disposed',
      'Synchronous unmount during resetProducer preserves caller-owned handle',
      reentrantUnmount
    )
    await page.evaluate(() => window.__legacySource.remount('a'))
    const baseline = await snapshot()
    await page.evaluate(() =>
      window.__legacySource.requestFrame('a', 'primary')
    )
    await page.waitForFunction(
      () => {
        const s = window.__legacySource.snapshot().native,
          r = s.sources.find((r) => r.app === 'a' && r.name === 'primary')
        return (
          r?.lastFrame &&
          r.state.generation > window.__sourceReentryProbe.generation &&
          r.demand.pendingFrames === 0 &&
          s.contexts.every(
            (c) => c.app !== 'a' || !/webgl/.test(c.type) || !c.connected
          )
        )
      },
      null,
      { timeout: 15000 }
    )
    const rebound = await snapshot()
    const reboundFrame = rebound.sources.find(
      (r) => r.app === 'a' && r.name === 'primary'
    ).lastFrame
    const reboundContext = rebound.contexts.find(
      (c) => c.id === reboundFrame.nativeContext
    )
    assert(
      reboundContext &&
        !baseline.contexts.some((c) => c.id === reboundContext.id) &&
        reboundContext.draws >= 1 &&
        reboundContext.loseCalls === 1 &&
        !reboundContext.connected,
      'Remount with same handle produces a fresh actual completed frame and retires its native owner instead of stranding producer',
      { reboundFrame, reboundContext }
    )
    out.observations.synchronousResetUnmount = reentrantUnmount
    for (const phase of ['loading-zero-demand', 'native-release']) {
      const before = await snapshot()
      const armed = await page.evaluate((phase) => {
        const f = window.__legacySource
        const armed = f.armReentrant('a', 'primary', phase)
        f.requestFrame('a', 'primary')
        return armed
      }, phase)
      await page.waitForFunction(
        (generation) => {
          const s = window.__legacySource.snapshot().native,
            r = s.sources.find((r) => r.app === 'a' && r.name === 'primary')
          return (
            !s.armed &&
            r.lastFrame?.generation > generation &&
            r.demand.pendingFrames === 0 &&
            s.contexts.every(
              (c) => c.app !== 'a' || !/webgl/.test(c.type) || !c.connected
            )
          )
        },
        armed.generation,
        { timeout: 20000 }
      )
      const after = await snapshot(),
        oldIds = before.contexts.map((c) => c.id),
        fresh = after.contexts.filter(
          (c) =>
            /webgl/.test(c.type) &&
            !oldIds.includes(c.id) &&
            c.app === 'a' &&
            c.lane === 'explicit'
        )
      assert(
        fresh.length === 2 &&
          fresh.every((c) => c.draws >= 1 && c.loseCalls === 1 && !c.connected),
        phase +
          ': reentrant demand creates separate actual generations and retires both native owners exactly once',
        fresh
      )
      assert(
        after.sources.find((r) => r.app === 'a' && r.name === 'primary').state
          .status !== 'disposed',
        phase + ': caller handle survives reentrant zero-demand retirement'
      )
      out.observations[phase] = {
        armed,
        fresh,
        source: after.sources.find(
          (r) => r.app === 'a' && r.name === 'primary'
        ),
      }
    }
    await page.evaluate(async () => {
      const f = window.__legacySource
      await f.bindSource('a', 'explicit', 'core', 'ignored-core-id')
      await f.bindView('a', 'explicit', 0, 'core', 'another-ignored-core-id')
      await f.mountView('a', 'explicit', 0, true)
    })
    await waitView('a', 'explicit')
    const coreReady = await snapshot(),
      core = coreReady.sources.find((r) => r.app === 'a' && r.name === 'core')
    assert(
      core.factory === 'core' &&
        core.state.status === 'ready' &&
        core.demand.visibleViews === 1,
      'A framework-neutral public Core handle works directly with normal Vue Source and View',
      core
    )
    await page.evaluate(() =>
      window.__legacySource.mountSource('a', 'explicit', false)
    )
    await page.waitForFunction(
      () => {
        const r = window.__legacySource
          .snapshot()
          .native.sources.find((r) => r.app === 'a' && r.name === 'core')
        return r.state.status === 'absent' && r.demand.pendingFrames === 0
      },
      null,
      { timeout: 15000 }
    )
    await quiescentA()
    assert(
      (await pixel('a', 'explicit')).alpha === 0,
      'Removing Source first clears waiting visible View pixels'
    )
    const afterRemove = await snapshot()
    assert(
      afterRemove.sources.find((r) => r.app === 'a' && r.name === 'core').state
        .status !== 'disposed',
      'Removing Source first does not dispose borrowed Core handle'
    )
    await page.evaluate(() =>
      window.__legacySource.mountSource('a', 'explicit', true)
    )
    await waitView('a', 'explicit')
    assert(
      (await snapshot()).sources.find((r) => r.app === 'a' && r.name === 'core')
        .state.generation > core.state.generation,
      'Source remount against waiting View takes a fresh real producer generation'
    )
    await page.evaluate(() => window.__legacySource.disposeHandle('a', 'core'))
    await page.waitForFunction(
      () => {
        const r = window.__legacySource
          .snapshot()
          .native.sources.find((r) => r.app === 'a' && r.name === 'core')
        return (
          r.state.status === 'disposed' &&
          r.demand.visibleViews === 0 &&
          r.demand.pendingFrames === 0
        )
      },
      null,
      { timeout: 15000 }
    )
    await quiescentA()
    assert(
      (await pixel('a', 'explicit')).alpha === 0,
      'Caller terminal disposal clears View and retires renderer without stale frame publication'
    )
    out.final = await snapshot()
    assert(
      out.final.pendingRAF.length === 0,
      'All native producer generations and mirror paths leave no pending RAF after demand retirement'
    )
    out.pass = true
    return out
  } catch (error) {
    out.failure = String(error)
    try {
      out.atFailure = await snapshot()
    } catch {}
    throw Error(String(error) + '\nPARTIAL_EVIDENCE=' + JSON.stringify(out))
  } finally {
    await page.evaluate(() => {
      window.__sourceReentryProbe?.stop?.()
      window.__legacySource?.disarmReentrant()
      delete window.__sourceReentryProbe
    })
    await page.setViewportSize({ width: 1440, height: 1000 })
  }
}

export async function qualifyFramerEditorContracts(page, options = {}) {
  const timeoutMs = options.timeoutMs ?? 30000
  const report = {
    schemaVersion: 1,
    status: 'failed',
    scope: 'local-product-export-boundary',
    checks: [],
    failures: [],
    originals: [],
    ownership: {
      openOwnedPages: 0,
      pendingAcquisitions: 0,
      pendingOperations: 0,
      cleanupStatus: 'pending',
    },
    limitations: [
      'Local product postMessage receiver applies real producer controls to the public renderer; it is not the Framer editor consumer.',
    ],
    host: {
      status: 'unavailable',
      reason:
        'No authorized running Framer editor/plugin host is available; real framer.addComponentInstance and document insertion were not exercised.',
    },
  }
  let tab
  let acquiring
  let closed = false
  const errors = []
  let expectedInvalid = false
  const pending = new Set()
  const check = async (name, passed, evidence) => {
    const outcome = { name, passed, evidence }
    report.checks.push(outcome)
    if (options.onOutcome) await bounded(() => options.onOutcome(outcome))
    if (!passed) throw Error(name + ': ' + JSON.stringify(evidence))
  }
  async function bounded(action, cleanup = false) {
    if (!cleanup && options.signal?.aborted)
      throw options.signal.reason ?? Error('Aborted')
    let timer, abort
    const operation = Promise.resolve().then(action)
    pending.add(operation)
    operation.finally(() => pending.delete(operation)).catch(() => {})
    try {
      return await Promise.race([
        operation,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(Error('Framer operation deadline exceeded')),
            timeoutMs
          )
          if (!cleanup && options.signal) {
            abort = () => reject(options.signal.reason ?? Error('Aborted'))
            options.signal.addEventListener('abort', abort, { once: true })
          }
        }),
      ])
    } finally {
      clearTimeout(timer)
      if (abort) options.signal.removeEventListener('abort', abort)
    }
  }
  const snapshot = () =>
    bounded(() => tab.evaluate(() => window.editorRendererFixture?.snapshot()))
  const messages = () =>
    bounded(async () =>
      JSON.parse(await tab.getByTestId('framer-messages').textContent())
    )
  async function exportControls() {
    const before = await snapshot()
    const previous = await messages()
    const sequence = previous.at(-1)?.sequence ?? 0
    await bounded(() =>
      tab
        .getByRole('button', { name: 'Export Framer controls', exact: true })
        .click()
    )
    await bounded(() =>
      tab.waitForFunction(
        (sequence) => {
          const messages = JSON.parse(
            document.querySelector('[data-testid="framer-messages"]')
              .textContent
          )
          return messages.at(-1)?.sequence > sequence
        },
        sequence,
        { timeout: timeoutMs }
      )
    )
    await bounded(() =>
      tab.waitForFunction(
        (frame) => {
          const renderer = window.editorRendererFixture
          renderer?.invalidate()
          const value = renderer?.snapshot()
          return (
            value?.completedFrames > frame + 2 &&
            value.backend === 'webgl2' &&
            value.width > 0 &&
            value.height > 0 &&
            value.actualTime !== null
          )
        },
        before?.completedFrames ?? 0,
        { timeout: timeoutMs }
      )
    )
    const observation = await snapshot()
    if (observation.errors.length) throw Error(observation.errors.join('; '))
    const entries = await messages()
    const exported = entries.at(-1)
    if (
      exported.origin !== new URL(options.baseURL).origin ||
      exported.source !== 'same-window'
    )
      throw Error('Unattributed product message')
    return { ...exported, observation }
  }
  async function capture(label) {
    const bytes = await bounded(() =>
      tab.getByTestId('framer-preview').screenshot({
        type: 'png',
        timeout: timeoutMs,
        ...(options.captureDirectory
          ? { path: options.captureDirectory + '/framer-' + label + '.png' }
          : {}),
      })
    )
    if (bytes.length > 4 * 1024 * 1024)
      throw Error('Framer capture exceeds 4 MiB evidence budget')
    return bytes
  }
  try {
    if (!options.baseURL) throw Error('options.baseURL is required')
    report.ownership.pendingAcquisitions++
    acquiring = page
      .context()
      .newPage()
      .then(async (created) => {
        report.ownership.pendingAcquisitions--
        if (closed) {
          await created.close()
          return null
        }
        report.ownership.openOwnedPages++
        return created
      })
    tab = await bounded(() => acquiring)
    tab.setDefaultTimeout(timeoutMs)
    tab.on('pageerror', (error) => {
      if (errors.length < 32)
        errors.push({
          expectedInvalid,
          message: String(error.message).slice(0, 1000),
        })
    })
    await bounded(() =>
      tab.goto(options.baseURL, {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      })
    )
    const presetSelect = tab.getByRole('combobox', {
      name: 'Framer preset',
      exact: true,
    })
    const count = await bounded(() => presetSelect.locator('option').count())
    await check('Ten real product presets available', count === 10, { count })
    for (let index = 0; index < count; index++) {
      await bounded(() => presetSelect.selectOption(String(index)))
      const exported = await exportControls()
      const payload = exported.payload
      await check(
        'Preset ' + index + ' exports and renders',
        payload.message === 'ADD_TO_CANVAS' &&
          typeof payload.color1 === 'string',
        exported
      )
      report.originals.push({ case: 'preset-' + index, ...exported })
    }
    await bounded(() =>
      tab
        .getByRole('combobox', { name: 'Framer input mode', exact: true })
        .selectOption('url')
    )
    const input = tab.getByRole('textbox', { name: 'Framer URL', exact: true })
    const url =
      'https://shadergradient.co/customize?animate=off&type=plane&color1=%23ff0000&color2=%23ff0000&color3=%23ff0000&uTime=0&uSpeed=0&positionX=0&rotationY=-15&cAzimuthAngle=0&uStrength=0&uDensity=-1&wireframe=false'
    await bounded(() => input.fill(url))
    const red = await exportControls()
    await check(
      'Legacy URL types and grouped controls preserved',
      red.payload.color1 === '#ff0000' &&
        red.payload.uTime === 0 &&
        red.payload.uSpeed === 0 &&
        red.payload.position.positionX === 0 &&
        red.payload.rotation.rotationY === -15 &&
        red.payload.cameraAngle.cAzimuthAngle === 0 &&
        red.payload.noise.uDensity === -1 &&
        red.payload.wireframe === false,
      red
    )
    const redBytes = await capture('red')
    await bounded(() => input.fill(url.replaceAll('%23ff0000', '%230000ff')))
    const blue = await exportControls()
    const blueBytes = await capture('blue')
    await check(
      'Exported colors causally change native preview',
      !redBytes.equals(blueBytes) &&
        red.observation.actualTime === blue.observation.actualTime,
      {
        red: red.observation,
        blue: blue.observation,
        redBytes: redBytes.length,
        blueBytes: blueBytes.length,
      }
    )
    report.originals.push(
      { case: 'url-red', ...red },
      { case: 'url-blue', ...blue }
    )
    const beforeEmpty = await messages()
    await bounded(() => input.fill(''))
    await bounded(() =>
      tab
        .getByRole('button', { name: 'Export Framer controls', exact: true })
        .click()
    )
    await bounded(() => tab.waitForTimeout(150))
    await check(
      'Empty URL exports nothing',
      JSON.stringify(await messages()) === JSON.stringify(beforeEmpty),
      {
        variant: await bounded(() =>
          tab
            .getByRole('button', {
              name: 'Export Framer controls',
              exact: true,
            })
            .getAttribute('data-variant')
        ),
      }
    )
    expectedInvalid = true
    await bounded(() => input.fill('not a URL'))
    await bounded(() =>
      tab
        .getByRole('button', { name: 'Export Framer controls', exact: true })
        .click()
    )
    await bounded(() => tab.waitForTimeout(150))
    await check(
      'Invalid URL retains throwing legacy contract without export',
      errors.some(
        (error) => error.expectedInvalid && /URL/i.test(error.message)
      ) && JSON.stringify(await messages()) === JSON.stringify(beforeEmpty),
      { errors }
    )
    await check(
      'No unexpected renderer or page failures',
      !errors.some((error) => !error.expectedInvalid),
      { errors }
    )
    report.status = 'passed'
  } catch (error) {
    report.failures.push(String(error?.stack ?? error).slice(0, 6000))
  } finally {
    closed = true
    try {
      if (tab) await bounded(() => tab.close(), true)
      if (tab?.isClosed()) report.ownership.openOwnedPages = 0
      if (acquiring) await bounded(() => acquiring, true)
      report.ownership.cleanupStatus =
        report.ownership.openOwnedPages === 0 &&
        report.ownership.pendingAcquisitions === 0
          ? 'complete'
          : 'incomplete'
    } catch (error) {
      report.ownership.cleanupStatus = 'incomplete'
      report.failures.push('Cleanup: ' + String(error).slice(0, 1000))
    } finally {
      if (pending.size) {
        let drainTimer
        try {
          await Promise.race([
            Promise.allSettled([...pending]),
            new Promise((resolve) => {
              drainTimer = setTimeout(resolve, Math.min(timeoutMs, 5000))
            }),
          ])
        } finally {
          clearTimeout(drainTimer)
        }
      }
      report.ownership.pendingOperations = pending.size
      if (pending.size) report.ownership.cleanupStatus = 'incomplete'
    }
    if (report.ownership.cleanupStatus !== 'complete') report.status = 'failed'
  }
  return report
}

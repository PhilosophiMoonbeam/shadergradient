// Parent-run against the independently installed public-root packed consumer.
// No imports, browser work, or SDK access occurs before this function is called.
export async function qualifyLegacyVueOwnership(page, options = {}) {
  const timeoutMs = options.timeoutMs ?? 30000
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000)
    throw new Error('timeoutMs must be between 1 and 120000')
  const key = '__legacyVueOwnership_' + Math.random().toString(36).slice(2)
  const report = {
    qualification: 'shadergradient-od5.5.1',
    status: 'running',
    setup: {
      url: options.url ?? page.url(),
      execution:
        'Serial real packed Vue public-root fixture; no mocked assets or renderer',
      observation:
        'Fixture nativeContext, public object callbacks, forwarded GL/fetch/disposal methods, synchronous gradientCanvas subscriptions',
      timeoutMs,
    },
    cases: [],
    limitations: [
      'Nonblank output, a physical material, and linked shaders are not clear-transmission/refraction acceptance.',
      'Tres 5.9 exposes no selected-render-function getter through this fixture; render-path evidence is stable actual renderer.render identity plus successful native host-scene screen calls, not a private manager inspection.',
      'Late-publication observation covers real forwarded HDR body consumption and three subsequent browser frame boundaries, not an unbounded future guarantee.',
    ],
    console: [],
    pageErrors: [],
    cleanup: [],
  }
  let consoleCount = 0
  let pageErrorCount = 0
  let installed = false
  let failure
  const consoleListener = (message) => {
    if (message.type() !== 'error' && message.type() !== 'warning') return
    consoleCount++
    if (report.console.length < 40)
      report.console.push({
        type: message.type(),
        text: message.text().slice(0, 1600),
      })
  }
  const pageErrorListener = (error) => {
    pageErrorCount++
    if (report.pageErrors.length < 20)
      report.pageErrors.push(String(error?.message ?? error).slice(0, 1600))
  }
  const assert = (condition, message) => {
    if (!condition) throw new Error(message)
  }
  const call = (operation, argument) =>
    page.evaluate(
      ({ key, operation, argument }) => {
        const state = window[key]
        if (!state)
          throw new Error('Qualification observation storage is missing')
        return state[operation](argument)
      },
      { key, operation, argument }
    )
  const wait = async (condition, label) => {
    try {
      const handle = await page.waitForFunction(
        ({ key, condition }) => {
          const state = window[key]
          return state && state.ready(condition)
        },
        { key, condition },
        { timeout: timeoutMs, polling: 'raf' }
      )
      await handle.dispose()
      const evidence = await call('sample')
      assert(
        !evidence.unexpectedErrors.length,
        label +
          ': actual fixture error: ' +
          JSON.stringify(evidence.unexpectedErrors)
      )
      assert(
        pageErrorCount === 0,
        label + ': browser pageerror; see partial report'
      )
      return evidence
    } catch (error) {
      let boundary
      try {
        boundary = await call('sample')
      } catch (sampleError) {
        boundary = { observationError: String(sampleError) }
      }
      report.cases.push({
        name: label,
        status: 'failed-boundary',
        evidence: boundary,
      })
      throw new Error(label + ': ' + error.message)
    }
  }
  const fixtureCall = (operation, ...args) =>
    page.evaluate(
      ({ operation, args }) => {
        const api = window.__legacy
        if (!api || typeof api[operation] !== 'function')
          throw new Error(
            'Fixture requires window.__legacy.' + operation + '()'
          )
        return api[operation](...args)
      },
      { operation, args }
    )

  async function install() {
    const fixtureReady = await page.waitForFunction(
      () => Boolean(window.__legacy),
      null,
      { timeout: timeoutMs, polling: 'raf' }
    )
    await fixtureReady.dispose()
    await page.evaluate(
      ({ key }) => {
        const api = window.__legacy
        for (const name of [
          'snapshot',
          'resetMetrics',
          'set',
          'setMode',
          'invalidate',
          'removeGradient',
          'restoreGradient',
          'replaceEnvironment',
          'setOpaqueColor',
          'holdHDR',
          'releaseHDR',
          'teardown',
        ]) {
          if (typeof api[name] !== 'function')
            throw new Error('Fixture API extension required: ' + name)
        }
        if (window[key]) throw new Error('Qualification storage collision')
        const state = {
          api,
          restores: [],
          drawRestores: [],
          bodyRestores: new Set(),
          loan: null,
          unsubscribe: [],
          immediate: null,
          states: [],
          frames: 0,
          lastFrame: null,
          copyCanvas: null,
          errorFloor: 0,
          terminal: false,
          afterTerminalFrames: 0,
          afterTerminalReady: 0,
          stateCount: 0,
          teardownStarted: false,
          afterTeardownFrames: 0,
          afterTeardownReady: 0,
          disposeCalls: 0,
          forceLossCalls: 0,
          drawCalls: 0,
          activeDraw: null,
          gradientDraw: null,
          siblingDraws: {},
          linkedFailures: [],
          fetches: [],
          fetchStarted: 0,
          fetchConsumed: 0,
          envEvents: [],
          envListeners: [],
          baseline: null,
          pixels: null,
          renderer: null,
          scene: null,
          camera: null,
          controls: null,
          renderMethod: null,
          hooked: new WeakSet(),
          ids: new WeakMap(),
          nextID: 0,
        }
        window[key] = state
        const id = (object) => {
          if (!object || !['object', 'function'].includes(typeof object))
            return null
          if (!state.ids.has(object)) state.ids.set(object, ++state.nextID)
          return state.ids.get(object)
        }
        const replace = (target, name, replacement, list) => {
          const own = Object.getOwnPropertyDescriptor(target, name)
          const original = target[name]
          const wrapped = replacement(original)
          Object.defineProperty(target, name, {
            configurable: own?.configurable ?? true,
            enumerable: own?.enumerable ?? false,
            writable: own && 'writable' in own ? own.writable : true,
            value: wrapped,
          })
          const restore = () => {
            if (target[name] !== wrapped)
              throw new Error(
                'Observed method changed before restoration: ' + name
              )
            if (own) Object.defineProperty(target, name, own)
            else Reflect.deleteProperty(target, name)
          }
          list.push(restore)
        }
        const pixelSummary = (bytes, width, height) => {
          let hash = 2166136261,
            nonzeroRGB = 0,
            opaque = 0,
            different = 0
          let min = 255,
            max = 0
          const first = [bytes[0], bytes[1], bytes[2], bytes[3]]
          for (let offset = 0; offset < bytes.length; offset += 4) {
            if (bytes[offset] || bytes[offset + 1] || bytes[offset + 2])
              nonzeroRGB++
            if (bytes[offset + 3] === 255) opaque++
            if (
              bytes[offset] !== first[0] ||
              bytes[offset + 1] !== first[1] ||
              bytes[offset + 2] !== first[2] ||
              bytes[offset + 3] !== first[3]
            )
              different++
            for (let channel = 0; channel < 4; channel++) {
              const value = bytes[offset + channel]
              hash = Math.imul(hash ^ value, 16777619)
              if (channel < 3) {
                min = Math.min(min, value)
                max = Math.max(max, value)
              }
            }
          }
          return {
            width,
            height,
            hash: (hash >>> 0).toString(16),
            pixels: width * height,
            nonzeroRGB,
            opaque,
            differentFromFirst: different,
            rgbRange: [min, max],
          }
        }
        const readMain = () => {
          const context = api.nativeContext
          if (!context?.renderer)
            throw new Error('Fixture nativeContext renderer unavailable')
          const gl = context.renderer.getContext()
          const width = gl.drawingBufferWidth,
            height = gl.drawingBufferHeight
          if (!(width > 0 && height > 0))
            throw new Error('Actual drawing buffer has zero size')
          const bytes = new Uint8Array(width * height * 4)
          gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
          return {
            bytes,
            summary: {
              ...pixelSummary(bytes, width, height),
              glError: gl.getError(),
            },
          }
        }
        state.watchEnvironment = () => {
          const texture = api.nativeContext?.scene.environment
          if (!texture || state.envEvents.some((row) => row.id === id(texture)))
            return
          const row = { id: id(texture), uuid: texture.uuid, disposeEvents: 0 }
          const listener = () => {
            row.disposeEvents++
          }
          texture.addEventListener('dispose', listener)
          state.envEvents.push(row)
          state.envListeners.push(() =>
            texture.removeEventListener('dispose', listener)
          )
        }
        const hookObject = (object, gradient) => {
          if (!object?.isMesh || state.hooked.has(object)) return
          state.hooked.add(object)
          replace(
            object,
            'onBeforeRender',
            (original) =>
              function (...args) {
                const result = original.apply(this, args)
                state.activeDraw = { object: this, nativeDraws: 0 }
                return result
              },
            state.drawRestores
          )
          replace(
            object,
            'onAfterRender',
            (original) =>
              function (...args) {
                try {
                  const [renderer, scene, camera, geometry, material] = args
                  const gl = renderer.getContext()
                  const program = gl.getParameter(gl.CURRENT_PROGRAM)
                  const linked = program
                    ? Boolean(gl.getProgramParameter(program, gl.LINK_STATUS))
                    : false
                  const draw = {
                    mesh: id(this),
                    material: id(material),
                    geometry: id(geometry),
                    scene: id(scene),
                    camera: id(camera),
                    program: id(program),
                    linked,
                    nativeDraws:
                      state.activeDraw?.object === this
                        ? state.activeDraw.nativeDraws
                        : 0,
                    cacheKey: String(material.customProgramCacheKey()).slice(
                      0,
                      180
                    ),
                    geometryType: geometry.type,
                    vertices: geometry.attributes.position?.count,
                    uTime: material.userData?.uTime?.value ?? null,
                    roughness: material.roughness ?? null,
                  }
                  if (!linked && state.linkedFailures.length < 8)
                    state.linkedFailures.push({
                      ...draw,
                      log: program
                        ? gl.getProgramInfoLog(program)
                        : 'No current program',
                    })
                  if (gradient) state.gradientDraw = draw
                  else
                    state.siblingDraws[this.name] =
                      (state.siblingDraws[this.name] ?? 0) + draw.nativeDraws
                  return original.apply(this, args)
                } finally {
                  state.activeDraw = null
                }
              },
            state.drawRestores
          )
        }
        state.bindNative = () => {
          const context = api.nativeContext
          if (!context?.renderer || !context.scene || !context.camera)
            throw new Error(
              'Fixture nativeContext must expose actual scene/renderer/camera/controls; regenerate legacy-smoke consumer'
            )
          if (state.renderer) {
            if (state.renderer !== context.renderer)
              throw new Error('Canvas changed without awaited teardown')
            return
          }
          state.renderer = context.renderer
          state.scene = context.scene
          const gl = context.renderer.getContext()
          for (const method of [
            'drawArrays',
            'drawElements',
            'drawArraysInstanced',
            'drawElementsInstanced',
          ]) {
            if (typeof gl[method] !== 'function') continue
            replace(
              gl,
              method,
              (original) =>
                function (...args) {
                  state.drawCalls++
                  if (state.activeDraw) state.activeDraw.nativeDraws++
                  return original.apply(this, args)
                },
              state.drawRestores
            )
          }
          replace(
            context.renderer,
            'dispose',
            (original) =>
              function (...args) {
                state.disposeCalls++
                return original.apply(this, args)
              },
            state.restores
          )
          replace(
            context.renderer,
            'forceContextLoss',
            (original) =>
              function (...args) {
                state.forceLossCalls++
                return original.apply(this, args)
              },
            state.restores
          )
          state.renderMethod = context.renderer.render
          state.watchEnvironment()
          state.hookMeshes()
        }
        state.hookMeshes = () => {
          const context = api.nativeContext
          if (!context) return
          const gradient = context.scene.getObjectByName('shadergradient-mesh')
          hookObject(gradient, true)
          const siblings = context.scene.getObjectByName(
            'fixture-foreign-sibling'
          )
          siblings?.traverse((object) => hookObject(object, false))
        }
        state.bindLoan = () => {
          const loan = api.adapter?.loan
          if (
            !loan ||
            typeof loan.subscribeState !== 'function' ||
            typeof loan.subscribeFinalFrame !== 'function'
          )
            throw new Error(
              'Fixture SDKCanvas ref.gradientCanvas subscription boundary missing'
            )
          state.loan = loan
          let subscribing = true
          state.unsubscribe.push(
            loan.subscribeState((value) => {
              const row = {
                status: value.status,
                generation: value.generation,
                code: value.error?.code ?? null,
                duringSubscribe: subscribing,
              }
              state.stateCount++
              if (state.states.length < 80) state.states.push(row)
              if (subscribing) state.immediate = { ...row }
              if (state.terminal && value.status === 'ready')
                state.afterTerminalReady++
              if (state.teardownStarted && value.status === 'ready')
                state.afterTeardownReady++
              if (value.status === 'disposed') state.terminal = true
            })
          )
          subscribing = false
          state.unsubscribe.push(
            loan.subscribeFinalFrame((frame) => {
              state.frames++
              if (state.terminal) state.afterTerminalFrames++
              if (state.teardownStarted) state.afterTeardownFrames++
              // Consume this loan synchronously; retain neither frame nor borrowed canvas.
              const canvas = (state.copyCanvas ??=
                document.createElement('canvas'))
              if (canvas.width !== frame.bufferWidth)
                canvas.width = frame.bufferWidth
              if (canvas.height !== frame.bufferHeight)
                canvas.height = frame.bufferHeight
              const context = canvas.getContext('2d', {
                willReadFrequently: true,
              })
              if (!context)
                throw new Error(
                  'Actual synchronous loan-copy 2D context unavailable'
                )
              context.clearRect(0, 0, canvas.width, canvas.height)
              context.drawImage(frame.canvas, 0, 0)
              const pixels = context.getImageData(
                0,
                0,
                canvas.width,
                canvas.height
              ).data
              state.lastFrame = {
                generation: frame.generation,
                sequence: frame.sequence,
                width: frame.width,
                height: frame.height,
                dpr: frame.dpr,
                bufferWidth: frame.bufferWidth,
                bufferHeight: frame.bufferHeight,
                actualWidth: frame.canvas.width,
                actualHeight: frame.canvas.height,
                sameNativeCanvas:
                  frame.canvas === api.nativeContext?.renderer.domElement,
                synchronousCopy: pixelSummary(
                  pixels,
                  canvas.width,
                  canvas.height
                ),
              }
            })
          )
        }
        // Forward real fixture fetches and actual response body reads, including held HDRs.
        const fetchBefore = window.fetch
        const fetchWrapped = async function (...args) {
          const input = args[0]
          const url =
            typeof input === 'string' ? input : input?.url ?? String(input)
          if (!/\.hdr(?:[?#]|$)/i.test(url))
            return fetchBefore.apply(this, args)
          const row = {
            url,
            response: null,
            consumed: false,
            bytes: null,
            error: null,
          }
          state.fetchStarted++
          if (state.fetches.length < 20) state.fetches.push(row)
          try {
            const response = await fetchBefore.apply(this, args)
            row.response = {
              status: response.status,
              ok: response.ok,
              url: response.url,
            }
            const consumed = (bytes) => {
              row.bytes = bytes
              if (row.consumed) return
              row.consumed = true
              state.fetchConsumed++
            }
            // Current FileLoader forwards the original body's reader into a new
            // Response, so observing only this Response.arrayBuffer misses it.
            const body = response.body
            if (body) {
              const ownReader = Object.getOwnPropertyDescriptor(
                body,
                'getReader'
              )
              const getReader = body.getReader
              const wrappedReader = function (...readerArgs) {
                const reader = getReader.apply(this, readerArgs)
                const ownRead = Object.getOwnPropertyDescriptor(reader, 'read')
                const read = reader.read
                let bytes = 0
                const restoreRead = () => {
                  if (reader.read === wrappedRead) {
                    if (ownRead) Object.defineProperty(reader, 'read', ownRead)
                    else Reflect.deleteProperty(reader, 'read')
                  }
                  state.bodyRestores.delete(restoreRead)
                }
                const wrappedRead = async function (...readArgs) {
                  try {
                    const result = await read.apply(this, readArgs)
                    if (result.done) {
                      consumed(bytes)
                      restoreRead()
                    } else bytes += result.value.byteLength
                    return result
                  } catch (error) {
                    row.error = String(error)
                    restoreRead()
                    throw error
                  }
                }
                Object.defineProperty(reader, 'read', {
                  configurable: true,
                  writable: true,
                  value: wrappedRead,
                })
                state.bodyRestores.add(restoreRead)
                return reader
              }
              const restoreReader = () => {
                if (body.getReader === wrappedReader) {
                  if (ownReader)
                    Object.defineProperty(body, 'getReader', ownReader)
                  else Reflect.deleteProperty(body, 'getReader')
                }
                state.bodyRestores.delete(restoreReader)
              }
              Object.defineProperty(body, 'getReader', {
                configurable: true,
                writable: true,
                value: wrappedReader,
              })
              state.bodyRestores.add(restoreReader)
            }
            const own = Object.getOwnPropertyDescriptor(response, 'arrayBuffer')
            const original = response.arrayBuffer
            const restore = () => {
              if (response.arrayBuffer === wrapped) {
                if (own) Object.defineProperty(response, 'arrayBuffer', own)
                else Reflect.deleteProperty(response, 'arrayBuffer')
              }
              state.bodyRestores.delete(restore)
            }
            const wrapped = async function (...bodyArgs) {
              try {
                const bytes = await original.apply(this, bodyArgs)
                consumed(bytes.byteLength)
                return bytes
              } catch (error) {
                row.error = String(error)
                throw error
              } finally {
                restore()
              }
            }
            Object.defineProperty(response, 'arrayBuffer', {
              configurable: true,
              writable: true,
              value: wrapped,
            })
            state.bodyRestores.add(restore)
            return response
          } catch (error) {
            row.error = String(error)
            throw error
          }
        }
        window.fetch = fetchWrapped
        let fetchStopped = false
        state.stopFetch = () => {
          if (fetchStopped) return
          if (window.fetch === fetchWrapped) window.fetch = fetchBefore
          else if (window.fetch !== fetchBefore)
            throw new Error('Fetch observation changed before restoration')
          fetchStopped = true
        }
        const unexpectedErrors = (snapshot) =>
          snapshot.errors.slice(state.errorFloor)
        state.sample = () => {
          const snapshot = api.snapshot()
          const context = api.nativeContext
          const gradientMeshes = []
          context?.scene.traverse((object) => {
            if (object.name !== 'shadergradient-mesh') return
            let visible = true
            for (let parent = object; parent; parent = parent.parent)
              visible &&= parent.visible
            gradientMeshes.push({
              mesh: id(object),
              material: id(object.material),
              geometry: id(object.geometry),
              parent: id(object.parent),
              visible,
            })
          })
          return {
            cell: snapshot.cell,
            requested: {
              host: snapshot.requested.host,
              mode: snapshot.requested.mode,
              present: snapshot.requested.present,
              duplicateManaged: api.model.duplicateManaged ?? null,
              revision: snapshot.requested.revision,
            },
            gradientMeshCount: gradientMeshes.length,
            gradientMeshes: gradientMeshes.slice(0, 8),
            observed: snapshot.observed,
            counters: snapshot.counters,
            fixtureHandoff: {
              immediateState: snapshot.handoff.immediateState,
              state: snapshot.handoff.state,
              lastLoan: snapshot.handoff.lastLoan,
              states: snapshot.handoff.states.slice(-16),
            },
            loan: {
              immediate: state.immediate,
              state: state.loan
                ? {
                    status: state.loan.state.status,
                    generation: state.loan.state.generation,
                  }
                : null,
              frames: state.frames,
              lastFrame: state.lastFrame,
              states: state.states.slice(-24),
              stateCount: state.stateCount,
              terminal: state.terminal,
              afterTerminalFrames: state.afterTerminalFrames,
              afterTerminalReady: state.afterTerminalReady,
              afterTeardownFrames: state.afterTeardownFrames,
              afterTeardownReady: state.afterTeardownReady,
            },
            native: {
              drawCalls: state.drawCalls,
              gradientDraw: state.gradientDraw,
              siblingDraws: { ...state.siblingDraws },
              linkedFailures: state.linkedFailures.slice(),
              renderMethodStable:
                context?.renderer.render === state.renderMethod,
              disposeCalls: state.disposeCalls,
              forceLossCalls: state.forceLossCalls,
            },
            contexts: snapshot.contexts,
            environments: state.envEvents.map((row) => ({ ...row })),
            loads: snapshot.loads.slice(-12),
            fetches: state.fetches.map((row) => ({ ...row })),
            fetchStarted: state.fetchStarted,
            fetchConsumed: state.fetchConsumed,
            finalRenderEvents: snapshot.renderEvents.slice(-4),
            completionEvents: snapshot.selectedCompletionEvents.slice(-2),
            resourceEvents: snapshot.resourceEvents.slice(-24),
            errors: snapshot.errors.slice(-12),
            unexpectedErrors: unexpectedErrors(snapshot).slice(-12),
            stopped: snapshot.stopped,
          }
        }
        state.ready = (condition) => {
          const snapshot = api.snapshot()
          if (condition.kind === 'body-consumed')
            return state.fetchConsumed > condition.after
          if (condition.kind === 'fetch-settled')
            return state.fetches.every(
              (fetch) =>
                fetch.consumed || fetch.error || fetch.response?.ok === false
            )
          if (unexpectedErrors(snapshot).length) return true
          const context = api.nativeContext
          if (!context) return false
          state.hookMeshes()
          const counters = snapshot.counters
          const mesh = context.scene.getObjectByName('shadergradient-mesh')
          if (condition.kind === 'native')
            return Boolean(context.renderer && context.camera)
          if (condition.kind === 'loan')
            return Boolean(
              state.frames > (condition.after ?? 0) &&
                state.lastFrame?.generation === state.loan?.state.generation &&
                state.loan?.state.status === 'ready'
            )
          if (condition.kind === 'variant')
            return Boolean(
              state.frames > condition.after &&
                state.gradientDraw?.cacheKey === condition.variant &&
                state.gradientDraw.nativeDraws > 0 &&
                state.gradientDraw.material === id(mesh?.material) &&
                state.gradientDraw.linked &&
                state.gradientDraw.uTime === condition.time &&
                state.loan?.state.status === 'ready' &&
                state.lastFrame?.generation === state.loan?.state.generation
            )
          if (condition.kind === 'host')
            return Boolean(
              counters.hostFrames > condition.frames &&
                counters.screenCalls > condition.screen &&
                counters.nativeCalls > condition.native &&
                (condition.present === undefined ||
                  Boolean(mesh) === condition.present) &&
                (condition.present !== true ||
                  (state.gradientDraw?.mesh === id(mesh) &&
                    state.gradientDraw.nativeDraws > 0 &&
                    state.gradientDraw.linked))
            )
          if (condition.kind === 'missing-context')
            return snapshot.errors
              .slice(state.errorFloor)
              .some((error) => error.code === 'missing-context')
          if (condition.kind === 'held-hdr')
            return snapshot.loads.some(
              (load) =>
                load.held &&
                load.response?.ok &&
                !load.released &&
                !load.completed
            )
          return false
        }
        state.reset = () => {
          api.resetMetrics()
          state.drawCalls = 0
          state.gradientDraw = null
          state.siblingDraws = {}
          state.linkedFailures.length = 0
        }
        state.capturePixels = (save) => {
          const frame = readMain()
          let delta = null
          if (
            state.pixels &&
            state.pixels.bytes.length === frame.bytes.length
          ) {
            let changed = 0,
              sum = 0
            for (let index = 0; index < frame.bytes.length; index += 4) {
              let pixelChanged = false
              for (let channel = 0; channel < 3; channel++) {
                const difference = Math.abs(
                  frame.bytes[index + channel] -
                    state.pixels.bytes[index + channel]
                )
                sum += difference
                if (difference > 3) pixelChanged = true
              }
              if (pixelChanged) changed++
            }
            delta = {
              changedPixels: changed,
              meanAbsoluteRGB: sum / ((frame.bytes.length / 4) * 3),
            }
          }
          if (save) state.pixels = frame
          return { ...frame.summary, delta }
        }
        state.captureBaseline = () => {
          const context = api.nativeContext
          const siblings = context.scene.getObjectByName(
            'fixture-foreign-sibling'
          )
          state.baseline = {
            scene: context.scene,
            renderer: context.renderer,
            camera: context.camera,
            environment: context.scene.environment,
            controls: context.controls,
            rendererRender: context.renderer.render,
            position: context.camera.position.toArray(),
            quaternion: context.camera.quaternion.toArray(),
            projection: context.camera.projectionMatrix.elements.slice(),
            siblings,
            children: siblings.children.slice(),
          }
          return state.compareBaseline()
        }
        state.compareBaseline = () => {
          const context = api.nativeContext,
            before = state.baseline
          const close = (left, right) =>
            left.length === right.length &&
            left.every((value, index) => Math.abs(value - right[index]) < 1e-10)
          const siblings = context.scene.getObjectByName(
            'fixture-foreign-sibling'
          )
          return {
            scene: context.scene === before.scene,
            renderer: context.renderer === before.renderer,
            camera: context.camera === before.camera,
            environment: context.scene.environment === before.environment,
            controls:
              context.controls === before.controls && Boolean(context.controls),
            renderMethod: context.renderer.render === before.rendererRender,
            position: close(context.camera.position.toArray(), before.position),
            quaternion: close(
              context.camera.quaternion.toArray(),
              before.quaternion
            ),
            projection: close(
              context.camera.projectionMatrix.elements,
              before.projection
            ),
            sibling:
              siblings === before.siblings && siblings.parent === context.scene,
            siblingChildren:
              Boolean(siblings) &&
              siblings.children.length === before.children.length &&
              siblings.children.every(
                (child, index) => child === before.children[index]
              ),
          }
        }
        state.acceptTypedError = (code) => {
          const snapshot = api.snapshot()
          const errors = snapshot.errors.slice(state.errorFloor)
          if (errors.length !== 1 || errors[0].code !== code)
            throw new Error(
              'Expected exactly one typed ' +
                code +
                ', observed ' +
                JSON.stringify(errors)
            )
          state.errorFloor = snapshot.errors.length
          return errors
        }
        state.detachDraw = () => {
          const errors = []
          for (const restore of state.drawRestores.splice(0).reverse()) {
            try {
              restore()
            } catch (error) {
              errors.push(String(error))
            }
          }
          if (errors.length)
            throw new Error(
              'Draw observation restoration: ' + JSON.stringify(errors)
            )
        }
        state.frameBoundaries = async () => {
          for (let frame = 0; frame < 3; frame++)
            await new Promise((resolve) => requestAnimationFrame(resolve))
        }
        state.retire = async () => {
          const before = state.sample()
          state.teardownStarted = true
          await api.teardown()
          return before
        }
        state.cleanup = () => {
          const errors = []
          const attempt = (fn) => {
            try {
              fn()
            } catch (error) {
              errors.push(String(error))
            }
          }
          attempt(state.detachDraw)
          attempt(state.stopFetch)
          for (const restore of state.bodyRestores) attempt(restore)
          for (const unsubscribe of state.unsubscribe.splice(0))
            attempt(unsubscribe)
          for (const restore of state.restores.splice(0).reverse())
            attempt(restore)
          for (const off of state.envListeners.splice(0)) attempt(off)
          if (state.copyCanvas)
            state.copyCanvas.width = state.copyCanvas.height = 0
          state.copyCanvas = null
          state.pixels = state.baseline = state.loan = null
          Reflect.deleteProperty(window, key)
          return { storageRemoved: !window[key], errors }
        }
      },
      { key }
    )
    installed = true
    await wait({ kind: 'native' }, 'Actual public nativeContext initialization')
    await call('bindNative')
  }

  async function retire(label, owned, heldBodyAfter) {
    if (!installed) return
    await call('detachDraw')
    // Restore our fetch layer first so the fixture can restore its own layer.
    await call('stopFetch')
    const before = await call('retire')
    if (heldBodyAfter !== undefined)
      await wait(
        { kind: 'body-consumed', after: heldBodyAfter },
        label + ' actual HDR body completion'
      )
    await call('frameBoundaries')
    const after = await call('sample')
    report.cases.push({
      name: label,
      status: 'observed',
      before,
      after,
      attribution: owned
        ? 'SDK-owned Canvas teardown'
        : 'Foreign TresCanvas own eventual teardown; not gradient removal',
    })
    try {
      assert(after.stopped, label + ': fixture teardown did not finish')
      assert(
        after.contexts.length === 1 && after.contexts[0].detached,
        label + ': actual native context did not detach exactly once'
      )
      if (owned) {
        assert(
          after.native.disposeCalls === 1 &&
            after.contexts[0].disposeCalls === 1,
          label + ': actual owned renderer must be disposed exactly once'
        )
        assert(
          after.native.forceLossCalls <= 1 &&
            after.contexts[0].forceContextLossCalls <= 1,
          label + ': renderer context was force-lost more than once'
        )
        assert(
          after.loan.state?.status === 'disposed' && after.loan.terminal,
          label + ': actual source loan state is not terminal disposed'
        )
        assert(
          after.loan.frames === before.loan.frames &&
            after.loan.afterTerminalFrames === 0 &&
            after.loan.afterTerminalReady === 0 &&
            after.loan.afterTeardownFrames === 0 &&
            after.loan.afterTeardownReady === 0,
          label +
            ': completed loan or ready publication occurred during/after teardown'
        )
        const disposed = after.loan.states.findIndex(
          (state) => state.status === 'disposed'
        )
        assert(
          disposed >= 0 &&
            after.loan.states
              .slice(disposed + 1)
              .every((state) => state.status === 'disposed'),
          label + ': state publication resumed after disposed'
        )
      }
      assert(
        !after.unexpectedErrors.length,
        label + ': unexpected fixture errors'
      )
    } finally {
      report.cleanup.push({ name: label, ...(await call('cleanup')) })
      installed = false
    }
  }

  const navigate = async (host) => {
    assert(!installed, 'Await fixture teardown before navigating')
    await page.evaluate(async () => {
      if (window.__legacy && !window.__legacy.snapshot().stopped)
        await window.__legacy.teardown()
    })
    const url = new URL(options.url ?? report.setup.url)
    url.searchParams.set('host', host)
    url.searchParams.delete('preset')
    await page.goto(url.href, {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    })
    await install()
  }
  const hostProgress = (evidence, present) => ({
    kind: 'host',
    present,
    frames: evidence.counters.hostFrames,
    screen: evidence.counters.screenCalls,
    native: evidence.counters.nativeCalls,
  })
  const assertHost = (evidence, comparison, label) => {
    assert(
      Object.values(comparison).every(Boolean),
      label + ': borrowed host mutation ' + JSON.stringify(comparison)
    )
    assert(
      evidence.native.disposeCalls === 0 &&
        evidence.native.forceLossCalls === 0 &&
        evidence.contexts.every(
          (context) =>
            context.disposeCalls === 0 && context.forceContextLossCalls === 0
        ),
      label + ': Gradient retired a foreign renderer'
    )
    assert(
      evidence.environments.every(
        (environment) => environment.disposeEvents === 0
      ),
      label + ': SDK disposed an actual foreign environment'
    )
    assert(!evidence.observed.contextLost, label + ': foreign context lost')
    assert(
      evidence.native.renderMethodStable &&
        evidence.finalRenderEvents.some(
          (event) =>
            event.success &&
            event.hostScene &&
            event.screen &&
            event.nativeDraws > 0
        ),
      label + ': actual native host-scene screen render path did not survive'
    )
  }

  page.on('console', consoleListener)
  page.on('pageerror', pageErrorListener)
  try {
    if (options.url && page.url() !== options.url) await navigate('owned')
    else await install()
    let initial = await call('sample')
    assert(
      initial.cell.kind === 'vue',
      'This qualification requires the packed Vue fixture'
    )
    assert(
      ['180', '186'].includes(String(initial.cell.observedThreeRevision)),
      'Run the declared Vue lower/current public-root Three180/186 cells'
    )
    if (options.expectedRevision !== undefined)
      assert(
        String(initial.cell.observedThreeRevision) ===
          String(options.expectedRevision),
        'Actual Three revision differs from the parent-selected cell'
      )
    assert(
      initial.requested.host === 'owned' &&
        initial.requested.mode === 'omitted',
      'Start at the unmodified default owned Canvas fixture (or pass options.url)'
    )
    await call('bindLoan')
    await fixtureCall('invalidate')
    initial = await wait(
      { kind: 'loan', after: 0 },
      'Owned omitted-mode synchronous final loan'
    )
    report.setup.cell = initial.cell
    const defaultPixels = await call('capturePixels', false)
    report.cases.push({
      name: 'Owned Canvas default omitted mode',
      status: 'observed',
      evidence: initial,
      pixels: defaultPixels,
    })
    assert(
      initial.native.gradientDraw?.linked &&
        initial.native.gradientDraw.nativeDraws > 0 &&
        initial.counters.nativeCalls > 0 &&
        defaultPixels.glError === 0 &&
        defaultPixels.nonzeroRGB > 0 &&
        defaultPixels.differentFromFirst > 0,
      'Default owned Canvas lacks linked actual gradient native draws/nonblank completed pixels'
    )
    assert(
      initial.loan.immediate?.duringSubscribe &&
        initial.fixtureHandoff.immediateState,
      'gradientCanvas subscribeState must synchronously publish actual immediate state'
    )
    assert(
      initial.loan.lastFrame.sameNativeCanvas &&
        initial.loan.lastFrame.sequence > 0,
      'Final loan did not borrow the actual native renderer canvas'
    )

    const neutral = {
      control: 'props',
      urlString: '',
      shader: 'defaults',
      type: 'plane',
      animate: 'off',
      uTime: 4.5,
      uSpeed: 0.3,
      uStrength: 0.4,
      uDensity: 1.1,
      uFrequency: 5.5,
      uAmplitude: 1.4,
      loop: 'off',
      loopDuration: 5,
      range: 'disabled',
      rangeStart: 0,
      rangeEnd: 40,
      positionX: 0,
      positionY: 0,
      positionZ: 0,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      color1: '#ff5005',
      color2: '#dbba95',
      color3: '#d0bce1',
      reflection: 0.1,
      wireframe: false,
      cAzimuthAngle: 0,
      cPolarAngle: 90,
      cDistance: 8,
      cameraZoom: 4,
      smoothTime: 0,
      enableTransition: false,
      zoomOut: false,
      lightType: '3d',
      brightness: 1.2,
      envPreset: 'city',
      grain: 'off',
      grainBlending: 0,
      toggleAxis: false,
    }
    report.setup.neutral = neutral
    for (const shader of ['defaults', 'positionMix', 'cosmic', 'glass']) {
      for (const type of ['plane', 'sphere', 'waterPlane']) {
        await call('reset')
        const before = await call('sample')
        await fixtureCall('set', {
          ...neutral,
          shader,
          type,
          reflection: shader === 'glass' ? 0.92 : 0.1,
          lightType: shader === 'glass' ? 'env' : '3d',
        })
        await fixtureCall('invalidate')
        const evidence = await wait(
          {
            kind: 'variant',
            variant: shader + ':' + type,
            time: neutral.uTime,
            after: before.loan.frames,
          },
          'Owned variant ' + shader + ':' + type
        )
        const pixels = await call('capturePixels', false)
        report.cases.push({
          name: 'Owned variant ' + shader + ':' + type,
          status: 'observed',
          evidence,
          pixels,
        })
        const draw = evidence.native.gradientDraw
        assert(
          draw.linked &&
            draw.nativeDraws > 0 &&
            evidence.counters.nativeCalls > 0,
          'Variant lacks actual gradient native draw with linked current GL program'
        )
        assert(
          !evidence.native.linkedFailures.length &&
            evidence.observed.shaderPrograms.every(
              (program) =>
                program.linked === true &&
                program.diagnostics?.runnable !== false
            ),
          'Actual shader link/diagnostics failure in ' + shader + ':' + type
        )
        assert(
          draw.geometryType ===
            (type === 'sphere' ? 'IcosahedronGeometry' : 'PlaneGeometry') &&
            draw.vertices > 0,
          'Actual variant geometry does not match the selected public geometry'
        )
        assert(
          type !== 'waterPlane' || draw.vertices === 193 * 193,
          'Actual waterPlane lacks the expected subdivided native geometry'
        )
        assert(
          draw.uTime === 4.5,
          'Paused actual variant uniform did not retain fixed uTime'
        )
        assert(
          shader !== 'glass' || Math.abs(draw.roughness - 0.08) < 1e-10,
          'Explicit glass reflection .92 did not reach actual material roughness'
        )
        assert(
          shader !== 'glass' ||
            (evidence.observed.environment !== null &&
              evidence.fetches.some(
                (fetch) =>
                  fetch.response?.ok &&
                  fetch.consumed &&
                  fetch.bytes > 0 &&
                  /city\.hdr(?:[?#]|$)/.test(fetch.url)
              )),
          'Glass source loan became ready without an actual installed environment and consumed real city HDR bytes'
        )
        const loan = evidence.loan.lastFrame
        assert(
          loan.sameNativeCanvas &&
            loan.generation === evidence.loan.state.generation &&
            loan.bufferWidth === loan.actualWidth &&
            loan.bufferHeight === loan.actualHeight &&
            Math.abs(loan.bufferWidth - loan.width * loan.dpr) <= 1 &&
            Math.abs(loan.bufferHeight - loan.height * loan.dpr) <= 1,
          'Actual synchronous final loan generation/buffer metadata mismatch'
        )
        assert(
          pixels.glError === 0 &&
            pixels.nonzeroRGB > 0 &&
            pixels.differentFromFirst > 0 &&
            loan.synchronousCopy.nonzeroRGB > 0 &&
            loan.synchronousCopy.differentFromFirst > 0,
          'Actual native/loan final pixels are blank or uniform'
        )
      }
    }
    const duplicateAPI = await page.evaluate(
      () => typeof window.__legacy.setDuplicateManaged === 'function'
    )
    if (!duplicateAPI) {
      report.cases.push({
        name: 'Duplicate SDK-managed gradients',
        status: 'prerequisite-failure',
        required:
          'Regenerate the Vue fixture with window.__legacy.setDuplicateManaged(enabled): second actual managed ShaderGradient sibling under the SAME owned SDK Canvas/scene, stable distinct keys, model.duplicateManaged, and no Canvas remount.',
      })
      throw new Error(
        'Duplicate-managed qualification requires actual fixture setDuplicateManaged(enabled); no pass is claimed'
      )
    }
    await fixtureCall('set', neutral)
    let incumbent = await call('sample')
    await fixtureCall('invalidate')
    incumbent = await wait(
      {
        kind: 'variant',
        variant: 'defaults:plane',
        time: 4.5,
        after: incumbent.loan.frames,
      },
      'Owned incumbent before duplicate managed insertion'
    )
    let duplicateEvidence
    let duplicateErrors
    try {
      await fixtureCall('setDuplicateManaged', true)
      const duplicateReady = await page.waitForFunction(
        ({ key }) => window[key].sample().unexpectedErrors.length > 0,
        { key },
        { timeout: timeoutMs, polling: 'raf' }
      )
      await duplicateReady.dispose()
      duplicateErrors = await call('acceptTypedError', 'duplicate-managed')
      await fixtureCall('invalidate')
      duplicateEvidence = await wait(
        { kind: 'loan', after: incumbent.loan.frames },
        'Owned incumbent final loan while duplicate managed is rejected'
      )
      report.cases.push({
        name: 'Duplicate SDK-managed gradient rejection',
        status: 'observed',
        before: incumbent,
        errors: duplicateErrors,
        after: duplicateEvidence,
      })
      for (const property of [
        'scene',
        'renderer',
        'camera',
        'environment',
        'controls',
        'mesh',
      ])
        assert(
          duplicateEvidence.observed[property] === incumbent.observed[property],
          'Duplicate managed insertion replaced incumbent actual ' + property
        )
      assert(
        duplicateEvidence.observed.geometry.id ===
          incumbent.observed.geometry.id &&
          duplicateEvidence.observed.material.id ===
            incumbent.observed.material.id &&
          duplicateEvidence.loan.state.generation ===
            incumbent.loan.state.generation &&
          duplicateEvidence.loan.lastFrame.sequence >
            incumbent.loan.lastFrame.sequence,
        'Duplicate managed rejection replaced incumbent resources/generation or stopped actual final loans'
      )
      assert(
        duplicateEvidence.native.gradientDraw?.nativeDraws > 0 &&
          duplicateEvidence.native.gradientDraw.linked &&
          duplicateEvidence.gradientMeshes.filter((mesh) => mesh.visible)
            .length === 1 &&
          duplicateEvidence.native.disposeCalls === 0 &&
          duplicateEvidence.native.forceLossCalls === 0,
        'Duplicate managed rejection failed to preserve exactly one actual visible native incumbent pipeline'
      )
    } finally {
      await fixtureCall('setDuplicateManaged', false)
    }
    await fixtureCall('invalidate')
    const duplicateRemoved = await wait(
      { kind: 'loan', after: duplicateEvidence.loan.frames },
      'Owned incumbent survives duplicate contender removal'
    )
    report.cases.push({
      name: 'Duplicate contender removal preserves incumbent',
      status: 'observed',
      evidence: duplicateRemoved,
    })
    assert(
      duplicateRemoved.gradientMeshCount === 1 &&
        duplicateRemoved.observed.mesh === incumbent.observed.mesh &&
        duplicateRemoved.observed.material.id ===
          incumbent.observed.material.id &&
        duplicateRemoved.observed.geometry.id ===
          incumbent.observed.geometry.id,
      'Removing duplicate contender removed/replaced the actual incumbent'
    )
    await retire('Owned Canvas variants teardown', true)

    await navigate('foreign')
    await fixtureCall('set', neutral)
    await fixtureCall('removeGradient')
    let evidence = await call('sample')
    await fixtureCall('invalidate')
    evidence = await wait(
      hostProgress(evidence, false),
      'Foreign host initial gradient removal'
    )
    await fixtureCall('replaceEnvironment')
    await call('watchEnvironment')
    await fixtureCall('invalidate')
    evidence = await wait(
      hostProgress(evidence, false),
      'Foreign actual replacement environment'
    )
    const baseline = await call('captureBaseline')
    const siblingBefore = await call('capturePixels', true)
    await fixtureCall('setOpaqueColor', 0, '#f4d123')
    evidence = await wait(
      hostProgress(evidence, false),
      'Foreign sibling causal native output'
    )
    const siblingAfter = await call('capturePixels', false)
    report.cases.push({
      name: 'Foreign native host baseline and causal sibling output',
      status: 'observed',
      evidence,
      baseline,
      pixels: { before: siblingBefore, after: siblingAfter },
    })
    assert(
      siblingBefore.glError === 0 &&
        siblingAfter.glError === 0 &&
        siblingAfter.delta?.changedPixels > 0 &&
        siblingAfter.delta.meanAbsoluteRGB > 0 &&
        Object.values(evidence.native.siblingDraws).some((draws) => draws > 0),
      'Foreign siblings have no causal real native pixel/draw output'
    )
    assertHost(evidence, await call('compareBaseline'), 'Foreign baseline')
    await call('reset')
    evidence = await call('sample')
    await fixtureCall('restoreGradient')
    evidence = await wait(
      hostProgress(evidence, true),
      'Foreign omitted mode insertion'
    )
    let comparison = await call('compareBaseline')
    report.cases.push({
      name: 'Foreign omitted mode is mesh-only external',
      status: 'observed',
      evidence,
      comparison,
    })
    assertHost(evidence, comparison, 'Foreign omitted insertion')
    assert(
      evidence.observed.meshVisible &&
        evidence.native.gradientDraw?.nativeDraws > 0,
      'Foreign omitted mode failed to draw the actual gradient mesh'
    )
    await fixtureCall('removeGradient')
    evidence = await wait(
      hostProgress(evidence, false),
      'Foreign omitted mode removal'
    )
    comparison = await call('compareBaseline')
    report.cases.push({
      name: 'Foreign gradient removal preserves host',
      status: 'observed',
      evidence,
      comparison,
    })
    assertHost(evidence, comparison, 'Foreign gradient removal')
    const afterRemovalPixels = await call('capturePixels', false)
    assert(
      afterRemovalPixels.nonzeroRGB > 0 &&
        afterRemovalPixels.differentFromFirst > 0,
      'Foreign sibling frame disappeared after gradient removal'
    )

    // Test rejection on insertion, not merely a requested mode label change.
    await fixtureCall('setMode', 'managed')
    await fixtureCall('restoreGradient')
    let managedBoundary
    try {
      const handle = await page.waitForFunction(
        ({ key }) => window[key].ready({ kind: 'missing-context' }),
        { key },
        { timeout: timeoutMs, polling: 'raf' }
      )
      await handle.dispose()
      const errors = await call('acceptTypedError', 'missing-context')
      evidence = await call('sample')
      await fixtureCall('invalidate')
      evidence = await wait(
        hostProgress(evidence),
        'Foreign rejected-managed host progress'
      )
      comparison = await call('compareBaseline')
      managedBoundary = {
        name: 'Foreign explicit managed rejection',
        status: 'observed',
        errors,
        evidence,
        comparison,
      }
      report.cases.push(managedBoundary)
      assertHost(evidence, comparison, 'Foreign managed rejection')
    } finally {
      // The rejected mode must not poison a subsequent omitted/external mount.
      await fixtureCall('removeGradient')
      await fixtureCall('setMode', 'omitted')
      await fixtureCall('restoreGradient')
    }
    const rejectedMountedMesh = evidence.observed.mesh
    evidence = await wait(
      hostProgress(evidence, true),
      'Foreign omitted external resumes after rejection'
    )
    comparison = await call('compareBaseline')
    report.cases.push({
      name: 'Foreign omitted external resumes after rejection',
      status: 'observed',
      evidence,
      comparison,
    })
    assertHost(evidence, comparison, 'Foreign resumed omitted mode')
    assert(
      evidence.observed.meshVisible &&
        evidence.native.gradientDraw?.nativeDraws > 0,
      'Omitted external mode did not resume actual gradient output'
    )
    await retire('Foreign TresCanvas eventual own teardown', false)
    if (rejectedMountedMesh !== null) {
      managedBoundary.status = 'failed-boundary'
      managedBoundary.boundary =
        'Typed missing-context was emitted, but a shadergradient-mesh remained mounted; hiding its parent is not the required no-mounted-gradient rejection.'
    }

    await navigate('owned')
    await call('bindLoan')
    await fixtureCall('set', neutral)
    await fixtureCall('invalidate')
    evidence = await wait(
      { kind: 'loan', after: 0 },
      'Owned fresh source loan before held HDR'
    )
    const consumedBefore = evidence.fetchConsumed
    await fixtureCall('holdHDR')
    await fixtureCall('set', {
      ...neutral,
      lightType: 'env',
      envPreset: 'dawn',
    })
    evidence = await wait(
      { kind: 'held-hdr' },
      'Owned real forwarded HDR completion held'
    )
    report.cases.push({
      name: 'Owned actual HDR pending at teardown',
      status: 'observed',
      evidence,
    })
    assert(
      evidence.loan.state.status === 'initialized',
      'Pending actual HDR failed to gate the source loan ready state'
    )
    await retire(
      'Owned Canvas pending-HDR teardown and late completion',
      true,
      consumedBefore
    )

    assert(!managedBoundary?.boundary, managedBoundary?.boundary)
    assert(pageErrorCount === 0, 'Actual browser pageerrors occurred')
    report.status = 'passed'
  } catch (error) {
    failure = error
    report.status = 'failed'
    try {
      if (installed)
        report.cases.push({
          name: 'Failure boundary',
          status: 'failed',
          evidence: await call('sample'),
        })
    } catch (sampleError) {
      report.cleanup.push({
        name: 'Failure evidence',
        error: String(sampleError),
      })
    }
  } finally {
    if (installed) {
      try {
        await call('detachDraw')
        await call('stopFetch')
        await call('retire')
        const settled = await page.waitForFunction(
          ({ key }) => window[key].ready({ kind: 'fetch-settled' }),
          { key },
          { timeout: timeoutMs, polling: 'raf' }
        )
        await settled.dispose()
        await call('frameBoundaries')
        report.cleanup.push({
          name: 'Failure fixture awaited teardown',
          evidence: await call('sample'),
        })
      } catch (error) {
        report.cleanup.push({
          name: 'Failure fixture teardown',
          error: String(error),
        })
        failure ??= error
      } finally {
        try {
          report.cleanup.push({
            name: 'Failure observation restoration',
            ...(await call('cleanup')),
          })
        } catch (error) {
          report.cleanup.push({
            name: 'Failure observation restoration',
            error: String(error),
          })
          failure ??= error
        }
        installed = false
      }
    }
    try {
      const remaining = await page.evaluate(
        async ({ key }) => {
          const api = window.__legacy
          if (!api || typeof api.teardown !== 'function')
            return { available: false }
          if (api.snapshot().stopped) return { alreadyStopped: true }
          const state = window[key]
          state?.detachDraw?.()
          state?.stopFetch?.()
          await api.teardown()
          return { emergencyTeardownAwaited: true }
        },
        { key }
      )
      if (!remaining.alreadyStopped)
        report.cleanup.push({
          name: 'Setup-boundary fixture retirement',
          ...remaining,
        })
    } catch (error) {
      report.cleanup.push({
        name: 'Setup-boundary fixture retirement',
        error: String(error),
      })
      failure ??= error
    }
    page.off('console', consoleListener)
    page.off('pageerror', pageErrorListener)
    report.consoleCount = consoleCount
    report.pageErrorCount = pageErrorCount
    if (
      report.cleanup.some(
        (entry) =>
          entry.error || entry.errors?.length || entry.storageRemoved === false
      )
    )
      failure ??= new Error(
        'Qualification cleanup did not complete; see partial report'
      )
  }
  if (failure) {
    report.status = 'failed'
    const error = new Error(
      'Legacy Vue ownership qualification: ' +
        failure.message +
        '\nPARTIAL_REPORT=' +
        JSON.stringify(report)
    )
    error.evidence = report
    throw error
  }
  return report
}

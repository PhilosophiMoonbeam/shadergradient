// Parent-run only. The exported function is deliberately self-contained for CLI .toString().
export async function qualifyCanonicalSilhouettes(page, options = {}) {
  const kernelURL = options.kernelURL ?? 'http://127.0.0.1:5193/'
  const legacyURL = options.legacyURL ?? 'http://127.0.0.1:5194/'
  const timeoutMs = options.timeoutMs ?? 20000
  const observation = options.observation ?? 'alpha'
  if (!['alpha', 'opaque-keyed'].includes(observation))
    throw new Error('Unsupported silhouette observation: ' + observation)
  const requestedTypes = options.types ?? ['sphere', 'plane', 'waterPlane']
  if (
    !Array.isArray(requestedTypes) ||
    requestedTypes.length === 0 ||
    requestedTypes.some(
      (type) => !['sphere', 'plane', 'waterPlane'].includes(type)
    ) ||
    new Set(requestedTypes).size !== requestedTypes.length
  )
    throw new Error(
      'Silhouette types must be a nonempty unique subset of sphere, plane, waterPlane'
    )
  const caseTypes = Object.freeze(requestedTypes.slice())
  const artifactDirectory =
    options.artifactDirectory ??
    '.playwright-cli/canonical-silhouettes-' + Date.now()
  const freeze = (value) => {
    if (value && typeof value === 'object') {
      Object.values(value).forEach(freeze)
      Object.freeze(value)
    }
    return value
  }
  // Frozen before either canvas is captured. These are not output-calibrated tolerances.
  const policy = freeze({
    revision: 'canonical-silhouette-diagnostic-3',
    viewport: { width: 640, height: 480, dpr: 1 },
    phase: 2.5,
    cameraIntrinsics: { fov: 45, aspect: 4 / 3, near: 0.01, far: 1000 },
    projectionRule: {
      xyw: 'Compare native X/Y/W rows directly, unchanged.',
      depth:
        'Common WebGL: full matrix equality. Native WebGPU vs WebGL: z_gpu=.5*z_gl+.5*w_gl, same physical near/far. Analytic equivalence only; no matrix or image mutation.',
      coordinateSystems: {
        WebGLCoordinateSystem: 2000,
        WebGPUCoordinateSystem: 2001,
      },
      sources: [
        'https://github.com/mrdoob/three.js/blob/r186/src/cameras/Camera.js',
        'https://github.com/mrdoob/three.js/blob/r169/src/cameras/Camera.js',
        'https://github.com/mrdoob/three.js/blob/r186/src/constants.js',
      ],
    },
    framing:
      'Pre-capture revision3: source-derived fixture constraint fixes sphere distance14/zoom4; planes distance16/zoom1 reveal their full outlines. No measurements or tolerance changes; not preset replacement or post-capture alignment.',
    alphaThreshold: 128,
    minimumIoU: 0.995,
    rationale:
      'Only raster-edge antialiasing/backend precision; not deformation or framing differences.',
    matrixTolerance: 0.000001,
    adjustments:
      'None: no resampling, alignment, crop, exposure, material replacement, or shape adjustment.',
    rgb:
      observation === 'opaque-keyed'
        ? 'Frozen complementary-key RGB difference is the companion optical-outline observation; shading identity is not required.'
        : 'Diagnostic only; displaced eye-vector lighting correction is not geometry permission.',
    ...(observation === 'opaque-keyed'
      ? {
          opticalObservation: {
            policyId: 'physical-transmission-keyed-outline-v1',
            basis:
              'Companion to the original failed physical-glass alpha admission; original alpha128 results are not reclassified or replaced.',
            scope:
              'Only three glass geometries; real RGB optical outline, not shading identity or physical-refraction acceptance.',
            backgroundsLinearRGB: [
              [0, 1, 0],
              [1, 0, 1],
            ],
            clearAlpha: 1,
            environment:
              'Genuine decoded city HDR unchanged; only fixture-owned opaque siblings hidden.',
            decodedSelectedHDR: {
              asset: 'city.hdr',
              width: 1024,
              height: 512,
              channels: 4,
              arrayType: 'Uint16Array',
              textureType: 1016,
              format: 1023,
              admission:
                'Before freezing baseline UUID, require the actual scene.environment DataTexture to contain the known decoded HalfFloat RGBA city raster; legacy also requires its actual completed successful city HDR fetch.',
            },
            mask: 'Union of actual pixels differing by more than 1 in any RGB channel from actual same-frame four identical opaque corner witnesses, over both complementary renders.',
            rgbDifferenceThreshold: 1,
            maximumCornerWitnessVariation: 0,
            minimumIoU: 0.995,
            boundary:
              'Complete outlines strictly inside original 640x480 raster; unchanged admitted matrices, uniforms, topology, phase, materials, and environment across both renders.',
            forbidden: [
              'Material/opacity/transmission/geometry/deformation changes',
              'Alpha-threshold tuning',
              'Resampling/alignment/crop/gamma/exposure/shader hooks/source-derived masks',
              'Claiming original failed alpha passed',
            ],
          },
        }
      : {}),
    inputs: {
      animate: 'off',
      uTime: 2.5,
      grain: 'off',
      grainBlending: 0,
      enableTransition: false,
      smoothTime: 0,
      loop: 'off',
      loopDuration: 5,
      range: 'disabled',
      rangeStart: 0,
      rangeEnd: 40,
      toggleAxis: false,
      positionX: 0,
      positionY: 0,
      positionZ: 0,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      cAzimuthAngle: 0,
      cPolarAngle: 90,
      cDistance: 16,
      cameraZoom: 4,
      zoomOut: false,
      wireframe: false,
      uAmplitude: 1.4,
      uDensity: 1.1,
      uStrength: 0.3,
      uFrequency: 5.5,
      uSpeed: 0.3,
      color1: '#ff5005',
      color2: '#dbba95',
      color3: '#d0bce1',
      brightness: 1.2,
      envPreset: 'city',
    },
    cases: ['defaults', 'positionMix', 'cosmic', 'glass'].flatMap((shader) =>
      ['sphere', 'plane', 'waterPlane'].map((type) => ({
        shader,
        type,
        lightType: shader === 'glass' ? 'env' : '3d',
        reflection: shader === 'glass' ? 0.92 : 0.1,
        actualCamera: {
          distance: type === 'sphere' ? 14 : 16,
          zoom: type === 'sphere' ? 4 : 1,
        },
      }))
    ),
  })
  // Transmission alpha is optical response, not opaque geometric coverage.
  // Original failed glass-alpha captures stay in evidence; glass requires the
  // separately frozen opaque-keyed observation, not a re-pinned alpha threshold.
  const selectedCases = (
    observation === 'opaque-keyed'
      ? policy.cases.filter((cell) => cell.shader === 'glass')
      : policy.cases.filter((cell) => cell.shader !== 'glass')
  ).filter((cell) => caseTypes.includes(cell.type))
  const report = {
    ok: false,
    policy,
    kernelURL,
    legacyURL,
    cases: [],
    failures: [],
    cleanup: [],
    selectedTypes: caseTypes,
    requiredCompanionObservation:
      observation === 'alpha'
        ? 'Three physical glass geometries require opaque-keyed qualification.'
        : 'Nine opaque shader/geometry pairs require alpha qualification.',
    ...(observation === 'opaque-keyed'
      ? {
          observation,
          originalAlphaAdmission:
            'Unchanged; this is a separate complementary optical-outline observation.',
        }
      : {}),
    qualification:
      observation === 'opaque-keyed'
        ? 'Companion actual opaque-key RGB optical outline for three glass geometries; original alpha admission remains unchanged and no physical-refraction or spectral-shading identity is claimed.'
        : 'Actual final-canvas alpha for nine opaque Core/Three and React Root r169 variants; physical glass requires its separate opaque-keyed observation.',
  }
  const originalViewport = page.viewportSize()
  let originalScroll
  let legacy
  const handles = []
  const listeners = []
  const browserErrors = []
  const fail = (message, prerequisite = false) => {
    const error = new Error(message)
    error.prerequisite = prerequisite
    throw error
  }
  const closeEnough = (a, b) =>
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every(
      (v, i) =>
        Number.isFinite(v) &&
        Number.isFinite(b[i]) &&
        Math.abs(v - b[i]) <= policy.matrixTolerance
    )
  const listen = (target, role) => {
    const handler = (error) => {
      if (browserErrors.length < 24)
        browserErrors.push({
          role,
          message: String(error.message).slice(0, 1500),
        })
    }
    target.on('pageerror', handler)
    listeners.push(() => target.off('pageerror', handler))
  }
  // The handle holds borrowed native references locally, never a global registry.
  async function borrow(target, role) {
    const handle = await target.evaluateHandle(
      ({ role, policy, timeoutMs }) => {
        const api = role === 'kernel' ? window.engineSmoke : window.__legacy
        const context = role === 'kernel' ? api : api.nativeContext
        const scene = context.scene
        const renderer = context.renderer
        const camera = context.camera
        const mesh =
          role === 'kernel'
            ? api.mesh
            : scene.getObjectByName('shadergradient-mesh')
        const viewport = document.getElementById('viewport')
        if (!scene || !renderer || !camera || !mesh || !viewport)
          throw new Error(
            'Prerequisite: public native scene/renderer/camera/gradient mesh/viewport unavailable'
          )
        const canvas = renderer.domElement
        if (!canvas || !viewport.contains(canvas))
          throw new Error(
            'Prerequisite: actual renderer canvas is not inside #viewport'
          )
        const owned =
          role === 'legacy'
            ? [scene.getObjectByName('fixture-foreign-sibling')].filter(Boolean)
            : camera.children.filter(
                (group) =>
                  group.isGroup &&
                  group.children.length === 3 &&
                  group.children.every((child) => child.isMesh)
              )
        if (owned.length !== 1)
          throw new Error(
            'Prerequisite: cannot unambiguously identify only the fixture-owned opaque sibling/backdrop'
          )
        const colorReceiver = scene.background?.isColor
          ? scene.background
          : owned[0].children.find(
              (child) => child.isMesh && child.material?.color?.isColor
            )?.material.color
        if (!colorReceiver || typeof colorReceiver.clone !== 'function')
          throw new Error(
            'Prerequisite: no genuine public Color on the scene background or identified fixture-owned opaque sibling for clear-state capture'
          )
        const clearColor = renderer.getClearColor(colorReceiver.clone()).clone()
        const original = {
          background: scene.background,
          fog: scene.fog,
          clearColor,
          clearAlpha: renderer.getClearAlpha(),
          viewportStyle: viewport.getAttribute('style'),
          settings: {
            ...(role === 'kernel'
              ? api.snapshot().settings
              : api.snapshot().requested.settings),
          },
          elapsed: role === 'kernel' ? api.snapshot().elapsed : null,
          dpr: document.getElementById('dpr')?.value,
          intrinsics: {
            fov: camera.fov,
            aspect: camera.aspect,
            near: camera.near,
            far: camera.far,
          },
        }
        const visibility = owned.map((object) => [object, object.visible])
        const drawables = []
        scene.traverse((object) => {
          if (
            !(
              object.isMesh ||
              object.isLine ||
              object.isPoints ||
              object.isSprite
            ) ||
            object === mesh
          )
            return
          let parent = object
          while (parent && !owned.includes(parent)) parent = parent.parent
          if (!parent && object.visible)
            drawables.push({ name: object.name, type: object.type })
        })
        if (drawables.length)
          throw new Error(
            'Prerequisite: unidentified visible non-gradient drawables: ' +
              JSON.stringify(drawables)
          )
        let pendingCancel
        let preparedCompletion = -1
        let retired = false
        const current = () => (role === 'kernel' ? api : api.nativeContext)
        const uniformValues = () => {
          const material = mesh.material
          const slots =
            role === 'kernel' ? api.material.uniforms : material.userData
          const names = [
            'uTime',
            'uSpeed',
            'uNoiseDensity',
            'uNoiseStrength',
            'uFrequency',
            'uAmplitude',
            'uLoadingTime',
            'uLoop',
            'uLoopDuration',
            'uIntensity',
            'uC1r',
            'uC1g',
            'uC1b',
            'uC2r',
            'uC2g',
            'uC2b',
            'uC3r',
            'uC3g',
            'uC3b',
            'uColor1',
            'uColor2',
            'uColor3',
          ]
          return Object.fromEntries(
            names.map((name) => {
              const value = slots?.[name]?.value
              return [name, value?.toArray ? value.toArray() : value ?? null]
            })
          )
        }
        const actual = () => {
          const live = current()
          if (
            live?.renderer !== renderer ||
            live?.scene !== scene ||
            live?.camera !== camera ||
            (role === 'kernel'
              ? api.mesh
              : scene.getObjectByName('shadergradient-mesh')) !== mesh
          ) {
            throw new Error(
              'Prerequisite: borrowed native identity changed during silhouette qualification'
            )
          }
          const geometry = mesh.geometry
          const state = api.snapshot()
          const environmentTexture = scene.environment
          const environmentImage = environmentTexture?.image
          const environmentData = environmentImage?.data
          const expectedHDR = policy.opticalObservation?.decodedSelectedHDR
          const cityLoad =
            role === 'legacy'
              ? state.loads
                  .filter((load) => /\/city\.hdr(?:[?#]|$)/i.test(load.url))
                  .at(-1)
              : null
          const decodedEnvironment = {
            uuid: environmentTexture?.uuid ?? null,
            isDataTexture: environmentTexture?.isDataTexture === true,
            width: environmentImage?.width ?? null,
            height: environmentImage?.height ?? null,
            arrayType: environmentData?.constructor?.name ?? null,
            dataLength: environmentData?.length ?? 0,
            textureType: environmentTexture?.type ?? null,
            format: environmentTexture?.format ?? null,
            samples: environmentData?.length
              ? [
                  0,
                  Math.floor(environmentData.length / 2),
                  environmentData.length - 4,
                ].map((offset) => ({
                  offset,
                  values: Array.from(
                    environmentData.subarray(offset, offset + 4)
                  ),
                }))
              : [],
            selectedLoad: cityLoad
              ? {
                  url: cityLoad.url,
                  response: cityLoad.response,
                  completed: cityLoad.completed ?? null,
                  failure: cityLoad.failure,
                }
              : null,
            producerStatus:
              role === 'kernel' ? state.environment?.status ?? null : null,
          }
          decodedEnvironment.ready = Boolean(
            expectedHDR &&
              decodedEnvironment.isDataTexture &&
              decodedEnvironment.width === expectedHDR.width &&
              decodedEnvironment.height === expectedHDR.height &&
              environmentData instanceof Uint16Array &&
              decodedEnvironment.dataLength ===
                expectedHDR.width * expectedHDR.height * expectedHDR.channels &&
              decodedEnvironment.textureType === expectedHDR.textureType &&
              decodedEnvironment.format === expectedHDR.format &&
              (role === 'kernel'
                ? state.environment?.status === 'ready'
                : cityLoad?.response?.ok === true &&
                  Number.isFinite(cityLoad.completed) &&
                  !cityLoad.failure)
          )
          const gl =
            typeof renderer.getContext === 'function'
              ? renderer.getContext()
              : null
          const viewportVector = camera.position.clone()
          const nativeViewport = renderer.getViewport({
            set(x, y, z, w) {
              this.x = x
              this.y = y
              this.z = z
              this.w = w
              return this
            },
            copy(v) {
              return this.set(v.x, v.y, v.z, v.w)
            },
            multiplyScalar(n) {
              this.x *= n
              this.y *= n
              this.z *= n
              this.w *= n
              return this
            },
            floor() {
              this.x = Math.floor(this.x)
              this.y = Math.floor(this.y)
              this.z = Math.floor(this.z)
              this.w = Math.floor(this.w)
              return this
            },
          })
          return {
            identities: {
              scene: scene.uuid,
              camera: camera.uuid,
              mesh: mesh.uuid,
              geometry: geometry.uuid,
              material: mesh.material.uuid,
            },
            environmentUUID: scene.environment?.uuid ?? null,
            decodedEnvironment,
            environmentState:
              role === 'kernel'
                ? state.environment
                : {
                    recentLoads: state.loads.slice(-3),
                    textureType: scene.environment?.type ?? null,
                  },
            meshWorld: mesh.matrixWorld.elements.slice(),
            cameraWorld: camera.matrixWorld.elements.slice(),
            projection: camera.projectionMatrix.elements.slice(),
            coordinateSystem: camera.coordinateSystem,
            camera: {
              position: camera.getWorldPosition(viewportVector).toArray(),
              zoom: camera.zoom,
              fov: camera.fov,
              near: camera.near,
              far: camera.far,
              aspect: camera.aspect,
            },
            intrinsics: {
              original: original.intrinsics,
              applied: policy.cameraIntrinsics,
            },
            geometry: {
              type: geometry.type,
              parameters: geometry.parameters,
              attributes: Object.fromEntries(
                ['position', 'normal', 'uv'].map((name) => [
                  name,
                  {
                    count: geometry.attributes[name]?.count ?? 0,
                    itemSize: geometry.attributes[name]?.itemSize ?? 0,
                  },
                ])
              ),
              indices: geometry.index?.count ?? 0,
              drawRange: {
                start: geometry.drawRange.start,
                count: Number.isFinite(geometry.drawRange.count)
                  ? geometry.drawRange.count
                  : 'all',
              },
            },
            uniforms: uniformValues(),
            material: {
              opacity: mesh.material.opacity,
              transparent: mesh.material.transparent,
              transmission: mesh.material.transmission,
              roughness: mesh.material.roughness,
              wireframe: mesh.material.wireframe,
              visible: mesh.material.visible,
            },
            raster: {
              width: canvas.width,
              height: canvas.height,
              cssWidth: canvas.getBoundingClientRect().width,
              cssHeight: canvas.getBoundingClientRect().height,
              dpr: renderer.getPixelRatio(),
              viewport: [
                nativeViewport.x,
                nativeViewport.y,
                nativeViewport.z,
                nativeViewport.w,
              ],
              scissorTest: renderer.getScissorTest(),
              devicePixelRatio: window.devicePixelRatio,
            },
            alpha: {
              rendererAlpha: renderer.alpha ?? null,
              contextAttributes: gl?.getContextAttributes?.() ?? null,
              clearAlpha: renderer.getClearAlpha(),
              backgroundNull: scene.background === null,
              backgroundRGB: scene.background?.isColor
                ? scene.background.toArray()
                : null,
              hiddenOwned: owned.every((object) => !object.visible),
            },
            backend:
              role === 'kernel'
                ? state.actualBackend
                : {
                    native: 'webgl2',
                    version: gl?.getParameter(gl.VERSION),
                    renderer: gl?.getParameter(gl.RENDERER),
                  },
            completed:
              role === 'kernel'
                ? {
                    sequence: state.sequence,
                    draws: state.draws,
                    source: state.source.status,
                    displayedTime: state.displayedTime,
                  }
                : {
                    ...state.counters,
                    event: state.selectedCompletionEvents.at(-1),
                  },
            shaderPrograms: gl
              ? (renderer.info.programs ?? []).slice(-12).map((program) => ({
                  linked: program.program
                    ? gl.getProgramParameter(program.program, gl.LINK_STATUS)
                    : null,
                  diagnostics: program.diagnostics
                    ? {
                        runnable: program.diagnostics.runnable,
                        programLog: String(
                          program.diagnostics.programLog ?? ''
                        ).slice(0, 2000),
                        vertexLog: String(
                          program.diagnostics.vertexShader?.log ?? ''
                        ).slice(0, 2000),
                        fragmentLog: String(
                          program.diagnostics.fragmentShader?.log ?? ''
                        ).slice(0, 2000),
                      }
                    : null,
                }))
              : [],
            errors: state.errors.slice(-8),
          }
        }
        const invalidate = () => {
          if (role === 'kernel') {
            const frameLease = api.source.requestFrame()
            return () => frameLease.release()
          }
          api.invalidate()
          return () => {}
        }
        const setOpaqueKey = (index) => {
          const linearRGB =
            policy.opticalObservation?.backgroundsLinearRGB[index]
          if (!linearRGB)
            throw new Error(
              'Prerequisite: opaque-key capture requires a frozen complementary key'
            )
          scene.background = colorReceiver.clone().setRGB(...linearRGB)
          renderer.setClearColor(
            scene.background,
            policy.opticalObservation.clearAlpha
          )
        }
        return {
          role,
          async prepare(props) {
            if (pendingCancel) pendingCancel()
            preparedCompletion =
              role === 'kernel'
                ? api.snapshot().sequence
                : api.snapshot().counters.selectedCompletions
            if (role === 'kernel') {
              api.edit(props)
              api.seek(policy.phase)
            } else {
              api.set(props)
              api.seek(policy.phase)
            }
            viewport.style.cssText +=
              ';width:640px!important;height:480px!important;min-width:640px!important;max-width:640px!important;box-sizing:content-box!important;border:0!important;padding:0!important;'
            if (role === 'kernel') {
              const dpr = document.getElementById('dpr')
              if (!dpr)
                throw new Error(
                  'Prerequisite: Kernel public DPR input unavailable'
                )
              dpr.value = '1'
              dpr.dispatchEvent(new Event('change', { bubbles: true }))
            }
            scene.background = null
            scene.fog = null
            renderer.setClearColor(0, 0)
            if (policy.opticalObservation) setOpaqueKey(0)
            owned.forEach((object) => {
              object.visible = false
            })
            Object.assign(camera, policy.cameraIntrinsics)
            camera.updateProjectionMatrix()
            invalidate()()
          },
          actual,
          completedSincePrepare() {
            const state = api.snapshot()
            return (
              (role === 'kernel'
                ? state.sequence
                : state.counters.selectedCompletions) > preparedCompletion
            )
          },
          async capture(keyIndex = null) {
            if (retired)
              throw new Error('Borrowed observation already restored')
            if (policy.opticalObservation) setOpaqueKey(keyIndex)
            let copied
            const before = api.snapshot()
            await new Promise((resolve, reject) => {
              let off = () => {}
              let releaseFrame = () => {}
              let previousRender
              let wrapper
              let done = false
              const finish = (error) => {
                if (done) return
                done = true
                clearTimeout(timer)
                off()
                releaseFrame()
                if (wrapper && renderer.render === wrapper)
                  renderer.render = previousRender
                pendingCancel = undefined
                if (error) reject(error)
                else resolve()
              }
              const copy = (source) => {
                try {
                  if (source !== canvas)
                    throw new Error(
                      'Prerequisite: completed source is not the actual renderer canvas'
                    )
                  const evidence = actual()
                  copied = document.createElement('canvas')
                  copied.width = canvas.width
                  copied.height = canvas.height
                  const context2d = copied.getContext('2d', {
                    willReadFrequently: true,
                  })
                  if (!context2d)
                    throw new Error(
                      'Prerequisite: lossless actual-canvas 2D readback unavailable'
                    )
                  context2d.drawImage(canvas, 0, 0)
                  copied.evidence = evidence
                  finish()
                } catch (error) {
                  finish(error)
                }
              }
              const timer = setTimeout(
                () =>
                  finish(
                    new Error(
                      'Prerequisite: no actual completed final canvas within bounded wait'
                    )
                  ),
                timeoutMs
              )
              pendingCancel = () =>
                finish(new Error('Capture cancelled during restoration'))
              if (role === 'kernel') {
                off = api.source.subscribeFrames((frame) => {
                  if (
                    frame.sequence > before.sequence &&
                    api.source.state.status === 'ready'
                  )
                    copy(frame.canvas)
                })
              } else {
                previousRender = renderer.render
                wrapper = function (...args) {
                  const result = previousRender.apply(this, args)
                  if (
                    args[0] === scene &&
                    args[1] === camera &&
                    renderer.getRenderTarget() === null
                  )
                    copy(canvas)
                  return result
                }
                renderer.render = wrapper
              }
              releaseFrame = invalidate()
            })
            const width = copied.width,
              height = copied.height
            const bytes = copied
              .getContext('2d')
              .getImageData(0, 0, width, height).data
            const mask = new Uint8Array(Math.ceil((width * height) / 8))
            const bounds = [width, height, -1, -1]
            const totals = [0, 0, 0]
            const alphaHistogram = [0, 0, 0, 0]
            let count = 0,
              firstInside = null,
              firstOutside = null,
              boundaryPixels = 0
            const pixel = (x, y) => ({
              x,
              y,
              rgba: Array.from(
                bytes.slice((y * width + x) * 4, (y * width + x) * 4 + 4)
              ),
            })
            const corners = [
              pixel(0, 0),
              pixel(width - 1, 0),
              pixel(0, height - 1),
              pixel(width - 1, height - 1),
            ]
            const keyRGB = corners[0].rgba.slice(0, 3)
            const expectedKeyRGB =
              policy.opticalObservation?.backgroundsLinearRGB[keyIndex]?.map(
                (value) => value * 255
              )
            const keyWitness = policy.opticalObservation
              ? {
                  index: keyIndex,
                  linearRGB:
                    policy.opticalObservation.backgroundsLinearRGB[keyIndex],
                  actualRGB: keyRGB,
                  corners,
                  valid: corners.every(
                    (corner) =>
                      corner.rgba[3] === 255 &&
                      corner.rgba
                        .slice(0, 3)
                        .every(
                          (value, channel) =>
                            value === keyRGB[channel] &&
                            value === expectedKeyRGB[channel]
                        )
                  ),
                }
              : null
            for (let i = 0; i < width * height; i++) {
              const alpha = bytes[i * 4 + 3],
                x = i % width,
                y = Math.floor(i / width)
              alphaHistogram[
                alpha === 0 ? 0 : alpha < 128 ? 1 : alpha < 255 ? 2 : 3
              ]++
              const inside = policy.opticalObservation
                ? [0, 1, 2].some(
                    (channel) =>
                      Math.abs(bytes[i * 4 + channel] - keyRGB[channel]) >
                      policy.opticalObservation.rgbDifferenceThreshold
                  )
                : alpha >= policy.alphaThreshold
              if (
                (policy.opticalObservation ? !inside : alpha === 0) &&
                !firstOutside
              )
                firstOutside = pixel(x, y)
              if (inside) {
                mask[i >> 3] |= 1 << (i & 7)
                count++
                bounds[0] = Math.min(bounds[0], x)
                bounds[1] = Math.min(bounds[1], y)
                bounds[2] = Math.max(bounds[2], x)
                bounds[3] = Math.max(bounds[3], y)
                for (let channel = 0; channel < 3; channel++)
                  totals[channel] += bytes[i * 4 + channel]
                if (!firstInside) firstInside = pixel(x, y)
                if (x === 0 || y === 0 || x === width - 1 || y === height - 1)
                  boundaryPixels++
              }
            }
            const hash = async (data) =>
              Array.from(
                new Uint8Array(await crypto.subtle.digest('SHA-256', data))
              )
                .map((v) => v.toString(16).padStart(2, '0'))
                .join('')
            const alphaWitness =
              firstOutside && count > 0 && alphaHistogram[3] > 0
                ? {
                    mesh: mesh.uuid,
                    geometry: mesh.geometry.uuid,
                    source: 'Unmodified actual final canvas',
                    outside: firstOutside,
                    inside: firstInside,
                  }
                : null
            let binary = ''
            for (let i = 0; i < mask.length; i++)
              binary += String.fromCharCode(mask[i])
            const samples = []
            for (let y = 30; y < height; y += 60)
              for (let x = 40; x < width; x += 80) samples.push(pixel(x, y))
            const result = {
              actual: copied.evidence,
              pixels: {
                width,
                height,
                rawRasterSHA256: await hash(bytes),
                maskSHA256: await hash(mask),
                count,
                bounds: count ? bounds : null,
                boundaryPixels,
                alphaHistogram: {
                  zero: alphaHistogram[0],
                  belowThreshold: alphaHistogram[1],
                  edgeAboveThreshold: alphaHistogram[2],
                  opaque: alphaHistogram[3],
                },
                corners: [
                  pixel(0, 0),
                  pixel(width - 1, 0),
                  pixel(0, height - 1),
                  pixel(width - 1, height - 1),
                ],
                center: pixel(Math.floor(width / 2), Math.floor(height / 2)),
                firstInside,
                firstOutside,
                alphaWitness,
                ...(keyWitness ? { keyWitness } : {}),
                rgbMeanInside: totals.map((total) =>
                  count ? total / count : null
                ),
                samples,
              },
              mask: btoa(binary),
            }
            copied.width = copied.height = 0
            copied = null
            return result
          },
          async restore() {
            if (retired) return { alreadyRestored: true }
            retired = true
            if (pendingCancel) pendingCancel()
            scene.background = original.background
            scene.fog = original.fog
            renderer.setClearColor(original.clearColor, original.clearAlpha)
            visibility.forEach(([object, visible]) => {
              object.visible = visible
            })
            if (original.viewportStyle === null)
              viewport.removeAttribute('style')
            else viewport.setAttribute('style', original.viewportStyle)
            if (role === 'kernel') {
              const dpr = document.getElementById('dpr')
              dpr.value = original.dpr
              dpr.dispatchEvent(new Event('change', { bubbles: true }))
              api.edit(original.settings)
              api.seek(original.elapsed)
            } else api.set(original.settings)
            Object.assign(camera, original.intrinsics)
            camera.updateProjectionMatrix()
            return {
              backgroundRestored: scene.background === original.background,
              fogRestored: scene.fog === original.fog,
              clearAlphaRestored:
                renderer.getClearAlpha() === original.clearAlpha,
              visibilityRestored: visibility.every(
                ([object, visible]) => object.visible === visible
              ),
              rendererPreserved: current()?.renderer === renderer,
            }
          },
        }
      },
      { role, policy, timeoutMs }
    )
    handles.push({ target, role, handle })
    return handle
  }
  async function settle(target, handle, cell) {
    try {
      await target.waitForFunction(
        ({ observer, cell, phase, tolerance, needsDecodedHDR }) => {
          const state = observer.actual()
          const expected = cell.actualCamera
          const p = state.camera.position
          const vertices =
            cell.type === 'sphere'
              ? 253500
              : cell.type === 'waterPlane' || cell.shader === 'glass'
              ? 37249
              : 386
          return (
            Math.abs(p[0]) <= tolerance &&
            Math.abs(p[1]) <= tolerance &&
            Math.abs(p[2] - expected.distance) <= tolerance &&
            Math.abs(state.camera.zoom - expected.zoom) <= tolerance &&
            Math.abs(state.camera.aspect - 640 / 480) <= tolerance &&
            state.raster.width === 640 &&
            state.raster.height === 480 &&
            state.raster.dpr === 1 &&
            Math.abs(state.uniforms.uTime - phase) <= tolerance &&
            Math.abs(state.uniforms.uNoiseStrength - 0.3) <= tolerance &&
            state.geometry.attributes.position.count === vertices &&
            observer.completedSincePrepare() &&
            (!needsDecodedHDR || state.decodedEnvironment.ready) &&
            (state.completed.source === undefined ||
              state.completed.source === 'ready')
          )
        },
        {
          observer: handle,
          cell,
          phase: policy.phase,
          tolerance: policy.matrixTolerance,
          needsDecodedHDR: Boolean(policy.opticalObservation),
        },
        { timeout: timeoutMs, polling: 'raf' }
      )
    } catch (error) {
      const actual = await handle.evaluate((observer) => observer.actual())
      const failure = new Error(
        'Prerequisite: public settings did not settle to actual canonical camera/time/raster or selected decoded HDR; inspect actual.decodedEnvironment: ' +
          String(error.message).slice(0, 250)
      )
      failure.prerequisite = true
      failure.actual = actual
      throw failure
    }
  }
  function admission(kernel, reference, cell) {
    const checks = []
    const check = (name, pass, prerequisite = false) =>
      checks.push({ name, pass: Boolean(pass), prerequisite })
    check(
      'actual mesh world matrix agreement',
      closeEnough(kernel.meshWorld, reference.meshWorld)
    )
    check(
      'actual neutral mesh world',
      closeEnough(
        kernel.meshWorld,
        [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
      )
    )
    check(
      'actual camera world matrix agreement',
      closeEnough(kernel.cameraWorld, reference.cameraWorld),
      true
    )
    const coordinates = policy.projectionRule.coordinateSystems
    const gpuVsGL =
      kernel.backend === 'webgpu' &&
      kernel.coordinateSystem === coordinates.WebGPUCoordinateSystem &&
      reference.coordinateSystem === coordinates.WebGLCoordinateSystem
    const commonGL =
      kernel.backend === 'webgl2' &&
      kernel.coordinateSystem === coordinates.WebGLCoordinateSystem &&
      reference.coordinateSystem === coordinates.WebGLCoordinateSystem
    check(
      'actual native backend/camera coordinate systems are supported',
      gpuVsGL || commonGL,
      true
    )
    const xyw = [0, 4, 8, 12, 1, 5, 9, 13, 3, 7, 11, 15]
    check(
      'actual projection X/Y/W rows agree without mutation',
      closeEnough(
        xyw.map((i) => kernel.projection[i]),
        xyw.map((i) => reference.projection[i])
      ),
      true
    )
    const depthRows = [2, 6, 10, 14]
    check(
      gpuVsGL
        ? 'actual native depth rows obey z_gpu=.5*z_gl+.5*w_gl'
        : 'actual common-GL full projection matrices agree',
      gpuVsGL
        ? closeEnough(
            depthRows.map((i) => kernel.projection[i]),
            depthRows.map(
              (i) =>
                0.5 * reference.projection[i] +
                0.5 * reference.projection[i + 1]
            )
          )
        : commonGL && closeEnough(kernel.projection, reference.projection),
      true
    )
    const dense = cell.type === 'waterPlane' || cell.shader === 'glass'
    const vertices = cell.type === 'sphere' ? 253500 : dense ? 37249 : 386
    const indices = cell.type === 'sphere' ? 0 : dense ? 221184 : 1152
    for (const [role, state] of [
      ['kernel', kernel],
      ['legacy', reference],
    ]) {
      if (policy.opticalObservation)
        check(
          role +
            ' actual selected city HDR decoded before baseline/key capture',
          state.decodedEnvironment.ready &&
            state.environmentUUID === state.decodedEnvironment.uuid,
          true
        )
      check(
        role + ' actual canonical geometry counts',
        state.geometry.attributes.position.count === vertices &&
          state.geometry.attributes.normal.count === vertices &&
          state.geometry.attributes.uv.count === vertices &&
          state.geometry.indices === indices
      )
      check(
        role + ' actual full raster without scissor',
        state.raster.width === 640 &&
          state.raster.height === 480 &&
          state.raster.cssWidth === 640 &&
          state.raster.cssHeight === 480 &&
          state.raster.dpr === 1 &&
          state.raster.devicePixelRatio === 1 &&
          !state.raster.scissorTest &&
          closeEnough(state.raster.viewport, [0, 0, 640, 480]),
        true
      )
      check(
        policy.opticalObservation
          ? role + ' actual opaque keyed scene setup'
          : role + ' actual transparent scene setup',
        state.alpha.hiddenOwned &&
          (policy.opticalObservation
            ? state.alpha.clearAlpha === 1 &&
              policy.opticalObservation.backgroundsLinearRGB.some((rgb) =>
                closeEnough(state.alpha.backgroundRGB, rgb)
              )
            : state.alpha.backgroundNull && state.alpha.clearAlpha === 0),
        true
      )
      check(
        role + ' actual frozen camera intrinsics',
        Math.abs(state.camera.fov - policy.cameraIntrinsics.fov) <=
          policy.matrixTolerance &&
          Math.abs(state.camera.near - policy.cameraIntrinsics.near) <=
            policy.matrixTolerance &&
          Math.abs(state.camera.far - policy.cameraIntrinsics.far) <=
            policy.matrixTolerance &&
          Math.abs(state.camera.aspect - policy.cameraIntrinsics.aspect) <=
            policy.matrixTolerance,
        true
      )
      check(role + ' actual fixed phase', state.uniforms.uTime === 2.5)
      for (const [name, value] of Object.entries({
        uSpeed: 0.3,
        uNoiseDensity: 1.1,
        uNoiseStrength: 0.3,
        uFrequency: 5.5,
        uAmplitude: 1.4,
        uLoadingTime: 1,
        uLoop: 0,
        uLoopDuration: 5,
      }))
        check(
          role + ' actual uniform ' + name,
          Number.isFinite(state.uniforms[name]) &&
            Math.abs(state.uniforms[name] - value) <= policy.matrixTolerance
        )
      check(
        role + ' actual material wireframe disabled',
        state.material.wireframe === false
      )
      check(
        role + ' no observed shader/link failure',
        state.shaderPrograms.every(
          (program) =>
            program.linked !== false && program.diagnostics?.runnable !== false
        )
      )
      check(role + ' no fixture errors', state.errors.length === 0)
      const hex = ['ff5005', 'dbba95', 'd0bce1']
      for (let i = 0; i < 3; i++) {
        let rgb = [0, 2, 4].map(
          (offset) => parseInt(hex[i].slice(offset, offset + 2), 16) / 255
        )
        const observed =
          cell.shader === 'glass'
            ? state.uniforms['uColor' + (i + 1)]
            : ['r', 'g', 'b'].map(
                (channel) => state.uniforms['uC' + (i + 1) + channel]
              )
        if (cell.shader === 'glass')
          rgb = rgb.map((v) =>
            v < 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
          )
        check(role + ' actual palette ' + (i + 1), closeEnough(observed, rgb))
      }
    }
    return checks
  }
  try {
    async function qualifyOpaqueKeyedCell(
      row,
      cell,
      kernelHandle,
      legacyHandle
    ) {
      row.observation = policy.opticalObservation.policyId
      row.rawKeyedCaptures = []
      row.screenshots = []
      const captures = { kernel: [], legacy: [] }
      const check = (name, pass, prerequisite = false) =>
        row.checks.push({ name, pass: Boolean(pass), prerequisite })
      for (
        let keyIndex = 0;
        keyIndex < policy.opticalObservation.backgroundsLinearRGB.length;
        keyIndex++
      ) {
        for (const [target, role, observer] of [
          [page, 'kernel', kernelHandle],
          [legacy, 'legacy', legacyHandle],
        ]) {
          await target.bringToFront()
          const capture = await observer.evaluate(
            (borrowed, index) => borrowed.capture(index),
            keyIndex
          )
          captures[role].push(capture)
          row.rawKeyedCaptures.push({
            role,
            keyIndex,
            actual: capture.actual,
            pixels: capture.pixels,
          })
          const baseline = row.inputs[role]
          check(
            role +
              ' key' +
              keyIndex +
              ' actual opaque four-corner witnesses match frozen key',
            capture.pixels.keyWitness?.valid &&
              Boolean(capture.pixels.firstOutside),
            true
          )
          check(
            role +
              ' key' +
              keyIndex +
              ' public scene background is the exact frozen linear RGB',
            closeEnough(
              capture.actual.alpha.backgroundRGB,
              policy.opticalObservation.backgroundsLinearRGB[keyIndex]
            ),
            true
          )
          check(
            role +
              ' key' +
              keyIndex +
              ' native geometry/material/scene/camera/mesh identities unchanged',
            Object.keys(baseline.identities).every(
              (name) =>
                baseline.identities[name] === capture.actual.identities[name]
            )
          )
          check(
            role +
              ' key' +
              keyIndex +
              ' native world/projection/raster unchanged',
            closeEnough(baseline.meshWorld, capture.actual.meshWorld) &&
              closeEnough(baseline.cameraWorld, capture.actual.cameraWorld) &&
              closeEnough(baseline.projection, capture.actual.projection) &&
              JSON.stringify(baseline.raster) ===
                JSON.stringify(capture.actual.raster)
          )
          check(
            role +
              ' key' +
              keyIndex +
              ' actual uniforms and material optics unchanged',
            JSON.stringify(baseline.uniforms) ===
              JSON.stringify(capture.actual.uniforms) &&
              JSON.stringify(baseline.material) ===
                JSON.stringify(capture.actual.material)
          )
          check(
            role + ' key' + keyIndex + ' actual environment identity preserved',
            Boolean(baseline.environmentUUID) &&
              baseline.environmentUUID === capture.actual.environmentUUID,
            true
          )
          if (artifactDirectory) {
            const path =
              artifactDirectory.replace(/\/$/, '') +
              '/' +
              cell.shader +
              '-' +
              cell.type +
              '-' +
              role +
              '-' +
              (keyIndex === 0 ? 'green' : 'magenta') +
              '.png'
            try {
              await target.locator('#viewport canvas').screenshot({
                path,
                omitBackground: true,
                animations: 'disabled',
                timeout: timeoutMs,
              })
              row.screenshots.push({
                role,
                keyIndex,
                path,
                kind: 'Original actual keyed final canvas screenshot; source raster SHA256 and actual same-frame corner witnesses retained separately.',
              })
            } catch (error) {
              row.screenshots.push({
                role,
                keyIndex,
                error: String(error.message).slice(0, 500),
              })
            }
          }
        }
        row.checks.push(
          ...admission(
            captures.kernel[keyIndex].actual,
            captures.legacy[keyIndex].actual,
            cell
          ).map((entry) => ({
            ...entry,
            name: 'key' + keyIndex + ' captured ' + entry.name,
          }))
        )
      }
      const rejectedBeforeComparison = row.checks.filter((entry) => !entry.pass)
      if (rejectedBeforeComparison.length) {
        row.status = rejectedBeforeComparison.some(
          (entry) => entry.prerequisite
        )
          ? 'prerequisite'
          : 'failed'
        report.failures.push({
          shader: cell.shader,
          type: cell.type,
          stage: 'opaque-keyed-actual-admission',
          checks: rejectedBeforeComparison.map((entry) => entry.name),
          message:
            'No outline agreement is claimed without actual frozen key witnesses and unchanged native inputs.',
        })
        return
      }
      const combined = await legacy.evaluate(
        async ({ kernel, reference }) => {
          async function unite(captures) {
            const width = captures[0].pixels.width,
              height = captures[0].pixels.height
            const mask = new Uint8Array(Math.ceil((width * height) / 8))
            for (const capture of captures) {
              if (
                capture.pixels.width !== width ||
                capture.pixels.height !== height
              )
                throw new Error(
                  'Prerequisite: keyed raster changed; no resizing is permitted'
                )
              const bytes = atob(capture.mask)
              if (bytes.length !== mask.length)
                throw new Error(
                  'Prerequisite: keyed mask raster extent changed'
                )
              for (let i = 0; i < mask.length; i++)
                mask[i] |= bytes.charCodeAt(i)
            }
            const bounds = [width, height, -1, -1]
            let count = 0,
              boundaryPixels = 0
            for (let i = 0; i < width * height; i++) {
              if (!(mask[i >> 3] & (1 << (i & 7)))) continue
              const x = i % width,
                y = Math.floor(i / width)
              count++
              bounds[0] = Math.min(bounds[0], x)
              bounds[1] = Math.min(bounds[1], y)
              bounds[2] = Math.max(bounds[2], x)
              bounds[3] = Math.max(bounds[3], y)
              if (x === 0 || y === 0 || x === width - 1 || y === height - 1)
                boundaryPixels++
            }
            const center =
              Math.floor(height / 2) * width + Math.floor(width / 2)
            const digest = new Uint8Array(
              await crypto.subtle.digest('SHA-256', mask)
            )
            return {
              mask,
              facts: {
                width,
                height,
                count,
                bounds: count ? bounds : null,
                boundaryPixels,
                centerInside: Boolean(mask[center >> 3] & (1 << (center & 7))),
                maskSHA256: Array.from(digest)
                  .map((value) => value.toString(16).padStart(2, '0'))
                  .join(''),
                derivation:
                  'Bitwise union of the two same-coordinate actual RGB-difference masks; no alignment, filtering, fill, or resampling.',
              },
            }
          }
          const a = await unite(kernel),
            b = await unite(reference)
          if (
            a.facts.width !== b.facts.width ||
            a.facts.height !== b.facts.height
          )
            throw new Error('Prerequisite: native consumer raster disagreement')
          let intersection = 0,
            union = 0,
            differingPixels = 0
          for (let i = 0; i < a.facts.width * a.facts.height; i++) {
            const l = Boolean(a.mask[i >> 3] & (1 << (i & 7)))
            const r = Boolean(b.mask[i >> 3] & (1 << (i & 7)))
            if (l && r) intersection++
            if (l || r) union++
            if (l !== r) differingPixels++
          }
          return {
            kernel: a.facts,
            legacy: b.facts,
            comparison: {
              intersection,
              union,
              differingPixels,
              iou: union ? intersection / union : null,
              method:
                'Frozen physical-transmission-keyed-outline-v1; original alpha128 diagnostic is not reclassified.',
            },
          }
        },
        { kernel: captures.kernel, reference: captures.legacy }
      )
      row.keyedUnion = { kernel: combined.kernel, legacy: combined.legacy }
      row.comparison = combined.comparison
      for (const role of ['kernel', 'legacy']) {
        check(
          role + ' complementary RGB keys actually observe center coverage',
          combined[role].count > 0 && combined[role].centerInside,
          true
        )
        check(
          role +
            ' complete keyed optical outline strictly inside original raster',
          combined[role].count > 0 && combined[role].boundaryPixels === 0
        )
      }
      check(
        'actual complementary-key union masks IoU >= frozen .995',
        combined.comparison.union > 0 &&
          combined.comparison.iou >= policy.opticalObservation.minimumIoU
      )
      const rejected = row.checks.filter((entry) => !entry.pass)
      row.status = rejected.length
        ? rejected.some((entry) => entry.prerequisite)
          ? 'prerequisite'
          : 'failed'
        : 'accepted'
      if (rejected.length)
        report.failures.push({
          shader: cell.shader,
          type: cell.type,
          stage: 'opaque-keyed-optical-comparison',
          checks: rejected.map((entry) => entry.name),
          message:
            'Companion RGB optical coverage did not meet its frozen admission/IoU policy; no original alpha success is asserted.',
        })
    }
    listen(page, 'kernel')
    originalScroll = await page.evaluate(() => ({
      x: window.scrollX,
      y: window.scrollY,
    }))
    if (originalViewport)
      await page.setViewportSize({
        width: policy.viewport.width,
        height: policy.viewport.height,
      })
    if (
      new URL(page.url()).origin !== new URL(kernelURL).origin ||
      !(await page.evaluate(
        () =>
          window.engineSmoke?.mesh && !window.engineSmoke.snapshot().disposed
      ))
    )
      await page.goto(kernelURL, {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      })
    await page
      .locator('#viewport')
      .scrollIntoViewIfNeeded({ timeout: timeoutMs })
    await page.waitForFunction(
      () =>
        window.engineSmoke?.mesh &&
        window.engineSmoke?.snapshot().source.status === 'ready',
      null,
      { timeout: timeoutMs }
    )
    legacy = await page.context().newPage()
    listen(legacy, 'legacy')
    await legacy.setViewportSize({
      width: policy.viewport.width,
      height: policy.viewport.height,
    })
    const url = new URL(legacyURL)
    url.searchParams.set('host', 'owned')
    await legacy.goto(url.href, {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    })
    await legacy.waitForFunction(
      () =>
        window.__legacy?.nativeContext?.scene.getObjectByName(
          'shadergradient-mesh'
        ) && window.__legacy.snapshot().counters.copies > 0,
      null,
      { timeout: timeoutMs }
    )
    report.legacyCell = await legacy.evaluate(
      () => window.__legacy.snapshot().cell
    )
    if (
      report.legacyCell.kind !== 'react' ||
      report.legacyCell.observedThreeRevision !== '169'
    )
      fail(
        'Prerequisite: independently installed public React Root must actually report Three r169',
        true
      )
    const kernelHandle = await borrow(page, 'kernel')
    const legacyHandle = await borrow(legacy, 'legacy')
    for (const cell of selectedCases) {
      const row = {
        shader: cell.shader,
        type: cell.type,
        status: 'unqualified',
        checks: [],
      }
      report.cases.push(row)
      try {
        const props = {
          ...policy.inputs,
          cDistance: cell.actualCamera.distance,
          cameraZoom: cell.actualCamera.zoom,
          shader: cell.shader,
          type: cell.type,
          lightType: cell.lightType,
          reflection: cell.reflection,
        }
        await kernelHandle.evaluate(
          (observer, props) => observer.prepare(props),
          props
        )
        await legacyHandle.evaluate(
          (observer, props) => observer.prepare(props),
          props
        )
        await page.bringToFront()
        await settle(page, kernelHandle, cell)
        await legacy.bringToFront()
        await settle(legacy, legacyHandle, cell)
        const [kernel, reference] = await Promise.all([
          kernelHandle.evaluate((observer) => observer.actual()),
          legacyHandle.evaluate((observer) => observer.actual()),
        ])
        row.inputs = { kernel, legacy: reference }
        row.checks = admission(kernel, reference, cell)
        if (row.checks.some((check) => !check.pass)) {
          row.status = row.checks.some(
            (check) => !check.pass && check.prerequisite
          )
            ? 'prerequisite'
            : 'failed'
          report.failures.push({
            shader: cell.shader,
            type: cell.type,
            stage: 'actual-input-admission',
            checks: row.checks
              .filter((check) => !check.pass)
              .map((check) => check.name),
          })
          continue
        }
        if (observation === 'opaque-keyed') {
          await qualifyOpaqueKeyedCell(row, cell, kernelHandle, legacyHandle)
          continue
        }
        await page.bringToFront()
        const capturedKernel = await kernelHandle.evaluate((observer) =>
          observer.capture()
        )
        await legacy.bringToFront()
        const capturedLegacy = await legacyHandle.evaluate((observer) =>
          observer.capture()
        )
        row.captures = {
          kernel: capturedKernel.pixels,
          legacy: capturedLegacy.pixels,
        }
        row.finalInputs = {
          kernel: capturedKernel.actual,
          legacy: capturedLegacy.actual,
        }
        const finalChecks = admission(
          capturedKernel.actual,
          capturedLegacy.actual,
          cell
        )
        row.checks.push(
          ...finalChecks.map((check) => ({
            ...check,
            name: 'captured ' + check.name,
          }))
        )
        // Alpha must be witnessed on the genuine canvas, never inferred from RGB or clear requests.
        for (const [role, capture] of [
          ['kernel', capturedKernel],
          ['legacy', capturedLegacy],
        ]) {
          row.checks.push({
            name:
              role +
              ' actual alpha exterior/inside witness on preserved renderer',
            pass: Boolean(
              capture.pixels.alphaWitness &&
                capture.pixels.firstInside &&
                capture.pixels.corners.every((pixel) => pixel.rgba[3] === 0)
            ),
            prerequisite: true,
          })
          row.checks.push({
            name: role + ' complete outline strictly inside original raster',
            pass:
              capture.pixels.boundaryPixels === 0 && capture.pixels.count > 0,
          })
        }
        if (artifactDirectory) {
          row.screenshots = []
          for (const [target, role] of [
            [page, 'kernel'],
            [legacy, 'legacy'],
          ]) {
            await target.bringToFront()
            const path =
              artifactDirectory.replace(/\/$/, '') +
              '/' +
              cell.shader +
              '-' +
              cell.type +
              '-' +
              role +
              '.png'
            try {
              await target.locator('#viewport canvas').screenshot({
                path,
                omitBackground: true,
                animations: 'disabled',
                timeout: timeoutMs,
              })
              row.screenshots.push({
                role,
                path,
                kind: 'Original actual canvas screenshot; alpha proof comes from synchronous final-canvas readback, not CSS compositing.',
              })
            } catch (error) {
              row.screenshots.push({
                role,
                error: String(error.message).slice(0, 500),
              })
            }
          }
        }
        if (row.checks.some((check) => !check.pass)) {
          row.status = row.checks.some(
            (check) => !check.pass && check.prerequisite
          )
            ? 'prerequisite'
            : 'failed'
          report.failures.push({
            shader: cell.shader,
            type: cell.type,
            stage: 'captured-input-and-alpha-admission',
            checks: row.checks
              .filter((check) => !check.pass)
              .map((check) => check.name),
            message:
              'No optical agreement is claimed for opaque/unsupported alpha, clipped outlines, or mismatched captured inputs.',
          })
          continue
        }
        const comparison = await legacy.evaluate(
          ({ a, b, threshold }) => {
            const left = atob(a.mask),
              right = atob(b.mask)
            if (
              a.pixels.width !== b.pixels.width ||
              a.pixels.height !== b.pixels.height ||
              left.length !== right.length
            )
              throw new Error('Raster disagreement: no resizing is permitted')
            let intersection = 0,
              union = 0,
              differingPixels = 0
            for (let i = 0; i < a.pixels.width * a.pixels.height; i++) {
              const l = Boolean(left.charCodeAt(i >> 3) & (1 << (i & 7)))
              const r = Boolean(right.charCodeAt(i >> 3) & (1 << (i & 7)))
              if (l && r) intersection++
              if (l || r) union++
              if (l !== r) differingPixels++
            }
            let rgbAbsolute = 0,
              rgbMaximum = 0,
              rgbChannels = 0
            a.pixels.samples.forEach((pixel, i) => {
              const other = b.pixels.samples[i]
              if (pixel.rgba[3] < threshold || other.rgba[3] < threshold) return
              for (let channel = 0; channel < 3; channel++) {
                const delta = Math.abs(
                  pixel.rgba[channel] - other.rgba[channel]
                )
                rgbAbsolute += delta
                rgbMaximum = Math.max(rgbMaximum, delta)
                rgbChannels++
              }
            })
            return {
              intersection,
              union,
              differingPixels,
              iou: union ? intersection / union : null,
              rgbDiagnostic: {
                sampling:
                  'Unmodified same-coordinate 8x8 grid, both masks inside',
                channels: rgbChannels,
                mae: rgbChannels ? rgbAbsolute / rgbChannels : null,
                maximum: rgbMaximum,
              },
            }
          },
          {
            a: capturedKernel,
            b: capturedLegacy,
            threshold: policy.alphaThreshold,
          }
        )
        row.comparison = comparison
        row.checks.push({
          name: 'actual alpha masks IoU >= frozen .995',
          pass: comparison.union > 0 && comparison.iou >= policy.minimumIoU,
        })
        const rejected = row.checks.filter((check) => !check.pass)
        row.status = rejected.length
          ? rejected.some((check) => check.prerequisite)
            ? 'prerequisite'
            : 'failed'
          : 'accepted'
        if (rejected.length)
          report.failures.push({
            shader: cell.shader,
            type: cell.type,
            stage: 'alpha-comparison',
            checks: rejected.map((check) => check.name),
          })
      } catch (error) {
        row.status =
          error.prerequisite || String(error.message).includes('Prerequisite:')
            ? 'prerequisite'
            : 'failed'
        row.error = {
          message: String(error.message).slice(0, 2000),
          ...(error.actual ? { actual: error.actual } : {}),
        }
        report.failures.push({
          shader: cell.shader,
          type: cell.type,
          stage: 'case',
          ...row.error,
        })
      }
    }
  } catch (error) {
    report.failures.push({
      stage: 'setup',
      prerequisite: Boolean(
        error.prerequisite || String(error.message).includes('Prerequisite:')
      ),
      message: String(error.message).slice(0, 2000),
    })
  } finally {
    for (const { role, handle } of handles.reverse()) {
      try {
        const restored = await handle.evaluate((observer) => observer.restore())
        report.cleanup.push({ role, restored })
        if (Object.values(restored).some((value) => value === false))
          report.failures.push({
            stage: 'cleanup',
            role,
            message: 'Borrowed native state restoration failed',
            restored,
          })
      } catch (error) {
        report.failures.push({
          stage: 'cleanup',
          role,
          message: String(error.message).slice(0, 1000),
        })
      }
      try {
        await handle.dispose()
      } catch (error) {
        report.failures.push({
          stage: 'handle-release',
          role,
          message: String(error.message).slice(0, 500),
        })
      }
    }
    if (legacy) {
      try {
        await legacy.evaluate(async () => {
          await window.__legacy?.teardown()
        })
        await legacy.waitForFunction(
          () => {
            const api = window.__legacy
            return (
              api?.snapshot().stopped &&
              api.nativeContext.renderer.getContext().isContextLost()
            )
          },
          null,
          { timeout: timeoutMs }
        )
        report.cleanup.push({
          role: 'legacy',
          fixtureTeardownAwaited: true,
          actualNativeContextLost: true,
        })
      } catch (error) {
        report.failures.push({
          stage: 'legacy-teardown',
          message: String(error.message).slice(0, 1000),
        })
      } finally {
        try {
          await legacy.close()
        } catch (error) {
          report.failures.push({
            stage: 'tab-close',
            message: String(error.message).slice(0, 500),
          })
        }
      }
    }
    listeners.forEach((detach) => detach())
    if (originalViewport) {
      try {
        await page.setViewportSize(originalViewport)
      } catch (error) {
        report.failures.push({
          stage: 'viewport-restore',
          message: String(error.message).slice(0, 500),
        })
      }
    }
    try {
      await page.bringToFront()
    } catch (error) {
      report.failures.push({
        stage: 'kernel-tab-restore',
        message: String(error.message).slice(0, 500),
      })
    }
    if (originalScroll) {
      try {
        await page.evaluate(({ x, y }) => window.scrollTo(x, y), originalScroll)
      } catch (error) {
        report.failures.push({
          stage: 'scroll-restore',
          message: String(error.message).slice(0, 500),
        })
      }
    }
  }
  report.browserErrors = browserErrors
  if (browserErrors.length)
    report.failures.push({
      stage: 'browser',
      message: 'Actual browser errors occurred; inspect browserErrors',
    })
  report.accepted = report.cases.filter(
    (row) => row.status === 'accepted'
  ).length
  report.ok =
    report.accepted === selectedCases.length && report.failures.length === 0
  if (!report.ok) {
    const error = new Error(
      'Canonical silhouette qualification failed: ' +
        report.accepted +
        '/' +
        selectedCases.length +
        ' accepted; inspect evidence for original inputs, pixels, and exact prerequisites'
    )
    error.evidence = report
    throw error
  }
  return report
}

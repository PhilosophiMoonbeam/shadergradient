// Authoring only: the parent executes this against independently installed public artifacts.
export async function qualifyKernelStateBoundaries(page, options = {}) {
  const url = options.url ?? 'http://127.0.0.1:5193/'
  const timeoutMs = Math.max(1500, Math.min(30000, options.timeoutMs ?? 15000))
  const observationMs = Math.max(
    200,
    Math.min(1500, options.observationMs ?? 350)
  )
  const diagnostics = { console: [], pageErrors: [], failedRequests: [] }
  let probe
  let report
  let failure
  const boundedPush = (entries, value) => {
    if (entries.length < 48) entries.push(value)
  }
  try {
    probe = await page.context().newPage()
    probe.on('console', (message) => {
      if (['error', 'warning'].includes(message.type()))
        boundedPush(diagnostics.console, {
          type: message.type(),
          text: message.text().slice(0, 4000),
          location: message.location(),
        })
    })
    probe.on('pageerror', (error) =>
      boundedPush(diagnostics.pageErrors, {
        message: error.message.slice(0, 4000),
      })
    )
    probe.on('requestfailed', (request) =>
      boundedPush(diagnostics.failedRequests, {
        url: request.url().slice(0, 1000),
        failure: request.failure(),
      })
    )
    const destination = new URL(url)
    destination.searchParams.set('paused', '1')
    await probe.goto(destination.href, {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    })
    await probe.bringToFront()
    await probe.waitForFunction(() => Boolean(window.engineSmoke), null, {
      timeout: timeoutMs,
    })
    report = await probe.evaluate(
      async ({ timeoutMs, observationMs }) => {
        const a = window.engineSmoke
        const report = {
          qualification: 'kernel-state-boundaries',
          ok: false,
          scope:
            'Actual public Core/Three kernel consumer only; no framework callback, accessibility, or SSR acceptance.',
          url: location.href,
          cases: [],
          capabilities: [],
          sourceStates: [],
          demands: [],
          publications: [],
          fixtureErrors: [],
          nativeErrors: [],
          resourceDisposals: [],
          cleanup: {},
        }
        const releases = []
        const resources = new Map()
        const identities = new WeakMap()
        const observedDevices = new WeakSet()
        let identitySequence = 0
        let activeCase
        let closed = false
        let frameCount = 0
        let traceOrder = 0
        let lossTrace
        let lossContext
        let hiddenBorrow
        let borrowCanvas
        let borrowContext
        const id = (object) => {
          if (object === undefined || object === null) return null
          if (!identities.has(object))
            identities.set(object, ++identitySequence)
          return identities.get(object)
        }
        const describeError = (error) => ({
          name: error?.name ?? null,
          code: error?.code ?? null,
          message: String(error?.message ?? error).slice(0, 4000),
          cause:
            error?.cause === undefined
              ? null
              : String(error.cause?.message ?? error.cause).slice(0, 2000),
        })
        const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
        const stamp = () => ({ order: ++traceOrder, at: performance.now() })
        function expect(name, pass, evidence) {
          activeCase.assertions.push({ name, pass: Boolean(pass), evidence })
          if (!pass) throw new Error(`Kernel state assertion: ${name}`)
        }
        function prerequisite(name, pass, required) {
          if (pass) return
          report.prerequisite = { qualified: false, name, required }
          throw new Error(`Unqualified prerequisite: ${name}`)
        }
        async function run(name, action) {
          activeCase = { name, pass: false, assertions: [] }
          report.cases.push(activeCase)
          await action()
          activeCase.pass = true
        }
        async function until(label, predicate) {
          const deadline = performance.now() + timeoutMs
          while (true) {
            const result = predicate()
            if (result) return result
            if (performance.now() >= deadline) {
              report.deadline = { label, snapshot: compact() }
              throw new Error(`Deadline: ${label}`)
            }
            await pause(20)
          }
        }
        function stateSummary(state) {
          const summary = { status: state.status }
          if ('generation' in state) summary.generation = state.generation
          if ('backend' in state) summary.backend = state.backend
          if (state.error) summary.error = describeError(state.error)
          return summary
        }
        function compact() {
          const s = a.snapshot()
          return {
            elapsed: s.elapsed,
            displayedTime: s.displayedTime ?? null,
            actualUniform: a.material?.uniforms?.uTime?.value ?? null,
            requestedTime: s.settings.uTime,
            renderer: stateSummary(s.renderer),
            actualBackend: s.actualBackend ?? null,
            environment: stateSummary(s.environment),
            source: stateSummary(s.source),
            demand: {
              visibleViews: s.demand.visibleViews,
              pendingFrames: s.demand.pendingFrames,
            },
            draws: s.draws,
            copies: s.copies,
            sequence: s.sequence,
            copiedReady: s.copiedReady,
            canvasCount: s.canvasCount,
            history: s.history.slice(-20),
            errors: s.errors.slice(-12).map(describeError),
            disposed: s.disposed,
          }
        }
        function pixels(canvas = document.getElementById('mirror')) {
          const context = canvas.getContext('2d')
          prerequisite(
            'Native completed-frame 2D pixels',
            context && canvas.width > 0 && canvas.height > 0,
            'A readable, nonzero native #mirror 2D canvas copied synchronously from the real completed Source frame.'
          )
          const image = context.getImageData(0, 0, canvas.width, canvas.height)
          let hash = 2166136261
          let opaque = 0
          const sample = []
          for (let i = 0; i < image.data.length; i++)
            hash = Math.imul(hash ^ image.data[i], 16777619) >>> 0
          for (let i = 3; i < image.data.length; i += 4)
            if (image.data[i] !== 0) opaque++
          for (const y of [0.2, 0.5, 0.8]) {
            for (const x of [0.2, 0.5, 0.8]) {
              const offset =
                (Math.floor(y * image.height) * image.width +
                  Math.floor(x * image.width)) *
                4
              sample.push(Array.from(image.data.subarray(offset, offset + 4)))
            }
          }
          return {
            data: image.data,
            evidence: {
              width: image.width,
              height: image.height,
              hash,
              nontransparentPixels: opaque,
              sample,
            },
          }
        }
        function difference(left, right) {
          if (
            left.data.length !== right.data.length ||
            left.evidence.width !== right.evidence.width ||
            left.evidence.height !== right.evidence.height
          )
            return {
              sameSize: false,
              changedPixels: null,
              changedChannels: null,
              mae: null,
              maximum: null,
            }
          let changedPixels = 0
          let changedChannels = 0
          let sum = 0
          let maximum = 0
          for (let i = 0; i < left.data.length; i += 4) {
            let changed = false
            for (let channel = 0; channel < 4; channel++) {
              const delta = Math.abs(
                left.data[i + channel] - right.data[i + channel]
              )
              if (delta !== 0) {
                changedChannels++
                changed = true
              }
              sum += delta
              maximum = Math.max(maximum, delta)
            }
            if (changed) changedPixels++
          }
          return {
            sameSize: true,
            changedPixels,
            changedChannels,
            mae: sum / left.data.length,
            maximum,
          }
        }
        function watch(object, role) {
          if (
            !object ||
            resources.has(object) ||
            typeof object.addEventListener !== 'function'
          )
            return
          const record = {
            id: id(object),
            role,
            uuid: object.uuid ?? null,
            disposals: 0,
          }
          resources.set(object, record)
          report.resourceDisposals.push(record)
          const listener = () => {
            if (!closed) record.disposals++
          }
          object.addEventListener('dispose', listener)
          releases.push(() => object.removeEventListener('dispose', listener))
        }
        function collect() {
          const objects = []
          const geometries = new Set()
          const materials = new Set()
          const textures = new Set()
          a.scene.traverse((object) => {
            objects.push(object)
            if (object.geometry) geometries.add(object.geometry)
            for (const material of Array.isArray(object.material)
              ? object.material
              : object.material
              ? [object.material]
              : []) {
              materials.add(material)
              for (const value of Object.values(material))
                if (value?.isTexture === true) textures.add(value)
            }
          })
          return {
            objects,
            geometries: [...geometries],
            materials: [...materials],
            textures: [...textures],
          }
        }
        function cameraValues() {
          const camera = a.camera
          return [
            camera.fov,
            camera.aspect,
            camera.near,
            camera.far,
            camera.zoom,
            ...camera.position.toArray(),
            ...camera.quaternion.toArray(),
            ...camera.projectionMatrix.elements,
          ]
        }
        function retain() {
          const graph = collect()
          const uniforms = a.material.uniforms
          const slots = []
          function remember(value) {
            if (!value || typeof value !== 'object' || slots.includes(value))
              return
            slots.push(value)
            if (Array.isArray(value)) for (const item of value) remember(item)
            else if (
              'value' in value &&
              value.value &&
              typeof value.value === 'object'
            )
              remember(value.value)
          }
          for (const value of Object.values(uniforms)) remember(value)
          for (const object of graph.objects)
            watch(
              object,
              object === a.mesh
                ? 'gradient-mesh'
                : object === a.camera
                ? 'camera'
                : object === a.scene
                ? 'scene'
                : 'scene-object'
            )
          for (const object of graph.geometries)
            watch(
              object,
              object === a.mesh.geometry
                ? 'gradient-geometry'
                : 'content-geometry'
            )
          for (const object of graph.materials)
            watch(
              object,
              object === a.material.material
                ? 'gradient-material'
                : 'content-material'
            )
          for (const object of graph.textures) watch(object, 'content-texture')
          return {
            scene: a.scene,
            mesh: a.mesh,
            geometry: a.mesh.geometry,
            handle: a.material,
            material: a.material.material,
            uniforms,
            slots,
            graph,
            camera: a.camera,
            cameraValues: cameraValues(),
            environment: a.scene.environment,
            background: a.scene.background,
            renderer: a.renderer,
            owner: a.owner,
            source: a.source,
            sourceGeneration: a.source.state.generation,
            ownerGeneration: a.owner.state.generation,
            elapsed: a.snapshot().elapsed,
            displayed: uniforms.uTime.value,
            disposals: new Map(
              [...resources].map(([object, record]) => [
                object,
                record.disposals,
              ])
            ),
          }
        }
        function stable(reference, { temporal = true } = {}) {
          const currentGraph = collect()
          const currentSlots = []
          function remember(value) {
            if (
              !value ||
              typeof value !== 'object' ||
              currentSlots.includes(value)
            )
              return
            currentSlots.push(value)
            if (Array.isArray(value)) for (const item of value) remember(item)
            else if (
              'value' in value &&
              value.value &&
              typeof value.value === 'object'
            )
              remember(value.value)
          }
          for (const value of Object.values(a.material.uniforms))
            remember(value)
          const sameList = (left, right) =>
            left.length === right.length &&
            left.every((value, index) => value === right[index])
          const evidence = {
            mesh: a.mesh === reference.mesh,
            geometry: a.mesh.geometry === reference.geometry,
            materialHandle: a.material === reference.handle,
            nativeMaterial:
              a.mesh.material === reference.material &&
              a.material.material === reference.material,
            uniforms:
              a.material.uniforms === reference.uniforms &&
              a.mesh.material.userData === reference.uniforms,
            uniformSlotsAndVectors: sameList(currentSlots, reference.slots),
            camera:
              a.camera === reference.camera &&
              sameList(cameraValues(), reference.cameraValues),
            scene: a.scene === reference.scene,
            environment: a.scene.environment === reference.environment,
            background: a.scene.background === reference.background,
            renderer:
              a.renderer === reference.renderer && a.owner === reference.owner,
            source:
              a.source === reference.source &&
              a.source.state.generation === reference.sourceGeneration,
            ownerGeneration:
              a.owner.state.generation === reference.ownerGeneration,
            objects: sameList(currentGraph.objects, reference.graph.objects),
            unrelatedGeometries: sameList(
              currentGraph.geometries,
              reference.graph.geometries
            ),
            unrelatedMaterials: sameList(
              currentGraph.materials,
              reference.graph.materials
            ),
            unrelatedTextures: sameList(
              currentGraph.textures,
              reference.graph.textures
            ),
            noDisposals: [...reference.disposals].every(
              ([object, count]) => resources.get(object).disposals === count
            ),
            elapsed: !temporal || a.snapshot().elapsed === reference.elapsed,
            displayed:
              !temporal ||
              a.material.uniforms.uTime.value === reference.displayed,
          }
          expect(
            'Actual object, slot, camera, environment, resource and time persistence',
            Object.values(evidence).every(Boolean),
            evidence
          )
        }
        function requireUsable(snapshot) {
          prerequisite(
            'Selected native renderer availability',
            snapshot.renderer.status !== 'unsupported',
            'A genuinely available native selected backend; unsupported backend selection cannot qualify these cases.'
          )
          if (
            ['lost', 'error'].includes(snapshot.renderer.status) ||
            snapshot.environment.status === 'error' ||
            snapshot.source.status === 'error'
          ) {
            report.observedFailure = compact()
            throw new Error(
              'Actual renderer, HDR environment or Source failed before the required completed final frame'
            )
          }
        }
        async function fresh(action) {
          const previous = compact()
          action()
          await until('fresh completed visible Source copy', () => {
            const s = a.snapshot()
            requireUsable(s)
            return (
              s.source.status === 'ready' &&
              s.copiedReady &&
              s.sequence > previous.sequence &&
              s.copies > previous.copies &&
              s.environment.status === 'ready' &&
              a.material &&
              a.renderer
            )
          })
          return { snapshot: compact(), ...pixels() }
        }
        async function windowEvidence(label) {
          const before = compact()
          const deadline = performance.now() + observationMs
          let samples = 0
          let unchanged = true
          while (performance.now() < deadline) {
            await pause(Math.min(25, Math.max(1, deadline - performance.now())))
            const current = compact()
            samples++
            unchanged &&=
              current.elapsed === before.elapsed &&
              current.sequence === before.sequence &&
              current.draws === before.draws &&
              current.copies === before.copies
          }
          return {
            label,
            observationMs,
            samples,
            unchanged,
            before,
            after: compact(),
          }
        }
        function checkbox(id, checked) {
          const control = document.getElementById(id)
          prerequisite(
            `Real #${id} checkbox`,
            control?.type === 'checkbox',
            `Expose the existing real #${id} fixture checkbox.`
          )
          if (control.checked !== checked) control.click()
          return { id, checked: control.checked, type: control.type }
        }
        function backendEvidence() {
          const renderer = a.renderer
          const backend = renderer.backend
          const rawFlag = (name) => ({
            present: name in backend,
            type: typeof backend[name],
            value: backend[name] === undefined ? null : backend[name],
          })
          const evidence = {
            preference: document.getElementById('backend').value,
            actualBackend: a.snapshot().actualBackend,
            initialized: renderer.initialized,
            flags: {
              isWebGPUBackend: rawFlag('isWebGPUBackend'),
              isWebGLBackend: rawFlag('isWebGLBackend'),
            },
            owner: stateSummary(a.owner.state),
            sourceGeneration: a.source.state.generation,
            outputColorSpace: renderer.outputColorSpace,
            toneMapping: renderer.toneMapping,
            toneMappingExposure: renderer.toneMappingExposure,
          }
          if (
            backend.isWebGPUBackend === true &&
            backend.isWebGLBackend !== true
          ) {
            const device = backend.device
            prerequisite(
              'Actual initialized GPUDevice',
              device &&
                typeof device.lost?.then === 'function' &&
                typeof device.destroy === 'function',
              'The actual initialized public renderer.backend.device, with native lost and destroy.'
            )
            if (
              !observedDevices.has(device) &&
              typeof device.addEventListener === 'function'
            ) {
              observedDevices.add(device)
              const onError = (event) => {
                if (!closed && report.nativeErrors.length < 32)
                  report.nativeErrors.push({
                    case: activeCase?.name ?? null,
                    ...describeError(event.error),
                  })
              }
              device.addEventListener('uncapturederror', onError)
              releases.push(() =>
                device.removeEventListener('uncapturederror', onError)
              )
            }
            const limits = {}
            for (const name of [
              'maxTextureDimension2D',
              'maxBufferSize',
              'maxUniformBufferBindingSize',
              'maxStorageBufferBindingSize',
            ])
              limits[name] = device.limits[name]
            evidence.native = {
              api: 'webgpu',
              features: Array.from(device.features).sort(),
              limits,
            }
          } else if (
            backend.isWebGLBackend === true &&
            backend.isWebGPUBackend !== true
          ) {
            const gl = renderer.getContext()
            prerequisite(
              'Actual native common WebGL2 context',
              gl instanceof WebGL2RenderingContext,
              'A real native WebGL2RenderingContext from renderer.getContext(), not a renderer class flag.'
            )
            evidence.native = {
              api: 'webgl2',
              version: gl.getParameter(gl.VERSION),
              vendor: gl.getParameter(gl.VENDOR),
              renderer: gl.getParameter(gl.RENDERER),
              attributes: gl.getContextAttributes(),
              extensions: (gl.getSupportedExtensions() ?? []).sort(),
              isContextLost: gl.isContextLost(),
              canLoseContext: Boolean(gl.getExtension('WEBGL_lose_context')),
            }
          } else
            prerequisite(
              'Unambiguous initialized backend',
              false,
              'Exactly one actual WebGPUBackend/WebGLBackend flag on the initialized renderer.'
            )
          expect(
            'Native API and reported actual backend agree',
            evidence.native.api === evidence.actualBackend &&
              evidence.initialized === true,
            evidence
          )
          report.capabilities.push(evidence)
          return evidence
        }
        function colorUniforms() {
          const u = a.material.uniforms
          return {
            scalar: u.scalarRGB.map((color) => color.map((slot) => slot.value)),
            vector: u.vectorRGB.map((slot) => slot.value.toArray()),
            displayed: u.uTime.value,
          }
        }
        try {
          prerequisite(
            'Public kernel fixture',
            a &&
              [
                'snapshot',
                'edit',
                'seek',
                'selectVariant',
                'requestFrame',
                'cancelFrame',
                'lose',
                'dispose',
              ].every((name) => typeof a[name] === 'function'),
            'window.engineSmoke public Core/Three fixture with explicit same-value seek and actual native lose().'
          )
          prerequisite(
            'Actual public Source subscriptions',
            a.source &&
              ['subscribe', 'subscribeDemand', 'subscribeFrames'].every(
                (name) => typeof a.source[name] === 'function'
              ),
            'Expose the actual Core Source handle; no facade, synthetic publications, or private framework state.'
          )
          releases.push(
            a.source.subscribe((state) => {
              const observed = {
                ...stamp(),
                status: state.status,
                generation: state.generation,
                publicationCount: frameCount,
                error: state.error ? describeError(state.error) : null,
              }
              if (report.sourceStates.length < 96)
                report.sourceStates.push(observed)
              if (
                lossTrace &&
                state.generation === lossTrace.sourceGeneration
              ) {
                if (state.status === 'error' && !lossTrace.revocation)
                  lossTrace.revocation = { ...observed, snapshot: compact() }
                else if (state.status === 'ready' && lossTrace.revocation) {
                  lossTrace.readyAfterRevocation++
                  report.sdkDefect ??= {
                    kind: 'readiness-after-source-revocation',
                    state: observed,
                    revocationOrder: lossTrace.revocation.order,
                  }
                }
              }
            })
          )
          releases.push(
            a.source.subscribeDemand((demand) => {
              if (report.demands.length < 96) report.demands.push({ ...demand })
            })
          )
          releases.push(
            a.source.subscribeFrames((frame, token) => {
              frameCount++
              const publication = {
                ...stamp(),
                publicationCount: frameCount,
                sequence: frame.sequence,
                generation: token.generation,
                currentGeneration: a.source.state.generation,
                status: a.source.state.status,
                width: frame.width,
                height: frame.height,
                nativeCanvas: frame.canvas instanceof HTMLCanvasElement,
                matchesOwnedCanvas: frame.canvas === a.renderer?.domElement,
              }
              if (lossTrace) {
                const nativeContextLost = lossContext
                  ? lossContext.isContextLost()
                  : null
                const afterNative = Boolean(lossTrace.native)
                const afterRevocation = Boolean(lossTrace.revocation)
                lossTrace.publicationCount++
                if (afterNative) lossTrace.afterNative++
                if (afterRevocation) lossTrace.afterRevocation++
                if (nativeContextLost) lossTrace.whileContextLost++
                const observed = {
                  ...publication,
                  nativeContextLost,
                  afterNative,
                  afterRevocation,
                  owner: a.owner ? stateSummary(a.owner.state) : null,
                  classification: afterRevocation
                    ? 'publication-after-source-revocation'
                    : afterNative
                    ? 'publication-after-native-loss-observation'
                    : nativeContextLost
                    ? 'publication-while-native-context-lost'
                    : 'completion-before-native-loss-observation-and-source-revocation',
                }
                if (afterNative || afterRevocation || nativeContextLost)
                  report.sdkDefect ??= {
                    kind: 'publication-after-observed-native-loss-or-source-revocation',
                    publication: observed,
                    nativeOrder: lossTrace.native?.order ?? null,
                    revocationOrder: lossTrace.revocation?.order ?? null,
                  }
                if (lossTrace.publications.length < 32)
                  lossTrace.publications.push(observed)
                else lossTrace.publicationOverflow++
              }
              if (report.publications.length < 64)
                report.publications.push(publication)
              if (hiddenBorrow) {
                try {
                  borrowCanvas.width = frame.width
                  borrowCanvas.height = frame.height
                  borrowContext.drawImage(frame.canvas, 0, 0)
                  const copy = pixels(borrowCanvas)
                  hiddenBorrow.frames.push({
                    ...publication,
                    pixels: copy.evidence,
                  })
                } catch (error) {
                  hiddenBorrow.error = describeError(error)
                }
              }
              // The borrowed frame and its canvas never escape this synchronous callback.
            })
          )
          await run('ready-native-consumer', async () => {
            await until(
              'actual initial renderer and copied Source readiness',
              () => {
                const s = a.snapshot()
                requireUsable(s)
                return (
                  s.renderer.status === 'ready' &&
                  s.source.status === 'ready' &&
                  s.copiedReady &&
                  a.material
                )
              }
            )
            checkbox('animate', false)
            checkbox('active', true)
            checkbox('visible', true)
            await fresh(() =>
              a.edit({
                shader: 'defaults',
                type: 'plane',
                animate: 'off',
                loop: 'off',
                range: 'disabled',
                grain: 'off',
                lightType: 'env',
                envPreset: 'city',
                brightness: 1,
                color1: '#f80',
                color2: '#08f',
                color3: '#80f',
                reflection: 0.1,
                wireframe: false,
                uSpeed: 1,
                uStrength: 1.5,
                uDensity: 1.5,
                uFrequency: 5.5,
                uAmplitude: 1,
                positionX: 0,
                positionY: 0,
                positionZ: 0,
                rotationX: 0,
                rotationY: 0,
                rotationZ: 0,
                cDistance: 8,
                cAzimuthAngle: 0,
                cPolarAngle: 90,
                zoomOut: false,
                uTime: 1.25,
              })
            )
            prerequisite(
              'Selected real HDR readiness',
              a.snapshot().environment.status === 'ready' &&
                a.scene.environment?.isTexture === true,
              'Serve the real selected city HDR and expose its actual ready scene.environment texture; reflection cannot be qualified with a missing/disabled HDR.'
            )
            expect(
              'Ready Source owns a completed native canvas and real mirror copy',
              frameCount > 0 &&
                report.publications.some(
                  (frame) =>
                    frame.nativeCanvas &&
                    frame.matchesOwnedCanvas &&
                    frame.status === 'ready' &&
                    frame.generation === frame.currentGeneration
                ) &&
                a.snapshot().copiedReady &&
                pixels().evidence.nontransparentPixels > 0,
              { snapshot: compact(), pixels: pixels().evidence }
            )
            backendEvidence()
          })

          const authored = [
            [1, 136 / 255, 0],
            [0, 136 / 255, 1],
            [136 / 255, 0, 1],
          ]
          const formats = [
            { name: 'hex', values: ['#f80', '#08f', '#80f'] },
            {
              name: 'rgb',
              values: [
                'rgb(255, 136, 0)',
                'rgb(0, 136, 255)',
                'rgb(136, 0, 255)',
              ],
            },
            {
              name: 'signed-exponent-hsl',
              values: [
                'hsl(-3.28e2, +1e2%, +5e1%)',
                'hsl(+5.68e2, +1e2%, 5e1%)',
                'hsl(-8.8e1, 1e2%, +5e1%)',
              ],
            },
          ]
          // IEC sRGB EOTF, independent of the material parser's rounded coefficients.
          const linear = (value) =>
            value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
          for (const domain of ['defaults', 'glass']) {
            await run(
              `${domain}-material-color-domains-and-edits`,
              async () => {
                let beforeVariant
                if (domain === 'glass') beforeVariant = retain()
                await fresh(() => a.selectVariant(domain, 'plane'))
                if (beforeVariant) {
                  expect(
                    'Only explicit variant transition replaces the material and required topology',
                    a.mesh === beforeVariant.mesh &&
                      a.camera === beforeVariant.camera &&
                      a.scene === beforeVariant.scene &&
                      a.renderer === beforeVariant.renderer &&
                      a.owner === beforeVariant.owner &&
                      a.source === beforeVariant.source &&
                      a.material !== beforeVariant.handle &&
                      a.mesh.material !== beforeVariant.material &&
                      a.mesh.geometry !== beforeVariant.geometry &&
                      a.scene.environment === beforeVariant.environment &&
                      a.source.state.generation ===
                        beforeVariant.sourceGeneration &&
                      a.material.uniforms.uTime.value ===
                        beforeVariant.displayed &&
                      a.snapshot().elapsed === beforeVariant.elapsed &&
                      resources.get(beforeVariant.material).disposals ===
                        beforeVariant.disposals.get(beforeVariant.material) +
                          1 &&
                      resources.get(beforeVariant.geometry).disposals ===
                        beforeVariant.disposals.get(beforeVariant.geometry) + 1,
                    {
                      oldMaterial: id(beforeVariant.material),
                      newMaterial: id(a.mesh.material),
                      oldGeometry: id(beforeVariant.geometry),
                      newGeometry: id(a.mesh.geometry),
                      phase: a.material.uniforms.uTime.value,
                    }
                  )
                }
                const reference = retain()
                let referencePixels
                for (const format of formats) {
                  const output = await fresh(() =>
                    a.edit(
                      Object.fromEntries(
                        format.values.map((value, index) => [
                          `color${index + 1}`,
                          value,
                        ])
                      )
                    )
                  )
                  const actual = colorUniforms()
                  const vectorExpected =
                    domain === 'glass'
                      ? authored.map((color) => color.map(linear))
                      : authored
                  const scalarError = Math.max(
                    ...actual.scalar.flatMap((color, index) =>
                      color.map((value, channel) =>
                        Math.abs(value - authored[index][channel])
                      )
                    )
                  )
                  const vectorError = Math.max(
                    ...actual.vector.flatMap((color, index) =>
                      color.map((value, channel) =>
                        Math.abs(value - vectorExpected[index][channel])
                      )
                    )
                  )
                  expect(
                    `${format.name} actual authored scalar and ${
                      domain === 'glass' ? 'physical-linear' : 'authored'
                    } vector slots`,
                    scalarError <= 1e-12 &&
                      vectorError <= (domain === 'glass' ? 1e-9 : 1e-12),
                    {
                      inputs: format.values,
                      actual,
                      scalarExpected: authored,
                      vectorExpected,
                      scalarError,
                      vectorError,
                      pixels: output.evidence,
                    }
                  )
                  if (!referencePixels) referencePixels = output
                  const delta = difference(referencePixels, output)
                  expect(
                    `${format.name} exact same completed output at the same phase`,
                    delta.sameSize && delta.changedChannels === 0,
                    delta
                  )
                  stable(reference)
                }
                const colorChanged = await fresh(() =>
                  a.edit({ color1: '#0ff', color2: '#ff0', color3: '#f0f' })
                )
                let delta = difference(referencePixels, colorChanged)
                expect(
                  'Actual color edit causes completed-output pixels',
                  delta.sameSize && delta.changedPixels > 0,
                  delta
                )
                stable(reference)
                const wire = await fresh(() => a.edit({ wireframe: true }))
                delta = difference(colorChanged, wire)
                expect(
                  'Actual native wireframe edit causes pixels',
                  a.mesh.material.wireframe === true &&
                    delta.sameSize &&
                    delta.changedPixels > 0,
                  delta
                )
                stable(reference)
                const filled = await fresh(() => a.edit({ wireframe: false }))
                delta = difference(colorChanged, filled)
                expect(
                  'Wireframe restoration recovers exact paused output',
                  a.mesh.material.wireframe === false &&
                    delta.sameSize &&
                    delta.changedChannels === 0,
                  delta
                )
                stable(reference)
                const reflected = await fresh(() =>
                  a.edit({ reflection: 0.95 })
                )
                delta = difference(filled, reflected)
                expect(
                  'Actual reflection roughness edit causes HDR-lit pixels',
                  Math.abs(a.mesh.material.roughness - 0.05) <= 1e-12 &&
                    delta.sameSize &&
                    delta.changedPixels > 0,
                  {
                    roughness: a.mesh.material.roughness,
                    delta,
                    before: filled.evidence,
                    after: reflected.evidence,
                  }
                )
                stable(reference)
                await fresh(() =>
                  a.edit({
                    reflection: 0.1,
                    color1: '#f80',
                    color2: '#08f',
                    color3: '#80f',
                  })
                )
                stable(reference)
              }
            )
          }

          await run('displayed-time-consumer-boundaries', async () => {
            await fresh(() => a.selectVariant('defaults', 'plane'))
            const reference = retain()
            // Frozen consumer expectations, not resolveTime(), settings echoes, or a second unit-test oracle.
            const rows = Object.freeze([
              Object.freeze({
                name: 'positive-loop-wins-over-range',
                raw: 7.25,
                loop: 'on',
                loopDuration: 3,
                range: 'enabled',
                rangeStart: 10,
                rangeEnd: 14,
                expected: 1.25,
              }),
              Object.freeze({
                name: 'negative-seek-wraps-positive-loop',
                raw: -1.25,
                loop: 'on',
                loopDuration: 3,
                range: 'disabled',
                rangeStart: 0,
                rangeEnd: 4,
                expected: 1.75,
              }),
              Object.freeze({
                name: 'exact-loop-end-is-zero',
                raw: 3,
                loop: 'on',
                loopDuration: 3,
                range: 'disabled',
                rangeStart: 0,
                rangeEnd: 4,
                expected: 0,
              }),
              Object.freeze({
                name: 'zero-loop-duration-falls-through-to-range-origin',
                raw: 4,
                loop: 'on',
                loopDuration: 0,
                range: 'enabled',
                rangeStart: 10,
                rangeEnd: 14,
                expected: 10,
              }),
              Object.freeze({
                name: 'negative-loop-duration-falls-through-negative-range-seek',
                raw: -1.25,
                loop: 'on',
                loopDuration: -3,
                range: 'enabled',
                rangeStart: 10,
                rangeEnd: 14,
                expected: 12.75,
              }),
              Object.freeze({
                name: 'positive-range-offset-is-not-input-origin',
                raw: 7.25,
                loop: 'off',
                loopDuration: 3,
                range: 'enabled',
                rangeStart: 10,
                rangeEnd: 14,
                expected: 13.25,
              }),
              Object.freeze({
                name: 'zero-range-duration-preserves-raw',
                raw: 7.25,
                loop: 'off',
                loopDuration: 3,
                range: 'enabled',
                rangeStart: 4,
                rangeEnd: 4,
                expected: 7.25,
              }),
              Object.freeze({
                name: 'reversed-range-duration-preserves-negative-raw',
                raw: -1.25,
                loop: 'off',
                loopDuration: 3,
                range: 'enabled',
                rangeStart: 8,
                rangeEnd: 2,
                expected: -1.25,
              }),
            ])
            for (const row of rows) {
              const output = await fresh(() => {
                const { name, raw, expected, ...patch } = row
                a.edit(patch)
                a.seek(raw)
              })
              const actual = a.material.uniforms.uTime.value
              expect(
                row.name,
                output.snapshot.elapsed === row.raw &&
                  actual === row.expected &&
                  output.snapshot.displayedTime === actual,
                {
                  boundary: row,
                  rawElapsed: output.snapshot.elapsed,
                  actualUniform: actual,
                  displayedSnapshot: output.snapshot.displayedTime,
                  pixels: output.evidence,
                }
              )
              stable(reference, { temporal: false })
            }
          })

          await run(
            'real-play-pause-seek-and-paused-invalidations',
            async () => {
              const start = await fresh(() => {
                a.edit({ loop: 'off', range: 'disabled', animate: 'off' })
                a.seek(1.25)
              })
              const reference = retain()
              prerequisite(
                'Visible native advancing driver',
                !document.hidden &&
                  !matchMedia('(prefers-reduced-motion: reduce)').matches,
                'A foreground visible page without forced reduced motion is required to observe actual play-to-pause clock advancement.'
              )
              checkbox('animate', true)
              await until(
                'actual advancing elapsed, uniform and completed frames',
                () => {
                  const s = a.snapshot()
                  return (
                    s.elapsed >= 1.65 &&
                    s.sequence > start.snapshot.sequence + 1 &&
                    a.material.uniforms.uTime.value > 1.25 &&
                    s.copiedReady
                  )
                }
              )
              const paused = await fresh(() => checkbox('animate', false))
              let delta = difference(start, paused)
              expect(
                'Real play advances raw elapsed, actual displayed phase and completed pixels, then pauses',
                paused.snapshot.elapsed > 1.25 &&
                  paused.snapshot.actualUniform === paused.snapshot.elapsed &&
                  delta.sameSize &&
                  delta.changedPixels > 0,
                {
                  start: start.snapshot,
                  paused: paused.snapshot,
                  delta,
                  pixels: paused.evidence,
                }
              )
              stable(reference, { temporal: false })
              const sameProp = await fresh(() => a.edit({ uTime: 1.25 }))
              delta = difference(paused, sameProp)
              expect(
                'Same-value uTime prop invalidates without rewinding raw elapsed',
                sameProp.snapshot.requestedTime === 1.25 &&
                  sameProp.snapshot.elapsed === paused.snapshot.elapsed &&
                  sameProp.snapshot.actualUniform ===
                    paused.snapshot.actualUniform &&
                  delta.sameSize &&
                  delta.changedChannels === 0,
                { before: paused.snapshot, after: sameProp.snapshot, delta }
              )
              const sameSeek = await fresh(() => a.seek(1.25))
              delta = difference(start, sameSeek)
              expect(
                'Explicit same-value seek resets elapsed and actual uniform, reproducing the original completed phase',
                sameSeek.snapshot.requestedTime === 1.25 &&
                  sameSeek.snapshot.elapsed === 1.25 &&
                  sameSeek.snapshot.actualUniform === 1.25 &&
                  delta.sameSize &&
                  delta.changedChannels === 0,
                { before: sameProp.snapshot, after: sameSeek.snapshot, delta }
              )
              const newSeek = await fresh(() => a.seek(-0.75))
              expect(
                'Explicit negative seek reaches actual raw and uniform values',
                newSeek.snapshot.elapsed === -0.75 &&
                  newSeek.snapshot.actualUniform === -0.75,
                newSeek.snapshot
              )
              const frozen = retain()
              const first = await fresh(() => a.edit({}))
              const second = await fresh(() => a.requestFrame())
              delta = difference(first, second)
              expect(
                'Paused explicit invalidations publish fresh frames without clock or pixel drift',
                second.snapshot.sequence > first.snapshot.sequence &&
                  second.snapshot.demand.pendingFrames === 0 &&
                  first.snapshot.actualUniform === -0.75 &&
                  second.snapshot.actualUniform === -0.75 &&
                  delta.sameSize &&
                  delta.changedChannels === 0,
                { first: first.snapshot, second: second.snapshot, delta }
              )
              stable(frozen)
              const observation = await windowEvidence(
                'visible paused idle after completed invalidations'
              )
              expect(
                'Paused idle has no SDK draws, copies, publications or elapsed advance',
                observation.unchanged && observation.samples > 0,
                observation
              )
            }
          )

          await run(
            'real-hidden-view-zero-demand-and-fresh-frame-cancellation',
            async () => {
              const source = a.source
              const hiddenControls = [
                checkbox('animate', false),
                checkbox('active', false),
                checkbox('visible', false),
              ]
              await until('actual zero-demand owned retirement', () => {
                const s = a.snapshot()
                return (
                  s.demand.visibleViews === 0 &&
                  s.demand.pendingFrames === 0 &&
                  s.canvasCount === 0 &&
                  s.renderer.status === 'disposed'
                )
              })
              const hidden = await windowEvidence(
                'hidden view, inactive and paused zero-demand window'
              )
              expect(
                'Real checkbox transitions remove demand and stop all SDK output/time work',
                hidden.unchanged &&
                  hidden.samples > 0 &&
                  hidden.after.demand.visibleViews === 0 &&
                  hidden.after.demand.pendingFrames === 0 &&
                  !hidden.after.copiedReady &&
                  a.source === source,
                {
                  controls: hiddenControls,
                  observation: hidden,
                  mirror: pixels().evidence,
                }
              )
              borrowCanvas = document.createElement('canvas')
              borrowContext = borrowCanvas.getContext('2d')
              prerequisite(
                'Native hidden one-frame copy',
                Boolean(borrowContext),
                'A native temporary 2D context for a synchronous real Source loan, with no retained frame/canvas.'
              )
              hiddenBorrow = { frames: [] }
              const before = compact()
              const beforeFrames = frameCount
              a.requestFrame()
              expect(
                'Hidden request creates actual one-frame demand before the next native frame',
                a.source.demand.pendingFrames === 1 &&
                  a.source.demand.visibleViews === 0,
                { demand: { ...a.source.demand }, before }
              )
              await until(
                'one completed hidden frame fulfills demand and retires',
                () => {
                  const s = a.snapshot()
                  return (
                    hiddenBorrow.frames.length >= 1 &&
                    s.demand.pendingFrames === 0 &&
                    s.canvasCount === 0 &&
                    s.renderer.status === 'disposed'
                  )
                }
              )
              const after = compact()
              expect(
                'Pending demand receives exactly one fresh real completed Source publication, not a cached/fabricated copy',
                !hiddenBorrow.error &&
                  hiddenBorrow.frames.length === 1 &&
                  frameCount === beforeFrames + 1 &&
                  after.sequence === before.sequence + 1 &&
                  hiddenBorrow.frames[0].sequence === after.sequence &&
                  hiddenBorrow.frames[0].nativeCanvas &&
                  hiddenBorrow.frames[0].matchesOwnedCanvas &&
                  hiddenBorrow.frames[0].status === 'ready' &&
                  hiddenBorrow.frames[0].generation ===
                    hiddenBorrow.frames[0].currentGeneration &&
                  hiddenBorrow.frames[0].pixels.nontransparentPixels > 0 &&
                  after.elapsed === before.elapsed &&
                  after.copies === before.copies &&
                  after.demand.pendingFrames === 0 &&
                  after.demand.visibleViews === 0 &&
                  !after.copiedReady &&
                  a.source === source,
                {
                  before,
                  after,
                  loan: hiddenBorrow,
                  observedPublications: frameCount - beforeFrames,
                }
              )
              hiddenBorrow = undefined
              const requestIdle = await windowEvidence(
                'fulfilled hidden one-frame demand returns to idle'
              )
              expect(
                'Fulfilled hidden demand does not become a continuous producer',
                requestIdle.unchanged &&
                  requestIdle.after.demand.pendingFrames === 0,
                requestIdle
              )
              const cancelBefore = compact()
              const cancelFrames = frameCount
              // Same JavaScript task: cancellation precedes the next real renderer callback and pending initialization continuation.
              a.requestFrame()
              const pending = { ...a.source.demand }
              a.cancelFrame()
              const canceled = { ...a.source.demand }
              const cancelWindow = await windowEvidence(
                'cancel-before-next-native-frame window'
              )
              expect(
                'Canceled actual demand cannot publish or revive stale pending initialization',
                pending.pendingFrames === 1 &&
                  canceled.pendingFrames === 0 &&
                  cancelWindow.unchanged &&
                  frameCount === cancelFrames &&
                  cancelWindow.after.sequence === cancelBefore.sequence &&
                  cancelWindow.after.draws === cancelBefore.draws &&
                  cancelWindow.after.copies === cancelBefore.copies &&
                  cancelWindow.after.canvasCount === 0 &&
                  cancelWindow.after.demand.pendingFrames === 0 &&
                  !cancelWindow.after.copiedReady,
                {
                  pending,
                  canceled,
                  observation: cancelWindow,
                  publicationsBefore: cancelFrames,
                  publicationsAfter: frameCount,
                }
              )
            }
          )

          await run(
            'actual-ready-device-or-context-loss-revokes-source-and-owned-work',
            async () => {
              await fresh(() => {
                checkbox('active', true)
                checkbox('visible', true)
                a.edit({ animate: 'off', loop: 'off', range: 'disabled' })
              })
              const capability = backendEvidence()
              const reference = retain()
              const before = compact()
              const lostStateIndex = report.sourceStates.length
              const publicationsBeforeInvocation = frameCount
              let nativeLoss
              const renderer = a.renderer
              const owner = a.owner
              const canvas = renderer.domElement
              const nativeErrorEvents = []
              lossTrace = {
                armed: stamp(),
                sourceGeneration: before.source.generation,
                ownerGeneration: before.renderer.generation,
                invocation: null,
                returned: null,
                native: null,
                revocation: null,
                settled: null,
                publications: [],
                publicationOverflow: 0,
                publicationCount: 0,
                afterNative: 0,
                afterRevocation: 0,
                whileContextLost: 0,
                readyAfterRevocation: 0,
              }
              report.lossBoundary = lossTrace
              const observeNativeLoss = (detail) => {
                nativeLoss = {
                  ...stamp(),
                  ...detail,
                  publicationCount: frameCount,
                  sourceGeneration: a.source.state.generation,
                  sourceStatus: a.source.state.status,
                  snapshot: compact(),
                }
                lossTrace.native = nativeLoss
              }
              if (capability.actualBackend === 'webgpu') {
                const device = renderer.backend.device
                if (typeof device.addEventListener === 'function') {
                  const onError = (event) => {
                    if (nativeErrorEvents.length < 12)
                      nativeErrorEvents.push(describeError(event.error))
                  }
                  device.addEventListener('uncapturederror', onError)
                  releases.push(() =>
                    device.removeEventListener('uncapturederror', onError)
                  )
                }
                void device.lost.then(
                  (info) => {
                    observeNativeLoss({
                      api: 'webgpu',
                      reason: info.reason,
                      message: String(info.message).slice(0, 2000),
                    })
                  },
                  (error) => {
                    observeNativeLoss({
                      api: 'webgpu',
                      rejected: describeError(error),
                    })
                  }
                )
              } else {
                const gl = renderer.getContext()
                lossContext = gl
                prerequisite(
                  'Native WEBGL_lose_context capability',
                  capability.native.canLoseContext,
                  'WEBGL_lose_context must exist on the actual initialized common WebGL2 context; unavailable is unqualified, not a pass.'
                )
                const onLost = (event) => {
                  observeNativeLoss({
                    api: 'webgl2',
                    trusted: event.isTrusted,
                    nativeEventTimeStamp: event.timeStamp,
                    isContextLost: gl.isContextLost(),
                    statusMessage: event.statusMessage ?? null,
                  })
                }
                // Capture precedes the SDK's non-capture target listeners, so the
                // trusted native event boundary cannot be hidden by synchronous retirement.
                canvas.addEventListener('webglcontextlost', onLost, true)
                releases.push(() =>
                  canvas.removeEventListener('webglcontextlost', onLost, true)
                )
              }
              lossTrace.invocation = {
                ...stamp(),
                publicationCount: frameCount,
                snapshot: compact(),
              }
              a.lose()
              lossTrace.returned = {
                ...stamp(),
                publicationCount: frameCount,
                nativeContextLost: lossContext
                  ? lossContext.isContextLost()
                  : null,
              }
              await until(
                'native loss, Source error and complete actual owned retirement',
                () => {
                  const s = a.snapshot()
                  return (
                    nativeLoss &&
                    s.source.status === 'error' &&
                    s.canvasCount === 0 &&
                    owner.state.status === 'disposed' &&
                    s.history.some(
                      (entry) =>
                        ['lost', 'error'].includes(entry.status) &&
                        entry.generation === before.renderer.generation + 1 &&
                        entry.backend === capability.actualBackend
                    )
                  )
                }
              )
              const settled = compact()
              const settledPublicationCount = frameCount
              lossTrace.settled = {
                ...stamp(),
                publicationCount: frameCount,
                snapshot: settled,
              }
              const transitions = report.sourceStates.slice(lostStateIndex)
              expect(
                'Actual previously-ready native backend reports loss without synthetic event dispatch',
                before.renderer.status === 'ready' &&
                  before.source.status === 'ready' &&
                  nativeLoss.api === capability.actualBackend &&
                  (capability.actualBackend === 'webgpu'
                    ? !nativeLoss.rejected
                    : nativeLoss.trusted && nativeLoss.isContextLost),
                { nativeLoss, before, settled, nativeErrorEvents }
              )
              expect(
                'Loss revokes actual Source readiness, clears the real mirror and preserves the loss generation',
                settled.source.status === 'error' &&
                  settled.source.generation === before.source.generation &&
                  transitions.some(
                    (state) =>
                      state.status === 'error' &&
                      state.generation === before.source.generation
                  ) &&
                  !transitions.some((state) => state.status === 'ready') &&
                  !settled.copiedReady &&
                  pixels().evidence.nontransparentPixels === 0,
                {
                  transitions,
                  sourceBefore: before.source,
                  sourceAfter: settled.source,
                  mirror: pixels().evidence,
                }
              )
              const requiredOwned = [
                reference.scene,
                reference.camera,
                reference.mesh,
                reference.geometry,
                reference.material,
                ...reference.graph.geometries,
                ...reference.graph.materials,
                ...reference.graph.textures,
              ]
              const disposalEvidence = [...new Set(requiredOwned)].map(
                (object) => ({
                  ...resources.get(object),
                  before: reference.disposals.get(object),
                })
              )
              expect(
                'Actual owned scene, camera, mesh, geometry, material and content retirement occurs exactly once',
                disposalEvidence.every(
                  (record) => record.disposals === record.before + 1
                ) &&
                  owner.state.status === 'disposed' &&
                  owner.state.generation === before.renderer.generation + 2 &&
                  owner.state.backend === capability.actualBackend &&
                  owner.renderer === undefined &&
                  a.renderer === undefined &&
                  a.owner === undefined &&
                  !canvas.isConnected &&
                  settled.canvasCount === 0,
                {
                  objects: disposalEvidence,
                  ownerState: owner.state,
                  ownerRendererRevoked: owner.renderer === undefined,
                  canvasConnected: canvas.isConnected,
                }
              )
              // Exercise late invalidation/demand against the stopped fixture, without changing elapsed.
              a.edit({})
              a.requestFrame()
              const lateDemand = { ...a.source.demand }
              a.cancelFrame()
              const afterLoss = await windowEvidence(
                'settled native loss, late invalidation and canceled demand'
              )
              lossTrace.observationEnd = {
                ...stamp(),
                publicationCount: frameCount,
                snapshot: afterLoss.after,
              }
              const noBoundaryPublications =
                lossTrace.afterNative === 0 &&
                lossTrace.afterRevocation === 0 &&
                lossTrace.whileContextLost === 0 &&
                lossTrace.readyAfterRevocation === 0 &&
                lossTrace.native.publicationCount === frameCount &&
                lossTrace.revocation?.publicationCount === frameCount
              const noBoundaryWork = [
                lossTrace.native,
                lossTrace.revocation,
              ].every(
                (boundary) =>
                  boundary &&
                  ['elapsed', 'sequence', 'draws', 'copies'].every(
                    (key) => boundary.snapshot[key] === settled[key]
                  )
              )
              if (!noBoundaryPublications || !noBoundaryWork)
                report.sdkDefect = {
                  kind: 'work-after-observed-native-loss-or-source-revocation',
                  firstObserved: report.sdkDefect ?? null,
                  publicationAfterNative: lossTrace.afterNative,
                  publicationAfterRevocation: lossTrace.afterRevocation,
                  publicationWhileNativeContextLost: lossTrace.whileContextLost,
                  readyAfterRevocation: lossTrace.readyAfterRevocation,
                  noBoundaryWork,
                }
              expect(
                'No late completed frames, copies, draws, elapsed or stale initialization revive after settled loss',
                noBoundaryPublications &&
                  noBoundaryWork &&
                  afterLoss.unchanged &&
                  afterLoss.after.sequence === settled.sequence &&
                  frameCount === settledPublicationCount &&
                  afterLoss.after.elapsed === before.elapsed &&
                  afterLoss.after.source.status === 'error' &&
                  afterLoss.after.source.generation ===
                    before.source.generation &&
                  afterLoss.after.actualBackend === capability.actualBackend &&
                  lateDemand.pendingFrames === 1 &&
                  afterLoss.after.demand.pendingFrames === 0 &&
                  afterLoss.after.canvasCount === 0 &&
                  a.renderer === undefined &&
                  owner.renderer === undefined &&
                  !report.sourceStates
                    .slice(lostStateIndex)
                    .some((state) => state.status === 'ready'),
                {
                  lateDemand,
                  observation: afterLoss,
                  nativeLoss,
                  publicationsBeforeInvocation,
                  publicationsAtNativeLoss: lossTrace.native.publicationCount,
                  publicationsAtSourceRevocation:
                    lossTrace.revocation?.publicationCount ?? null,
                  publicationsAtSettledRetirement: settledPublicationCount,
                  publicationsAfter: frameCount,
                  lossBoundary: lossTrace,
                  retainedBackendFlags: capability.flags,
                }
              )
            }
          )
          report.ok = true
        } catch (error) {
          report.failure = describeError(error)
          if (activeCase) activeCase.failure = report.failure
        } finally {
          hiddenBorrow = undefined
          try {
            if (typeof a.cancelFrame === 'function') a.cancelFrame()
            prerequisite(
              'Owned fixture disposal',
              typeof a.dispose === 'function',
              'Expose the fixture-owned async dispose() so this destructive native-loss qualification can retire every handle.'
            )
            await a.dispose()
            const final = compact()
            report.cleanup = {
              disposed: final.disposed,
              sourceDisposed: final.source.status === 'disposed',
              demandZero:
                final.demand.visibleViews === 0 &&
                final.demand.pendingFrames === 0,
              canvasesRetired: final.canvasCount === 0,
              rendererRetired:
                a.renderer === undefined && a.owner === undefined,
              final,
            }
            if (
              !report.cleanup.disposed ||
              !report.cleanup.sourceDisposed ||
              !report.cleanup.demandZero ||
              !report.cleanup.canvasesRetired ||
              !report.cleanup.rendererRetired
            )
              report.ok = false
          } catch (error) {
            report.ok = false
            report.cleanup.error = describeError(error)
          }
          try {
            report.fixtureErrors = a
              .snapshot()
              .errors.slice(-32)
              .map(describeError)
          } catch (error) {
            report.ok = false
            report.cleanup.snapshotError = describeError(error)
          }
          closed = true
          for (const release of releases.reverse()) {
            try {
              release()
            } catch (error) {
              report.ok = false
              report.cleanup.listenerError = describeError(error)
            }
          }
          if (borrowCanvas) {
            borrowCanvas.width = 0
            borrowCanvas.height = 0
            borrowCanvas.remove()
          }
        }
        return report
      },
      { timeoutMs, observationMs }
    )
    if (!report.ok)
      failure = new Error(
        report.failure?.message ??
          'Kernel state qualification or cleanup failed'
      )
  } catch (error) {
    failure = error
  } finally {
    if (probe) {
      try {
        await probe.close()
        if (report) report.cleanup.probeClosed = probe.isClosed()
      } catch (error) {
        failure ??= error
        if (report)
          report.cleanup.tabCloseError = String(error.message ?? error)
      }
    }
    try {
      await page.bringToFront()
      if (report) report.cleanup.originalPageRestored = true
    } catch (error) {
      failure ??= error
      if (report)
        report.cleanup.originalPageRestoreError = String(error.message ?? error)
    }
  }
  report ??= {
    qualification: 'kernel-state-boundaries',
    ok: false,
    url,
    cases: [],
    cleanup: {},
    failure: { message: String(failure?.message ?? failure) },
  }
  report.diagnostics = diagnostics
  if (failure) {
    report.ok = false
    const error = new Error(
      `Kernel state qualification failed: ${failure.message ?? failure}`
    )
    error.evidence = report
    throw error
  }
  return report
}

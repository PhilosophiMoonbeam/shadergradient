// Import-safe Playwright helpers. Capability is not rendering acceptance.
// page.evaluate(observeSelectedRenderer, { renderer: actualRendererHandle, state })
// accepts a fixture-owned JSHandle; no constructors, queue submits or backend
// preferences can substitute for the initialized renderer and lifecycle state.
export function observeSelectedRenderer({ renderer, state }) {
  const initialized = renderer?.initialized === true
  const webgpu = renderer?.backend?.isWebGPUBackend === true
  const webgl2 = renderer?.backend?.isWebGLBackend === true
  const backend =
    initialized && webgpu !== webgl2
      ? webgpu
        ? 'webgpu'
        : 'commonWebGL2'
      : null
  return {
    initialized,
    selectedBackend: backend,
    lifecycleStatus: state?.status ?? null,
    // The adapter alone publishes ready after its selected final render.
    finalFrameReady:
      backend !== null &&
      state?.status === 'ready' &&
      state.backend === (backend === 'webgpu' ? 'webgpu' : 'webgl2'),
  }
}

// The caller owns the fresh page. Keep the navigation guard armed through
// fixture preparation and the snapshot, which takes time when probing WebGPU.
export async function navigateAndCaptureBackendCapabilities(
  page,
  expectedURL,
  { navigation, timeoutMs, beforeCapture } = {}
) {
  const url = new URL(expectedURL)
  if (!['http:', 'https:'].includes(url.protocol))
    throw new Error(`Expected a served capability document, got ${url.href}`)
  expectedURL = url.href
  const mainFrame = page.mainFrame()
  if (mainFrame.url() !== 'about:blank')
    throw new Error('First capability document requires a fresh page')

  let firstURL
  let subsequentURL
  let firstNavigationRequest
  const onRequest = (request) => {
    if (!request.isNavigationRequest()) return
    let frame
    try {
      frame = request.frame()
    } catch {
      // A child frame may not exist yet. The main frame already exists.
      return
    }
    if (frame !== mainFrame) return
    if (firstNavigationRequest === undefined) firstNavigationRequest = request
    else subsequentURL ??= request.url()
  }
  const onNavigate = (frame) => {
    if (frame !== mainFrame) return
    if (firstURL === undefined) firstURL = frame.url()
    // Playwright also emits this for History.replaceState. A same-URL
    // history update does not replace the committed capability document.
    else if (frame.url() !== expectedURL) subsequentURL ??= frame.url()
  }
  const assertFirstDocument = () => {
    if (firstURL !== expectedURL)
      throw new Error(
        `Capability first commit mismatch: expected ${expectedURL}, observed ${firstURL ?? 'no commit'}`
      )
    if (subsequentURL !== undefined || mainFrame.url() !== expectedURL)
      throw new Error(
        `Capability main frame navigated again before snapshot: ${subsequentURL ?? mainFrame.url()}`
      )
  }

  page.on('framenavigated', onNavigate)
  page.on('request', onRequest)
  try {
    const response = await page.goto(expectedURL, navigation)
    if (!response)
      throw new Error(
        `Capability navigation returned no response: ${expectedURL}`
      )
    const request = response.request()
    if (request.redirectedFrom())
      throw new Error(`Capability navigation redirected: ${expectedURL}`)
    const navigationStatus = response.status()
    if (!response.ok())
      throw new Error(
        `Capability navigation returned HTTP ${navigationStatus}: ${expectedURL}`
      )
    const navigationURL = response.url()
    if (navigationURL !== expectedURL || response.frame() !== mainFrame)
      throw new Error(
        `Capability navigation response mismatch: expected main-frame response for ${expectedURL}, observed ${navigationURL}`
      )
    if (request !== firstNavigationRequest)
      throw new Error(
        `Capability first navigation request mismatch: ${expectedURL}`
      )
    if (response.fromServiceWorker())
      throw new Error(
        `Capability navigation was served by a service worker: ${expectedURL}`
      )

    assertFirstDocument()
    let capabilities
    try {
      if (beforeCapture) {
        await beforeCapture({ navigationURL, navigationStatus })
        assertFirstDocument()
      }
      capabilities = await captureBackendCapabilities(page, {
        timeoutMs,
        expectedURL,
      })
    } finally {
      assertFirstDocument()
    }
    return { navigationURL, navigationStatus, capabilities }
  } finally {
    page.off('framenavigated', onNavigate)
    page.off('request', onRequest)
  }
}

export async function captureBackendCapabilities(
  page,
  { timeoutMs = 10_000, expectedURL } = {}
) {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000)
    throw new RangeError('Capability timeout must be between 1 and 30000 ms')
  if (expectedURL !== undefined) {
    const url = new URL(expectedURL)
    if (!['http:', 'https:'].includes(url.protocol))
      throw new Error(`Expected a served capability document, got ${url.href}`)
    expectedURL = url.href
  }
  return await page.evaluate(
    async ({ timeoutMs, expectedURL }) => {
      const readDocument = () => {
        const url = location.href
        const origin = globalThis.origin
        if (
          expectedURL !== undefined &&
          (url !== expectedURL || origin !== new URL(expectedURL).origin)
        )
          throw new Error(
            `Capability document identity mismatch: expected ${expectedURL}, observed ${url} (origin ${origin})`
          )
        return { url, origin }
      }
      const documentIdentity = expectedURL === undefined ? null : readDocument()
      const result = {
        secureContext: isSecureContext,
        ...documentIdentity,
        navigatorGPU: Boolean(navigator.gpu),
        adapter: {
          status: 'unavailable',
          classification: 'unknown',
          info: null,
        },
        webgl2: false,
        version: null,
        vendor: null,
        renderer: null,
        selectedBackend: null,
        renderingAcceptance: false,
      }
      if (navigator.gpu) {
        let timer
        try {
          const adapter = await Promise.race([
            navigator.gpu.requestAdapter(),
            new Promise((_, reject) => {
              timer = setTimeout(
                () => reject(new Error('requestAdapter timed out')),
                timeoutMs
              )
            }),
          ])
          if (adapter) {
            const info = adapter.info
            const description = [
              info?.vendor,
              info?.architecture,
              info?.device,
              info?.description,
            ]
              .filter(Boolean)
              .join(' ')
            const fallback =
              adapter.isFallbackAdapter ?? info?.isFallbackAdapter
            const software =
              fallback === true ||
              /swiftshader|llvmpipe|lavapipe|software/i.test(description)
            result.adapter = {
              status: 'available',
              classification: software ? 'software' : 'unknown',
              // A non-fallback adapter is not proof of physical hardware.
              isFallbackAdapter:
                typeof fallback === 'boolean' ? fallback : null,
              info: info
                ? {
                    vendor: info.vendor,
                    architecture: info.architecture,
                    device: info.device,
                    description: info.description,
                  }
                : null,
            }
          } else result.adapter.status = 'null'
        } catch (error) {
          result.adapter.status = 'error'
          result.adapter.error = String(error)
        } finally {
          clearTimeout(timer)
        }
      }
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl2')
      if (gl) {
        try {
          const ext = gl.getExtension('WEBGL_debug_renderer_info')
          result.webgl2 = true
          result.version = gl.getParameter(gl.VERSION)
          result.vendor = ext
            ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)
            : null
          result.renderer = ext
            ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
            : null
        } finally {
          gl.getExtension('WEBGL_lose_context')?.loseContext()
        }
      }
      if (documentIdentity) readDocument()
      return result
    },
    { timeoutMs, expectedURL }
  )
}

import {
  LinearSRGBColorSpace,
  NoToneMapping,
  Vector2,
  Vector4,
  WebGPURenderer,
} from 'three/webgpu'
import { createLifecycle } from './lifecycle'
import { trackTextureBindings } from './texture-retirement'
import type {
  FrameSize,
  GradientError,
  LifecycleToken,
  RendererBackend,
  RendererOptions,
  RendererOwner,
} from './types'

type RendererFailure = Error & GradientError

function failure(
  message: string,
  cause?: unknown,
  code: GradientError['code'] = 'renderer'
): RendererFailure {
  return Object.assign(new Error(message), { code, message, cause })
}

function hasBackendFlag(renderer: WebGPURenderer, flag: string): boolean {
  const backend = renderer.backend
  return flag in backend && Reflect.get(backend, flag) === true
}

/** Inspect the initialized backend, never the renderer family or preference. */
export function getRendererBackend(
  renderer: WebGPURenderer
): RendererBackend | undefined {
  if (!renderer.initialized) return undefined
  const gpu = hasBackendFlag(renderer, 'isWebGPUBackend')
  const gl = hasBackendFlag(renderer, 'isWebGLBackend')
  return gpu === gl ? undefined : gpu ? 'webgpu' : 'webgl2'
}

// @types/three 0.186 omits the real public WebGPUBackend.device and declares
// onError's structured payload as a string. Narrow the actual runtime values
// locally instead of changing shared interfaces or casting a backend identity.
interface NativeDevice {
  readonly lost: PromiseLike<unknown>
}

function isNativeDevice(value: unknown): value is NativeDevice {
  if (typeof value !== 'object' || value === null || !('lost' in value))
    return false
  const lost = value.lost
  return (
    typeof lost === 'object' &&
    lost !== null &&
    'then' in lost &&
    typeof lost.then === 'function'
  )
}

function nativeDevice(renderer: WebGPURenderer): NativeDevice | undefined {
  const backend = renderer.backend
  if (!hasBackendFlag(renderer, 'isWebGPUBackend') || !('device' in backend))
    return undefined
  return isNativeDevice(backend.device) ? backend.device : undefined
}

function detail(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'object' && value !== null) {
    if ('message' in value && typeof value.message === 'string')
      return value.message
    if ('type' in value && typeof value.type === 'string') return value.type
  }
  return 'Unknown backend failure'
}

// r186 WebGLBackend.init is synchronous: native getContext (line 230) precedes
// its listener acquisition (249). A null result otherwise reaches a constructor
// error whose cleanup dereferences null extensions before removing the listener.
// Guard only that acquisition, not existing listeners or Three's animation.
class OwnedRenderer extends WebGPURenderer {
  readonly firstBackend = this.backend
  private pendingInitialization: Promise<this> | undefined
  private emptyWebGL: WebGPURenderer['backend'] | undefined
  private retireTextureBindings: (() => void) | undefined

  override init(): Promise<this> {
    if (this.pendingInitialization) return this.pendingInitialization
    // ES2021 is the package's supported public/runtime library baseline.
    let resolve!: (renderer: this) => void
    let reject!: (cause: unknown) => void
    this.pendingInitialization = new Promise((accept, decline) => {
      resolve = accept
      reject = decline
    })
    const owner = this
    let selected = this.backend
    let restoreBackendInit: (() => void) | undefined

    function guardWebGL(backend: WebGPURenderer['backend']): void {
      restoreBackendInit?.()
      restoreBackendInit = undefined
      if (!('isWebGLBackend' in backend) || backend.isWebGLBackend !== true)
        return
      // Until native WebGL acquisition succeeds this backend owns no context,
      // listener, textures, or query pools. Do not run r186's null cleanup path.
      owner.emptyWebGL = backend
      const initDescriptor = Object.getOwnPropertyDescriptor(backend, 'init')
      const originalInit = backend.init
      let wrapped = false
      const restoreMethod = (): void => {
        if (!wrapped) return
        wrapped = false
        if (initDescriptor)
          Object.defineProperty(backend, 'init', initDescriptor)
        else Reflect.deleteProperty(backend, 'init')
      }
      Object.defineProperty(backend, 'init', {
        configurable: initDescriptor?.configurable ?? true,
        enumerable: initDescriptor?.enumerable ?? false,
        writable: initDescriptor?.writable ?? true,
        value(renderer: Parameters<typeof originalInit>[0]): void {
          const canvas = renderer.domElement
          const contextDescriptor = Object.getOwnPropertyDescriptor(
            canvas,
            'getContext'
          )
          const originalContext = canvas.getContext
          let depth = 0
          let intercepted = false
          let active = true
          try {
            Object.defineProperty(canvas, 'getContext', {
              configurable: contextDescriptor?.configurable ?? true,
              enumerable: contextDescriptor?.enumerable ?? false,
              writable: contextDescriptor?.writable ?? true,
              value(
                this: HTMLCanvasElement,
                contextId: string,
                attributes?: unknown
              ): RenderingContext | null {
                const outermost = depth === 0
                depth++
                try {
                  const context = originalContext.call(
                    this,
                    contextId,
                    attributes
                  )
                  if (
                    active &&
                    outermost &&
                    this === canvas &&
                    contextId === 'webgl2'
                  ) {
                    if (context === null)
                      throw failure(
                        'The selected common WebGL2 backend is unavailable.',
                        undefined,
                        'unsupported-webgl'
                      )
                    owner.emptyWebGL = undefined
                  }
                  // Synchronous webglcontextcreationerror handlers may call
                  // getContext recursively; those calls retain native behavior.
                  return context
                } finally {
                  depth--
                }
              },
            })
            intercepted = true
            return originalInit.call(backend, renderer)
          } finally {
            active = false
            // Never carry a canvas method interception across an await.
            if (intercepted) {
              if (contextDescriptor)
                Object.defineProperty(canvas, 'getContext', contextDescriptor)
              else Reflect.deleteProperty(canvas, 'getContext')
            }
            restoreMethod()
          }
        },
      })
      wrapped = true
      restoreBackendInit = restoreMethod
    }

    // Only auto selection needs interception of the public backend slot.
    // WebGPUBackend itself is never modified.
    void (async () => {
      let descriptor: PropertyDescriptor | undefined
      let intercepted = false
      try {
        if (!hasBackendFlag(this, 'isWebGLBackend')) {
          descriptor = Object.getOwnPropertyDescriptor(this, 'backend')
          if (!descriptor || !('value' in descriptor))
            throw failure(
              'Owned renderer backend must retain its public data property.'
            )
          Object.defineProperty(this, 'backend', {
            configurable: true,
            enumerable: descriptor.enumerable,
            get: () => selected,
            set(backend: WebGPURenderer['backend']) {
              selected = backend
              guardWebGL(backend)
            },
          })
          intercepted = true
        }
        guardWebGL(selected)
        const renderer = await super.init()
        this.retireTextureBindings = trackTextureBindings(renderer)
        return renderer
      } finally {
        restoreBackendInit?.()
        if (intercepted)
          Object.defineProperty(this, 'backend', {
            ...descriptor,
            value: selected,
          })
      }
    })().then(resolve, reject)
    return this.pendingInitialization
  }

  override async dispose(): Promise<void> {
    const selected = this.backend
    let errors: unknown[] | undefined
    const retire = this.retireTextureBindings
    this.retireTextureBindings = undefined
    try {
      retire?.()
    } catch (cause) {
      errors = [cause]
    }
    try {
      if (this.initialized) {
        await super.dispose()
      } else if (selected !== this.emptyWebGL) {
        // Uninitialized Renderer.dispose calls unawaited setAnimationLoop(null),
        // retrying rejected init. Release actual partial backend ownership via
        // its public method instead; no private readiness/animation flags.
        if (!('dispose' in selected) || typeof selected.dispose !== 'function')
          throw failure('The selected backend has no public disposal method.')
        await selected.dispose()
      }
    } catch (cause) {
      if (errors) errors.push(cause)
      else errors = [cause]
    }
    // WebGPU can acquire a device and then fail updateSize before falling back.
    // Retain and retire that original backend even when fallback later succeeds.
    if (
      this.firstBackend !== selected &&
      this.firstBackend !== this.emptyWebGL
    ) {
      try {
        const abandoned = this.firstBackend
        if (
          !('dispose' in abandoned) ||
          typeof abandoned.dispose !== 'function'
        )
          throw failure('The original backend has no public disposal method.')
        await abandoned.dispose()
      } catch (cause) {
        if (errors) errors.push(cause)
        else errors = [cause]
      }
    }
    if (errors)
      throw new AggregateError(errors, 'Owned backend cleanup failed.')
  }
}

/** One lazy renderer generation. The caller owns every render and scheduler. */
export function createRendererOwner(
  options: RendererOptions = {}
): RendererOwner {
  const lifecycle = createLifecycle()
  let instance: WebGPURenderer | undefined
  let canvas: HTMLCanvasElement | undefined
  let initialization: Promise<WebGPURenderer | undefined> | undefined
  let initializationSettled: Promise<void> | undefined
  let cleanup: Promise<void> | undefined
  let retirement: Promise<void> | undefined
  let originalDispose: (() => Promise<void>) | undefined
  let detachCallbacks: (() => void) | undefined
  let device: NativeDevice | undefined
  let restoreCanvas: HTMLCanvasElement | undefined
  let frameEvent:
    | { readonly type: 'frame'; readonly token: LifecycleToken }
    | undefined
  let hasSize = false
  let bufferWidth = 0
  let bufferHeight = 0
  let dpr = 1
  const logicalSize = new Vector2()
  const rectangle = new Vector4()

  function notifyError(error: GradientError): void {
    try {
      options.onError?.(error)
    } catch (cause) {
      // A consumer callback must not turn native device promises or teardown
      // observers into unhandled rejections. Do not silently discard its error.
      console.error('ShaderGradient renderer onError callback failed:', cause)
    }
  }

  function current(token: LifecycleToken): boolean {
    return lifecycle.token === token
  }

  function usable(token: LifecycleToken): boolean {
    const status = lifecycle.state.status
    return current(token) && (status === 'initialized' || status === 'ready')
  }

  function interrupted(): undefined {
    const state = lifecycle.state
    if (
      state.status === 'error' ||
      state.status === 'unsupported' ||
      state.status === 'lost'
    )
      throw state.error
    return undefined
  }

  function removeRestorationListener(): void {
    restoreCanvas?.removeEventListener('webglcontextrestored', restored)
    restoreCanvas = undefined
  }

  function restored(): void {
    if (
      lifecycle.state.status !== 'lost' ||
      lifecycle.state.backend !== 'webgl2'
    )
      return
    // Recovery belongs to the Canvas adapter: retiring this owner announces the
    // real restoration boundary, but never reinitializes its old renderer.
    void dispose()
  }

  function releaseRenderer(): Promise<void> {
    if (cleanup) return cleanup
    device = undefined
    detachCallbacks?.()
    detachCallbacks = undefined
    cleanup = Promise.resolve().then(async () => {
      try {
        await initializationSettled
        if (!instance || !originalDispose) return
        let errors: unknown[] | undefined
        try {
          if (instance.initialized) await instance.setAnimationLoop(null)
        } catch (cause) {
          errors = [cause]
        }
        try {
          await originalDispose()
        } catch (cause) {
          if (!errors) throw cause
          errors.push(cause)
        }
        if (errors) {
          if (errors.length === 1) throw errors[0]
          throw new AggregateError(errors, 'Owned renderer shutdown failed.')
        }
      } catch (cause) {
        const error = failure('Owned renderer disposal failed.', cause)
        notifyError(error)
        throw error
      } finally {
        // Settled initialization promises can themselves retain the renderer.
        // Only the shared cleanup/retirement promises remain owner authority.
        instance = undefined
        canvas = undefined
        originalDispose = undefined
        frameEvent = undefined
        initialization = undefined
        initializationSettled = undefined
        if (
          lifecycle.state.status !== 'lost' ||
          lifecycle.state.backend !== 'webgl2'
        )
          removeRestorationListener()
      }
    })
    // Framework teardown may ignore its returned promise. Reporting happens
    // before references are released; preserve and observe the same rejection.
    void cleanup.catch(() => {})
    return cleanup
  }

  function stopWithError(
    token: LifecycleToken,
    error: GradientError,
    lost = false
  ): void {
    if (!current(token)) return
    const status = lifecycle.state.status
    if (
      status !== 'initializing' &&
      status !== 'initialized' &&
      status !== 'ready'
    )
      return
    if (
      lost &&
      status !== 'initializing' &&
      lifecycle.state.backend === 'webgl2'
    ) {
      restoreCanvas = canvas
      restoreCanvas?.addEventListener('webglcontextrestored', restored)
    }
    const accepted = lifecycle.dispatch(
      lost && status !== 'initializing'
        ? { type: 'lose', token, error }
        : {
            type: 'fail',
            token,
            error,
            unsupported: error.code === 'unsupported-webgl',
          }
    )
    if (!accepted) return
    // The transition revokes authority before any GPU destruction, even when
    // onState synchronously calls dispose, initialize, or completeFrame.
    void releaseRenderer()
    notifyError(error)
  }

  function reportError(error: GradientError): void {
    stopWithError(lifecycle.token, error)
  }

  function installObservers(
    renderer: WebGPURenderer,
    token: LifecycleToken
  ): void {
    const originalLost = renderer.onDeviceLost
    const originalError = renderer.onError
    const onDeviceLost: WebGPURenderer['onDeviceLost'] = (info) => {
      if (
        !current(token) ||
        (info.api === 'WebGPU' &&
          !hasBackendFlag(renderer, 'isWebGPUBackend')) ||
        (info.api === 'WebGL' && !hasBackendFlag(renderer, 'isWebGLBackend'))
      )
        return
      try {
        originalLost.call(renderer, info)
      } catch (cause) {
        stopWithError(
          token,
          failure('Three device-loss callback failed.', cause)
        )
        return
      }
      stopWithError(
        token,
        failure(
          `Renderer ${info.api} device/context lost: ${info.message}`,
          info,
          'context-lost'
        ),
        true
      )
    }
    const onError: WebGPURenderer['onError'] = (info) => {
      if (!current(token)) return
      const payload: unknown = info
      if (typeof payload === 'object' && payload !== null && 'api' in payload) {
        if (
          (payload.api === 'WebGPU' &&
            !hasBackendFlag(renderer, 'isWebGPUBackend')) ||
          (payload.api === 'WebGL' &&
            !hasBackendFlag(renderer, 'isWebGLBackend'))
        )
          return
      }
      try {
        originalError.call(renderer, info)
      } catch (cause) {
        stopWithError(
          token,
          failure('Three backend-error callback failed.', cause)
        )
        return
      }
      stopWithError(
        token,
        failure(`Renderer backend error: ${detail(info)}`, info)
      )
    }
    const ownedCanvas = renderer.domElement
    const contextLost = (event: Event): void => {
      if (!current(token) || getRendererBackend(renderer) !== 'webgl2') return
      event.preventDefault()
      stopWithError(
        token,
        failure(
          `Renderer WebGL context lost: ${detail(event)}`,
          event,
          'context-lost'
        ),
        true
      )
    }
    renderer.onDeviceLost = onDeviceLost
    renderer.onError = onError
    ownedCanvas.addEventListener('webglcontextlost', contextLost)
    detachCallbacks = () => {
      ownedCanvas.removeEventListener('webglcontextlost', contextLost)
      if (renderer.onDeviceLost === onDeviceLost)
        renderer.onDeviceLost = originalLost
      if (renderer.onError === onError) renderer.onError = originalError
    }
  }

  function observeDevice(
    renderer: WebGPURenderer,
    token: LifecycleToken
  ): void {
    const observed = nativeDevice(renderer)
    if (!observed)
      throw failure(
        'Initialized WebGPU backend did not expose its real GPUDevice.lost promise.'
      )
    const backend = renderer.backend
    device = observed
    const owned = (): boolean =>
      usable(token) &&
      instance === renderer &&
      renderer.backend === backend &&
      device === observed &&
      nativeDevice(renderer) === observed
    void Promise.resolve(observed.lost).then(
      (info) => {
        if (!owned()) return
        stopWithError(
          token,
          failure(
            `Renderer WebGPU device lost: ${detail(info)}`,
            info,
            'context-lost'
          ),
          true
        )
      },
      (cause) => {
        if (owned())
          stopWithError(
            token,
            failure('GPUDevice.lost observation rejected.', cause)
          )
      }
    )
  }

  function applySize(renderer: WebGPURenderer): void {
    if (!hasSize) return
    // Avoid a quotient rounding just below an integer physical edge when Three
    // floors it again. No canvas CSS mutation, direct backing-store writes, or
    // temporary vectors are needed, including repeated paused reconciliation.
    let width = bufferWidth / dpr
    let height = bufferHeight / dpr
    if (Math.floor(width * dpr) < bufferWidth)
      width += Math.max(Number.MIN_VALUE, width * Number.EPSILON)
    if (Math.floor(height * dpr) < bufferHeight)
      height += Math.max(Number.MIN_VALUE, height * Number.EPSILON)
    renderer.getSize(logicalSize)
    if (
      renderer.getPixelRatio() !== dpr ||
      logicalSize.x !== width ||
      logicalSize.y !== height ||
      renderer.domElement.width !== bufferWidth ||
      renderer.domElement.height !== bufferHeight
    )
      renderer.setDrawingBufferSize(width, height, dpr)
    renderer.getViewport(rectangle)
    if (
      rectangle.x !== 0 ||
      rectangle.y !== 0 ||
      rectangle.z !== width ||
      rectangle.w !== height
    )
      renderer.setViewport(0, 0, width, height)
    renderer.getScissor(rectangle)
    if (
      rectangle.x !== 0 ||
      rectangle.y !== 0 ||
      rectangle.z !== width ||
      rectangle.w !== height
    )
      renderer.setScissor(0, 0, width, height)
  }

  async function initializeInstance(
    renderer: WebGPURenderer,
    token: LifecycleToken
  ): Promise<WebGPURenderer | undefined> {
    try {
      await renderer.init()
      if (!current(token)) return interrupted()
      const backend = getRendererBackend(renderer)
      if (!backend)
        throw failure(
          'Renderer initialization did not produce a recognized initialized backend.'
        )
      applySize(renderer)
      if (!current(token)) return interrupted()
      frameEvent = { type: 'frame', token }
      lifecycle.dispatch({ type: 'initialized', token, backend })
      if (!usable(token)) return interrupted()
      if (backend === 'webgpu') observeDevice(renderer, token)
      return usable(token) ? renderer : interrupted()
    } catch (cause) {
      if (!current(token)) return interrupted()
      // Only our observed null native acquisition means unavailable. A native
      // getContext exception is an initialization error, not capability evidence.
      const unsupported =
        typeof cause === 'object' &&
        cause !== null &&
        'code' in cause &&
        cause.code === 'unsupported-webgl'
      const error = failure(
        unsupported
          ? 'The selected common WebGL2 backend is unavailable.'
          : 'Renderer initialization failed.',
        cause,
        unsupported ? 'unsupported-webgl' : 'renderer'
      )
      stopWithError(token, error)
      throw error
    }
  }

  function initialize(
    ownedCanvas: HTMLCanvasElement
  ): Promise<WebGPURenderer | undefined> {
    const status = lifecycle.state.status
    if (
      status !== 'deferred' &&
      status !== 'initializing' &&
      status !== 'initialized' &&
      status !== 'ready'
    )
      return Promise.resolve(undefined)
    if (initialization) {
      if (canvas === ownedCanvas) return initialization
      const error = failure(
        'A renderer owner cannot initialize a different canvas.'
      )
      reportError(error)
      const rejected = Promise.reject<WebGPURenderer | undefined>(error)
      void rejected.catch(() => {})
      return rejected
    }
    canvas = ownedCanvas
    let resolve!: (renderer: WebGPURenderer | undefined) => void
    let reject!: (cause: unknown) => void
    initialization = new Promise((accept, decline) => {
      resolve = accept
      reject = decline
    })
    initializationSettled = initialization.then(
      () => {},
      () => {}
    )
    lifecycle.dispatch({ type: 'initialize' })
    const token = lifecycle.token
    if (lifecycle.state.status !== 'initializing') {
      try {
        resolve(interrupted())
      } catch (cause) {
        reject(cause)
      }
      return initialization
    }
    try {
      const renderer = new OwnedRenderer({
        canvas: ownedCanvas,
        forceWebGL: options.backend === 'webgl2',
        // 'default' is the WebGL spelling; omission is r186 WebGPU's default.
        powerPreference:
          options.powerPreference === 'default'
            ? undefined
            : options.powerPreference,
      })
      // r186's common WebGL backend does not read preserveDrawingBuffer or
      // powerPreference as WebGL context attributes. Do not invent support.
      originalDispose = renderer.dispose.bind(renderer)
      renderer.dispose = dispose
      instance = renderer
      installObservers(renderer, token)
      renderer.outputColorSpace = LinearSRGBColorSpace
      renderer.toneMapping = NoToneMapping
      void initializeInstance(renderer, token).then(resolve, reject)
    } catch (cause) {
      const error = failure('Renderer construction failed.', cause)
      stopWithError(token, error)
      reject(error)
    }
    return initialization
  }

  function resize(size: FrameSize): void {
    const status = lifecycle.state.status
    if (
      status !== 'deferred' &&
      status !== 'initializing' &&
      status !== 'initialized' &&
      status !== 'ready'
    )
      return
    if (
      !Number.isFinite(size.width) ||
      size.width <= 0 ||
      !Number.isFinite(size.height) ||
      size.height <= 0 ||
      !Number.isFinite(size.dpr) ||
      size.dpr <= 0 ||
      !Number.isFinite(size.bufferWidth) ||
      !Number.isFinite(size.bufferHeight)
    )
      return
    bufferWidth = Math.max(1, Math.floor(size.bufferWidth))
    bufferHeight = Math.max(1, Math.floor(size.bufferHeight))
    dpr = size.dpr
    hasSize = true
    if (instance?.initialized && usable(lifecycle.token)) {
      try {
        applySize(instance)
      } catch (cause) {
        reportError(failure('Renderer resize failed.', cause))
      }
    }
  }

  function dispose(): Promise<void> {
    if (retirement) return retirement
    let resolve!: () => void
    let reject!: (cause: unknown) => void
    retirement = new Promise((accept, decline) => {
      resolve = accept
      reject = decline
    })
    void retirement.catch(() => {})
    lifecycle.dispatch({ type: 'retire' })
    const token = lifecycle.token
    removeRestorationListener()
    void releaseRenderer().then(() => {
      lifecycle.dispatch({ type: 'dispose', token })
      resolve()
    }, reject)
    return retirement
  }

  const owner: RendererOwner = {
    get state() {
      return lifecycle.state
    },
    get renderer() {
      const status = lifecycle.state.status
      return status === 'initializing' ||
        status === 'initialized' ||
        status === 'ready'
        ? instance
        : undefined
    },
    get backend() {
      return lifecycle.state.backend
    },
    initialize,
    resize,
    completeFrame() {
      const event = frameEvent
      if (!event || !instance?.initialized || !usable(event.token)) return false
      return lifecycle.dispatch(event) && usable(event.token)
    },
    reportError,
    dispose,
  }
  if (options.onState)
    lifecycle.subscribe((state) => {
      try {
        options.onState?.(state)
      } catch (cause) {
        notifyError(failure('Renderer onState callback failed.', cause))
      }
    })
  return owner
}

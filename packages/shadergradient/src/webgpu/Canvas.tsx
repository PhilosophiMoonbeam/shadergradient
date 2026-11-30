import {
  Component,
  Suspense,
  useEffect,
  useInsertionEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  createRoot,
  events,
  extend,
  unmountComponentAtNode,
  useFrame,
  type ReconcilerRoot,
  type RootState,
} from '@react-three/fiber'
import { FiberProvider, useContextBridge } from 'its-fine'
import { defaultEnvBasePath } from '@shadergradient/core'
import {
  createRendererOwner,
  type CanvasSettings,
  type GradientError,
  type RendererBinding,
  type RendererOwner,
  type RendererState,
} from '@shadergradient/three'
import * as THREE from 'three/webgpu'
import {
  createCanvasCoordinator,
  GradientCanvasProvider,
  type CanvasCoordinator,
} from './context'
import type { CanvasFallbackState, ShaderGradientCanvasProps } from './types'

// SSR has no renderer owner; browser cleanup must precede the next native frame.
const useBrowserLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect

const deferred = (): RendererState => ({ status: 'deferred', generation: 0 })
const density = (value: number | undefined) =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : 1
const fieldOfView = (value: number | undefined) =>
  value !== undefined && Number.isFinite(value) && value > 0 && value < 180
    ? value
    : 45

interface CanvasSession {
  coordinator?: CanvasCoordinator
  start(): void
  stop(): Promise<void>
  invalidate(): void
  resize(entry?: ResizeObserverEntry | Event): void
  renderScene(): void
  sceneReady(ready: boolean): void
  activityChanged(): void
  fail(cause: unknown): void
  controls(delta: number): void
  animation(delta: number): void
  render(delta: number): void
}

interface CanvasLifetime {
  session: CanvasSession
  state?: RendererState
  stopping: boolean
}

class SceneBoundary extends Component<
  { children?: ReactNode; fail: (cause: unknown) => void },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(cause: unknown) {
    this.props.fail(cause)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

function SceneCommitted({ session }: { session: CanvasSession }) {
  useLayoutEffect(() => {
    session.sceneReady(true)
    return () => session.sceneReady(false)
  }, [session])
  return null
}

function ScenePending({ session }: { session: CanvasSession }) {
  useLayoutEffect(() => {
    session.sceneReady(false)
  }, [session])
  return null
}

function NativeScene({
  session,
  children,
}: {
  session: CanvasSession
  children?: ReactNode
}) {
  useFrame((_state, delta) => session.controls(delta), -2)
  useFrame((_state, delta) => session.animation(delta), -1)
  // Positive priority disables Fiber's automatic render. This is the only final path.
  useFrame((_state, delta) => session.render(delta), 1)
  const coordinator = session.coordinator!
  return (
    <GradientCanvasProvider
      lifecycle={coordinator.lifecycle}
      sceneContext={coordinator.sceneContext}
    >
      <SceneBoundary fail={session.fail}>
        <Suspense fallback={<ScenePending session={session} />}>
          {children}
          <SceneCommitted session={session} />
        </Suspense>
      </SceneBoundary>
    </GradientCanvasProvider>
  )
}

interface SessionOptions {
  surface: HTMLDivElement
  read(): ShaderGradientCanvasProps
  reducedMotion(): boolean
  scene(session: CanvasSession): ReactNode
  state(session: CanvasSession, state: RendererState): void
  error(
    error: GradientError,
    retirement: boolean,
    callbacks: ShaderGradientCanvasProps
  ): void
  restored(): void
}

function createSession(options: SessionOptions): CanvasSession {
  // A generation always gets a new canvas. Fiber 8's delayed cleanup can never
  // find or dispose the next generation's root or renderer.
  const canvas = document.createElement('canvas')
  canvas.style.cssText =
    'display:block;width:100%;height:100%;visibility:hidden'
  canvas.setAttribute('aria-hidden', 'true')
  options.surface.appendChild(canvas)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000)
  camera.position.z = 5
  // Own projection using true CSS dimensions, not raster-corrected dimensions.
  const fiberCamera = Object.assign(camera, { manual: true })
  const size = { width: 0, height: 0, dpr: 1, bufferWidth: 1, bufferHeight: 1 }
  let live = true
  let initialized = false
  let committed = false
  let dirty = true
  let previous: number | undefined
  let elapsed = 0
  let owner: RendererOwner
  let renderer: THREE.WebGPURenderer | undefined
  let binding: RendererBinding | undefined
  let root: ReconcilerRoot<HTMLCanvasElement> | undefined
  let state: RootState | undefined
  let originalInvalidate: RootState['invalidate'] | undefined
  let initialization: Promise<void> | undefined
  let frameworkRetirement: Promise<void> | undefined
  let retirement: Promise<void> | undefined
  let loopInstallation: Promise<void> | undefined
  let rendererFailure: GradientError | undefined
  let lostFallback = false
  let observingRestore = false
  let configuration = Promise.resolve()
  let configurationRevision = 0
  const diagnostics = new WeakMap<GradientError, ShaderGradientCanvasProps>()
  let observedWidth = -1
  let observedHeight = -1
  let observedCssWidth = ''
  let observedCssHeight = ''
  let observedInsetWidth = 0
  let observedInsetHeight = 0
  let retirementCallbacks: ShaderGradientCanvasProps | undefined

  const settings: CanvasSettings = {
    get pixelDensity() {
      return density(options.read().pixelDensity)
    },
    get fov() {
      return fieldOfView(options.read().fov)
    },
    get envBasePath() {
      return options.read().envBasePath ?? defaultEnvBasePath
    },
    get respectReducedMotion() {
      return options.read().respectReducedMotion ?? true
    },
    get portableTransmission() {
      return options.read().portableTransmission ?? false
    },
  }

  function notifyError(error: GradientError): void {
    options.error(
      error,
      error !== rendererFailure,
      diagnostics.get(error) ?? retirementCallbacks ?? options.read()
    )
  }

  function fail(cause: unknown): void {
    if (!live) return
    const error: GradientError = {
      code: 'renderer',
      message: 'The owned native Fiber Canvas failed.',
      cause,
    }
    owner.reportError(error)
  }

  function usable(): boolean {
    const status = owner.state.status
    return live && (status === 'initialized' || status === 'ready')
  }

  function invalidate(): void {
    if (live) dirty = true
  }

  function correctRaster(): void {
    if (!renderer || !usable()) return
    const actualDpr = density(
      state?.get().viewport.dpr ?? settings.pixelDensity
    )
    size.dpr = actualDpr
    size.bufferWidth = Math.max(1, Math.floor(size.width * actualDpr))
    size.bufferHeight = Math.max(1, Math.floor(size.height * actualDpr))
    if (
      canvas.width !== size.bufferWidth ||
      canvas.height !== size.bufferHeight ||
      renderer.getPixelRatio() !== actualDpr
    )
      owner.resize(size)
  }

  function draw(): void {
    if (!renderer || !state || !usable()) return
    correctRaster()
    const current = state.get()
    renderer.render(current.scene, current.camera)
  }

  function drive(now: number): void {
    if (
      !usable() ||
      !state ||
      !committed ||
      size.width <= 0 ||
      size.height <= 0
    ) {
      previous = undefined
      return
    }
    const temporal = session.coordinator!.hasActiveWork()
    if (!dirty && !temporal) {
      previous = undefined
      return
    }
    const delta =
      temporal && previous !== undefined && Number.isFinite(now)
        ? Math.max(0, (now - previous) / 1000)
        : 0
    previous = temporal && Number.isFinite(now) ? now : undefined
    elapsed += delta
    // Clear before advancing: reentrant invalidation belongs to a later frame.
    dirty = false
    try {
      correctRaster()
    } catch (cause) {
      fail(cause)
      return
    }
    // The selected path handles graphics failures. Consumer exceptions escape;
    // Three's native loop has already scheduled its next callback.
    state.get().advance(elapsed, false)
  }

  function onCreated(created: RootState): void {
    if (!usable() || !renderer) return
    // Fiber 8 types gl as WebGLRenderer even for its public custom-renderer seam.
    const configuredRenderer: unknown = created.gl
    if (configuredRenderer !== renderer) {
      fail(new Error('Fiber replaced the initialized Canvas-owned renderer.'))
      return
    }
    state = created
    originalInvalidate = created.get().invalidate
    created.set({ invalidate })
    // Own events remain native Fiber events; the canvas is their exact target.
    created.events.connect?.(canvas)
    loopInstallation = Promise.resolve(renderer.setAnimationLoop(drive)).then(
      async () => {
        if (!live && renderer?.initialized)
          await renderer.setAnimationLoop(null)
      }
    )
    void loopInstallation.catch(fail)
    invalidate()
  }

  function configure() {
    if (!root || !renderer || !usable()) return
    return root.configure({
      gl: renderer,
      scene,
      camera: fiberCamera,
      events,
      frameloop: 'never',
      linear: true,
      flat: true,
      shadows: 'percentage',
      dpr: settings.pixelDensity,
      size: { width: size.width, height: size.height, top: 0, left: 0 },
      onCreated,
    })
  }

  function measure(entry?: ResizeObserverEntry): void {
    const surface = options.surface
    const style = surface.ownerDocument.defaultView!.getComputedStyle(surface)
    const pixels = (value: string) => Number.parseFloat(value) || 0
    const paddingWidth = pixels(style.paddingLeft) + pixels(style.paddingRight)
    const paddingHeight = pixels(style.paddingTop) + pixels(style.paddingBottom)
    const insetWidth =
      style.boxSizing === 'border-box'
        ? paddingWidth +
          pixels(style.borderLeftWidth) +
          pixels(style.borderRightWidth)
        : 0
    const insetHeight =
      style.boxSizing === 'border-box'
        ? paddingHeight +
          pixels(style.borderTopWidth) +
          pixels(style.borderBottomWidth)
        : 0
    let width = 0
    let height = 0
    if (surface.getClientRects().length > 0) {
      if (entry?.target === surface) {
        width = observedWidth = entry.contentRect.width
        height = observedHeight = entry.contentRect.height
        observedCssWidth = style.width
        observedCssHeight = style.height
        observedInsetWidth = insetWidth
        observedInsetHeight = insetHeight
      } else {
        // CSS used sizes and RO's content box exclude transforms. Retain RO's
        // fractional precision only while the corresponding layout is current.
        width =
          observedWidth >= 0 &&
          observedCssWidth === style.width &&
          observedInsetWidth === insetWidth
            ? observedWidth
            : Number.parseFloat(style.width) - insetWidth
        height =
          observedHeight >= 0 &&
          observedCssHeight === style.height &&
          observedInsetHeight === insetHeight
            ? observedHeight
            : Number.parseFloat(style.height) - insetHeight
        if (!Number.isFinite(width)) width = surface.clientWidth - paddingWidth
        if (!Number.isFinite(height))
          height = surface.clientHeight - paddingHeight
      }
    }
    size.width = Math.max(0, width)
    size.height = Math.max(0, height)
    size.dpr = settings.pixelDensity
    size.bufferWidth = Math.max(1, Math.floor(size.width * size.dpr))
    size.bufferHeight = Math.max(1, Math.floor(size.height * size.dpr))
    camera.fov = settings.fov
    camera.aspect =
      size.width > 0 && size.height > 0 ? size.width / size.height : 1
    camera.updateProjectionMatrix()
    owner.resize(size)
  }

  function resize(entry?: ResizeObserverEntry | Event): void {
    if (!live) return
    measure(entry && 'contentRect' in entry ? entry : undefined)
    invalidate()
    if (!root || !initialized || !usable()) return
    const revision = ++configurationRevision
    // Fiber 8 returns the root; Fiber 9 returns a tracked promise. Await both.
    configuration = configuration
      .then(async () => {
        if (!usable() || revision !== configurationRevision) return
        await configure()
        if (!usable()) return
        correctRaster()
        invalidate()
      })
      .catch(fail)
  }

  function retireFramework(): Promise<void> {
    if (frameworkRetirement) return frameworkRetirement
    session.coordinator?.deactivate()
    committed = false
    previous = undefined
    canvas.style.visibility = 'hidden'
    const retiringRoot = root
    let driverFailure: GradientError | undefined
    let disconnectFailure: GradientError | undefined
    retirementCallbacks ??= options.read()
    const callbacks = retirementCallbacks
    frameworkRetirement = (async () => {
      try {
        await loopInstallation
      } catch {
        // The installation rejection is already observed by fail().
      }
      if (renderer?.initialized) {
        try {
          await renderer.setAnimationLoop(null)
        } catch (cause) {
          driverFailure = {
            code: 'renderer',
            message: 'Stopping the owned renderer driver failed.',
            cause,
          }
          diagnostics.set(driverFailure, callbacks)
        }
      }
      if (
        state &&
        originalInvalidate &&
        state.get().invalidate === invalidate
      ) {
        state.set({ invalidate: originalInvalidate })
      }
      if (retiringRoot) {
        // Fiber 8.18/9.0.4 swallow a thrown disconnect before their callback.
        // Contain that one public event-manager operation until Fiber's real
        // delayed drain finishes, then reject with the original cause.
        const retiringState = state?.get()
        const disconnect = retiringState?.events.disconnect
        const guardedDisconnect = function (this: RootState['events']) {
          try {
            return disconnect?.call(this)
          } catch (cause) {
            disconnectFailure = {
              code: 'renderer',
              message: 'Disconnecting owned Fiber events failed.',
              cause,
            }
            diagnostics.set(disconnectFailure, callbacks)
          }
        }
        retiringState?.setEvents({ disconnect: guardedDisconnect })
        await new Promise<void>((resolve, reject) => {
          unmountComponentAtNode(canvas, () => {
            state = undefined
            root = undefined
            if (disconnectFailure) reject(disconnectFailure)
            else resolve()
          })
        })
      }
      state = undefined
      root = undefined
      if (driverFailure) throw driverFailure
    })()
    void frameworkRetirement.catch((cause) => {
      notifyError(
        disconnectFailure && cause === disconnectFailure
          ? disconnectFailure
          : driverFailure && cause === driverFailure
            ? driverFailure
            : {
                code: 'renderer',
                message: 'Native Fiber retirement failed.',
                cause,
              }
      )
      if (driverFailure && cause !== driverFailure) notifyError(driverFailure)
    })
    return frameworkRetirement
  }

  function restored(): void {
    if (!live || !lostFallback) return
    options.restored()
  }

  function rendererState(next: RendererState): void {
    // The owner's initial callback runs before createRendererOwner returns.
    if (!owner) return
    if (
      next.status === 'lost' ||
      next.status === 'error' ||
      next.status === 'unsupported'
    ) {
      rendererFailure = next.error
      // Owner dispatches state before onError; public state callbacks may
      // synchronously commit replacement props in between those channels.
      diagnostics.set(next.error, options.read())
      canvas.style.visibility = 'hidden'
      lostFallback = next.status === 'lost' && next.backend === 'webgl2'
      if (lostFallback && !observingRestore) {
        observingRestore = true
        // Run before the owner's bubble listener can acknowledge disposal and
        // remove this generation's recovery listener between native callbacks.
        canvas.addEventListener('webglcontextrestored', restored, true)
      }
      // Error state remains observable. The owner itself stops/releases a failed
      // backend; explicit Canvas retirement is still the awaited final boundary.
      void retireFramework()
    } else if (next.status === 'ready' && live) {
      canvas.style.visibility = 'visible'
    }
    options.state(session, next)
  }

  const session: CanvasSession = {
    start() {
      const props = options.read()
      owner = createRendererOwner({
        backend: props.backend,
        preserveDrawingBuffer: props.preserveDrawingBuffer,
        powerPreference: props.powerPreference,
        onState: rendererState,
        onError: notifyError,
      })
      rendererState(owner.state)
      if (!live) return
      measure()
      // Attach rejection handling in the same turn as initialization.
      initialization = (async () => {
        renderer = await owner.initialize(canvas)
        if (!renderer || !usable() || !owner.backend) return
        binding = { kind: 'common', renderer, backend: owner.backend }
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace
        renderer.toneMapping = THREE.NoToneMapping
        session.coordinator = createCanvasCoordinator({
          scene,
          settings,
          active: () => live && (options.read().active ?? true),
          reducedMotion: options.reducedMotion,
          canvas: () => canvas,
          binding: () => (usable() ? binding : undefined),
          state: () => owner.state,
          size: () => size,
          ownership: 'canvas',
          invalidate,
          completeFrame: () => usable() && owner.completeFrame(),
          reportError: (error) => owner.reportError(error),
        })
        extend(THREE)
        root = createRoot(canvas)
        await configure()
        if (!usable()) return
        initialized = true
        correctRaster()
        session.renderScene()
      })().catch(fail)
    },
    stop() {
      if (retirement) return retirement
      retirementCallbacks ??= options.read()
      live = false
      dirty = false
      previous = undefined
      session.coordinator?.deactivate()
      canvas.removeEventListener('webglcontextrestored', restored, true)
      canvas.remove()
      // During init there is no framework root: revoke the owner's generation
      // synchronously so a late init can never hand its renderer to Fiber.
      const canceledInitialization = !root ? owner.dispose() : undefined
      retirement = (async () => {
        try {
          const drains = await Promise.allSettled([
            retireFramework(),
            initialization,
            configuration,
          ])
          for (const drain of drains)
            if (drain.status === 'rejected') throw drain.reason
        } finally {
          await (canceledInitialization ?? owner.dispose())
        }
      })()
      // Owner and framework boundaries already report their original errors.
      // Observe the shared rejection without delivering the same failure twice.
      void retirement.catch(() => {})
      return retirement
    },
    invalidate,
    activityChanged() {
      previous = undefined
      invalidate()
    },
    resize,
    renderScene() {
      if (!usable() || !initialized || !root) return
      try {
        root.render(options.scene(session))
        invalidate()
      } catch (cause) {
        fail(cause)
      }
    },
    sceneReady(ready) {
      committed = ready && usable()
      if (committed) invalidate()
      else previous = undefined
    },
    fail,
    controls(delta) {
      session.coordinator?.runPhase('controls', delta)
    },
    animation(delta) {
      session.coordinator?.runPhase('animation', delta)
    },
    render(delta) {
      if (committed && usable()) session.coordinator?.render(delta, draw)
    },
  }
  return session
}

function CanvasImpl(props: ShaderGradientCanvasProps) {
  const {
    children,
    fallback,
    backend,
    onRendererState,
    onError,
    pixelDensity,
    fov,
    pointerEvents = 'none',
    envBasePath,
    respectReducedMotion = true,
    portableTransmission = false,
    active,
    lazyLoad = true,
    threshold = 0,
    rootMargin = '0px',
    preserveDrawingBuffer,
    powerPreference,
    style,
    ...attributes
  } = props
  const Bridge = useContextBridge()
  const latest = useRef(props)
  const scene = useRef<(session: CanvasSession) => ReactNode>(() => null)
  useInsertionEffect(() => {
    latest.current = props
    scene.current = (session) => (
      <Bridge>
        <NativeScene session={session}>{children}</NativeScene>
      </Bridge>
    )
  })
  const surface = useRef<HTMLDivElement>(null)
  const session = useRef<CanvasSession | undefined>(undefined)
  const lifetime = useRef<CanvasLifetime | undefined>(undefined)
  const owned = useRef<Set<CanvasLifetime> | undefined>(undefined)
  const failedRetirement = useRef(false)
  const retirementErrors = useRef<
    Map<GradientError, ShaderGradientCanvasProps> | undefined
  >(undefined)
  const teardown = useRef<ShaderGradientCanvasProps | undefined>(undefined)
  const mounted = useRef(false)
  const motion = useRef(false)
  const visibility = useRef(false)
  const [eligible, setEligible] = useState(false)
  const [revision, setRevision] = useState(0)
  const [rendererState, setRendererState] = useState<RendererState>(deferred)
  const currentState = useRef(rendererState)

  function error(
    error: GradientError,
    callbacks = mounted.current
      ? latest.current
      : (teardown.current ?? latest.current)
  ): void {
    try {
      callbacks.onError?.(error)
    } catch (cause) {
      queueMicrotask(() => {
        throw cause
      })
    }
  }

  function publish(next: RendererState): void {
    if (currentState.current === next) return
    currentState.current = next
    if (mounted.current) setRendererState(next)
    try {
      const callbacks = mounted.current
        ? latest.current
        : (teardown.current ?? latest.current)
      callbacks.onRendererState?.(next)
    } catch (cause) {
      queueMicrotask(() => {
        throw cause
      })
    }
  }

  function acknowledgeRetirement(): void {
    if (owned.current?.size !== 0 || !lifetime.current?.stopping) return
    if (failedRetirement.current) {
      // Cleanup errors acknowledge this entire Canvas, never just one failed
      // generation while another still owns initialization/native cleanup.
      if (mounted.current && visibility.current) return
      for (const [failure, callbacks] of retirementErrors.current ?? []) {
        if (owned.current?.size || !lifetime.current?.stopping) return
        retirementErrors.current?.delete(failure)
        error(failure, callbacks)
      }
      return
    }
    const next = lifetime.current.state
    if (next?.status === 'disposed') publish(next)
  }

  function stop(current: CanvasLifetime): void {
    if (current.stopping) {
      acknowledgeRetirement()
      return
    }
    current.stopping = true
    // Keep every generation until its complete framework/native boundary settles.
    // An owner disposing is not yet an aggregate Canvas acknowledgement.
    void current.session.stop().then(
      () => {
        owned.current?.delete(current)
        acknowledgeRetirement()
      },
      () => {
        // Preserve failure instead of announcing successful aggregate disposal.
        failedRetirement.current = true
        owned.current?.delete(current)
        acknowledgeRetirement()
      }
    )
  }
  const committedStop = useRef(stop)
  useInsertionEffect(() => {
    committedStop.current = stop
  })

  useBrowserLayoutEffect(() => {
    mounted.current = true
    teardown.current = undefined
    return () => {
      teardown.current = latest.current
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    // The fallback's deferred placeholder has no renderer owner to observe.
    if (!lifetime.current?.state) return
    try {
      onRendererState?.(currentState.current)
    } catch (cause) {
      queueMicrotask(() => {
        throw cause
      })
    }
  }, [onRendererState])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      motion.current = media.matches
      session.current?.activityChanged()
    }
    update()
    if (typeof media.addEventListener === 'function')
      media.addEventListener('change', update)
    else media.addListener(update)
    return () => {
      if (typeof media.removeEventListener === 'function')
        media.removeEventListener('change', update)
      else media.removeListener(update)
    }
  }, [])

  useEffect(() => {
    const element = surface.current
    if (!element) return
    if (!lazyLoad || typeof IntersectionObserver === 'undefined') {
      visibility.current = true
      setEligible(true)
      return
    }
    const selectedThreshold =
      Number.isFinite(threshold) && threshold >= 0 && threshold <= 1
        ? threshold
        : 0
    let observing = true
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (
          !observing ||
          !mounted.current ||
          (latest.current.lazyLoad ?? true) !== lazyLoad ||
          !Object.is(latest.current.threshold ?? 0, threshold) ||
          (latest.current.rootMargin ?? '0px') !== rootMargin
        )
          return
        const visible =
          entry.isIntersecting && entry.intersectionRatio >= selectedThreshold
        if (visible === visibility.current) return
        visibility.current = visible
        if (!visible) {
          if (lifetime.current) committedStop.current(lifetime.current)
        } else setRevision((value) => value + 1)
        setEligible(visible)
      },
      { threshold: selectedThreshold, rootMargin }
    )
    observer.observe(element)
    return () => {
      observing = false
      observer.disconnect()
    }
  }, [lazyLoad, threshold, rootMargin])

  useBrowserLayoutEffect(() => {
    const element = surface.current
    if (!eligible || !element) {
      if (!lifetime.current) setRendererState(deferred())
      return
    }
    let generation: CanvasLifetime
    const current = createSession({
      surface: element,
      read: () => latest.current,
      reducedMotion: () =>
        (latest.current.respectReducedMotion ?? true) && motion.current,
      scene: (current) => scene.current(current),
      state: (source, next) => {
        generation.state = next
        if (session.current !== source) return
        if (next.status === 'disposed') {
          stop(generation)
          acknowledgeRetirement()
        } else publish(next)
      },
      error(failure, retiring, callbacks) {
        if (!retiring) {
          error(failure, callbacks)
          return
        }
        retirementErrors.current ??= new Map()
        retirementErrors.current.set(failure, callbacks)
      },
      restored: () => {
        if (mounted.current) setRevision((value) => value + 1)
      },
    })
    generation = { session: current, stopping: false }
    owned.current ??= new Set()
    owned.current.add(generation)
    lifetime.current = generation
    session.current = current
    current.start()
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver((entries) => {
            const entry = entries.find((entry) => entry.target === element)
            if (entry) current.resize(entry)
          })
    observer?.observe(element)
    window.addEventListener('resize', current.resize)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', current.resize)
      stop(generation)
    }
  }, [eligible, backend, preserveDrawingBuffer, powerPreference, revision])

  useEffect(() => {
    if (
      !Object.is(latest.current.pixelDensity, pixelDensity) ||
      !Object.is(latest.current.fov, fov)
    )
      return
    session.current?.resize()
  }, [pixelDensity, fov])
  useEffect(() => {
    if (
      latest.current.active !== active ||
      (latest.current.respectReducedMotion ?? true) !== respectReducedMotion
    )
      return
    session.current?.activityChanged()
  }, [active, respectReducedMotion])
  useEffect(() => {
    if (
      latest.current.envBasePath !== envBasePath ||
      (latest.current.portableTransmission ?? false) !== portableTransmission
    )
      return
    session.current?.invalidate()
  }, [envBasePath, portableTransmission])
  // A stable bridge reads live enclosing contexts; render through it on each DOM commit.
  useEffect(() => {
    session.current?.renderScene()
  })

  let fallbackState: CanvasFallbackState | undefined
  if (
    !eligible ||
    rendererState.status === 'deferred' ||
    rendererState.status === 'disposed'
  ) {
    fallbackState = { status: 'deferred' }
  } else if (rendererState.status === 'unsupported') {
    fallbackState = { status: 'unsupported', error: rendererState.error }
  } else if (
    rendererState.status === 'error' ||
    rendererState.status === 'lost'
  ) {
    fallbackState = { status: 'error', error: rendererState.error }
  } else if (rendererState.status !== 'ready') {
    fallbackState = { status: 'loading' }
  }
  return (
    <div
      aria-hidden={true}
      {...attributes}
      style={{ position: 'relative', pointerEvents, ...style }}
    >
      <div ref={surface} style={{ position: 'absolute', inset: 0 }} />
      {fallbackState ? fallback?.(fallbackState) : null}
    </div>
  )
}

/** Native Fiber children, with initialization and renderer ownership held here. */
export function ShaderGradientCanvas(props: ShaderGradientCanvasProps) {
  return (
    <FiberProvider>
      <CanvasImpl {...props} />
    </FiberProvider>
  )
}

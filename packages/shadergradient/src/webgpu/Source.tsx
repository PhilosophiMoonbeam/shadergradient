import {
  memo,
  useEffect,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import {
  defaultEnvBasePath,
  resolveGradientSettings,
  type Dispose,
  type GradientError,
  type ProducerToken,
  type ResolvedGradientSettings,
} from '@shadergradient/core'
import type {
  CanvasLifecycleContext,
  EnvironmentState,
  RendererState,
} from '@shadergradient/three'
import { ShaderGradientCanvas } from './Canvas'
import { ShaderGradient } from './Gradient'
import { useGradientCanvas } from './context'
import type {
  CameraUpdate,
  GradientSourceHandle,
  ShaderGradientSourceProps,
} from './types'

const useBrowserLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect

interface SourceConfiguration {
  width: number
  height: number
  density: number
  bufferWidth: number
  bufferHeight: number
  fov: number
  envBasePath: string
  respectReducedMotion: boolean
  portableTransmission: boolean
  backend: NonNullable<ShaderGradientSourceProps['canvas']>['backend']
  preserveDrawingBuffer: boolean
  powerPreference: WebGLPowerPreference
}

interface SourceBinding {
  source: GradientSourceHandle
  start(): void
  commit(props: ShaderGradientSourceProps): void
  configure(props: ShaderGradientSourceProps): void
  dispose(): void
}

interface SourceSceneContent {
  gradient: ResolvedGradientSettings
  elapsedCallback?: (elapsedTime: number) => void
  children?: ReactNode
}

interface SceneSubscription {
  lifecycle: CanvasLifecycleContext
  renderer: CanvasLifecycleContext['renderer']
  canvas: HTMLCanvasElement
  token: ProducerToken
  generation: number
  environment: EnvironmentState
  releaseEnvironment?: Dispose
  releaseFrames?: Dispose
}

interface SourceCanvasSession {
  key: number
  binding: SourceBinding
  live: boolean
  active: boolean
  backend: SourceConfiguration['backend']
  preserveDrawingBuffer: boolean
  powerPreference: WebGLPowerPreference
  scene?: SceneSubscription
  failure?: GradientError
  environmentFailure?: GradientError
  retiredRenderer: boolean
  rendererState?: RendererState
  retiringState?: RendererState
  rendererErrors: WeakSet<GradientError>
  sourceErrors: WeakSet<GradientError>
  canvasErrors: WeakSet<GradientError>
  gradientErrors: WeakSet<GradientError>
  callbacks: ShaderGradientSourceProps
  diagnostics: WeakMap<GradientError, ShaderGradientSourceProps>
  getSceneContent(): SourceSceneContent
  subscribeScene(listener: () => void): Dispose
  updateScene(content: SourceSceneContent): void
  cameraUpdated(update: CameraUpdate): void
  elapsedTimeUpdated(
    elapsedTime: number,
    callback: SourceSceneContent['elapsedCallback']
  ): void
  connect(lifecycle: CanvasLifecycleContext): SceneSubscription | undefined
  disconnect(scene: SceneSubscription): void
  rendererStateChanged(state: RendererState): void
  canvasError(error: GradientError): void
  gradientError(error: GradientError): void
}

interface SourcePresentation {
  session: SourceCanvasSession
  active: boolean
}

interface SourceRetirement {
  select(session: SourceCanvasSession): void
  revoke(session: SourceCanvasSession): void
  observe(session: SourceCanvasSession, snapshot: RendererState): void
  notify(): void
  error(
    session: SourceCanvasSession,
    failure: GradientError,
    retired: boolean
  ): void
}

function createRetirement(
  read: () => ShaderGradientSourceProps
): SourceRetirement {
  const pending = new Set<SourceCanvasSession>()
  const failures = new Map<GradientError, SourceCanvasSession>()
  const deliveredFailures = new WeakSet<GradientError>()
  let failedRetirement = false
  let current: SourceCanvasSession | undefined
  let latestOwner: SourceCanvasSession | undefined
  let published: RendererState | undefined

  function notify(): void {
    const props = read()
    const active =
      current?.live && current.binding.source === props.source
        ? current
        : undefined
    const owner = active ?? latestOwner
    let snapshot = owner?.rendererState
    // A selected successor without a native owner is not an old owner's
    // terminal state. Revocation itself is likewise not native retirement.
    if (
      snapshot &&
      (active ||
        snapshot.status === 'retiring' ||
        snapshot.status === 'disposed')
    ) {
      if (snapshot.status === 'disposed' && (pending.size || failedRetirement))
        snapshot = owner?.retiringState
      if (snapshot && snapshot !== published) {
        published = snapshot
        try {
          owner?.callbacks.canvas?.onRendererState?.(snapshot)
        } catch (cause) {
          queueMicrotask(() => {
            throw cause
          })
        }
      }
    }
    // Each nested Canvas reports failure only after its own actual attempts
    // settle. Root error is the aggregate terminal acknowledgement, after the
    // genuine final retiring state and never over a selected successor.
    if (current?.live || pending.size) return
    for (const [failure, session] of failures) {
      if (current?.live || pending.size) return
      failures.delete(failure)
      if (deliveredFailures.has(failure)) continue
      deliveredFailures.add(failure)
      if (!session.sourceErrors.has(failure)) {
        session.sourceErrors.add(failure)
        const callbacks = session.diagnostics.get(failure) ?? session.callbacks
        try {
          callbacks.onError?.(failure)
        } catch (cause) {
          queueMicrotask(() => {
            throw cause
          })
        }
      }
    }
  }

  return {
    select(session) {
      current = session
    },
    revoke(session) {
      if (current === session) current = undefined
    },
    observe(session, snapshot) {
      session.rendererState = snapshot
      if (
        snapshot.status === 'error' ||
        snapshot.status === 'unsupported' ||
        snapshot.status === 'lost'
      )
        session.rendererErrors.add(snapshot.error)
      if (!latestOwner || session.key > latestOwner.key) latestOwner = session
      if (snapshot.status === 'retiring') session.retiringState = snapshot
      if (snapshot.status === 'disposed') pending.delete(session)
      else pending.add(session)
    },
    notify,
    error(session, failure, retired) {
      if (retired) {
        failedRetirement = true
        if (!deliveredFailures.has(failure)) failures.set(failure, session)
        pending.delete(session)
      }
      // Diagnostics may precede other nested Canvases' retirement, but root
      // Source onError must wait for the complete owned retirement boundary.
      const callbacks = session.diagnostics.get(failure) ?? session.callbacks
      try {
        if (!session.canvasErrors.has(failure)) {
          session.canvasErrors.add(failure)
          callbacks.canvas?.onError?.(failure)
        }
      } catch (cause) {
        queueMicrotask(() => {
          throw cause
        })
      } finally {
        notify()
      }
    },
  }
}

function sourceEdge(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? Math.max(1, Math.round(value))
    : 1024
}

function configuration(props: ShaderGradientSourceProps): SourceConfiguration {
  const width = sourceEdge(props.width)
  const height = sourceEdge(props.height)
  const requestedDensity =
    props.pixelDensity !== undefined &&
    Number.isFinite(props.pixelDensity) &&
    props.pixelDensity > 0
      ? Math.min(2, Math.max(0.25, props.pixelDensity))
      : 1
  const maximumEdge =
    props.maxDimension !== undefined &&
    Number.isFinite(props.maxDimension) &&
    props.maxDimension > 0
      ? Math.min(4096, Math.max(1, Math.round(props.maxDimension)))
      : 2048
  const density = Math.min(
    requestedDensity,
    maximumEdge / width,
    maximumEdge / height
  )
  return {
    width,
    height,
    density,
    bufferWidth: Math.max(1, Math.floor(width * density)),
    bufferHeight: Math.max(1, Math.floor(height * density)),
    fov:
      props.canvas?.fov !== undefined &&
      Number.isFinite(props.canvas.fov) &&
      props.canvas.fov > 0 &&
      props.canvas.fov < 180
        ? props.canvas.fov
        : 45,
    envBasePath: props.canvas?.envBasePath ?? defaultEnvBasePath,
    respectReducedMotion: props.canvas?.respectReducedMotion ?? true,
    portableTransmission: props.canvas?.portableTransmission ?? false,
    backend: props.canvas?.backend ?? 'auto',
    preserveDrawingBuffer: props.canvas?.preserveDrawingBuffer ?? false,
    powerPreference: props.canvas?.powerPreference ?? 'default',
  }
}

function sameConfiguration(
  previous: SourceConfiguration,
  next: SourceConfiguration
): boolean {
  return (
    previous.width === next.width &&
    previous.height === next.height &&
    previous.density === next.density &&
    previous.fov === next.fov &&
    previous.envBasePath === next.envBasePath &&
    previous.respectReducedMotion === next.respectReducedMotion &&
    previous.portableTransmission === next.portableTransmission &&
    previous.backend === next.backend &&
    previous.preserveDrawingBuffer === next.preserveDrawingBuffer &&
    previous.powerPreference === next.powerPreference
  )
}

function sameGradient(
  previous: ResolvedGradientSettings,
  next: ResolvedGradientSettings
): boolean {
  for (const key in next) {
    const setting = key as keyof ResolvedGradientSettings
    if (previous[setting] !== next[setting]) return false
  }
  return true
}

function sameCanvas(
  session: SourceCanvasSession,
  next: SourceConfiguration
): boolean {
  return (
    session.backend === next.backend &&
    session.preserveDrawingBuffer === next.preserveDrawingBuffer &&
    session.powerPreference === next.powerPreference
  )
}

function claimError(cause: unknown): GradientError | undefined {
  if (
    typeof cause === 'object' &&
    cause !== null &&
    'code' in cause &&
    (cause.code === 'duplicate-producer' || cause.code === 'source-disposed') &&
    'message' in cause &&
    typeof cause.message === 'string'
  )
    return cause as GradientError
  return undefined
}

function createBinding(
  initial: ShaderGradientSourceProps,
  isCurrent: (binding: SourceBinding) => boolean,
  present: (session: SourceCanvasSession | undefined) => void,
  nextKey: () => number,
  retirement: SourceRetirement
): SourceBinding {
  const source = initial.source
  let props = initial
  let size = configuration(initial)
  let sceneContent: SourceSceneContent = {
    gradient: resolveGradientSettings(initial.gradient),
    elapsedCallback: initial.gradient?.onElapsedTimeUpdate,
    children: initial.children,
  }
  let live = true
  let attaching = true
  let changingToken = false
  let reconciling = false
  let publishing = false
  let token: ProducerToken | undefined
  let releaseState: Dispose | undefined
  let current: SourceCanvasSession | undefined

  function bound(): boolean {
    return live && isCurrent(binding)
  }

  function reserved(): boolean {
    const snapshot = source.state
    return (
      bound() &&
      !changingToken &&
      token !== undefined &&
      snapshot.generation === token.generation &&
      snapshot.status !== 'absent' &&
      snapshot.status !== 'disposed'
    )
  }

  function selected(session: SourceCanvasSession): boolean {
    return (
      session.live &&
      current === session &&
      reserved() &&
      sameCanvas(session, size)
    )
  }

  function selectedScene(
    session: SourceCanvasSession,
    scene: SceneSubscription
  ): boolean {
    const renderer = scene.lifecycle.rendererState
    return (
      selected(session) &&
      session.scene === scene &&
      token === scene.token &&
      renderer.generation === scene.generation &&
      (renderer.status === 'initialized' || renderer.status === 'ready') &&
      scene.lifecycle.renderer === scene.renderer &&
      scene.lifecycle.canvas === scene.canvas
    )
  }

  function releaseScene(session: SourceCanvasSession): void {
    const scene = session.scene
    if (!scene) return
    session.scene = undefined
    const frames = scene.releaseFrames
    const environment = scene.releaseEnvironment
    scene.releaseFrames = undefined
    scene.releaseEnvironment = undefined
    try {
      frames?.()
    } finally {
      environment?.()
    }
  }

  function loading(session: SourceCanvasSession): void {
    if (!selected(session) || session.failure || session.environmentFailure)
      return
    source.setProducerState(token!, { status: 'loading' })
  }

  function rotate(): void {
    const previous = token
    if (!previous || changingToken) return
    token = undefined
    changingToken = true
    let next: ProducerToken | undefined
    try {
      next = source.resetProducer(previous)
    } catch (cause) {
      try {
        retireCanvas(false)
      } catch (secondary) {
        queueMicrotask(() => {
          throw secondary
        })
      }
      throw cause
    } finally {
      changingToken = false
    }
    if (!next) {
      retireCanvas(false)
      return
    }
    const snapshot = source.state
    if (
      bound() &&
      snapshot.generation === next.generation &&
      snapshot.status !== 'absent' &&
      snapshot.status !== 'disposed'
    )
      token = next
    else {
      try {
        source.detachProducer(next)
      } finally {
        retireCanvas(false)
      }
    }
  }

  function retireCanvas(reset: boolean): void {
    const session = current
    if (!session) return
    // Revoke native callbacks before Core can notify reentrant demand listeners.
    session.live = false
    current = undefined
    retirement.revoke(session)
    try {
      releaseScene(session)
      if (reset) rotate()
    } finally {
      // Presentation is only a cold mount/activity signal, never a frame queue.
      present(undefined)
      retirement.notify()
    }
  }

  function error(
    session: SourceCanvasSession,
    failure: GradientError,
    channel?: 'canvas' | 'gradient'
  ): void {
    if (!selected(session)) return
    const callbacks = session.diagnostics.get(failure) ?? session.callbacks
    session.diagnostics.set(failure, callbacks)
    if (failure.code === 'environment') session.environmentFailure = failure
    else {
      session.failure ??= failure
      releaseScene(session)
      if (!session.retiredRenderer) {
        session.retiredRenderer = true
        rotate()
      }
    }
    reconcile()
    if (!selected(session)) return
    source.setProducerState(token!, {
      status: 'error',
      error: session.failure ?? failure,
    })
    if (!selected(session)) return
    try {
      const delivered =
        channel === 'canvas'
          ? session.canvasErrors
          : channel === 'gradient'
            ? session.gradientErrors
            : undefined
      if (delivered && !delivered.has(failure)) {
        delivered.add(failure)
        try {
          if (channel === 'canvas') callbacks.canvas?.onError?.(failure)
          else callbacks.gradient?.onError?.(failure)
        } catch (cause) {
          queueMicrotask(() => {
            throw cause
          })
        }
      }
    } finally {
      if (selected(session) && !session.sourceErrors.has(failure)) {
        session.sourceErrors.add(failure)
        try {
          callbacks.onError?.(failure)
        } catch (cause) {
          queueMicrotask(() => {
            throw cause
          })
        }
      }
    }
  }

  function reconcile(): void {
    if (!reserved() || attaching || reconciling || publishing) return
    reconciling = true
    try {
      let demand = source.demand
      if (demand.visibleViews === 0 && demand.pendingFrames === 0)
        retireCanvas(true)
      // A reset callback may have synchronously created new visible demand.
      if (!reserved()) return
      demand = source.demand
      if (demand.visibleViews === 0 && demand.pendingFrames === 0) return
      if (current?.live) {
        const active = demand.visibleViews > 0
        if (current.active !== active) {
          current.active = active
          present(current)
        }
        return
      }
      let content = sceneContent
      const sceneListeners = new Set<() => void>()
      const session: SourceCanvasSession = {
        key: nextKey(),
        binding,
        live: true,
        active: demand.visibleViews > 0,
        backend: size.backend,
        preserveDrawingBuffer: size.preserveDrawingBuffer,
        powerPreference: size.powerPreference,
        retiredRenderer: false,
        rendererErrors: new WeakSet(),
        sourceErrors: new WeakSet(),
        canvasErrors: new WeakSet(),
        gradientErrors: new WeakSet(),
        callbacks: props,
        diagnostics: new WeakMap(),
        getSceneContent: () => content,
        subscribeScene(listener) {
          sceneListeners.add(listener)
          return () => {
            sceneListeners.delete(listener)
          }
        },
        updateScene(next) {
          if (!selected(session) || content === next) return
          content = next
          for (const listener of [...sceneListeners]) {
            if (!selected(session)) return
            listener()
          }
        },
        cameraUpdated(update) {
          if (selected(session)) props.gradient?.onCameraUpdate?.(update)
        },
        elapsedTimeUpdated(elapsedTime, callback) {
          const scene = session.scene
          if (
            selected(session) &&
            !session.failure &&
            !session.retiredRenderer &&
            (!scene || selectedScene(session, scene)) &&
            props.gradient?.onElapsedTimeUpdate === callback
          )
            callback?.(elapsedTime)
        },
        connect: (lifecycle) => connect(session, lifecycle),
        disconnect(scene) {
          if (session.scene !== scene) return
          releaseScene(session)
          loading(session)
        },
        rendererStateChanged: (snapshot) =>
          rendererStateChanged(session, snapshot),
        canvasError(failure) {
          const snapshot = session.rendererState
          if (
            selected(session) &&
            snapshot &&
            (snapshot.status === 'error' ||
              snapshot.status === 'unsupported' ||
              snapshot.status === 'lost') &&
            snapshot.error === failure
          )
            error(session, failure, 'canvas')
          else
            retirement.error(
              session,
              failure,
              snapshot?.status === 'retiring' &&
                !session.rendererErrors.has(failure)
            )
        },
        gradientError: (failure) => error(session, failure, 'gradient'),
      }
      current = session
      retirement.select(session)
      present(session)
    } finally {
      reconciling = false
    }
  }

  function environmentChanged(
    session: SourceCanvasSession,
    scene: SceneSubscription,
    snapshot: EnvironmentState
  ): void {
    if (!selectedScene(session, scene)) return
    scene.environment = snapshot
    if (snapshot.status === 'error') {
      error(session, snapshot.error)
      return
    }
    // Color/size edits cannot heal a failed selected HDR. Only its real
    // loading/ready/disabled transition revokes that environment failure.
    session.environmentFailure = undefined
    loading(session)
    if (
      selectedScene(session, scene) &&
      (snapshot.status === 'disabled' || snapshot.status === 'ready')
    )
      scene.lifecycle.invalidate()
  }

  function connect(
    session: SourceCanvasSession,
    lifecycle: CanvasLifecycleContext
  ): SceneSubscription | undefined {
    if (!selected(session) || session.failure) return undefined
    releaseScene(session)
    const renderer = lifecycle.rendererState
    const canvas = lifecycle.canvas
    if (
      !canvas ||
      !lifecycle.renderer ||
      (renderer.status !== 'initialized' && renderer.status !== 'ready')
    )
      return undefined
    const scene: SceneSubscription = {
      lifecycle,
      renderer: lifecycle.renderer,
      canvas,
      token: token!,
      generation: renderer.generation,
      environment: lifecycle.environmentState,
    }
    session.scene = scene
    const releaseEnvironment = lifecycle.subscribeEnvironment((snapshot) =>
      environmentChanged(session, scene, snapshot)
    )
    if (!selectedScene(session, scene)) {
      releaseEnvironment()
      return undefined
    }
    scene.releaseEnvironment = releaseEnvironment
    const releaseFrames = lifecycle.subscribeAfterRender((frame) => {
      if (
        !selectedScene(session, scene) ||
        session.failure ||
        session.environmentFailure ||
        (scene.environment.status !== 'disabled' &&
          scene.environment.status !== 'ready') ||
        (lifecycle.environmentState.status !== 'disabled' &&
          lifecycle.environmentState.status !== 'ready') ||
        scene.renderer?.getRenderTarget() !== null ||
        (lifecycle.binding?.kind === 'common' &&
          lifecycle.binding.renderer.getOutputRenderTarget() !== null) ||
        lifecycle.size.width !== size.width ||
        lifecycle.size.height !== size.height ||
        lifecycle.size.dpr !== size.density ||
        frame.width !== size.bufferWidth ||
        frame.height !== size.bufferHeight ||
        frame.canvas !== scene.canvas
      )
        return
      // Core borrows only this completed selected default output, synchronously.
      // Keep zero-demand retirement out of the middle of its consumer boundary.
      publishing = true
      try {
        source.publishFrame(scene.token, frame)
      } catch (cause) {
        publishing = false
        try {
          reconcile()
        } catch (secondary) {
          queueMicrotask(() => {
            throw secondary
          })
        }
        // Cleanup cannot replace an exact exception from a Core consumer.
        throw cause
      }
      publishing = false
      reconcile()
    })
    if (!selectedScene(session, scene)) {
      releaseFrames()
      releaseScene(session)
      return undefined
    }
    scene.releaseFrames = releaseFrames
    lifecycle.invalidate()
    return scene
  }

  function rendererStateChanged(
    session: SourceCanvasSession,
    snapshot: RendererState
  ): void {
    if (
      (snapshot.status === 'error' ||
        snapshot.status === 'unsupported' ||
        snapshot.status === 'lost') &&
      !session.diagnostics.has(snapshot.error)
    )
      session.diagnostics.set(snapshot.error, session.callbacks)
    retirement.observe(session, snapshot)
    if (selected(session)) {
      if (
        snapshot.status === 'error' ||
        snapshot.status === 'unsupported' ||
        snapshot.status === 'lost'
      )
        error(session, snapshot.error)
      else if (
        snapshot.status === 'retiring' ||
        snapshot.status === 'disposed'
      ) {
        releaseScene(session)
        if (!session.retiredRenderer) {
          session.retiredRenderer = true
          rotate()
        }
      } else if (snapshot.status === 'initialized') {
        session.retiredRenderer = false
        session.failure = undefined
        session.environmentFailure = undefined
        loading(session)
      }
      reconcile()
    }
    retirement.notify()
  }

  const binding: SourceBinding = {
    source,
    start() {
      const unsubscribe = source.subscribe((snapshot) => {
        if (!bound()) return
        if (
          token &&
          !changingToken &&
          (snapshot.generation !== token.generation ||
            snapshot.status === 'absent' ||
            snapshot.status === 'disposed')
        ) {
          // A caller reset/detach/dispose revokes us, never their replacement.
          token = undefined
          retireCanvas(false)
        }
      })
      if (!bound()) {
        unsubscribe()
        return
      }
      releaseState = unsubscribe
      let claimed: ProducerToken
      try {
        claimed = source.attachProducer({
          onDemandChange: reconcile,
          invalidate() {
            if (!reserved() || attaching) return
            reconcile()
            if (current && selected(current))
              current.scene?.lifecycle.invalidate()
          },
        })
      } catch (cause) {
        attaching = false
        const failure = claimError(cause)
        if (failure) {
          // A rejected claim owns no token and cannot poison the incumbent.
          if (bound()) props.onError?.(failure)
          return
        }
        try {
          binding.dispose()
        } catch (secondary) {
          queueMicrotask(() => {
            throw secondary
          })
        }
        throw cause
      }
      attaching = false
      const snapshot = source.state
      if (
        !bound() ||
        snapshot.generation !== claimed.generation ||
        snapshot.status === 'absent' ||
        snapshot.status === 'disposed'
      ) {
        source.detachProducer(claimed)
        return
      }
      token = claimed
      reconcile()
    },
    commit(next) {
      if (!bound() || next.source !== source) return
      props = next
      if (current?.live) current.callbacks = next
    },
    configure(next) {
      if (!bound() || next.source !== source || props !== next) return
      const previous = size
      const nextSize = configuration(next)
      const resolved = resolveGradientSettings(next.gradient)
      const gradient = sameGradient(sceneContent.gradient, resolved)
        ? sceneContent.gradient
        : resolved
      const sceneChanged =
        gradient !== sceneContent.gradient ||
        next.children !== sceneContent.children ||
        next.gradient?.onElapsedTimeUpdate !== sceneContent.elapsedCallback
      if (!sceneChanged && sameConfiguration(previous, nextSize)) return
      size = nextSize
      if (sceneChanged)
        sceneContent = {
          gradient,
          children: next.children,
          elapsedCallback: next.gradient?.onElapsedTimeUpdate,
        }
      const resized =
        previous.width !== size.width ||
        previous.height !== size.height ||
        previous.density !== size.density
      if (current && !sameCanvas(current, size)) retireCanvas(true)
      if (!bound() || props !== next) return
      reconcile()
      const session = current
      if (!session || !selected(session) || props !== next) return
      if (resized) loading(session)
      if (!selected(session) || props !== next) return
      session.updateScene(sceneContent)
      // Native reconciliation invalidates actual scene edits, not fresh JSX.
      // Only resizing additionally needs a paused producer's final output.
      if (resized && selected(session) && props === next)
        session.scene?.lifecycle.invalidate()
    },
    dispose() {
      if (!live) return
      live = false
      const unsubscribe = releaseState
      releaseState = undefined
      const previous = token
      token = undefined
      try {
        unsubscribe?.()
      } finally {
        try {
          // Free the producer reservation before retirement can notify user
          // code and synchronously mount a replacement on this same handle.
          if (previous) source.detachProducer(previous)
        } finally {
          retireCanvas(false)
        }
      }
    },
  }
  return binding
}

// This component exists only inside the owned native Fiber scene. Its layout
// lifetime is replayable without disposing either Core or Canvas ownership.
// React.memo compares configuration/activity as real update inputs so the
// managed Gradient synchronizes layout changes, but not children-only edits.
const SourceGradient = /*#__PURE__*/ memo(function SourceGradient({
  session,
  settings,
  elapsedTimeUpdated,
}: {
  session: SourceCanvasSession
  settings: ResolvedGradientSettings
  elapsedTimeUpdated?: (elapsedTime: number) => void
  configuration: readonly [
    number,
    number,
    number,
    number,
    string,
    boolean,
    boolean,
  ]
  active: boolean
}) {
  return (
    <ShaderGradient
      {...settings}
      mode='managed'
      onError={session.gradientError}
      onCameraUpdate={session.cameraUpdated}
      onElapsedTimeUpdate={elapsedTimeUpdated}
    />
  )
})

function SourceScene({
  session,
  configuration,
  active,
}: {
  session: SourceCanvasSession
  configuration: readonly [
    number,
    number,
    number,
    number,
    string,
    boolean,
    boolean,
  ]
  active: boolean
}) {
  const content = useSyncExternalStore(
    session.subscribeScene,
    session.getSceneContent,
    session.getSceneContent
  )
  const lifecycle = useGradientCanvas()
  useLayoutEffect(() => {
    const scene = session.connect(lifecycle)
    return () => {
      if (scene) session.disconnect(scene)
    }
  }, [session, lifecycle])
  const elapsedTimeUpdated = useMemo(
    () =>
      content.elapsedCallback
        ? (elapsedTime: number) =>
            session.elapsedTimeUpdated(elapsedTime, content.elapsedCallback)
        : undefined,
    [session, content.elapsedCallback]
  )
  const gradient = (
    <SourceGradient
      session={session}
      settings={content.gradient}
      elapsedTimeUpdated={elapsedTimeUpdated}
      configuration={configuration}
      active={active}
    />
  )
  return (
    <>
      {gradient}
      {content.children}
    </>
  )
}

// Core state changes update only fallback DOM, never replay the producer scene
// as a side effect of publishing its first completed frame.
function SourceFallback({
  source,
  fallback,
}: {
  source: GradientSourceHandle
  fallback: ShaderGradientSourceProps['fallback']
}) {
  const state = useSyncExternalStore(
    source.subscribe,
    () => source.state,
    () => source.state
  )
  return <>{state.status !== 'ready' ? fallback?.(state) : null}</>
}

/** A demand-owned native producer for an explicit, caller-owned Core handle. */
export function ShaderGradientSource(props: ShaderGradientSourceProps) {
  const {
    source,
    gradient: _gradient,
    canvas: _canvas,
    width: _width,
    height: _height,
    pixelDensity: _pixelDensity,
    maxDimension: _maxDimension,
    children: _children,
    fallback,
    onError: _onError,
    style,
    ...attributes
  } = props
  const latest = useRef(props)
  const binding = useRef<SourceBinding | undefined>(undefined)
  const retirement = useRef<SourceRetirement | undefined>(undefined)
  const nextKey = useRef(0)
  const [presentation, setPresentation] = useState<SourcePresentation>()
  const size = configuration(props)

  // Publish callback slots before any layout effect can invoke a retained
  // lifecycle. This commit-only handoff does not allocate or reconcile graphics.
  useInsertionEffect(() => {
    latest.current = props
    const owner = binding.current
    if (owner?.source === source) owner.commit(props)
  })
  useEffect(() => {
    // A cleanup callback may have committed newer props before this passive work.
    if (latest.current !== props) return
    const owner = binding.current
    if (owner?.source === source) owner.configure(props)
  })
  useBrowserLayoutEffect(() => {
    // Cleanup notifications can synchronously commit a different source.
    if (latest.current.source !== source) return
    retirement.current ??= createRetirement(() => latest.current)
    const owned = retirement.current
    const owner = createBinding(
      latest.current,
      (candidate) =>
        binding.current === candidate && latest.current.source === source,
      (session) => {
        if (session) {
          if (binding.current === owner)
            setPresentation({ session, active: session.active })
        } else {
          setPresentation((previous) =>
            previous?.session.binding === owner ? undefined : previous
          )
        }
      },
      () => ++nextKey.current,
      owned
    )
    binding.current = owner
    try {
      owner.start()
    } catch (cause) {
      try {
        owner.dispose()
      } catch (secondary) {
        queueMicrotask(() => {
          throw secondary
        })
      }
      if (binding.current === owner) binding.current = undefined
      throw cause
    }
    return () => {
      // Clear identity first: a detach listener may synchronously bind a successor.
      if (binding.current === owner) binding.current = undefined
      owner.dispose()
    }
  }, [source])

  const session = presentation?.session
  const selected =
    session?.live &&
    session.binding === binding.current &&
    session.binding.source === source &&
    sameCanvas(session, size)
      ? session
      : undefined
  const active = presentation?.active ?? false
  // The owned Canvas has its own state and lifecycle. Parent-only commits must
  // not replay its renderScene effect; scene content is reconciled natively.
  const producer = useMemo(
    () =>
      selected ? (
        <ShaderGradientCanvas
          key={selected.key}
          backend={selected.backend}
          preserveDrawingBuffer={selected.preserveDrawingBuffer}
          powerPreference={selected.powerPreference}
          pixelDensity={size.density}
          fov={size.fov}
          envBasePath={size.envBasePath}
          respectReducedMotion={size.respectReducedMotion}
          portableTransmission={size.portableTransmission}
          active={active}
          lazyLoad={false}
          pointerEvents='none'
          style={{
            width: size.width,
            height: size.height,
            boxSizing: 'content-box',
            padding: 0,
            border: 0,
          }}
          onRendererState={selected.rendererStateChanged}
          onError={selected.canvasError}
        >
          <SourceScene
            session={selected}
            configuration={[
              size.width,
              size.height,
              size.density,
              size.fov,
              size.envBasePath,
              size.respectReducedMotion,
              size.portableTransmission,
            ]}
            active={active}
          />
        </ShaderGradientCanvas>
      ) : null,
    [
      selected,
      active,
      size.width,
      size.height,
      size.density,
      size.fov,
      size.envBasePath,
      size.respectReducedMotion,
      size.portableTransmission,
    ]
  )
  return (
    <div
      {...attributes}
      aria-hidden={true}
      style={{
        ...style,
        display: 'block',
        boxSizing: 'content-box',
        padding: 0,
        border: 0,
        position: 'fixed',
        left: '-100000px',
        top: 0,
        width: size.width,
        height: size.height,
        overflow: 'hidden',
        opacity: 0,
        pointerEvents: 'none',
      }}
    >
      {producer}
      <SourceFallback source={source} fallback={fallback} />
    </div>
  )
}

export default ShaderGradientSource

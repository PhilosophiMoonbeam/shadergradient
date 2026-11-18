import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react'
import {
  context as FiberContext,
  useFrame,
  useStore,
  useThree,
  type RootState,
} from '@react-three/fiber'
import { defaultEnvBasePath } from '@shadergradient/core'
import {
  createLifecycle,
  getRendererBackend,
  type CanvasLifecycleContext,
  type CanvasSettings,
  type Dispose,
  type EnvironmentState,
  type FramePhase,
  type FrameSize,
  type GradientError,
  type GradientRenderer,
  type ManagedSceneLease,
  type RendererBinding,
  type RendererState,
  type RenderReplacement,
  type SceneContext,
  type ScheduledWork,
} from '@shadergradient/three'
import {
  WebGPURenderer,
  type Camera,
  type Object3D,
  type Scene,
} from 'three/webgpu'
import type { CompletedFrame } from './types'

const CanvasContext = createContext<{
  lifecycle: CanvasLifecycleContext
  sceneContext: SceneContext
} | null>(null)
const rootScenesKey = Symbol('shadergradient.scenes')
const disabledEnvironment: EnvironmentState = Object.freeze({
  status: 'disabled',
})

// The captured public lookup avoids invoking host getters or allocating a
// property descriptor at every physical callback; no intrinsic means no loan.
const getterLookupDescriptor = Object.getOwnPropertyDescriptor(
  Object.prototype,
  '__lookupGetter__'
)
const lookupRootGetter:
  | ((this: object, property: string) => unknown)
  | undefined =
  typeof getterLookupDescriptor?.value === 'function'
    ? getterLookupDescriptor.value
    : undefined

type SceneReservation = {
  context: SceneContext
  lease?: ManagedSceneLease
  bridge?: BorrowedBridge
}
type HostErrorObserver = {
  previous: WebGPURenderer['onError']
  active: boolean
}
type RootReservations = {
  scenes: WeakMap<Scene, SceneReservation>
  hostErrors: WeakMap<WebGPURenderer['onError'], HostErrorObserver>
}
type ReservedStore = FiberStore & {
  [rootScenesKey]?: RootReservations
}

function createSceneReservation(scene: Scene): SceneReservation {
  const reservation: SceneReservation = {
    context: {
      acquireManaged(owner) {
        if (reservation.lease) {
          throw {
            code: 'duplicate-managed',
            message: 'Only one managed ShaderGradient may own a Fiber scene.',
          } satisfies GradientError
        }
        const lease: ManagedSceneLease = {
          scene,
          owner,
          get active() {
            return reservation.lease === lease
          },
          release() {
            if (reservation.lease === lease) reservation.lease = undefined
          },
        }
        reservation.lease = lease
        return lease
      },
    },
  }
  return reservation
}

function rootReservations(store: FiberStore): RootReservations {
  const target = store as ReservedStore
  let reservations = target[rootScenesKey]
  if (!reservations) {
    reservations = { scenes: new WeakMap(), hostErrors: new WeakMap() }
    // The actual public root store stays stable across state snapshots. Hosts
    // may legally seal their scene; weak entries also permit scene replacement.
    Object.defineProperty(target, rootScenesKey, { value: reservations })
  }
  return reservations
}

function sceneReservation(
  root: RootReservations,
  scene: Scene
): SceneReservation {
  const scenes = root.scenes
  let reservation = scenes.get(scene)
  if (!reservation) {
    reservation = createSceneReservation(scene)
    scenes.set(scene, reservation)
  }
  return reservation
}

export function acquireManaged(
  context: SceneContext,
  owner: symbol
): ManagedSceneLease {
  return context.acquireManaged(owner)
}

export function GradientCanvasProvider({
  lifecycle,
  sceneContext,
  children,
}: {
  lifecycle: CanvasLifecycleContext
  sceneContext: SceneContext
  children?: ReactNode
}) {
  const value = useMemo(
    () => ({ lifecycle, sceneContext }),
    [lifecycle, sceneContext]
  )
  return (
    <CanvasContext.Provider value={value}>{children}</CanvasContext.Provider>
  )
}

interface CoordinatorOptions {
  scene: Scene
  reservation?: SceneReservation
  settings: CanvasSettings
  active(): boolean
  reducedMotion(): boolean
  canvas(): HTMLCanvasElement | undefined
  binding(): RendererBinding | undefined
  state(): RendererState
  size(): FrameSize
  ownership: 'canvas' | 'host'
  invalidate(): void
  completeFrame(): boolean
  reportError(error: GradientError): void
  renderLeaseChanged?(needed: boolean): void
}

export interface CanvasCoordinator {
  readonly lifecycle: CanvasLifecycleContext
  readonly sceneContext: SceneContext
  hasActiveWork(): boolean
  runPhase(phase: FramePhase, delta: number): void
  render(delta: number, draw: () => void): void
  deactivate(): void
}

function rendererError(message: string, cause: unknown): GradientError {
  return { code: 'renderer', message, cause }
}

/** Registrations mutate this coordinator, never the framework's hook registry. */
export function createCanvasCoordinator(
  options: CoordinatorOptions
): CanvasCoordinator {
  const reservation =
    options.reservation ?? createSceneReservation(options.scene)
  const controls = new Set<{ work: ScheduledWork; wasActive: boolean }>()
  const animation = new Set<{ work: ScheduledWork; wasActive: boolean }>()
  const listeners = new Set<{
    listener: (frame: CompletedFrame) => void
    registration: number
  }>()
  let listenerRegistration = 0
  const environmentListeners = new Set<{
    listener: (state: EnvironmentState) => void
  }>()
  let replacement: { owner: symbol; value: RenderReplacement } | undefined
  let environmentOwner: symbol | undefined
  let environment: EnvironmentState = disabledEnvironment
  let live = true
  let rendering = false
  const initialCanvas = options.canvas()
  if (!initialCanvas) {
    throw {
      code: 'missing-context',
      message: 'A Canvas lifecycle requires an initialized native canvas.',
    } satisfies GradientError
  }
  const frame = { canvas: initialCanvas, width: 0, height: 0, sequence: 0 }

  function usable(): boolean {
    const state = options.state()
    return live && (state.status === 'initialized' || state.status === 'ready')
  }
  const ownedCompletion =
    options.ownership === 'canvas'
      ? observeOwnedOutput(options.binding()?.renderer, usable)
      : undefined

  function invalidate(): void {
    if (usable()) options.invalidate()
  }

  function updateRenderLease(needed = replacement !== undefined): void {
    // An after-render subscription cannot establish which foreign host pass
    // is final. Only an explicit selected-render replacement loans this path.
    options.renderLeaseChanged?.(needed)
  }

  function notifyEnvironment(): void {
    const snapshot = environment
    for (const { listener } of environmentListeners) {
      if (environment !== snapshot) break
      listener(snapshot)
    }
  }

  const lifecycle: CanvasLifecycleContext = {
    get settings() {
      return options.settings
    },
    get reducedMotion() {
      return options.reducedMotion()
    },
    get active() {
      return live && options.active()
    },
    get canvas() {
      return options.canvas()
    },
    get renderer() {
      return options.binding()?.renderer
    },
    get binding() {
      return options.binding()
    },
    get rendererState() {
      return options.state()
    },
    get rendererOwnership() {
      return options.ownership
    },
    get size() {
      return options.size()
    },
    invalidate,
    registerWork(phase, work) {
      const registrations = phase === 'controls' ? controls : animation
      // A registration owns its own slot even if a caller reuses a work object.
      const slot = { work, wasActive: false }
      registrations.add(slot)
      invalidate()
      return () => {
        if (registrations.delete(slot)) invalidate()
      }
    },
    replaceRender(owner, value) {
      if (replacement) {
        throw {
          code: 'duplicate-managed',
          message:
            'A selected render replacement is already leased in this Fiber root.',
        } satisfies GradientError
      }
      const lease = { owner, value }
      // Admission must succeed before either ownership record changes.
      updateRenderLease(true)
      replacement = lease
      invalidate()
      return () => {
        if (replacement !== lease) return
        replacement = undefined
        updateRenderLease()
        invalidate()
      }
    },
    subscribeAfterRender(listener) {
      const slot = { listener, registration: ++listenerRegistration }
      listeners.add(slot)
      updateRenderLease()
      invalidate()
      return () => {
        if (!listeners.delete(slot)) return
        updateRenderLease()
      }
    },
    get environmentState() {
      return environment
    },
    setEnvironmentState(owner, state) {
      if (state === undefined) {
        if (environmentOwner !== owner) return
        environmentOwner = undefined
        if (environment === disabledEnvironment) return
        environment = disabledEnvironment
      } else {
        if (reservation.lease?.owner !== owner || !reservation.lease.active)
          return
        if (
          environment.status === state.status &&
          (environment.status !== 'error' ||
            (state.status === 'error' && environment.error === state.error))
        ) {
          environmentOwner = owner
          return
        }
        environmentOwner = owner
        environment = state
      }
      notifyEnvironment()
    },
    subscribeEnvironment(listener) {
      const slot = { listener }
      environmentListeners.add(slot)
      try {
        listener(environment)
      } catch (cause) {
        environmentListeners.delete(slot)
        throw cause
      }
      return () => {
        environmentListeners.delete(slot)
      }
    },
    reportError(error) {
      options.reportError(error)
    },
  }

  return {
    lifecycle,
    sceneContext: reservation.context,
    hasActiveWork() {
      if (!usable() || !options.active() || options.reducedMotion())
        return false
      const size = options.size()
      if (size.width <= 0 || size.height <= 0) return false
      try {
        for (const { work } of controls) if (work.active()) return true
        for (const { work } of animation) if (work.active()) return true
      } catch (cause) {
        options.reportError(
          rendererError('Scheduled work demand failed.', cause)
        )
      }
      return false
    },
    runPhase(phase, delta) {
      if (!usable() || !options.active() || options.reducedMotion()) return
      const size = options.size()
      if (size.width <= 0 || size.height <= 0) return
      try {
        for (const slot of phase === 'controls' ? controls : animation) {
          if (!usable()) break
          const active = slot.work.active()
          if (active) slot.work.tick(slot.wasActive ? delta : 0)
          slot.wasActive = active
        }
      } catch (cause) {
        options.reportError(
          rendererError(`Scheduled ${phase} work failed.`, cause)
        )
      }
    },
    render(delta, draw) {
      if (!usable() || rendering) return
      const size = options.size()
      const canvas = options.canvas()
      if (
        !canvas ||
        size.width <= 0 ||
        size.height <= 0 ||
        canvas.width <= 0 ||
        canvas.height <= 0
      )
        return
      rendering = true
      try {
        const selected = replacement
        ownedCompletion?.begin()
        try {
          if (selected) selected.value.render(delta)
          else draw()
        } catch (cause) {
          const error = rendererError('Selected Fiber frame failed.', cause)
          if (options.ownership === 'host') {
            try {
              options.reportError(error)
            } catch (secondary) {
              queueMicrotask(() => {
                throw secondary
              })
            }
            // Reporting cannot replace the exact borrowed native failure.
            throw cause
          }
          options.reportError(error)
          return
        }
        // Publications are consumer work, not graphics failures. Preserve
        // their original exception without retiring a healthy renderer.
        if (
          replacement !== selected ||
          (options.ownership === 'canvas' &&
            ownedCompletion?.complete() !== true)
        )
          return
        const boundary = listenerRegistration
        const width = canvas.width
        const outputSequence = ownedCompletion?.sequence
        const height = canvas.height
        if (
          !usable() ||
          canvas.width <= 0 ||
          canvas.height <= 0 ||
          !options.completeFrame() ||
          !usable() ||
          canvas.width !== width ||
          canvas.height !== height ||
          replacement !== selected ||
          ownedCompletion?.sequence !== outputSequence ||
          (options.ownership === 'canvas' &&
            ownedCompletion?.complete() !== true)
        )
          return
        frame.canvas = canvas
        frame.width = canvas.width
        frame.height = canvas.height
        frame.sequence += 1
        for (const slot of listeners) {
          if (
            !usable() ||
            replacement !== selected ||
            ownedCompletion?.sequence !== outputSequence ||
            (options.ownership === 'canvas' &&
              ownedCompletion?.complete() !== true) ||
            slot.registration > boundary
          )
            break
          slot.listener(frame)
        }
      } finally {
        rendering = false
      }
    },
    deactivate() {
      if (!live) return
      live = false
      ownedCompletion?.release()
      replacement = undefined
      listeners.clear()
      controls.clear()
      animation.clear()
      updateRenderLease()
      environmentListeners.clear()
    },
  }
}

interface FiberStore {
  getState(): RootState
}
interface BorrowedBridge {
  coordinator: CanvasCoordinator
  leader: symbol | undefined
  retain(identity: symbol): Dispose
  controls(delta: number): void
  animation(delta: number): void
}

type SceneCompletionCallback = (
  this: Object3D,
  renderer: GradientRenderer,
  scene: Object3D,
  camera: Camera,
  target: unknown
) => unknown

interface RootCompletionObserver {
  readonly blocked: false
  readonly root: WeakRef<Object3D>
  epoch: number
  sceneRoot: boolean
  readonly original: Object3D['onAfterRender']
  descriptor: PropertyDescriptor | undefined
  readonly afterRender: Object3D['onAfterRender']
  installed: boolean
  missInspected: boolean
  reference: WeakRef<RootCompletionObserver> | undefined
  call: NativeCompletionCall | undefined
  onPhysical:
    | ((
        observer: RootCompletionObserver,
        receiver: Object3D,
        renderer: unknown
      ) => void)
    | undefined
  onInvalid: (() => void) | undefined
}

interface BlockedRootCompletion {
  readonly blocked: true
  epoch: number
}

interface NativeCompletionCall {
  root: Object3D | undefined
  observer: RootCompletionObserver | undefined
  previousObserverCall: NativeCompletionCall | undefined
  version: number
  epoch: number
  calls: number
  defaultOutput: boolean
  sceneRoot: boolean
  callbackHit: boolean
}

function currentObservedRoot(
  observer: RootCompletionObserver
): Object3D | undefined {
  const root = observer.root.deref()
  if (
    root &&
    lookupRootGetter &&
    lookupRootGetter.call(root, 'onAfterRender') === undefined &&
    root.onAfterRender === observer.afterRender
  )
    return root
  return undefined
}

function createRootObserver(
  root: Object3D,
  original: Object3D['onAfterRender']
): RootCompletionObserver {
  // The persistent callback closes only over this record, never a renderer or
  // Fiber root. A host may legally freeze/retain it; retirement detaches the
  // SDK delegates without changing that host-owned descriptor.
  const observer: RootCompletionObserver = {
    blocked: false,
    root: new WeakRef(root),
    epoch: 0,
    sceneRoot: 'isScene' in root && root.isScene === true,
    original,
    descriptor: undefined,
    installed: false,
    missInspected: false,
    reference: undefined,
    call: undefined,
    onPhysical: undefined,
    onInvalid: undefined,
    afterRender: function (
      this: Object3D,
      nativeRenderer,
      renderScene,
      renderCamera,
      geometryOrTarget,
      material,
      group
    ) {
      const call = observer.call
      const sceneRoot =
        call?.root === this ? call.sceneRoot : observer.sceneRoot
      const previous = observer.original
      const root = currentObservedRoot(observer)
      const directlyChosen =
        root !== undefined && this === root && observer.installed
      if (directlyChosen) {
        if (call?.root === this && call.observer === observer) {
          call.callbackHit = true
          observer.missInspected = false
        }
        observer.onPhysical?.(observer, this, nativeRenderer)
      }
      try {
        if (sceneRoot) {
          // r186 calls Scene with four arguments; Object3D's declaration
          // describes only the six-argument renderable-object callback.
          const sceneCallback = previous as unknown as SceneCompletionCallback
          return sceneCallback.call(
            this,
            nativeRenderer,
            renderScene,
            renderCamera,
            geometryOrTarget
          )
        }
        return previous.call(
          this,
          nativeRenderer,
          renderScene,
          renderCamera,
          geometryOrTarget,
          material,
          group
        )
      } catch (cause) {
        if (directlyChosen) observer.onInvalid?.()
        throw cause
      }
    },
  }
  return observer
}

/**
 * Observe native selected output, not normal returns or renderer family.
 * Stable records cover nested grain passes without a second render.
 */
function observeOwnedOutput(
  renderer: GradientRenderer | undefined,
  usable: () => boolean
) {
  if (!renderer || !('getOutputRenderTarget' in renderer)) return undefined
  const common = renderer as WebGPURenderer
  const nativeRender = common.render
  const descriptor = Object.getOwnPropertyDescriptor(common, 'render')
  const roots = new WeakMap<Object3D, RootCompletionObserver>()
  const observers = new Set<WeakRef<RootCompletionObserver>>()
  const calls: NativeCompletionCall[] = []
  let depth = 0
  let version = 0
  let boundary = 0
  let completedVersion = 0
  let completedCall: NativeCompletionCall | undefined
  let released = false

  function clear(): void {
    completedVersion = 0
    completedCall = undefined
  }

  function observe(root: Object3D): RootCompletionObserver | undefined {
    const cached = roots.get(root)
    if (cached && currentObservedRoot(cached) === root) return cached
    if (!lookupRootGetter || lookupRootGetter.call(root, 'onAfterRender'))
      return
    const own = Object.getOwnPropertyDescriptor(root, 'onAfterRender')
    if (own && (!('value' in own) || !own.writable)) return
    const previous = root.onAfterRender
    if (typeof previous !== 'function') return
    const observer = createRootObserver(root, previous)
    observer.descriptor = own
    try {
      Object.defineProperty(root, 'onAfterRender', {
        configurable: own?.configurable ?? true,
        enumerable: own?.enumerable ?? false,
        writable: true,
        value: observer.afterRender,
      })
    } catch {
      return
    }
    observer.installed = true
    observer.onInvalid = clear
    observer.onPhysical = (_observer, receiver, callbackRenderer) => {
      const call = observer.call
      if (
        !released &&
        usable() &&
        common.render === render &&
        callbackRenderer === common &&
        receiver === root &&
        call &&
        call === calls[depth - 1] &&
        call.defaultOutput &&
        common.info.render.calls > call.calls
      ) {
        completedVersion = version
        completedCall = call
      } else clear()
    }
    observer.reference = new WeakRef(observer)
    observers.add(observer.reference)
    roots.set(root, observer)
    return observer
  }

  const render: WebGPURenderer['render'] = function (
    this: WebGPURenderer,
    root,
    camera
  ) {
    version++
    clear()
    // A newer opaque method may retain this wrapper, but cannot inherit its
    // selected final-output authority.
    if (
      released ||
      this !== common ||
      common.render !== render ||
      nativeRender !== WebGPURenderer.prototype.render ||
      !usable()
    )
      return nativeRender.call(this, root, camera)
    const observer = observe(root)
    let call = calls[depth]
    if (!call) {
      call = {
        root: undefined,
        observer: undefined,
        previousObserverCall: undefined,
        version: 0,
        epoch: 0,
        calls: 0,
        defaultOutput: false,
        sceneRoot: false,
        callbackHit: false,
      }
      calls.push(call)
    }
    call.root = root
    call.observer = observer
    call.previousObserverCall = observer?.call
    call.sceneRoot = 'isScene' in root && root.isScene === true
    call.callbackHit = false
    call.calls = common.info.render.calls
    call.defaultOutput =
      common.getRenderTarget() === null &&
      common.getOutputRenderTarget() === null
    if (observer) observer.call = call
    depth++
    try {
      const result = nativeRender.call(this, root, camera)
      if (
        !observer ||
        !call.callbackHit ||
        currentObservedRoot(observer) !== root ||
        completedCall !== call ||
        completedVersion !== version ||
        !usable() ||
        common.render !== render ||
        common.getRenderTarget() !== null ||
        common.getOutputRenderTarget() !== null
      )
        clear()
      return result
    } catch (cause) {
      clear()
      throw cause
    } finally {
      depth--
      if (observer?.call === call) observer.call = call.previousObserverCall
      call.previousObserverCall = undefined
      call.root = undefined
      call.observer = undefined
    }
  }
  if (nativeRender === WebGPURenderer.prototype.render) common.render = render

  return {
    get sequence() {
      return completedVersion
    },
    begin() {
      boundary = version
      clear()
    },
    complete() {
      return (
        !released &&
        usable() &&
        common.render === render &&
        completedVersion > boundary &&
        completedVersion === version &&
        common.getRenderTarget() === null &&
        common.getOutputRenderTarget() === null
      )
    },
    release() {
      if (released) return
      released = true
      clear()
      const current = Object.getOwnPropertyDescriptor(common, 'render')
      if (current && 'value' in current && current.value === render) {
        if (
          current.configurable === (descriptor?.configurable ?? true) &&
          current.enumerable === (descriptor?.enumerable ?? true) &&
          current.writable
        ) {
          if (descriptor) Object.defineProperty(common, 'render', descriptor)
          else Reflect.deleteProperty(common, 'render')
        } else if (current.configurable || current.writable) {
          Object.defineProperty(common, 'render', { value: nativeRender })
        }
      }
      for (const reference of observers) {
        const observer = reference.deref()
        if (!observer) continue
        observer.installed = false
        observer.onPhysical = undefined
        observer.onInvalid = undefined
        const root = observer.root.deref()
        if (!root) continue
        const current = Object.getOwnPropertyDescriptor(root, 'onAfterRender')
        if (
          !current ||
          !('value' in current) ||
          current.value !== observer.afterRender
        )
          continue
        if (
          current.configurable ===
            (observer.descriptor?.configurable ?? true) &&
          current.enumerable === (observer.descriptor?.enumerable ?? false) &&
          current.writable
        ) {
          if (observer.descriptor)
            Object.defineProperty(root, 'onAfterRender', observer.descriptor)
          else Reflect.deleteProperty(root, 'onAfterRender')
        } else if (current.configurable || current.writable) {
          Object.defineProperty(root, 'onAfterRender', {
            value: observer.original,
          })
        }
      }
      observers.clear()
    },
  }
}

function observeBorrowedDevice(
  lost: Promise<unknown>,
  loss: (cause: unknown) => void,
  error: (cause: unknown) => void
): Dispose {
  // A host device can outlive many mounted SDK consumers. Its uncancelable
  // promise must not retain their old root/coordinator after the loan ends.
  const observer: {
    loss?: (cause: unknown) => void
    error?: (cause: unknown) => void
  } = { loss, error }
  void lost.then(
    (cause) => observer.loss?.(cause),
    (cause) => observer.error?.(cause)
  )
  return () => {
    observer.loss = undefined
    observer.error = undefined
  }
}

function borrowedBridge(store: FiberStore, scene: Scene): BorrowedBridge {
  const root = rootReservations(store)
  const reservation = sceneReservation(root, scene)
  if (reservation.bridge) return reservation.bridge
  const initial = store.getState()
  // Fiber 8's gl declaration is classic-only; validate the real common family
  // and its inspected initialized backend before exposing the modern binding.
  const renderer = initial.gl as unknown as WebGPURenderer
  const backend = renderer?.isWebGPURenderer
    ? getRendererBackend(renderer)
    : undefined
  if (!backend) {
    throw {
      code: 'unsupported-renderer',
      message:
        'The /webgpu entry requires an initialized Three common renderer. Use the legacy entry for a classic WebGL Fiber host.',
    } satisfies GradientError
  }
  const lifecycle = createLifecycle()
  lifecycle.dispatch({ type: 'initialize' })
  const token = lifecycle.token
  lifecycle.dispatch({ type: 'initialized', token, backend })
  const binding: RendererBinding = { kind: 'common', renderer, backend }
  const size = { width: 0, height: 0, dpr: 1, bufferWidth: 0, bufferHeight: 0 }
  const retained = new Set<symbol>()
  let connected = false
  let queued = false
  let pendingDemand = false
  let observationRetryUsed = false
  let delta = 0
  let wrapped = false
  let insideRender = false
  let originalRender = renderer.render
  let originalRenderDescriptor: PropertyDescriptor | undefined
  let renderInvocationVersion = 0
  let selectedEntryVersion = 0
  let completedDefaultVersion = 0
  let completedCallVersion = 0
  let completedNativeReturned = false
  let completedObserver: RootCompletionObserver | undefined
  let renderLeaseEpoch = 0
  let nativeDepth = 0
  const nativeCalls: NativeCompletionCall[] = []
  const rootObservers = new WeakMap<
    Object3D,
    RootCompletionObserver | BlockedRootCompletion
  >()
  const activeObservers = new Set<WeakRef<RootCompletionObserver>>()
  let detachLoss: Dispose | undefined
  let detachError: Dispose | undefined

  function state(): RootState {
    return store.getState()
  }
  function updateSize(): FrameSize {
    const current = state()
    size.width = current.size.width
    size.height = current.size.height
    size.dpr = current.viewport.dpr
    size.bufferWidth = renderer.domElement.width
    size.bufferHeight = renderer.domElement.height
    return size
  }
  function usable(): boolean {
    return (
      connected &&
      state().gl === initial.gl &&
      state().scene === scene &&
      (lifecycle.state.status === 'initialized' ||
        lifecycle.state.status === 'ready')
    )
  }
  function queueDemand(): void {
    const status = lifecycle.state.status
    if (
      state().gl !== initial.gl ||
      state().scene !== scene ||
      (status !== 'initialized' && status !== 'ready')
    )
      return
    // Descendant layout effects can demand work before any parent retains the
    // bridge. Preserve that demand until the first retained connection flushes.
    pendingDemand = true
    if (!connected || queued) return
    queued = true
    queueMicrotask(() => {
      queued = false
      if (!usable()) return
      pendingDemand = false
      const current = state()
      // advance() synchronously includes public frame consumers. Graphics
      // failures are classified at the selected/native boundary; consumer
      // exceptions must escape unchanged without poisoning the host lifecycle.
      if (current.frameloop === 'never')
        current.advance(current.clock.elapsedTime, false)
      else current.invalidate()
    })
  }
  function request(): void {
    observationRetryUsed = false
    queueDemand()
  }
  function reportError(error: GradientError): void {
    lifecycle.dispatch({ type: 'fail', token: lifecycle.token, error })
  }

  function clearPhysicalCompletion(): void {
    completedDefaultVersion = 0
    completedCallVersion = 0
    completedNativeReturned = false
    completedObserver = undefined
  }

  function markPhysicalCompletion(
    observer: RootCompletionObserver,
    receiver: Object3D,
    callbackRenderer: unknown
  ): void {
    const call = observer.call
    const root = observer.root.deref()
    if (
      !insideRender ||
      !wrapped ||
      !usable() ||
      renderer.render !== render ||
      callbackRenderer !== renderer ||
      !root ||
      receiver !== root ||
      !observer.installed ||
      observer.epoch !== renderLeaseEpoch ||
      !call ||
      call.root !== root ||
      call.observer !== observer ||
      call !== nativeCalls[nativeDepth - 1] ||
      call.epoch !== renderLeaseEpoch ||
      !call.defaultOutput ||
      renderer.info.render.calls <= call.calls ||
      renderer.domElement.width <= 0 ||
      renderer.domElement.height <= 0
    ) {
      clearPhysicalCompletion()
      return
    }
    // ENTRY classification covers Three's temporary internal framebuffer.
    // Stamp physical completion before the host callback: native tails revoke
    // it. Entire native/selected returns must still restore default targets.
    completedDefaultVersion = renderInvocationVersion
    completedCallVersion = call.version
    completedNativeReturned = false
    completedObserver = observer
  }

  function observeRoot(
    root: Object3D,
    inspectMiss = false
  ): RootCompletionObserver | undefined {
    if (!lookupRootGetter) return undefined
    const cached = rootObservers.get(root)
    if (!inspectMiss && cached?.epoch === renderLeaseEpoch) {
      // A displaced observer is never reinstalled over a newer host callback.
      return cached.blocked === false && cached.installed ? cached : undefined
    }
    const descriptor = Object.getOwnPropertyDescriptor(root, 'onAfterRender')
    let owner: object | null = root
    let effective = descriptor
    while (!effective && owner) {
      owner = Object.getPrototypeOf(owner)
      if (owner)
        effective = Object.getOwnPropertyDescriptor(owner, 'onAfterRender')
    }
    if (
      cached &&
      cached.blocked === false &&
      cached.installed &&
      cached.epoch === renderLeaseEpoch &&
      effective &&
      'value' in effective &&
      effective.value === cached.afterRender
    )
      return cached
    if (
      !effective ||
      !('value' in effective) ||
      typeof effective.value !== 'function' ||
      effective.writable === false ||
      (cached &&
        cached.blocked === false &&
        effective.value === cached.afterRender)
    ) {
      // Accessors/non-writable callbacks stay entirely host-owned. Their final
      // physical completion is unobservable, not a fabricated successful loan.
      if (cached) {
        cached.epoch = renderLeaseEpoch
        if (cached.blocked === false) cached.installed = false
        if (cached.blocked === false) {
          cached.onPhysical = undefined
          cached.onInvalid = undefined
        }
      } else {
        rootObservers.set(root, { blocked: true, epoch: renderLeaseEpoch })
      }
      return undefined
    }
    const original: Object3D['onAfterRender'] = effective.value
    if (cached && cached.blocked === false) {
      cached.installed = false
      cached.onPhysical = undefined
      cached.onInvalid = undefined
    }
    // A newer host wrapper may retain the old hook. Never retarget that hook's
    // original callback and create a forwarding cycle through the new wrapper.
    const observer: RootCompletionObserver =
      cached && cached.blocked === false && cached.original === original
        ? cached
        : createRootObserver(root, original)
    observer.epoch = renderLeaseEpoch
    observer.sceneRoot = 'isScene' in root && root.isScene === true
    observer.descriptor = descriptor
    observer.installed = false
    observer.missInspected = false
    observer.onPhysical = undefined
    observer.onInvalid = undefined
    rootObservers.set(root, observer)
    try {
      Object.defineProperty(root, 'onAfterRender', {
        configurable: descriptor?.configurable ?? true,
        enumerable: descriptor?.enumerable ?? false,
        writable: true,
        value: observer.afterRender,
      })
    } catch {
      return undefined
    }
    observer.installed = true
    observer.onPhysical = markPhysicalCompletion
    observer.onInvalid = clearPhysicalCompletion
    observer.reference ??= new WeakRef(observer)
    activeObservers.add(observer.reference)
    return observer
  }

  function inspectObserverMiss(
    root: Object3D,
    observer: RootCompletionObserver
  ): void {
    if (
      observer.missInspected ||
      !observer.installed ||
      observer.epoch !== renderLeaseEpoch ||
      !wrapped ||
      renderer.render !== render ||
      !usable()
    )
      return
    observer.missInspected = true
    // Native has already selected/called the host callback. Reflection here
    // never evaluates an accessor and runs only on a first miss/real handover.
    const replacement = observeRoot(root, true)
    if (replacement && replacement !== observer && !observationRetryUsed) {
      observationRetryUsed = true
      queueDemand()
    }
  }

  function restoreRootObservers(): void {
    clearPhysicalCompletion()
    for (const reference of activeObservers) {
      const observer = reference.deref()
      if (!observer) continue
      observer.installed = false
      observer.onPhysical = undefined
      observer.onInvalid = undefined
      const root = observer.root.deref()
      if (!root) continue
      const current = Object.getOwnPropertyDescriptor(root, 'onAfterRender')
      // Never invoke or overwrite a newer getter/setter/function.
      if (
        !current ||
        !('value' in current) ||
        current.value !== observer.afterRender
      )
        continue
      const unchangedAttributes =
        current.configurable === (observer.descriptor?.configurable ?? true) &&
        current.enumerable === (observer.descriptor?.enumerable ?? false) &&
        current.writable === true
      if (unchangedAttributes) {
        if (observer.descriptor) {
          Object.defineProperty(root, 'onAfterRender', observer.descriptor)
        } else {
          Reflect.deleteProperty(root, 'onAfterRender')
        }
      } else if (current.configurable || current.writable) {
        // The host changed attributes while retaining our value. Restore only
        // the callback value, preserving its newer flags and own-property slot.
        Object.defineProperty(root, 'onAfterRender', {
          value: observer.original,
        })
      }
      // A non-configurable/non-writable retained observer is immutable host
      // state. Its detached callback still forwards the original, without SDK
      // publication or a strong reference to this renderer/Fiber coordinator.
    }
    activeObservers.clear()
  }

  function forwardNative(
    root: Object3D,
    camera: Camera,
    invocationVersion: number
  ): void {
    const observer = observeRoot(root)
    let call = nativeCalls[nativeDepth]
    if (!call) {
      call = {
        root: undefined,
        observer: undefined,
        previousObserverCall: undefined,
        version: 0,
        epoch: 0,
        calls: 0,
        defaultOutput: false,
        sceneRoot: false,
        callbackHit: false,
      }
      nativeCalls.push(call)
    }
    call.root = root
    call.observer = observer
    call.previousObserverCall = observer?.call
    if (observer) observer.call = call
    call.version = invocationVersion
    call.epoch = renderLeaseEpoch
    call.calls = renderer.info.render.calls
    call.defaultOutput =
      renderer.getRenderTarget() === null &&
      renderer.getOutputRenderTarget() === null
    call.sceneRoot = 'isScene' in root && root.isScene === true
    call.callbackHit = false
    nativeDepth++
    try {
      originalRender.call(renderer, root, camera)
      const callbackStillOwned =
        observer !== undefined && currentObservedRoot(observer) === root
      if (
        !observer ||
        !call.callbackHit ||
        !callbackStillOwned ||
        !call.defaultOutput ||
        call.epoch !== renderLeaseEpoch ||
        !usable() ||
        renderer.render !== render ||
        renderer.getRenderTarget() !== null ||
        renderer.getOutputRenderTarget() !== null ||
        completedCallVersion !== call.version ||
        completedObserver !== observer ||
        completedDefaultVersion !== renderInvocationVersion
      ) {
        // The enclosing native call must supply its OWN final physical proof.
        // An unobservable/missed outer root cannot inherit an inner scene loan.
        clearPhysicalCompletion()
        if (
          observer &&
          call.defaultOutput &&
          call.epoch === renderLeaseEpoch &&
          (!call.callbackHit || !callbackStillOwned)
        ) {
          inspectObserverMiss(root, observer)
        }
      } else {
        completedNativeReturned = true
      }
    } catch (cause) {
      clearPhysicalCompletion()
      try {
        reportError(rendererError('Borrowed native render failed.', cause))
      } catch (secondary) {
        queueMicrotask(() => {
          throw secondary
        })
      }
      throw cause
    } finally {
      nativeDepth--
      if (observer && observer.call === call)
        observer.call = call.previousObserverCall
      call.previousObserverCall = undefined
      call.root = undefined
      call.observer = undefined
    }
  }

  function completeBorrowedFrame(): boolean {
    if (
      !usable() ||
      !insideRender ||
      !wrapped ||
      renderer.render !== render ||
      !completedNativeReturned ||
      !completedObserver ||
      !completedObserver.installed ||
      completedObserver.epoch !== renderLeaseEpoch ||
      currentObservedRoot(completedObserver) === undefined ||
      completedDefaultVersion <= selectedEntryVersion ||
      completedDefaultVersion !== renderInvocationVersion ||
      renderer.getRenderTarget() !== null ||
      renderer.getOutputRenderTarget() !== null
    )
      return false
    observationRetryUsed = false
    return lifecycle.dispatch({ type: 'frame', token })
  }
  function drawOriginal(): void {
    originalRender.call(renderer, state().scene, state().camera)
  }
  const render: WebGPURenderer['render'] = function (
    this: WebGPURenderer,
    scene,
    camera
  ) {
    // Public native entry revokes the previous physical completion candidate.
    const invocationVersion = ++renderInvocationVersion
    clearPhysicalCompletion()
    if (insideRender) {
      if (this !== renderer) return originalRender.call(this, scene, camera)
      return forwardNative(scene, camera, invocationVersion)
    }
    if (
      !wrapped ||
      renderer.render !== render ||
      this !== renderer ||
      scene !== state().scene ||
      camera !== state().camera ||
      renderer.getRenderTarget() !== null ||
      renderer.getOutputRenderTarget() !== null ||
      !usable()
    ) {
      return originalRender.call(this, scene, camera)
    }
    // Only the explicitly leased callback is a known selected boundary.
    // Foreign passes and displaced/newer host wrappers stay authoritative.
    selectedEntryVersion = renderInvocationVersion
    insideRender = true
    try {
      bridge.coordinator.render(delta, drawOriginal)
    } finally {
      insideRender = false
    }
  }
  function renderLeaseChanged(needed: boolean): void {
    if (needed && !wrapped) {
      const previous = renderer.render
      // An opaque wrapper can route a default-target call offscreen, restore
      // null and return without ever painting this canvas.
      if (previous !== WebGPURenderer.prototype.render) {
        throw {
          code: 'unsupported-renderer',
          message:
            'A borrowed final render lease requires the public native renderer.render method, not an opaque host wrapper.',
        } satisfies GradientError
      }
      const descriptor = Object.getOwnPropertyDescriptor(renderer, 'render')
      try {
        Object.defineProperty(renderer, 'render', {
          configurable: descriptor?.configurable ?? true,
          enumerable: descriptor?.enumerable ?? false,
          writable: true,
          value: render,
        })
      } catch (cause) {
        throw {
          code: 'unsupported-renderer',
          message:
            'The host renderer does not permit a conditional public render-method lease.',
          cause,
        } satisfies GradientError
      }
      originalRender = previous
      originalRenderDescriptor = descriptor
      wrapped = true
      renderLeaseEpoch++
    } else if (!needed && wrapped) {
      restoreRootObservers()
      // A newer host assignment always wins over this conditional loan.
      if (renderer.render === render) {
        if (originalRenderDescriptor) {
          Object.defineProperty(renderer, 'render', originalRenderDescriptor)
        } else {
          Reflect.deleteProperty(renderer, 'render')
        }
      }
      wrapped = false
    }
  }
  const settings: CanvasSettings = {
    get pixelDensity() {
      return state().viewport.dpr
    },
    get fov() {
      const camera = state().camera
      return 'fov' in camera && typeof camera.fov === 'number' ? camera.fov : 45
    },
    envBasePath: defaultEnvBasePath,
    respectReducedMotion: false,
  }
  const coordinator = createCanvasCoordinator({
    scene,
    reservation,
    settings,
    active: usable,
    reducedMotion: () => false,
    canvas: () => renderer.domElement,
    binding: () => (state().gl === initial.gl ? binding : undefined),
    state: () => lifecycle.state,
    size: updateSize,
    ownership: 'host',
    invalidate: request,
    completeFrame: completeBorrowedFrame,
    reportError,
    renderLeaseChanged,
  })
  const bridge: BorrowedBridge = {
    coordinator,
    leader: undefined,
    retain(identity) {
      retained.add(identity)
      if (!bridge.leader) bridge.leader = identity
      if (!connected) {
        connected = true
        const observer: HostErrorObserver = {
          previous: renderer.onError,
          active: true,
        }
        const onError: WebGPURenderer['onError'] = (info) => {
          try {
            // Preserve the host's receiver, exact payload and thrown exception.
            return observer.previous.call(renderer, info)
          } finally {
            if (usable())
              reportError(
                rendererError(
                  'The borrowed host renderer reported a backend error.',
                  info
                )
              )
          }
        }
        root.hostErrors.set(onError, observer)
        renderer.onError = onError
        detachError = () => {
          observer.active = false
          if (renderer.onError !== onError) return
          // Scene replacement can install a successor before this bridge's
          // deferred cleanup. Never restore an already retired SDK observer.
          let previous = observer.previous
          let ancestor = root.hostErrors.get(previous)
          while (ancestor && !ancestor.active) {
            previous = ancestor.previous
            ancestor = root.hostErrors.get(previous)
          }
          renderer.onError = previous
        }
        const canvas = renderer.domElement
        const lost = (cause: Event) => {
          if (!usable()) return
          lifecycle.dispatch({
            type: 'lose',
            token,
            error: {
              code: 'context-lost',
              message: 'The borrowed host context was lost.',
              cause,
            },
          })
        }
        canvas.addEventListener('webglcontextlost', lost)
        detachLoss = () => canvas.removeEventListener('webglcontextlost', lost)
        const nativeBackend: unknown = renderer.backend
        const device =
          nativeBackend &&
          typeof nativeBackend === 'object' &&
          'device' in nativeBackend
            ? nativeBackend.device
            : undefined
        if (
          backend === 'webgpu' &&
          device &&
          typeof device === 'object' &&
          'lost' in device &&
          device.lost instanceof Promise
        ) {
          const detachDevice = observeBorrowedDevice(
            device.lost,
            (cause) => {
              if (usable())
                lifecycle.dispatch({
                  type: 'lose',
                  token,
                  error: {
                    code: 'context-lost',
                    message: 'The borrowed host device was lost.',
                    cause,
                  },
                })
            },
            (cause) => {
              if (usable())
                reportError(
                  rendererError('Observing borrowed device loss failed.', cause)
                )
            }
          )
          detachLoss = () => {
            canvas.removeEventListener('webglcontextlost', lost)
            detachDevice()
          }
        }
      }
      if (pendingDemand) request()
      return () => {
        retained.delete(identity)
        if (bridge.leader === identity)
          bridge.leader = retained.values().next().value
        // StrictMode effect replay may retain the same bridge before this runs.
        queueMicrotask(() => {
          if (retained.size || !connected) return
          connected = false
          detachLoss?.()
          detachLoss = undefined
          detachError?.()
          detachError = undefined
          coordinator.deactivate()
          lifecycle.dispatch({ type: 'retire' })
          lifecycle.dispatch({ type: 'dispose', token: lifecycle.token })
          if (reservation.bridge === bridge) reservation.bridge = undefined
        })
      }
    },
    controls(nextDelta) {
      delta = Number.isFinite(nextDelta) && nextDelta > 0 ? nextDelta : 0
      updateSize()
      coordinator.runPhase('controls', delta)
    },
    animation() {
      coordinator.runPhase('animation', delta)
      // Keep the host's own driver/mode. Manual hosts advance only on explicit demand.
      if (state().frameloop === 'demand' && coordinator.hasActiveWork())
        request()
    },
  }
  reservation.bridge = bridge
  return bridge
}

function useBindings() {
  const provided = useContext(CanvasContext)
  const fiber = useContext(FiberContext)
  if (!fiber) {
    throw {
      code: 'missing-context',
      message: 'ShaderGradient must be rendered inside a real Fiber root.',
    } satisfies GradientError
  }
  const store = useStore()
  const scene = useThree((state) => state.scene)
  const borrowed = useMemo(
    () => (provided ? undefined : borrowedBridge(store, scene)),
    [provided, store, scene]
  )
  const identity = useRef(Symbol('borrowed-consumer')).current
  useLayoutEffect(() => borrowed?.retain(identity), [borrowed, identity])
  useFrame((_state, delta) => {
    if (borrowed?.leader === identity) borrowed.controls(delta)
  }, -2)
  useFrame((_state, delta) => {
    if (borrowed?.leader === identity) borrowed.animation(delta)
  }, -1)
  return (
    provided ?? {
      lifecycle: borrowed!.coordinator.lifecycle,
      sceneContext: borrowed!.coordinator.sceneContext,
    }
  )
}

export function useGradientCanvas(): CanvasLifecycleContext {
  return useBindings().lifecycle
}

export function useGradientScene(): SceneContext {
  return useBindings().sceneContext
}

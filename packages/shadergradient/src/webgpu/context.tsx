import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react'
import {
  _roots,
  context as FiberContext,
  useFrame,
  useStore,
  useThree,
  type RootState,
} from '@react-three/fiber'
import { defaultEnvBasePath } from '@shadergradient/core'
import {
  createCanvasOutputWitness,
  createLifecycle,
  getRendererBackend,
  trackOwnedCanvasCompletion,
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

const nativeMethods = /*#__PURE__*/ (() => {
  const prototype = WebGPURenderer.prototype
  return {
    render: prototype.render,
    getRenderTarget: prototype.getRenderTarget,
    getOutputRenderTarget: prototype.getOutputRenderTarget,
  }
})()

// Check installed callable slots without invoking host getters or allocating a
// property descriptor at each native callback; no intrinsic means no loan.
const getterLookupDescriptor = Object.getOwnPropertyDescriptor(
  Object.prototype,
  '__lookupGetter__'
)
const lookupGetter: ((this: object, property: string) => unknown) | undefined =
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
  retireStaleRender?: () => void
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
  borrowedOutput?: SelectedOutput
}

export interface CanvasCoordinator {
  readonly lifecycle: CanvasLifecycleContext
  readonly sceneContext: SceneContext
  hasActiveWork(): boolean
  isSelecting(): boolean
  runPhase(phase: FramePhase, delta: number): void
  render(delta: number, draw: () => void): void
  deactivate(): void
}

interface SelectedOutput {
  receipt(): number
  isCurrent(receipt: number): boolean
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
  let selecting = false
  const canvas = options.canvas()
  if (!canvas) {
    throw {
      code: 'missing-context',
      message: 'A Canvas lifecycle requires an initialized native canvas.',
    } satisfies GradientError
  }
  const frame = { canvas, width: 0, height: 0, sequence: 0 }

  function usable(): boolean {
    const state = options.state()
    return live && (state.status === 'initialized' || state.status === 'ready')
  }
  const binding = options.binding()
  const ownedCompletion =
    options.ownership === 'canvas' && binding?.kind === 'common'
      ? observeOwnedOutput(binding.renderer, canvas, usable, () => selecting)
      : undefined
  const output = ownedCompletion ?? options.borrowedOutput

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
      return canvas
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
      invalidate()
      return () => {
        listeners.delete(slot)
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
    isSelecting: () => selecting,
    render(delta, draw) {
      if (!usable() || rendering) return
      const size = options.size()
      if (
        size.width <= 0 ||
        size.height <= 0 ||
        canvas.width <= 0 ||
        canvas.height <= 0
      )
        return
      rendering = true
      try {
        const selected = replacement
        ownedCompletion?.clear()
        selecting = true
        let result: void
        try {
          result = selected ? selected.value.render(delta) : draw()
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
        } finally {
          selecting = false
        }
        // Publications are consumer work, not graphics failures. Preserve
        // their original exception without retiring a healthy renderer.
        const receipt = output?.receipt() ?? 0
        if (replacement !== selected || !output?.isCurrent(receipt))
          return result
        const boundary = listenerRegistration
        const width = canvas.width
        const height = canvas.height
        if (
          width <= 0 ||
          height <= 0 ||
          !options.completeFrame() ||
          !usable() ||
          canvas.width !== width ||
          canvas.height !== height ||
          replacement !== selected ||
          !output.isCurrent(receipt)
        )
          return result
        frame.width = width
        frame.height = height
        frame.sequence += 1
        for (const slot of listeners) {
          if (
            !usable() ||
            replacement !== selected ||
            canvas.width !== width ||
            canvas.height !== height ||
            !output.isCurrent(receipt) ||
            slot.registration > boundary
          )
            break
          slot.listener(frame)
        }
        return result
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

type NativeRender = WebGPURenderer['render']
type RootCallback = Object3D['onAfterRender']
type SceneCallback = (
  this: Object3D,
  renderer: GradientRenderer,
  scene: Object3D,
  camera: Camera,
  target: unknown
) => unknown

function dataDescriptor(
  object: object,
  key: string
): PropertyDescriptor | undefined {
  let owner: object | null = object
  while (owner) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, key)
    if (descriptor) return 'value' in descriptor ? descriptor : undefined
    owner = Object.getPrototypeOf(owner)
  }
  return undefined
}

function restoreMethod(
  object: object,
  key: string,
  installed: unknown,
  original: unknown,
  descriptor: PropertyDescriptor | undefined
): void {
  const current = Object.getOwnPropertyDescriptor(object, key)
  if (!current || !('value' in current) || current.value !== installed) return
  if (
    current.configurable === (descriptor?.configurable ?? true) &&
    current.enumerable === (descriptor?.enumerable ?? false) &&
    current.writable === true
  ) {
    if (descriptor) Object.defineProperty(object, key, descriptor)
    else Reflect.deleteProperty(object, key)
  } else if (current.configurable || current.writable) {
    // The host owns its newer flags and slot even if our value is still there.
    Object.defineProperty(object, key, { value: original })
  }
}

interface NativeRenderLease {
  current(): boolean
  release(): void
}

function leaseNativeRender(
  renderer: WebGPURenderer,
  invoke: NativeRender
): NativeRenderLease | undefined {
  const findGetter = lookupGetter
  const nativeRender = nativeMethods.render
  if (!findGetter || dataDescriptor(renderer, 'render')?.value !== nativeRender)
    return undefined
  const descriptor = Object.getOwnPropertyDescriptor(renderer, 'render')
  const forwarder: { invoke?: NativeRender } = { invoke }
  const render: NativeRender = function (this: WebGPURenderer, root, camera) {
    // A retained/frozen wrapper remains a native forwarder when retired.
    return (forwarder.invoke ?? nativeRender).call(this, root, camera)
  }
  Object.defineProperty(renderer, 'render', {
    configurable: descriptor?.configurable ?? true,
    enumerable: descriptor?.enumerable ?? false,
    writable: true,
    value: render,
  })
  return {
    current() {
      return (
        forwarder.invoke !== undefined &&
        findGetter.call(renderer, 'render') === undefined &&
        renderer.render === render
      )
    },
    release() {
      forwarder.invoke = undefined
      restoreMethod(renderer, 'render', render, nativeRender, descriptor)
    },
  }
}

function hasDefaultTargets(renderer: WebGPURenderer): boolean {
  return (
    nativeMethods.getRenderTarget.call(renderer) === null &&
    nativeMethods.getOutputRenderTarget.call(renderer) === null
  )
}

interface RootCompletionObserver {
  readonly root: WeakRef<Object3D>
  readonly original: RootCallback
  readonly descriptor: PropertyDescriptor | undefined
  readonly callback: RootCallback
  hit?: (
    observer: RootCompletionObserver,
    renderer: unknown,
    camera: Camera
  ) => void
}

function currentObservedRoot(
  observer: RootCompletionObserver
): Object3D | undefined {
  const root = observer.root.deref()
  if (
    root &&
    observer.hit &&
    lookupGetter &&
    lookupGetter.call(root, 'onAfterRender') === undefined &&
    root.onAfterRender === observer.callback
  )
    return root
  return undefined
}

function rootObserver(
  root: Object3D,
  original: RootCallback,
  descriptor: PropertyDescriptor | undefined
): RootCompletionObserver {
  const sceneRoot = 'isScene' in root && root.isScene === true
  const observer: RootCompletionObserver = {
    root: new WeakRef(root),
    original,
    descriptor,
    callback: function (
      this: Object3D,
      renderer,
      scene,
      camera,
      geometryOrTarget,
      material,
      group
    ) {
      if (
        observer.hit &&
        currentObservedRoot(observer) === this &&
        (!sceneRoot || scene === this)
      )
        observer.hit(observer, renderer, camera)
      if (sceneRoot) {
        // Three calls Scene with four arguments; Object3D declares the six
        // arguments of a renderable object (including the grain quad).
        const callback = original as unknown as SceneCallback
        return callback.call(this, renderer, scene, camera, geometryOrTarget)
      }
      return original.call(
        this,
        renderer,
        scene,
        camera,
        geometryOrTarget,
        material,
        group
      )
    },
  }
  return observer
}

interface NativeOutput extends SelectedOutput {
  clear(): void
  forward(root: Object3D, camera: Camera, selected: boolean): void
  release(): void
}

function observeNativeOutput(
  renderer: WebGPURenderer,
  canvas: HTMLCanvasElement,
  owned: boolean,
  authorized: () => boolean,
  onHandover?: () => void
): NativeOutput | undefined {
  const witness = createCanvasOutputWitness(renderer, canvas)
  if (!witness) return undefined
  const roots = new WeakMap<Object3D, RootCompletionObserver | null>()
  const observers = new Set<WeakRef<RootCompletionObserver>>()
  let inNative = false
  let activeObserver: RootCompletionObserver | undefined
  let activeCamera: Camera | undefined
  let callbackHit = false
  let completedReceipt = 0
  let completedObserver: RootCompletionObserver | undefined

  function clear(): void {
    completedReceipt = 0
    completedObserver = undefined
  }

  function markRoot(
    observer: RootCompletionObserver,
    callbackRenderer: unknown,
    callbackCamera: Camera
  ): void {
    if (
      observer === activeObserver &&
      callbackRenderer === renderer &&
      callbackCamera === activeCamera
    )
      callbackHit = true
  }

  function observe(root: Object3D, inspectHandover = false) {
    const previous = roots.get(root)
    if (previous !== undefined && !inspectHandover) {
      if (onHandover || (previous && currentObservedRoot(previous) === root))
        return previous ?? undefined
    }
    const effective = dataDescriptor(root, 'onAfterRender')
    if (previous) previous.hit = undefined
    const original: RootCallback | undefined = effective?.value
    if (
      typeof original !== 'function' ||
      !effective?.writable ||
      original === previous?.callback
    ) {
      roots.set(root, null)
      return undefined
    }
    const descriptor = Object.getOwnPropertyDescriptor(root, 'onAfterRender')
    const observer = rootObserver(root, original, descriptor)
    try {
      Object.defineProperty(root, 'onAfterRender', {
        configurable: descriptor?.configurable ?? true,
        enumerable: descriptor?.enumerable ?? false,
        writable: true,
        value: observer.callback,
      })
    } catch {
      roots.set(root, null)
      return undefined
    }
    if (owned) trackOwnedCanvasCompletion(observer.callback, original)
    observer.hit = markRoot
    roots.set(root, observer)
    observers.add(new WeakRef(observer))
    return observer
  }

  return {
    clear,
    receipt: () => completedReceipt,
    isCurrent(receipt: number) {
      return (
        receipt !== 0 &&
        completedReceipt === receipt &&
        authorized() &&
        completedObserver !== undefined &&
        currentObservedRoot(completedObserver) !== undefined &&
        hasDefaultTargets(renderer) &&
        witness.isCurrent(receipt)
      )
    },
    forward(root: Object3D, camera: Camera, selected: boolean) {
      clear()
      const nested = inNative
      const previousObserver = activeObserver
      const observer =
        !nested && selected && authorized() && hasDefaultTargets(renderer)
          ? observe(root)
          : undefined
      // A nested native render is a distinct physical invocation. It cannot
      // supply the enclosing invocation's root callback or publication.
      activeObserver = observer
      if (observer) {
        activeCamera = camera
        callbackHit = false
      }
      inNative = true
      let returned = false
      const invocation = witness.begin()
      try {
        const result = nativeMethods.render.call(renderer, root, camera)
        returned = true
        return result
      } finally {
        const receipt = witness.end(invocation, returned)
        inNative = nested
        activeObserver = previousObserver
        if (observer) {
          activeCamera = undefined
          if (
            returned &&
            receipt !== 0 &&
            authorized() &&
            hasDefaultTargets(renderer)
          ) {
            const callbackCurrent = currentObservedRoot(observer) === root
            if (callbackHit && callbackCurrent) {
              completedReceipt = receipt
              completedObserver = observer
            } else if (!callbackCurrent && onHandover && observe(root, true)) {
              // Retry only a sole callback handover on a proved canvas draw.
              // A newer offscreen tail has already revoked physical authority.
              onHandover()
            }
          }
        }
      }
    },
    release() {
      clear()
      witness.dispose()
      for (const reference of observers) {
        const observer = reference.deref()
        if (!observer) continue
        observer.hit = undefined
        const root = observer.root.deref()
        if (root)
          restoreMethod(
            root,
            'onAfterRender',
            observer.callback,
            observer.original,
            observer.descriptor
          )
      }
      observers.clear()
    },
  }
}

function observeOwnedOutput(
  renderer: WebGPURenderer,
  canvas: HTMLCanvasElement,
  usable: () => boolean,
  selecting: () => boolean
) {
  let lease: NativeRenderLease | undefined
  const output = observeNativeOutput(
    renderer,
    canvas,
    true,
    () => usable() && lease?.current() === true
  )
  if (!output) return undefined
  try {
    lease = leaseNativeRender(
      renderer,
      function (this: WebGPURenderer, root, camera) {
        if (this === renderer && lease?.current())
          return output.forward(root, camera, selecting())
        return nativeMethods.render.call(this, root, camera)
      }
    )
    const acquired = lease
    if (acquired) {
      return {
        clear: output.clear,
        receipt: output.receipt,
        isCurrent: output.isCurrent,
        release() {
          try {
            output.release()
          } finally {
            acquired.release()
          }
        },
      }
    }
  } catch {
    // An unleaseable method can still render, but cannot establish a receipt.
  }
  output.release()
  return undefined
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

function topLevelStore(store: FiberStore): FiberStore {
  for (;;) {
    const parent = store.getState().previousRoot
    if (!parent) return store
    store = parent
  }
}

function registeredCanvas(store: FiberStore): HTMLCanvasElement | undefined {
  // Fiber's root key is independent of renderer.domElement and eventSource.
  for (const [canvas, root] of _roots) {
    if (root.store === store && 'ownerDocument' in canvas) return canvas
  }
  return undefined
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
  const canvasStore = topLevelStore(store)
  const canvas = registeredCanvas(canvasStore)
  if (!canvas) {
    throw {
      code: 'missing-context',
      message:
        'A borrowed Canvas lifecycle requires a registered Fiber canvas.',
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
  let renderLease: NativeRenderLease | undefined
  let output: NativeOutput | undefined
  let selectedCamera: Camera | undefined
  let forwarding = false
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
    size.bufferWidth = canvas.width
    size.bufferHeight = canvas.height
    return size
  }
  function usable(current = state()): boolean {
    return (
      connected &&
      retained.size > 0 &&
      current.gl === initial.gl &&
      current.scene === scene &&
      _roots.get(canvas)?.store === canvasStore &&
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

  function authorizedOutput(): boolean {
    const current = state()
    return (
      selectedCamera !== undefined &&
      current.camera === selectedCamera &&
      usable(current) &&
      renderLease?.current() === true
    )
  }

  function retryHandover(): void {
    if (observationRetryUsed) return
    observationRetryUsed = true
    queueDemand()
  }

  function forwardNative(root: Object3D, camera: Camera) {
    const nested = forwarding
    forwarding = true
    try {
      if (output)
        return output.forward(
          root,
          camera,
          selectedCamera !== undefined && bridge.coordinator.isSelecting()
        )
      return nativeMethods.render.call(renderer, root, camera)
    } catch (cause) {
      if (selectedCamera !== undefined) {
        try {
          reportError(rendererError('Borrowed native render failed.', cause))
        } catch (secondary) {
          queueMicrotask(() => {
            throw secondary
          })
        }
      }
      throw cause
    } finally {
      forwarding = nested
    }
  }

  function completeBorrowedFrame(): boolean {
    observationRetryUsed = false
    return lifecycle.dispatch({ type: 'frame', token })
  }

  function drawOriginal() {
    return selectedCamera === undefined
      ? undefined
      : forwardNative(scene, selectedCamera)
  }

  const render: NativeRender = function (this: WebGPURenderer, root, camera) {
    if (this !== renderer || !renderLease?.current() || !output)
      return nativeMethods.render.call(this, root, camera)
    if (selectedCamera !== undefined || forwarding)
      return forwardNative(root, camera)
    const current = state()
    if (
      root !== current.scene ||
      camera !== current.camera ||
      !usable(current) ||
      !hasDefaultTargets(renderer)
    )
      return forwardNative(root, camera)
    // Only the matched Fiber scene/camera admits the selected replacement.
    // Its authorized native output may use a different root, e.g. a grain quad.
    output.clear()
    selectedCamera = camera
    try {
      return bridge.coordinator.render(delta, drawOriginal)
    } finally {
      selectedCamera = undefined
    }
  }

  function releaseRenderLease(): void {
    if (root.retireStaleRender === retireStaleRender)
      root.retireStaleRender = undefined
    const lease = renderLease
    const observation = output
    renderLease = undefined
    output = undefined
    try {
      observation?.release()
    } finally {
      lease?.release()
    }
  }

  function retireStaleRender(): void {
    if (!usable()) releaseRenderLease()
  }

  function renderLeaseChanged(needed: boolean): void {
    if (!needed) {
      releaseRenderLease()
      return
    }
    if (renderLease) return
    root.retireStaleRender?.()
    try {
      renderLease = leaseNativeRender(renderer, render)
    } catch (cause) {
      throw {
        code: 'unsupported-renderer',
        message:
          'The host renderer does not permit a conditional public render-method lease.',
        cause,
      } satisfies GradientError
    }
    if (!renderLease) {
      throw {
        code: 'unsupported-renderer',
        message:
          'A borrowed final render lease requires the public native renderer.render method, not an opaque host wrapper.',
      } satisfies GradientError
    }
    try {
      output = observeNativeOutput(
        renderer,
        canvas,
        false,
        authorizedOutput,
        retryHandover
      )
    } catch (cause) {
      releaseRenderLease()
      throw cause
    }
    if (output) root.retireStaleRender = retireStaleRender
    else releaseRenderLease()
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
    canvas: () => canvas,
    binding: () => (state().gl === initial.gl ? binding : undefined),
    state: () => lifecycle.state,
    size: updateSize,
    ownership: 'host',
    invalidate: request,
    completeFrame: completeBorrowedFrame,
    reportError,
    renderLeaseChanged,
    borrowedOutput: {
      receipt: () => output?.receipt() ?? 0,
      isCurrent: (receipt) => output?.isCurrent(receipt) === true,
    },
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

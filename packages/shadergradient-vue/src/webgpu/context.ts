import { useTresContext } from '@tresjs/core/webgpu'
import type { RenderFunction, TresContext } from '@tresjs/core/webgpu'
import { defaultEnvBasePath } from '@shadergradient/core'
import type {
  CompletedFrame,
  Dispose,
  GradientError,
} from '@shadergradient/core'
import {
  createCanvasOutputWitness,
  createLifecycle,
  getRendererBackend,
  trackOwnedCanvasCompletion,
} from '@shadergradient/three'
import type {
  CanvasLifecycleContext,
  CanvasSettings,
  EnvironmentState,
  FrameSize,
  ManagedSceneLease,
  RendererBinding,
  RendererOwner,
  RenderReplacement,
  SceneContext,
  RendererState,
  ScheduledWork,
} from '@shadergradient/three'
import { WebGPURenderer } from 'three/webgpu'
import type { Camera, Object3D } from 'three/webgpu'
import {
  effectScope,
  inject,
  onScopeDispose,
  provide,
  shallowReactive,
  shallowRef,
  watch,
} from 'vue'
import type { InjectionKey } from 'vue'

const canvasKey: InjectionKey<CanvasLifecycleContext> =
  Symbol('gradient-canvas')
const sceneKey: InjectionKey<SceneContext> = Symbol('gradient-scene')
const rootKey = Symbol('gradient-tres-root')
const disabledEnvironment: EnvironmentState = Object.freeze({
  status: 'disabled',
})

// Check a live data lease without executing host accessors or allocating a
// property descriptor for every native call and frame subscriber.
const getterLookupValue = Object.getOwnPropertyDescriptor(
  Object.prototype,
  '__lookupGetter__'
)?.value
const lookupGetter: ((this: object, key: PropertyKey) => unknown) | undefined =
  typeof getterLookupValue === 'function' ? getterLookupValue : undefined

function dataDescriptor(
  target: object,
  key: PropertyKey,
  own: PropertyDescriptor | undefined
): PropertyDescriptor | undefined {
  let descriptor = own
  let prototype: object | null = Object.getPrototypeOf(target)
  while (!descriptor && prototype) {
    descriptor = Object.getOwnPropertyDescriptor(prototype, key)
    prototype = Object.getPrototypeOf(prototype)
  }
  return descriptor && 'value' in descriptor ? descriptor : undefined
}

function ownsDataValue<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: T[K]
): boolean {
  return (
    !!lookupGetter &&
    Object.hasOwn(target, key) &&
    lookupGetter.call(target, key) === undefined &&
    target[key] === value
  )
}

function restoreDataLease(
  target: object,
  key: PropertyKey,
  original: PropertyDescriptor | undefined,
  installed: PropertyDescriptor,
  previous: unknown
): void {
  const current = Object.getOwnPropertyDescriptor(target, key)
  if (!current || !('value' in current) || current.value !== installed.value)
    return
  if (
    current.configurable === installed.configurable &&
    current.enumerable === installed.enumerable &&
    current.writable === installed.writable
  ) {
    if (original) Object.defineProperty(target, key, original)
    else Reflect.deleteProperty(target, key)
  } else if (current.configurable || current.writable) {
    // A host that changed our flags keeps its new flags and its own slot.
    Object.defineProperty(target, key, { value: previous })
  }
}

export function gradientError(message: string, cause?: unknown): GradientError {
  return { code: 'renderer', message, cause }
}

function contextError(
  code: GradientError['code'],
  message: string
): Error & GradientError {
  return Object.assign(new Error(message), { code })
}

function observeBorrowedLoss(
  promise: unknown,
  subscription: {
    lost?: (info: unknown) => void
    rejected?: (cause: unknown) => void
  }
): Dispose {
  void Promise.resolve(promise).then(
    (info) => subscription.lost?.(info),
    (cause) => subscription.rejected?.(cause)
  )
  return () => {
    subscription.lost = undefined
    subscription.rejected = undefined
  }
}

export interface CanvasBridgeOptions {
  owner?: RendererOwner
  canvas?: HTMLCanvasElement
  settings: CanvasSettings
  active(): boolean
  rendererState?(): RendererState
  reducedMotion(): boolean
  reportError(error: GradientError): void
}

export interface CanvasBridge {
  readonly lifecycle: CanvasLifecycleContext
  readonly sceneContext: SceneContext
  invalidate(): void
  stop(): void
  dispose(): void
  retain(): Dispose
}

type RootRegistry = WeakMap<TresContext['scene']['value'], CanvasBridge>
type CanvasRoot = TresContext & {
  [rootKey]?: RootRegistry
}

function getRootRegistry(root: TresContext): RootRegistry {
  const carrier = root as CanvasRoot
  let registry = carrier[rootKey]
  if (!registry) {
    registry = new WeakMap()
    // Public Tres context is the stable carrier; a legal nonextensible Scene
    // must not need any SDK properties. Scene/value cycles remain weak entries.
    Object.defineProperty(carrier, rootKey, {
      configurable: true,
      value: registry,
    })
  }
  return registry
}

interface SelectedRenderLease {
  readonly owner: symbol
  readonly value: RenderReplacement
}

interface FrameSubscription {
  readonly sequence: number
  readonly listener: (frame: CompletedFrame<HTMLCanvasElement>) => void
}

interface PhysicalCompletionSignal {
  observe:
    | ((
        receiver: Object3D,
        renderer: unknown,
        scene: unknown,
        camera: unknown,
        isSceneCallback: boolean
      ) => void)
    | undefined
}

interface PhysicalCompletionHook {
  readonly previous: Object3D['onAfterRender']
  readonly callback: Object3D['onAfterRender']
  readonly installDescriptor: PropertyDescriptor
  readonly signal: PhysicalCompletionSignal
  active: boolean
  original: PropertyDescriptor | undefined
}

interface PhysicalCompletionObserver {
  readonly root: WeakRef<Object3D>
  readonly hooks: WeakMap<Object3D['onAfterRender'], PhysicalCompletionHook>
  currentHook: PhysicalCompletionHook | undefined
  attempted: boolean
}

interface PhysicalOutput {
  receipt: number
  generation: number
  lease: SelectedRenderLease | undefined
  observer: PhysicalCompletionObserver | undefined
  hook: PhysicalCompletionHook | undefined
  camera: Camera | undefined
  width: number
  height: number
}

interface PhysicalRecovery {
  readonly observer: PhysicalCompletionObserver
  readonly hook: PhysicalCompletionHook
  readonly lease: SelectedRenderLease | undefined
  readonly generation: number
  readonly camera: Camera | undefined
  readonly mode: TresContext['renderer']['mode']
  readonly receipt: number
  notified: boolean
}

interface NativeRenderSignal {
  invoke:
    | ((
        this: WebGPURenderer,
        scene: Object3D,
        camera: Camera,
        forwarded?: IArguments
      ) => void)
    | undefined
}

function createNativeRenderCallback(
  previous: WebGPURenderer['render'],
  signal: NativeRenderSignal
): WebGPURenderer['render'] {
  return function (this: WebGPURenderer, scene, camera) {
    const invoke = signal.invoke
    if (arguments.length !== 2)
      return invoke
        ? invoke.call(this, scene, camera, arguments)
        : Reflect.apply(previous, this, arguments)
    return Function.prototype.call.call(invoke ?? previous, this, scene, camera)
  }
}

// Saved host callbacks must not retain the bridge or a scene graph. Only this
// detachable signal and the original host callback survive callback retirement.
function createPhysicalAfterRenderCallback(
  previous: Object3D['onAfterRender'],
  signal: PhysicalCompletionSignal
): Object3D['onAfterRender'] {
  return function (
    this: Object3D,
    nativeRenderer: unknown,
    nativeScene: unknown,
    nativeCamera: unknown,
    geometryOrTarget: unknown,
    material?: unknown,
    group?: unknown
  ) {
    if (arguments.length === 4 || arguments.length === 6)
      signal.observe?.(
        this,
        nativeRenderer,
        nativeScene,
        nativeCamera,
        arguments.length === 4
      )
    if (arguments.length === 4)
      return Function.prototype.call.call(
        previous,
        this,
        nativeRenderer,
        nativeScene,
        nativeCamera,
        geometryOrTarget
      )
    if (arguments.length === 6)
      return Function.prototype.call.call(
        previous,
        this,
        nativeRenderer,
        nativeScene,
        nativeCamera,
        geometryOrTarget,
        material,
        group
      )
    return Reflect.apply(previous, this, arguments)
  }
}

/** One coordinator per actual Tres root, installed before native scene slots run. */
export function createCanvasBridge(
  root: TresContext,
  options: CanvasBridgeOptions
): CanvasBridge {
  const scene = root.scene.value
  const existing = (root as CanvasRoot)[rootKey]?.get(scene)
  if (existing) return existing
  const manager = root.renderer
  const loop = manager.loop
  const renderer = manager.instance
  const owned = options.owner
  let binding: RendererBinding
  if (renderer instanceof WebGPURenderer) {
    const backend = getRendererBackend(renderer)
    if (!backend)
      throw contextError(
        'unsupported-renderer',
        'The Tres host must initialize its common renderer before mounting ShaderGradient children.'
      )
    binding = { kind: 'common', renderer, backend }
  } else {
    throw contextError(
      'unsupported-renderer',
      'The modern ShaderGradient entry requires an initialized common renderer. Use the preserved root entry with a classic Tres host.'
    )
  }
  // The factory supplies the owned Tres canvas. For a stock borrowed root
  // the backend's construction element is stable even if CanvasTarget moved.
  const element = options.canvas ?? renderer.backend.getDomElement()
  const view =
    'ownerDocument' in element ? element.ownerDocument.defaultView : null
  const CanvasElement =
    view && 'HTMLCanvasElement' in view
      ? view.HTMLCanvasElement
      : globalThis.HTMLCanvasElement
  if (
    !('ownerDocument' in element) ||
    typeof CanvasElement !== 'function' ||
    !(element instanceof CanvasElement)
  )
    throw contextError(
      'unsupported-renderer',
      'ShaderGradient requires a Tres host with an HTML canvas.'
    )
  const canvas: HTMLCanvasElement = element
  const registry = getRootRegistry(root)

  const host = owned ? undefined : createLifecycle()
  if (host) {
    host.dispatch({ type: 'initialize' })
    host.dispatch({
      type: 'initialized',
      token: host.token,
      backend: binding.backend,
    })
  }
  const hostState = shallowRef(host?.state)
  const detachHostState = host?.subscribe((state) => {
    hostState.value = state
  })
  const controls = new Set<ScheduledWork>()
  const animations = new Set<ScheduledWork>()
  const frames = new Set<FrameSubscription>()
  let frameSubscriptionSequence = 0
  const environments = new Set<(state: EnvironmentState) => void>()
  const environment = shallowRef<EnvironmentState>(disabledEnvironment)
  const managedOwner = shallowRef<symbol>()
  let environmentOwner: symbol | undefined
  let replacement: SelectedRenderLease | undefined
  let selection: SelectedRenderLease | undefined
  let selecting = false
  let selected: RenderFunction | undefined
  let stopped = false
  let disposed = false
  let users = 0
  let dirty = true
  let drawing = false
  let deferredInvalidation = false
  let queued = false
  let frameWanted = false
  let wasTemporal = false
  let frameDelta = 0
  let sequence = 0
  let demandVersion = 0
  let frameDemandVersion = 0
  let borrowedInLoop = false
  let borrowedConsumed = false
  let nativeRender: WebGPURenderer['render'] | undefined
  let nativeDepth = 0
  let observing: PhysicalCompletionHook | undefined
  let observingCamera: Camera | undefined
  let callbackHit = false
  let recovery: PhysicalRecovery | undefined
  const output: PhysicalOutput = {
    receipt: 0,
    generation: 0,
    lease: undefined,
    observer: undefined,
    hook: undefined,
    camera: undefined,
    width: 0,
    height: 0,
  }
  let physicalObservers:
    | WeakMap<Object3D, PhysicalCompletionObserver>
    | undefined
  let physicalObserverRefs: Set<WeakRef<PhysicalCompletionObserver>> | undefined
  const size = shallowReactive({
    width: 0,
    height: 0,
    dpr: 1,
    bufferWidth: 0,
    bufferHeight: 0,
  })
  const frame = {
    canvas,
    width: 0,
    height: 0,
    sequence: 0,
  }
  const originalInvalidate = manager.invalidate
  const originalAdvance = manager.advance
  const originalReplace = manager.replaceRenderFunction
  const state = () =>
    owned ? (options.rendererState?.() ?? owned.state) : hostState.value!
  const ordinaryTargets = () =>
    renderer.getRenderTarget() === null &&
    renderer.getOutputRenderTarget() === null
  const ownsNativeRender = () =>
    nativeRender !== undefined &&
    ownsDataValue(renderer, 'render', nativeRender)
  const usable = () => {
    const status = state().status
    return (
      !stopped &&
      !disposed &&
      root.scene.value === scene &&
      root.renderer === manager &&
      manager.instance === renderer &&
      (!owned || owned.renderer === renderer) &&
      (status === 'initialized' || status === 'ready')
    )
  }
  const drawable = () => usable() && size.width > 0 && size.height > 0
  const temporal = () => {
    if (!drawable() || !options.active() || options.reducedMotion())
      return false
    for (const work of controls) if (work.active()) return true
    for (const work of animations) if (work.active()) return true
    return false
  }

  function reportError(error: GradientError): void {
    if (disposed || stopped) return
    if (owned) owned.reportError(error)
    else {
      if (host!.dispatch({ type: 'fail', token: host!.token, error }))
        options.reportError(error)
    }
    wasTemporal = false
  }

  function requestFrame(): void {
    if (!usable()) return
    if (manager.mode === 'manual') manager.advance()
    else originalInvalidate()
  }

  function currentRecovery(pending: PhysicalRecovery): boolean {
    const renderRoot = pending.observer.root.deref()
    return (
      drawable() &&
      manager.loop === loop &&
      loop.isActive.value &&
      manager.mode === pending.mode &&
      manager.advance === originalAdvance &&
      manager.invalidate === (owned ? trackInvalidation : originalInvalidate) &&
      manager.replaceRenderFunction ===
        (owned ? trackReplacement : originalReplace) &&
      replacement === pending.lease &&
      (!owned || selected === coordinatedRender) &&
      state().generation === pending.generation &&
      root.camera.activeCamera.value === pending.camera &&
      ownsNativeRender() &&
      !!renderRoot &&
      pending.observer.currentHook === pending.hook &&
      ownsDataValue(renderRoot, 'onAfterRender', pending.hook.callback) &&
      !!nativeObservation?.witness.isCurrent(pending.receipt) &&
      ordinaryTargets()
    )
  }

  function flushInvalidation(): void {
    queued = false
    const demand = deferredInvalidation
    deferredInvalidation = false
    const pending = recovery
    const retry = pending?.notified && currentRecovery(pending)
    if (pending?.notified && !retry) recovery = undefined
    if (!usable()) return
    if (demand) requestFrame()
    else if (pending && retry && pending.mode === 'on-demand') {
      // An intervening real demand already owns the next frame.
      if (manager.canBeInvalidated.value) originalInvalidate()
    } else if (pending && retry && pending.mode === 'manual') {
      // 5.10.1 snapshots manager.mode while advance checks the reactive prop.
      // A mode change in the host can thus cancel this optional retry.
      try {
        manager.advance()
      } catch {
        recovery = undefined
      }
    }
  }

  function queuePostRender(): void {
    if (queued) return
    queued = true
    queueMicrotask(flushInvalidation)
  }

  function invalidate(): void {
    if (disposed || stopped) return
    demandVersion++
    queueInvalidation()
  }

  function queueInvalidation(): void {
    dirty = true
    if (drawing) {
      deferredInvalidation = true
      queuePostRender()
    } else requestFrame()
  }

  function updateSize(): void {
    const width = root.sizes.width.value
    const height = root.sizes.height.value
    const dpr = renderer.getPixelRatio()
    size.width = Number.isFinite(width) ? Math.max(0, width) : 0
    size.height = Number.isFinite(height) ? Math.max(0, height) : 0
    size.dpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
    size.bufferWidth =
      owned && width > 0
        ? Math.max(1, Math.floor(width * size.dpr))
        : canvas.width
    size.bufferHeight =
      owned && height > 0
        ? Math.max(1, Math.floor(height * size.dpr))
        : canvas.height
    if (owned && usable()) owned.resize(size)
  }

  function resumeInterruptedLoop(): void {
    // A failed borrowed bridge no longer has publication authority, but its
    // active host still owns this driver and all unrelated scene siblings.
    if ((!owned || usable()) && manager.loop.isActive.value) {
      manager.loop.stop()
      manager.loop.start()
    }
  }

  function clearOutput(): void {
    output.receipt = 0
    output.lease = undefined
    output.observer = undefined
    output.hook = undefined
    output.camera = undefined
  }

  function currentOutput(receipt: number): boolean {
    const hook = output.hook
    const recipient = output.observer?.root.deref()
    return (
      receipt !== 0 &&
      output.receipt === receipt &&
      drawable() &&
      (!owned || (selected === coordinatedRender && drawing)) &&
      replacement === output.lease &&
      state().generation === output.generation &&
      root.camera.activeCamera.value === output.camera &&
      ownsNativeRender() &&
      !!hook &&
      output.observer?.currentHook === hook &&
      !!recipient &&
      ownsDataValue(recipient, 'onAfterRender', hook.callback) &&
      ordinaryTargets() &&
      canvas.width > 0 &&
      canvas.height > 0 &&
      canvas.width === output.width &&
      canvas.height === output.height &&
      !!nativeObservation?.witness.isCurrent(receipt)
    )
  }

  function publish(): void {
    const receipt = output.receipt
    if (!currentOutput(receipt)) return
    frame.width = output.width
    frame.height = output.height
    const listenerBoundary = frameSubscriptionSequence
    if (
      owned
        ? !owned.completeFrame()
        : !host!.dispatch({ type: 'frame', token: host!.token })
    )
      return
    if (!currentOutput(receipt)) return
    frame.sequence = ++sequence
    for (const subscription of frames) {
      if (subscription.sequence > listenerBoundary) break
      if (!currentOutput(receipt)) break
      try {
        subscription.listener(frame)
      } catch (cause) {
        // VueUse schedules the next native RAF only after this cycle returns.
        // Re-arm that same public Tres driver before the original exception
        // escapes; otherwise its active flag survives with no scheduled cycle.
        // An intentional host pause during dispatch remains authoritative.
        try {
          resumeInterruptedLoop()
        } catch {
          // The subscriber's original failure takes precedence.
        }
        throw cause
      }
    }
  }

  const defaultRender: RenderFunction = (notify) => {
    const camera = root.camera.activeCamera.value
    if (!camera) return
    renderer.render(root.scene.value, camera)
    notify()
  }
  const coordinatedRender: typeof defaultRender = (notify) => {
    if (!frameWanted || !drawable()) return
    drawing = true
    const generation = state().generation
    const lease = replacement
    const hostCamera = root.camera.activeCamera.value
    clearOutput()
    dirty = false
    try {
      try {
        // Only native sizing/drawing belongs to the renderer failure boundary.
        // Public completion listeners run after successful physical output and
        // must propagate their original exceptions without failing this root.
        updateSize()
        if (!drawable() || state().generation !== generation) return
        selecting = true
        selection = lease
        try {
          if (lease) lease.value.render(frameDelta)
          else if (hostCamera) renderer.render(scene, hostCamera)
          else return
        } finally {
          selecting = false
          selection = undefined
        }
      } catch (cause) {
        recovery = undefined
        reportError(gradientError('Selected Tres final render failed.', cause))
        return
      }
      if (
        usable() &&
        state().generation === generation &&
        replacement === lease &&
        selected === coordinatedRender &&
        root.camera.activeCamera.value === hostCamera
      )
        notify()
    } finally {
      drawing = false
      clearOutput()
      frameWanted = false
    }
  }
  const trackReplacement: typeof manager.replaceRenderFunction = (next) => {
    if (selected !== next) {
      clearOutput()
      recovery = undefined
    }
    selected = next
    originalReplace(next)
  }
  const trackInvalidation: typeof manager.invalidate = () => invalidate()
  if (owned) {
    // Only owned roots have a known default to restore. A borrowed Tres root
    // has no public render-function getter and is never overwritten.
    manager.replaceRenderFunction = trackReplacement
    manager.invalidate = trackInvalidation
    trackReplacement(coordinatedRender)
  }

  function acquirePhysicalHook(
    observer: PhysicalCompletionObserver,
    renderRoot: Object3D
  ): PhysicalCompletionHook | undefined {
    // Inspect data descriptors before obtaining a callback value. Reading the
    // property itself would execute an own or inherited host accessor twice.
    const ownDescriptor = Object.getOwnPropertyDescriptor(
      renderRoot,
      'onAfterRender'
    )
    const descriptor = dataDescriptor(
      renderRoot,
      'onAfterRender',
      ownDescriptor
    )
    const current = observer.currentHook
    if (current && ownDescriptor?.value === current.callback && current.active)
      return current
    if (current) {
      current.active = false
      current.signal.observe = undefined
    }
    observer.currentHook = undefined
    observer.attempted = true
    if (
      !descriptor ||
      typeof descriptor.value !== 'function' ||
      (!ownDescriptor && !Object.isExtensible(renderRoot)) ||
      (ownDescriptor && !ownDescriptor.configurable && !ownDescriptor.writable)
    )
      return undefined
    const previous: Object3D['onAfterRender'] = descriptor.value
    let hook = observer.hooks.get(previous)
    if (!hook) {
      const signal: PhysicalCompletionSignal = { observe: undefined }
      hook = {
        previous,
        signal,
        active: false,
        original: undefined,
        callback: createPhysicalAfterRenderCallback(previous, signal),
        installDescriptor: {
          configurable: true,
          enumerable: false,
          writable: true,
        },
      }
      hook.installDescriptor.value = hook.callback
      observer.hooks.set(previous, hook)
    }
    hook.original = ownDescriptor
    hook.installDescriptor.configurable = ownDescriptor?.configurable ?? true
    hook.installDescriptor.enumerable = ownDescriptor?.enumerable ?? false
    hook.installDescriptor.writable = ownDescriptor?.writable ?? true
    try {
      Object.defineProperty(renderRoot, 'onAfterRender', hook.installDescriptor)
    } catch {
      // The original native call still runs, unchanged and unpublished.
      return undefined
    }
    if (owned) trackOwnedCanvasCompletion(hook.callback, previous)
    const installed = hook
    installed.signal.observe = (
      receiver,
      nativeRenderer,
      nativeScene,
      nativeCamera,
      isSceneCallback
    ) => {
      const renderRoot = observer.root.deref()
      if (!renderRoot || receiver !== renderRoot) return
      const isScene = 'isScene' in renderRoot && renderRoot.isScene === true
      if (
        nativeDepth !== 1 ||
        observing !== installed ||
        !installed.active ||
        observer.currentHook !== installed ||
        isSceneCallback !== isScene ||
        (isScene && nativeScene !== renderRoot) ||
        nativeRenderer !== renderer ||
        nativeCamera !== observingCamera ||
        !ownsDataValue(renderRoot, 'onAfterRender', installed.callback)
      )
        return
      callbackHit = true
    }
    installed.active = true
    observer.currentHook = installed
    return installed
  }

  function observePhysicalCompletion(
    renderRoot: Object3D
  ): PhysicalCompletionObserver {
    physicalObservers ??= new WeakMap()
    physicalObserverRefs ??= new Set()
    let observer = physicalObservers.get(renderRoot)
    if (!observer) {
      observer = {
        root: new WeakRef(renderRoot),
        hooks: new WeakMap(),
        currentHook: undefined,
        attempted: false,
      }
      physicalObservers.set(renderRoot, observer)
      for (const reference of physicalObserverRefs)
        if (!reference.deref()) physicalObserverRefs.delete(reference)
      physicalObserverRefs.add(new WeakRef(observer))
    }
    if (!observer.attempted) acquirePhysicalHook(observer, renderRoot)
    return observer
  }

  function completePhysicalInvocation(
    renderRoot: Object3D,
    observer: PhysicalCompletionObserver,
    hook: PhysicalCompletionHook | undefined,
    hit: boolean,
    receipt: number,
    generation: number,
    hostCamera: Camera | undefined,
    lease: SelectedRenderLease | undefined,
    allowRecovery: boolean,
    mode: TresContext['renderer']['mode']
  ): boolean {
    if (
      !drawable() ||
      replacement !== lease ||
      (owned && selected !== coordinatedRender) ||
      state().generation !== generation ||
      root.camera.activeCamera.value !== hostCamera ||
      !ownsNativeRender() ||
      !ordinaryTargets() ||
      !nativeObservation?.witness.isCurrent(receipt)
    )
      return false
    if (
      hit &&
      hook?.active &&
      observer.currentHook === hook &&
      ownsDataValue(renderRoot, 'onAfterRender', hook.callback)
    )
      return true
    const next = acquirePhysicalHook(observer, renderRoot)
    if (
      next &&
      next !== hook &&
      next.installDescriptor.writable &&
      allowRecovery &&
      loop.isActive.value
    ) {
      // Wait for the host's onRender confirmation before asking for another
      // frame; stock Tres decrements its pending count after render returns.
      recovery = {
        observer,
        hook: next,
        lease,
        generation,
        camera: hostCamera,
        mode,
        receipt,
        notified: false,
      }
    }
    return false
  }

  function retirePhysicalCompletions(): void {
    clearOutput()
    recovery = undefined
    if (!physicalObserverRefs) return
    for (const reference of physicalObserverRefs) {
      const observer = reference.deref()
      if (!observer) {
        physicalObserverRefs.delete(reference)
        continue
      }
      const hook = observer.currentHook
      observer.currentHook = undefined
      observer.attempted = false
      if (!hook) continue
      hook.active = false
      hook.signal.observe = undefined
      const renderRoot = observer.root.deref()
      if (!renderRoot) continue
      try {
        restoreDataLease(
          renderRoot,
          'onAfterRender',
          hook.original,
          hook.installDescriptor,
          hook.previous
        )
      } catch (cause) {
        // Retirement must never turn host callback constraints into a throw.
        try {
          options.reportError(
            gradientError(
              'Physical-completion callback retirement failed.',
              cause
            )
          )
        } catch (callbackCause) {
          console.error(
            'ShaderGradient physical-completion error callback failed:',
            callbackCause
          )
        }
      }
    }
  }

  function observeNativeRender() {
    if (
      binding.kind !== 'common' ||
      !lookupGetter ||
      typeof WeakRef !== 'function'
    )
      return undefined
    const own = Object.getOwnPropertyDescriptor(renderer, 'render')
    const previous: WebGPURenderer['render'] | undefined = dataDescriptor(
      renderer,
      'render',
      own
    )?.value
    const prototype = WebGPURenderer.prototype
    const stock = dataDescriptor(
      prototype,
      'render',
      Object.getOwnPropertyDescriptor(prototype, 'render')
    )?.value
    // Never inspect a host getter or take over an opaque render method.
    if (
      typeof previous !== 'function' ||
      previous !== stock ||
      (own && !own.configurable && !own.writable) ||
      (!own && !Object.isExtensible(renderer))
    )
      return undefined
    const nativeWitness = createCanvasOutputWitness(binding.renderer, canvas)
    if (!nativeWitness) return undefined
    const signal: NativeRenderSignal = { invoke: undefined }
    const interposed = createNativeRenderCallback(previous, signal)
    signal.invoke = function (
      this: WebGPURenderer,
      renderScene,
      renderCamera,
      forwarded
    ) {
      if (this !== renderer)
        return forwarded
          ? Reflect.apply(previous, this, forwarded)
          : previous.call(this, renderScene, renderCamera)
      const topLevel = nativeDepth === 0
      if (topLevel) clearOutput()
      const lease = topLevel ? replacement : undefined
      const hostCamera = topLevel ? root.camera.activeCamera.value : undefined
      const authorized =
        topLevel && !forwarded && drawable() && ownsNativeRender()
      const hostDraw = renderScene === scene && renderCamera === hostCamera
      if (
        !owned &&
        authorized &&
        !drawing &&
        borrowedInLoop &&
        !borrowedConsumed &&
        lease &&
        hostDraw &&
        ordinaryTargets()
      ) {
        // Select exactly once at the host's real default-render invocation,
        // never by replacing Tres's opaque render function or adding a draw.
        borrowedConsumed = true
        dirty = false
        drawing = true
        const generation = state().generation
        selecting = true
        selection = lease
        try {
          lease.value.render(frameDelta)
          if (
            !usable() ||
            replacement !== lease ||
            !ownsNativeRender() ||
            state().generation !== generation ||
            root.camera.activeCamera.value !== hostCamera
          ) {
            clearOutput()
            recovery = undefined
          }
        } catch (cause) {
          clearOutput()
          recovery = undefined
          try {
            try {
              reportError(
                gradientError(
                  'Selected borrowed Tres final render failed.',
                  cause
                )
              )
            } finally {
              resumeInterruptedLoop()
            }
          } catch {
            // Neither reporting nor loop recovery may mask the original throw.
          }
          throw cause
        } finally {
          drawing = false
          selecting = false
          selection = undefined
        }
        return
      }

      const defaultOutput =
        authorized &&
        ordinaryTargets() &&
        (selecting
          ? selection === lease && (!!lease || hostDraw)
          : !owned && !drawing && borrowedInLoop && !lease && hostDraw)
      const observer = defaultOutput
        ? observePhysicalCompletion(renderScene)
        : undefined
      const generation = observer ? state().generation : 0
      const mode = observer ? manager.mode : undefined
      const width = observer ? canvas.width : 0
      const height = observer ? canvas.height : 0
      const pauseVersion = loopPauseVersion
      const hook = observer?.currentHook
      const retrying = !!observer && recovery?.observer === observer
      if (topLevel) {
        if (observer || !recovery?.notified) recovery = undefined
        observing = hook
        observingCamera = renderCamera
        callbackHit = false
      }
      nativeDepth++
      let returned = false
      try {
        let receipt = 0
        let result: void
        const invocation = nativeWitness.begin()
        try {
          result = forwarded
            ? Reflect.apply(previous, this, forwarded)
            : previous.call(this, renderScene, renderCamera)
          returned = true
        } finally {
          receipt = nativeWitness.end(invocation, returned)
        }
        if (
          observer &&
          width > 0 &&
          height > 0 &&
          canvas.width === width &&
          canvas.height === height &&
          completePhysicalInvocation(
            renderScene,
            observer,
            hook,
            callbackHit,
            receipt,
            generation,
            hostCamera,
            lease,
            !retrying && loopPauseVersion === pauseVersion,
            mode
          )
        ) {
          output.receipt = receipt
          output.generation = generation
          output.lease = lease
          output.observer = observer
          output.hook = hook
          output.camera = hostCamera
          output.width = width
          output.height = height
        }
        return result
      } finally {
        nativeDepth--
        if (topLevel) {
          observing = undefined
          observingCamera = undefined
        }
      }
    }
    const installed = {
      configurable: own?.configurable ?? true,
      enumerable: own?.enumerable ?? false,
      writable: own?.writable ?? true,
      value: interposed,
    }
    try {
      Object.defineProperty(renderer, 'render', installed)
    } catch {
      nativeWitness.dispose()
      return undefined
    }
    nativeRender = interposed
    return {
      witness: nativeWitness,
      dispose() {
        signal.invoke = undefined
        nativeRender = undefined
        retirePhysicalCompletions()
        nativeWitness.dispose()
        restoreDataLease(renderer, 'render', own, installed, previous)
      },
    }
  }
  const nativeObservation = observeNativeRender()

  // A borrowed bridge belongs to its retained root, not the component which
  // happened to create it. Vue/Tres subscriptions must share that lifetime.
  const bridgeScope = effectScope(true)
  let loopPauseVersion = 0
  const { before, after, rendered, sizeWatch, inputsWatch, pauseWatch } =
    bridgeScope.run(() => {
      const before = loop.onBeforeLoop(({ delta }) => {
        if (!owned) {
          borrowedInLoop = true
          borrowedConsumed = false
          clearOutput()
        }
        if (!usable()) return
        try {
          updateSize()
          const advancing = temporal()
          const pending = recovery
          const retry = !!pending?.notified && currentRecovery(pending)
          if (pending && !retry) recovery = undefined
          const wanted = dirty || advancing
          frameWanted = drawable() && (wanted || retry)
          frameDelta =
            advancing && wasTemporal && Number.isFinite(delta)
              ? Math.max(0, delta)
              : 0
          wasTemporal = advancing
          frameDemandVersion = demandVersion
          if (!frameWanted) return
          if (wanted) requestFrame()
          if (!advancing) return
          for (const work of controls) {
            if (!usable()) return
            if (work.active()) work.tick(frameDelta)
          }
          for (const work of animations) {
            if (!usable()) return
            if (work.active()) work.tick(frameDelta)
          }
        } catch (cause) {
          reportError(gradientError('Tres scheduled work failed.', cause))
        }
      })
      const after = owned
        ? undefined
        : loop.onLoop(() => {
            borrowedInLoop = false
            clearOutput()
            if (!recovery?.notified) recovery = undefined
            frameWanted = false
          })
      const rendered = manager.onRender(() => {
        if (recovery && currentRecovery(recovery)) {
          recovery.notified = true
          queuePostRender()
        } else recovery = undefined
        if (!owned) {
          if (demandVersion === frameDemandVersion) dirty = false
          drawing = true
          try {
            publish()
          } finally {
            drawing = false
            clearOutput()
          }
          return
        }
        publish()
      })
      const sizeWatch = watch(
        [root.sizes.width, root.sizes.height, () => renderer.getPixelRatio()],
        () => {
          updateSize()
          invalidate()
        },
        { immediate: true, flush: 'post' }
      )
      const inputsWatch = watch(
        [
          () => options.settings.pixelDensity,
          () => options.settings.fov,
          () => options.settings.envBasePath,
          () => options.settings.respectReducedMotion,
          options.active,
          options.reducedMotion,
        ],
        invalidate,
        { immediate: true }
      )
      const pauseWatch = watch(
        loop.isActive,
        (active) => {
          if (!active) {
            loopPauseVersion++
            recovery = undefined
          }
        },
        { flush: 'sync' }
      )
      return { before, after, rendered, sizeWatch, inputsWatch, pauseWatch }
    })!

  // Hosts retain their callbacks, device, context and disposal authority. These
  // observation leases restore only callbacks which are still ours.
  const releases: Dispose[] = []
  if (!owned) {
    const lost = (cause: Event) => {
      if (binding.backend === 'webgl2') lose(cause)
    }
    canvas.addEventListener('webglcontextlost', lost)
    releases.push(() => canvas.removeEventListener('webglcontextlost', lost))
    if (binding.kind === 'common') {
      const common = binding.renderer
      const previousError = common.onError
      const previousLost = common.onDeviceLost
      const errorHook: typeof common.onError = (info) => {
        try {
          previousError.call(common, info)
        } finally {
          reportError(gradientError('Borrowed renderer backend error.', info))
        }
      }
      const lossHook: typeof common.onDeviceLost = (info) => {
        try {
          previousLost.call(common, info)
        } finally {
          lose(info)
        }
      }
      common.onError = errorHook
      common.onDeviceLost = lossHook
      releases.push(() => {
        if (common.onError === errorHook) common.onError = previousError
        if (common.onDeviceLost === lossHook) common.onDeviceLost = previousLost
      })
      const backend = common.backend
      if (
        'device' in backend &&
        backend.device &&
        typeof backend.device === 'object' &&
        'lost' in backend.device
      ) {
        const device = backend.device
        releases.push(
          observeBorrowedLoss(device.lost, {
            lost: (info) => {
              if (
                !disposed &&
                common.backend === backend &&
                backend.device === device
              )
                lose(info)
            },
            rejected: (cause) => {
              if (!disposed)
                reportError(
                  gradientError('Borrowed GPUDevice.lost rejected.', cause)
                )
            },
          })
        )
      }
    }
  }

  function lose(cause: unknown): void {
    if (!usable() || !host) return
    const error: GradientError = {
      code: 'context-lost',
      message: 'The borrowed Tres renderer lost its device or context.',
      cause,
    }
    if (host.dispatch({ type: 'lose', token: host.token, error }))
      options.reportError(error)
  }

  function setEnvironment(
    owner: symbol,
    next: EnvironmentState | undefined
  ): void {
    if (next) {
      if (managedOwner.value !== owner) return
      environmentOwner = owner
    } else if (environmentOwner !== owner) return
    const value = next ?? disabledEnvironment
    if (!next) environmentOwner = undefined
    const previous = environment.value
    if (previous.status === value.status && previous.error === value.error)
      return
    environment.value = value
    for (const listener of environments) {
      if (environment.value !== value) break
      try {
        listener(value)
      } catch (cause) {
        reportError(gradientError('Environment subscriber failed.', cause))
      }
    }
  }

  const sceneContext: SceneContext = {
    acquireManaged(owner): ManagedSceneLease {
      if (disposed || stopped)
        throw contextError('missing-context', 'The Tres Canvas is retiring.')
      if (managedOwner.value)
        throw contextError(
          'duplicate-managed',
          'Only one managed ShaderGradient may own a Tres scene.'
        )
      managedOwner.value = owner
      let released = false
      return {
        scene,
        owner,
        get active() {
          return (
            !released && !disposed && !stopped && managedOwner.value === owner
          )
        },
        release() {
          if (released) return
          released = true
          if (managedOwner.value !== owner) return
          setEnvironment(owner, undefined)
          managedOwner.value = undefined
        },
      }
    },
  }
  const lifecycle: CanvasLifecycleContext = {
    settings: options.settings,
    get reducedMotion() {
      return options.reducedMotion()
    },
    get active() {
      return !stopped && !disposed && options.active()
    },
    get canvas() {
      return usable() ? canvas : undefined
    },
    get renderer() {
      return usable() ? renderer : undefined
    },
    get binding() {
      return usable() ? binding : undefined
    },
    get rendererState() {
      return state()
    },
    rendererOwnership: owned ? 'canvas' : 'host',
    get size(): FrameSize {
      return size
    },
    invalidate,
    registerWork(phase, work) {
      const set = phase === 'controls' ? controls : animations
      if (disposed || stopped) return () => {}
      set.add(work)
      invalidate()
      let released = false
      return () => {
        if (released) return
        released = true
        set.delete(work)
      }
    },
    replaceRender(owner, value) {
      if (disposed || stopped)
        throw contextError('missing-context', 'The Tres Canvas is retiring.')
      if (!usable())
        throw contextError(
          'renderer',
          'A final render lease requires a healthy initialized Canvas lifecycle.'
        )
      if (owned && selected !== coordinatedRender)
        throw contextError(
          'unsupported-renderer',
          'Tres cannot safely lease an unknown host render function. Preserve the host render path or use ShaderGradientCanvas.'
        )
      if (replacement)
        throw contextError(
          'duplicate-managed',
          'The Tres Canvas already has a selected final render replacement.'
        )
      if (!ownsNativeRender())
        throw contextError(
          'unsupported-renderer',
          'A final render lease requires the observed public native renderer.render method, not an opaque host wrapper.'
        )
      const lease: SelectedRenderLease = {
        owner,
        value,
      }
      retirePhysicalCompletions()
      replacement = lease
      invalidate()
      let released = false
      return () => {
        if (released) return
        released = true
        if (replacement !== lease) return
        replacement = undefined
        retirePhysicalCompletions()
        invalidate()
      }
    },
    subscribeAfterRender(listener) {
      if (disposed) return () => {}
      const subscription: FrameSubscription = {
        sequence: ++frameSubscriptionSequence,
        listener,
      }
      frames.add(subscription)
      return () => {
        frames.delete(subscription)
      }
    },
    get environmentState() {
      return environment.value
    },
    setEnvironmentState: setEnvironment,
    subscribeEnvironment(listener) {
      if (disposed) return () => {}
      environments.add(listener)
      listener(environment.value)
      return () => {
        environments.delete(listener)
      }
    },
    reportError,
  }

  function stop(): void {
    if (stopped) return
    stopped = true
    frameWanted = false
    clearOutput()
    recovery = undefined
    wasTemporal = false
    if (owned && manager.loop === loop) loop.stop()
  }
  function dispose(): void {
    if (disposed) return
    stop()
    disposed = true
    before.off()
    rendered.off()
    after?.off()
    sizeWatch()
    inputsWatch()
    pauseWatch()
    bridgeScope.stop()
    detachHostState?.()
    for (const release of releases) release()
    controls.clear()
    animations.clear()
    frames.clear()
    environments.clear()
    nativeObservation?.dispose()
    replacement = undefined
    if (owned) {
      if (manager.invalidate === trackInvalidation)
        manager.invalidate = originalInvalidate
      if (manager.replaceRenderFunction === trackReplacement) {
        manager.replaceRenderFunction = originalReplace
        if (selected === coordinatedRender) originalReplace(defaultRender)
      }
    }
    if (registry.get(scene) === bridge) registry.delete(scene)
  }
  const bridge: CanvasBridge = {
    lifecycle,
    sceneContext,
    invalidate,
    stop,
    dispose,
    retain() {
      users++
      let released = false
      return () => {
        if (released) return
        released = true
        if (--users === 0 && !owned) dispose()
      }
    },
  }
  registry.set(scene, bridge)
  return bridge
}

export function provideGradientCanvas(
  lifecycle: CanvasLifecycleContext,
  sceneContext: SceneContext
): void {
  provide(canvasKey, lifecycle)
  provide(sceneKey, sceneContext)
}

function nativeContext(): TresContext {
  try {
    return useTresContext()
  } catch (cause) {
    throw Object.assign(
      new Error('useGradientCanvas requires a native TresCanvas ancestor.', {
        cause,
      }),
      { code: 'missing-context' }
    )
  }
}

function borrowedBridge(root: TresContext): CanvasBridge {
  let bridge = (root as CanvasRoot)[rootKey]?.get(root.scene.value)
  if (!bridge) {
    const settings: CanvasSettings = {
      get pixelDensity() {
        return root.renderer.instance.getPixelRatio()
      },
      get fov() {
        const camera = root.camera.activeCamera.value
        return camera && 'fov' in camera ? camera.fov : 45
      },
      envBasePath: defaultEnvBasePath,
      respectReducedMotion: false,
    }
    bridge = createCanvasBridge(root, {
      settings,
      active: () => true,
      reducedMotion: () => false,
      reportError: (error) => {
        console.error('ShaderGradient borrowed Tres renderer:', error)
      },
    })
  }
  onScopeDispose(bridge.retain())
  return bridge
}

export function useGradientCanvas(): CanvasLifecycleContext {
  const root = nativeContext()
  const lifecycle = inject(canvasKey, undefined)
  if (lifecycle && lifecycle.renderer === root.renderer.instance)
    return lifecycle
  return borrowedBridge(root).lifecycle
}

export function useGradientScene(): SceneContext {
  const root = nativeContext()
  const lifecycle = inject(canvasKey, undefined)
  const scene = inject(sceneKey, undefined)
  if (scene && lifecycle && lifecycle.renderer === root.renderer.instance)
    return scene
  return borrowedBridge(root).sceneContext
}

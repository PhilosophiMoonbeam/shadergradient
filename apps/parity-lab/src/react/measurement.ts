import { flushSync as flushFiberSync } from '@react-three/fiber'
import type { RootState } from '@react-three/fiber'
import { getRendererBackend } from '@shadergradient/three'
import type {
  CanvasLifecycleContext,
  EnvironmentState,
  GradientError,
  RendererState,
} from '@shadergradient/three'
import type { CompletedFrame, GradientSourceHandle } from '@shadergradient/core'
import { Color, Fog, FogExp2, Mesh, Vector3 } from 'three/webgpu'
import type {
  BufferGeometry,
  EventDispatcher,
  Material,
  MeshPhysicalMaterial,
  PerspectiveCamera,
} from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import type {
  LabAdapterProps,
  LabCameraObservation,
  LabCameraUpdate,
  LabCounters,
  LabFinalFrameObservation,
  LabHostObservation,
  LabIdentityObservation,
  LabObservation,
  LabRequest,
  LabViewObservation,
} from '../contract'

type Mutable<T> = { -readonly [K in keyof T]: T[K] }
type Source = GradientSourceHandle<HTMLCanvasElement>
interface SourceBinding {
  source: Source
  release: (() => void)[]
}
interface Receipt {
  sourceGeneration: number
  sourceSequence: number
  rendererGeneration: number
  rendererSequence: number
}
interface ExpectedLayout {
  width: number
  height: number
  dpr: number
  fov: number
  bufferWidth: number
  bufferHeight: number
}
interface RetirementAcknowledgement {
  promise: Promise<void>
  resolve(): void
  reject(reason: unknown): void
  failed: boolean
}
interface NativeMeasurement {
  uniforms: Record<string, number | number[]>
  uniformSlots: Record<string, string>
  geometry: {
    type: string
    parameters: unknown
    positionCount: number | null
    indexCount: number | null
  }
  material: Record<string, string | number | boolean | null>
  mesh: { position: number[]; rotation: number[]; scale: number[] }
}
type NativeRootSnapshot = Pick<
  RootState,
  'scene' | 'camera' | 'controls' | 'size'
>
interface Binding {
  read: RootState['get']
  snapshot: NativeRootSnapshot
  renderer: WebGPURenderer
  ownerToken: object
  lifecycle: CanvasLifecycleContext | null
  environment: EnvironmentState
  generation: number
  attached: boolean
  retired: boolean
  pending: 'direct' | 'grain' | null
  revision: number
  layoutAtEntry: boolean
  sourceGeneration: number | null
  sourceSequence: number | null
  sourceRevision: number
  completedRevision: number
  committedRevision: number
  receipt: Receipt
  sequence: number
  frame: Mutable<LabFinalFrameObservation>
  hostFrame: LabFinalFrameObservation | null
  hostRevision: number
  token: object
  listeners: Set<(frame: LabFinalFrameObservation) => void>
  restore: (() => void)[]
  release: (() => void)[]
  disposal: Promise<void> | null
}
interface ViewBinding {
  element: HTMLElement
  canvas: HTMLCanvasElement
  source: Source
  observation: Mutable<LabViewObservation>
  copiedWidth: number
  copiedHeight: number
  copiedCSSWidth: number
  copiedCSSHeight: number
  revision: number
  restore(): void
}
export interface ReactLifecycleObserver {
  readonly token: object
  state(state: RendererState): void
  error(error: GradientError): void
  retire(): void
  retirement(): Promise<void> | null
}
export type ReactObservation = LabObservation & {
  native: NativeMeasurement | null
  source:
    | (NonNullable<LabObservation['source']> & {
        completedFrame: Receipt | null
      })
    | null
  host:
    | (NonNullable<LabObservation['host']> & {
        completedFrame: LabFinalFrameObservation | null
        frameRevision: number | null
      })
    | null
  hostEnvironment: EnvironmentState | null
  rendererStateScope:
    | 'surface-lifecycle'
    | 'source-current-owner-with-aggregate-retirement'
}
const emptyIdentities = (): LabIdentityObservation => ({
  renderer: null,
  scene: null,
  camera: null,
  environment: null,
  controls: null,
  mesh: null,
  geometry: null,
  material: null,
  uniforms: null,
})
const emptyCounters = (): Mutable<LabCounters> => ({
  sdkTicks: null,
  selectedDirect: 0,
  selectedGrain: 0,
  actualRendererCalls: 0,
  actualPipelineCalls: null,
  actualBackendDrawCalls: null,
  completedFinalFrames: 0,
  sourcePublications: 0,
  viewCopies: 0,
  rendererDisposeCalls: null,
  geometryDisposeCalls: 0,
  materialDisposeCalls: 0,
  ownedSDKRafs: null,
  ownedMirrorRafs: null,
  dependencyHousekeepingRafs: null,
})
const disabled: EnvironmentState = Object.freeze({ status: 'disabled' })
const loading: EnvironmentState = Object.freeze({ status: 'loading' })
const edge = (value: number) =>
  Number.isFinite(value) && value > 0 ? Math.max(1, Math.round(value)) : 1024
const density = (value: number) =>
  Number.isFinite(value) && value > 0 ? Math.min(2, Math.max(0.25, value)) : 1
const cap = (value: number) =>
  Number.isFinite(value) && value > 0
    ? Math.min(4096, Math.max(1, Math.round(value)))
    : 2048

/** Instance-only instrumentation; inherited methods regain their exact original
 * own-property absence. Never restore over a newer owner's method assignment. */
function instrument<T extends object, K extends keyof T>(
  object: T,
  key: K,
  value: T[K]
) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key)
  Object.defineProperty(object, key, {
    configurable: descriptor?.configurable ?? true,
    enumerable: descriptor?.enumerable ?? false,
    writable: true,
    value,
  })
  return () => {
    const current = Object.getOwnPropertyDescriptor(object, key)
    if (!current || !('value' in current) || current.value !== value) return
    if (descriptor) Object.defineProperty(object, key, descriptor)
    else Reflect.deleteProperty(object, key)
  }
}

/** Native-object observations. A renderer loan never escapes its callback;
 * only primitive final-output/publication/copy receipts survive that stack. */
export class ReactLabMeasurement {
  request: LabRequest
  private elapsedTimeHandler: LabRequest['gradient']['onElapsedTimeUpdate']
  private elapsedTimeHandlerListeners = new Set<() => void>()
  readElapsedTimeHandler = () => this.elapsedTimeHandler
  subscribeElapsedTimeHandler = (listener: () => void) => {
    this.elapsedTimeHandlerListeners.add(listener)
    return () => {
      this.elapsedTimeHandlerListeners.delete(listener)
    }
  }
  setElapsedTimeHandler = (
    handler: LabRequest['gradient']['onElapsedTimeUpdate']
  ) => {
    if (this.destroyed || this.gradientRemoved)
      throw new Error(
        'Elapsed callback binding requires a live native Gradient.'
      )
    this.elapsedTimeHandler = handler
    for (const listener of this.elapsedTimeHandlerListeners) listener()
  }
  private requestToken: object = {}
  gradientRemoved: boolean
  epoch = 0
  destroyed = false
  render: () => void = () => {}
  private requestedDisposal = false
  private settled = false
  private labels = new WeakMap<object, string>()
  private nextLabel = 0
  private records = new Set<Binding>()
  private current: Binding | null = null
  private counts = emptyCounters()
  private state: RendererState = { status: 'deferred', generation: 0 }
  private errors: GradientError[] = []
  private localFailure: GradientError | null = null
  private final: LabFinalFrameObservation | null = null
  private finalRevision = -1
  private cameraUpdateValue: LabCameraUpdate | null = null
  private source: Source | null = null
  private sourceBinding: SourceBinding | null = null
  private sourceGeneration: number | null = null
  private sourceSequence: number | null = null
  private receipt: Receipt | null = null
  private views = new Map<string, ViewBinding>()
  private viewErrors = new Map<string, GradientError>()
  private hostBefore: LabIdentityObservation | null = null
  private hostAfter: LabIdentityObservation | null = null
  private hostRenders = 0
  private hostDispatch: Mutable<
    NonNullable<LabHostObservation['dispatch']>
  > | null = null
  private callerRenderFunction: string | null = null
  private successfulHostSceneDraws = 0
  private successfulHostOutputDraws = 0
  private hostSceneDrawsBefore = 0
  private hostOutputDrawsBefore = 0
  captureCallerRenderFunction(renderer: WebGPURenderer) {
    this.callerRenderFunction = this.identity(renderer.render)
  }
  prepareHostDraw(ownerToken: object) {
    if (this.current?.ownerToken === ownerToken) this.current.pending = null
    this.hostSceneDrawsBefore = this.successfulHostSceneDraws
    this.hostOutputDrawsBefore = this.successfulHostOutputDraws
  }
  beginHostDispatch(ownerToken: object) {
    if (this.current?.ownerToken !== ownerToken || !this.hostDispatch) return
    this.hostDispatch.activeDispatch = ++this.hostDispatch.issued
    return this.hostDispatch
  }
  endHostDispatch(
    dispatch: Mutable<NonNullable<LabHostObservation['dispatch']>> | undefined
  ) {
    if (dispatch) dispatch.activeDispatch = null
  }
  completeHostDispatch(ownerToken: object) {
    const record = this.current
    const dispatch = this.hostDispatch
    if (
      record?.ownerToken !== ownerToken ||
      !record.attached ||
      record.retired ||
      !dispatch ||
      dispatch.activeDispatch === null ||
      this.successfulHostSceneDraws <= this.hostSceneDrawsBefore ||
      this.successfulHostOutputDraws <= this.hostOutputDrawsBefore ||
      record.pending !== 'direct'
    )
      return false
    dispatch.completedFrames++
    dispatch.lastCompletedDispatch = dispatch.activeDispatch
    return true
  }
  private hostAtRemoval = 0
  private fog(): LabHostObservation['fog'] {
    const fog = this.current ? this.rootSnapshot(this.current).scene.fog : null
    if (!fog) return null
    return {
      identity: this.identity(fog)!,
      type:
        fog instanceof FogExp2
          ? 'exp2'
          : fog instanceof Fog
            ? 'linear'
            : 'other',
      color:
        fog.color instanceof Color
          ? [fog.color.r, fog.color.g, fog.color.b]
          : null,
      density: fog instanceof FogExp2 ? fog.density : null,
      near: fog instanceof Fog ? fog.near : null,
      far: fog instanceof Fog ? fog.far : null,
    }
  }
  private hostEnvironment: EnvironmentState = disabled
  private lateFrames = 0
  private lateReady = 0
  private resources = new Set<Promise<void>>()
  private resourceCleanup = new Set<() => void>()
  private seenResources = new WeakSet<object>()
  private seenMeshes = new WeakSet<Mesh>()
  private seenContainers = new WeakSet<object>()
  private lifetimes = new Set<Promise<void>>()
  private observers = new Set<ReactLifecycleObserver>()
  private activeObserver: object | null = null
  private explicitRetirements = new Set<Promise<void>>()
  private terminal: ReactObservation | null = null
  private lastReady = false
  private lastRevision = -1
  private notificationQueued = false
  private targetScratch = new Vector3()
  private expectedLayout: ExpectedLayout
  private backendDrawAttempted = false

  constructor(
    readonly element: HTMLElement,
    private props: LabAdapterProps
  ) {
    this.request = props.request
    this.elapsedTimeHandler = props.request.gradient.onElapsedTimeUpdate
    this.gradientRemoved = !props.request.mounted
    this.expectedLayout = this.layout()
    this.bindSource()
  }
  identity(value: object | null | undefined): string | null {
    if (!value) return null
    let id = this.labels.get(value)
    if (!id) {
      id = `react-${++this.nextLabel}`
      this.labels.set(value, id)
    }
    return id
  }
  private increment(key: keyof LabCounters) {
    const value = this.counts[key]
    if (value !== null) this.counts[key] = value + 1
  }
  notify = () => {
    this.notificationQueued = false
    const snapshot = this.observe()
    this.lastReady = snapshot.readiness.status === 'final-ready'
    this.lastRevision = snapshot.revision
    this.props.onObservation(snapshot)
  }
  private flushNotification = () => {
    if (this.notificationQueued) this.notify()
  }
  private notifyAfterCommit() {
    if (this.notificationQueued) return
    this.notificationQueued = true
    // Native subscriptions and scene attachment may run in React layout/passive
    // effects. Keep measurements synchronous, but leave that commit before an
    // application callback can synchronously render or unmount the DOM root.
    // Read current state at delivery; never replay an obsolete request snapshot.
    queueMicrotask(this.flushNotification)
  }
  error = (error: GradientError) => this.reportError(error, true)
  private reportError(error: GradientError, affectsCurrent: boolean) {
    const retained = this.errors.includes(error)
    if (affectsCurrent) {
      this.localFailure = error
      this.final = null
    }
    if (retained) {
      if (affectsCurrent) this.notifyAfterCommit()
      return
    }
    this.errors.push(error)
    // componentDidCatch and native cleanup can report inside a React commit too.
    // Retain diagnostics immediately and deliver every original error outside it.
    queueMicrotask(() => {
      try {
        this.props.onError(error)
      } finally {
        this.notify()
      }
    })
  }
  gradientFailure = (cause: unknown) => {
    // A resource observer has already retained this exact cleanup failure,
    // possibly while application callbacks committed a healthy successor.
    if (this.errors.some((error) => error === cause || error.cause === cause))
      return
    const error: GradientError =
      cause &&
      typeof cause === 'object' &&
      'code' in cause &&
      'message' in cause
        ? (cause as GradientError)
        : {
            code: 'renderer',
            message: 'The native external Gradient failed.',
            cause,
          }
    this.reportError(error, !this.gradientRemoved && !this.requestedDisposal)
  }
  retirementError(error: GradientError) {
    this.reportError(error, false)
  }
  cameraUpdate = (update: LabCameraUpdate) => {
    this.cameraUpdateValue = update
  }
  commitScene(root: RootState, revision: number) {
    const record = this.current
    // This marker runs in the REAL Fiber scene's committed layout effects,
    // never in the outer DOM/request tree. Old scene commits cannot attest a
    // newer request while the SDK's independent native root is reconciling.
    if (
      record?.attached &&
      !record.retired &&
      !this.requestedDisposal &&
      revision === this.request.revision &&
      record.committedRevision !== revision &&
      record.read().scene === root.get().scene &&
      (root.gl as unknown) === record.renderer
    ) {
      record.committedRevision = revision
      // A paused View's request can draw before this independent native commit.
      // A probe-only commit changes no Three object, so Fiber need not repaint.
      // Request one real post-commit frame; never promote that earlier receipt.
      this.invalidate()
    }
  }

  /** One stream owns every waiting/overlapping Canvas generation. Only the
   * SDK's aggregate disposed, or original root cleanup error, acknowledges it. */
  lifecycleObserver(): ReactLifecycleObserver {
    const token = {}
    this.activeObserver = token
    let retired = false
    let lastState: RendererState = { status: 'deferred', generation: 0 }
    let acknowledgement: RetirementAcknowledgement | null = null
    const observer: ReactLifecycleObserver = {
      token,
      state: (state) => {
        lastState = state
        if (
          (state.status === 'initializing' &&
            (!acknowledgement || acknowledgement.failed)) ||
          (state.status === 'retiring' && !acknowledgement)
        ) {
          acknowledgement = { ...Promise.withResolvers<void>(), failed: false }
          this.lifetimes.add(acknowledgement.promise)
          this.observers.add(observer)
          void acknowledgement.promise.catch(() => {})
        }
        if (state.status === 'disposed' && acknowledgement) {
          acknowledgement.resolve()
          if (!acknowledgement.failed)
            this.lifetimes.delete(acknowledgement.promise)
          acknowledgement = null
          if (retired) this.observers.delete(observer)
          // The component's public aggregate acknowledgement covers these exact
          // owner-scoped native roots, including canceled/overlapping attempts.
          for (const record of this.records) {
            if (record.ownerToken !== token) continue
            this.rootSnapshot(record)
            record.retired = true
            this.restore(record)
            this.records.delete(record)
          }
        }
        if (this.activeObserver === token) {
          this.state = state
          if (
            ['lost', 'error', 'unsupported', 'retiring', 'disposed'].includes(
              state.status
            )
          )
            this.final = null
        }
        if (state.status === 'ready' && this.requestedDisposal) this.lateReady++
        this.notifyAfterCommit()
      },
      error: (error) => {
        const cleanup = retired || lastState.status === 'retiring'
        if (acknowledgement && cleanup) {
          acknowledgement.failed = true
          acknowledgement.reject(error)
        }
        // A retired stream retains its real diagnostics without poisoning the
        // current successor's ready UI. No message/error-code heuristics.
        this.reportError(error, this.activeObserver === token && !cleanup)
      },
      retire: () => {
        retired = true
        if (!acknowledgement) this.observers.delete(observer)
      },
      retirement: () => acknowledgement?.promise ?? null,
    }
    this.observers.add(observer)
    return observer
  }
  trackRetirement(promise: Promise<void>) {
    this.explicitRetirements.add(promise)
    void promise.then(
      () => this.explicitRetirements.delete(promise),
      () => {}
    )
  }
  update(request: LabRequest) {
    if (this.destroyed)
      throw new Error('The React lab adapter has been unmounted.')
    const token = {}
    this.requestToken = token
    this.request = request
    // Full requests retain their original redraw/commit gates. Callback-only
    // binding uses the separate native leaf subscription instead.
    this.elapsedTimeHandler = request.gradient.onElapsedTimeUpdate
    this.localFailure = null
    this.expectedLayout = this.layout()
    this.final = null
    this.finalRevision = -1
    this.receipt = null
    this.gradientRemoved = !request.mounted
    for (const view of this.views.values()) view.observation.copiedReady = false
    this.bindSource()
    if (!this.ownsRequest(token)) return
    this.render()
    if (!this.ownsRequest(token)) return
    this.invalidate()
    if (!this.ownsRequest(token)) return
    this.notify()
  }
  private ownsRequest(token: object) {
    return !this.destroyed && this.requestToken === token
  }
  invalidate() {
    if (this.destroyed) return
    const record = this.current
    if (!record?.attached) return
    if (record.lifecycle) record.lifecycle.invalidate()
    else record.read().invalidate()
  }
  private ownsSource(binding: SourceBinding) {
    return !this.destroyed && this.sourceBinding === binding
  }
  private releaseSource(binding: SourceBinding) {
    const releases = binding.release
    binding.release = []
    for (const release of releases) release()
  }
  private retainSourceRelease(binding: SourceBinding, release: () => void) {
    // subscribe() can notify before returning its cleanup. Revoke obsolete
    // acquisitions without touching a still-live same-Source successor request.
    if (!this.ownsSource(binding)) {
      release()
      return false
    }
    binding.release.push(release)
    return true
  }
  private bindSource() {
    const source =
      this.request.mode === 'source' ? this.request.source.handle : null
    if (source === this.source) return
    const previous = this.sourceBinding
    const binding: SourceBinding | null = source
      ? { source, release: [] }
      : null
    // Publish ownership before cleanup: an unsubscribe may synchronously select
    // another Source, including A -> B -> A with the same request object.
    this.sourceBinding = binding
    this.source = source
    this.sourceGeneration = this.sourceSequence = null
    this.receipt = null
    this.viewErrors.clear()
    if (previous) this.releaseSource(previous)
    if (!binding || !this.ownsSource(binding)) return
    let initialState = true
    const stateRelease = binding.source.subscribe((state) => {
      const initial = initialState
      initialState = false
      if (!this.ownsSource(binding)) return
      if (state.status !== 'ready') {
        this.final = null
        this.receipt = null
        for (const view of this.views.values())
          view.observation.copiedReady = false
      }
      // Only subscribe's first delivery is the required synchronous initial
      // callback. A nested same-Source update may produce another state before
      // subscribe returns, from inside its newly mounted React effects.
      if (initial) this.notify()
      else this.notifyAfterCommit()
    })
    if (!this.retainSourceRelease(binding, stateRelease)) return
    let initialDemand = true
    const demandRelease = binding.source.subscribeDemand(() => {
      const initial = initialDemand
      initialDemand = false
      if (!this.ownsSource(binding)) return
      if (initial) this.notify()
      else this.notifyAfterCommit()
    })
    if (!this.retainSourceRelease(binding, demandRelease)) return
    const frameRelease = binding.source.subscribeFrames((frame, token) => {
      if (
        !this.ownsSource(binding) ||
        binding.source.state.status !== 'ready' ||
        binding.source.state.generation !== token.generation
      )
        return
      this.increment('sourcePublications')
      this.sourceGeneration = token.generation
      this.sourceSequence = frame.sequence
      const record = this.current
      if (
        record?.attached &&
        frame.canvas === record.renderer.domElement &&
        frame.width === record.renderer.domElement.width &&
        frame.height === record.renderer.domElement.height
      ) {
        const requestToken = this.requestToken
        record.sourceGeneration = token.generation
        record.sourceSequence = frame.sequence
        record.sourceRevision = this.request.revision
        // Core dispatches its synchronous canvas loan in subscription order.
        // This mount-local subscriber precedes native Views and later capture
        // consumers. Join only a successful original-render receipt now, so
        // those consumers can inspect THIS publication after their real copies.
        // complete() consumes pending physical proof at most once, whether
        // the lifecycle observer ran before or after Source's publisher.
        this.complete(record, frame)
        if (this.ownsSource(binding) && this.ownsRequest(requestToken))
          this.confirmSource(record, frame)
      }
    })
    this.retainSourceRelease(binding, frameRelease)
  }
  private layout() {
    const request = this.request
    let { width, height, dpr } = request.viewport
    if (request.mode === 'source') {
      width = edge(request.source.width)
      height = edge(request.source.height)
      dpr = Math.min(
        density(request.source.pixelDensity),
        cap(request.source.maxDimension) / width,
        cap(request.source.maxDimension) / height
      )
    } else if (!Number.isFinite(dpr) || dpr <= 0) dpr = 1
    const input =
      request.mode === 'external'
        ? request.host.camera.fov
        : request.recipe.capture.fov
    return {
      width,
      height,
      dpr,
      fov: Number.isFinite(input) && input > 0 && input < 180 ? input : 45,
      bufferWidth: width > 0 ? Math.max(1, Math.floor(width * dpr)) : 0,
      bufferHeight: height > 0 ? Math.max(1, Math.floor(height * dpr)) : 0,
    }
  }
  private rootSnapshot(record: Binding): NativeRootSnapshot {
    if (record.attached) {
      const root = record.read()
      if (root.scene && root.camera && root.size) {
        record.snapshot.scene = root.scene
        record.snapshot.camera = root.camera
        record.snapshot.controls = root.controls
        record.snapshot.size = root.size
      }
    }
    return record.snapshot
  }
  private matchesLayout(record: Binding) {
    const expected = this.expectedLayout
    const root = this.rootSnapshot(record)
    const camera = root.camera as PerspectiveCamera
    const renderer = record.renderer
    const box = renderer.domElement.getBoundingClientRect()
    // Common renderer logical size may be raster-corrected for fractional edges;
    // framework/lifecycle sizes, CSS and projection retain the true dimensions.
    const logical = record.lifecycle?.size ?? root.size
    return (
      expected.width > 0 &&
      expected.height > 0 &&
      logical.width === expected.width &&
      logical.height === expected.height &&
      root.size.width === expected.width &&
      root.size.height === expected.height &&
      box.width === expected.width &&
      box.height === expected.height &&
      renderer.getPixelRatio() === expected.dpr &&
      renderer.domElement.width === expected.bufferWidth &&
      renderer.domElement.height === expected.bufferHeight &&
      (!camera.isPerspectiveCamera ||
        (camera.aspect === expected.width / expected.height &&
          camera.fov === expected.fov))
    )
  }
  private mesh(record = this.current): Mesh | null {
    const mesh = record
      ? this.rootSnapshot(record).scene.getObjectByName('shadergradient-mesh')
      : null
    return mesh instanceof Mesh ? mesh : null
  }
  private time(record = this.current): number | null {
    const mesh = this.mesh(record)
    const material =
      mesh && !Array.isArray(mesh.material) ? mesh.material : null
    const value: unknown = material?.userData.uTime?.value
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  }
  private native(): NativeMeasurement | null {
    const mesh = this.mesh()
    if (!mesh || Array.isArray(mesh.material)) return null
    const material = mesh.material as MeshPhysicalMaterial
    const uniforms: NativeMeasurement['uniforms'] = {}
    const uniformSlots: NativeMeasurement['uniformSlots'] = {}
    for (const [name, slot] of Object.entries(material.userData)) {
      if (!slot || typeof slot !== 'object' || !('value' in slot)) continue
      const value: unknown = slot.value
      if (typeof value === 'number') uniforms[name] = value
      else if (value instanceof Vector3) uniforms[name] = value.toArray()
      const identity = this.identity(slot)
      if (identity) uniformSlots[name] = identity
    }
    const optics: NativeMeasurement['material'] = { type: material.type }
    for (const key of [
      'wireframe',
      'roughness',
      'metalness',
      'transmission',
      'thickness',
      'ior',
      'opacity',
      'transparent',
      'side',
      'fog',
    ] as const) {
      const value = material[key]
      optics[key] =
        typeof value === 'number' || typeof value === 'boolean' ? value : null
    }
    return {
      uniforms,
      uniformSlots,
      geometry: {
        type: mesh.geometry.type,
        parameters:
          'parameters' in mesh.geometry ? mesh.geometry.parameters : null,
        positionCount: mesh.geometry.getAttribute('position')?.count ?? null,
        indexCount: mesh.geometry.index?.count ?? null,
      },
      material: optics,
      mesh: {
        position: mesh.position.toArray(),
        rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
        scale: mesh.scale.toArray(),
      },
    }
  }
  private identitySnapshot(
    record = this.current,
    hostOnly = false
  ): LabIdentityObservation {
    if (!record) return emptyIdentities()
    const root = this.rootSnapshot(record)
    const mesh = hostOnly ? null : this.mesh(record)
    const material =
      mesh && !Array.isArray(mesh.material) ? mesh.material : null
    return {
      renderer: this.identity(record.renderer),
      scene: this.identity(root.scene),
      camera: this.identity(root.camera),
      environment: this.identity(root.scene.environment),
      controls: this.identity(root.controls),
      mesh: this.identity(mesh),
      geometry: this.identity(mesh?.geometry),
      material: this.identity(material),
      uniforms: this.identity(material?.userData),
    }
  }
  private camera(): LabCameraObservation | null {
    const root = this.current ? this.rootSnapshot(this.current) : null
    if (!root) return null
    const camera = root.camera as PerspectiveCamera
    const controls = root.controls
    let target: LabCameraObservation['target'] = null
    if (controls && 'target' in controls && controls.target instanceof Vector3)
      target = controls.target.toArray()
    else if (
      controls &&
      'getTarget' in controls &&
      typeof controls.getTarget === 'function'
    ) {
      controls.getTarget(this.targetScratch)
      target = this.targetScratch.toArray()
    }
    return {
      identity: this.identity(camera)!,
      position: camera.position.toArray(),
      target,
      fov: camera.isPerspectiveCamera ? camera.fov : null,
      aspect: camera.isPerspectiveCamera ? camera.aspect : null,
      zoom: camera.zoom,
      near: camera.near,
      far: camera.far,
      projectionMatrix: camera.projectionMatrix.toArray(),
      lastUpdate: this.cameraUpdateValue,
    }
  }
  private environment(): EnvironmentState {
    return this.request.mode === 'external'
      ? disabled
      : (this.current?.environment ?? loading)
  }
  observe(): ReactObservation {
    if (this.terminal) return this.terminal
    const record = this.current
    const renderer = record?.renderer
    const backend =
      renderer && !record.retired
        ? (getRendererBackend(renderer) ?? null)
        : (this.state.backend ?? null)
    const environment = this.environment()
    const views =
      this.request.mode === 'source'
        ? this.request.source.views.map((view): LabViewObservation => {
            const binding = this.views.get(view.id)
            return binding
              ? this.viewSnapshot(binding)
              : {
                  id: view.id,
                  size: null,
                  visible: null,
                  copiedReady: false,
                  sourceGeneration: null,
                  frameSequence: null,
                  crop: null,
                  copies: null,
                  clears: null,
                  error: this.viewErrors.get(view.id) ?? null,
                }
          })
        : []
    const source = this.source
    const receipt = this.receipt
    const sourceReady =
      !source ||
      (source.state.status === 'ready' &&
        receipt !== null &&
        receipt.sourceGeneration === source.state.generation &&
        receipt.sourceGeneration === this.sourceGeneration &&
        receipt.sourceSequence === this.sourceSequence &&
        this.final !== null &&
        receipt.rendererGeneration === this.final.generation &&
        receipt.rendererSequence === this.final.sequence &&
        views.every(
          (view) =>
            view.visible === false ||
            (view.size !== null &&
              (view.size.width === 0 ||
                view.size.height === 0 ||
                (view.visible === true &&
                  view.copiedReady &&
                  view.size.bufferWidth > 0 &&
                  view.size.bufferHeight > 0 &&
                  view.sourceGeneration === receipt.sourceGeneration &&
                  view.frameSequence === receipt.sourceSequence)))
        ))
    const hostReady =
      this.request.mode !== 'external' ||
      this.hostEnvironment.status === 'disabled' ||
      this.hostEnvironment.status === 'ready'
    const valid =
      !!this.final &&
      this.finalRevision === this.request.revision &&
      !!record &&
      record.attached &&
      !record.retired &&
      !!this.mesh(record) &&
      this.matchesLayout(record) &&
      !this.gradientRemoved &&
      !this.requestedDisposal &&
      (environment.status === 'disabled' || environment.status === 'ready') &&
      hostReady &&
      sourceReady
    let readiness: LabObservation['readiness'] = valid
      ? {
          status: 'final-ready',
          generation: this.final!.generation,
          sequence: this.final!.sequence,
        }
      : {
          status: 'pending',
          reason: this.gradientRemoved
            ? 'Gradient is unmounted.'
            : 'Waiting for actual current native final output, HDR, layout and same-publication visible View copies.',
        }
    const failure =
      source?.state.status === 'error'
        ? source.state.error
        : environment.status === 'error'
          ? environment.error
          : this.request.mode === 'external' &&
              this.hostEnvironment.status === 'error'
            ? this.hostEnvironment.error
            : this.state.status === 'lost' ||
                this.state.status === 'error' ||
                this.state.status === 'unsupported'
              ? this.state.error
              : this.localFailure
    if (failure)
      readiness =
        failure.code === 'unsupported-webgl' ||
        failure.code === 'unsupported-renderer'
          ? { status: 'unavailable', reason: failure.message, error: failure }
          : { status: 'failed', error: failure }
    const viewError = views.find(
      (view) => view.visible !== false && view.error
    )?.error
    if (viewError) readiness = { status: 'failed', error: viewError }
    const root = record ? this.rootSnapshot(record) : null
    const logical = record?.lifecycle?.size ?? root?.size
    const hostFrameValid =
      !!record?.hostFrame &&
      record.hostRevision === this.request.revision &&
      this.matchesLayout(record)
    return {
      contractVersion: 1,
      framework: 'react',
      revision: this.request.revision,
      requested: {
        recipeId: this.request.recipe.id,
        mode: this.request.mode,
        backend: this.request.backend,
        viewport: { ...this.request.viewport },
        gradient: { ...this.request.gradient },
      },
      capability: {
        webgpuAPI: null,
        adapterAvailable: null,
        webgl2Available: backend === 'webgl2' ? true : null,
        execution: 'unknown',
        evidence: `${
          backend ? `Public getRendererBackend() observed ${backend}. ` : ''
        }GPU execution class, raw SDK clocks, private grain pipeline invocations, underlying owner disposal and dependency RAF counts have no public measured boundary; those counters remain null.`,
      },
      rendererState: this.state,
      backend,
      binding: renderer ? 'common' : null,
      readiness,
      environment,
      size:
        logical && renderer
          ? {
              width: logical.width,
              height: logical.height,
              dpr: renderer.getPixelRatio(),
              bufferWidth: renderer.domElement.width,
              bufferHeight: renderer.domElement.height,
            }
          : null,
      camera: this.camera(),
      identities: this.identitySnapshot(),
      rawElapsed: null,
      resolvedTime: this.time(),
      counters: { ...this.counts },
      finalFrame: valid ? { ...this.final! } : null,
      source: source
        ? {
            state: source.state,
            demand: source.demand,
            producerMounted:
              source.state.status !== 'absent' &&
              source.state.status !== 'disposed',
            hiddenCanvasMounted:
              this.element.querySelector(
                '[data-lab-surface="source"] canvas'
              ) !== null,
            publications: this.counts.sourcePublications,
            views,
            completedFrame: valid && receipt ? { ...receipt } : null,
          }
        : null,
      host:
        this.request.mode === 'external'
          ? {
              before: this.hostBefore ?? emptyIdentities(),
              current: this.identitySnapshot(record, true),
              afterGradientUnmount: this.hostAfter,
              camera: this.camera(),
              environmentIntensity: root?.scene.environmentIntensity ?? null,
              fog: this.fog(),
              outputColorSpace: renderer?.outputColorSpace ?? null,
              toneMapping: renderer?.toneMapping ?? null,
              controlsEnabled:
                root?.controls &&
                'enabled' in root.controls &&
                typeof root.controls.enabled === 'boolean'
                  ? root.controls.enabled
                  : null,
              hostRenderCalls: this.hostRenders,
              dispatch: this.hostDispatch
                ? {
                    ...this.hostDispatch,
                    renderFunction: this.identity(renderer?.render),
                  }
                : null,
              rendererDisposeCalls: null,
              hostContinuesAfterGradientUnmount: this.gradientRemoved
                ? this.hostRenders > this.hostAtRemoval
                : null,
              completedFrame: hostFrameValid ? { ...record!.hostFrame! } : null,
              frameRevision: hostFrameValid ? record!.hostRevision : null,
            }
          : null,
      disposal: {
        authority: this.request.mode === 'external' ? 'host' : 'canvas',
        requested: this.requestedDisposal,
        settled: this.settled,
        ownedRendererDisposed:
          this.requestedDisposal && this.state.status !== 'deferred'
            ? this.state.status === 'disposed' &&
              this.lifetimes.size === 0 &&
              this.explicitRetirements.size === 0
            : null,
        borrowedRendererPreserved:
          this.request.mode === 'external' &&
          this.gradientRemoved &&
          !this.requestedDisposal &&
          record
            ? record.attached &&
              !record.retired &&
              this.hostRenders > this.hostAtRemoval
            : null,
        lateFrames: this.lateFrames,
        lateReadyTransitions: this.lateReady,
      },
      output: {
        outputColorSpace: renderer?.outputColorSpace ?? null,
        toneMapping: renderer?.toneMapping ?? null,
        toneMappingExposure: renderer?.toneMappingExposure ?? null,
        environmentURL: null,
        environmentSHA256: null,
      },
      pause: null,
      errors: [...this.errors],
      native: this.native(),
      hostEnvironment:
        this.request.mode === 'external' ? this.hostEnvironment : null,
      rendererStateScope:
        this.request.mode === 'source'
          ? 'source-current-owner-with-aggregate-retirement'
          : 'surface-lifecycle',
    }
  }

  attach(
    root: RootState,
    lifecycle: CanvasLifecycleContext | null,
    ownerToken: object,
    generation?: number
  ) {
    const renderer = root.gl as unknown as WebGPURenderer
    const record: Binding = {
      read: root.get,
      snapshot: {
        scene: root.scene,
        camera: root.camera,
        controls: root.controls,
        size: root.size,
      },
      renderer,
      lifecycle,
      ownerToken,
      environment: lifecycle?.environmentState ?? disabled,
      generation:
        lifecycle?.rendererState.generation ??
        generation ??
        this.state.generation,
      attached: true,
      retired: false,
      pending: null,
      revision: -1,
      layoutAtEntry: false,
      sourceGeneration: null,
      sourceSequence: null,
      sourceRevision: -1,
      sequence: 0,
      completedRevision: -1,
      committedRevision: -1,
      receipt: {
        sourceGeneration: 0,
        sourceSequence: 0,
        rendererGeneration: 0,
        rendererSequence: 0,
      },
      hostFrame: null,
      hostRevision: -1,
      token: {},
      listeners: new Set(),
      restore: [],
      release: [],
      disposal: null,
      frame: {
        generation: 0,
        sequence: 0,
        width: 0,
        height: 0,
        selectedPath: 'direct',
        completed: true,
        environment: 'disabled',
        rawElapsed: null,
        resolvedTime: null,
      },
    }
    this.records.add(record)
    this.current = record
    if (!lifecycle) this.hostBefore = this.hostAfter = null
    const hostDispatch: Mutable<
      NonNullable<LabHostObservation['dispatch']>
    > | null = !lifecycle
      ? {
          issued: 0,
          activeDispatch: null,
          nativeRenderEntries: 0,
          outsideDispatchRenderEntries: 0,
          backendDrawCalls: null,
          outsideDispatchBackendDrawCalls: null,
          completedFrames: 0,
          lastCompletedDispatch: null,
          renderFunction: null,
          callerRenderFunction: this.callerRenderFunction,
          nativeRenderEntryScope: 'main-scene-onBeforeRender',
        }
      : null
    this.hostDispatch = hostDispatch
    if (lifecycle) {
      this.state = lifecycle.rendererState
      record.release.push(
        lifecycle.subscribeEnvironment((state) => {
          record.environment = state
          if (this.current === record && record.attached) {
            if (state.status !== 'ready' && state.status !== 'disabled')
              this.final = null
            this.notifyAfterCommit()
          }
        })
      )
      record.release.push(
        lifecycle.subscribeAfterRender((frame) => this.complete(record, frame))
      )
    }
    const scene = record.snapshot.scene
    const scan = () =>
      scene.traverse((object) => {
        if (!this.seenContainers.has(object)) {
          this.seenContainers.add(object)
          const add = object.add
          const measuredAdd: typeof object.add = function (
            this: typeof object,
            ...objects
          ) {
            const result = add.apply(this, objects)
            scan()
            return result
          }
          record.restore.push(instrument(object, 'add', measuredAdd))
        }
        if (!(object instanceof Mesh) || object.name !== 'shadergradient-mesh')
          return
        this.resource(object, null)
        this.resource(object.geometry, 'geometryDisposeCalls')
        if (Array.isArray(object.material))
          for (const material of object.material)
            this.resource(material, 'materialDisposeCalls')
        else this.resource(object.material, 'materialDisposeCalls')
        if (this.seenMeshes.has(object)) return
        this.seenMeshes.add(object)
        for (const key of ['geometry', 'material'] as const) {
          const descriptor = Object.getOwnPropertyDescriptor(object, key)
          if (
            !descriptor?.configurable ||
            !('value' in descriptor) ||
            !descriptor.writable
          )
            continue
          let value = object[key]
          const read = () => value
          const write = (next: typeof value) => {
            value = next
            if (Array.isArray(next))
              for (const material of next)
                this.resource(material, 'materialDisposeCalls')
            else
              this.resource(
                next,
                key === 'geometry'
                  ? 'geometryDisposeCalls'
                  : 'materialDisposeCalls'
              )
          }
          Object.defineProperty(object, key, {
            configurable: true,
            enumerable: descriptor.enumerable,
            get: read,
            set: write,
          })
          record.restore.push(() => {
            const current = Object.getOwnPropertyDescriptor(object, key)
            if (current?.get === read && current?.set === write)
              Object.defineProperty(object, key, { ...descriptor, value })
          })
        }
      })
    const measurement = this
    if (lifecycle) {
      // In pinned Three r186.1, both render() and renderAsync() reach this
      // synchronous delegate. Observe its return before SDK publication without
      // replacing the public render slot held by the SDK's native lease.
      const native = renderer as WebGPURenderer & {
        _renderScene(
          this: WebGPURenderer,
          ...args: [
            ...Parameters<WebGPURenderer['render']>,
            useFrameBufferTarget?: boolean,
          ]
        ): unknown
      }
      const renderScene = native._renderScene
      let depth = 0
      const measuredRender: typeof renderScene = function (...args) {
        // Three's internal output conversion belongs to the enclosing render.
        if (args[2] === false) return renderScene.apply(this, args)
        measurement.increment('actualRendererCalls')
        const output =
          depth === 0 &&
          this.getRenderTarget() === null &&
          this.getOutputRenderTarget() === null
        const [object] = args
        const path =
          object === scene
            ? 'direct'
            : 'isQuadMesh' in object && object.isQuadMesh === true
              ? 'grain'
              : null
        const revision = measurement.request.revision
        const revoked = measurement.requestedDisposal || !record.attached
        const layout =
          output && path !== null && measurement.matchesLayout(record)
        const calls = this.info.render.calls
        if (output && path) {
          record.pending = null
          measurement.increment(
            path === 'direct' ? 'selectedDirect' : 'selectedGrain'
          )
          if (measurement.request.mode === 'source') {
            measurement.final = null
            measurement.receipt = null
          }
        }
        depth++
        try {
          const result = renderScene.apply(this, args)
          if (
            output &&
            path &&
            getRendererBackend(this) &&
            this.info.render.calls > calls &&
            this.getRenderTarget() === null &&
            this.getOutputRenderTarget() === null
          ) {
            if (revoked || !record.attached || measurement.requestedDisposal)
              measurement.lateFrames++
            else {
              record.pending = path
              record.revision = revision
              record.layoutAtEntry = layout
            }
          }
          return result
        } finally {
          depth--
        }
      }
      record.restore.push(instrument(native, '_renderScene', measuredRender))
    } else {
      // Leave the caller's render slot intact for the SDK's native lease.
      this.counts.actualRendererCalls = null
      const beforeRender = scene.onBeforeRender
      const measuredBeforeRender: typeof scene.onBeforeRender = function (
        this: typeof scene,
        activeRenderer,
        object,
        camera,
        geometry,
        material,
        group
      ) {
        if ((activeRenderer as unknown) === renderer && object === scene) {
          hostDispatch!.nativeRenderEntries++
          if (hostDispatch!.activeDispatch === null)
            hostDispatch!.outsideDispatchRenderEntries++
          if (
            renderer.getRenderTarget() === null &&
            renderer.getOutputRenderTarget() === null &&
            record.attached &&
            !record.retired &&
            !measurement.requestedDisposal
          ) {
            measurement.increment('selectedDirect')
            record.pending = 'direct'
            record.revision = measurement.request.revision
            record.layoutAtEntry = measurement.matchesLayout(record)
          }
        }
        return beforeRender.call(
          this,
          activeRenderer,
          object,
          camera,
          geometry,
          material,
          group
        )
      }
      record.restore.push(
        instrument(scene, 'onBeforeRender', measuredBeforeRender)
      )
    }
    const backend = renderer.backend
    if ('draw' in backend && typeof backend.draw === 'function') {
      if (!this.backendDrawAttempted) this.counts.actualBackendDrawCalls = 0
      if (hostDispatch) {
        hostDispatch.backendDrawCalls = 0
        hostDispatch.outsideDispatchBackendDrawCalls = 0
      }
      const draw = backend.draw
      const measuredDraw = function (
        this: typeof backend,
        renderObject: unknown,
        info: unknown
      ) {
        measurement.increment('actualBackendDrawCalls')
        if (hostDispatch) {
          hostDispatch.backendDrawCalls!++
          if (hostDispatch.activeDispatch === null)
            hostDispatch.outsideDispatchBackendDrawCalls!++
        }
        // In r186 both backends update info.render.drawCalls only after their
        // physical draw API call-through; backend.draw itself may early-return.
        const calls = renderer.info.render.drawCalls
        const result = draw.call(this, renderObject, info)
        if (
          hostDispatch !== null &&
          hostDispatch.activeDispatch !== null &&
          measurement.current === record &&
          renderer.info.render.drawCalls > calls
        ) {
          const native = renderObject as {
            scene?: unknown
            context?: { renderTarget?: unknown; textures?: unknown }
          }
          if (native.scene === scene) measurement.successfulHostSceneDraws++
          if (
            native.context?.renderTarget === null &&
            native.context.textures === null
          )
            measurement.successfulHostOutputDraws++
        }
        return result
      }
      record.restore.push(instrument(backend, 'draw', measuredDraw))
    } else this.counts.actualBackendDrawCalls = null
    this.backendDrawAttempted = true
    // This observes the public disposal gate but never treats its invocation as
    // an underlying renderer.dispose call or as a component acknowledgement.
    const dispose = renderer.dispose
    const measuredDispose: typeof renderer.dispose = function (
      this: WebGPURenderer
    ) {
      const result = dispose.call(this)
      if (!record.disposal) {
        record.disposal = Promise.resolve(result).then(() => {
          record.retired = true
          measurement.restore(record)
          measurement.records.delete(record)
        })
        void record.disposal.catch(() => {})
      }
      return result
    }
    record.restore.push(instrument(renderer, 'dispose', measuredDispose))
    this.element.dispatchEvent(
      new CustomEvent('shadergradient:lab-binding', {
        detail: {
          kind: 'bind',
          token: record.token,
          role: this.request.mode,
          renderer,
          scene,
          camera: () => this.rootSnapshot(record).camera,
          setElapsedTimeHandler: (
            handler: LabRequest['gradient']['onElapsedTimeUpdate']
          ) => {
            if (!record.attached || record.retired || this.current !== record)
              throw new Error(
                'Cannot bind a callback to a retired native root.'
              )
            flushFiberSync(() => this.setElapsedTimeHandler(handler))
          },
          subscribeCompletedFrames: (
            listener: (frame: LabFinalFrameObservation) => void
          ) => {
            if (!record.attached) return () => {}
            record.listeners.add(listener)
            return () => {
              record.listeners.delete(listener)
            }
          },
        },
      })
    )
    scan()
    this.notifyAfterCommit()
    return {
      complete: () => this.complete(record),
      detach: () => {
        this.rootSnapshot(record)
        record.attached = false
        record.pending = null
        record.listeners.clear()
        for (const release of record.release.splice(0)) release()
        this.element.dispatchEvent(
          new CustomEvent('shadergradient:lab-binding', {
            detail: { kind: 'unbind', token: record.token },
          })
        )
      },
    }
  }
  private resource(
    resource: BufferGeometry | Material | Mesh,
    key: 'geometryDisposeCalls' | 'materialDisposeCalls' | null
  ) {
    if (this.seenResources.has(resource)) return
    this.seenResources.add(resource)
    const deferred = Promise.withResolvers<void>()
    this.resources.add(deferred.promise)
    void deferred.promise.catch(() => {})
    const disposalEvents: EventDispatcher<{ dispose: {} }> = resource
    let eventSeen = false
    const disposed = () => {
      eventSeen = true
      if (key) this.increment(key)
    }
    const original = resource.dispose
    const measurement = this
    const measured: typeof resource.dispose = function (this: typeof resource) {
      try {
        const result = original.call(this)
        if (eventSeen) {
          measurement.resources.delete(deferred.promise)
          deferred.resolve()
          remove()
        }
        return result
      } catch (cause) {
        deferred.reject(cause)
        remove()
        const error: GradientError =
          cause &&
          typeof cause === 'object' &&
          'code' in cause &&
          'message' in cause
            ? (cause as GradientError)
            : {
                code: 'renderer',
                message: 'Native Gradient resource retirement failed.',
                cause,
              }
        // The actual failing public disposal, not an error-code/message/demand
        // guess, is the diagnostic scope. It never revokes successor readiness.
        measurement.reportError(error, false)
        throw cause
      }
    }
    const restore = instrument(resource, 'dispose', measured)
    const remove = () => {
      disposalEvents.removeEventListener('dispose', disposed)
      restore()
      this.resourceCleanup.delete(remove)
    }
    disposalEvents.addEventListener('dispose', disposed)
    this.resourceCleanup.add(remove)
  }
  private restore(record: Binding) {
    // Reverse order preserves nested public method leases/descriptors.
    for (const release of record.restore.splice(0).reverse()) release()
  }
  private complete(record: Binding, frame?: CompletedFrame<HTMLCanvasElement>) {
    if (
      !record.pending ||
      record.retired ||
      !record.attached ||
      this.current !== record ||
      this.requestedDisposal
    )
      return
    const path = record.pending
    record.pending = null
    if (
      record.revision !== this.request.revision ||
      !getRendererBackend(record.renderer)
    )
      return
    const renderer = record.renderer
    if (renderer.domElement.width <= 0 || renderer.domElement.height <= 0)
      return
    if (
      frame &&
      (frame.canvas !== renderer.domElement ||
        frame.width !== renderer.domElement.width ||
        frame.height !== renderer.domElement.height)
    )
      return
    this.increment('completedFinalFrames')
    record.sequence++
    if (this.request.mode === 'external') this.hostRenders++
    if (
      record.committedRevision !== this.request.revision ||
      !record.layoutAtEntry ||
      !this.matchesLayout(record)
    )
      return
    const environment = this.environment()
    const environmentReady =
      environment.status === 'disabled' || environment.status === 'ready'
    const hostReady =
      this.request.mode !== 'external' ||
      this.hostEnvironment.status === 'disabled' ||
      this.hostEnvironment.status === 'ready'
    const output = record.frame
    output.generation = record.generation
    output.sequence = frame?.sequence ?? record.sequence
    output.width = renderer.domElement.width
    output.height = renderer.domElement.height
    output.selectedPath = path
    output.environment = environment.status === 'ready' ? 'ready' : 'disabled'
    output.resolvedTime = this.time(record)
    record.completedRevision = this.request.revision
    if (this.request.mode === 'external' && hostReady) {
      this.hostBefore ??= this.identitySnapshot(record, true)
      if (this.gradientRemoved)
        this.hostAfter ??= this.identitySnapshot(record, true)
      record.hostFrame = output
      record.hostRevision = this.request.revision
    }
    const eligible =
      this.request.mode !== 'source' &&
      environmentReady &&
      hostReady &&
      !!this.mesh(record) &&
      !this.gradientRemoved &&
      (this.state.status === 'initialized' || this.state.status === 'ready')
    if (eligible) {
      this.final = output
      this.finalRevision = this.request.revision
      this.notifyReady()
    }
    if (
      record.listeners.size &&
      this.request.mode !== 'source' &&
      environmentReady &&
      hostReady &&
      (this.state.status === 'initialized' || this.state.status === 'ready') &&
      (eligible || this.request.mode === 'external')
    )
      for (const listener of record.listeners) listener(output)
  }
  private confirmSource(
    record: Binding,
    frame: CompletedFrame<HTMLCanvasElement>
  ) {
    const source = this.source
    const environment = record.environment
    if (
      this.request.mode !== 'source' ||
      !source ||
      source.state.status !== 'ready' ||
      this.current !== record ||
      !record.attached ||
      record.retired ||
      this.requestedDisposal ||
      this.gradientRemoved ||
      record.completedRevision !== this.request.revision ||
      record.sourceRevision !== this.request.revision ||
      record.frame.sequence !== frame.sequence ||
      frame.canvas !== record.renderer.domElement ||
      frame.width !== record.frame.width ||
      frame.height !== record.frame.height ||
      record.sourceGeneration !== source.state.generation ||
      record.sourceGeneration !== this.sourceGeneration ||
      record.sourceSequence !== frame.sequence ||
      record.sourceSequence !== this.sourceSequence ||
      (environment.status !== 'disabled' && environment.status !== 'ready') ||
      !this.matchesLayout(record) ||
      !this.mesh(record)
    )
      return
    const receipt = record.receipt
    receipt.sourceGeneration = source.state.generation
    receipt.sourceSequence = frame.sequence
    receipt.rendererGeneration = record.frame.generation
    receipt.rendererSequence = record.frame.sequence
    this.receipt = receipt
    this.final = record.frame
    this.finalRevision = this.request.revision
    this.notifyReady()
  }
  private notifyReady() {
    if (
      !this.final ||
      (this.lastRevision === this.request.revision && this.lastReady)
    )
      return
    const snapshot = this.observe()
    const ready = snapshot.readiness.status === 'final-ready'
    if (this.lastRevision === snapshot.revision && this.lastReady === ready)
      return
    this.lastRevision = snapshot.revision
    this.lastReady = ready
    this.notificationQueued = false
    this.props.onObservation(snapshot)
  }
  viewError(id: string, error: GradientError, source: Source) {
    if (source !== this.source) return
    this.viewErrors.set(id, error)
    const view = this.views.get(id)
    if (view) {
      view.observation.error = error
      view.observation.copiedReady = false
    }
    this.error(error)
  }
  attachView(
    id: string,
    element: HTMLElement,
    canvas: HTMLCanvasElement,
    source: Source
  ) {
    const context = canvas.getContext('2d')
    if (!context) return () => {}
    this.views.get(id)?.restore()
    const record: ViewBinding = {
      element,
      canvas,
      source,
      copiedWidth: 0,
      copiedHeight: 0,
      copiedCSSWidth: 0,
      copiedCSSHeight: 0,
      revision: -1,
      observation: {
        id,
        size: null,
        visible: null,
        copiedReady: false,
        sourceGeneration: null,
        frameSequence: null,
        crop: null,
        copies: 0,
        clears: 0,
        error: null,
      },
      restore: () => {},
    }
    this.views.set(id, record)
    const draw = context.drawImage
    const clear = context.clearRect
    const measurement = this
    const crop = { x: 0, y: 0, width: 0, height: 0 }
    const measuredDraw = function (
      this: CanvasRenderingContext2D,
      image: CanvasImageSource,
      x: number,
      y: number,
      width?: number,
      height?: number
    ) {
      Reflect.apply(draw, this, arguments)
      if (
        arguments.length !== 9 ||
        measurement.source !== source ||
        source.state.status !== 'ready' ||
        image !== measurement.current?.renderer.domElement ||
        typeof width !== 'number' ||
        typeof height !== 'number' ||
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(width) ||
        !Number.isFinite(height)
      )
        return
      measurement.increment('viewCopies')
      measurement.viewErrors.delete(id)
      const observation = record.observation
      observation.copiedReady = true
      observation.error = null
      observation.sourceGeneration = measurement.sourceGeneration
      observation.frameSequence = measurement.sourceSequence
      observation.copies = (observation.copies ?? 0) + 1
      crop.x = x
      crop.y = y
      crop.width = width
      crop.height = height
      observation.crop = crop
      record.copiedWidth = canvas.width
      record.copiedHeight = canvas.height
      const box = element.getBoundingClientRect()
      record.copiedCSSWidth = box.width
      record.copiedCSSHeight = box.height
      record.revision = measurement.request.revision
      measurement.notifyReady()
    } as typeof context.drawImage
    const measuredClear: typeof context.clearRect = function (
      this: CanvasRenderingContext2D,
      x,
      y,
      width,
      height
    ) {
      clear.call(this, x, y, width, height)
      record.observation.copiedReady = false
      record.observation.clears = (record.observation.clears ?? 0) + 1
    }
    const restoreDraw = instrument(context, 'drawImage', measuredDraw)
    const restoreClear = instrument(context, 'clearRect', measuredClear)
    if (typeof IntersectionObserver === 'undefined')
      record.observation.visible = true
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            for (const entry of entries)
              if (entry.target === element) {
                record.observation.visible = entry.isIntersecting
                if (!entry.isIntersecting)
                  record.observation.copiedReady = false
                this.notify()
              }
          })
    observer?.observe(element)
    record.restore = () => {
      observer?.disconnect()
      restoreClear()
      restoreDraw()
    }
    return () => {
      record.restore()
      if (this.views.get(id) === record) this.views.delete(id)
    }
  }
  private viewSnapshot(record: ViewBinding): LabViewObservation {
    const box = record.element.getBoundingClientRect()
    const hasLayout =
      record.element.getClientRects().length > 0 &&
      box.width > 0 &&
      box.height > 0
    const requested =
      this.request.mode === 'source'
        ? this.request.source.views.find(
            (view) => view.id === record.observation.id
          )
        : null
    const dpr = requested
      ? Math.min(
          density(requested.pixelDensity),
          cap(requested.maxDimension) / box.width,
          cap(requested.maxDimension) / box.height
        )
      : 0
    const matches =
      hasLayout &&
      !!requested &&
      record.source === this.source &&
      box.width === requested.width &&
      box.height === requested.height &&
      record.canvas.width === Math.max(1, Math.floor(box.width * dpr)) &&
      record.canvas.height === Math.max(1, Math.floor(box.height * dpr)) &&
      record.copiedWidth === record.canvas.width &&
      record.copiedHeight === record.canvas.height &&
      record.copiedCSSWidth === box.width &&
      record.copiedCSSHeight === box.height &&
      record.revision === this.request.revision
    return {
      ...record.observation,
      visible: hasLayout ? record.observation.visible : false,
      copiedReady: record.observation.copiedReady && matches,
      crop: record.observation.crop ? { ...record.observation.crop } : null,
      size: {
        width: hasLayout ? box.width : 0,
        height: hasLayout ? box.height : 0,
        dpr: hasLayout ? record.canvas.width / box.width : 0,
        bufferWidth: record.canvas.width,
        bufferHeight: record.canvas.height,
      },
    }
  }
  removeGradient() {
    const token = {}
    this.requestToken = token
    this.gradientRemoved = true
    this.epoch++
    this.hostAtRemoval = this.hostRenders
    this.final = null
    this.receipt = null
    if (this.current && this.request.mode === 'external') {
      this.current.hostFrame = null
      this.current.hostRevision = -1
    }
    this.render()
    if (!this.ownsRequest(token)) return
    this.invalidate()
    if (!this.ownsRequest(token)) return
    this.notify()
  }
  setHostEnvironment(state: EnvironmentState) {
    this.hostEnvironment = state
    if (state.status !== 'disabled' && state.status !== 'ready')
      this.final = null
    this.notifyAfterCommit()
  }
  beginDisposal() {
    this.destroyed = true
    this.requestedDisposal = true
    this.final = null
    this.notify()
  }
  private async retirementResults(
    acknowledgements: readonly Promise<void>[],
    explicit: readonly Promise<void>[],
    resources: readonly Promise<void>[],
    records: readonly Binding[]
  ) {
    const states = await Promise.allSettled([...acknowledgements, ...explicit])
    const native = await Promise.allSettled(
      records.flatMap((record) => (record.disposal ? [record.disposal] : []))
    )
    // Failed native cleanup may never emit a resource dispose event. Await all
    // genuine attempts, then reject with the first untouched typed error.
    const failed = [...states, ...native].some(
      (result) => result.status === 'rejected'
    )
    let released: PromiseSettledResult<void>[] = []
    if (!failed) {
      try {
        await Promise.all(resources)
        released = resources.map(() => ({
          status: 'fulfilled',
          value: undefined,
        }))
      } catch (reason) {
        // Resource disposers are synchronous. A throw can prevent later owned
        // resource calls entirely; never await a dispose event that cannot fire.
        released = [{ status: 'rejected', reason }]
      }
    }
    return [...states, ...native, ...released]
  }
  async awaitGradientRetirement(remove: () => void) {
    const resources = [...this.resources]
    const owned = this.request.mode !== 'external'
    const observers = owned ? [...this.observers] : []
    const acknowledgements = new Set(owned ? this.lifetimes : [])
    const explicit = owned ? [...this.explicitRetirements] : []
    const records = owned ? [...this.records] : []
    remove()
    // DOM removal commits synchronously. Delayed Fiber cleanup still reports
    // through these captured old observers, never a reentrant successor's set.
    await Promise.resolve()
    for (const observer of observers) {
      const pending = observer.retirement()
      if (pending) acknowledgements.add(pending)
    }
    const results = await this.retirementResults(
      [...acknowledgements],
      explicit,
      resources,
      records
    )
    const failure = results.find((result) => result.status === 'rejected')
    for (const record of records) if (!record.attached) this.restore(record)
    if (failure) throw failure.reason
  }
  async awaitRetirement() {
    const results = await this.retirementResults(
      [...this.lifetimes],
      [...this.explicitRetirements],
      [...this.resources],
      [...this.records]
    )
    const failure = results.find((result) => result.status === 'rejected')
    for (const record of this.records) this.restore(record)
    for (const remove of this.resourceCleanup) remove()
    this.resourceCleanup.clear()
    const binding = this.sourceBinding
    this.sourceBinding = null
    if (binding) this.releaseSource(binding)
    for (const view of this.views.values()) view.restore()
    this.settled = !failure
    this.terminal = this.observe()
    this.notify()
    this.records.clear()
    this.views.clear()
    this.observers.clear()
    this.current = null
    if (failure) throw failure.reason
  }
}

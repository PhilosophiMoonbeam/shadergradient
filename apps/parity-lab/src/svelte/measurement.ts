import { tick } from 'svelte'
import { writable } from 'svelte/store'
import { getRendererBackend } from '@shadergradient/three'
import type {
  EnvironmentState,
  GradientError,
  RendererState,
} from '@shadergradient/three'
import { resolveGradientSettings } from '@shadergradient/core'
import type { GradientSourceHandle } from '@shadergradient/core'
import type { ThrelteContext } from '@threlte/core'
import { Mesh, Vector3 } from 'three'
import type {
  BufferGeometry,
  Camera,
  Material,
  MeshPhysicalMaterial,
  Object3D,
  PerspectiveCamera,
  Texture,
  RenderTarget,
  Scene,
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

/** Lab-only observations of public native objects, never resolver output. */
export interface NativeMeasurement {
  uniforms: Record<string, number | number[]>
  uniformSlots: Record<string, string>
  geometry: {
    type: string
    parameters: unknown
    positionCount: number
    indexCount: number | null
  }
  material: Record<string, string | number | boolean | null>
  mesh: { position: number[]; rotation: number[]; scale: number[] }
}
interface SourceCompletedFrameReceipt {
  sourceGeneration: number
  sourceSequence: number
  rendererGeneration: number
  rendererSequence: number
}
export type NativeObservation = LabObservation & {
  source:
    | (NonNullable<LabObservation['source']> & {
        completedFrame: SourceCompletedFrameReceipt | null
      })
    | null
  host:
    | (NonNullable<LabObservation['host']> & {
        completedFrame: LabFinalFrameObservation | null
        frameRevision: number | null
      })
    | null
  native: NativeMeasurement | null
  hostEnvironment: EnvironmentState | null
  rendererStateScope: 'surface-lifecycle' | 'source-all-lifetimes-stream'
  environmentEvidence: {
    intent: EnvironmentIntent
    assignmentRevision: number | null
    assignedTexture: string | null
    currentTexture: string | null
    nativeLightingObserved: boolean | null
  }
}
interface EnvironmentIntent {
  readonly key: string
  readonly lightType: '3d' | 'env' | 'external'
  readonly envPreset: string | null
  readonly envBasePath: string
}
interface ExpectedFrameLayout {
  width: number
  height: number
  dpr: number
  bufferWidth: number
  bufferHeight: number
  fov: number
}
type Context = ThrelteContext<WebGPURenderer>
type Mutable<T> = { -readonly [K in keyof T]: T[K] }
interface HostDispatchRecord {
  context: Context
  live: boolean
  finalTaskDepth: number
  record: RendererRecord | null
  nativeOutputDraws: number
  callerRenderFunction: string | null
  backendDrawCalls: number | null
  outsideDispatchBackendDrawCalls: number | null
  issued: number
  activeDispatch: number | null
  nativeRenderEntries: number
  outsideDispatchRenderEntries: number
  completedFrames: number
  lastCompletedDispatch: number | null
}
interface RendererRecord {
  context: Context
  retired: boolean
  attached: boolean
  generation: number
  sequence: number
  pending: 'direct' | 'grain' | null
  pendingRevision: number
  pendingLayoutMatches: boolean
  restore: (() => void)[]
  backendRetirement: Promise<void> | null
  token: object
  listeners: Set<(frame: LabFinalFrameObservation) => void>
  frame: Mutable<LabFinalFrameObservation>
  hostFrame: Mutable<LabFinalFrameObservation> | null
  hostFrameRevision: number
  hostDispatch: HostDispatchRecord | null
  environmentReceipt: {
    selection: string
    revision: number
    texture: Texture
  } | null
  nativeLighting: boolean
}
interface ViewRecord {
  element: HTMLElement
  canvas: HTMLCanvasElement
  source: GradientSourceHandle<HTMLCanvasElement>
  observation: Mutable<LabViewObservation>
  restore: () => void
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
const emptyCounters = (): LabCounters => ({
  sdkTicks: null,
  selectedDirect: 0,
  selectedGrain: 0,
  actualRendererCalls: 0,
  actualPipelineCalls: null,
  actualBackendDrawCalls: 0,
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
const observedEnvironmentStates = Object.freeze({
  disabled: Object.freeze({ status: 'disabled' as const }),
  loading: Object.freeze({ status: 'loading' as const }),
  ready: Object.freeze({ status: 'ready' as const }),
})
export class NativeLabMeasurement {
  readonly requests
  request: LabRequest
  readonly elapsedTimeHandler =
    writable<LabRequest['gradient']['onElapsedTimeUpdate']>(undefined)
  setElapsedTimeHandler = (
    handler: LabRequest['gradient']['onElapsedTimeUpdate']
  ) => {
    if (this.destroyed || this.gradientRemoved)
      throw new Error(
        'Elapsed callback binding requires a live native Gradient.'
      )
    this.elapsedTimeHandler.set(handler)
  }
  readonly gradientMounted = writable(true)
  gradientRemoved = false
  destroyed = false
  requestedDisposal = false
  settled = false
  controls: { enabled: boolean; target: Vector3 } | null = null
  private identities = new WeakMap<object, string>()
  private nextIdentity = 0
  private observedResources = new WeakSet<object>()
  private resourceCleanup = new Set<() => void>()
  private records = new Set<RendererRecord>()
  private terminalObservation: NativeObservation | null = null
  private current: RendererRecord | null = null
  private counters: Mutable<LabCounters> = emptyCounters()
  private state: RendererState = { status: 'deferred', generation: 0 }
  private lastUsableState: RendererState | null = null
  private retiringLifetimes = 0
  private currentStateScope: object | null = null
  private errors: GradientError[] = []
  private final: LabFinalFrameObservation | null = null
  private finalRevision = -1
  private lastCameraUpdate: LabCameraUpdate | null = null
  private source: GradientSourceHandle<HTMLCanvasElement> | null = null
  private sourceBindingRevision = 0
  private requestRevision = 0
  private releaseSource: (() => void)[] = []
  private sourceSequence: number | null = null
  private sourceGeneration: number | null = null
  private views = new Map<string, ViewRecord>()
  private viewErrors = new Map<string, GradientError>()
  private hostBefore: LabIdentityObservation | null = null
  private hostAfter: LabIdentityObservation | null = null
  private hostRenders = 0
  private hostRendersAtRemoval = 0
  private hostDispatch: HostDispatchRecord | null = null
  private lateFrames = 0
  private lateReady = 0
  private stateRetirements = new Set<Promise<void>>()
  private stateRetirementFailures = new Map<
    Promise<void>,
    (cause: unknown) => void
  >()
  private explicitRetirements = new Set<Promise<void>>()
  private resourceRetirements = new Set<Promise<void>>()
  private hostEnvironment: EnvironmentState = { status: 'disabled' }
  private selection: EnvironmentIntent
  private expectedLayout: ExpectedFrameLayout
  private environmentFailure: EnvironmentState | null = null
  private environmentFailureOwner: object | null = null
  private sourceCompletedFrame: SourceCompletedFrameReceipt | null = null
  private lastNotifiedRevision = -1
  private lastNotifiedReady = false
  constructor(
    readonly element: HTMLElement,
    private props: LabAdapterProps
  ) {
    this.request = props.request
    if (props.request.mode === 'external')
      this.counters.actualRendererCalls = null
    this.elapsedTimeHandler.set(props.request.gradient.onElapsedTimeUpdate)
    this.requests = writable(props.request)
    this.selection = this.environmentSelection(props.request)
    this.expectedLayout = this.requestedFrameLayout(props.request)
    this.gradientRemoved = !props.request.mounted
    this.gradientMounted.set(props.request.mounted)
    this.bindSource()
  }
  identity(value: object | null | undefined): string | null {
    if (!value) return null
    let result = this.identities.get(value)
    if (!result) {
      result = `svelte-${++this.nextIdentity}`
      this.identities.set(value, result)
    }
    return result
  }
  private increment(key: keyof LabCounters) {
    const value = this.counters[key]
    if (value !== null) this.counters[key] = value + 1
  }
  notify = () => {
    const observation = this.observe()
    this.lastNotifiedRevision = observation.revision
    this.lastNotifiedReady = observation.readiness.status === 'final-ready'
    this.props.onObservation(observation)
  }
  error = (error: GradientError) => {
    if (this.request.mode === 'external' && this.retiringLifetimes > 0)
      for (const reject of this.stateRetirementFailures.values()) reject(error)
    this.reportError(error, true)
  }
  private reportError(error: GradientError, current: boolean) {
    if (this.errors.includes(error)) return
    if (current && error.code === 'environment') {
      this.environmentFailure = { status: 'error', error }
      this.environmentFailureOwner = this.current?.token ?? null
    }
    this.errors.push(error)
    if (current) this.final = null
    this.props.onError(error)
    this.notify()
  }
  cameraUpdate = (update: LabCameraUpdate) => {
    this.lastCameraUpdate = update
  }
  /** One listener belongs to one actual Canvas/Source component scope. Its
   * genuine aggregate disposed acknowledgement settles all initialization and
   * retirement observed in that scope; Source absence is never completion.
   */
  stateListener() {
    const scope = {}
    this.currentStateScope = scope
    let observedState: RendererState | undefined
    let pending:
      | {
          promise: Promise<void>
          resolve(): void
          reject(cause: unknown): void
        }
      | undefined
    let retiring = false
    const beginLifetime = () => {
      if (pending) return
      pending = Promise.withResolvers<void>()
      this.stateRetirements.add(pending.promise)
      this.stateRetirementFailures.set(pending.promise, pending.reject)
      void pending.promise.catch(() => {})
    }
    const listener = (state: RendererState) => {
      if (observedState === state) return
      observedState = state
      if (state.status !== 'disposed') beginLifetime()
      const nextRetiring = state.status === 'retiring'
      if (retiring !== nextRetiring) {
        this.retiringLifetimes += nextRetiring ? 1 : -1
        retiring = nextRetiring
      }
      if (state.status === 'disposed' && pending) {
        pending.resolve()
        this.stateRetirements.delete(pending.promise)
        this.stateRetirementFailures.delete(pending.promise)
        pending = undefined
      }
      if (this.currentStateScope !== scope) return
      if (state.status === 'initialized' || state.status === 'ready')
        this.lastUsableState = state
      this.state = state
      if (state.status === 'ready' && this.requestedDisposal) this.lateReady++
      if (
        ['lost', 'error', 'unsupported', 'retiring', 'disposed'].includes(
          state.status
        )
      )
        this.final = null
      this.notify()
    }
    return Object.assign(listener, {
      error: (error: GradientError) => {
        // Root Source/Canvas reports aggregate failure only after its actual
        // retiring phase and all owned native retirement attempts have settled.
        if (retiring) pending?.reject(error)
        this.reportError(error, this.currentStateScope === scope)
      },
    })
  }
  trackRetirement(promise: Promise<void>) {
    this.explicitRetirements.add(promise)
    void promise
      .finally(() => this.explicitRetirements.delete(promise))
      .catch(() => {})
  }
  update(request: LabRequest) {
    if (this.destroyed)
      throw new Error('The Svelte lab adapter has been unmounted.')
    const revision = ++this.requestRevision
    const nextSelection = this.environmentSelection(request)
    if (this.selection.key !== nextSelection.key) {
      this.environmentFailure = null
      this.environmentFailureOwner = null
      if (this.current) this.current.environmentReceipt = null
    }
    // Record new intent/revision before Svelte receives the replacement. Only
    // actual current-scene assignments after this boundary are receipts.
    this.selection = nextSelection
    this.request = request
    this.elapsedTimeHandler.set(request.gradient.onElapsedTimeUpdate)
    this.expectedLayout = this.requestedFrameLayout(request)
    this.final = null
    this.finalRevision = -1
    this.gradientRemoved = !request.mounted
    this.gradientMounted.set(request.mounted)
    this.bindSource()
    if (this.destroyed || this.requestRevision !== revision) return
    this.requests.set(request)
    if (this.destroyed || this.requestRevision !== revision) return
    void tick().then(() => {
      if (!this.destroyed && this.requestRevision === revision)
        this.invalidate()
    })
    this.notify()
  }
  private requestedFrameLayout(request: LabRequest): ExpectedFrameLayout {
    let { width, height, dpr } = request.viewport
    let fov =
      request.mode === 'external'
        ? request.host.camera.fov
        : request.recipe.capture.fov
    if (request.mode === 'source') {
      const source = request.source
      width =
        Number.isFinite(source.width) && source.width > 0
          ? Math.max(1, Math.round(source.width))
          : 1024
      height =
        Number.isFinite(source.height) && source.height > 0
          ? Math.max(1, Math.round(source.height))
          : 1024
      const density =
        Number.isFinite(source.pixelDensity) && source.pixelDensity > 0
          ? Math.min(2, Math.max(0.25, source.pixelDensity))
          : 1
      const limit =
        Number.isFinite(source.maxDimension) && source.maxDimension > 0
          ? Math.min(4096, Math.max(1, Math.round(source.maxDimension)))
          : 2048
      dpr = Math.min(density, limit / width, limit / height)
    } else if (!Number.isFinite(dpr) || dpr <= 0) dpr = 1
    if (
      request.mode !== 'external' &&
      (!Number.isFinite(fov) || fov <= 0 || fov >= 180)
    )
      fov = 45
    return {
      width,
      height,
      dpr,
      fov,
      bufferWidth: width > 0 ? Math.max(1, Math.floor(width * dpr)) : 0,
      bufferHeight: height > 0 ? Math.max(1, Math.floor(height * dpr)) : 0,
    }
  }
  private matchesCurrentLayout(record: RendererRecord): boolean {
    const expected = this.expectedLayout
    const { context } = record
    const size = context.size.current
    const renderer = context.renderer
    const camera = context.camera.current as PerspectiveCamera
    if (
      expected.width <= 0 ||
      expected.height <= 0 ||
      size.width !== expected.width ||
      size.height !== expected.height ||
      renderer.getPixelRatio() !== expected.dpr ||
      renderer.domElement.width !== expected.bufferWidth ||
      renderer.domElement.height !== expected.bufferHeight ||
      (camera.isPerspectiveCamera &&
        (camera.aspect !== expected.width / expected.height ||
          camera.fov !== expected.fov))
    )
      return false
    // ResizeObserver can trail the new DOM layout by one physical submission.
    // Both the actual native size and actual DOM box must converge; intent or
    // a new request revision is not a completed resized frame.
    const box = context.dom.getBoundingClientRect()
    return box.width === expected.width && box.height === expected.height
  }
  private environmentSelection(request: LabRequest): EnvironmentIntent {
    const envBasePath = request.recipe.capture.envBasePath
    if (request.mode === 'external')
      return {
        key: `external:${request.host.environment}:${envBasePath}`,
        lightType: 'external',
        envPreset: request.host.environment,
        envBasePath,
      }
    const settings = resolveGradientSettings(request.gradient)
    return {
      key: `${settings.lightType}:${settings.envPreset}:${envBasePath}`,
      lightType: settings.lightType,
      envPreset: settings.envPreset,
      envBasePath,
    }
  }
  private bindSource() {
    const next =
      this.request.mode === 'source' ? this.request.source.handle : null
    if (next === this.source) return
    const revision = ++this.sourceBindingRevision
    const releases = this.releaseSource
    this.releaseSource = []
    this.source = next
    const live = () =>
      !this.destroyed &&
      this.sourceBindingRevision === revision &&
      this.source === next
    for (const release of releases) release()
    if (!live()) return
    this.viewErrors.clear()
    this.sourceSequence = null
    this.sourceGeneration = null
    for (const view of this.views.values())
      view.observation = {
        ...view.observation,
        copiedReady: false,
        sourceGeneration: null,
        frameSequence: null,
        error: null,
      }
    if (!next) return
    const install = (subscribe: () => () => void) => {
      if (!live()) return false
      const release = subscribe()
      // Initial subscription delivery may replace this binding or unmount it.
      if (!live()) {
        release()
        return false
      }
      this.releaseSource.push(release)
      return true
    }
    if (
      !install(() =>
        next.subscribe(() => {
          if (!live()) return
          if (next.state.status !== 'ready') {
            this.final = null
            for (const view of this.views.values())
              view.observation = { ...view.observation, copiedReady: false }
          }
          this.notify()
        })
      )
    )
      return
    if (
      !install(() =>
        next.subscribeDemand(() => {
          if (live()) this.notify()
        })
      )
    )
      return
    install(() =>
      next.subscribeFrames((frame, token) => {
        if (
          !live() ||
          token.generation !== next.state.generation ||
          next.state.status !== 'ready'
        )
          return
        // Only primitive metadata escapes this synchronous loan, never frame/canvas.
        this.sourceSequence = frame.sequence
        this.sourceGeneration = token.generation
        this.increment('sourcePublications')
        const record = this.current
        if (
          record &&
          record.context.renderer.domElement === frame.canvas &&
          frame.width === record.context.renderer.domElement.width &&
          frame.height === record.context.renderer.domElement.height
        )
          // Core lends this exact selected final output inside renderStage.
          // Commit metadata now; later View/consumer listeners stay in this
          // same synchronous loan. SceneProbe sees no pending work to recount.
          this.complete(record, frame.sequence)
      })
    )
  }
  invalidate() {
    this.current?.context.invalidate()
  }
  private mesh(record = this.current): Mesh | null {
    const object = record?.context.scene.getObjectByName('shadergradient-mesh')
    return object instanceof Mesh ? object : null
  }
  private native(record = this.current): NativeMeasurement | null {
    const mesh = this.mesh(record)
    if (!mesh || Array.isArray(mesh.material)) return null
    const material = mesh.material as MeshPhysicalMaterial
    const values: Record<string, number | number[]> = {}
    const slots: Record<string, string> = {}
    for (const [key, slot] of Object.entries(material.userData)) {
      if (!slot || typeof slot !== 'object' || !('value' in slot)) continue
      const value: unknown = slot.value
      if (typeof value === 'number') values[key] = value
      else if (value instanceof Vector3) values[key] = value.toArray()
      const id = this.identity(slot)
      if (id) slots[key] = id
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
      uniforms: values,
      uniformSlots: slots,
      geometry: {
        type: mesh.geometry.type,
        parameters:
          'parameters' in mesh.geometry ? mesh.geometry.parameters : null,
        positionCount: mesh.geometry.getAttribute('position')?.count ?? 0,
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
    const { scene, renderer, camera } = record.context
    const mesh = hostOnly ? null : this.mesh(record)
    const material =
      mesh && !Array.isArray(mesh.material) ? mesh.material : null
    return {
      renderer: this.identity(renderer),
      scene: this.identity(scene),
      camera: this.identity(camera.current),
      environment: this.identity(scene.environment),
      controls: this.identity(this.controls),
      mesh: this.identity(mesh),
      geometry: this.identity(mesh?.geometry),
      material: this.identity(material),
      uniforms: this.identity(material?.userData),
    }
  }
  /** Threlte 8.6.1's existing animation loop calls this public run method.
   * Bracket the entire scheduler, including resize and SDK temporal tasks.
   * The native auto-render task separately identifies caller-selected output.
   */
  observeHostDispatch(context: Context) {
    const dispatch: HostDispatchRecord = {
      context,
      live: true,
      finalTaskDepth: 0,
      record: null,
      nativeOutputDraws: 0,
      callerRenderFunction: this.identity(context.renderer.render),
      backendDrawCalls: null,
      outsideDispatchBackendDrawCalls: null,
      issued: 0,
      activeDispatch: null,
      nativeRenderEntries: 0,
      outsideDispatchRenderEntries: 0,
      completedFrames: 0,
      lastCompletedDispatch: null,
    }
    this.hostDispatch = dispatch
    const scheduler = context.scheduler
    const run = scheduler.run
    const runDescriptor = Object.getOwnPropertyDescriptor(scheduler, 'run')
    const observedRun: typeof run = function (this: typeof scheduler, time) {
      if (!dispatch.live) return run.call(this, time)
      const previous = dispatch.activeDispatch
      dispatch.activeDispatch = ++dispatch.issued
      try {
        return run.call(this, time)
      } finally {
        dispatch.activeDispatch = previous
      }
    }
    const task = context.autoRenderTask
    const runTask = task.run
    const taskDescriptor = Object.getOwnPropertyDescriptor(task, 'run')
    const measurement = this
    const observedTask: typeof runTask = function (this: typeof task, delta) {
      if (!dispatch.live) return runTask.call(this, delta)
      const record = dispatch.record
      const token = dispatch.activeDispatch
      const entries = dispatch.nativeRenderEntries
      const draws = dispatch.nativeOutputDraws
      const revision = measurement.request.revision
      const revoked = measurement.requestedDisposal || !record?.attached
      const output =
        context.renderer.getRenderTarget() === null &&
        context.renderer.getOutputRenderTarget() === null
      const layoutMatches =
        record !== null && measurement.matchesCurrentLayout(record)
      dispatch.finalTaskDepth++
      try {
        const result = runTask.call(this, delta)
        if (
          record &&
          token !== null &&
          dispatch.activeDispatch === token &&
          dispatch.nativeRenderEntries > entries &&
          dispatch.nativeOutputDraws > draws &&
          output &&
          context.renderer.getRenderTarget() === null &&
          context.renderer.getOutputRenderTarget() === null &&
          context.renderer.domElement.width > 0 &&
          context.renderer.domElement.height > 0
        ) {
          if (revoked) measurement.lateFrames++
          else {
            // Native caller output has returned successfully, before the SDK's
            // later render-stage publication or SceneProbe.complete listeners.
            dispatch.completedFrames++
            dispatch.lastCompletedDispatch = token
            record.pending = 'direct'
            record.pendingRevision = revision
            record.pendingLayoutMatches = layoutMatches
          }
        }
        return result
      } finally {
        dispatch.finalTaskDepth--
      }
    }
    scheduler.run = observedRun
    task.run = observedTask
    return () => {
      dispatch.live = false
      dispatch.record = null
      if (this.hostDispatch === dispatch) this.hostDispatch = null
      if (scheduler.run === observedRun) {
        if (runDescriptor)
          Object.defineProperty(scheduler, 'run', runDescriptor)
        else Reflect.deleteProperty(scheduler, 'run')
      }
      if (task.run === observedTask) {
        if (taskDescriptor) Object.defineProperty(task, 'run', taskDescriptor)
        else Reflect.deleteProperty(task, 'run')
      }
    }
  }
  private dispatchSnapshot(
    record: RendererRecord | null
  ): LabHostObservation['dispatch'] {
    const dispatch = record?.hostDispatch
    if (!record || !dispatch) return null
    return {
      issued: dispatch.issued,
      activeDispatch: dispatch.activeDispatch,
      nativeRenderEntries: dispatch.nativeRenderEntries,
      nativeRenderEntryScope: 'main-scene-onBeforeRender',
      outsideDispatchRenderEntries: dispatch.outsideDispatchRenderEntries,
      backendDrawCalls: dispatch.backendDrawCalls,
      outsideDispatchBackendDrawCalls: dispatch.outsideDispatchBackendDrawCalls,
      completedFrames: dispatch.completedFrames,
      lastCompletedDispatch: dispatch.lastCompletedDispatch,
      renderFunction: this.identity(record.context.renderer.render),
      callerRenderFunction: dispatch.callerRenderFunction,
    }
  }
  private fog(record: RendererRecord | null): LabHostObservation['fog'] {
    const fog = record?.context.scene.fog
    if (!fog) return null
    return {
      identity: this.identity(fog)!,
      type:
        'isFogExp2' in fog && fog.isFogExp2 === true
          ? 'exp2'
          : 'isFog' in fog && fog.isFog === true
            ? 'linear'
            : 'other',
      color: fog.color?.isColor
        ? [fog.color.r, fog.color.g, fog.color.b]
        : null,
      density: 'density' in fog ? fog.density : null,
      near: 'near' in fog ? fog.near : null,
      far: 'far' in fog ? fog.far : null,
    }
  }
  private camera(record = this.current): LabCameraObservation | null {
    if (!record) return null
    const camera = record.context.camera.current as PerspectiveCamera
    const target =
      this.request.mode === 'external' ? this.controls?.target : null
    return {
      identity: this.identity(camera)!,
      position: camera.position.toArray(),
      target: target ? target.toArray() : null,
      fov: camera.isPerspectiveCamera ? camera.fov : null,
      aspect: camera.isPerspectiveCamera ? camera.aspect : null,
      zoom: camera.zoom,
      near: camera.near,
      far: camera.far,
      projectionMatrix: camera.projectionMatrix.toArray(),
      lastUpdate: this.lastCameraUpdate,
    }
  }
  private environment(): EnvironmentState {
    // External Gradient manages no environment. Host load state is separately
    // observed; never attribute a host texture to SDK HDR ownership.
    if (this.request.mode === 'external')
      return observedEnvironmentStates.disabled
    if (this.environmentFailure) return this.environmentFailure
    const record = this.current
    if (!record) return observedEnvironmentStates.loading
    const scene = record.context.scene
    if (this.selection.lightType === '3d')
      return scene.environment === null && record.nativeLighting
        ? observedEnvironmentStates.disabled
        : observedEnvironmentStates.loading
    const receipt = record.environmentReceipt
    return receipt &&
      receipt.selection === this.selection.key &&
      receipt.texture === scene.environment
      ? observedEnvironmentStates.ready
      : observedEnvironmentStates.loading
  }
  observe(): NativeObservation {
    if (this.terminalObservation) return this.terminalObservation
    const record = this.current
    const renderer = record?.context.renderer
    const native = this.native()
    const resolvedTime =
      typeof native?.uniforms.uTime === 'number' &&
      Number.isFinite(native.uniforms.uTime)
        ? native.uniforms.uTime
        : null
    const environment = this.environment()
    const backend =
      renderer && !record?.retired
        ? (getRendererBackend(renderer) ?? null)
        : 'backend' in this.state
          ? (this.state.backend ?? null)
          : null
    const size =
      record && renderer
        ? {
            width: record.context.size.current.width,
            height: record.context.size.current.height,
            dpr: renderer.getPixelRatio(),
            bufferWidth: renderer.domElement.width,
            bufferHeight: renderer.domElement.height,
          }
        : null
    const source = this.source
    const viewSnapshots =
      this.request.mode === 'source'
        ? this.request.source.views.map((view): LabViewObservation => {
            const actual = this.views.get(view.id)
            return actual
              ? this.viewSnapshot(actual)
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
    const sourceFrame = this.sourceCompletedFrame
    const sourceReady =
      !source ||
      (source.state.status === 'ready' &&
        sourceFrame !== null &&
        sourceFrame.sourceGeneration === source.state.generation &&
        sourceFrame.sourceGeneration === this.sourceGeneration &&
        sourceFrame.sourceSequence === this.sourceSequence &&
        this.final !== null &&
        sourceFrame.rendererGeneration === this.final.generation &&
        sourceFrame.rendererSequence === this.final.sequence &&
        viewSnapshots.every(
          (view) =>
            view.visible === false ||
            (view.size !== null &&
              (view.size.width === 0 ||
                view.size.height === 0 ||
                (view.visible === true &&
                  view.size.bufferWidth > 0 &&
                  view.size.bufferHeight > 0 &&
                  view.copiedReady &&
                  view.sourceGeneration === sourceFrame.sourceGeneration &&
                  view.frameSequence === sourceFrame.sourceSequence)))
        ))
    const validFinal =
      this.final &&
      this.finalRevision === this.request.revision &&
      record !== null &&
      this.matchesCurrentLayout(record) &&
      this.final.width === record.context.renderer.domElement.width &&
      this.final.height === record.context.renderer.domElement.height &&
      !this.gradientRemoved &&
      !this.requestedDisposal &&
      (environment.status === 'ready' || environment.status === 'disabled') &&
      sourceReady
    let readiness: LabObservation['readiness'] = validFinal
      ? {
          status: 'final-ready',
          generation: this.final!.generation,
          sequence: this.final!.sequence,
        }
      : {
          status: 'pending',
          reason: this.gradientRemoved
            ? 'Gradient is unmounted.'
            : 'Waiting for current successful selected final output and fresh visible View copies.',
        }
    if (this.request.mode !== 'source' && this.state.status === 'unsupported')
      readiness = {
        status: 'unavailable',
        reason: this.state.error.message,
        error: this.state.error,
      }
    else if (
      this.request.mode !== 'source' &&
      (this.state.status === 'error' || this.state.status === 'lost')
    )
      readiness = { status: 'failed', error: this.state.error }
    else if (environment.status === 'error')
      readiness = { status: 'failed', error: environment.error }
    const latestError =
      source?.state.status === 'error' ? source.state.error : null
    if (latestError)
      readiness =
        latestError.code === 'unsupported-webgl' ||
        latestError.code === 'unsupported-renderer'
          ? {
              status: 'unavailable',
              reason: latestError.message,
              error: latestError,
            }
          : { status: 'failed', error: latestError }
    const viewError = viewSnapshots.find(
      (view) => view.error && view.visible !== false
    )?.error
    if (viewError) readiness = { status: 'failed', error: viewError }
    if (
      this.request.mode === 'external' &&
      this.hostEnvironment.status === 'error'
    )
      readiness = { status: 'failed', error: this.hostEnvironment.error }
    return {
      contractVersion: 1,
      framework: 'svelte',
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
        evidence: backend
          ? `Initialized public getRendererBackend() = ${backend}; successful output is recorded separately.`
          : null,
      },
      rendererState: this.state,
      backend,
      binding: renderer ? 'common' : null,
      readiness,
      environment,
      size,
      camera: this.camera(),
      identities: this.identitySnapshot(),
      rawElapsed: null,
      resolvedTime,
      counters: { ...this.counters },
      finalFrame: validFinal ? { ...this.final! } : null,
      source: source
        ? {
            state: source.state,
            demand: source.demand,
            producerMounted:
              source.state.status !== 'absent' &&
              source.state.status !== 'disposed',
            hiddenCanvasMounted: !!record?.attached && !record.retired,
            publications: this.counters.sourcePublications,
            views: viewSnapshots,
            completedFrame:
              this.sourceCompletedFrame &&
              this.sourceCompletedFrame.sourceGeneration ===
                source.state.generation &&
              this.final &&
              this.finalRevision === this.request.revision
                ? { ...this.sourceCompletedFrame }
                : null,
          }
        : null,
      host:
        this.request.mode === 'external'
          ? {
              before: this.hostBefore ?? emptyIdentities(),
              current: this.identitySnapshot(record, true),
              afterGradientUnmount: this.hostAfter,
              camera: this.camera(),
              environmentIntensity:
                record?.context.scene.environmentIntensity ?? null,
              outputColorSpace: renderer?.outputColorSpace ?? null,
              toneMapping: renderer?.toneMapping ?? null,
              controlsEnabled: this.controls?.enabled ?? null,
              fog: this.fog(record),
              dispatch: this.dispatchSnapshot(record),
              hostRenderCalls: this.hostRenders,
              rendererDisposeCalls: null,
              hostContinuesAfterGradientUnmount: this.gradientRemoved
                ? this.hostRenders > this.hostRendersAtRemoval
                : null,
              completedFrame:
                record?.hostFrame &&
                record.hostFrameRevision === this.request.revision &&
                this.matchesCurrentLayout(record)
                  ? { ...record.hostFrame }
                  : null,
              frameRevision:
                record?.hostFrame &&
                record.hostFrameRevision === this.request.revision &&
                this.matchesCurrentLayout(record)
                  ? record.hostFrameRevision
                  : null,
            }
          : null,
      disposal: {
        authority: this.request.mode === 'external' ? 'host' : 'canvas',
        requested: this.requestedDisposal,
        settled: this.settled,
        ownedRendererDisposed: this.requestedDisposal
          ? this.state.status === 'deferred'
            ? null
            : this.state.status === 'disposed' &&
              this.stateRetirements.size === 0 &&
              this.explicitRetirements.size === 0
          : null,
        borrowedRendererPreserved:
          this.request.mode === 'external' &&
          this.gradientRemoved &&
          !this.requestedDisposal &&
          record
            ? record.attached &&
              !record.retired &&
              this.hostRenders > this.hostRendersAtRemoval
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
      native,
      hostEnvironment:
        this.request.mode === 'external' ? this.hostEnvironment : null,
      rendererStateScope:
        this.request.mode === 'source'
          ? 'source-all-lifetimes-stream'
          : 'surface-lifecycle',
      environmentEvidence: {
        intent: { ...this.selection },
        assignmentRevision: record?.environmentReceipt?.revision ?? null,
        assignedTexture: this.identity(record?.environmentReceipt?.texture),
        currentTexture: this.identity(record?.context.scene.environment),
        nativeLightingObserved: record?.nativeLighting ?? null,
      },
    }
  }
  attach(context: Context) {
    const record: RendererRecord = {
      context,
      retired: false,
      attached: true,
      generation: this.state.generation,
      sequence: 0,
      pending: null,
      pendingRevision: -1,
      pendingLayoutMatches: false,
      restore: [],
      backendRetirement: null,
      token: {},
      environmentReceipt: null,
      nativeLighting: false,
      listeners: new Set(),
      hostFrame: null,
      hostFrameRevision: -1,
      hostDispatch:
        this.hostDispatch?.context.scheduler === context.scheduler &&
        this.hostDispatch.context.renderer === context.renderer
          ? this.hostDispatch
          : null,
      frame: {
        generation: this.state.generation,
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
    if (this.lastUsableState) {
      this.state = this.lastUsableState
      record.generation = this.lastUsableState.generation
      record.frame.generation = record.generation
    }
    this.records.add(record)
    this.current = record
    if (record.hostDispatch) record.hostDispatch.record = record
    if (this.request.mode === 'external') {
      this.hostBefore = null
      this.hostAfter = null
    }
    const renderer = context.renderer
    const scene = context.scene
    if (this.request.mode !== 'external') this.observeEnvironment(record)
    const observeObject = (object: Object3D) => {
      if ('isAmbientLight' in object && object.isAmbientLight === true)
        record.nativeLighting = true
      if (!(object instanceof Mesh) || object.name !== 'shadergradient-mesh')
        return
      this.resource(object.geometry, 'geometryDisposeCalls')
      if (Array.isArray(object.material)) {
        for (const material of object.material)
          this.resource(material, 'materialDisposeCalls')
      } else this.resource(object.material, 'materialDisposeCalls')
    }
    const scan = () => {
      record.nativeLighting = false
      scene.traverse(observeObject)
    }
    const add = scene.add
    const observedAdd: typeof scene.add = function (
      this: typeof scene,
      ...objects
    ) {
      const result = add.apply(this, objects)
      scan()
      return result
    }
    scene.add = observedAdd
    record.restore.push(() => {
      if (scene.add === observedAdd) scene.add = add
    })
    const measurement = this
    if (this.request.mode === 'external') {
      // Leave the caller's render slot raw for the SDK's borrowed-render lease.
      // r186 invokes Scene hooks with four arguments (the legacy Object3D
      // declaration instead describes six WebGL mesh-hook arguments).
      type NativeSceneBeforeRender = (
        this: Scene,
        renderer: WebGPURenderer,
        scene: Scene,
        camera: Camera,
        target: RenderTarget | null
      ) => void
      const before = scene.onBeforeRender as unknown as NativeSceneBeforeRender
      const descriptor = Object.getOwnPropertyDescriptor(
        scene,
        'onBeforeRender'
      )
      let observingScene = true
      const observedBefore: NativeSceneBeforeRender = function (
        nativeRenderer,
        nativeScene,
        camera,
        target
      ) {
        const dispatch = record.hostDispatch
        if (
          observingScene &&
          this === scene &&
          nativeRenderer === renderer &&
          nativeScene === scene
        ) {
          // These are native MAIN-SCENE hook entries, not API-render counts.
          // Internal QuadMesh/PMREM scene passes are outside this declared scope.
          if (dispatch) {
            dispatch.nativeRenderEntries++
            if (dispatch.activeDispatch === null)
              dispatch.outsideDispatchRenderEntries++
            if (dispatch.finalTaskDepth > 0)
              measurement.increment('selectedDirect')
          }
          scan()
        }
        return before.call(this, nativeRenderer, nativeScene, camera, target)
      }
      const hook = observedBefore as unknown as typeof scene.onBeforeRender
      scene.onBeforeRender = hook
      record.restore.push(() => {
        observingScene = false
        if (scene.onBeforeRender !== hook) return
        if (descriptor)
          Object.defineProperty(scene, 'onBeforeRender', descriptor)
        else Reflect.deleteProperty(scene, 'onBeforeRender')
      })
    } else {
      const render = renderer.render
      const descriptor = Object.getOwnPropertyDescriptor(renderer, 'render')
      let depth = 0
      const observedRender: typeof renderer.render = function (
        this: WebGPURenderer,
        object,
        camera
      ) {
        measurement.increment('actualRendererCalls')
        const defaultOutput = depth === 0 && this.getRenderTarget() === null
        // The public fullscreen QuadMesh is the actual managed grain boundary.
        const path =
          object === scene
            ? 'direct'
            : 'isQuadMesh' in object && object.isQuadMesh === true
              ? 'grain'
              : null
        const revision = measurement.request.revision
        const revokedAtEntry = measurement.requestedDisposal || !record.attached
        const layoutAtEntry =
          defaultOutput &&
          path !== null &&
          measurement.matchesCurrentLayout(record)
        if (defaultOutput && path)
          measurement.increment(
            path === 'grain' ? 'selectedGrain' : 'selectedDirect'
          )
        if (depth === 0) scan()
        depth++
        try {
          const result = render.call(this, object, camera)
          if (
            defaultOutput &&
            path &&
            getRendererBackend(this) &&
            this.getRenderTarget() === null
          ) {
            if (revokedAtEntry) {
              measurement.lateFrames++
              return result
            }
            record.pending = path
            record.pendingRevision = revision
            record.pendingLayoutMatches = layoutAtEntry
          }
          return result
        } finally {
          depth--
        }
      }
      renderer.render = observedRender
      record.restore.push(() => {
        if (renderer.render !== observedRender) return
        if (descriptor) Object.defineProperty(renderer, 'render', descriptor)
        else Reflect.deleteProperty(renderer, 'render')
      })
    }
    const backend = renderer.backend
    // r186's concrete backends expose these public calls, although the base
    // @types/three Backend declaration omits them. Narrow actual runtime seams.
    if ('draw' in backend && typeof backend.draw === 'function') {
      const draw = backend.draw
      const drawDescriptor = Object.getOwnPropertyDescriptor(backend, 'draw')
      let observingDraw = true
      if (record.hostDispatch) {
        record.hostDispatch.backendDrawCalls = 0
        record.hostDispatch.outsideDispatchBackendDrawCalls = 0
      }
      const observedDraw = function (
        this: typeof backend,
        object: unknown,
        info: unknown
      ) {
        if (!observingDraw) return draw.call(this, object, info)
        measurement.increment('actualBackendDrawCalls')
        const output =
          renderer.getRenderTarget() === null &&
          renderer.getOutputRenderTarget() === null
        const draws = renderer.info.render.drawCalls
        const dispatch = record.hostDispatch
        if (dispatch) {
          if (dispatch.backendDrawCalls !== null) dispatch.backendDrawCalls++
          if (
            dispatch.activeDispatch === null &&
            dispatch.outsideDispatchBackendDrawCalls !== null
          )
            dispatch.outsideDispatchBackendDrawCalls++
        }
        const result = draw.call(this, object, info)
        // Backend.draw may early-return without drawing. r186's native render
        // info counts physical draws, including the final color-output quad.
        if (
          record.hostDispatch &&
          output &&
          renderer.getRenderTarget() === null &&
          renderer.getOutputRenderTarget() === null
        )
          record.hostDispatch.nativeOutputDraws += Math.max(
            0,
            renderer.info.render.drawCalls - draws
          )
        return result
      }
      backend.draw = observedDraw
      record.restore.push(() => {
        observingDraw = false
        if (backend.draw !== observedDraw) return
        if (drawDescriptor)
          Object.defineProperty(backend, 'draw', drawDescriptor)
        else Reflect.deleteProperty(backend, 'draw')
      })
    } else this.counters.actualBackendDrawCalls = null
    if ('dispose' in backend && typeof backend.dispose === 'function') {
      const disposeBackend = backend.dispose
      const observedBackendDispose = function (
        this: typeof backend,
        ...args: unknown[]
      ) {
        const result = Reflect.apply(disposeBackend, this, args)
        if (!record.backendRetirement) {
          // Cleanup only: releases retired renderer/canvas probe references.
          // Never a renderer.dispose count or owned-retirement authority.
          record.backendRetirement = Promise.resolve(result).then(() => {
            record.retired = true
            measurement.restore(record)
            measurement.records.delete(record)
            if (measurement.current === record && !record.attached)
              measurement.current = null
          })
          void record.backendRetirement.catch((cause) =>
            measurement.error({
              code: 'renderer',
              message: 'Native backend cleanup failed.',
              cause,
            })
          )
        }
        return result
      }
      backend.dispose = observedBackendDispose
      record.restore.push(() => {
        if (backend.dispose === observedBackendDispose)
          backend.dispose = disposeBackend
      })
    }
    this.element.dispatchEvent(
      new CustomEvent('shadergradient:lab-binding', {
        detail: {
          kind: 'bind',
          token: record.token,
          role: this.request.mode,
          renderer,
          scene,
          camera: () => context.camera.current,
          setElapsedTimeHandler: (
            handler: LabRequest['gradient']['onElapsedTimeUpdate']
          ) => {
            if (!record.attached || record.retired || this.current !== record)
              throw new Error(
                'Cannot bind a callback to a retired native root.'
              )
            this.setElapsedTimeHandler(handler)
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
    this.notify()
    return {
      complete: () => this.complete(record),
      detach: () => {
        record.attached = false
        record.listeners.clear()
        this.element.dispatchEvent(
          new CustomEvent('shadergradient:lab-binding', {
            detail: { kind: 'unbind', token: record.token },
          })
        )
        record.pending = null
        // Keep instance disposal/resource observers until actual retirement.
        // Threlte destruction alone is not renderer retirement evidence.
      },
    }
  }
  private observeEnvironment(record: RendererRecord) {
    const scene = record.context.scene
    const descriptor = Object.getOwnPropertyDescriptor(scene, 'environment')
    if (
      descriptor &&
      (!descriptor.configurable ||
        ('value' in descriptor && !descriptor.writable) ||
        (!('value' in descriptor) && !descriptor.set))
    )
      return
    let value = scene.environment
    const read = (): Texture | null =>
      descriptor?.get ? descriptor.get.call(scene) : value
    const write = (next: Texture | null) => {
      if (descriptor?.set) descriptor.set.call(scene, next)
      else value = next
      const actual = read()
      if (record.attached && this.current === record) {
        record.environmentReceipt = actual
          ? {
              selection: this.selection.key,
              revision: this.request.revision,
              texture: actual,
            }
          : null
        if (actual && this.environmentFailureOwner !== record.token) {
          // A verified current-root HDR assignment recovers a retired root's
          // failure. Ordinary edits or receipts from the failed root do not.
          this.environmentFailure = null
          this.environmentFailureOwner = null
        }
      }
    }
    Object.defineProperty(scene, 'environment', {
      configurable: true,
      enumerable: descriptor?.enumerable ?? true,
      get: read,
      set: write,
    })
    record.restore.push(() => {
      const current = Object.getOwnPropertyDescriptor(scene, 'environment')
      if (current?.get !== read || current?.set !== write) return
      const latest = read()
      if (descriptor && 'value' in descriptor)
        Object.defineProperty(scene, 'environment', {
          ...descriptor,
          value: latest,
        })
      else if (descriptor)
        Object.defineProperty(scene, 'environment', descriptor)
      else {
        Reflect.deleteProperty(scene, 'environment')
        scene.environment = latest
      }
    })
  }
  private resource(
    resource: BufferGeometry | Material,
    key: 'geometryDisposeCalls' | 'materialDisposeCalls'
  ) {
    if (this.observedResources.has(resource)) return
    this.observedResources.add(resource)
    const deferred = Promise.withResolvers<void>()
    this.resourceRetirements.add(deferred.promise)
    const remove = () => {
      resource.removeEventListener('dispose', disposed)
      this.resourceCleanup.delete(remove)
    }
    const disposed = () => {
      this.increment(key)
      this.resourceRetirements.delete(deferred.promise)
      deferred.resolve()
      remove()
    }
    resource.addEventListener('dispose', disposed)
    this.resourceCleanup.add(remove)
  }
  private restore(record: RendererRecord) {
    for (const restore of record.restore.splice(0)) restore()
  }
  private complete(record: RendererRecord, sourceSequence?: number) {
    if (!record.pending || record.retired) return
    const path = record.pending
    record.pending = null
    if (this.requestedDisposal) return
    if (
      !record.attached ||
      this.current !== record ||
      record.pendingRevision !== this.request.revision
    )
      return
    const { renderer, size } = record.context
    if (
      !getRendererBackend(renderer) ||
      renderer.domElement.width <= 0 ||
      renderer.domElement.height <= 0 ||
      size.current.width <= 0 ||
      size.current.height <= 0
    )
      return
    this.increment('completedFinalFrames')
    record.sequence++
    if (this.request.mode === 'external') {
      this.hostRenders++
      if (!this.hostBefore)
        this.hostBefore = this.identitySnapshot(record, true)
      if (this.gradientRemoved && !this.hostAfter)
        this.hostAfter = this.identitySnapshot(record, true)
    }
    // Count the real output above, but never publish/capture the previous
    // ResizeObserver layout as this request's settled final frame.
    if (!record.pendingLayoutMatches || !this.matchesCurrentLayout(record))
      return
    const environment = this.environment()
    const mesh = this.mesh(record)
    if (this.request.mode === 'external') {
      const frame = record.frame
      const material =
        mesh && !Array.isArray(mesh.material) ? mesh.material : null
      const time: unknown = material?.userData.uTime?.value
      frame.generation = record.generation
      frame.sequence = record.sequence
      frame.width = renderer.domElement.width
      frame.height = renderer.domElement.height
      frame.selectedPath = path
      frame.environment = 'disabled'
      frame.resolvedTime =
        typeof time === 'number' && Number.isFinite(time) ? time : null
      record.hostFrame = frame
      record.hostFrameRevision = this.request.revision
    }
    const finalEligible =
      (environment.status === 'disabled' || environment.status === 'ready') &&
      (this.request.mode !== 'external' ||
        this.hostEnvironment.status === 'disabled' ||
        this.hostEnvironment.status === 'ready') &&
      (this.request.mode === 'source'
        ? this.source?.state.status === 'ready' &&
          this.sourceGeneration === this.source.state.generation
        : this.state.status === 'initialized' ||
          this.state.status === 'ready') &&
      !this.gradientRemoved &&
      !!mesh
    if (finalEligible && mesh) {
      const material = Array.isArray(mesh.material) ? null : mesh.material
      const time: unknown = material?.userData.uTime?.value
      const frame = record.frame
      frame.generation = record.generation
      frame.sequence = sourceSequence ?? record.sequence
      frame.width = renderer.domElement.width
      frame.height = renderer.domElement.height
      frame.selectedPath = path
      frame.environment = environment.status as 'disabled' | 'ready'
      frame.resolvedTime =
        typeof time === 'number' && Number.isFinite(time) ? time : null
      this.final = frame
      this.finalRevision = this.request.revision
      if (sourceSequence !== undefined && this.sourceGeneration !== null) {
        this.sourceCompletedFrame ??= {
          sourceGeneration: this.sourceGeneration,
          sourceSequence,
          rendererGeneration: frame.generation,
          rendererSequence: frame.sequence,
        }
        this.sourceCompletedFrame.sourceGeneration = this.sourceGeneration
        this.sourceCompletedFrame.sourceSequence = sourceSequence
        this.sourceCompletedFrame.rendererGeneration = frame.generation
        this.sourceCompletedFrame.rendererSequence = frame.sequence
      }
    }
    this.notifyCompletedReadiness()
    // Host output still completes after Gradient removal, but is never called
    // SDK final-ready. The app-only synchronous loan is delivered only to actual
    // subscribers; no per-frame DOM events, UI loop or retained source canvas.
    if (
      record.listeners.size &&
      this.request.mode !== 'source' &&
      (environment.status === 'disabled' || environment.status === 'ready') &&
      (this.request.mode !== 'external' ||
        this.hostEnvironment.status === 'disabled' ||
        this.hostEnvironment.status === 'ready') &&
      (this.state.status === 'initialized' || this.state.status === 'ready') &&
      (finalEligible || this.request.mode === 'external')
    ) {
      if (!finalEligible) {
        record.frame.generation = record.generation
        record.frame.sequence = record.sequence
        record.frame.width = renderer.domElement.width
        record.frame.height = renderer.domElement.height
        record.frame.selectedPath = path
        record.frame.environment = environment.status as 'disabled' | 'ready'
        record.frame.resolvedTime = null
      }
      for (const listener of record.listeners) listener(record.frame)
    }
  }
  private notifyCompletedReadiness() {
    if (
      !this.final ||
      (this.lastNotifiedRevision === this.request.revision &&
        this.lastNotifiedReady)
    )
      return
    const observation = this.observe()
    const ready = observation.readiness.status === 'final-ready'
    if (
      this.lastNotifiedRevision === observation.revision &&
      ready === this.lastNotifiedReady
    )
      return
    this.lastNotifiedRevision = observation.revision
    this.lastNotifiedReady = ready
    this.props.onObservation(observation)
  }
  viewError(
    id: string,
    error: GradientError,
    handle: GradientSourceHandle<HTMLCanvasElement>
  ) {
    if (handle !== this.source) return
    this.viewErrors.set(id, error)
    const record = this.views.get(id)
    if (record?.source === handle)
      record.observation = { ...record.observation, error, copiedReady: false }
    this.error(error)
  }
  attachView(
    id: string,
    element: HTMLElement,
    canvas: HTMLCanvasElement,
    source: GradientSourceHandle<HTMLCanvasElement>
  ) {
    const context = canvas.getContext('2d')
    if (!context) return () => {}
    const old = this.views.get(id)
    old?.restore()
    const record: ViewRecord = {
      element,
      canvas,
      source,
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
    // Observe only this native View's real 2D context, never a prototype.
    const observedDraw = function (
      this: CanvasRenderingContext2D,
      _image: CanvasImageSource,
      x: number,
      y: number,
      width?: number,
      height?: number,
      _dx?: number,
      _dy?: number,
      _dw?: number,
      _dh?: number
    ) {
      Reflect.apply(draw, this, arguments)
      if (
        arguments.length !== 9 ||
        measurement.source !== record.source ||
        record.source.state.status !== 'ready'
      )
        return
      if (
        typeof width !== 'number' ||
        typeof height !== 'number' ||
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(width) ||
        !Number.isFinite(height)
      )
        return
      measurement.increment('viewCopies')
      if (record.observation.error) measurement.viewErrors.delete(id)
      record.observation.copiedReady = true
      record.observation.error = null
      record.observation.sourceGeneration = measurement.sourceGeneration
      record.observation.frameSequence = measurement.sourceSequence
      crop.x = x
      crop.y = y
      crop.width = width
      crop.height = height
      record.observation.crop = crop
      record.observation.copies = (record.observation.copies ?? 0) + 1
      measurement.notifyCompletedReadiness()
    } as typeof context.drawImage
    const observedClear: typeof context.clearRect = function (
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
    context.drawImage = observedDraw
    context.clearRect = observedClear
    let intersecting: boolean | null =
      typeof IntersectionObserver === 'undefined' ? true : null
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            for (const entry of entries)
              if (entry.target === element) {
                intersecting = entry.isIntersecting
                record.observation = {
                  ...record.observation,
                  visible: intersecting,
                }
                this.notify()
              }
          })
    observer?.observe(element)
    record.restore = () => {
      observer?.disconnect()
      if (context.drawImage === observedDraw) context.drawImage = draw
      if (context.clearRect === observedClear) context.clearRect = clear
    }
    return () => {
      record.restore()
      if (this.views.get(id) === record) this.views.delete(id)
    }
  }
  private viewLayoutMatches(
    record: ViewRecord,
    width: number,
    height: number
  ): boolean {
    if (
      this.request.mode !== 'source' ||
      record.source !== this.request.source.handle
    )
      return false
    const requested = this.request.source.views.find(
      (view) => view.id === record.observation.id
    )
    if (
      !requested ||
      width !== requested.width ||
      height !== requested.height ||
      width <= 0 ||
      height <= 0
    )
      return false
    const density =
      Number.isFinite(requested.pixelDensity) && requested.pixelDensity > 0
        ? Math.min(2, Math.max(0.25, requested.pixelDensity))
        : 1
    const limit =
      Number.isFinite(requested.maxDimension) && requested.maxDimension > 0
        ? Math.min(4096, Math.max(1, Math.round(requested.maxDimension)))
        : 2048
    const dpr = Math.min(density, limit / width, limit / height)
    return (
      record.canvas.width === Math.max(1, Math.floor(width * dpr)) &&
      record.canvas.height === Math.max(1, Math.floor(height * dpr))
    )
  }
  private viewSnapshot(record: ViewRecord): LabViewObservation {
    const rect = record.element.getBoundingClientRect()
    const hasLayout =
      record.element.getClientRects().length > 0 &&
      rect.width > 0 &&
      rect.height > 0
    return {
      ...record.observation,
      copiedReady:
        record.observation.copiedReady &&
        hasLayout &&
        this.viewLayoutMatches(record, rect.width, rect.height),
      visible: hasLayout ? record.observation.visible : false,
      crop: record.observation.crop ? { ...record.observation.crop } : null,
      size: {
        width: hasLayout ? rect.width : 0,
        height: hasLayout ? rect.height : 0,
        dpr: hasLayout ? record.canvas.width / rect.width : 0,
        bufferWidth: record.canvas.width,
        bufferHeight: record.canvas.height,
      },
    }
  }
  removeGradient() {
    this.gradientRemoved = true
    this.hostRendersAtRemoval = this.hostRenders
    this.final = null
    if (this.current && this.request.mode === 'external') {
      this.current.hostFrame = null
      this.current.hostFrameRevision = -1
    }
    this.gradientMounted.set(false)
  }
  beginDisposal() {
    this.destroyed = true
    this.requestRevision += 1
    this.sourceBindingRevision += 1
    this.requestedDisposal = true
    this.final = null
    this.notify()
  }
  setHostEnvironment(state: EnvironmentState) {
    this.hostEnvironment = state
    if (state.status !== 'error') this.environmentFailure = null
  }
  async awaitGradientRetirement(remove: () => void) {
    // Snapshot before the first await. A replacement is a separate lifetime and
    // must not extend this removal's settlement with its future disposal.
    const resources = [...this.resourceRetirements]
    const owned = this.request.mode !== 'external'
    const states = owned ? [...this.stateRetirements] : []
    const explicit = owned ? [...this.explicitRetirements] : []
    const records = owned ? [...this.records] : []
    remove()
    await Promise.all([...resources, ...states, ...explicit])
    await Promise.all(
      records.flatMap((record) =>
        record.backendRetirement ? [record.backendRetirement] : []
      )
    )
  }
  async awaitRetirement() {
    // Each owned component scope settles only from its aggregate disposed or
    // rejects from its root final retirement error. Backend promises release
    // probe refs; the external host also supplies its real owner.dispose promise.
    while (this.stateRetirements.size || this.explicitRetirements.size)
      await Promise.all([
        ...this.stateRetirements,
        ...this.explicitRetirements,
        ...[...this.records].flatMap((record) =>
          record.backendRetirement ? [record.backendRetirement] : []
        ),
      ])
    await Promise.all(
      [...this.records].map(
        (record) => record.backendRetirement ?? Promise.resolve()
      )
    )
    for (const record of this.records) this.restore(record)
    await Promise.all(this.resourceRetirements)
    for (const remove of this.resourceCleanup) remove()
    this.resourceCleanup.clear()
    for (const release of this.releaseSource) release()
    this.releaseSource = []
    for (const view of this.views.values()) view.restore()
    this.settled = true
    this.terminalObservation = this.observe()
    this.notify()
    this.records.clear()
    this.views.clear()
    this.viewErrors.clear()
    this.current = null
    this.controls = null
  }
}

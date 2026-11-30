import { getCurrentScope, nextTick, shallowRef } from 'vue'
import { getRendererBackend } from '@shadergradient/three'
import type {
  CanvasLifecycleContext,
  EnvironmentState,
  GradientError,
  RendererState,
} from '@shadergradient/three'
import type { CompletedFrame, GradientSourceHandle } from '@shadergradient/core'
import type { TresContext } from '@tresjs/core'
import { Mesh, Vector2, Vector3 } from 'three'
import type {
  BufferGeometry,
  Material,
  MeshPhysicalMaterial,
  PerspectiveCamera,
} from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type {
  LabAdapterProps,
  LabCameraObservation,
  LabCameraUpdate,
  LabCounters,
  LabFinalFrameObservation,
  LabIdentityObservation,
  LabObservation,
  LabRequest,
  LabViewObservation,
} from '../contract'

type Mutable<T> = { -readonly [K in keyof T]: T[K] }
type HostDispatch = Mutable<
  NonNullable<NonNullable<LabObservation['host']>['dispatch']>
>
type Source = GradientSourceHandle<HTMLCanvasElement>
interface SourceBinding {
  release: (() => void)[]
}
interface ExpectedLayout {
  width: number
  height: number
  dpr: number
  fov: number
  bufferWidth: number
  bufferHeight: number
  nativeLogicalWidth: number
  nativeLogicalHeight: number
}
interface Receipt {
  sourceGeneration: number
  sourceSequence: number
  rendererGeneration: number
  rendererSequence: number
}
interface NativeMeasurement {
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
interface RecordBinding {
  root: TresContext
  renderer: WebGPURenderer
  lifecycle: CanvasLifecycleContext | null
  environment: EnvironmentState
  attached: boolean
  retired: boolean
  generation: number
  sequence: number
  pending: 'direct' | 'grain' | null
  revision: number
  layoutAtEntry: boolean
  sourceGeneration: number | null
  sourceSequence: number | null
  sourceRevision: number
  frame: Mutable<LabFinalFrameObservation>
  hostFrame: LabFinalFrameObservation | null
  hostRevision: number
  dispatch: HostDispatch | null
  restore: (() => void)[]
  release: (() => void)[]
  token: object
  listeners: Set<(frame: LabFinalFrameObservation) => void>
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
export type VueObservation = LabObservation & {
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
export interface VueLifecycleObserver {
  readonly token: object
  state(state: RendererState): void
  error(error: GradientError): void
  retire(): void
  retirement(): Promise<void> | null
}
const identities = (): LabIdentityObservation => ({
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
const counters = (): Mutable<LabCounters> => ({
  // No public consumer boundary measures SDK ticks, RenderPipeline invocations,
  // dependency RAFs, raw clocks or the renderer owner's underlying disposal.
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
// Managed Canvas, Source and the lab's external host all use this exact
// createRendererOwner quantization, independently of their CSS layout sizes.
const nativeLogicalEdge = (buffer: number, dpr: number) => {
  let logical = buffer / dpr
  if (Math.floor(logical * dpr) < buffer)
    logical += Math.max(Number.MIN_VALUE, logical * Number.EPSILON)
  return logical
}

/** App-local native instrumentation. No SDK state or Source publication is fabricated. */
export class VueLabMeasurement {
  readonly requests
  readonly gradientMounted
  readonly gradientEpoch = shallowRef(0)
  request: LabRequest
  readonly elapsedTimeHandler =
    shallowRef<LabRequest['gradient']['onElapsedTimeUpdate']>()
  readonly elapsedTimeOnceHandler =
    shallowRef<LabRequest['elapsedTimeOnceHandler']>()
  setElapsedTimeHandler = (
    handler: LabRequest['gradient']['onElapsedTimeUpdate']
  ) => {
    if (this.destroyed || this.gradientRemoved)
      throw new Error(
        'Elapsed callback binding requires a live native Gradient.'
      )
    this.elapsedTimeHandler.value = handler
  }
  consumerError = (cause: unknown) =>
    this.props.onConsumerError?.(cause, 'vue-error-captured') ?? false
  private requestToken: object = {}
  gradientRemoved: boolean
  destroyed = false
  controls: OrbitControls | null = null
  private requestedDisposal = false
  private settled = false
  private labels = new WeakMap<object, string>()
  private nextLabel = 0
  private backendDrawAttempted = false
  private current: RecordBinding | null = null
  private records = new Set<RecordBinding>()
  private counts = counters()
  private state: RendererState = { status: 'deferred', generation: 0 }
  private errors: GradientError[] = []
  private localFailure: GradientError | null = null
  private final: LabFinalFrameObservation | null = null
  private finalRevision = -1
  private lastCameraUpdate: LabCameraUpdate | null = null
  private source: Source | null = null
  private sourceBinding: SourceBinding | null = null
  private sourceGeneration: number | null = null
  private sourceSequence: number | null = null
  private sourceReceipt: Receipt | null = null
  private views = new Map<string, ViewBinding>()
  private viewErrors = new Map<string, GradientError>()
  private hostBefore: LabIdentityObservation | null = null
  private hostAfter: LabIdentityObservation | null = null
  private hostRenders = 0
  private hostAtRemoval = 0
  private hostEnvironment: EnvironmentState = disabled
  private lateFrames = 0
  private lateReady = 0
  private observedResources = new WeakSet<object>()
  private observedMeshes = new WeakSet<Mesh>()
  private resources = new Set<Promise<void>>()
  private resourceCleanup = new Set<() => void>()
  private lifetimes = new Set<Promise<void>>()
  private observers = new Set<VueLifecycleObserver>()
  private activeObserver: object | null = null
  private explicitRetirements = new Set<Promise<void>>()
  private lastReady = false
  private lastRevision = -1
  private terminal: VueObservation | null = null
  private expectedLayout: ExpectedLayout

  constructor(
    readonly element: HTMLElement,
    private props: LabAdapterProps
  ) {
    this.request = props.request
    this.elapsedTimeHandler.value = props.request.gradient.onElapsedTimeUpdate
    this.elapsedTimeOnceHandler.value = props.request.elapsedTimeOnceHandler
    this.expectedLayout = this.layout()
    this.requests = shallowRef(props.request)
    this.gradientRemoved = !props.request.mounted
    this.gradientMounted = shallowRef(props.request.mounted)
    this.bindSource()
  }
  identity(value: object | undefined | null): string | null {
    if (!value) return null
    let result = this.labels.get(value)
    if (!result) {
      result = `vue-${++this.nextLabel}`
      this.labels.set(value, result)
    }
    return result
  }
  private increment(key: keyof LabCounters) {
    const value = this.counts[key]
    if (value !== null) this.counts[key] = value + 1
  }
  notify = () => {
    const snapshot = this.observe()
    this.lastReady = snapshot.readiness.status === 'final-ready'
    this.lastRevision = snapshot.revision
    this.props.onObservation(snapshot)
  }
  error = (error: GradientError) => this.reportError(error, true)
  private reportError(error: GradientError, affectsCurrent: boolean) {
    if (this.errors.includes(error)) return
    this.errors.push(error)
    if (affectsCurrent) {
      this.localFailure = error
      this.final = null
    }
    this.props.onError(error)
    this.notify()
  }
  cameraUpdate = (update: LabCameraUpdate) => {
    this.lastCameraUpdate = update
  }

  /** One acknowledgement per SDK component stream, not per initializing owner.
   * Final disposed covers every nested lifetime, including canceled initialization.
   * Obsolete streams still settle their caller, never overwrite a successor.
   */
  lifecycleObserver(): VueLifecycleObserver {
    const token = {}
    this.activeObserver = token
    let retired = false
    let lastState: RendererState = { status: 'deferred', generation: 0 }
    let acknowledgement: {
      promise: Promise<void>
      resolve(): void
      reject(reason: unknown): void
      failed: boolean
    } | null = null
    const observer: VueLifecycleObserver = {
      token,
      state: (state) => {
        lastState = state
        if (
          (state.status === 'initializing' &&
            (!acknowledgement || acknowledgement.failed)) ||
          (state.status === 'retiring' && !acknowledgement)
        ) {
          const deferred = Promise.withResolvers<void>()
          acknowledgement = { ...deferred, failed: false }
          this.lifetimes.add(deferred.promise)
          this.observers.add(observer)
          void deferred.promise.catch(() => {})
        }
        if (state.status === 'disposed' && acknowledgement) {
          acknowledgement.resolve()
          if (!acknowledgement.failed)
            this.lifetimes.delete(acknowledgement.promise)
          acknowledgement = null
          if (retired) this.observers.delete(observer)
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
        this.notify()
      },
      error: (error) => {
        if (acknowledgement && (retired || lastState.status === 'retiring')) {
          acknowledgement.failed = true
          acknowledgement.reject(error)
        }
        // Retired cleanup may report over a healthy successor. Renderer health
        // remains the public current state; that real cleanup error is retained
        // without inventing a failure of the successor's selected output.
        this.reportError(
          error,
          this.activeObserver === token &&
            (retired || !['initialized', 'ready'].includes(lastState.status))
        )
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
    void promise
      .finally(() => this.explicitRetirements.delete(promise))
      .catch(() => {})
  }
  update(request: LabRequest) {
    if (this.destroyed)
      throw new Error('The Vue lab adapter has been unmounted.')
    const token = {}
    this.requestToken = token
    this.request = request
    this.elapsedTimeHandler.value = request.gradient.onElapsedTimeUpdate
    this.elapsedTimeOnceHandler.value = request.elapsedTimeOnceHandler
    this.localFailure = null
    this.expectedLayout = this.layout()
    this.final = null
    this.finalRevision = -1
    this.sourceReceipt = null
    this.gradientRemoved = !request.mounted
    for (const view of this.views.values()) view.observation.copiedReady = false
    this.gradientMounted.value = request.mounted
    if (this.destroyed || this.requestToken !== token) return
    this.bindSource()
    // Initial Source notifications can synchronously replace this request or
    // unmount the adapter. Only the surviving request may reach Vue's props.
    if (this.destroyed || this.requestToken !== token) return
    this.requests.value = request
    if (this.destroyed || this.requestToken !== token) return
    void nextTick().then(() => {
      if (!this.destroyed && this.requestToken === token) this.invalidate()
    })
    this.notify()
  }
  invalidate() {
    if (this.destroyed) return
    const record = this.current
    if (record?.attached) {
      if (record.lifecycle) record.lifecycle.invalidate()
      else record.root.renderer.invalidate()
    }
  }
  private bindSource() {
    const source =
      this.request.mode === 'source' ? this.request.source.handle : null
    if (source === this.source) return
    const previous = this.sourceBinding
    const binding: SourceBinding = { release: [] }
    this.sourceBinding = binding
    this.source = source
    this.sourceGeneration = this.sourceSequence = null
    this.sourceReceipt = null
    this.viewErrors.clear()
    for (const view of this.views.values()) view.observation.copiedReady = false
    // Revoke the old identity before any cleanup or immediate notification.
    // Source identity alone cannot distinguish A -> B -> A reentrancy.
    for (const release of previous?.release ?? []) release()
    const live = () => !this.destroyed && this.sourceBinding === binding
    if (!source || !live()) return
    const install = (release: () => void) => {
      if (!live()) {
        release()
        return false
      }
      binding.release.push(release)
      return true
    }
    if (
      !install(
        source.subscribe((state) => {
          if (!live()) return
          if (state.status !== 'ready') {
            this.final = null
            this.sourceReceipt = null
            for (const view of this.views.values())
              view.observation.copiedReady = false
          }
          this.notify()
        })
      )
    )
      return
    if (
      !install(
        source.subscribeDemand(() => {
          if (live()) this.notify()
        })
      )
    )
      return
    install(
      source.subscribeFrames((frame, token) => {
        if (
          !live() ||
          source.state.status !== 'ready' ||
          source.state.generation !== token.generation
        )
          return
        this.increment('sourcePublications')
        this.sourceGeneration = token.generation
        this.sourceSequence = frame.sequence
        const record = this.current
        // The SDK Source forwards the exact selected native final-output loan.
        // Join it to the independently observed successful renderer call NOW:
        // later native after-render subscribers run after Core's View/consumer
        // callbacks, too late to qualify their same-stack current-frame copies.
        // Only primitive receipts escape this loan.
        if (
          record?.attached &&
          frame.canvas === record.renderer.domElement &&
          frame.width === record.renderer.domElement.width &&
          frame.height === record.renderer.domElement.height &&
          record.lifecycle?.renderer === record.renderer &&
          record.lifecycle.canvas === frame.canvas &&
          record.lifecycle.rendererState.status === 'ready' &&
          record.lifecycle.rendererState.generation === record.generation
        ) {
          record.sourceGeneration = token.generation
          record.sourceSequence = frame.sequence
          record.sourceRevision = this.request.revision
          this.complete(record, frame)
        }
      })
    )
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
    const requestedFov =
      request.mode === 'external'
        ? request.host.camera.fov
        : request.recipe.capture.fov
    const fov =
      Number.isFinite(requestedFov) && requestedFov > 0 && requestedFov < 180
        ? requestedFov
        : 45
    const bufferWidth = width > 0 ? Math.max(1, Math.floor(width * dpr)) : 0
    const bufferHeight = height > 0 ? Math.max(1, Math.floor(height * dpr)) : 0
    return {
      width,
      height,
      dpr,
      fov,
      bufferWidth,
      bufferHeight,
      nativeLogicalWidth: nativeLogicalEdge(bufferWidth, dpr),
      nativeLogicalHeight: nativeLogicalEdge(bufferHeight, dpr),
    }
  }
  private matchesLayout(record: RecordBinding): boolean {
    const expected = this.expectedLayout
    const camera = record.root.camera.activeCamera.value as
      | PerspectiveCamera
      | undefined
    const renderer = record.renderer
    const size = renderer.getSize(this.sizeScratch)
    const box = renderer.domElement.getBoundingClientRect()
    return (
      expected.width > 0 &&
      expected.height > 0 &&
      size.x === expected.nativeLogicalWidth &&
      size.y === expected.nativeLogicalHeight &&
      record.root.sizes.width.value === expected.width &&
      record.root.sizes.height.value === expected.height &&
      renderer.getPixelRatio() === expected.dpr &&
      renderer.domElement.width === expected.bufferWidth &&
      renderer.domElement.height === expected.bufferHeight &&
      box.width === expected.width &&
      box.height === expected.height &&
      !!camera &&
      (!camera.isPerspectiveCamera ||
        (camera.aspect === expected.width / expected.height &&
          camera.fov === expected.fov))
    )
  }
  private sizeScratch = new Vector2()
  private mesh(record = this.current): Mesh | null {
    const object = record?.root.scene.value.getObjectByName(
      'shadergradient-mesh'
    )
    return object instanceof Mesh ? object : null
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
      const id = this.identity(slot)
      if (id) uniformSlots[name] = id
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
  private time(record = this.current): number | null {
    const mesh = this.mesh(record)
    const material =
      mesh && !Array.isArray(mesh.material) ? mesh.material : null
    const value: unknown = material?.userData.uTime?.value
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  }
  private identitySnapshot(
    record = this.current,
    hostOnly = false
  ): LabIdentityObservation {
    if (!record) return identities()
    const mesh = hostOnly ? null : this.mesh(record)
    const material =
      mesh && !Array.isArray(mesh.material) ? mesh.material : null
    return {
      renderer: this.identity(record.renderer),
      scene: this.identity(record.root.scene.value),
      camera: this.identity(record.root.camera.activeCamera.value),
      environment: this.identity(record.root.scene.value.environment),
      controls: this.identity(this.controls ?? record.root.controls.value),
      mesh: this.identity(mesh),
      geometry: this.identity(mesh?.geometry),
      material: this.identity(material),
      uniforms: this.identity(material?.userData),
    }
  }
  private camera(): LabCameraObservation | null {
    const record = this.current
    const camera = record?.root.camera.activeCamera.value as
      | PerspectiveCamera
      | undefined
    if (!camera) return null
    return {
      identity: this.identity(camera)!,
      position: camera.position.toArray(),
      target:
        this.request.mode === 'external' && this.controls
          ? this.controls.target.toArray()
          : null,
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
    return this.request.mode === 'external'
      ? disabled
      : (this.current?.environment ?? loading)
  }
  private fog(): NonNullable<LabObservation['host']>['fog'] {
    const fog = this.current?.root.scene.value.fog
    if (!fog) return null
    return {
      identity: this.identity(fog)!,
      type:
        'isFogExp2' in fog && fog.isFogExp2
          ? 'exp2'
          : 'isFog' in fog && fog.isFog
            ? 'linear'
            : 'other',
      color: fog.color ? [fog.color.r, fog.color.g, fog.color.b] : null,
      density: 'density' in fog ? fog.density : null,
      near: 'near' in fog ? fog.near : null,
      far: 'far' in fog ? fog.far : null,
    }
  }
  observe(): VueObservation {
    if (this.terminal) return this.terminal
    const record = this.current
    const renderer = record?.renderer
    const backend =
      renderer && !record.retired
        ? (getRendererBackend(renderer) ?? null)
        : (this.state.backend ?? null)
    const environment = this.environment()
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
    const source = this.source
    const receipt = this.sourceReceipt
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
        viewSnapshots.every(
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
    const valid =
      !!this.final &&
      this.finalRevision === this.request.revision &&
      !!record &&
      record.attached &&
      this.matchesLayout(record) &&
      !this.gradientRemoved &&
      !this.requestedDisposal &&
      (environment.status === 'disabled' || environment.status === 'ready') &&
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
            : 'Waiting for current native final output, current layout, environment and same-loan visible View copies.',
        }
    const failure =
      source?.state.status === 'error'
        ? source.state.error
        : environment.status === 'error'
          ? environment.error
          : this.request.mode === 'external' &&
              this.hostEnvironment.status === 'error'
            ? this.hostEnvironment.error
            : ['lost', 'error', 'unsupported'].includes(this.state.status)
              ? this.state.error
              : this.localFailure
    if (failure)
      readiness =
        failure.code === 'unsupported-webgl' ||
        failure.code === 'unsupported-renderer'
          ? { status: 'unavailable', reason: failure.message, error: failure }
          : { status: 'failed', error: failure }
    const viewError = viewSnapshots.find(
      (view) => view.visible !== false && view.error
    )?.error
    if (viewError) readiness = { status: 'failed', error: viewError }
    // FrameSize reports measured CSS layout, not the owner's raster-quantized
    // renderer.getSize() quotient; matchesLayout checks both independently.
    const size = renderer ? renderer.domElement.getBoundingClientRect() : null
    const hostFrameValid =
      !!record?.hostFrame &&
      record.hostRevision === this.request.revision &&
      this.matchesLayout(record)
    return {
      contractVersion: 1,
      framework: 'vue',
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
          ? `Public getRendererBackend() observed ${backend}; GPU execution class, clocks and dependency RAF counts are unmeasured.`
          : null,
      },
      rendererState: this.state,
      backend,
      binding: renderer ? 'common' : null,
      readiness,
      environment,
      size:
        size && renderer
          ? {
              width: size.width,
              height: size.height,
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
            views: viewSnapshots,
            completedFrame: valid && receipt ? { ...receipt } : null,
          }
        : null,
      host:
        this.request.mode === 'external'
          ? {
              before: this.hostBefore ?? identities(),
              current: this.identitySnapshot(record, true),
              afterGradientUnmount: this.hostAfter,
              camera: this.camera(),
              environmentIntensity:
                record?.root.scene.value.environmentIntensity ?? null,
              outputColorSpace: renderer?.outputColorSpace ?? null,
              toneMapping: renderer?.toneMapping ?? null,
              controlsEnabled: this.controls?.enabled ?? null,
              fog: this.fog(),
              hostRenderCalls: this.hostRenders,
              dispatch: record?.dispatch
                ? {
                    ...record.dispatch,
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

  /** Tres 5.10's public hooks bracket its existing native cycle, before the SDK
   * registers temporal work. Keep the final hook last as descendants subscribe.
   * A synchronous subscriber failure retires the token in its own finally path.
   */
  private instrumentHostDispatch(record: RecordBinding) {
    const manager = record.root.renderer
    const loop = manager.loop
    const hostScope = getCurrentScope()
    if (!hostScope) throw new Error('Host dispatch requires a Vue owner scope')
    const dispatch: HostDispatch = {
      issued: 0,
      activeDispatch: null,
      nativeRenderEntries: 0,
      outsideDispatchRenderEntries: 0,
      completedFrames: 0,
      lastCompletedDispatch: null,
      renderFunction: null,
      backendDrawCalls: null,
      outsideDispatchBackendDrawCalls: null,
      nativeRenderEntryScope: 'main-scene-onBeforeRender',
      callerRenderFunction: this.identity(manager.instance.render),
    }
    const before = loop.onBeforeLoop
    const after = loop.onLoop
    const rendered = manager.onRender
    const beforeDescriptor = Object.getOwnPropertyDescriptor(
      loop,
      'onBeforeLoop'
    )
    const afterDescriptor = Object.getOwnPropertyDescriptor(loop, 'onLoop')
    const renderedDescriptor = Object.getOwnPropertyDescriptor(
      manager,
      'onRender'
    )
    const begin = before(() => {
      dispatch.activeDispatch = ++dispatch.issued
    })
    const finish = () => {
      try {
        record.pending = null
      } finally {
        dispatch.activeDispatch = null
      }
    }
    // Reordering from a subscriber's SDK scope must not transfer ownership.
    const registerFinish = () => {
      const subscription = hostScope.run(() => after(finish))
      if (!subscription)
        throw new Error('Cannot observe a retired host dispatch')
      return subscription
    }
    let end = registerFinish()
    const measuredBefore: typeof before = (callback) =>
      before((context) => {
        let returned = false
        try {
          const result = callback(context)
          returned = true
          return result
        } finally {
          if (!returned) dispatch.activeDispatch = null
        }
      })
    const measuredAfter: typeof after = (callback) => {
      end.off()
      const subscription = after((context) => {
        let returned = false
        try {
          const result = callback(context)
          returned = true
          return result
        } finally {
          if (!returned) dispatch.activeDispatch = null
        }
      })
      end = registerFinish()
      return subscription
    }
    const measuredRendered: typeof rendered = (callback) =>
      rendered((renderer) => {
        let returned = false
        try {
          const result = callback(renderer)
          returned = true
          return result
        } finally {
          if (!returned) dispatch.activeDispatch = null
        }
      })
    loop.onBeforeLoop = measuredBefore
    loop.onLoop = measuredAfter
    manager.onRender = measuredRendered
    record.dispatch = dispatch
    // Tres does not expose its enclosing cycle callback. An uncaught native
    // pre-hook failure reaches this real browser boundary after unwinding.
    const view = this.element.ownerDocument.defaultView
    const uncaught = () => {
      try {
        record.pending = null
      } finally {
        dispatch.activeDispatch = null
      }
    }
    view?.addEventListener('error', uncaught)
    record.release.push(() => {
      begin.off()
      end.off()
      view?.removeEventListener('error', uncaught)
      dispatch.activeDispatch = null
      if (loop.onBeforeLoop === measuredBefore) {
        if (beforeDescriptor)
          Object.defineProperty(loop, 'onBeforeLoop', beforeDescriptor)
        else Reflect.deleteProperty(loop, 'onBeforeLoop')
      }
      if (loop.onLoop === measuredAfter) {
        if (afterDescriptor)
          Object.defineProperty(loop, 'onLoop', afterDescriptor)
        else Reflect.deleteProperty(loop, 'onLoop')
      }
      if (manager.onRender === measuredRendered) {
        if (renderedDescriptor)
          Object.defineProperty(manager, 'onRender', renderedDescriptor)
        else Reflect.deleteProperty(manager, 'onRender')
      }
    })
  }
  attach(
    root: TresContext,
    lifecycle: CanvasLifecycleContext | null,
    hostGeneration?: number,
    reportHostRenderError?: (error: GradientError) => void
  ) {
    const renderer = root.renderer.instance as WebGPURenderer
    const generation =
      lifecycle?.rendererState.generation ??
      hostGeneration ??
      this.state.generation
    const record: RecordBinding = {
      root,
      renderer,
      lifecycle,
      generation,
      sequence: 0,
      environment: lifecycle?.environmentState ?? disabled,
      attached: true,
      retired: false,
      pending: null,
      revision: -1,
      layoutAtEntry: false,
      hostFrame: null,
      hostRevision: -1,
      dispatch: null,
      sourceGeneration: null,
      sourceSequence: null,
      sourceRevision: -1,
      restore: [],
      release: [],
      token: {},
      listeners: new Set(),
      disposal: null,
      frame: {
        generation,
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
    if (this.request.mode === 'external') {
      this.hostBefore = this.hostAfter = null
      this.instrumentHostDispatch(record)
    }
    if (lifecycle) {
      this.state = lifecycle.rendererState
      record.release.push(
        lifecycle.subscribeEnvironment((state) => {
          record.environment = state
          if (this.current === record && record.attached) {
            if (state.status !== 'ready' && state.status !== 'disabled')
              this.final = null
            this.notify()
          }
        })
      )
      record.release.push(
        lifecycle.subscribeAfterRender((frame) => this.complete(record, frame))
      )
    }
    const scene = root.scene.value
    const scan = () =>
      scene.traverse((object) => {
        if (!(object instanceof Mesh) || object.name !== 'shadergradient-mesh')
          return
        this.resource(object.geometry, 'geometryDisposeCalls')
        if (Array.isArray(object.material))
          for (const material of object.material)
            this.resource(material, 'materialDisposeCalls')
        else this.resource(object.material, 'materialDisposeCalls')
        if (this.observedMeshes.has(object)) return
        this.observedMeshes.add(object)
        // Observe immediate public replacements as well as rendered resources:
        // update → unmount in one turn still owes their real dispose events.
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
    const add = scene.add
    const measuredAdd: typeof scene.add = function (
      this: typeof scene,
      ...objects
    ) {
      const result = add.apply(this, objects)
      scan()
      return result
    }
    scene.add = measuredAdd
    record.restore.push(() => {
      if (scene.add === measuredAdd) scene.add = add
    })
    const measurement = this
    let canvasDraws = 0
    let entryDispatch: number | null = null
    let entryRevision = -1
    let entryCanvasDraws = 0
    let entryLayout = false
    let sceneCompleted = false
    let directOutput = false
    if (!record.dispatch) {
      // Leave the SDK's public render lease intact. Three 0.186.1 delegates
      // synchronously here; its inner `false` calls are stock output conversion.
      const native = renderer as WebGPURenderer & {
        _renderScene(
          ...args: [
            ...Parameters<WebGPURenderer['render']>,
            useFrameBufferTarget?: boolean,
          ]
        ): unknown
      }
      const render = native._renderScene
      const renderDescriptor = Object.getOwnPropertyDescriptor(
        native,
        '_renderScene'
      )
      let depth = 0
      const measuredRender: typeof render = function (
        this: WebGPURenderer,
        object,
        _camera,
        useFrameBufferTarget
      ) {
        if (useFrameBufferTarget === false)
          return Reflect.apply(render, this, arguments)
        measurement.increment('actualRendererCalls')
        const output = depth === 0 && this.getRenderTarget() === null
        const path =
          object === scene
            ? 'direct'
            : 'isQuadMesh' in object && object.isQuadMesh === true
              ? 'grain'
              : null
        const revision = measurement.request.revision
        const revoked = measurement.requestedDisposal || !record.attached
        if (output && path && measurement.request.mode === 'source') {
          // Revoke the old receipt before the new physical output. If an earlier
          // Core consumer throws, no stale ready/copy can attest the new raster.
          measurement.final = null
          measurement.sourceReceipt = null
        }
        const layout =
          output && path !== null && measurement.matchesLayout(record)
        if (output && path)
          measurement.increment(
            path === 'direct' ? 'selectedDirect' : 'selectedGrain'
          )
        depth++
        try {
          const result = Reflect.apply(render, this, arguments)
          if (
            output &&
            path &&
            getRendererBackend(this) &&
            this.getRenderTarget() === null
          ) {
            if (revoked) measurement.lateFrames++
            else {
              record.pending = path
              record.revision = revision
              record.layoutAtEntry = layout
            }
          }
          return result
        } catch (cause) {
          reportHostRenderError?.({
            code: 'renderer',
            message: 'The native host render failed.',
            cause,
          })
          throw cause
        } finally {
          depth--
        }
      }
      native._renderScene = measuredRender
      record.restore.push(() => {
        if (native._renderScene === measuredRender) {
          if (renderDescriptor)
            Object.defineProperty(native, '_renderScene', renderDescriptor)
          else Reflect.deleteProperty(native, '_renderScene')
        }
      })
    } else {
      // The SDK's borrowed native-render lease requires the untouched render
      // slot. Observe the real main scene body instead, without interposing it.
      this.counts.actualRendererCalls = null
      const before = scene.onBeforeRender
      const after = scene.onAfterRender
      const beforeDescriptor = Object.getOwnPropertyDescriptor(
        scene,
        'onBeforeRender'
      )
      const afterDescriptor = Object.getOwnPropertyDescriptor(
        scene,
        'onAfterRender'
      )
      const measuredBefore: typeof before = function (
        this: typeof scene,
        nativeRenderer,
        nativeScene,
        nativeCamera,
        target,
        material,
        group
      ) {
        const dispatch = record.dispatch!
        const selected =
          (nativeRenderer as unknown) === renderer &&
          nativeScene === scene &&
          nativeCamera === root.camera.activeCamera.value
        if (selected) {
          dispatch.nativeRenderEntries++
          if (dispatch.activeDispatch === null)
            dispatch.outsideDispatchRenderEntries++
          entryDispatch = dispatch.activeDispatch
          entryRevision = measurement.request.revision
          entryCanvasDraws = canvasDraws
          entryLayout = measurement.matchesLayout(record)
          sceneCompleted = false
        }
        let returned = false
        try {
          const result =
            arguments.length === 4
              ? Function.prototype.call.call(
                  before,
                  this,
                  nativeRenderer,
                  nativeScene,
                  nativeCamera,
                  target
                )
              : before.call(
                  this,
                  nativeRenderer,
                  nativeScene,
                  nativeCamera,
                  target,
                  material,
                  group
                )
          returned = true
          return result
        } finally {
          if (!returned) dispatch.activeDispatch = null
        }
      }
      const measuredAfter: typeof after = function (
        this: typeof scene,
        nativeRenderer,
        nativeScene,
        nativeCamera,
        target,
        material,
        group
      ) {
        if (
          (nativeRenderer as unknown) === renderer &&
          nativeScene === scene &&
          nativeCamera === root.camera.activeCamera.value
        ) {
          sceneCompleted = true
          directOutput =
            renderer.getRenderTarget() === null &&
            renderer.getOutputRenderTarget() === null
        }
        let returned = false
        try {
          const result =
            arguments.length === 4
              ? Function.prototype.call.call(
                  after,
                  this,
                  nativeRenderer,
                  nativeScene,
                  nativeCamera,
                  target
                )
              : after.call(
                  this,
                  nativeRenderer,
                  nativeScene,
                  nativeCamera,
                  target,
                  material,
                  group
                )
          returned = true
          return result
        } finally {
          if (!returned) record.dispatch!.activeDispatch = null
        }
      }
      scene.onBeforeRender = measuredBefore
      scene.onAfterRender = measuredAfter
      record.restore.push(() => {
        if (scene.onBeforeRender === measuredBefore) {
          if (beforeDescriptor)
            Object.defineProperty(scene, 'onBeforeRender', beforeDescriptor)
          else Reflect.deleteProperty(scene, 'onBeforeRender')
        }
        if (scene.onAfterRender === measuredAfter) {
          if (afterDescriptor)
            Object.defineProperty(scene, 'onAfterRender', afterDescriptor)
          else Reflect.deleteProperty(scene, 'onAfterRender')
        }
      })
    }
    const backend = renderer.backend
    if ('draw' in backend && typeof backend.draw === 'function') {
      if (!this.backendDrawAttempted) this.counts.actualBackendDrawCalls = 0
      const draw = backend.draw
      if (record.dispatch) {
        record.dispatch.backendDrawCalls = 0
        record.dispatch.outsideDispatchBackendDrawCalls = 0
      }
      const drawDescriptor = Object.getOwnPropertyDescriptor(backend, 'draw')
      const measuredDraw = function (
        this: typeof backend,
        renderObject: unknown,
        info: unknown
      ) {
        measurement.increment('actualBackendDrawCalls')
        const dispatch = record.dispatch
        if (dispatch && dispatch.backendDrawCalls !== null) {
          dispatch.backendDrawCalls++
          if (
            dispatch.activeDispatch === null &&
            dispatch.outsideDispatchBackendDrawCalls !== null
          )
            dispatch.outsideDispatchBackendDrawCalls++
        }
        const physicalDraws = renderer.info.render.drawCalls
        let returned = false
        let result: unknown
        try {
          result = draw.call(this, renderObject, info)
          returned = true
        } finally {
          if (!returned && record.dispatch)
            record.dispatch.activeDispatch = null
        }
        if (renderer.info.render.drawCalls > physicalDraws) {
          if (
            renderObject !== null &&
            typeof renderObject === 'object' &&
            'context' in renderObject &&
            renderObject.context !== null &&
            typeof renderObject.context === 'object' &&
            'renderTarget' in renderObject.context &&
            renderObject.context.renderTarget === null
          )
            canvasDraws++
        }
        return result
      }
      backend.draw = measuredDraw
      record.restore.push(() => {
        if (backend.draw === measuredDraw) {
          if (drawDescriptor)
            Object.defineProperty(backend, 'draw', drawDescriptor)
          else Reflect.deleteProperty(backend, 'draw')
        }
      })
    } else this.counts.actualBackendDrawCalls = null
    this.backendDrawAttempted = true
    if (
      record.dispatch &&
      'finishRender' in backend &&
      typeof backend.finishRender === 'function'
    ) {
      const finish = backend.finishRender
      const descriptor = Object.getOwnPropertyDescriptor(
        backend,
        'finishRender'
      )
      const measuredFinish = function (this: typeof backend, context: unknown) {
        let returned = false
        try {
          const result = finish.call(this, context)
          returned = true
          return result
        } finally {
          if (!returned) record.dispatch!.activeDispatch = null
        }
      }
      backend.finishRender = measuredFinish
      record.restore.push(() => {
        if (backend.finishRender === measuredFinish) {
          if (descriptor)
            Object.defineProperty(backend, 'finishRender', descriptor)
          else Reflect.deleteProperty(backend, 'finishRender')
        }
      })
    }
    if (!lifecycle) {
      const subscription = root.renderer.onRender(() => {
        const dispatch = record.dispatch!
        if (
          dispatch.activeDispatch !== null &&
          entryDispatch === dispatch.activeDispatch &&
          entryRevision === this.request.revision &&
          sceneCompleted &&
          canvasDraws > entryCanvasDraws &&
          getRendererBackend(renderer) &&
          renderer.getRenderTarget() === null &&
          renderer.getOutputRenderTarget() === null &&
          renderer.domElement.width > 0 &&
          renderer.domElement.height > 0 &&
          record.attached &&
          !record.retired &&
          !this.requestedDisposal
        ) {
          dispatch.completedFrames++
          dispatch.lastCompletedDispatch = dispatch.activeDispatch
          record.pending = directOutput ? 'direct' : 'grain'
          record.revision = entryRevision
          record.layoutAtEntry = entryLayout
          this.increment(directOutput ? 'selectedDirect' : 'selectedGrain')
        }
        this.complete(record)
      })
      record.release.push(subscription.off)
    }
    // Observe the public Canvas-owned disposal gate, never call it or own disposal.
    // Terminal Canvas state (or the explicit host owner) remains settlement authority.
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
          if (!record.attached && measurement.current === record)
            measurement.current = null
        })
        // Observe rejection without replacing it; terminal/root SDK callbacks
        // report the original error and retirement awaits this same promise.
        void record.disposal.catch(() => {})
      }
      return result
    }
    renderer.dispose = measuredDispose
    record.restore.push(() => {
      if (renderer.dispose === measuredDispose) renderer.dispose = dispose
    })
    this.element.dispatchEvent(
      new CustomEvent('shadergradient:lab-binding', {
        detail: {
          kind: 'bind',
          token: record.token,
          role: this.request.mode,
          renderer,
          scene,
          camera: () => root.camera.activeCamera.value,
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
    return () => {
      record.attached = false
      record.pending = null
      record.listeners.clear()
      for (const release of record.release.splice(0)) release()
      this.element.dispatchEvent(
        new CustomEvent('shadergradient:lab-binding', {
          detail: { kind: 'unbind', token: record.token },
        })
      )
    }
  }
  private resource(
    resource: BufferGeometry | Material,
    key: 'geometryDisposeCalls' | 'materialDisposeCalls'
  ) {
    if (this.observedResources.has(resource)) return
    this.observedResources.add(resource)
    const deferred = Promise.withResolvers<void>()
    this.resources.add(deferred.promise)
    const remove = () => {
      resource.removeEventListener('dispose', disposed)
      this.resourceCleanup.delete(remove)
    }
    const disposed = () => {
      this.increment(key)
      this.resources.delete(deferred.promise)
      deferred.resolve()
      remove()
    }
    resource.addEventListener('dispose', disposed)
    this.resourceCleanup.add(remove)
  }
  private restore(record: RecordBinding) {
    for (const release of record.restore.splice(0)) release()
  }
  private complete(
    record: RecordBinding,
    frame?: CompletedFrame<HTMLCanvasElement>
  ) {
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
    if (this.request.mode === 'external') {
      this.hostRenders++
    }
    if (!record.layoutAtEntry || !this.matchesLayout(record)) return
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
    if (this.request.mode === 'external' && hostReady) {
      this.hostBefore ??= this.identitySnapshot(record, true)
      if (this.gradientRemoved)
        this.hostAfter ??= this.identitySnapshot(record, true)
      record.hostFrame = output
      record.hostRevision = this.request.revision
    }
    const eligible =
      environmentReady &&
      hostReady &&
      !!this.mesh(record) &&
      !this.gradientRemoved &&
      (this.request.mode === 'source'
        ? this.source?.state.status === 'ready' &&
          this.sourceGeneration === this.source.state.generation &&
          record.sourceGeneration === this.sourceGeneration &&
          record.sourceSequence === this.sourceSequence &&
          record.sourceRevision === this.request.revision &&
          frame?.canvas === renderer.domElement &&
          frame.sequence === record.sourceSequence
        : ['initialized', 'ready'].includes(this.state.status))
    if (eligible) {
      this.localFailure = null
      this.final = output
      this.finalRevision = this.request.revision
      if (
        this.request.mode === 'source' &&
        this.sourceGeneration !== null &&
        this.sourceSequence !== null
      ) {
        this.sourceReceipt ??= {
          sourceGeneration: 0,
          sourceSequence: 0,
          rendererGeneration: 0,
          rendererSequence: 0,
        }
        this.sourceReceipt.sourceGeneration = this.sourceGeneration
        this.sourceReceipt.sourceSequence = this.sourceSequence
        this.sourceReceipt.rendererGeneration = output.generation
        this.sourceReceipt.rendererSequence = output.sequence
      }
      this.notifyReady()
    }
    // This app-only final-output loan stays synchronous, including external host
    // frames after Gradient removal. It never upgrades the SDK's unknown host readiness.
    if (
      record.listeners.size &&
      this.request.mode !== 'source' &&
      environmentReady &&
      hostReady &&
      ['initialized', 'ready'].includes(this.state.status) &&
      (eligible || this.request.mode === 'external')
    )
      for (const listener of record.listeners) listener(output)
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
    this.props.onObservation(snapshot)
  }
  viewError(id: string, error: GradientError, source: Source) {
    if (source !== this.source) return
    this.viewErrors.set(id, error)
    const record = this.views.get(id)
    if (record) {
      record.observation.error = error
      record.observation.copiedReady = false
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
    context.drawImage = measuredDraw
    context.clearRect = measuredClear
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
      if (context.drawImage === measuredDraw) context.drawImage = draw
      if (context.clearRect === measuredClear) context.clearRect = clear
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
    this.gradientRemoved = true
    this.hostAtRemoval = this.hostRenders
    this.final = null
    this.sourceReceipt = null
    if (this.current && this.request.mode === 'external') {
      this.current.hostFrame = null
      this.current.hostRevision = -1
    }
    // Vue batches prop edits. A removal immediately followed by replacement
    // must still retire the old subtree rather than coalescing false → true.
    this.gradientEpoch.value++
    this.gradientMounted.value = false
    this.notify()
  }
  setHostEnvironment(state: EnvironmentState) {
    this.hostEnvironment = state
    if (state.status !== 'disabled' && state.status !== 'ready')
      this.final = null
    this.notify()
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
    records: readonly RecordBinding[]
  ) {
    // A rejected aggregate must not skip other genuine native attempts. Retain
    // the first original rejection, never wrap it or turn failure into disposed.
    const states = await Promise.allSettled([...acknowledgements, ...explicit])
    const native = await Promise.allSettled(
      records.flatMap((record) => (record.disposal ? [record.disposal] : []))
    )
    // Dispose-event receipts are not promises for a failed cleanup attempt.
    // After a genuine aggregate rejection they may never fire; do not strand
    // rejection behind them. All known native disposal promises above settle.
    const failed =
      states.some((result) => result.status === 'rejected') ||
      native.some((result) => result.status === 'rejected')
    const released = failed ? [] : await Promise.allSettled(resources)
    return [...states, ...native, ...released]
  }
  async awaitGradientRetirement(remove: () => void) {
    const resources = [...this.resources]
    const owned = this.request.mode !== 'external'
    const observers = owned ? [...this.observers] : []
    const previousAcknowledgements = owned ? [...this.lifetimes] : []
    const explicit = owned ? [...this.explicitRetirements] : []
    const records = owned ? [...this.records] : []
    remove()
    // Native removal can start a deferred owner's real retiring phase. Capture
    // its acknowledgement after Vue applies removal, but only from the scoped
    // observers captured above, never from a concurrently mounted successor.
    await nextTick()
    const acknowledgements = new Set(previousAcknowledgements)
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
    const failed = results.find((result) => result.status === 'rejected')
    if (failed) throw failed.reason
  }
  async awaitRetirement() {
    await nextTick()
    const results = await this.retirementResults(
      [...this.lifetimes],
      [...this.explicitRetirements],
      [...this.resources],
      [...this.records]
    )
    const failed = results.find((result) => result.status === 'rejected')
    for (const record of this.records) this.restore(record)
    for (const remove of this.resourceCleanup) remove()
    this.resourceCleanup.clear()
    const binding = this.sourceBinding
    this.sourceBinding = null
    for (const release of binding?.release ?? []) release()
    for (const view of this.views.values()) view.restore()
    this.settled = !failed
    this.terminal = this.observe()
    this.notify()
    this.records.clear()
    this.views.clear()
    this.observers.clear()
    this.current = null
    this.controls = null
    if (failed) throw failed.reason
  }
}

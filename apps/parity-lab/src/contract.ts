import type {
  EnvironmentPreset,
  ExternalSettingsInput,
  FrameLease,
  GradientSettingsInput,
  GradientType,
  GradientSourceHandle,
  PresetName,
  ResolvedExternalSettings,
  ResolvedGradientSettings,
  ShaderName,
  SourceDemand,
  SourceState,
} from '@shadergradient/core'
import type {
  BackendPreference,
  EnvironmentState,
  FrameSize,
  GradientError,
  RendererBackend,
  RendererState,
} from '@shadergradient/three'

/** M1.7 revision 1. These are lab interfaces, not new SDK component props.
 * All native adapter modules export `mountAdapter: MountLabAdapter`.
 * React uses createRoot/Fiber, Svelte mount/Threlte, Vue createApp/Tres.
 * Import only public SDK entries: React/Vue /webgpu, Svelte root.
 * No HTML shell or component implementation is supplied by this contract.
 */
export const labContractVersion = 1 as const
export const labFrameworks = ['react', 'svelte', 'vue'] as const
export type LabFramework = (typeof labFrameworks)[number]
export type LabIdentity = string
export type LabVector3 = readonly [number, number, number]
export type LabCameraUpdate = {
  cAzimuthAngle: number
  cPolarAngle: number
} & (
  | { cDistance: number; cameraZoom?: never }
  | { cameraZoom: number; cDistance?: never }
  | { cDistance?: never; cameraZoom?: never }
)

export interface LabViewport {
  readonly width: number
  readonly height: number
  readonly dpr: number
}
export interface LabColorPolicy {
  readonly workingColorSpace: 'srgb-linear'
  readonly rendererOutputColorSpace: 'srgb-linear'
  readonly toneMapping: 'none'
  readonly toneMappingExposure: 1
  readonly finalOutputConversion: 'single-engine-output-stage'
  readonly captureEncoding: 'srgb'
  readonly scalarPalette: 'authored-encoded-rgb'
  readonly glassTint: 'linear-srgb'
}
export interface LabBackdropObject {
  readonly id: string
  readonly geometry: 'plane' | 'box'
  readonly size: LabVector3
  readonly position: LabVector3
  readonly color: string
  readonly material: 'MeshBasicMaterial'
  readonly opaque: true
}
export interface LabSceneRecipe {
  readonly background: string
  readonly opaqueBackdrop: readonly LabBackdropObject[]
  readonly fog: null
}
export interface LabCaptureRecipe {
  readonly elapsed: number
  readonly viewport: LabViewport
  readonly fov: number
  readonly active: false
  readonly respectReducedMotion: false
  readonly lazyLoad: false
  readonly color: LabColorPolicy
  readonly envBasePath: string
  readonly environmentFiles: Readonly<Record<EnvironmentPreset, string>>
  readonly scene: LabSceneRecipe
}
export interface LabGeometryRecipe {
  readonly kind: 'PlaneGeometry' | 'IcosahedronGeometry'
  readonly args: readonly number[]
}
export interface LabRecipe {
  readonly id: string
  readonly kind: 'core-preset' | 'shader-geometry'
  readonly label: string
  readonly preset: PresetName | null
  readonly shader: ShaderName
  readonly type: GradientType
  /** Pure resolver result of public preset props; never includes tool metadata. */
  readonly authoredSettings: ResolvedGradientSettings
  /** Fixed-phase projection, separately labeled rather than called authored. */
  readonly settings: ResolvedGradientSettings
  readonly query: string
  readonly externalSettings: ResolvedExternalSettings
  readonly externalQuery: string
  readonly geometry: LabGeometryRecipe
  readonly capture: LabCaptureRecipe
}

export interface LabViewRequest {
  readonly id: string
  readonly width: number
  readonly height: number
  readonly pixelDensity: number
  readonly maxDimension: number
  /** Intent only. Actual intersection/layout visibility belongs in observations. */
  readonly visible: boolean
}
export interface LabSourceRequest {
  /** Caller-owned, request-local. Never disposed by SDK Source/View. */
  readonly handle: GradientSourceHandle<HTMLCanvasElement>
  readonly width: number
  readonly height: number
  readonly pixelDensity: number
  readonly maxDimension: number
  readonly producerMounted: boolean
  readonly views: readonly LabViewRequest[]
}
export interface LabExternalHostRequest {
  /** Real common renderer supplied through native framework renderer seams. */
  readonly camera: {
    readonly position: LabVector3
    readonly target: LabVector3
    readonly fov: number
    readonly near: number
    readonly far: number
    readonly zoom: number
  }
  readonly background: string
  readonly environment: 'none' | EnvironmentPreset
  readonly fog?: Readonly<{
    type: 'exp2'
    color: string
    density: number
  }> | null
  readonly controlsEnabled: boolean
  readonly outputColorSpace: 'srgb-linear'
  readonly toneMapping: 'none'
}

/** App-only public Gradient callback wiring; never a Source/View top-level prop. */
interface LabGradientCallbacks {
  readonly onElapsedTimeUpdate?: (elapsedTime: number) => void
}
interface LabRequestBase {
  /** Monotonic shell revision; not renderer/source generation. */
  readonly revision: number
  readonly recipe: LabRecipe
  readonly backend: BackendPreference
  readonly viewport: LabViewport
  readonly active: boolean
  readonly mounted: boolean
  /** Lab-only Vue event-modifier wiring, never a Source/View SDK option. */
  readonly elapsedTimeOnceHandler?: (elapsedTime: number) => void
}
export type LabRequest = LabRequestBase &
  (
    | {
        readonly mode: 'managed'
        readonly gradient: GradientSettingsInput & LabGradientCallbacks
        readonly source?: never
        readonly host?: never
      }
    | {
        readonly mode: 'source'
        readonly gradient: GradientSettingsInput & LabGradientCallbacks
        readonly source: LabSourceRequest
        readonly host?: never
      }
    | {
        readonly mode: 'external'
        readonly gradient: ExternalSettingsInput & LabGradientCallbacks
        readonly source?: never
        readonly host: LabExternalHostRequest
      }
  )

/** Capabilities describe measured availability, never renderer class/API presence. */
export interface LabCapability {
  readonly webgpuAPI: boolean | null
  readonly adapterAvailable: boolean | null
  readonly webgl2Available: boolean | null
  readonly execution: 'hardware' | 'software' | 'unknown'
  readonly evidence: string | null
}
export type LabReadiness =
  | { readonly status: 'pending'; readonly reason: string }
  | {
      readonly status: 'final-ready'
      readonly generation: number
      readonly sequence: number
    }
  | {
      readonly status: 'unavailable'
      readonly reason: string
      readonly error: GradientError | null
    }
  | { readonly status: 'failed'; readonly error: GradientError }

export interface LabCameraObservation {
  readonly identity: LabIdentity
  readonly position: LabVector3
  readonly target: LabVector3 | null
  readonly fov: number | null
  readonly aspect: number | null
  readonly zoom: number
  readonly near: number
  readonly far: number
  readonly projectionMatrix: readonly number[]
  readonly lastUpdate: LabCameraUpdate | null
}
export interface LabIdentityObservation {
  readonly renderer: LabIdentity | null
  readonly scene: LabIdentity | null
  readonly camera: LabIdentity | null
  readonly environment: LabIdentity | null
  readonly controls: LabIdentity | null
  readonly mesh: LabIdentity | null
  readonly geometry: LabIdentity | null
  readonly material: LabIdentity | null
  readonly uniforms: LabIdentity | null
}

/** All counts are cumulative per mount, not per request revision. Null means
 * unmeasured, NOT zero. selected* counts routing; actual* count real public
 * render/renderAsync/pipeline or backend draw calls at the named boundary.
 * One final frame may contain several actual GPU draw calls (HDR/transmission).
 * Do not replace actual draw counts with afterRender callbacks or path selection.
 */
export interface LabCounters {
  readonly sdkTicks: number | null
  readonly selectedDirect: number | null
  readonly selectedGrain: number | null
  readonly actualRendererCalls: number | null
  readonly actualPipelineCalls: number | null
  readonly actualBackendDrawCalls: number | null
  readonly completedFinalFrames: number | null
  readonly sourcePublications: number | null
  readonly viewCopies: number | null
  readonly rendererDisposeCalls: number | null
  readonly geometryDisposeCalls: number | null
  readonly materialDisposeCalls: number | null
  readonly ownedSDKRafs: number | null
  readonly ownedMirrorRafs: number | null
  /** Dependency bookkeeping is disclosed, never counted as an SDK render loop. */
  readonly dependencyHousekeepingRafs: number | null
}
export interface LabFinalFrameObservation {
  readonly generation: number
  readonly sequence: number
  readonly width: number
  readonly height: number
  readonly selectedPath: 'direct' | 'grain'
  readonly completed: true
  readonly environment: 'disabled' | 'ready'
  readonly rawElapsed: number | null
  readonly resolvedTime: number | null
}
export interface LabViewObservation {
  readonly id: string
  readonly size: FrameSize | null
  readonly visible: boolean | null
  readonly copiedReady: boolean
  readonly sourceGeneration: number | null
  readonly frameSequence: number | null
  /** drawImage source rectangle in producer raster pixels, NOT CSS pixels. */
  readonly crop: Readonly<{
    x: number
    y: number
    width: number
    height: number
  }> | null
  readonly copies: number | null
  readonly clears: number | null
  readonly error: GradientError | null
}
export interface LabSourceObservation {
  readonly state: SourceState
  readonly demand: SourceDemand
  readonly producerMounted: boolean
  readonly hiddenCanvasMounted: boolean | null
  readonly publications: number | null
  readonly views: readonly LabViewObservation[]
}
export interface LabHostObservation {
  readonly before: LabIdentityObservation
  readonly current: LabIdentityObservation
  readonly afterGradientUnmount: LabIdentityObservation | null
  readonly camera: LabCameraObservation | null
  readonly environmentIntensity: number | null
  readonly outputColorSpace: string | null
  readonly toneMapping: number | null
  readonly controlsEnabled: boolean | null
  readonly fog: Readonly<{
    identity: string
    type: 'exp2' | 'linear' | 'other'
    color: LabVector3 | null
    density: number | null
    near: number | null
    far: number | null
  }> | null
  /** Caller scheduler dispatches and original native render entries, not RAF counts. */
  readonly dispatch: Readonly<{
    issued: number
    activeDispatch: number | null
    nativeRenderEntries: number
    /** Main-scene native body observations, not inferred RAF or quad counts. */
    nativeRenderEntryScope:
      | 'main-scene-onBeforeRender'
      | 'main-scene-render-call'
      | null
    outsideDispatchRenderEntries: number
    /** All original native backend draw entries, including offscreen/quad work. */
    backendDrawCalls: number | null
    outsideDispatchBackendDrawCalls: number | null
    completedFrames: number
    lastCompletedDispatch: number | null
    /** Scoped identity of the actual renderer.render callable. */
    renderFunction: string | null
    /** Exact caller slot captured before SDK leasing; retained through removal. */
    callerRenderFunction: string | null
  }> | null
  readonly hostRenderCalls: number | null
  readonly rendererDisposeCalls: number | null
  readonly hostContinuesAfterGradientUnmount: boolean | null
}
export interface LabDisposalObservation {
  readonly authority: 'canvas' | 'host'
  readonly requested: boolean
  readonly settled: boolean
  readonly ownedRendererDisposed: boolean | null
  readonly borrowedRendererPreserved: boolean | null
  readonly lateFrames: number | null
  readonly lateReadyTransitions: number | null
}
export interface LabOutputObservation {
  readonly outputColorSpace: string | null
  readonly toneMapping: number | null
  readonly toneMappingExposure: number | null
  readonly environmentURL: string | null
  readonly environmentSHA256: string | null
}
export interface LabPauseObservation {
  readonly durationMs: number
  readonly settledBeforeSample: boolean
  readonly demandDuringSample: boolean
  readonly before: LabCounters
  readonly after: LabCounters
  readonly rawElapsedBefore: number | null
  readonly rawElapsedAfter: number | null
  readonly resolvedTimeBefore: number | null
  readonly resolvedTimeAfter: number | null
}
/** Scalar public clock-state notifications, not draw-success receipts.
 * Native final frames/material time are observed independently. */
export interface LabElapsedTimeUpdateObservation {
  readonly handler: string
  readonly count: number
  readonly lateCount: number
  readonly rawElapsed: number | null
  readonly revision: number | null
}

export interface LabObservation {
  readonly contractVersion: typeof labContractVersion
  readonly framework: LabFramework
  readonly revision: number
  /** Requested values stay explicitly separate from actual backend/state. */
  readonly requested: Readonly<{
    recipeId: string
    mode: LabRequest['mode']
    backend: BackendPreference
    viewport: LabViewport
    gradient: GradientSettingsInput | ExternalSettingsInput
  }>
  readonly capability: LabCapability
  readonly rendererState: RendererState
  readonly backend: RendererBackend | null
  readonly binding: 'common' | 'classic' | null
  readonly readiness: LabReadiness
  readonly environment: EnvironmentState
  readonly size: FrameSize | null
  readonly camera: LabCameraObservation | null
  readonly identities: LabIdentityObservation
  readonly rawElapsed: number | null
  readonly resolvedTime: number | null
  readonly counters: LabCounters
  readonly finalFrame: LabFinalFrameObservation | null
  /** Present only in the qualification consumer when explicitly subscribed. */
  readonly elapsedTimeUpdates?: readonly LabElapsedTimeUpdateObservation[]
  /** Exact expected consumer exception identity observed at a public boundary. */
  readonly elapsedTimeException?: Readonly<{
    thrown: number
    caught: number
    originalErrorCaught: boolean
    /** Actual host scheduler dispatch at the throw; null is not a scheduled fault. */
    hostDispatch?: number | null
    boundary:
      | 'window-error-event'
      | 'vue-app-error-handler'
      | 'vue-error-captured'
      | null
  }>
  readonly source: LabSourceObservation | null
  readonly host: LabHostObservation | null
  readonly disposal: LabDisposalObservation
  readonly output: LabOutputObservation
  readonly pause: LabPauseObservation | null
  readonly errors: readonly GradientError[]
}
export interface LabAdapterProps {
  readonly request: LabRequest
  /** Current immutable snapshots, on meaningful changes; no UI-state-per-frame loop. */
  readonly onObservation: (observation: LabObservation) => void
  readonly onError: (error: GradientError) => void
  /** Qualification-only public Vue boundary; false preserves the normal policy. */
  readonly onConsumerError?: (
    cause: unknown,
    boundary: 'vue-app-error-handler' | 'vue-error-captured'
  ) => boolean
}
export interface LabAdapterHandle {
  readonly framework: LabFramework
  /** Snapshot now, including counters; never retains a CompletedFrame/canvas loan. */
  observe(): LabObservation
  /** Full request replacement. Seek only when finite uTime actually changes. */
  update(request: LabRequest): void
  /** Public framework demand invalidation; no hidden RAF and no time advancement. */
  invalidate(): void
  /** Real request-local source lease; throws if the mounted mode is not source. */
  requestFrame(): FrameLease
  /** Removes Gradient only, leaves external host running for preservation probes. */
  unmountGradient(): Promise<void>
  /** Idempotent native teardown; resolves after owned retirement settles. */
  unmount(): Promise<void>
}
export type MountLabAdapter = (
  element: HTMLElement,
  props: LabAdapterProps
) => Promise<LabAdapterHandle>

// Adapter conformance: initial deferred observation before GPU work; preserve
// failure/unavailable snapshots, never mark ready from mount/init/onReady.
// Final-ready requires a successful selected final frame in current generation,
// environment disabled/ready, and (in source mode) fresh current-generation
// copies for every actually visible, nonzero View. Never ready from demand alone.
// Observe real bindings/state/public source callbacks; never synthesize frames,
// publish on behalf of SDK Source, read private package modules, or infer success
// from constructor names, navigator.gpu, selected paths, nonblank CSS or requests.
// Identity labels use per-mount WeakMaps only, never a global source registry.
// Instrument per-instance public calls; restore instrumentation on retirement.
// Shell must keep the last observation after unmount for disposal assertions.

import type {
  CameraSettings,
  CompletedFrame as CoreCompletedFrame,
  EffectsSettings,
  ExternalSettingsInput,
  Dispose,
  GradientError,
  GradientSettingsInput,
  GradientSourceHandle as CoreGradientSourceHandle,
  LightingSettings,
  ResolvedExternalSettings,
  ResolvedGradientSettings,
  SourceState,
} from '@shadergradient/core'
import type {
  BackendPreference,
  CanvasLifecycleContext,
  CanvasSettings,
  EnvironmentState,
  ManagedSceneLease,
  GradientUniforms,
  Read,
  RendererOwner,
  RendererState,
} from '@shadergradient/three'
import type { Snippet } from 'svelte'
import type { HTMLAttributes } from 'svelte/elements'
import type {
  AmbientLight,
  AxesHelper,
  BufferGeometry,
  Camera,
  IUniform,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
} from 'three'
import type { MeshPhysicalNodeMaterial, WebGPURenderer } from 'three/webgpu'

/** Selected API contract; this module deliberately contains no runtime exports. */
export type {
  ShaderName,
  GradientType,
  PresetName,
  EnvironmentPreset,
  Toggle,
  MeshSettings,
  TimeSettings,
  CameraSettings,
  LightingSettings,
  EffectsSettings,
  ResolvedExternalSettings,
  ResolvedGradientSettings,
  QuerySettings,
  GradientSettingsInput,
  ExternalSettingsInput,
  Dispose,
  GradientError,
} from '@shadergradient/core'
export type {
  SourceState,
  SourceDemand,
  ProducerToken,
  FrameLease,
  SourceViewLease,
  SourceProducer,
  GradientSourceOptions,
} from '@shadergradient/core'
export type {
  BackendPreference,
  GradientRenderer,
  RendererBinding,
  CanvasLifecycleContext,
  CanvasSettings,
  EnvironmentState,
  FramePhase,
  FrameSize,
  GradientUniforms,
  Read,
  RenderReplacement,
  ScheduledWork,
  ManagedSceneLease,
  SceneContext,
  RendererBackend,
  RendererState,
} from '@shadergradient/three'

/** Angles are integer degrees; optional distance/zoom are rounded to two decimals. */
export type CameraUpdate = {
  cAzimuthAngle: number
  cPolarAngle: number
} & (
  | { cDistance: number; cameraZoom?: never }
  | { cameraZoom: number; cDistance?: never }
  | { cDistance?: never; cameraZoom?: never }
)
export interface GradientCallbacks {
  onError?: (error: GradientError) => void
}
interface GradientClockCallbacks extends GradientCallbacks {
  /** Initial and changed raw elapsed time, before loop/range projection and uSpeed. */
  onElapsedTimeUpdate?: (elapsedTime: number) => void
}
export type ManagedGradientProps = GradientSettingsInput &
  GradientClockCallbacks & {
    mode?: 'managed'
    onCameraUpdate?: (update: CameraUpdate) => void
  }
export type ExternalGradientProps = ExternalSettingsInput &
  GradientClockCallbacks & {
    mode: 'external'
    onCameraUpdate?: never
  } & {
    [K in keyof (CameraSettings & LightingSettings & EffectsSettings)]?: never
  }
export type ShaderGradientProps = ManagedGradientProps | ExternalGradientProps

export type CanvasFallbackState =
  | { status: 'deferred'; error?: never }
  | { status: 'loading'; error?: never }
  | { status: 'unsupported'; error: GradientError }
  | { status: 'error'; error: GradientError }
export type WrapperAttributes = Omit<HTMLAttributes<HTMLDivElement>, 'children'>
export interface CanvasOptions extends GradientCallbacks {
  backend?: BackendPreference
  onRendererState?: (state: RendererState) => void
  pixelDensity?: number
  /** Opt into portable glass transmission on this owned renderer. Defaults to false. */
  portableTransmission?: boolean
  fov?: number
  pointerEvents?: 'none' | 'auto'
  envBasePath?: string
  respectReducedMotion?: boolean
  /** Gate temporal work, not explicit redraws; Source supplies visible-view demand. */
  active?: boolean
  lazyLoad?: boolean
  threshold?: number
  rootMargin?: string
  preserveDrawingBuffer?: boolean
  powerPreference?: WebGLPowerPreference
}
export type ShaderGradientCanvasProps = WrapperAttributes &
  CanvasOptions & {
    children?: Snippet
    fallback?: Snippet<[state: CanvasFallbackState]>
  }

/** DOM specialization of the shared, framework-neutral source protocol. */
export type GradientSourceHandle = CoreGradientSourceHandle<HTMLCanvasElement>
/** Borrowed synchronously; never retain this record or its canvas. */
export type CompletedFrame = CoreCompletedFrame<HTMLCanvasElement>
export interface SourceOptions extends GradientCallbacks {
  source: GradientSourceHandle
  gradient?: ManagedGradientProps
  canvas?: Omit<CanvasOptions, 'active' | 'pixelDensity'>
  width?: number
  height?: number
  pixelDensity?: number
  maxDimension?: number
}
export interface ViewOptions extends GradientCallbacks {
  source: GradientSourceHandle
  pixelDensity?: number
  maxDimension?: number
  threshold?: number
  rootMargin?: string
}
export type ShaderGradientSourceProps = WrapperAttributes &
  SourceOptions & {
    children?: Snippet
    fallback?: Snippet<[state: SourceState]>
  }
export type ShaderGradientViewProps = WrapperAttributes &
  ViewOptions & {
    fallback?: Snippet<[state: SourceState]>
  }

/* Internal contracts. Import these directly from types.js, not the public index. */
export interface CanvasContextInput {
  settings: Read<CanvasSettings>
  reducedMotion: Read<boolean>
  active: Read<boolean>
  onError: Read<((error: GradientError) => void) | undefined>
  rendererOwner?: Read<RendererOwner | undefined>
  rendererState?: Read<RendererState>
}
export interface CanvasSceneProps {
  children?: Snippet
  onReady?: (lifecycle: CanvasLifecycleContext) => void
}
export interface SceneRootProps extends CanvasSceneProps {
  canvas: HTMLCanvasElement
  dom: HTMLDivElement
  renderer: WebGPURenderer
  lifecycle: CanvasLifecycleContext
}

export type GradientMaterial = MeshPhysicalMaterial | MeshPhysicalNodeMaterial
export interface MaterialHandle {
  readonly material: GradientMaterial
  readonly uniforms: GradientUniforms
  update(settings: ResolvedExternalSettings): void
  dispose: Dispose
}
export interface MeshHandle {
  readonly mesh: Mesh<BufferGeometry, GradientMaterial>
  /** Live getters: a variant change may replace the material/uniform containers. */
  readonly material: GradientMaterial
  readonly uniforms: GradientUniforms
  readonly uTime: IUniform<number>
}
export interface MeshProps {
  settings: ResolvedExternalSettings
  lifecycle: CanvasLifecycleContext
  onReady?: (handle: MeshHandle | undefined) => void
}
export interface AnimationInput {
  settings: Read<ResolvedExternalSettings>
  mesh: Read<MeshHandle | undefined>
  lifecycle: CanvasLifecycleContext
  /** Source demand, or true for an ordinary gradient. */
  enabled?: Read<boolean>
  onElapsedTimeUpdate?: Read<((elapsedTime: number) => void) | undefined>
}
export interface AnimationHandle {
  readonly elapsed: number
  seek(time: number): void
  dispose: Dispose
}
export interface CameraInput {
  settings: Read<ResolvedGradientSettings>
  lifecycle: CanvasLifecycleContext
  lease: ManagedSceneLease
  getCamera: Read<Camera>
  setCamera(camera: Camera): void
  onCameraUpdate: Read<((update: CameraUpdate) => void) | undefined>
  onError: Read<((error: GradientError) => void) | undefined>
}
export interface CameraHandle {
  readonly camera: PerspectiveCamera
  dispose: Dispose
}
export type CameraProps = CameraInput
export interface EnvironmentInput {
  settings: Read<ResolvedGradientSettings>
  lifecycle: CanvasLifecycleContext
  lease: ManagedSceneLease
  onState: Read<((state: EnvironmentState) => void) | undefined>
  onError: Read<((error: GradientError) => void) | undefined>
}
export interface EnvironmentHandle {
  readonly ambient: AmbientLight
  readonly state: EnvironmentState
  dispose: Dispose
}
export type LightsProps = EnvironmentInput
export interface GrainInput {
  settings: Read<ResolvedGradientSettings>
  lifecycle: CanvasLifecycleContext
  lease: ManagedSceneLease
  camera: Read<Camera>
  mesh: Read<Mesh | undefined>
}
export interface GrainHandle {
  dispose: Dispose
}
export type GrainProps = GrainInput
export interface AxesProps {
  enabled: boolean
  lifecycle: CanvasLifecycleContext
  lease: ManagedSceneLease
}
export interface AxesHandle {
  readonly axes: AxesHelper
  dispose: Dispose
}

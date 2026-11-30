import type {
  CompletedFrame as CoreCompletedFrame,
  CameraSettings,
  EffectsSettings,
  ExternalSettingsInput,
  GradientError,
  GradientSettingsInput,
  GradientSourceHandle as CoreGradientSourceHandle,
  LightingSettings,
  SourceState,
} from '@shadergradient/core'
import type { BackendPreference, RendererState } from '@shadergradient/three'
import type { HTMLAttributes, VNodeChild } from 'vue'

export type {
  ShaderName,
  GradientType,
  EnvironmentPreset,
  LightType,
  Toggle,
  PresetName,
  MeshSettings,
  TimeSettings,
  CameraSettings,
  LightingSettings,
  EffectsSettings,
  QuerySettings,
  ResolvedExternalSettings,
  ResolvedGradientSettings,
  GradientSettingsInput,
  ExternalSettingsInput,
  Dispose,
  GradientError,
  SourceCanvas,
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
  RendererBackend,
  RendererState,
  CanvasLifecycleContext,
} from '@shadergradient/three'

export type CompletedFrame = CoreCompletedFrame<HTMLCanvasElement>
export type GradientSourceHandle = CoreGradientSourceHandle<HTMLCanvasElement>

export interface GradientCallbacks {
  onError?: (error: GradientError) => void
}

interface GradientClockCallbacks extends GradientCallbacks {
  /** Raw clock state after material sync, not a successful-render receipt. */
  onElapsedTimeUpdate?: (elapsedTime: number) => void
}

export type CameraUpdate = {
  cAzimuthAngle: number
  cPolarAngle: number
} & (
  | { cDistance: number; cameraZoom?: never }
  | { cameraZoom: number; cDistance?: never }
  | { cDistance?: never; cameraZoom?: never }
)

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

export interface CanvasOptions extends GradientCallbacks {
  backend?: BackendPreference
  onRendererState?: (state: RendererState) => void
  pixelDensity?: number
  fov?: number
  pointerEvents?: 'none' | 'auto'
  envBasePath?: string
  respectReducedMotion?: boolean
  portableTransmission?: boolean
  active?: boolean
  lazyLoad?: boolean
  threshold?: number
  rootMargin?: string
  preserveDrawingBuffer?: boolean
  powerPreference?: WebGLPowerPreference
}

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

export type WrapperAttributes = Omit<
  HTMLAttributes,
  'innerHTML' | 'textContent'
>
export type ShaderGradientCanvasProps = WrapperAttributes & CanvasOptions
export type ShaderGradientSourceProps = WrapperAttributes & SourceOptions
export type ShaderGradientViewProps = WrapperAttributes & ViewOptions

export interface ShaderGradientCanvasSlots {
  default?: () => VNodeChild
  fallback?: (scope: { state: CanvasFallbackState }) => VNodeChild
}
export interface ShaderGradientSourceSlots {
  default?: () => VNodeChild
  fallback?: (scope: { state: SourceState }) => VNodeChild
}
export interface ShaderGradientViewSlots {
  fallback?: (scope: { state: SourceState }) => VNodeChild
}
export interface ShaderGradientCanvasEvents {
  error: [error: GradientError]
  rendererState: [state: RendererState]
}
export type ShaderGradientEvents = {
  error: [error: GradientError]
  cameraUpdate: [update: CameraUpdate]
  elapsedTimeUpdate: [elapsedTime: number]
}
export interface ShaderGradientSourceEvents {
  error: [error: GradientError]
}
export interface ShaderGradientViewEvents {
  error: [error: GradientError]
}

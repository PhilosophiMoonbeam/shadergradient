import type { HTMLAttributes, ReactNode } from 'react'
import type {
  CameraSettings,
  CompletedFrame as CoreCompletedFrame,
  EffectsSettings,
  ExternalSettingsInput,
  GradientError,
  GradientSettingsInput,
  GradientSourceHandle as CoreGradientSourceHandle,
  LightingSettings,
  SourceState,
} from '@shadergradient/core'
import type { BackendPreference, RendererState } from '@shadergradient/three'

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
  QuerySettings,
  ResolvedExternalSettings,
  ResolvedGradientSettings,
  GradientSettingsInput,
  ExternalSettingsInput,
  GradientError,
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

export type CameraUpdate = {
  cAzimuthAngle: number
  cPolarAngle: number
} & (
  | { cDistance: number; cameraZoom?: never }
  | { cameraZoom: number; cDistance?: never }
  | { cDistance?: never; cameraZoom?: never }
)

interface ElapsedTimeCallback {
  /** Raw synchronized clock seconds, before time projection or uSpeed; not render completion. */
  onElapsedTimeUpdate?: (elapsedTime: number) => void
}

export type ManagedGradientProps = GradientSettingsInput &
  GradientCallbacks &
  ElapsedTimeCallback & {
    mode?: 'managed'
    onCameraUpdate?: (update: CameraUpdate) => void
  }

export type ExternalGradientProps = ExternalSettingsInput &
  GradientCallbacks &
  ElapsedTimeCallback & {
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

// These callbacks are adapter notifications, not DOM error handlers.
export type WrapperAttributes = Omit<
  HTMLAttributes<HTMLDivElement>,
  'children' | 'onError'
>

export type ShaderGradientCanvasProps = WrapperAttributes &
  CanvasOptions & {
    children?: ReactNode
    fallback?: (state: CanvasFallbackState) => ReactNode
  }

export type ShaderGradientSourceProps = WrapperAttributes &
  SourceOptions & {
    children?: ReactNode
    fallback?: (state: SourceState) => ReactNode
  }

export type ShaderGradientViewProps = WrapperAttributes &
  ViewOptions & {
    fallback?: (state: SourceState) => ReactNode
  }

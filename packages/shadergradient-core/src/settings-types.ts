import type {
  EnvironmentPreset,
  GradientType,
  ShaderName,
  Toggle,
} from './types'

export interface MeshSettings {
  type: GradientType
  shader: ShaderName
  color1: string
  color2: string
  color3: string
  uSpeed: number
  uStrength: number
  uDensity: number
  uFrequency: number
  uAmplitude: number
  reflection: number
  wireframe: boolean
  positionX: number
  positionY: number
  positionZ: number
  /** Degrees, converted only when synchronizing the rendered object. */
  rotationX: number
  rotationY: number
  rotationZ: number
}

export interface TimeSettings {
  animate: Toggle
  uTime: number
  loop: Toggle
  loopDuration: number
  range: 'enabled' | 'disabled'
  rangeStart: number
  rangeEnd: number
}

export interface CameraSettings {
  cAzimuthAngle: number
  cPolarAngle: number
  cDistance: number
  cameraZoom: number
  smoothTime: number
  enableTransition: boolean
  zoomOut: boolean
}

export interface LightingSettings {
  lightType: '3d' | 'env'
  brightness: number
  envPreset: EnvironmentPreset
}

export interface EffectsSettings {
  grain: Toggle
  grainBlending: number
  toggleAxis: boolean
}

export type ResolvedExternalSettings = Readonly<MeshSettings & TimeSettings>
export type ResolvedGradientSettings = Readonly<
  MeshSettings &
    TimeSettings &
    CameraSettings &
    LightingSettings &
    EffectsSettings
>
export interface QuerySettings {
  control?: 'props' | 'query'
  urlString?: string
}
export type GradientSettingsInput = Partial<
  MeshSettings &
    TimeSettings &
    CameraSettings &
    LightingSettings &
    EffectsSettings
> &
  QuerySettings
export type ExternalSettingsInput = Partial<MeshSettings & TimeSettings> &
  QuerySettings

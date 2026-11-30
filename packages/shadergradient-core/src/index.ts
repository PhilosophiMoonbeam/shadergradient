export type {
  ShaderName,
  GradientType,
  EnvironmentPreset,
  LightType,
  Toggle,
  PresetName,
  ShaderSource,
  ShaderFamily,
  ShaderCollection,
  PresetProps,
  GradientPreset,
  PresetCollection,
  EnvironmentManifest,
  ShaderUniform,
  HalftoneUniforms,
  HalftoneShaderDefinition,
} from './types'
export type {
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
} from './settings-types'
export { resolveGradientSettings, resolveExternalSettings } from './settings'
export { advanceElapsed, resolveTime } from './time'
export { shaders } from './shaders/index'
export { compatibleShader } from './compatibleShader'
export { presets, presetsArray, initialActivePreset } from './presets'
export {
  defaultPlanesZoom,
  defaultSphereDistance,
  zoomOutPlanes,
  zoomOutSphere,
  defaultEnvBasePath,
  environmentManifest,
} from './constants'
export { HalftoneShader } from './HalftoneShader'
export type { Dispose, GradientError } from './protocol-types'
export type {
  SourceCanvas,
  SourceState,
  SourceDemand,
  ProducerToken,
  CompletedFrame,
  FrameLease,
  SourceViewLease,
  SourceProducer,
  GradientSourceHandle,
  GradientSourceOptions,
} from './source-types'
export { createGradientSource } from './source'

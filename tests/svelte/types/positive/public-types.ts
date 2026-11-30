import type { ComponentProps, Snippet } from 'svelte'
import type { Camera, Scene, WebGLRenderer } from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import type {
  CanvasLifecycleContext,
  EnvironmentInput,
  EnvironmentState,
  GradientRenderer,
  ManagedSceneLease,
  RendererBinding,
} from '@shadergradient/three'
import {
  ShaderGradient,
  ShaderGradientCanvas,
  ShaderGradientSource,
  ShaderGradientView,
  type CameraSettings,
  type BackendPreference,
  type CameraUpdate,
  type CanvasFallbackState,
  type EffectsSettings,
  type EnvironmentPreset,
  type ExternalSettingsInput,
  type GradientCallbacks,
  type GradientError,
  type GradientSettingsInput,
  type GradientSourceHandle,
  type GradientType,
  type LightingSettings,
  type MeshSettings,
  type PresetName,
  type ProducerToken,
  type QuerySettings,
  type ResolvedExternalSettings,
  type ResolvedGradientSettings,
  type ShaderName,
  type RendererBackend,
  type RendererState,
  type SourceProducer,
  type SourceState,
  type TimeSettings,
  type Toggle,
} from '@shadergradient/svelte'

export const errorCodes: GradientError['code'][] = [
  'missing-context',
  'duplicate-managed',
  'duplicate-producer',
  'unsupported-webgl',
  'unsupported-renderer',
  'renderer',
  'context-lost',
  'environment',
  'copy',
  'source-disposed',
]
export const errorPayload: GradientError = {
  code: 'copy',
  message: 'Consumer diagnostic',
  cause: new Error('Original cause'),
}
export const callbackPayloads: CameraUpdate[] = [
  { cAzimuthAngle: -37, cPolarAngle: 81, cDistance: 3.14 },
  { cAzimuthAngle: -37, cPolarAngle: 81, cameraZoom: 1.25 },
  { cAzimuthAngle: -37, cPolarAngle: 81 },
]
export const shader: ShaderName = 'positionMix'
export const geometry: GradientType = 'waterPlane'
export const preset: PresetName = 'violaOrientalis'
export const environment: EnvironmentPreset = 'lobby'
export const animate: Toggle = 'off'

export function settingsConsumers(
  mesh: MeshSettings,
  time: TimeSettings,
  camera: CameraSettings,
  lighting: LightingSettings,
  effects: EffectsSettings,
  query: QuerySettings
): [
  GradientSettingsInput,
  ExternalSettingsInput,
  ResolvedGradientSettings,
  ResolvedExternalSettings
] {
  return [
    { ...mesh, ...time, ...camera, ...lighting, ...effects, ...query },
    { ...mesh, ...time, ...query },
    { ...mesh, ...time, ...camera, ...lighting, ...effects },
    { ...mesh, ...time },
  ]
}

export function componentConsumers(
  handle: GradientSourceHandle,
  children: Snippet,
  fallback: Snippet<[CanvasFallbackState]>,
  sourceFallback: Snippet<[SourceState]>,
  callbacks: GradientCallbacks
): [
  ComponentProps<typeof ShaderGradientCanvas>,
  ComponentProps<typeof ShaderGradient>,
  ComponentProps<typeof ShaderGradientSource>,
  ComponentProps<typeof ShaderGradientView>
] {
  return [
    { children, fallback, class: 'public', ...callbacks },
    { mode: 'external', shader, type: geometry, ...callbacks },
    {
      source: handle,
      children,
      fallback: sourceFallback,
      gradient: { shader, ...callbacks },
      ...callbacks,
    },
    { source: handle, fallback: sourceFallback, ...callbacks },
  ]
}

export function producerConsumer(
  handle: GradientSourceHandle,
  producer: SourceProducer
): void {
  const token: ProducerToken = handle.attachProducer(producer)
  const accepted: boolean = handle.setProducerState(token, {
    status: 'error',
    error: errorPayload,
  })
  const replacement: ProducerToken | undefined = handle.resetProducer(token)
  if (replacement) handle.detachProducer(replacement)
  console.info(accepted)
}

export function canvasOptions(
  backend: BackendPreference
): ComponentProps<typeof ShaderGradientCanvas> {
  return {
    backend,
    preserveDrawingBuffer: true,
    powerPreference: 'default',
    onRendererState(state: RendererState) {
      if (state.status === 'ready' || state.status === 'initialized') {
        const actual: RendererBackend = state.backend
        console.info(actual.toUpperCase(), state.generation)
      }
    },
  }
}

export function rendererBindings(
  classic: WebGLRenderer,
  common: WebGPURenderer
): RendererBinding[] {
  return [
    { kind: 'classic', renderer: classic, backend: 'webgl2' },
    { kind: 'common', renderer: common, backend: 'webgpu' },
    { kind: 'common', renderer: common, backend: 'webgl2' },
  ]
}

// Borrowed renderers are not disposed by this consumer.
export function renderConsumer(
  renderer: GradientRenderer,
  scene: Scene,
  camera: Camera
): void {
  renderer.render(scene, camera)
}

export function describeBinding(binding: RendererBinding): string {
  if (binding.kind === 'classic') {
    const gl = binding.renderer.getContext()
    return `${binding.backend}:${gl.getParameter(gl.VERSION)}:${
      gl.drawingBufferWidth
    }`
  }
  return `${binding.backend}:${binding.renderer.initialized}`
}

function reportEnvironment(state: EnvironmentState): void {
  if (state.status === 'error') {
    console.info(state.error.code, state.error.message, state.error.cause)
  } else {
    console.info(state.status.toUpperCase())
  }
}

export function environmentCallbacks(
  lease: ManagedSceneLease,
  invalidate: () => void
): EnvironmentInput {
  return {
    lease,
    invalidate,
    onState: reportEnvironment,
    onError: (error) => console.info(error.code),
  }
}

export function subscribeEnvironment(
  context: CanvasLifecycleContext
): () => void {
  return context.subscribeEnvironment(reportEnvironment)
}

export function elapsedTimeConsumers(handle: GradientSourceHandle) {
  let elapsed = 0
  const onElapsedTimeUpdate = (value: number) => {
    elapsed = value
  }
  const managed: ComponentProps<typeof ShaderGradient> = {
    onElapsedTimeUpdate,
  }
  const external: ComponentProps<typeof ShaderGradient> = {
    mode: 'external',
    onElapsedTimeUpdate,
  }
  const source: ComponentProps<typeof ShaderGradientSource> = {
    source: handle,
    gradient: { onElapsedTimeUpdate },
  }
  const wrongValue: ComponentProps<typeof ShaderGradient> = {
    // @ts-expect-error Raw elapsed is a number, not projected text.
    onElapsedTimeUpdate: (_value: string) => {},
  }
  const wrongCanvas: ComponentProps<typeof ShaderGradientCanvas> = {
    // @ts-expect-error Playback belongs to Gradient, not Canvas.
    onElapsedTimeUpdate,
  }
  const wrongSource: ComponentProps<typeof ShaderGradientSource> = {
    source: handle,
    // @ts-expect-error Source accepts playback through its nested gradient only.
    onElapsedTimeUpdate,
  }
  const wrongView: ComponentProps<typeof ShaderGradientView> = {
    source: handle,
    // @ts-expect-error Views copy frames; they do not own a playback clock.
    onElapsedTimeUpdate,
  }
  void [wrongValue, wrongCanvas, wrongSource, wrongView]
  return [managed, external, source, elapsed]
}

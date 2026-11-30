import type {
  CompletedFrame,
  Dispose,
  GradientError,
  GradientType,
  LightingSettings,
  MeshSettings,
  ResolvedExternalSettings,
  ResolvedGradientSettings,
  ShaderName,
} from '@shadergradient/core'
import type { IUniform, WebGLRenderer } from 'three'
import type {
  AmbientLight,
  Camera,
  Mesh,
  MeshPhysicalNodeMaterial,
  Node,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'

export type { IUniform } from 'three'

export type { Dispose, GradientError } from '@shadergradient/core'
/** A live getter, not an initial settings or framework prop snapshot. */
export type Read<T> = () => T
export type BackendPreference = 'auto' | 'webgl2'
export type RendererBackend = 'webgpu' | 'webgl2'
export type GradientRenderer = WebGLRenderer | WebGPURenderer
export type RendererBinding =
  | {
      readonly kind: 'classic'
      readonly renderer: WebGLRenderer
      readonly backend: 'webgl2'
    }
  | {
      readonly kind: 'common'
      readonly renderer: WebGPURenderer
      readonly backend: RendererBackend
    }

export interface LifecycleToken {
  readonly generation: number
  readonly identity: symbol
}

export type LifecycleStatus =
  | 'deferred'
  | 'initializing'
  | 'initialized'
  | 'ready'
  | 'lost'
  | 'retiring'
  | 'disposed'
  | 'error'
  | 'unsupported'

export type LifecycleState = Readonly<
  | {
      status: 'deferred' | 'initializing'
      generation: number
      backend?: never
      error?: never
    }
  | {
      status: 'initialized' | 'ready'
      generation: number
      backend: RendererBackend
      error?: never
    }
  | {
      status: 'lost' | 'error' | 'unsupported'
      generation: number
      backend?: RendererBackend
      error: GradientError
    }
  | {
      status: 'retiring' | 'disposed'
      generation: number
      backend?: RendererBackend
      error?: never
    }
>

export type RendererState = LifecycleState

export type LifecycleEvent =
  | { type: 'initialize' }
  | { type: 'initialized'; token: LifecycleToken; backend: RendererBackend }
  | { type: 'frame'; token: LifecycleToken }
  | {
      type: 'fail'
      token: LifecycleToken
      error: GradientError
      unsupported?: boolean
    }
  | { type: 'lose'; token: LifecycleToken; error: GradientError }
  | { type: 'retire' }
  | { type: 'dispose'; token: LifecycleToken }

export interface LifecycleHandle {
  readonly state: LifecycleState
  readonly token: LifecycleToken
  dispatch(event: LifecycleEvent): boolean
  subscribe(listener: (state: LifecycleState) => void): Dispose
}

export interface FrameSize {
  /** Observed logical CSS width, not raster-corrected width. */
  readonly width: number
  /** Observed logical CSS height. */
  readonly height: number
  /** Actual selected DPR, not window.devicePixelRatio. */
  readonly dpr: number
  readonly bufferWidth: number
  readonly bufferHeight: number
}

export interface ManagedSceneLease {
  readonly scene: Scene
  readonly owner: symbol
  readonly active: boolean
  release: Dispose
}

export interface SceneContext {
  acquireManaged(owner: symbol): ManagedSceneLease
}

export type EnvironmentState = Readonly<
  | { status: 'disabled' | 'loading' | 'ready'; error?: never }
  | { status: 'error'; error: GradientError }
>

export interface RendererOptions {
  backend?: BackendPreference
  preserveDrawingBuffer?: boolean
  powerPreference?: WebGLPowerPreference
  onState?: (state: RendererState) => void
  onError?: (error: GradientError) => void
}

export interface RendererOwner {
  readonly state: RendererState
  readonly renderer: WebGPURenderer | undefined
  readonly backend: RendererBackend | undefined
  initialize(canvas: HTMLCanvasElement): Promise<WebGPURenderer | undefined>
  resize(size: FrameSize): void
  completeFrame(): boolean
  reportError(error: GradientError): void
  dispose(): Promise<void>
}

export type RGBSlots = readonly [
  IUniform<number>,
  IUniform<number>,
  IUniform<number>,
]

export interface GradientUniforms {
  uTime: IUniform<number>
  uLoadingTime: IUniform<number>
  uSpeed: IUniform<number>
  uNoiseDensity: IUniform<number>
  uNoiseStrength: IUniform<number>
  uFrequency: IUniform<number>
  uAmplitude: IUniform<number>
  uLoop: IUniform<number>
  uLoopDuration: IUniform<number>
  uC1r: IUniform<number>
  uC1g: IUniform<number>
  uC1b: IUniform<number>
  uC2r: IUniform<number>
  uC2g: IUniform<number>
  uC2b: IUniform<number>
  uC3r: IUniform<number>
  uC3g: IUniform<number>
  uC3b: IUniform<number>
  uColor1: IUniform<Vector3>
  uColor2: IUniform<Vector3>
  uColor3: IUniform<Vector3>
  uIntensity: IUniform<number>
  readonly scalarRGB: readonly [RGBSlots, RGBSlots, RGBSlots]
  readonly vectorRGB: readonly [
    IUniform<Vector3>,
    IUniform<Vector3>,
    IUniform<Vector3>,
  ]
}

export interface MaterialHandle {
  readonly material: MeshPhysicalNodeMaterial
  readonly uniforms: GradientUniforms
  update(settings: ResolvedExternalSettings): void
  dispose: Dispose
}

/** Typed r186 TSL expressions, independent of their graph-producing operation. */
export type FloatNode = Node<'float'>
export type Vec2Node = Node<'vec2'>
export type Vec3Node = Node<'vec3'>
export type MaterialVariant = Readonly<Pick<MeshSettings, 'shader' | 'type'>>
export type MatteVariant = Readonly<{
  shader: Exclude<ShaderName, 'glass'>
  type: GradientType
}>
export type GlassVariant = Readonly<{ shader: 'glass'; type: GradientType }>

/** One material-factory-owned uniform container and its stable node references. */
export interface GradientNodes {
  readonly uniforms: GradientUniforms
  readonly uTime: FloatNode
  readonly uLoadingTime: FloatNode
  readonly uSpeed: FloatNode
  readonly uNoiseDensity: FloatNode
  readonly uNoiseStrength: FloatNode
  readonly uFrequency: FloatNode
  readonly uAmplitude: FloatNode
  readonly uLoop: FloatNode
  readonly uLoopDuration: FloatNode
  readonly uIntensity: FloatNode
  readonly scalarRGB: readonly [Vec3Node, Vec3Node, Vec3Node]
  readonly vectorRGB: readonly [Vec3Node, Vec3Node, Vec3Node]
}

export interface GradientDeformation {
  /** Local deformed vertex position. */
  readonly positionNode: Vec3Node
  /** Finite normalized view-space lighting normal. */
  readonly normalNode: Vec3Node
  /** Local vPos-compatible fragment varying. */
  readonly position: Vec3Node
  /** Local deformed-normal fragment varying. */
  readonly normal: Vec3Node
  /** Canonical scalar varying. */
  readonly displacement: FloatNode
  /** Canonical vDistort-compatible varying. */
  readonly distortion: FloatNode
}

export interface GrainInput {
  readonly renderer: WebGPURenderer
  readonly lease: ManagedSceneLease
  readonly camera: Read<Camera>
  readonly size: Read<FrameSize>
  readonly settings: Read<
    Pick<ResolvedGradientSettings, 'grain' | 'grainBlending'>
  >
  readonly portableTransmission?: {
    readonly lifecycle: Pick<
      CanvasLifecycleContext,
      'settings' | 'rendererOwnership'
    >
    readonly mesh: Read<Mesh | undefined>
  }
}

export interface GrainHandle {
  update(): void
  render(delta: number): void
  dispose: Dispose
}

export interface EnvironmentInput {
  readonly lease: ManagedSceneLease
  readonly lifecycle?: Pick<
    CanvasLifecycleContext,
    'binding' | 'rendererOwnership' | 'rendererState'
  >
  invalidate(): void
  onState?: (state: EnvironmentState) => void
  onError?: (error: GradientError) => void
}

export interface EnvironmentHandle {
  readonly ambient: AmbientLight
  readonly state: EnvironmentState
  update(settings: Readonly<LightingSettings>, envBasePath?: string): void
  dispose: Dispose
}

export type FramePhase = 'controls' | 'animation'

export interface CanvasSettings {
  pixelDensity: number
  fov: number
  envBasePath: string
  respectReducedMotion: boolean
  portableTransmission?: boolean
}

export interface ScheduledWork {
  tick(delta: number): void
  active: Read<boolean>
}

export interface RenderReplacement {
  render(delta: number): void
}

export interface CanvasLifecycleContext {
  readonly settings: CanvasSettings
  readonly reducedMotion: boolean
  readonly active: boolean
  readonly canvas: HTMLCanvasElement | undefined
  readonly renderer: GradientRenderer | undefined
  readonly binding: RendererBinding | undefined
  readonly rendererState: RendererState
  readonly rendererOwnership: 'canvas' | 'host'
  readonly size: FrameSize
  invalidate(): void
  registerWork(phase: FramePhase, work: ScheduledWork): Dispose
  replaceRender(owner: symbol, replacement: RenderReplacement): Dispose
  subscribeAfterRender(
    listener: (frame: CompletedFrame<HTMLCanvasElement>) => void
  ): Dispose
  readonly environmentState: EnvironmentState
  setEnvironmentState(owner: symbol, state: EnvironmentState | undefined): void
  subscribeEnvironment(listener: (state: EnvironmentState) => void): Dispose
  reportError(error: GradientError): void
}

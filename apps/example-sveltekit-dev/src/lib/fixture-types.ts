import type {
  BackendPreference,
  CameraUpdate,
  CanvasFallbackState,
  ExternalSettingsInput,
  GradientSettingsInput,
  GradientType,
  ShaderName,
  RendererState,
  ResolvedGradientSettings,
  ResolvedExternalSettings,
} from '@shadergradient/svelte'

export interface FixtureCanvasConfig {
  backend?: BackendPreference
  pixelDensity?: number
  fov?: number
  envBasePath?: string
  respectReducedMotion?: boolean
  lazyLoad?: boolean
  threshold?: number
  rootMargin?: string
  preserveDrawingBuffer?: boolean
  powerPreference?: WebGLPowerPreference
  pointerEvents?: 'none' | 'auto'
}
export interface FixtureExternalConfig {
  enabled: boolean
  gradients: ExternalSettingsInput[]
}
export interface FixtureMeshObservation {
  uuid: string
  geometryUuid: string
  materialUuid: string
  geometryType: string
  materialType: string
  // Modern materials have no public variant brand; never echo requested inputs.
  shader: ShaderName | null
  type: GradientType | null
  materialFamily: 'classic' | 'node' | 'unknown'
  vertexCount: number
  position: [number, number, number]
  rotationRadians: [number, number, number]
  wireframe: boolean
  roughness: number | null
  transmission: number | null
  thickness: number | null
  ior: number | null
  metalness: number | null
  side: number | null
  transparent: boolean
  time: number | null
  loop: number | null
  loopDuration: number | null
  colors: [
    [number | null, number | null, number | null],
    [number | null, number | null, number | null],
    [number | null, number | null, number | null]
  ]
  uniformsIdentity: number
  uniformSlotIdentities: Record<string, number>
  timeSlotIdentity: number
  scalarUniforms: Record<string, number>
}
export interface FixtureErrorObservation {
  code: string
  message: string
}
export interface FixtureObservation {
  revision: number
  mounted: boolean
  visible: boolean
  reducedMotion: boolean
  fallback: CanvasFallbackState['status'] | null
  rendererState: RendererState | null
  requestedSettings: ResolvedGradientSettings
  canvas: null | {
    identity: number
    rendererIdentity: number
    cssWidth: number
    cssHeight: number
    bufferWidth: number
    bufferHeight: number
    dpr: number
    backend: 'webgpu' | 'webgl2' | null
    rendererFamily: 'common' | 'classic'
    contextIdentity: number | null
    contextLost: boolean | null
  }
  scene: null | {
    uuid: string
    cameraUuid: string
    environmentUuid: string | null
    camera: {
      fov: number | null
      zoom: number
      position: [number, number, number]
    }
    meshes: FixtureMeshObservation[]
    axesVisible: boolean
  }
  externalHost: null | {
    sceneUuid: string
    cameraUuid: string
    environmentUuid: string | null
    initialCameraUuid: string
    initialEnvironmentUuid: string | null
    rendererIdentity: number
    initialRendererIdentity: number
    gradientMeshCount: number
    requestedSettings: ResolvedExternalSettings[]
  }
  cameraUpdates: CameraUpdate[]
  errors: FixtureErrorObservation[]
  counters: {
    completedFrames: number
    rendererCalls: number
    copyCalls: number | null
    geometryDisposals: number
    materialDisposals: number
    textureDisposals: number
    passDisposals: number | null
    targetDisposals: number | null
    rendererDisposals: number | null
    rendererDisposalSettlements: number | null
    rendererDisposalErrors: number | null
    classicRendererDisposals: number
    contextLosses: number
  }
}
export interface GradientFixture {
  readonly version: 1
  update(patch: GradientSettingsInput): Promise<FixtureObservation>
  configureCanvas(patch: FixtureCanvasConfig): Promise<FixtureObservation>
  snapshot(): FixtureObservation
  lifecycle: {
    setMounted(mounted: boolean): Promise<FixtureObservation>
    setIndependentMounted(mounted: boolean): Promise<void>
    setVisible(visible: boolean): Promise<FixtureObservation>
    requestFrame(): Promise<FixtureObservation>
  }
  externalHost: {
    configure(config: FixtureExternalConfig): Promise<FixtureObservation>
    clear(): Promise<FixtureObservation>
  }
  mirrors?: unknown
}
declare global {
  interface Window {
    gradientFixture?: GradientFixture
  }
}

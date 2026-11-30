import type {
  CameraUpdate,
  CanvasFallbackState,
  ExternalSettingsInput,
  GradientSettingsInput,
  GradientType,
  ShaderName,
  BackendPreference,
  RendererBackend,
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
  /** Only classic materials publish their variant in a public compilation key. */
  shader: ShaderName | null
  type: GradientType | null
  position: [number, number, number]
  rotationRadians: [number, number, number]
  wireframe: boolean
  roughness: number | null
  time: number | null
  loop: number | null
  loopDuration: number | null
  transmission: number | null
  thickness: number | null
  ior: number | null
  metalness: number | null
  side: number | null
  transparent: boolean
  colors: [
    [number | null, number | null, number | null],
    [number | null, number | null, number | null],
    [number | null, number | null, number | null],
  ]
  uniformsIdentity: number
  timeSlotIdentity: number
  materialFamily: 'classic' | 'node' | 'unknown'
  vertexCount: number
  /** Actual scalar slots; values are pulled from material.userData, not props. */
  scalarUniforms: Record<string, number>
  uniformSlotIdentities: Record<string, number>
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
  /** Core-resolved inputs, not an assertion about compiled shader identity. */
  requestedSettings: ResolvedGradientSettings
  canvas: null | {
    identity: number
    rendererIdentity: number
    cssWidth: number
    cssHeight: number
    bufferWidth: number
    bufferHeight: number
    dpr: number
    backend: RendererBackend | null
    rendererFamily: 'classic' | 'common'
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
    /** Owned-main underlying common calls only; null while attribution is unknown. */
    rendererDisposals: number | null
    /** Separate actual classic-host calls; never added to the owned-main series. */
    classicRendererDisposals: number
    /** Settled async owned-main calls (fulfilled or rejected); same null coverage. */
    rendererDisposalSettlements: number | null
    /** Owned-main synchronous throws or async rejections; same null coverage. */
    rendererDisposalErrors: number | null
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

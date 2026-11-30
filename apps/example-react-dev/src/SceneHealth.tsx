import React, {
  Component,
  useEffect,
  useLayoutEffect,
  useRef,
  type MutableRefObject,
  type ReactNode,
} from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  useGradientCanvas,
  type RendererState,
  type GradientError,
} from '@shadergradient/react/webgpu'
import {
  ACESFilmicToneMapping,
  Mesh,
  SRGBColorSpace,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
  type Texture,
} from 'three'

export type ShaderPhaseReader = () => number | undefined
export interface EnvironmentObservation {
  status: 'disabled' | 'ready' | null
  textureUUID: string | null
  width: number | null
  height: number | null
  dataFingerprint: string | null
  fingerprintScope: string | null
}
interface EnvironmentCacheEntry {
  version: number
  sourceVersion: number
  snapshot: EnvironmentObservation
}
const unknownEnvironment: EnvironmentObservation = Object.freeze({
  status: null,
  textureUUID: null,
  width: null,
  height: null,
  dataFingerprint: null,
  fingerprintScope: null,
})
const disabledEnvironment: EnvironmentObservation = Object.freeze({
  ...unknownEnvironment,
  status: 'disabled',
})
const missingReadyEnvironment: EnvironmentObservation = Object.freeze({
  ...unknownEnvironment,
  status: 'ready',
})

// Only sampled decoded CPU image bytes are fingerprinted, once per texture/
// source version. This is not a raw HDR file hash; cache values retain scalars
// only and the facade never receives a Texture, image or data buffer.
function environmentSnapshot(
  texture: Texture | null,
  status: 'disabled' | 'ready',
  cache: WeakMap<Texture, EnvironmentCacheEntry>
): EnvironmentObservation {
  if (!texture)
    return status === 'disabled' ? disabledEnvironment : missingReadyEnvironment
  const image: unknown = texture.image
  const width =
    image &&
    typeof image === 'object' &&
    'width' in image &&
    typeof image.width === 'number' &&
    Number.isFinite(image.width)
      ? image.width
      : null
  const height =
    image &&
    typeof image === 'object' &&
    'height' in image &&
    typeof image.height === 'number' &&
    Number.isFinite(image.height)
      ? image.height
      : null
  const previous = cache.get(texture)
  if (
    previous?.version === texture.version &&
    previous.sourceVersion === texture.source.version &&
    previous.snapshot.status === status &&
    previous.snapshot.width === width &&
    previous.snapshot.height === height
  )
    return previous.snapshot
  let dataFingerprint: string | null = null
  let fingerprintScope: string | null = null
  if (
    image &&
    typeof image === 'object' &&
    'data' in image &&
    ArrayBuffer.isView(image.data) &&
    image.data.byteLength > 0
  ) {
    const data = image.data
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    const count = Math.min(4096, bytes.length)
    let hash = 0x811c9dc5
    for (let index = 0; index < count; index++) {
      const position =
        count === 1 ? 0 : Math.floor((index * (bytes.length - 1)) / (count - 1))
      hash = Math.imul(hash ^ bytes[position], 0x01000193)
    }
    dataFingerprint =
      'fnv1a32:' +
      (hash >>> 0).toString(16).padStart(8, '0') +
      ':' +
      bytes.length
    fingerprintScope = 'sampled-image-data-max4096-bytes'
  }
  const snapshot = {
    status,
    textureUUID: texture.uuid,
    width,
    height,
    dataFingerprint,
    fingerprintScope,
  }
  cache.set(texture, {
    version: texture.version,
    sourceVersion: texture.source.version,
    snapshot,
  })
  return snapshot
}

export interface SceneObservation {
  binding: 'common' | 'classic' | null
  backend: 'webgpu' | 'webgl2' | null
  rendererState: RendererState | null
  frame: {
    generation: number | null
    sequence: number
    width: number
    height: number
    path: 'direct' | 'grain' | null
    environment: 'disabled' | 'ready'
    environmentDetails?: EnvironmentObservation
  } | null
  material: {
    uuid: string
    type: string
    time: number | null
    speed: number | null
    roughness: number | null
    transmission: number | null
  } | null
  camera: {
    identity: string
    fov: number | null
    quaternion: number[]
    type: string
    position: number[]
    zoom: number | null
    projection: number[]
  } | null
  size: { width: number; height: number; dpr: number } | null
}

export function formatDiagnostics(value: unknown) {
  const seen = new WeakSet<object>()
  return JSON.stringify(
    value,
    (_key, entry: unknown) => {
      if (entry && typeof entry === 'object') {
        if (seen.has(entry)) return '[Repeated reference]'
        seen.add(entry)
        if (entry instanceof Error)
          return {
            name: entry.name,
            message: entry.message,
            cause: entry.cause,
          }
      }
      return entry
    },
    2
  )
}

export const emptyObservation: SceneObservation = {
  binding: null,
  backend: null,
  rendererState: null,
  frame: null,
  material: null,
  camera: null,
  size: null,
}

export class SceneBoundary extends Component<
  { children: ReactNode; onError: (message: string) => void },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error) {
    console.error('Color Studio scene initialization failed.', error)
    this.props.onError(error.message)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

// Material userData is Three's public user-owned metadata. The documented SDK
// uniform slots are observed, never written; no private mesh names or internals.
function gradientMaterial(scene: Scene): Material | undefined {
  let result: Material | undefined
  scene.traverse((object) => {
    if (result || !(object instanceof Mesh) || Array.isArray(object.material))
      return
    const slot: unknown = object.material.userData.uTime
    if (slot && typeof slot === 'object' && 'value' in slot)
      result = object.material
  })
  return result
}
function materialTime(material: Material | undefined): number | undefined {
  const value: unknown = material?.userData.uTime?.value
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}
function materialSnapshot(
  material: Material | undefined
): SceneObservation['material'] {
  if (!material) return null
  const speed: unknown = material.userData.uSpeed?.value
  return {
    uuid: material.uuid,
    type: material.type,
    time: materialTime(material) ?? null,
    speed: typeof speed === 'number' && Number.isFinite(speed) ? speed : null,
    roughness:
      'roughness' in material && typeof material.roughness === 'number'
        ? material.roughness
        : null,
    transmission:
      'transmission' in material && typeof material.transmission === 'number'
        ? material.transmission
        : null,
  }
}

export interface StudySnapshot {
  version: 1
  rendererState: {
    status: RendererState['status']
    generation: number
    backend: 'webgpu' | 'webgl2' | null
  } | null
  frame: {
    generation: number
    sequence: number
    width: number
    height: number
    shaderTime: number | null
    shaderSpeed: number | null
    environment: EnvironmentObservation
    camera: NonNullable<SceneObservation['camera']>
  } | null
  retirement: { requested: boolean; settled: boolean; failed: boolean }
  pendingGenerations: number[]
  errors: { code: string | null; message: string }[]
  rawElapsed: null
}

export interface StudyProbe {
  mount(): void
  requestRetirement(): void
  state(state: RendererState): void
  error(message: string, error?: GradientError): void
  retirementError(): void
  capture(value: SceneObservation): void
  observe(): StudySnapshot
}

// App-private inspection retains metadata only. A retained facade remains useful
// after same-document replacement; only original Canvas callbacks acknowledge
// aggregate retirement (including overlapping StrictMode generations).
export function createStudyProbe() {
  let mounted = false
  let rendererState: {
    status: RendererState['status']
    generation: number
    backend: 'webgpu' | 'webgl2' | null
  } | null = null
  let frame: {
    generation: number
    sequence: number
    width: number
    height: number
    shaderTime: number | null
    shaderSpeed: number | null
    environment: EnvironmentObservation
    camera: NonNullable<SceneObservation['camera']>
  } | null = null
  const pending = new Set<number>()
  let acknowledged = false
  const retirement = { requested: false, settled: false, failed: false }
  const errors: { code: string | null; message: string }[] = []
  const settle = () => {
    retirement.settled =
      retirement.requested && acknowledged && pending.size === 0
  }
  return {
    mount() {
      mounted = true
      retirement.requested = false
      retirement.settled = false
    },
    requestRetirement() {
      mounted = false
      retirement.requested = true
      settle()
    },
    state(state: RendererState) {
      if (state.status === 'disposed') {
        // Canvas publishes disposed only after its complete ownership aggregate.
        pending.clear()
        acknowledged = true
      } else if (state.status !== 'deferred') {
        pending.add(state.generation)
      }
      // Original Canvas callbacks already isolate retired scopes. A lazy
      // replacement owns a new local generation counter, which may restart at 1.
      rendererState = {
        status: state.status,
        generation: state.generation,
        backend: state.backend ?? null,
      }
      if (mounted && state.status === 'initializing') {
        retirement.requested = false
        retirement.settled = false
        acknowledged = false
      }
      if (state.status !== 'ready' && state.status !== 'initialized')
        frame = null
      if (state.status === 'retiring') retirement.requested = true
      settle()
    },
    error(message: string, error?: GradientError) {
      if (errors.length === 16) errors.shift()
      errors.push({ code: error?.code ?? null, message })
      if (!mounted || rendererState?.status === 'retiring')
        retirement.failed = true
    },
    retirementError() {
      if (!retirement.requested) return
      retirement.failed = true
      retirement.settled = true
      pending.clear()
    },
    capture(value: SceneObservation) {
      if (
        !mounted ||
        value.binding !== 'common' ||
        !value.frame ||
        value.frame.generation === null ||
        !value.camera ||
        value.frame.generation !== rendererState?.generation ||
        !['initialized', 'ready'].includes(rendererState.status)
      )
        return
      frame = {
        generation: value.frame.generation,
        sequence: value.frame.sequence,
        width: value.frame.width,
        height: value.frame.height,
        shaderTime: value.material?.time ?? null,
        shaderSpeed: value.material?.speed ?? null,
        environment: value.frame.environmentDetails ?? unknownEnvironment,
        camera: {
          ...value.camera,
          position: [...value.camera.position],
          quaternion: [...value.camera.quaternion],
          projection: [...value.camera.projection],
        },
      }
    },
    observe() {
      return {
        version: 1 as const,
        rendererState: rendererState && { ...rendererState },
        frame: frame && {
          ...frame,
          environment: { ...frame.environment },
          camera: {
            ...frame.camera,
            position: [...frame.camera.position],
            quaternion: [...frame.camera.quaternion],
            projection: [...frame.camera.projection],
          },
        },
        retirement: { ...retirement },
        pendingGenerations: [...pending],
        errors: errors.map((error) => ({ ...error })),
        rawElapsed: null,
      }
    },
  }
}

declare global {
  interface Window {
    shadergradientStudy?: Pick<StudyProbe, 'observe'>
  }
}

interface HealthProps {
  revision: number
  grain: boolean
  paused: boolean
  phaseReader: MutableRefObject<ShaderPhaseReader | null>
  onReady?: () => void
  onObservation: (observation: SceneObservation) => void
}

export function ModernSceneHealth({
  revision,
  grain,
  paused,
  phaseReader,
  onReady,
  onObservation,
}: HealthProps) {
  const lifecycle = useGradientCanvas()
  const get = useThree((state) => state.get)
  const environmentCache = useRef<WeakMap<Texture, EnvironmentCacheEntry>>()
  if (!environmentCache.current) environmentCache.current = new WeakMap()
  useLayoutEffect(() => {
    const readPhase = () => materialTime(gradientMaterial(get().scene))
    phaseReader.current = readPhase
    let lastPublished = -Infinity
    let reported = false
    let submissionDepth = 0
    let pendingPath: 'direct' | 'grain' | null = null
    const renderer =
      lifecycle.binding?.kind === 'common'
        ? lifecycle.binding.renderer
        : undefined
    const descriptor =
      renderer && Object.getOwnPropertyDescriptor(renderer, 'render')
    const original = renderer?.render
    const render =
      renderer && original
        ? function (
            this: NonNullable<typeof renderer>,
            scene: Object3D,
            camera: Camera
          ) {
            const outermost = submissionDepth === 0
            // Sample the destination before Three temporarily changes targets
            // for PassNode/output conversion. Nested scene texture submissions
            // are not this completed frame's selected final route.
            const defaultOutput =
              this === renderer &&
              renderer.getRenderTarget() === null &&
              renderer.getOutputRenderTarget() === null
            const root = get()
            const path =
              scene === root.scene && camera === root.camera
                ? 'direct'
                : 'isQuadMesh' in scene && scene.isQuadMesh === true
                ? 'grain'
                : null
            if (outermost) pendingPath = null
            submissionDepth++
            try {
              const result = original.call(this, scene, camera)
              if (
                outermost &&
                defaultOutput &&
                renderer.getRenderTarget() === null &&
                renderer.getOutputRenderTarget() === null
              )
                pendingPath = path
              return result
            } finally {
              submissionDepth--
            }
          }
        : undefined
    if (renderer && render && (!descriptor || descriptor.configurable)) {
      Object.defineProperty(renderer, 'render', {
        configurable: true,
        writable: true,
        value: render,
      })
    }
    const unsubscribe = lifecycle.subscribeAfterRender((frame) => {
      // Consume once even when this publication is throttled, not ready or
      // missing its material. A previous completed route must never leak into
      // a later frame that did not expose a qualifying original submission.
      const completedPath = pendingPath
      pendingPath = null
      const state = lifecycle.rendererState
      const environment = lifecycle.environmentState.status
      if (
        (state.status !== 'initialized' && state.status !== 'ready') ||
        (environment !== 'ready' && environment !== 'disabled') ||
        !lifecycle.binding
      )
        return
      const now = performance.now()
      if (reported && !paused && now - lastPublished < 250) return
      const root = get()
      const material = gradientMaterial(root.scene)
      if (!material) return
      // The canvas is a synchronous loan. Only scalar/array metadata escapes.
      if (!reported) {
        reported = true
        onReady?.()
      }
      lastPublished = now
      onObservation({
        binding: lifecycle.binding.kind,
        backend: lifecycle.binding.backend,
        rendererState: state,
        frame: {
          generation: state.generation,
          sequence: frame.sequence,
          width: frame.width,
          height: frame.height,
          path: completedPath,
          environment,
          environmentDetails: environmentSnapshot(
            root.scene.environment,
            environment,
            environmentCache.current!
          ),
        },
        material: materialSnapshot(material),
        camera: {
          identity: root.camera.uuid,
          fov:
            'fov' in root.camera && typeof root.camera.fov === 'number'
              ? root.camera.fov
              : null,
          quaternion: root.camera.quaternion.toArray(),
          type: root.camera.type,
          position: root.camera.position.toArray(),
          zoom: root.camera.zoom,
          projection: root.camera.projectionMatrix.toArray(),
        },
        size: {
          width: lifecycle.size.width,
          height: lifecycle.size.height,
          dpr: lifecycle.size.dpr,
        },
      })
    })
    lifecycle.invalidate()
    return () => {
      unsubscribe()
      if (renderer && render && renderer.render === render) {
        if (descriptor) Object.defineProperty(renderer, 'render', descriptor)
        else Reflect.deleteProperty(renderer, 'render')
      }
      if (phaseReader.current === readPhase) phaseReader.current = null
    }
  }, [
    lifecycle,
    get,
    revision,
    grain,
    paused,
    phaseReader,
    onReady,
    onObservation,
  ])
  return null
}

// The classic entry has no lifecycle callback. Observe actual completed public
// renderer.render calls to the default target (including the final grain pass),
// not a requested backend, a mesh name, or a pre-render Fiber tick.
export function ClassicSceneHealth({
  revision,
  grain,
  paused,
  phaseReader,
  onReady,
  onObservation,
  glass,
  needsEnvironment,
  ready,
  onError,
}: HealthProps & {
  glass: boolean
  needsEnvironment: boolean
  ready: boolean
  onError: (message: string) => void
}) {
  const root = useThree()
  const { gl, scene, camera, invalidate, setFrameloop, frameloop } = root
  const settled = useRef(0)
  const matrices = useRef<Float64Array | null>(null)
  if (matrices.current === null) matrices.current = new Float64Array(32)
  useLayoutEffect(() => {
    const readPhase = () => materialTime(gradientMaterial(scene))
    phaseReader.current = readPhase
    const descriptor = Object.getOwnPropertyDescriptor(gl, 'render')
    const original = gl.render
    let failed = false
    let lastPublished = -Infinity
    let reported = false
    const render: typeof gl.render = function (
      this: typeof gl,
      renderScene,
      renderCamera
    ) {
      const result = original.call(this, renderScene, renderCamera)
      if (
        this !== gl ||
        failed ||
        gl.getRenderTarget() !== null ||
        gl.getContext().isContextLost() ||
        (needsEnvironment && !scene.environment)
      )
        return result
      const now = performance.now()
      if (reported && !paused && now - lastPublished < 250) return result
      const material = gradientMaterial(scene)
      if (!material) return result
      if (!reported) {
        reported = true
        onReady?.()
      }
      lastPublished = now
      const context = gl.getContext()
      onObservation({
        binding: 'classic',
        backend:
          typeof WebGL2RenderingContext !== 'undefined' &&
          context instanceof WebGL2RenderingContext
            ? 'webgl2'
            : null,
        rendererState: null,
        frame: {
          generation: null,
          sequence: gl.info.render.frame,
          width: gl.domElement.width,
          height: gl.domElement.height,
          path:
            renderScene === scene && renderCamera === camera
              ? 'direct'
              : 'grain',
          environment: needsEnvironment ? 'ready' : 'disabled',
        },
        material: materialSnapshot(material),
        camera: {
          identity: camera.uuid,
          fov:
            'fov' in camera && typeof camera.fov === 'number'
              ? camera.fov
              : null,
          quaternion: camera.quaternion.toArray(),
          type: camera.type,
          position: camera.position.toArray(),
          zoom: camera.zoom,
          projection: camera.projectionMatrix.toArray(),
        },
        size: {
          width: root.size.width,
          height: root.size.height,
          dpr: gl.getPixelRatio(),
        },
      })
      return result
    }
    Object.defineProperty(gl, 'render', {
      configurable: true,
      writable: true,
      value: render,
    })
    const previous = gl.debug.onShaderError
    const shaderError: NonNullable<typeof previous> = (
      context,
      program,
      vertex,
      fragment
    ) => {
      failed = true
      onError(
        'The selected classic shader failed to compile. No substitute material is displayed.'
      )
      previous?.(context, program, vertex, fragment)
    }
    gl.debug.onShaderError = shaderError
    const contextLost = () => {
      failed = true
      onError('The classic WebGL context was lost. Reload to restore it.')
    }
    gl.domElement.addEventListener('webglcontextlost', contextLost)
    invalidate()
    return () => {
      if (phaseReader.current === readPhase) phaseReader.current = null
      if (gl.render === render) {
        if (descriptor) Object.defineProperty(gl, 'render', descriptor)
        else Reflect.deleteProperty(gl, 'render')
      }
      if (gl.debug.onShaderError === shaderError)
        gl.debug.onShaderError = previous
      gl.domElement.removeEventListener('webglcontextlost', contextLost)
    }
  }, [
    gl,
    scene,
    camera,
    root.size.width,
    root.size.height,
    invalidate,
    revision,
    grain,
    paused,
    phaseReader,
    needsEnvironment,
    onReady,
    onObservation,
    onError,
  ])

  useLayoutEffect(() => {
    if (!glass) return
    const colorSpace = gl.outputColorSpace
    const toneMapping = gl.toneMapping
    const exposure = gl.toneMappingExposure
    gl.outputColorSpace = SRGBColorSpace
    gl.toneMapping = ACESFilmicToneMapping
    gl.toneMappingExposure = 1
    invalidate()
    return () => {
      gl.outputColorSpace = colorSpace
      gl.toneMapping = toneMapping
      gl.toneMappingExposure = exposure
    }
  }, [gl, glass, invalidate])

  useEffect(() => {
    const desired = paused && ready ? 'demand' : 'always'
    if (frameloop !== desired) setFrameloop(desired)
    settled.current = 0
    invalidate()
  })
  useLayoutEffect(() => {
    if (!paused || !ready) return
    const canvas = gl.domElement
    let dragging = false
    const wake = () => {
      settled.current = 0
      invalidate()
    }
    const down = () => {
      dragging = true
      wake()
    }
    const move = () => {
      if (dragging) wake()
    }
    const up = () => {
      if (dragging) {
        dragging = false
        wake()
      }
    }
    canvas.addEventListener('pointerdown', down, true)
    canvas.addEventListener('wheel', wake, { passive: true, capture: true })
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    return () => {
      canvas.removeEventListener('pointerdown', down, true)
      canvas.removeEventListener('wheel', wake, true)
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
    }
  }, [gl, paused, ready, invalidate])
  useFrame(() => {
    if (!paused || !ready) return
    camera.updateMatrixWorld()
    let moved = false
    const cached = matrices.current!
    for (let index = 0; index < 16; index++) {
      const world = camera.matrixWorld.elements[index]
      const projection = camera.projectionMatrix.elements[index]
      if (
        Math.abs(cached[index] - world) > 1e-8 ||
        Math.abs(cached[index + 16] - projection) > 1e-8
      )
        moved = true
      cached[index] = world
      cached[index + 16] = projection
    }
    settled.current = moved ? 0 : settled.current + 1
    if (settled.current < 2) invalidate()
  })
  return null
}

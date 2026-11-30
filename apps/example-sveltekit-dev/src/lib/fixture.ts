import { tick } from 'svelte'
import {
  BufferGeometry,
  Material,
  Mesh,
  PerspectiveCamera,
  Vector2,
  Texture,
  type Camera,
  type Scene,
} from 'three'
import type {
  CameraUpdate,
  GradientError,
  RendererState,
  GradientType,
  ShaderName,
} from '@shadergradient/svelte'
import type {
  FixtureMeshObservation,
  FixtureObservation,
} from './fixture-types'
import type { GradientRenderer, GradientUniforms } from '@shadergradient/three'
import {
  isCommonRenderer,
  selectedBackend,
  webglContext,
} from './renderer-observation'
import { observeOwnedRendererDisposals } from './renderer-disposal-observer'
import {
  resolveExternalSettings,
  resolveGradientSettings,
  type ExternalSettingsInput,
  type GradientSettingsInput,
} from '@shadergradient/core'

export interface SceneProbe {
  scene: Scene
  renderer: GradientRenderer
  camera(): Camera
  invalidate(): void
  frames: number
  frameWidth: number
  frameHeight: number
  initialCameraUuid: string
  initialEnvironmentUuid: string | null
}

export interface NativeCanvasCallbacks {
  readonly token: object
  error(error: GradientError): void
  cameraUpdate(update: CameraUpdate): void
}

export interface FixtureObserver {
  counters: FixtureObservation['counters']
  identity(object: object): number
  beginCanvas(token: object): void
  endCanvas(token: object): void
  isCurrentCanvas(token: object): boolean
  connect(
    probe: SceneProbe,
    kind: 'native' | 'host',
    token?: object
  ): () => void
  complete(probe: SceneProbe): void
  snapshot(): FixtureObservation
  operation(
    change: () => void,
    target?: 'native' | 'host',
    teardown?: boolean,
    expectedVisible?: boolean
  ): Promise<FixtureObservation>
  error(error: GradientError, target?: 'native' | 'host', token?: object): void
  rendererState(state: RendererState, token: object): void
  rendererReady(token?: object): boolean
  observeVisibility(
    element: HTMLElement,
    options: IntersectionObserverInit
  ): () => void
  cameraUpdate(update: CameraUpdate): void
  notify(): void
  dispose(): void
}

export function createFixtureObserver(read: {
  mounted(): boolean
  wrapper(): HTMLElement | undefined
  respectReducedMotion(): boolean
  lazyLoad(): boolean
  density(): number
  fov(): number
  settings(): GradientSettingsInput
  externalSettings(): ExternalSettingsInput[]
}): FixtureObserver {
  let revision = 0
  let disposed = false
  let native: SceneProbe | undefined
  let host: SceneProbe | undefined
  let currentCanvas: object | undefined
  let latestCanvas: object | undefined
  // These are the consumer's real public Three refs, not package-private state.
  const lifecycle = {
    refs: () => ({ native: native ?? null, host: host ?? null }),
    classes: { Texture, BufferGeometry, Material },
  }
  type LifecycleWindow = Window & { gradientLifecycle?: typeof lifecycle }
  function exposeLifecycle() {
    if (
      typeof window !== 'undefined' &&
      (import.meta.env.DEV || import.meta.env.VITE_GRADIENT_FIXTURE === '1')
    )
      (window as LifecycleWindow).gradientLifecycle = lifecycle
  }
  let visible = false
  let media: MediaQueryList | undefined
  let currentError: GradientError | undefined
  let currentErrorTarget: 'native' | 'host' = 'native'
  let rendererState: RendererState | null = null
  const cameraUpdates: CameraUpdate[] = []
  const errors: { code: string; message: string }[] = []
  const nativePhases = new WeakMap<object, RendererState['status']>()
  const listeners = new Set<() => void>()
  const identities = new WeakMap<object, number>()
  let nextIdentity = 1
  const counters: FixtureObservation['counters'] = {
    completedFrames: 0,
    rendererCalls: 0,
    copyCalls: null,
    geometryDisposals: 0,
    materialDisposals: 0,
    textureDisposals: 0,
    passDisposals: null,
    targetDisposals: null,
    rendererDisposals: null,
    rendererDisposalSettlements: null,
    rendererDisposalErrors: null,
    classicRendererDisposals: 0,
    contextLosses: 0,
  }
  // This precedes child Canvas owner construction, not its later instance disposal gate.
  const disposalObservation = observeOwnedRendererDisposals(counters)
  const size = new Vector2()
  function identity(object: object): number {
    let value = identities.get(object)
    if (!value) {
      value = nextIdentity++
      identities.set(object, value)
    }
    return value
  }
  function notify() {
    for (const listener of listeners) listener()
  }
  function error(
    error: GradientError,
    target: 'native' | 'host' = 'native',
    token?: object
  ) {
    if (
      disposed ||
      (target === 'native' && (!token || token !== currentCanvas))
    ) {
      // A retired native scope may still report its genuine aggregate failure.
      // Preserve diagnostics, never the current surface's error or fallback.
      if (
        target === 'native' &&
        token &&
        nativePhases.get(token) === 'retiring'
      )
        errors.push({ code: error.code, message: error.message })
      return
    }
    currentError = error
    currentErrorTarget = target
    errors.push({ code: error.code, message: error.message })
    void tick().then(notify)
  }
  function meshObservation(mesh: Mesh): FixtureMeshObservation {
    const material = Array.isArray(mesh.material)
      ? mesh.material[0]
      : mesh.material
    const uniforms = material.userData as GradientUniforms
    const scalar = (name: keyof GradientUniforms): number | null => {
      const slot = uniforms[name]
      return slot &&
        'value' in slot &&
        typeof slot.value === 'number' &&
        Number.isFinite(slot.value)
        ? slot.value
        : null
    }
    const rgb = (
      r: keyof GradientUniforms,
      g: keyof GradientUniforms,
      b: keyof GradientUniforms
    ): [number | null, number | null, number | null] => [
      scalar(r),
      scalar(g),
      scalar(b),
    ]
    const uniformSlotIdentities: Record<string, number> = {}
    const scalarUniforms: Record<string, number> = {}
    for (const [key, slot] of Object.entries(uniforms)) {
      if (typeof slot === 'object' && slot !== null && 'value' in slot) {
        uniformSlotIdentities[key] = identity(slot)
        if (typeof slot.value === 'number' && Number.isFinite(slot.value))
          scalarUniforms[key] = slot.value
      }
    }
    const materialFamily: FixtureMeshObservation['materialFamily'] =
      'isNodeMaterial' in material && material.isNodeMaterial === true
        ? 'node'
        : 'isMeshPhysicalMaterial' in material &&
          material.isMeshPhysicalMaterial === true
        ? 'classic'
        : 'unknown'
    // Only the native classic material exposes its actual compilation-key variant.
    const variant =
      materialFamily === 'classic'
        ? /^(defaults|positionMix|cosmic|glass):(plane|sphere|waterPlane)$/.exec(
            material.customProgramCacheKey()
          )
        : null
    const optical = (
      name:
        | 'roughness'
        | 'transmission'
        | 'thickness'
        | 'ior'
        | 'metalness'
        | 'side'
    ): number | null => {
      const value: unknown = Reflect.get(material, name)
      return typeof value === 'number' && Number.isFinite(value) ? value : null
    }
    return {
      uuid: mesh.uuid,
      geometryUuid: mesh.geometry.uuid,
      materialUuid: material.uuid,
      geometryType: mesh.geometry.type,
      materialType: material.type,
      shader: variant ? (variant[1] as ShaderName) : null,
      type: variant ? (variant[2] as GradientType) : null,
      materialFamily,
      vertexCount: mesh.geometry.getAttribute('position')?.count ?? 0,
      position: [mesh.position.x, mesh.position.y, mesh.position.z],
      rotationRadians: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
      wireframe: 'wireframe' in material && material.wireframe === true,
      roughness: optical('roughness'),
      transmission: optical('transmission'),
      thickness: optical('thickness'),
      ior: optical('ior'),
      metalness: optical('metalness'),
      side: optical('side'),
      transparent: material.transparent,
      time: scalar('uTime'),
      loop: scalar('uLoop'),
      loopDuration: scalar('uLoopDuration'),
      colors: [
        rgb('uC1r', 'uC1g', 'uC1b'),
        rgb('uC2r', 'uC2g', 'uC2b'),
        rgb('uC3r', 'uC3g', 'uC3b'),
      ],
      uniformsIdentity: identity(uniforms),
      uniformSlotIdentities,
      timeSlotIdentity: identity(uniforms.uTime),
      scalarUniforms,
    }
  }
  function meshes(scene: Scene): FixtureMeshObservation[] {
    const result: FixtureMeshObservation[] = []
    scene.traverse((object) => {
      if (object instanceof Mesh && object.name === 'shadergradient-mesh')
        result.push(meshObservation(object))
    })
    return result
  }
  function fallback(): FixtureObservation['fallback'] {
    return (
      (read.wrapper()?.querySelector<HTMLElement>('[data-native-fallback]')
        ?.dataset.nativeFallback as FixtureObservation['fallback']) ?? null
    )
  }
  function snapshot(): FixtureObservation {
    const probe = native
    let canvas: FixtureObservation['canvas'] = null
    let scene: FixtureObservation['scene'] = null
    if (probe) {
      const renderer = probe.renderer
      const element = renderer.domElement
      const rect = element.getBoundingClientRect()
      const camera = probe.camera()
      let axesVisible = false
      probe.scene.traverse((object) => {
        if (object.type === 'AxesHelper' && object.visible) axesVisible = true
      })
      const context = webglContext(renderer)
      canvas = {
        identity: identity(element),
        rendererIdentity: identity(renderer),
        cssWidth: rect.width,
        cssHeight: rect.height,
        bufferWidth: element.width,
        bufferHeight: element.height,
        dpr: renderer.getPixelRatio(),
        backend: selectedBackend(renderer) ?? null,
        rendererFamily: isCommonRenderer(renderer) ? 'common' : 'classic',
        contextIdentity: context ? identity(context) : null,
        contextLost: context?.isContextLost() ?? null,
      }
      scene = {
        uuid: probe.scene.uuid,
        cameraUuid: camera.uuid,
        environmentUuid: probe.scene.environment?.uuid ?? null,
        camera: {
          fov: camera instanceof PerspectiveCamera ? camera.fov : null,
          zoom: 'zoom' in camera ? Number(camera.zoom) : 1,
          position: [camera.position.x, camera.position.y, camera.position.z],
        },
        meshes: meshes(probe.scene),
        axesVisible,
      }
    }
    return {
      revision,
      mounted: read.mounted(),
      visible,
      reducedMotion: read.respectReducedMotion() && (media?.matches ?? false),
      fallback: fallback(),
      rendererState,
      requestedSettings: resolveGradientSettings(read.settings()),
      canvas,
      scene,
      externalHost: host
        ? {
            sceneUuid: host.scene.uuid,
            cameraUuid: host.camera().uuid,
            environmentUuid: host.scene.environment?.uuid ?? null,
            initialCameraUuid: host.initialCameraUuid,
            initialEnvironmentUuid: host.initialEnvironmentUuid,
            rendererIdentity: identity(host.renderer),
            initialRendererIdentity: identity(host.renderer),
            gradientMeshCount: meshes(host.scene).length,
            requestedSettings: read
              .externalSettings()
              .map(resolveExternalSettings),
          }
        : null,
      cameraUpdates: cameraUpdates.slice(),
      errors: errors.slice(),
      counters: { ...counters },
    }
  }
  function finalSize(probe: SceneProbe): boolean {
    const element = probe.renderer.domElement
    const rect = element.getBoundingClientRect()
    probe.renderer.getSize(size)
    const dpr = probe.renderer.getPixelRatio()
    const expected =
      probe === native
        ? read.wrapper()?.getBoundingClientRect()
        : element.parentElement?.getBoundingClientRect()
    if (
      expected &&
      (Math.abs(rect.width - expected.width) >= 1 ||
        Math.abs(rect.height - expected.height) >= 1)
    )
      return false
    if (
      probe === native &&
      (dpr !== read.density() ||
        (probe.camera() instanceof PerspectiveCamera &&
          (probe.camera() as PerspectiveCamera).fov !== read.fov()))
    )
      return false
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      Math.abs(size.x - rect.width) < 1 &&
      Math.abs(size.y - rect.height) < 1 &&
      Math.abs(probe.frameWidth - rect.width) < 1 &&
      Math.abs(probe.frameHeight - rect.height) < 1 &&
      element.width === Math.max(1, Math.floor(size.x * dpr)) &&
      element.height === Math.max(1, Math.floor(size.y * dpr))
    )
  }
  async function operation(
    change: () => void,
    target: 'native' | 'host' = 'native',
    teardown = false,
    expectedVisible?: boolean
  ): Promise<FixtureObservation> {
    revision++
    const before = target === 'native' ? native : host
    const beforeFrames = before?.frames ?? 0
    let synchronized = false
    let ended = false
    const { promise, resolve, reject } =
      Promise.withResolvers<FixtureObservation>()
    const inspect = () => {
      if (!synchronized || ended) return
      const probe = target === 'native' ? native : host
      const status = fallback()
      if (
        !disposed &&
        expectedVisible !== undefined &&
        visible !== expectedVisible
      )
        return
      const terminal =
        (!!currentError && currentErrorTarget === target) ||
        (target === 'native' &&
          ((!read.mounted() && !probe) ||
            (!visible && read.lazyLoad() && status === 'deferred' && !probe) ||
            status === 'unsupported' ||
            status === 'error'))
      if (
        disposed ||
        (teardown && !probe) ||
        terminal ||
        (target === 'native' &&
          rendererState &&
          ['lost', 'error', 'unsupported'].includes(rendererState.status)) ||
        (probe &&
          (probe !== before || probe.frames > beforeFrames) &&
          finalSize(probe))
      ) {
        ended = true
        resolve(snapshot())
      }
    }
    listeners.add(inspect)
    const timeout = window.setTimeout(() => {
      ended = true
      reject(
        new Error(
          `gradientFixture revision ${revision}: no completed ${target} frame with final CSS/buffer dimensions within 10000ms; fallback=${fallback()}, mounted=${read.mounted()}, visible=${visible}`
        )
      )
    }, 10000)
    try {
      change()
      await tick()
      // Child teardown and the framework's deferred resource disposal complete first.
      await Promise.resolve()
      synchronized = true
      inspect()
      // Explicit redraw is intentionally fixture-only; spontaneous native invalidations remain observable via snapshot.
      if (!ended) (target === 'native' ? native : host)?.invalidate()
      return await promise
    } finally {
      clearTimeout(timeout)
      listeners.delete(inspect)
    }
  }
  function connect(probe: SceneProbe, kind: 'native' | 'host', token?: object) {
    if (disposed || (kind === 'native' && (!token || token !== currentCanvas)))
      return () => {}
    if (kind === 'native') {
      native = probe
      disposalObservation?.track(probe.renderer, token!)
    } else host = probe
    exposeLifecycle()
    notify()
    return () => {
      if (kind === 'native' && native === probe) native = undefined
      if (kind === 'host' && host === probe) host = undefined
      void tick().then(notify)
    }
  }
  function complete(probe: SceneProbe) {
    if (disposed || (probe !== native && probe !== host)) return
    probe.frames++
    counters.completedFrames++
    probe.renderer.getSize(size)
    probe.frameWidth = size.x
    probe.frameHeight = size.y
    if (
      (probe === native && currentErrorTarget === 'native') ||
      (probe === host && currentErrorTarget === 'host')
    )
      currentError = undefined
    notify()
  }
  function observeVisibility(
    element: HTMLElement,
    options: IntersectionObserverInit
  ) {
    const motion =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : undefined
    media = motion
    const changed = () => notify()
    motion?.addEventListener('change', changed)
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? undefined
        : new IntersectionObserver((entries) => {
            for (const entry of entries)
              if (entry.target === element) {
                visible =
                  entry.isIntersecting &&
                  entry.boundingClientRect.width > 0 &&
                  entry.boundingClientRect.height > 0
                void tick().then(notify)
              }
          }, options)
    if (observer) observer.observe(element)
    else {
      const rect = element.getBoundingClientRect()
      visible = rect.width > 0 && rect.height > 0
    }
    return () => {
      observer?.disconnect()
      motion?.removeEventListener('change', changed)
    }
  }
  return {
    counters,
    identity,
    beginCanvas(token) {
      if (disposed) return
      currentCanvas = latestCanvas = token
      native = undefined
      rendererState = null
      if (currentErrorTarget === 'native') currentError = undefined
      disposalObservation?.begin(token)
      notify()
    },
    endCanvas(token) {
      disposalObservation?.end(token)
      if (currentCanvas === token) currentCanvas = undefined
      notify()
    },
    isCurrentCanvas: (token) => !disposed && token === currentCanvas,
    connect,
    complete,
    snapshot,
    operation,
    error,
    rendererState(state, token) {
      nativePhases.set(token, state.status)
      // Retired Canvas callbacks can settle only their own numeric coverage record.
      disposalObservation?.rendererState(state, token)
      if (
        disposed ||
        (token !== currentCanvas &&
          (currentCanvas !== undefined || token !== latestCanvas))
      )
        return
      rendererState = state
      if (state.status === 'initializing') currentError = undefined
      notify()
    },
    rendererReady: (token) =>
      !disposed &&
      token !== undefined &&
      token === currentCanvas &&
      rendererState?.status === 'ready',
    observeVisibility,
    cameraUpdate(update: CameraUpdate) {
      cameraUpdates.push(update)
    },
    notify,
    dispose() {
      disposed = true
      disposalObservation?.stop()
      void tick().then(notify)
      if (typeof window !== 'undefined') {
        const target = window as LifecycleWindow
        if (target.gradientLifecycle === lifecycle)
          delete target.gradientLifecycle
      }
    },
  }
}

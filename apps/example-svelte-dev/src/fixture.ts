import { resolveExternalSettings } from '@shadergradient/core'
import { tick } from 'svelte'
import type {
  CameraUpdate,
  CanvasFallbackState,
  GradientError,
  GradientSettingsInput,
  GradientType,
  ShaderName,
  RendererState,
  ResolvedGradientSettings,
} from '@shadergradient/svelte'
import {
  BufferGeometry,
  Material,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  Texture,
} from 'three'
import type { Camera, Scene } from 'three'
import type { GradientRenderer, GradientUniforms } from '@shadergradient/three'
import { getRendererBackend } from '@shadergradient/three'
import { WebGPURenderer } from 'three/webgpu'
import type {
  FixtureCanvasConfig,
  FixtureExternalConfig,
  FixtureMeshObservation,
  FixtureObservation,
  GradientFixture,
} from './fixture-types'

export interface SceneProbe {
  scene: Scene
  renderer: GradientRenderer
  dom: HTMLElement
  camera(): Camera
  invalidate(): void
  frames: number
  width: number
  height: number
  bufferWidth: number
  bufferHeight: number
  dpr: number
  initialCameraUuid: string
  initialEnvironmentUuid: string | null
  initialRendererIdentity: number
}
export type MirrorSceneRefs = Pick<SceneProbe, 'renderer' | 'scene' | 'camera'>
/** Renderer family is only a narrowing aid, never evidence of selected backend. */
export function isCommonRenderer(
  renderer: GradientRenderer
): renderer is WebGPURenderer {
  return 'isWebGPURenderer' in renderer && renderer.isWebGPURenderer === true
}
export function rendererBackend(renderer: GradientRenderer) {
  return isCommonRenderer(renderer)
    ? (getRendererBackend(renderer) ?? null)
    : ('webgl2' as const)
}
/** Inspect the existing initialized context; never acquire one on a canvas. */
export function rendererContext(
  renderer: GradientRenderer
): WebGL2RenderingContext | null {
  if (rendererBackend(renderer) !== 'webgl2') return null
  const context = renderer.getContext()
  return context && typeof context === 'object' && 'isContextLost' in context
    ? (context as WebGL2RenderingContext)
    : null
}
export function rendererContextLost(
  renderer: GradientRenderer
): boolean | null {
  return rendererContext(renderer)?.isContextLost() ?? null
}
export interface FixtureController {
  api: GradientFixture
  counters: FixtureObservation['counters']
  identity(value: object): number
  notify(): void
  frameEligible(channel: 'main' | 'external', token?: object): boolean
  attach(
    channel: 'main' | 'external',
    probe: SceneProbe,
    token?: object
  ): () => void
  beginCanvas(token: object): void
  endCanvas(token: object): void
  isCanvasCurrent(token: object): boolean
  setIntersection(value: boolean): void
  setReducedMotion(value: boolean): void
  setFallback(value: CanvasFallbackState['status'] | null, token?: object): void
  cameraUpdate(update: CameraUpdate, token?: object): boolean
  rendererState(state: RendererState, token: object): boolean
  error(error: GradientError, token?: object): boolean
  hostError(cause: unknown): void
  dispose(): void
}
interface FixtureBindings {
  wrapper(): HTMLElement | undefined
  config(): FixtureCanvasConfig
  mounted(): boolean
  external(): FixtureExternalConfig
  requestedSettings(): ResolvedGradientSettings
  update(patch: GradientSettingsInput): void
  configure(patch: FixtureCanvasConfig): void
  setMounted(value: boolean): void
  setIndependentMounted(value: boolean): void
  setVisible(value: boolean): void
  setExternal(value: FixtureExternalConfig): void
}

interface DisposalObservationCounters {
  rendererDisposals: number | null
  rendererDisposalSettlements: number | null
  rendererDisposalErrors: number | null
}

// Metadata lives on each observer function, not in a renderer/root registry.
// The stable key also recognizes predecessors from earlier HMR module instances.
const disposalForwarderMetadata = Symbol.for(
  'shadergradient/plain-studio/disposal-forwarder/v1'
)
interface DisposalForwarderMetadata {
  active: boolean
  readonly predecessorDescriptor: Readonly<PropertyDescriptor> | undefined
}
interface CanvasRootObservation {
  pending: boolean
  ended: boolean
  status: RendererState['status']
  generation: number
}
interface DisposalObservationContext {
  readonly counters: DisposalObservationCounters
  readonly tracked: WeakSet<WebGPURenderer>
  readonly started: WeakSet<WebGPURenderer>
  readonly roots: WeakMap<object, CanvasRootObservation>
  installed: boolean
  stopRequested: boolean
  outstanding: number
  inFlight: number
  unattributed: number
  uncertain: boolean
  calls: number
  settlements: number
  errors: number
  forwarder?: WebGPURenderer['dispose']
  metadata?: DisposalForwarderMetadata
}

function publishDisposalCounters(context: DisposalObservationContext) {
  const known =
    context.installed && !context.uncertain && context.unattributed === 0
  // Keep the owned-main lifecycle series internally consistent: host classic
  // disposal has its own counter and cannot be added to common settlements.
  context.counters.rendererDisposals = known ? context.calls : null
  context.counters.rendererDisposalSettlements = known
    ? context.settlements
    : null
  context.counters.rendererDisposalErrors = known ? context.errors : null
}

function finishDisposalObservation(context: DisposalObservationContext) {
  const metadata = context.metadata
  if (
    !metadata?.active ||
    !context.stopRequested ||
    context.outstanding !== 0 ||
    context.inFlight !== 0
  )
    return
  // A stop request is not retirement: dynamic super.dispose() still needs the
  // observer until every tracked renderer's real underlying call has settled.
  metadata.active = false
  const prototype = WebGPURenderer.prototype
  const current = Object.getOwnPropertyDescriptor(prototype, 'dispose')
  if (current?.value !== context.forwarder) return
  let predecessor = metadata.predecessorDescriptor
  while (predecessor && typeof predecessor.value === 'function') {
    const previous: DisposalForwarderMetadata | undefined =
      Object.getOwnPropertyDescriptor(
        predecessor.value,
        disposalForwarderMetadata
      )?.value
    if (!previous || previous.active !== false) break
    predecessor = previous.predecessorDescriptor
  }
  if (predecessor) Object.defineProperty(prototype, 'dispose', predecessor)
  else Reflect.deleteProperty(prototype, 'dispose')
}

function settleObservedDisposal(
  context: DisposalObservationContext,
  first: boolean,
  failed: boolean,
  asynchronous: boolean
) {
  context.inFlight -= 1
  if (first) context.outstanding -= 1
  if (asynchronous) context.settlements += 1
  if (failed) context.errors += 1
  publishDisposalCounters(context)
  finishDisposalObservation(context)
}

// This independent factory retains only numeric/weak observation state and the
// original public method. Async callbacks never retain the renderer or fixture.
function createDisposalForwarder(
  original: WebGPURenderer['dispose'],
  context: DisposalObservationContext
) {
  return function (this: WebGPURenderer) {
    const measured = context.tracked.has(this)
    const first = measured && !context.started.has(this)
    if (measured) {
      if (first) context.started.add(this)
      context.calls += 1
      context.inFlight += 1
      publishDisposalCounters(context)
    }
    let result: Promise<void>
    try {
      result = Reflect.apply(original, this, arguments)
    } catch (cause) {
      if (measured) settleObservedDisposal(context, first, true, false)
      throw cause
    }
    if (measured) {
      // Return the same promise; these nonthrowing observers consume rejection.
      void result.then(
        () => settleObservedDisposal(context, first, false, true),
        () => settleObservedDisposal(context, first, true, true)
      )
    }
    return result
  }
}

function observeOwnedRendererDisposals(counters: DisposalObservationCounters) {
  const context: DisposalObservationContext = {
    counters,
    tracked: new WeakSet(),
    started: new WeakSet(),
    roots: new WeakMap(),
    installed: false,
    stopRequested: false,
    outstanding: 0,
    inFlight: 0,
    unattributed: 0,
    uncertain: false,
    calls: 0,
    settlements: 0,
    errors: 0,
  }
  if (
    typeof window !== 'undefined' &&
    (import.meta.env.DEV || import.meta.env.VITE_GRADIENT_FIXTURE === '1')
  ) {
    const prototype = WebGPURenderer.prototype
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'dispose')
    if (
      (descriptor?.configurable !== false || descriptor.writable === true) &&
      (descriptor !== undefined || Object.isExtensible(prototype))
    ) {
      const forwarder = createDisposalForwarder(prototype.dispose, context)
      const metadata: DisposalForwarderMetadata = {
        active: true,
        predecessorDescriptor: descriptor
          ? Object.freeze({ ...descriptor })
          : undefined,
      }
      Object.defineProperty(forwarder, disposalForwarderMetadata, {
        value: metadata,
      })
      Object.defineProperty(prototype, 'dispose', {
        configurable: descriptor?.configurable ?? true,
        enumerable: descriptor?.enumerable ?? false,
        writable:
          descriptor && 'writable' in descriptor ? descriptor.writable : true,
        value: forwarder,
      })
      context.forwarder = forwarder
      context.metadata = metadata
      context.installed = true
    }
  }
  publishDisposalCounters(context)
  return {
    begin(token: object) {
      context.roots.set(token, {
        pending: false,
        ended: false,
        status: 'deferred',
        generation: 0,
      })
    },
    rendererState(token: object, state: RendererState) {
      const root = context.roots.get(token)
      if (!root || !context.installed) return
      if (
        !root.ended &&
        !context.stopRequested &&
        state.status === 'initializing' &&
        (root.status !== 'initializing' || root.generation !== state.generation)
      ) {
        if (root.pending) context.uncertain = true
        else {
          root.pending = true
          context.unattributed += 1
        }
      } else if (
        root.pending &&
        (state.status === 'error' ||
          state.status === 'unsupported' ||
          state.status === 'lost' ||
          state.status === 'retiring' ||
          state.status === 'disposed')
      ) {
        context.uncertain = true
        root.pending = false
        context.unattributed -= 1
      }
      root.status = state.status
      root.generation = state.generation
      publishDisposalCounters(context)
    },
    track(token: object, renderer: WebGPURenderer) {
      const root = context.roots.get(token)
      if (
        !root ||
        root.ended ||
        !context.installed ||
        context.stopRequested ||
        context.tracked.has(renderer)
      )
        return
      context.tracked.add(renderer)
      context.outstanding += 1
      if (root.pending) {
        root.pending = false
        context.unattributed -= 1
      }
      publishDisposalCounters(context)
    },
    end(token: object) {
      const root = context.roots.get(token)
      if (!root || root.ended) return
      root.ended = true
      if (root.pending) {
        root.pending = false
        context.unattributed -= 1
        context.uncertain = true
      }
      publishDisposalCounters(context)
    },
    retire() {
      context.stopRequested = true
      if (context.unattributed > 0) context.uncertain = true
      publishDisposalCounters(context)
      finishDisposalObservation(context)
    },
  }
}

export function createCameraRestProbe() {
  let next: ((update: CameraUpdate) => void) | undefined
  return {
    arm(listener: (update: CameraUpdate) => void) {
      if (next) throw new Error('A camera rest probe is already armed.')
      next = listener
      return () => {
        if (next === listener) next = undefined
      }
    },
    emit(update: CameraUpdate) {
      const listener = next
      next = undefined
      listener?.(update)
    },
    clear() {
      next = undefined
    },
  }
}

export function createFixture(bindings: FixtureBindings): FixtureController {
  const identities = new WeakMap<object, number>()
  let nextIdentity = 0
  function identity(value: object): number {
    let id = identities.get(value)
    if (id === undefined) {
      id = ++nextIdentity
      identities.set(value, id)
    }
    return id
  }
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
    classicRendererDisposals: 0,
    rendererDisposalSettlements: null,
    rendererDisposalErrors: null,
    contextLosses: 0,
  }
  // Install before any child Canvas creates its renderer-disposal authority.
  const disposalObservation = observeOwnedRendererDisposals(counters)
  const probes: Partial<Record<'main' | 'external', SceneProbe>> = {}
  const cameraRest = createCameraRestProbe()
  // Consumer-only diagnostics expose actual public Three objects. The package
  // itself has no debug context or global lifecycle/source registry.
  const lifecycle = {
    refs: () => ({
      native: probes.main ?? null,
      host: probes.external ?? null,
    }),
    classes: { Texture, BufferGeometry, Material },
    armCameraRest: cameraRest.arm,
  }
  type LifecycleWindow = Window & { gradientLifecycle?: typeof lifecycle }
  function exposeLifecycle() {
    if (
      typeof window !== 'undefined' &&
      (import.meta.env.DEV || import.meta.env.VITE_GRADIENT_FIXTURE === '1')
    )
      (window as LifecycleWindow).gradientLifecycle = lifecycle
  }
  const notifications = new Set<() => void>()
  let revision = 0
  let intersection = false
  let reducedMotion = false
  let fallback: CanvasFallbackState['status'] | null = 'deferred'
  let rendererState: RendererState | null = null
  let currentCanvasToken: object | undefined
  let hostFailed = false
  const cameraUpdates: CameraUpdate[] = []
  const errors: { code: string; message: string }[] = []
  const nativePhases = new WeakMap<object, RendererState['status']>()
  let alive = true
  function notify() {
    for (const listener of notifications) listener()
  }
  function meshes(scene: Scene): FixtureMeshObservation[] {
    const result: FixtureMeshObservation[] = []
    scene.traverse((object) => {
      if (
        !(object instanceof Mesh) ||
        object.name !== 'shadergradient-mesh' ||
        Array.isArray(object.material)
      )
        return
      const material = object.material
      const uniforms = material.userData as GradientUniforms
      if (!uniforms.uTime || !uniforms.uC1r) return
      const classic = material instanceof MeshPhysicalMaterial
      const node =
        'isNodeMaterial' in material && material.isNodeMaterial === true
      const [candidateShader, candidateType] = classic
        ? material.customProgramCacheKey().split(':')
        : []
      const shader: ShaderName | null =
        candidateShader === 'defaults' ||
        candidateShader === 'positionMix' ||
        candidateShader === 'cosmic' ||
        candidateShader === 'glass'
          ? candidateShader
          : null
      const type: GradientType | null =
        candidateType === 'plane' ||
        candidateType === 'sphere' ||
        candidateType === 'waterPlane'
          ? candidateType
          : null
      const physical = material as Material & {
        wireframe?: boolean
        roughness?: number
        transmission?: number
        thickness?: number
        ior?: number
        metalness?: number
      }
      const observedNumber = (value: unknown) =>
        typeof value === 'number' && Number.isFinite(value) ? value : null
      const scalar = (name: keyof GradientUniforms) => {
        const slot = uniforms[name]
        return slot && 'value' in slot ? observedNumber(slot.value) : null
      }
      result.push({
        uuid: object.uuid,
        geometryUuid: object.geometry.uuid,
        materialUuid: material.uuid,
        geometryType: object.geometry.type,
        materialType: material.type,
        shader,
        type,
        position: [object.position.x, object.position.y, object.position.z],
        rotationRadians: [
          object.rotation.x,
          object.rotation.y,
          object.rotation.z,
        ],
        wireframe: physical.wireframe ?? false,
        roughness: observedNumber(physical.roughness),
        transmission: observedNumber(physical.transmission),
        thickness: observedNumber(physical.thickness),
        ior: observedNumber(physical.ior),
        metalness: observedNumber(physical.metalness),
        side: observedNumber(material.side),
        transparent: material.transparent,
        time: scalar('uTime'),
        loop: scalar('uLoop'),
        loopDuration: scalar('uLoopDuration'),
        colors: [
          [scalar('uC1r'), scalar('uC1g'), scalar('uC1b')],
          [scalar('uC2r'), scalar('uC2g'), scalar('uC2b')],
          [scalar('uC3r'), scalar('uC3g'), scalar('uC3b')],
        ],
        uniformsIdentity: identity(uniforms),
        timeSlotIdentity: identity(uniforms.uTime),
        materialFamily: classic ? 'classic' : node ? 'node' : 'unknown',
        vertexCount: object.geometry.getAttribute('position')?.count ?? 0,
        scalarUniforms: Object.fromEntries(
          Object.entries(uniforms).flatMap(([name, slot]) =>
            slot &&
            'value' in slot &&
            typeof slot.value === 'number' &&
            Number.isFinite(slot.value)
              ? [[name, slot.value]]
              : []
          )
        ),
        uniformSlotIdentities: Object.fromEntries(
          Object.entries(uniforms).flatMap(([name, slot]) =>
            slot && 'value' in slot ? [[name, identity(slot)]] : []
          )
        ),
      })
    })
    return result
  }
  function snapshot(): FixtureObservation {
    const main = probes.main
    const host = probes.external
    const camera = main?.camera()
    const canvas = main?.renderer.domElement
    const rect = canvas?.getBoundingClientRect()
    let axesVisible = false
    main?.scene.traverse((object) => {
      if (object.type === 'AxesHelper' && object.visible) axesVisible = true
    })
    return {
      revision,
      mounted: !!bindings.wrapper()?.querySelector('[data-gradient-main]'),
      visible: intersection,
      requestedSettings: bindings.requestedSettings(),
      reducedMotion,
      fallback,
      rendererState,
      canvas:
        main && canvas && rect
          ? {
              identity: identity(canvas),
              rendererIdentity: identity(main.renderer),
              cssWidth: rect.width,
              cssHeight: rect.height,
              bufferWidth: canvas.width,
              bufferHeight: canvas.height,
              dpr: main.renderer.getPixelRatio(),
              backend: rendererBackend(main.renderer),
              rendererFamily: isCommonRenderer(main.renderer)
                ? 'common'
                : 'classic',
              contextIdentity: rendererContext(main.renderer)
                ? identity(rendererContext(main.renderer)!)
                : null,
              contextLost: rendererContextLost(main.renderer),
            }
          : null,
      scene:
        main && camera
          ? {
              uuid: main.scene.uuid,
              cameraUuid: camera.uuid,
              environmentUuid: main.scene.environment?.uuid ?? null,
              camera: {
                fov: camera instanceof PerspectiveCamera ? camera.fov : null,
                zoom: 'zoom' in camera ? Number(camera.zoom) : 1,
                position: [
                  camera.position.x,
                  camera.position.y,
                  camera.position.z,
                ],
              },
              meshes: meshes(main.scene),
              axesVisible,
            }
          : null,
      externalHost: host
        ? {
            sceneUuid: host.scene.uuid,
            cameraUuid: host.camera().uuid,
            environmentUuid: host.scene.environment?.uuid ?? null,
            initialCameraUuid: host.initialCameraUuid,
            initialEnvironmentUuid: host.initialEnvironmentUuid,
            rendererIdentity: identity(host.renderer),
            initialRendererIdentity: host.initialRendererIdentity,
            gradientMeshCount: meshes(host.scene).length,
            requestedSettings: bindings
              .external()
              .gradients.map(resolveExternalSettings),
          }
        : null,
      cameraUpdates: cameraUpdates.map((update) => ({ ...update })),
      errors: errors.map((error) => ({ ...error })),
      counters: { ...counters },
    }
  }
  // Subscribe before mutating; ticks synchronize effects but never certify output.
  async function operation(
    channel: 'main' | 'external',
    mutate: () => void,
    visibility?: boolean
  ): Promise<FixtureObservation> {
    revision += 1
    const previous = probes[channel]
    const previousFrames = previous?.frames ?? 0
    let synchronized = false
    let requested: SceneProbe | undefined
    const { promise, resolve, reject } =
      Promise.withResolvers<FixtureObservation>()
    const timer = setTimeout(() => {
      finish()
      reject(
        new Error(
          `gradientFixture revision ${revision}: no completed ${channel} output within 10000ms; ${JSON.stringify(
            snapshot()
          )}`
        )
      )
    }, 10_000)
    function finish() {
      clearTimeout(timer)
      notifications.delete(inspect)
    }
    function inspect() {
      if (!synchronized) return
      const probe = probes[channel]
      if (!alive) {
        finish()
        resolve(snapshot())
        return
      }
      if (visibility !== undefined && intersection !== visibility) return
      if (channel === 'external' && !bindings.external().enabled) {
        if (!probe) {
          finish()
          resolve(snapshot())
        }
        return
      }
      if (
        channel === 'external' &&
        (hostFailed || (probe && rendererContextLost(probe.renderer)))
      ) {
        finish()
        resolve(snapshot())
        return
      }
      if (channel === 'main') {
        if (!bindings.mounted()) {
          if (!probe) {
            finish()
            resolve(snapshot())
          }
          return
        }
        if (
          fallback === 'unsupported' ||
          fallback === 'error' ||
          rendererState?.status === 'lost' ||
          (probe && rendererContextLost(probe.renderer))
        ) {
          finish()
          resolve(snapshot())
          return
        }
        if (!intersection && bindings.config().lazyLoad !== false) {
          if (!probe && fallback === 'deferred') {
            finish()
            resolve(snapshot())
          }
          return
        }
      }
      if (!probe) return
      if (requested !== probe) {
        requested = probe
        probe.invalidate()
        return
      }
      if (probe === previous && probe.frames <= previousFrames) return
      if (probe !== previous && probe.frames === 0) return
      const rect = probe.dom.getBoundingClientRect()
      const dpr = probe.renderer.getPixelRatio()
      // DPR changes can complete one OLD-size frame before ResizeObserver settles.
      if (
        Math.abs(probe.width - rect.width) > 0.01 ||
        Math.abs(probe.height - rect.height) > 0.01 ||
        probe.dpr !== dpr ||
        probe.bufferWidth !== Math.max(1, Math.floor(rect.width * dpr)) ||
        probe.bufferHeight !== Math.max(1, Math.floor(rect.height * dpr))
      )
        return
      if (channel === 'main') {
        const config = bindings.config()
        const expectedDpr =
          Number.isFinite(config.pixelDensity) && config.pixelDensity! > 0
            ? config.pixelDensity!
            : 1
        const expectedFov =
          Number.isFinite(config.fov) && config.fov! > 0 && config.fov! < 180
            ? config.fov!
            : 45
        const camera = probe.camera()
        if (
          dpr !== expectedDpr ||
          (camera instanceof PerspectiveCamera && camera.fov !== expectedFov)
        )
          return
      }
      finish()
      resolve(snapshot())
    }
    notifications.add(inspect)
    try {
      mutate()
      await tick()
      await tick()
      synchronized = true
      inspect()
    } catch (cause) {
      finish()
      reject(cause instanceof Error ? cause : new Error(String(cause)))
    }
    return promise
  }
  const api: GradientFixture = {
    version: 1,
    update: (patch) => operation('main', () => bindings.update(patch)),
    configureCanvas: (patch) =>
      operation('main', () => bindings.configure(patch)),
    snapshot,
    lifecycle: {
      setMounted: (value) =>
        operation('main', () => bindings.setMounted(value)),
      setIndependentMounted: async (value) => {
        bindings.setIndependentMounted(value)
        await tick()
      },
      setVisible: (value) =>
        operation('main', () => bindings.setVisible(value), value),
      requestFrame: () => operation('main', () => {}),
    },
    externalHost: {
      configure: (config) =>
        operation('external', () =>
          bindings.setExternal({
            enabled: config.enabled,
            gradients: config.gradients.map((gradient) => ({ ...gradient })),
          })
        ),
      clear: () =>
        operation('external', () =>
          bindings.setExternal({ enabled: true, gradients: [] })
        ),
    },
  }
  return {
    api,
    identity,
    counters,
    notify,
    frameEligible(channel: 'main' | 'external', token?: object) {
      return channel === 'external'
        ? !hostFailed
        : alive &&
            token !== undefined &&
            token === currentCanvasToken &&
            rendererState?.status === 'ready' &&
            fallback !== 'unsupported' &&
            fallback !== 'error'
    },
    attach(channel: 'main' | 'external', probe: SceneProbe, token?: object) {
      if (
        channel === 'main' &&
        (!alive || !token || token !== currentCanvasToken)
      )
        return () => {}
      probes[channel] = probe
      if (channel === 'main' && token && isCommonRenderer(probe.renderer))
        disposalObservation.track(token, probe.renderer)
      if (channel === 'external') hostFailed = false
      exposeLifecycle()
      notify()
      return () => {
        if (probes[channel] === probe) delete probes[channel]
        notify()
      }
    },
    beginCanvas(token: object) {
      disposalObservation.begin(token)
      if (!alive) return
      currentCanvasToken = token
      rendererState = null
      fallback = 'deferred'
      notify()
    },
    endCanvas(token: object) {
      disposalObservation.end(token)
      if (currentCanvasToken === token) currentCanvasToken = undefined
    },
    isCanvasCurrent(token: object) {
      return alive && currentCanvasToken === token
    },
    setIntersection(value: boolean) {
      intersection = value
      notify()
    },
    setReducedMotion(value: boolean) {
      reducedMotion = value
      notify()
    },
    setFallback(value: CanvasFallbackState['status'] | null, token?: object) {
      if (!alive || (token && token !== currentCanvasToken)) return
      if (fallback !== value) {
        fallback = value
        notify()
      }
    },
    rendererState(state: RendererState, token: object) {
      nativePhases.set(token, state.status)
      // Coverage belongs to the callback's original Canvas, even after detach.
      disposalObservation.rendererState(token, state)
      if (!alive || token !== currentCanvasToken) return false
      if (state.status === 'lost' && rendererState?.status !== 'lost')
        counters.contextLosses += 1
      rendererState = state
      if (state.status === 'ready') fallback = null
      else if (state.status === 'deferred') fallback = 'deferred'
      else if (
        state.status === 'initializing' ||
        state.status === 'initialized'
      )
        fallback = 'loading'
      else if (state.status === 'unsupported') fallback = 'unsupported'
      else if (state.status === 'lost' || state.status === 'error')
        fallback = 'error'
      notify()
      return true
    },
    cameraUpdate(update: CameraUpdate, token?: object) {
      if (!alive || (token && token !== currentCanvasToken)) return false
      cameraUpdates.push({ ...update })
      cameraRest.emit(update)
      return true
    },
    error(error: GradientError, token?: object) {
      if (!alive || (token && token !== currentCanvasToken)) {
        // Retain genuine late cleanup diagnostics without changing successor UI.
        if (token && nativePhases.get(token) === 'retiring')
          errors.push({ code: error.code, message: error.message })
        return false
      }
      errors.push({ code: error.code, message: error.message })
      if (error.code === 'unsupported-webgl') fallback = 'unsupported'
      else if (error.code === 'renderer' || error.code === 'context-lost')
        fallback = 'error'
      notify()
      return true
    },
    hostError(cause: unknown) {
      hostFailed = true
      errors.push({
        code: 'renderer',
        message: `External host: ${
          cause instanceof Error ? cause.message : String(cause)
        }`,
      })
      notify()
    },
    dispose() {
      alive = false
      cameraRest.clear()
      disposalObservation.retire()
      notify()
      notifications.clear()
      if (typeof window !== 'undefined') {
        const target = window as LifecycleWindow
        if (target.gradientLifecycle === lifecycle)
          delete target.gradientLifecycle
      }
    },
  }
}

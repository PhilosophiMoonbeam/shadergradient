import {
  Component,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { ReactNode } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  ShaderGradient,
  ShaderGradientCanvas,
  ShaderGradientSource,
  ShaderGradientView,
  useGradientCanvas,
} from '@shadergradient/react/webgpu'
import {
  resolveExternalSettings,
  resolveGradientSettings,
} from '@shadergradient/core'
import type { GradientSourceHandle } from '@shadergradient/core'
import type { GradientError } from '@shadergradient/three'
import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  EquirectangularReflectionMapping,
  FogExp2,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
} from 'three/webgpu'
import type { Texture } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import type { LabRequest, LabSceneRecipe, LabViewRequest } from '../contract'
import { ReactLabMeasurement } from './measurement'
import { ReactLabHost } from './host'

type ManagedRequest = Extract<LabRequest, { mode: 'managed' }>
type SourceRequest = Extract<LabRequest, { mode: 'source' }>
type ExternalRequest = Extract<LabRequest, { mode: 'external' }>

export class SceneBoundary extends Component<
  {
    children?: ReactNode
    fail(cause: unknown): void
    resetKey?: number
  },
  { failed: boolean; resetKey?: number }
> {
  state = { failed: false, resetKey: this.props.resetKey }
  static getDerivedStateFromProps(
    props: { resetKey?: number },
    state: { resetKey?: number }
  ) {
    return props.resetKey !== state.resetKey
      ? { failed: false, resetKey: props.resetKey }
      : null
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(cause: unknown) {
    this.props.fail(cause)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

function SceneProbe({
  measurement,
  revision,
  ownerToken,
}: {
  measurement: ReactLabMeasurement
  revision: number
  ownerToken: object
}) {
  const get = useThree((state) => state.get)
  const lifecycle = useGradientCanvas()
  useLayoutEffect(() => {
    const binding = measurement.attach(get(), lifecycle, ownerToken)
    return binding.detach
  }, [measurement, lifecycle, get, ownerToken])
  useLayoutEffect(
    () => measurement.commitScene(get(), revision),
    [measurement, lifecycle, get, revision]
  )
  return null
}

interface BackdropResources {
  geometry: PlaneGeometry | BoxGeometry
  material?: MeshBasicMaterial
  mesh?: Mesh<PlaneGeometry | BoxGeometry, MeshBasicMaterial>
}

/** The frozen backdrop is geometry, not CSS masquerading as rendered output. */
function Backdrop({
  recipe,
  background,
  measurement,
}: {
  recipe: LabSceneRecipe
  background?: string
  measurement: ReactLabMeasurement
}) {
  const scene = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)
  const group = useMemo(() => {
    const object = new Group()
    object.name = 'lab-backdrop'
    return object
  }, [])
  useLayoutEffect(() => {
    const owned: BackdropResources[] = []
    const retirement = Promise.withResolvers<void>()
    measurement.trackRetirement(retirement.promise)
    let retired = false
    const release = () => {
      if (retired) return
      retired = true
      const failures: unknown[] = []
      const dispose = (resource: { dispose(): void }) => {
        try {
          resource.dispose()
        } catch (cause) {
          failures.push(cause)
        }
      }
      // These are the exact resources this committed effect allocated, not a
      // traversal of mutable framework/host children. Attempt every release
      // once even when an earlier disposer throws.
      for (const resource of owned) {
        if (resource.mesh) {
          try {
            resource.mesh.removeFromParent()
          } catch (cause) {
            failures.push(cause)
          }
          dispose(resource.mesh)
        }
        dispose(resource.geometry)
        if (resource.material) dispose(resource.material)
      }
      owned.length = 0
      if (failures.length > 0) {
        const errors = failures.map(
          (cause): GradientError =>
            cause &&
            typeof cause === 'object' &&
            'code' in cause &&
            'message' in cause
              ? (cause as GradientError)
              : {
                  code: 'renderer',
                  message: 'Owned React lab backdrop retirement failed.',
                  cause,
                }
        )
        // Capture settlement before diagnostics can synchronously mount a
        // successor. This retired helper never changes successor readiness.
        retirement.reject(errors[0])
        for (const error of errors) measurement.retirementError(error)
        // The owned aggregate carries this original rejection to the adapter
        // caller; do not reclassify retired helper cleanup as a host failure.
        return
      }
      retirement.resolve()
    }
    try {
      for (const entry of recipe.opaqueBackdrop) {
        const resource: BackdropResources = {
          geometry:
            entry.geometry === 'plane'
              ? new PlaneGeometry(entry.size[0], entry.size[1])
              : new BoxGeometry(...entry.size),
        }
        owned.push(resource)
        const material = new MeshBasicMaterial({
          color: entry.color,
          transparent: false,
          opacity: 1,
        })
        resource.material = material
        const mesh = new Mesh(resource.geometry, material)
        resource.mesh = mesh
        mesh.name = `lab-backdrop-${entry.id}`
        mesh.position.set(...entry.position)
        group.add(mesh)
      }
      invalidate()
    } catch (cause) {
      try {
        release()
      } finally {
        throw cause
      }
    }
    return release
  }, [group, recipe, invalidate, measurement])
  useLayoutEffect(() => {
    const previous = scene.background
    const color = new Color(background ?? recipe.background)
    scene.background = color
    invalidate()
    return () => {
      if (scene.background === color) scene.background = previous
    }
  }, [scene, background, recipe.background, invalidate])
  // Fiber owns primitive attachment/detachment and never recursively disposes
  // primitives. Passing dispose={null} would mutate this actual Group's method
  // slot in Fiber 8; the structural Group owns none of the GPU resources above.
  return <primitive object={group} />
}

/** Subscribe inside the native leaf: changing only the public callback never
 * reconciles Canvas/host settings or the app's full-request commit probe. */
function CallbackGradient(
  props: {
    measurement: ReactLabMeasurement
  } & (
    | { mode: 'managed'; gradient: ManagedRequest['gradient'] }
    | { mode: 'external'; gradient: ExternalRequest['gradient'] }
  )
) {
  const onElapsedTimeUpdate = useSyncExternalStore(
    props.measurement.subscribeElapsedTimeHandler,
    props.measurement.readElapsedTimeHandler,
    props.measurement.readElapsedTimeHandler
  )
  return props.mode === 'external' ? (
    <ShaderGradient
      {...props.gradient}
      mode='external'
      onElapsedTimeUpdate={onElapsedTimeUpdate}
      onError={props.measurement.error}
    />
  ) : (
    <ShaderGradient
      {...props.gradient}
      mode='managed'
      onElapsedTimeUpdate={onElapsedTimeUpdate}
      onError={props.measurement.error}
      onCameraUpdate={props.measurement.cameraUpdate}
    />
  )
}

function ManagedSurface({
  request,
  measurement,
}: {
  request: ManagedRequest
  measurement: ReactLabMeasurement
}) {
  const [observer] = useState(() => measurement.lifecycleObserver())
  useLayoutEffect(() => observer.retire, [observer])
  return (
    <ShaderGradientCanvas
      backend={request.backend}
      pixelDensity={request.viewport.dpr}
      fov={request.recipe.capture.fov}
      active={request.active}
      portableTransmission
      respectReducedMotion={false}
      lazyLoad={false}
      pointerEvents='none'
      envBasePath={request.recipe.capture.envBasePath}
      style={{ width: request.viewport.width, height: request.viewport.height }}
      aria-hidden={false}
      data-lab-surface='managed'
      onRendererState={observer.state}
      onError={observer.error}
      fallback={(state) => <p role='status'>Native gradient {state.status}</p>}
    >
      <SceneProbe
        measurement={measurement}
        revision={request.revision}
        ownerToken={observer.token}
      />
      <Backdrop
        recipe={request.recipe.capture.scene}
        measurement={measurement}
      />
      <CallbackGradient
        gradient={request.gradient}
        mode='managed'
        measurement={measurement}
      />
    </ShaderGradientCanvas>
  )
}

function MeasuredView({
  source,
  view,
  measurement,
}: {
  source: GradientSourceHandle<HTMLCanvasElement>
  view: LabViewRequest
  measurement: ReactLabMeasurement
}) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = host.current
    if (!element) return
    let canvas: HTMLCanvasElement | null = null
    let release: (() => void) | undefined
    const attach = () => {
      const current = element.querySelector('canvas')
      if (current === canvas) return
      release?.()
      canvas = current
      release = current
        ? measurement.attachView(view.id, element, current, source)
        : undefined
    }
    // Real native View canvas creation precedes positive ResizeObserver demand.
    const observer = new MutationObserver(attach)
    observer.observe(element, { childList: true, subtree: true })
    attach()
    return () => {
      observer.disconnect()
      release?.()
    }
  }, [measurement, source, view.id])
  return (
    <div
      ref={host}
      data-lab-view={view.id}
      style={{
        display: view.visible ? 'block' : 'none',
        width: view.width,
        height: view.height,
      }}
    >
      <ShaderGradientView
        source={source}
        pixelDensity={view.pixelDensity}
        maxDimension={view.maxDimension}
        style={{ width: '100%', height: '100%' }}
        aria-hidden={false}
        onError={(error) => measurement.viewError(view.id, error, source)}
        fallback={(state) => <p role='status'>Source view {state.status}</p>}
      />
    </div>
  )
}

function SourceProducer({
  request,
  measurement,
}: {
  request: SourceRequest
  measurement: ReactLabMeasurement
}) {
  const [observer] = useState(() => measurement.lifecycleObserver())
  useLayoutEffect(() => observer.retire, [observer])
  const onElapsedTimeUpdate = useSyncExternalStore(
    measurement.subscribeElapsedTimeHandler,
    measurement.readElapsedTimeHandler,
    measurement.readElapsedTimeHandler
  )
  const gradient = useMemo(
    () => ({
      ...(request.active
        ? request.gradient
        : {
            ...resolveGradientSettings(request.gradient),
            animate: 'off' as const,
          }),
      onCameraUpdate: measurement.cameraUpdate,
      onElapsedTimeUpdate,
    }),
    [request.active, request.gradient, measurement, onElapsedTimeUpdate]
  )
  const canvas = useMemo(
    () => ({
      backend: request.backend,
      fov: request.recipe.capture.fov,
      envBasePath: request.recipe.capture.envBasePath,
      portableTransmission: true,
      respectReducedMotion: false,
      lazyLoad: false,
      onRendererState: observer.state,
    }),
    [
      request.backend,
      request.recipe.capture.fov,
      request.recipe.capture.envBasePath,
      observer,
    ]
  )
  const content = useMemo(
    () => (
      <>
        <SceneProbe
          measurement={measurement}
          revision={request.revision}
          ownerToken={observer.token}
        />
        <Backdrop
          recipe={request.recipe.capture.scene}
          measurement={measurement}
        />
      </>
    ),
    [
      measurement,
      request.revision,
      request.recipe.capture.scene,
      observer.token,
    ]
  )
  return (
    <ShaderGradientSource
      source={request.source.handle}
      gradient={gradient}
      width={request.source.width}
      height={request.source.height}
      pixelDensity={request.source.pixelDensity}
      maxDimension={request.source.maxDimension}
      canvas={canvas}
      onError={observer.error}
      data-lab-surface='source'
    >
      {content}
    </ShaderGradientSource>
  )
}

function SourceSurface({
  request,
  measurement,
}: {
  request: SourceRequest
  measurement: ReactLabMeasurement
}) {
  return (
    <>
      {request.source.producerMounted && (
        <SourceProducer request={request} measurement={measurement} />
      )}
      {request.source.views.map((view) => (
        <MeasuredView
          key={view.id}
          source={request.source.handle}
          view={view}
          measurement={measurement}
        />
      ))}
    </>
  )
}

function HostSetup({
  request,
  session,
  measurement,
}: {
  request: ExternalRequest
  session: ReactLabHost
  measurement: ReactLabMeasurement
}) {
  const get = useThree((state) => state.get)
  const scene = useThree((state) => state.scene)
  const renderer = session.renderer!
  const camera = session.camera
  const controls = useMemo(() => {
    const object = new OrbitControls(camera, renderer.domElement)
    object.enableDamping = false
    return object
  }, [camera, renderer])
  const cameraKey = JSON.stringify(request.host.camera)
  const fogColor = request.host.fog?.color
  const fogDensity = request.host.fog?.density
  useLayoutEffect(() => {
    const previous = scene.fog
    const fog =
      fogColor === undefined || fogDensity === undefined
        ? null
        : new FogExp2(fogColor, fogDensity)
    scene.fog = fog
    get().invalidate()
    return () => {
      if (scene.fog === fog) scene.fog = previous
    }
  }, [scene, get, fogColor, fogDensity])
  useLayoutEffect(() => {
    const previous = get().controls
    get().set({ controls })
    const changed = () => get().invalidate()
    controls.addEventListener('change', changed)
    return () => {
      controls.removeEventListener('change', changed)
      if (get().controls === controls) get().set({ controls: previous })
      controls.dispose()
    }
  }, [get, controls])
  useLayoutEffect(() => {
    const settings = request.host.camera
    camera.position.set(...settings.position)
    camera.fov = settings.fov
    camera.near = settings.near
    camera.far = settings.far
    camera.zoom = settings.zoom
    controls.target.set(...settings.target)
    camera.lookAt(controls.target)
    camera.updateProjectionMatrix()
    controls.update()
    get().invalidate()
  }, [camera, cameraKey, controls, get])
  useLayoutEffect(() => {
    controls.enabled = request.host.controlsEnabled
  }, [controls, request.host.controlsEnabled])
  useFrame(() => controls.update(), -3)
  useLayoutEffect(() => {
    const ambient = new AmbientLight(0xffffff, 1.2)
    const directional = new DirectionalLight(0xffffff, 3)
    directional.position.set(2, 4, 5)
    scene.add(ambient, directional)
    return () => {
      ambient.removeFromParent()
      directional.removeFromParent()
      ambient.dispose()
      directional.dispose()
    }
  }, [scene])
  const url =
    request.host.environment === 'none'
      ? null
      : `${request.recipe.capture.envBasePath.replace(/\/*$/, '/')}${
          request.recipe.capture.environmentFiles[request.host.environment]
        }`
  useEffect(() => {
    if (!url) {
      measurement.setHostEnvironment({ status: 'disabled' })
      return
    }
    measurement.setHostEnvironment({ status: 'loading' })
    const previous = scene.environment
    let active = true
    let installed: Texture | undefined
    let pending: Texture | undefined
    const disposed = new WeakSet<Texture>()
    const dispose = (texture: Texture | undefined) => {
      if (!texture || disposed.has(texture)) return
      disposed.add(texture)
      texture.dispose()
    }
    const failed = (cause: unknown) => {
      dispose(pending)
      if (!active) return
      const error: GradientError = {
        code: 'environment',
        message: `Host HDR could not load: ${url}`,
        cause,
      }
      measurement.setHostEnvironment({ status: 'error', error })
      measurement.error(error)
    }
    try {
      pending = new HDRLoader().load(
        url,
        (texture) => {
          if (!active) {
            dispose(texture)
            return
          }
          installed = texture
          texture.mapping = EquirectangularReflectionMapping
          scene.environment = texture
          measurement.setHostEnvironment({ status: 'ready' })
          get().invalidate()
        },
        undefined,
        failed
      )
    } catch (cause) {
      failed(cause)
    }
    return () => {
      active = false
      if (installed && scene.environment === installed)
        scene.environment = previous
      dispose(installed)
      dispose(pending)
    }
  }, [url, measurement, scene, get])
  return null
}

function HostDriver({
  session,
  measurement,
  revision,
}: {
  session: ReactLabHost
  measurement: ReactLabMeasurement
  revision: number
}) {
  const get = useThree((state) => state.get)
  useLayoutEffect(() => {
    const binding = measurement.attach(
      get(),
      null,
      session.ownerToken,
      session.owner.state.generation
    )
    session.committed = true
    session.completed = binding.complete
    get().invalidate()
    return () => {
      session.committed = false
      session.completed = undefined
      binding.detach()
    }
  }, [get, session, measurement])
  useLayoutEffect(
    () => measurement.commitScene(get(), revision),
    [get, measurement, revision]
  )
  // One positive-priority takeover: no Fiber automatic draw beside this path.
  useFrame((state) => session.draw(state), 1)
  return null
}

export function HostScene({
  request,
  mounted,
  session,
  measurement,
  epoch,
}: {
  request: ExternalRequest
  mounted: boolean
  session: ReactLabHost
  measurement: ReactLabMeasurement
  epoch: number
}) {
  const gradient = useMemo(
    () =>
      request.active
        ? request.gradient
        : {
            ...resolveExternalSettings(request.gradient),
            animate: 'off' as const,
          },
    [request.active, request.gradient]
  )
  return (
    <SceneBoundary fail={session.fail}>
      <HostSetup
        request={request}
        session={session}
        measurement={measurement}
      />
      <HostDriver
        session={session}
        measurement={measurement}
        revision={request.revision}
      />
      <Backdrop
        recipe={request.recipe.capture.scene}
        background={request.host.background}
        measurement={measurement}
      />
      <SceneBoundary
        fail={measurement.gradientFailure}
        resetKey={request.revision}
      >
        {mounted && (
          <CallbackGradient
            key={epoch}
            gradient={gradient}
            mode='external'
            measurement={measurement}
          />
        )}
      </SceneBoundary>
    </SceneBoundary>
  )
}

function ExternalSurface({
  request,
  measurement,
}: {
  request: ExternalRequest
  measurement: ReactLabMeasurement
}) {
  const host = useRef<HTMLDivElement>(null)
  const session = useRef<ReactLabHost>()
  useLayoutEffect(() => {
    if (!host.current) return
    const owned = new ReactLabHost(
      host.current,
      measurement,
      request,
      (current) => (
        <HostScene
          request={current.request}
          session={current}
          measurement={measurement}
          mounted={!measurement.gradientRemoved}
          epoch={measurement.epoch}
        />
      )
    )
    session.current = owned
    owned.start()
    return () => {
      if (session.current === owned) session.current = undefined
      measurement.trackRetirement(owned.stop())
    }
  }, [measurement, request.backend])
  useLayoutEffect(() => {
    session.current?.update(request)
  })
  return (
    <div
      ref={host}
      data-lab-surface='external'
      style={{
        position: 'relative',
        width: request.viewport.width,
        height: request.viewport.height,
      }}
    />
  )
}

export function ReactLabScene({
  measurement,
}: {
  measurement: ReactLabMeasurement
}) {
  const request = measurement.request
  if (request.mode === 'external')
    return (
      <ExternalSurface
        key={`external:${request.backend}`}
        request={request}
        measurement={measurement}
      />
    )
  if (measurement.gradientRemoved) return null
  if (request.mode === 'source')
    return (
      <SourceSurface
        key={`source:${measurement.epoch}`}
        request={request}
        measurement={measurement}
      />
    )
  return (
    <ManagedSurface
      key={`managed:${measurement.epoch}`}
      request={request}
      measurement={measurement}
    />
  )
}

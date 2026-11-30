import { useTresContext } from '@tresjs/core'
import { defineComponent, onScopeDispose, watch, type PropType } from 'vue'
import {
  BoxGeometry,
  Group,
  Matrix4,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  Spherical,
  type WebGLRenderer,
  type Texture,
} from 'three'
import type { ShaderGradientProps } from '@shadergradient/vue'
import type { NativeObservation } from './PaletteScene'

export interface PaletteSceneApi {
  snapshotCamera(): Partial<ShaderGradientProps> | undefined
}

/** App-owned scene context and lifecycle observation; never replaces the SDK material. */
export default defineComponent({
  name: 'PaletteScene',
  props: {
    settings: { type: Object as PropType<ShaderGradientProps>, required: true },
    paused: Boolean,
    hdrFailed: Boolean,
    showOpaqueContext: { type: Boolean, default: true },
  },
  emits: {
    rendered: (_environment: boolean) => true,
    observation: (_value: NativeObservation) => true,
    failure: (_message: string) => true,
    active: () => true,
    inactive: () => true,
    cameraUpdate: (_camera: Partial<ShaderGradientProps>) => true,
  },
  setup(props, { emit, expose }) {
    const { scene, camera, renderer, sizes } = useTresContext()
    const spherical = new Spherical()
    const cameraPosition = new Vector3()
    const api: PaletteSceneApi = {
      snapshotCamera() {
        const activeCamera = camera.activeCamera.value
        if (!activeCamera) return undefined
        activeCamera.getWorldPosition(cameraPosition)
        spherical.setFromVector3(cameraPosition)
        return {
          cAzimuthAngle: MathUtils.radToDeg(spherical.theta),
          cPolarAngle: MathUtils.radToDeg(spherical.phi),
          ...(props.settings.type === 'sphere'
            ? { cameraZoom: activeCamera.zoom }
            : { cDistance: spherical.radius }),
        }
      },
    }
    expose(api)
    emit('active')
    const gl = renderer.instance as WebGLRenderer
    const backing = new Group()
    backing.name = 'palette-studio-opaque-context'
    const geometry = new BoxGeometry(1, 1, 1)
    const materials: MeshBasicMaterial[] = []
    function block(
      color: string,
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      depth = 0.08
    ) {
      const material = new MeshBasicMaterial({ color })
      materials.push(material)
      const mesh = new Mesh(geometry, material)
      mesh.position.set(x, y, z)
      mesh.scale.set(width, height, depth)
      backing.add(mesh)
      return mesh
    }
    block('#e9e4da', 0, 0, -0.2, 32, 24)
    for (let index = -16; index <= 16; index++) {
      block(
        index % 2 === 0 ? '#273a36' : '#70887c',
        index * 0.6,
        0,
        0,
        0.18,
        24
      )
    }
    const coral = block('#e36846', -1.5, 0.2, 0.2, 1.1, 2.1, 0.65)
    const gold = block('#e7b951', 1.4, -0.5, 0.3, 1.3, 1.1, 0.85)
    const blue = block('#324f9b', 0.2, 1.5, 0.1, 1.4, 0.5, 0.45)
    coral.rotation.y = 0.18
    gold.rotation.y = -0.22
    blue.rotation.y = 0.15
    scene.value.add(backing)
    const offset = new Vector3()
    const subjectPosition = new Vector3()
    const contextCameraPosition = new Vector3()
    function positionBacking() {
      backing.visible =
        props.settings.shader === 'glass' && props.showOpaqueContext
      if (!backing.visible) return
      const activeCamera = camera.activeCamera.value
      if (!activeCamera) return
      activeCamera.getWorldDirection(offset)
      activeCamera.getWorldPosition(contextCameraPosition)
      const subject = scene.value.getObjectByName('shadergradient-mesh')
      let extent = props.settings.type === 'sphere' ? 1.45 : 7.6
      if (subject instanceof Mesh) {
        subject.getWorldPosition(subjectPosition)
        const matrix = subject.matrixWorld.elements
        const x = Math.abs(
          offset.x * matrix[0] + offset.y * matrix[1] + offset.z * matrix[2]
        )
        const y = Math.abs(
          offset.x * matrix[4] + offset.y * matrix[5] + offset.z * matrix[6]
        )
        const z = Math.abs(
          offset.x * matrix[8] + offset.y * matrix[9] + offset.z * matrix[10]
        )
        if (props.settings.type !== 'sphere') extent = 5 * (x + y) + 0.45 * z
      } else {
        subjectPosition.set(
          props.settings.positionX ?? 0,
          props.settings.positionY ?? 0,
          props.settings.positionZ ?? 0
        )
      }
      // Center on the actual viewing axis, not the possibly off-axis subject.
      // All solid blocks are behind its bounds; none is foreground optical proof.
      const depth =
        Math.max(
          activeCamera.near,
          subjectPosition.sub(contextCameraPosition).dot(offset)
        ) +
        extent +
        2
      backing.position
        .copy(contextCameraPosition)
        .addScaledVector(offset, depth)
      activeCamera.getWorldQuaternion(backing.quaternion)
      // Fit the same stable rear objects to the current projection, including zoom.
      // Only XY scales with framing: depth stays behind the subject at any distance.
      const projection = activeCamera.projectionMatrix.elements
      const scale =
        Math.min(
          depth / Math.abs(projection[0]),
          depth / Math.abs(projection[5])
        ) / 3
      backing.scale.set(scale, scale, 1)
    }
    const positionSubscription = renderer.loop.onBeforeLoop(positionBacking)
    let lastEnvironment: boolean | undefined
    let hasRendered = false
    let lastTexture: Texture | null = null
    let previousRequestTexture: Texture | null = null
    let settledFrames = 0
    const cameraMatrix = new Matrix4()
    const projectionMatrix = new Matrix4()
    const activePointers = new Set<number>()
    function wake() {
      settledFrames = 0
      // Tres start reconnects Three's Timer; active loops need no restart.
      if (!renderer.loop.isActive.value) renderer.loop.start()
    }
    function pointerDown(event: PointerEvent) {
      activePointers.add(event.pointerId)
      wake()
    }
    function pointerFinished(event: PointerEvent) {
      if (activePointers.delete(event.pointerId)) wake()
    }
    function blur() {
      activePointers.clear()
      wake()
    }
    gl.domElement.addEventListener('pointerdown', pointerDown)
    gl.domElement.addEventListener('wheel', wake, { passive: true })
    window.addEventListener('pointerup', pointerFinished)
    window.addEventListener('pointercancel', pointerFinished)
    window.addEventListener('blur', blur)
    watch(
      [() => props.settings.lightType, () => props.settings.envPreset],
      () => {
        // Only a new texture can qualify the latest HDR request. A previously
        // rendered environment is not proof that the replacement has loaded.
        previousRequestTexture = lastTexture
        lastEnvironment = undefined
        wake()
      },
      { flush: 'sync' }
    )
    let lastObservation = -Infinity
    const renderSubscription = renderer.onRender(() => {
      const texture = scene.value.environment
      const now = performance.now()
      if (props.paused || now - lastObservation >= 250) {
        lastObservation = now
        const mesh = scene.value.getObjectByName('shadergradient-mesh')
        const material =
          mesh instanceof Mesh && !Array.isArray(mesh.material)
            ? mesh.material
            : undefined
        const uniform: unknown = material?.userData.uTime
        const time =
          uniform &&
          typeof uniform === 'object' &&
          'value' in uniform &&
          typeof uniform.value === 'number'
            ? uniform.value
            : null
        const observedPosition = cameraPosition.copy(
          camera.activeCamera.value?.position ?? cameraPosition
        )
        emit('observation', {
          backend:
            gl.getContext() instanceof WebGL2RenderingContext
              ? 'classic WebGL2'
              : 'classic WebGL',
          generation: null,
          sequence: null,
          width: gl.domElement.width,
          height: gl.domElement.height,
          dpr: gl.getPixelRatio(),
          time,
          material: material?.type ?? 'unavailable',
          camera: `${observedPosition.x.toFixed(
            2
          )}, ${observedPosition.y.toFixed(2)}, ${observedPosition.z.toFixed(
            2
          )}`,
        })
      }
      const environment = texture !== null && texture !== previousRequestTexture
      lastTexture = texture
      const activeCamera = camera.activeCamera.value
      if (activeCamera) {
        const stable =
          cameraMatrix.equals(activeCamera.matrixWorld) &&
          projectionMatrix.equals(activeCamera.projectionMatrix)
        settledFrames =
          stable && activePointers.size === 0 ? settledFrames + 1 : 0
        cameraMatrix.copy(activeCamera.matrixWorld)
        projectionMatrix.copy(activeCamera.projectionMatrix)
      }
      if (!hasRendered || environment !== lastEnvironment) {
        hasRendered = true
        lastEnvironment = environment
        emit('rendered', environment)
      }
      if (
        props.paused &&
        settledFrames >= 2 &&
        (props.settings.lightType !== 'env' || environment || props.hdrFailed)
      ) {
        renderer.loop.stop()
        // The paused loop can settle before CameraControls emits its rest event.
        // Publish the actual final pose once at this existing idle boundary.
        const pose = api.snapshotCamera()
        if (pose) emit('cameraUpdate', pose)
      }
    })
    const errorSubscription = renderer.onError((error) =>
      emit('failure', error.message)
    )
    const previousShaderError = gl.debug.onShaderError
    gl.debug.onShaderError = (context, program, vertex, fragment) => {
      previousShaderError?.(context, program, vertex, fragment)
      console.error('Palette Studio shader compilation failed', {
        program: context.getProgramInfoLog(program),
        vertex: context.getShaderInfoLog(vertex),
        fragment: context.getShaderInfoLog(fragment),
      })
      emit(
        'failure',
        `The shader could not compile. ${
          context.getProgramInfoLog(program) ||
          'See the browser console for GPU details.'
        }`
      )
    }
    function lost(event: Event) {
      event.preventDefault()
      renderer.loop.stop()
      emit(
        'failure',
        'The WebGL context was lost. Restore GPU availability, then reload the preview.'
      )
    }
    gl.domElement.addEventListener('webglcontextlost', lost)
    watch(
      () => props.showOpaqueContext,
      () => {
        positionBacking()
        wake()
      },
      { flush: 'post' }
    )
    watch(
      [
        () => props.settings,
        () => props.paused,
        () => props.hdrFailed,
        sizes.width,
        sizes.height,
      ],
      () => {
        lastEnvironment = undefined
        positionBacking()
        wake()
      },
      { deep: true, flush: 'post', immediate: true }
    )
    onScopeDispose(() => {
      emit('inactive')
      positionSubscription.off()
      renderSubscription.off()
      errorSubscription.off()
      gl.debug.onShaderError = previousShaderError
      gl.domElement.removeEventListener('webglcontextlost', lost)
      gl.domElement.removeEventListener('pointerdown', pointerDown)
      gl.domElement.removeEventListener('wheel', wake)
      window.removeEventListener('pointerup', pointerFinished)
      window.removeEventListener('pointercancel', pointerFinished)
      window.removeEventListener('blur', blur)
      backing.removeFromParent()
      geometry.dispose()
      for (const material of materials) material.dispose()
    })
    return () => null
  },
})

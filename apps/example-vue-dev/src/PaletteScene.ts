import { useTresContext } from '@tresjs/core'
import { useGradientCanvas } from '@shadergradient/vue/webgpu'
import type { ManagedGradientProps } from '@shadergradient/vue/webgpu'
import { defineComponent, onScopeDispose, watch, type PropType } from 'vue'
import {
  BoxGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicNodeMaterial,
  Spherical,
  Vector3,
} from 'three/webgpu'

export interface PaletteSceneApi {
  snapshotCamera(): Partial<ManagedGradientProps> | undefined
}
export interface NativeObservation {
  backend: string
  generation: number | null
  sequence: number | null
  width: number
  height: number
  dpr: number
  time: number | null
  camera: string
  material: string
}

/** Only app-owned opaque context and observation. Canvas owns scheduling/disposal. */
export default defineComponent({
  name: 'PaletteScene',
  props: {
    settings: {
      type: Object as PropType<ManagedGradientProps>,
      required: true,
    },
    paused: Boolean,
    hdrFailed: Boolean,
    showOpaqueContext: { type: Boolean, default: true },
  },
  emits: {
    rendered: (_environment: boolean) => true,
    observation: (_observation: NativeObservation) => true,
    failure: (_message: string) => true,
    active: () => true,
    inactive: () => true,
    cameraUpdate: (_camera: Partial<ManagedGradientProps>) => true,
  },
  setup(props, { emit, expose }) {
    const root = useTresContext()
    const lifecycle = useGradientCanvas()
    const qualificationFrames =
      typeof window !== 'undefined' &&
      '__SG_STUDIO_COMPLETED_FRAME_PROBE__' in window &&
      window.__SG_STUDIO_COMPLETED_FRAME_PROBE__ === true
    const position = new Vector3()
    const spherical = new Spherical()
    const api: PaletteSceneApi = {
      snapshotCamera() {
        const camera = root.camera.activeCamera.value
        if (!camera) return
        camera.getWorldPosition(position)
        spherical.setFromVector3(position)
        return {
          cAzimuthAngle: MathUtils.radToDeg(spherical.theta),
          cPolarAngle: MathUtils.radToDeg(spherical.phi),
          ...(props.settings.type === 'sphere'
            ? { cameraZoom: camera.zoom }
            : { cDistance: spherical.radius }),
        }
      },
    }
    expose(api)
    const backing = new Group()
    backing.name = 'palette-studio-opaque-context'
    const geometry = new BoxGeometry(1, 1, 1)
    const materials: MeshBasicNodeMaterial[] = []
    function block(
      color: string,
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      depth = 0.08
    ) {
      const material = new MeshBasicNodeMaterial({ color })
      materials.push(material)
      const mesh = new Mesh(geometry, material)
      mesh.position.set(x, y, z)
      mesh.scale.set(width, height, depth)
      backing.add(mesh)
      return mesh
    }
    block('#e9e4da', 0, 0, -0.2, 32, 24)
    for (let index = -16; index <= 16; index++)
      block(
        index % 2 === 0 ? '#273a36' : '#70887c',
        index * 0.6,
        0,
        0,
        0.18,
        24
      )
    const coral = block('#e36846', -1.5, 0.2, 0.2, 1.1, 2.1, 0.65)
    const gold = block('#e7b951', 1.4, -0.5, 0.3, 1.3, 1.1, 0.85)
    const blue = block('#324f9b', 0.2, 1.5, 0.1, 1.4, 0.5, 0.45)
    coral.rotation.y = 0.18
    gold.rotation.y = -0.22
    blue.rotation.y = 0.15
    root.scene.value.add(backing)
    const direction = new Vector3()
    const subjectPosition = new Vector3()
    const contextCameraPosition = new Vector3()
    function positionBacking() {
      backing.visible =
        props.settings.shader === 'glass' && props.showOpaqueContext
      if (!backing.visible) return
      const camera = root.camera.activeCamera.value
      if (!camera) return
      camera.getWorldDirection(direction)
      camera.getWorldPosition(contextCameraPosition)
      const subject = root.scene.value.getObjectByName('shadergradient-mesh')
      let extent = props.settings.type === 'sphere' ? 1.45 : 7.6
      if (subject instanceof Mesh) {
        subject.getWorldPosition(subjectPosition)
        const matrix = subject.matrixWorld.elements
        const x = Math.abs(
          direction.x * matrix[0] +
            direction.y * matrix[1] +
            direction.z * matrix[2]
        )
        const y = Math.abs(
          direction.x * matrix[4] +
            direction.y * matrix[5] +
            direction.z * matrix[6]
        )
        const z = Math.abs(
          direction.x * matrix[8] +
            direction.y * matrix[9] +
            direction.z * matrix[10]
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
          camera.near,
          subjectPosition.sub(contextCameraPosition).dot(direction)
        ) +
        extent +
        2
      backing.position
        .copy(contextCameraPosition)
        .addScaledVector(direction, depth)
      camera.getWorldQuaternion(backing.quaternion)
      // Fit the same stable rear objects to the current projection, including zoom.
      // Only XY scales with framing: depth stays behind the subject at any distance.
      const projection = camera.projectionMatrix.elements
      const scale =
        Math.min(
          depth / Math.abs(projection[0]),
          depth / Math.abs(projection[5])
        ) / 3
      backing.scale.set(scale, scale, 1)
    }
    const before = root.renderer.loop.onBeforeLoop(positionBacking)
    let revision = 0
    watch(
      [() => props.settings, () => props.showOpaqueContext],
      () => {
        revision++
        positionBacking()
        lifecycle.invalidate()
      },
      { deep: true, flush: 'post', immediate: true }
    )
    let lastReport = -Infinity
    let lastEnvironment: boolean | undefined
    let reportedRevision = -1
    let reportedWidth = 0
    let reportedHeight = 0
    const releaseFrames = lifecycle.subscribeAfterRender((frame) => {
      const environment = lifecycle.environmentState.status === 'ready'
      const now = performance.now()
      const reportObservation =
        props.paused ||
        now - lastReport >= 250 ||
        environment !== lastEnvironment ||
        revision !== reportedRevision ||
        frame.width !== reportedWidth ||
        frame.height !== reportedHeight
      if (!qualificationFrames && !reportObservation) return
      // Private scalar receipt: sample the live scene only after selected output completes.
      const mesh = root.scene.value.getObjectByName('shadergradient-mesh')
      if (!(mesh instanceof Mesh)) return
      const material = Array.isArray(mesh.material)
        ? mesh.material[0]
        : mesh.material
      const uniform: unknown = material?.userData.uTime
      const time =
        uniform &&
        typeof uniform === 'object' &&
        'value' in uniform &&
        typeof uniform.value === 'number'
          ? uniform.value
          : null
      if (qualificationFrames) {
        const canvas = root.renderer.instance.domElement
        canvas.dispatchEvent(
          new CustomEvent('sg-studio-completed-frame', {
            detail: {
              generation: lifecycle.rendererState.generation,
              sequence: frame.sequence,
              time,
              frame: {
                environmentTextureUUID:
                  root.scene.value.environment?.uuid ?? null,
              },
            },
          })
        )
      }
      if (reportObservation) {
        lastReport = now
        lastEnvironment = environment
        reportedRevision = revision
        reportedWidth = frame.width
        reportedHeight = frame.height
        const camera = root.camera.activeCamera.value
        emit('rendered', environment)
        emit('observation', {
          backend: lifecycle.rendererState.backend ?? 'unknown',
          generation: lifecycle.rendererState.generation,
          sequence: frame.sequence,
          width: frame.width,
          height: frame.height,
          dpr: lifecycle.size.dpr,
          time,
          camera: camera
            ? `${camera.position.x.toFixed(2)}, ${camera.position.y.toFixed(
                2
              )}, ${camera.position.z.toFixed(2)} · zoom ${camera.zoom.toFixed(
                2
              )}`
            : 'unavailable',
          material: material?.type ?? 'unavailable',
        })
      }
    })
    emit('active')
    onScopeDispose(() => {
      emit('inactive')
      releaseFrames()
      before.off()
      backing.removeFromParent()
      geometry.dispose()
      for (const material of materials) material.dispose()
    })
    return () => null
  },
})

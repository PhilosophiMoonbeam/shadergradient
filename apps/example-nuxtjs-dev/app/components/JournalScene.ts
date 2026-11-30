import { useTresContext } from '@tresjs/core'
import { useGradientCanvas } from '@shadergradient/vue/webgpu'
import type { ManagedGradientProps } from '@shadergradient/vue/webgpu'
import {
  BoxGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicNodeMaterial,
  Spherical,
  Vector3,
} from 'three/webgpu'
import { defineComponent, onScopeDispose, watch, type PropType } from 'vue'

export type JournalSettings = {
  -readonly [Key in keyof ManagedGradientProps]: ManagedGradientProps[Key]
} & { fov?: number; pixelDensity?: number }
export type JournalSceneHandle = {
  identity: symbol
  recordElapsedTime: (elapsedTime: number) => void
  readElapsedTime: () => number | undefined
  readCamera: () => JournalSceneSnapshot['camera']
}
export type JournalSceneSnapshot = {
  identity: symbol
  camera?: Partial<
    Pick<
      JournalSettings,
      'cAzimuthAngle' | 'cPolarAngle' | 'cDistance' | 'cameraZoom'
    >
  >
  cameraSettings?: Partial<
    Pick<
      JournalSettings,
      'cAzimuthAngle' | 'cPolarAngle' | 'cDistance' | 'cameraZoom'
    >
  >
  elapsedTime?: number
  declaredTime?: number
}
export type JournalObservation = {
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
export default defineComponent({
  name: 'JournalScene',
  props: {
    settings: { type: Object as PropType<JournalSettings>, required: true },
    paused: Boolean,
    failed: Boolean,
  },
  emits: {
    frame: (_environment: boolean) => true,
    cameraIntent: () => true,
    observation: (_value: JournalObservation) => true,
    failure: (_message: string) => true,
    restored: () => true,
    initializing: () => true,
    suspended: (_snapshot: JournalSceneSnapshot) => true,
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
    const completedCamera: NonNullable<JournalSceneSnapshot['camera']> = {}
    const completedCameraSettings: NonNullable<
      JournalSceneSnapshot['cameraSettings']
    > = {}
    let completed = false
    function captureCamera() {
      const camera = root.camera.activeCamera.value
      if (!camera) return
      camera.getWorldPosition(position)
      spherical.setFromVector3(position)
      completedCamera.cAzimuthAngle = MathUtils.radToDeg(spherical.theta)
      completedCamera.cPolarAngle = MathUtils.radToDeg(spherical.phi)
      completedCamera.cameraZoom =
        props.settings.type === 'sphere' ? camera.zoom : undefined
      completedCamera.cDistance =
        props.settings.type === 'sphere' ? undefined : spherical.radius
      completedCameraSettings.cAzimuthAngle = props.settings.cAzimuthAngle
      completedCameraSettings.cPolarAngle = props.settings.cPolarAngle
      completedCameraSettings.cDistance = props.settings.cDistance
      completedCameraSettings.cameraZoom = props.settings.cameraZoom
      completed = true
    }
    const readCamera = (): JournalSceneSnapshot['camera'] =>
      completed ? completedCamera : undefined
    function readTime(): number | undefined {
      const mesh = root.scene.value.getObjectByName('shadergradient-mesh')
      if (!(mesh instanceof Mesh) || Array.isArray(mesh.material)) return
      const uniform: unknown = mesh.material.userData.uTime
      if (
        uniform &&
        typeof uniform === 'object' &&
        'value' in uniform &&
        typeof uniform.value === 'number'
      )
        return uniform.value
    }
    const identity = Symbol('journal-scene')
    let retired = false
    let elapsedTime: number | undefined
    let declaredTime: number | undefined
    watch(
      () => props.settings.uTime,
      () => {
        elapsedTime = undefined
        declaredTime = undefined
      },
      { flush: 'sync' }
    )
    expose({
      identity,
      readCamera,
      readElapsedTime: () => elapsedTime,
      recordElapsedTime(value: number) {
        if (retired) return
        elapsedTime = value
        declaredTime = props.settings.uTime
      },
    } satisfies JournalSceneHandle)
    const canvas = root.renderer.instance.domElement
    const cameraIntent = (event: PointerEvent | WheelEvent) => {
      if (event.type === 'wheel' || event.button === 0 || event.button === 1)
        emit('cameraIntent')
    }
    canvas.addEventListener('pointerdown', cameraIntent)
    canvas.addEventListener('wheel', cameraIntent, { passive: true })
    const group = new Group()
    group.name = 'journal-opaque-glass-context'
    const geometry = new BoxGeometry(1, 1, 1)
    const materials = ['#e7ddce', '#182b38', '#de7759'].map(
      (color) => new MeshBasicNodeMaterial({ color })
    )
    const backdrop = new Mesh(geometry, materials[0])
    backdrop.scale.set(40, 40, 0.08)
    group.add(backdrop)
    for (let index = -5; index <= 5; index++) {
      const bar = new Mesh(geometry, materials[index % 3 === 0 ? 2 : 1])
      bar.scale.set(0.32, 18, 0.12)
      bar.position.set(index * 1.25, 0, 0.1)
      bar.rotation.z = -0.28
      group.add(bar)
    }
    root.scene.value.add(group)
    const direction = new Vector3()
    const subjectPosition = new Vector3()
    const contextCameraPosition = new Vector3()
    function positionBacking() {
      const camera = root.camera.activeCamera.value
      if (!camera) return
      camera.getWorldDirection(direction)
      group.position
        .set(
          props.settings.positionX ?? 0,
          props.settings.positionY ?? 0,
          props.settings.positionZ ?? 0
        )
        .addScaledVector(direction, 3)
      group.quaternion.copy(camera.quaternion)
      group.scale.set(1, 1, 1)
      if (props.settings.type === 'sphere') {
        camera.getWorldPosition(contextCameraPosition)
        const subject = root.scene.value.getObjectByName('shadergradient-mesh')
        if (subject instanceof Mesh) subject.getWorldPosition(subjectPosition)
        else
          subjectPosition.set(
            props.settings.positionX ?? 0,
            props.settings.positionY ?? 0,
            props.settings.positionZ ?? 0
          )
        // Same rear-world framing as the Vue clear study: keep the solid bars
        // beyond the sphere, centered on the viewing axis, and fit XY to zoom.
        const depth =
          Math.max(
            camera.near,
            subjectPosition.sub(contextCameraPosition).dot(direction)
          ) +
          1.45 +
          2
        group.position
          .copy(contextCameraPosition)
          .addScaledVector(direction, depth)
        camera.getWorldQuaternion(group.quaternion)
        const projection = camera.projectionMatrix.elements
        const scale =
          Math.min(
            depth / Math.abs(projection[0]!),
            depth / Math.abs(projection[5]!)
          ) / 3
        group.scale.set(scale, scale, 1)
      }
      group.visible = props.settings.shader === 'glass'
    }
    const before = root.renderer.loop.onBeforeLoop(positionBacking)
    let revision = 0
    watch(
      () => props.settings,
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
    const release = lifecycle.subscribeAfterRender((frame) => {
      const environment = lifecycle.environmentState.status === 'ready'
      const now = performance.now()
      const reportObservation =
        props.paused ||
        now - lastReport >= 250 ||
        environment !== lastEnvironment ||
        revision !== reportedRevision ||
        frame.width !== reportedWidth ||
        frame.height !== reportedHeight
      // Private scalar receipt: sample the live scene only after selected output completes.
      const mesh = root.scene.value.getObjectByName('shadergradient-mesh')
      if (!(mesh instanceof Mesh)) return
      captureCamera()
      if (!qualificationFrames && !reportObservation) return
      const material = Array.isArray(mesh.material)
        ? mesh.material[0]
        : mesh.material
      const time = readTime() ?? null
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
      if (!reportObservation) return
      lastReport = now
      lastEnvironment = environment
      reportedRevision = revision
      reportedWidth = frame.width
      reportedHeight = frame.height
      const camera = root.camera.activeCamera.value
      emit('frame', environment)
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
    })
    emit('initializing')
    onScopeDispose(() => {
      retired = true
      canvas.removeEventListener('pointerdown', cameraIntent)
      canvas.removeEventListener('wheel', cameraIntent)
      emit('suspended', {
        identity,
        elapsedTime,
        declaredTime,
        camera: completed ? completedCamera : undefined,
        cameraSettings: completed ? completedCameraSettings : undefined,
      })
      release()
      before.off()
      group.removeFromParent()
      geometry.dispose()
      for (const material of materials) material.dispose()
    })
    return () => null
  },
})

import { Component, useLayoutEffect, type ReactNode } from 'react'
import { useThree } from '@react-three/fiber'
import { ShaderGradient, ShaderGradientCanvas } from '@shadergradient/react'
import {
  resolveGradientSettings,
  type GradientSettingsInput,
} from '@shadergradient/core'
import type { Material, Mesh, Object3D } from 'three'

type Observation = {
  completedFrames: number
  actualTime: number | null
  actualColorChannels: number[] | null
  colorUniformLayout: 'encoded-scalar-rgb' | null
  backend: 'webgl2' | null
  width: number
  height: number
  errors: string[]
}
const observation: Observation = {
  completedFrames: 0,
  actualTime: null,
  actualColorChannels: null,
  colorUniformLayout: null,
  backend: null,
  width: 0,
  height: 0,
  errors: [],
}
let invalidateCurrent: (() => void) | undefined
function errorMessage(error: unknown) {
  if (observation.errors.length < 32)
    observation.errors.push(
      (error instanceof Error ? error.message : String(error)).slice(0, 2000)
    )
}
declare global {
  interface Window {
    editorRendererFixture: {
      snapshot(): Observation
      invalidate(): void
    }
  }
}
window.editorRendererFixture = {
  snapshot: () => ({
    ...observation,
    actualColorChannels: observation.actualColorChannels?.slice() ?? null,
    errors: [...observation.errors],
  }),
  invalidate: () => invalidateCurrent?.(),
}

type ShaderMaterial = Material & {
  uniforms?: Record<string, { value: unknown }>
  uTime?: unknown
}
function shaderTime(material: ShaderMaterial): number | null {
  const value =
    material.uniforms?.uTime?.value ??
    material.userData?.uTime?.value ??
    material.uTime
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
function NativeObservation() {
  const renderer = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)
  const setFrameloop = useThree((state) => state.setFrameloop)
  const getState = useThree((state) => state.get)
  useLayoutEffect(() => {
    const original = renderer.render
    const descriptor = Object.getOwnPropertyDescriptor(renderer, 'render')
    const previousLoop = getState().frameloop
    let mesh: Mesh | undefined
    const colorChannels = new Array<number>(9).fill(0)
    const colorNames = [
      'uC1r',
      'uC1g',
      'uC1b',
      'uC2r',
      'uC2g',
      'uC2b',
      'uC3r',
      'uC3g',
      'uC3b',
    ]
    const findShader = (object: Object3D) => {
      const candidate = object as Mesh
      if (
        candidate.isMesh &&
        !Array.isArray(candidate.material) &&
        shaderTime(candidate.material) !== null
      )
        mesh = candidate
    }
    function observedRender(
      this: typeof renderer,
      scene: Parameters<typeof original>[0],
      camera: Parameters<typeof original>[1]
    ) {
      original.call(this, scene, camera)
      if (!mesh || !mesh.parent) scene.traverse(findShader)
      observation.actualTime = null
      observation.actualColorChannels = null
      observation.colorUniformLayout = null
      if (mesh && !Array.isArray(mesh.material)) {
        const material = mesh.material as ShaderMaterial
        observation.actualTime = shaderTime(material)
        // These are the classic SDK's uploaded uniforms, not requested props.
        // Sample only after the real renderer has completed this draw.
        let valid = true
        for (let i = 0; i < colorNames.length; i++) {
          const name = colorNames[i]
          const value =
            material.uniforms?.[name]?.value ?? material.userData?.[name]?.value
          if (typeof value !== 'number' || !Number.isFinite(value)) {
            valid = false
            break
          }
          colorChannels[i] = value
        }
        if (valid) {
          observation.actualColorChannels = colorChannels
          observation.colorUniformLayout = 'encoded-scalar-rgb'
        }
      }
      observation.completedFrames++
      observation.width = renderer.domElement.width
      observation.height = renderer.domElement.height
    }
    renderer.render = observedRender
    const context = renderer.getContext()
    observation.backend =
      context instanceof WebGL2RenderingContext ? 'webgl2' : null
    invalidateCurrent = invalidate
    setFrameloop('demand')
    invalidate()
    return () => {
      invalidateCurrent = undefined
      if (renderer.render === observedRender) {
        if (descriptor) Object.defineProperty(renderer, 'render', descriptor)
        else delete (renderer as unknown as Record<string, unknown>).render
      }
      setFrameloop(previousLoop)
      observation.backend = null
    }
  }, [renderer, invalidate, setFrameloop, getState])
  return null
}
class RendererBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    errorMessage(error)
  }
  render() {
    return this.state.failed ? (
      <p role='alert'>Actual editor preview failed.</p>
    ) : (
      this.props.children
    )
  }
}
export function EditorRenderer({
  settings,
}: {
  settings: GradientSettingsInput
}) {
  const resolved = resolveGradientSettings({
    ...settings,
    animate: 'off',
    enableTransition: false,
  })
  return (
    <RendererBoundary>
      <ShaderGradientCanvas
        style={{ width: '100%', height: 240 }}
        pixelDensity={1}
        lazyLoad={false}
        preserveDrawingBuffer
        envBasePath='/'
      >
        <ShaderGradient {...resolved} animate='off' enableTransition={false} />
        <NativeObservation />
      </ShaderGradientCanvas>
    </RendererBoundary>
  )
}

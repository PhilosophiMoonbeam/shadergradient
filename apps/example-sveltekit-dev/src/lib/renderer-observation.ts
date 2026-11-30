import {
  getRendererBackend,
  type GradientRenderer,
  type RendererBackend,
} from '@shadergradient/three'
import type { WebGPURenderer } from 'three/webgpu'
import type { Camera, Scene } from 'three'

export interface SourceSceneReference {
  renderer: GradientRenderer
  scene: Scene
  camera(): Camera
}

// The family flag selects an API, never the selected backend.
export function isCommonRenderer(
  renderer: GradientRenderer
): renderer is WebGPURenderer {
  return 'isWebGPURenderer' in renderer && renderer.isWebGPURenderer === true
}

export function selectedBackend(
  renderer: GradientRenderer
): RendererBackend | undefined {
  return isCommonRenderer(renderer) ? getRendererBackend(renderer) : 'webgl2'
}

export function webglContext(
  renderer: GradientRenderer
): WebGL2RenderingContext | undefined {
  if (selectedBackend(renderer) !== 'webgl2') return undefined
  // Read the initialized renderer's existing context; never acquire a canvas context.
  const context = renderer.getContext()
  if (
    typeof context === 'object' &&
    context !== null &&
    'isContextLost' in context &&
    typeof context.isContextLost === 'function' &&
    'getContextAttributes' in context &&
    typeof context.getContextAttributes === 'function'
  )
    return context as WebGL2RenderingContext
  return undefined
}

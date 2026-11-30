import { DoubleSide } from 'three'
import type { MeshPhysicalNodeMaterial } from 'three/webgpu'
import { Fn, clamp, mix, smoothstep, uv, vec3 } from 'three/tsl'
import type { GlassVariant, GradientDeformation, GradientNodes } from './types'

/** Configure canonical glass without replacing Three's physical lighting path. */
export function configureGlass(
  material: MeshPhysicalNodeMaterial,
  _variant: GlassVariant,
  nodes: GradientNodes,
  deformation: GradientDeformation
): void {
  material.side = DoubleSide
  material.metalness = 0
  material.transparent = false
  material.opacity = 1
  material.transmission = 1
  material.thickness = 0.6
  material.ior = 1.5

  // The shared deformation owns analytic normals, view-space conversion and
  // back-face orientation for every geometry, including sphere poles.
  material.positionNode = deformation.positionNode
  material.normalNode = deformation.normalNode
  material.colorNode = Fn(() => {
    const glassUv = uv()
    const tint = mix(
      nodes.vectorRGB[0],
      nodes.vectorRGB[1],
      smoothstep(0, 1, glassUv.x)
    )
    const palette = mix(
      tint,
      nodes.vectorRGB[2],
      smoothstep(0.1, 0.9, glassUv.y)
    )
    // vectorRGB is already physical-linear; authored scalar channels and the
    // shared uIntensity slot remain untouched, as in canonical glass GLSL.
    return mix(vec3(1), clamp(palette, 0, 1), 0.28)
  })()
  // Roughness/wireframe updates belong to the final factory. Leaving all
  // physical output/environment slots intact preserves scene transmission/IBL.
}

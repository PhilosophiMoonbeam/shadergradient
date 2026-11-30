import { DoubleSide } from 'three'
import type { MeshPhysicalNodeMaterial } from 'three/webgpu'
import { vec4 } from 'three/tsl'
import { createColorNode } from './color'
import type { GradientDeformation, GradientNodes, MatteVariant } from './types'

/** Configure once; the final factory alone synchronizes roughness and wireframe. */
export function configureMatte(
  material: MeshPhysicalNodeMaterial,
  variant: MatteVariant,
  nodes: GradientNodes,
  deformation: GradientDeformation
): void {
  material.side = DoubleSide
  material.metalness = 0.2
  // Only these Core fragments apply fog after writing their final output.
  // The other lit assets overwrite their earlier fog result with outgoingLight.
  material.fog = variant.type === 'sphere' && variant.shader !== 'cosmic'
  material.positionNode = deformation.positionNode
  material.normalNode = deformation.normalNode
  const color = createColorNode(variant, nodes, deformation)
  material.colorNode = color
  // Core cosmic includes geometry-specific emission in its outgoing radiance.
  // Authored scalar channels remain numeric: no family-local gamma conversion.
  if (variant.shader === 'cosmic') {
    material.emissiveNode = color.mul(
      variant.type === 'sphere'
        ? 0.2
        : variant.type === 'waterPlane'
        ? 0.15
        : 0.1
    )
  }
  // The two planar positionMix assets write raw color, without PBR lighting or fog.
  // Retain the physical material/vertex hooks but preserve that fragment result.
  if (variant.shader === 'positionMix' && variant.type !== 'sphere') {
    material.fragmentNode = vec4(color, 1)
  }
}

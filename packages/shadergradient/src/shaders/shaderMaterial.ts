import * as THREE from 'three'
import { colorToRgb, formatColor } from '@/utils'

export type LegacyGradientUniforms = {
  colors: string[]
  uTime?: number
  uSpeed?: number
  uLoadingTime?: number
  uNoiseDensity?: number
  uNoiseStrength?: number
  uFrequency?: number
  uAmplitude?: number
  uIntensity?: number
  uLoop?: number
  uLoopDuration?: number
}

export interface LegacyGradientMaterial {
  material: THREE.MeshPhysicalMaterial
  update(uniforms: LegacyGradientUniforms, reflection?: number): void
}

// Matte keeps its historical encoded-output convention. Glass instead uses the
// installed revision's physical helpers and final output conversion.
function legacyShader(source: string, glass: boolean) {
  if (!glass) {
    return source.replace(
      /#include <(?:uv2_pars_vertex|uv2_vertex|uv2_pars_fragment|encodings_fragment)>/g,
      ''
    )
  }

  const chunks = THREE.ShaderChunk as Record<string, string | undefined>
  const physicalFragment = THREE.ShaderChunk.meshphysical_frag
  // r150 keeps the BRDF helpers in bsdfs and names its specular gate SPECULAR.
  // Follow the revision-local physical shader, not copied newer helper code.
  if (physicalFragment.includes('#include <bsdfs>')) {
    source = source.replace(
      '#include <packing>',
      '#include <packing>\n#include <bsdfs>'
    )
  }
  if (physicalFragment.includes('#define SPECULAR')) {
    source = source.replace(/\bUSE_SPECULAR\b/g, 'SPECULAR')
  }

  return source.replace(
    /#include <(opaque_fragment|colorspace_fragment|batching_pars_vertex|batching_vertex|morphinstance_vertex|alphahash_pars_fragment|alphahash_fragment)>/g,
    (include, name: string) => {
      if (chunks[name] !== undefined) return include
      // Both stages are required: retain native transmission alpha and the
      // renderer's encoding/color-space transform (renamed in r154).
      if (name === 'opaque_fragment') {
        return chunks.output_fragment === undefined
          ? include
          : '#include <output_fragment>'
      }
      if (name === 'colorspace_fragment') {
        return chunks.encodings_fragment === undefined
          ? include
          : '#include <encodings_fragment>'
      }
      // Only these five optional stages may be absent on older revisions.
      // Our regular Mesh has no batching, instanced morphing, or alpha hash.
      return ''
    }
  )
}

export function createGradientMaterial(
  uniforms: LegacyGradientUniforms,
  vertexShader: string,
  fragmentShader: string,
  glass: boolean,
  reflection?: number
): LegacyGradientMaterial {
  const values: Record<string, THREE.IUniform> = {
    colors: { value: [null, null, null] },
    uTime: { value: uniforms.uTime },
    uSpeed: { value: uniforms.uSpeed },
    uLoadingTime: { value: uniforms.uLoadingTime },
    uNoiseDensity: { value: uniforms.uNoiseDensity },
    uNoiseStrength: { value: uniforms.uNoiseStrength },
    uFrequency: { value: uniforms.uFrequency },
    uAmplitude: { value: uniforms.uAmplitude },
    uIntensity: { value: uniforms.uIntensity },
    uLoop: { value: uniforms.uLoop },
    uLoopDuration: { value: uniforms.uLoopDuration },
  }

  if (glass) {
    values.uColor1 = { value: new THREE.Vector3() }
    values.uColor2 = { value: new THREE.Vector3() }
    values.uColor3 = { value: new THREE.Vector3() }
  } else {
    for (const name of [
      'uC1r',
      'uC1g',
      'uC1b',
      'uC2r',
      'uC2g',
      'uC2b',
      'uC3r',
      'uC3g',
      'uC3b',
    ]) {
      values[name] = { value: 0 }
    }
  }

  const material = new THREE.MeshPhysicalMaterial(
    glass
      ? {
          metalness: 0,
          side: THREE.DoubleSide,
          transparent: false,
          opacity: 1,
          transmission: 1,
          thickness: 0.6,
          ior: 1.5,
        }
      : { metalness: 0.2, side: THREE.DoubleSide }
  )
  material.userData = values
  const vertex = legacyShader(vertexShader, glass)
  const fragment = legacyShader(fragmentShader, glass)
  const programKey = `${vertex.length}:${vertex}${fragment}`
  material.onBeforeCompile = (compiled) => {
    Object.assign(compiled.uniforms, values)
    compiled.vertexShader = vertex
    compiled.fragmentShader = fragment
  }
  material.customProgramCacheKey = () => programKey

  for (const name in values) {
    Object.defineProperty(material, name, {
      get: () => values[name].value,
      set: (value) => {
        values[name].value = value
      },
    })
  }

  const color = glass ? new THREE.Color() : null
  function updateColor(
    input: string,
    index: number,
    vectorName: string,
    red: string,
    green: string,
    blue: string
  ) {
    const colors = values.colors.value
    if (colors[index] === input) return
    if (color) {
      // Physical tint uses linear channels; matte retains its encoded scalar
      // convention. Reuse both the parse scratch and the uploaded vectors.
      color.setStyle(input)
      values[vectorName].value.set(color.r, color.g, color.b)
    } else {
      const rgb = colorToRgb(input)
      values[red].value = formatColor(rgb?.r)
      values[green].value = formatColor(rgb?.g)
      values[blue].value = formatColor(rgb?.b)
    }
    colors[index] = input
  }

  function update(input: LegacyGradientUniforms, nextReflection?: number) {
    // uTime belongs to the component's clock/explicit-seek path, not rerenders.
    for (const name in input) {
      if (name !== 'colors' && name !== 'uTime') {
        values[name].value = input[name as keyof LegacyGradientUniforms]
      }
    }
    updateColor(input.colors[0], 0, 'uColor1', 'uC1r', 'uC1g', 'uC1b')
    updateColor(input.colors[1], 1, 'uColor2', 'uC2r', 'uC2g', 'uC2b')
    updateColor(input.colors[2], 2, 'uColor3', 'uC3r', 'uC3g', 'uC3b')
    material.roughness =
      1 - (typeof nextReflection === 'number' ? nextReflection : 0.1)
  }

  update(uniforms, reflection)
  return { material, update }
}

import type { ResolvedExternalSettings } from '@shadergradient/core'
import { MeshPhysicalNodeMaterial, Vector3 } from 'three/webgpu'
import type { Material, Mesh } from 'three/webgpu'
import { reference, vec3 } from 'three/tsl'
import { createDisplacement } from './displacement'
import { configureGlass } from './glass'
import { configureMatte } from './matte'
import type {
  GradientNodes,
  GradientUniforms,
  MaterialHandle,
  RGBSlots,
} from './types'

const gradientMaterials = new WeakMap<Material, boolean>()

export function isGradientMaterial(material: Material): boolean {
  return gradientMaterials.has(material)
}

export function isPortableTransmissionMesh(
  mesh: Mesh | undefined
): mesh is Mesh {
  return (
    !!mesh &&
    !Array.isArray(mesh.material) &&
    gradientMaterials.get(mesh.material) === true
  )
}

const rgbPattern = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/
const hslPattern =
  /^hsl\(\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)%\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)%\s*\)$/

function hueChannel(p: number, q: number, hue: number): number {
  if (hue < 0) hue += 1
  if (hue > 1) hue -= 1
  if (hue < 1 / 6) return p + (q - p) * 6 * hue
  if (hue < 1 / 2) return q
  if (hue < 2 / 3) return p + (q - p) * 6 * (2 / 3 - hue)
  return p
}

/** Parse Core's validated grammar without Three's implicit working-space conversion.
 * The existing vector slot is reusable scratch, not another color state store.
 */
function parseColor(value: string, target: Vector3): void {
  const text = value.trim()
  if (text[0] === '#') {
    const hex = Number.parseInt(text.slice(1), 16)
    if (text.length === 4) {
      target.set(
        ((hex >> 8) & 15) / 15,
        ((hex >> 4) & 15) / 15,
        (hex & 15) / 15
      )
    } else {
      target.set(
        ((hex >> 16) & 255) / 255,
        ((hex >> 8) & 255) / 255,
        (hex & 255) / 255
      )
    }
    return
  }
  const rgb = rgbPattern.exec(text)
  if (rgb) {
    target.set(Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255)
    return
  }
  const hsl = hslPattern.exec(text)
  if (!hsl) throw new TypeError('Expected a Core-validated gradient color')
  const hue = (((Number(hsl[1]) / 360) % 1) + 1) % 1
  const saturation = Number(hsl[2]) / 100
  const lightness = Number(hsl[3]) / 100
  const q =
    lightness <= 0.5
      ? lightness * (1 + saturation)
      : lightness + saturation - lightness * saturation
  const p = 2 * lightness - q
  target.set(
    hueChannel(p, q, hue + 1 / 3),
    hueChannel(p, q, hue),
    hueChannel(p, q, hue - 1 / 3)
  )
}

// The explicit sRGB EOTF is independent of global ColorManagement configuration.
function linearChannel(channel: number): number {
  return channel < 0.04045
    ? channel * 0.0773993808
    : Math.pow(channel * 0.9478672986 + 0.0521327014, 2.4)
}

function updateColor(
  value: string,
  scalar: RGBSlots,
  vector: Vector3,
  glass: boolean
): void {
  parseColor(value, vector)
  scalar[0].value = vector.x
  scalar[1].value = vector.y
  scalar[2].value = vector.z
  if (glass) {
    vector.set(
      linearChannel(vector.x),
      linearChannel(vector.y),
      linearChannel(vector.z)
    )
  }
}

/** Synchronize non-temporal slots only: the caller owns the displayed uTime. */
function updateUniforms(
  uniforms: GradientUniforms,
  settings: ResolvedExternalSettings,
  glass: boolean
): void {
  uniforms.uSpeed.value = settings.uSpeed
  uniforms.uNoiseDensity.value = settings.uDensity
  uniforms.uNoiseStrength.value = settings.uStrength
  uniforms.uFrequency.value = settings.uFrequency
  uniforms.uAmplitude.value = settings.uAmplitude
  const validPeriod =
    Number.isFinite(settings.loopDuration) && settings.loopDuration > 0
  uniforms.uLoop.value = settings.loop === 'on' && validPeriod ? 1 : 0
  uniforms.uLoopDuration.value = validPeriod ? settings.loopDuration : 5
  updateColor(
    settings.color1,
    uniforms.scalarRGB[0],
    uniforms.uColor1.value,
    glass
  )
  updateColor(
    settings.color2,
    uniforms.scalarRGB[1],
    uniforms.uColor2.value,
    glass
  )
  updateColor(
    settings.color3,
    uniforms.scalarRGB[2],
    uniforms.uColor3.value,
    glass
  )
}

/** One stable CPU container; every reference reads its actual public slot. */
export function createGradientNodes(
  settings: ResolvedExternalSettings
): GradientNodes {
  const uC1r = { value: 0 }
  const uC1g = { value: 0 }
  const uC1b = { value: 0 }
  const uC2r = { value: 0 }
  const uC2g = { value: 0 }
  const uC2b = { value: 0 }
  const uC3r = { value: 0 }
  const uC3g = { value: 0 }
  const uC3b = { value: 0 }
  const uColor1 = { value: new Vector3() }
  const uColor2 = { value: new Vector3() }
  const uColor3 = { value: new Vector3() }
  const uniforms: GradientUniforms = {
    uTime: { value: settings.uTime },
    uLoadingTime: { value: 1 },
    uSpeed: { value: settings.uSpeed },
    uNoiseDensity: { value: settings.uDensity },
    uNoiseStrength: { value: settings.uStrength },
    uFrequency: { value: settings.uFrequency },
    uAmplitude: { value: settings.uAmplitude },
    uLoop: { value: 0 },
    uLoopDuration: { value: 5 },
    uC1r,
    uC1g,
    uC1b,
    uC2r,
    uC2g,
    uC2b,
    uC3r,
    uC3g,
    uC3b,
    uColor1,
    uColor2,
    uColor3,
    uIntensity: { value: 0.5 },
    scalarRGB: [
      [uC1r, uC1g, uC1b],
      [uC2r, uC2g, uC2b],
      [uC3r, uC3g, uC3b],
    ],
    vectorRGB: [uColor1, uColor2, uColor3],
  }
  updateUniforms(uniforms, settings, settings.shader === 'glass')
  return {
    uniforms,
    uTime: reference('value', 'float', uniforms.uTime),
    uLoadingTime: reference('value', 'float', uniforms.uLoadingTime),
    uSpeed: reference('value', 'float', uniforms.uSpeed),
    uNoiseDensity: reference('value', 'float', uniforms.uNoiseDensity),
    uNoiseStrength: reference('value', 'float', uniforms.uNoiseStrength),
    uFrequency: reference('value', 'float', uniforms.uFrequency),
    uAmplitude: reference('value', 'float', uniforms.uAmplitude),
    uLoop: reference('value', 'float', uniforms.uLoop),
    uLoopDuration: reference('value', 'float', uniforms.uLoopDuration),
    uIntensity: reference('value', 'float', uniforms.uIntensity),
    scalarRGB: [
      vec3(
        reference('value', 'float', uC1r),
        reference('value', 'float', uC1g),
        reference('value', 'float', uC1b)
      ),
      vec3(
        reference('value', 'float', uC2r),
        reference('value', 'float', uC2g),
        reference('value', 'float', uC2b)
      ),
      vec3(
        reference('value', 'float', uC3r),
        reference('value', 'float', uC3g),
        reference('value', 'float', uC3b)
      ),
    ],
    vectorRGB: [
      reference('value', 'vec3', uColor1),
      reference('value', 'vec3', uColor2),
      reference('value', 'vec3', uColor3),
    ],
  }
}

export function createMaterial(
  settings: ResolvedExternalSettings
): MaterialHandle {
  const nodes = createGradientNodes(settings)
  const material = new MeshPhysicalNodeMaterial()
  const glass = settings.shader === 'glass'
  try {
    const deformation = createDisplacement(settings, nodes)
    if (settings.shader === 'glass') {
      configureGlass(
        material,
        { shader: settings.shader, type: settings.type },
        nodes,
        deformation
      )
    } else {
      configureMatte(
        material,
        { shader: settings.shader, type: settings.type },
        nodes,
        deformation
      )
    }
    material.wireframe = settings.wireframe
    material.roughness = 1 - settings.reflection
    // Preserve native observations: userData.uTime etc. are the public slots,
    // never copied values or a second uniform collection.
    material.userData = nodes.uniforms
  } catch (error) {
    material.dispose()
    throw error
  }
  gradientMaterials.set(material, glass)
  let disposed = false
  return {
    material,
    uniforms: nodes.uniforms,
    update(next) {
      if (disposed) return
      updateUniforms(nodes.uniforms, next, glass)
      material.wireframe = next.wireframe
      material.roughness = 1 - next.reflection
    },
    dispose() {
      if (disposed) return
      disposed = true
      gradientMaterials.delete(material)
      // Reference/math graphs allocate no independently owned GPU resources;
      // material disposal releases their renderer-side material bindings.
      material.dispose()
    },
  }
}

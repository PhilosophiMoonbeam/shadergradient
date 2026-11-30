import { HalftoneShader } from '@shadergradient/core'
import {
  BufferGeometry,
  ClampToEdgeWrapping,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  NoBlending,
  NoColorSpace,
  NoToneMapping,
  OrthographicCamera,
  REVISION,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UniformsUtils,
  UnsignedByteType,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'

/**
 * Run Core's unchanged GLSL on actual completed grain-OFF canvas RGBA bytes.
 * Input and returned pixels have top-left row origin. The input is already
 * quantized to eight bits; this is not a readback of the TSL half-float target.
 * No tone mapping, gamma correction, ambient light, PMREM or SDK frame is added.
 * Importing this module does not create a canvas, renderer, context or loop.
 *
 * Core's dot radius is R = 2 * abs(channel)^1.125, with AA = 1. For a constant
 * positive channel with R <= 1, an isolated cone's area integral over the
 * four-pixel lattice cell is (2*pi/3) * channel^3.375. This explains why dark
 * linear HDR samples can be strongly suppressed at blending=1; scattering,
 * spatial variation and quantized sampling prevent treating that estimate as
 * an exact image oracle. The actual GLSL render below is the reference.
 */
export function renderCanonicalHalftoneReference({
  pixels,
  width,
  height,
  cssWidth = width,
  cssHeight = height,
  blending = 1,
}) {
  if (REVISION !== '186')
    throw new Error('Halftone reference requires Three r186')
  if (
    !Number.isSafeInteger(width) ||
    width < 1 ||
    !Number.isSafeInteger(height) ||
    height < 1 ||
    !Number.isFinite(cssWidth) ||
    cssWidth <= 0 ||
    !Number.isFinite(cssHeight) ||
    cssHeight <= 0 ||
    !Number.isFinite(blending)
  )
    throw new RangeError(
      'Expected positive buffer/CSS dimensions and finite blending'
    )
  if (!(pixels instanceof Uint8Array) || pixels.length !== width * height * 4) {
    throw new TypeError(
      'Expected top-left RGBA Uint8Array matching width * height * 4'
    )
  }

  const resources = []
  let renderer
  let context
  let failure
  try {
    const canvas = document.createElement('canvas')
    context = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
    })
    if (!context)
      throw new Error('Canonical halftone reference requires real WebGL2')
    renderer = new WebGLRenderer({ canvas, context })
    renderer.outputColorSpace = LinearSRGBColorSpace
    renderer.toneMapping = NoToneMapping
    renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      throw new Error(
        [
          'Canonical halftone shader failed',
          gl.getProgramInfoLog(program),
          gl.getShaderInfoLog(vertex),
          gl.getShaderInfoLog(fragment),
        ].join('\n')
      )
    }

    const input = new DataTexture(
      pixels,
      width,
      height,
      RGBAFormat,
      UnsignedByteType
    )
    resources.push(input)
    input.colorSpace = NoColorSpace
    input.flipY = true
    input.minFilter = input.magFilter = LinearFilter
    input.wrapS = input.wrapT = ClampToEdgeWrapping
    input.generateMipmaps = false
    input.needsUpdate = true

    const uniforms = UniformsUtils.clone(HalftoneShader.uniforms)
    uniforms.tDiffuse.value = input
    uniforms.width.value = cssWidth
    uniforms.height.value = cssHeight
    uniforms.blending.value = blending
    const material = new ShaderMaterial({
      uniforms,
      vertexShader: HalftoneShader.vertexShader,
      fragmentShader: HalftoneShader.fragmentShader,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    resources.push(material)
    // Match the canonical FullScreenQuad triangle, including its independent
    // position/UV interpolation; a two-triangle plane rounds varyings differently.
    const geometry = new BufferGeometry()
    resources.push(geometry)
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)
    )
    geometry.setAttribute(
      'uv',
      new Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2)
    )
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    const scene = new Scene()
    scene.add(mesh)
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const target = new WebGLRenderTarget(width, height, {
      format: RGBAFormat,
      type: UnsignedByteType,
      colorSpace: NoColorSpace,
      depthBuffer: false,
      stencilBuffer: false,
      samples: 0,
    })
    resources.push(target)

    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    const output = new Uint8Array(width * height * 4)
    renderer.readRenderTargetPixels(target, 0, 0, width, height, output)
    const glError = context.getError()
    if (glError !== context.NO_ERROR) {
      throw new Error('Canonical halftone WebGL error: ' + glError)
    }
    // WebGL readback starts at the lower-left; restore canvas/ImageData order.
    const stride = width * 4
    for (let y = 0; y < Math.floor(height / 2); y++) {
      const top = y * stride
      const bottom = (height - y - 1) * stride
      for (let x = 0; x < stride; x++) {
        const value = output[top + x]
        output[top + x] = output[bottom + x]
        output[bottom + x] = value
      }
    }

    const histogram = {
      r: Array(256).fill(0),
      g: Array(256).fill(0),
      b: Array(256).fill(0),
      a: Array(256).fill(0),
      rgb: Array(256).fill(0),
    }
    let sum = 0
    let maxRGB = 0
    for (let i = 0; i < output.length; i += 4) {
      const r = output[i],
        g = output[i + 1],
        b = output[i + 2]
      histogram.r[r]++
      histogram.g[g]++
      histogram.b[b]++
      histogram.a[output[i + 3]]++
      histogram.rgb[r]++
      histogram.rgb[g]++
      histogram.rgb[b]++
      sum += r + g + b
      maxRGB = Math.max(maxRGB, r, g, b)
    }
    return {
      pixels: output,
      meanRGB: sum / (width * height * 3),
      maxRGB,
      histogram,
      parameters: {
        revision: REVISION,
        contextVersion: context.getParameter(context.VERSION),
        drawCalls: renderer.info.render.calls,
        width,
        height,
        cssWidth,
        cssHeight,
        inputBitsPerChannel: 8,
        inputOrigin: 'top-left',
        outputOrigin: 'top-left',
        inputColorSpace: input.colorSpace,
        inputFlipY: input.flipY,
        inputFilter: input.minFilter,
        outputColorSpace: renderer.outputColorSpace,
        toneMapping: renderer.toneMapping,
        targetType: target.texture.type,
        targetColorSpace: target.texture.colorSpace,
        contextLossSupported:
          context.getExtension('WEBGL_lose_context') !== null,
        uniforms: Object.fromEntries(
          Object.entries(uniforms)
            .filter(([name]) => name !== 'tDiffuse')
            .map(([name, uniform]) => [name, uniform.value])
        ),
      },
    }
  } catch (error) {
    failure = error
    throw error
  } finally {
    const errors = []
    // Continue releasing other owned resources if an individual disposal throws.
    for (let i = resources.length - 1; i >= 0; i--) {
      try {
        resources[i].dispose()
      } catch (error) {
        errors.push(error)
      }
    }
    try {
      renderer?.dispose()
    } catch (error) {
      errors.push(error)
    }
    try {
      if (renderer) renderer.forceContextLoss()
      else context?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch (error) {
      errors.push(error)
    }
    if (errors.length) {
      throw new AggregateError(
        failure ? [failure, ...errors] : errors,
        'Canonical halftone reference cleanup failed'
      )
    }
  }
}

import { HalftoneShader } from '@shadergradient/core'
import { NodeUpdateType, RenderPipeline } from 'three/webgpu'
import type { Node } from 'three/webgpu'
import {
  Fn,
  float,
  pass,
  positionGeometry,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { isPortableTransmissionMesh } from './material.js'
import { canonicalHashSin } from './phase-noise.js'
import {
  createPortableCoverage,
  type PortableCoverage,
} from './portable-coverage.js'
import type { GrainHandle, GrainInput } from './types.js'

/**
 * The public grain settings select Core's dot/linear, scattered RGB halftone.
 * Keep its spatial hash, four-corner sampling, border correction and channel
 * masks, rather than substituting a time-driven film/noise effect.
 */
export function createGrain(input: GrainInput): GrainHandle {
  const defaults = HalftoneShader.uniforms
  const radius = defaults.radius.value
  const threshold = radius * 0.5
  const aa = radius < 2.5 ? radius * 0.5 : 1.25
  const width = uniform(1)
  const height = uniform(1)
  const blending = uniform(defaults.blending.value)
  // Core's authored 15°, 30° and 45° unit directions, rounded to binary32.
  // Native sin/cos can differ by an ULP, selecting different scatter cells.
  const rotations = [
    vec2(0.9659258127212524, 0.258819043636322),
    vec2(0.8660253882408142, 0.5),
    vec2(0.7071067690849304, 0.7071067690849304),
  ] as const
  const scenePass = pass(input.lease.scene, input.camera())
  const sceneColor = scenePass.getTextureNode('output')
  let bufferWidth = 1
  let bufferHeight = 1
  let enabled = false
  let disposed = false
  let coverage: PortableCoverage | undefined

  // FRAME would reuse an obsolete scene texture for two explicit demand renders
  // in one Three housekeeping frame (including a paused resize/camera update).
  scenePass.updateBeforeType = NodeUpdateType.RENDER

  // r186 calls setSize(getDrawingBufferSize()) again before every pass render.
  // Its logical-size * DPR result can differ from the actual, corrected canvas
  // edges. Override only this owned pass's public sizing hook, not the renderer
  // or target, so every allocation uses the authoritative integer FrameSize.
  const setSceneSize = scenePass.setSize.bind(scenePass)
  scenePass.setSize = () => setSceneSize(bufferWidth, bufferHeight)

  // Match Core's separately interpolated bottom-up UV and position varyings.
  // Flipping/reconstructing them in the fragment stage is algebraically equal,
  // but extra rounding before floor() can select a different scatter cell.
  const canonicalUV = uv().flipY().toVarying('grainUV')
  const quadPosition = positionGeometry.xy.toVarying('grainPosition')
  const effect = Fn(() => {
    const cssSize = vec2(width, height)
    const point = canonicalUV.mul(cssSize).sub(quadPosition.mul(3)).toVar()
    const original = sceneColor.sample(canonicalUV.flipY()).toVar()

    // Preserve Core's scalar sqrt(x*x+y*y), rather than a length intrinsic whose
    // backend lowering can round differently before the grid's mod/floor.
    function magnitude(value: Node<'vec2'>): Node<'float'> {
      return value.x.mul(value.x).add(value.y.mul(value.y)).sqrt()
    }

    function dotColour(
      normal: Node<'vec2'>,
      channel: 'r' | 'g' | 'b'
    ): Node<'float'> {
      const alongNormal = normal.x
        .mul(point.x)
        .add(normal.y.mul(point.y))
        .toVar()
      const alongLine = normal.y
        .negate()
        .mul(point.x)
        .add(normal.x.mul(point.y))
        .toVar()
      const offset = normal.mul(alongNormal).toVar()
      const offsetNormal = magnitude(offset).mod(radius).toVar()
      const offsetLine = magnitude(point.sub(offset).toVar())
        .mod(radius)
        .toVar()
      const normalDirection = alongNormal.lessThan(0).select(1, -1)
      const lineDirection = alongLine.lessThan(0).select(1, -1)
      const nearNormal = offsetNormal.lessThan(threshold)
      const nearLine = offsetLine.lessThan(threshold)
      const normalScale = nearNormal
        .select(offsetNormal.negate(), float(radius).sub(offsetNormal))
        .mul(normalDirection)
      const lineScale = nearLine
        .select(offsetLine.negate(), float(radius).sub(offsetLine))
        .mul(lineDirection)
      const tangent = vec2(normal.y, normal.x.negate())
      const corner = point
        .sub(normal.mul(normalScale))
        .add(tangent.mul(lineScale))
        .toVar()

      const scatterAngle = canonicalHashSin(
        corner.floor().dot(vec2(12.9898, 78.233))
      )
        .mul(43758.5453)
        .fract()
        .mul(6.28318531)
        .toVar()
      corner.addAssign(
        vec2(scatterAngle.cos(), scatterAngle.sin()).mul(
          defaults.scatter.value * threshold * 0.5
        )
      )

      const normalStep = normal.mul(
        normalDirection.mul(nearNormal.select(radius, -radius))
      )
      const lineStep = tangent.mul(
        lineDirection.mul(nearLine.select(radius, -radius))
      )

      function coverage(samplePoint: Node<'vec2'>): Node<'float'> {
        // Core getSample has dist = radius * 0.0: all nine taps are identical.
        // A single sample is the same filter without eight redundant fetches.
        const sampleUV = samplePoint.div(cssSize).flipY()
        const sample = sceneColor.sample(sampleUV)[channel]
        const dotRadius = sample.abs().pow(1.125).mul(radius)
        return dotRadius
          .sub(magnitude(samplePoint.sub(point).toVar()))
          .div(aa)
          .clamp(0, 1)
      }

      return coverage(corner)
        .add(coverage(corner.sub(normalStep)))
        .add(coverage(corner.add(lineStep)))
        .add(coverage(corner.sub(normalStep).add(lineStep)))
        .clamp(0, 1)
    }

    const dots = vec3(
      dotColour(rotations[0], 'r'),
      dotColour(rotations[1], 'g'),
      dotColour(rotations[2], 'b')
    )
    // Core's linear blend uses dot * blending + original * (1 - blending).
    // Resolved finite values are deliberately not clamped to [0, 1].
    const mixed = dots.mul(blending).add(original.rgb.mul(blending.oneMinus()))
    const r = original.r.equal(0).select(0, mixed.r)
    const g = original.g.equal(0).select(0, mixed.g)
    const b = original.b.equal(0).select(0, mixed.b)
    // Grain changes RGB only; retain actual scene coverage/transmittance,
    // including opaque black and physically transmitting glass.
    return vec4(vec3(r, g, b), original.a)
  })()
  const pipeline = new RenderPipeline(input.renderer, effect)

  function update(): void {
    if (disposed) return
    const settings = input.settings()
    const size = input.size()
    enabled = settings.grain === 'on'
    blending.value = settings.grainBlending
    width.value = size.width
    height.value = size.height
    bufferWidth = Math.max(1, Math.floor(size.bufferWidth))
    bufferHeight = Math.max(1, Math.floor(size.bufferHeight))
    scenePass.camera = input.camera()
    scenePass.setSize(bufferWidth, bufferHeight)
  }

  function drawNominal(): void {
    if (enabled) pipeline.render()
    else input.renderer.render(input.lease.scene, scenePass.camera)
  }

  update()

  return {
    update,
    render(_delta) {
      if (disposed || !input.lease.active) return
      update()
      const portable = input.portableTransmission
      const mesh =
        portable?.lifecycle.rendererOwnership === 'canvas' &&
        portable.lifecycle.settings.portableTransmission
          ? portable.mesh()
          : undefined
      if (isPortableTransmissionMesh(mesh)) {
        coverage ??= createPortableCoverage(input.renderer, input.lease.scene)
        coverage.render(
          mesh,
          scenePass.camera,
          bufferWidth,
          bufferHeight,
          enabled ? scenePass.renderTarget : null,
          drawNominal
        )
        return
      }
      coverage?.dispose()
      coverage = undefined
      drawNominal()
    },
    dispose() {
      if (disposed) return
      disposed = true
      const selectedCoverage = coverage
      coverage = undefined
      try {
        selectedCoverage?.dispose()
      } finally {
        effect.dispose()
        sceneColor.dispose()
        width.dispose()
        height.dispose()
        blending.dispose()
        canonicalUV.dispose()
        quadPosition.dispose()
        // PassNode alone owns and disposes its color/depth render target.
        scenePass.dispose()
        pipeline.dispose()
      }
    },
  }
}

import {
  Fn,
  If,
  atan,
  faceDirection,
  float,
  normalGeometry,
  positionGeometry,
  transformNormalToView,
  uv,
  varying,
  vec2,
  vec3,
} from 'three/tsl'
import type {
  GradientDeformation,
  GradientNodes,
  MaterialVariant,
  Vec2Node,
  Vec3Node,
} from './types'
import { cnoise, pnoise, rotateX, rotateY, rotateZ } from './noise'

const unit = Fn(([v, fallback]: [Vec3Node, Vec3Node]) => {
  const lengthSquared = v.dot(v)
  return lengthSquared
    .greaterThan(1e-20)
    .select(v.div(lengthSquared.max(1e-20).sqrt()), fallback)
})

/** Build once. All time/settings inputs remain references to the factory's nodes. */
export function createDisplacement(
  variant: MaterialVariant,
  nodes: GradientNodes
): GradientDeformation {
  const sphere = variant.type === 'sphere'
  const water = variant.type === 'waterPlane'
  const t = nodes.uTime.mul(nodes.uSpeed)

  // The four samples, offsets, normalized weights, radius and amplitude boost
  // are exactly defaults/*.glsl. positionMix/cosmic do not have this loop branch.
  function circularNoise(p: Vec3Node, n: Vec3Node) {
    const angle = nodes.uTime.div(nodes.uLoopDuration).mul(6.28318530718)
    const radius = nodes.uSpeed.mul(5)
    const angles = [
      angle,
      angle.add(1.57079632679),
      angle.add(3.14159265359),
      angle.add(4.71238898038),
    ]
    const offsets = angles.map((a) =>
      vec3(a.cos().mul(radius), a.sin().mul(radius), 0)
    )
    const weights = angles.map((a) => a.cos().add(1).mul(0.5))
    const total = weights[0].add(weights[1]).add(weights[2]).add(weights[3])
    const w = weights.map((weight) => weight.div(total))
    const samples = offsets.map((offset) =>
      sphere
        ? pnoise(n.add(offset).mul(nodes.uNoiseDensity), vec3(10))
        : cnoise(p.mul(0.43).mul(nodes.uNoiseDensity).add(offset))
    )
    const blended = samples[0]
      .mul(w[0])
      .add(samples[1].mul(w[1]))
      .add(samples[2].mul(w[2]))
      .add(samples[3].mul(w[3]))
    const angleOffset = offsets[0].x
      .mul(w[0])
      .add(offsets[1].x.mul(w[1]))
      .add(offsets[2].x.mul(w[2]))
      .add(offsets[3].x.mul(w[3]))
    return { blended, angleOffset }
  }

  const classicDistortion = Fn(([p, n]: [Vec3Node, Vec3Node]) => {
    const result = float(0).toVar()
    const linear = () =>
      sphere
        ? pnoise(n.add(t).mul(nodes.uNoiseDensity), vec3(10)).mul(
            nodes.uNoiseStrength
          )
        : cnoise(p.mul(0.43).mul(nodes.uNoiseDensity).add(t)).mul(0.75)
    if (variant.shader === 'defaults') {
      If(nodes.uLoop.greaterThan(0.5), () => {
        const { blended } = circularNoise(p, n)
        result.assign(
          sphere
            ? blended.mul(1.5).mul(nodes.uNoiseStrength)
            : blended.mul(0.75).mul(1.5)
        )
      }).Else(() => {
        result.assign(linear())
      })
    } else {
      result.assign(linear())
    }
    return result
  })
  const spiral = Fn(([p, n, coords]: [Vec3Node, Vec3Node, Vec2Node]) => {
    const phase = t.toVar()
    if (variant.shader === 'defaults') {
      If(nodes.uLoop.greaterThan(0.5), () => {
        phase.assign(circularNoise(p, n).angleOffset)
      })
    }
    return coords.y.mul(nodes.uFrequency).add(phase).sin().mul(nodes.uAmplitude)
  })

  // Glass has bounded analytic waves, not the classic Perlin deformation.
  const glassPhase = Fn(() => {
    const phase = vec2(t, t.mul(0.73)).toVar()
    If(
      nodes.uLoop.greaterThan(0.5).and(nodes.uLoopDuration.greaterThan(0)),
      () => {
        const angle = nodes.uTime.mul(2 * Math.PI).div(nodes.uLoopDuration)
        phase.assign(vec2(angle.sin(), angle.cos()).mul(nodes.uSpeed))
      }
    )
    return phase
  })
  function glassWaves(p: Vec3Node) {
    const phase = glassPhase()
    const density = nodes.uNoiseDensity.abs().max(0.01)
    const strength = nodes.uNoiseStrength.clamp(-0.45, 0.45)
    const a = (
      sphere
        ? vec3(1.3, 0.7, -0.9)
        : water
        ? vec3(1.8, 0.6, 0)
        : vec3(1.3, 0.7, 0)
    ).mul(density)
    const b = (
      sphere
        ? vec3(-0.8, 1.1, 1.4)
        : water
        ? vec3(-1, 1.5, 0)
        : vec3(-0.8, 1.1, 0)
    ).mul(density)
    const c = (
      sphere
        ? vec3(0.6, -1.5, 0.8)
        : water
        ? vec3(0.4, -2.1, 0)
        : vec3(0.6, -1.5, 0)
    ).mul(density)
    const wa = p.dot(a).add(phase.x)
    const wb = water ? p.dot(b).sub(phase.y) : p.dot(b).add(phase.y)
    const wc = water
      ? p.dot(c).add(phase.x).add(phase.y)
      : p.dot(c).sub(phase.x).add(phase.y)
    return {
      height: wa
        .sin()
        .mul(0.55)
        .add(wb.sin().mul(0.3))
        .add(wc.sin().mul(0.15))
        .mul(strength),
      gradient: a
        .mul(wa.cos().mul(0.55))
        .add(b.mul(wb.cos().mul(0.3)))
        .add(c.mul(wc.cos().mul(0.15)))
        .mul(strength),
    }
  }

  // Core cosmic vPos is assigned BEFORE these rotations. Keep the fragment
  // position separate from the final local vertex position for that reason.
  function cosmic(p: Vec3Node, n: Vec3Node) {
    if (sphere) {
      const distance = p.length()
      // GLSL atan(0,0) is undefined: choose zero only at the exact axis.
      const azimuth = p.xy
        .dot(p.xy)
        .greaterThan(0)
        .select(atan(p.y, p.x), float(0))
      const angle = azimuth.add(distance.mul(2)).add(t.mul(0.5))
      const nebula = cnoise(
        p
          .mul(nodes.uNoiseDensity)
          .mul(0.8)
          .add(vec3(t.mul(0.2), t.mul(0.3), t.mul(0.1)))
      )
        .add(
          cnoise(
            p
              .mul(nodes.uNoiseDensity)
              .mul(1.5)
              .add(vec3(t.mul(0.4), t.mul(0.2), t.mul(0.5)))
          ).mul(0.7)
        )
        .add(
          cnoise(
            p
              .mul(nodes.uNoiseDensity)
              .mul(3)
              .add(vec3(t.mul(0.8), t.mul(0.6), t.mul(0.9)))
          ).mul(0.4)
        )
        .add(
          cnoise(
            p
              .mul(nodes.uNoiseDensity)
              .mul(6)
              .add(vec3(t.mul(1.2), t, t.mul(1.4)))
          ).mul(0.2)
        )
      const swirl = vec3(
        angle.add(t.mul(0.3)).sin().mul(distance).mul(0.1),
        angle.add(t.mul(0.2)).cos().mul(distance).mul(0.1),
        distance.mul(3).add(t.mul(0.4)).sin().mul(0.05)
      )
      const pulse = t.mul(2).add(distance.mul(5)).sin().mul(0.1).add(1)
      const height = nebula
        .mul(nodes.uNoiseStrength)
        .mul(nodes.uLoadingTime)
        .mul(pulse)
      const colorPosition = p.add(n.mul(height)).add(swirl.mul(0.3))
      const y = rotateY(colorPosition, t.mul(0.1).add(distance).sin().mul(0.1))
      const x = rotateX(y, t.mul(0.08).add(azimuth).cos().mul(0.08))
      return {
        height,
        colorPosition,
        position: rotateZ(x, t.mul(0.05).add(angle).sin().mul(0.05)),
      }
    }
    if (water) {
      const aurora1 = p.x
        .mul(5)
        .add(t.mul(1.5))
        .sin()
        .mul(p.y.mul(3).add(t).cos())
      const aurora2 = p.x
        .mul(8)
        .add(t.mul(2))
        .sin()
        .mul(p.y.mul(6).add(t.mul(1.8)).sin())
      const aurora3 = p.x
        .mul(12)
        .add(t.mul(2.5))
        .cos()
        .mul(p.y.mul(9).add(t.mul(2.2)).cos())
      const aurora = aurora1
        .add(aurora2.mul(0.7))
        .add(aurora3.mul(0.4))
        .div(2.1)
      const waves = cnoise(
        vec3(p.xy.mul(nodes.uNoiseDensity).mul(0.5), t.mul(0.3))
      )
        .add(
          cnoise(vec3(p.xy.mul(nodes.uNoiseDensity).mul(1.2), t.mul(0.5))).mul(
            0.6
          )
        )
        .add(
          cnoise(vec3(p.xy.mul(nodes.uNoiseDensity).mul(2.5), t.mul(0.8))).mul(
            0.3
          )
        )
        .add(
          cnoise(vec3(p.xy.mul(nodes.uNoiseDensity).mul(5), t.mul(1.2))).mul(
            0.15
          )
        )
      const auroraWave = p.x
        .mul(15)
        .add(t.mul(3))
        .add(aurora.mul(5))
        .sin()
        .mul(p.y.mul(12).add(t.mul(2.5)).add(aurora.mul(4)).cos())
        .mul(0.2)
      const distance = p.xy.length()
      const ripple = distance
        .mul(8)
        .sub(t.mul(4))
        .sin()
        .mul(distance.mul(-0.1).exp())
        .mul(0.3)
      const pulse = t.mul(1.5).add(distance.mul(2)).sin().mul(0.1).add(1)
      const height = waves
        .add(auroraWave)
        .add(ripple)
        .mul(nodes.uNoiseStrength)
        .mul(nodes.uLoadingTime)
        .mul(pulse)
      const colorPosition = p.add(n.mul(height))
      return {
        height,
        colorPosition,
        position: rotateY(
          colorPosition,
          t.mul(0.05).add(distance.mul(0.1)).sin().mul(0.02)
        ),
      }
    }
    const hologram = p.x
      .mul(15)
      .add(t.mul(2))
      .sin()
      .mul(p.y.mul(12).add(t.mul(1.5)).sin())
      .mul(0.1)
    const noise = cnoise(p.mul(nodes.uNoiseDensity).mul(2).add(t.mul(0.8)))
      .add(cnoise(p.mul(nodes.uNoiseDensity).mul(0.3).add(t.mul(0.2))).mul(0.5))
      .add(cnoise(p.mul(nodes.uNoiseDensity).mul(4).add(t.mul(1.2))).mul(0.25))
    const shimmer = p.x
      .mul(30)
      .add(t.mul(4))
      .sin()
      .mul(p.y.mul(25).add(t.mul(3)).cos())
      .mul(0.05)
    const height = noise
      .add(hologram)
      .add(shimmer)
      .mul(nodes.uNoiseStrength)
      .mul(nodes.uLoadingTime)
    const colorPosition = p.add(n.mul(height))
    const y = rotateY(colorPosition, t.mul(0.1).sin().mul(0.05))
    return {
      height,
      colorPosition,
      position: rotateX(y, t.mul(0.07).cos().mul(0.03)),
    }
  }

  function evaluate(p: Vec3Node, n: Vec3Node, coords: Vec2Node) {
    if (variant.shader === 'glass') {
      const { height } = glassWaves(p)
      const radial = sphere ? unit(p, vec3(0, 1, 0)) : vec3(0, 0, 1)
      const position = p.add(radial.mul(height))
      return { height, distortion: height, colorPosition: position, position }
    }
    if (variant.shader === 'cosmic') {
      const result = cosmic(p, n)
      return { ...result, distortion: result.height }
    }
    const distortion = classicDistortion(p, n)
    // Loading is deliberately absent from defaults waterPlane and both spheres.
    const height = sphere
      ? distortion
      : distortion
          .mul(nodes.uNoiseStrength)
          .mul(
            variant.shader === 'positionMix' || !water
              ? nodes.uLoadingTime
              : float(1)
          )
    const displaced = p.add(n.mul(height))
    const position = sphere
      ? rotateY(displaced, spiral(p, n, coords))
      : displaced
    return { height, distortion, colorPosition: position, position }
  }

  const vertexPosition = Fn(
    ([p, n, coords]: [Vec3Node, Vec3Node, Vec2Node]) =>
      evaluate(p, n, coords).position
  )
  const fragmentPosition = Fn(
    () => evaluate(positionGeometry, normalGeometry, uv()).colorPosition
  )
  const height = Fn(
    () => evaluate(positionGeometry, normalGeometry, uv()).height
  )
  const distortion = Fn(
    () => evaluate(positionGeometry, normalGeometry, uv()).distortion
  )

  const localNormal = Fn(() => {
    const p = positionGeometry
    const n = unit(normalGeometry, vec3(0, 0, 1))
    if (variant.shader === 'glass') {
      const waves = glassWaves(p)
      if (!sphere)
        return unit(vec3(waves.gradient.xy.negate(), 1), vec3(0, 0, 1))
      const radial = unit(p, vec3(0, 1, 0))
      const tangentGradient = waves.gradient.sub(
        radial.mul(waves.gradient.dot(radial))
      )
      return unit(
        radial.sub(
          tangentGradient
            .mul(p.length())
            .div(p.length().add(waves.height).max(0.01))
        ),
        radial
      )
    }
    // Forward surface differentials, not UV tangents: the reference axis switches
    // before the pole, so no zero cross product or UV-seam division is possible.
    // This affects lighting only; the visible vertex formula above is unchanged.
    const axis = n.y.abs().lessThan(0.9).select(vec3(0, 1, 0), vec3(1, 0, 0))
    const tangent = unit(axis.cross(n), vec3(1, 0, 0))
    const bitangent = n.cross(tangent)
    const epsilon = 0.001
    const center = vertexPosition(p, normalGeometry, uv()).toVar()
    const latitudeRadius =
      sphere && variant.shader !== 'cosmic' ? n.xz.length().toVar() : null
    function neighbor(direction: Vec3Node) {
      const shifted = p.add(direction.mul(epsilon))
      if (!sphere) return vertexPosition(shifted, normalGeometry, uv())
      const radial = unit(shifted, n)
      const surface = radial.mul(p.length())
      if (latitudeRadius === null) return vertexPosition(surface, radial, uv())
      // Measure the small signed latitude change from the same center UV.
      // An absolute asin reconstruction introduces an offset before the
      // finite difference; the meridian angle also stays defined at a pole.
      const neighborRadius = radial.xz.length().toVar()
      const latitudeDelta = atan(
        radial.y.mul(latitudeRadius).sub(n.y.mul(neighborRadius)),
        latitudeRadius.mul(neighborRadius).add(n.y.mul(radial.y))
      )
      const coords = vec2(uv().x, uv().y.add(latitudeDelta.mul(1 / Math.PI)))
      return vertexPosition(surface, radial, coords)
    }
    const dx = neighbor(tangent).sub(center)
    const dy = neighbor(bitangent).sub(center)
    return unit(dx.cross(dy), n)
  })
  const normal = localNormal().toVar()
  const localNormalVarying = varying(normal)
  const viewNormalVarying = varying(transformNormalToView(normal))
  const normalNode = Fn(() =>
    // A custom normalNode bypasses Three's default double-sided adjustment.
    unit(viewNormalVarying, vec3(0, 0, 1)).mul(faceDirection)
  )()
  return {
    positionNode: vertexPosition(positionGeometry, normalGeometry, uv()),
    normalNode,
    position: varying(fragmentPosition()),
    normal: unit(localNormalVarying, vec3(0, 0, 1)),
    // Core leaves some scalar varyings unwritten. Give those an explicit finite
    // surface-height meaning, while preserving vDistort where it is defined.
    displacement: varying(height()),
    distortion: varying(distortion()),
  }
}

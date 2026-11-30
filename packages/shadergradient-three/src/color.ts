import {
  Fn,
  abs,
  atan,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  positionGeometry,
  positionViewDirection,
  pow,
  sin,
  smoothstep,
  sqrt,
  varying,
  vec2,
  vec3,
} from 'three/tsl'
import { cnoise } from './noise'
import { canonicalHashSin } from './phase-noise'
import type {
  FloatNode,
  GradientDeformation,
  GradientNodes,
  MatteVariant,
  Vec2Node,
  Vec3Node,
} from './types'

// Canonical cosmic fragment value noise; deliberately not Perlin noise.
function hash(p: Vec2Node): FloatNode {
  return fract(canonicalHashSin(dot(p, vec2(127.1, 311.7))).mul(43758.5453123))
}
function noise2D(p: Vec2Node): FloatNode {
  const i = floor(p)
  const f = fract(p)
  const u = f.mul(f).mul(float(3).sub(f.mul(2)))
  return mix(
    mix(hash(i), hash(i.add(vec2(1, 0))), u.x),
    mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), u.x),
    u.y
  )
}
function fbm(p: Vec2Node, octaves: number): FloatNode {
  let value: FloatNode = float(0)
  let amplitude = 0.5
  let frequency = 1
  for (let i = 0; i < octaves; i++) {
    value = value.add(noise2D(p.mul(frequency)).mul(amplitude))
    amplitude *= 0.5
    frequency *= 2
  }
  return value
}
function stars(p: Vec2Node, density: number): FloatNode {
  const n = floor(p.mul(density))
  const f = fract(p.mul(density))
  let d: FloatNode = float(1)
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const g = vec2(i, j)
      const r = g.add(vec2(hash(n.add(g)))).sub(f)
      d = min(d, dot(r, r))
    }
  }
  return float(1).sub(smoothstep(0, 0.02, sqrt(d)))
}
function aurora(p: Vec2Node, t: FloatNode): FloatNode {
  const q = vec2(
    fbm(p.add(vec2(0, t.mul(0.1))), 4),
    fbm(p.add(vec2(5.2, t.mul(0.15))), 4)
  )
  const r = vec2(
    fbm(p.add(q.mul(4)).add(vec2(1.7, t.mul(0.2))), 4),
    fbm(p.add(q.mul(4)).add(vec2(8.3, t.mul(0.18))), 4)
  )
  return fbm(p.add(r.mul(4)), 4)
}
function caustics(p: Vec2Node, t: FloatNode): FloatNode {
  const uv = p.mul(4)
  const p0 = uv.add(vec2(t.mul(0.3), t.mul(0.2)))
  const p1 = uv.add(vec2(t.mul(-0.4), t.mul(0.3)))
  return sin(length(p0).mul(8).sub(t.mul(2)))
    .mul(0.5)
    .add(0.5)
    .add(
      sin(length(p1).mul(6).sub(t.mul(1.5)))
        .mul(0.5)
        .add(0.5)
    )
    .mul(0.5)
}

function cosmicPlane(
  nodes: GradientNodes,
  deformation: GradientDeformation
): Vec3Node {
  const p = deformation.position
  const v = positionGeometry
  const t = nodes.uTime.mul(nodes.uSpeed)
  // These are vertex-evaluated in Core, not fragment-recomputed noise.
  const wave = varying(
    cnoise(
      v
        .mul(nodes.uNoiseDensity)
        .mul(0.5)
        .add(vec3(t.mul(0.3), t.mul(0.2), t.mul(0.4)))
    )
  )
  const vertexPattern = sin(v.x.mul(15).add(t.mul(2)))
    .mul(sin(v.y.mul(12).add(t.mul(1.5))))
    .mul(0.1)
  const vertexShimmer = sin(v.x.mul(30).add(t.mul(4)))
    .mul(cos(v.y.mul(25).add(t.mul(3))))
    .mul(0.05)
  const intensity = varying(abs(vertexPattern).add(abs(vertexShimmer).mul(2)))
  return Fn(() => {
    const pattern = sin(p.x.mul(20).add(t.mul(3)))
      .mul(cos(p.y.mul(15).add(t.mul(2))))
      .add(
        sin(p.x.mul(35).add(t.mul(4)))
          .mul(sin(p.y.mul(30).add(t.mul(3.5))))
          .mul(0.5)
      )
      .add(
        cos(p.x.mul(50).add(t.mul(5)))
          .mul(cos(p.y.mul(45).add(t.mul(4.5))))
          .mul(0.25)
      )
      .div(1.75)
      .toVar()
    const shimmer = noise2D(p.xy.mul(40).add(t.mul(2)))
      .mul(0.3)
      .toVar()
    const glow = noise2D(p.xy.mul(8).add(t.mul(0.5)))
      .mul(0.5)
      .toVar()
    const phase = p.x.mul(10).add(t.mul(2))
    const shift = sin(vec3(phase, phase.add(2.094), phase.add(4.188))).mul(0.1)
    const base = mix(
      mix(
        nodes.scalarRGB[0],
        nodes.scalarRGB[1],
        smoothstep(-4, 4, p.x.add(pattern.mul(2)))
      ),
      nodes.scalarRGB[2],
      smoothstep(-4, 4, p.y.add(wave.mul(1.5)))
        .mul(0.7)
        .add(smoothstep(-2, 2, p.z.add(shimmer)).mul(0.3))
    )
    const enhancement = vec3(
      glow.mul(0.2),
      shimmer.mul(0.15),
      glow.add(shimmer).mul(0.1)
    )
    const iridescence = sin(p.x.mul(25).add(t.mul(3)))
      .mul(cos(p.y.mul(20).add(t.mul(2.5))))
      .mul(0.1)
    return base
      .add(shift)
      .add(enhancement)
      .mul(float(1).add(intensity.mul(0.5)).add(abs(pattern).mul(0.3)))
      .add(
        vec3(iridescence.mul(0.2), iridescence.mul(0.3), iridescence.mul(0.4))
      )
  })()
}

function cosmicSphere(
  nodes: GradientNodes,
  deformation: GradientDeformation
): Vec3Node {
  const p = deformation.position
  const v = positionGeometry
  const t = nodes.uTime.mul(nodes.uSpeed)
  const radius = length(v)
  const spiral = atan(v.y, v.x).add(radius.mul(2)).add(t.mul(0.5))
  const swirl = varying(
    vec3(
      sin(spiral.add(t.mul(0.3)))
        .mul(radius)
        .mul(0.1),
      cos(spiral.add(t.mul(0.2)))
        .mul(radius)
        .mul(0.1),
      sin(radius.mul(3).add(t.mul(0.4))).mul(0.05)
    )
  )
  const density = varying(
    smoothstep(
      -0.3,
      0.8,
      cnoise(
        v
          .mul(nodes.uNoiseDensity)
          .mul(8)
          .add(vec3(t.mul(2), t.mul(1.5), t.mul(2.5)))
      )
    )
  )
  const nebula = varying(
    abs(
      cnoise(
        v
          .mul(nodes.uNoiseDensity)
          .mul(0.8)
          .add(vec3(t.mul(0.2), t.mul(0.3), t.mul(0.1)))
      )
        .add(
          cnoise(
            v
              .mul(nodes.uNoiseDensity)
              .mul(1.5)
              .add(vec3(t.mul(0.4), t.mul(0.2), t.mul(0.5)))
          ).mul(0.7)
        )
        .add(
          cnoise(
            v
              .mul(nodes.uNoiseDensity)
              .mul(3)
              .add(vec3(t.mul(0.8), t.mul(0.6), t.mul(0.9)))
          ).mul(0.4)
        )
        .add(
          cnoise(
            v
              .mul(nodes.uNoiseDensity)
              .mul(6)
              .add(vec3(t.mul(1.2), t, t.mul(1.4)))
          ).mul(0.2)
        )
    )
  )
  return Fn(() => {
    const distance = length(p).toVar()
    const angle = atan(p.y, p.x).toVar()
    const coords = p.xy.mul(3).add(swirl.xy)
    const combined = fbm(coords.add(t.mul(0.1)), 5)
      .add(fbm(coords.mul(2).add(t.mul(0.15)), 5).mul(0.5))
      .add(fbm(coords.mul(4).add(t.mul(0.2)), 5).mul(0.25))
      .div(1.75)
      .toVar()
    const particles = stars(p.xy.mul(20).add(t.mul(0.5)), 50).toVar()
    const micro = stars(p.xy.mul(80).add(t), 200).mul(0.5).toVar()
    const dust = fbm(p.xy.mul(8).add(t.mul(0.05)), 5)
      .mul(0.3)
      .toVar()
    const stream1 = sin(p.x.mul(15).add(t.mul(3)).add(angle.mul(2))).mul(0.1)
    const stream2 = cos(p.y.mul(20).add(t.mul(2.5)).add(distance.mul(5))).mul(
      0.1
    )
    const base = mix(
      mix(
        nodes.scalarRGB[0],
        nodes.scalarRGB[1],
        smoothstep(-3, 3, p.x.add(combined.mul(2)).add(swirl.x.mul(3)))
      ),
      nodes.scalarRGB[2],
      smoothstep(-3, 3, p.y.add(nebula.mul(1.5)).add(swirl.y.mul(2)))
        .mul(0.6)
        .add(smoothstep(-2, 2, p.z.add(dust.mul(2))).mul(0.4))
    )
    const nebulaColor = base.add(
      vec3(
        combined.mul(0.3).add(stream1),
        nebula.mul(0.2).add(stream2),
        dust.mul(0.4).add(abs(swirl.z).mul(0.5))
      )
    )
    const glow = vec3(
      particles.mul(0.8).add(micro.mul(0.4)),
      particles.mul(0.6).add(micro.mul(0.3)),
      particles.mul(0.9).add(micro.mul(0.5))
    )
    const result = nebulaColor
      .add(glow.mul(2))
      .mul(
        sin(t.mul(1.5).add(distance.mul(3)))
          .mul(0.1)
          .add(1)
      )
      .toVar()
    // Both directions are view-space; the local color varying is not a lighting normal.
    const safeNormal = deformation.normalNode.div(
      sqrt(max(dot(deformation.normalNode, deformation.normalNode), 1e-12))
    )
    const rim = pow(
      float(1).sub(abs(dot(safeNormal, positionViewDirection))),
      2
    )
    result.addAssign(
      nodes.scalarRGB[0]
        .add(nodes.scalarRGB[1])
        .add(nodes.scalarRGB[2])
        .mul(rim)
        .mul(0.3)
        .div(3)
    )
    result.assign(mix(result, result.mul(1.5), density.mul(0.5)))
    const temperature = sin(angle.mul(3).add(t.mul(0.8))).mul(0.1)
    return result.add(vec3(temperature.mul(0.1), 0, temperature.mul(-0.1)))
  })()
}

function cosmicWater(
  nodes: GradientNodes,
  deformation: GradientDeformation
): Vec3Node {
  const p = deformation.position
  const v = positionGeometry
  const t = nodes.uTime.mul(nodes.uSpeed)
  const intensity = varying(
    abs(
      sin(v.x.mul(5).add(t.mul(1.5)))
        .mul(cos(v.y.mul(3).add(t)))
        .add(
          sin(v.x.mul(8).add(t.mul(2)))
            .mul(sin(v.y.mul(6).add(t.mul(1.8))))
            .mul(0.7)
        )
        .add(
          cos(v.x.mul(12).add(t.mul(2.5)))
            .mul(cos(v.y.mul(9).add(t.mul(2.2))))
            .mul(0.4)
        )
        .div(2.1)
    )
  )
  const wave = varying(
    cnoise(vec3(v.xy.mul(nodes.uNoiseDensity).mul(0.5), t.mul(0.3)))
      .add(
        cnoise(vec3(v.xy.mul(nodes.uNoiseDensity).mul(1.2), t.mul(0.5))).mul(
          0.6
        )
      )
      .add(
        cnoise(vec3(v.xy.mul(nodes.uNoiseDensity).mul(2.5), t.mul(0.8))).mul(
          0.3
        )
      )
      .add(
        cnoise(vec3(v.xy.mul(nodes.uNoiseDensity).mul(5), t.mul(1.2))).mul(0.15)
      )
  )
  const flowRaw = vec2(
    sin(v.x.mul(2).add(t.mul(0.8))).add(cos(v.y.mul(1.5).add(t.mul(0.6)))),
    cos(v.x.mul(1.8).add(t.mul(0.7))).add(sin(v.y.mul(2.2).add(t.mul(0.9))))
  )
  const flow = varying(flowRaw.div(sqrt(max(dot(flowRaw, flowRaw), 1e-12))))
  return Fn(() => {
    const coords = p.xy.mul(2).add(flow.mul(t).mul(0.5))
    const combined = aurora(coords, t)
      .add(aurora(coords.mul(1.5).add(vec2(3, 1)), t.mul(1.2)).mul(0.7))
      .add(aurora(coords.mul(0.7).add(vec2(-2, 4)), t.mul(0.8)).mul(0.5))
      .div(2.2)
      .toVar()
    const caustic = caustics(p.xy, t).toVar()
    const stream1 = sin(p.x.mul(8).add(t.mul(2)).add(combined.mul(3)))
      .mul(0.2)
      .toVar()
    const stream2 = cos(p.y.mul(6).add(t.mul(1.5)).add(wave.mul(4))).mul(0.15)
    const stream3 = sin(p.x.add(p.y).mul(10).add(t.mul(2.5))).mul(0.1)
    const distance = length(p.xy)
    const energy = sin(distance.mul(5).sub(t.mul(3)))
      .mul(exp(distance.mul(-0.05)))
      .mul(0.3)
    const phase = combined.mul(6.28).add(t)
    const shift = sin(vec3(phase, phase.add(2.094), phase.add(4.188))).mul(0.2)
    const base = mix(
      mix(
        nodes.scalarRGB[0],
        nodes.scalarRGB[1],
        smoothstep(-4, 4, p.x.add(combined.mul(3)).add(flow.x.mul(2)))
      ),
      nodes.scalarRGB[2],
      smoothstep(-4, 4, p.y.add(wave.mul(2)).add(stream1.mul(3)))
        .mul(0.7)
        .add(smoothstep(-3, 3, p.z.add(caustic.mul(2))).mul(0.3))
    )
    const causticColor = vec3(
      caustic.mul(0.3),
      caustic.mul(0.4),
      caustic.mul(0.5)
    )
    const streams = vec3(
      abs(stream1).mul(0.4),
      abs(stream2).mul(0.3),
      abs(stream3).mul(0.5)
    )
    const result = base
      .add(shift)
      .add(causticColor)
      .add(streams)
      .add(vec3(energy.mul(0.2)))
      .mul(float(1).add(intensity.mul(0.8)).add(abs(combined).mul(0.6)))
      .toVar()
    const shimmer = sin(p.x.mul(20).add(t.mul(4)))
      .mul(cos(p.y.mul(18).add(t.mul(3.5))))
      .mul(wave)
      .mul(0.1)
    result.addAssign(vec3(shimmer.mul(0.3), shimmer.mul(0.4), shimmer.mul(0.6)))
    const movement = sin(p.x.mul(3).add(t.mul(1.2)).add(combined.mul(2)))
      .mul(cos(p.y.mul(2.5).add(t.mul(0.9))))
      .mul(0.15)
    result.addAssign(vec3(0, abs(movement).mul(0.4), abs(movement).mul(0.2)))
    return result.mul(
      noise2D(p.xy.mul(5).add(t.mul(0.3)))
        .mul(0.1)
        .add(1)
    )
  })()
}

/** Core's authored scalar RGB math, without ingestion decoding or output transforms. */
export function createColorNode(
  variant: MatteVariant,
  nodes: GradientNodes,
  deformation: GradientDeformation
): Vec3Node {
  if (variant.shader === 'cosmic') {
    if (variant.type === 'sphere') return cosmicSphere(nodes, deformation)
    if (variant.type === 'waterPlane') return cosmicWater(nodes, deformation)
    return cosmicPlane(nodes, deformation)
  }
  return Fn(() => {
    const p = deformation.position
    const [color1, color2, color3] = nodes.scalarRGB
    if (variant.type === 'sphere') {
      return mix(color3, mix(color2, color1, smoothstep(-1, 1, p.y)), length(p))
    }
    if (variant.shader === 'positionMix') {
      return color1.mul(p.x).add(color2.mul(p.y)).add(color3.mul(p.z))
    }
    return mix(mix(color1, color2, smoothstep(-3, 3, p.x)), color3, p.z)
  })()
}

import { Fn, float, mix, step, vec3, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { FloatNode, Vec3Node } from './types'

// Core's Ashima classic/periodic 3D Perlin, including its gradient ordering
// and Taylor normalization. These are not Three's similarly named noises.
const mod289 = Fn(([x]: [Vec3Node]) =>
  x.sub(
    x
      .mul(1 / 289)
      .floor()
      .mul(289)
  )
)
const permute = Fn(([x]: [Node<'vec4'>]) => {
  const p = x.mul(34).add(1).mul(x)
  return p.sub(
    p
      .mul(1 / 289)
      .floor()
      .mul(289)
  )
})
const inverseSqrt = Fn(([r]: [Node<'vec4'>]) =>
  float(1.79284291400159).sub(r.mul(0.85373472095314))
)
const perlin = Fn(([p, pi0, pi1]: [Vec3Node, Vec3Node, Vec3Node]) => {
  const pf0 = p.fract()
  const pf1 = pf0.sub(1)
  const ix = vec4(pi0.x, pi1.x, pi0.x, pi1.x)
  const iy = vec4(pi0.yy, pi1.yy)
  const ixy = permute(permute(ix).add(iy))
  const ixy0 = permute(ixy.add(pi0.zzzz))
  const ixy1 = permute(ixy.add(pi1.zzzz))

  const gx0 = ixy0.mul(1 / 7).toVar()
  const gy0 = gx0
    .floor()
    .mul(1 / 7)
    .fract()
    .sub(0.5)
    .toVar()
  gx0.assign(gx0.fract())
  const gz0 = vec4(0.5).sub(gx0.abs()).sub(gy0.abs()).toVar()
  const sz0 = step(gz0, vec4(0)).toVar()
  gx0.subAssign(sz0.mul(step(0, gx0).sub(0.5)))
  gy0.subAssign(sz0.mul(step(0, gy0).sub(0.5)))
  const gx1 = ixy1.mul(1 / 7).toVar()
  const gy1 = gx1
    .floor()
    .mul(1 / 7)
    .fract()
    .sub(0.5)
    .toVar()
  gx1.assign(gx1.fract())
  const gz1 = vec4(0.5).sub(gx1.abs()).sub(gy1.abs()).toVar()
  const sz1 = step(gz1, vec4(0)).toVar()
  gx1.subAssign(sz1.mul(step(0, gx1).sub(0.5)))
  gy1.subAssign(sz1.mul(step(0, gy1).sub(0.5)))

  const g000 = vec3(gx0.x, gy0.x, gz0.x).toVar()
  const g100 = vec3(gx0.y, gy0.y, gz0.y).toVar()
  const g010 = vec3(gx0.z, gy0.z, gz0.z).toVar()
  const g110 = vec3(gx0.w, gy0.w, gz0.w).toVar()
  const g001 = vec3(gx1.x, gy1.x, gz1.x).toVar()
  const g101 = vec3(gx1.y, gy1.y, gz1.y).toVar()
  const g011 = vec3(gx1.z, gy1.z, gz1.z).toVar()
  const g111 = vec3(gx1.w, gy1.w, gz1.w).toVar()
  const norm0 = inverseSqrt(
    vec4(g000.dot(g000), g010.dot(g010), g100.dot(g100), g110.dot(g110))
  ).toVar()
  g000.mulAssign(norm0.x)
  g010.mulAssign(norm0.y)
  g100.mulAssign(norm0.z)
  g110.mulAssign(norm0.w)
  const norm1 = inverseSqrt(
    vec4(g001.dot(g001), g011.dot(g011), g101.dot(g101), g111.dot(g111))
  ).toVar()
  g001.mulAssign(norm1.x)
  g011.mulAssign(norm1.y)
  g101.mulAssign(norm1.z)
  g111.mulAssign(norm1.w)

  const n000 = g000.dot(pf0)
  const n100 = g100.dot(vec3(pf1.x, pf0.yz))
  const n010 = g010.dot(vec3(pf0.x, pf1.y, pf0.z))
  const n110 = g110.dot(vec3(pf1.xy, pf0.z))
  const n001 = g001.dot(vec3(pf0.xy, pf1.z))
  const n101 = g101.dot(vec3(pf1.x, pf0.y, pf1.z))
  const n011 = g011.dot(vec3(pf0.x, pf1.yz))
  const n111 = g111.dot(pf1)
  const fade = pf0
    .mul(pf0)
    .mul(pf0)
    .mul(pf0.mul(pf0.mul(6).sub(15)).add(10))
  const nz = mix(
    vec4(n000, n100, n010, n110),
    vec4(n001, n101, n011, n111),
    fade.z
  )
  const nyz = mix(nz.xy, nz.zw, fade.y)
  return mix(nyz.x, nyz.y, fade.x).mul(2.2)
})

const classic = Fn(([p]: [Vec3Node]) => {
  const integer = p.floor()
  return perlin(p, mod289(integer), mod289(integer.add(1)))
})
const periodic = Fn(([p, repeat]: [Vec3Node, Vec3Node]) => {
  // Explicit GLSL floor modulo: negative inputs must not use remainder.
  const integer = p.floor()
  const pi0 = integer.sub(integer.div(repeat).floor().mul(repeat))
  const next = pi0.add(1)
  const pi1 = next.sub(next.div(repeat).floor().mul(repeat))
  return perlin(p, mod289(pi0), mod289(pi1))
})

export function cnoise(position: Vec3Node): FloatNode {
  return classic(position)
}
export function pnoise(position: Vec3Node, repeat: Vec3Node): FloatNode {
  return periodic(position, repeat)
}

const rotationX = Fn(([p, angle]: [Vec3Node, FloatNode]) => {
  const s = angle.sin()
  const c = angle.cos()
  return vec3(p.x, c.mul(p.y).sub(s.mul(p.z)), s.mul(p.y).add(c.mul(p.z)))
})
const rotationY = Fn(([p, angle]: [Vec3Node, FloatNode]) => {
  const s = angle.sin()
  const c = angle.cos()
  return vec3(c.mul(p.x).add(s.mul(p.z)), p.y, c.mul(p.z).sub(s.mul(p.x)))
})
const rotationZ = Fn(([p, angle]: [Vec3Node, FloatNode]) => {
  const s = angle.sin()
  const c = angle.cos()
  return vec3(c.mul(p.x).sub(s.mul(p.y)), s.mul(p.x).add(c.mul(p.y)), p.z)
})
export function rotateX(position: Vec3Node, angle: FloatNode): Vec3Node {
  return rotationX(position, angle)
}
export function rotateY(position: Vec3Node, angle: FloatNode): Vec3Node {
  return rotationY(position, angle)
}
export function rotateZ(position: Vec3Node, angle: FloatNode): Vec3Node {
  return rotationZ(position, angle)
}

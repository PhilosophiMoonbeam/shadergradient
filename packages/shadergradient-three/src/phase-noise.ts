import { Fn, float, min } from 'three/tsl'
import type { Node } from 'three/webgpu'

// The legacy hashes amplify sine differences before fract(). Reduce in
// binary32 turns and evaluate one bounded waveform on both shader backends.
export const canonicalHashSin = Fn(([phase]: [Node<'float'>]) => {
  const turns = phase.mul(float(0.15915493667125702)).toVar()
  const cycle = turns.abs().fract().toVar()
  const half = min(cycle, float(1).sub(cycle)).toVar()
  const u = min(half, float(0.5).sub(half)).mul(float(4)).toVar()
  const z = u.mul(u).toVar()
  // Compensated odd degree-nine quarter-wave approximation. The rounded
  // products of the leading term and residual are not one float product.
  const correction = float(0.00015167170204222202)
    .mul(z)
    .add(float(-0.004674143623560667))
    .mul(z)
    .add(float(0.07968991994857788))
    .mul(z)
    .add(float(-0.6459637880325317))
    .mul(z)
    .add(float(0.0004838267923332751))
  const magnitude = u.mul(float(1.5703125)).add(u.mul(correction)).toVar()
  const negative = turns.lessThan(0).xor(cycle.greaterThan(0.5))
  return negative.select(magnitude.negate(), magnitude)
}).setLayout({
  name: 'sgCanonicalHashSin',
  type: 'float',
  inputs: [{ name: 'phase', type: 'float' }],
})

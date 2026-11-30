import assert from 'node:assert/strict'
import test from 'node:test'
import { originalStarterCells } from '../parity/original-starters.mjs'
import { frameworkConsumerCells } from '../parity/package-consumers.mjs'
import {
  claimStarterControlSlot,
  starterControlSlots,
} from './starter-evidence-policy.mjs'

const originalStarters = originalStarterCells.map((cell) => ({
  ...cell,
  runtimeContract: { options: { backends: ['auto', 'webgl2'] } },
}))
const prepared = {
  consumers: ['plain-current', 'kit-current', 'plain-lower', 'kit-lower'].map(
    (id) => ({ id })
  ),
  frameworkConsumers: frameworkConsumerCells,
  originalStarters,
}
const claim = (slots, cell, preference, target = cell) =>
  claimStarterControlSlot(slots, {
    consumerId: cell,
    targetId: target,
    preference,
  })

test('full framework archive admits the original Vue controls after every earlier starter', () => {
  const slots = starterControlSlots(prepared, true)
  for (const cell of [
    'modern-react',
    'modern-react19',
    'modern-vue',
    'modern-vue-floor',
    'modern-react19-floor',
    'original-react',
    'original-vue',
  ]) {
    claim(slots, cell, 'auto')
    claim(slots, cell, 'webgl2')
  }
  assert.equal(slots.size, 0)
  assert.throws(() => claim(slots, 'original-vue', 'auto'), /duplicate/)
})

test('native and Canvas-only archives reject controls outside their exact owner or phase', () => {
  const native = starterControlSlots(prepared, false)
  assert.throws(() => claim(native, 'original-vue', 'auto'), /Unscheduled/)
  assert.throws(() => claim(native, 'kit-lower', 'auto'), /Unscheduled/)
  claim(native, 'kit-lower', 'auto', 'kit-lower-original-starter')
  claim(native, 'original-kit', 'auto')
  assert.throws(() => claim(native, 'original-kit', 'webgpu'), /Unscheduled/)
  assert.throws(
    () =>
      claim(
        starterControlSlots(prepared, true, 'webgl2'),
        'original-react',
        'auto'
      ),
    /Unscheduled/
  )
})

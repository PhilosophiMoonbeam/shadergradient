import { test, expect } from './svelte-fixtures'
import { attachEvidence } from './evidence'
import { qualifyNativeRetirement } from '../parity/native-retirement-qualify.mjs'

test('native original retirement and committed callbacks survive canceled and overlapping owners', async ({
  page,
  native,
}, info) => {
  test.setTimeout(180000)
  const initial = await native.snapshot()
  const actualBackend = initial.canvas?.backend
  if (actualBackend !== 'webgpu' && actualBackend !== 'webgl2')
    throw new Error(
      'Original retirement requires a genuinely initialized native backend'
    )

  // The shared qualifier owns only its additional pages. Its gates hold BEFORE
  // the real native originals, then require their invocation/settlement and exact
  // original error/receiver/callback identities; DOM absence cannot acknowledge it.
  // The installed plain cells also exercise lazy exit/reentry on the same
  // wrapper, matching both native originals to each distinct physical canvas.
  const report = await qualifyNativeRetirement(page, {
    framework: 'svelte',
    baseURL: new URL('/', page.url()).href,
    actualBackend,
    preference: new URL(page.url()).searchParams.get('backend') ?? 'auto',
    timeoutMs: 30000,
  })
  const body = JSON.stringify(report, null, 2)
  expect(Buffer.byteLength(body)).toBeLessThanOrEqual(8 * 1024 * 1024)
  await attachEvidence(info, 'native-original-retirement.json', {
    body,
    contentType: 'application/json',
  })
  expect(report.failures, body).toEqual([])
  expect(report.status, body).toBe('passed')
})

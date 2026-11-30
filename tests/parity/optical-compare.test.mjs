import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import pngjs from 'pngjs'

const binary = fileURLToPath(new URL('./optical-compare.mjs', import.meta.url))
const cross = 'crossBackendOrExecution'
const same = 'sameBackendSameExecution'

function originals(t) {
  const root = mkdtempSync(join(tmpdir(), 'sg-optical-compare-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  return (name, { width = 10, height = 10, change = () => {} } = {}) => {
    const data = Buffer.alloc(width * height * 4, 255)
    change(data)
    const png = pngjs.PNG.sync.write({ width, height, data })
    const path = join(root, `${name}.png`)
    writeFileSync(path, png)
    return { path, sha256: createHash('sha256').update(png).digest('hex') }
  }
}

function run(mode, reference, candidate, expectedExit) {
  const result = spawnSync(
    process.execPath,
    [binary, mode, reference.path, candidate.path],
    {
      encoding: 'utf8',
      timeout: 5000,
    }
  )
  assert.equal(result.status, expectedExit, result.stderr)
  const reported = JSON.parse(result.stdout)
  assert.equal(reported.reference.sha256, reference.sha256)
  assert.equal(reported.candidate.sha256, candidate.sha256)
  return reported.metrics
}

test('one over-cutoff pixel is exactly the cross cap but not the same-execution cap', (t) => {
  const png = originals(t)
  const reference = png('reference')
  const candidate = png('candidate', {
    change: (data) => {
      data[0] = 238
      data[5] = 239
    },
  })
  const metrics = run(cross, reference, candidate, 0)
  assert.equal(metrics.p99PixelError, 16)
  assert.equal(metrics.differingPixelFraction, 0.01)
  assert.equal(metrics.meanAbsoluteChannelError, 33 / 300)
  assert.equal(run(same, reference, candidate, 1).differingPixelFraction, 0.02)
})

test('two over-cutoff pixels make the nearest-rank p99 fail the cross cap', (t) => {
  const png = originals(t)
  const metrics = run(
    cross,
    png('reference'),
    png('candidate', {
      change: (data) => {
        data[0] = data[5] = 238
      },
    }),
    1
  )
  assert.equal(metrics.p99PixelError, 17)
  assert.equal(metrics.differingPixelFraction, 0.02)
})

test('equal translucent images and different raster shapes are never numeric passes', (t) => {
  const png = originals(t)
  const change = (data) => {
    data[3] = 0
  }
  const result = run(
    cross,
    png('reference', { change }),
    png('candidate', { change }),
    1
  )
  assert.equal(result.meanAbsoluteChannelError, 0)
  assert.equal(result.nonOpaquePixels, 1)
  assert.equal(
    run(cross, png('full'), png('reshaped', { width: 20, height: 5 }), 1)
      .dimensionsEqual,
    false
  )
})

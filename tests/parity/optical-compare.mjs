import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import pngjs from 'pngjs'

const [kind, referencePath, candidatePath] = process.argv.slice(2)
assert.ok(
  process.argv.length === 5 &&
    (kind === 'sameBackendSameExecution' || kind === 'crossBackendOrExecution'),
  'Usage: node tests/parity/optical-compare.mjs <sameBackendSameExecution|crossBackendOrExecution> <reference.png> <candidate.png>'
)

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const policyBytes = await readFile(
  new URL('./visual-policy.json', import.meta.url)
)
const policy = JSON.parse(policyBytes)
const rule = policy.comparisons[kind]

async function load(path) {
  const original = await realpath(path)
  const bytes = await readFile(original)
  const { width, height, data } = pngjs.PNG.sync.read(bytes)
  return {
    data,
    original: { path: original, sha256: hash(bytes), width, height },
  }
}

function measure(a, b) {
  if (
    a.original.width !== b.original.width ||
    a.original.height !== b.original.height
  )
    return { dimensionsEqual: false }

  const pixels = a.original.width * a.original.height
  const histogram = new Uint32Array(256)
  let total = 0
  let different = 0
  let nonOpaquePixels = 0
  for (let i = 0; i < a.data.length; i += 4) {
    const r = Math.abs(a.data[i] - b.data[i])
    const g = Math.abs(a.data[i + 1] - b.data[i + 1])
    const v = Math.abs(a.data[i + 2] - b.data[i + 2])
    const peak = Math.max(r, g, v)
    histogram[peak]++
    total += r + g + v
    if (peak > rule.pixelDifferenceCutoff) different++
    if (a.data[i + 3] !== 255 || b.data[i + 3] !== 255) nonOpaquePixels++
  }
  const rank = Math.ceil(0.99 * pixels)
  let p99 = 0
  let seen = histogram[0]
  while (seen < rank) seen += histogram[++p99]
  return {
    dimensionsEqual: true,
    meanAbsoluteChannelError: total / (3 * pixels),
    p99PixelError: p99,
    differingPixelFraction: different / pixels,
    nonOpaquePixels,
  }
}

const [reference, candidate] = await Promise.all([
  load(referencePath),
  load(candidatePath),
])
assert.notEqual(
  reference.original.path,
  candidate.original.path,
  'Supply two independent originals'
)
const metrics = measure(reference, candidate)
const passed =
  metrics.dimensionsEqual &&
  metrics.nonOpaquePixels === 0 &&
  metrics.meanAbsoluteChannelError <= rule.maxMeanAbsoluteChannelError &&
  metrics.p99PixelError <= rule.maxP99PixelError &&
  metrics.differingPixelFraction <= rule.maxDifferingPixelFraction
console.log(
  JSON.stringify({
    status: passed ? 'numeric-pass' : 'numeric-fail',
    qualification:
      'numeric-only; actual capture provenance and original-image review are separate',
    policyId: policy.policyId,
    policySHA256: hash(policyBytes),
    comparison: kind,
    reasonId: rule.reasonId,
    reference: reference.original,
    candidate: candidate.original,
    metrics,
  })
)
if (!passed) process.exitCode = 1

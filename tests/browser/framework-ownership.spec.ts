import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { test, expect, type Page, type TestInfo } from '@playwright/test'
import { attachEvidence } from './evidence'
import { frameworkOwnershipCells } from '../parity/ownership-cells.mjs'
import { qualifyLab } from '../parity/lab-qualify.mjs'
import { qualifyClassicHostOwnership } from '../parity/classic-host-ownership-qualify.mjs'
import { qualifyClassicTerminalNegative } from '../parity/classic-terminal-negative.mjs'

type Framework = 'react' | 'vue' | 'svelte'
type Backend = 'webgl2' | 'webgpu'
type Fields = Record<string, unknown>
type Entry = {
  id: string
  kind: 'modern' | 'classic'
  framework: Framework
  directory: string
  entryPath: string
  negativeEntryPath?: string
  baseURL: string
  launch: {
    command: string
    args: string[]
    cwd: string
    requiredWritableCacheTargets?: string[]
  }
  metadata: Fields
}
type Manifest = {
  schemaVersion: number
  candidateFingerprint: string
  packages: Record<string, string>
  entries: Entry[]
}

// These boundary parsers reject missing fields rather than turning null into
// zero, an empty collection, or a successful cleanup result.
function fields(value: unknown, label = 'report object'): Fields {
  assert.ok(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    label + ' must be an object'
  )
  return Object.fromEntries(Object.entries(value))
}
function rows(value: unknown, label = 'report rows'): Fields[] {
  assert.ok(Array.isArray(value), label + ' must be an array')
  return value.map((row: unknown) => fields(row, label + ' entry'))
}
function text(value: unknown, label = 'report string'): string {
  assert.ok(
    typeof value === 'string' && value.length > 0,
    label + ' must be a nonempty string'
  )
  return value
}
function strings(value: unknown, label = 'report strings'): string[] {
  assert.ok(Array.isArray(value), label + ' must be an array')
  return value.map((item: unknown) => text(item, label + ' entry'))
}
function json(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'))
}
function inside(parent: string, child: string) {
  const path = relative(parent, child)
  return (
    !path || (!isAbsolute(path) && path !== '..' && !path.startsWith('../'))
  )
}
function sha256(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}

function parseManifest(value: unknown): Manifest {
  const raw = fields(value, 'ownership manifest')
  assert.equal(raw.schemaVersion, 1)
  const packages = Object.fromEntries(
    Object.entries(fields(raw.packages, 'selected packages')).map(
      ([key, hash]) => {
        assert.ok(sha256(hash), 'Missing actual packed SHA: ' + key)
        return [key, hash]
      }
    )
  )
  const entries = rows(raw.entries, 'ownership entries').map((entry): Entry => {
    assert.ok(
      entry.kind === 'modern' || entry.kind === 'classic',
      'Wrong ownership fixture kind'
    )
    assert.ok(
      entry.framework === 'react' ||
        entry.framework === 'vue' ||
        entry.framework === 'svelte',
      'Wrong ownership framework'
    )
    const launch = fields(entry.launch, 'ownership launch')
    let negativeEntryPath: string | undefined
    if (entry.negativeEntryPath !== undefined) {
      assert.equal(entry.kind, 'modern')
      assert.ok(entry.framework === 'react' || entry.framework === 'vue')
      negativeEntryPath = text(entry.negativeEntryPath)
      // One canonical root-relative entry; no URL escaping, aliases or traversal.
      assert.equal(negativeEntryPath, '/host-attribution-negative-entry.html')
      const directory = text(entry.directory)
      const actual = join(directory, negativeEntryPath.slice(1))
      assert.ok(inside(directory, realpathSync(actual)))
      assert.ok(statSync(actual).isFile(), 'Actual negative entry is missing')
    }
    return {
      id: text(entry.id),
      kind: entry.kind,
      framework: entry.framework,
      directory: text(entry.directory),
      entryPath: text(entry.entryPath),
      ...(negativeEntryPath === undefined ? {} : { negativeEntryPath }),
      baseURL: text(entry.baseURL),
      launch: {
        command: text(launch.command),
        args: strings(launch.args),
        cwd: text(launch.cwd),
        ...(launch.requiredWritableCacheTargets === undefined
          ? {}
          : {
              requiredWritableCacheTargets: strings(
                launch.requiredWritableCacheTargets
              ),
            }),
      },
      metadata: fields(entry.metadata, 'factory metadata'),
    }
  })
  return {
    schemaVersion: 1,
    candidateFingerprint: text(raw.candidateFingerprint),
    packages,
    entries,
  }
}

// WebGPU becomes required only when the canonical root explicitly advertises it.
// An unavailable or mismatched actual backend fails, never skips.
const requestedBackends =
  process.env.E2E_FRAMEWORK_OWNERSHIP_BACKENDS ?? 'webgl2'
const backends = requestedBackends.split(',').map((value): Backend => {
  const backend = value.trim()
  assert.ok(
    backend === 'webgl2' || backend === 'webgpu',
    'E2E_FRAMEWORK_OWNERSHIP_BACKENDS must select webgl2 and/or webgpu'
  )
  return backend
})
assert.equal(
  new Set(backends).size,
  backends.length,
  'Ownership backends must be unique'
)
const frameworks: Framework[] = ['react', 'vue', 'svelte']
const cases = [
  'managed',
  'paused',
  'source',
  'external',
  'lifecycle',
  'elapsed',
]
const recipeIds = ['variant:defaults:plane']
// Classic qualification separately renders both raw-color positionMix planar
// assets with the same caller fog object and without fog. It compares actual
// completed framebuffer bytes; it does not invent a fog policy for lit shaders.
const classicFogTypes = ['plane', 'waterPlane']
// Six public categories expand to eleven actual owned-page outcomes.
const expectedCaseIds = [
  'managed:variant:defaults:plane',
  'paused:explicit-edits-resize',
  'source:center-cover-pause-reentry-reset-isolation',
  'source:late-first-producer-cancelled-request',
  'source:portable-glass-at-odd-raster',
  'external:host-preservation-actual-render-survival',
  'lifecycle:owned-current-frame-retirement',
  'lifecycle:source-caller-ownership-retirement',
  'elapsed:managed:public-raw-clock-native-final',
  'elapsed:external:public-raw-clock-native-final',
  'elapsed:source:public-raw-clock-native-final',
]
let manifest: Manifest

// No preparing SDKs or starting servers: the root supplied both identities and
// owns all six registered services, the one worker and actual capability policy.
test.beforeAll(() => {
  const path = process.env.E2E_FRAMEWORK_OWNERSHIP_MANIFEST
  const preparedPath = process.env.E2E_NATIVE_MANIFEST
  assert.ok(
    path && isAbsolute(path),
    'Canonical E2E_FRAMEWORK_OWNERSHIP_MANIFEST is required'
  )
  assert.ok(
    preparedPath && isAbsolute(preparedPath),
    'The same canonical E2E_NATIVE_MANIFEST is required'
  )
  manifest = parseManifest(json(path))
  const prepared = fields(json(preparedPath), 'canonical SDK manifest')
  assert.equal(prepared.schemaVersion, 2)
  assert.equal(prepared.manifestPath, preparedPath)
  assert.ok(
    sha256(manifest.candidateFingerprint),
    'Actual ownership candidate fingerprint required'
  )
  assert.equal(
    manifest.candidateFingerprint,
    fields(prepared.candidate).fingerprint,
    'Ownership and SDK preparation candidates differ'
  )
  assert.deepEqual(Object.keys(manifest.packages).sort(), [
    'core',
    'native',
    'react',
    'three',
    'vue',
  ])
  const preparedPackages = fields(prepared.packages)
  for (const [key, hash] of Object.entries(manifest.packages))
    assert.equal(
      hash,
      fields(preparedPackages[key]).sha256,
      'Wrong selected packed SHA: ' + key
    )
  assert.equal(manifest.entries.length, frameworkOwnershipCells.length)
  assert.deepEqual(
    manifest.entries.map((entry) => entry.id).sort(),
    frameworkOwnershipCells.map((cell) => cell.id).sort()
  )
  const checkout = realpathSync(process.cwd())
  const directories: string[] = []
  for (const cell of frameworkOwnershipCells) {
    const entry = manifest.entries.find((item) => item.id === cell.id)!
    const selected = rows(prepared[cell.consumerCollection]).filter(
      (item) => item.id === cell.consumerId
    )
    assert.equal(
      selected.length,
      1,
      'Missing actual selected consumer: ' + cell.consumerId
    )
    const consumerRoot = realpathSync(text(selected[0].root))
    assert.equal(entry.kind, cell.kind)
    assert.equal(
      entry.framework,
      cell.framework,
      'Selected framework does not match actual fixture'
    )
    assert.equal(
      entry.baseURL,
      `http://127.0.0.1:${cell.port}`,
      'Wrong ownership loopback origin/port'
    )
    assert.ok(isAbsolute(entry.directory))
    assert.equal(realpathSync(entry.directory), entry.directory)
    assert.ok(
      !inside(checkout, entry.directory) && !inside(entry.directory, checkout),
      'Fixture must be outside checkout'
    )
    assert.ok(
      !inside(consumerRoot, entry.directory) &&
        !inside(entry.directory, consumerRoot),
      'Fixture must be disjoint from installed provider'
    )
    assert.ok(
      directories.every(
        (directory) =>
          !inside(directory, entry.directory) &&
          !inside(entry.directory, directory)
      ),
      'Fixture directories overlap'
    )
    directories.push(entry.directory)
    assert.equal(
      realpathSync(join(entry.directory, 'node_modules')),
      realpathSync(join(consumerRoot, 'node_modules')),
      'Borrowed dependency graph differs from selected consumer'
    )
    assert.equal(
      entry.entryPath,
      cell.kind === 'modern' ? '/ownership.html' : '/index.html'
    )
    assert.ok(
      statSync(join(entry.directory, entry.entryPath.slice(1))).isFile(),
      'Actual factory entry is missing'
    )
    assert.deepEqual(
      entry.metadata,
      json(join(entry.directory, 'metadata.json')),
      'Factory metadata differs from persisted manifest'
    )
    assert.equal(entry.metadata.framework, cell.framework)
    assert.equal(entry.metadata.installedConsumerRoot, consumerRoot)
    assert.equal(
      entry.launch.command,
      process.execPath,
      'Use the genuine canonical Node executable'
    )
    assert.equal(entry.launch.cwd, consumerRoot)
    for (const [flag, value] of [
      ['--host', '127.0.0.1'],
      ['--port', String(cell.port)],
      ['--configLoader', 'native'],
    ]) {
      assert.equal(
        entry.launch.args.filter((argument) => argument === flag).length,
        1
      )
      assert.equal(
        entry.launch.args[entry.launch.args.indexOf(flag) + 1],
        value
      )
    }
    assert.ok(entry.launch.args.includes('--strictPort'))
    if (cell.kind === 'modern') {
      assert.deepEqual(entry.launch.requiredWritableCacheTargets, [
        join(consumerRoot, 'node_modules/.vite-temp'),
      ])
      assert.equal(entry.metadata.mode, 'public-installed-consumer')
      const observer = fields(entry.metadata.nativeOwnershipObserver)
      assert.equal(observer.schemaVersion, 1)
      assert.equal(observer.entryPath, entry.entryPath)
    } else {
      assert.equal(entry.launch.requiredWritableCacheTargets, undefined)
    }
    const publicName =
      '@shadergradient/' +
      cell.framework +
      (cell.kind === 'modern' && cell.framework !== 'svelte' ? '/webgpu' : '')
    const required = [
      '@shadergradient/core',
      publicName,
      ...(cell.kind === 'modern'
        ? ['@shadergradient/three', 'three/webgpu']
        : []),
    ]
    const artifacts = fields(entry.metadata.artifacts)
    for (const name of required) {
      const artifact = fields(
        artifacts[name],
        'actual public artifact: ' + name
      )
      const hash =
        cell.kind === 'modern' ? artifact.sha256 : artifact.entrySHA256
      const publicEntry = text(
        cell.kind === 'modern' ? artifact.publicEntry : artifact.entry
      )
      assert.ok(sha256(hash), 'Missing actual public entry SHA: ' + name)
      assert.ok(
        inside(consumerRoot, realpathSync(publicEntry)),
        'Public entry escaped selected installed consumer: ' + name
      )
      assert.equal(
        createHash('sha256').update(readFileSync(publicEntry)).digest('hex'),
        hash,
        'Selected public entry changed: ' + name
      )
    }
  }
})

function entryFor(kind: Entry['kind'], framework: Framework): Entry {
  const entry = manifest.entries.find(
    (item) => item.kind === kind && item.framework === framework
  )
  assert.ok(entry, `Missing actual ${kind}-${framework} ownership fixture`)
  return entry
}

function errorSummary(error: unknown) {
  if (error == null) return null
  const row =
    typeof error === 'object' ? fields(error) : { message: String(error) }
  return {
    name: String(row.name ?? 'Error').slice(0, 200),
    code: row.code == null ? null : String(row.code).slice(0, 200),
    message: String(row.message ?? error).slice(0, 3000),
  }
}
function nativeRows(value: unknown) {
  if (value === undefined) return null
  return rows(value).map((row) => ({
    actualNativeRendererID: row.actualNativeRendererID,
    actualDOMCanvasID: row.actualDOMCanvasID,
    originalDisposeCalls: row.originalDisposeCalls,
    disposeSettlements: row.disposeSettlements,
    reentrantDisposals: row.reentrantDisposals,
    rendersAfterDispose: row.rendersAfterDispose,
  }))
}
async function attachReport(
  info: TestInfo,
  entry: Entry,
  backend: Backend,
  report: Fields | undefined,
  negative?: Fields
) {
  // Project actual facts only: no PNGs, scene snapshots, artifact inventories or
  // source text. Acceptance below consumes the original, untruncated report.
  const terminal =
    report?.terminal == null ? undefined : fields(report.terminal)
  const terminalSnapshot =
    terminal?.snapshot == null ? undefined : fields(terminal.snapshot)
  const summary = report
    ? {
        schemaVersion: report.schemaVersion,
        status: report.status,
        framework: report.framework,
        firstFailure:
          report.firstFailure == null
            ? null
            : {
                stage: fields(report.firstFailure).stage,
                message: fields(report.firstFailure).message,
              },
        checks: rows(report.checks).map((row) => ({
          case: row.case,
          stage: row.stage,
          name: row.name,
          status: row.status,
          passed: row.passed,
        })),
        failures: rows(report.failures).map((row) => ({
          case: row.case,
          stage: row.stage,
          name: row.name,
          message: row.message,
          error: errorSummary(row.error),
        })),
        counts: report.counts,
        consoleErrorCount: report.consoleErrorCount,
        pageErrorCount: report.pageErrorCount,
        scheduledFailure: report.scheduledFailure,
        fogPairs: report.fogPairs,
        caseCoverage: report.caseCoverage,
        managedCoverage: report.managedCoverage,
        ownership: report.ownership,
        terminal: terminal
          ? {
              phase: terminal.phase,
              status: terminal.status,
              snapshot: terminalSnapshot
                ? {
                    retired: terminalSnapshot.retired,
                    retiring: terminalSnapshot.retiring,
                    restored: terminalSnapshot.restored,
                    scheduler: terminalSnapshot.scheduler,
                    disposalOwners: terminalSnapshot.disposalOwners,
                    quiescence: terminalSnapshot.quiescence,
                    scheduledFailures: terminalSnapshot.scheduledFailures,
                    foreign: terminalSnapshot.foreign,
                    native: terminalSnapshot.native,
                    resources: terminalSnapshot.resources,
                    retirementBoundary: terminalSnapshot.retirementBoundary,
                    errors: terminalSnapshot.errors,
                    liveSDKMeshes: terminalSnapshot.liveSDKMeshes,
                    restorations: terminalSnapshot.restorations,
                    facts: terminalSnapshot.facts,
                  }
                : null,
            }
          : null,
        capabilities: rows(report.capabilities).map((row) => ({
          case: row.case,
          label: row.label,
          name: row.name,
          status: row.status,
          actualBackend: row.actualBackend,
          available: row.available,
        })),
        outcomes:
          report.outcomes === undefined
            ? undefined
            : rows(report.outcomes).map((outcome) => {
                const native =
                  outcome.nativeOwnership === undefined
                    ? undefined
                    : fields(outcome.nativeOwnership)
                const restoration =
                  native?.restoration == null
                    ? undefined
                    : fields(native.restoration)
                return {
                  name: outcome.name,
                  status: outcome.status,
                  firstError: errorSummary(outcome.firstError),
                  ownership: outcome.ownership,
                  captureCount: rows(outcome.captures).length,
                  actualBackends: [
                    ...new Set(
                      rows(outcome.captures).map(
                        (capture) => fields(capture.observation).backend
                      )
                    ),
                  ],
                  nativeOwnership: native
                    ? {
                        schemaVersion: native.schemaVersion,
                        authority: native.authority,
                        status: native.status,
                        retirementVerified: native.retirementVerified,
                        samples: rows(native.samples).map((sample) => ({
                          label: sample.label,
                          rows: nativeRows(sample.rows),
                        })),
                        restoration: restoration
                          ? {
                              exactNativeRenderRestored:
                                restoration.exactNativeRenderRestored,
                              exactNativeDisposeRestored:
                                restoration.exactNativeDisposeRestored,
                              remainingStrongRendererReferences:
                                restoration.remainingStrongRendererReferences,
                              rows: nativeRows(
                                fields(restoration.snapshot).rows
                              ),
                            }
                          : null,
                      }
                    : null,
                }
              }),
        cleanup:
          report.cleanup === undefined
            ? undefined
            : rows(report.cleanup).map((row) => ({
                operation: row.operation,
                closed: row.closed,
                native:
                  row.evidence != null && !Array.isArray(row.evidence)
                    ? fields(row.evidence).native
                    : undefined,
                restorations: Array.isArray(row.evidence)
                  ? row.evidence
                  : undefined,
              })),
      }
    : null
  const body = JSON.stringify(
    {
      schemaVersion: 1,
      id: entry.id,
      backend,
      candidateFingerprint: manifest.candidateFingerprint,
      packages: manifest.packages,
      report: summary,
      negative: negative
        ? {
            schemaVersion: negative.schemaVersion,
            qualification: negative.qualification,
            framework: negative.framework,
            status: negative.status,
            qualifierRejected: negative.qualifierRejected,
            checks: negative.checks,
            failures: negative.failures,
            probe: negative.probe,
            cleanup: negative.cleanup,
          }
        : undefined,
    },
    null,
    2
  )
  expect(
    Buffer.byteLength(body),
    'Ownership JSON exceeds bounded metadata budget'
  ).toBeLessThanOrEqual(8 * 1024 * 1024)
  await attachEvidence(
    info,
    `${entry.id}-${backend}${
      negative ? '-terminal-negative' : ''
    }-ownership.json`,
    {
      body,
      contentType: 'application/json',
    }
  )
}

async function qualify(
  page: Page,
  info: TestInfo,
  entry: Entry,
  backend: Backend
): Promise<Fields> {
  const context = page.context(),
    callerURL = page.url(),
    callerPages = context.pages()
  let report: Fields | undefined,
    failed = false,
    failure: unknown
  try {
    const result: unknown =
      entry.kind === 'modern'
        ? await qualifyLab(page, {
            baseURL: new URL(entry.entryPath, entry.baseURL).href,
            framework: entry.framework,
            // Public qualifier maps webgpu to auto, then requires observed native
            // webgpu output. There is deliberately no requested-as-actual option.
            backend,
            recipes: json(join(entry.directory, 'recipes.json')),
            recipeIds,
            cases,
            requireNativeOwnershipObserver: true,
            timeoutMs: 30000,
          })
        : await qualifyClassicHostOwnership(page, {
            // Classic helper accepts a directory URL, not index.html/.
            baseURL: new URL('.', new URL(entry.entryPath, entry.baseURL)).href,
            framework: entry.framework,
            timeoutMs: 30000,
          })
    report = fields(result)
  } catch (error) {
    failed = true
    failure = error
    if (
      error !== null &&
      typeof error === 'object' &&
      'partialEvidence' in error
    )
      report = fields(error.partialEvidence)
  }
  try {
    await attachReport(info, entry, backend, report)
    expect(page.isClosed(), 'Qualifier must preserve caller page').toBe(false)
    expect(page.context()).toBe(context)
    expect(page.url()).toBe(callerURL)
    expect(context.pages(), 'No qualifier-owned pages may survive').toEqual(
      callerPages
    )
    for (const callerPage of callerPages)
      expect(callerPage.isClosed()).toBe(false)
  } catch (error) {
    if (failed)
      throw new AggregateError(
        [failure, error],
        'Qualification failed and report/caller preservation also failed'
      )
    throw error
  }
  if (failed) throw failure
  assert.ok(report, 'Qualifier must return an actual report')
  return report
}

for (const framework of frameworks) {
  for (const backend of backends) {
    test(`modern ${framework} ownership uses actual ${backend}`, async ({
      page,
    }, info) => {
      test.setTimeout(600000)
      const entry = entryFor('modern', framework)
      const report = await qualify(page, info, entry, backend)
      expect(report.framework).toBe(framework)
      expect(report.failures).toEqual([])
      expect(['passed', 'partial']).toContain(report.status)
      expect(report.aborted).not.toBe(true)
      expect(report.interruption).toBeUndefined()
      const coverage = fields(report.caseCoverage)
      expect(coverage.selectedCaseIds).toEqual(expectedCaseIds)
      expect(coverage.passedCaseIds).toEqual(expectedCaseIds)
      expect(coverage.remainingCaseIds).toEqual([])
      expect(coverage.unstartedCaseIds).toEqual([])
      const managed = fields(report.managedCoverage)
      expect(managed.selectedManagedIds).toEqual(recipeIds)
      expect(managed.defaultAll22).toBe(false)
      // Partial means only this declared managed recipe subset, never unavailable
      // capability, an unstarted category or unverified native retirement.
      expect(strings(managed.remainingManagedIds)).toHaveLength(21)
      const counts = fields(report.counts)
      expect(counts['capability-unavailable']).toBe(0)
      expect(counts.passed).toBe(expectedCaseIds.length)
      const ownership = fields(report.ownership)
      expect(ownership.status).toBe('settled')
      expect(ownership.openOwnedPages).toBe(0)
      expect(ownership.pendingAcquisitions).toEqual([])
      expect(rows(ownership.acquisitions)).toHaveLength(expectedCaseIds.length)
      const capabilities = rows(report.capabilities)
      expect(capabilities.length).toBeGreaterThan(0)
      for (const capability of capabilities) {
        expect(capability.available).toBe(true)
        expect(capability.actualBackend).toBe(backend)
      }
      const outcomes = rows(report.outcomes)
      expect(outcomes).toHaveLength(expectedCaseIds.length)
      for (const outcome of outcomes) {
        expect(outcome.status).toBe('passed')
        const owned = fields(outcome.ownership)
        expect(owned.cleanupStatus).toBe('settled')
        expect(owned.pageClosed).toBe(true)
        expect(owned.unresolvedActions).toEqual([])
        const native = fields(outcome.nativeOwnership)
        expect(native.schemaVersion).toBe(1)
        expect(native.status).toBe('settled')
        expect(native.retirementVerified).toBe(true)
        const restoration = fields(native.restoration)
        expect(restoration.exactNativeRenderRestored).toBe(true)
        expect(restoration.exactNativeDisposeRestored).toBe(true)
        expect(restoration.remainingStrongRendererReferences).toBe(0)
        const originals = rows(fields(restoration.snapshot).rows)
        expect(originals.length).toBeGreaterThan(0)
        for (const row of originals) {
          expect(row.originalDisposeCalls).toBe(1)
          expect(row.disposeSettlements).toBe(1)
        }
        const captures = rows(outcome.captures)
        expect(captures.length).toBeGreaterThan(0)
        for (const capture of captures)
          expect(fields(capture.observation).backend).toBe(backend)
        expect(fields(outcome.latestOwnedCapture).publicArtifactHashes).toEqual(
          entry.metadata.artifacts
        )
      }
    })
  }
  test(`classic ${framework} host survives genuine removal and caller render failure`, async ({
    page,
  }, info) => {
    test.setTimeout(180000)
    const entry = entryFor('classic', framework)
    const report = await qualify(page, info, entry, 'webgl2')
    expect(report.schemaVersion).toBe(2)
    expect(report.framework).toBe(framework)
    expect(report.status).toBe('passed')
    expect(report.failures).toEqual([])
    expect(fields(report.provenance).fixture).toEqual(entry.metadata)
    const checks = rows(report.checks)
    expect(checks.length).toBeGreaterThan(0)
    expect(checks.every((row) => row.status === 'passed')).toBe(true)
    expect(
      rows(report.capabilities).some(
        (row) =>
          row.name === 'actual WebGL2 context' && row.status === 'available'
      )
    ).toBe(true)
    const cleanup = rows(report.cleanup)
    const retirement = fields(
      cleanup.find((row) => row.operation === 'await caller retirement')
        ?.evidence
    )
    const terminal = fields(report.terminal)
    expect(terminal.phase).toBe('post-restoration-before-owned-page-close')
    expect(terminal.status).toBe('validated')
    const snapshot = fields(terminal.snapshot)
    expect(snapshot.retired).toBe(true)
    expect(snapshot.retiring).toBe(true)
    expect(snapshot.restored).toBe(true)
    // This post-restoration snapshot is authoritative. Earlier caller-retire
    // evidence cannot certify a native counter that changed during restoration.
    for (const key of [
      'native',
      'resources',
      'retirementBoundary',
      'callbackFailures',
      'liveSDKMeshes',
      'scheduler',
      'quiescence',
      'scheduledFailures',
      'disposalOwners',
    ])
      expect(snapshot[key]).toEqual(retirement[key])
    const boundary = fields(snapshot.retirementBoundary)
    const native = fields(snapshot.native)
    // Zero is scoped to the boundary before caller retirement; exactly one is
    // scoped to the actual native original after caller retirement AND restore.
    expect(boundary.disposeCalls).toBe(0)
    expect(boundary.forceLossCalls).toBe(0)
    expect(native.observerInstalled).toBe(true)
    expect(native.webgl2).toBe(true)
    expect(Number.isInteger(native.renderer)).toBe(true)
    expect(native.disposeCalls).toBe(1)
    expect(native.disposeReturns).toBe(1)
    expect(native.disposeSettled).toBe(1)
    expect(native.disposeThrew).toBe(0)
    expect(native.disposeRejected).toBe(0)
    expect(snapshot.disposalOwners).toEqual({
      'outside-retirement': 0,
      'framework-retirement': framework === 'react' ? 0 : 1,
      'caller-fallback': framework === 'react' ? 1 : 0,
    })
    const scheduler = fields(snapshot.scheduler)
    expect(scheduler.outsideDispatchEntries).toBe(0)
    expect(scheduler.multipleEntryDispatches).toBe(0)
    expect(scheduler.retiredCallbacks).toBe(0)
    expect(scheduler.activeDispatch).toBe(null)
    const quiescence = fields(snapshot.quiescence)
    expect(quiescence.durationMs).toBeGreaterThanOrEqual(250)
    expect(quiescence.after).toEqual(quiescence.before)
    const provenance = fields(report.provenance)
    const expectedCallerForceLossCalls = framework === 'svelte' ? 0 : 1
    expect(provenance.terminalPolicyVersion).toBe(1)
    expect(provenance.callerRetirementForceLossCalls).toBe(
      expectedCallerForceLossCalls
    )
    expect(native.forceLossCalls).toBe(expectedCallerForceLossCalls)
    expect(native.forceLossReturns).toBe(expectedCallerForceLossCalls)
    const resources = rows(snapshot.resources)
    const hostResources = resources.filter((row) =>
      text(row.role).startsWith('host-')
    )
    const sdkResources = resources.filter(
      (row) => row.role === 'sdk-geometry' || row.role === 'sdk-material'
    )
    const boundaryResources = rows(boundary.resources)
    expect(hostResources.length).toBeGreaterThanOrEqual(6)
    expect(sdkResources.length).toBeGreaterThanOrEqual(4)
    expect(boundaryResources.map((row) => row.id)).toEqual(
      hostResources.map((row) => row.id)
    )
    for (const row of boundaryResources) {
      expect(Number.isInteger(row.id)).toBe(true)
      expect(row.calls).toBe(0)
    }
    for (const row of [...hostResources, ...sdkResources]) {
      expect(row.calls).toBe(1)
      expect(row.returns).toBe(1)
      expect(row.threw).toBe(0)
    }
    for (const row of hostResources)
      expect(Number.isInteger(row.method)).toBe(true)
    for (const row of sdkResources) expect(row.events).toBe(1)
    expect(snapshot.liveSDKMeshes).toEqual([])
    expect(snapshot.errors).toEqual([])
    expect(report.pageErrors).toEqual([])
    expect(rows(report.console).some((row) => row.type === 'error')).toBe(false)
    expect(report.consoleErrorCount).toBe(0)
    expect(report.pageErrorCount).toBe(0)
    const scheduledFailure = fields(report.scheduledFailure)
    const scheduledReceipt = fields(scheduledFailure.receipt)
    expect(scheduledReceipt.kind).toBe('SCHEDULED_HOST_CALLBACK_RENDER_FAILURE')
    expect(scheduledReceipt.code).toBe('renderer')
    expect(scheduledReceipt.ready).toBe(false)
    expect(scheduledReceipt.originalError).toBe(scheduledReceipt.caughtError)
    expect(scheduledReceipt.originalError).toBe(
      scheduledReceipt.nativeThrowError
    )
    expect(fields(fields(scheduledFailure.failed).scheduler).status).toBe(
      'failed'
    )
    expect(
      fields(fields(scheduledFailure.failed).scheduler).activeDispatch
    ).toBe(null)
    const recovery = fields(scheduledFailure.recovered)
    expect(fields(recovery.scheduler).status).toBe('ready')
    const recoveryDispatch = fields(fields(recovery.scheduler).latest)
    const recoveryFrame = fields(fields(recovery.native).latest)
    expect(recoveryDispatch.ready).toBe(true)
    expect(recoveryDispatch.screenSequence).toBe(recoveryFrame.sequence)
    expect(recoveryDispatch.id).toBe(recoveryFrame.dispatch)
    expect(Number(recoveryFrame.sequence)).toBeGreaterThan(
      Number(recoveryDispatch.sequenceBefore)
    )
    expect(fields(recovery.native).screenReturns).toBeGreaterThan(
      Number(scheduledReceipt.screenSequenceAfter)
    )
    const fogPairs = rows(report.fogPairs)
    expect(fogPairs.map((pair) => pair.type)).toEqual(classicFogTypes)
    const callerFog = fields(fogPairs[0].callerFog)
    expect(callerFog.type).toBe('FogExp2')
    expect(callerFog.density).toBe(2)
    for (const pair of fogPairs) {
      expect(pair.shader).toBe('positionMix')
      expect(pair.callerFog).toEqual(callerFog)
      const reference = fields(pair.reference)
      const fogged = fields(pair.fogged)
      const removed = fields(pair.removed)
      const referenceFrame = fields(reference.frame)
      const foggedFrame = fields(fogged.frame)
      expect(fields(reference.facts).fog).toBe(null)
      expect(fields(fogged.facts).fog).toEqual(callerFog)
      expect(fields(removed.facts).fog).toEqual(callerFog)
      expect(foggedFrame.fog).toEqual(callerFog)
      expect(Number(foggedFrame.sequence)).toBeGreaterThan(
        Number(referenceFrame.sequence)
      )
      const referenceCrop = fields(referenceFrame.gradientCrop)
      const foggedCrop = fields(foggedFrame.gradientCrop)
      expect(referenceCrop.nonzeroRGB).toBeGreaterThan(0)
      expect(referenceFrame.nativeGradientDraws).toBeGreaterThan(0)
      expect(foggedFrame.nativeGradientDraws).toBeGreaterThan(0)
      expect(referenceCrop.opaque).toBe(256)
      expect(foggedCrop.bytes).toEqual(referenceCrop.bytes)
      expect(rows(foggedFrame.crops).map((crop) => crop.bytes)).not.toEqual(
        rows(referenceFrame.crops).map((crop) => crop.bytes)
      )
      expect(fields(fields(removed.frame).gradientCrop).bytes).not.toEqual(
        referenceCrop.bytes
      )
    }
    const facts = fields(snapshot.facts)
    expect(facts.renderer).toBe(native.renderer)
    expect(facts.render).toBe(fields(fields(native.originalMethods).render).id)
    const restorations = rows(snapshot.restorations)
    expect(restorations.length).toBeGreaterThan(0)
    expect(restorations.every((row) => row.restored === true)).toBe(true)
    for (const label of [
      'host-renderer.dispose',
      'host-renderer.forceContextLoss',
      'host-renderer.render',
    ])
      expect(restorations.some((row) => row.label === label)).toBe(true)
    expect(
      cleanup.find((row) => row.operation === 'restore exact owned descriptors')
        ?.evidence
    ).toEqual(snapshot.restorations)
    const pages = cleanup.filter((row) => row.operation === 'close owned page')
    expect(pages).toHaveLength(1)
    expect(pages[0].closed).toBe(true)
  })
  test(`classic ${framework} rejects a genuine late native duplicate at final restore`, async ({
    page,
  }, info) => {
    test.setTimeout(600000)
    const entry = entryFor('classic', framework)
    const callerContext = page.context(),
      callerURL = page.url(),
      callerPages = callerContext.pages()
    const negative = fields(
      await qualifyClassicTerminalNegative(page, {
        framework,
        baseURL: new URL('.', new URL(entry.entryPath, entry.baseURL)).href,
        timeoutMs: 30000,
      })
    )
    const report =
      negative.qualifier == null ? undefined : fields(negative.qualifier)
    await attachReport(info, entry, 'webgl2', report, negative)
    expect(negative.status).toBe('passed')
    expect(negative.failures).toEqual([])
    expect(negative.qualifierRejected).toBe(true)
    expect(rows(negative.checks).every((row) => row.status === 'passed')).toBe(
      true
    )
    assert.ok(report, 'A real classic qualifier report is required')
    expect(report.schemaVersion).toBe(2)
    expect(report.framework).toBe(framework)
    expect(report.status).toBe('failed')
    expect(fields(report.firstFailure).stage).toBe('terminal-ownership')
    expect(
      rows(report.failures).every(
        (row) =>
          ['terminal-ownership', 'descriptor-restoration'].includes(
            text(row.stage)
          ) && row.message === fields(report.firstFailure).message
      )
    ).toBe(true)
    expect(fields(report.provenance).fixture).toEqual(entry.metadata)
    const checks = rows(report.checks)
    expect(
      checks.some(
        (row) => row.stage === 'caller-retirement' && row.status === 'passed'
      )
    ).toBe(true)
    expect(
      checks
        .filter((row) => row.stage !== 'terminal-ownership')
        .every((row) => row.status === 'passed')
    ).toBe(true)
    const retirement = fields(
      rows(report.cleanup).find(
        (row) => row.operation === 'await caller retirement'
      )?.evidence
    )
    const terminal = fields(report.terminal)
    expect(terminal.phase).toBe('post-restoration-before-owned-page-close')
    expect(terminal.status).toBe('captured')
    const snapshot = fields(terminal.snapshot)
    const native = fields(snapshot.native)
    expect(fields(retirement.native).disposeCalls).toBe(1)
    expect(fields(retirement.native).disposeReturns).toBe(1)
    expect(fields(retirement.native).disposeSettled).toBe(1)
    expect(native.disposeCalls).toBe(2)
    expect(native.disposeReturns).toBe(2)
    expect(native.disposeSettled).toBe(2)
    expect(native.disposeThrew).toBe(0)
    expect(native.disposeRejected).toBe(0)
    expect(snapshot.restored).toBe(true)
    expect(
      rows(snapshot.restorations).every((row) => row.restored === true)
    ).toBe(true)
    expect(snapshot.errors).toEqual([])
    expect(report.pageErrors).toEqual([])
    expect(rows(report.console).some((row) => row.type === 'error')).toBe(false)
    expect(report.consoleErrorCount).toBe(0)
    expect(report.pageErrorCount).toBe(0)
    const probe = fields(negative.probe)
    expect(probe.renderer).toBe(native.renderer)
    expect(probe.apiDescriptorsRestored).toBe(true)
    expect(probe.globalHostDescriptorRestored).toBe(true)
    expect(probe.probeDescriptorRestored).toBe(true)
    expect(probe.remainingStrongRendererReferences).toBe(0)
    expect(
      rows(negative.cleanup).find(
        (row) => row.operation === 'close owned context'
      )?.closed
    ).toBe(true)
    expect(page.isClosed()).toBe(false)
    expect(page.context()).toBe(callerContext)
    expect(page.url()).toBe(callerURL)
    expect(callerContext.pages()).toEqual(callerPages)
    for (const callerPage of callerPages)
      expect(callerPage.isClosed()).toBe(false)
  })
}

for (const framework of ['react', 'vue'] as const) {
  test(`modern ${framework} independently rejects genuine native host attribution negatives`, async ({
    page,
  }, info) => {
    test.setTimeout(180000)
    const entry = entryFor('modern', framework)
    assert.ok(
      entry.negativeEntryPath,
      'Canonical modern negative entry required'
    )
    const browser = page.context().browser()
    assert.ok(browser, 'Canonical real browser required')
    const context = await browser.newContext()
    let report: Fields | undefined
    let remainingCanvases: number | undefined
    let capability:
      | { available: boolean; actualBackend: string | null }
      | undefined
    const pageErrors: string[] = []
    try {
      const owned = await context.newPage()
      owned.on('pageerror', (error) => pageErrors.push(error.message))
      await owned.goto(new URL(entry.negativeEntryPath, entry.baseURL).href)
      await owned.waitForFunction(() => '__hostAttributionNegative' in window)
      capability = await owned.evaluate(() => {
        const canvas = document.createElement('canvas')
        const gl = canvas.getContext('webgl2')
        const evidence = {
          available: gl !== null,
          actualBackend: gl ? 'webgl2' : null,
        }
        gl?.getExtension('WEBGL_lose_context')?.loseContext()
        return evidence
      })
      // Canonical ownership policy requires actual WebGL2, never blanket skips.
      expect(capability.available, 'Actual WebGL2 capability required').toBe(
        true
      )
      expect(capability.actualBackend).toBe('webgl2')
      // No observer injection: the direct entry executes the public independent
      // consumer invariant, not private hostDispatchChecks or a mocked receipt.
      report = fields(
        await owned.evaluate(async () => {
          if (!('__hostAttributionNegative' in window))
            throw new Error('Negative entry API is missing')
          const api = window.__hostAttributionNegative
          if (
            !api ||
            typeof api !== 'object' ||
            !('run' in api) ||
            typeof api.run !== 'function'
          )
            throw new Error('Negative entry run API is invalid')
          return await api.run()
        })
      )
      expect(report.schemaVersion).toBe(1)
      expect(report.framework).toBe(framework)
      expect(report.cell).toBe('modern-common-webgl2-external')
      expect(report.executed).toBe(true)
      expect(report.errors).toEqual([])
      const checks = rows(report.checks)
      expect(checks).toHaveLength(framework === 'react' ? 6 : 10)
      expect(checks.every((check) => check.passed === true)).toBe(true)
      const negative = fields(report.expectedNegative)
      const observations = fields(report.observations)
      const warm = fields(observations.warm)
      const recovered = fields(observations.recovered)
      const before = fields(warm.observation)
      const after = fields(recovered.observation)
      expect(fields(before.rendererState).status).toBe('ready')
      expect(fields(after.rendererState).generation).toBe(
        fields(before.rendererState).generation
      )
      expect(recovered.publications).toBeGreaterThan(Number(warm.publications))
      expect(
        fields(fields(after.host).dispatch).completedFrames
      ).toBeGreaterThan(
        Number(fields(fields(before.host).dispatch).completedFrames)
      )
      if (framework === 'react') {
        expect(negative.classification).toBe(
          'zero-instance-native-attempt-is-not-completion'
        )
        expect(negative.backendAttemptDelta).toBe(1)
        expect(negative.physicalDrawDelta).toBe(0)
        expect(negative.completedFrameDelta).toBe(0)
        expect(negative.publicationDelta).toBe(0)
      } else {
        expect(negative.classification).toBe(
          'outside-native-host-dispatch-backend-draw'
        )
        expect(negative.ownershipGateAccepted).toBe(false)
        expect(negative.outsideBackendDelta).toBe(1)
        expect(negative.physicalDrawDelta).toBe(1)
        expect(negative.mainSceneHookEntryDelta).toBe(0)
        expect(fields(observations.temporalException).originalErrorCaught).toBe(
          true
        )
        expect(fields(observations.temporalException).thrown).toBe(1)
        expect(fields(observations.temporalException).caught).toBe(1)
        const pixel = observations.offscreenPixel
        assert.ok(Array.isArray(pixel))
        expect(pixel[0]).toBeGreaterThan(200)
        expect(pixel[1]).toBeLessThan(20)
        expect(pixel[2]).toBeGreaterThan(200)
        expect(pixel[3]).toBeGreaterThan(200)
      }
      expect(pageErrors).toEqual([])
    } finally {
      try {
        const owned = context.pages()[0]
        if (owned && !owned.isClosed()) {
          const terminal = await owned.evaluate(async () => {
            const api =
              '__hostAttributionNegative' in window
                ? window.__hostAttributionNegative
                : undefined
            if (
              !api ||
              typeof api !== 'object' ||
              !('dispose' in api) ||
              typeof api.dispose !== 'function' ||
              !('snapshot' in api) ||
              typeof api.snapshot !== 'function'
            )
              throw new Error('Negative entry cleanup API is missing')
            await api.dispose()
            return {
              report: api.snapshot(),
              canvases: document.querySelectorAll('canvas').length,
            }
          })
          if (terminal.report) report = fields(terminal.report)
          remainingCanvases = terminal.canvases
        }
      } finally {
        await context.close()
        await attachEvidence(info, `host-attribution-negative-${framework}`, {
          body: JSON.stringify(
            {
              candidateFingerprint: manifest.candidateFingerprint,
              packages: manifest.packages,
              fixture: entry.metadata,
              report,
              capability,
              pageErrors,
              remainingCanvases,
              contextClosed: context.pages().length === 0,
            },
            null,
            2
          ),
          contentType: 'application/json',
        })
      }
      expect(remainingCanvases).toBe(0)
      expect(context.pages()).toHaveLength(0)
    }
  })
}

import { installPerformanceProbe } from './performance-probe.mjs'

const activeMs = 100
const settleMs = 50
const idleMs = 500
const heldTime = 2.5
const warmupLabel = 'warmup:managed'
const cleanupMs = 5000
const workKeys = [
  'glDraws',
  'glDefaultDraws',
  'gpuEncodedDraws',
  'gpuSubmittedDraws',
  'gpuDefaultSubmittedDraws',
  'submissions',
  'copies',
  'gpuDestroyCalls',
]
const lateKeys = ['draws', 'submissions', 'copies']
const views = ['capped', 'square', 'tall', 'wide']

// Runs in the owned browser realm. Never read back pixels, acquire a context,
// retain a completed-frame loan, or render a second time to obtain evidence.
async function browserStep({ step, label, mode, patch, labels, timeoutMs }) {
  const native = window.__shaderGradientPerformanceProbe
  const lab = window.__lab
  const element = document.getElementById('lab')
  const pick = (object, keys) =>
    object
      ? Object.fromEntries(keys.map((key) => [key, object[key] ?? null]))
      : null
  const errorFact = (error, depth = 0) =>
    error == null
      ? null
      : {
          name:
            typeof error.name === 'string' ? error.name.slice(0, 120) : null,
          code:
            typeof error.code === 'string' || typeof error.code === 'number'
              ? error.code
              : null,
          message: String(error.message ?? error).slice(0, 1000),
          stack:
            typeof error.stack === 'string' ? error.stack.slice(0, 2000) : null,
          cause: depth < 2 ? errorFact(error.cause, depth + 1) : null,
        }
  const nativeSample = (ownerLabel) => {
    const value = native.snapshot(ownerLabel)
    return (
      value && {
        ...pick(value, ['label', 'backend', 'at', 'retired', 'counts', 'late']),
        pendingSubmissions: value.pendingSubmissions,
        retiredFault: value.retiredFault,
        admissionCount: value.admissions?.length ?? null,
        admissions: value.admissions?.slice(0, 4) ?? null,
        errorCount: value.errors?.length ?? null,
        errors:
          value.errors
            ?.slice(0, 4)
            .map((error) => String(error).slice(0, 1000)) ?? null,
        copyPaths: value.copyPaths?.slice(0, 8) ?? null,
      }
    )
  }
  const shown = (canvas) => {
    if (!canvas?.isConnected || !canvas.width || !canvas.height) return false
    const box = canvas.getBoundingClientRect()
    return (
      box.width > 0 &&
      box.height > 0 &&
      box.right > 0 &&
      box.bottom > 0 &&
      box.x < innerWidth &&
      box.y < innerHeight &&
      canvas.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    )
  }
  const canvases = () => [...(element?.querySelectorAll('canvas') ?? [])]
  const sample = () => {
    const s = lab?.snapshot()
    const p = nativeSample(label)
    const actualMode = s?.requested?.mode
    const facts = s?.readiness?.status === 'final-ready' ? lab.facts() : null
    const roots = facts?.roots.filter((root) => root.role === actualMode)
    const root = roots?.length === 1 ? roots[0] : null
    const bindings = facts?.bindingHistory.filter(
      (row) => row.role === actualMode
    )
    const binding =
      root &&
      bindings.find(
        (row) =>
          !row.unbound &&
          row.renderer === root.renderer.identity &&
          row.canvas === root.renderer.canvas
      )
    const meshes = root?.meshes.filter((mesh) => mesh.visible)
    const mesh = meshes?.length === 1 ? meshes[0] : null
    const outputs = actualMode
      ? element?.querySelectorAll(
          '[data-lab-surface="' + actualMode + '"] canvas'
        )
      : null
    const canvas = outputs?.length === 1 ? outputs[0] : null
    const viewRows = s?.source?.views.slice(0, 8).map((view) => {
      const output = element.querySelector(
        '[data-lab-view="' + view.id + '"] canvas'
      )
      return {
        ...pick(view, [
          'id',
          'visible',
          'copiedReady',
          'sourceGeneration',
          'frameSequence',
          'copies',
        ]),
        canvasId: output ? native.canvasId(output) : null,
        shown: shown(output),
        width: output?.width ?? null,
        height: output?.height ?? null,
        bufferWidth: view.size?.bufferWidth ?? null,
        bufferHeight: view.size?.bufferHeight ?? null,
        error: errorFact(view.error),
      }
    })
    return {
      native: p,
      framework: s?.framework ?? null,
      mode: actualMode ?? null,
      revision: s?.revision ?? null,
      backend: s?.backend ?? null,
      rendererState: pick(s?.rendererState, [
        'status',
        'backend',
        'generation',
      ]),
      readiness: pick(s?.readiness, [
        'status',
        'generation',
        'sequence',
        'reason',
      ]),
      environment: s?.environment?.status ?? null,
      frame: pick(s?.finalFrame, [
        'completed',
        'generation',
        'sequence',
        'selectedPath',
        'width',
        'height',
        'resolvedTime',
      ]),
      time: s?.resolvedTime ?? null,
      counts: pick(s?.counters, [
        'actualRendererCalls',
        'actualBackendDrawCalls',
        'completedFinalFrames',
        'selectedDirect',
        'selectedGrain',
        'sourcePublications',
        'viewCopies',
        'geometryDisposeCalls',
        'materialDisposeCalls',
        'rendererDisposeCalls',
        'dependencyHousekeepingRafs',
      ]),
      disposal: pick(s?.disposal, [
        'authority',
        'requested',
        'settled',
        'ownedRendererDisposed',
        'lateFrames',
        'lateReadyTransitions',
      ]),
      bindingCount: bindings?.length ?? null,
      rootCount: facts?.roots.length ?? null,
      owner:
        root && binding && mesh
          ? {
              binding: binding.id,
              renderer: root.renderer.identity,
              rendererCanvas: root.renderer.canvas,
              backend: root.renderer.backend,
              initialized: root.renderer.initialized,
              mesh: mesh.identity,
              geometry: mesh.geometry.identity,
              material: mesh.material.identity,
              time: mesh.material.uniforms.uTime ?? null,
            }
          : null,
      canvas: canvas
        ? {
            id: native.canvasId(canvas),
            connected: canvas.isConnected,
            shown: shown(canvas),
            width: canvas.width,
            height: canvas.height,
          }
        : null,
      source: s?.source
        ? {
            status: s.source.state.status,
            generation: s.source.state.generation,
            producerMounted: s.source.producerMounted,
            hiddenCanvasMounted: s.source.hiddenCanvasMounted,
            demand: pick(s.source.demand, ['visibleViews', 'pendingFrames']),
            frame: pick(s.source.completedFrame, [
              'sourceGeneration',
              'sourceSequence',
              'rendererGeneration',
              'rendererSequence',
            ]),
            views: viewRows,
          }
        : null,
      error: errorFact(
        lab?.bootError ??
          s?.readiness?.error ??
          s?.rendererState?.error ??
          s?.environment?.error ??
          s?.source?.state?.error ??
          s?.errors?.[0]
      ),
    }
  }
  try {
    if (!native) throw new Error('Early native performance observer is absent')
    switch (step) {
      case 'boot':
      case 'mount': {
        if (step === 'mount') native.begin(label)
        const entry = await import('/main.js')
        if (typeof entry.mountNextLabCycle !== 'function')
          throw new Error('Lab was not prepared with its explicit cycle driver')
        if (step === 'mount') await entry.mountNextLabCycle(mode)
        if (!window.__lab || !element?.isConnected || window.__lab.bootError)
          throw (
            window.__lab?.bootError ?? new Error('Lab did not finish booting')
          )
        return { value: true }
      }
      case 'sample':
        return { value: sample() }
      case 'update':
        return { value: lab.update(patch).revision }
      case 'invalidate': {
        const before = sample()
        lab.invalidate()
        return { value: before }
      }
      case 'lease': {
        const before = sample()
        const handle = lab.source()
        const lease = lab.requestFrame()
        let pendingDuring, after
        try {
          pendingDuring = handle.demand.pendingFrames
          const deadline = performance.now() + timeoutMs
          do {
            after = sample()
            if (
              after.error ||
              (handle.demand.pendingFrames === 0 &&
                after.source?.frame?.sourceSequence >
                  before.source?.frame?.sourceSequence &&
                after.native?.counts?.copies > before.native?.counts?.copies)
            )
              break
            if (performance.now() >= deadline) break
            await new Promise((resolve) => setTimeout(resolve, 25))
          } while (performance.now() < deadline)
        } finally {
          lease.release()
        }
        return {
          value: {
            before,
            pendingDuring,
            after,
            pendingAfterRelease: handle.demand.pendingFrames,
          },
        }
      }
      case 'retire': {
        const attached = canvases()
        if (!lab) throw new Error('No native Lab owner to unmount')
        await lab.unmount()
        native.retire(label)
        const fixture = lab.fixture()
        const facts = lab.facts()
        const errors = fixture.errors.slice(0, 4).map(({ phase, error }) => ({
          phase,
          error: errorFact(error),
        }))
        return {
          value: {
            after: sample(),
            detached:
              attached.length > 0 &&
              attached.every((canvas) => !canvas.isConnected),
            attachedCanvasCount: attached.length,
            remainingCanvasCount: canvases().length,
            liveRoots: facts.roots.length,
            bindingCount: facts.bindingHistory.length,
            bound: facts.bindingHistory.filter((row) => !row.unbound).length,
            sources: Object.values(fixture.sources).map((source) => ({
              status: source.state.status,
              visibleViews: source.demand.visibleViews,
              pendingFrames: source.demand.pendingFrames,
            })),
            errorCount: fixture.errors.length,
            errors,
          },
        }
      }
      case 'audit':
        return { value: labels.map(nativeSample) }
      case 'restore':
        return { value: native.restore() }
      default:
        throw new Error('Unknown native performance workload step: ' + step)
    }
  } catch (error) {
    const bootError =
      step === 'boot' || step === 'mount' ? window.__lab?.bootError : null
    return { error: errorFact(bootError ?? error) }
  }
}

const counter = (value) => Number.isSafeInteger(value) && value >= 0
const nonzero = (value) => counter(value) && value > 0
const near = (a, b) =>
  Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-6
const delta = (a, b, keys) =>
  Object.fromEntries(
    keys.map((key) => [
      key,
      counter(a?.[key]) && counter(b?.[key]) ? b[key] - a[key] : null,
    ])
  )
const unchanged = (deltas) =>
  Object.values(deltas).every((value) => value === 0)
const failure = (code, message, original = null) =>
  Object.assign(new Error(message), { code, original })
function assert(condition, code, message, original) {
  if (!condition) throw failure(code, message, original)
}

function summarize(s) {
  if (!s) return null
  return {
    at: s.native?.at ?? null,
    backend: s.backend,
    nativeBackend: s.native?.backend ?? null,
    revision: s.revision,
    readiness: s.readiness?.status ?? null,
    readinessReason: s.readiness?.reason ?? null,
    rendererState: s.rendererState?.status ?? null,
    frame: s.frame,
    time: s.time,
    materialTime: s.owner?.time ?? null,
    owner: s.owner?.binding ?? null,
    canvas: s.canvas,
    admissions: s.native?.admissions ?? null,
    nativeCounts: s.native?.counts ?? null,
    late: s.native?.late ?? null,
    pendingSubmissions: s.native?.pendingSubmissions ?? null,
    retiredFault: s.native?.retiredFault ?? null,
    nativeErrors: s.native?.errors ?? null,
    labCounts: s.counts,
    source: s.source,
    error: s.error,
  }
}

const labWork = (mode) => [
  'actualRendererCalls',
  'completedFinalFrames',
  'selectedDirect',
  'selectedGrain',
  ...(mode === 'source' ? ['sourcePublications', 'viewCopies'] : []),
]
const nativeDefault = (backend) =>
  backend === 'webgl2' ? 'glDefaultDraws' : 'gpuDefaultSubmittedDraws'
const byView = (s, id) => s.source?.views.find((view) => view.id === id)
const copyPath = (s, view) =>
  s.native?.copyPaths?.find(
    (path) =>
      path.sourceCanvasId === s.canvas?.id &&
      path.destinationCanvasId === view?.canvasId
  )

function sourceReady(s) {
  const source = s.source
  const receipt = source?.frame
  if (
    source?.status !== 'ready' ||
    source.producerMounted !== true ||
    source.hiddenCanvasMounted !== true ||
    source.demand?.visibleViews !== views.length ||
    source.demand.pendingFrames !== 0 ||
    !receipt ||
    receipt.sourceGeneration !== source.generation ||
    !counter(source.generation) ||
    receipt.rendererGeneration !== s.frame.generation ||
    receipt.rendererSequence !== s.frame.sequence ||
    !nonzero(receipt.sourceSequence) ||
    source.views.length !== views.length
  )
    return false
  const ids = new Set()
  for (const id of views) {
    const view = byView(s, id)
    if (
      view?.visible !== true ||
      view.copiedReady !== true ||
      !view.shown ||
      view.error ||
      view.sourceGeneration !== receipt.sourceGeneration ||
      view.frameSequence !== receipt.sourceSequence ||
      !nonzero(view.copies) ||
      !nonzero(view.width) ||
      !nonzero(view.height) ||
      view.width !== view.bufferWidth ||
      view.height !== view.bufferHeight ||
      view.canvasId == null ||
      !nonzero(copyPath(s, view)?.copies)
    )
      return false
    ids.add(view.canvasId)
  }
  return ids.size === views.length
}

function ready(
  s,
  { framework, mode, backend },
  revision,
  path,
  paused = false
) {
  const { frame, rendererState, canvas, owner, native } = s
  return (
    s.framework === framework &&
    s.mode === mode &&
    s.revision === revision &&
    s.backend === backend &&
    rendererState?.status === 'ready' &&
    rendererState.backend === backend &&
    s.readiness?.status === 'final-ready' &&
    frame?.completed === true &&
    frame.selectedPath === path &&
    frame.generation === s.readiness.generation &&
    frame.sequence === s.readiness.sequence &&
    frame.generation === rendererState.generation &&
    counter(frame.generation) &&
    nonzero(frame.sequence) &&
    ['ready', 'disabled'].includes(s.environment) &&
    canvas?.connected === true &&
    canvas.id != null &&
    (mode === 'source' || canvas.shown === true) &&
    frame.width === canvas.width &&
    frame.height === canvas.height &&
    nonzero(canvas.width) &&
    nonzero(canvas.height) &&
    s.rootCount === 1 &&
    s.bindingCount === 1 &&
    owner?.initialized === true &&
    owner.backend === backend &&
    Number.isFinite(owner.time) &&
    Number.isFinite(s.time) &&
    Number.isFinite(frame.resolvedTime) &&
    (!paused ||
      (near(owner.time, s.time) && near(frame.resolvedTime, s.time))) &&
    native?.label != null &&
    native.retired === false &&
    native.backend === backend &&
    native.admissionCount === 1 &&
    native.admissions[0]?.backend === backend &&
    native.admissions[0].canvasId === canvas.id &&
    native.admissions[0].contextId != null &&
    (backend === 'webgl2' || native.admissions[0].deviceId != null) &&
    workKeys.every((key) => counter(native.counts?.[key])) &&
    native.counts.gpuDestroyCalls === 0 &&
    native.pendingSubmissions === 0 &&
    nonzero(native.counts[nativeDefault(backend)]) &&
    native.errorCount === 0 &&
    lateKeys.every((key) => native.late?.[key] === 0) &&
    labWork(mode).every((key) => counter(s.counts?.[key])) &&
    nonzero(s.counts.actualRendererCalls) &&
    nonzero(s.counts.completedFinalFrames) &&
    (mode === 'managed' ? s.source === null : sourceReady(s))
  )
}

function sameOwner(a, b) {
  return (
    a?.canvas?.id != null &&
    a.canvas.id === b?.canvas?.id &&
    a.owner?.binding != null &&
    a.owner.binding === b.owner?.binding &&
    a.owner.renderer === b.owner.renderer &&
    a.owner.rendererCanvas === b.owner.rendererCanvas &&
    a.owner.mesh === b.owner.mesh &&
    a.owner.geometry === b.owner.geometry &&
    a.owner.material === b.owner.material &&
    a.frame?.generation === b.frame?.generation &&
    (a.source === null
      ? b.source === null
      : a.source.generation === b.source?.generation &&
        views.every(
          (id) => byView(a, id)?.canvasId === byView(b, id)?.canvasId
        ))
  )
}

function windowEvidence(before, after, mode) {
  const source =
    mode === 'source'
      ? views.map((id) => ({
          id,
          sequence: byView(after, id)?.frameSequence ?? null,
          copies: delta(byView(before, id), byView(after, id), ['copies'])
            .copies,
          nativeCopies: delta(
            copyPath(before, byView(before, id)),
            copyPath(after, byView(after, id)),
            ['copies']
          ).copies,
        }))
      : null
  return {
    durationMs: after.native.at - before.native.at,
    path: after.frame?.selectedPath ?? null,
    canvasId: after.canvas?.id ?? null,
    revision: after.revision,
    rendererGeneration: after.frame?.generation ?? null,
    sequenceBefore: before.frame?.sequence ?? null,
    sequenceAfter: after.frame?.sequence ?? null,
    sourceSequenceBefore: before.source?.frame?.sourceSequence ?? null,
    sourceSequenceAfter: after.source?.frame?.sourceSequence ?? null,
    timeBefore: before.time,
    timeAfter: after.time,
    materialTimeBefore: before.owner?.time ?? null,
    materialTimeAfter: after.owner?.time ?? null,
    frameTimeBefore: before.frame?.resolvedTime ?? null,
    frameTimeAfter: after.frame?.resolvedTime ?? null,
    native: delta(before.native.counts, after.native.counts, workKeys),
    lab: delta(before.counts, after.counts, labWork(mode)),
    views: source,
  }
}

function quiet(w) {
  return (
    w.sequenceBefore === w.sequenceAfter &&
    w.sourceSequenceBefore === w.sourceSequenceAfter &&
    near(w.timeBefore, w.timeAfter) &&
    near(w.materialTimeBefore, w.materialTimeAfter) &&
    near(w.frameTimeBefore, w.frameTimeAfter) &&
    unchanged(w.native) &&
    unchanged(w.lab) &&
    (w.views === null ||
      w.views.every((view) => view.copies === 0 && view.nativeCopies === 0))
  )
}

function fresh(w, backend, path) {
  return (
    w.sequenceAfter > w.sequenceBefore &&
    nonzero(w.native[nativeDefault(backend)]) &&
    Object.values(w.native).every(counter) &&
    Object.values(w.lab).every(counter) &&
    (backend === 'webgl2' || nonzero(w.native.submissions)) &&
    w.lab.actualRendererCalls > 0 &&
    w.lab.completedFinalFrames > 0 &&
    w.lab[path === 'direct' ? 'selectedDirect' : 'selectedGrain'] > 0 &&
    w.lab[path === 'direct' ? 'selectedGrain' : 'selectedDirect'] === 0 &&
    (w.views === null ||
      (w.sourceSequenceAfter > w.sourceSequenceBefore &&
        nonzero(w.native.copies) &&
        w.lab.sourcePublications > 0 &&
        w.lab.viewCopies > 0 &&
        w.views.every(
          (view) =>
            nonzero(view.copies) &&
            nonzero(view.nativeCopies) &&
            view.sequence === w.sourceSequenceAfter
        )))
  )
}

// timeoutMs bounds a phase/transport operation, not the whole 100-pair run.
// The only deliberately reduced run is explicitly labeled smoke.
export async function qualifyPerformanceCell(
  page,
  {
    baseURL,
    framework,
    backend,
    cycles = 100,
    signal,
    timeoutMs = 30_000,
    smoke = false,
  } = {}
) {
  const requestedPairs = smoke && cycles === 100 ? 1 : cycles
  const report = {
    schemaVersion: 1,
    framework: typeof framework === 'string' ? framework.slice(0, 16) : null,
    backend: typeof backend === 'string' ? backend.slice(0, 16) : null,
    scope: smoke ? 'one-pair-smoke' : 'full-100-pair',
    status: 'failed',
    requestedPairs: counter(requestedPairs) ? requestedPairs : null,
    completedPairs: 0,
    warmup: null,
    cycles: [],
    ownership: {
      acquisition: 'not-started',
      ownedClosed: null,
      callerURLPreserved: null,
      preexistingPagesPreserved: null,
    },
    restoration: null,
    errors: [],
    cleanupErrors: [],
    pageErrors: [],
    evidence: {
      activeWindowMinimumMs: activeMs,
      pausedWindowMinimumMs: idleMs,
      retirementWindowMinimumMs: idleMs,
      nativeAllocationsAndHeap:
        'not-measured: use tests/svelte/performance.mjs',
      dependencyHousekeeping:
        'disclosed separately; not treated as rendering or measured here',
      executionClass: 'not-measured',
      scope:
        'browser-native attempts, reported output, and owned lifecycle only; no hardware or universal leak claim',
    },
  }
  const errorRecord = (phase, error, depth = 0) => ({
    phase,
    name: typeof error?.name === 'string' ? error.name.slice(0, 120) : null,
    code:
      typeof error?.code === 'string' || typeof error?.code === 'number'
        ? error.code
        : null,
    message: String(error?.message ?? error).slice(0, 1000),
    stack: typeof error?.stack === 'string' ? error.stack.slice(0, 2000) : null,
    original:
      depth < 3 && (error?.original ?? error?.cause) != null
        ? errorRecord(phase, error.original ?? error.cause, depth + 1)
        : null,
  })
  let tab, context, callerURL, preexisting, acquisition, inFlight, current
  let stage = 'input'
  let abandoned = false
  let acquisitionFailed = false
  const owners = []
  const admitted = new Set()
  const contexts = new Set()
  const observations = []
  const onPageError = (error) => {
    if (observations.length < 8)
      observations.push(errorRecord('uncaught browser error', error))
  }
  const onCrash = () =>
    onPageError(failure('page-crashed', 'Owned workload page crashed'))
  const aborted = () =>
    failure(
      'qualification-aborted',
      'Native performance workload was aborted',
      signal?.reason
    )
  const guard = ({ cleanup = false, boot = false } = {}) => {
    if (!cleanup && signal?.aborted) throw aborted()
    if (!cleanup && !boot && observations.length)
      throw failure(
        'page-error',
        'Uncaught error in the owned page',
        observations[0]
      )
  }
  async function bounded(promise, phase, limit, cleanup = false) {
    let timer, onAbort
    const interrupt = new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(failure('operation-timeout', phase + ' timed out')),
        Math.max(1, limit)
      )
      if (!cleanup && signal) {
        onAbort = () => reject(aborted())
        signal.addEventListener('abort', onAbort, { once: true })
        if (signal.aborted) onAbort()
      }
    })
    try {
      return await Promise.race([promise, interrupt])
    } finally {
      clearTimeout(timer)
      if (onAbort) signal.removeEventListener('abort', onAbort)
    }
  }
  async function operation(
    action,
    args = {},
    { limit = timeoutMs, cleanup = false } = {}
  ) {
    guard({ cleanup, boot: action === 'boot' })
    const pending = tab.evaluate(browserStep, {
      step: action,
      label: current?.label,
      ...args,
    })
    inFlight = pending
    const clear = () => {
      if (inFlight === pending) inFlight = null
    }
    pending.then(clear, clear)
    const response = await bounded(pending, action, limit, cleanup)
    if (response.error)
      throw failure(
        response.error.code ?? 'browser-operation',
        action + ': ' + response.error.message,
        response.error
      )
    return response.value
  }
  async function delay(ms) {
    // No RAF or redraw is scheduled by the driver. These are only observation intervals.
    guard()
    await new Promise((resolve) => setTimeout(resolve, ms))
    guard()
  }
  function health(s, row) {
    if (s.error || ['failed', 'unavailable'].includes(s.readiness?.status))
      throw failure(
        s.error?.code ?? 'native-not-ready',
        'Actual Lab ' + (s.readiness?.status ?? 'error'),
        s.error
      )
    assert(
      s.native?.label === row.label,
      'observer-owner-missing',
      'No native observer record for the current owner'
    )
    assert(
      s.native.retiredFault === null,
      'retired-owner-work',
      `Retired owner ${s.native.retiredFault?.label}: ${s.native.retiredFault?.detail}`
    )
    assert(
      s.native.errorCount === 0,
      'native-observation-error',
      'Native work could not be attributed',
      s.native.errors?.[0]
    )
    for (const value of [s.native.backend, s.backend, s.owner?.backend])
      if (value != null)
        assert(
          value === backend,
          'backend-mismatch',
          `Declared ${backend}; independently observed ${value}`
        )
  }
  async function sample(row, limit = timeoutMs) {
    const s = await operation('sample', { label: row.label }, { limit })
    row.last = summarize(s)
    health(s, row)
    return s
  }
  async function until(row, description, accept) {
    const deadline = Date.now() + timeoutMs
    do {
      const s = await sample(row, Math.max(1, deadline - Date.now()))
      if (accept(s)) return s
      if (Date.now() >= deadline) break
      await delay(Math.min(25, deadline - Date.now()))
    } while (Date.now() < deadline)
    throw failure(
      'measurement-unavailable',
      description + ' did not produce matching physical and published evidence'
    )
  }
  const isReady = (row, s, revision, path, paused) =>
    ready(s, { framework, backend, mode: row.mode }, revision, path, paused)
  async function configure(row, active, path) {
    const revision = await operation('update', {
      patch: {
        active,
        gradient: {
          animate: active ? 'on' : 'off',
          grain: path === 'grain' ? 'on' : 'off',
          uTime: heldTime,
        },
      },
    })
    assert(
      nonzero(revision),
      'unmeasured-revision',
      'Native Lab update did not return a current revision'
    )
    return until(
      row,
      `${path} ${active ? 'active' : 'paused'} revision ${revision}`,
      (s) => isReady(row, s, revision, path, !active)
    )
  }
  function register(row, s) {
    const admission = s.native.admissions[0]
    assert(
      !admitted.has(admission.canvasId) && !contexts.has(admission.contextId),
      'reused-owner',
      'A new native owner reused an earlier physical canvas or context'
    )
    admitted.add(admission.canvasId)
    contexts.add(admission.contextId)
    row.identity = {
      canvasId: admission.canvasId,
      contextId: admission.contextId,
      deviceId: admission.deviceId ?? null,
      backend: admission.backend,
      labOwner: {
        binding: s.owner.binding,
        renderer: s.owner.renderer,
        rendererCanvas: s.owner.rendererCanvas,
        mesh: s.owner.mesh,
        geometry: s.owner.geometry,
        material: s.owner.material,
      },
    }
  }
  function retain(a, b) {
    assert(
      sameOwner(a, b),
      'owner-changed',
      'A phase did not retain its current renderer, canvas, material and output identities'
    )
  }
  async function activeWindow(row, before, path) {
    await delay(activeMs)
    const after = await until(
      row,
      path + ' active window',
      (s) =>
        isReady(row, s, before.revision, path, false) &&
        s.native.at - before.native.at >= activeMs &&
        s.frame.sequence > before.frame.sequence
    )
    retain(before, after)
    const w = windowEvidence(before, after, row.mode)
    row.active[path] = w
    assert(
      fresh(w, backend, path) &&
        w.frameTimeAfter > w.frameTimeBefore &&
        w.materialTimeAfter > w.materialTimeBefore,
      'active-work-not-proven',
      path + ' did not advance the current native output and material clock'
    )
    return after
  }
  async function settle(row, first) {
    let previous = first
    const path = first.frame.selectedPath
    const next = await until(row, path + ' paused settling', (s) => {
      if (!isReady(row, s, first.revision, path, true)) return false
      retain(first, s)
      if (s.native.at - previous.native.at < settleMs) return false
      const stable = quiet(windowEvidence(previous, s, row.mode))
      previous = s
      return stable
    })
    return next
  }
  async function exercise(row, direct) {
    const directAfter = await activeWindow(row, direct, 'direct')
    stage = row.label + ':active-grain'
    const grain = await configure(row, true, 'grain')
    retain(directAfter, grain)
    const grainAfter = await activeWindow(row, grain, 'grain')
    stage = row.label + ':settled-pause'
    const paused = await configure(row, false, 'grain')
    retain(grainAfter, paused)
    const before = await settle(row, paused)
    await delay(idleMs)
    const after = await until(
      row,
      'full paused observation window',
      (s) =>
        isReady(row, s, before.revision, 'grain', true) &&
        s.native.at - before.native.at >= idleMs
    )
    retain(before, after)
    row.paused = windowEvidence(before, after, row.mode)
    assert(
      quiet(row.paused),
      'paused-work-observed',
      'Observed native work or clock movement in the settled pause'
    )

    stage = row.label + ':explicit-invalidation'
    const issued = await operation('invalidate')
    health(issued, row)
    retain(after, issued)
    assert(
      isReady(row, issued, before.revision, 'grain', true) &&
        quiet(windowEvidence(after, issued, row.mode)),
      'unsettled-invalidation',
      'Work changed before the explicit paused invalidation was issued'
    )
    const invalidated = await until(
      row,
      'explicit paused invalidation receipt',
      (s) =>
        isReady(row, s, before.revision, 'grain', true) &&
        s.frame.sequence > issued.frame.sequence
    )
    retain(issued, invalidated)
    row.invalidation = windowEvidence(issued, invalidated, row.mode)
    assert(
      fresh(row.invalidation, backend, 'grain'),
      'invalidation-not-proven',
      'Explicit invalidation did not yield fresh native output and matching receipts'
    )

    if (row.mode === 'source') {
      stage = row.label + ':source-lease'
      const anchor = await settle(row, invalidated)
      const lease = await operation(
        'lease',
        { timeoutMs },
        { limit: timeoutMs + 1000 }
      )
      row.lease = {
        pendingBefore: lease.before.source?.demand?.pendingFrames ?? null,
        pendingDuring: lease.pendingDuring ?? null,
        pendingAtReceipt: lease.after.source?.demand?.pendingFrames ?? null,
        pendingAfterRelease: lease.pendingAfterRelease ?? null,
        receipt: windowEvidence(lease.before, lease.after, row.mode),
      }
      row.last = summarize(lease.after)
      health(lease.before, row)
      health(lease.after, row)
      retain(anchor, lease.before)
      retain(lease.before, lease.after)
      assert(
        isReady(row, lease.before, before.revision, 'grain', true) &&
          quiet(windowEvidence(anchor, lease.before, row.mode)) &&
          row.lease.pendingBefore === 0 &&
          row.lease.pendingDuring === 1 &&
          row.lease.pendingAtReceipt === 0 &&
          row.lease.pendingAfterRelease === 0 &&
          isReady(row, lease.after, before.revision, 'grain', true) &&
          fresh(row.lease.receipt, backend, 'grain'),
        'source-lease-not-proven',
        'One real paused Source request did not settle with its own fresh receipt and native copies'
      )
    }
  }
  async function retire(row, cleanup = false) {
    row.retirement = {
      status: 'attempted',
      detach: null,
      terminal: null,
      native: null,
      late: null,
    }
    const r = await operation(
      'retire',
      {},
      { cleanup, limit: cleanup ? cleanupMs : timeoutMs }
    )
    const s = r.after
    Object.assign(row.retirement, {
      status: 'unverified',
      detach: {
        detached: r.detached,
        attachedCanvasCount: r.attachedCanvasCount,
        remainingCanvasCount: r.remainingCanvasCount,
        liveRoots: r.liveRoots,
        bindingCount: r.bindingCount,
        bound: r.bound,
      },
      terminal: {
        rendererState: s.rendererState,
        disposal: s.disposal,
        counts: s.counts,
        sources: r.sources,
        errors: r.errors,
      },
      native: s.native,
    })
    assert(
      r.errorCount === 0 && !s.error,
      'native-retirement-error',
      'Actual Lab reported an error during native retirement',
      r.errors[0]?.error ?? s.error
    )
    assert(
      r.detached &&
        r.remainingCanvasCount === 0 &&
        r.liveRoots === 0 &&
        r.bindingCount === 1 &&
        r.bound === 0 &&
        r.attachedCanvasCount ===
          (row.mode === 'managed' ? 1 : 1 + views.length),
      'detach-unverified',
      'The actual canvas and its original binding did not detach cleanly'
    )
    assert(
      s.rendererState?.status === 'disposed' &&
        s.disposal?.authority === 'canvas' &&
        s.disposal.requested === true &&
        s.disposal.settled === true &&
        s.disposal.ownedRendererDisposed === true &&
        s.disposal.lateFrames === 0 &&
        s.disposal.lateReadyTransitions === 0 &&
        nonzero(s.counts?.geometryDisposeCalls) &&
        nonzero(s.counts?.materialDisposeCalls) &&
        r.sources.length === (row.mode === 'managed' ? 0 : 1) &&
        r.sources.every(
          (source) =>
            source.status === 'disposed' &&
            source.visibleViews === 0 &&
            source.pendingFrames === 0
        ),
      'native-retirement-unverified',
      'Actual terminal owner, shader-resource or Source handle disposal is unverified'
    )
    assert(
      s.native?.label === row.label &&
        s.native.retired === true &&
        s.native.errorCount === 0 &&
        s.native.pendingSubmissions === 0 &&
        s.native.counts.gpuDestroyCalls === (backend === 'webgpu' ? 1 : 0) &&
        workKeys.every((key) => counter(s.native.counts?.[key])) &&
        lateKeys.every((key) => s.native.late?.[key] === 0),
      'observer-retirement-unverified',
      'Retired native owner still has work or missing counter evidence',
      s.native?.errors?.[0]
    )
    row.retirement.status = 'settled'
  }
  function owner(label, mode) {
    const row = {
      label,
      mode,
      status: 'started',
      identity: null,
      active: {},
      paused: null,
      invalidation: null,
      lease: null,
      last: null,
      retirement: null,
    }
    owners.push(row)
    current = row
    return row
  }
  async function runOwner(row, initial = false) {
    stage = row.label + ':mount'
    if (!initial) await operation('mount', { mode: row.mode })
    const baseline = await until(
      row,
      'first attached current paused direct frame',
      (s) => isReady(row, s, 1, 'direct', true)
    )
    register(row, baseline)
    stage = row.label + ':active-direct'
    const direct = await configure(row, true, 'direct')
    retain(baseline, direct)
    if (initial) {
      stage = row.label + ':warm-grain'
      retain(direct, await configure(row, true, 'grain'))
    } else {
      await exercise(row, direct)
    }
    stage = row.label + ':retire'
    await retire(row)
    row.status = 'settled'
    current = null
  }
  async function audit() {
    const retired = owners.filter(
      (row) => row.retirement?.native?.retired === true
    )
    if (!retired.length) return
    // Every previous owner stays observable through all subsequent mounts. The
    // last one also gets a full independent idle window before the final sweep.
    const deadline = Date.now() + cleanupMs
    await new Promise((resolve) => setTimeout(resolve, idleMs))
    let end
    do {
      end = await operation(
        'audit',
        { labels: retired.map((row) => row.label) },
        { cleanup: true, limit: Math.max(1, deadline - Date.now()) }
      )
      if (
        end.every(
          (s, i) => !s || s.at - retired[i].retirement.native.at >= idleMs
        )
      )
        break
      await new Promise((resolve) => setTimeout(resolve, 10))
    } while (Date.now() < deadline)
    for (const [i, row] of retired.entries()) {
      const s = end[i]
      const before = row.retirement.native
      const w = {
        durationMs: s ? s.at - before.at : null,
        counts: delta(before.counts, s?.counts, workKeys),
        late: s?.late ?? null,
        nativeErrors: s?.errors ?? null,
        gpuDestroyCalls: s?.counts?.gpuDestroyCalls ?? null,
      }
      row.retirement.late = w
      if (
        s?.label !== row.label ||
        s.retired !== true ||
        s.errorCount !== 0 ||
        s.pendingSubmissions !== 0 ||
        s.counts.gpuDestroyCalls !== (backend === 'webgpu' ? 1 : 0) ||
        !(w.durationMs >= idleMs) ||
        !unchanged(w.counts) ||
        !lateKeys.every((key) => w.late?.[key] === 0)
      ) {
        row.status = 'failed'
        report.cleanupErrors.push(
          errorRecord(
            row.label + ':late-work',
            failure(
              'retired-owner-work',
              'Retired owner work changed, was assigned late, or could not be measured',
              s?.errors?.[0]
            )
          )
        )
      } else if (row.status === 'settled') {
        row.status = 'passed'
      }
    }
  }
  try {
    assert(
      ['react', 'svelte', 'vue'].includes(framework) &&
        ['webgl2', 'webgpu'].includes(backend),
      'invalid-cell',
      'A real framework and explicit webgl2 or webgpu backend are required'
    )
    assert(
      typeof smoke === 'boolean' &&
        (smoke ? requestedPairs === 1 : requestedPairs === 100),
      'invalid-cycle-count',
      'Performance requires 100 pairs, or exactly one explicitly labeled smoke pair'
    )
    assert(
      Number.isInteger(timeoutMs) && timeoutMs >= 1000 && timeoutMs <= 120_000,
      'invalid-timeout',
      'Timeout must be an integer from 1000 to 120000ms'
    )
    const url = new URL(baseURL)
    url.searchParams.set('framework', framework)
    url.searchParams.set('backend', backend)
    url.searchParams.set('mode', 'managed')
    url.searchParams.set('recipe', 'variant:defaults:plane')
    // These two optional fixture controls are incompatible with the visible workload.
    url.searchParams.delete('producer')
    url.searchParams.delete('views')
    guard()
    context = page.context()
    callerURL = page.url()
    preexisting = context.pages()
    stage = 'acquire-owned-page'
    report.ownership.acquisition = 'pending'
    acquisition = context.newPage().then(
      async (created) => {
        if (abandoned) {
          await created.close()
          return null
        }
        tab = created
        return created
      },
      (error) => {
        acquisitionFailed = true
        throw error
      }
    )
    await bounded(acquisition, stage, timeoutMs)
    report.ownership.acquisition = 'owned'
    tab.on('pageerror', onPageError)
    tab.on('crash', onCrash)
    stage = 'install-observer-and-load-lab'
    await bounded(
      tab.setViewportSize({ width: 1920, height: 1200 }),
      'owned viewport',
      timeoutMs
    )
    await bounded(
      tab.addInitScript(installPerformanceProbe, warmupLabel),
      'early native observer',
      timeoutMs
    )
    report.warmup = owner(warmupLabel, 'managed')
    const navigation = tab.goto(url.href, {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    })
    inFlight = navigation
    const navigationDone = () => {
      if (inFlight === navigation) inFlight = null
    }
    navigation.then(navigationDone, navigationDone)
    await bounded(navigation, 'owned Lab navigation', timeoutMs + 1000)
    stage = 'finish-fixture-boot'
    await operation('boot')
    await runOwner(report.warmup, true)
    for (let index = 1; index <= requestedPairs; index++) {
      guard()
      const pair = { index, managed: null, source: null }
      report.cycles.push(pair)
      for (const mode of ['managed', 'source']) {
        const row = owner(`cycle:${index}:${mode}`, mode)
        pair[mode] = row
        await runOwner(row)
      }
    }
  } catch (error) {
    if (current) current.status = 'failed'
    report.errors.push(errorRecord(stage, error))
  } finally {
    abandoned = true
    if (!tab && acquisition) {
      try {
        await bounded(
          acquisition,
          'abandoned acquisition settlement',
          cleanupMs,
          true
        )
        report.ownership.acquisition = 'abandoned-and-closed'
        report.ownership.ownedClosed = true
      } catch (error) {
        report.ownership.acquisition = acquisitionFailed
          ? 'rejected'
          : 'unverified'
        if (!acquisitionFailed)
          report.cleanupErrors.push(errorRecord('abandoned acquisition', error))
      }
    }
    const cleanupError = (phase, error) =>
      report.cleanupErrors.push(errorRecord(phase, error))
    if (tab) {
      if (!tab.isClosed()) {
        if (inFlight) {
          try {
            await bounded(
              inFlight,
              'owned operation settlement',
              cleanupMs,
              true
            )
          } catch (error) {
            cleanupError('owned operation settlement', error)
          }
        }
        if (!inFlight) {
          if (current && !current.retirement) {
            try {
              await retire(current, true)
            } catch (error) {
              cleanupError(current.label + ':retire', error)
            }
          } else if (current?.retirement?.status === 'attempted') {
            cleanupError(
              current.label + ':retire',
              failure(
                'native-retirement-unverified',
                'The one authorized Lab unmount did not return verified retirement'
              )
            )
          }
          if (!inFlight) {
            try {
              await audit()
            } catch (error) {
              cleanupError('retired owner audit', error)
            }
            if (!inFlight) {
              try {
                report.restoration = await operation(
                  'restore',
                  {},
                  { cleanup: true, limit: cleanupMs }
                )
                assert(
                  Array.isArray(report.restoration?.restored) &&
                    report.restoration.restored.length > 0 &&
                    Array.isArray(report.restoration.conflicts) &&
                    report.restoration.conflicts.length === 0,
                  'observer-restore-unverified',
                  'Original native observer slots were not restored exactly'
                )
              } catch (error) {
                cleanupError('native observer restore', error)
              }
            }
          }
        }
      } else {
        cleanupError(
          'owned page settlement',
          failure(
            'owned-page-closed',
            'Owned page closed before retirement and restoration could be checked'
          )
        )
      }
      try {
        if (!tab.isClosed())
          await bounded(tab.close(), 'owned page close', cleanupMs, true)
        report.ownership.ownedClosed = tab.isClosed()
        assert(
          report.ownership.ownedClosed,
          'owned-close-unverified',
          'Owned page did not close'
        )
      } catch (error) {
        report.ownership.ownedClosed = tab.isClosed()
        cleanupError('owned page close', error)
      } finally {
        tab.off('pageerror', onPageError)
        tab.off('crash', onCrash)
      }
    }
    if (context) {
      try {
        const remaining = context.pages()
        report.ownership.callerURLPreserved =
          !page.isClosed() && page.url() === callerURL
        report.ownership.preexistingPagesPreserved = preexisting.every(
          (existing) => !existing.isClosed() && remaining.includes(existing)
        )
        assert(
          report.ownership.callerURLPreserved &&
            report.ownership.preexistingPagesPreserved,
          'caller-state-changed',
          'Caller URL or preexisting browser pages were not preserved'
        )
      } catch (error) {
        cleanupError('caller page preservation', error)
      }
    }
  }
  report.pageErrors = observations.slice()
  report.completedPairs = report.cycles.filter(
    (pair) =>
      pair.managed?.status === 'passed' && pair.source?.status === 'passed'
  ).length
  if (signal?.aborted) report.status = 'aborted'
  else if (
    !report.errors.length &&
    !report.cleanupErrors.length &&
    !report.pageErrors.length &&
    report.warmup?.status === 'passed' &&
    report.completedPairs === requestedPairs &&
    report.ownership.ownedClosed === true &&
    report.ownership.callerURLPreserved === true &&
    report.ownership.preexistingPagesPreserved === true
  )
    report.status = 'passed'
  return report
}

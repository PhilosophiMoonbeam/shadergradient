// Parent-run only. Transport with qualifyNextStudio.toString(); no module state.
// Manifest and observation boundaries are returned with every valid invocation.
// Optional QA transport: signal, onCheckpoint(plainMetadata), and
// onOutcome(plainCaseAggregate, newOriginals). Transport callbacks/cleanup are
// bounded at five seconds. Optional adjudicateOriginals(request) uses timeoutMs;
// it must return original-image judge_batch receipts under a pre-frozen rubric.
// onCheckpoint also emits last-owner-retirement-observation-started immediately
// before each physical same-document barrier read, after prior in-flight
// retirement settlement. This is progress metadata only, not an acknowledgement
// or control hook; failures/expired attempts retain their original outcome.
// The app-private study inspector binds each completed frame to the real inner
// Fiber sceneCommit revision and committedPaused prop for that generation.
// Changed pauses wait for a newer paused commit's completed frame; already
// paused no-ops owe no render. Existing 250ms settle/350ms exact quiet checks
// remain separate and unchanged; commit metadata is not SDK/image acceptance.
// visualRubric: { id:'studio-native-visual-rubric-v1', sha256, questions,
//   questionsSHA256, referenceOriginals:[{id,path,runID,sha256}],
//   referenceBindings:[{caseName,label,observedBackend,criterion,referenceID}] }.
// Both hashes use UTF-8 recursively key-sorted JSON, without whitespace or
// normalization. sha256 covers {id,questions,referenceOriginals,referenceBindings};
// questionsSHA256 covers questions alone. Freeze the complete body before capture.
// Questions are exactly rendered-appearance and semantic-variant choice
// definitions {type:'choice',instructions,criteria:{pass,fail,unresolved}}.
// Each case/label/observedBackend/criterion has exactly one frozen reference.
// With a host adjudicator, independent reference files are resolved and verified
// before any owned acquisition. Identical independent/current bytes are allowed;
// physical aliasing is not. Ordinary automation imports no Node host modules.
// Adjudication schema v4 uses cellBackend only for run identity. Each requirement
// binds observedBackend (webgpu/webgl2, or null for DOM-only).
// Return {schemaVersion:4,runID,caseName,cellBackend,rubricSHA256,questionsSHA256,
// method:'judge_batch',decisions,judgeReceipt:{path,sha256}}. Each decision is
// {originalSHA256,label,observedBackend,criterion,referenceID,referenceSHA256,
// judgeItemKey,verdict,reason}; verdict is exactly pass/fail/unresolved.
// Persist this identity/decisions plus judgeBatch:{id,status,questions,items}.
// status is the actual numeric batch.status(), done===total, running===false and
// failed consistent with actual drained {key,result,toolItemState} items. result
// remains the raw tool item; toolItemState snapshots observed ok/error types and
// values separately (including non-enumerable getters), never inventing result.ok.
// If live ok is absent, genuine answers/no actual error plus typed-answer and
// exact batch.failed consistency determine success, not a fabricated tool field.
// Each item retains its actual invocation state and ordered images:
// [{role:'candidate',path,sha256,contentSHA256,fileVerification,content},
//  {role:'reference',path,sha256,contentSHA256,fileVerification,content}].
// content is {type:'image',data:BASE64,mimeType:'image/png'} from one verified
// buffer, NEVER a live path. State includes criterion, candidateContentSHA256 and
// referenceContentSHA256. Attachments are candidate index 0, reference index 1.
// File verification retains inode/hash/read timestamps; before/after path checks
// remain required but cannot replace immutable bytes against in-place ABA writes.
// Each decision joins the actual typed choice answer via judgeItemKey/criterion.
// Missing/failed/unresolved bindings, attachments or items remain partial/failed.
// The host adjudicator is optional; ordinary automation never imports or invokes
// harness judge_batch. automatedEvidence reports pre-adjudication functional,
// camera, uniform and lifecycle checks separately. Full case/run status still
// cannot pass without the required original-image adjudication.
// Fetched HTTP APIResponse bodies belong to this helper, not the caller's request
// context: timely and late responses require their own observed disposal.
export async function qualifyNextStudio(page, options = {}) {
  const manifest = [
    'ssr-hydration',
    'glass-geometries-comparator',
    'glass-material-backdrops',
    'glass-camera-buffer-resize',
    'glass-pause-resume',
    'backend-selection-retirement',
    'canvas-study',
    'time-study-shaders-shapes',
    'time-study-sampling',
    'hdr-failure-recovery',
    'hdr-late-cancellation',
    'reduced-motion-mobile-keyboard-navigation',
  ]
  const report = {
    framework: 'next',
    actualBackend: null,
    hardwareClaim: false,
    expectedAutoBackend: null,
    status: 'failed',
    cases: [],
    captures: [],
    originals: [],
    failures: [],
    errors: [],
    observedAutoBackends: [],
    limitations: [
      'One parent-selected native browser/backend cell, not hardware certification.',
      'shadergradientStudy v1 reports actual completed-frame projected shaderTime, camera metadata and Canvas aggregate retirement. Raw elapsed time remains unknown: projected shaderTime is never relabeled raw elapsed.',
      'Before document navigation/closure, the visible Unload renderer action removes the last Canvas owner in the same document. Only original public Canvas disposed callbacks acknowledge aggregate retirement; native-work quiescence is checked separately.',
      'Screenshot color/optics/contrast and semantic variant identification require parent judge_batch adjudication against a pre-frozen rubric and independent reference originals. Pixel differences establish causality, not optical correctness.',
      'Only four shader choices are publicly exposed in Time Study; all four across three shapes are exercised (12 variants).',
      'Actual material/geometry UUIDs and classes are not semantic shader/shape identifiers. Missing, unresolved or unbound original-image adjudication remains partial, never automatically accepted.',
      'The common-GL cell explicitly selects public webgl2 before awaiting GL. Auto scopes are inspected separately and may legitimately resolve to GPU on the same hardware; the GPU cell still requires actual native GPU output.',
    ],
    callerPreserved: false,
    manifest: {
      version: 2,
      applicableCases: manifest,
      selectedCases: [],
      observation:
        'native originals + browser screenshot pixels + public rendered UI',
    },
  }
  function invalid(message) {
    report.failures.push({ case: 'options', check: message })
    report.callerPreserved =
      !!page && typeof page.isClosed === 'function' && !page.isClosed()
    return report
  }
  if (!options || typeof options !== 'object' || Array.isArray(options))
    return invalid('options must be an object')
  const {
    baseURL,
    actualBackend,
    actualAutoBackend = actualBackend,
    timeoutMs = 30000,
    captureDirectory,
  } = options
  if (
    options.signal !== undefined &&
    (!options.signal ||
      typeof options.signal.aborted !== 'boolean' ||
      typeof options.signal.addEventListener !== 'function' ||
      typeof options.signal.removeEventListener !== 'function')
  )
    return invalid('signal must be an AbortSignal')
  for (const key of ['onCheckpoint', 'onOutcome', 'adjudicateOriginals'])
    if (options[key] !== undefined && typeof options[key] !== 'function')
      return invalid(key + ' must be a function')
  report.actualBackend = actualBackend ?? null
  if (!['webgpu', 'webgl2'].includes(actualBackend))
    return invalid('actualBackend must be webgpu or webgl2')
  if (!['webgpu', 'webgl2'].includes(actualAutoBackend))
    return invalid('actualAutoBackend must be webgpu or webgl2 when supplied')
  const expectedAutoBackend = actualAutoBackend
  report.expectedAutoBackend = expectedAutoBackend
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000)
    return invalid('timeoutMs must be an integer in 1000..120000')
  const selected = options.cases === undefined ? manifest : options.cases
  if (
    !Array.isArray(selected) ||
    !selected.length ||
    selected.length > manifest.length ||
    selected.some((name) => !manifest.includes(name)) ||
    new Set(selected).size !== selected.length
  )
    return invalid(
      'cases must be a nonempty unique list of exact manifest names'
    )
  const hashPattern = /^[a-f0-9]{64}$/
  const questionIDs = ['rendered-appearance', 'semantic-variant']
  const verdicts = ['fail', 'pass', 'unresolved']
  function validQuestions(value) {
    return (
      value &&
      !Array.isArray(value) &&
      Object.keys(value).sort().join(',') === questionIDs.join(',') &&
      questionIDs.every((id) => {
        const question = value[id]
        return (
          question &&
          !Array.isArray(question) &&
          Object.keys(question).sort().join(',') ===
            'criteria,instructions,type' &&
          question.type === 'choice' &&
          typeof question.instructions === 'string' &&
          question.instructions.trim() &&
          question.criteria &&
          !Array.isArray(question.criteria) &&
          Object.keys(question.criteria).sort().join(',') ===
            verdicts.join(',') &&
          verdicts.every(
            (label) =>
              typeof question.criteria[label] === 'string' &&
              question.criteria[label].trim()
          )
        )
      })
    )
  }
  function canonicalJSON(value) {
    const sorted = (entry) =>
      Array.isArray(entry)
        ? entry.map(sorted)
        : entry && typeof entry === 'object'
          ? Object.fromEntries(
              Object.keys(entry)
                .sort()
                .map((key) => [key, sorted(entry[key])])
            )
          : entry
    return JSON.stringify(sorted(value))
  }
  const canonicalQuestions = canonicalJSON
  const referenceBindingKey = ({
    caseName,
    label,
    observedBackend,
    criterion,
  }) => JSON.stringify([caseName, label, observedBackend, criterion])
  const rubric = options.visualRubric
  if (
    rubric !== undefined &&
    (!rubric ||
      Object.keys(rubric).sort().join(',') !==
        'id,questions,questionsSHA256,referenceBindings,referenceOriginals,sha256' ||
      rubric.id !== 'studio-native-visual-rubric-v1' ||
      !hashPattern.test(rubric.sha256) ||
      !hashPattern.test(rubric.questionsSHA256) ||
      !validQuestions(rubric.questions) ||
      !Array.isArray(rubric.referenceOriginals) ||
      !rubric.referenceOriginals.length ||
      rubric.referenceOriginals.length > 256 ||
      rubric.referenceOriginals.some(
        (value) =>
          !value ||
          typeof value.id !== 'string' ||
          !value.id ||
          value.id.length > 256 ||
          typeof value.runID !== 'string' ||
          !value.runID ||
          value.runID.length > 256 ||
          typeof value.path !== 'string' ||
          !value.path.startsWith('/') ||
          value.path.length > 2048 ||
          /[\0\r\n]/.test(value.path) ||
          !hashPattern.test(value.sha256)
      ) ||
      new Set(rubric.referenceOriginals.map((value) => value.id)).size !==
        rubric.referenceOriginals.length ||
      !Array.isArray(rubric.referenceBindings) ||
      !rubric.referenceBindings.length ||
      rubric.referenceBindings.length > 2048 ||
      rubric.referenceBindings.some(
        (binding) =>
          !binding ||
          Object.keys(binding).sort().join(',') !==
            'caseName,criterion,label,observedBackend,referenceID' ||
          !manifest.includes(binding.caseName) ||
          typeof binding.label !== 'string' ||
          !binding.label ||
          binding.label.length > 256 ||
          ![null, 'webgl2', 'webgpu'].includes(binding.observedBackend) ||
          !questionIDs.includes(binding.criterion) ||
          !rubric.referenceOriginals.some(
            (reference) => reference.id === binding.referenceID
          )
      ) ||
      new Set(rubric.referenceBindings.map(referenceBindingKey)).size !==
        rubric.referenceBindings.length)
  )
    return invalid(
      'visualRubric requires the complete frozen schema-4 payload, exact choice questions, independent referenceOriginals and unique exact referenceBindings'
    )
  if (options.adjudicateOriginals && !rubric)
    return invalid(
      'adjudicateOriginals requires a visualRubric frozen before capture'
    )
  if (options.adjudicateOriginals && captureDirectory === undefined)
    return invalid(
      'adjudicateOriginals requires captureDirectory so the parent judges original files, not sampled pixels'
    )
  const frozenRubric = rubric
    ? {
        id: rubric.id,
        sha256: rubric.sha256,
        questionsSHA256: rubric.questionsSHA256,
        questions: JSON.parse(canonicalQuestions(rubric.questions)),
        referenceOriginals: rubric.referenceOriginals.map(
          ({ id, path, runID, sha256 }) => ({
            id,
            path,
            runID,
            sha256,
          })
        ),
        referenceBindings: rubric.referenceBindings.map(
          ({ caseName, label, observedBackend, criterion, referenceID }) => ({
            caseName,
            label,
            observedBackend,
            criterion,
            referenceID,
          })
        ),
      }
    : null
  const frozenQuestionsBody = frozenRubric
    ? canonicalQuestions(frozenRubric.questions)
    : null
  if (
    typeof crypto === 'undefined' ||
    typeof crypto.subtle?.digest !== 'function'
  )
    return invalid('Native SHA-256 digest capability is unavailable')
  const originalHashes = new WeakMap()
  function originalHash(buffer) {
    let pending = originalHashes.get(buffer)
    if (!pending) {
      pending = crypto.subtle
        .digest(
          'SHA-256',
          new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
        )
        .then((value) =>
          Array.from(new Uint8Array(value), (byte) =>
            byte.toString(16).padStart(2, '0')
          ).join('')
        )
      originalHashes.set(buffer, pending)
    }
    return pending
  }
  let hostFS = null
  report.manifest.selectedCases = [...selected]
  let base, context, originalURL, originalPages
  try {
    if (typeof baseURL !== 'string' || baseURL.length > 2048)
      throw Error('baseURL must be a bounded HTTP(S) URL')
    base = new URL(baseURL)
    if (
      !['http:', 'https:'].includes(base.protocol) ||
      base.username ||
      base.password
    )
      throw Error('baseURL must be HTTP(S) without credentials')
    base.pathname = '/'
    base.search = ''
    base.hash = ''
    if (!page || page.isClosed()) throw Error('caller page must be open')
    context = page.context()
    originalURL = page.url()
    originalPages = context.pages()
    if (captureDirectory !== undefined) {
      if (
        typeof captureDirectory !== 'string' ||
        !captureDirectory.startsWith('/') ||
        captureDirectory.length > 2048 ||
        /[\0\r\n]/.test(captureDirectory)
      )
        throw Error(
          'captureDirectory must be a bounded absolute existing directory'
        )
    }
  } catch (error) {
    return invalid(text(field(error, 'message') ?? error))
  }
  const owned = new Set()
  const acquisitions = new Set(),
    pageOwners = new WeakMap(),
    rawObjects = new WeakMap(),
    rowOwners = new WeakMap()
  const phaseExpectations = new WeakMap()
  const controlExpectations = new WeakMap()
  const documentAcquisition = new WeakMap()
  const heldDocuments = new WeakMap()
  const cleanupMs = Math.min(timeoutMs, 5000)
  let activeCase = null,
    runFinished = false,
    stopReason = null
  report.caseCoverage = {
    selectedCaseIds: [...selected],
    startedCaseIds: [],
    finishedCaseIds: [],
    remainingCaseIds: [...selected],
    unstartedCaseIds: [...selected],
  }
  const runID =
    Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
  const referenceFiles = new Map()
  const retirementAttempts = new WeakMap()
  const referenceBindings = new Map(
    frozenRubric?.referenceBindings.map((binding) => [
      referenceBindingKey(binding),
      binding.referenceID,
    ]) ?? []
  )
  async function verifyHostFile(
    path,
    sha256,
    limit,
    expected = null,
    png = true
  ) {
    const readStartedAt = Date.now()
    const canonical = await hostFS.realpath(path)
    const handle = await hostFS.open(path, 'r')
    let info
    let bytes
    try {
      info = await handle.stat()
      if (!info.isFile() || info.size <= 0 || info.size > limit)
        throw Error('Original evidence file is not bounded and nonempty')
      bytes = await handle.readFile()
      const after = await handle.stat()
      if (
        after.dev !== info.dev ||
        after.ino !== info.ino ||
        after.size !== info.size ||
        after.mtimeMs !== info.mtimeMs ||
        after.ctimeMs !== info.ctimeMs ||
        after.size !== bytes.length ||
        bytes.length > limit ||
        (await originalHash(bytes)) !== sha256 ||
        (png &&
          !bytes
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
      )
        throw Error(
          'Original evidence bytes differ from the registered SHA-256'
        )
    } finally {
      await handle.close()
    }
    const currentPath = await hostFS.realpath(path)
    const current = await hostFS.stat(path)
    if (
      currentPath !== canonical ||
      current.dev !== info.dev ||
      current.ino !== info.ino ||
      current.size !== info.size ||
      current.mtimeMs !== info.mtimeMs ||
      current.ctimeMs !== info.ctimeMs ||
      (expected &&
        (canonical !== expected.path ||
          info.dev !== expected.dev ||
          info.ino !== expected.ino ||
          (expected.verification &&
            ['size', 'mtimeMs', 'ctimeMs'].some(
              (key) => info[key] !== expected.verification[key]
            ))))
    )
      throw Error('Original evidence path or physical identity changed')
    return {
      path: canonical,
      dev: info.dev,
      ino: info.ino,
      bytes,
      verification: {
        path: canonical,
        dev: info.dev,
        ino: info.ino,
        sha256,
        size: info.size,
        mtimeMs: info.mtimeMs,
        ctimeMs: info.ctimeMs,
        readStartedAt,
        verifiedAt: Date.now(),
      },
    }
  }
  if (frozenRubric) {
    try {
      const digest = await bounded(
        () => originalHash(new TextEncoder().encode(frozenQuestionsBody)),
        'sealing frozen visual question definitions before capture',
        { record: null, limitMs: timeoutMs, reportError: false }
      )
      if (digest !== frozenRubric.questionsSHA256)
        return invalid('Frozen visual questions do not match questionsSHA256')
      const { id, questions, referenceOriginals, referenceBindings } =
        frozenRubric
      const overall = await bounded(
        () =>
          originalHash(
            new TextEncoder().encode(
              canonicalJSON({
                id,
                questions,
                referenceOriginals,
                referenceBindings,
              })
            )
          ),
        'sealing complete frozen visual rubric before capture',
        { record: null, limitMs: timeoutMs, reportError: false }
      )
      if (overall !== frozenRubric.sha256)
        return invalid('Complete frozen visual rubric does not match sha256')
    } catch (error) {
      return invalid(
        'Cannot seal complete frozen visual rubric: ' + message(error)
      )
    }
  }
  if (frozenRubric && options.adjudicateOriginals) {
    try {
      hostFS = await import('node:fs/promises')
      await bounded(
        async () => {
          for (const reference of frozenRubric.referenceOriginals) {
            if (reference.runID === runID)
              throw Error(
                'A visual reference must identify an independent source run'
              )
            const file = await verifyHostFile(
              reference.path,
              reference.sha256,
              8 * 1024 * 1024
            )
            referenceFiles.set(reference.id, {
              path: file.path,
              dev: file.dev,
              ino: file.ino,
              verification: file.verification,
              contentSHA256: reference.sha256,
              content: {
                type: 'image',
                data: file.bytes.toString('base64'),
                mimeType: 'image/png',
              },
            })
          }
        },
        'sealing independent visual reference originals before capture',
        { record: null, limitMs: timeoutMs, reportError: false }
      )
    } catch (error) {
      return invalid(
        'Cannot seal independent visual reference packet: ' + message(error)
      )
    }
  }
  let captureBytes = 0,
    hdrURL = null,
    sequence = 0
  const maxEvidence = 64 * 1024 * 1024
  function field(value, key) {
    try {
      return value == null ? undefined : value[key]
    } catch {
      return undefined
    }
  }
  function text(value, fallback = '[unprintable reason]', limit = 12000) {
    try {
      return String(value).slice(0, limit)
    } catch {
      return fallback
    }
  }
  function message(error) {
    return text(field(error, 'stack') ?? error)
  }
  function errorFact(error) {
    const type = error === null ? 'null' : typeof error
    return {
      type,
      value:
        error === null ||
        [
          'undefined',
          'boolean',
          'number',
          'string',
          'bigint',
          'symbol',
        ].includes(type)
          ? type === 'undefined'
            ? '[undefined]'
            : text(error)
          : null,
      reason: plain(error),
      name: field(error, 'name') == null ? null : text(field(error, 'name')),
      message: text(field(error, 'message') ?? error),
      stack: field(error, 'stack') == null ? null : text(field(error, 'stack')),
      code: field(error, 'code') == null ? null : text(field(error, 'code')),
      cause:
        field(error, 'cause') === undefined
          ? null
          : {
              type:
                field(error, 'cause') === null
                  ? 'null'
                  : typeof field(error, 'cause'),
              message: message(field(error, 'cause')),
              reason: plain(field(error, 'cause')),
            },
    }
  }
  function operationError(code, label, ...reasons) {
    const error = new Error(label)
    error.code = code
    if (reasons.length) error.cause = reasons[0]
    return error
  }
  function plain(value, seen = new Set()) {
    if (
      value === null ||
      typeof value === 'boolean' ||
      typeof value === 'string'
    )
      return value
    if (typeof value === 'number') return Number.isFinite(value) ? value : null
    if (!value || typeof value !== 'object' || seen.has(value)) return null
    seen.add(value)
    try {
      if (Array.isArray(value)) return value.map((entry) => plain(entry, seen))
      const prototype = Object.getPrototypeOf(value)
      if (prototype !== Object.prototype && prototype !== null) return null
      return Object.fromEntries(
        Object.keys(value).map((key) => [key, plain(field(value, key), seen)])
      )
    } catch {
      return null
    } finally {
      seen.delete(value)
    }
  }
  function rememberError(record, stage, error) {
    if (!record || record.finalized) return
    record.recordedReasons ??= new Set()
    if (record.recordedReasons.has(error)) return
    record.recordedReasons.add(error)
    record.row.status = 'failed'
    if (!record.hasFirstReason) {
      record.hasFirstReason = true
      record.firstReason = error
      record.row.firstError = errorFact(error)
      report.firstError ??= record.row.firstError
    }
    const receipt = { stage, error: message(error), fact: errorFact(error) }
    record.row.errors.push(receipt)
    report.errors.push({ case: record.row.name, ...receipt })
    report.failures.push({ case: record.row.name, ...receipt })
  }
  async function publishCheckpoint(stage, row = null, ...errors) {
    const record = rowOwners.get(row)
    const fact = {
      schemaVersion: 1,
      stage,
      caseName: row?.name ?? null,
      framework: 'next',
      preference: actualBackend,
    }
    if (row)
      fact.outcome = plain({
        name: row.name,
        status: row.status,
        checks: row.checks.length,
        failedChecks: row.checks.filter((value) => value.passed === false)
          .length,
        captures: report.captures
          .filter((value) => value.case === row.name)
          .map(({ label, path, kind }) => ({ label, path, kind })),
        originalCount: report.originals.filter(
          (value) => value.case === row.name
        ).length,
        firstError: row.firstError ?? null,
        firstConsoleError: row.browser?.firstConsoleError ?? null,
        firstRequestFailure: row.browser?.firstRequestFailure ?? null,
        firstHTTPError: row.browser?.firstHTTPError ?? null,
        ownership: row.ownership ?? null,
        sdkRetirement: row.sdkRetirement ?? null,
      })
    if (errors.length) fact.error = errorFact(errors[0])
    if (options.onCheckpoint)
      try {
        await bounded(
          () => options.onCheckpoint(checkpointMetadata(fact)),
          'checkpoint ' + stage,
          {
            cleanup: true,
            record: null,
          }
        )
      } catch (error) {
        rememberError(record, 'checkpoint ' + stage, error)
        if (!record) {
          const receipt = {
            case: 'qualification',
            stage: 'checkpoint ' + stage,
            error: message(error),
            fact: errorFact(error),
          }
          report.errors.push(receipt)
          report.failures.push(receipt)
        }
        stopReason ??= operationError(
          'checkpoint-failed',
          'Checkpoint persistence failed',
          error
        )
      }
  }
  function checkpointMetadata(value, depth = 0) {
    if (typeof value === 'string')
      return value
        .replace(/data:[^\s]*/gi, '[data omitted]')
        .replace(/iVBORw0KGgo[A-Za-z0-9+/=]*/g, '[PNG omitted]')
        .slice(0, 4096)
    if (
      value === null ||
      typeof value === 'boolean' ||
      typeof value === 'number'
    )
      return value
    if (!value || typeof value !== 'object' || depth >= 8) return null
    if (Array.isArray(value))
      return value
        .slice(0, 128)
        .map((entry) => checkpointMetadata(entry, depth + 1))
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key]) =>
            !/png|dataurl|originals|scene|canvas|renderer|pixels|buffer|image/i.test(
              key
            )
        )
        .slice(0, 128)
        .map(([key, entry]) => [key, checkpointMetadata(entry, depth + 1)])
    )
  }
  function checkpoint(stage, row = null, ...errors) {
    const record = rowOwners.get(row)
    if (stage === 'case-error' && record) {
      record.errorCheckpoint ??= publishCheckpoint(stage, row, ...errors)
      return record.errorCheckpoint
    }
    return publishCheckpoint(stage, row, ...errors)
  }
  function firstError(record, stage, error) {
    rememberError(record, stage, error)
    return checkpoint('case-error', record?.row ?? null, error)
  }
  function cancelCase(record, error) {
    if (!record || record.cancelled || record.finalized) return
    record.cancelled = true
    record.cancelReason = error
    stopReason ??= error
    void firstError(record, 'interrupted actual operation', error)
    record.rejectInterrupt(error)
  }
  function check(row, name, passed, evidence) {
    const result = { name, passed: Boolean(passed) }
    if (evidence !== undefined) result.evidence = evidence
    row.checks.push(result)
    if (!result.passed) report.failures.push({ case: row.name, ...result })
    if (!result.passed) {
      const record = rowOwners.get(row)
      if (record && !record.hasFirstReason) {
        const error = operationError('actual-check-failed', name)
        record.hasFirstReason = true
        record.firstReason = error
        row.firstError = errorFact(error)
        report.firstError ??= row.firstError
        void checkpoint('case-error', row, error)
      }
    }
    return result.passed
  }
  function inaccessible(row, name, reason) {
    row.checks.push({
      name,
      passed: null,
      evidence: { limitation: reason, status: 'unobservable' },
    })
  }
  function sameProjectedPhase(row, label, before, after) {
    if (
      !Number.isFinite(before?.frame?.shaderTime) ||
      !Number.isFinite(after?.frame?.shaderTime)
    ) {
      inaccessible(
        row,
        label,
        'Actual completed-frame projected shaderTime is null; raw elapsed and requested UI offsets are not substitutes.'
      )
      return
    }
    check(
      row,
      label,
      Math.abs(before.frame.shaderTime - after.frame.shaderTime) <= 1e-6,
      {
        before,
        after,
        quantity: 'actual projected shaderTime; raw elapsed remains unknown',
      }
    )
  }
  async function study(tab) {
    return await tab.evaluate(
      () => window.shadergradientStudy?.observe() ?? null
    )
  }
  async function completed(tab, previous = null) {
    await until(
      tab,
      (previous) => {
        const observation = window.shadergradientStudy?.observe()
        const state = observation?.rendererState,
          frame = observation?.frame
        return (
          observation?.version === 1 &&
          state &&
          ['ready', 'initialized'].includes(state.status) &&
          frame &&
          frame.generation === state.generation &&
          frame.width > 0 &&
          frame.height > 0 &&
          (!previous ||
            frame.generation !== previous.generation ||
            frame.sequence > previous.sequence)
        )
      },
      previous
    )
    return await study(tab)
  }
  async function retainFacade(tab) {
    return await tab.evaluate(() => {
      const facade = window.shadergradientStudy
      if (!facade || facade.observe().version !== 1)
        throw Error('Committed public study facade is unavailable')
      window.__nextStudioRetiredFacade = facade
      return facade.observe()
    })
  }
  async function retiredFacade(tab, row, label) {
    await until(
      tab,
      () =>
        window.__nextStudioRetiredFacade?.observe().retirement.settled === true
    )
    const observation = await tab.evaluate(() =>
      window.__nextStudioRetiredFacade.observe()
    )
    check(
      row,
      label +
        ': original Canvas aggregate retirement acknowledges without failure',
      observation.retirement.requested === true &&
        observation.retirement.settled === true &&
        observation.retirement.failed === false &&
        observation.errors.length === 0,
      observation
    )
    return observation
  }
  async function retireLastOwner(tab, row, reason, cleanup = false) {
    const raw = rawObjects.get(tab) ?? tab
    const record = pageOwners.get(raw) ?? rowOwners.get(row)
    row.sdkRetirement ??= {
      status: 'pending',
      boundary:
        'Same-document final Canvas owner removal, public aggregate acknowledgement, then native-work quiescence before document destruction',
      documents: [],
    }
    const receipt = { reason, status: 'unverified' }
    let resolveSettlement
    const attempt = {
      receipt,
      settled: new Promise((resolve) => {
        resolveSettlement = resolve
      }),
    }
    let expired = false,
      started = false
    const withinWindow = () => {
      if (expired)
        throw operationError(
          'retirement-unverified',
          'Retirement attempt exceeded its bounded same-document observation window'
        )
    }
    row.sdkRetirement.documents.push(receipt)
    const limit = cleanup ? cleanupMs : timeoutMs
    try {
      const previous = retirementAttempts.get(raw)
      if (previous) {
        // The timeout race does not settle the original browser operation.
        // Wait once, under a separate finite bound, then attempt a fresh barrier
        // in the still-owned document. The earlier failed receipt stays failed.
        await bounded(
          () => previous.settled,
          'settling previous same-document retirement before bounded retry',
          { cleanup, record, limitMs: limit }
        )
        if (retirementAttempts.has(raw))
          throw operationError(
            'retirement-unverified',
            'Another retirement operation still owns this document after bounded settlement; destruction is forbidden'
          )
      }
      retirementAttempts.set(raw, attempt)
      // Host progress has its own bound; it must not consume the physical
      // retirement window or its mandatory native-work quiescence interval.
      await checkpoint('last-owner-retirement-observation-started', row)
      await bounded(
        async () => {
          started = true
          try {
            withinWindow()
            const before = await raw.evaluate((barrier) => {
              const native =
                window.__nextStudioNativeQualification?.snapshot() ?? null
              const facade = window.shadergradientStudy
              if (facade) {
                window.__nextStudioRetirementFacades ??= []
                const owners = window.__nextStudioRetirementFacades
                if (!owners.includes(facade)) {
                  if (owners.length === 64)
                    throw Error('Retained Canvas owner bound exceeded')
                  owners.push(facade)
                }
              }
              return {
                href: location.href,
                timeOrigin: performance.timeOrigin,
                native,
                owner: facade?.observe() ?? null,
                scriptsHeld:
                  !!barrier &&
                  performance.timeOrigin === barrier.timeOrigin &&
                  [
                    ...document.querySelectorAll(
                      'script[data-next-studio-ssr-held]'
                    ),
                  ].filter(
                    (script) =>
                      script.getAttribute('data-next-studio-ssr-held') ===
                      barrier.token
                  ).length === barrier.scriptCount &&
                  [
                    ...document.querySelectorAll(
                      'script[data-next-studio-ssr-held]'
                    ),
                  ]
                    .filter(
                      (script) =>
                        script.getAttribute('data-next-studio-ssr-held') ===
                        barrier.token
                    )
                    .every(
                      (script) =>
                        script.type === 'application/x-next-studio-held'
                    ),
              }
            }, heldDocuments.get(raw) ?? null)
            withinWindow()
            receipt.before = before
            if (!before.owner) {
              if (before.native?.contexts.some((value) => value.kind !== '2d'))
                throw Error(
                  'A native renderer was acquired without an observable public Canvas owner'
                )
              if (
                !(
                  before.href === 'about:blank' &&
                  documentAcquisition.get(raw) === 'blank'
                ) &&
                !before.scriptsHeld
              )
                throw operationError(
                  'retirement-unverified',
                  'An owner-free snapshot of a document that can still hydrate is not retirement proof',
                  before
                )
              receipt.acquisitionBoundary = before.scriptsHeld
                ? 'Verified original hydration scripts remain held inert'
                : 'Owned initial about:blank document; no navigation has started'
              withinWindow()
              receipt.status = 'not-acquired'
              return
            }
            const unload = raw.getByRole('button', {
              name: 'Unload renderer',
              exact: true,
            })
            if (!before.owner.retirement.requested) {
              const reachable = await unload.count()
              withinWindow()
              if (reachable) await unload.click({ timeout: limit })
              else
                throw Error(
                  'The live Canvas has no reachable user-visible unload action'
                )
            }
            withinWindow()
            const handle = await raw.waitForFunction(
              () =>
                window.__nextStudioRetirementFacades?.every(
                  (facade) => facade.observe().retirement.settled === true
                ),
              null,
              { timeout: limit, polling: 25 }
            )
            await handle.dispose()
            withinWindow()
            const inspect = () => ({
              href: location.href,
              timeOrigin: performance.timeOrigin,
              native: window.__nextStudioNativeQualification.snapshot(),
              owners: window.__nextStudioRetirementFacades.map((facade) =>
                facade.observe()
              ),
              currentIsRetired: window.__nextStudioRetirementFacades.includes(
                window.shadergradientStudy
              ),
              canvasCount: document.querySelectorAll('canvas').length,
            })
            const acknowledged = await raw.evaluate(inspect)
            withinWindow()
            receipt.acknowledged = acknowledged
            const aggregate =
              acknowledged.owners.length > 0 &&
              acknowledged.owners.every(
                (owner) =>
                  owner.retirement.requested === true &&
                  owner.retirement.settled === true &&
                  owner.retirement.failed === false &&
                  owner.rendererState?.status === 'disposed'
              )
            check(
              row,
              reason +
                ': every retained original Canvas acknowledges aggregate retirement without failure',
              aggregate,
              acknowledged.owners
            )
            await raw.waitForTimeout(350)
            withinWindow()
            const after = await raw.evaluate(inspect)
            withinWindow()
            receipt.after = after
            const work = (value) => [
              value.id,
              value.kind,
              value.draws,
              value.finalDraws,
              value.finalBlits,
              value.acquired,
              value.submits,
              value.disconnectedWork,
              value.lastWork,
            ]
            const quiescent =
              JSON.stringify(acknowledged.native.contexts.map(work)) ===
                JSON.stringify(after.native.contexts.map(work)) &&
              JSON.stringify(acknowledged.native.copies) ===
                JSON.stringify(after.native.copies) &&
              JSON.stringify(acknowledged.owners) ===
                JSON.stringify(after.owners) &&
              before.timeOrigin === acknowledged.timeOrigin &&
              before.timeOrigin === after.timeOrigin &&
              before.href === after.href &&
              acknowledged.currentIsRetired &&
              after.currentIsRetired &&
              acknowledged.canvasCount === 0 &&
              after.canvasCount === 0 &&
              after.native.contexts.every(
                (value) => value.connected !== true
              ) &&
              !after.native.overflow &&
              !after.native.errors.length
            receipt.quiescent = quiescent
            check(
              row,
              reason +
                ': no replacement Canvas, attached canvas or native work after final-owner acknowledgement in the original document',
              quiescent,
              { acknowledged, after }
            )
            if (!aggregate || !quiescent)
              throw operationError(
                'last-owner-retirement-failed',
                reason,
                receipt
              )
            withinWindow()
            receipt.status = 'verified'
          } finally {
            if (retirementAttempts.get(raw) === attempt)
              retirementAttempts.delete(raw)
            resolveSettlement()
          }
        },
        'actual final-owner retirement: ' + reason,
        { cleanup, record, limitMs: limit }
      )
    } catch (error) {
      if (!started && retirementAttempts.get(raw) === attempt) {
        retirementAttempts.delete(raw)
        resolveSettlement()
      }
      expired = true
      receipt.status = 'unverified'
      receipt.error = errorFact(error)
      row.sdkRetirement.status = 'unverified'
      throw error
    }
    row.sdkRetirement.status = row.sdkRetirement.documents.every((value) =>
      ['verified', 'not-acquired'].includes(value.status)
    )
      ? 'verified'
      : 'unverified'
    return receipt
  }
  async function adjudicateOriginals(row, record) {
    const originals = report.originals.filter(
      (value) => value.case === row.name
    )
    const historicalAppearance = ({ label, criterion }) =>
      row.name === 'time-study-shaders-shapes' &&
      label === 'time-cosmic-waterPlane' &&
      criterion === 'rendered-appearance'
    const visualGate =
      'Required appearance and all semantic variants satisfy the frozen visual rubric'
    const requirements = originals.flatMap((original) => {
      const criteria = ['rendered-appearance']
      if (
        (row.name === 'glass-geometries-comparator' &&
          /^(Sphere|Plane|Water)-glass-(on|restored)$/.test(original.label)) ||
        (row.name === 'time-study-shaders-shapes' &&
          (/^time-(defaults|positionMix|cosmic|glass)-(plane|sphere|waterPlane)$/.test(
            original.label
          ) ||
            original.label === 'time-cosmic-waterPlane-midtone'))
      )
        criteria.push('semantic-variant')
      return criteria.map((criterion) => ({
        originalSHA256: original.sha256,
        label: original.label,
        observedBackend: original.observedBackend,
        criterion,
        gatesAcceptance: !historicalAppearance({
          label: original.label,
          criterion,
        }),
      }))
    })
    const request = {
      schemaVersion: 4,
      runID,
      caseName: row.name,
      cellBackend: actualBackend,
      rubric: frozenRubric,
      method: 'judge_batch',
      boundary:
        'Judge original PNGs and independent references. Each requirement binds its observed native backend, which may differ from the cell policy. DOM-only originals are explicitly renderer-unbound (null). Labels, UUID/classes and requested controls are not semantic proof.',
      semanticApplicability:
        'Visible glass-on/restored, all twelve Time variants, and the explicit Cosmic WaterPlane midtone require semantic comparison. Glass-disabled originals require the independently rendered opaque-backdrop appearance comparison and all functional on/off checks; an invisible geometry is not assigned a visually invented identity.',
      requirements,
      originals: originals.map(({ png, ...original }) => ({
        ...original,
        capture:
          report.captures.find(
            (value) =>
              value.sha256 === original.sha256 && value.label === original.label
          ) ?? null,
      })),
    }
    row.visualAdjudication = { status: 'pending', request: plain(request) }
    function pending(reason) {
      inaccessible(row, visualGate, reason)
    }
    function conflict(reason) {
      row.visualAdjudication.status = 'failed'
      throw operationError('image-adjudication-provenance-conflict', reason)
    }
    if (!originals.length || !options.adjudicateOriginals || record.cancelled) {
      pending(
        'Parent must supply the exhaustive original-image judge_batch receipt; missing adjudication is not acceptance.'
      )
      return
    }
    if (
      originals.some(
        (original) =>
          !hashPattern.test(original.sha256) ||
          typeof original.rendererBound !== 'boolean' ||
          (original.rendererBound
            ? !['webgpu', 'webgl2'].includes(original.observedBackend)
            : original.observedBackend !== null ||
              original.kind === 'native-canvas')
      )
    ) {
      pending(
        'One or more originals lack a completed native backend binding or explicit DOM-only null binding.'
      )
      return
    }
    if (
      requirements.some(
        (required) =>
          !referenceBindings.has(
            referenceBindingKey({ ...required, caseName: row.name })
          )
      )
    ) {
      pending(
        'A required exact case/label/observedBackend/criterion reference binding was not frozen before capture.'
      )
      return
    }
    async function verifyEvidence(previous = null) {
      const checks = { originals: [], references: [] }
      row.visualAdjudication.fileChecks ??= {}
      row.visualAdjudication.fileChecks[previous ? 'after' : 'before'] = checks
      return await bounded(
        async () => {
          const currentFiles = new Map()
          for (const original of report.originals) {
            if (!original.path || !hashPattern.test(original.sha256))
              conflict(
                'Every current PNG must retain its original file and capture-time digest'
              )
            const file = await verifyHostFile(
              original.path,
              original.sha256,
              8 * 1024 * 1024,
              previous?.get(original.path) ?? null
            )
            checks.originals.push(file.verification)
            currentFiles.set(original.path, {
              path: file.path,
              dev: file.dev,
              ino: file.ino,
              verification: file.verification,
              contentSHA256: original.sha256,
              content:
                !previous && original.case === row.name
                  ? {
                      type: 'image',
                      data: file.bytes.toString('base64'),
                      mimeType: 'image/png',
                    }
                  : null,
            })
          }
          for (const reference of frozenRubric.referenceOriginals) {
            const file = await verifyHostFile(
              reference.path,
              reference.sha256,
              8 * 1024 * 1024,
              referenceFiles.get(reference.id)
            )
            checks.references.push({ id: reference.id, ...file.verification })
            if (
              [...currentFiles.values()].some(
                (current) =>
                  current.path === file.path ||
                  (current.dev === file.dev && current.ino === file.ino)
              )
            )
              conflict(
                'An independently registered reference now aliases a current-run original'
              )
          }
          return currentFiles
        },
        'revalidating both original PNG sets and physical independence',
        { record, limitMs: timeoutMs }
      )
    }
    // Dispatch immutable bytes from these verified buffers, never live paths.
    const currentFiles = await verifyEvidence()
    request.originalFiles = originals.map((original) => ({
      label: original.label,
      sha256: original.sha256,
      observedBackend: original.observedBackend,
      path: currentFiles.get(original.path).path,
      contentSHA256: original.sha256,
      fileVerification: currentFiles.get(original.path).verification,
      content: currentFiles.get(original.path).content,
    }))
    request.referenceFiles = frozenRubric.referenceOriginals.map(
      (reference) => ({
        id: reference.id,
        runID: reference.runID,
        sha256: reference.sha256,
        path: referenceFiles.get(reference.id).path,
        contentSHA256: reference.sha256,
        fileVerification: referenceFiles.get(reference.id).verification,
        content: referenceFiles.get(reference.id).content,
      })
    )
    // Reports keep provenance metadata; actual embedded invocation bytes live in
    // the wx receipt, rather than duplicating 48 reference images in every row.
    for (const key of ['originalFiles', 'referenceFiles'])
      row.visualAdjudication.request[key] = request[key].map(
        ({ content, ...metadata }) => metadata
      )
    const result = await bounded(
      () => options.adjudicateOriginals(plain(request)),
      'original-image judge_batch adjudication',
      { record, limitMs: timeoutMs }
    )
    row.visualAdjudication.result = plain(result)
    const identity = {
      schemaVersion: 4,
      runID,
      caseName: row.name,
      cellBackend: actualBackend,
      rubricSHA256: frozenRubric.sha256,
      questionsSHA256: frozenRubric.questionsSHA256,
      method: 'judge_batch',
    }
    if (
      !result ||
      Object.keys(identity).some((key) => result[key] === undefined)
    ) {
      pending('The parent adjudication envelope is missing.')
      return
    }
    if (Object.entries(identity).some(([key, value]) => result[key] !== value))
      conflict(
        'The parent adjudication envelope belongs to a different run, cell or rubric'
      )
    const decisions = result.decisions
    if (
      !Array.isArray(decisions) ||
      !result.judgeReceipt?.path ||
      !result.judgeReceipt?.sha256
    ) {
      pending(
        'Exhaustive decisions and a persisted original judge_batch receipt are required.'
      )
      return
    }
    if (
      typeof result.judgeReceipt.path !== 'string' ||
      !result.judgeReceipt.path.startsWith('/') ||
      result.judgeReceipt.path.length > 2048 ||
      /[\0\r\n]/.test(result.judgeReceipt.path) ||
      !hashPattern.test(result.judgeReceipt.sha256)
    )
      conflict('Invalid persisted judge receipt identity')
    const file = await bounded(
      () =>
        verifyHostFile(
          result.judgeReceipt.path,
          result.judgeReceipt.sha256,
          256 * 1024 * 1024,
          null,
          false
        ),
      'binding persisted parent image adjudication',
      { record, limitMs: timeoutMs }
    )
    const receipt = JSON.parse(file.bytes.toString('utf8'))
    if (
      !receipt ||
      Object.entries(identity).some(([key, value]) => receipt[key] !== value) ||
      JSON.stringify(receipt.decisions) !== JSON.stringify(decisions)
    )
      conflict(
        'Persisted adjudication does not match the returned envelope and decisions'
      )
    const batch = receipt.judgeBatch
    if (
      !batch ||
      Array.isArray(batch) ||
      !Array.isArray(batch.items) ||
      !batch.questions ||
      typeof batch.id !== 'string' ||
      !batch.id ||
      batch.status?.id !== batch.id ||
      !Number.isSafeInteger(batch.status?.done) ||
      !Number.isSafeInteger(batch.status?.total) ||
      !Number.isSafeInteger(batch.status?.failed) ||
      batch.status.total <= 0 ||
      batch.status.failed < 0 ||
      batch.status.done !== batch.status.total ||
      batch.status.running !== false ||
      batch.status.total !== batch.items.length
    ) {
      pending(
        'A completed structured judge_batch status, original questions and original drained items are required; an array or judgment echo is not a receipt.'
      )
      return
    }
    if (
      !validQuestions(batch.questions) ||
      canonicalQuestions(batch.questions) !== frozenQuestionsBody
    )
      conflict(
        'Retained judge questions differ from the actual definitions frozen before capture'
      )
    if (
      batch.items.some(
        (item) => !item || typeof item.key !== 'string' || !item.key
      ) ||
      new Set(batch.items.map((item) => item.key)).size !== batch.items.length
    )
      conflict('Judge batch item keys must be real, nonempty and unique')
    const successfulItems = new Map()
    for (const item of batch.items) {
      const observed = item.toolItemState
      const raw = item.result
      if (
        !observed ||
        !raw ||
        typeof raw !== 'object' ||
        Array.isArray(raw) ||
        typeof observed.okType !== 'string' ||
        typeof observed.errorType !== 'string' ||
        !Object.hasOwn(observed, 'error')
      ) {
        pending(
          'Actual raw judge items and observed toolItemState snapshots are required.'
        )
        return
      }
      if (
        !['undefined', 'boolean'].includes(observed.okType) ||
        (observed.okType === 'boolean'
          ? typeof observed.ok !== 'boolean'
          : Object.hasOwn(observed, 'ok')) ||
        (raw.ok !== undefined &&
          (typeof raw.ok !== observed.okType || raw.ok !== observed.ok)) ||
        (observed.errorType === 'undefined'
          ? observed.error !== null
          : typeof observed.error !== observed.errorType) ||
        (raw.error !== undefined &&
          (typeof raw.error !== observed.errorType ||
            canonicalJSON(raw.error) !== canonicalJSON(observed.error)))
      )
        conflict(
          'Observed tool item state conflicts with its retained raw result'
        )
      const hasError = observed.error !== null
      if (observed.okType === 'boolean' && observed.ok && hasError)
        conflict('Actual judge item claims ok while retaining an actual error')
      const hasAnswers =
        raw.answers &&
        typeof raw.answers === 'object' &&
        !Array.isArray(raw.answers) &&
        Object.keys(raw.answers).length > 0
      successfulItems.set(
        item.key,
        observed.okType === 'boolean'
          ? observed.ok && !hasError
          : !!hasAnswers && !hasError
      )
    }
    const itemFailures = batch.items.filter(
      (item) => successfulItems.get(item.key) !== true
    ).length
    if (batch.status.failed !== itemFailures)
      conflict(
        'Judge batch failure status conflicts with its retained original items'
      )
    const matches = (decision, required) =>
      decision?.originalSHA256 === required.originalSHA256 &&
      decision.label === required.label &&
      decision.criterion === required.criterion &&
      decision.observedBackend === required.observedBackend
    if (
      decisions.some(
        (decision) =>
          !requirements.some((required) => matches(decision, required))
      ) ||
      requirements.some(
        (required) =>
          decisions.filter((decision) => matches(decision, required)).length > 1
      )
    )
      conflict(
        'A decision is duplicated, extraneous or bound to the wrong observed image/backend'
      )
    if (
      requirements.some(
        (required) => !decisions.some((decision) => matches(decision, required))
      )
    ) {
      pending('One or more original/backend/criterion decisions are missing.')
      return
    }
    let unresolved = false
    for (const decision of decisions) {
      if (
        decision.referenceID === undefined ||
        decision.referenceSHA256 === undefined ||
        decision.verdict === undefined ||
        decision.reason === undefined
      ) {
        unresolved = true
        continue
      }
      const reference = frozenRubric.referenceOriginals.find(
        (value) => value.id === decision.referenceID
      )
      const intendedReferenceID = referenceBindings.get(
        referenceBindingKey({
          ...decision,
          caseName: row.name,
        })
      )
      if (decision.referenceID !== intendedReferenceID)
        conflict(
          'Decision reference is not the exact frozen case/label/observedBackend/criterion binding'
        )
      if (!reference || reference.sha256 !== decision.referenceSHA256)
        conflict(
          'Decision reference differs from the pre-capture registered reference'
        )
      if (
        !['pass', 'fail', 'unresolved'].includes(decision.verdict) ||
        typeof decision.reason !== 'string' ||
        !decision.reason.trim()
      )
        conflict('Decision verdict or parent annotation is malformed')
      const item = batch.items.find(
        (value) => value.key === decision.judgeItemKey
      )
      const question = batch.questions[decision.criterion]
      if (!item || successfulItems.get(item.key) !== true || !question) {
        unresolved = true
        continue
      }
      const state = item.state
      const binding = {
        ...identity,
        label: decision.label,
        originalSHA256: decision.originalSHA256,
        observedBackend: decision.observedBackend,
        criterion: decision.criterion,
        candidateContentSHA256: decision.originalSHA256,
        referenceContentSHA256: reference.sha256,
        referenceID: reference.id,
        referenceSHA256: reference.sha256,
      }
      if (
        !state ||
        Object.keys(binding).some((key) => state[key] === undefined)
      ) {
        unresolved = true
        continue
      }
      if (Object.entries(binding).some(([key, value]) => state[key] !== value))
        conflict(
          'Original judge state does not join this decision, observed backend, independent reference and rubric'
        )
      const original = originals.find(
        (value) =>
          value.label === decision.label &&
          value.sha256 === decision.originalSHA256 &&
          value.observedBackend === decision.observedBackend
      )
      const candidate = currentFiles.get(original.path)
      const registered = referenceFiles.get(reference.id)
      const images = item.images
      if (!Array.isArray(images) || images.length < 2) {
        unresolved = true
        continue
      }
      const expectedImages = [
        {
          role: 'candidate',
          path: candidate.path,
          sha256: original.sha256,
          content: candidate.content,
          verification: candidate.verification,
        },
        {
          role: 'reference',
          path: registered.path,
          sha256: reference.sha256,
          content: registered.content,
          verification: registered.verification,
        },
      ]
      if (images.length !== 2)
        conflict(
          'Judge requires exactly candidate index 0 and reference index 1'
        )
      for (const [index, expected] of expectedImages.entries()) {
        const image = images[index]
        if (
          image?.role !== expected.role ||
          image.path !== expected.path ||
          image.sha256 !== expected.sha256 ||
          image.contentSHA256 !== expected.sha256 ||
          canonicalJSON(image.fileVerification) !==
            canonicalJSON(expected.verification) ||
          image.content?.type !== 'image' ||
          image.content.mimeType !== 'image/png' ||
          image.content.data !== expected.content.data
        )
          conflict(
            'Ordered judge attachment differs from the verified immutable original PNG bytes'
          )
        const bytes = Buffer.from(image.content.data, 'base64')
        if (
          (await originalHash(bytes)) !== expected.sha256 ||
          bytes.toString('base64') !== image.content.data
        )
          conflict(
            'Embedded judge PNG digest does not join the registered content'
          )
      }
      const answer = item.result.answers?.[decision.criterion]
      if (answer?.type !== undefined && answer.type !== 'choice')
        conflict('Retained judge answer discriminator is not choice')
      const labels = ['pass', 'fail', 'unresolved']
      const probabilities = answer?.probabilities
      if (
        !question.type ||
        question.instructions === undefined ||
        !question.criteria ||
        !answer ||
        answer.type === undefined ||
        answer.choice === undefined ||
        !probabilities ||
        answer.confidence === undefined
      ) {
        unresolved = true
        continue
      }
      if (
        question.type !== 'choice' ||
        typeof question.instructions !== 'string' ||
        !question.instructions.trim() ||
        !labels.every(
          (label) =>
            typeof question.criteria?.[label] === 'string' &&
            question.criteria[label].trim()
        ) ||
        Object.keys(question.criteria).length !== labels.length ||
        !labels.includes(answer.choice) ||
        Object.keys(probabilities).length !== labels.length ||
        !labels.every(
          (label) =>
            Number.isFinite(probabilities[label]) &&
            probabilities[label] >= 0 &&
            probabilities[label] <= 1
        ) ||
        Math.abs(
          labels.reduce((sum, label) => sum + probabilities[label], 0) - 1
        ) > 1e-6 ||
        !Number.isFinite(answer.confidence) ||
        answer.confidence < 0 ||
        answer.confidence > 1
      )
        conflict(
          'Retained answer is not an original typed choice judgment under the required criterion'
        )
      if (answer.choice !== decision.verdict)
        conflict(
          'Claimed decision conflicts with the retained original judge answer'
        )
      if (answer.choice === 'unresolved') unresolved = true
    }
    // The host may have awaited model work. Reopen, rehash and compare both sets
    // again before accepting any receipt, including byte-identical independent PNGs.
    await verifyEvidence(currentFiles)
    row.visualAdjudication.provenance =
      'Parent-supplied actual judge_batch item/question/ordered immutable-content joins under the complete frozen rubric; persisted bytes and both PNG sets revalidated. Model execution itself is not independently authenticated by this helper.'
    if (unresolved || itemFailures) {
      pending(
        'Missing, failed or unresolved original judge items cannot establish visual acceptance.'
      )
    } else {
      row.visualAdjudication.historicalAppearance =
        decisions.filter(historicalAppearance)
      const accepted = decisions.every(
        (decision) =>
          decision.verdict === 'pass' || historicalAppearance(decision)
      )
      row.visualAdjudication.status = accepted ? 'accepted' : 'failed'
      check(row, visualGate, accepted, result)
      if (accepted && row.variantIdentification)
        row.variantIdentification.status =
          'accepted-via-original-image-adjudication'
    }
  }
  async function resumeContinuity(tab, row, label, playName) {
    for (let cycle = 1; cycle <= 2; cycle++) {
      const before = await completed(tab)
      const expectation = phaseExpectations.get(tab)
      if (expectation) {
        expectation.elapsed = null
        expectation.reason =
          'raw elapsed unknown after native playback; projected continuity is observed separately'
      }
      await tab.getByRole('button', { name: playName, exact: true }).click()
      const first = await completed(tab, before.frame)
      const samples = []
      for (let sample = 0; sample < 8; sample++) {
        await tab.waitForTimeout(45)
        samples.push(await completed(tab))
      }
      await pause(tab)
      await settle(tab)
      const after = await completed(tab)
      const known = [before, first, ...samples, after].every((value) =>
        Number.isFinite(value.frame.shaderTime)
      )
      if (!known)
        inaccessible(
          row,
          label + ' cycle ' + cycle + ' projected phase continuity',
          'The completed native material observation has shaderTime=null; no raw elapsed or synthetic phase is substituted.'
        )
      else
        check(
          row,
          label +
            ' cycle ' +
            cycle +
            ': resumed native phase continues rather than resetting',
          [first, ...samples, after].every(
            (value) =>
              value.frame.generation === before.frame.generation &&
              value.frame.shaderTime >= before.frame.shaderTime - 1e-7
          ) &&
            after.frame.shaderTime > before.frame.shaderTime &&
            after.frame.camera.identity === before.frame.camera.identity,
          {
            before,
            firstCompletedAfterResume: first,
            samples,
            after,
            quantity:
              'actual projected shaderTime, with wrapping disabled for this continuity interval; never raw elapsed',
          }
        )
      await quiet(tab, row, label + ' cycle ' + cycle + ' paused')
    }
  }
  async function bounded(operation, label, settings = {}) {
    if (typeof settings === 'number') settings = { limitMs: settings }
    const {
      cleanup = false,
      record = activeCase,
      limitMs = cleanup ? cleanupMs : timeoutMs + 1000,
      onFulfilled,
      reportError = true,
    } = settings
    function interruptedReason() {
      if (record?.cancelled) return record.cancelReason
      return operationError(
        'qualification-aborted',
        'Qualification aborted: ' + label,
        options.signal?.reason
      )
    }
    function beforeStart() {
      if (record?.finalized && !cleanup)
        throw operationError(
          'case-finalized',
          'Late operation after case finalization: ' + label
        )
      if (!cleanup && (record?.cancelled || options.signal?.aborted))
        throw interruptedReason()
    }
    beforeStart()
    if (!cleanup && record?.errorCheckpoint) await record.errorCheckpoint
    let timer, onAbort
    const pending = { label, state: 'pending' }
    const action = Promise.resolve().then(async () => {
      // The error checkpoint completed before any new protocol invocation.
      beforeStart()
      return typeof operation === 'function' ? operation() : operation
    })
    record?.pending.set(action, pending)
    // Observe the original operation, not just its deadline race. Late native
    // results remain owned; actual screenshots are retained even after timeout.
    action.then(
      (value) => {
        pending.state = 'fulfilled'
        record?.pending.delete(action)
        if (onFulfilled)
          try {
            onFulfilled(value)
          } catch (error) {
            if (!record?.finalized)
              void firstError(record, 'retaining actual original', error)
          }
      },
      (error) => {
        pending.state = 'rejected'
        record?.pending.delete(action)
        if (record && record.actionErrors.length < 64)
          record.actionErrors.push({ label, error: errorFact(error) })
      }
    )
    const races = [
      action,
      new Promise((_, reject) => {
        timer = setTimeout(
          () =>
            reject(operationError('operation-timeout', 'Timeout: ' + label)),
          limitMs
        )
      }),
    ]
    if (!cleanup) {
      if (record) races.push(record.interrupted)
      if (options.signal)
        races.push(
          new Promise((_, reject) => {
            onAbort = () => reject(interruptedReason())
            options.signal.addEventListener('abort', onAbort, { once: true })
            if (options.signal.aborted) onAbort()
          })
        )
    }
    try {
      return await Promise.race(races)
    } catch (error) {
      if (!cleanup) {
        if (
          field(error, 'name') === 'TimeoutError' ||
          [
            'operation-timeout',
            'qualification-aborted',
            'actual-page-crash',
            'browser-disconnected',
            'context-closed',
          ].includes(field(error, 'code'))
        )
          cancelCase(record, error)
        if (reportError) await firstError(record, label, error)
      }
      throw error
    } finally {
      clearTimeout(timer)
      if (onAbort) options.signal.removeEventListener('abort', onAbort)
    }
  }
  // Local facades only: never replace methods on Playwright objects/prototypes.
  // Locator construction is synchronous; every transport operation starts lazily
  // under its own bound and forwards the original receiver and arguments.
  function guarded(target, record, kind = 'page') {
    const cache = new Map()
    const factories = new Set(['getByRole', 'locator', 'nth', 'first'])
    const protocols = new Set([
      'setViewportSize',
      'emulateMedia',
      'addInitScript',
      'goto',
      'evaluate',
      'waitForTimeout',
      'waitForFunction',
      'screenshot',
      'selectOption',
      'allTextContents',
      'count',
      'click',
      'press',
      'inputValue',
      'boundingBox',
      'getAttribute',
      'check',
      'uncheck',
      'isChecked',
      'isVisible',
      'isEnabled',
      'isDisabled',
      'waitFor',
      'focus',
      'scrollIntoViewIfNeeded',
      'move',
      'down',
      'up',
      'wheel',
      'dispose',
      'continue',
      'fulfill',
      'fetch',
    ])
    const routes = new Map()
    const proxy = new Proxy(target, {
      get(object, key) {
        if (key === 'then') return undefined
        if (cache.has(key)) return cache.get(key)
        const value = Reflect.get(object, key, object)
        let result
        if (key === 'keyboard' || key === 'mouse')
          result = guarded(value, record, key)
        else if (typeof value !== 'function') return value
        else if (factories.has(key))
          result = (...args) =>
            guarded(Reflect.apply(value, object, args), record, 'locator')
        else if (key === 'route')
          result = (match, handler) => {
            const wrapped = (route, request) => {
              const task = Promise.resolve().then(() =>
                handler(guarded(route, record, 'route'), request)
              )
              record.routeTasks.add(task)
              task.then(
                () => record.routeTasks.delete(task),
                (error) => {
                  record.routeTasks.delete(task)
                  if (!record.finalized)
                    void firstError(record, 'owned route handler', error)
                }
              )
              return task
            }
            routes.set(handler, wrapped)
            return bounded(
              () => Reflect.apply(value, object, [match, wrapped]),
              'owned route registration',
              { record }
            )
          }
        else if (key === 'unroute')
          result = (match, handler) =>
            bounded(
              () =>
                Reflect.apply(value, object, [
                  match,
                  routes.get(handler) ?? handler,
                ]),
              'owned route cleanup',
              { cleanup: true, record }
            )
        else if (protocols.has(key))
          result = async (...args) => {
            if (key === 'goto') {
              await retireLastOwner(
                object,
                record.row,
                'Before document navigation'
              )
              await checkpoint('navigating', record.row)
            }
            const answer = await bounded(
              () => {
                if (key === 'goto')
                  documentAcquisition.set(object, 'navigating')
                return Reflect.apply(value, object, args)
              },
              kind + '.' + key,
              {
                record,
                cleanup: key === 'dispose',
                reportError: !(kind === 'route' && key === 'fulfill'),
                onFulfilled:
                  key === 'waitForFunction'
                    ? (handle) => {
                        if (record.cancelled || record.finalized)
                          void cleanupAction(
                            record,
                            'late actual predicate handle release',
                            () => handle.dispose()
                          )
                      }
                    : undefined,
              }
            )
            return key === 'waitForFunction'
              ? guarded(answer, record, 'handle')
              : answer
          }
        else result = value.bind(object)
        cache.set(key, result)
        return result
      },
    })
    rawObjects.set(proxy, target)
    return proxy
  }
  // Observers forward original receiver, arguments and result. They neither draw
  // nor schedule RAF, acquire an extra texture, await a borrowed frame, or read
  // native pixels. Weak maps contain identities; receipts contain metadata only.
  function installNativeObserver() {
    const q = {
      contexts: [],
      copies: [],
      adapters: [],
      nativeAttemptFailures: [],
      gpuAPI: {
        available: navigator.gpu != null,
        requestAdapterAvailable:
          typeof navigator.gpu?.requestAdapter === 'function',
      },
      errors: [],
      overflow: false,
    }
    const canvasIDs = new WeakMap(),
      contextRows = new WeakMap()
    const textureRows = new WeakMap(),
      viewRows = new WeakMap(),
      encoderRows = new WeakMap(),
      commandRows = new WeakMap()
    let serial = 0
    function id(canvas) {
      if (!canvasIDs.has(canvas)) canvasIDs.set(canvas, ++serial)
      return canvasIDs.get(canvas)
    }
    function append(list, value, cap = 256) {
      if (list.length < cap) list.push(value)
      else q.overflow = true
    }
    function wrap(target, name, factory) {
      if (!target || typeof target[name] !== 'function') return
      try {
        const original = target[name]
        Object.defineProperty(target, name, {
          configurable: true,
          writable: true,
          value: factory(original),
        })
      } catch (error) {
        append(q.errors, 'observer ' + name + ': ' + String(error))
      }
    }
    function canvasRow(canvas, kind) {
      const row = {
        id: id(canvas),
        kind,
        draws: 0,
        finalDraws: 0,
        finalBlits: 0,
        acquired: 0,
        submits: 0,
        width: canvas.width,
        height: canvas.height,
        lastWork: null,
        disconnectedWork: 0,
      }
      Object.defineProperty(row, 'canvas', {
        value: new WeakRef(canvas),
        enumerable: false,
      })
      append(q.contexts, row, 64)
      return row
    }
    function work(row) {
      const canvas = row.canvas.deref()
      row.lastWork = performance.now()
      if (canvas) {
        row.width = canvas.width
        row.height = canvas.height
        if (canvas instanceof HTMLCanvasElement && !canvas.isConnected)
          row.disconnectedWork++
      }
    }
    for (const proto of [
      globalThis.HTMLCanvasElement?.prototype,
      globalThis.OffscreenCanvas?.prototype,
    ]) {
      wrap(
        proto,
        'getContext',
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args)
            if (
              result &&
              !contextRows.has(result) &&
              ['webgl2', 'webgpu', '2d'].includes(args[0])
            )
              contextRows.set(result, canvasRow(this, args[0]))
            return result
          }
      )
    }
    const glp = globalThis.WebGL2RenderingContext?.prototype
    for (const method of [
      'drawArrays',
      'drawElements',
      'drawArraysInstanced',
      'drawElementsInstanced',
      'drawRangeElements',
    ]) {
      wrap(
        glp,
        method,
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args),
              row = contextRows.get(this)
            if (row) {
              row.draws++
              if (this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null)
                row.finalDraws++
              work(row)
            }
            return result
          }
      )
    }
    wrap(
      glp,
      'blitFramebuffer',
      (original) =>
        function (...args) {
          const result = Reflect.apply(original, this, args),
            row = contextRows.get(this)
          if (
            row &&
            this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null
          ) {
            row.finalBlits++
            work(row)
          }
          return result
        }
    )
    wrap(
      globalThis.GPUCanvasContext?.prototype,
      'getCurrentTexture',
      (original) =>
        function (...args) {
          const result = Reflect.apply(original, this, args),
            row = contextRows.get(this)
          if (row) {
            row.acquired++
            textureRows.set(result, row)
          }
          return result
        }
    )
    wrap(
      globalThis.GPUTexture?.prototype,
      'createView',
      (original) =>
        function (...args) {
          const result = Reflect.apply(original, this, args),
            row = textureRows.get(this)
          if (row) viewRows.set(result, row)
          return result
        }
    )
    wrap(
      globalThis.GPUCommandEncoder?.prototype,
      'beginRenderPass',
      (original) =>
        function (...args) {
          const result = Reflect.apply(original, this, args)
          const rows = encoderRows.get(this) ?? new Set()
          for (const attachment of args[0]?.colorAttachments ?? [])
            for (const view of [attachment?.view, attachment?.resolveTarget]) {
              const row = viewRows.get(view)
              if (row) rows.add(row)
            }
          encoderRows.set(this, rows)
          return result
        }
    )
    for (const method of [
      'copyTextureToTexture',
      'copyTextureToBuffer',
      'copyBufferToTexture',
    ]) {
      wrap(
        globalThis.GPUCommandEncoder?.prototype,
        method,
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args),
              rows = encoderRows.get(this) ?? new Set()
            for (const arg of args.slice(0, 2)) {
              const row = textureRows.get(arg?.texture)
              if (row) rows.add(row)
            }
            encoderRows.set(this, rows)
            return result
          }
      )
    }
    wrap(
      globalThis.GPUCommandEncoder?.prototype,
      'finish',
      (original) =>
        function (...args) {
          const result = Reflect.apply(original, this, args)
          commandRows.set(result, encoderRows.get(this) ?? new Set())
          return result
        }
    )
    wrap(
      globalThis.GPUQueue?.prototype,
      'submit',
      (original) =>
        function (...args) {
          // Native sequences used by this app are arrays: never consume an unknown
          // user iterable before forwarding it to the native method.
          const rows = new Set()
          if (Array.isArray(args[0]))
            for (const buffer of args[0])
              for (const row of commandRows.get(buffer) ?? []) rows.add(row)
          const result = Reflect.apply(original, this, args)
          for (const row of rows) {
            row.submits++
            work(row)
          }
          return result
        }
    )
    for (const proto of [
      globalThis.CanvasRenderingContext2D?.prototype,
      globalThis.OffscreenCanvasRenderingContext2D?.prototype,
    ]) {
      wrap(
        proto,
        'drawImage',
        (original) =>
          function (...args) {
            const result = Reflect.apply(original, this, args),
              row = contextRows.get(this),
              source = args[0]
            if (row) {
              row.draws++
              work(row)
              const metadata = {
                target: row.id,
                source:
                  source && typeof source === 'object'
                    ? (canvasIDs.get(source) ?? null)
                    : null,
                args: args
                  .slice(1)
                  .map((value) => (typeof value === 'number' ? value : null)),
                width: this.canvas.width,
                height: this.canvas.height,
                at: performance.now(),
              }
              // Bounded tail, so high-frequency copies cannot grow page memory.
              if (q.copies.length === 32) q.copies.shift()
              q.copies.push(metadata)
            }
            return result
          }
      )
    }
    if (navigator.gpu)
      wrap(
        navigator.gpu,
        'requestAdapter',
        (original) =>
          function (...args) {
            const promise = Reflect.apply(original, this, args)
            Promise.resolve(promise).then(
              (adapter) =>
                append(
                  q.adapters,
                  adapter
                    ? {
                        available: true,
                        fallback: adapter.isFallbackAdapter ?? null,
                        description: adapter.info?.description ?? null,
                      }
                    : { available: false }
                ),
              (error) =>
                append(q.nativeAttemptFailures, {
                  method: 'requestAdapter',
                  message: String(error).slice(0, 4000),
                })
            )
            return promise
          }
      )
    const serialize = (row) => {
      const canvas = row.canvas.deref()
      return {
        ...row,
        connected:
          canvas instanceof HTMLCanvasElement ? canvas.isConnected : null,
      }
    }
    Object.defineProperty(window, '__nextStudioNativeQualification', {
      configurable: true,
      value: {
        snapshot() {
          return {
            contexts: q.contexts.map(serialize),
            copies: q.copies.slice(),
            adapters: q.adapters.slice(),
            nativeAttemptFailures: q.nativeAttemptFailures.slice(),
            gpuAPI: { ...q.gpuAPI },
            errors: q.errors.slice(),
            overflow: q.overflow,
            surfaces: [...document.querySelectorAll('canvas')].map(
              (canvas, index) => ({
                id: canvasIDs.get(canvas) ?? null,
                index,
                width: canvas.width,
                height: canvas.height,
                cssWidth: canvas.getBoundingClientRect().width,
                cssHeight: canvas.getBoundingClientRect().height,
                visible:
                  canvas.getBoundingClientRect().width > 0 &&
                  canvas.getBoundingClientRect().height > 0,
              })
            ),
          }
        },
      },
    })
  }
  async function snapshot(tab) {
    return await tab.evaluate(() => ({
      ...window.__nextStudioNativeQualification.snapshot(),
      study: window.shadergradientStudy?.observe() ?? null,
      publicStatus: [...document.querySelectorAll('[role="status"]')].map(
        (element) => element.textContent ?? ''
      ),
      location: window.location.href,
      controls: (() => {
        const number = (id) => {
          const element = document.getElementById(id)
          if (!element) return null
          const value = Number(element.value)
          return Number.isFinite(value) ? value : null
        }
        const prefix = document.getElementById('time-seek')
          ? 'time'
          : document.getElementById('canvas-seek')
            ? 'canvas'
            : null
        const selected = (id) => document.getElementById(id)?.value ?? null
        const checked = (name) => {
          const input = [
            ...document.querySelectorAll('input[type="checkbox"]'),
          ].find((element) =>
            [...(element.labels ?? [])].some(
              (label) => label.textContent?.replace(/\s+/g, ' ').trim() === name
            )
          )
          return input ? input.checked : null
        }
        const shader = selected('time-shader')
        const loop =
          prefix === 'time'
            ? checked(
                shader === 'defaults' || shader === 'glass'
                  ? 'Seamless loop'
                  : 'Repeat shader time'
              )
            : false
        const range = prefix
          ? checked(
              prefix === 'time'
                ? 'Wrap a time range'
                : 'Limit shader time to a range'
            )
          : false
        const values = Object.fromEntries(
          [...document.querySelectorAll('input[id],select[id]')].map(
            (element) => [
              element.id,
              element.type === 'range' ? Number(element.value) : element.value,
            ]
          )
        )
        const reflection = number('canvas-reflection')
        const material = {
          uSpeed: prefix === 'time' ? number('time-speed') : null,
          uNoiseStrength:
            prefix === 'time'
              ? number('time-strength')
              : prefix
                ? null
                : number('deformation'),
          uNoiseDensity: prefix === 'time' ? number('time-density') : null,
          uFrequency: prefix === 'time' ? number('time-frequency') : null,
          uAmplitude: prefix === 'time' ? number('time-amplitude') : null,
          uLoop: prefix === 'time' && loop !== null ? (loop ? 1 : 0) : null,
          uLoopDuration: prefix === 'time' ? number('time-duration') : null,
          roughness:
            prefix === 'time'
              ? null
              : prefix === 'canvas'
                ? reflection === null
                  ? null
                  : 1 - reflection
                : number('roughness'),
        }
        return {
          study: prefix,
          seek: prefix ? number(prefix + '-seek') : 0,
          loop,
          loopDuration: number('time-duration'),
          range,
          rangeStart: prefix ? number(prefix + '-start') : null,
          rangeEnd: prefix ? number(prefix + '-end') : null,
          values,
          material,
          environment:
            prefix === 'time'
              ? shader === 'glass'
                ? 'ready'
                : 'disabled'
              : prefix === 'canvas'
                ? selected('canvas-light') === 'env'
                  ? 'ready'
                  : 'disabled'
                : 'ready',
          backendPolicy:
            [...document.querySelectorAll('select')].find((element) =>
              [...(element.labels ?? [])].some((label) =>
                label.textContent?.trim().startsWith('Renderer backend')
              )
            )?.value ?? null,
        }
      })(),
    }))
  }
  const nativeCount = (row) =>
    row.kind === 'webgpu'
      ? row.submits
      : row.kind === 'webgl2'
        ? row.draws + row.finalBlits
        : row.draws
  async function until(tab, predicate, arg = null) {
    const handle = await tab.waitForFunction(predicate, arg, {
      timeout: timeoutMs,
      polling: 25,
    })
    await handle.dispose()
  }
  async function makePage(row) {
    const record = rowOwners.get(row)
    // Register ownership before starting acquisition; a deadline cannot erase
    // the original promise or turn a late-created page into caller state.
    const acquisition = {
      caseName: row.name,
      state: 'pending',
      page: null,
      retire: false,
      record,
    }
    acquisitions.add(acquisition)
    record.acquisitions.add(acquisition)
    acquisition.promise = Promise.resolve()
      .then(() => {
        if (record.cancelled || options.signal?.aborted || runFinished)
          throw record.cancelled
            ? record.cancelReason
            : operationError(
                'qualification-aborted',
                'Owned page acquisition interrupted',
                options.signal?.reason
              )
        return context.newPage()
      })
      .then(
        async (created) => {
          acquisition.page = created
          acquisition.state = 'acquired'
          owned.add(created)
          pageOwners.set(created, record)
          record.pages.add(created)
          documentAcquisition.set(created, 'blank')
          if (
            acquisition.retire ||
            record.cancelled ||
            record.finalized ||
            options.signal?.aborted ||
            runFinished
          ) {
            await close(created, row)
            acquisition.state = created.isClosed() ? 'closed' : 'unverified'
            throw record.cancelled
              ? record.cancelReason
              : operationError(
                  'late-page-acquisition',
                  'Late owned page was retired'
                )
          }
          return created
        },
        (error) => {
          acquisition.state = 'rejected'
          acquisition.error = errorFact(error)
          throw error
        }
      )
    acquisition.promise.catch(() => {})
    const raw = await bounded(
      () => acquisition.promise,
      'owned page acquisition',
      { record }
    )
    const tab = guarded(raw, record)
    tab.setDefaultTimeout(timeoutMs)
    tab.setDefaultNavigationTimeout(timeoutMs)
    row.browser ??= {
      pageErrors: [],
      consoleErrors: [],
      warnings: [],
      hdr: [],
      httpErrors: [],
      requestFailures: [],
      consoleErrorCount: 0,
      firstConsoleError: null,
    }
    const expectedError = (value) =>
      !!row.expectedHDRFailure &&
      ((value.includes(row.expectedHDRFailure.url) && /404/.test(value)) ||
        (value.startsWith('Glass Studio could not initialize its scene.') &&
          /404/.test(value)) ||
        (/^Failed to load resource: the server responded with a status of 404/.test(
          value
        ) &&
          row.browser.httpErrors.length > 0 &&
          row.browser.httpErrors.every(
            (response) => response.url === row.expectedHDRFailure.url
          )))
    const listen = (target, event, listener) => {
      target.on(event, listener)
      record.listeners.push([target, event, listener])
    }
    listen(raw, 'crash', () => {
      row.crash ??= { at: Date.now(), source: 'actual owned Page crash event' }
      cancelCase(
        record,
        operationError(
          'actual-page-crash',
          'Actual owned Next Studio page crashed'
        )
      )
    })
    listen(context, 'close', () =>
      cancelCase(
        record,
        operationError(
          'context-closed',
          'Caller context closed during Next Studio qualification'
        )
      )
    )
    const browser = context.browser()
    if (browser)
      listen(browser, 'disconnected', () =>
        cancelCase(
          record,
          operationError(
            'browser-disconnected',
            'Browser disconnected during Next Studio qualification'
          )
        )
      )
    listen(raw, 'pageerror', (error) => {
      const value = message(error)
      if (row.browser.pageErrors.length < 64) row.browser.pageErrors.push(value)
      if (!expectedError(value) && !record.finalized && !record.hasFirstReason)
        void firstError(record, 'actual page exception', error)
    })
    listen(raw, 'console', (entry) => {
      const value = entry.text().slice(0, 4000)
      const type = entry.type()
      const target =
        type === 'error'
          ? row.browser.consoleErrors
          : type === 'warning'
            ? row.browser.warnings
            : null
      if (target && target.length < 64) target.push(value)
      if (type === 'error') {
        row.browser.consoleErrorCount++
        row.browser.firstConsoleError ??= value
        if (
          !expectedError(value) &&
          !record.finalized &&
          !record.hasFirstReason
        )
          void firstError(
            record,
            'actual console error',
            operationError('actual-console-error', value)
          )
      }
    })
    listen(raw, 'requestfailed', (request) => {
      const failure = {
        url: request.url(),
        resourceType: request.resourceType(),
        failure: request.failure()?.errorText ?? null,
      }
      if (row.browser.requestFailures.length < 64)
        row.browser.requestFailures.push(failure)
      if (
        !/(?:ERR_ABORTED|aborted|cancelled|canceled)/i.test(
          failure.failure ?? ''
        )
      ) {
        row.browser.firstRequestFailure ??= failure
        if (!record.finalized && !record.hasFirstReason)
          void firstError(
            record,
            'actual request failure',
            operationError(
              'actual-request-failure',
              failure.url + ': ' + text(failure.failure)
            )
          )
      }
    })
    listen(raw, 'response', (response) => {
      const url = response.url(),
        status = response.status()
      if (/\.hdr(?:[?#]|$)/i.test(url) && row.browser.hdr.length < 32)
        row.browser.hdr.push({ url, status })
      if (status >= 400 && row.browser.httpErrors.length < 64)
        row.browser.httpErrors.push({ url, status })
      if (
        status >= 400 &&
        !(row.expectedHDRFailure?.url === url && status === 404)
      ) {
        row.browser.firstHTTPError ??= { url, status }
        if (!record.finalized && !record.hasFirstReason)
          void firstError(
            record,
            'actual HTTP error',
            operationError('actual-http-error', 'HTTP ' + status + ': ' + url)
          )
      }
    })
    await checkpoint('page-created', row)
    await tab.setViewportSize({ width: 1440, height: 1000 })
    await tab.emulateMedia({ reducedMotion: 'reduce' })
    await tab.addInitScript(installNativeObserver)
    return tab
  }
  async function go(tab, path = '/') {
    phaseExpectations.delete(tab)
    controlExpectations.delete(tab)
    const response = await tab.goto(new URL(path, base).href, {
      waitUntil: 'domcontentloaded',
    })
    if (!response?.ok())
      throw Error('Navigation failed: ' + path + ' HTTP ' + response?.status())
  }
  async function choose(tab, preference) {
    const select = tab.getByRole('combobox', { name: 'Renderer backend' })
    if ((await select.inputValue()) === preference) return
    await tab.evaluate(() => {
      window.__nextStudioPolicyFacade = window.shadergradientStudy
      const facade = window.shadergradientStudy
      if (facade) {
        window.__nextStudioRetirementFacades ??= []
        const owners = window.__nextStudioRetirementFacades
        if (!owners.includes(facade)) {
          if (owners.length === 64)
            throw Error('Retained Canvas owner bound exceeded')
          owners.push(facade)
        }
      }
    })
    phaseExpectations.delete(tab)
    await select.selectOption(preference)
    await until(
      tab,
      () =>
        window.shadergradientStudy &&
        window.shadergradientStudy !== window.__nextStudioPolicyFacade &&
        window.shadergradientStudy.observe().version === 1
    )
  }
  function literalProjectedPhase(tab, receipt) {
    let expected = phaseExpectations.get(tab)
    if (!expected || expected.location !== receipt.location) {
      expected = {
        location: receipt.location,
        elapsed: receipt.controls.seek,
        reason: 'current declarative seek at fresh document/backend generation',
      }
      phaseExpectations.set(tab, expected)
    }
    const controls = receipt.controls
    let projected = expected.elapsed
    if (Number.isFinite(projected)) {
      if (controls.loop && controls.loopDuration > 0)
        projected =
          ((projected % controls.loopDuration) + controls.loopDuration) %
          controls.loopDuration
      else if (
        controls.range &&
        Number.isFinite(controls.rangeStart) &&
        Number.isFinite(controls.rangeEnd) &&
        controls.rangeEnd > controls.rangeStart
      ) {
        const width = controls.rangeEnd - controls.rangeStart
        projected =
          controls.rangeStart + (((projected % width) + width) % width)
      }
    }
    return {
      literalSeek: controls.seek,
      elapsed: expected.elapsed,
      projected,
      reason: expected.reason,
      contract:
        'RENDERING-CONTRACT time semantics: loop modulo, else offset-origin range; speed is not an elapsed multiplier',
    }
  }
  function rememberControl(tab, receipt, key, value) {
    let expected = controlExpectations.get(tab)
    if (!expected || expected.location !== receipt.location) {
      expected = { location: receipt.location, values: {} }
      controlExpectations.set(tab, expected)
    }
    expected.values[key] = value
  }
  function requestedSemantics(tab, receipt) {
    const expected = controlExpectations.get(tab)
    const controls = receipt.controls
    const frame = receipt.study?.frame
    const missing = [],
      mismatches = []
    const expectedValues =
      expected?.location === receipt.location ? { ...expected.values } : {}
    for (const [key, value] of Object.entries(expectedValues)) {
      const actual =
        key === 'loop' || key === 'range' ? controls[key] : controls.values[key]
      if (actual !== value)
        mismatches.push({ field: 'control.' + key, expected: value, actual })
    }
    if (frame) {
      if (!frame.material || !frame.environment)
        throw operationError(
          'study-observation-schema',
          'Frozen completed-frame material/environment scalar observations are absent',
          receipt.study
        )
      for (const [key, value] of Object.entries(controls.material)) {
        if (!Number.isFinite(value)) continue
        const actual = frame.material[key]
        if (actual === null) missing.push('material.' + key)
        else if (!Number.isFinite(actual) || Math.abs(actual - value) > 1e-6)
          mismatches.push({ field: 'material.' + key, expected: value, actual })
      }
      for (const key of ['identity', 'geometryIdentity'])
        if (typeof frame.material[key] !== 'string' || !frame.material[key])
          mismatches.push({
            field: 'material.' + key,
            expected: 'actual attached identity',
            actual: frame.material[key],
          })
      const environment = frame.environment
      if (
        environment.status !== controls.environment ||
        (controls.environment === 'ready'
          ? typeof environment.textureIdentity !== 'string' ||
            !environment.textureIdentity
          : environment.textureIdentity !== null)
      )
        mismatches.push({
          field: 'environment',
          expected: controls.environment,
          actual: environment,
        })
    }
    return {
      expected: {
        values: expectedValues,
        material: controls.material,
        environment: controls.environment,
      },
      missing,
      mismatches,
    }
  }
  function semanticEvidence(row, label, receipt) {
    check(
      row,
      label +
        ': literal controls match observable completed material slots and environment',
      receipt.semanticJoin.mismatches.length === 0,
      {
        ...receipt.semanticJoin,
        material: receipt.study.frame.material,
        environment: receipt.study.frame.environment,
      }
    )
    if (receipt.semanticJoin.missing.length)
      inaccessible(
        row,
        label + ': unavailable actual material scalar observations',
        'Actual completed material slots are null: ' +
          receipt.semanticJoin.missing.join(', ')
      )
  }
  // Readiness is one atomic UI/native/committed-frame receipt. A previous frame
  // is supplied only for an action that actually changed a control; no-op
  // selections do not owe a new render. Rest means exact frame/camera/native
  // work stability, not a tolerance, a longer sleep, or a retried screenshot.
  async function currentOutput(
    tab,
    {
      expected = null,
      previous = null,
      stableMs = 0,
      materialChangedFrom = null,
      geometryType = null,
      cameraTarget = null,
      resizedFrom = null,
    } = {}
  ) {
    const deadline = Date.now() + timeoutMs
    let stableKey = null,
      stableSince = null,
      latest = null
    for (;;) {
      latest = await snapshot(tab)
      const observation = latest.study
      const state = observation?.rendererState
      const frame = observation?.frame
      const phaseExpectation = literalProjectedPhase(tab, latest)
      const phaseMatches =
        phaseExpectation.projected === null ||
        (Number.isFinite(frame?.shaderTime) &&
          Math.abs(frame.shaderTime - phaseExpectation.projected) <= 1e-6)
      latest.phaseExpectation = phaseExpectation
      latest.semanticJoin = requestedSemantics(tab, latest)
      if (
        latest.errors.length ||
        latest.overflow ||
        observation?.errors?.length ||
        ['error', 'unsupported', 'lost'].includes(state?.status)
      )
        throw operationError(
          'native-output-error',
          'Actual native output or its observation reported an error',
          latest
        )
      const visible = latest.surfaces
        .filter(
          (surface) =>
            surface.visible && surface.width > 16 && surface.height > 16
        )
        .sort((a, b) => b.cssWidth * b.cssHeight - a.cssWidth * a.cssHeight)[0]
      const copy = latest.copies
        .filter((value) => value.target === visible?.id)
        .slice(-1)[0]
      const physical = latest.contexts.find(
        (native) =>
          native.kind === state?.backend &&
          (native.id === visible?.id || native.id === copy?.source) &&
          (native.kind === 'webgpu'
            ? native.acquired > 0 && native.submits > 0
            : native.kind === 'webgl2' &&
              native.draws > 0 &&
              native.finalDraws + native.finalBlits > 0)
      )
      const publicReady = latest.publicStatus.some((status) => {
        const dimensions = /final output (\d+) × (\d+)/.exec(status)
        return (
          dimensions &&
          Number(dimensions[1]) === visible?.width &&
          Number(dimensions[2]) === visible?.height
        )
      })
      const pose = frame?.camera
      const matchesTarget =
        !cameraTarget ||
        (pose?.identity === cameraTarget.identity &&
          ['x', 'y', 'z', 'zoom', 'fov'].every(
            (key) =>
              Number.isFinite(pose[key]) &&
              Math.abs(pose[key] - cameraTarget[key]) < 0.001
          ))
      const matchesResize =
        !resizedFrom ||
        (visible?.id === resizedFrom.id &&
          visible.cssWidth !== resizedFrom.cssWidth &&
          visible.width !== resizedFrom.width)
      const readyNow =
        observation?.version === 1 &&
        ['ready', 'initialized'].includes(state?.status) &&
        (!expected || state.backend === expected) &&
        ['auto', 'webgl2'].includes(latest.controls.backendPolicy) &&
        state.backend ===
          (latest.controls.backendPolicy === 'auto'
            ? expectedAutoBackend
            : 'webgl2') &&
        frame &&
        frame.generation === state.generation &&
        frame.width === visible?.width &&
        frame.height === visible?.height &&
        !observation.retirement.requested &&
        physical &&
        publicReady &&
        phaseMatches &&
        latest.semanticJoin.mismatches.length === 0 &&
        matchesTarget &&
        matchesResize &&
        (!geometryType || frame.material.geometryType === geometryType) &&
        (!materialChangedFrom ||
          frame.material.identity !== materialChangedFrom) &&
        (!previous ||
          frame.generation !== previous.generation ||
          frame.sequence > previous.sequence)
      if (readyNow) {
        const key = JSON.stringify({
          state,
          frame,
          commit: observation.sceneCommit,
          surfaces: latest.surfaces,
          work: latest.contexts.map((native) => [
            native.id,
            native.kind,
            nativeCount(native),
          ]),
        })
        if (key !== stableKey) {
          stableKey = key
          stableSince = Date.now()
        }
        if (Date.now() - stableSince >= stableMs) return latest
      } else {
        stableKey = null
        stableSince = null
      }
      const remaining = deadline - Date.now()
      if (remaining <= 0)
        throw operationError(
          'native-output-unsettled',
          'Timed out waiting for literal requested projected phase, current public/native output and exact camera rest',
          {
            expected,
            previous,
            materialChangedFrom,
            geometryType,
            cameraTarget,
            resizedFrom,
            stableMs,
            latest,
          }
        )
      await tab.waitForTimeout(Math.min(25, remaining))
    }
  }
  async function heldAutoOutput(tab, row) {
    const deadline = Date.now() + timeoutMs
    let latest
    for (;;) {
      latest = await snapshot(tab)
      const state = latest.study?.rendererState
      const visible = latest.surfaces
        .filter(
          (surface) =>
            surface.visible && surface.width > 16 && surface.height > 16
        )
        .sort((a, b) => b.cssWidth * b.cssHeight - a.cssWidth * a.cssHeight)[0]
      const copy = latest.copies
        .filter((value) => value.target === visible?.id)
        .slice(-1)[0]
      const physical = latest.contexts.find(
        (native) =>
          native.kind === expectedAutoBackend &&
          (native.id === visible?.id || native.id === copy?.source) &&
          (native.kind === 'webgpu'
            ? native.acquired > 0 && native.submits > 0
            : native.draws > 0 && native.finalDraws + native.finalBlits > 0)
      )
      if (
        latest.errors.length ||
        latest.overflow ||
        latest.study?.errors?.length ||
        ['error', 'unsupported', 'lost'].includes(state?.status)
      )
        throw operationError(
          'held-auto-output-error',
          'The held-HDR auto owner reported an actual native error',
          latest
        )
      if (
        latest.controls.backendPolicy === 'auto' &&
        ['ready', 'initialized'].includes(state?.status) &&
        state.backend === expectedAutoBackend &&
        physical
      ) {
        check(
          row,
          'Held-HDR auto owner matches the declared auto backend through original native final-surface work',
          true,
          {
            expectedAutoBackend,
            native: physical,
            observation: latest,
            sceneReadiness:
              'HDR is held; this proves native backend work, not ready glass output',
          }
        )
        if (report.observedAutoBackends.length < 64)
          report.observedAutoBackends.push({
            case: row.name,
            policy: 'auto',
            actualBackend: state.backend,
            generation: state.generation,
            sequence: latest.study.frame?.sequence ?? null,
            nativeSurface: physical.id,
            sceneReadiness: 'held-hdr-not-ready',
          })
        return latest
      }
      const remaining = deadline - Date.now()
      if (remaining <= 0)
        throw operationError(
          'held-auto-output-unmatched',
          'Held-HDR auto owner did not prove the declared actual auto backend',
          { expectedAutoBackend, latest }
        )
      await tab.waitForTimeout(Math.min(25, remaining))
    }
  }
  async function forceCommonGL(tab) {
    const control = tab.getByRole('combobox', { name: 'Renderer backend' })
    if ((await control.inputValue()) === 'webgl2') return
    await until(tab, () => window.shadergradientStudy?.observe().version === 1)
    await choose(tab, 'webgl2')
  }
  async function ready(
    tab,
    row,
    expected = actualBackend,
    { preservePolicy = false } = {}
  ) {
    if (expected === 'webgl2' && !preservePolicy) await forceCommonGL(tab)
    const evidence = await currentOutput(tab, { expected })
    const observation = evidence.study
    expected ??= observation.rendererState.backend
    semanticEvidence(row, 'Current rendered scene', evidence)
    if (Number.isFinite(evidence.phaseExpectation.projected))
      check(
        row,
        'Actual completed projected time matches the literal requested seek and documented loop/range projection',
        Number.isFinite(observation.frame.shaderTime) &&
          Math.abs(
            observation.frame.shaderTime - evidence.phaseExpectation.projected
          ) <= 1e-6,
        {
          expectation: evidence.phaseExpectation,
          actual: observation.frame.shaderTime,
        }
      )
    const native = evidence.contexts.filter(
      (value) =>
        value.kind === expected &&
        (expected === 'webgpu'
          ? value.acquired > 0 && value.submits > 0
          : value.draws > 0 && value.finalDraws + value.finalBlits > 0)
    )
    const status = evidence.publicStatus
    const metadata = status
      .map((text) => /final output (\d+) × (\d+)/.exec(text))
      .find(Boolean)
    check(
      row,
      'Completed output is supported by actual ' +
        expected +
        ' native final-surface work',
      native.length > 0 &&
        !!metadata &&
        Number(metadata[1]) > 0 &&
        Number(metadata[2]) > 0,
      { native: evidence, publicStatus: status }
    )
    const visible = evidence.surfaces
      .filter((value) => value.visible)
      .sort((a, b) => b.cssWidth * b.cssHeight - a.cssWidth * a.cssHeight)[0]
    const copy = evidence.copies
      .filter((value) => value.target === visible?.id)
      .slice(-1)[0]
    const physical = native.find(
      (value) => value.id === visible?.id || value.id === copy?.source
    )
    check(
      row,
      'Public completed dimensions and backend belong to the current physical visible surface',
      !!visible &&
        !!physical &&
        !!metadata &&
        Number(metadata[1]) === visible.width &&
        Number(metadata[2]) === visible.height,
      {
        visible: visible ?? null,
        nativeSource: physical ?? null,
        completedDimensions: metadata
          ? [Number(metadata[1]), Number(metadata[2])]
          : null,
        copy: copy ?? null,
      }
    )
    check(
      row,
      'Committed public metadata describes the current native completed generation',
      observation.rendererState.backend === expected &&
        observation.frame.generation === observation.rendererState.generation &&
        observation.frame.width === visible?.width &&
        observation.frame.height === visible?.height &&
        observation.errors.length === 0,
      observation
    )
    check(
      row,
      'Observation hooks remain available without overflow',
      !evidence.errors.length && !evidence.overflow,
      evidence.errors
    )
    if (
      evidence.controls.backendPolicy === 'auto' &&
      report.observedAutoBackends.length < 64
    )
      report.observedAutoBackends.push({
        case: row.name,
        policy: 'auto',
        actualBackend: expected,
        generation: observation.frame.generation,
        sequence: observation.frame.sequence,
        nativeSurface: visible?.id ?? null,
      })
    for (const response of row.browser.hdr)
      if (response.status === 200) {
        if (hdrURL && hdrURL !== response.url)
          throw Error('Ambiguous city HDR route: more than one successful URL')
        hdrURL = response.url
      }
    await checkpoint('fixture-booted', row)
    return evidence
  }
  async function openReady(
    tab,
    row,
    path = '/',
    preference = actualBackend === 'webgl2' ? 'webgl2' : 'auto',
    expected = actualBackend
  ) {
    await go(tab, path)
    if (preference === 'webgl2') await forceCommonGL(tab)
    return await ready(tab, row, expected, {
      preservePolicy: preference === 'auto',
    })
  }
  async function pause(tab) {
    const control = tab.getByRole('button', {
      name: 'Pause motion',
      exact: true,
    })
    if (!(await control.count())) return
    const before = await study(tab)
    const generation = before?.rendererState?.generation
    const revision = before?.sceneCommit?.revision
    if (
      !Number.isSafeInteger(generation) ||
      !Number.isSafeInteger(revision) ||
      before.sceneCommit.generation !== generation
    )
      throw operationError(
        'pause-commit-unobservable',
        'Changed pause requires an actual generation-bound inner-scene commit observation'
      )
    await control.click()
    // The DOM button can commit before its native Fiber children. Fence the
    // changed pause on a real completed frame from a newer paused scene commit;
    // unrelated camera/UI commits and an old temporal frame cannot satisfy it.
    await until(
      tab,
      ({ generation, revision }) => {
        const observation = window.shadergradientStudy?.observe()
        const frame = observation?.frame
        const commit = observation?.sceneCommit
        return (
          observation?.rendererState?.generation === generation &&
          commit?.generation === generation &&
          commit.revision > revision &&
          commit.paused === true &&
          frame?.generation === generation &&
          frame.sceneCommitRevision === commit.revision &&
          frame.committedPaused === true
        )
      },
      { generation, revision }
    )
  }
  async function range(tab, name, target) {
    const control = tab.getByRole('slider', {
      name: new RegExp('^' + name + '(?:\\s|$)'),
    })
    const bounds = await control.evaluate((el) => ({
      min: Number(el.min),
      max: Number(el.max),
      step: Number(el.step) || 1,
    }))
    const count = Math.round((target - bounds.min) / bounds.step)
    const initialValue = Number(await control.inputValue())
    if (count < 0 || target > bounds.max || count > 600)
      throw Error('Out-of-bounds keyboard range action: ' + name)
    const controlID = await control.getAttribute('id')
    if (!controlID)
      throw Error('Range control has no public DOM identity: ' + name)
    if (initialValue === target) {
      rememberControl(tab, await snapshot(tab), controlID, target)
      await settle(tab)
      return
    }
    let previous = (await snapshot(tab)).study?.frame ?? null
    await control.press('Home')
    for (let i = 0; i < count; i++) {
      // Fence the final changing key, not an earlier intermediate slider frame.
      if (i === count - 1) previous = (await snapshot(tab)).study?.frame ?? null
      await control.press('ArrowRight', { noWaitAfter: true })
    }
    const value = Number(await control.inputValue())
    if (Math.abs(value - target) > 0.00001)
      throw Error('Keyboard range value mismatch: ' + name + ' = ' + value)
    const receipt = await snapshot(tab)
    rememberControl(tab, receipt, controlID, target)
    if (name === 'Seek elapsed time') {
      phaseExpectations.set(tab, {
        location: receipt.location,
        elapsed: target,
        reason: 'literal changed Seek elapsed time keyboard action',
      })
    }
    await settle(tab, { previous })
  }
  async function settle(tab, options = {}) {
    return await currentOutput(tab, { ...options, stableMs: 250 })
  }
  async function selectSettled(tab, name, target) {
    const control = tab.getByRole('combobox', { name, exact: true })
    const before = await settle(tab)
    const changed = (await control.inputValue()) !== target
    await control.selectOption(target)
    const controlID = await control.getAttribute('id')
    if (!controlID)
      throw Error('Select control has no public DOM identity: ' + name)
    rememberControl(tab, before, controlID, target)
    return await settle(tab, {
      previous: changed ? before.study.frame : null,
      materialChangedFrom:
        changed && ['Shader', 'Geometry'].includes(name)
          ? before.study.frame.material.identity
          : null,
    })
  }
  async function toggleSettled(tab, name, value, semanticKey) {
    const control = tab.getByRole('checkbox', { name, exact: true })
    const before = await settle(tab)
    const changed = (await control.isChecked()) !== value
    if (value) await control.check()
    else await control.uncheck()
    rememberControl(tab, before, semanticKey, value)
    return await settle(tab, {
      previous: changed ? before.study.frame : null,
    })
  }
  async function quiet(tab, row, label) {
    await settle(tab)
    const before = await snapshot(tab)
    const phaseBefore = await completed(tab)
    await tab.waitForTimeout(350)
    const after = await snapshot(tab)
    const phaseAfter = await completed(tab)
    check(
      row,
      label +
        ': completed native generation and frame sequence remain stable while paused',
      phaseBefore.frame.generation === phaseAfter.frame.generation &&
        phaseBefore.frame.sequence === phaseAfter.frame.sequence,
      { before: phaseBefore, after: phaseAfter }
    )
    sameProjectedPhase(
      row,
      label + ': actual projected phase remains stable while paused',
      phaseBefore,
      phaseAfter
    )
    const delta = after.contexts.map((value) => ({
      id: value.id,
      kind: value.kind,
      work:
        nativeCount(value) -
        nativeCount(
          before.contexts.find((old) => old.id === value.id) ?? {
            kind: value.kind,
            draws: 0,
            finalBlits: 0,
            submits: 0,
          }
        ),
    }))
    check(
      row,
      label + ': native render/copy work is stable while paused',
      delta.every((value) => value.work === 0) &&
        before.contexts.length === after.contexts.length,
      delta
    )
    return after
  }
  async function decodePNG(tab, buffer) {
    if (
      !buffer ||
      buffer.length > 8 * 1024 * 1024 ||
      !ArrayBuffer.isView(buffer)
    )
      throw Error('Invalid or oversized screenshot byte view')
    // CLI has Buffer but no imports/require/Node modules. Decode the original
    // screenshot using browser compression primitives, never another canvas,
    // render, borrowed frame, or application pixel readback.
    return await bounded(
      () =>
        tab.evaluate(async (base64) => {
          const bytes = Uint8Array.from(atob(base64), (value) =>
            value.charCodeAt(0)
          )
          if (
            [137, 80, 78, 71, 13, 10, 26, 10].some(
              (value, index) => bytes[index] !== value
            )
          )
            throw Error('Invalid screenshot PNG signature')
          const header = new DataView(bytes.buffer)
          let width,
            height,
            channels,
            offset = 8
          const chunks = []
          while (offset + 12 <= bytes.length) {
            const length = header.getUint32(offset),
              type = String.fromCharCode(
                ...bytes.subarray(offset + 4, offset + 8)
              )
            if (offset + length + 12 > bytes.length)
              throw Error('Truncated PNG')
            if (type === 'IHDR') {
              width = header.getUint32(offset + 8)
              height = header.getUint32(offset + 12)
              const depth = bytes[offset + 16],
                color = bytes[offset + 17],
                interlace = bytes[offset + 20]
              if (
                depth !== 8 ||
                ![2, 6].includes(color) ||
                interlace !== 0 ||
                width * height > 4000000
              )
                throw Error('Unsupported screenshot PNG encoding/dimensions')
              channels = color === 6 ? 4 : 3
            }
            if (type === 'IDAT')
              chunks.push(bytes.subarray(offset + 8, offset + 8 + length))
            offset += length + 12
            if (type === 'IEND') break
          }
          if (!width || !height || !channels) throw Error('Missing PNG header')
          if (typeof DecompressionStream !== 'function')
            throw Error(
              'Screenshot PNG decode capability unavailable: DecompressionStream'
            )
          const stride = width * channels,
            maximum = (stride + 1) * height
          const reader = new Blob(chunks)
            .stream()
            .pipeThrough(new DecompressionStream('deflate'))
            .getReader()
          const raw = new Uint8Array(maximum)
          let position = 0
          try {
            for (;;) {
              const { done, value } = await reader.read()
              if (done) break
              if (position + value.length > maximum)
                throw Error('PNG decompressed beyond IHDR bound')
              raw.set(value, position)
              position += value.length
            }
          } finally {
            await reader.cancel()
          }
          if (position !== maximum) throw Error('Invalid PNG scanlines')
          const pixels = new Uint8Array(stride * height)
          const paeth = (a, b, c) => {
            const p = a + b - c,
              x = Math.abs(p - a),
              y = Math.abs(p - b),
              z = Math.abs(p - c)
            return x <= y && x <= z ? a : y <= z ? b : c
          }
          for (let y = 0; y < height; y++) {
            const filter = raw[y * (stride + 1)]
            if (filter > 4) throw Error('Unknown PNG filter')
            for (let x = 0; x < stride; x++) {
              const index = y * stride + x,
                a = x >= channels ? pixels[index - channels] : 0,
                b = y ? pixels[index - stride] : 0,
                c = y && x >= channels ? pixels[index - stride - channels] : 0
              pixels[index] =
                (raw[y * (stride + 1) + 1 + x] +
                  (filter === 0
                    ? 0
                    : filter === 1
                      ? a
                      : filter === 2
                        ? b
                        : filter === 3
                          ? Math.floor((a + b) / 2)
                          : paeth(a, b, c))) &
                255
            }
          }
          const step = Math.max(1, Math.ceil(Math.max(width, height) / 400))
          const sampledWidth = Math.ceil(width / step),
            sampledHeight = Math.ceil(height / step),
            sampled = new Uint8Array(sampledWidth * sampledHeight * 3)
          for (let y = 0; y < sampledHeight; y++)
            for (let x = 0; x < sampledWidth; x++)
              for (let c = 0; c < 3; c++)
                sampled[(y * sampledWidth + x) * 3 + c] =
                  pixels[(y * step * width + x * step) * channels + c]
          return {
            width: sampledWidth,
            height: sampledHeight,
            sourceWidth: width,
            sourceHeight: height,
            sampleStep: step,
            channels: 3,
            pixels: Array.from(sampled),
          }
        }, Buffer.from(buffer).toString('base64')),
      'bounded screenshot PNG decode'
    )
  }
  async function surface(tab, row, label) {
    const candidate = (await snapshot(tab)).surfaces
      .filter((value) => value.visible && value.width > 16 && value.height > 16)
      .sort((a, b) => b.cssWidth * b.cssHeight - a.cssWidth * a.cssHeight)[0]
    if (!candidate) throw Error('No visible native canvas surface')
    const canvas = tab.locator('canvas').nth(candidate.index)
    // Prepare Playwright's layout/scroll boundary before choosing the frame.
    // Observe one original, without retrying it when the frame has changed.
    await canvas.scrollIntoViewIfNeeded()
    const native = await settle(tab)
    const settled = native.surfaces.find(
      (value) => value.id === candidate.id && value.index === candidate.index
    )
    if (!settled?.visible) throw Error('Native canvas changed before capture')
    const rowNative = native.contexts.find((value) => value.id === candidate.id)
    const copied = native.copies
      .filter((value) => value.target === candidate.id)
      .slice(-1)[0]
    const sourceNative = copied
      ? native.contexts.find((value) => value.id === copied.source)
      : null
    check(
      row,
      label +
        ': screenshot belongs to a native-work surface or observed completed copy',
      !!rowNative &&
        (rowNative.kind === '2d'
          ? !!sourceNative && nativeCount(sourceNative) > 0
          : nativeCount(rowNative) > 0),
      {
        surface: settled,
        context: rowNative ?? null,
        copy: copied ?? null,
        source: sourceNative ?? null,
      }
    )
    if (captureBytes + 8 * 1024 * 1024 > maxEvidence)
      throw Error('Insufficient remaining bounded screenshot evidence capacity')
    const safe = label
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .slice(0, 64)
    const path =
      captureDirectory === undefined
        ? undefined
        : captureDirectory.replace(/\/$/, '') +
          '/next-' +
          actualBackend +
          '-' +
          runID +
          '-' +
          String(++sequence).padStart(3, '0') +
          '-' +
          safe +
          '.png'
    const { buffer, after: observationAfterCapture } = await takeScreenshot(
      canvas,
      row,
      label,
      'native-canvas',
      path,
      {
        type: 'png',
        scale: 'css',
        timeout: timeoutMs,
        ...(path ? { path } : {}),
      },
      {
        observedBackend: native.study.rendererState.backend,
        rendererBound: true,
      },
      () => study(tab)
    )
    if (captureBytes > maxEvidence)
      throw Error('Screenshot evidence exceeds 64 MiB invocation bound')
    const image = await decodePNG(tab, buffer)
    semanticEvidence(row, label, native)
    if (Number.isFinite(native.phaseExpectation.projected))
      check(
        row,
        label +
          ': captured projected phase matches literal requested seek semantics',
        Number.isFinite(observationAfterCapture?.frame?.shaderTime) &&
          Math.abs(
            observationAfterCapture.frame.shaderTime -
              native.phaseExpectation.projected
          ) <= 1e-6,
        {
          expectation: native.phaseExpectation,
          actual: observationAfterCapture?.frame?.shaderTime ?? null,
        }
      )
    const bracketed =
      !!observationAfterCapture?.frame &&
      native.study.frame.generation ===
        observationAfterCapture.frame.generation &&
      native.study.frame.sequence === observationAfterCapture.frame.sequence &&
      JSON.stringify(native.study.frame.camera) ===
        JSON.stringify(observationAfterCapture.frame.camera)
    check(
      row,
      label +
        ': screenshot is bracketed by the same completed native frame and camera',
      bracketed,
      { before: native.study ?? null, after: observationAfterCapture }
    )
    image.frame = native.study.frame
    let min = 255,
      max = 0,
      sum = 0,
      count = 0
    for (let y = Math.floor(image.height * 0.1); y < image.height * 0.9; y += 3)
      for (
        let x = Math.floor(image.width * 0.1);
        x < image.width * 0.9;
        x += 3
      ) {
        const i = (y * image.width + x) * image.channels
        const v =
          (image.pixels[i] + image.pixels[i + 1] + image.pixels[i + 2]) / 3
        min = Math.min(min, v)
        max = Math.max(max, v)
        sum += v
        count++
      }
    check(
      row,
      label + ': actual canvas pixels contain spatial signal',
      max - min > 8,
      {
        width: image.sourceWidth,
        height: image.sourceHeight,
        sampledWidth: image.width,
        sampledHeight: image.height,
        sampleStep: image.sampleStep,
        luminanceMin: min,
        luminanceMax: max,
        luminanceMean: count ? sum / count : null,
      }
    )
    report.captures.push({
      case: row.name,
      label,
      path,
      bytes: buffer.length,
      sha256: await originalHash(buffer),
      width: image.sourceWidth,
      height: image.sourceHeight,
      kind: 'native-canvas',
      nativeSurface: settled,
      metadata: rowNative ?? null,
      completedFrame: bracketed ? native.study.frame : null,
      semanticJoin: native.semanticJoin,
      actualBackend: native.study.rendererState.backend,
      phaseExpectation: native.phaseExpectation,
      pixelSampleStep: image.sampleStep,
      rubric: 'studio-native-visual-rubric-v1',
    })
    return image
  }
  function compare(a, b) {
    if (a.width !== b.width || a.height !== b.height)
      return { comparable: false, mean: null, changedFraction: null }
    let sum = 0,
      changed = 0,
      count = 0
    // Exclude the outermost 10%: controls/DOM are never in this screenshot.
    for (let y = Math.floor(a.height * 0.1); y < a.height * 0.9; y += 2)
      for (let x = Math.floor(a.width * 0.1); x < a.width * 0.9; x += 2) {
        const ai = (y * a.width + x) * a.channels,
          bi = (y * b.width + x) * b.channels
        let diff = 0
        for (let c = 0; c < 3; c++)
          diff += Math.abs(a.pixels[ai + c] - b.pixels[bi + c])
        diff /= 3
        sum += diff
        if (diff > 3) changed++
        count++
      }
    return {
      comparable: true,
      mean: sum / count,
      changedFraction: changed / count,
    }
  }
  function different(row, label, a, b) {
    const delta = compare(a, b)
    check(
      row,
      label + ' causally changes native pixels',
      delta.comparable && delta.mean > 0.15 && delta.changedFraction > 0.005,
      delta
    )
  }
  function same(row, label, a, b) {
    const delta = compare(a, b)
    check(
      row,
      label + ' preserves native pixels',
      delta.comparable && delta.mean <= 0.35 && delta.changedFraction <= 0.02,
      delta
    )
  }
  async function captureEdit(tab, row, label, action, before) {
    const prior = before ?? (await surface(tab, row, label + '-before'))
    await action()
    await settle(tab, { previous: prior.frame })
    const next = await surface(tab, row, label)
    different(row, label, prior, next)
    return next
  }
  async function assertSameIdentity(tab, row, before, label) {
    const after = await snapshot(tab)
    check(
      row,
      label + ': no renderer/canvas remount',
      JSON.stringify(before.contexts.map((v) => [v.id, v.kind])) ===
        JSON.stringify(after.contexts.map((v) => [v.id, v.kind])),
      {
        before: before.contexts.map((v) => [v.id, v.kind]),
        after: after.contexts.map((v) => [v.id, v.kind]),
      }
    )
    check(
      row,
      label + ': public native generation and camera identity do not remount',
      !!before.study?.frame &&
        !!after.study?.frame &&
        before.study.frame.generation === after.study.frame.generation &&
        before.study.frame.camera.identity ===
          after.study.frame.camera.identity,
      { before: before.study ?? null, after: after.study ?? null }
    )
  }
  async function requireHDR(row) {
    if (hdrURL) return hdrURL
    const tab = await makePage(row)
    try {
      await openReady(tab, row)
      await until(tab, () =>
        performance
          .getEntriesByType('resource')
          .some((value) => /\.hdr(?:[?#]|$)/i.test(value.name))
      )
      const urls = await tab.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .filter((value) => /\.hdr(?:[?#]|$)/i.test(value.name))
          .map((value) => value.name)
      )
      const unique = [...new Set(urls)]
      if (unique.length !== 1)
        throw Error('Cannot determine one exact observed city HDR URL')
      hdrURL = unique[0]
      row.hdrDiscovery = {
        url: hdrURL,
        boundary: 'actual original network request in independently owned page',
      }
    } catch (error) {
      await firstError(rowOwners.get(row), 'actual HDR discovery', error)
      throw error
    } finally {
      await close(tab, row)
    }
    return hdrURL
  }
  async function close(tab, row) {
    const raw = rawObjects.get(tab) ?? tab
    if (!raw || !owned.has(raw)) return
    const record = pageOwners.get(raw) ?? rowOwners.get(row)
    if (record?.errorCheckpoint) await record.errorCheckpoint
    const markClosed = () => {
      if (!raw.isClosed()) return false
      owned.delete(raw)
      for (const acquisition of record?.acquisitions ?? [])
        if (acquisition.page === raw) acquisition.state = 'closed'
      return true
    }
    if (markClosed()) {
      if (record) {
        record.unverified = true
        row.sdkRetirement ??= { status: 'unverified', documents: [] }
        row.sdkRetirement.status = 'unverified'
        await firstError(
          record,
          'unexpected owned document destruction',
          operationError(
            'retirement-unverified',
            'Owned page was destroyed before its final Canvas acknowledgement could be observed'
          )
        )
      }
      return
    }
    try {
      const retirement = await retireLastOwner(
        raw,
        row,
        'Before owned page closure',
        true
      )
      record.pageRetirements.set(raw, retirement)
    } catch (error) {
      if (record) {
        record.unverified = true
        await firstError(
          record,
          'actual last Canvas retirement before closure',
          error
        )
      }
      stopReason ??= operationError(
        'retirement-unverified',
        'Last Canvas retirement was not verified before page closure',
        error
      )
      // Keep the page owned and available to the existing bounded same-document
      // cleanup retries. Destruction is never a substitute for acknowledgement.
      return
    }
    try {
      await checkpoint('page-close-started', row)
      await bounded(
        () => raw.close({ runBeforeUnload: false }),
        'owned page cleanup',
        {
          cleanup: true,
          record,
          onFulfilled: markClosed,
        }
      )
      if (!markClosed())
        throw operationError(
          'cleanup-unverified',
          'Owned page close returned without a closed page'
        )
    } catch (error) {
      if (record) {
        record.unverified ||= !markClosed()
        await firstError(record, 'cleanup', error)
      }
      stopReason ??= operationError(
        'cleanup-unverified',
        'Owned page closure is unverified',
        error
      )
    }
  }
  async function cleanupAction(record, label, operation) {
    try {
      await bounded(operation, label, { cleanup: true, record })
    } catch (error) {
      record.unverified = true
      await firstError(record, label, error)
      stopReason ??= operationError(
        'cleanup-unverified',
        'Owned cleanup is unverified: ' + label,
        error
      )
    }
  }
  async function takeScreenshot(
    target,
    row,
    label,
    kind,
    path,
    screenshotOptions,
    observation = { observedBackend: null, rendererBound: false },
    observeAfter
  ) {
    const raw = rawObjects.get(target) ?? target
    const record = rowOwners.get(row)
    let hashing, after
    const buffer = await bounded(
      () => raw.screenshot(screenshotOptions),
      'actual screenshot ' + label,
      {
        record,
        onFulfilled(buffer) {
          // Retain original bytes before any asynchronous hashing can fail.
          captureBytes += buffer.length
          const original = {
            case: row.name,
            label,
            kind,
            path: path ?? null,
            bytes: buffer.length,
            sha256: null,
            observedBackend: observation.observedBackend,
            rendererBound: observation.rendererBound,
            completedFrame: observation.completedFrame ?? null,
            ...(path ? {} : { png: Buffer.from(buffer).toString('base64') }),
          }
          report.originals.push(original)
          if (observeAfter && !record.finalized && !record.cancelled) {
            after = observeAfter()
            after.catch(() => {})
          }
          hashing = originalHash(buffer).then((sha256) => {
            original.sha256 = sha256
          })
          record.hashes ??= new Set()
          record.hashes.add(hashing)
          hashing.then(
            () => record.hashes.delete(hashing),
            (error) => {
              record.hashes.delete(hashing)
              if (!record.finalized)
                void firstError(record, 'actual original PNG digest', error)
            }
          )
        },
      }
    )
    await bounded(() => hashing, 'actual original PNG SHA-256', { record })
    return { buffer, after: await after }
  }
  function ownedResponse(route, row, kind, fetchOptions = {}) {
    const record = rowOwners.get(row)
    // Register the original fetch before racing its deadline. Page closure does
    // not release an APIResponse cached in the caller's request context.
    const acquisition = {
      state: 'pending',
      response: null,
      retire: false,
      fetchPromise: null,
      promise: null,
      disposalPromise: null,
      disposalWait: null,
    }
    record.responses.add(acquisition)
    acquisition.dispose = async () => {
      acquisition.retire = true
      if (!acquisition.response) return
      if (record.errorCheckpoint) await record.errorCheckpoint
      if (!acquisition.disposalPromise) {
        acquisition.state = 'disposing'
        acquisition.disposalPromise = Promise.resolve()
          .then(() => acquisition.response.dispose())
          .then(
            () => {
              acquisition.state = 'disposed'
            },
            (error) => {
              acquisition.state = 'unverified'
              acquisition.disposalError = errorFact(error)
              throw error
            }
          )
        acquisition.disposalPromise.catch(() => {})
      }
      acquisition.disposalWait ??= cleanupAction(
        record,
        'actual original ' + kind + ' APIResponse disposal',
        () => acquisition.disposalPromise
      )
      return acquisition.disposalWait
    }
    acquisition.promise = Promise.resolve()
      .then(() => {
        if (
          acquisition.retire ||
          record.cancelled ||
          record.finalized ||
          options.signal?.aborted ||
          runFinished
        )
          throw record.cancelled
            ? record.cancelReason
            : operationError(
                'qualification-aborted',
                'Original ' + kind + ' response acquisition interrupted',
                options.signal?.reason
              )
        const rawRoute = rawObjects.get(route) ?? route
        acquisition.fetchPromise = rawRoute.fetch({
          timeout: timeoutMs,
          maxRetries: 0,
          ...fetchOptions,
        })
        return acquisition.fetchPromise
      })
      .then(
        async (response) => {
          acquisition.response = response
          acquisition.state = 'acquired'
          if (
            acquisition.retire ||
            record.cancelled ||
            record.finalized ||
            options.signal?.aborted ||
            runFinished
          ) {
            await acquisition.dispose()
            throw record.cancelled
              ? record.cancelReason
              : operationError(
                  'late-response-acquisition',
                  'Late original ' + kind + ' APIResponse was retired'
                )
          }
          return response
        },
        (error) => {
          acquisition.state = 'rejected'
          acquisition.error = errorFact(error)
          throw error
        }
      )
    acquisition.promise.catch(() => {})
    return acquisition
  }
  function holdHydrationMarkup(html, origin, token) {
    const pieces = [],
      scripts = [],
      insertions = []
    const documentOrigin = new URL(origin).origin
    const space = (character) => /[\t\n\f\r ]/.test(character)
    function tagEnd(start) {
      let quote = null
      for (let index = start; index < html.length; index++) {
        const character = html[index]
        if (quote) {
          if (character === quote) quote = null
        } else if (character === '"' || character === "'") quote = character
        else if (character === '>') return index + 1
      }
      throw Error('Unterminated original SSR HTML tag')
    }
    function attributes(start, end) {
      const values = Object.create(null)
      let index = start
      while (index < end - 1) {
        while (index < end - 1 && (space(html[index]) || html[index] === '/'))
          index++
        const nameStart = index
        while (
          index < end - 1 &&
          !space(html[index]) &&
          !['=', '/', '>', '"', "'"].includes(html[index])
        )
          index++
        if (nameStart === index) break
        const name = html.slice(nameStart, index).toLowerCase()
        while (index < end - 1 && space(html[index])) index++
        let value = ''
        if (html[index] === '=') {
          index++
          while (index < end - 1 && space(html[index])) index++
          const quote =
            html[index] === '"' || html[index] === "'" ? html[index++] : null
          const valueStart = index
          if (quote) {
            while (index < end - 1 && html[index] !== quote) index++
            value = html.slice(valueStart, index++)
          } else {
            while (
              index < end - 1 &&
              !space(html[index]) &&
              html[index] !== '>'
            )
              index++
            value = html.slice(valueStart, index)
          }
        }
        if (!(name in values)) values[name] = value
      }
      return values
    }
    let cursor = 0,
      copied = 0,
      inserted = 0
    while (cursor < html.length) {
      const start = html.indexOf('<', cursor)
      if (start < 0) break
      if (html.startsWith('<!--', start)) {
        const end = html.indexOf('-->', start + 4)
        cursor = end < 0 ? html.length : end + 3
        continue
      }
      if (html.startsWith('<![CDATA[', start)) {
        const end = html.indexOf(']]>', start + 9)
        cursor = end < 0 ? html.length : end + 3
        continue
      }
      if (html.startsWith('<!', start) || html.startsWith('<?', start)) {
        cursor = tagEnd(start + 2)
        continue
      }
      const opening = /^<([a-z][a-z0-9:-]*)(?=[\t\n\f\r />])/i.exec(
        html.slice(start)
      )
      if (!opening) {
        cursor = start + 1
        continue
      }
      const name = opening[1].toLowerCase()
      const nameEnd = start + 1 + opening[1].length
      const end = tagEnd(nameEnd)
      if (name === 'script') {
        const values = attributes(nameEnd, end)
        if (values.src) {
          const url = new URL(values.src, origin)
          if (
            url.origin === documentOrigin &&
            url.pathname.startsWith('/_next/') &&
            url.pathname.endsWith('.js')
          ) {
            if (scripts.length >= 128 || url.href.length > 2048)
              throw Error('Original SSR hydration-script receipt exceeds bound')
            const original = Buffer.from(
              html.slice(start, end),
              'utf8'
            ).toString('base64')
            const injection =
              ' type="application/x-next-studio-held" data-next-studio-ssr-held="' +
              token +
              '" data-next-studio-ssr-original="' +
              original +
              '"'
            insertions.push({ offset: nameEnd + inserted, text: injection })
            inserted += injection.length
            pieces.push(
              html.slice(copied, start),
              html.slice(start, nameEnd) + injection + html.slice(nameEnd, end)
            )
            copied = end
            scripts.push(url.href)
          }
        }
      }
      // HTML raw-text/RCDATA contents are not markup: never rewrite a script
      // spelling inside inline JavaScript, CSS, comments, titles or text areas.
      if (
        [
          'script',
          'style',
          'textarea',
          'title',
          'xmp',
          'iframe',
          'noembed',
          'noframes',
          'noscript',
        ].includes(name)
      ) {
        const closing = new RegExp('</' + name + '(?=[\\t\\n\\f\\r />])', 'ig')
        closing.lastIndex = end
        const match = closing.exec(html)
        cursor = match ? tagEnd(match.index + name.length + 2) : html.length
      } else cursor = end
    }
    pieces.push(html.slice(copied))
    if (!scripts.length)
      throw Error('Original SSR document has no held Next hydration scripts')
    return { html: pieces.join(''), scripts, insertions }
  }
  async function hydrationBarrier(tab, row, path) {
    const record = rowOwners.get(row)
    const target = new URL(path, base)
    const token = runID + '-ssr-' + String((row.ssrDocuments?.length ?? 0) + 1)
    const match = (url) =>
      url.origin === target.origin && url.pathname === target.pathname
    let receipt = null,
      digestInput = null,
      released = false
    const handler = async (route, request) => {
      if (
        !request.isNavigationRequest() ||
        request.resourceType() !== 'document' ||
        request.frame() !== (rawObjects.get(tab) ?? tab).mainFrame()
      ) {
        await route.continue()
        return
      }
      const acquisition = ownedResponse(route, row, 'SSR document', {
        maxRedirects: 0,
      })
      try {
        const response = await bounded(
          () => acquisition.promise,
          'actual original SSR document acquisition',
          { record }
        )
        const headers = { ...response.headers() }
        if (!response.ok()) {
          await route.fulfill({ response })
          return
        }
        if (
          !/text\/html/i.test(headers['content-type'] ?? '') ||
          Number(headers['content-length'] ?? 0) > 4 * 1024 * 1024
        )
          throw Error('Original SSR response is not bounded HTML')
        const body = await bounded(
          () => response.body(),
          'actual original SSR document body',
          { record }
        )
        if (!ArrayBuffer.isView(body) || body.byteLength > 4 * 1024 * 1024)
          throw Error('Original SSR HTML exceeds the body bound')
        const originalBytes = Buffer.from(body)
        const originalHTML = originalBytes.toString('utf8')
        const roundtrip = Buffer.from(originalHTML, 'utf8')
        if (
          roundtrip.length !== originalBytes.length ||
          roundtrip.some((value, index) => value !== originalBytes[index])
        )
          throw Error(
            'Original SSR body is not losslessly representable as UTF-8'
          )
        const held = holdHydrationMarkup(originalHTML, target.href, token)
        let normalized = held.html
        for (const insertion of [...held.insertions].reverse()) {
          if (
            normalized.slice(
              insertion.offset,
              insertion.offset + insertion.text.length
            ) !== insertion.text
          )
            throw Error(
              'SSR barrier attribute normalization did not match its exact insertion'
            )
          normalized =
            normalized.slice(0, insertion.offset) +
            normalized.slice(insertion.offset + insertion.text.length)
        }
        const originalBase64 = originalBytes.toString('base64')
        if (captureBytes + originalBase64.length > maxEvidence)
          throw Error('Original SSR document evidence exceeds the 64 MiB bound')
        captureBytes += originalBase64.length
        const barrierBytes = Buffer.from(held.html, 'utf8')
        digestInput = {
          original: originalBase64,
          barrier: barrierBytes.toString('base64'),
          normalized: Buffer.from(normalized, 'utf8').toString('base64'),
        }
        receipt = {
          path,
          originalStatus: response.status(),
          originalHTTPBody: {
            encoding:
              'base64 of original APIResponse.body() bytes, before barrier modification',
            bytes: originalBytes.length,
            base64: originalBase64,
            sha256: null,
          },
          barrierDocument: { bytes: barrierBytes.length, sha256: null },
          bodyComparison: null,
          heldScripts: held.scripts,
          restoredScripts: null,
          boundary:
            'Only exact inserted script-execution attributes may be normalized; original body, inline flight data, CSS, font and preload content are not normalized or replaced',
        }
        row.ssrDocuments ??= []
        row.ssrDocuments.push(receipt)
        delete headers['content-length']
        delete headers['content-encoding']
        delete headers['transfer-encoding']
        await route.fulfill({ response, headers, body: held.html })
      } catch (error) {
        await firstError(record, 'actual SSR document barrier', error)
        throw error
      } finally {
        await acquisition.dispose()
      }
    }
    await tab.route(match, handler)
    return {
      async verify() {
        if (!receipt || !digestInput)
          throw Error('Original SSR document provenance was not acquired')
        const hashes = await tab.evaluate(
          async ({ input, token }) => {
            if (typeof crypto?.subtle?.digest !== 'function')
              throw Error('Native SHA-256 digest capability is unavailable')
            const digest = async (base64) => {
              const bytes = Uint8Array.from(atob(base64), (character) =>
                character.charCodeAt(0)
              )
              const value = await crypto.subtle.digest('SHA-256', bytes)
              return Array.from(new Uint8Array(value), (byte) =>
                byte.toString(16).padStart(2, '0')
              ).join('')
            }
            const [original, barrier, normalized] = await Promise.all([
              digest(input.original),
              digest(input.barrier),
              digest(input.normalized),
            ])
            return {
              original,
              barrier,
              normalized,
              heldScriptCount: [
                ...document.querySelectorAll(
                  'script[data-next-studio-ssr-held]'
                ),
              ].filter(
                (script) =>
                  script.getAttribute('data-next-studio-ssr-held') === token
              ).length,
              heldScriptsInert: [
                ...document.querySelectorAll(
                  'script[data-next-studio-ssr-held]'
                ),
              ]
                .filter(
                  (script) =>
                    script.getAttribute('data-next-studio-ssr-held') === token
                )
                .every(
                  (script) => script.type === 'application/x-next-studio-held'
                ),
              documentReadyState: document.readyState,
              fontStatus: document.fonts.status,
            }
          },
          { input: digestInput, token }
        )
        receipt.originalHTTPBody.sha256 = hashes.original
        receipt.barrierDocument.sha256 = hashes.barrier
        receipt.bodyComparison = {
          identical: hashes.original === hashes.normalized,
          normalizedSHA256: hashes.normalized,
          normalization:
            'Remove only the exact recorded inserted type/data-next-studio-ssr-* attribute strings, in reverse byte-preserving insertion order',
        }
        receipt.documentReadyState = hashes.documentReadyState
        receipt.fontStatusBeforeCapture = hashes.fontStatus
        if (
          !receipt.bodyComparison.identical ||
          hashes.heldScriptCount !== receipt.heldScripts.length ||
          !hashes.heldScriptsInert ||
          hashes.documentReadyState !== 'complete'
        )
          throw operationError(
            'ssr-document-changed',
            'The original SSR body or its controlled hydration barrier was not preserved',
            { hashes, expectedScriptCount: receipt.heldScripts.length }
          )
        const timeOrigin = await tab.evaluate(() => performance.timeOrigin)
        heldDocuments.set(rawObjects.get(tab) ?? tab, {
          timeOrigin,
          token,
          scriptCount: receipt.heldScripts.length,
        })
        digestInput = null
        return {
          path,
          originalBytes: receipt.originalHTTPBody.bytes,
          originalSHA256: hashes.original,
          barrierSHA256: hashes.barrier,
          bodyComparison: receipt.bodyComparison,
          heldScripts: receipt.heldScripts,
          documentReadyState: hashes.documentReadyState,
          fontStatusBeforeCapture: hashes.fontStatus,
        }
      },
      async release() {
        if (record.cancelled || record.finalized || options.signal?.aborted)
          return
        if (released)
          throw Error('Original hydration scripts cannot be restored twice')
        released = true
        heldDocuments.delete(rawObjects.get(tab) ?? tab)
        const restored = await tab.evaluate((token) => {
          const scripts = [
            ...document.querySelectorAll('script[data-next-studio-ssr-held]'),
          ].filter(
            (script) =>
              script.getAttribute('data-next-studio-ssr-held') === token
          )
          for (const held of scripts) {
            const encoded = held.getAttribute('data-next-studio-ssr-original')
            if (!encoded)
              throw Error('Missing original hydration script attributes')
            const originalTag = new TextDecoder().decode(
              Uint8Array.from(atob(encoded), (character) =>
                character.charCodeAt(0)
              )
            )
            const original = new DOMParser()
              .parseFromString(originalTag + '</script>', 'text/html')
              .querySelector('script')
            if (!original)
              throw Error('Original hydration script could not be restored')
            const script = document.createElement('script')
            if (!original.hasAttribute('async')) script.async = false
            for (const attribute of original.attributes)
              script.setAttribute(
                attribute.name,
                attribute.name === 'nonce' ? original.nonce : attribute.value
              )
            const attrs = (element) =>
              [...element.attributes].map((attribute) => [
                attribute.name,
                attribute.name === 'nonce' ? element.nonce : attribute.value,
              ])
            if (
              JSON.stringify(attrs(script)) !==
                JSON.stringify(attrs(original)) ||
              script.type !== original.type ||
              script.async !== original.hasAttribute('async') ||
              script.defer !== original.defer
            )
              throw Error(
                'Original script attributes or execution ordering were not preserved'
              )
            script.textContent = held.textContent
            held.replaceWith(script)
          }
          return scripts.length
        }, token)
        if (!receipt || restored !== receipt.heldScripts.length)
          throw Error('Hydration barrier did not restore every original script')
        receipt.restoredScripts = restored
        receipt.restoration =
          'Restored once, in original document order, with exact original attributes and async/defer flags; non-async scripts retain ordered execution'
      },
      async dispose() {
        await tab.unroute(match, handler)
      },
    }
  }
  async function viewportCapture(tab, row, label) {
    const before = await snapshot(tab)
    const onScreen = await tab.evaluate(() =>
      [...document.querySelectorAll('canvas')].flatMap((canvas, index) => {
        const rect = canvas.getBoundingClientRect()
        const style = getComputedStyle(canvas)
        return rect.width > 0 &&
          rect.height > 0 &&
          rect.right > 0 &&
          rect.bottom > 0 &&
          rect.left < innerWidth &&
          rect.top < innerHeight &&
          style.visibility === 'visible' &&
          Number(style.opacity) > 0
          ? [index]
          : []
      })
    )
    const observation = {
      observedBackend: null,
      rendererBound: false,
      completedFrame: null,
    }
    if (onScreen.length) {
      const frame = before.study?.frame
      const state = before.study?.rendererState
      const joined =
        frame &&
        state &&
        ['ready', 'initialized'].includes(state.status) &&
        ['webgpu', 'webgl2'].includes(state.backend) &&
        frame.generation === state.generation &&
        before.surfaces.some((surface) => {
          if (
            !onScreen.includes(surface.index) ||
            surface.width !== frame.width ||
            surface.height !== frame.height
          )
            return false
          const copy = before.copies
            .filter((value) => value.target === surface.id)
            .slice(-1)[0]
          return before.contexts.some(
            (native) =>
              native.id === (copy?.source ?? surface.id) &&
              native.kind === state.backend &&
              nativeCount(native) > 0
          )
        })
      if (!joined)
        throw operationError(
          'viewport-native-frame-unverified',
          'An on-screen canvas lacks a joined actual completed native frame',
          before
        )
      observation.observedBackend = state.backend
      observation.rendererBound = true
      observation.completedFrame = frame
    }
    const path =
      captureDirectory === undefined
        ? undefined
        : captureDirectory.replace(/\/$/, '') +
          '/next-' +
          actualBackend +
          '-' +
          runID +
          '-' +
          String(++sequence).padStart(3, '0') +
          '-' +
          label +
          '.png'
    if (captureBytes + 8 * 1024 * 1024 > maxEvidence)
      throw Error('Insufficient remaining bounded screenshot evidence capacity')
    const { buffer } = await takeScreenshot(
      tab,
      row,
      label,
      'bounded-viewport',
      path,
      {
        type: 'png',
        fullPage: false,
        scale: 'css',
        timeout: timeoutMs,
        ...(path ? { path } : {}),
      },
      observation
    )
    if (captureBytes > maxEvidence)
      throw Error('Screenshot evidence exceeds 64 MiB')
    const after = await snapshot(tab)
    const afterOnScreen = await tab.evaluate(
      () =>
        [...document.querySelectorAll('canvas')].filter((canvas) => {
          const rect = canvas.getBoundingClientRect()
          const style = getComputedStyle(canvas)
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            rect.right > 0 &&
            rect.bottom > 0 &&
            rect.left < innerWidth &&
            rect.top < innerHeight &&
            style.visibility === 'visible' &&
            Number(style.opacity) > 0
          )
        }).length
    )
    check(
      row,
      label +
        ': viewport original preserves its actual rendered-frame/backend or DOM-only boundary',
      observation.rendererBound
        ? afterOnScreen > 0 &&
            after.study?.rendererState?.backend ===
              observation.observedBackend &&
            after.study?.frame?.generation ===
              observation.completedFrame.generation &&
            after.study?.frame?.sequence ===
              observation.completedFrame.sequence &&
            JSON.stringify(after.study?.frame?.camera) ===
              JSON.stringify(observation.completedFrame.camera)
        : afterOnScreen === 0,
      {
        observation,
        before: before.study,
        after: after.study,
        onScreen,
        afterOnScreen,
      }
    )
    report.captures.push({
      case: row.name,
      label,
      path,
      bytes: buffer.length,
      sha256: await originalHash(buffer),
      kind: 'bounded-viewport',
      viewport: tab.viewportSize(),
      ...observation,
      rubric: 'studio-native-visual-rubric-v1',
    })
  }
  await checkpoint('run-started')
  try {
    for (const name of selected) {
      if (stopReason || options.signal?.aborted) {
        if (options.signal?.aborted) {
          report.aborted = true
          stopReason ??= operationError(
            'qualification-aborted',
            'Qualification aborted before starting ' + name,
            options.signal.reason
          )
        }
        break
      }
      const row = { name, status: 'failed', checks: [], errors: [] }
      report.cases.push(row)
      let rejectInterrupt, resolveInterrupt
      const record = {
        row,
        pending: new Map(),
        routeTasks: new Set(),
        responses: new Set(),
        pages: new Set(),
        pageRetirements: new Map(),
        acquisitions: new Set(),
        listeners: [],
        actionErrors: [],
        cancelled: false,
        finalized: false,
        unverified: false,
        hasFirstReason: false,
        interrupted: new Promise((resolve, reject) => {
          resolveInterrupt = resolve
          rejectInterrupt = reject
        }),
      }
      record.rejectInterrupt = rejectInterrupt
      record.resolveInterrupt = resolveInterrupt
      record.interrupted.catch(() => {})
      rowOwners.set(row, record)
      activeCase = record
      report.caseCoverage.startedCaseIds.push(name)
      const firstOriginal = report.originals.length
      let tab
      try {
        await checkpoint('case-started', row)
        if (stopReason) throw stopReason
        // HDR discovery belongs to the negative case but has its own page and
        // original network response; handlers below match its exact URL only.
        if (name.startsWith('hdr-')) await requireHDR(row)
        tab = await makePage(row)
        if (name === 'ssr-hydration') {
          const rootBarrier = await hydrationBarrier(tab, row, '/')
          try {
            const response = await tab.goto(base.href, { waitUntil: 'load' })
            if (!response?.ok())
              throw Error('SSR document HTTP failure: ' + response?.status())
            await tab
              .getByRole('heading', { level: 1 })
              .waitFor({ state: 'visible' })
            const provenance = await rootBarrier.verify()
            check(
              row,
              'SSR document retains original HTTP bytes and changes only reversible hydration execution attributes',
              provenance.bodyComparison.identical,
              provenance
            )
            check(
              row,
              'Useful SSR heading, controls and truthful waiting fallback exist before hydration',
              (await tab.getByRole('heading', { level: 1 }).isVisible()) &&
                (await tab
                  .getByRole('button', { name: 'Sphere', exact: true })
                  .isVisible()) &&
                (await tab
                  .getByRole('slider', { name: /^Field of view/ })
                  .isVisible()) &&
                (await tab
                  .getByRole('checkbox', { name: /^Show glass/ })
                  .isDisabled()),
              {
                boundary:
                  'Original Next external scripts are inert until capture; original HTML body, CSS, fonts and preload resources finish normally',
              }
            )
            const before = await snapshot(tab)
            check(
              row,
              'No pre-hydration native scene is claimed',
              before.contexts.length === 0 && before.study === null,
              before
            )
            await viewportCapture(tab, row, 'ssr-useful-fallback')
          } catch (error) {
            await firstError(record, 'actual SSR boundary', error)
            throw error
          } finally {
            try {
              await rootBarrier.release()
            } finally {
              await rootBarrier.dispose()
            }
          }
          await ready(tab, row)
          await pause(tab)
          const sphereFrame = (await completed(tab)).frame
          await tab.getByRole('button', { name: 'Plane', exact: true }).click()
          check(
            row,
            'Hydrated controls execute real handlers',
            (await tab
              .getByRole('button', { name: 'Plane', exact: true })
              .getAttribute('aria-pressed')) === 'true'
          )
          // The desired DOM button can commit hundreds of milliseconds before
          // its new Fiber material reaches a completed final native output.
          await settle(tab, {
            previous: sphereFrame,
            geometryType: 'PlaneGeometry',
            materialChangedFrom: sphereFrame.material.identity,
          })
          await surface(tab, row, 'hydrated-plane')
          for (const [path, title, slider] of [
            ['/customize-simple', 'Canvas Study', 'Field of view'],
            ['/loop', 'Time Study', 'Seek elapsed time'],
          ]) {
            const studyBarrier = await hydrationBarrier(tab, row, path)
            try {
              const response = await tab.goto(new URL(path, base).href, {
                waitUntil: 'load',
              })
              if (!response?.ok())
                throw Error(
                  'Study SSR document HTTP failure: ' + response?.status()
                )
              await tab
                .getByRole('heading', { level: 1, name: title, exact: true })
                .waitFor({ state: 'visible' })
              const provenance = await studyBarrier.verify()
              check(
                row,
                title +
                  ' SSR document preserves original body bytes under the reversible execution barrier',
                provenance.bodyComparison.identical,
                provenance
              )
              const initial = await snapshot(tab)
              check(
                row,
                title +
                  ' supplies useful SSR controls, real navigation and truthful initial fallback',
                (await tab
                  .getByRole('slider', { name: new RegExp('^' + slider) })
                  .isVisible()) &&
                  (await tab
                    .getByRole('navigation', { name: 'Study navigation' })
                    .isVisible()) &&
                  (await tab.getByRole('status').allTextContents()).some(
                    (text) => text.trim().length > 0
                  ) &&
                  initial.contexts.length === 0 &&
                  initial.study === null,
                {
                  nativeBeforeHydration: initial,
                  boundary:
                    'Only original Next external script execution is held; CSS/fonts/preloads/body dependencies are not held',
                }
              )
              await viewportCapture(
                tab,
                row,
                title.toLowerCase().replace(/ /g, '-') + '-ssr-fallback'
              )
            } catch (error) {
              await firstError(record, 'actual Study SSR boundary', error)
              throw error
            } finally {
              try {
                await studyBarrier.release()
              } finally {
                await studyBarrier.dispose()
              }
            }
            await ready(tab, row)
            await pause(tab)
            await range(tab, 'Seek elapsed time', 1.3)
            await settle(tab)
            check(
              row,
              title + ' hydrates actual controls without SSR-off',
              Number(
                await tab
                  .getByRole('slider', { name: /^Seek elapsed time/ })
                  .inputValue()
              ) === 1.3
            )
            await surface(
              tab,
              row,
              title.toLowerCase().replace(/ /g, '-') + '-hydrated-output'
            )
          }
        } else if (name === 'glass-geometries-comparator') {
          await openReady(tab, row)
          await pause(tab)
          await viewportCapture(tab, row, 'desktop-glass-original')
          for (const geometry of ['Sphere', 'Plane', 'Water']) {
            await tab
              .getByRole('button', { name: geometry, exact: true })
              .click()
            await settle(tab)
            const on = await surface(tab, row, geometry + '-glass-on')
            // Actionability waits on the actual completed HDR gate. Never force.
            await tab.getByRole('checkbox', { name: /^Show glass/ }).uncheck()
            await settle(tab)
            const off = await surface(
              tab,
              row,
              geometry + '-glass-off-same-pose'
            )
            check(
              row,
              geometry +
                ' comparator holds the actual native camera and phase fixed',
              on.frame.generation === off.frame.generation &&
                JSON.stringify(on.frame.camera) ===
                  JSON.stringify(off.frame.camera),
              { on: on.frame, off: off.frame }
            )
            sameProjectedPhase(
              row,
              geometry +
                ' glass-off comparator preserves actual projected phase',
              { frame: on.frame },
              { frame: off.frame }
            )
            different(row, geometry + ' physical glass-off comparator', on, off)
            await tab.getByRole('checkbox', { name: /^Show glass/ }).check()
            await settle(tab)
            same(
              row,
              geometry + ' show-glass roundtrip at frozen phase/pose',
              on,
              await surface(tab, row, geometry + '-glass-restored')
            )
            check(
              row,
              geometry + ' selected state is accessible',
              (await tab
                .getByRole('button', { name: geometry, exact: true })
                .getAttribute('aria-pressed')) === 'true'
            )
          }
          row.geometryBoundary =
            'Sphere is closed volume; Plane and Water are thin sheets, not closed-lens equivalence.'
          row.variantIdentification = {
            status: 'requires-original-image-adjudication',
            boundary:
              'All three physical glass-on/off/restored original sets must be judged against independently identified frozen references; UUID/classes and selected buttons are not semantic proof.',
          }
        } else if (name === 'glass-material-backdrops') {
          await openReady(tab, row)
          await pause(tab)
          let image = await surface(tab, row, 'clear-tint')
          for (const tint of ['Glacier', 'Rose', 'Amber', 'Clear'])
            image = await captureEdit(
              tab,
              row,
              tint + '-tint',
              () =>
                tab
                  .getByRole('button', { name: tint + ' tint', exact: true })
                  .click(),
              image
            )
          image = await captureEdit(
            tab,
            row,
            'roughness-frosted',
            () => range(tab, 'Roughness', 0.6),
            image
          )
          image = await captureEdit(
            tab,
            row,
            'deformation-organic',
            () => range(tab, 'Deformation', 0.42),
            image
          )
          for (const backdrop of ['Checker', 'Plain', 'Lines'])
            image = await captureEdit(
              tab,
              row,
              backdrop + '-backdrop',
              () =>
                tab
                  .getByRole('button', { name: backdrop, exact: true })
                  .click(),
              image
            )
          await tab
            .getByRole('button', { name: 'Reset all', exact: true })
            .click()
          const resetReceipt = await snapshot(tab)
          for (const [key, value] of [
            ['roughness', 0.08],
            ['deformation', 0.18],
            ['glass-fov', 45],
            ['glass-density', 1.5],
          ])
            rememberControl(tab, resetReceipt, key, value)
          phaseExpectations.set(tab, {
            location: resetReceipt.location,
            elapsed: 0,
            reason:
              'explicit Reset all recreates the subject at its declared seek',
          })
          await settle(tab)
          check(
            row,
            'Reset all restores complete exposed material/camera control defaults',
            (await tab
              .getByRole('button', { name: 'Sphere', exact: true })
              .getAttribute('aria-pressed')) === 'true' &&
              (await tab
                .getByRole('button', { name: 'Clear tint', exact: true })
                .getAttribute('aria-pressed')) === 'true' &&
              (await tab
                .getByRole('button', { name: 'Lines', exact: true })
                .getAttribute('aria-pressed')) === 'true' &&
              Number(await tab.locator('#roughness').inputValue()) === 0.08 &&
              Number(await tab.locator('#deformation').inputValue()) === 0.18 &&
              (await tab
                .getByRole('checkbox', { name: /^Show glass/ })
                .isChecked())
          )
          await quiet(tab, row, 'Reset respects reduced motion')
        } else if (name === 'glass-camera-buffer-resize') {
          await openReady(tab, row)
          await pause(tab)
          await settle(tab)
          const identity = await snapshot(tab),
            initial = await surface(tab, row, 'camera-home')
          const cameraHome = await completed(tab)
          const canvas = tab.locator('canvas:visible').first()
          const box = await canvas.boundingBox()
          if (!box) throw Error('Orbit surface has no pointer bounds')
          // A real fractional-pixel gesture targets roughly 0.2 degrees at the
          // documented default controller speed. Acceptance uses the observed
          // native camera vectors, never the requested pointer delta.
          const tinyStart = {
            x: box.x + box.width * 0.5,
            y: box.y + box.height * 0.5,
          }
          const tinyEnd = { x: tinyStart.x + box.height / 1800, y: tinyStart.y }
          await tab.mouse.move(tinyStart.x, tinyStart.y)
          await tab.mouse.down()
          await tab.mouse.move(tinyEnd.x, tinyEnd.y)
          await tab.mouse.up()
          await settle(tab, { previous: cameraHome.frame })
          const tinyOrbit = await completed(tab)
          const a = cameraHome.frame.camera
          const b = tinyOrbit.frame.camera
          const tinyAngleDegrees =
            (Math.atan2(
              Math.hypot(
                a.y * b.z - a.z * b.y,
                a.z * b.x - a.x * b.z,
                a.x * b.y - a.y * b.x
              ),
              a.x * b.x + a.y * b.y + a.z * b.z
            ) *
              180) /
            Math.PI
          check(
            row,
            'A real sub-half-degree pointer orbit changes the native pose without replacing camera/material/geometry',
            tinyAngleDegrees > 0 &&
              tinyAngleDegrees < 0.5 &&
              tinyOrbit.frame.generation === cameraHome.frame.generation &&
              tinyOrbit.frame.camera.identity ===
                cameraHome.frame.camera.identity &&
              tinyOrbit.frame.material.identity ===
                cameraHome.frame.material.identity &&
              tinyOrbit.frame.material.geometryIdentity ===
                cameraHome.frame.material.geometryIdentity,
            {
              pointer: { start: tinyStart, end: tinyEnd },
              tinyAngleDegrees,
              home: cameraHome,
              orbit: tinyOrbit,
            }
          )
          await surface(tab, row, 'camera-tiny-orbit')
          await tab.getByRole('button', { name: /^Reset view/ }).click()
          await settle(tab)
          const tinyReset = await completed(tab)
          check(
            row,
            'Reset view restores the actual sub-half-degree orbit on the same camera/material/geometry',
            tinyReset.frame.generation === cameraHome.frame.generation &&
              tinyReset.frame.camera.identity ===
                cameraHome.frame.camera.identity &&
              tinyReset.frame.material.identity ===
                cameraHome.frame.material.identity &&
              tinyReset.frame.material.geometryIdentity ===
                cameraHome.frame.material.geometryIdentity &&
              ['x', 'y', 'z', 'zoom', 'fov'].every(
                (key) =>
                  (tinyReset.frame.camera[key] === null &&
                    cameraHome.frame.camera[key] === null) ||
                  (Number.isFinite(tinyReset.frame.camera[key]) &&
                    Number.isFinite(cameraHome.frame.camera[key]) &&
                    Math.abs(
                      tinyReset.frame.camera[key] - cameraHome.frame.camera[key]
                    ) < 0.001)
              ),
            { home: cameraHome, orbit: tinyOrbit, reset: tinyReset }
          )
          sameProjectedPhase(
            row,
            'Tiny orbit/reset preserves actual paused projected phase',
            cameraHome,
            tinyReset
          )
          same(
            row,
            'Tiny orbit Reset view restores the original native pixels',
            initial,
            await surface(tab, row, 'camera-tiny-reset')
          )
          await tab.mouse.move(
            box.x + box.width * 0.5,
            box.y + box.height * 0.5
          )
          await tab.mouse.down()
          await tab.mouse.move(
            box.x + box.width * 0.66,
            box.y + box.height * 0.56,
            { steps: 12 }
          )
          await tab.mouse.up()
          await settle(tab)
          different(
            row,
            'Pointer orbit',
            initial,
            await surface(tab, row, 'camera-orbit')
          )
          const cameraOrbit = await completed(tab)
          check(
            row,
            'Pointer orbit changes the actual completed-frame camera without replacing it',
            cameraOrbit.frame.camera.identity ===
              cameraHome.frame.camera.identity &&
              ['x', 'y', 'z'].some(
                (key) =>
                  Math.abs(
                    cameraOrbit.frame.camera[key] - cameraHome.frame.camera[key]
                  ) > 0.001
              ),
            { before: cameraHome, after: cameraOrbit }
          )
          await tab.getByRole('button', { name: /^Reset view/ }).click()
          await settle(tab)
          same(
            row,
            'Reset view returns original camera pose',
            initial,
            await surface(tab, row, 'camera-reset')
          )
          const cameraReset = await completed(tab)
          check(
            row,
            'Reset view restores the observed native camera pose',
            cameraReset.frame.camera.identity ===
              cameraHome.frame.camera.identity &&
              ['x', 'y', 'z', 'zoom', 'fov'].every(
                (key) =>
                  (cameraReset.frame.camera[key] === null &&
                    cameraHome.frame.camera[key] === null) ||
                  (Number.isFinite(cameraReset.frame.camera[key]) &&
                    Number.isFinite(cameraHome.frame.camera[key]) &&
                    Math.abs(
                      cameraReset.frame.camera[key] -
                        cameraHome.frame.camera[key]
                    ) < 0.001)
              ),
            { home: cameraHome, reset: cameraReset }
          )
          await captureEdit(tab, row, 'camera-wheel-zoom', async () => {
            await tab.mouse.move(
              box.x + box.width * 0.5,
              box.y + box.height * 0.5
            )
            await tab.mouse.wheel(0, 180)
          })
          const cameraZoomed = await completed(tab)
          const zoomed = cameraZoomed.frame.camera
          const homeZoom = a.zoom
          check(
            row,
            'A normal wheel step zooms out gradually without moving or replacing the sphere camera',
            Number.isFinite(homeZoom) &&
              zoomed.identity === a.identity &&
              zoomed.x === a.x &&
              zoomed.y === a.y &&
              zoomed.z === a.z &&
              zoomed.fov === a.fov &&
              zoomed.zoom >= homeZoom * 0.6 &&
              zoomed.zoom < homeZoom * 0.99,
            { home: cameraHome, zoomed: cameraZoomed }
          )
          await tab.mouse.wheel(0, -180)
          await settle(tab, { previous: cameraZoomed.frame })
          const reverse = await completed(tab)
          check(
            row,
            'The opposite wheel step returns to the same preview magnification',
            reverse.frame.camera.identity === a.identity &&
              Math.abs(reverse.frame.camera.zoom - homeZoom) < 0.001,
            { home: cameraHome, reverse }
          )
          await tab.mouse.wheel(0, 3600)
          await settle(tab, { previous: reverse.frame })
          const far = await completed(tab)
          await tab.mouse.wheel(0, -3600)
          await settle(tab, { previous: far.frame })
          const near = await completed(tab)
          check(
            row,
            'Extreme wheel input stops at half and one-and-a-half times home magnification on the same camera',
            far.frame.camera.identity === a.identity &&
              near.frame.camera.identity === a.identity &&
              Math.abs(far.frame.camera.zoom - homeZoom * 0.5) < 0.001 &&
              Math.abs(near.frame.camera.zoom - homeZoom * 1.5) < 0.001,
            { home: cameraHome, far, near }
          )
          sameProjectedPhase(
            row,
            'Wheel zoom preserves the paused projected phase',
            cameraHome,
            near
          )
          await tab.getByRole('button', { name: /^Reset view/ }).click()
          await settle(tab, { cameraTarget: cameraHome.frame.camera })
          await captureEdit(tab, row, 'fov-wide', () =>
            range(tab, 'Field of view', 65)
          )
          const cameraWide = await completed(tab)
          check(
            row,
            'FOV control reaches the completed native camera',
            cameraWide.frame.camera.fov === 65 &&
              cameraWide.frame.camera.identity ===
                cameraHome.frame.camera.identity,
            cameraWide
          )
          const before = await snapshot(tab)
          await range(tab, 'Pixel density', 2)
          await settle(tab)
          const after = await ready(tab, row)
          const old = before.surfaces.find((value) => value.visible),
            next = after.surfaces.find((value) => value.id === old?.id)
          check(
            row,
            'DPR changes actual drawing buffer without CSS size change',
            !!old &&
              !!next &&
              next.width > old.width &&
              Math.abs(next.cssWidth - old.cssWidth) < 1 &&
              Math.abs(next.cssHeight - old.cssHeight) < 1,
            { before: old, after: next }
          )
          await tab.setViewportSize({ width: 1180, height: 900 })
          if (!next)
            throw Error('DPR surface is missing before viewport resize')
          await settle(tab, { resizedFrom: next })
          const resized = await ready(tab, row)
          check(
            row,
            'Viewport resize reaches actual final native drawing buffer',
            resized.surfaces.some(
              (value) => value.id === old?.id && value.width !== next?.width
            ),
            resized.surfaces
          )
          await assertSameIdentity(
            tab,
            row,
            identity,
            'Camera/FOV/DPR/viewport edits'
          )
          await surface(tab, row, 'resized-native-output')
          const cameraResized = await completed(tab)
          check(
            row,
            'DPR and viewport edits preserve native camera identity',
            cameraResized.frame.camera.identity ===
              cameraWide.frame.camera.identity,
            { before: cameraWide, after: cameraResized }
          )
          sameProjectedPhase(
            row,
            'DPR and viewport edits preserve frozen native projected phase',
            cameraWide,
            cameraResized
          )
          await quiet(tab, row, 'Camera edits settle')
        } else if (name === 'glass-pause-resume') {
          await openReady(tab, row)
          await pause(tab)
          await quiet(tab, row, 'Initial pause')
          const before = await surface(tab, row, 'pause-initial'),
            identity = await snapshot(tab)
          await resumeContinuity(
            tab,
            row,
            'Glass pause/resume',
            'Resume motion'
          )
          const after = await surface(tab, row, 'pause-after-resume')
          different(row, 'Resume advances actual deformation', before, after)
          await quiet(tab, row, 'Second pause')
          same(
            row,
            'Paused physical output remains stable',
            after,
            await surface(tab, row, 'pause-stable')
          )
          await assertSameIdentity(tab, row, identity, 'Pause/resume')
        } else if (name === 'backend-selection-retirement') {
          await openReady(tab, row, '/', 'auto', expectedAutoBackend)
          await pause(tab)
          await settle(tab)
          const initial = await snapshot(tab)
          const actualAutoBackend = initial.study.rendererState.backend
          row.actualAutoBackend = actualAutoBackend
          const originalOwner = await retainFacade(tab)
          const originalPolicy = await tab
            .getByRole('combobox', { name: 'Renderer backend' })
            .inputValue()
          await choose(tab, 'webgl2')
          await ready(tab, row, 'webgl2')
          await settle(tab)
          const originalRetirement = await retiredFacade(
            tab,
            row,
            'Auto owner replaced by forced common GL'
          )
          const commonOwner = await completed(tab)
          check(
            row,
            'Backend selection commits a distinct public native camera scope',
            commonOwner.frame.camera.identity !==
              originalOwner.frame.camera.identity,
            { original: originalOwner, common: commonOwner }
          )
          const gl = await snapshot(tab)
          check(
            row,
            'Explicit common GL creates new native GL scope',
            gl.contexts.some(
              (value) =>
                value.kind === 'webgl2' &&
                !initial.contexts.some((old) => old.id === value.id)
            ),
            { before: initial, after: gl }
          )
          await tab.waitForTimeout(350)
          const end = await snapshot(tab)
          check(
            row,
            'Retired same-document native contexts perform no further work',
            initial.contexts
              .filter((value) => ['webgl2', 'webgpu'].includes(value.kind))
              .every(
                (value) =>
                  nativeCount(
                    end.contexts.find((next) => next.id === value.id)
                  ) ===
                  nativeCount(gl.contexts.find((next) => next.id === value.id))
              ),
            { settled: gl, after: end }
          )
          await retainFacade(tab)
          await choose(tab, 'auto')
          await ready(tab, row, actualAutoBackend, { preservePolicy: true })
          await retiredFacade(
            tab,
            row,
            'Forced common GL owner replaced by auto'
          )
          await surface(tab, row, 'auto-backend-restored')
          const restoredPolicy = await tab
            .getByRole('combobox', { name: 'Renderer backend' })
            .inputValue()
          const restoredAuto = await snapshot(tab)
          check(
            row,
            'Selected auto policy restores its separately inspected actual native backend after forced common GL',
            originalPolicy === 'auto' &&
              restoredPolicy === 'auto' &&
              originalOwner.rendererState.backend === actualAutoBackend &&
              restoredAuto.study?.rendererState?.backend ===
                actualAutoBackend &&
              restoredAuto.study?.frame?.generation ===
                restoredAuto.study?.rendererState?.generation,
            {
              originalPolicy,
              restoredPolicy,
              actualAutoBackend,
              original: originalOwner,
              restored: restoredAuto,
            }
          )
          if (actualAutoBackend === 'webgl2') {
            // Capability/attempt receipts describe a fallback cause when known;
            // they are never an allowlist of every valid Three auto fallback.
            const missingAPI =
              initial.gpuAPI.available === false &&
              initial.adapters.length === 0
            const nullAdapter =
              initial.gpuAPI.available === true &&
              initial.gpuAPI.requestAdapterAvailable === true &&
              initial.adapters.some((value) => value.available === false)
            const completedAutoGL =
              originalOwner.rendererState.backend === 'webgl2' &&
              originalOwner.frame.generation ===
                originalOwner.rendererState.generation &&
              initial.contexts.some(
                (native) =>
                  native.kind === 'webgl2' &&
                  native.draws > 0 &&
                  native.finalDraws + native.finalBlits > 0 &&
                  initial.surfaces.some(
                    (surface) =>
                      surface.visible &&
                      surface.width === originalOwner.frame.width &&
                      surface.height === originalOwner.frame.height &&
                      (surface.id === native.id ||
                        initial.copies.some(
                          (copy) =>
                            copy.target === surface.id &&
                            copy.source === native.id
                        ))
                  )
              )
            const retiredAutoGL =
              originalRetirement.retirement.requested === true &&
              originalRetirement.retirement.settled === true &&
              originalRetirement.retirement.failed === false &&
              originalRetirement.errors.length === 0
            check(
              row,
              'Auto GL fallback joins selected auto policy with actual completed GL output and aggregate retirement, independent of fallback cause',
              originalPolicy === 'auto' && completedAutoGL && retiredAutoGL,
              {
                capability: initial.gpuAPI,
                adapters: initial.adapters,
                nativeAttemptFailures: initial.nativeAttemptFailures,
                fallbackBoundary: missingAPI
                  ? 'webgpu-api-absent'
                  : nullAdapter
                    ? 'native-null-adapter'
                    : initial.nativeAttemptFailures.length
                      ? 'observed-native-attempt-rejection'
                      : 'unknown',
                completed: originalOwner,
                native: initial,
                retirement: originalRetirement,
              }
            )
          }
          for (const path of ['/', '/customize-simple', '/loop']) {
            await openReady(tab, row, path)
            await pause(tab)
            await settle(tab)
            const beforeUnload = await snapshot(tab)
            await retireLastOwner(tab, row, 'User unload/reload ' + path)
            await tab
              .getByRole('button', { name: 'Load renderer', exact: true })
              .click()
            phaseExpectations.delete(tab)
            await ready(tab, row)
            await pause(tab)
            await settle(tab)
            const reloaded = await snapshot(tab)
            check(
              row,
              path +
                ': user reload creates a fresh actual Canvas and native surface after the last owner retired',
              reloaded.study?.frame?.camera.identity !==
                beforeUnload.study?.frame?.camera.identity &&
                reloaded.surfaces.some(
                  (surface) =>
                    !beforeUnload.surfaces.some(
                      (previous) => previous.id === surface.id
                    )
                ),
              { beforeUnload, reloaded }
            )
            await surface(
              tab,
              row,
              'reloaded-' + (path === '/' ? 'glass' : path.slice(1))
            )
          }
        } else if (name === 'canvas-study') {
          await openReady(tab, row, '/customize-simple')
          await pause(tab)
          await settle(tab)
          const identity = await snapshot(tab),
            initial = await surface(tab, row, 'canvas-study-initial')
          await captureEdit(
            tab,
            row,
            'canvas-wide-fov',
            () => range(tab, 'Field of view', 70),
            initial
          )
          await tab
            .getByRole('button', { name: 'Reset lens only', exact: true })
            .click()
          rememberControl(tab, await snapshot(tab), 'canvas-fov', 45)
          await settle(tab)
          same(
            row,
            'Lens-only reset leaves frozen scene unchanged',
            initial,
            await surface(tab, row, 'canvas-lens-reset')
          )
          await range(tab, 'Pixel density', 2)
          await settle(tab)
          const buffer = await snapshot(tab)
          check(
            row,
            'Canvas Study density updates physical buffer',
            buffer.surfaces.some((next) =>
              identity.surfaces.some(
                (old) =>
                  next.id === old.id &&
                  next.width >= old.width * 1.9 &&
                  Math.abs(next.cssWidth - old.cssWidth) < 1
              )
            ),
            { before: identity.surfaces, after: buffer.surfaces }
          )
          await captureEdit(tab, row, 'canvas-reflection', () =>
            range(tab, 'Reflection', 0.9)
          )
          await captureEdit(tab, row, 'canvas-studio-lighting', () =>
            selectSettled(tab, 'Lighting', '3d')
          )
          await captureEdit(tab, row, 'canvas-grain', () =>
            tab.getByRole('checkbox', { name: 'Grain finish' }).check()
          )
          await tab.getByRole('checkbox', { name: 'Grain finish' }).uncheck()
          await range(tab, 'Range start', 1)
          await range(tab, 'Range end', 4)
          await range(tab, 'Seek elapsed time', 1.4)
          await settle(tab)
          const one = await surface(tab, row, 'canvas-range-at-1-4')
          const canvasRangePhase = await completed(tab)
          await range(tab, 'Seek elapsed time', 2.4)
          await settle(tab)
          different(
            row,
            'Range seek changes sampled native phase',
            one,
            await surface(tab, row, 'canvas-range-at-2-4')
          )
          await range(tab, 'Seek elapsed time', 4.4)
          await settle(tab)
          same(
            row,
            'Range wraps by its three-second span',
            one,
            await surface(tab, row, 'canvas-range-at-4-4')
          )
          sameProjectedPhase(
            row,
            'Canvas range repeats the actual native projected sample after its span',
            canvasRangePhase,
            await completed(tab)
          )
          await toggleSettled(
            tab,
            'Limit shader time to a range',
            false,
            'range'
          )
          check(
            row,
            'Range boundaries disable when wrapping is disabled',
            (await tab
              .getByRole('slider', { name: /^Range start/ })
              .isDisabled()) &&
              (await tab
                .getByRole('slider', { name: /^Range end/ })
                .isDisabled())
          )
          await assertSameIdentity(tab, row, identity, 'Canvas edits and seeks')
          await quiet(tab, row, 'Canvas paused edits')
          const canvasResumeBefore = await surface(
            tab,
            row,
            'canvas-before-resume'
          )
          await resumeContinuity(
            tab,
            row,
            'Canvas Study pause/resume',
            'Play motion'
          )
          different(
            row,
            'Canvas resume advances native pixels',
            canvasResumeBefore,
            await surface(tab, row, 'canvas-after-resume')
          )
        } else if (name === 'time-study-shaders-shapes') {
          await openReady(tab, row, '/loop')
          await pause(tab)
          await tab.getByRole('checkbox', { name: 'Grain finish' }).uncheck()
          await range(tab, 'Seek elapsed time', 1.7)
          const identity = await snapshot(tab)
          for (const shader of ['defaults', 'positionMix', 'cosmic', 'glass']) {
            await selectSettled(tab, 'Shader', shader)
            await ready(tab, row)
            const shaderPhase = await completed(tab)
            for (const shape of ['plane', 'sphere', 'waterPlane']) {
              await selectSettled(tab, 'Geometry', shape)
              await ready(tab, row)
              const exposure = tab.getByRole('combobox', {
                name: 'Water exposure',
                exact: true,
              })
              const cosmicWater = shader === 'cosmic' && shape === 'waterPlane'
              check(
                row,
                'Only Cosmic WaterPlane exposes the authored lighting choice',
                (await exposure.count()) === (cosmicWater ? 1 : 0)
              )
              let midtone
              if (cosmicWater) {
                check(
                  row,
                  'Cosmic WaterPlane defaults to the Midtone study',
                  (await exposure.inputValue()) === 'midtone'
                )
                midtone = await surface(
                  tab,
                  row,
                  'time-cosmic-waterPlane-midtone'
                )
                const before = await completed(tab)
                await exposure.selectOption({
                  label: 'Original (historical comparison)',
                })
                await settle(tab, { previous: before.frame })
                const after = await completed(tab)
                const palette = [255, 80, 5, 219, 186, 149, 208, 188, 225]
                for (const [name, brightness, receipt] of [
                  ['Midtone study', 0.4, before],
                  ['Original historical comparison', 1.2, after],
                ]) {
                  const frame = receipt.frame
                  const light = frame.waterLighting
                  check(
                    row,
                    name + ': actual white ambient and authored palette',
                    !!light &&
                      frame.committedPaused &&
                      frame.environment.status === 'disabled' &&
                      frame.environment.textureIdentity === null &&
                      light.ambientCount === 1 &&
                      light.otherLightCount === 0 &&
                      light.ambientIsWhite &&
                      light.ambientIntensity === brightness * Math.PI &&
                      light.toneMapping === 0 &&
                      light.outputColorSpace === 'srgb-linear' &&
                      light.palette.length === palette.length &&
                      palette.every(
                        (slot, i) => light.palette[i] === slot / 255
                      ),
                    { light, environment: frame.environment }
                  )
                }
                sameProjectedPhase(
                  row,
                  'Water exposure preserves the paused projected sample',
                  before,
                  after
                )
                check(
                  row,
                  'Water exposure changes the light without replacing the renderer, camera, material, or geometry',
                  before.frame.generation === after.frame.generation &&
                    before.frame.camera.identity ===
                      after.frame.camera.identity &&
                    before.frame.material.identity ===
                      after.frame.material.identity &&
                    before.frame.material.geometryIdentity ===
                      after.frame.material.geometryIdentity
                )
              }
              const original = await surface(
                tab,
                row,
                'time-' + shader + '-' + shape
              )
              if (midtone)
                different(
                  row,
                  'Original historical comparison',
                  midtone,
                  original
                )
              sameProjectedPhase(
                row,
                shader +
                  '/' +
                  shape +
                  ' preserves the paused projected sample without remounting',
                shaderPhase,
                await completed(tab)
              )
              const ripple =
                shape === 'sphere' &&
                ['defaults', 'positionMix'].includes(shader)
              check(
                row,
                shader +
                  '/' +
                  shape +
                  ' exposes only applicable ripple controls',
                (await tab
                  .getByRole('slider', { name: /^Frequency/ })
                  .isEnabled()) === ripple &&
                  (await tab
                    .getByRole('slider', { name: /^Amplitude/ })
                    .isEnabled()) === ripple
              )
            }
          }
          await selectSettled(tab, 'Shader', 'defaults')
          await selectSettled(tab, 'Geometry', 'sphere')
          for (const [label, value] of [
            ['Strength', 6],
            ['Density', 2.1],
            ['Amplitude', 1.2],
            ['Frequency', 7.2],
          ])
            await captureEdit(
              tab,
              row,
              'time-noise-' + label.toLowerCase(),
              () => range(tab, label, value)
            )
          await assertSameIdentity(
            tab,
            row,
            identity,
            'All shader/shape/noise changes'
          )
          await quiet(tab, row, 'Time variants remain paused')
          row.variantIdentification = {
            status: 'requires-original-image-adjudication',
            boundary:
              'All twelve shader and shape variants retain their original-state native captures. The separate Cosmic WaterPlane midtone also requires independent appearance and semantic adjudication; classes, UUIDs, and selections cannot establish appearance.',
          }
        } else if (name === 'time-study-sampling') {
          await openReady(tab, row, '/loop')
          await pause(tab)
          await tab.getByRole('checkbox', { name: 'Grain finish' }).uncheck()
          await range(tab, 'Loop duration', 4)
          await range(tab, 'Seek elapsed time', 0.8)
          await settle(tab)
          const zero = await surface(tab, row, 'loop-circular-0-8'),
            identity = await snapshot(tab)
          const circlePhase = await completed(tab)
          await range(tab, 'Seek elapsed time', 2.1)
          await settle(tab)
          different(
            row,
            'Circular path has nonconstant intermediate phase',
            zero,
            await surface(tab, row, 'loop-circular-2-1')
          )
          await range(tab, 'Seek elapsed time', 4.8)
          await settle(tab)
          same(
            row,
            'Default circular sampling repeats after one duration',
            zero,
            await surface(tab, row, 'loop-circular-4-8')
          )
          row.circularSamplingObservation = {
            initial: circlePhase,
            onePeriodLater: await completed(tab),
            boundary:
              'Native pixel periodicity is asserted independently; uTime is actual projected input, not a fabricated raw-elapsed counter.',
          }
          await captureEdit(tab, row, 'loop-speed-path', () =>
            range(tab, 'Noise speed', 1.2)
          )
          await captureEdit(tab, row, 'loop-duration-change', () =>
            range(tab, 'Loop duration', 7)
          )
          check(
            row,
            'Loop has priority and disables range controls',
            await tab
              .getByRole('checkbox', { name: 'Wrap a time range' })
              .isDisabled()
          )
          await toggleSettled(tab, 'Seamless loop', false, 'loop')
          check(
            row,
            'Loop duration disables when loop is off',
            await tab
              .getByRole('slider', { name: /^Loop duration/ })
              .isDisabled()
          )
          await toggleSettled(tab, 'Wrap a time range', true, 'range')
          await range(tab, 'Range start', 1)
          await range(tab, 'Range end', 4)
          await range(tab, 'Seek elapsed time', 1.4)
          await settle(tab)
          const start = await surface(tab, row, 'time-range-1-4')
          const timeRangePhase = await completed(tab)
          await range(tab, 'Seek elapsed time', 2.4)
          await settle(tab)
          different(
            row,
            'Time range has nonconstant intermediate sample',
            start,
            await surface(tab, row, 'time-range-2-4')
          )
          await range(tab, 'Seek elapsed time', 4.4)
          await settle(tab)
          same(
            row,
            'Time range wraps elapsed independently of UI slider value',
            start,
            await surface(tab, row, 'time-range-4-4')
          )
          sameProjectedPhase(
            row,
            'Time range repeats the actual projected native sample after its span',
            timeRangePhase,
            await completed(tab)
          )
          await assertSameIdentity(
            tab,
            row,
            identity,
            'Sampling edits and seek'
          )
          await quiet(tab, row, 'Seeked time remains paused')
          await toggleSettled(tab, 'Wrap a time range', false, 'range')
          await settle(tab)
          const resumeBefore = await surface(
            tab,
            row,
            'time-unwrapped-before-resume'
          )
          await resumeContinuity(
            tab,
            row,
            'Time Study pause/resume',
            'Play motion'
          )
          different(
            row,
            'Resume advances the seeked native sample',
            resumeBefore,
            await surface(tab, row, 'time-resume-advanced')
          )
          await toggleSettled(tab, 'Wrap a time range', true, 'range')
          await settle(tab)
          if (
            (await tab
              .getByRole('combobox', { name: 'Renderer backend' })
              .inputValue()) === 'webgl2'
          ) {
            await retainFacade(tab)
            await choose(tab, 'auto')
            await ready(tab, row, expectedAutoBackend, { preservePolicy: true })
            await retiredFacade(
              tab,
              row,
              'Time Study forced-GL owner replaced by inspected auto before recreation'
            )
          }
          await retainFacade(tab)
          await choose(tab, 'webgl2')
          await ready(tab, row, 'webgl2')
          await settle(tab)
          await retiredFacade(
            tab,
            row,
            'Time Study explicit backend recreation'
          )
          const recreated = await surface(
            tab,
            row,
            'time-backend-recreated-selected-seek'
          )
          const recreatedPhase = await completed(tab)
          sameProjectedPhase(
            row,
            'Explicit backend recreation begins at the selected wrapped native phase',
            timeRangePhase,
            recreatedPhase
          )
          await range(tab, 'Seek elapsed time', 1.4)
          await settle(tab)
          same(
            row,
            'Explicit backend replacement restores the selected wrapped seek on its own backend',
            recreated,
            await surface(tab, row, 'time-recreated-seek-reference')
          )
          await range(tab, 'Seek elapsed time', 0)
          await settle(tab)
          different(
            row,
            'Recreated selected seek is not an accidental reset to zero',
            recreated,
            await surface(tab, row, 'time-recreated-zero-reference')
          )
        } else if (name === 'hdr-failure-recovery') {
          const exact = hdrURL
          row.expectedHDRFailure = { url: exact, status: 404 }
          let requests = 0
          const fail = async (route) => {
            requests++
            await route.fulfill({
              status: 404,
              contentType: 'text/plain',
              body: 'Not Found',
            })
          }
          await tab.route(exact, fail)
          await go(tab)
          if (actualBackend === 'webgl2') await forceCommonGL(tab)
          await tab
            .getByRole('button', { name: 'Reload studio', exact: true })
            .waitFor({ state: 'visible' })
          check(
            row,
            'Exact original city HDR HTTP 404 reaches actionable error, never false ready',
            requests > 0 &&
              (await tab
                .getByRole('checkbox', { name: /^Show glass/ })
                .isDisabled()) &&
              !(await tab.locator('[role="status"]').allTextContents()).some(
                (text) => /final output/.test(text)
              ),
            {
              exactURL: exact,
              requests,
              alerts: await tab.getByRole('alert').allTextContents(),
            }
          )
          await viewportCapture(tab, row, 'hdr-404-actionable-error')
          row.expectedHDRFailure = { url: exact, status: 404 }
          await tab.unroute(exact, fail)
          await retireLastOwner(
            tab,
            row,
            'Before user error-recovery document reload'
          )
          await tab
            .getByRole('button', { name: 'Reload studio', exact: true })
            .click()
          await ready(tab, row)
          await pause(tab)
          await surface(tab, row, 'hdr-recovered-real-original')
        } else if (name === 'hdr-late-cancellation') {
          const exact = hdrURL
          let release,
            received,
            routeDone,
            originalStatus = null,
            released = false
          const gate = new Promise((resolve) => {
            release = () => {
              released = true
              resolve()
            }
          })
          const intercepted = new Promise((resolve) => {
            received = resolve
          })
          const completion = new Promise((resolve) => {
            routeDone = resolve
          })
          let calls = 0
          const delay = async (route) => {
            if (++calls !== 1) {
              await route.continue()
              return
            }
            // Own the ORIGINAL fetch, not the guarded route.fetch deadline race.
            // APIResponse bodies remain in the caller's request context even
            // after an owned page closes, so page closure is not their release.
            const responseAcquisition = ownedResponse(route, row, 'HDR')
            try {
              const original = await bounded(
                () => responseAcquisition.promise,
                'actual original HDR response acquisition',
                { record }
              )
              originalStatus = original.status()
              received()
              await bounded(gate, 'held original HDR response')
              try {
                await route.fulfill({ response: original })
              } catch (error) {
                // Browser cancellation is expected only after the owner changed;
                // preserve its exact receipt rather than turning it into Ready.
                row.canceledRoute = message(error)
                const aborted = row.browser.requestFailures.some(
                  (value) =>
                    value.url === exact &&
                    /(?:ERR_ABORTED|aborted|cancelled|canceled)/i.test(
                      value.failure ?? ''
                    )
                )
                if (
                  !released ||
                  !aborted ||
                  !/(?:interception|aborted|cancelled|canceled|already handled)/i.test(
                    row.canceledRoute
                  )
                )
                  await firstError(
                    record,
                    'late original response dispatch',
                    error
                  )
              }
            } catch (error) {
              await firstError(record, 'original HDR route', error)
              received()
            } finally {
              await responseAcquisition.dispose()
              routeDone()
            }
          }
          await tab.route(exact, delay)
          try {
            await go(tab)
            await bounded(intercepted, 'original HDR received')
            check(
              row,
              'Delayed HDR is a fetched original successful response',
              originalStatus === 200 && !released,
              { exactURL: exact, originalStatus }
            )
            check(
              row,
              'Held HDR keeps comparison unavailable and useful controls visible',
              (await tab
                .getByRole('checkbox', { name: /^Show glass/ })
                .isDisabled()) &&
                (await tab
                  .getByRole('combobox', { name: 'Renderer backend' })
                  .isVisible())
            )
            await until(
              tab,
              () => window.shadergradientStudy?.observe().version === 1
            )
            await heldAutoOutput(tab, row)
            await retainFacade(tab)
            await choose(tab, 'webgl2')
            // Replacement may legitimately await aggregate cleanup of the old
            // pending owner. Observe the user selection, not an invented
            // requirement that a second renderer initialize before HDR settles.
            check(
              row,
              'Backend replacement was requested while original HDR was held',
              (await tab
                .getByRole('combobox', { name: 'Renderer backend' })
                .inputValue()) === 'webgl2' && !released
            )
            release()
            await bounded(completion, 'late original response dispatch')
            await ready(tab, row, 'webgl2')
            await pause(tab)
            await settle(tab)
            await retiredFacade(tab, row, 'Canceled HDR-waiting original owner')
            const stable = await surface(tab, row, 'late-hdr-successor'),
              before = await snapshot(tab)
            await tab.waitForTimeout(400)
            check(
              row,
              'Retired completion cannot clobber successor UI',
              (await tab
                .getByRole('checkbox', { name: /^Show glass/ })
                .isEnabled()) &&
                !(await tab
                  .getByRole('button', { name: 'Reload studio', exact: true })
                  .count())
            )
            same(
              row,
              'Successor stays stable after late response',
              stable,
              await surface(tab, row, 'late-hdr-successor-stable')
            )
            const after = await snapshot(tab),
              retired = before.contexts.filter(
                (value) => value.kind !== '2d' && value.connected === false
              )
            check(
              row,
              'Observable retired native contexts remain idle after late HDR completion',
              retired.length > 0 &&
                retired.every(
                  (value) =>
                    nativeCount(
                      after.contexts.find((next) => next.id === value.id)
                    ) === nativeCount(value)
                ),
              { retired, after }
            )
          } catch (error) {
            await firstError(record, 'actual late HDR body', error)
            throw error
          } finally {
            release()
            await cleanupAction(
              record,
              'delayed handler cleanup',
              () => completion
            )
            await cleanupAction(record, 'delayed route cleanup', () =>
              tab.unroute(exact, delay)
            )
          }
        } else if (name === 'reduced-motion-mobile-keyboard-navigation') {
          await tab.setViewportSize({ width: 390, height: 844 })
          await openReady(tab, row)
          check(
            row,
            'Reduced motion starts paused without user toggle',
            await tab
              .getByRole('button', { name: 'Resume motion', exact: true })
              .isVisible()
          )
          await quiet(tab, row, 'Reduced motion')
          await viewportCapture(tab, row, 'mobile-glass-original')
          const mobileCanvas = tab.locator('canvas:visible').first()
          await mobileCanvas.scrollIntoViewIfNeeded()
          await settle(tab)
          const mobileHome = await completed(tab)
          const mobileBox = await mobileCanvas.boundingBox()
          if (!mobileBox)
            throw Error('Portrait orbit surface has no pointer bounds')
          await tab.mouse.move(
            mobileBox.x + mobileBox.width * 0.5,
            mobileBox.y + mobileBox.height * 0.5
          )
          await tab.mouse.wheel(0, 180)
          await settle(tab, { previous: mobileHome.frame })
          const mobileZoomed = await completed(tab)
          await tab.mouse.wheel(0, 3600)
          await settle(tab, { previous: mobileZoomed.frame })
          const mobileFar = await completed(tab)
          await tab.mouse.wheel(0, -3600)
          await settle(tab, { previous: mobileFar.frame })
          const mobileNear = await completed(tab)
          const portraitCamera = mobileHome.frame.camera
          check(
            row,
            'Portrait wheel input preserves a visible lens and uses both responsive zoom rails on the same camera',
            mobileBox.width < mobileBox.height &&
              [mobileZoomed, mobileFar, mobileNear].every(
                ({ frame }) => frame.camera.identity === portraitCamera.identity
              ) &&
              mobileZoomed.frame.camera.zoom >= portraitCamera.zoom * 0.6 &&
              mobileZoomed.frame.camera.zoom < portraitCamera.zoom * 0.99 &&
              Math.abs(
                mobileFar.frame.camera.zoom - portraitCamera.zoom * 0.5
              ) < 0.001 &&
              Math.abs(
                mobileNear.frame.camera.zoom - portraitCamera.zoom * 1.5
              ) < 0.001,
            { mobileBox, mobileHome, mobileZoomed, mobileFar, mobileNear }
          )
          sameProjectedPhase(
            row,
            'Portrait wheel zoom preserves the paused projected phase',
            mobileHome,
            mobileNear
          )
          await tab.getByRole('button', { name: 'Plane', exact: true }).focus()
          await tab.keyboard.press('Space')
          await settle(tab)
          check(
            row,
            'Keyboard activates geometry without pointer',
            (await tab
              .getByRole('button', { name: 'Plane', exact: true })
              .getAttribute('aria-pressed')) === 'true'
          )
          await tab.keyboard.press('Tab')
          const focus = await tab.evaluate(() => {
            const el = document.activeElement
            const style = el ? getComputedStyle(el) : null
            const rect = el?.getBoundingClientRect()
            return {
              tag: el?.tagName ?? null,
              text: el?.textContent?.trim() ?? null,
              visible:
                !!rect &&
                rect.width > 0 &&
                rect.height > 0 &&
                rect.left >= 0 &&
                rect.right <= innerWidth &&
                rect.top >= 0 &&
                rect.bottom <= innerHeight,
              focusVisible: el?.matches(':focus-visible') ?? false,
              outline: style
                ? {
                    style: style.outlineStyle,
                    width: style.outlineWidth,
                    color: style.outlineColor,
                    shadow: style.boxShadow,
                  }
                : null,
            }
          })
          check(
            row,
            'Keyboard Tab brings the next geometry button fully into view with a visible focus treatment',
            focus.tag === 'BUTTON' &&
              focus.text === 'Water' &&
              focus.visible &&
              focus.focusVisible &&
              focus.outline !== null &&
              ((focus.outline.style !== 'none' &&
                parseFloat(focus.outline.width) > 0) ||
                focus.outline.shadow !== 'none'),
            focus
          )
          await viewportCapture(tab, row, 'mobile-controls-focus')
          for (const label of [
            'Renderer backend',
            'Field of view',
            'Pixel density',
            'Roughness',
            'Deformation',
          ]) {
            const control =
              label === 'Renderer backend'
                ? tab.getByRole('combobox', { name: label })
                : tab.getByRole('slider', { name: new RegExp('^' + label) })
            await control.scrollIntoViewIfNeeded()
            const box = await control.boundingBox()
            check(
              row,
              label + ' remains visible and reachable on mobile',
              !!box &&
                box.width > 20 &&
                box.x >= -1 &&
                box.x + box.width <= 391,
              box
            )
          }
          const overflow = await tab.evaluate(() => ({
            document: document.documentElement.scrollWidth,
            viewport: innerWidth,
          }))
          check(
            row,
            'No mobile horizontal document overflow',
            overflow.document <= overflow.viewport + 1,
            overflow
          )
          await go(tab, '/customize-simple')
          await ready(tab, row)
          const nav = tab.getByRole('navigation', { name: 'Study navigation' })
          check(
            row,
            'Study link addresses identify actual public destinations',
            (await nav
              .getByRole('link', { name: 'Time Study', exact: true })
              .getAttribute('href')) === '/loop' &&
              (await nav
                .getByRole('link', { name: 'Glass Studio', exact: true })
                .getAttribute('href')) === '/'
          )
          await retireLastOwner(
            tab,
            row,
            'Before Canvas to Time Study link navigation'
          )
          await nav
            .getByRole('link', { name: 'Time Study', exact: true })
            .click()
          await ready(tab, row)
          check(
            row,
            'Time Study link renders its real route',
            new URL(tab.url()).pathname === '/loop' &&
              (await tab
                .getByRole('heading', {
                  level: 1,
                  name: 'Time Study',
                  exact: true,
                })
                .isVisible())
          )
          await surface(tab, row, 'mobile-time-study')
          await viewportCapture(tab, row, 'mobile-time-original')
          await retireLastOwner(
            tab,
            row,
            'Before Time to Canvas Study link navigation'
          )
          await tab
            .getByRole('navigation', { name: 'Study navigation' })
            .getByRole('link', { name: 'Canvas Study', exact: true })
            .click()
          await ready(tab, row)
          check(
            row,
            'Canvas Study link renders its real route',
            new URL(tab.url()).pathname === '/customize-simple'
          )
          await surface(tab, row, 'mobile-canvas-study')
          await viewportCapture(tab, row, 'mobile-canvas-original')
          await retireLastOwner(
            tab,
            row,
            'Before Canvas to Glass Studio link navigation'
          )
          await tab
            .getByRole('navigation', { name: 'Study navigation' })
            .getByRole('link', { name: 'Glass Studio', exact: true })
            .click()
          await ready(tab, row)
          check(
            row,
            'Glass navigation returns actual hydrated native scene',
            new URL(tab.url()).pathname === '/' &&
              (await tab
                .getByRole('checkbox', { name: /^Show glass/ })
                .isEnabled())
          )
        }
        const expected404 = row.expectedHDRFailure
        const unexpectedHTTP = row.browser.httpErrors.filter(
          (value) =>
            !(
              expected404 &&
              value.url === expected404.url &&
              value.status === 404
            )
        )
        const unexpectedNetwork = row.browser.requestFailures.filter(
          (value) =>
            !/(?:ERR_ABORTED|aborted|cancelled|canceled)/i.test(
              value.failure ?? ''
            )
        )
        // React can report its caught, deliberate HDR exception through console
        // and pageerror. Match the exact URL plus 404, never a broad HDR regex.
        const expectedError = (text) =>
          !!expected404 &&
          ((text.includes(expected404.url) && /404/.test(text)) ||
            (text.startsWith('Glass Studio could not initialize its scene.') &&
              /404/.test(text)))
        const unexpectedConsole = row.browser.consoleErrors.filter(
          (text) =>
            !expectedError(text) &&
            !(
              expected404 &&
              /^Failed to load resource: the server responded with a status of 404/.test(
                text
              ) &&
              row.browser.httpErrors.every(
                (value) => value.url === expected404.url
              )
            )
        )
        check(
          row,
          'No unrelated page exceptions, console errors, network or HTTP failures',
          !row.browser.pageErrors.filter((text) => !expectedError(text))
            .length &&
            !unexpectedConsole.length &&
            !unexpectedHTTP.length &&
            !unexpectedNetwork.length,
          {
            pageErrors: row.browser.pageErrors,
            unexpectedConsole,
            unexpectedHTTP,
            unexpectedNetwork,
            allRequestFailures: row.browser.requestFailures,
            warnings: row.browser.warnings,
          }
        )
      } catch (error) {
        await firstError(record, 'case', error)
        if (options.signal?.aborted) report.aborted = true
      } finally {
        if (record.errorCheckpoint) await record.errorCheckpoint
        for (const acquisition of record.acquisitions) acquisition.retire = true
        for (const responseAcquisition of record.responses)
          responseAcquisition.retire = true
        await checkpoint('retirement-started', row)
        row.sdkRetirement ??= {
          status: 'pending',
          boundary:
            'Same-document final Canvas owner removal before owned document closure',
          documents: [],
        }
        await checkpoint('diagnostics-release-started', row)
        // Page/browser/context listeners are local diagnostics, not ownership.
        // Keep actual error listeners until after the last owned close attempt.
        await Promise.all([...record.responses].map((entry) => entry.dispose()))
        for (const created of record.pages) await close(created, row)
        // Snapshot before the cleanup operation is registered: settlement must
        // never accidentally await its own original promise.
        const settling = [
          ...record.pending.keys(),
          ...record.routeTasks,
          ...(record.hashes ?? []),
          ...[...record.acquisitions].map((entry) => entry.promise),
          ...[...record.responses].flatMap((entry) =>
            [entry.promise, entry.disposalPromise].filter(Boolean)
          ),
        ]
        await cleanupAction(
          record,
          'original operation and route settlement',
          () => Promise.allSettled(settling)
        )
        if (
          record.pending.size ||
          record.routeTasks.size ||
          record.hashes?.size ||
          [...record.acquisitions].some(
            (entry) => entry.state === 'pending' || entry.state === 'unverified'
          ) ||
          [...record.responses].some(
            (entry) => !['disposed', 'rejected'].includes(entry.state)
          ) ||
          [...record.pages].some((created) => owned.has(created))
        ) {
          record.unverified = true
          const error = operationError(
            'cleanup-unverified',
            'Original owned operations/acquisition/response disposal/closure remain unresolved; late resources stay owned'
          )
          await firstError(record, 'owned cleanup settlement', error)
          stopReason ??= error
        }
        await cleanupAction(
          record,
          'owned diagnostics listener release',
          () => {
            for (const [target, event, listener] of record.listeners)
              target.off(event, listener)
            record.listeners.length = 0
          }
        )
        if (
          row.sdkRetirement.status !== 'verified' ||
          !row.sdkRetirement.documents.length ||
          [...record.pages].some(
            (created) =>
              !['verified', 'not-acquired'].includes(
                record.pageRetirements.get(created)?.status
              ) || !created.isClosed()
          )
        ) {
          record.unverified = true
          check(
            row,
            'Every owned document retires its actual final Canvas before closure',
            false,
            row.sdkRetirement
          )
        } else {
          check(
            row,
            'Every owned document retires its actual final Canvas before closure',
            true,
            row.sdkRetirement
          )
        }
        try {
          row.automatedEvidence = {
            status:
              row.errors.length ||
              row.checks.some((value) => value.passed === false) ||
              report.failures.some((value) => value.case === name)
                ? 'failed'
                : row.checks.some((value) => value.passed === null)
                  ? 'partial'
                  : row.checks.length
                    ? 'passed'
                    : 'failed',
            boundary:
              'Functional/native camera/uniform/lifecycle observations before optional host visual adjudication; not full twelve-case optical acceptance',
          }
          await adjudicateOriginals(row, record)
        } catch (error) {
          await firstError(record, 'original-image adjudication', error)
        }
        row.actionErrors = record.actionErrors.slice()
        row.ownership = {
          acquisitions: [...record.acquisitions].map(({ state }) => ({
            state,
          })),
          ownedPages: record.pages.size,
          pageClosed: [...record.pages].every((created) => created.isClosed()),
          unresolvedActions: [...record.pending.values()].map(
            ({ label, state }) => ({ label, state })
          ),
          unresolvedRoutes: record.routeTasks.size,
          fetchedResponses: [...record.responses].map((entry) => ({
            state: entry.state,
            error: entry.error ?? null,
            disposalError: entry.disposalError ?? null,
          })),
          cleanupStatus: record.unverified ? 'unverified' : 'settled',
        }
        row.status =
          row.errors.length ||
          row.checks.some((value) => value.passed === false) ||
          report.failures.some((value) => value.case === name)
            ? 'failed'
            : row.checks.some((value) => value.passed === null)
              ? 'partial'
              : row.checks.length
                ? 'passed'
                : 'failed'
        report.caseCoverage.finishedCaseIds.push(name)
        await checkpoint('case-finished', row)
        report.caseCoverage.remainingCaseIds = selected.filter(
          (id) =>
            !report.cases.some(
              (value) => value.name === id && value.status === 'passed'
            )
        )
        report.caseCoverage.unstartedCaseIds = selected.filter(
          (id) => !report.caseCoverage.startedCaseIds.includes(id)
        )
        row.remainingCaseIds = [...report.caseCoverage.remainingCaseIds]
        row.unstartedCaseIds = [...report.caseCoverage.unstartedCaseIds]
        if (options.onOutcome)
          try {
            await bounded(
              () =>
                options.onOutcome(
                  plain({
                    ...row,
                    captures: report.captures.filter(
                      (value) => value.case === name
                    ),
                    reportErrors: report.errors.filter(
                      (value) => value.case === name
                    ),
                    failures: report.failures.filter(
                      (value) => value.case === name
                    ),
                  }),
                  plain([
                    ...report.originals.slice(firstOriginal),
                    ...report.captures.filter((value) => value.case === name),
                  ])
                ),
              'case outcome persistence',
              { cleanup: true, record: null }
            )
          } catch (error) {
            await firstError(record, 'case outcome persistence', error)
            row.status = 'failed'
            stopReason ??= operationError(
              'outcome-persistence-failed',
              'Case outcome persistence failed',
              error
            )
          }
        record.finalized = true
        record.resolveInterrupt()
        activeCase = null
      }
    }
  } finally {
    runFinished = true
    for (const entry of acquisitions) entry.retire = true
    for (const created of [...owned])
      await close(created, pageOwners.get(created).row)
    report.callerPreserved =
      !page.isClosed() &&
      page.url() === originalURL &&
      originalPages.every((value) => context.pages().includes(value)) &&
      context.pages().every((value) => originalPages.includes(value))
    if (!report.callerPreserved)
      report.failures.push({
        case: 'caller-preservation',
        check:
          'Caller page URL and pre-existing pages remain intact; all owned pages close',
      })
  }
  report.evidenceBytes = captureBytes
  report.caseCoverage.remainingCaseIds = selected.filter(
    (id) =>
      !report.cases.some(
        (value) => value.name === id && value.status === 'passed'
      )
  )
  report.caseCoverage.unstartedCaseIds = selected.filter(
    (id) => !report.caseCoverage.startedCaseIds.includes(id)
  )
  report.ownership = {
    status:
      owned.size ||
      [...acquisitions].some(
        (entry) =>
          entry.state === 'pending' ||
          entry.state === 'unverified' ||
          entry.record.unverified ||
          entry.record.pending.size ||
          entry.record.routeTasks.size ||
          entry.record.hashes?.size ||
          [...entry.record.responses].some(
            (response) => !['disposed', 'rejected'].includes(response.state)
          )
      )
        ? 'unverified'
        : 'settled',
    openOwnedPages: owned.size,
    pendingAcquisitions: [...acquisitions]
      .filter((entry) => entry.state === 'pending')
      .map(({ caseName }) => caseName),
    lateAcquisitionsAlwaysRetired: [...acquisitions].every((entry) =>
      ['closed', 'rejected'].includes(entry.state)
    ),
  }
  if (stopReason) report.stopReason = errorFact(stopReason)
  report.status =
    stopReason ||
    report.failures.length ||
    report.errors.length ||
    report.cases.some((value) => value.status === 'failed')
      ? 'failed'
      : selected.length === manifest.length &&
          report.cases.length === selected.length &&
          report.cases.every((value) => value.status === 'passed')
        ? 'passed'
        : 'partial'
  await checkpoint('run-finished')
  if (stopReason) report.stopReason = errorFact(stopReason)
  if (report.failures.length || report.errors.length) report.status = 'failed'
  return report
}

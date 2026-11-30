import { createEnvironment } from '@shadergradient/three'
import { environmentManifest } from '@shadergradient/core'
import {
  AmbientLight,
  DataTexture,
  EquirectangularReflectionMapping,
  Scene,
  Texture,
} from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

let running = false

const normalize = (path) => `${path.replace(/\/+$/, '')}/`
const describeError = (error) => ({
  name: error?.name ?? typeof error,
  message: error?.message ?? String(error),
  code: error?.code,
  status: error?.response?.status,
  url: error?.response?.url,
})

/**
 * No renderer is constructed or qualified here. Copy into a public-package consumer.
 *
 * Scenarios: selected-assets (default), delayed-races, host-ownership, failures,
 * coalesced, all. Delayed cases require gate(event), optionally supplied through a
 * browser automation exposed binding. `held` must resolve only once route.fetch
 * has fetched the real normal asset and its response is being held. `release`
 * must fulfill that route with the fetched response, unchanged. `cleanup` must
 * release any remaining held routes, including on failure/cancellation. Events
 * contain { phase, case, urls, normalBasePath }; no private origin is assumed.
 * Gate return values are included as external evidence, not asserted as facts.
 *
 * Route each delayedBasePath/<case>/<preset>.hdr to the corresponding served
 * normalBasePath/<preset>.hdr. For failures, serve invalidBasePath/decode/city.hdr
 * as an actual non-HDR HTTP 200 response, and invalidBasePath/http/city.hdr as 404.
 * Capture request counts outside this module to corroborate native coalescing.
 * Retire the main fixture first; the HDRLoader prototype observer is exclusive.
 * Optional signal cancels waits; timeoutMs bounds each wait (default 15000ms).
 */
export async function runEnvironmentQualification({
  scenario = 'selected-assets',
  normalBasePath = '/hdr/',
  delayedBasePath = '/qualification-delayed/',
  invalidBasePath = '/qualification-invalid/',
  gate,
  signal,
  timeoutMs = 15000,
} = {}) {
  const report = {
    scenario,
    ok: false,
    assertions: [],
    acquisitions: [],
    textures: [],
    scenes: [],
    events: [],
    gates: [],
    cleanup: {},
  }
  if (running)
    return { ...report, error: { message: 'Qualification already running' } }
  running = true
  const descriptor = Object.getOwnPropertyDescriptor(
    HDRLoader.prototype,
    'load'
  )
  const original = HDRLoader.prototype.load
  const textureRecords = new Map()
  const handles = []
  const leases = []
  const borrowed = new Set()
  const hostOwned = new Set()
  const outstanding = new Set()
  const timers = new Set()
  let actor = 'sdk'
  let caseName = scenario
  let throwNext = false
  let closed = false
  let cleanupDisposing = false
  let sequence = 0

  function event(type, detail = {}) {
    report.events.push({
      sequence: ++sequence,
      case: caseName,
      type,
      ...detail,
    })
  }
  function expect(name, pass, evidence) {
    report.assertions.push({
      name,
      pass: Boolean(pass),
      ...(evidence === undefined ? {} : { evidence }),
    })
    if (!pass) throw new Error(`Environment qualification assertion: ${name}`)
  }
  function watch(texture, ownership) {
    if (!texture || textureRecords.has(texture))
      return textureRecords.get(texture)
    const record = {
      uuid: texture.uuid,
      ownership,
      isDataTexture: texture instanceof DataTexture,
      disposals: [],
    }
    const listener = () => {
      record.disposals.push({
        sequence: sequence + 1,
        phase: cleanupDisposing ? 'probe-cleanup' : 'exercise',
      })
      event('texture-dispose', {
        uuid: texture.uuid,
        ownership,
        phase: cleanupDisposing ? 'probe-cleanup' : 'exercise',
      })
    }
    record.listener = listener
    textureRecords.set(texture, record)
    report.textures.push(record)
    if (!closed) texture.addEventListener('dispose', listener)
    return record
  }
  function decoded(texture) {
    const image = texture?.image
    const data = image?.data
    let nonzero = 0
    let hash = 2166136261
    if (ArrayBuffer.isView(data)) {
      const bytes = new Uint8Array(
        data.buffer,
        data.byteOffset,
        data.byteLength
      )
      for (let i = 0; i < bytes.length; i++) {
        if (bytes[i] !== 0) nonzero++
        hash = Math.imul(hash ^ bytes[i], 16777619) >>> 0
      }
    }
    return {
      uuid: texture?.uuid,
      isDataTexture: texture instanceof DataTexture,
      width: image?.width,
      height: image?.height,
      arrayType: data?.constructor?.name,
      elements: data?.length ?? 0,
      bytes: data?.byteLength ?? 0,
      nonzeroBytes: nonzero,
      byteHash: hash >>> 0,
      firstValues: ArrayBuffer.isView(data)
        ? Array.from(data.subarray(0, 16))
        : [],
      mapping: texture?.mapping,
      colorSpace: texture?.colorSpace,
      type: texture?.type,
    }
  }
  function validDecode(name, evidence) {
    expect(
      name,
      evidence.isDataTexture &&
        evidence.width > 0 &&
        evidence.height > 0 &&
        evidence.elements === evidence.width * evidence.height * 4 &&
        evidence.nonzeroBytes > 0,
      evidence
    )
  }
  async function bounded(promise, label, cancellable = true) {
    let timer
    let abort
    try {
      return await Promise.race([
        Promise.resolve(promise),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Deadline: ${label}`)),
            timeoutMs
          )
          timers.add(timer)
          if (cancellable && signal) {
            abort = () => reject(new Error(`Cancelled: ${label}`))
            signal.addEventListener('abort', abort, { once: true })
            if (signal.aborted) abort()
          }
        }),
      ])
    } finally {
      clearTimeout(timer)
      timers.delete(timer)
      if (abort) signal.removeEventListener('abort', abort)
    }
  }
  async function checkpoint(phase, urls, cancellable = true) {
    if (typeof gate !== 'function')
      throw new Error(
        'This scenario requires gate({phase, case, urls, normalBasePath})'
      )
    const request = {
      phase,
      case: caseName,
      urls,
      normalBasePath: normalize(normalBasePath),
    }
    const response = await bounded(
      Promise.resolve().then(() => gate(request)),
      `gate ${phase} ${caseName}`,
      cancellable
    )
    report.gates.push({ ...request, response: response ?? null })
    return response
  }
  function observedLoad(url, onLoad, onProgress, onError) {
    const acquisition = {
      case: caseName,
      actor,
      url: String(url),
      outcome: 'pending',
    }
    const ownership = actor
    let resolve
    acquisition.settled = new Promise((done) => {
      resolve = done
    })
    report.acquisitions.push(acquisition)
    outstanding.add(acquisition)
    event('acquire', { actor: ownership, url: String(url) })
    function finish(outcome, detail) {
      acquisition.outcome = outcome
      Object.assign(acquisition, detail)
      outstanding.delete(acquisition)
      resolve(acquisition)
    }
    if (throwNext && actor === 'sdk') {
      throwNext = false
      const error = new Error(
        'Explicit qualification synchronous HDRLoader.load failure'
      )
      finish('synchronous-throw', { error: describeError(error) })
      throw error
    }
    try {
      const placeholder = original.call(
        this,
        url,
        (texture, ...rest) => {
          watch(texture, ownership)
          if (ownership === 'host') hostOwned.add(texture)
          const evidence = decoded(texture)
          event('native-load', {
            actor: ownership,
            url: String(url),
            texture: texture.uuid,
            decoded: evidence,
          })
          try {
            onLoad?.(texture, ...rest)
          } finally {
            // If a timed-out host request completes after cleanup, still retire it.
            if (
              closed &&
              ownership === 'host' &&
              textureRecords.get(texture).disposals.length === 0
            )
              texture.dispose()
            finish('loaded', { decoded: evidence, completed: texture.uuid })
          }
        },
        onProgress,
        (error) => {
          event('native-error', {
            actor: ownership,
            url: String(url),
            error: describeError(error),
          })
          try {
            onError?.(error)
          } finally {
            finish('error', { error: describeError(error) })
          }
        }
      )
      watch(placeholder, ownership)
      if (ownership === 'host') hostOwned.add(placeholder)
      acquisition.placeholder = placeholder.uuid
      acquisition.immediate = decoded(placeholder)
      event('placeholder', {
        actor: ownership,
        url: String(url),
        texture: placeholder.uuid,
        decoded: acquisition.immediate,
      })
      return placeholder
    } catch (error) {
      finish('synchronous-throw', { error: describeError(error) })
      throw error
    }
  }
  function newBorrowed() {
    const texture = new Texture()
    borrowed.add(texture)
    watch(texture, 'borrowed-host')
    return texture
  }
  function lease(scene = new Scene()) {
    let active = true
    const value = {
      scene,
      owner: Symbol('qualification-consumer'),
      get active() {
        return active
      },
      release() {
        active = false
      },
    }
    leases.push(value)
    const sceneRecord = { uuid: scene.uuid, snapshots: [] }
    report.scenes.push(sceneRecord)
    return value
  }
  function setup() {
    const holder = { lease: lease() }
    const transitions = []
    const errors = []
    const invalidations = []
    let handle
    function snapshot(type, state) {
      const scene = holder.lease.scene
      const item = {
        type,
        state: state?.status,
        environment: scene.environment?.uuid ?? null,
        ambient: handle?.ambient.intensity,
        active: holder.lease.active,
      }
      report.scenes
        .find((entry) => entry.uuid === scene.uuid)
        .snapshots.push(item)
      event(type, item)
    }
    handle = createEnvironment({
      get lease() {
        return holder.lease
      },
      invalidate() {
        invalidations.push(sequence + 1)
        snapshot('invalidate', handle.state)
      },
      onState(state) {
        transitions.push(state.status)
        snapshot('state', state)
      },
      onError(error) {
        errors.push(describeError(error))
        event('environment-error', { error: describeError(error) })
      },
    })
    watch(handle.ambient, 'sdk-ambient')
    handles.push(handle)
    expect(
      'actual AmbientLight and initially disabled',
      handle.ambient instanceof AmbientLight &&
        handle.state.status === 'disabled'
    )
    return { handle, holder, transitions, errors, invalidations, snapshot }
  }
  const settings = (
    envPreset = 'city',
    lightType = 'env',
    brightness = 1.2
  ) => ({ envPreset, lightType, brightness })
  function update(context, value, path) {
    const start = report.acquisitions.length
    context.handle.update(value, path)
    context.snapshot('after-update', context.handle.state)
    return report.acquisitions.slice(start)
  }
  async function settled(acquisitions) {
    await bounded(
      Promise.all(acquisitions.map((entry) => entry.settled)),
      'native HDR callbacks'
    )
  }
  function once(acquisitions, name) {
    const ids = new Set(
      acquisitions
        .flatMap((entry) => [entry.placeholder, entry.completed])
        .filter(Boolean)
    )
    expect(
      name,
      [...ids].every(
        (id) =>
          report.textures.find((entry) => entry.uuid === id)?.disposals
            .length === 1
      ),
      [...ids].map((id) => {
        const texture = report.textures.find((entry) => entry.uuid === id)
        return { uuid: id, disposals: texture?.disposals }
      })
    )
  }
  function retire(context) {
    context.handle.dispose()
    context.handle.dispose()
    expect(
      'ambient detached on idempotent dispose',
      context.handle.ambient.parent === null
    )
    expect(
      'ambient disposed once',
      textureRecords.get(context.handle.ambient).disposals.length === 1
    )
  }

  async function selectedAssets() {
    for (const preset of ['city', 'dawn', 'lobby']) {
      caseName = `selected-${preset}`
      const context = setup()
      const host = newBorrowed()
      context.holder.lease.scene.environment = host
      const initial = update(context, settings(preset, '3d', 2), normalBasePath)
      expect('3d has no HDR acquisition', initial.length === 0)
      expect(
        '3d ambient brightness times PI',
        context.handle.ambient.intensity === 2 * Math.PI &&
          context.handle.state.status === 'disabled'
      )
      const acquisitions = update(
        context,
        settings(preset),
        `${normalize(normalBasePath)}//`
      )
      expect(
        'exactly selected manifest URL',
        acquisitions.length === 1 &&
          acquisitions[0].url ===
            normalize(normalBasePath) + environmentManifest[preset],
        acquisitions.map((entry) => entry.url)
      )
      expect(
        'loading ambient and host preserved',
        context.handle.state.status === 'loading' &&
          context.handle.ambient.intensity === 0.4 &&
          context.holder.lease.scene.environment === host
      )
      expect(
        'immediate native DataTexture placeholder is undecoded',
        acquisitions[0].immediate.isDataTexture &&
          acquisitions[0].immediate.elements === 0,
        acquisitions[0].immediate
      )
      await settled(acquisitions)
      validDecode(`${preset} actual decoded HDR data`, acquisitions[0].decoded)
      expect(
        'ready texture installed with equirectangular mapping',
        context.handle.state.status === 'ready' &&
          context.handle.ambient.intensity === 0 &&
          context.holder.lease.scene.environment?.uuid ===
            acquisitions[0].completed &&
          context.holder.lease.scene.environment.mapping ===
            EquirectangularReflectionMapping
      )
      const readyTexture = context.holder.lease.scene.environment
      const brightness = update(
        context,
        settings(preset, 'env', 7),
        normalBasePath
      )
      expect(
        'brightness-only does not reacquire or replace',
        brightness.length === 0 &&
          context.holder.lease.scene.environment === readyTexture &&
          context.handle.ambient.intensity === 0
      )
      retire(context)
      expect(
        'captured host restored',
        context.holder.lease.scene.environment === host
      )
      expect(
        'borrowed host not SDK-disposed',
        textureRecords.get(host).disposals.length === 0
      )
      once(
        acquisitions,
        'placeholder and eventual texture disposed exactly once (aliases deduplicated)'
      )
      expect(
        'selected state transitions and no errors',
        context.transitions.join(',') === 'disabled,loading,ready' &&
          context.errors.length === 0,
        context.transitions
      )
    }
  }

  async function delayedCase(kind) {
    caseName = kind
    const context = setup()
    const hostStart = newBorrowed()
    const hostDuring = newBorrowed()
    const oldScene = context.holder.lease.scene
    oldScene.environment = hostStart
    const path = normalize(delayedBasePath) + kind + '/'
    const acquisitions = update(context, settings(), path)
    expect('delayed selected request acquired once', acquisitions.length === 1)
    const urls = acquisitions.map((entry) => entry.url)
    await checkpoint('held', urls)
    expect('real callback still held', acquisitions[0].outcome === 'pending')
    const brightnessOnly = update(context, settings('city', 'env', 9), path)
    expect(
      'brightness-only during held load does not reacquire',
      brightnessOnly.length === 0 &&
        context.handle.ambient.intensity === 0.4 &&
        acquisitions[0].outcome === 'pending'
    )
    oldScene.environment = hostDuring
    let replacement = []
    if (kind === 'selection')
      replacement = update(context, settings('dawn'), normalBasePath)
    else if (kind === 'base-path')
      replacement = update(context, settings(), normalBasePath)
    else if (kind === 'light-type')
      update(context, settings('city', '3d', 3), path)
    else if (kind === 'lease-switch') {
      context.holder.lease.release()
      context.holder.lease = lease()
      replacement = update(context, settings(), normalBasePath)
    } else if (kind === 'release-lease') {
      retire(context)
      context.holder.lease.release()
    } else if (kind === 'dispose') retire(context)
    if (kind !== 'host-capture')
      once(
        acquisitions,
        'pending native placeholder disposed immediately at retirement'
      )
    await settled(replacement)
    const before = {
      transitions: context.transitions.length,
      errors: context.errors.length,
      invalidations: context.invalidations.length,
      environment: context.holder.lease.scene.environment,
    }
    await checkpoint('release', urls)
    await settled(acquisitions)
    validDecode(
      'held network response actually decoded',
      acquisitions[0].decoded
    )
    if (kind === 'host-capture') {
      expect(
        'host change during load captured at installation',
        context.handle.state.status === 'ready' &&
          oldScene.environment?.uuid === acquisitions[0].completed
      )
      update(context, settings('city', '3d'), path)
      expect(
        'installation-time host restored, not request-start host',
        oldScene.environment === hostDuring
      )
      const second = update(context, settings(), normalBasePath)
      await settled(second)
      const hostReplacement = newBorrowed()
      oldScene.environment = hostReplacement
      retire(context)
      expect(
        'host replacement survives SDK teardown',
        oldScene.environment === hostReplacement
      )
      once(second, 'host-replaced owned texture disposed once')
    } else {
      expect(
        'late success has no state/error/invalidation authority',
        context.transitions.length === before.transitions &&
          context.errors.length === before.errors &&
          context.invalidations.length === before.invalidations,
        {
          before: {
            states: before.transitions,
            errors: before.errors,
            invalidations: before.invalidations,
          },
          after: {
            states: context.transitions.length,
            errors: context.errors.length,
            invalidations: context.invalidations.length,
          },
        }
      )
      expect(
        'late success cannot overwrite current scene environment',
        context.holder.lease.scene.environment === before.environment
      )
      if (kind === 'lease-switch')
        expect(
          'old scene host replacement survives',
          oldScene.environment === hostDuring
        )
      if (kind === 'light-type')
        expect(
          '3d survives late callback',
          context.handle.state.status === 'disabled' &&
            context.handle.ambient.intensity === 3 * Math.PI
        )
      retire(context)
      expect(
        'host replacement survives retirement',
        oldScene.environment === hostDuring
      )
    }
    once(
      acquisitions.concat(replacement),
      'late/installed native textures disposed once'
    )
    expect(
      'borrowed environments never SDK-disposed',
      [...borrowed].every(
        (texture) => textureRecords.get(texture).disposals.length === 0
      )
    )
  }

  async function failures() {
    for (const kind of ['synchronous', 'decode', 'http']) {
      caseName = `failure-${kind}`
      const context = setup()
      const host = newBorrowed()
      context.holder.lease.scene.environment = host
      throwNext = kind === 'synchronous'
      const acquisitions = update(
        context,
        settings(),
        normalize(invalidBasePath) + kind + '/'
      )
      await settled(acquisitions)
      expect('one real loader acquisition attempt', acquisitions.length === 1)
      expect(
        'typed environment error delivered once',
        context.handle.state.status === 'error' &&
          context.errors.length === 1 &&
          context.errors[0].code === 'environment',
        context.errors
      )
      expect(
        'loading/error ambient fallback and host preserved',
        context.handle.ambient.intensity === 0.4 &&
          context.holder.lease.scene.environment === host
      )
      expect(
        'loading then error state observed',
        context.transitions.join(',') === 'loading,error',
        context.transitions
      )
      expect(
        'failure has no decoded success',
        acquisitions[0].outcome ===
          (kind === 'synchronous' ? 'synchronous-throw' : 'error') &&
          !acquisitions[0].decoded,
        acquisitions[0].error
      )
      if (kind === 'http')
        expect(
          'actual HTTP 404 error',
          acquisitions[0].error.status === 404,
          acquisitions[0].error
        )
      if (kind === 'decode')
        expect(
          'actual HDR decoder rejected HTTP response',
          acquisitions[0].error.message.startsWith('THREE.HDRLoader:'),
          acquisitions[0].error
        )
      once(acquisitions, 'failure placeholder disposed exactly once')
      retire(context)
      once(acquisitions, 'failure teardown does not double-dispose placeholder')
    }
  }

  async function coalesced() {
    caseName = 'coalesced'
    const context = setup()
    const path = normalize(delayedBasePath) + 'coalesced/'
    const url = path + environmentManifest.city
    const start = report.acquisitions.length
    actor = 'host'
    try {
      new HDRLoader().load(
        url,
        () => {},
        undefined,
        () => {}
      )
    } finally {
      actor = 'sdk'
    }
    const host = report.acquisitions[start]
    const sdk = update(context, settings(), path)
    expect(
      'host and SDK use identical native loader URL',
      host.url === sdk[0]?.url && host.actor === 'host'
    )
    await checkpoint('held', [url])
    expect(
      'both real callbacks pending before SDK retirement',
      host.outcome === 'pending' && sdk[0].outcome === 'pending'
    )
    retire(context)
    once(sdk, 'SDK coalesced placeholder retired immediately')
    const before = [
      context.transitions.length,
      context.errors.length,
      context.invalidations.length,
    ]
    await checkpoint('release', [url])
    await settled([host, ...sdk])
    validDecode(
      'host request remains successful after SDK retirement',
      host.decoded
    )
    validDecode(
      'retired SDK callback also observes genuine decode',
      sdk[0].decoded
    )
    expect(
      'host and SDK have distinct texture ownership',
      host.completed !== sdk[0].completed
    )
    expect(
      'host texture is not SDK-disposed',
      report.textures.find((entry) => entry.uuid === host.completed).disposals
        .length === 0
    )
    expect(
      'coalesced retired SDK has no publication authority',
      before.join(',') ===
        [
          context.transitions.length,
          context.errors.length,
          context.invalidations.length,
        ].join(',') && context.holder.lease.scene.environment === null
    )
    once(sdk, 'coalesced SDK texture disposed once after late decode')
    // Network request count is external evidence: two load calls are not two HTTP requests.
  }

  try {
    expect(
      'finite positive deadline',
      Number.isFinite(timeoutMs) && timeoutMs > 0
    )
    expect(
      'known scenario',
      [
        'selected-assets',
        'host-ownership',
        'delayed-races',
        'failures',
        'coalesced',
        'all',
      ].includes(scenario)
    )
    Object.defineProperty(HDRLoader.prototype, 'load', {
      configurable: true,
      writable: true,
      value: observedLoad,
    })
    if (scenario === 'selected-assets' || scenario === 'all')
      await selectedAssets()
    if (scenario === 'host-ownership' || scenario === 'all')
      await delayedCase('host-capture')
    if (scenario === 'delayed-races' || scenario === 'all') {
      for (const kind of [
        'selection',
        'base-path',
        'light-type',
        'lease-switch',
        'release-lease',
        'dispose',
      ])
        await delayedCase(kind)
    }
    if (scenario === 'failures' || scenario === 'all') await failures()
    if (scenario === 'coalesced' || scenario === 'all') await coalesced()
    report.ok = true
  } catch (error) {
    report.error = describeError(error)
  } finally {
    // Revoke SDK authority before releasing gates; do not abort shared FileLoader work.
    try {
      for (const handle of handles) handle.dispose()
      for (const value of leases) value.release()
      if (typeof gate === 'function') {
        try {
          await checkpoint(
            'cleanup',
            [...outstanding].map((entry) => entry.url),
            false
          )
        } catch (error) {
          report.cleanup.gateError = describeError(error)
          report.ok = false
        }
      }
      try {
        await bounded(
          Promise.all([...outstanding].map((entry) => entry.settled)),
          'cleanup native settlement',
          false
        )
      } catch (error) {
        report.cleanup.settlementError = describeError(error)
        report.ok = false
      }
      report.cleanup.pending = [...outstanding].map((entry) => ({
        url: entry.url,
        actor: entry.actor,
      }))
      report.cleanup.borrowedDisposedBeforeProbeCleanup = [...borrowed]
        .filter((texture) => textureRecords.get(texture).disposals.length !== 0)
        .map((texture) => texture.uuid)
      if (report.cleanup.borrowedDisposedBeforeProbeCleanup.length)
        report.ok = false
      report.cleanup.sdkResourcesNotDisposedOnce = [...textureRecords.values()]
        .filter(
          (entry) =>
            (entry.ownership === 'sdk' || entry.ownership === 'sdk-ambient') &&
            entry.disposals.length !== 1
        )
        .map((entry) => ({
          uuid: entry.uuid,
          disposals: entry.disposals.length,
        }))
      if (report.cleanup.sdkResourcesNotDisposedOnce.length) report.ok = false
      cleanupDisposing = true
      for (const value of leases) value.scene.environment = null
      for (const texture of borrowed) texture.dispose()
      for (const texture of hostOwned)
        if (textureRecords.get(texture).disposals.length === 0)
          texture.dispose()
      for (const [resource, record] of textureRecords) {
        if (
          (record.ownership === 'sdk' || record.ownership === 'sdk-ambient') &&
          record.disposals.length === 0
        ) {
          resource.removeFromParent?.()
          resource.dispose()
        }
      }
      report.cleanup.ambientDetached = handles.every(
        (handle) => handle.ambient.parent === null
      )
      report.cleanup.ambientDisposedOnce = handles.every(
        (handle) => textureRecords.get(handle.ambient).disposals.length === 1
      )
      if (
        !report.cleanup.ambientDetached ||
        !report.cleanup.ambientDisposedOnce
      )
        report.ok = false
    } catch (error) {
      report.cleanup.error = describeError(error)
      report.ok = false
    } finally {
      closed = true
      for (const [texture, record] of textureRecords) {
        texture.removeEventListener('dispose', record.listener)
        delete record.listener
      }
      for (const timer of timers) clearTimeout(timer)
      if (
        Object.getOwnPropertyDescriptor(HDRLoader.prototype, 'load')?.value ===
        observedLoad
      ) {
        if (descriptor)
          Object.defineProperty(HDRLoader.prototype, 'load', descriptor)
        else delete HDRLoader.prototype.load
      }
      report.cleanup.prototypeRestored = HDRLoader.prototype.load === original
      if (!report.cleanup.prototypeRestored) report.ok = false
      running = false
      for (const acquisition of report.acquisitions) delete acquisition.settled
    }
  }
  return report
}

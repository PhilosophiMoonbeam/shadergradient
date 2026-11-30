// Serialized by page.addInitScript; keep every dependency inside this function.
export function installPerformanceProbe(initialLabel) {
  const apiName = '__shaderGradientPerformanceProbe'
  if (Object.hasOwn(window, apiName))
    throw new Error('Performance probe already installed')
  if (
    typeof initialLabel !== 'string' ||
    !initialLabel ||
    initialLabel.length > 256
  ) {
    throw new Error('Initial performance owner label must be bounded')
  }

  const owners = new Map()
  const patches = []
  const gpuListeners = []
  const coverage = { canvas: [], webgl2: [], webgpu: [] }
  const ids = new WeakMap()
  const canvasIds = new WeakMap()
  const renderCanvases = new WeakMap()
  const glContexts = new WeakMap()
  const gpuContexts = new WeakMap()
  const devices = new WeakMap()
  const queues = new WeakMap()
  const textures = new WeakMap()
  const views = new WeakMap()
  const encoders = new WeakMap()
  const passes = new WeakMap()
  const buffers = new WeakMap()
  const copyDestinations = new WeakMap()
  const unknown = Symbol('unobserved WebIDL input')
  const arrayIterator = Array.prototype[Symbol.iterator]
  const arrayIteratorPrototype = Object.getPrototypeOf([][Symbol.iterator]())
  const arrayIteratorNext = arrayIteratorPrototype.next
  let nextId = 0
  let active = null
  let last = null
  let restoration = null
  let retiredFault = null

  function identity(map, object) {
    let id = map.get(object)
    if (id === undefined) {
      id = ++nextId
      map.set(object, id)
    }
    return id
  }

  function error(owner, detail) {
    if (!owner || owner.errors.has(detail)) return
    if (owner.retired) retiredFault ??= { label: owner.label, detail }
    if (owner.errors.size < 32) owner.errors.add(detail)
    else owner.errors.add('Probe error evidence bound exceeded')
  }

  function recordLate(owner, kind) {
    if (!owner?.retired) return
    owner.late[kind]++
    retiredFault ??= { label: owner.label, detail: `Late native ${kind}` }
  }

  function begin(label) {
    if (restoration) throw new Error('Performance probe is restored')
    if (active)
      throw new Error(`Performance owner still active: ${active.label}`)
    if (
      typeof label !== 'string' ||
      !label ||
      label.length > 256 ||
      owners.has(label)
    ) {
      throw new Error('Performance owner label must be bounded and unique')
    }
    if (owners.size >= 512) {
      error(last, 'Performance owner evidence bound exceeded')
      throw new Error('Performance owner evidence bound exceeded')
    }
    active = last = {
      label,
      backend: null,
      retired: false,
      pendingSubmissions: 0,
      counts: {
        glDraws: 0,
        glDefaultDraws: 0,
        gpuEncodedDraws: 0,
        gpuSubmittedDraws: 0,
        gpuDefaultSubmittedDraws: 0,
        submissions: 0,
        copies: 0,
        gpuDestroyCalls: 0,
      },
      late: { draws: 0, submissions: 0, copies: 0 },
      admissions: [],
      copyPaths: new Map(),
      errors: new Set(),
    }
    owners.set(label, active)
    for (const issue of coverage.canvas) error(active, issue)
  }

  function ownerFor(label) {
    const owner = owners.get(label)
    if (!owner) throw new Error(`Unknown performance owner: ${label}`)
    return owner
  }

  function snapshot(label) {
    const owner = ownerFor(label)
    return {
      label,
      backend: owner.backend,
      at: performance.now(),
      retired: owner.retired,
      counts: { ...owner.counts },
      late: { ...owner.late },
      admissions: owner.admissions.map((admission) => ({ ...admission })),
      copyPaths: Array.from(owner.copyPaths.values(), (path) => ({ ...path })),
      pendingSubmissions: owner.pendingSubmissions,
      errors: [...owner.errors],
      retiredFault: retiredFault && { ...retiredFault },
    }
  }

  function retire(label) {
    const owner = ownerFor(label)
    if (active !== owner)
      throw new Error(`Performance owner is not active: ${label}`)
    owner.retired = true
    active = null
    return snapshot(label)
  }

  function admit(backend, receiver, canvas, device) {
    if (!active) {
      error(last, `New ${backend} context outside an active owner`)
      return null
    }
    const owner = active
    const previous = renderCanvases.get(canvas)
    if (previous || owner.admissions.length !== 0) {
      owner.backend = 'ambiguous'
      error(
        owner,
        'Multiple rendering admissions in one owner or reuse across owners'
      )
      if (previous)
        error(previous.owner, 'Rendering canvas reused across admissions')
    } else {
      owner.backend = backend
    }
    if (owner.admissions.length >= 16) {
      error(owner, 'Rendering admission evidence bound exceeded')
      return null
    }
    const admission = {
      backend,
      contextId: identity(ids, receiver),
      canvasId: identity(canvasIds, canvas),
    }
    if (device) admission.deviceId = identity(ids, device)
    owner.admissions.push(admission)
    for (const issue of coverage[backend]) error(owner, issue)
    const record = { owner, canvasId: admission.canvasId }
    if (!previous) renderCanvases.set(canvas, record)
    return record
  }

  function descriptorEquals(left, right) {
    return (
      left?.value === right.value &&
      left?.get === right.get &&
      left?.set === right.set &&
      left?.writable === right.writable &&
      left?.enumerable === right.enumerable &&
      left?.configurable === right.configurable
    )
  }

  function patch(prototype, name, group, observe) {
    const original =
      prototype && Object.getOwnPropertyDescriptor(prototype, name)
    if (typeof original?.value !== 'function') {
      coverage[group].push(`Native observation unavailable: ${group}.${name}`)
      return
    }
    const value = new Proxy(original.value, {
      apply(target, receiver, args) {
        // Propagate the native result/exception before touching evidence.
        const result = Reflect.apply(target, receiver, args)
        if (!restoration) {
          try {
            observe(receiver, args, result)
          } catch {
            error(active ?? last, `Native observation failed: ${group}.${name}`)
          }
        }
        return result
      },
    })
    const installed = { ...original, value }
    try {
      Object.defineProperty(prototype, name, installed)
      patches.push({ prototype, name, group, original, installed })
    } catch {
      coverage[group].push(
        `Native observation could not install: ${group}.${name}`
      )
    }
  }

  function restore() {
    if (!restoration) {
      const restored = []
      const conflicts = []
      // Disable observation even if a newer wrapper retains one of our wrappers.
      restoration = { restored, conflicts }
      for (const { prototype, name, group, original, installed } of patches) {
        const slot = `${group}.${name}`
        try {
          const current = Object.getOwnPropertyDescriptor(prototype, name)
          if (!descriptorEquals(current, installed)) {
            conflicts.push(slot)
            continue
          }
          Object.defineProperty(prototype, name, original)
          restored.push(slot)
        } catch {
          conflicts.push(slot)
        }
      }
      for (const { device, listener } of gpuListeners) {
        const live = device.deref()
        if (live) removeEvent.call(live, 'uncapturederror', listener)
      }
      gpuListeners.length = 0
    }
    return {
      restored: [...restoration.restored],
      conflicts: [...restoration.conflicts],
    }
  }

  // Observe only data fields. Re-reading getters or a nonstandard iterator can
  // run application code a second time or describe different native inputs.
  function field(object, key) {
    if (object == null) return undefined
    if (typeof object !== 'object' && typeof object !== 'function')
      return unknown
    for (let value = object; value; value = Object.getPrototypeOf(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (descriptor)
        return Object.hasOwn(descriptor, 'value') ? descriptor.value : unknown
    }
    return undefined
  }

  function sequenceLength(value) {
    if (
      !Array.isArray(value) ||
      field(value, Symbol.iterator) !== arrayIterator ||
      field(arrayIteratorPrototype, 'next') !== arrayIteratorNext
    )
      return -1
    const length = field(value, 'length')
    return Number.isInteger(length) && length >= 0 && length <= 1024
      ? length
      : -1
  }

  const gl2 = window.WebGL2RenderingContext?.prototype
  const gl1 = window.WebGLRenderingContext?.prototype
  const glParameter = gl2?.getParameter
  const glLost = gl2?.isContextLost
  const canvas2d = window.CanvasRenderingContext2D?.prototype
  const offscreen2d = window.OffscreenCanvasRenderingContext2D?.prototype

  function getContext(canvas, _args, context) {
    if (context && gl2?.isPrototypeOf(context)) {
      const record = glContexts.get(context)
      if (!record) {
        const admitted = admit('webgl2', context, canvas)
        if (admitted) glContexts.set(context, admitted)
      }
    } else if (context && gl1?.isPrototypeOf(context)) {
      error(active ?? last, 'Observed unsupported WebGL1 context')
    }
  }

  patch(window.HTMLCanvasElement?.prototype, 'getContext', 'canvas', getContext)
  if (window.OffscreenCanvas) {
    patch(window.OffscreenCanvas.prototype, 'getContext', 'canvas', getContext)
  }

  function glDraw(receiver) {
    const record = glContexts.get(receiver)
    if (!record) {
      error(active ?? last, 'WebGL2 draw from an unadmitted context')
      return
    }
    if (glLost.call(receiver)) return
    const { owner } = record
    owner.counts.glDraws++
    // DRAW_FRAMEBUFFER_BINDING, not READ_FRAMEBUFFER_BINDING. Never consume GL errors.
    if (glParameter.call(receiver, 0x8ca6) === null)
      owner.counts.glDefaultDraws++
    recordLate(owner, 'draws')
  }

  if (gl2) {
    for (const name of [
      'drawArrays',
      'drawElements',
      'drawArraysInstanced',
      'drawElementsInstanced',
      'drawRangeElements',
    ]) {
      patch(gl2, name, 'webgl2', glDraw)
    }
  }

  function canvasCopy(canvasGetter) {
    return (receiver, args) => {
      const source = renderCanvases.get(args[0])
      if (!source) return
      const { owner, canvasId: sourceCanvasId } = source
      const canvas = canvasGetter.call(receiver)
      const previous = copyDestinations.get(canvas)
      if (previous && previous !== owner) {
        error(owner, 'Copy destination shared across rendering owners')
        error(previous, 'Copy destination shared across rendering owners')
      } else if (!previous) {
        copyDestinations.set(canvas, owner)
      }
      const destinationCanvasId = identity(canvasIds, canvas)
      owner.counts.copies++
      recordLate(owner, 'copies')
      let path = owner.copyPaths.get(destinationCanvasId)
      if (!path) {
        if (owner.copyPaths.size >= 32) {
          error(owner, 'Canvas copy path evidence bound exceeded')
          return
        }
        path = { sourceCanvasId, destinationCanvasId, copies: 0, lateCopies: 0 }
        owner.copyPaths.set(destinationCanvasId, path)
      }
      if (path.sourceCanvasId !== sourceCanvasId) {
        error(owner, 'Copy destination has multiple rendering sources')
        return
      }
      path.copies++
      if (owner.retired) path.lateCopies++
    }
  }

  for (const prototype of [canvas2d, offscreen2d]) {
    if (prototype) {
      const canvasGetter = Object.getOwnPropertyDescriptor(
        prototype,
        'canvas'
      )?.get
      if (canvasGetter)
        patch(prototype, 'drawImage', 'canvas', canvasCopy(canvasGetter))
      else
        coverage.canvas.push(
          'Native observation unavailable: 2D canvas receiver'
        )
    }
  }

  const gpuCanvas = window.GPUCanvasContext?.prototype
  const gpuDevice = window.GPUDevice?.prototype
  const addEvent = window.EventTarget.prototype.addEventListener
  const removeEvent = window.EventTarget.prototype.removeEventListener

  function deviceInfo(device) {
    let record = devices.get(device)
    if (!record) {
      record = { owner: null, contextId: null, pending: null, destroyed: false }
      devices.set(device, record)
      const queue = queueGetter.call(device)
      const observed = queues.get(queue)
      queues.set(queue, { device: record, pending: observed?.pending ?? null })
    }
    return record
  }

  function pendingDeviceActivity(info, kind) {
    const owner = active ?? last
    if (!owner) return
    info.pending ??= { owner, draws: 0, destroys: 0 }
    if (info.pending.owner !== owner || owner.retired) {
      error(info.pending.owner, 'GPU activity without an admitted device owner')
      error(owner, 'GPU activity without an admitted device owner')
      return
    }
    info.pending[kind]++
  }

  const queueGetter =
    gpuDevice && Object.getOwnPropertyDescriptor(gpuDevice, 'queue')?.get
  const gpuCanvasGetter =
    gpuCanvas && Object.getOwnPropertyDescriptor(gpuCanvas, 'canvas')?.get
  if (gpuCanvas && gpuDevice && queueGetter && gpuCanvasGetter) {
    patch(gpuCanvas, 'configure', 'webgpu', (context, args) => {
      const device = field(args[0], 'device')
      if (device === unknown || !device) {
        error(
          active ?? last,
          'GPU configure device was not passively observable'
        )
        return
      }
      const info = deviceInfo(device)
      const canvas = gpuCanvasGetter.call(context)
      let record = gpuContexts.get(context)
      if (!record) {
        const admitted = admit('webgpu', context, canvas, device)
        if (!admitted) return
        record = {
          ...admitted,
          device: info,
          currentTextureId: null,
          configured: false,
        }
        gpuContexts.set(context, record)
      }
      const { owner } = record
      if (
        record.device !== info ||
        (info.owner &&
          (info.owner !== owner || info.contextId !== ids.get(context)))
      ) {
        error(owner, 'GPU device or canvas ownership is ambiguous')
        error(info.owner, 'GPU device or canvas ownership is ambiguous')
        owner.backend = 'ambiguous'
        return
      }
      record.currentTextureId = null
      record.configured = true
      if (!info.owner) {
        info.owner = owner
        info.contextId = ids.get(context)
        if (info.pending) {
          if (info.pending.owner !== owner) {
            error(
              info.pending.owner,
              'GPU activity preceded device admission for another owner'
            )
            error(
              owner,
              'GPU activity preceded device admission for another owner'
            )
          } else {
            owner.counts.gpuEncodedDraws += info.pending.draws
            owner.counts.gpuDestroyCalls += info.pending.destroys
          }
          info.pending = null
        }
        const queue = queues.get(queueGetter.call(device))
        if (queue.pending) {
          const pending = queue.pending
          pending.owner.pendingSubmissions -= pending.submissions
          if (pending.owner !== owner) {
            error(
              pending.owner,
              'GPU submissions preceded device admission for another owner'
            )
            error(
              owner,
              'GPU submissions preceded device admission for another owner'
            )
          } else {
            owner.counts.submissions += pending.submissions - pending.unobserved
            owner.counts.gpuSubmittedDraws += pending.draws
            if (pending.unobserved)
              error(owner, 'Unobserved command buffers in GPU queue submission')
          }
          queue.pending = null
        }
        if (gpuListeners.length >= 512) {
          error(owner, 'GPU validation listener evidence bound exceeded')
        } else {
          const listener = () =>
            error(owner, 'Device raised an uncaptured WebGPU error')
          addEvent.call(device, 'uncapturederror', listener)
          gpuListeners.push({ device: new WeakRef(device), listener })
        }
      }
    })

    patch(gpuCanvas, 'unconfigure', 'webgpu', (context) => {
      const record = gpuContexts.get(context)
      if (record) record.configured = false
    })
    patch(
      gpuCanvas,
      'getCurrentTexture',
      'webgpu',
      (context, _args, texture) => {
        const record = gpuContexts.get(context)
        if (!record?.configured) {
          error(
            record?.owner ?? active ?? last,
            'GPU texture from an unadmitted canvas configuration'
          )
          return
        }
        const textureId = identity(ids, texture)
        record.currentTextureId = textureId
        textures.set(texture, { record, textureId })
      }
    )
    patch(
      window.GPUTexture?.prototype,
      'createView',
      'webgpu',
      (texture, _args, view) => {
        const target = textures.get(texture)
        if (target) views.set(view, target)
      }
    )
    patch(gpuDevice, 'destroy', 'webgpu', (device) => {
      const info = deviceInfo(device)
      info.destroyed = true
      if (info.owner) {
        info.owner.counts.gpuDestroyCalls++
        if (info.owner.retired) error(info.owner, 'Late native device destroy')
      } else pendingDeviceActivity(info, 'destroys')
    })
    patch(
      gpuDevice,
      'createCommandEncoder',
      'webgpu',
      (device, _args, encoder) => {
        encoders.set(encoder, {
          device: deviceInfo(device),
          draws: 0,
          defaultDraws: 0,
          finished: false,
        })
      }
    )

    const commandEncoder = window.GPUCommandEncoder?.prototype
    patch(
      commandEncoder,
      'beginRenderPass',
      'webgpu',
      (receiver, args, pass) => {
        const encoder = encoders.get(receiver)
        if (!encoder) {
          error(
            active ?? last,
            'GPU render pass from an unobserved command encoder'
          )
          return
        }
        const owner = encoder.device.owner ?? active ?? last
        const attachments = field(args[0], 'colorAttachments')
        const length = sequenceLength(attachments)
        let defaultTarget = false
        if (length < 0) {
          error(owner, 'GPU render attachments were not passively observable')
        } else {
          for (let index = 0; index < length; index++) {
            const attachment = field(attachments, index)
            const color = field(attachment, 'view')
            const resolve = field(attachment, 'resolveTarget')
            const store = field(attachment, 'storeOp')
            if (
              color === unknown ||
              store === unknown ||
              resolve === unknown ||
              attachment === unknown
            ) {
              error(owner, 'GPU render target was not passively observable')
              continue
            }
            const resolveTarget = views.get(resolve)
            for (const target of [views.get(color), resolveTarget]) {
              if (!target) continue
              const { record, textureId } = target
              if (
                record.device !== encoder.device ||
                !record.configured ||
                textureId !== record.currentTextureId
              ) {
                error(
                  owner,
                  'GPU render target did not match the current canvas device/configuration'
                )
                error(
                  record.owner,
                  'GPU render target did not match the current canvas device/configuration'
                )
              } else if (target === resolveTarget || store === 'store') {
                defaultTarget = true
              }
            }
          }
        }
        passes.set(pass, { encoder, defaultTarget, ended: false })
      }
    )

    const renderPass = window.GPURenderPassEncoder?.prototype
    for (const name of [
      'draw',
      'drawIndexed',
      'drawIndirect',
      'drawIndexedIndirect',
    ]) {
      patch(renderPass, name, 'webgpu', (receiver) => {
        const pass = passes.get(receiver)
        if (!pass) {
          error(active ?? last, 'GPU draw from an unobserved render pass')
          return
        }
        const { encoder } = pass
        const owner = encoder.device.owner
        if (pass.ended || encoder.finished) {
          error(
            owner ?? active ?? last,
            'GPU draw on a closed render pass or command encoder'
          )
          recordLate(owner, 'draws')
          return
        }
        encoder.draws++
        if (pass.defaultTarget) encoder.defaultDraws++
        if (!owner) pendingDeviceActivity(encoder.device, 'draws')
        else {
          owner.counts.gpuEncodedDraws++
          recordLate(owner, 'draws')
        }
      })
    }
    patch(renderPass, 'executeBundles', 'webgpu', (pass, args) => {
      if (sequenceLength(args[0]) !== 0) {
        error(
          passes.get(pass)?.encoder.device.owner ?? active ?? last,
          'GPU render bundle draws were not observed'
        )
      }
    })
    patch(renderPass, 'end', 'webgpu', (pass) => {
      const record = passes.get(pass)
      if (record) record.ended = true
    })
    patch(commandEncoder, 'finish', 'webgpu', (encoder, _args, buffer) => {
      const record = encoders.get(encoder)
      if (!record || record.finished) {
        error(
          record?.device.owner ?? active ?? last,
          'GPU command buffer from an unobserved or closed encoder'
        )
        return
      }
      record.finished = true
      buffers.set(buffer, { encoder: record, submitted: false })
    })

    patch(window.GPUQueue?.prototype, 'submit', 'webgpu', (receiver, args) => {
      let queue = queues.get(receiver)
      const owner = queue?.device?.owner
      const attemptedOwner = owner ?? active ?? last
      if (!attemptedOwner) return
      recordLate(owner, 'submissions')
      if (queue?.device?.destroyed) {
        error(attemptedOwner, 'GPU queue submission after device destroy')
        return
      }
      const commands = args[0]
      const length = sequenceLength(commands)
      let observed = length >= 0
      let draws = 0
      let defaultDraws = 0
      if (observed) {
        for (let index = 0; index < length; index++) {
          const buffer = buffers.get(field(commands, index))
          if (
            !buffer ||
            buffer.submitted ||
            buffer.encoder.device !== queue?.device
          ) {
            observed = false
            continue
          }
          buffer.submitted = true
          draws += buffer.encoder.draws
          defaultDraws += buffer.encoder.defaultDraws
        }
      }
      if (owner) {
        if (!observed)
          error(
            owner,
            'Unobserved, duplicate, or foreign command buffers in GPU queue submission'
          )
        else {
          // WebGPU validation may be asynchronous. Uncaptured errors invalidate
          // the evidence; do not inject error scopes into the application's device.
          owner.counts.submissions++
          owner.counts.gpuSubmittedDraws += draws
          owner.counts.gpuDefaultSubmittedDraws += defaultDraws
        }
      } else {
        if (!queue) {
          queue = { device: null, pending: null }
          queues.set(receiver, queue)
        }
        if (!queue.pending) {
          queue.pending = {
            owner: attemptedOwner,
            submissions: 0,
            draws: 0,
            unobserved: 0,
          }
        }
        if (queue.pending.owner !== attemptedOwner || attemptedOwner.retired) {
          error(
            queue.pending.owner,
            'GPU queue submission had no admitted device owner'
          )
          error(
            attemptedOwner,
            'GPU queue submission had no admitted device owner'
          )
          return
        }
        queue.pending.submissions++
        attemptedOwner.pendingSubmissions++
        if (observed) queue.pending.draws += draws
        else queue.pending.unobserved++
      }
    })
  } else if (gpuCanvas) {
    coverage.canvas.push('Native WebGPU ownership observation is unavailable')
  }

  begin(initialLabel)
  Object.defineProperty(window, apiName, {
    configurable: true,
    value: {
      begin,
      snapshot,
      retire,
      restore,
      canvasId: (canvas) => canvasIds.get(canvas) ?? null,
    },
  })
}

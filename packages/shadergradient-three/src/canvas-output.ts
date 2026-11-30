import {
  Object3D,
  WebGLBackend,
  WebGPUBackend,
  type WebGPURenderer,
} from 'three/webgpu'

interface CanvasOutputWitness {
  begin(): number
  end(invocation: number, returned: boolean): number
  isCurrent(receipt: number): boolean
  dispose(): void
}

type NoArgMethod = (this: unknown) => unknown
type PassMethod = (this: unknown, parameter: unknown) => unknown

type Lease = {
  current(): boolean
  dispose(): void
}

// Like the adapter root leases, hot-path checks neither invoke a replacement
// accessor nor allocate a property descriptor. Without this intrinsic, abstain.
const lookupGetter: ((this: object, key: string) => unknown) | undefined =
  Object.getOwnPropertyDescriptor(Object.prototype, '__lookupGetter__')?.value

function dataProperty(target: object, key: string): unknown {
  if (lookupGetter!.call(target, key) === undefined)
    return (target as Record<string, unknown>)[key]
}

function ownMethod<T extends PassMethod | NoArgMethod = PassMethod>(
  target: object,
  key: string
): T | undefined {
  const value: unknown = Object.getOwnPropertyDescriptor(target, key)?.value
  if (typeof value === 'function') return value as T
}

type RenderCompletion = Object3D['onAfterRender']
const beforeRender = ownMethod(Object3D.prototype, 'onBeforeRender')
const afterRender: unknown = Object.getOwnPropertyDescriptor(
  Object3D.prototype,
  'onAfterRender'
)?.value
const ownedCanvasCompletions = new WeakSet<object>()

/** Adapters register only their own canvas-completion observer, not user hooks. */
export function trackOwnedCanvasCompletion(
  callback: RenderCompletion,
  previous: RenderCompletion
): void {
  if (typeof callback === 'function' && previous === afterRender)
    ownedCanvasCompletions.add(callback)
}

export function hasReplayableRenderHooks(
  object: Object3D,
  allowCanvasCompletion = false
): boolean {
  if (
    !lookupGetter ||
    !beforeRender ||
    typeof afterRender !== 'function' ||
    dataProperty(object, 'onBeforeRender') !== beforeRender
  ) {
    return false
  }
  const after = dataProperty(object, 'onAfterRender')
  return (
    after === afterRender ||
    (allowCanvasCompletion &&
      typeof after === 'function' &&
      ownedCanvasCompletions.has(after))
  )
}

export function hasUnassignedDataProperty(
  target: object,
  key: string
): boolean {
  if (!lookupGetter || lookupGetter.call(target, key) !== undefined)
    return false
  const value = (target as Record<string, unknown>)[key]
  return value === null || value === undefined
}

// Backend's public runtime begin/finish protocol is not present in the r186
// declarations. Match the concrete stock callables; the pass token stays opaque.
const gpuPrototype = WebGPUBackend.prototype
const glPrototype = WebGLBackend.prototype
const gpuBegin = ownMethod(gpuPrototype, 'beginRender')
const gpuFinish = ownMethod(gpuPrototype, 'finishRender')
const glBegin = ownMethod(glPrototype, 'beginRender')
const glFinish = ownMethod(glPrototype, 'finishRender')
const glGetContext = ownMethod<NoArgMethod>(glPrototype, 'getContext')
const gpuGetContext = Object.getOwnPropertyDescriptor(
  gpuPrototype,
  'context'
)?.get

function installLease(
  target: object,
  key: string,
  original: PassMethod | NoArgMethod,
  replacement: PassMethod | NoArgMethod,
  detach: () => void,
  accessor: boolean
): Lease | undefined {
  try {
    if (
      (accessor
        ? lookupGetter!.call(target, key)
        : dataProperty(target, key)) !== original
    )
      return
    const previous = Object.getOwnPropertyDescriptor(target, key)
    const installed: PropertyDescriptor = {
      configurable: previous?.configurable ?? true,
      enumerable: previous?.enumerable ?? false,
      ...(accessor
        ? { get: replacement as NoArgMethod, set: previous?.set }
        : { value: replacement, writable: previous?.writable ?? true }),
    }
    Object.defineProperty(target, key, installed)
    return {
      current() {
        try {
          return (
            Object.prototype.hasOwnProperty.call(target, key) &&
            (accessor
              ? lookupGetter!.call(target, key)
              : dataProperty(target, key)) === replacement
          )
        } catch {
          return false
        }
      },
      dispose() {
        detach()
        try {
          const current = Object.getOwnPropertyDescriptor(target, key)
          if (
            !current ||
            (accessor ? current.get : current.value) !== replacement
          )
            return
          if (
            current.configurable === installed.configurable &&
            current.enumerable === installed.enumerable &&
            (accessor
              ? current.set === installed.set
              : current.writable === installed.writable)
          ) {
            if (previous) Object.defineProperty(target, key, previous)
            else Reflect.deleteProperty(target, key)
          } else if (current.configurable || current.writable) {
            // Preserve host hardening and any newer setter. An immutable slot
            // retains only a detached forwarder, never witness authority.
            Object.defineProperty(
              target,
              key,
              accessor ? { get: original as NoArgMethod } : { value: original }
            )
          }
        } catch {
          // A host that no longer permits restoration keeps its own slot.
        }
      },
    }
  } catch {
    detach()
  }
}

function leasePass(
  target: object,
  key: string,
  original: PassMethod,
  observe: PassMethod
) {
  let active: PassMethod | undefined = observe
  return installLease(
    target,
    key,
    original,
    function (this: unknown, parameter: unknown) {
      return (active ?? original).call(this, parameter)
    },
    () => {
      active = undefined
    },
    false
  )
}

function leaseNoArg(
  target: object,
  key: string,
  original: NoArgMethod,
  observe: NoArgMethod,
  accessor = false
) {
  let active: NoArgMethod | undefined = observe
  return installLease(
    target,
    key,
    original,
    function (this: unknown) {
      return (active ?? original).call(this)
    },
    () => {
      active = undefined
    },
    accessor
  )
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null
}

function contextPrototype(
  canvas: HTMLCanvasElement,
  key: string
): object | undefined {
  const view = canvas.ownerDocument.defaultView
  const contextConstructor = view && dataProperty(view, key)
  const prototype =
    typeof contextConstructor === 'function' &&
    dataProperty(contextConstructor, 'prototype')
  if (isObject(prototype)) return prototype
}

function glOutput(backend: object, canvas: HTMLCanvasElement) {
  const prototype = contextPrototype(canvas, 'WebGL2RenderingContext')
  if (!prototype || !glGetContext) return
  const getCanvas = lookupGetter!.call(prototype, 'canvas')
  const getParameter = dataProperty(prototype, 'getParameter')
  const isContextLost = dataProperty(prototype, 'isContextLost')
  const binding = dataProperty(prototype, 'DRAW_FRAMEBUFFER_BINDING')
  const getContext = glGetContext
  if (
    typeof getCanvas !== 'function' ||
    typeof getParameter !== 'function' ||
    typeof isContextLost !== 'function' ||
    typeof binding !== 'number' ||
    dataProperty(backend, 'getContext') !== getContext
  )
    return
  const context = getContext.call(backend)
  if (!isObject(context) || getCanvas.call(context) !== canvas) return

  const current = () => {
    return (
      dataProperty(backend, 'getContext') === getContext &&
      getContext.call(backend) === context &&
      dataProperty(context, 'getParameter') === getParameter &&
      dataProperty(context, 'isContextLost') === isContextLost
    )
  }

  return {
    current,
    bound: () =>
      current() &&
      isContextLost.call(context) === false &&
      getParameter.call(context, binding) === null,
  }
}

type Invocation = { id: number; passBase: number; canvasFinished: boolean }
type Pass = {
  parameter: unknown
  owner: number
  order: number
  began: boolean
  trusted: boolean
  canvasPass: boolean
  acquiringCanvas: boolean
  canvasBound: boolean
  drawBaseline: number | undefined
}

/** Observe stock pass binding to this canvas, independently of scene authority. */
export function createCanvasOutputWitness(
  renderer: WebGPURenderer,
  canvas: HTMLCanvasElement
): CanvasOutputWitness | undefined {
  if (typeof lookupGetter !== 'function') return
  try {
    return createWitness(renderer, canvas)
  } catch {
    // An unavailable or opaque capability does not own the host's rendering.
  }
}

function createWitness(renderer: WebGPURenderer, canvas: HTMLCanvasElement) {
  const backend = dataProperty(renderer, 'backend')
  if (!isObject(backend)) return
  const prototype = Object.getPrototypeOf(backend)
  const gpu = prototype === gpuPrototype
  if (!gpu && prototype !== glPrototype) return
  const nativeBegin = gpu ? gpuBegin : glBegin
  const nativeFinish = gpu ? gpuFinish : glFinish
  // Guard the public runtime protocol before leasing its instance slots.
  if (!nativeBegin || !nativeFinish) return
  const gl = gpu ? undefined : glOutput(backend, canvas)
  const gpuContext = gpu
    ? contextPrototype(canvas, 'GPUCanvasContext')
    : undefined
  const gpuCanvas = gpuContext && lookupGetter!.call(gpuContext, 'canvas')
  const gpuTexture = gpuContext && dataProperty(gpuContext, 'getCurrentTexture')
  if (
    gpu
      ? !gpuGetContext ||
        typeof gpuCanvas !== 'function' ||
        typeof gpuTexture !== 'function'
      : !gl
  )
    return

  const invocations: Invocation[] = []
  const passes: Pass[] = []
  let depth = 0
  let passDepth = 0
  let invocationSequence = 0
  let workOrder = 0
  let lastOwner = 0
  let lastCalls: number | undefined
  let receiptSequence = 0
  let currentReceipt = 0
  let bindingPass: Pass | undefined
  let contextLease: Lease | undefined
  let textureContext: object | undefined
  let textureLease: Lease | undefined
  let beginLease: Lease | undefined
  let finishLease: Lease | undefined
  let disposed = false

  function available() {
    if (disposed || !beginLease?.current() || !finishLease?.current())
      return false
    try {
      return (
        dataProperty(renderer, 'backend') === backend &&
        (gl ? gl.current() : contextLease?.current() === true)
      )
    } catch {
      return false
    }
  }

  function counter(key: 'calls' | 'drawCalls') {
    try {
      const info = dataProperty(renderer, 'info')
      const stats = isObject(info) && dataProperty(info, 'render')
      const value = isObject(stats) && dataProperty(stats, key)
      if (typeof value === 'number') return value
    } catch {
      // An unobservable counter cannot confirm chronology.
    }
  }

  function advanceWork() {
    lastOwner = 0
    currentReceipt = 0
    return ++workOrder
  }

  function retirePass() {
    const pass = passes[--passDepth]!
    pass.parameter = undefined
    return pass
  }

  function refreshGlBaseline() {
    // finishRender restores an enclosing GL pass's binding. Do not count the
    // inner pass's draws as later work of the enclosing pass.
    if (gl && passDepth !== 0)
      passes[passDepth - 1]!.drawBaseline = counter('drawCalls')
  }

  if (
    gpu &&
    gpuGetContext &&
    typeof gpuCanvas === 'function' &&
    typeof gpuTexture === 'function'
  ) {
    const getContext = gpuGetContext
    const getTexture = gpuTexture as NoArgMethod
    contextLease = leaseNoArg(
      backend,
      'context',
      getContext,
      function (this: unknown) {
        // Let Three obtain and configure the context it actually needs. Never
        // initialize a context on A ourselves, including for supplied contexts.
        const context: unknown = getContext.call(this)
        const pass = bindingPass
        if (this === backend && pass) {
          // In r186.1 the stock begin reads this accessor only for the default
          // attachment (including its MSAA resolve). This alone is not proof of A.
          pass.canvasPass = true
          pass.acquiringCanvas = false
          pass.canvasBound = false
          try {
            if (
              !textureLease?.current() &&
              isObject(context) &&
              gpuCanvas.call(context) === canvas &&
              dataProperty(context, 'getCurrentTexture') === getTexture
            ) {
              textureLease?.dispose()
              textureLease = leaseNoArg(
                context,
                'getCurrentTexture',
                getTexture,
                function (this: unknown) {
                  const texture = getTexture.call(this)
                  const binding = bindingPass
                  if (
                    this === context &&
                    binding?.acquiringCanvas &&
                    textureLease?.current()
                  )
                    binding.canvasBound = isObject(texture)
                  return texture
                }
              )
              if (textureLease) textureContext = context
            }
            pass.acquiringCanvas = context === textureContext && !!textureLease
          } catch {
            // The native pass continues even if its context cannot be observed.
          }
        }
        return context
      },
      true
    )
    if (!contextLease) return
  }

  beginLease = leasePass(
    backend,
    'beginRender',
    nativeBegin,
    function (this: unknown, parameter) {
      if (this !== backend) return nativeBegin.call(this, parameter)
      const order = advanceWork()
      const active = invocations[depth - 1]
      if (!active || !available()) return nativeBegin.call(this, parameter)
      let pass = passes[passDepth]
      if (!pass) {
        pass = {
          parameter: undefined,
          owner: 0,
          order: 0,
          began: false,
          trusted: false,
          canvasPass: false,
          acquiringCanvas: false,
          canvasBound: false,
          drawBaseline: undefined,
        }
        passes.push(pass)
      }
      // A second backend pass nested inside this invocation's open pass did
      // not enter through begin(). Stock conversion instead follows the finished
      // offscreen pass, before this invocation has completed a canvas pass.
      pass.trusted = passDepth === active.passBase && !active.canvasFinished
      passDepth++
      pass.parameter = parameter
      pass.owner = active.id
      pass.order = order
      pass.began = false
      pass.canvasPass = false
      pass.acquiringCanvas = false
      pass.canvasBound = false
      pass.drawBaseline = undefined
      const previousBinding = bindingPass
      bindingPass = gpu ? pass : undefined
      try {
        const result = nativeBegin.call(this, parameter)
        pass.began = true
        if (gl) {
          try {
            // Stock GL begin bound (and possibly cleared) the draw framebuffer.
            // The renderer's logical CanvasTarget need not be this GL canvas.
            pass.canvasBound = gl.bound()
            pass.canvasPass = pass.canvasBound
          } catch {
            pass.canvasBound = false
          }
          pass.drawBaseline = counter('drawCalls')
        }
        return result
      } finally {
        if (!disposed) bindingPass = previousBinding
      }
    }
  )

  if (beginLease) {
    finishLease = leasePass(
      backend,
      'finishRender',
      nativeFinish,
      function (this: unknown, parameter) {
        if (this !== backend) return nativeFinish.call(this, parameter)
        const pass = passes[passDepth - 1]
        const active = invocations[depth - 1]
        const matches =
          pass !== undefined &&
          active !== undefined &&
          pass.owner === active.id &&
          pass.parameter === parameter &&
          pass.began
        const draws =
          gl && matches && pass.order !== workOrder
            ? counter('drawCalls')
            : undefined
        let returned = false
        try {
          const result = nativeFinish.call(this, parameter)
          returned = true
          return result
        } finally {
          const paired =
            matches &&
            passes[passDepth - 1] === pass &&
            invocations[depth - 1] === active
          if (!returned || !paired || !available()) {
            advanceWork()
          } else {
            const resumed =
              draws !== undefined &&
              pass.drawBaseline !== undefined &&
              draws > pass.drawBaseline
            // GPU's stock finish submits encoded work. GL finish only resolves
            // or restores state: a resumed pass needs an actual later draw.
            if (gpu || resumed) pass.order = advanceWork()
            if (pass.canvasPass) active.canvasFinished = true
            if (
              pass.order === workOrder &&
              pass.trusted &&
              pass.canvasBound &&
              (gl || textureLease?.current())
            ) {
              lastOwner = pass.owner
              lastCalls = counter('calls')
            }
          }
          if (paired) {
            retirePass()
            refreshGlBaseline()
          }
        }
      }
    )
  }

  function dispose() {
    if (disposed) return
    disposed = true
    advanceWork()
    finishLease?.dispose()
    beginLease?.dispose()
    contextLease?.dispose()
    textureLease?.dispose()
    textureContext = undefined
    invocations.length = 0
    passes.length = 0
    depth = passDepth = 0
    bindingPass = undefined
  }

  if (!beginLease || !finishLease) {
    dispose()
    return
  }

  const witness: CanvasOutputWitness = {
    begin() {
      if (disposed) return 0
      advanceWork()
      let slot = invocations[depth]
      if (!slot) {
        slot = { id: 0, passBase: 0, canvasFinished: false }
        invocations.push(slot)
      }
      depth++
      slot.id = ++invocationSequence
      slot.passBase = passDepth
      slot.canvasFinished = false
      return slot.id
    },
    end(invocation, returned) {
      if (disposed) return 0
      const slot = invocations[depth - 1]
      if (!slot || slot.id !== invocation) {
        advanceWork()
        return 0
      }
      depth--
      const balanced = passDepth === slot.passBase
      while (passDepth > slot.passBase) retirePass()
      refreshGlBaseline()
      if (
        !returned ||
        !balanced ||
        lastOwner !== invocation ||
        lastCalls === undefined ||
        lastCalls !== counter('calls') ||
        !available() ||
        (gpu && !textureLease?.current())
      ) {
        advanceWork()
        return 0
      }
      currentReceipt = ++receiptSequence
      return currentReceipt
    },
    isCurrent(receipt) {
      if (receipt === 0 || currentReceipt !== receipt) return false
      if (
        !available() ||
        (gpu && !textureLease?.current()) ||
        lastCalls !== counter('calls')
      ) {
        advanceWork()
        return false
      }
      return true
    },
    dispose,
  }
  return witness
}

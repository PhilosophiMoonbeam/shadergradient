import type { WebGPURenderer } from 'three/webgpu'

const trackedRef = Symbol()

type Binding = {
  onDispose?: () => void
  [trackedRef]?: WeakRef<object>
}

/**
 * Backport the ownership rule from Three #34368 for the exact r186.1 peer.
 * Its Textures manager drops a WeakMap without removing the listeners it put
 * on surviving resources. A shared lookup texture can then retain old renderers.
 */
export function trackTextureBindings(renderer: WebGPURenderer): () => void {
  const textures: unknown = Reflect.get(renderer, '_textures')
  const storage: unknown =
    typeof textures === 'object' && textures !== null
      ? Reflect.get(textures, 'data')
      : undefined
  if (!(storage instanceof WeakMap))
    throw new Error('Three r186 texture binding registry is unavailable.')

  const bindings = storage as WeakMap<object, Binding>
  const refs = new Set<WeakRef<object>>()
  const registry = new FinalizationRegistry<WeakRef<object>>((ref) => {
    refs.delete(ref)
  })
  const set = bindings.set
  const remove = bindings.delete
  const setDescriptor = Object.getOwnPropertyDescriptor(bindings, 'set')
  const deleteDescriptor = Object.getOwnPropertyDescriptor(bindings, 'delete')

  // DataMap creates one entry on a cache miss. Leave its warmed get/has and
  // the renderer's update/binding methods alone.
  const track: typeof bindings.set = function (
    this: typeof bindings,
    resource,
    binding
  ) {
    const previous = this.get(resource)?.[trackedRef]
    const ref = previous ?? new WeakRef(resource)
    const result = set.call(this, resource, binding)
    binding[trackedRef] = ref
    if (!previous) {
      refs.add(ref)
      registry.register(resource, ref, ref)
    }
    return result
  }
  const forget: typeof bindings.delete = function (
    this: typeof bindings,
    resource
  ) {
    const ref = this.get(resource)?.[trackedRef]
    if (ref) {
      refs.delete(ref)
      registry.unregister(ref)
    }
    return remove.call(this, resource)
  }
  bindings.set = track
  bindings.delete = forget

  return () => {
    let errors: unknown[] | undefined
    try {
      for (const ref of refs) {
        const resource = ref.deref()
        if (!resource) continue
        try {
          // Dispatching the resource's event would evict bindings in peer
          // renderers. Only run our manager's original callback. Render-target
          // callbacks also remove this manager's attachment records.
          bindings.get(resource)?.onDispose?.()
        } catch (cause) {
          if (errors) errors.push(cause)
          else errors = [cause]
        }
      }
    } finally {
      for (const ref of refs) registry.unregister(ref)
      refs.clear()
      if (bindings.set === track) {
        if (setDescriptor) Object.defineProperty(bindings, 'set', setDescriptor)
        else Reflect.deleteProperty(bindings, 'set')
      }
      if (bindings.delete === forget) {
        if (deleteDescriptor)
          Object.defineProperty(bindings, 'delete', deleteDescriptor)
        else Reflect.deleteProperty(bindings, 'delete')
      }
    }
    if (errors)
      throw new AggregateError(errors, 'Owned texture binding cleanup failed.')
  }
}

import type { GradientError } from '@shadergradient/core'
import { getCurrentInstance, toRaw } from 'vue'
import { createGradientSource, type CanvasSource } from './source-handle'

interface Rendezvous {
  readonly source: CanvasSource
  users: number
}

export interface SourceBinding {
  readonly source: CanvasSource
  release(): void
}

// Only the key is module-scoped. Every legacy rendezvous belongs to its Vue app.
const registryKey = Symbol('ShaderGradient legacy source rendezvous')

export function createSourceResolver() {
  const instance = getCurrentInstance()
  if (!instance) throw new Error('Source resolution requires a Vue component.')
  const provides = instance.appContext.provides

  return (
    explicit: CanvasSource | undefined,
    id: string | undefined
  ): SourceBinding => {
    if (explicit) return { source: toRaw(explicit), release() {} }
    if (id === undefined)
      throw new Error(
        'Provide a ShaderGradient source handle or legacy sourceId.'
      )

    let registry: Map<string, Rendezvous>
    if (Object.prototype.hasOwnProperty.call(provides, registryKey)) {
      registry = provides[registryKey]
    } else {
      registry = new Map()
      provides[registryKey] = registry
    }
    let entry = registry.get(id)
    if (!entry) {
      entry = { source: createGradientSource({ label: id }), users: 0 }
      registry.set(id, entry)
    }
    const owned = entry
    owned.users++
    let released = false
    return {
      source: owned.source,
      release() {
        if (released) return
        released = true
        owned.users--
        if (owned.users === 0 && registry.get(id) === owned) {
          registry.delete(id)
          owned.source.dispose()
          if (registry.size === 0 && provides[registryKey] === registry)
            Reflect.deleteProperty(provides, registryKey)
        }
      },
    }
  }
}

export function sourceError(
  cause: unknown,
  fallback: GradientError['code'] = 'renderer'
): GradientError {
  if (
    cause instanceof Error &&
    'code' in cause &&
    (cause.code === 'duplicate-producer' || cause.code === 'source-disposed')
  )
    return { code: cause.code, message: cause.message, cause }
  return {
    code: fallback,
    message:
      cause instanceof Error ? cause.message : 'ShaderGradient source failed.',
    cause,
  }
}

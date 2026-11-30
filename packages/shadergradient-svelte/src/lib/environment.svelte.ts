import {
  defaultEnvBasePath,
  environmentManifest,
  type LightingSettings,
} from '@shadergradient/core'
import { createEnvironment as createCommonEnvironment } from '@shadergradient/three'
import { untrack } from 'svelte'
import { AmbientLight, EquirectangularReflectionMapping } from 'three'
import type { DataTexture, Texture } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import type {
  EnvironmentHandle,
  EnvironmentInput,
  EnvironmentState,
  GradientError,
  ManagedSceneLease,
} from './types.js'

function normalizeBasePath(path: string): string {
  return `${path.replace(/\/+$/, '')}/`
}

export function createEnvironment(input: EnvironmentInput): EnvironmentHandle {
  return untrack(() => input.lifecycle.binding?.kind) === 'common'
    ? createPortableEnvironment(input)
    : createClassicEnvironment(input)
}

function createPortableEnvironment(input: EnvironmentInput): EnvironmentHandle {
  const { lifecycle, lease } = input
  let disposed = false
  let selected: Readonly<LightingSettings> | undefined
  let selectedBasePath = ''
  let state = $state.raw<EnvironmentState>(
    untrack(() => input.settings().lightType) === 'env'
      ? { status: 'loading' }
      : { status: 'disabled' }
  )
  // The engine observes this live authority even before a queued Svelte effect
  // synchronizes the next selection. Retired requests cannot publish meanwhile.
  const authority: ManagedSceneLease = {
    scene: lease.scene,
    owner: lease.owner,
    get active() {
      if (
        disposed ||
        !lease.active ||
        lifecycle.binding?.kind !== 'common' ||
        !lifecycle.canvas ||
        !selected
      )
        return false
      const settings = input.settings()
      return (
        settings.lightType === selected.lightType &&
        settings.envPreset === selected.envPreset &&
        normalizeBasePath(
          lifecycle.settings.envBasePath ?? defaultEnvBasePath
        ) === selectedBasePath
      )
    },
    release: () => lease.release(),
  }
  const environment = untrack(() =>
    createCommonEnvironment({
      lease: authority,
      lifecycle,
      invalidate: () => {
        if (authority.active) untrack(() => lifecycle.invalidate())
      },
      onState: (next) => {
        if (authority.active) state = next
      },
      onError: (error) => {
        if (!authority.active) return
        untrack(() => {
          const callback = input.onError()
          if (callback) callback(error)
          else lifecycle.reportError(error)
        })
      },
    })
  )
  const stopEffects = $effect.root(() => {
    const lightType = $derived(input.settings().lightType)
    const envPreset = $derived(input.settings().envPreset)
    const brightness = $derived(input.settings().brightness)
    const basePath = $derived(
      normalizeBasePath(lifecycle.settings.envBasePath ?? defaultEnvBasePath)
    )
    const attached = $derived(
      lease.active &&
        lifecycle.binding?.kind === 'common' &&
        lifecycle.canvas !== undefined
    )

    $effect.pre(() => {
      const settings: Readonly<LightingSettings> = {
        lightType,
        envPreset,
        brightness,
      }
      const path = basePath
      // Observe health/attachment, never renderer work queues read by update().
      void attached
      untrack(() => {
        if (disposed) return
        selected = settings
        selectedBasePath = path
        environment.update(settings, path)
        state = environment.state
      })
    })
    $effect(() => {
      const currentState = state
      const callback = input.onState()
      if (!disposed && authority.active) untrack(() => callback?.(currentState))
    })
  })

  return {
    ambient: environment.ambient,
    get state() {
      return state
    },
    dispose() {
      if (disposed) return
      disposed = true
      untrack(() => {
        stopEffects()
        environment.dispose()
        if (lease.active) lifecycle.invalidate()
      })
    },
  }
}

function createClassicEnvironment(input: EnvironmentInput): EnvironmentHandle {
  const { lifecycle, lease } = input
  const scene = lease.scene
  const ambient = new AmbientLight(0xffffff, 0.4)
  let state = $state.raw<EnvironmentState>(
    untrack(() => input.settings().lightType) === 'env'
      ? { status: 'loading' }
      : { status: 'disabled' }
  )
  let disposed = false
  let generation = 0

  const stopEffects = $effect.root(() => {
    const lightType = $derived(input.settings().lightType)
    const preset = $derived(input.settings().envPreset)
    const brightness = $derived(input.settings().brightness)
    const basePath = $derived(
      normalizeBasePath(lifecycle.settings.envBasePath ?? defaultEnvBasePath)
    )
    const attached = $derived(
      lease.active &&
        lifecycle.binding?.kind === 'classic' &&
        lifecycle.canvas !== undefined
    )

    $effect.pre(() => {
      if (!attached || disposed) return
      untrack(() => {
        scene.add(ambient)
        lifecycle.invalidate()
      })
      return () =>
        untrack(() => {
          ambient.removeFromParent()
          if (lease.active) lifecycle.invalidate()
        })
    })

    $effect.pre(() => {
      const enabled = lightType === 'env'
      const selectedPreset = preset
      const selectedBasePath = basePath
      const canAttach = attached
      const requestGeneration = ++generation

      if (disposed) return
      if (!enabled || !canAttach) {
        state = enabled ? { status: 'loading' } : { status: 'disabled' }
        return
      }

      untrack(() => {
        state = { status: 'loading' }
        ambient.intensity = 0.4
        lifecycle.invalidate()
      })

      const url = selectedBasePath + environmentManifest[selectedPreset]
      const textures = new Set<DataTexture>()
      const released = new WeakSet<DataTexture>()
      let previous: Texture | null = null
      let installed: DataTexture | undefined
      let settled = false
      let retired = false

      // Read live inputs as well as the generation: a response can arrive after
      // a prop change but before Svelte has run this effect's teardown.
      function isCurrent(): boolean {
        const settings = input.settings()
        return (
          !disposed &&
          !retired &&
          lease.active &&
          lifecycle.binding?.kind === 'classic' &&
          lifecycle.canvas !== undefined &&
          generation === requestGeneration &&
          settings.lightType === 'env' &&
          settings.envPreset === selectedPreset &&
          normalizeBasePath(
            lifecycle.settings.envBasePath ?? defaultEnvBasePath
          ) === selectedBasePath
        )
      }

      function releaseTexture(texture: DataTexture): void {
        if (released.has(texture)) return
        released.add(texture)
        textures.delete(texture)
        texture.dispose()
      }

      function retainTexture(texture: DataTexture): void {
        if (released.has(texture)) return
        textures.add(texture)
        if (retired || (settled && installed !== texture))
          releaseTexture(texture)
      }

      function releaseTextures(): void {
        const owned = installed
        installed = undefined
        if (owned && scene.environment === owned) scene.environment = previous
        previous = null
        for (const texture of textures) releaseTexture(texture)
      }

      function fail(cause: unknown): void {
        settled = true
        releaseTextures()
        if (!isCurrent()) return
        const error: GradientError = {
          code: 'environment',
          message: `Unable to load HDR environment: ${url}`,
          cause,
        }
        untrack(() => {
          ambient.intensity = 0.4
          state = { status: 'error', error }
          lifecycle.invalidate()
          const callback = input.onError()
          if (callback) callback(error)
          else lifecycle.reportError(error)
        })
      }

      untrack(() => {
        try {
          // Own both the immediate placeholder and any decoded result, including
          // synchronous failure and completion before load() returns.
          const placeholder = new HDRLoader().load(
            url,
            (loaded) => {
              retainTexture(loaded)
              if (settled) return
              settled = true
              if (!isCurrent()) {
                releaseTextures()
                return
              }
              try {
                loaded.mapping = EquirectangularReflectionMapping
                previous = scene.environment
                installed = loaded
                scene.environment = loaded
              } catch (cause) {
                fail(cause)
                return
              }
              if (!isCurrent()) {
                releaseTextures()
                return
              }
              for (const texture of textures) {
                if (texture !== loaded) releaseTexture(texture)
              }
              ambient.intensity = 0
              state = { status: 'ready' }
              lifecycle.invalidate()
            },
            undefined,
            fail
          )
          retainTexture(placeholder)
        } catch (cause) {
          fail(cause)
        }
      })

      return () => {
        // Retire callbacks before touching any assignment or owned resource.
        retired = true
        ++generation
        untrack(() => {
          releaseTextures()
          // Never abort FileLoader's potentially host-coalesced request.
          if (lease.active) lifecycle.invalidate()
        })
      }
    })

    $effect.pre(() => {
      const intensity =
        lightType === '3d'
          ? brightness * Math.PI
          : state.status === 'ready'
            ? 0
            : 0.4
      if (disposed || !attached) return
      untrack(() => {
        if (ambient.intensity === intensity) return
        ambient.intensity = intensity
        lifecycle.invalidate()
      })
    })

    $effect(() => {
      const currentState = state
      const onState = input.onState()
      if (!disposed && lease.active) untrack(() => onState?.(currentState))
    })
  })

  return {
    ambient,
    get state() {
      return state
    },
    dispose() {
      if (disposed) return
      disposed = true
      ++generation
      untrack(() => {
        stopEffects()
        ambient.removeFromParent()
        ambient.dispose()
      })
    },
  }
}

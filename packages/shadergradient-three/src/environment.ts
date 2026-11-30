import {
  defaultEnvBasePath,
  environmentManifest,
  type LightingSettings,
} from '@shadergradient/core'
import { AmbientLight, EquirectangularReflectionMapping } from 'three'
import type { DataTexture, Texture } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { float, pmremTexture, vec3 } from 'three/tsl'
import type { Scene, WebGPURenderer } from 'three/webgpu'
import type {
  EnvironmentHandle,
  EnvironmentInput,
  EnvironmentState,
  GradientError,
  ManagedSceneLease,
} from './types'

interface Selection {
  readonly generation: number
  readonly lease: ManagedSceneLease
  readonly scene: ManagedSceneLease['scene']
  readonly owner: symbol
  readonly active: boolean
  readonly lightType: LightingSettings['lightType']
  readonly preset: LightingSettings['envPreset']
  readonly basePath: string
  readonly textures: Set<DataTexture>
  readonly released: WeakSet<DataTexture>
  installed: DataTexture | undefined
  borrowed: Texture | null
  settled: boolean
  retired: boolean
}

const preparedEnvironments = new WeakMap<Texture, WeakRef<WebGPURenderer>>()

export function hasPreparedEnvironment(
  renderer: WebGPURenderer,
  scene: Scene
): boolean {
  const texture = scene.environment
  return (
    texture === null || preparedEnvironments.get(texture)?.deref() === renderer
  )
}

function normalizeBasePath(path: string): string {
  return `${path.replace(/\/+$/, '')}/`
}

function preparePMREM(
  lifecycle: EnvironmentInput['lifecycle'],
  scene: ManagedSceneLease['scene'],
  texture: DataTexture
): void {
  if (lifecycle?.rendererOwnership !== 'canvas') return
  const status = lifecycle.rendererState.status
  if (status !== 'initialized' && status !== 'ready') return
  const binding = lifecycle.binding
  if (binding?.kind !== 'common') return
  const { renderer } = binding
  if (renderer.getRenderTarget() !== null) return

  // Populate Three's normal per-renderer HDR cache before the grain pass
  // binds its target. The r186 PMREM generator retains its previous target.
  const face = renderer.getActiveCubeFace()
  const mip = renderer.getActiveMipmapLevel()
  const node = pmremTexture(texture, vec3(0, 1, 0), float(0))
  // The r186.1 GLSL and WGSL backends both implement this factory; the
  // corresponding @types/three Backend declaration omits it.
  const backend = renderer.backend as typeof renderer.backend & {
    createNodeBuilder(
      object: ManagedSceneLease['scene'],
      owner: typeof renderer
    ): Parameters<typeof node.setup>[0]
  }
  try {
    node.setup(backend.createNodeBuilder(scene, renderer))
    preparedEnvironments.set(texture, new WeakRef(renderer))
  } finally {
    try {
      if (renderer.getRenderTarget() !== null)
        renderer.setRenderTarget(null, face, mip)
    } finally {
      // This releases generator scratch. Three keeps the cached PMREM bound
      // to the exact HDR texture and releases it when that texture is disposed.
      node.dispose()
    }
  }
}

/** Selected HDR and ambient ownership; adapters supply reactivity and scheduling. */
export function createEnvironment(input: EnvironmentInput): EnvironmentHandle {
  const ambient = new AmbientLight(0xffffff, 0.4)
  const disabled: EnvironmentState = Object.freeze({ status: 'disabled' })
  const loading: EnvironmentState = Object.freeze({ status: 'loading' })
  const ready: EnvironmentState = Object.freeze({ status: 'ready' })
  let state: EnvironmentState = disabled
  let disposed = false
  let generation = 0
  let current: Selection | undefined
  let settings: Readonly<LightingSettings> | undefined
  let basePath = ''

  function isCurrent(selection: Selection): boolean {
    return (
      !disposed &&
      !selection.retired &&
      current === selection &&
      generation === selection.generation &&
      input.lease === selection.lease &&
      selection.active &&
      selection.lease.active &&
      selection.lease.scene === selection.scene &&
      selection.lease.owner === selection.owner &&
      settings?.lightType === selection.lightType &&
      settings.envPreset === selection.preset &&
      basePath === selection.basePath
    )
  }

  function releaseTexture(selection: Selection, texture: DataTexture): void {
    if (selection.released.has(texture)) return
    selection.released.add(texture)
    selection.textures.delete(texture)
    preparedEnvironments.delete(texture)
    texture.dispose()
  }

  function retainTexture(selection: Selection, texture: DataTexture): void {
    if (selection.released.has(texture)) return
    selection.textures.add(texture)
    // A synchronous failure/completion may run before load returns its placeholder.
    if (
      selection.retired ||
      (selection.settled && selection.installed !== texture)
    ) {
      releaseTexture(selection, texture)
    }
  }

  function releaseInstalled(selection: Selection): void {
    const installed = selection.installed
    const borrowed = selection.borrowed
    selection.installed = undefined
    selection.borrowed = null
    if (installed && selection.scene.environment === installed) {
      selection.scene.environment = borrowed
    }
  }

  function releaseTextures(selection: Selection): void {
    for (const texture of selection.textures) {
      releaseTexture(selection, texture)
    }
  }

  function retire(selection: Selection): void {
    selection.retired = true
    releaseInstalled(selection)
    // Never abort: FileLoader can coalesce this URL with a host's request.
    // Disposing a pending placeholder is safe: it has never been installed.
    releaseTextures(selection)
  }

  function notify(selection: Selection): void {
    if (!isCurrent(selection)) return
    const snapshot = state
    input.onState?.(snapshot)
    if (!isCurrent(selection) || state !== snapshot) return
    if (snapshot.status === 'error') {
      input.onError?.(snapshot.error)
      if (!isCurrent(selection) || state !== snapshot) return
    }
    input.invalidate()
  }

  function load(selection: Selection): void {
    const url = selection.basePath + environmentManifest[selection.preset]

    function fail(cause: unknown): void {
      selection.settled = true
      releaseInstalled(selection)
      releaseTextures(selection)
      if (!isCurrent(selection)) return
      const error: GradientError = {
        code: 'environment',
        message: `Unable to load HDR environment: ${url}`,
        cause,
      }
      ambient.intensity = 0.4
      state = Object.freeze({ status: 'error', error })
      notify(selection)
    }

    try {
      // Keep the public load() return value: loadAsync() hides this owned resource
      // on HTTP/decode failures. The returned and completed textures may alias.
      const placeholder = new HDRLoader().load(
        url,
        (texture) => {
          retainTexture(selection, texture)
          if (selection.settled) return
          selection.settled = true
          if (!isCurrent(selection)) {
            retire(selection)
            return
          }
          try {
            texture.mapping = EquirectangularReflectionMapping
            preparePMREM(input.lifecycle, selection.scene, texture)
            if (!isCurrent(selection)) {
              retire(selection)
              return
            }
            // Capture at installation, not at request start: the host may change
            // its environment while the selected HDR is still being decoded.
            selection.borrowed = selection.scene.environment
            selection.installed = texture
            selection.scene.environment = texture
            for (const owned of selection.textures) {
              if (owned !== texture) releaseTexture(selection, owned)
            }
          } catch (cause) {
            fail(cause)
            return
          }
          if (!isCurrent(selection)) {
            retire(selection)
            return
          }
          ambient.intensity = 0
          state = ready
          notify(selection)
        },
        undefined,
        fail
      )
      retainTexture(selection, placeholder)
    } catch (cause) {
      fail(cause)
    }
  }

  function dispose(): void {
    if (disposed) return
    disposed = true
    ++generation
    const previous = current
    current = undefined
    settings = undefined
    try {
      if (previous) retire(previous)
    } finally {
      ambient.removeFromParent()
      ambient.dispose()
    }
  }

  return {
    ambient,
    get state() {
      return state
    },
    update(nextSettings, envBasePath) {
      if (disposed) return
      const lease = input.lease
      const nextBasePath = normalizeBasePath(envBasePath ?? defaultEnvBasePath)
      const previous = current
      settings = nextSettings
      basePath = nextBasePath
      const changed =
        !previous ||
        previous.retired ||
        previous.lightType !== nextSettings.lightType ||
        previous.preset !== nextSettings.envPreset ||
        previous.basePath !== nextBasePath ||
        previous.lease !== lease ||
        previous.scene !== lease.scene ||
        previous.owner !== lease.owner ||
        previous.active !== lease.active

      if (!changed) {
        const intensity =
          nextSettings.lightType === '3d'
            ? nextSettings.brightness * Math.PI
            : state.status === 'ready'
              ? 0
              : 0.4
        if (ambient.intensity !== intensity) {
          ambient.intensity = intensity
          if (previous && isCurrent(previous)) input.invalidate()
        }
        return
      }

      // Publish the replacement authority before disposal events or callbacks
      // can reenter update; no old request can notify this selection's lease.
      const selection: Selection = {
        generation: ++generation,
        lease,
        scene: lease.scene,
        owner: lease.owner,
        active: lease.active,
        lightType: nextSettings.lightType,
        preset: nextSettings.envPreset,
        basePath: nextBasePath,
        textures: new Set(),
        released: new WeakSet(),
        installed: undefined,
        borrowed: null,
        settled: false,
        retired: false,
      }
      current = selection
      if (previous) retire(previous)
      if (disposed || current !== selection) return

      state = selection.lightType === '3d' ? disabled : loading
      ambient.intensity =
        selection.lightType === '3d' ? nextSettings.brightness * Math.PI : 0.4
      if (!isCurrent(selection)) {
        ambient.removeFromParent()
        return
      }
      try {
        if (ambient.parent !== selection.scene) selection.scene.add(ambient)
        if (!isCurrent(selection)) return
        notify(selection)
        if (isCurrent(selection) && selection.lightType === 'env')
          load(selection)
      } catch (cause) {
        // A failed initial adapter subtree must not leave a light or HDR behind.
        dispose()
        throw cause
      }
    },
    dispose,
  }
}

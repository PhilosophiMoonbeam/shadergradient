import type { RootState } from '@react-three/fiber'
import type {
  Dispose,
  GradientError,
  ResolvedExternalSettings,
  ResolvedGradientSettings,
} from '@shadergradient/core'
import {
  createEnvironment,
  createGrain,
  createMaterial,
} from '@shadergradient/three'
import type {
  CanvasLifecycleContext,
  ManagedSceneLease,
  MaterialHandle,
  SceneContext,
} from '@shadergradient/three'
import * as THREE from 'three/webgpu'
import { createManagedCamera } from './camera'
import type { ManagedCamera } from './camera'
import type { CameraUpdate } from './types'

/** Reservations belong to the actual root scene, never a module registry. */
export function createSceneContext(scene: THREE.Scene): SceneContext {
  let incumbent: ManagedSceneLease | undefined
  return {
    acquireManaged(owner) {
      if (incumbent)
        throw {
          code: 'duplicate-managed',
          message: 'Only one managed ShaderGradient may own a Fiber scene.',
        } satisfies GradientError
      const lease: ManagedSceneLease = {
        scene,
        owner,
        get active() {
          return incumbent === lease
        },
        release() {
          if (incumbent === lease) incumbent = undefined
        },
      }
      incumbent = lease
      return lease
    },
  }
}

export function acquireManaged(
  context: SceneContext,
  owner: symbol
): ManagedSceneLease {
  return context.acquireManaged(owner)
}

function geometry(settings: ResolvedExternalSettings): THREE.BufferGeometry {
  return settings.type === 'sphere'
    ? new THREE.IcosahedronGeometry(1, 64)
    : new THREE.PlaneGeometry(
        10,
        10,
        settings.type === 'waterPlane' || settings.shader === 'glass' ? 192 : 1,
        192
      )
}

export interface GradientMeshHandle {
  readonly mesh: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshPhysicalNodeMaterial
  >
  setTime(value: number): void
  update(settings: ResolvedExternalSettings, time: number): void
  dispose: Dispose
}

/** Only graph/topology transitions replace resources; scalar edits retain slots. */
export function createGradientMesh(
  initial: ResolvedExternalSettings,
  time: number
): GradientMeshHandle {
  let settings = initial
  let material: MaterialHandle = createMaterial(initial)
  let ownedGeometry: THREE.BufferGeometry
  try {
    ownedGeometry = geometry(initial)
  } catch (cause) {
    material.dispose()
    throw cause
  }
  const mesh = new THREE.Mesh(ownedGeometry, material.material)
  mesh.name = 'shadergradient-mesh'
  mesh.frustumCulled = false
  let disposed = false
  function update(next: ResolvedExternalSettings, resolvedTime: number): void {
    if (disposed) return
    const variantChanged =
      settings.type !== next.type || settings.shader !== next.shader
    const geometryChanged =
      settings.type !== next.type ||
      (next.type === 'plane' &&
        (settings.shader === 'glass') !== (next.shader === 'glass'))
    let replacement: MaterialHandle | undefined
    let replacementGeometry: THREE.BufferGeometry | undefined
    try {
      if (variantChanged) replacement = createMaterial(next)
      if (geometryChanged) replacementGeometry = geometry(next)
    } catch (cause) {
      replacement?.dispose()
      replacementGeometry?.dispose()
      throw cause
    }
    if (replacement) {
      replacement.uniforms.uTime.value = resolvedTime
      const previous = material
      material = replacement
      mesh.material = material.material
      previous.dispose()
    } else material.update(next)
    if (replacementGeometry) {
      const previous = ownedGeometry
      ownedGeometry = replacementGeometry
      mesh.geometry = ownedGeometry
      previous.dispose()
    }
    material.uniforms.uTime.value = resolvedTime
    mesh.position.set(next.positionX, next.positionY, next.positionZ)
    mesh.rotation.set(
      THREE.MathUtils.degToRad(next.rotationX),
      THREE.MathUtils.degToRad(next.rotationY),
      THREE.MathUtils.degToRad(next.rotationZ)
    )
    settings = next
  }
  update(initial, time)
  return {
    mesh,
    setTime(value) {
      if (!disposed) material.uniforms.uTime.value = value
    },
    update,
    dispose() {
      if (disposed) return
      disposed = true
      mesh.removeFromParent()
      mesh.dispose()
      ownedGeometry.dispose()
      material.dispose()
    },
  }
}

interface ManagedInput {
  root: Pick<RootState, 'get' | 'set'>
  lifecycle: CanvasLifecycleContext
  lease: ManagedSceneLease
  mesh: GradientMeshHandle['mesh']
  settings(): ResolvedGradientSettings
  onCameraUpdate(update: CameraUpdate): void
  onError(error: GradientError): void
  onFailure(cause: unknown): void
}

export interface ManagedSceneHandle {
  update(): void
  dispose: Dispose
}

/** Canvas owns scheduling and final completion; this helper loans one final path. */
export function createManagedScene(input: ManagedInput): ManagedSceneHandle {
  const { root, lifecycle, lease, mesh: exactMesh } = input
  const binding = lifecycle.binding
  if (binding?.kind !== 'common')
    throw {
      code: 'unsupported-renderer',
      message:
        'Managed ShaderGradient requires an initialized Three common renderer.',
    } satisfies GradientError
  const releases: Dispose[] = []
  let disposed = false
  let camera: ManagedCamera | undefined
  let axes: THREE.AxesHelper | undefined
  let lighting: ResolvedGradientSettings | undefined
  let environmentPath: string | undefined
  const live = () =>
    !disposed &&
    lease.active &&
    (lifecycle.rendererState.status === 'initialized' ||
      lifecycle.rendererState.status === 'ready')
  function dispose(): void {
    if (disposed) return
    disposed = true
    try {
      for (let index = releases.length - 1; index >= 0; --index) {
        try {
          releases[index]()
        } catch (cause) {
          input.onError({
            code: 'renderer',
            message: 'Managed Fiber resource retirement failed.',
            cause,
          })
        }
      }
    } finally {
      lifecycle.setEnvironmentState(lease.owner, undefined)
    }
  }
  try {
    camera = createManagedCamera({
      root,
      lifecycle,
      lease,
      settings: input.settings,
      onCameraUpdate: input.onCameraUpdate,
      onFailure: input.onFailure,
    })
    releases.push(camera.dispose)
    const environment = createEnvironment({
      lease,
      lifecycle,
      invalidate: () => {
        if (live()) lifecycle.invalidate()
      },
      onState: (state) => {
        if (live()) lifecycle.setEnvironmentState(lease.owner, state)
      },
      onError: (error) => {
        if (live()) input.onError(error)
      },
    })
    releases.push(environment.dispose)
    const grain = createGrain({
      renderer: binding.renderer,
      lease,
      camera: () => root.get().camera,
      size: () => lifecycle.size,
      settings: input.settings,
      portableTransmission: { lifecycle, mesh: () => exactMesh },
    })
    releases.push(grain.dispose)
    releases.push(() => {
      axes?.removeFromParent()
      axes?.dispose()
      axes = undefined
    })
    function update(): void {
      if (!live()) return
      camera!.update()
      if (!live()) return
      const settings = input.settings()
      const path = lifecycle.settings.envBasePath
      if (
        !lighting ||
        settings.lightType !== lighting.lightType ||
        settings.envPreset !== lighting.envPreset ||
        settings.brightness !== lighting.brightness ||
        path !== environmentPath
      ) {
        lighting = settings
        environmentPath = path
        environment.update(settings, path)
      }
      if (!live()) return
      if (settings.toggleAxis && !axes) {
        axes = new THREE.AxesHelper(5)
        axes.name = 'shadergradient-axes'
        lease.scene.add(axes)
      } else if (!settings.toggleAxis && axes) {
        axes.removeFromParent()
        axes.dispose()
        axes = undefined
      }
    }
    releases.push(
      lifecycle.replaceRender(lease.owner, {
        render(delta) {
          // Live Canvas configuration (including paused resize/reduced motion)
          // is synchronized before the selected render, without another driver.
          update()
          if (live()) grain.render(delta)
        },
      })
    )
    update()
    return { update, dispose }
  } catch (cause) {
    dispose()
    throw cause
  }
}

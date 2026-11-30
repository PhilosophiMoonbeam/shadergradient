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
import type { TresContext } from '@tresjs/core/webgpu'
import CameraControls from 'camera-controls'
import * as THREE from 'three/webgpu'
import { effectScope, markRaw, watch } from 'vue'
import type { CameraUpdate } from './types'

/** A reservation is local to the actual scene, never a module-global registry. */
export function createSceneContext(scene: THREE.Scene): SceneContext {
  let incumbent: symbol | undefined
  return {
    acquireManaged(owner) {
      if (incumbent)
        throw Object.assign(
          new Error('Only one managed ShaderGradient may own a Tres scene.'),
          { code: 'duplicate-managed' }
        )
      incumbent = owner
      let released = false
      return {
        scene,
        owner,
        get active() {
          return !released && incumbent === owner
        },
        release() {
          if (released) return
          released = true
          if (incumbent === owner) incumbent = undefined
        },
      }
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
  const mesh = markRaw(new THREE.Mesh(ownedGeometry, material.material))
  mesh.name = 'shadergradient-mesh'
  // Vertex deformation is not represented by the undeformed CPU bounding sphere.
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
    setTime(value: number) {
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
  root: TresContext
  lifecycle: CanvasLifecycleContext
  lease: ManagedSceneLease
  mesh: GradientMeshHandle['mesh']
  settings(): ResolvedGradientSettings
  onCameraUpdate(update: CameraUpdate): void
  onError(error: GradientError): void
}

/** All helpers use the Canvas coordinator; none owns a loop or renderer. */
export function createManagedScene(input: ManagedInput): Dispose {
  const { root, lifecycle, lease, mesh: exactMesh } = input
  const binding = lifecycle.binding
  if (binding?.kind !== 'common')
    throw Object.assign(
      new Error(
        'Managed ShaderGradient requires an initialized common renderer.'
      ),
      { code: 'unsupported-renderer' }
    )
  const scope = effectScope()
  const releases: Dispose[] = []
  let disposed = false
  const live = () =>
    !disposed &&
    lease.active &&
    (lifecycle.rendererState.status === 'initialized' ||
      lifecycle.rendererState.status === 'ready')
  const motion = () => lifecycle.active && !lifecycle.reducedMotion
  function dispose(): void {
    if (disposed) return
    disposed = true
    scope.stop()
    try {
      for (let index = releases.length - 1; index >= 0; index--) {
        try {
          releases[index]()
        } catch (cause) {
          input.onError({
            code: 'renderer',
            message: 'Managed Tres resource retirement failed.',
            cause,
          })
        }
      }
    } finally {
      lifecycle.setEnvironmentState(lease.owner, undefined)
    }
  }
  function failure(cause: unknown): void {
    if (!live()) return
    const error: GradientError = {
      code: 'renderer',
      message: 'Managed Tres scene synchronization failed.',
      cause,
    }
    dispose()
    input.onError(error)
    if (lease.active) lifecycle.reportError(error)
  }
  function observe(operation: Promise<void>): void {
    void operation.catch(failure)
  }
  try {
    scope.run(() => {
      const previousCamera = root.camera.activeCamera.value
      const previousControls = root.controls.value
      const previousEnabled = previousControls?.enabled
      const camera = markRaw(
        new THREE.PerspectiveCamera(lifecycle.settings.fov, 1, 0.1, 1000)
      )
      camera.name = 'shadergradient-camera'
      camera.position.set(0, 0, 3.6)
      CameraControls.install({ THREE })
      const canvas = binding.renderer.domElement
      const styleProperties = [
        'touch-action',
        'user-select',
        '-webkit-user-select',
      ] as const
      const previousStyles = styleProperties.map((property) => ({
        value: canvas.style.getPropertyValue(property),
        priority: canvas.style.getPropertyPriority(property),
      }))
      // Construct disconnected: disabling a connected camera-controls 2.9
      // instance clears these shared canvas styles.
      const controls = markRaw(new CameraControls(camera))
      let connectedStyles = previousStyles
      releases.push(() => {
        const currentControls = root.controls.value
        const ownsControls = currentControls === controls
        const restoreStyles = styleProperties.map((property, index) => {
          const current = {
            value: canvas.style.getPropertyValue(property),
            priority: canvas.style.getPropertyPriority(property),
          }
          const installed = connectedStyles[index]
          return ownsControls &&
            current.value === installed.value &&
            current.priority === installed.priority
            ? previousStyles[index]
            : current
        })
        controls.dispose()
        if (
          ownsControls &&
          root.controls.value === controls &&
          previousControls &&
          previousEnabled !== undefined
        )
          previousControls.enabled = previousEnabled
        // A public enabled setter may synchronously install a successor.
        // Restore styles only while the controller observed before disposal
        // still owns the shared element; otherwise its new styles win.
        for (
          let index = 0;
          index < styleProperties.length &&
          root.controls.value === currentControls;
          index++
        ) {
          const style = restoreStyles[index]
          if (style.value)
            canvas.style.setProperty(
              styleProperties[index],
              style.value,
              style.priority
            )
          else canvas.style.removeProperty(styleProperties[index])
        }
        const restoreCamera =
          root.camera.activeCamera.value === camera &&
          previousCamera &&
          root.camera.cameras.value.includes(previousCamera)
        const nextCamera = root.camera.cameras.value.find(
          (registered) => registered !== camera
        )
        root.camera.deregisterCamera(camera)
        if (
          restoreCamera &&
          root.camera.activeCamera.value === nextCamera &&
          root.camera.cameras.value.includes(previousCamera)
        )
          root.camera.setActiveCamera(previousCamera)
        camera.removeFromParent()
        camera.dispose()
        // Publish last: synchronous host watchers may replace this reference
        // and establish new styles. No owned write may follow that handoff.
        if (ownsControls && root.controls.value === controls)
          root.controls.value = previousControls
      })
      // Tres erases third-party event maps; camera-controls 2.9 owns its dispatcher.
      // Keep the actual controller identity at this typed host seam.
      root.controls.value = controls as unknown as typeof root.controls.value
      if (previousControls) previousControls.enabled = false
      controls.connect(canvas)
      connectedStyles = styleProperties.map((property) => ({
        value: canvas.style.getPropertyValue(property),
        priority: canvas.style.getPropertyPriority(property),
      }))
      root.camera.registerCamera(camera, true)
      controls.maxDistance = 1000
      controls.restThreshold = 0.01
      controls.mouseButtons.left = CameraControls.ACTION.ROTATE
      controls.mouseButtons.right = CameraControls.ACTION.NONE
      controls.touches.one = CameraControls.ACTION.TOUCH_ROTATE
      controls.touches.two = CameraControls.ACTION.NONE
      controls.touches.three = CameraControls.ACTION.NONE
      observe(controls.setTarget(0, 0, 0, false))
      let pending = false
      let declaredCamera: ResolvedGradientSettings | undefined
      let interacting = false
      const authoritative = () =>
        live() &&
        root.camera.activeCamera.value === camera &&
        root.controls.value === controls
      function invalidate(): void {
        if (live()) lifecycle.invalidate()
      }
      let restVersion = 0
      function rest(): void {
        if (!authoritative() || interacting) return
        restVersion++
        controls.smoothTime = motion() ? input.settings().smoothTime : 0
        const cAzimuthAngle = Math.round(
          THREE.MathUtils.radToDeg(controls.azimuthAngle)
        )
        const cPolarAngle = Math.round(
          THREE.MathUtils.radToDeg(controls.polarAngle)
        )
        const sphere = input.settings().type === 'sphere'
        // Construct one union member without changing either scalar's precision.
        const update: CameraUpdate =
          sphere && Number.isFinite(camera.zoom)
            ? {
                cAzimuthAngle,
                cPolarAngle,
                cameraZoom: Number(camera.zoom.toFixed(2)),
              }
            : !sphere && Number.isFinite(controls.distance)
            ? {
                cAzimuthAngle,
                cPolarAngle,
                cDistance: Number(controls.distance.toFixed(2)),
              }
            : { cAzimuthAngle, cPolarAngle }
        input.onCameraUpdate(update)
      }
      function snap(): void {
        const previousRest = restVersion
        controls.stop()
        controls.update(0)
        pending = false
        invalidate()
        // A snap may settle without camera-controls emitting another rest.
        if (previousRest === restVersion && !interacting) rest()
      }
      function controlStart(): void {
        if (!authoritative()) return
        // camera-controls emits controlstart even for ACTION.NONE. Its
        // contextmenu path then removes pointerup without emitting controlend.
        // Disabled gestures must not reserve an interaction indefinitely.
        interacting = controls.currentAction !== CameraControls.ACTION.NONE
        if (!interacting) return
        controls.smoothTime = 0
        controls.draggingSmoothTime = 0
      }
      function control(): void {
        if (!authoritative()) return
        // Input is an explicit redraw even when temporal work is disabled.
        snap()
      }
      function controlEnd(): void {
        if (!interacting) return
        interacting = false
        rest()
      }
      function wake(): void {
        if (!authoritative()) return
        pending = motion()
        invalidate()
      }
      controls.addEventListener('controlstart', controlStart)
      controls.addEventListener('control', control)
      controls.addEventListener('controlend', controlEnd)
      controls.addEventListener('rest', rest)
      controls.addEventListener('transitionstart', wake)
      controls.addEventListener('update', invalidate)
      releases.push(() => {
        controls.removeEventListener('controlstart', controlStart)
        controls.removeEventListener('control', control)
        controls.removeEventListener('controlend', controlEnd)
        controls.removeEventListener('rest', rest)
        controls.removeEventListener('transitionstart', wake)
        controls.removeEventListener('update', invalidate)
      })
      releases.push(
        lifecycle.registerWork('controls', {
          active: () => authoritative() && pending && motion(),
          tick(delta) {
            if (!authoritative()) return
            pending = controls.update(delta)
          },
        })
      )
      watch(
        [
          () => input.settings().type,
          () => input.settings().cAzimuthAngle,
          () => input.settings().cPolarAngle,
          () => input.settings().cDistance,
          () => input.settings().cameraZoom,
          () => input.settings().zoomOut,
          () => input.settings().enableTransition,
          () => input.settings().smoothTime,
        ],
        () => {
          if (!authoritative()) return
          try {
            const settings = input.settings()
            const previous = declaredCamera
            declaredCamera = settings
            const transition =
              !!previous && settings.enableTransition && motion()
            controls.smoothTime =
              interacting || !motion() ? 0 : settings.smoothTime
            controls.draggingSmoothTime = 0
            controls.dollySpeed = settings.type === 'sphere' ? 10 : 5
            controls.mouseButtons.middle = controls.mouseButtons.wheel =
              settings.type === 'sphere'
                ? CameraControls.ACTION.ZOOM
                : CameraControls.ACTION.DOLLY
            const azimuthChanged =
              !previous || settings.cAzimuthAngle !== previous.cAzimuthAngle
            const polarChanged =
              !previous || settings.cPolarAngle !== previous.cPolarAngle
            const sphereBoundary =
              !previous ||
              (settings.type === 'sphere') !== (previous.type === 'sphere')
            const distance =
              settings.zoomOut || settings.type === 'sphere'
                ? 14
                : settings.cDistance
            const previousDistance =
              previous &&
              (previous.zoomOut || previous.type === 'sphere'
                ? 14
                : previous.cDistance)
            const zoom =
              settings.type === 'sphere'
                ? settings.zoomOut
                  ? 5
                  : settings.cameraZoom
                : 1
            const previousZoom =
              previous &&
              (previous.type === 'sphere'
                ? previous.zoomOut
                  ? 5
                  : previous.cameraZoom
                : 1)
            const distanceChanged =
              sphereBoundary || distance !== previousDistance
            const zoomChanged = sphereBoundary || zoom !== previousZoom
            // Compare declarative coordinates independently. A configuration
            // edit must not reset coordinates changed through native input.
            if (azimuthChanged)
              observe(
                controls.rotateAzimuthTo(
                  THREE.MathUtils.degToRad(settings.cAzimuthAngle),
                  transition
                )
              )
            if (polarChanged)
              observe(
                controls.rotatePolarTo(
                  THREE.MathUtils.degToRad(settings.cPolarAngle),
                  transition
                )
              )
            if (distanceChanged) observe(controls.dollyTo(distance, transition))
            if (zoomChanged) observe(controls.zoomTo(zoom, transition))
            const poseChanged =
              azimuthChanged || polarChanged || distanceChanged || zoomChanged
            if (poseChanged && transition) pending = true
            if (!transition && (poseChanged || pending)) snap()
            invalidate()
          } catch (cause) {
            failure(cause)
          }
        },
        // Vue applies Boolean props separately; consume one coherent pose and
        // transition policy after the parent finishes updating all props.
        { immediate: true, flush: 'pre' }
      )
      if (!live()) return
      watch(
        [() => lifecycle.active, () => lifecycle.reducedMotion],
        () => {
          if (!authoritative()) return
          try {
            controls.smoothTime =
              interacting || !motion() ? 0 : input.settings().smoothTime
            if (!motion()) snap()
            invalidate()
          } catch (cause) {
            failure(cause)
          }
        },
        { flush: 'sync' }
      )
      watch(
        [
          () => root.sizes.width.value,
          () => root.sizes.height.value,
          () => lifecycle.settings.fov,
        ],
        ([width, height, fov]) => {
          if (!live()) return
          try {
            if (width > 0 && height > 0) camera.aspect = width / height
            camera.fov = fov
            camera.updateProjectionMatrix()
            invalidate()
          } catch (cause) {
            failure(cause)
          }
        },
        { immediate: true, flush: 'sync' }
      )

      const environment = createEnvironment({
        lease,
        lifecycle,
        invalidate,
        onState: (state) => {
          if (live()) lifecycle.setEnvironmentState(lease.owner, state)
        },
        onError: (error) => {
          if (live()) input.onError(error)
        },
      })
      releases.push(environment.dispose)
      watch(
        [
          () => input.settings().lightType,
          () => input.settings().envPreset,
          () => input.settings().brightness,
          () => lifecycle.settings.envBasePath,
        ],
        () => {
          if (!live()) return
          try {
            environment.update(input.settings(), lifecycle.settings.envBasePath)
          } catch (cause) {
            failure(cause)
          }
        },
        { immediate: true, flush: 'sync' }
      )
      if (!live()) return

      const grain = createGrain({
        renderer: binding.renderer,
        lease,
        camera: () => root.camera.activeCamera.value,
        size: () => lifecycle.size,
        settings: input.settings,
        portableTransmission: { lifecycle, mesh: () => exactMesh },
      })
      releases.push(grain.dispose)
      releases.push(lifecycle.replaceRender(lease.owner, grain))
      watch(
        [
          () => input.settings().grain,
          () => input.settings().grainBlending,
          () => root.sizes.width.value,
          () => root.sizes.height.value,
          () => lifecycle.settings.pixelDensity,
          () => lifecycle.settings.portableTransmission,
          () => root.camera.activeCamera.value,
        ],
        () => {
          if (!live()) return
          try {
            grain.update()
            invalidate()
          } catch (cause) {
            failure(cause)
          }
        },
        { immediate: true, flush: 'sync' }
      )
      if (!live()) return
      let axes: THREE.AxesHelper | undefined
      releases.push(() => {
        axes?.removeFromParent()
        axes?.dispose()
        axes = undefined
      })
      watch(
        () => input.settings().toggleAxis,
        (enabled) => {
          if (!live()) return
          try {
            if (enabled && !axes) {
              axes = new THREE.AxesHelper(5)
              axes.name = 'shadergradient-axes'
              lease.scene.add(axes)
            } else if (!enabled && axes) {
              axes.removeFromParent()
              axes.dispose()
              axes = undefined
            }
            invalidate()
          } catch (cause) {
            failure(cause)
          }
        },
        { immediate: true, flush: 'sync' }
      )
    })
  } catch (cause) {
    dispose()
    throw cause
  }
  return dispose
}

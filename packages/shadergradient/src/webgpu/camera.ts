import type { RootState } from '@react-three/fiber'
import type { ResolvedGradientSettings } from '@shadergradient/core'
import type {
  CanvasLifecycleContext,
  Dispose,
  ManagedSceneLease,
} from '@shadergradient/three'
import CameraControls from 'camera-controls'
import * as THREE from 'three/webgpu'
import type { CameraUpdate } from './types'

export interface CameraInput {
  root: Pick<RootState, 'get' | 'set'>
  lifecycle: CanvasLifecycleContext
  lease: ManagedSceneLease
  settings(): ResolvedGradientSettings
  onCameraUpdate(update: CameraUpdate): void
  onFailure(cause: unknown): void
}

export interface ManagedCamera {
  update(): void
  dispose: Dispose
}

type EnabledControls = NonNullable<RootState['controls']> & {
  enabled?: boolean
}
const styleProperties = [
  'touch-action',
  'user-select',
  '-webkit-user-select',
] as const
const versionAttribute = 'data-camera-controls-version'

/** Native camera-controls uses the root's existing controls phase, never a RAF. */
export function createManagedCamera(input: CameraInput): ManagedCamera {
  const { root, lifecycle, lease } = input
  const canvas = lifecycle.canvas!
  const previousCamera = root.get().camera
  const previousControls = root.get().controls as EnabledControls | null
  const previousEnabled = previousControls?.enabled
  const camera = Object.assign(
    new THREE.PerspectiveCamera(lifecycle.settings.fov, 1, 0.1, 1000),
    { manual: true }
  )
  camera.name = 'shadergradient-camera'
  camera.position.set(0, 0, 3.6)
  CameraControls.install({ THREE })
  // Disconnected construction cannot clear another controller's shared styles.
  const controls = new CameraControls(camera)
  const readStyles = () =>
    styleProperties.map((property) => ({
      value: canvas.style.getPropertyValue(property),
      priority: canvas.style.getPropertyPriority(property),
    }))
  const previousStyles = readStyles()
  const previousVersion = canvas.getAttribute(versionAttribute)
  let installedVersion: string | null | undefined
  let installedStyles = previousStyles
  let previousControlsDisabled = false
  let disposed = false
  let pending = false
  let interacting = false
  let declared: ResolvedGradientSettings | undefined
  let wasMotion = lifecycle.active && !lifecycle.reducedMotion
  let width = -1
  let height = -1
  let fov = -1
  let restVersion = 0
  let releaseWork: Dispose | undefined
  const live = () =>
    !disposed &&
    lease.active &&
    (lifecycle.rendererState.status === 'initialized' ||
      lifecycle.rendererState.status === 'ready')
  const authoritative = () =>
    live() && root.get().camera === camera && root.get().controls === controls
  const motion = () => lifecycle.active && !lifecycle.reducedMotion
  function invalidate(): void {
    if (live()) lifecycle.invalidate()
  }
  function observe(operation: Promise<void>): void {
    void operation.catch((cause) => {
      if (live()) input.onFailure(cause)
    })
  }
  function rest(): void {
    if (!authoritative() || interacting) return
    ++restVersion
    controls.smoothTime = motion() ? input.settings().smoothTime : 0
    const cAzimuthAngle = Math.round(
      THREE.MathUtils.radToDeg(controls.azimuthAngle)
    )
    const cPolarAngle = Math.round(
      THREE.MathUtils.radToDeg(controls.polarAngle)
    )
    const sphere = input.settings().type === 'sphere'
    // Construct one union member; neither scalar is writable on the angle-only member.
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
    try {
      input.onCameraUpdate(update)
    } catch (cause) {
      if (live()) input.onFailure(cause)
    }
  }
  function snap(): void {
    const version = restVersion
    controls.stop()
    if (!authoritative()) return
    controls.update(0)
    pending = false
    invalidate()
    if (version === restVersion && !interacting) rest()
  }
  function controlStart(): void {
    if (!authoritative()) return
    // NONE still emits controlstart in 2.9, but may never emit controlend.
    interacting = controls.currentAction !== CameraControls.ACTION.NONE
    if (!interacting) return
    controls.smoothTime = 0
    controls.draggingSmoothTime = 0
    // endDragging closes 2.9's drag-update gate. Rearm through the public API
    // at each real input start, even when temporal scheduling is paused.
    try {
      controls.update(0)
    } catch (cause) {
      if (live()) input.onFailure(cause)
    }
  }
  function control(): void {
    if (authoritative()) snap()
  }
  function controlEnd(): void {
    if (!authoritative() || !interacting) return
    interacting = false
    rest()
  }
  function wake(): void {
    if (!authoritative()) return
    pending = motion()
    invalidate()
  }
  function update(): void {
    if (!authoritative()) return
    const settings = input.settings()
    const size = lifecycle.size
    if (
      size.width !== width ||
      size.height !== height ||
      lifecycle.settings.fov !== fov
    ) {
      width = size.width
      height = size.height
      fov = lifecycle.settings.fov
      if (width > 0 && height > 0) camera.aspect = width / height
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    const moving = motion()
    const previous = declared
    const changed =
      !previous ||
      settings.type !== previous.type ||
      settings.cAzimuthAngle !== previous.cAzimuthAngle ||
      settings.cPolarAngle !== previous.cPolarAngle ||
      settings.cDistance !== previous.cDistance ||
      settings.cameraZoom !== previous.cameraZoom ||
      settings.zoomOut !== previous.zoomOut ||
      settings.enableTransition !== previous.enableTransition ||
      settings.smoothTime !== previous.smoothTime
    declared = settings
    controls.smoothTime = interacting || !moving ? 0 : settings.smoothTime
    controls.draggingSmoothTime = 0
    if (changed) {
      const transition = !!previous && settings.enableTransition && moving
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
        settings.zoomOut || settings.type === 'sphere' ? 14 : settings.cDistance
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
      const distanceChanged = sphereBoundary || distance !== previousDistance
      const zoomChanged = sphereBoundary || zoom !== previousZoom
      // Independently compare declarative coordinates: unrelated edits preserve input pose.
      if (azimuthChanged)
        observe(
          controls.rotateAzimuthTo(
            THREE.MathUtils.degToRad(settings.cAzimuthAngle),
            transition
          )
        )
      if (!authoritative()) return
      if (polarChanged)
        observe(
          controls.rotatePolarTo(
            THREE.MathUtils.degToRad(settings.cPolarAngle),
            transition
          )
        )
      if (!authoritative()) return
      if (distanceChanged) observe(controls.dollyTo(distance, transition))
      if (!authoritative()) return
      if (zoomChanged) observe(controls.zoomTo(zoom, transition))
      if (!authoritative()) return
      const poseChanged =
        azimuthChanged || polarChanged || distanceChanged || zoomChanged
      if (poseChanged && transition) pending = true
      if (!transition && (poseChanged || pending)) snap()
    }
    if (!authoritative()) return
    if (wasMotion && !moving && pending) snap()
    wasMotion = moving
  }
  function dispose(): void {
    if (disposed) return
    disposed = true
    releaseWork?.()
    controls.removeEventListener('controlstart', controlStart)
    controls.removeEventListener('control', control)
    controls.removeEventListener('controlend', controlEnd)
    controls.removeEventListener('rest', rest)
    controls.removeEventListener('transitionstart', wake)
    controls.removeEventListener('update', invalidate)
    // cancel() can remove drag listeners before disconnect clears styles.
    // Let any synchronous successor publish before capturing shared state.
    controls.cancel()
    const observedControls = root.get().controls
    const ownsControls = observedControls === controls
    const currentStyles = readStyles()
    const previousControlsChanged =
      !!previousControls &&
      previousControls.enabled !==
        (previousControlsDisabled ? false : previousEnabled)
    const currentVersion = canvas.getAttribute(versionAttribute)
    const restoreVersion =
      ownsControls && currentVersion === installedVersion
        ? previousVersion
        : currentVersion
    const restoreStyles = currentStyles.map((style, index) =>
      ownsControls &&
      !previousControlsChanged &&
      style.value === installedStyles[index].value &&
      style.priority === installedStyles[index].priority
        ? previousStyles[index]
        : style
    )
    // Native disconnect clears styles before removing listeners. If removal
    // reentrantly installs a successor, do not write any captured style afterward.
    controls.dispose()
    if (
      ownsControls &&
      root.get().controls === controls &&
      previousControlsDisabled &&
      previousControls?.enabled === false
    )
      previousControls.enabled = true
    // Native disconnect removes this attribute after its listener removals.
    // Restore only the same observed owner's metadata, never a newer value.
    if (
      installedVersion !== undefined &&
      root.get().controls === observedControls &&
      canvas.getAttribute(versionAttribute) === null &&
      restoreVersion !== null
    )
      canvas.setAttribute(versionAttribute, restoreVersion)
    for (
      let index = 0;
      index < styleProperties.length &&
      root.get().controls === observedControls;
      ++index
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
    if (root.get().camera === camera) root.set({ camera: previousCamera })
    camera.removeFromParent()
    camera.dispose()
    // Last shared write: host subscriptions may synchronously install a successor.
    if (ownsControls && root.get().controls === controls)
      root.set({ controls: previousControls })
  }
  try {
    controls.maxDistance = 1000
    controls.restThreshold = 0.01
    controls.mouseButtons.left = CameraControls.ACTION.ROTATE
    controls.mouseButtons.right = CameraControls.ACTION.NONE
    controls.touches.one = CameraControls.ACTION.TOUCH_ROTATE
    controls.touches.two = CameraControls.ACTION.NONE
    controls.touches.three = CameraControls.ACTION.NONE
    controls.addEventListener('controlstart', controlStart)
    controls.addEventListener('control', control)
    controls.addEventListener('controlend', controlEnd)
    controls.addEventListener('rest', rest)
    controls.addEventListener('transitionstart', wake)
    controls.addEventListener('update', invalidate)
    releaseWork = lifecycle.registerWork('controls', {
      active: () => authoritative() && pending && motion(),
      tick(delta) {
        if (!authoritative()) return
        pending = controls.update(delta)
      },
    })
    // Fiber's store types Three's dispatcher; camera-controls 2.9 uses its own
    // event types. The proven native seam stores this same controller identity.
    root.set({
      camera,
      controls: controls as unknown as RootState['controls'],
    })
    if (authoritative() && previousControls && previousEnabled === true) {
      previousControlsDisabled = true
      previousControls.enabled = false
    }
    if (authoritative()) {
      controls.connect(canvas)
      installedStyles = readStyles()
      installedVersion = canvas.getAttribute(versionAttribute)
      observe(controls.setTarget(0, 0, 0, false))
      update()
      invalidate()
    }
  } catch (cause) {
    dispose()
    throw cause
  }
  return { update, dispose }
}

import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { context as FiberContext, useStore, useThree } from '@react-three/fiber'
import {
  advanceElapsed,
  resolveExternalSettings,
  resolveGradientSettings,
  resolveTime,
} from '@shadergradient/core'
import type {
  GradientError,
  ResolvedExternalSettings,
  ResolvedGradientSettings,
} from '@shadergradient/core'
import { getRendererBackend } from '@shadergradient/three'
import type { Dispose, ManagedSceneLease } from '@shadergradient/three'
import { Group, type Object3D, type WebGPURenderer } from 'three/webgpu'
import { useGradientCanvas, useGradientScene } from './context'
import { acquireManaged, createGradientMesh, createManagedScene } from './scene'
import type { GradientMeshHandle, ManagedSceneHandle } from './scene'
import type { ShaderGradientProps } from './types'

function sameSettings<T extends object>(previous: T, next: T): boolean {
  for (const key in next) {
    if (previous[key] !== next[key]) return false
  }
  for (const key in previous) {
    if (!(key in next)) return false
  }
  return true
}

function gradientError(message: string, cause: unknown): GradientError {
  if (
    cause &&
    typeof cause === 'object' &&
    'code' in cause &&
    'message' in cause
  )
    return cause as GradientError
  return { code: 'renderer', message, cause }
}

function RejectedGradient({
  code,
  onError,
}: {
  code: 'missing-context' | 'unsupported-renderer'
  onError: ShaderGradientProps['onError']
}) {
  const callback = useRef(onError)
  useEffect(() => {
    callback.current = onError
  })
  useEffect(() => {
    callback.current?.({
      code,
      message:
        code === 'missing-context'
          ? 'ShaderGradient requires a native Fiber Canvas ancestor.'
          : 'The /webgpu Gradient requires an initialized Three common renderer. Use the legacy entry for a classic WebGL Fiber host.',
    })
  }, [code])
  return null
}

/** The additive entry never initializes or takes disposal authority from a host. */
export function ShaderGradient(props: ShaderGradientProps) {
  const fiber = useContext(FiberContext)
  if (!fiber)
    return <RejectedGradient code='missing-context' onError={props.onError} />
  const renderer = fiber.getState().gl as unknown as WebGPURenderer
  if (!renderer?.isWebGPURenderer || !getRendererBackend(renderer))
    return (
      <RejectedGradient code='unsupported-renderer' onError={props.onError} />
    )
  return <NativeGradient {...props} />
}

function NativeGradient(props: ShaderGradientProps) {
  const lifecycle = useGradientCanvas()
  const sceneContext = useGradientScene()
  const store = useStore()
  const scene = useThree((state) => state.scene)
  const mode =
    props.mode ??
    (lifecycle.rendererOwnership === 'canvas' ? 'managed' : 'external')
  const resolved = useMemo(
    () =>
      mode === 'external'
        ? resolveExternalSettings(props)
        : resolveGradientSettings(props),
    [mode, props]
  )
  const latest = useRef(props)
  const current = useRef<ResolvedExternalSettings | ResolvedGradientSettings>(
    resolved
  )
  const settings = sameSettings(current.current, resolved)
    ? current.current
    : resolved
  const group = useMemo(() => {
    const object = new Group()
    object.name = 'shadergradient'
    return object
  }, [])
  const attachment = useRef<{ scene: typeof scene; parent?: Object3D }>({
    scene,
  })
  useLayoutEffect(() => {
    // Fiber 8 keeps an existing primitive under its original container after
    // RootState.scene changes. Reparent only our group, not any host children.
    // Preserve the native initial parent (including a nested user group) and
    // remember it across Strict Mode's cleanup/setup replay.
    if (attachment.current.scene !== scene)
      attachment.current = { scene, parent: scene }
    else attachment.current.parent ??= group.parent ?? scene
    const parent = attachment.current.parent!
    if (group.parent !== parent) parent.add(group)
    return () => {
      group.removeFromParent()
    }
  }, [group, scene])
  const owner = useRef(Symbol('shadergradient-managed')).current
  const timeline = useRef({
    lifecycle,
    generation: lifecycle.rendererState.generation,
    elapsed: settings.uTime,
    declaredTime: settings.uTime,
  })
  const session = useRef<
    { update(): void; emitElapsed(): void; dispose: Dispose } | undefined
  >(undefined)
  // Publish only committed props. Native listeners and late HDR callbacks read
  // these slots, not the callback/settings captured by their creation render.
  useLayoutEffect(() => {
    latest.current = props
    current.current = settings
  })
  const generation = lifecycle.rendererState.generation
  useLayoutEffect(() => {
    let disposed = false
    let lease: ManagedSceneLease | undefined
    let mesh: GradientMeshHandle | undefined
    let managed: ManagedSceneHandle | undefined
    let releaseAnimation: Dispose | undefined
    let elapsedCallback: ShaderGradientProps['onElapsedTimeUpdate']
    let hasElapsed = false
    let lastElapsed = 0
    const root = store.getState()
    const initial = current.current
    if (
      timeline.current.lifecycle !== lifecycle ||
      timeline.current.generation !== generation
    ) {
      timeline.current = {
        lifecycle,
        generation,
        elapsed: initial.uTime,
        declaredTime: initial.uTime,
      }
    }
    const time = timeline.current
    const healthy = () =>
      !disposed &&
      (lifecycle.rendererState.status === 'initialized' ||
        lifecycle.rendererState.status === 'ready') &&
      lifecycle.rendererState.generation === generation
    function notify(error: GradientError): void {
      try {
        latest.current.onError?.(error)
      } catch (cause) {
        console.error('ShaderGradient onError callback failed:', cause)
      }
    }
    function dispose(): void {
      if (disposed) return
      disposed = true
      if (session.current === activeSession) session.current = undefined
      // Revoke work and final-path authority before releasing scene admission.
      try {
        releaseAnimation?.()
      } finally {
        try {
          managed?.dispose()
        } finally {
          try {
            mesh?.dispose()
          } finally {
            lease?.release()
            lifecycle.invalidate()
          }
        }
      }
    }
    function failure(cause: unknown): void {
      if (!healthy()) return
      const error = gradientError(
        'Native Fiber gradient synchronization failed.',
        cause
      )
      dispose()
      try {
        notify(error)
      } finally {
        if (lifecycle.rendererOwnership === 'canvas')
          lifecycle.reportError(error)
      }
    }
    function emitElapsed(): void {
      if (
        !healthy() ||
        session.current !== activeSession ||
        timeline.current !== time
      )
        return
      const callback = latest.current.onElapsedTimeUpdate
      if (callback !== elapsedCallback) {
        elapsedCallback = callback
        hasElapsed = false
      }
      if (!callback || (hasElapsed && time.elapsed === lastElapsed)) return
      const elapsed = time.elapsed
      hasElapsed = true
      lastElapsed = elapsed
      try {
        callback(elapsed)
      } catch (cause) {
        // Consumer failures are not mesh or renderer failures.
        queueMicrotask(() => {
          throw cause
        })
      }
    }
    function update(): void {
      if (!healthy() || !mesh) return
      try {
        const next = current.current
        if (next.uTime !== time.declaredTime) time.elapsed = next.uTime
        time.declaredTime = next.uTime
        mesh.update(next, resolveTime(time.elapsed, next))
        if (!healthy()) return
        managed?.update()
        if (healthy()) lifecycle.invalidate()
      } catch (cause) {
        failure(cause)
      }
      emitElapsed()
    }
    const activeSession = { update, emitElapsed, dispose }
    session.current = activeSession
    try {
      if (mode === 'managed' && lifecycle.rendererOwnership !== 'canvas')
        throw {
          code: 'missing-context',
          message:
            'Explicit managed ShaderGradient requires a ShaderGradientCanvas ancestor. Use external mode in a foreign Fiber root.',
        } satisfies GradientError
      if (lifecycle.binding?.kind !== 'common')
        throw {
          code: 'unsupported-renderer',
          message:
            'ShaderGradient requires an initialized Three common renderer.',
        } satisfies GradientError
      if (!healthy()) return dispose
      // Admission precedes every allocation and host mutation; rejection leaves
      // an incumbent managed owner and all of its resources intact.
      if (mode === 'managed') lease = acquireManaged(sceneContext, owner)
      if (initial.uTime !== time.declaredTime) time.elapsed = initial.uTime
      time.declaredTime = initial.uTime
      mesh = createGradientMesh(initial, resolveTime(time.elapsed, initial))
      const exactMesh = mesh.mesh
      group.add(exactMesh)
      if (lease)
        managed = createManagedScene({
          root,
          lifecycle,
          lease,
          mesh: exactMesh,
          settings: () => current.current as ResolvedGradientSettings,
          onCameraUpdate: (value) => {
            if (healthy()) latest.current.onCameraUpdate?.(value)
          },
          onError: (error) => {
            if (healthy()) notify(error)
          },
          onFailure: failure,
        })
      if (!healthy()) {
        managed?.dispose()
        return dispose
      }
      releaseAnimation = lifecycle.registerWork('animation', {
        active: () => healthy() && current.current.animate === 'on',
        tick(delta) {
          if (!healthy()) return
          const next = current.current
          time.elapsed = advanceElapsed(
            time.elapsed,
            delta,
            next.animate === 'on' &&
              lifecycle.active &&
              !lifecycle.reducedMotion
          )
          mesh!.setTime(resolveTime(time.elapsed, next))
          emitElapsed()
        },
      })
      lifecycle.invalidate()
    } catch (cause) {
      const error = gradientError(
        'Native Fiber gradient initialization failed.',
        cause
      )
      dispose()
      try {
        notify(error)
      } finally {
        // Component admission errors are not renderer failures. In particular
        // a duplicate must never revoke the incumbent Canvas generation.
        if (
          error.code !== 'duplicate-managed' &&
          error.code !== 'missing-context' &&
          lifecycle.rendererOwnership === 'canvas'
        )
          lifecycle.reportError(error)
      }
    }
    emitElapsed()
    return dispose
  }, [lifecycle, sceneContext, store, scene, mode, generation, group, owner])
  useLayoutEffect(() => {
    session.current?.update()
  }, [
    settings,
    lifecycle.settings.fov,
    lifecycle.settings.envBasePath,
    lifecycle.active,
    lifecycle.reducedMotion,
  ])
  useLayoutEffect(() => {
    session.current?.emitElapsed()
  }, [props.onElapsedTimeUpdate])
  return <primitive object={group} dispose={null} />
}

'use client'

import {
  ShaderGradientCanvas,
  useGradientCanvas,
  type BackendPreference,
  type CanvasLifecycleContext,
  type CanvasOptions,
  type CompletedFrame,
  type GradientError,
  type RendererState,
} from '@shadergradient/react/webgpu'
import { useThree } from '@react-three/fiber'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Camera, Light, Material, Mesh, Scene } from 'three'

type SceneCommitObserver = (
  generation: number,
  paused: boolean,
  inspectWaterLighting: boolean
) => void

function uniformNumber(material: Material | null, name: string) {
  const value: unknown = material?.userData[name]?.value
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

const paletteSlots = [
  'uC1r',
  'uC1g',
  'uC1b',
  'uC2r',
  'uC2g',
  'uC2b',
  'uC3r',
  'uC3g',
  'uC3b',
] as const

type WaterLighting = {
  ambientCount: number
  ambientIntensity: number | null
  ambientIsWhite: boolean
  otherLightCount: number
  outputColorSpace: string
  toneMapping: number
  palette: (number | null)[]
}

function createStudyProbe() {
  let mounted = false
  let rendererState: {
    status: RendererState['status']
    generation: number
    backend: 'webgpu' | 'webgl2' | null
  } | null = null
  let sceneCommitRevision = 0
  let sceneCommitGeneration: number | null = null
  let sceneCommittedPaused: boolean | null = null
  let inspectWaterLighting = false
  let frame: {
    generation: number
    sequence: number
    width: number
    height: number
    shaderTime: number | null
    sceneCommitRevision: number | null
    committedPaused: boolean | null
    material: {
      identity: string | null
      type: string | null
      geometryIdentity: string | null
      geometryType: string | null
      uSpeed: number | null
      uNoiseStrength: number | null
      uNoiseDensity: number | null
      uFrequency: number | null
      uAmplitude: number | null
      uIntensity: number | null
      uLoop: number | null
      uLoopDuration: number | null
      roughness: number | null
    }
    environment: {
      status: 'ready' | 'disabled'
      textureIdentity: string | null
    }
    waterLighting: WaterLighting | null
    camera: {
      identity: string
      x: number
      y: number
      z: number
      zoom: number | null
      fov: number | null
    }
  } | null = null
  const retirement = { requested: false, settled: false, failed: false }
  const errors: { code: string; message: string }[] = []
  return {
    mounted() {
      mounted = true
      retirement.requested = false
      retirement.settled = false
    },
    commitScene(
      generation: number,
      paused: boolean,
      observeWaterLighting: boolean
    ) {
      sceneCommitRevision += 1
      sceneCommitGeneration = generation
      sceneCommittedPaused = paused
      inspectWaterLighting = observeWaterLighting
    },
    observe() {
      return {
        version: 1 as const,
        rendererState: rendererState && { ...rendererState },
        sceneCommit:
          sceneCommitGeneration === null
            ? null
            : {
                revision: sceneCommitRevision,
                generation: sceneCommitGeneration,
                paused: sceneCommittedPaused,
              },
        frame: frame && {
          ...frame,
          camera: { ...frame.camera },
          material: { ...frame.material },
          environment: { ...frame.environment },
          waterLighting: frame.waterLighting && {
            ...frame.waterLighting,
            palette: [...frame.waterLighting.palette],
          },
        },
        retirement: { ...retirement },
        errors: errors.map((error) => ({ ...error })),
      }
    },
    state(state: RendererState) {
      rendererState = {
        status: state.status,
        generation: state.generation,
        backend: state.backend ?? null,
      }
      if (state.status === 'retiring' && !mounted) retirement.requested = true
      if (
        mounted &&
        (state.status === 'deferred' ||
          state.status === 'initializing' ||
          state.status === 'initialized' ||
          state.status === 'ready')
      ) {
        retirement.requested = false
        retirement.settled = false
      }
      if (state.status === 'disposed') retirement.settled = true
      if (state.status !== 'ready' && state.status !== 'initialized')
        frame = null
    },
    error(error: GradientError) {
      if (errors.length === 16) errors.shift()
      errors.push({ code: error.code, message: error.message })
      if (rendererState?.status === 'retiring') {
        retirement.failed = true
        retirement.settled = true
      }
    },
    requestRetirement() {
      mounted = false
      retirement.requested = true
    },
    capture(
      context: CanvasLifecycleContext,
      completed: CompletedFrame,
      scene: Scene,
      camera: Camera
    ) {
      const status = context.rendererState.status
      const environment = context.environmentState.status
      if (
        retirement.requested ||
        !context.renderer ||
        completed.canvas !== context.renderer.domElement ||
        completed.width <= 0 ||
        completed.height <= 0 ||
        (status !== 'ready' && status !== 'initialized') ||
        (environment !== 'ready' && environment !== 'disabled')
      )
        return
      const mesh = scene.getObjectByName('shadergradient-mesh') as
        | Mesh
        | undefined
      const material =
        mesh && !Array.isArray(mesh.material) ? mesh.material : null
      frame ??= {
        generation: 0,
        sequence: 0,
        width: 0,
        height: 0,
        shaderTime: null,
        sceneCommitRevision: null,
        committedPaused: null,
        material: {
          identity: null,
          type: null,
          geometryIdentity: null,
          geometryType: null,
          uSpeed: null,
          uNoiseStrength: null,
          uNoiseDensity: null,
          uFrequency: null,
          uAmplitude: null,
          uIntensity: null,
          uLoop: null,
          uLoopDuration: null,
          roughness: null,
        },
        environment: { status: 'disabled', textureIdentity: null },
        waterLighting: null,
        camera: { identity: '', x: 0, y: 0, z: 0, zoom: null, fov: null },
      }
      frame.generation = context.rendererState.generation
      frame.sequence = completed.sequence
      frame.width = completed.width
      frame.height = completed.height
      frame.shaderTime = uniformNumber(material, 'uTime')
      const sameCommitGeneration =
        sceneCommitGeneration === context.rendererState.generation
      frame.sceneCommitRevision = sameCommitGeneration
        ? sceneCommitRevision
        : null
      frame.committedPaused = sameCommitGeneration ? sceneCommittedPaused : null
      frame.material.identity = material?.uuid ?? null
      frame.material.type = material?.type ?? null
      frame.material.geometryIdentity = mesh?.geometry.uuid ?? null
      frame.material.geometryType = mesh?.geometry.type ?? null
      frame.material.uSpeed = uniformNumber(material, 'uSpeed')
      frame.material.uNoiseStrength = uniformNumber(material, 'uNoiseStrength')
      frame.material.uNoiseDensity = uniformNumber(material, 'uNoiseDensity')
      frame.material.uFrequency = uniformNumber(material, 'uFrequency')
      frame.material.uAmplitude = uniformNumber(material, 'uAmplitude')
      frame.material.uIntensity = uniformNumber(material, 'uIntensity')
      frame.material.uLoop = uniformNumber(material, 'uLoop')
      frame.material.uLoopDuration = uniformNumber(material, 'uLoopDuration')
      frame.material.roughness =
        material &&
        'roughness' in material &&
        typeof material.roughness === 'number' &&
        Number.isFinite(material.roughness)
          ? material.roughness
          : null
      frame.environment.status = environment
      frame.environment.textureIdentity = scene.environment?.uuid ?? null
      // The Time Study opts in only for Cosmic WaterPlane. Read the actual
      // completed scene, not the requested control or a second settings store.
      if (sameCommitGeneration && inspectWaterLighting) {
        frame.waterLighting ??= {
          ambientCount: 0,
          ambientIntensity: null,
          ambientIsWhite: false,
          otherLightCount: 0,
          outputColorSpace: '',
          toneMapping: 0,
          palette: Array<number | null>(paletteSlots.length).fill(null),
        }
        const lighting = frame.waterLighting
        lighting.ambientCount = 0
        lighting.ambientIntensity = null
        lighting.ambientIsWhite = false
        lighting.otherLightCount = 0
        lighting.outputColorSpace = context.renderer.outputColorSpace
        lighting.toneMapping = context.renderer.toneMapping
        for (const child of scene.children) {
          const light = child as Light & { isAmbientLight?: boolean }
          if (!light.isLight) continue
          if (!light.isAmbientLight) {
            ++lighting.otherLightCount
            continue
          }
          ++lighting.ambientCount
          lighting.ambientIntensity = light.intensity
          const { r, g, b } = light.color
          lighting.ambientIsWhite = r === 1 && g === 1 && b === 1
        }
        for (let index = 0; index < paletteSlots.length; ++index)
          lighting.palette[index] = uniformNumber(material, paletteSlots[index])
      } else {
        frame.waterLighting = null
      }
      frame.camera.identity = camera.uuid
      frame.camera.x = camera.position.x
      frame.camera.y = camera.position.y
      frame.camera.z = camera.position.z
      frame.camera.zoom =
        'zoom' in camera && typeof camera.zoom === 'number' ? camera.zoom : null
      frame.camera.fov =
        'fov' in camera && typeof camera.fov === 'number' ? camera.fov : null
    },
  }
}

declare global {
  interface Window {
    /** One current app-owned metadata inspector, never a renderer/Source registry. */
    shadergradientStudy?: Pick<ReturnType<typeof createStudyProbe>, 'observe'>
  }
}

export type SceneObservation = {
  status: 'loading' | 'ready' | 'error' | 'unloaded'
  backend: 'webgpu' | 'webgl2' | null
  message: string
}

export function backendLabel(backend: SceneObservation['backend']) {
  return backend === 'webgpu'
    ? 'WebGPU'
    : backend === 'webgl2'
      ? 'common WebGL 2'
      : 'Backend pending'
}

function FinalOutput({
  publish,
  bind,
  capture,
  commitScene,
  scenePaused,
  inspectWaterLighting,
}: {
  publish: (observation: SceneObservation) => void
  bind: (context: CanvasLifecycleContext | undefined) => void
  capture: ReturnType<typeof createStudyProbe>['capture']
  commitScene: SceneCommitObserver
  scenePaused: boolean
  inspectWaterLighting: boolean
}) {
  const lifecycle = useGradientCanvas()
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  // This is the last child in the real inner Fiber scene. Its layout effect
  // follows the subject's committed Gradient settings, not the outer DOM's
  // desired button state. Observe only: no setState/invalidation/native work.
  // The next actual completed frame copies this generation-bound commit stamp.
  useLayoutEffect(() => {
    commitScene(
      lifecycle.rendererState.generation,
      scenePaused,
      inspectWaterLighting
    )
  })
  useLayoutEffect(() => {
    bind(lifecycle)
    let last = ''
    const releaseEnvironment = lifecycle.subscribeEnvironment((environment) => {
      if (environment.status === 'error') {
        publish({
          status: 'error',
          backend: lifecycle.binding?.backend ?? null,
          message: environment.error.message,
        })
      } else if (environment.status === 'loading') {
        last = ''
        publish({
          status: 'loading',
          backend: lifecycle.binding?.backend ?? null,
          message: 'Loading HDR environment…',
        })
      }
    })
    const releaseFrames = lifecycle.subscribeAfterRender((frame) => {
      capture(lifecycle, frame, scene, camera)
      const state = lifecycle.rendererState
      const environment = lifecycle.environmentState
      if (
        (state.status !== 'initialized' && state.status !== 'ready') ||
        (environment.status !== 'ready' && environment.status !== 'disabled') ||
        !lifecycle.binding ||
        !scene.getObjectByName('shadergradient-mesh')
      )
        return
      // The borrowed canvas is used synchronously; only metadata leaves this callback.
      const message = `${backendLabel(
        lifecycle.binding.backend
      )} · final output ${frame.width} × ${frame.height} · ${
        environment.status === 'ready' ? 'HDR ready' : 'studio lights'
      }`
      if (last === message) return
      last = message
      publish({ status: 'ready', backend: lifecycle.binding.backend, message })
    })
    return () => {
      releaseFrames()
      releaseEnvironment()
      bind(undefined)
    }
  }, [bind, lifecycle, publish, scene, camera, capture])
  return null
}

/** Each keyed backend selection owns a callback scope, never another renderer or clock. */
export function ModernCanvas({
  children,
  backend,
  onObservation,
  scenePaused,
  inspectWaterLighting = false,
  ...options
}: Omit<CanvasOptions, 'backend' | 'onError' | 'onRendererState'> & {
  children: ReactNode
  backend: BackendPreference
  onObservation: (observation: SceneObservation) => void
  scenePaused: boolean
  inspectWaterLighting?: boolean
}) {
  const committed = useRef(onObservation)
  const live = useRef(true)
  const context = useRef<CanvasLifecycleContext>()
  const probe = useRef<ReturnType<typeof createStudyProbe>>()
  if (!probe.current) probe.current = createStudyProbe()
  const inspection = probe.current
  const callbacks = useRef<{
    publish: (observation: SceneObservation) => void
    bind: (value: CanvasLifecycleContext | undefined) => void
    state: (state: RendererState) => void
    error: (error: GradientError) => void
  }>()
  if (!callbacks.current) {
    const publish = (observation: SceneObservation) => {
      if (live.current) committed.current(observation)
    }
    callbacks.current = {
      publish,
      bind: (value) => {
        context.current = value
      },
      state: (state) => {
        inspection.state(state)
        if (
          state.status === 'error' ||
          state.status === 'unsupported' ||
          state.status === 'lost'
        ) {
          // A retired owner may retain an original cleanup diagnostic. It must
          // not replace the current live owner's final output.
          if (context.current && context.current.rendererState !== state) return
          publish({
            status: 'error',
            backend: state.backend ?? null,
            message: state.error.message,
          })
        } else if (
          state.status === 'initializing' ||
          state.status === 'initialized'
        ) {
          publish({
            status: 'loading',
            backend: state.backend ?? null,
            message:
              state.status === 'initialized'
                ? `${backendLabel(
                    state.backend
                  )} initialized · waiting for final scene & HDR`
                : 'Initializing renderer…',
          })
        }
      },
      error: (error) => {
        inspection.error(error)
        // Preserve real diagnostics, including post-unmount cleanup failures.
        console.error('ShaderGradient scene error', error)
      },
    }
  }
  useLayoutEffect(() => {
    committed.current = onObservation
    live.current = true
    return () => {
      live.current = false
    }
  }, [onObservation])
  useLayoutEffect(() => {
    // Install only after commit. A user can unload this Canvas while keeping
    // the document alive; its facade retains genuine late retirement metadata.
    inspection.mounted()
    window.shadergradientStudy = { observe: inspection.observe }
    return () => inspection.requestRetirement()
  }, [inspection])
  return (
    <ShaderGradientCanvas
      {...options}
      backend={backend}
      onRendererState={callbacks.current.state}
      onError={callbacks.current.error}
      pointerEvents='auto'
      lazyLoad={false}
      respectReducedMotion={false}
      style={{ width: '100%', height: '100%' }}
      fallback={(state) => (
        <span role={state.error ? 'alert' : 'status'}>
          {state.error?.message ?? 'Preparing the native gradient scene…'}
        </span>
      )}
    >
      {children}
      <FinalOutput
        publish={callbacks.current.publish}
        bind={callbacks.current.bind}
        capture={inspection.capture}
        commitScene={inspection.commitScene}
        scenePaused={scenePaused}
        inspectWaterLighting={inspectWaterLighting}
      />
    </ShaderGradientCanvas>
  )
}

export function BackendControl({
  value,
  onChange,
  className = 'studio-field',
}: {
  value: BackendPreference
  onChange: (value: BackendPreference) => void
  className?: string
}) {
  return (
    <label className={className}>
      <span>Renderer backend</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as BackendPreference)}
      >
        <option value='auto'>Auto · WebGPU first</option>
        <option value='webgl2'>Force common WebGL 2</option>
      </select>
    </label>
  )
}

/** Removing the preview releases its last Canvas owner; only Canvas shuts down the renderer. */
export function RendererControl({
  loaded,
  onChange,
  className = 'studio-button-secondary',
}: {
  loaded: boolean
  onChange: (loaded: boolean) => void
  className?: string
}) {
  return (
    <button
      type='button'
      className={className}
      onClick={() => onChange(!loaded)}
    >
      {loaded ? 'Unload renderer' : 'Load renderer'}
    </button>
  )
}

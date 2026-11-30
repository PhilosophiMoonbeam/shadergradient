import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type MutableRefObject,
} from 'react'
import {
  ShaderGradient as ClassicGradient,
  ShaderGradientCanvas as ClassicCanvas,
} from '@shadergradient/react'
import {
  ShaderGradient,
  ShaderGradientCanvas,
  type CameraSettings,
  type GradientError,
  type RendererState,
  type ResolvedGradientSettings,
} from '@shadergradient/react/webgpu'
import { MeshBasicMaterial } from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import {
  ClassicSceneHealth,
  ModernSceneHealth,
  createStudyProbe,
  SceneBoundary,
  type SceneObservation,
  type ShaderPhaseReader,
  type StudyProbe,
} from './SceneHealth'

export type Lane = 'modern' | 'classic'
const stripes = Array.from({ length: 17 }, (_, index) => (index - 8) * 0.45)

export function GlassBackdrop({ modern }: { modern: boolean }) {
  const materials = useMemo(
    () =>
      ['#dce4d8', '#698073', '#f16838', '#1e342d', '#fff9dc'].map((color) =>
        modern
          ? new MeshBasicNodeMaterial({ color, toneMapped: false })
          : new MeshBasicMaterial({ color, toneMapped: false })
      ),
    [modern]
  )
  useEffect(
    () => () => {
      for (const material of materials) material.dispose()
    },
    [materials]
  )
  return (
    <>
      <color attach='background' args={['#dce4d8']} />
      <mesh position={[0, 0, -2.6]}>
        <planeGeometry args={[40, 40]} />
        <primitive attach='material' object={materials[0]} />
      </mesh>
      {stripes.map((x) => (
        <mesh key={x} position={[x, 0, -2.58]}>
          <planeGeometry args={[0.024, 16]} />
          <primitive attach='material' object={materials[1]} />
        </mesh>
      ))}
      <mesh position={[-0.72, 0.18, -1.7]} rotation={[0, 0, -0.22]}>
        <boxGeometry args={[0.44, 2.5, 0.16]} />
        <primitive attach='material' object={materials[2]} />
      </mesh>
      <mesh position={[0.72, -0.15, -1.9]} rotation={[0, 0, 0.17]}>
        <boxGeometry args={[0.55, 2.8, 0.16]} />
        <primitive attach='material' object={materials[3]} />
      </mesh>
      <mesh position={[0.1, -0.7, -1.55]}>
        <boxGeometry args={[2.8, 0.2, 0.12]} />
        <primitive attach='material' object={materials[4]} />
      </mesh>
    </>
  )
}

interface StudioSceneProps {
  lane: Lane
  backend: 'auto' | 'webgl2'
  settings: ResolvedGradientSettings
  pixelDensity: number
  fov: number
  paused: boolean
  ready: boolean
  revision: number
  resetRevision: number
  lazyLoad: boolean
  phaseReader: MutableRefObject<ShaderPhaseReader | null>
  onCameraUpdate: (update: Partial<CameraSettings>) => void
  onReady: () => void
  onError: (message: string, error?: GradientError) => void
  onObservation: (value: SceneObservation) => void
  onRendererState: (value: RendererState) => void
  onRetirement: (value: {
    state?: RendererState
    error?: string | GradientError
  }) => void
}

const Subject = memo(function Subject({
  lane,
  settings,
  paused,
  resetRevision,
  onCameraUpdate,
  onError,
}: Pick<
  StudioSceneProps,
  | 'lane'
  | 'settings'
  | 'paused'
  | 'resetRevision'
  | 'onCameraUpdate'
  | 'onError'
>) {
  const props = {
    ...settings,
    animate: paused ? ('off' as const) : ('on' as const),
    enableTransition: false,
    smoothTime: 0,
    zoomOut: false,
  }
  return (
    <group
      scale={
        settings.shader === 'glass' && settings.type !== 'sphere' ? 0.24 : 1
      }
    >
      {lane === 'modern' ? (
        <ShaderGradient
          key={resetRevision}
          {...props}
          control='props'
          onCameraUpdate={onCameraUpdate}
          onError={(error) => onError(error.message, error)}
        />
      ) : (
        <ClassicGradient
          key={resetRevision}
          {...props}
          control='props'
          onCameraUpdate={onCameraUpdate}
        />
      )}
    </group>
  )
})

// A keyed lane/backend mount is one genuine ownership scope. Committed callback
// replacements are read live; late retirement diagnostics never target its successor.
export const StudioScene = memo(function StudioScene(props: StudioSceneProps) {
  const callbacks = useRef(props)
  const mounted = useRef(true)
  const probe = useRef<StudyProbe>()
  if (!probe.current) probe.current = createStudyProbe()
  const inspection = probe.current
  useLayoutEffect(() => {
    if (props.lane !== 'modern') return
    inspection.mount()
    const facade = Object.freeze({ observe: inspection.observe })
    window.shadergradientStudy = facade
    return () => inspection.requestRetirement()
  }, [inspection, props.lane])
  useLayoutEffect(() => {
    callbacks.current = props
  })
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const onReady = useCallback(() => {
    if (mounted.current) callbacks.current.onReady()
  }, [])
  const onError = useCallback(
    (message: string, error?: GradientError) => {
      inspection.error(message, error)
      if (mounted.current) callbacks.current.onError(message, error)
      else callbacks.current.onRetirement({ error: error ?? message })
    },
    [inspection]
  )
  const onObservation = useCallback(
    (value: SceneObservation) => {
      inspection.capture(value)
      if (mounted.current) callbacks.current.onObservation(value)
    },
    [inspection]
  )
  const onRendererState = useCallback(
    (state: RendererState) => {
      inspection.state(state)
      if (mounted.current) callbacks.current.onRendererState(state)
      else callbacks.current.onRetirement({ state })
    },
    [inspection]
  )
  const { lane, settings, paused, ready, revision, phaseReader } = props
  const children = useMemo(() => {
    const health = {
      revision,
      grain: settings.grain === 'on',
      paused,
      phaseReader,
      onReady,
      onObservation,
    }
    return (
      <>
        {lane === 'modern' ? (
          <ModernSceneHealth {...health} />
        ) : (
          <ClassicSceneHealth
            {...health}
            glass={settings.shader === 'glass'}
            needsEnvironment={settings.lightType === 'env'}
            ready={ready}
            onError={onError}
          />
        )}
        {settings.shader === 'glass' && (
          <GlassBackdrop modern={lane === 'modern'} />
        )}
        <Subject
          lane={lane}
          settings={settings}
          paused={paused}
          resetRevision={props.resetRevision}
          onCameraUpdate={props.onCameraUpdate}
          onError={onError}
        />
      </>
    )
  }, [
    lane,
    settings,
    paused,
    ready,
    revision,
    phaseReader,
    onReady,
    onObservation,
    onError,
    props.resetRevision,
    props.onCameraUpdate,
  ])
  return (
    <SceneBoundary onError={onError}>
      {lane === 'modern' ? (
        <ShaderGradientCanvas
          backend={props.backend}
          pixelDensity={props.pixelDensity}
          fov={props.fov}
          pointerEvents='auto'
          lazyLoad={props.lazyLoad}
          respectReducedMotion={false}
          onError={(error) => {
            inspection.retirementError()
            onError(error.message, error)
          }}
          onRendererState={onRendererState}
          style={{ width: '100%', height: '100%' }}
          fallback={(state) => (
            <p className='studio-note' role='status'>
              {state.status === 'error' || state.status === 'unsupported'
                ? state.error.message
                : 'Waiting for a native graphics generation.'}
            </p>
          )}
        >
          {children}
        </ShaderGradientCanvas>
      ) : (
        <ClassicCanvas
          pixelDensity={props.pixelDensity}
          fov={props.fov}
          lazyLoad={false}
          style={{ width: '100%', height: '100%' }}
        >
          {children}
        </ClassicCanvas>
      )}
    </SceneBoundary>
  )
})

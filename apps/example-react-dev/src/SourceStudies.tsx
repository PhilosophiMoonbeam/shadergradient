import React, {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  createGradientSource,
  ShaderGradientSource,
  ShaderGradientView,
  type FrameLease,
  type GradientError,
  type GradientSourceHandle,
  type RendererState,
  type ResolvedGradientSettings,
  type SourceState,
} from '@shadergradient/react/webgpu'
import { GlassBackdrop } from './StudioScene'
import {
  formatDiagnostics,
  ModernSceneHealth,
  type SceneObservation,
  type ShaderPhaseReader,
} from './SceneHealth'

interface SourceSnapshot {
  state: SourceState
  visibleViews: number
  pendingFrames: number
  frame: {
    generation: number
    sequence: number
    width: number
    height: number
  } | null
}

const SourceOwner = memo(function SourceOwner({
  source,
  settings,
  backend,
  width,
  height,
  dpr,
  onState,
  onError,
  onObservation,
}: {
  source: GradientSourceHandle
  settings: ResolvedGradientSettings
  backend: 'auto' | 'webgl2'
  width: number
  height: number
  dpr: number
  onState: (state: RendererState, identity: string) => void
  onError: (error: GradientError, retired: boolean) => void
  onObservation: (observation: SceneObservation) => void
}) {
  const identity = useId()
  const active = useRef(true)
  const callbacks = useRef({ onState, onError, onObservation })
  const phaseReader = useRef<ShaderPhaseReader | null>(null)
  useLayoutEffect(() => {
    callbacks.current = { onState, onError, onObservation }
  })
  useLayoutEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const state = useCallback(
    (value: RendererState) => {
      // Retirement snapshots remain diagnostic; they do not promote a live owner.
      callbacks.current.onState(value, identity)
    },
    [identity]
  )
  const error = useCallback((failure: GradientError) => {
    callbacks.current.onError(failure, !active.current)
  }, [])
  const observed = useCallback((value: SceneObservation) => {
    if (active.current) callbacks.current.onObservation(value)
  }, [])
  const canvas = useMemo(
    () => ({ backend, respectReducedMotion: false, onRendererState: state }),
    [backend, state]
  )
  const children = useMemo(
    () => (
      <>
        <ModernSceneHealth
          revision={0}
          grain={settings.grain === 'on'}
          paused={settings.animate === 'off'}
          phaseReader={phaseReader}
          onObservation={observed}
        />
        {settings.shader === 'glass' && <GlassBackdrop modern />}
      </>
    ),
    [settings.grain, settings.animate, settings.shader, observed]
  )
  return (
    <ShaderGradientSource
      source={source}
      gradient={settings}
      width={width}
      height={height}
      pixelDensity={dpr}
      maxDimension={2048}
      canvas={canvas}
      onError={error}
      className='react-source-producer'
      aria-hidden='true'
      fallback={(value) => (
        <span>
          {value.status === 'error'
            ? value.error.message
            : `Producer ${value.status}`}
        </span>
      )}
    >
      {children}
    </ShaderGradientSource>
  )
})

export const SourceStudies = memo(function SourceStudies({
  settings,
  backend,
  active,
}: {
  settings: ResolvedGradientSettings
  backend: 'auto' | 'webgl2'
  active: boolean
}) {
  const [sources] = useState(
    () =>
      [
        createGradientSource({ label: 'Color Studio A' }),
        createGradientSource({ label: 'Color Studio B' }),
      ] as const
  )
  const [producer, setProducer] = useState(0)
  const [secondView, setSecondView] = useState(0)
  const [views, setViews] = useState(true)
  const [paused, setPaused] = useState(true)
  const [width, setWidth] = useState(640)
  const [height, setHeight] = useState(400)
  const [dpr, setDpr] = useState(1)
  const [viewSize, setViewSize] = useState(220)
  const [snapshots, setSnapshots] = useState<SourceSnapshot[]>(() =>
    sources.map((source) => ({
      state: source.state,
      ...source.demand,
      frame: null,
    }))
  )
  const [ownerStates, setOwnerStates] = useState<Record<string, RendererState>>(
    {}
  )
  const [errors, setErrors] = useState<
    { owner: string; retired: boolean; error: GradientError }[]
  >([])
  const [observation, setObservation] = useState<SceneObservation | null>(null)
  const request = useRef<{
    source: GradientSourceHandle
    lease: FrameLease
  } | null>(null)
  const [mounted, setMounted] = useState(true)
  const epoch = useRef(0)
  // An explicit binding token separates old Canvas cleanup from current UI even
  // when disposal of A overlaps initialization of B.
  const owner = `${producer}:${backend}:${epoch.current}`
  useEffect(() => {
    let active = true
    const unsubscribers = sources.flatMap((source, index) => {
      const update = (patch: Partial<SourceSnapshot>) => {
        if (active)
          setSnapshots((current) =>
            current.map((value, slot) =>
              slot === index ? { ...value, ...patch } : value
            )
          )
      }
      update({ state: source.state, ...source.demand })
      return [
        source.subscribe((state) => update({ state })),
        source.subscribeDemand((demand) => update(demand)),
        source.subscribeFrames((frame, token) => {
          // Synchronous metadata copy only: never retain the borrowed canvas.
          update({
            frame: {
              generation: token.generation,
              sequence: frame.sequence,
              width: frame.width,
              height: frame.height,
            },
          })
          if (request.current?.source === source) {
            request.current.lease.release()
            request.current = null
          }
        }),
      ]
    })
    return () => {
      active = false
      for (const unsubscribe of unsubscribers) unsubscribe()
      request.current?.lease.release()
      request.current = null
      for (const source of sources) source.dispose()
    }
  }, [sources])
  useEffect(() => {
    if (!active) {
      request.current?.lease.release()
      request.current = null
    }
  }, [active])
  const observe = useCallback(
    (value: SceneObservation) => setObservation(value),
    []
  )
  const recordState = useCallback(
    (state: RendererState, identity: string) =>
      setOwnerStates((current) => ({
        ...current,
        [`${owner}:${identity}`]: state,
      })),
    [owner]
  )
  const recordError = useCallback(
    (error: GradientError, retired: boolean) =>
      setErrors((current) => [...current, { owner, retired, error }]),
    [owner]
  )
  const sceneSettings = useMemo(
    () => ({
      ...settings,
      animate: paused ? ('off' as const) : ('on' as const),
    }),
    [settings, paused]
  )
  return (
    <section
      className='studio-section react-source-study'
      aria-labelledby='source-title'
      hidden={!active}
    >
      <div className='studio-section-heading'>
        <p className='studio-eyebrow'>03 / ONE PRODUCER, TWO CROPS</p>
        <h2 id='source-title'>An explicit Source. Two different windows.</h2>
      </div>
      <p className='studio-note'>
        These are synchronous View copies of one independently owned native
        producer, not two gradient renderers or retained frame canvases. Main
        preview edits update this scene; its pause switch is independent. Rebind
        A/B to inspect isolation. View 2 stays on its explicitly selected
        handle.
      </p>
      <div className='react-source-controls'>
        <label className='studio-field' htmlFor='source-binding'>
          Producer binding
          <select
            id='source-binding'
            value={producer}
            onChange={(event) => {
              request.current?.lease.release()
              request.current = null
              setProducer(Number(event.target.value))
              setObservation(null)
            }}
          >
            <option value='0'>Source A</option>
            <option value='1'>Source B</option>
          </select>
        </label>
        <label className='studio-field' htmlFor='view-binding'>
          View 2 binding
          <select
            id='view-binding'
            value={secondView}
            onChange={(event) => setSecondView(Number(event.target.value))}
          >
            <option value='0'>Source A</option>
            <option value='1'>Source B</option>
          </select>
        </label>
        <label className='studio-toggle'>
          <input
            id='source-paused'
            type='checkbox'
            checked={paused}
            onChange={(event) => setPaused(event.target.checked)}
          />
          Pause Source motion
        </label>
        <label className='studio-toggle'>
          <input
            id='source-views'
            type='checkbox'
            checked={views}
            onChange={(event) => setViews(event.target.checked)}
          />
          Mount both Views
        </label>
        <label className='studio-field' htmlFor='source-width'>
          Producer width
          <input
            id='source-width'
            type='range'
            min='128'
            max='1024'
            step='16'
            value={width}
            onChange={(event) => setWidth(Number(event.target.value))}
          />
          <output htmlFor='source-width'>{width} CSS px</output>
        </label>
        <label className='studio-field' htmlFor='source-height'>
          Producer height
          <input
            id='source-height'
            type='range'
            min='128'
            max='768'
            step='16'
            value={height}
            onChange={(event) => setHeight(Number(event.target.value))}
          />
          <output htmlFor='source-height'>{height} CSS px</output>
        </label>
        <label className='studio-field' htmlFor='source-dpr'>
          Producer / View DPR
          <select
            id='source-dpr'
            value={dpr}
            onChange={(event) => setDpr(Number(event.target.value))}
          >
            <option value='0.75'>0.75</option>
            <option value='1'>1</option>
            <option value='1.5'>1.5</option>
            <option value='2'>2</option>
          </select>
        </label>
        <label className='studio-field' htmlFor='view-size'>
          View height
          <input
            id='view-size'
            type='range'
            min='100'
            max='340'
            step='10'
            value={viewSize}
            onChange={(event) => setViewSize(Number(event.target.value))}
          />
          <output htmlFor='view-size'>{viewSize} CSS px</output>
        </label>
        <button
          className='studio-button-secondary'
          onClick={() => {
            request.current?.lease.release()
            const source = sources[producer]
            request.current = { source, lease: source.requestFrame() }
          }}
        >
          Request one completed Source frame
        </button>
        <button
          className='studio-button-secondary'
          onClick={() => {
            request.current?.lease.release()
            request.current = null
            if (!mounted) epoch.current++
            setMounted(!mounted)
            setObservation(null)
          }}
        >
          {mounted ? 'Retire producer' : 'Mount producer'}
        </button>
      </div>
      {mounted && active && (
        <SourceOwner
          key={owner}
          source={sources[producer]}
          settings={sceneSettings}
          backend={backend}
          width={width}
          height={height}
          dpr={dpr}
          onState={recordState}
          onError={recordError}
          onObservation={observe}
        />
      )}
      {views && active ? (
        <div className='react-source-views'>
          <figure>
            <ShaderGradientView
              source={sources[producer]}
              pixelDensity={dpr}
              maxDimension={2048}
              style={{ height: viewSize }}
              onError={(error) =>
                setErrors((current) => [
                  ...current,
                  { owner: 'View 1', retired: false, error },
                ])
              }
              fallback={(state) => (
                <p className='studio-note'>
                  View 1:{' '}
                  {state.status === 'error'
                    ? state.error.message
                    : state.status}
                </p>
              )}
            />
            <figcaption>
              Wide crop · Source {producer === 0 ? 'A' : 'B'}
            </figcaption>
          </figure>
          <figure className='react-source-portrait'>
            <ShaderGradientView
              source={sources[secondView]}
              pixelDensity={dpr}
              maxDimension={2048}
              style={{ height: viewSize }}
              onError={(error) =>
                setErrors((current) => [
                  ...current,
                  { owner: 'View 2', retired: false, error },
                ])
              }
              fallback={(state) => (
                <p className='studio-note'>
                  View 2:{' '}
                  {state.status === 'error'
                    ? state.error.message
                    : state.status}
                </p>
              )}
            />
            <figcaption>
              Portrait crop · Source {secondView === 0 ? 'A' : 'B'}
            </figcaption>
          </figure>
        </div>
      ) : (
        <p className='studio-note'>
          No Views are mounted. Zero visible / pending demand allows Source to
          retire its actual nested Canvas. The state snapshots below are
          acknowledgments, not DOM-removal guesses.
        </p>
      )}
      {errors.length > 0 && (
        <p className='studio-error' role='alert'>
          Source diagnostics (including retired owners):{' '}
          {errors[errors.length - 1].error.message}
        </p>
      )}
      <details className='react-camera-controls'>
        <summary>Actual Source observations &amp; retirement</summary>
        <pre className='react-diagnostics'>
          {formatDiagnostics({
            sources: snapshots,
            canvasOwners: ownerStates,
            lastCompletedScene: observation,
            errors,
          })}
        </pre>
      </details>
      <p className='studio-copy'>
        While paused, dimensions, View size and DPR demand a new completed frame
        without advancing shader time. Zero-demand retirement releases GPU
        resources; a later View or explicit frame request creates a new
        generation at declared uTime. Removing a producer is not itself a
        disposal acknowledgment. Cleanup errors remain in diagnostics.
      </p>
    </section>
  )
})

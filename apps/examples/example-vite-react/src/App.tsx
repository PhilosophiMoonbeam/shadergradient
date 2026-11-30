import { useEffect, useLayoutEffect, useState } from 'react'
import {
  ShaderGradient,
  ShaderGradientCanvas,
  useGradientCanvas,
} from '@shadergradient/react/webgpu'
import type { GradientSettingsInput } from '@shadergradient/core'
import { resolveGradientSettings } from '@shadergradient/core'
import { useThree } from '@react-three/fiber'
import type {
  BackendPreference,
  CanvasLifecycleContext,
} from '@shadergradient/three'
import type { Object3D } from 'three'
import { createObservation } from './observation'
import { choices, fieldValue, presets, presetSettings } from './settings'
import GlassStage from './GlassStage'
import './App.css'

function SceneProbe({
  attach,
}: {
  attach: (context: CanvasLifecycleContext, scene: () => Object3D) => () => void
}) {
  const context = useGradientCanvas()
  const get = useThree((state) => state.get)
  useLayoutEffect(
    () => attach(context, () => get().scene),
    [attach, context, get]
  )
  return null
}

export default function App() {
  const [observation] = useState(() => createObservation('react'))
  const [settings, setSettings] = useState<GradientSettingsInput>(() =>
    presetSettings('halo')
  )
  const [backend, setBackend] = useState<BackendPreference>('auto')
  const [active, setActive] = useState(true)
  const [respect, setRespect] = useState(true)
  const [mounted, setMounted] = useState(true)
  const [status, setStatus] = useState(
    'Deferred — rendering starts on the client'
  )
  const [query, setQuery] = useState('')
  const [queryMode, setQueryMode] = useState(false)
  const [failure, setFailure] = useState('')
  useEffect(() => {
    const hook = {
      observe: observation.observe,
      unmount: () => observation.unmount(() => setMounted(false)),
    }
    window.packedGradientStarter = hook
    return () => {
      if (window.packedGradientStarter === hook)
        delete window.packedGradientStarter
    }
  }, [observation])
  const gradient = {
    ...settings,
    control: queryMode ? ('query' as const) : ('props' as const),
    urlString: query,
  }
  return (
    <main>
      <header>
        <p>ShaderGradient · React / common renderer</p>
        <h1>Make something luminous.</h1>
        <p>
          WebGPU first, with the same native node scene on WebGL2. Every preset
          is editable.
        </p>
      </header>
      <section className='preview' aria-label='Gradient preview'>
        {mounted && (
          <ShaderGradientCanvas
            backend={backend}
            envBasePath='/hdr/'
            active={active}
            respectReducedMotion={respect}
            lazyLoad={false}
            pointerEvents='auto'
            style={{ width: '100%', height: '100%' }}
            onRendererState={(state) => {
              observation.state(state)
              setStatus(
                state.status + (state.backend ? ` · ${state.backend}` : '')
              )
            }}
            onError={(error) => {
              observation.error(error)
              setFailure(error.message)
            }}
            fallback={(state) => (
              <div className='fallback' role='status'>
                {state.status === 'error' || state.status === 'unsupported'
                  ? state.error.message
                  : `${state.status} — a colorful scene is on its way`}
              </div>
            )}
          >
            <ShaderGradient
              {...gradient}
              onError={(error) => {
                observation.error(error)
                setFailure(error.message)
              }}
            />
            <SceneProbe attach={observation.attach} />
            <GlassStage
              visible={resolveGradientSettings(gradient).shader === 'glass'}
            />
          </ShaderGradientCanvas>
        )}
      </section>
      <p role='status'>
        {status}
        {!mounted ? ' · unmounted' : ''}
      </p>
      {failure && <p role='alert'>{failure}</p>}
      <section className='toolbar'>
        <label>
          Preset
          <select
            defaultValue='halo'
            onChange={(event) =>
              setSettings(
                presetSettings(event.target.value as keyof typeof presets)
              )
            }
          >
            {Object.entries(presets).map(([key, preset]) => (
              <option key={key} value={key}>
                {preset.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Backend
          <select
            value={backend}
            onChange={(event) =>
              setBackend(event.target.value as BackendPreference)
            }
          >
            <option value='auto'>Auto (WebGPU → WebGL2)</option>
            <option value='webgl2'>Common WebGL2</option>
          </select>
        </label>
        <label>
          <input
            type='checkbox'
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
          Run temporal work
        </label>
        <label>
          <input
            type='checkbox'
            checked={respect}
            onChange={(event) => setRespect(event.target.checked)}
          />
          Respect reduced motion
        </label>
      </section>
      <details open>
        <summary>
          Palette, geometry, shader, camera, HDR, grain and time
        </summary>
        <div className='controls'>
          {Object.entries(settings).map(([key, value]) => (
            <label key={key}>
              {key}
              {choices[key] ? (
                <select
                  value={String(value)}
                  onChange={(event) =>
                    setSettings((previous) => ({
                      ...previous,
                      [key]: event.target.value,
                    }))
                  }
                >
                  {choices[key].map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              ) : (
                <input
                  type={
                    typeof value === 'boolean'
                      ? 'checkbox'
                      : typeof value === 'number'
                      ? 'number'
                      : key.startsWith('color')
                      ? 'color'
                      : 'text'
                  }
                  step='any'
                  checked={typeof value === 'boolean' ? value : undefined}
                  value={typeof value === 'boolean' ? undefined : String(value)}
                  onChange={(event) =>
                    setSettings((previous) => ({
                      ...previous,
                      [key]: fieldValue(
                        value,
                        typeof value === 'boolean'
                          ? event.target.checked
                          : event.target.value
                      ),
                    }))
                  }
                />
              )}
            </label>
          ))}
        </div>
      </details>
      <details>
        <summary>Query-string scene</summary>
        <label>
          <input
            type='checkbox'
            checked={queryMode}
            onChange={(event) => setQueryMode(event.target.checked)}
          />
          Use query instead of props
        </label>
        <label>
          Gradient URL or query
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder='?type=sphere&color1=%23ff5005'
          />
        </label>
        <p>
          Disable query mode to return to your edited preset. Pause still allows
          explicit edits and resize.
        </p>
      </details>
      <footer>
        Drag to orbit. HDR is selected through lightType=env; 3d disables HDR.
        Actual renderer errors remain visible.
      </footer>
    </main>
  )
}

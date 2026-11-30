'use client'

import {
  Component,
  Suspense,
  memo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { ShaderGradient } from '@shadergradient/react/webgpu'
import type { SceneObservation } from '../ModernScene'
import '../../../demo-studio.css'
import './study.css'

// Native SDK props synchronize stable materials and uniforms without a new clock.
export const StudyGradient = memo(ShaderGradient)

export class StudyBoundary extends Component<
  { children: ReactNode },
  { error: string | null }
> {
  state = { error: null as string | null }
  static getDerivedStateFromError(error: Error) {
    return { error: error.message }
  }
  render() {
    return this.state.error ? (
      <div className='studio-error study-failure' role='alert'>
        <h3>Preview unavailable</h3>
        <p>{this.state.error}</p>
        <p>
          The controls remain available. Check graphics support and network
          access, then reload to try again.
        </p>
      </div>
    ) : (
      this.props.children
    )
  }
}

export function useStudyMotion() {
  const [playing, setPlaying] = useState(false)
  const [reduced, setReduced] = useState(false)
  const overridden = useRef(false)
  const [seekTime, seek] = useState(0)
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => {
      setReduced(preference.matches)
      if (!overridden.current) {
        setPlaying(!preference.matches)
      }
    }
    sync()
    preference.addEventListener('change', sync)
    return () => preference.removeEventListener('change', sync)
  }, [])
  return {
    playing,
    reduced,
    seekTime,
    seek,
    toggle: () => {
      overridden.current = true
      setPlaying((value) => !value)
    },
  }
}

export function StudyPreview({
  children,
  label,
  status,
}: {
  children: ReactNode
  label: string
  status: SceneObservation
}) {
  const error = status.status === 'error'
  return (
    <section className='studio-panel' aria-label={label}>
      <header className='studio-panel-header'>
        <div>
          <span className='studio-eyebrow'>Native renderer study</span>
          <h2>{label}</h2>
        </div>
        <span
          className={`study-status${error ? ' studio-error' : ''}`}
          role={error ? 'alert' : 'status'}
        >
          {status.message}
        </span>
      </header>
      <div className='studio-preview study-preview'>
        <StudyBoundary>
          <Suspense
            fallback={
              <div className='study-loading' role='status'>
                Loading scene and lighting…
              </div>
            }
          >
            {children}
          </Suspense>
        </StudyBoundary>
      </div>
      <div className='studio-panel-footer'>
        Rendered with the public React SDK · Camera and pixel-density edits keep
        the same scene instance.
      </div>
    </section>
  )
}

export function StudyShell({
  title,
  eyebrow,
  description,
  active,
  children,
}: {
  title: string
  eyebrow: string
  description: string
  active: 'canvas' | 'time'
  children: ReactNode
}) {
  return (
    <main className='demo-studio study-root'>
      <div className='studio-shell'>
        <header className='studio-header'>
          <a href='/' className='studio-brand'>
            Shadergradient / Studies
          </a>
          <span className='studio-badge'>Next.js · React</span>
          <nav className='studio-row' aria-label='Study navigation'>
            <a href='/'>Glass Studio</a>
            <a
              href='/customize-simple'
              aria-current={active === 'canvas' ? 'page' : undefined}
            >
              Canvas Study
            </a>
            <a
              href='/loop'
              aria-current={active === 'time' ? 'page' : undefined}
            >
              Time Study
            </a>
          </nav>
        </header>
        <section className='studio-intro'>
          <p className='studio-eyebrow'>{eyebrow}</p>
          <h1>{title}</h1>
          <p className='studio-lede'>{description}</p>
        </section>
        {children}
        <footer className='studio-footer'>
          A small change, a visible difference. These studies expose renderer
          and shader controls—not synthetic performance scores.
        </footer>
      </div>
    </main>
  )
}

export function StudyRange({
  id,
  label,
  value,
  min,
  max,
  step = 0.1,
  onChange,
  disabled = false,
  unit = '',
}: {
  id: string
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
  disabled?: boolean
  unit?: string
}) {
  return (
    <div className='studio-field'>
      <label htmlFor={id}>
        {label}{' '}
        <output htmlFor={id}>
          {value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}
          {unit}
        </output>
      </label>
      <input
        id={id}
        type='range'
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  )
}

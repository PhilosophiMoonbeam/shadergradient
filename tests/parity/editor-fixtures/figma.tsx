import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { GradientSettingsInput } from '@shadergradient/core'
import { postFigmaMessageForSnapShot } from '../../../packages/ui/src/overrides/FigmaPlugin/FigmaApi'
import { useUIStore } from '../../../packages/ui/src/store'
import {
  updateGradientState,
  useQueryStore,
} from '../../../packages/ui/src/components/Shared/ShaderGradientStateless/store/store'

const initialSettings: GradientSettingsInput = {
  control: 'props',
  animate: 'off',
  grain: 'off',
  uTime: 0.4,
  color1: '#ff3355',
  color2: '#3366ff',
  color3: '#ffcc22',
  type: 'plane',
  shader: 'defaults',
  lightType: '3d',
  enableTransition: false,
}

type Operation = {
  sequence: number
  kind: string
  status: 'running' | 'completed' | 'rejected'
  error: string | null
  transitions: boolean[]
  exportingBefore: boolean
  exportingAfter: boolean
  styleBefore: string
  styleAfter: string
  canvasRestored: boolean
}

// This fixture stops at the real UI producer boundary. It never supplies a
// figma global, selection, host acknowledgement, or replacement image exporter.
export function FigmaEditorFixture({
  renderer,
  onSettings,
}: {
  renderer: ReactNode
  onSettings: (settings: GradientSettingsInput) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const operations = useRef<Operation[]>([])
  const running = useRef(false)
  const mounted = useRef(false)
  const notify = useRef(onSettings)
  notify.current = onSettings
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('Ready')
  const [code, setCode] = useState(
    'const shaderSnapshot = { label: "native-preview" };'
  )
  const settings = useQueryStore((state) => state) as GradientSettingsInput
  const exporting = useUIStore((state) => state.isExporting)

  useLayoutEffect(() => {
    mounted.current = true
    const previous = useQueryStore.getState()
    const unsubscribe = useQueryStore.subscribe((state) => {
      notify.current(state as GradientSettingsInput)
    })
    updateGradientState(initialSettings)
    const api = {
      snapshot: () => ({
        isExporting: useUIStore.getState().isExporting,
        busy: running.current,
        operations: operations.current.map((operation) => ({
          ...operation,
          transitions: [...operation.transitions],
        })),
      }),
    }
    const target = window as unknown as { figmaEditorFixture?: typeof api }
    target.figmaEditorFixture = api
    return () => {
      mounted.current = false
      unsubscribe()
      useQueryStore.setState(previous, true)
      if (target.figmaEditorFixture === api) delete target.figmaEditorFixture
    }
  }, [])

  function change(patch: GradientSettingsInput) {
    updateGradientState(patch)
  }

  async function exportSnapshot(kind: 'normal' | 'resized' | 'missing-canvas') {
    if (running.current || !container.current) return
    const element =
      container.current.querySelector<HTMLDivElement>('#gradientCanvas')
    if (!element) throw new Error('Actual SDK #gradientCanvas is unavailable')
    const operation: Operation = {
      sequence: (operations.current.at(-1)?.sequence ?? 0) + 1,
      kind,
      status: 'running',
      error: null,
      transitions: [],
      exportingBefore: useUIStore.getState().isExporting,
      exportingAfter: useUIStore.getState().isExporting,
      styleBefore: element.style.cssText,
      styleAfter: '',
      canvasRestored: false,
    }
    operations.current.push(operation)
    if (operations.current.length > 8) operations.current.shift()
    running.current = true
    setBusy(true)
    setResult('Exporting')
    const unsubscribe = useUIStore.subscribe((state, previous) => {
      if (state.isExporting !== previous.isExporting) {
        operation.transitions.push(state.isExporting)
      }
    })
    try {
      // Construct a real function for the product's getCodeString; do not run
      // the user-entered body, and do not reproduce the product serializer.
      const callback = new Function(code)
      if (kind === 'missing-canvas') element.removeAttribute('id')
      await postFigmaMessageForSnapShot(
        callback,
        kind === 'resized' ? 256 : undefined,
        kind === 'resized' ? 192 : undefined
      )
      operation.status = 'completed'
    } catch (cause) {
      operation.status = 'rejected'
      operation.error = cause instanceof Error ? cause.message : String(cause)
    } finally {
      if (kind === 'missing-canvas') element.id = 'gradientCanvas'
      unsubscribe()
      operation.exportingAfter = useUIStore.getState().isExporting
      operation.styleAfter = element.style.cssText
      operation.canvasRestored =
        element.id === 'gradientCanvas' &&
        element.style.cssText === operation.styleBefore &&
        element.children[0]?.children[0] instanceof HTMLCanvasElement
      running.current = false
      if (mounted.current) {
        setBusy(false)
        setResult(operation.error ?? 'Export completed')
      }
    }
  }

  return (
    <section aria-label='Figma local export fixture'>
      <h1>Figma PNG producer boundary</h1>
      <p>No Figma document is connected. Exports are real local shader PNGs.</p>
      <div
        ref={container}
        style={{ width: 320, height: 240, position: 'relative' }}
      >
        {renderer}
      </div>
      <fieldset disabled={busy}>
        <legend>Native preview settings</legend>
        <label>
          Figma color 1
          <input
            aria-label='Figma color 1'
            type='color'
            value={settings.color1 ?? initialSettings.color1}
            onChange={(event) => change({ color1: event.currentTarget.value })}
          />
        </label>
        <label>
          Figma phase
          <input
            aria-label='Figma phase'
            type='number'
            min='0'
            max='20'
            step='0.05'
            value={settings.uTime ?? initialSettings.uTime}
            onChange={(event) =>
              change({ uTime: event.currentTarget.valueAsNumber })
            }
          />
        </label>
        <label>
          Figma export code
          <textarea
            aria-label='Figma export code'
            value={code}
            maxLength={2048}
            onChange={(event) => setCode(event.currentTarget.value)}
          />
        </label>
        <button type='button' onClick={() => void exportSnapshot('normal')}>
          Export PNG
        </button>
        <button type='button' onClick={() => void exportSnapshot('resized')}>
          Export resized PNG
        </button>
        <button
          type='button'
          onClick={() => void exportSnapshot('missing-canvas')}
        >
          Exercise missing canvas
        </button>
      </fieldset>
      <output aria-label='Figma exporting state'>
        {exporting ? 'exporting' : 'idle'}
      </output>
      <p role='status'>{result}</p>
    </section>
  )
}

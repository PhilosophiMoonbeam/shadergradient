import {
  useEffect,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
} from 'react'
import type { GradientSettingsInput } from '@shadergradient/core'
import { AddToCanvas } from '../../../packages/ui/src/overrides/FramerPlugin'
import { useUIStore } from '../../../packages/ui/src/store'
import { PRESETS } from '../../../packages/ui/src/components/Shared/ShaderGradientStateless'

function ExportButton({
  variant,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string }) {
  return (
    <button {...props} data-variant={variant}>
      Export Framer controls
    </button>
  )
}
const Producer = AddToCanvas(ExportButton)

export function FramerEditorFixture({
  renderer,
  onSettings,
}: {
  renderer: ReactNode
  onSettings: (settings: GradientSettingsInput) => void
}) {
  const state = useUIStore()
  const [messages, setMessages] = useState<
    {
      sequence: number
      origin: string
      source: string
      payload: Record<string, unknown>
    }[]
  >([])
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.source !== window ||
        event.origin !== location.origin ||
        event.data?.message !== 'ADD_TO_CANVAS'
      )
        return
      const payload = event.data
      // The real Framer component exposes grouped property controls. The public
      // renderer takes their flat settings; this is the local consumer boundary,
      // not an editor SDK or replacement producer.
      const { message, position, rotation, cameraAngle, noise, ...settings } =
        payload
      onSettings({
        ...settings,
        ...position,
        ...rotation,
        ...cameraAngle,
        ...noise,
      })
      setMessages((previous) => [
        ...previous.slice(-31),
        {
          sequence: (previous.at(-1)?.sequence ?? 0) + 1,
          origin: event.origin,
          source: 'same-window',
          payload,
        },
      ])
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [onSettings])
  return (
    <section aria-label='Framer local export boundary'>
      <h1>Framer product controls (local receiver, not editor insertion)</h1>
      <label>
        Framer input mode
        <select
          aria-label='Framer input mode'
          value={state.inputMode}
          onChange={(event) => state.setInputMode(event.target.value)}
        >
          <option value='preset'>Preset</option>
          <option value='url'>URL</option>
        </select>
      </label>
      <label>
        Framer preset
        <select
          aria-label='Framer preset'
          value={state.activePreset}
          onChange={(event) =>
            state.setActivePreset(Number(event.target.value))
          }
        >
          {PRESETS.map((preset, index) => (
            <option key={index} value={index}>
              {preset.title}
            </option>
          ))}
        </select>
      </label>
      <label>
        Framer URL
        <input
          aria-label='Framer URL'
          value={state.urlInput}
          onChange={(event) => state.setUrlInput(event.target.value)}
        />
      </label>
      <Producer />
      <output data-testid='framer-messages'>{JSON.stringify(messages)}</output>
      <div data-testid='framer-preview'>{renderer}</div>
    </section>
  )
}

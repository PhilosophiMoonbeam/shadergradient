import { useCallback, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { GradientSettingsInput } from '@shadergradient/core'
import { FramerEditorFixture } from './framer'
import { FigmaEditorFixture } from './figma'
import { EditorRenderer } from './renderer'
import { FramerBundleFixture } from './framer-bundle'

function EditorContracts() {
  const [settings, setSettings] = useState<GradientSettingsInput>({
    control: 'props',
    animate: 'off',
    grain: 'off',
    shader: 'defaults',
    type: 'plane',
    uTime: 0.4,
    uStrength: 0.4,
    uDensity: 1.1,
    enableTransition: false,
  })
  const onSettings = useCallback((patch: GradientSettingsInput) => {
    setSettings((previous) => ({ ...previous, ...patch }))
  }, [])
  const renderer = <EditorRenderer settings={settings} />
  if (new URL(location.href).searchParams.get('editor') === 'framer-bundle')
    return <FramerBundleFixture />
  return new URL(location.href).searchParams.get('editor') === 'figma' ? (
    <FigmaEditorFixture renderer={renderer} onSettings={onSettings} />
  ) : (
    <FramerEditorFixture renderer={renderer} onSettings={onSettings} />
  )
}
const element = document.getElementById('editor-root')
if (!element) throw new Error('Missing real editor fixture mount')
const root = createRoot(element)
root.render(<EditorContracts />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())

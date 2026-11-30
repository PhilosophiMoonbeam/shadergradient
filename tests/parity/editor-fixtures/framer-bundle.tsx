import { useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ShaderGradient,
  ShaderGradientCanvas,
  presets,
} from 'shadergradient-framer-output'

// This module deliberately imports the compiled Framer output, including its
// bundled R3F/Three. An external useThree probe would observe a different root.
type Patch = Record<string, unknown> & {
  preset?: string | number
  width?: number
  height?: number
}
type Fixture = {
  configure: (patch: Patch) => void
  unmount: () => void
  snapshot: () => {
    kind: 'test-request-only-not-native-measurement'
    revision: number
    mountedRequested: boolean
    requestedSize: { width: number; height: number; dpr: number }
    requestedSettings: Record<string, unknown>
    presets: { key: string; title: string }[]
  }
}
declare global {
  interface Window {
    framerBundleFixture?: Fixture
  }
}

export function FramerBundleFixture() {
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = container.current!
    const root = createRoot(element)
    const entries = Object.entries(presets) as [
      string,
      { title: string; props: Record<string, unknown> }
    ][]
    let width = 320
    let height = 240
    let revision = 0
    let mounted = true
    let requestedSettings: Record<string, unknown> = {
      ...entries[0][1].props,
      control: 'props',
      animate: 'off',
      grain: 'off',
      enableTransition: false,
      uTime: 0.4,
    }
    const render = () => {
      element.style.width = width + 'px'
      element.style.height = height + 'px'
      root.render(
        <div
          data-framer-request-revision={revision}
          style={{ width: '100%', height: '100%' }}
        >
          <ShaderGradientCanvas
            style={{ width: '100%', height: '100%' }}
            pixelDensity={1}
            lazyLoad={false}
            preserveDrawingBuffer
            envBasePath='/'
          >
            <ShaderGradient
              {...requestedSettings}
              control='props'
              grain='off'
              enableTransition={false}
            />
          </ShaderGradientCanvas>
        </div>
      )
    }
    const fixture: Fixture = {
      configure(patch) {
        if (!mounted) throw new Error('Framer bundle root is unmounted')
        const {
          preset,
          width: nextWidth,
          height: nextHeight,
          ...settings
        } = patch
        if (preset !== undefined) {
          const entry =
            typeof preset === 'number'
              ? entries[preset]
              : entries.find(([key]) => key === preset)
          if (!entry) throw new Error('Unknown compiled-output preset')
          requestedSettings = {
            ...entry[1].props,
            control: 'props',
            animate: 'off',
            grain: 'off',
            enableTransition: false,
            uTime: 0.4,
          }
        }
        if (nextWidth !== undefined) width = nextWidth
        if (nextHeight !== undefined) height = nextHeight
        requestedSettings = {
          ...requestedSettings,
          ...settings,
          control: 'props',
          grain: 'off',
          enableTransition: false,
        }
        revision++
        render()
      },
      unmount() {
        if (!mounted) return
        mounted = false
        root.unmount()
      },
      snapshot: () => ({
        kind: 'test-request-only-not-native-measurement',
        revision,
        mountedRequested: mounted,
        requestedSize: { width, height, dpr: 1 },
        requestedSettings: { ...requestedSettings },
        presets: entries.map(([key, preset]) => ({ key, title: preset.title })),
      }),
    }
    window.framerBundleFixture = fixture
    render()
    return () => {
      fixture.unmount()
      if (window.framerBundleFixture === fixture)
        delete window.framerBundleFixture
    }
  }, [])
  return (
    <section aria-label='Actual compiled Framer output, not an editor host'>
      <h1>Compiled Framer SDK runtime</h1>
      <div ref={container} data-testid='framer-bundle-preview' />
    </section>
  )
}

import { createContext, useMemo, useContext } from 'react'
import { Canvas } from '@react-three/fiber'
import { canvasProps } from '@/consts'
import { useInView } from './hooks/useInView'

type ShaderGradientCanvasContext = {
  envBasePath?: string
}

type ShaderGradientCanvasProps = {
  children: React.ReactNode
  style?: React.CSSProperties
  pixelDensity?: number
  fov?: number
  pointerEvents?: 'none' | 'auto'
  className?: string
  envBasePath?: string
  lazyLoad?: boolean
  threshold?: number
  rootMargin?: string
  preserveDrawingBuffer?: boolean
  powerPreference?: WebGLPowerPreference
}

const Context = createContext<ShaderGradientCanvasContext>(
  {} as ShaderGradientCanvasContext
)

export const useShaderGradientCanvasContext = () => {
  return useContext<ShaderGradientCanvasContext>(Context)
}

export function ShaderGradientCanvas({
  children,
  style = {},
  pixelDensity = 1,
  fov = 45,
  pointerEvents,
  className,
  envBasePath,
  lazyLoad = true,
  threshold = 0.1,
  rootMargin = '0px',
  preserveDrawingBuffer,
  powerPreference,
}: ShaderGradientCanvasProps) {
  const { isInView, containerRef } = useInView(lazyLoad, threshold, rootMargin)

  const contextValue = useMemo<ShaderGradientCanvasContext>(
    () => ({ envBasePath }),
    [envBasePath]
  )

  return (
    <div ref={containerRef} style={{ width: '100%', height: '100%', ...style }}>
      {(!lazyLoad || isInView) && (
        <Canvas
          id='gradientCanvas' // need id to get an image to Figma export
          key={pixelDensity + fov} // need to refresh the canvas when pixelDensity or fov changes
          style={{ pointerEvents }}
          resize={{ offsetSize: true }}
          className={className}
          {...canvasProps(pixelDensity, fov, {
            preserveDrawingBuffer,
            powerPreference,
          })}
          onCreated={({ gl }) => {
            // Our ambient intensity already includes PI. Pre-r155 renderers
            // otherwise apply another PI and clip supported legacy output.
            // https://discourse.threejs.org/t/updates-to-lighting-in-three-js-r155/53733
            // Configure only this owned renderer's old public data property;
            // never invoke newer deprecated accessors or alter a host Canvas.
            const legacyLights = Object.getOwnPropertyDescriptor(
              gl,
              'useLegacyLights'
            )
            if (legacyLights?.writable && 'useLegacyLights' in gl) {
              gl.useLegacyLights = false
            }
          }}
        >
          <Context.Provider value={contextValue}>{children}</Context.Provider>
        </Canvas>
      )}
    </div>
  )
}

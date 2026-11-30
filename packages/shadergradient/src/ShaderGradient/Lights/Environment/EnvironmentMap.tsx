import React from 'react'
import { EquirectangularReflectionMapping } from 'three'
import { useThree } from '@react-three/fiber'
import { useRGBELoader } from './useRGBELoader'
import { useShaderGradientCanvasContext } from '@/ShaderGradientCanvas'
import {
  defaultEnvBasePath,
  environmentManifest,
  type EnvironmentPreset,
} from '@shadergradient/core'

type Props = {
  enabled?: boolean
  background?: boolean | 'only'
  envPreset?: EnvironmentPreset
  loadingCallback?: (percentage: number) => void
}

export function EnvironmentMap({
  enabled = true,
  background = false,
  envPreset = 'city',
}: Props) {
  const { envBasePath } = useShaderGradientCanvasContext()
  const path = envBasePath || defaultEnvBasePath
  const map = useRGBELoader(enabled ? environmentManifest[envPreset] : null, {
    path,
  })
  const target = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)

  React.useLayoutEffect(() => {
    if (!map) return
    map.mapping = EquirectangularReflectionMapping
    // Snapshot only when the decoded selection actually takes ownership.
    const oldbg = target.background
    const oldenv = target.environment
    if (background !== 'only') target.environment = map
    if (background) target.background = map
    invalidate()

    return () => {
      let restored = false
      if (background !== 'only' && target.environment === map) {
        target.environment = oldenv
        restored = true
      }
      if (background && target.background === map) {
        target.background = oldbg
        restored = true
      }
      if (restored) invalidate()
    }
  }, [target, map, background, invalidate])

  return enabled && !map ? <ambientLight intensity={0.4} /> : null
}

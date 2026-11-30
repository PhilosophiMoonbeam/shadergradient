import { GradientT } from '../types'
import { presets } from '@shadergradient/core'
import { Mesh } from './Mesh'
import { Lights } from './Lights'
import { PostProcessing } from './PostProcessing'
import { Controls } from './Controls'
import * as qs from 'query-string'
import { formatUrlString } from '@/utils'
import { Axis } from './Axis'

export function ShaderGradient(passedProps: GradientT) {
  const { control, urlString, onCameraUpdate, ...rest } = {
    ...(presets.halo.props satisfies GradientT),
    ...passedProps,
  }

  let props = rest
  if (control === 'query')
    props = qs.parse(formatUrlString(urlString), {
      parseNumbers: true,
      parseBooleans: true,
      arrayFormat: 'index',
    }) as any

  const { lightType, envPreset, brightness, grain, grainBlending, toggleAxis } =
    props

  return (
    <>
      <Mesh {...props} />
      <Lights
        lightType={lightType}
        brightness={brightness}
        envPreset={envPreset}
      />
      {grain !== 'off' && <PostProcessing grainBlending={grainBlending} />}

      {toggleAxis && <Axis />}
      <Controls {...props} onCameraUpdate={onCameraUpdate} />
    </>
  )
}

import { LightsT } from '@/types'
import { EnvironmentMap } from './Environment'

export function Lights({ lightType, brightness, envPreset }: LightsT) {
  return (
    <>
      {lightType === '3d' && (
        <ambientLight intensity={(brightness || 1) * Math.PI} />
      )}
      <EnvironmentMap
        enabled={lightType === 'env'}
        envPreset={envPreset}
        background={false}
      />
    </>
  )
}

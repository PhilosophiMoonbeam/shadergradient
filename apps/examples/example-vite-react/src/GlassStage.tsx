import { memo } from 'react'
import { BackSide } from 'three'

// Fiber owns these declarative resources for the lifetime of the managed Canvas.
export default memo(function GlassStage({ visible }: { visible: boolean }) {
  return (
    <group name='starter-optical-context-v1' visible={visible}>
      <mesh name='starter-optical-backdrop' position={[0, 0, 0]}>
        <boxGeometry args={[20, 20, 20]} />
        <meshBasicMaterial color='#e8e2d6' side={BackSide} />
      </mesh>
      <mesh name='starter-optical-left' position={[-1.5, 0, -2]}>
        <boxGeometry args={[0.35, 6, 0.35]} />
        <meshBasicMaterial color='#006d77' />
      </mesh>
      <mesh name='starter-optical-middle' position={[0, 0, -2]}>
        <boxGeometry args={[0.35, 6, 0.35]} />
        <meshBasicMaterial color='#e76f51' />
      </mesh>
      <mesh name='starter-optical-right' position={[1.5, 0, -2]}>
        <boxGeometry args={[0.35, 6, 0.35]} />
        <meshBasicMaterial color='#e9c46a' />
      </mesh>
    </group>
  )
})

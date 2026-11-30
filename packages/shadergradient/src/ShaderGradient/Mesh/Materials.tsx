import { useEffect, useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { createGradientMaterial } from '../../shaders/shaderMaterial'
import type { LegacyGradientMaterial } from '../../shaders/shaderMaterial'

export function Materials({
  animate,
  range,
  rangeStart,
  rangeEnd,
  loop,
  loopDuration,
  reflection,
  shader,
  uniforms,
  vertexShader,
  fragmentShader,
  setMaterial,
  onInit,
}) {
  const materialRef = useRef<THREE.MeshPhysicalMaterial | null>(null)
  const ownerRef = useRef<LegacyGradientMaterial | null>(null)
  const displayedTime = useTimeAnimation(materialRef, uniforms.uTime, {
    animate,
    range,
    rangeStart,
    rangeEnd,
    loop,
    loopDuration,
  })
  const glass = shader === 'glass'

  useLayoutEffect(() => {
    const owner = createGradientMaterial(
      uniforms,
      vertexShader,
      fragmentShader,
      glass,
      reflection
    )
    owner.material.userData.uTime.value = displayedTime.current
    ownerRef.current = owner
    materialRef.current = owner.material
    setMaterial(owner.material)
    onInit?.(owner.material)

    return () => {
      if (ownerRef.current === owner) ownerRef.current = null
      if (materialRef.current === owner.material) materialRef.current = null
      // The mesh binds this resource as a prop, not a primitive child: Fiber
      // 8.0 can dispose primitive children during recursive parent removal.
      // Each committed setup, including StrictMode replay, retires its own owner.
      owner.material.dispose()
    }
    // Uniform objects and the inline observer are not ownership boundaries.
  }, [vertexShader, fragmentShader, glass, setMaterial])

  useLayoutEffect(() => {
    ownerRef.current?.update(uniforms, reflection)
  })

  return null
}

function useTimeAnimation(
  materialRef,
  uTime,
  { animate, range, rangeStart, rangeEnd, loop, loopDuration }
) {
  const localClockRef = useRef<THREE.Clock | null>(null)
  const displayedTime = useRef(uTime)
  if (localClockRef.current === null) localClockRef.current = new THREE.Clock()

  useLayoutEffect(() => {
    displayedTime.current = uTime
    if (materialRef.current) {
      materialRef.current.userData.uTime.value = uTime
    }
  }, [uTime])
  // Sync clock with animate/range changes similar to v1's useTimeAnimation
  useEffect(() => {
    if (animate === 'on') {
      localClockRef.current.start()
    } else {
      localClockRef.current.stop()
    }
  }, [animate])

  // Animate uTime with useFrame (v1-like behavior)
  useFrame(() => {
    const material = materialRef.current
    if (animate === 'on' && material?.userData.uTime) {
      let elapsed = localClockRef.current.getElapsedTime()

      // Handle loop functionality
      if (loop === 'on' && Number.isFinite(loopDuration) && loopDuration > 0) {
        // For seamless loops, we need to ensure the time wraps around smoothly
        // The shader will handle the circular sampling to make it truly seamless
        elapsed = elapsed % loopDuration

        // Update loop uniforms
        if (material.userData.uLoop) {
          material.userData.uLoop.value = 1.0
        }
        if (material.userData.uLoopDuration) {
          material.userData.uLoopDuration.value = loopDuration
        }
      } else {
        // Disable loop in shader
        if (material.userData.uLoop) {
          material.userData.uLoop.value = 0.0
        }

        if (
          range === 'enabled' &&
          Number.isFinite(rangeStart) &&
          Number.isFinite(rangeEnd) &&
          rangeEnd > rangeStart
        ) {
          elapsed = (rangeStart as number) + elapsed
          if (elapsed >= (rangeEnd as number)) {
            elapsed = rangeStart as number
            // restart the local clock to loop precisely from rangeStart
            localClockRef.current.start()
          }
        }
      }

      material.userData.uTime.value = elapsed
      displayedTime.current = elapsed
    }
  })
  return displayedTime
}

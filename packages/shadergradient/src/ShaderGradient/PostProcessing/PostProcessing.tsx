import { useLayoutEffect, useRef } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import { EffectComposer as EffectComposerImpl } from './lib/pp/from-threejs/postprocessing/EffectComposer'
import { RenderPass } from './lib/pp/from-threejs/postprocessing/RenderPass'
import { HalftonePass } from './lib/pp/HalftonePass'

export function PostProcessing({ disable = false, grainBlending = 1 }) {
  const { gl, scene, camera, size } = useThree()

  const composerRef = useRef<EffectComposerImpl | null>(null)
  const halftonePassRef = useRef<HalftonePass | null>(null)
  const renderPassRef = useRef<RenderPass | null>(null)

  useLayoutEffect(() => {
    const effectComposer = new EffectComposerImpl(gl)
    const renderPass = new RenderPass(scene, camera)

    const halftonePass = new HalftonePass(size.width, size.height, { disable })

    effectComposer.addPass(renderPass)
    effectComposer.addPass(halftonePass)

    composerRef.current = effectComposer
    halftonePassRef.current = halftonePass
    renderPassRef.current = renderPass

    return () => {
      // Clean up GPU resources to avoid Safari crashes from leaked render targets
      renderPass.dispose?.()

      // Fullscreen geometries are shared by the local pass library, not owned
      // by this instance. Only release this composer's materials and targets.
      halftonePass.material.dispose()
      effectComposer.copyPass.material.dispose()

      effectComposer.renderTarget1?.dispose?.()
      effectComposer.renderTarget2?.dispose?.()
      composerRef.current = null
      halftonePassRef.current = null
      renderPassRef.current = null
    }
  }, [gl, scene])

  useLayoutEffect(() => {
    const composer = composerRef.current
    if (!composer) return

    composer.setSize(size.width, size.height)
    halftonePassRef.current?.setSize(size.width, size.height)
  }, [gl, scene, size.height, size.width])

  useLayoutEffect(() => {
    if (renderPassRef.current) renderPassRef.current.camera = camera
  }, [camera, gl, scene])

  useLayoutEffect(() => {
    const pass = halftonePassRef.current
    if (!pass) return
    pass.uniforms.disable.value = disable
    pass.uniforms.blending.value = grainBlending
  }, [disable, grainBlending, gl, scene])

  useFrame((_, delta) => {
    const composer = composerRef.current
    if (!composer) return

    composer.render(delta)
  }, 1)

  return null
}

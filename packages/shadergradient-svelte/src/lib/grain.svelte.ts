import { untrack } from 'svelte'
import { HalftoneShader } from '@shadergradient/core'
import {
  createGrain as createCommonGrain,
  isPortableTransmissionMesh,
} from '@shadergradient/three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import type { WebGLRenderTarget } from 'three'
import type { Dispose, GrainHandle, GrainInput } from './types.js'

function boundTargetSize(target: WebGLRenderTarget): void {
  const setSize = target.setSize
  target.setSize = (width, height, depth) => {
    setSize.call(
      target,
      Math.max(1, Math.floor(width)),
      Math.max(1, Math.floor(height)),
      depth
    )
  }
}

export function createGrain(input: GrainInput): GrainHandle {
  const grainEnabled = $derived(input.settings().grain === 'on')
  const blending = $derived(input.settings().grainBlending)
  const binding = $derived(input.lifecycle.binding)
  const portableGlass = $derived(
    binding?.kind === 'common' &&
      input.lifecycle.rendererOwnership === 'canvas' &&
      input.lifecycle.settings.portableTransmission === true &&
      isPortableTransmissionMesh(input.mesh())
  )
  // Isolate the combined registration switch: grain may change while the
  // portable glass still needs the same render replacement, or vice versa.
  const enabled = $derived(grainEnabled || portableGlass)
  let disposed = false

  const stop = $effect.root(() => {
    $effect(() => {
      const lifecycle = input.lifecycle
      const lease = input.lease
      const selected = binding
      if (disposed || !enabled || !lease.active || !selected) return

      if (selected.kind === 'common') {
        const pipeline = untrack(() =>
          createCommonGrain({
            renderer: selected.renderer,
            lease,
            camera: input.camera,
            size: () => lifecycle.size,
            settings: input.settings,
            portableTransmission: { lifecycle, mesh: input.mesh },
          })
        )
        let releaseRender: Dispose | undefined
        let released = false
        function release(): void {
          if (released) return
          released = true
          untrack(() => {
            releaseRender?.()
            pipeline.dispose()
            if (lease.active) lifecycle.invalidate()
          })
        }
        try {
          releaseRender = untrack(() =>
            lifecycle.replaceRender(lease.owner, pipeline)
          )
        } catch (error) {
          release()
          throw error
        }
        $effect(() => {
          // Track only visual inputs. Engine synchronization and invalidation
          // must not subscribe this effect to the scheduler's own work queues.
          const size = lifecycle.size
          void grainEnabled
          void portableGlass
          void blending
          void input.camera()
          void size.width
          void size.height
          void size.dpr
          void size.bufferWidth
          void size.bufferHeight
          untrack(() => {
            if (released || !lease.active) return
            pipeline.update()
            lifecycle.invalidate()
          })
        })
        untrack(() => lifecycle.invalidate())
        return release
      }

      const renderer = selected.renderer
      const composer = new EffectComposer(renderer)
      // Normalize before GPU allocation, including capped DPR below one pixel.
      // Composer retains its actual DPR/CSS sizing and sole target ownership.
      boundTargetSize(composer.renderTarget1)
      boundTargetSize(composer.renderTarget2)
      const renderPass = new RenderPass(
        lease.scene,
        untrack(() => input.camera())
      )
      // ShaderPass clones the public descriptor's uniforms for this instance.
      const grainPass = new ShaderPass(HalftoneShader)
      let releaseRender: Dispose | undefined
      let released = false
      let width = -1
      let height = -1
      let dpr = renderer.getPixelRatio()

      function synchronize(): boolean {
        const size = lifecycle.size
        const camera = input.camera()
        const selectedBlending = blending
        let changed = false

        if (renderPass.camera !== camera) {
          renderPass.camera = camera
          changed = true
        }
        if (dpr !== size.dpr) {
          dpr = size.dpr
          composer.setPixelRatio(dpr)
          changed = true
        }
        if (width !== size.width || height !== size.height) {
          width = size.width
          height = size.height
          composer.setSize(width, height)
          // Composer targets use buffer pixels; this shader's pattern uses CSS
          // pixels, independently of the actual renderer DPR.
          grainPass.uniforms.width.value = width
          grainPass.uniforms.height.value = height
          changed = true
        }
        if (grainPass.uniforms.blending.value !== selectedBlending) {
          grainPass.uniforms.blending.value = selectedBlending
          changed = true
        }
        return changed
      }

      function release(): void {
        if (released) return
        released = true
        untrack(() => {
          // Remove the callback before releasing resources it can reference.
          // The lifecycle alone restores still-owned automatic rendering.
          releaseRender?.()
          grainPass.dispose()
          renderPass.dispose()
          // Composer alone owns both targets and its internal copy pass.
          composer.dispose()
          if (lease.active) lifecycle.invalidate()
        })
      }

      try {
        composer.addPass(renderPass)
        composer.addPass(grainPass)
        untrack(() => {
          synchronize()
          releaseRender = lifecycle.replaceRender(lease.owner, {
            render(delta) {
              if (released || !lease.active) return
              // Read the current camera even when controls replace it during
              // this scheduler turn. No task, time source or invalidation here.
              synchronize()
              composer.render(delta)
              // Returning only after the final pass lets the lifecycle bridge
              // publish/copy the completed output, not the raw scene pass.
            },
          })
        })
      } catch (error) {
        release()
        throw error
      }

      $effect(() => {
        if (synchronize()) untrack(() => lifecycle.invalidate())
      })
      untrack(() => lifecycle.invalidate())
      return release
    })
  })

  return {
    dispose() {
      if (disposed) return
      disposed = true
      untrack(stop)
    },
  }
}

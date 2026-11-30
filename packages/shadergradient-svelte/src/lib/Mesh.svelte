<script lang="ts">
  import type { ResolvedExternalSettings } from '@shadergradient/core'
  import type { RendererBinding } from '@shadergradient/three'
  import { T } from '@threlte/core'
  import { onDestroy, untrack } from 'svelte'
  import { MathUtils, Mesh as ThreeMesh } from 'three'
  import { createGeometry } from './geometry.js'
  import { createMaterial } from './material.js'
  import type { MaterialHandle, MeshHandle, MeshProps } from './types.js'

  interface MeshResources {
    readonly handle: MeshHandle
    update(settings: ResolvedExternalSettings, binding: RendererBinding): void
    attach(): () => void
    dispose(): void
  }

  let { settings, lifecycle, onReady }: MeshProps = $props()

  let resources = $state.raw<MeshResources>()
  let binding = $derived(lifecycle.binding)
  let disposed = false

  function createResources(
    initialSettings: ResolvedExternalSettings,
    initialBinding: RendererBinding
  ): MeshResources {
    let geometry = createGeometry(initialSettings)
    let initialMaterial: MaterialHandle
    try {
      initialMaterial = createMaterial(initialSettings, initialBinding)
    } catch (cause) {
      geometry.dispose()
      throw cause
    }
    let materialHandle = $state.raw(initialMaterial)
    let type = initialSettings.type
    let shader = initialSettings.shader
    let selectedBinding = initialBinding
    let retired = false
    const mesh = new ThreeMesh(geometry, initialMaterial.material)
    // CPU geometry bounds cannot contain the shader's GPU vertex deformation.
    mesh.frustumCulled = false
    mesh.name = 'shadergradient-mesh'

    const handle: MeshHandle = {
      mesh,
      get material() {
        return materialHandle.material
      },
      get uniforms() {
        return materialHandle.uniforms
      },
      get uTime() {
        return materialHandle.uniforms.uTime
      },
    }

    function syncTransform(next: ResolvedExternalSettings): void {
      mesh.position.set(next.positionX, next.positionY, next.positionZ)
      mesh.rotation.set(
        MathUtils.degToRad(next.rotationX),
        MathUtils.degToRad(next.rotationY),
        MathUtils.degToRad(next.rotationZ)
      )
    }

    syncTransform(initialSettings)

    return {
      handle,
      update(next, nextBinding) {
        if (retired) return
        const geometryChanged =
          type !== next.type ||
          (next.type === 'plane' &&
            (shader === 'glass') !== (next.shader === 'glass'))
        const materialChanged =
          type !== next.type ||
          shader !== next.shader ||
          selectedBinding.kind !== nextBinding.kind ||
          selectedBinding.renderer !== nextBinding.renderer ||
          selectedBinding.backend !== nextBinding.backend
        const nextGeometry = geometryChanged ? createGeometry(next) : geometry
        let nextMaterial = materialHandle
        try {
          if (materialChanged) {
            nextMaterial = createMaterial(next, nextBinding)
            // Animation owns raw elapsed; transfer only the displayed live slot.
            nextMaterial.uniforms.uTime.value =
              materialHandle.uniforms.uTime.value
          }
          nextMaterial.update(next)
        } catch (cause) {
          if (nextGeometry !== geometry) nextGeometry.dispose()
          if (nextMaterial !== materialHandle) nextMaterial.dispose()
          throw cause
        }

        const previousGeometry = geometry
        const previousMaterial = materialHandle
        mesh.geometry = nextGeometry
        mesh.material = nextMaterial.material
        geometry = nextGeometry
        materialHandle = nextMaterial
        type = next.type
        shader = next.shader
        selectedBinding = nextBinding
        syncTransform(next)
        if (previousGeometry !== geometry) previousGeometry.dispose()
        if (previousMaterial !== materialHandle) previousMaterial.dispose()
      },
      attach() {
        untrack(() => onReady?.(handle))
        return () => {
          untrack(() => onReady?.(undefined))
        }
      },
      dispose() {
        if (retired) return
        retired = true
        mesh.removeFromParent()
        mesh.dispose()
        geometry.dispose()
        materialHandle.dispose()
      },
    }
  }

  $effect(() => {
    const nextBinding = binding
    const nextSettings = settings
    if (disposed || !nextBinding) return
    untrack(() => {
      try {
        if (resources) resources.update(nextSettings, nextBinding)
        else resources = createResources(nextSettings, nextBinding)
        lifecycle.invalidate()
      } catch (cause) {
        lifecycle.reportError({
          code: 'renderer',
          message: 'ShaderGradient could not synchronize its mesh resources.',
          cause,
        })
      }
    })
  })

  onDestroy(() => {
    disposed = true
    resources?.dispose()
  })
</script>

<!-- These resources have one explicit owner; Threlte only attaches the mesh. -->
{#if binding && resources}
  <T is={resources.handle.mesh} dispose={false} oncreate={resources.attach} />
{/if}

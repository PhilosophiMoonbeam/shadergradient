import {
  AlwaysDepth,
  ArrayCamera,
  BufferGeometry,
  Color,
  DepthTexture,
  Float32BufferAttribute,
  HalfFloatType,
  Light,
  LineBasicMaterial,
  LineBasicNodeMaterial,
  LinearSRGBColorSpace,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  MeshPhysicalMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  NoBlending,
  NodeMaterial,
  NoToneMapping,
  RenderTarget,
  UnsignedIntType,
  Vector2,
  Vector4,
} from 'three/webgpu'
import type {
  Camera,
  Node,
  Object3D,
  Scene,
  WebGPURenderer,
} from 'three/webgpu'
import {
  float,
  ivec2,
  positionGeometry,
  screenCoordinate,
  textureLoad,
  vec4,
} from 'three/tsl'
import {
  hasReplayableRenderHooks,
  hasUnassignedDataProperty,
} from './canvas-output.js'
import { hasPreparedEnvironment } from './environment.js'
import { isGradientMaterial } from './material.js'
import { getRendererBackend } from './renderer.js'

const scale = 3
// One RGBA16F + depth attachment per opted-in lease, at most 108 MiB of texels.
const maxPixels = 1024 * 1024
const standardMaterials = new Set<object>([
  MeshBasicMaterial.prototype,
  MeshBasicNodeMaterial.prototype,
  MeshStandardMaterial.prototype,
  MeshStandardNodeMaterial.prototype,
  MeshPhysicalMaterial.prototype,
  MeshPhysicalNodeMaterial.prototype,
  LineBasicMaterial.prototype,
  LineBasicNodeMaterial.prototype,
])

function unsupported(reason: string): never {
  throw new Error(`Portable transmission ${reason}.`)
}

function nativeLimit(renderer: WebGPURenderer): number {
  if (getRendererBackend(renderer) === 'webgpu') {
    const backend = renderer.backend as typeof renderer.backend & {
      device?: { limits: { maxTextureDimension2D: number } }
    }
    return backend.device?.limits.maxTextureDimension2D ?? 0
  }
  const context = renderer.getContext() as WebGL2RenderingContext | undefined
  if (
    !context ||
    typeof context.getExtension !== 'function' ||
    (!context.getExtension('EXT_color_buffer_float') &&
      !context.getExtension('EXT_color_buffer_half_float'))
  ) {
    unsupported('requires renderable RGBA16F on the actual WebGL2 context')
  }
  return Math.min(
    context.getParameter(context.MAX_TEXTURE_SIZE),
    context.getParameter(context.MAX_RENDERBUFFER_SIZE)
  )
}

type LayerMaterial = Material & {
  transmission?: number
  transmissionNode?: { isNode?: boolean } | null
  backdropNode?: { isNode?: boolean } | null
}

function opaque(material: LayerMaterial): boolean {
  // Three r186 RenderList.push: transparent and transmissive objects share the
  // nominal transparent lists, including its DoubleSide back-face prepasses.
  return (
    material.transparent !== true &&
    !((material.transmission ?? 0) > 0) &&
    !material.transmissionNode?.isNode &&
    !material.backdropNode?.isNode
  )
}

function portableMaterial(material: Material): boolean {
  // Foreign environment nodes can create PMREM while the enlarged target is
  // bound. Only our own node graphs or ordinary built-in slots are supported.
  if (material.stencilWrite || ('envMap' in material && material.envMap))
    return false
  if (isGradientMaterial(material))
    return !('envNode' in material && material.envNode)
  if (!standardMaterials.has(Object.getPrototypeOf(material))) return false
  if (material instanceof NodeMaterial) {
    for (const key in material) {
      if (key.endsWith('Node') && Reflect.get(material, key)?.isNode === true)
        return false
    }
  }
  return true
}

function isVisibleIn(mesh: Mesh, scene: Scene, camera: Camera): boolean {
  if (!mesh.layers.test(camera.layers)) return false
  let object: Object3D | null = mesh
  while (object?.visible) {
    if (object === scene) return true
    object = object.parent
  }
  return false
}

export interface PortableCoverage {
  render(
    mesh: Mesh,
    camera: Camera,
    width: number,
    height: number,
    nominal: RenderTarget | null,
    draw: () => void
  ): void
  dispose(): void
}

interface Attachments {
  readonly target: RenderTarget
  readonly resolve: Mesh<BufferGeometry, NodeMaterial>
}

export function createPortableCoverage(
  renderer: WebGPURenderer,
  scene: Scene
): PortableCoverage {
  const viewport = new Vector4()
  const logicalSize = new Vector2()
  let limit: number | undefined
  let attachments: Attachments | undefined
  let renderCamera: Camera | undefined
  let nominalTarget: RenderTarget | null = null
  let resolved = false
  let hasOpaque = false

  function checkMaterial(material: Material, nativeLineOrPoint: boolean): void {
    if (opaque(material)) {
      if (nativeLineOrPoint)
        unsupported('cannot replay opaque lines or points; turn off toggleAxis')
      if ('wireframe' in material && material.wireframe)
        unsupported('cannot replay opaque wireframes')
      hasOpaque = true
    }
    if (!portableMaterial(material))
      unsupported(
        'requires standard materials without foreign render nodes, environment maps or stencil writes'
      )
  }

  function inspect(object: Object3D): void {
    if ('isBundleGroup' in object && object.isBundleGroup)
      unsupported('does not support render bundles')
    if (!renderCamera || !object.layers.test(renderCamera.layers)) return
    if (
      object instanceof Light &&
      object.castShadow &&
      renderer.shadowMap.enabled
    )
      unsupported('does not support cast shadows')
    if (
      'isLOD' in object &&
      object.isLOD === true &&
      'autoUpdate' in object &&
      object.autoUpdate === true
    )
      unsupported('cannot replay automatically selected levels of detail')
    const nativeLineOrPoint =
      ('isLine' in object && object.isLine === true) ||
      ('isPoints' in object && object.isPoints === true)
    if (
      !nativeLineOrPoint &&
      !('isMesh' in object && object.isMesh === true) &&
      !('isSprite' in object && object.isSprite === true)
    ) {
      return
    }
    if (!('material' in object)) return
    const { material } = object
    if (Array.isArray(material)) {
      if (
        !('geometry' in object) ||
        !(object.geometry instanceof BufferGeometry)
      )
        return
      let draws = false
      for (const group of object.geometry.groups) {
        if (group.materialIndex === undefined) continue
        const entry = material[group.materialIndex]
        if (!entry?.visible) continue
        checkMaterial(entry, nativeLineOrPoint)
        draws = true
      }
      if (!draws) return
    } else {
      if (!(material instanceof Material) || !material.visible) return
      checkMaterial(material, nativeLineOrPoint)
    }
    if (!hasReplayableRenderHooks(object))
      unsupported('cannot replay custom object render callbacks')
  }

  function prepare(width: number, height: number): Attachments {
    if (attachments) {
      attachments.target.setSize(width, height)
      return attachments
    }
    const depth = new DepthTexture(width, height, UnsignedIntType)
    depth.name = 'ShaderGradient portable opaque depth'
    const target = new RenderTarget(width, height, {
      type: HalfFloatType,
      depthTexture: depth,
      samples: 0,
    })
    target.texture.name = 'ShaderGradient portable opaque color'
    const geometry = new BufferGeometry()
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)
    )
    const material = new NodeMaterial()
    material.depthTest = true
    material.depthWrite = true
    material.depthFunc = AlwaysDepth
    material.blending = NoBlending
    material.toneMapped = false
    material.fog = false
    // The odd grid includes the original pixel center precisely. Load from the
    // same center for color and hardware depth; never average across surfaces.
    const coord = ivec2(screenCoordinate).mul(scale).add(1)
    material.vertexNode = vec4(positionGeometry.xy, 0, 1)
    material.fragmentNode = textureLoad(target.texture, coord)
    // r186's backend treats DepthTexture loads as scalar; the TS overload
    // describes ordinary color textures and loses that distinction.
    material.depthNode = float(
      textureLoad(depth, coord) as unknown as Node<'float'>
    )
    const resolve = new Mesh(geometry, material)
    resolve.frustumCulled = false
    attachments = { target, resolve }
    return attachments
  }

  type DrawObject = NonNullable<
    Parameters<WebGPURenderer['setRenderObjectFunction']>[0]
  >
  const renderObject: DrawObject = (
    object,
    drawScene,
    camera,
    geometry,
    material,
    group,
    lights,
    clipping,
    pass
  ) => {
    if (
      drawScene === scene &&
      camera === renderCamera &&
      renderer.getRenderTarget() === nominalTarget
    ) {
      if (object === attachments?.resolve) resolved = true
      else if (opaque(material)) return
    }
    renderer.renderObject(
      object,
      drawScene,
      camera,
      geometry,
      material,
      group,
      lights,
      clipping,
      pass
    )
  }

  function dispose(): void {
    const owned = attachments
    if (!owned) return
    attachments = undefined
    const { resolve, target } = owned
    try {
      resolve.removeFromParent()
      resolve.dispose()
      resolve.material.dispose()
      resolve.geometry.dispose()
    } finally {
      // The target owns both attachments; Three retires their native bindings.
      target.dispose()
    }
  }

  return {
    render(mesh, camera, width, height, nominal, draw) {
      if (!isVisibleIn(mesh, scene, camera)) {
        dispose()
        draw()
        return
      }
      renderer.getViewport(viewport)
      renderer.getSize(logicalSize)
      if (
        renderer.getRenderTarget() !== null ||
        renderer.getOutputRenderTarget() !== null ||
        renderer.getMRT() !== null ||
        renderer.getRenderObjectFunction() !== null ||
        renderer.getScissorTest() ||
        renderer.xr.isPresenting ||
        camera instanceof ArrayCamera ||
        renderer.samples !== 0 ||
        renderer.stencil ||
        !renderer.depth ||
        renderer.logarithmicDepthBuffer ||
        renderer.reversedDepthBuffer ||
        renderer.outputColorSpace !== LinearSRGBColorSpace ||
        renderer.toneMapping !== NoToneMapping ||
        !renderer.autoClear ||
        !renderer.autoClearColor ||
        !renderer.autoClearDepth ||
        !renderer.opaque ||
        !renderer.transparent ||
        viewport.x !== 0 ||
        viewport.y !== 0 ||
        viewport.z !== logicalSize.x ||
        viewport.w !== logicalSize.y ||
        renderer.domElement.width !== width ||
        renderer.domElement.height !== height
      ) {
        unsupported(
          'requires an ordinary full-size, non-multisampled owned canvas'
        )
      }
      if (
        scene.overrideMaterial ||
        (scene.background !== null && !(scene.background instanceof Color))
      ) {
        unsupported(
          'requires an ordinary untextured scene background and no material override'
        )
      }
      // r186 resolves these overrides ahead of the built-in slots, including
      // arbitrary node graphs that can generate PMREM during the enlarged pass.
      if (
        !hasUnassignedDataProperty(scene, 'backgroundNode') ||
        !hasUnassignedDataProperty(scene, 'environmentNode') ||
        !hasUnassignedDataProperty(scene, 'fogNode')
      )
        unsupported('cannot replay scene background, environment or fog nodes')
      if (!hasPreparedEnvironment(renderer, scene))
        unsupported('cannot replay a foreign scene environment')

      renderCamera = camera
      try {
        hasOpaque = false
        scene.traverseVisible(inspect)
        if (!hasOpaque) {
          dispose()
          draw()
          return
        }
        if (!hasReplayableRenderHooks(scene, true))
          unsupported('cannot replay custom scene render callbacks')
        // Three sorts both lists during replay, even with transparent disabled.
        if (
          renderer.sortObjects &&
          (!hasUnassignedDataProperty(renderer, '_opaqueSort') ||
            !hasUnassignedDataProperty(renderer, '_transparentSort'))
        ) {
          unsupported('cannot replay custom render sorting')
        }
        limit ??= nativeLimit(renderer)
        const highWidth = scale * width
        const highHeight = scale * height
        if (
          width < 1 ||
          height < 1 ||
          width * height > maxPixels ||
          highWidth > limit ||
          highHeight > limit
        ) {
          unsupported(
            'exceeds the raster budget; lower the canvas pixel density'
          )
        }
        const { target: high, resolve: quad } = prepare(highWidth, highHeight)
        const face = renderer.getActiveCubeFace()
        const mip = renderer.getActiveMipmapLevel()
        nominalTarget = nominal
        resolved = false
        quad.layers.mask = camera.layers.mask
        try {
          // Three's opaque-only pass sees the exact same scene, lights and camera.
          renderer.setRenderTarget(high)
          renderer.transparent = false
          renderer.render(scene, camera)
          renderer.setRenderTarget(null, face, mip)
          renderer.transparent = true
          scene.add(quad)
          renderer.setRenderObjectFunction(renderObject)
          draw()
          if (!resolved)
            unsupported('did not reach the selected native opaque resolve')
        } finally {
          // Only lease the renderer's public draw hook for the synchronous nominal
          // selection. Nested stock work and the final grain quad pass through.
          quad.removeFromParent()
          renderer.setRenderObjectFunction(null)
          renderer.setRenderTarget(null, face, mip)
          renderer.transparent = true
        }
      } finally {
        renderCamera = undefined
        nominalTarget = null
      }
    },
    dispose,
  }
}

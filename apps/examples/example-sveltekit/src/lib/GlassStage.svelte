<script lang="ts">
  import { T } from '@threlte/core'
  import { BackSide } from 'three'

  let { enabled }: { enabled: boolean } = $props()
</script>

<!-- Real opaque scene content for transmission; visibility preserves owned objects. -->
<T.Group name="starter-optical-context-v1" visible={enabled} dispose>
  <T.Mesh name="starter-optical-backdrop" position={[0, 0, 0]}>
    <T.BoxGeometry args={[20, 20, 20]} />
    <T.MeshBasicMaterial color="#e8e2d6" side={BackSide} />
  </T.Mesh>
  <T.Mesh name="starter-optical-left" position={[-1.5, 0, -2]}>
    <T.BoxGeometry args={[0.35, 6, 0.35]} />
    <T.MeshBasicMaterial color="#006d77" />
  </T.Mesh>
  <T.Mesh name="starter-optical-middle" position={[0, 0, -2]}>
    <T.BoxGeometry args={[0.35, 6, 0.35]} />
    <T.MeshBasicMaterial color="#e76f51" />
  </T.Mesh>
  <T.Mesh name="starter-optical-right" position={[1.5, 0, -2]}>
    <T.BoxGeometry args={[0.35, 6, 0.35]} />
    <T.MeshBasicMaterial color="#e9c46a" />
  </T.Mesh>
</T.Group>

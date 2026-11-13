# Lighting and Shadows in Three.js 0.187.0

## Scope

Use this reference for analytic-light selection, physical units, targets, WebGL/WebGPU shadows, `RectAreaLight`, helpers, image-based lighting (IBL), light probes, and lighting cost. Materials own how surfaces respond to light; texture loading and post-processing belong to their respective topics.

## Decisions and invariants

- Use `MeshStandardMaterial` or `MeshPhysicalMaterial` for physically based lighting and IBL. In WebGPU, use the corresponding NodeMaterial classes.
- Prefer an HDR environment plus a small number of intentional direct lights. Ambient and hemisphere lights provide diffuse fill; they do not create reflections or shadows.
- Core `DirectionalLight`, `PointLight`, and `SpotLight` have built-in shadow maps. The official `SunLight` addon adds cascaded sun shadows; `RectAreaLight` has no built-in shadow support.
- A mesh casts only with `castShadow = true` and receives only with `receiveShadow = true`.
- Use `three/addons/...` for addons. Select either `three` or `three/webgpu` as the core namespace for the renderer in use; do not mix renderer-specific targets, shadow internals, or RectAreaLight setup.
- Keep the renderer, light, shadow camera, material, and environment in one consistent scene scale.

## Select a light

| Light | Use | Intensity in 0.187.0 | Native shadow cost |
| --- | --- | --- | --- |
| `AmbientLight` | Uniform, non-directional fill | Generic strength | None |
| `HemisphereLight` | Sky/ground diffuse fill | Generic strength | None |
| `DirectionalLight` | Distant source such as sun | Generic strength; no distance falloff | One 2D shadow render |
| `SunLight` (official addon) | Large outdoor scenes with view-fitted cascades | Generic strength; no distance falloff | Two cascade renders |
| `PointLight` | Bulb emitting in every direction | Candela; `power` is lumens | Six cube-face renders |
| `SpotLight` | Cone with controllable edge | Candela; `power` is lumens | One 2D shadow render |
| `RectAreaLight` | Window or panel on PBR surfaces | Intensity corresponds to nits; `power` is lumens | No native shadows |

Photometric units are documented for point, spot, and rect-area lights; ambient, hemisphere, and
directional lights expose generic `intensity`. [AmbientLight revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/AmbientLight.js) · [HemisphereLight revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/HemisphereLight.js) · [DirectionalLight revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/DirectionalLight.js) · [PointLight revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/PointLight.js) · [SpotLight revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/SpotLight.js) · [RectAreaLight revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/RectAreaLight.js)

Point and spot lights use inverse-square falloff by default: keep `decay = 2` for physically based work. Their nonzero `distance` is a cutoff, not a replacement for decay. The r155 physical-lighting cutover changed legacy intensity scales, so old arbitrary values are only starting points. [154→155 migration](https://github.com/mrdoob/three.js/wiki/Migration-Guide#154--155)

## Minimal direct-light and shadow pattern

```js
import * as THREE from 'three';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.position.set(8, 12, 6);
sun.target.position.set(0, 1, 0);
sun.castShadow = true;
scene.add(sun, sun.target);

sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {
  left: -12, right: 12, top: 12, bottom: -12,
  near: 0.5, far: 40,
});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.0001;
sun.shadow.normalBias = 0.02;

const subject = new THREE.Mesh(geometry, material);
subject.castShadow = true;
subject.receiveShadow = true;
scene.add(subject);

const floor = new THREE.Mesh(floorGeometry, floorMaterial);
floor.receiveShadow = true;
scene.add(floor);
```

Use measured scene bounds instead of copying these tuning values. A directional light's position-to-target vector determines direction; its distance from the target does not attenuate the light.

## SunLight: official cascaded-shadow addon

`SunLight(color = 0xffffff, intensity = 1)` is an addon, not a core export. Its position defines
the incoming direction toward the world origin; it has no `target`. Keep that position nonzero.
In r187 it uses exactly two view-fitted cascades with a blended transition, not a configurable
cascade count. `shadow.mapSize` is per cascade (default `1024 × 1024`); `shadow.camera.far`
limits coverage to the smaller of that value and the view camera's far plane.
`shadow.camera.left/right/top/bottom` are ignored.
[r187 SunLight](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lights/SunLight.js) · [r187 SunLightShadow](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lights/SunLightShadow.js)

For an existing `WebGPURenderer` and `scene`:

<!-- check: sunlight-r186 -->
```js
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightNode } from 'three/addons/lights/SunLightNode.js';

SunLight.registerNode(SunLightNode);
const cascadedSun = new SunLight(0xfff2e3, 3);
cascadedSun.position.set(1, 2, 1);
cascadedSun.castShadow = true;
cascadedSun.shadow.mapSize.set(1024, 1024);
cascadedSun.shadow.camera.far = 100;
renderer.shadowMap.enabled = true;
scene.add(cascadedSun);

function disposeCascadedSun() {
  scene.remove(cascadedSun);
  cascadedSun.dispose(); // Also disposes its shadow; no separate shadow.dispose().
}
```

Register once on the light class before rendering with `WebGPURenderer`, including its WebGL
backend: custom lights use `CustomLight.registerNode(CustomLightNode)`, not a renderer library
registration. This is class-level setup, not a per-renderer resource to undo on teardown.
Classic `WebGLRenderer` recognizes `SunLight` without node registration and needs only its import.
Casters and receivers still need their mesh flags.
[r187 Light.registerNode](https://github.com/mrdoob/three.js/blob/r187/src/lights/Light.js) · [r187 SunLight](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lights/SunLight.js) · [r187 WebGL light handling](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLLights.js)

Prefer `DirectionalLight` for a small, tightly bounded scene with one manually fitted shadow.
Prefer `SunLight` when a moving camera needs near/far shadow coverage in a large scene.
Keep an existing `CSM` or `CSMShadowNode` setup when its configurable cascade count, splitting,
or integration is required; `SunLight` is not automatic API or visual parity with those addons.
Compare coverage, bias, filtering, and cost on the chosen backend rather than swapping names.
[r187 CSM](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/csm/CSM.js) · [r187 CSMShadowNode](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/csm/CSMShadowNode.js)

## Targets and cone/range control

`DirectionalLight.target` and `SpotLight.target` are `Object3D` instances. Add a moved target to the scene so its world matrix updates. Move the target rather than rotating the light.

```js
const spot = new THREE.SpotLight(0xfff2dd, 800, 25, Math.PI / 6, 0.35, 2);
spot.position.set(0, 8, 4);
spot.target.position.set(0, 0, 0);
spot.castShadow = true;
spot.shadow.camera.near = 0.25;
spot.shadow.focus = 1;
scene.add(spot, spot.target);
```

Do not assign `spot.shadow.camera.fov`: every shadow update derives it from `2 * spot.angle * spot.shadow.focus`. With nonzero `spot.distance`, 0.187.0 also derives the shadow-camera far plane from that distance. [SpotLightShadow revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/SpotLightShadow.js)

`spot.angle` is the cone half-angle in radians (at most `Math.PI / 2`); `penumbra` in `[0, 1]`
softens the illumination edge, not the shadow-map filter. Set `point.power` or `spot.power` when
authoring lumens; these are alternate accessors for intensity, not independent brightness controls.
Do not revive removed `useLegacyLights`/`physicallyCorrectLights` switches.

For a shadowed point light, align the illumination cutoff and shadow range. In 0.187.0 the WebGL shadow pass uses nonzero `point.distance` as the cube shadow camera's far plane; otherwise the camera's explicit `far` applies. Remember that one point-light shadow renders the scene six times. [WebGLShadowMap revision 187](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLShadowMap.js)

## RectAreaLight: renderer-specific setup

A `RectAreaLight` emits uniformly from one face, illuminates only PBR materials (`MeshStandardMaterial` and `MeshPhysicalMaterial` in the built-in WebGL path), and has no built-in shadow. Aim it with `lookAt()`.

`WebGLRenderer` 0.187.0 requires one LTC uniform initialization during application setup; do not repeat it per light:

```js
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

RectAreaLightUniformsLib.init();
const panel = new THREE.RectAreaLight(0xffffff, 30, 4, 2);
panel.position.set(0, 5, 2);
panel.lookAt(0, 1, 0);
scene.add(panel);
```

`WebGPURenderer` uses LTC data textures and the node hook instead of the WebGL uniforms library. Initialize it once before the first render:

```js
import * as THREE from 'three/webgpu';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';

THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init());
```

These are distinct 0.187.0 paths, not interchangeable initialization. [RectAreaLight revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/RectAreaLight.js) · [WebGL revision 187 example](https://github.com/mrdoob/three.js/blob/r187/examples/webgl_lights_rectarealight.html) · [WebGPU revision 187 example](https://github.com/mrdoob/three.js/blob/r187/examples/webgpu_lights_rectarealight.html)

## Shadow renderer choices

Both renderers expose `renderer.shadowMap.enabled` and default to `PCFShadowMap` in 0.187.0. Use PCF as the portable default. Do not select `PCFSoftShadowMap`: WebGL deprecates and coerces it to PCF, and WebGPU removed its filter in r186. Replace it with `PCFShadowMap`, not a compatibility filter. [181→182 migration](https://github.com/mrdoob/three.js/wiki/Migration-Guide#181--182) · [WebGLShadowMap revision 187](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLShadowMap.js) · [r187 ShadowNode filters](https://github.com/mrdoob/three.js/blob/r187/src/nodes/lighting/ShadowNode.js) · [185→186 migration](https://github.com/mrdoob/three.js/wiki/Migration-Guide#185--186)

- `BasicShadowMap` is hard and unfiltered.
- `PCFShadowMap` is the normal filtered choice.
- `VSMShadowMap` adds blur passes, does not support point-light shadows, and includes receivers in its shadow pass.
- WebGPU implements shadows through renderer nodes, not WebGL shader internals. WebGL-only depth-material or shader hacks are not portable.
- WebGPU shadow behavior changed in r183; remove or retune inherited bias values rather than copying WebGL settings. [182→183 migration](https://github.com/mrdoob/three.js/wiki/Migration-Guide#182--183)

There is no core or addon `ContactShadows` object in 0.187.0. Contact shadows require a custom depth render target plus blur/composite passes; use the imperative example as a design reference. [Revision 187 addon exports](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/Addons.js) · [revision 187 contact-shadow example](https://github.com/mrdoob/three.js/blob/r187/examples/webgl_shadow_contact.html)

## Tune shadows in this order

1. Fit the directional orthographic frustum tightly around visible casters and receivers; reduce `near`/`far` depth range.
2. Choose the smallest power-of-two `shadow.mapSize` that meets the visual target.
3. Increase `shadow.radius` only after resolution and frustum fit are correct. It affects non-Basic modes; high values band unless map size is sufficient.
4. Start `bias` and `normalBias` at zero. Change them by small amounts to remove acne; excess bias detaches shadows, while excess normal bias distorts grazing surfaces.
5. For static lights and casters, set `light.shadow.autoUpdate = false`; set `light.shadow.needsUpdate = true` only before a required refresh.

`LightShadow` documents map size, bias, normal bias, radius, blur samples, and update controls. [LightShadow revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/LightShadow.js)

`light.shadow.intensity` in `[0, 1]` attenuates the shadow independently of light intensity:
`0` removes its darkening and `1` applies the full shadow. Use this as an artistic control, not
as a substitute for indirect illumination. When changing WebGL's global shadow type after
rendering, invalidate affected material variants and existing shadow allocations as appropriate;
prefer selecting the type during setup.

### Grounding without a shadow map

A soft radial-alpha image on a horizontal plane can ground an object without capturing geometry.
It is a blob approximation, not physically computed contact shadowing: it does not reproduce
silhouette, occlusion, light direction, or moving receivers. Prepare an owned canvas texture with
black center alpha fading to zero at the edge using the textures topic in the skill index.
This helper borrows that texture and owns only the mesh, geometry, and material. Adjust its
position to the receiving plane and its scale to the subject; avoid intersecting geometry.

<!-- check: blob-shadow -->
```js
import * as THREE from 'three';

function addBlobShadow(scene, shadowTexture) {
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.MeshBasicMaterial({
    map: shadowTexture, transparent: true, depthWrite: false, toneMapped: false,
  });
  const blob = new THREE.Mesh(geometry, material);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.002;
  scene.add(blob);
  return {
    blob,
    dispose() { scene.remove(blob); blob.dispose(); geometry.dispose(); material.dispose(); },
  };
}
```

For a captured silhouette, the official contact-shadow example renders depth from below and
blurs it in separate passes; that pipeline belongs to post-processing in the skill index.
[r187 contact shadows](https://github.com/mrdoob/three.js/blob/r187/examples/webgl_shadow_contact.html)

## Helpers

```js
import { RectAreaLightHelper } from 'three/addons/helpers/RectAreaLightHelper.js';

const lightHelper = new THREE.DirectionalLightHelper(sun, 2);
const cameraHelper = new THREE.CameraHelper(sun.shadow.camera);
const areaHelper = new RectAreaLightHelper(panel);
scene.add(lightHelper, cameraHelper);
panel.add(areaHelper); // RectAreaLightHelper must be a child of its light.

// After changing a light, target, or shadow frustum:
lightHelper.update();
cameraHelper.update();
```

Core also provides `PointLightHelper`, `SpotLightHelper`, and `HemisphereLightHelper`. After
changing color, call their `update()` methods; directional/spot/hemisphere helpers also need it
after re-aiming. Update light/target world matrices before helper updates when working outside
the normal render traversal. RectAreaLightHelper instead refreshes from `updateMatrixWorld()`.
On teardown, remove helpers from their actual parents, then call each helper's `dispose()`.
[r187 RectAreaLightHelper](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/helpers/RectAreaLightHelper.js) · [r187 DirectionalLightHelper](https://github.com/mrdoob/three.js/blob/r187/src/helpers/DirectionalLightHelper.js)

## IBL policy

Use an environment prepared by the textures topic. It owns HDR/EXR loading, mapping, preprocessing, and texture/PMREM lifetime. With that texture already assigned:

```js
scene.environmentIntensity = 1;
scene.backgroundIntensity = 0.6;
scene.environmentRotation.y = Math.PI / 4;
scene.backgroundBlurriness = 0.2; // Background only; does not change IBL roughness.
scene.backgroundRotation.y = Math.PI / 4;
```

`environmentIntensity`/`environmentRotation` affect inherited scene IBL; background controls affect only the background. An explicit material `envMap` prevents scene-environment inheritance; material-specific response belongs to the materials topic. Rotation convention changed in r184, so retune pre-r184 values. [r187 Scene](https://github.com/mrdoob/three.js/blob/r187/src/scenes/Scene.js), [183→184 migration](https://github.com/mrdoob/three.js/wiki/Migration-Guide#183--184)

## Diffuse light probes

A `LightProbe` stores low-frequency diffuse irradiance as spherical harmonics. It is ambient and global after being added to the scene: core does not spatially select or interpolate probes. The cube camera's position chooses the capture point, not an influence volume. Probes do not replace the specular environment map.

For `WebGLRenderer`, use a `WebGLCubeRenderTarget`; for `WebGPURenderer`, use `CubeRenderTarget`. Keep these setup paths separate:

```js
// WebGLRenderer
import * as THREE from 'three';
import { LightProbeGenerator } from 'three/addons/lights/LightProbeGenerator.js';

const cubeTarget = new THREE.WebGLCubeRenderTarget(128);
const cubeCamera = new THREE.CubeCamera(0.1, 100, cubeTarget);
cubeCamera.position.set(0, 1.5, 0);
let capturedProbe;
try {
  cubeCamera.update(renderer, scene);
  capturedProbe = await LightProbeGenerator.fromCubeRenderTarget(renderer, cubeTarget);
  scene.add(capturedProbe);
} finally {
  cubeTarget.dispose(); // Capture is no longer needed after SH generation, even on failure.
}

function disposeCapturedProbe() {
  scene.remove(capturedProbe);
  capturedProbe.dispose();
}
```

<!-- check: light-probe-capture-webgpu-r186 -->
```js
// WebGPURenderer
import * as THREE from 'three/webgpu';
import { LightProbeGenerator } from 'three/addons/lights/LightProbeGenerator.js';

await renderer.init(); // Cube-camera capture calls synchronous render().
const cubeTarget = new THREE.CubeRenderTarget(128);
const cubeCamera = new THREE.CubeCamera(0.1, 100, cubeTarget);
cubeCamera.position.set(0, 1.5, 0);
let capturedProbe;
try {
  cubeCamera.update(renderer, scene);
  capturedProbe = await LightProbeGenerator.fromCubeRenderTarget(renderer, cubeTarget);
  scene.add(capturedProbe);
} finally {
  cubeTarget.dispose();
}

function disposeCapturedProbe() {
  scene.remove(capturedProbe);
  capturedProbe.dispose();
}
```

`fromCubeRenderTarget()` is asynchronous in 0.187.0 and expects an RGBA cube target. `WebGPURenderer` no longer accepts `WebGLCubeRenderTarget`; use `CubeRenderTarget` and initialize the renderer before capture. Dispose the cube target after generation if it will not be reused. [LightProbeGenerator revision 187](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lights/LightProbeGenerator.js) · [r187 renderer readiness](https://github.com/mrdoob/three.js/blob/r187/src/renderers/common/Renderer.js) · [182→183 migration](https://github.com/mrdoob/three.js/wiki/Migration-Guide#182--183)

For an already-loaded, CPU-readable LDR cube image, `LightProbeGenerator.fromCubeTexture(cube)`
returns a probe synchronously; it does not own or dispose the cube. Configure the probe's
`intensity`, add/remove it like a light, and retain the cube only if another consumer needs it.
Use asynchronous render-target generation for GPU captures rather than assuming cube image
pixels can be read from any compressed or render-target texture.
[r187 LightProbeGenerator](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lights/LightProbeGenerator.js)

## Spatial diffuse probe grids

The WebGPU `LightProbeGrid`/`LightProbeGridHelper` and classic WebGL
`LightProbeGridWebGL`/`LightProbeGridHelperWebGL` are distinct renderer paths, not aliases.
In r187 both grids extend `Light` and place probes at cell centers, half a cell inside the volume:
axis position is `min + (index + 0.5) * size / probeCount`, not at volume endpoints.
Rebake old grids and recheck helper positions and sampling near walls after upgrading.
They bake position-dependent L2 spherical-harmonic diffuse irradiance, not specular reflections,
live GI, or dynamic occlusion; rebake after capture geometry/lighting changes. Coarse grids can
leak light through walls. Retain an environment for specular IBL.
[r187 WebGPU grid](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lighting/LightProbeGrid.js) · [r187 WebGL grid](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lighting/LightProbeGridWebGL.js)

This WebGPU setup requires loaded assets, final capture lighting, and an initialized renderer.
Keep the owner alive until setup finishes:

<!-- check: probe-grid-r186 -->
```js
import { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js';
import { LightProbeGridHelper } from 'three/addons/helpers/LightProbeGridHelper.js';

await renderer.init();
const probes = new LightProbeGrid(8, 4, 8, 5, 3, 5);
probes.position.set(0, 2, 0); // World-axis-aligned volume; do not rotate/scale a parent.
scene.add(probes);
let probeHelper;
try {
  probes.bake(renderer, scene, { cubemapSize: 8, near: 0.1, far: 30, bounces: 1 });
  probeHelper = new LightProbeGridHelper(probes, 0.12);
  scene.add(probeHelper); // Debug visualization only, created after the bake.
} catch (error) {
  scene.remove(probes);
  probes.dispose();
  throw error;
}

function disposeProbeGrid() {
  scene.remove(probeHelper, probes);
  probeHelper.dispose(); // Owns helper geometry/material, not the grid atlas.
  probes.dispose(); // Owns atlas render target and indirect-pass snapshot.
}
```

`bake()` submits GPU work synchronously; it is not a loading promise or GPU-completion fence.
Importing `LightProbeGrid` registers its light node once via `LightProbeGrid.registerNode(...)`;
do not add a renderer-library registration. This applies to `WebGPURenderer`'s WebGL backend too.
Classic `WebGLRenderer` instead imports `LightProbeGridWebGL` from
`three/addons/lighting/LightProbeGridWebGL.js` and `LightProbeGridHelperWebGL` from
`three/addons/helpers/LightProbeGridHelperWebGL.js`, with the same constructor and basic
bake/lifecycle pattern (no `renderer.init()`).
[r187 grid registration](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lighting/LightProbeGrid.js) · [r187 light registration](https://github.com/mrdoob/three.js/blob/r187/src/lights/Light.js)
After rebaking, call `probeHelper.update()`; it refreshes the atlas binding and probe placement.
Do not dispose `probes.texture` separately from its owner.
[r187 WebGPU helper](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/helpers/LightProbeGridHelper.js) · [r187 WebGL helper](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/helpers/LightProbeGridHelperWebGL.js)

Budget six face views per probe per pass, plus SH projection/packing and atlas memory; r187
WebGPU batches captures through an `ArrayCamera`, so face count is not the number of render calls.
Baking remains GPU-resident but can stall interactive setup; do not bake every frame. Bound all
three probe counts. For incremental baking, use `{ start, count, pass }`: finish pass `0`,
then start each later pass at probe `0`; ranged calls cannot request `bounces > 0`.
Exclude debug helpers from captures. WebGPU selects one containing grid per fragment: highest
`priority` wins, with the most recently created grid winning ties. Classic WebGL instead samples
the last containing grid in its shader array, per fragment rather than by object origin; it has
no matching priority uniform. Both paths offset samples along the normal by half a cell and
contribute no grid irradiance outside all volumes (apart from a small boundary tolerance).
These selection rules are not interchangeable.
[r187 bake implementation](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lighting/LightProbeGrid.js) · [r187 node selection](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/tsl/lighting/LightProbeGridNode.js) · [r187 WebGL selection](https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js) · [r187 WebGL boundaries](https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/lightprobes_pars_fragment.glsl.js)

## Lighting layouts and runtime updates

- Three-point: place a dominant key above/in front of the subject, a weaker fill on the opposite
  side, and a rim behind it. Give only lights needing geometric occlusion a shadow map.
- Outdoor: combine `SunLight` or a directional sun with modest sky/ground fill or an environment.
  A hemisphere light supplies diffuse fill, not the sky's specular reflections.
- Animate `position`, target, color, and `intensity` directly. Obtain elapsed seconds from the
  application's single Timer/frame owner; do not start another render loop just to move a light.
  For an orbit, set `(cos(t) * radius, height, sin(t) * radius)`, then refresh helpers and any
  frozen shadow map. Remove targets and helpers with their light on teardown.
- With the default lighting systems, changing light/shadow structure may rebuild lit-material
  variants. Use `intensity = 0` for a temporary off state instead of repeated add/remove or
  `castShadow` toggles; zero intensity alone does not remove a shadow caster's resource cost.

## WebGPU light selection and batching

`material.lightsNode = lights([key, fill])` from `three/tsl` restricts a NodeMaterial to chosen
lights; camera layers do not provide per-mesh light linking. The material owns its node graph,
not the light instances. Scene environment inheritance remains a separate material response.

Choose an application-wide lighting system before rendering. `DynamicLighting` batches ordinary,
unshadowed ambient/hemisphere/directional/point/spot lights into fixed-capacity arrays. Shadowed
lights, projected/custom-color spots, node lights, and unsupported types retain the per-light
path; their changes can still change programs. Introducing a new batched type/capacity is not
a promise of zero compilation. Bound capacities to the application, rather than allowing growth
to hide unexpectedly expensive lighting.

<!-- check: dynamic-lighting-r186 -->
```js
import { DynamicLighting } from 'three/addons/lighting/DynamicLighting.js';

function configureDynamicLighting(renderer) {
  renderer.lighting = new DynamicLighting({
    maxDirectionalLights: 2, maxPointLights: 32, maxSpotLights: 8, maxHemisphereLights: 1,
  });
}
```

Alternatively, import `ClusteredLighting` from `three/addons/lighting/ClusteredLighting.js` and
assign `renderer.lighting = new ClusteredLighting(128, 32, 24, 32)`. Its constructor parameters
are maximum lights, XY tile size, depth slices, and lights per cluster. It clusters unshadowed
point and spot lights; shadowed lights, color-node lights, projected spots, and types with their
own light node keep the ordinary path. r187 supports native WebGPU and the WebGL2 backend of
`WebGPURenderer`; this is not support for classic `WebGLRenderer`. It adds bounded light-list/
storage work (backend-specific compute or fallback construction), so profile depth complexity
and overlapping light ranges rather than assuming it is always faster.
[r187 DynamicLighting](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lighting/DynamicLighting.js) · [r187 batching eligibility](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/tsl/lighting/DynamicLightsNode.js) · [r187 ClusteredLighting](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lighting/ClusteredLighting.js) · [r187 clustered backends/eligibility](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/tsl/lighting/ClusteredLightsNode.js)

### Node-controlled shadow color

For WebGPU shadow-color transmission, set `renderer.shadowMap.transmitted = true` before
building the shadow passes. `castShadowNode` supplies a `vec4` with linear working-space RGB and
alpha; without it the shadow RGB is black. The alpha of `map`/`colorNode` also modulates caster
alpha; their RGB does not automatically tint shadows. Receivers still need `receiveShadow = true`
and lights/casters need the normal shadow flags. This is tinted shadow-map modulation, not
spectral volume absorption, refraction, or caustics.
[r187 caster RGB/alpha construction](https://github.com/mrdoob/three.js/blob/r187/src/renderers/common/Renderer.js)

<!-- check: tinted-shadow-material-r186 -->
```js
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { vec4 } from 'three/tsl';

function createTintedShadowMaterial() {
  const material = new MeshStandardNodeMaterial({ color: 0xffffff, roughness: 0.4 });
  material.castShadowNode = vec4(1, 0.25, 0.05, 0.6);
  return material; // Caller removes consumers, then disposes this material.
}
```

`receivedShadowNode` is a function applied to each received shadow value, for example
`material.receivedShadowNode = Fn(([shadow]) => shadow.mul(0.8).add(0.2))` with `Fn` from
`three/tsl`; it lifts shadow darkening and does not require transmitted shadows. Preserve the
shadow value's dimensionality instead of substituting unrelated fragment output.
[r187 NodeMaterial shadow hooks](https://github.com/mrdoob/three.js/blob/r187/src/materials/nodes/NodeMaterial.js) · [r187 transmitted shadow sampling](https://github.com/mrdoob/three.js/blob/r187/src/nodes/lighting/ShadowNode.js)

## Failures, lifecycle, and cost

- Layers select lights against camera layers for a render pass; they do not provide per-object light linking. Use separate passes/scenes or an intentional material/node solution. [WebGLRenderer revision 187](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js)
- Do not add broad ambient intensity to fix exposure; tune renderer exposure, IBL, materials, and direct-light units deliberately.
- Reduce shadow-casting lights first. Then reduce caster count, tighten frusta/ranges, lower map sizes, and freeze static maps.
- Bake static diffuse lighting when scene constraints permit. Each analytic light adds shading work; each shadow adds scene renders and texture memory.
- Static scenes should render on demand rather than in a continuous animation loop; request a render when assets, lights, materials, camera, or display size changes. [Rendering on demand manual](https://threejs.org/manual/pages/rendering-on-demand.html)
- On teardown, remove lights and their targets. In r187, `DirectionalLight`, `PointLight`, `SpotLight`, and addon `SunLight` dispose their shadows in `light.dispose()` after the inherited object-dispose event; do not also dispose those shadows. Dispose helpers and application-owned cube/PMREM targets separately, and HDR textures after their last user. `Object3D.dispose()` alone does not recursively dispose a scene. [r187 DirectionalLight](https://github.com/mrdoob/three.js/blob/r187/src/lights/DirectionalLight.js) · [r187 PointLight](https://github.com/mrdoob/three.js/blob/r187/src/lights/PointLight.js) · [r187 SpotLight](https://github.com/mrdoob/three.js/blob/r187/src/lights/SpotLight.js) · [r187 SunLight](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/lights/SunLight.js) · [r187 Object3D](https://github.com/mrdoob/three.js/blob/r187/src/core/Object3D.js)

## Official sources

- [Lights documentation](https://threejs.org/docs/#api/en/lights/Light)
- [Shadows manual](https://threejs.org/manual/pages/shadows.html)
- [RectAreaLight revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/RectAreaLight.js)
- [LightProbe revision 187](https://github.com/mrdoob/three.js/blob/r187/src/lights/LightProbe.js)
- [Three.js migration guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide)

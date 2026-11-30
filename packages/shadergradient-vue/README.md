# ShaderGradient for Vue 3

Vue components backed by TresJS and Three.js. Shared ShaderGradient shaders and
presets come from `@shadergradient/core`, without importing React or React Three Fiber.

## Installation

The current Vue stack uses Vue 3.5.45, TresJS 5.10.1 and its VueUse 15
dependency. Supported Vue peers start at 3.5.22; Node.js 22+ is required.
The classic root retains Three.js 0.180+ and its existing rendering API.

Run these commands in your Vue application directory. Bun installs the
dependencies; use actual Node.js for Node consumer and SSR checks.

```sh
bun add @shadergradient/vue 'vue@^3.5.22' '@tresjs/core@^5.10.1' 'three@^0.186.0'
bun add --dev '@types/three@^0.186.0'
```

Declarations are built against the selected current Vue version. Independently
installed lower/current consumers must compile the complete native Tres type
graph, including real native children, rather than only minimal SDK imports.

Earlier Vue 3.5.0 / Tres 5.8.1 and Vue 3.5.44 / Tres 5.9 probes are preserved
historical evidence, not the current supported peer matrix. Tres 5.8.1 introduced
the [custom-root unmount fix](https://github.com/Tresjs/tres/commit/a516f30ea6efbbcf13599fb5e4bd68a7036a59aa);
the selected 5.10.1 retains that fix. Its public native entry,
[`@tresjs/core/webgpu`](https://unpkg.com/@tresjs/core@5.10.1/dist/webgpu.js),
registers native Three common-renderer children. The classic SDK root does not
import that entry.

## Additive common-renderer Canvas

`@shadergradient/vue/webgpu` is a separately built, local unpublished entry; it
does not replace the classic root imports used below. Its implemented
`ShaderGradientCanvas` and `useGradientCanvas` use the public Tres renderer seam.
The selected modern combination is Vue `3.5.45`, Tres `5.10.1`, and
Three `0.186.1`; the lower Vue consumer uses `3.5.22`.
Install the actual local Core, Three-kernel and Vue tarballs together;
do not redirect package imports to workspace source.

The complete modern starter must compile Tres and VueUse declarations too.
Their published peer ranges accept Vue `3.5.0`, but their declarations do not:
Tres needs the newer `DefineComponent` and `ShallowRef` parameters, and resolved
VueUse's directive types also need Vue `3.5.22`'s widened directive argument
([Vue change](https://github.com/vuejs/core/commit/4b7170625d0bc93b26a3343aeda98850c1138f82)).
That source-derived lower selection is exercised separately from the latest
Vue 3.5.45 / Tres 5.10.1 / VueUse 15 consumer. No `skipLibCheck`, declaration
patches, or old partial probes substitute for complete consumer acceptance.

VueUse 15's declarations also reference Temporal. Strict TypeScript consumers
need TypeScript 6 and the
[`ESNext.Temporal` standard library](https://unpkg.com/typescript@6.0.3/lib/lib.esnext.temporal.d.ts),
for example `"lib": ["ES2022", "ESNext.Temporal", "DOM"]`. This is a declaration
prerequisite, not a requirement to enable a Temporal runtime feature. The original
Vue starter compiles this complete graph with `skipLibCheck: false`.

Canvas defaults to `backend="auto"`: Three's common renderer selects WebGPU or
its WebGL2 fallback after genuine initialization. `backend="webgl2"` forces
that common node-material path, not the classic shader-hook renderer.
`onRendererState` reports the actual backend and generation; `initialized` is
not `ready`. Readiness follows successful selected physical output. SSR emits
the stable wrapper/fallback without acquiring graphics, then hydrates normally.

Owned modern Canvas preserves the shared transparent clear (`clearAlpha: 0`),
including nested Sources. An opaque black clear absorbs glass transmission;
it is not equivalent to transparent compositing. Classic and borrowed hosts
retain their existing clearing behavior.

For managed glass with opaque scene geometry, opt in using `portable-transmission`
on `ShaderGradientCanvas` or `:canvas="{ portableTransmission: true }"` on
`ShaderGradientSource`. See the
[Three package's scene and raster limits](https://www.npmjs.com/package/@shadergradient/three#opt-in-to-portable-transmission).

Native scene children/context mount only for the current initialized owner
generation. Late initialization after retirement cannot mount a stale scene;
only an initialization-owned loop stop may be resumed by that same live owner.

`active`, reduced motion and lazy visibility gate temporal/native work without
blocking explicit paused size, DPR or prop invalidations. One native Tres
scheduler owns rendering. Tres/Three housekeeping RAF callbacks may continue
while paused; they are not SDK time ticks, GPU draws or mirror copies.
Initialization cancellation, context/device loss and teardown retire only the
owned renderer. Callback props remain live during the mounted lifetime.

`useGradientCanvas` can borrow an initialized compatible common-renderer Tres
host. Borrowed consumers never dispose or stop that renderer, camera,
environment or controls. Unknown/default/post-processing host draws do not
attest SDK readiness; a selected render lease must end on a genuine positive
default-target output. Opaque captured render wrappers are rejected rather
than publishing stale pixels. Native output conversion may pass an internal
render target to scene callbacks; that argument alone does not identify the final
output. Lease release restores only still-owned hooks and their descriptor
attributes, preserving newer host replacements. Unobservable or accessor-backed
callback surfaces remain native-only rather than publishing speculative
completion; getter accessors are never executed for inspection. The public
getter-inspection intrinsic was exercised on the two qualified Chromium paths;
other browser engines still require their own qualification.

Selected callback exceptions retain their original native-caller propagation.
The native asynchronous `onError` branch was exercised on WebGPU; the matching
WebGL2 branch is explicitly capability-unavailable, not a passing test. Classic
foreign renderers use the root entry, not modern node materials.

The same modern entry exports `ShaderGradient`. It resolves public Core presets,
query settings and animation time, and uses the shared Three node materials for
all four shader families and three geometries. Managed mode owns camera controls,
selected HDR lighting, grain and axes for its Canvas; `@camera-update` reports
settled camera changes and `@error` retains the original failure cause.

Omitting `mode` chooses managed behavior in the SDK Canvas and external behavior
in a compatible foreign common-renderer Tres root. External mode changes only
the gradient's owned mesh/material/time; omit managed camera, lighting and effect
options. Unmounting it preserves the host camera, environment, controls, callbacks
and renderer.

### Modern Source and View

The modern entry also exports `createGradientSource`, `ShaderGradientSource`
and `ShaderGradientView`. Handles are explicit and caller-owned; there is no
modern `sourceId` registry. A Source allocates only for visible View demand or
an explicit frame request. Views copy each completed selected output
synchronously into persistent 2D canvases, with centered cover crops and true
untransformed content-box sizing.

```vue
<script setup>
import { onUnmounted } from 'vue'
import {
  createGradientSource,
  ShaderGradientSource,
  ShaderGradientView,
} from '@shadergradient/vue/webgpu'

const source = createGradientSource({ label: 'hero' })
onUnmounted(() => source.dispose())
</script>

<template>
  <ShaderGradientSource
    :source="source"
    :width="320"
    :height="240"
    :gradient="{ animate: 'off', lightType: '3d' }"
    :canvas="{ backend: 'auto' }"
  />
  <div style="width: 480px; height: 240px">
    <ShaderGradientView :source="source" :pixel-density="1.5" />
  </div>
</template>
```

Source changes, live handle rebinding, paused size/DPR updates and newly visible
Views request fresh frames; hidden/zero-sized Views immediately revoke demand
and clear stale pixels. Positive ResizeObserver demand starts outside its
delivery phase, without adding a rendering loop or retaining a borrowed frame.
View/Source unmounts release their leases, not the caller's handle. Frame
consumer exceptions propagate unchanged without poisoning a healthy renderer
or preventing later explicit native frames. The Core handle itself is not a
Vue reactive store; subscribe to its public state/frame protocol when needed.

Independent packed Vue/Tres consumers exercise SSR/hydration, request isolation,
same-loan crop pixels, transparency, resizing, duplicate producers, HDR handling,
native loss, reentrant cleanup and teardown. Historical Vue 3.5.44 / Tres 5.9
and complete Vue 3.5.22 / Tres 5.9 consumers rendered all twelve shader/geometry
variants, ten presets, grain and native retirement on actual AMD WebGPU and
forced common WebGL2. The selected latest stack has passed SDK typechecking,
library builds, and Vue/Nuxt client/SSR builds; its renewed independent packed,
backend, public-type and lifecycle qualification is recorded separately.
These are not Firefox, WebKit or final release qualification claims. The classic
root examples below remain a separate compatible API.

## Vue

Use these components in a Vue 3 single-file component. No Nuxt runtime is needed.

```vue
<script setup lang="ts">
import { ShaderGradient, ShaderGradientCanvas } from '@shadergradient/vue'
</script>

<template>
  <ShaderGradientCanvas style="height: 400px" :pixel-density="1.5">
    <ShaderGradient color1="#ff5005" color2="#dbba95" color3="#d0bce1" />
  </ShaderGradientCanvas>
</template>
```

No Tres plugin or Vue compiler custom-element configuration is needed for these
two components. Always give the canvas wrapper a nonzero height.

Import `presets` and pass `v-bind="presets.mint.props"` to `ShaderGradient` to use
an existing preset. Canvas settings such as pixel density and field of view belong
on `ShaderGradientCanvas`, not on `ShaderGradient`.

Query URLs copied from the customizer are supported:

```vue
<ShaderGradient
  control="query"
  url-string="https://www.shadergradient.co/customize?type=waterPlane&color1=%2394ffd1&uSpeed=0.2"
/>
```

Missing query values retain prop defaults. Unknown keys, invalid enumerated values,
and non-finite numbers are ignored.

## Nuxt

No ShaderGradient Nuxt module is required. The canvas wrapper is SSR-safe: it
renders its container and optional `fallback` slot on the server, then creates the
Tres canvas after mounting in the browser. Its gradient slot is never evaluated
on the server.

In a Nuxt page (for example, `app/pages/index.vue` in Nuxt 4):

```vue
<script setup lang="ts">
import {
  ShaderGradient,
  ShaderGradientCanvas,
  presets,
} from '@shadergradient/vue'
</script>

<template>
  <ShaderGradientCanvas style="height: 400px">
    <ShaderGradient v-bind="presets.mint.props" animate="off" />
    <template #fallback>
      <div style="height: 100%; background: #94ffd1" />
    </template>
  </ShaderGradientCanvas>
</template>
```

This example is static. To animate, bind `animate` to `'on'` or `'off'` and
provide a pause control. The user's reduced-motion preference is respected.
Install the same Vue/Tres/Three dependencies as above; no ShaderGradient Nuxt
module, Tres module, or `ssr: false` setting is required.

For an optional explicit Nuxt client boundary, put the Vue example above in
`components/GradientBackground.client.vue` (under `app/` in Nuxt 4). Use Nuxt's
auto-imported `<GradientBackground />` inside a height-constrained wrapper. Keep
the surrounding page server-rendered; do not disable SSR for the whole site.

## Scene ownership

Omitting `mode` selects managed behavior inside `ShaderGradientCanvas` and
mesh/time-only external behavior inside a foreign `TresCanvas`. External gradients
preserve the host renderer, camera, environment, controls, and render function.
Only the owning Canvas/Tres root retires its renderer.

The classic root uses Tres's public reactive `renderer.isInitialized` ref.
Scene children also wait for the public active-camera ref before mounting.
Default Canvas clearing does not publish Source frames; those require the
selected managed SDK render. Owned scene-setup failures reach the Canvas/Source
error lifecycle without faulting an incumbent for rejected duplicate owners.

Nested binding, camera-control and grain watchers have resource-local scopes.
Their owners stop those scopes on rebinding or teardown; Vue alone stops
top-level component watchers. This avoids competing cleanup ownership on the
supported Vue 3.5.22 floor.

Source publication records retain only scalar frame metadata between callbacks.
Their canvas accessor is valid only during synchronous completed-frame delivery;
neither the borrowed frame nor its canvas is retained after publication.

Explicit `mode="managed"` requires the SDK Canvas context. Missing context or a
duplicate managed owner emits `@error` without mounting a rejected gradient mesh.
Changing back to external mode restores the retained gradient without retiring the
foreign host.

## Source and View

One Source renders for any number of 2D Views. Prefer an explicit, caller-owned
handle; a handle created directly by `@shadergradient/core` also works.

```vue
<script setup lang="ts">
import { onUnmounted } from 'vue'
import {
  createGradientSource,
  ShaderGradientSource,
  ShaderGradientView,
} from '@shadergradient/vue'

const source = createGradientSource({ label: 'hero' })
onUnmounted(() => source.dispose())
</script>

<template>
  <ShaderGradientSource
    :source="source"
    :size="320"
    animate="off"
    :u-time="1.5"
  />
  <div style="width: 480px; height: 240px">
    <ShaderGradientView :source="source" :pixel-density="1.5" />
  </div>
</template>
```

Source settings and View bindings are reactive. Views copy the completed native
frame synchronously with a centered cover crop, using their untransformed CSS
content box; borders, padding and transforms do not change that crop. A paused
Source still redraws for explicit settings, size, density or frame requests.
Views have no independent animation loop.

No visible View or pending `source.requestFrame()` means no Source GPU renderer.
A one-shot request retires its renderer after completion; later demand creates a
fresh generation. Removing a Source or View never disposes the caller's handle.
Caller disposal is terminal and clears waiting Views. Duplicate producers emit
`@error` without replacing the incumbent producer.

The existing `source-id` API remains supported within one Vue application.
Each application/request has its own rendezvous; there is no global source map.
An explicit `source` takes precedence over `source-id`. Sources and Views may
mount in either order and hydrate server-rendered markup without disabling SSR.

## API

`ShaderGradient` accepts reactive props for:

- Geometry: `type` (`plane`, `sphere`, `waterPlane`), position and rotation axes,
  and `wireframe`. Rotations and camera angles are degrees.
- Material: `shader` (`defaults`, `positionMix`, `cosmic`, `glass`), `color1`,
  `color2`, `color3`, `reflection`, and the existing `uTime`, `uSpeed`, `uStrength`,
  `uDensity`, `uFrequency`, and `uAmplitude` uniforms.
- Animation: `animate`, `range`, `rangeStart`, `rangeEnd`, `loop`, `loopDuration`.
  `animate="off"` pauses time; changing `uTime` seeks. Valid loops take precedence
  over ranges. Reduced-motion preferences freeze animation and disable camera
  transitions automatically.
- Camera: `cAzimuthAngle`, `cPolarAngle`, `cDistance`, `cameraZoom`, `zoomOut`,
  `smoothTime`, `enableTransition`. As in React, spheres use a fixed distance of 14
  and `cameraZoom`; planes use `cDistance` and a zoom of 1.
- Lighting: `lightType` (`3d`, `env`), `brightness`, and `envPreset`
  (`city`, `dawn`, `lobby`). Brightness controls ambient lighting in `3d` mode.
- Effects: `grain`, `grainBlending`, `toggleAxis`.
- Configuration: `control` (`props`, `query`), `urlString`.

`@camera-update` emits the camera angles and distance or zoom after camera motion
settles. `@error` emits HDR loading and scene-ownership failures. Only the selected HDR is requested;
changing presets or unmounting disposes the texture, including late load results.

`ShaderGradientCanvas` accepts `pixelDensity`, `fov`, `pointerEvents`, `envBasePath`,
`lazyLoad`, `threshold`, `rootMargin`, `preserveDrawingBuffer`, `powerPreference`,
and advanced `renderMode` (`always`, `on-demand`, `manual`; default `always`).
Source selects its demand-driven mode automatically; ordinary Canvas users
choosing on-demand/manual mode own their explicit invalidations.
Standard Vue `class`, `style`, and HTML attributes apply to the outer container.
`envBasePath` can point to a self-hosted directory containing `city.hdr`, `dawn.hdr`,
and `lobby.hdr`; otherwise it uses the same hosted assets as React.

Lazy loading defaults to enabled and unmounts the scene offscreen, releasing GPU
resources. Returning to view creates a fresh scene. Material uniform changes do
not allocate a new material; changing the shader or geometry type does.

The canvas is decorative (`aria-hidden="true"`) and ignores pointer events by
default. Set `pointer-events="auto"` to enable camera gestures. Provide equivalent
keyboard-operable controls for interactive uses. For meaningful images, override
`aria-hidden`, add `role="img"`, and supply an accessible label. Provide a pause
control for continuously animated backgrounds alongside other content.

One managed `ShaderGradient` owns camera, environment, and post-processing for
its SDK canvas. Use separate canvases for independent managed scenes. Framer/Figma
tooling and React UI/store components are not part of the Vue package.

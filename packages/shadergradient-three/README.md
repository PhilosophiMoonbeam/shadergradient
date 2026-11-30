# @shadergradient/three

Framework-neutral ShaderGradient rendering kernel for **Three.js 0.186.1**. Use one Three installation for the engine, application, and addons. Settings, presets, immutable legacy shader assets, and time helpers come from `@shadergradient/core`; this package does not provide framework components or a scheduler.

The modern path is `WebGPURenderer` + TSL node materials. Its `auto` preference may initialize either native WebGPU or Three's **common WebGL2 fallback**. Forced `webgl2` still uses the common renderer and node pipeline, not classic `WebGLRenderer`, `ShaderMaterial`, or a WebGL node bridge. Backend availability and rendered correctness must be qualified in the actual consumer; neither a renderer class nor this README is hardware/performance evidence.

## Public entry

Import runtime helpers and their corresponding types from `@shadergradient/three`, not implementation filenames or unpublished subpaths:

| Area | Named functions |
| --- | --- |
| Lifecycle | `createLifecycle` |
| Owned renderer | `createRendererOwner`, `getRendererBackend` |
| Material assembly | `createGradientNodes`, `createMaterial`, `isPortableTransmissionMesh` |
| Portable graphs | `cnoise`, `pnoise`, `rotateX`, `rotateY`, `rotateZ`, `createDisplacement`, `createColorNode`, `configureMatte`, `configureGlass` |
| Selected final rendering | `createGrain`, `createCanvasOutputWitness`, `trackOwnedCanvasCompletion` |
| Selected HDR acquisition | `createEnvironment` |

The package also exports the structural engine types, including `MaterialHandle`, `GradientUniforms`, `GradientNodes`, `GradientDeformation`, `FloatNode`, `Vec2Node`, `Vec3Node`, `RendererOwner`, `RendererState`, `FrameSize`, and `ManagedSceneLease`. The node expression types are public `Node<'float' | 'vec2' | 'vec3'>` specializations, not aliases tied to a particular builder's constructor result. The neutral source factory and protocol types are exported only by `@shadergradient/core`.

ESM imports and factory creation do not initialize a renderer. `createRendererOwner().initialize(canvas)` is the explicit browser/GPU boundary. Importing a package does not create a global renderer, source registry, clock, or animation loop.

## Settings and material identity

Resolve input through Core before calling the engine:

```ts
import { presets, resolveExternalSettings } from '@shadergradient/core'
import { createMaterial } from '@shadergradient/three'

const initial = resolveExternalSettings(presets.halo.props)
const handle = createMaterial(initial)

// Animation writes the live slot from the application's existing frame driver.
handle.uniforms.uTime.value = 3.25
handle.update(resolveExternalSettings({ ...initial, color1: 'hsl(-1e2, 75%, 50%)' }))
// uTime is still 3.25; material, slots, vectors, and graph identities are retained.

handle.dispose() // idempotent; first detach it from its consumers
```

`createMaterial(settings)` creates one `MeshPhysicalNodeMaterial`, one shared CPU uniform/node container, one displacement graph, and exactly one matte or glass configuration. The four shader families (`defaults`, `positionMix`, `cosmic`, `glass`) combine with `plane`, `sphere`, and `waterPlane`.

A material handle fixes its `(shader, type)` pair. Call `update` only with that same pair. It synchronizes speed, density, strength, frequency, amplitude, validated colors, loop settings, wireframe, and roughness `1 - reflection`; it **never** rewrites the current `uTime` or rebuilds a variant. To change the pair, create a new handle, transfer the old handle's **currently displayed time** before rendering, install it on the existing mesh, then dispose the old handle. Geometry replacement and transforms belong to the caller and must not reset elapsed time.

Canonical adapter-owned geometries are `PlaneGeometry(10, 10, 1, 192)`, `IcosahedronGeometry(1, 64)`, and `PlaneGeometry(10, 10, 192, 192)` respectively. Glass also uses `192 × 192` segments for its plain plane. Account for shader displacement in CPU bounds or explicitly disable culling for that mesh. Mesh rotation settings are degrees; convert when synchronizing its transform.

### Uniform slots and colors

Every CPU uniform is the structural `{ value }` slot. TSL references read those same slot objects rather than a copied initial value. `scalarRGB[0]` contains exactly `uC1r`, `uC1g`, `uC1b`; `vectorRGB[0] === uColor1`, with corresponding aliases for colors 2 and 3. `material.userData` is the same uniform container, preserving observations such as `material.userData.uTime === handle.uniforms.uTime`; it is not a second state store.

Core validates trimmed `#RGB`, `#RRGGBB`, integer `rgb(r,g,b)` channels 0–255, and `hsl(h,s%,l%)` with finite signed/exponent-capable hue and saturation/lightness 0–100. Material parsing implements that grammar directly into reusable owned vector scratch, without browser color parsing or global `ColorManagement` mutation.

Scalar channels retain authored numeric RGB values. Matte vector channels retain those same numbers. Glass vectors deliberately apply the sRGB-to-linear transfer for physical tint, while scalar channels remain authored. Updating a color through `handle.update` synchronizes both representations in place. These are separate physical representations with stable aliases, not automatically linked channel setters.

Initial values include `uTime=settings.uTime`, `uLoadingTime=1`, and `uIntensity=.5`. Loop is active only for `loop='on'` and a finite positive period; an invalid period uses the inactive fallback duration 5. Use Core's `advanceElapsed` and `resolveTime` for caller-owned raw elapsed; shader speed does not multiply elapsed on the CPU.

All variants use double-sided physical node materials. Matte uses metalness .2. Glass uses metalness 0, transmission 1, thickness .6, ior 1.5, opacity 1, and `transparent=false`: physical transmission must see real opaque scene content, not an HTML backdrop or a screenshot blend. Environment reflection requires an actual selected loaded HDR.

## Renderer and selected-frame ownership

`createRendererOwner({ backend: 'auto', onState, onError })` is deferred until `initialize(canvas)`. Await initialization and attach rejection handling immediately. The synchronously exposed `owner.renderer` during initialization is not yet usable. `getRendererBackend(renderer)` returns an actual backend only after recognized initialization; preference, `navigator.gpu`, and class flags are not success signals.

The caller owns the Canvas/root and the one existing rendering driver. After exactly one successful selected final render, call `owner.completeFrame()`. Initialization alone never means ready. Rendering exceptions and late backend errors must revoke completion/publication. The owner observes actual fallback context loss and native `GPUDevice.lost`, including externally destroyed devices. Recovery creates a fresh owner/generation; do not reuse failed authority.

Automatic adapter absence selects the common WebGL2 fallback before declaring unsupported. An observed native WebGL2 `getContext` null result is unsupported; a thrown native initialization failure is an error, retaining its cause. Do not turn a failed renderer into ready fallback HTML or substitute a successful-looking canvas.

`owner.resize(size)` takes true CSS dimensions, the selected DPR, and integer buffer dimensions. For positive edges use `max(1, floor(cssEdge * dpr))`; zero layout is not drawable. Keep camera aspect based on CSS dimensions. Observe changes and invalidate one fresh frame when paused instead of reconstructing a renderer or advancing time.

There is no engine-owned SDK or mirror RAF. A standalone host may use the initialized renderer's `setAnimationLoop`; framework integrations coordinate their existing scheduler with that driver. In r186, `setAnimationLoop(null)` removes the callback but **does not stop Three's internal housekeeping RAF**. Await owned renderer disposal to retire that driver. Paused SDK time, draws, and copies stop except explicit invalidations. The approved modern Vue integration retains stock Tres scheduling plus Three housekeeping; it must not patch private Three fields or global RAF.

Only the Canvas/root disposes its owned renderer. Await `owner.dispose()`, including cancellation during initialization; the owner gates concurrent framework disposal through the same instance-local retirement promise. Revoke callbacks/source authority first, remove rendering subscriptions and owned helpers, dispose owned scene resources, then await renderer retirement before removing its canvas. Helpers never dispose a borrowed renderer, camera, or environment.

Owned modern renderers use `LinearSRGBColorSpace` and `NoToneMapping`. Leave one final output transform to the renderer/pipeline. Borrowed hosts retain their own output policy.

## Grain and HDR helpers

`createGrain({ renderer, lease, camera, size, settings })` borrows a live managed scene lease, camera/size getters, and `grain`/`grainBlending` settings. Call `update()` after relevant changes and install `render(delta)` as the **single selected render path**. Off selects one direct scene render; on selects one scene pass plus the final node pipeline. Never append another raw scene render. Its deterministic spatial grain has no independent clock. Dispose the grain handle after removing its render replacement; it owns its pipeline/pass resources, not the borrowed inputs.

Full `grainBlending=1` is the canonical spatial halftone and can strongly darken shadowed HDR scenes. Lower blending exposes the underlying scene; the engine does not compensate with exposure, gamma, or preset changes.

### Opt in to portable transmission

Set `portableTransmission` on a modern SDK `ShaderGradientCanvas`, or pass
`{ portableTransmission: true }` as the `canvas` option of a `ShaderGradientSource`. It defaults
off. For managed glass with an opaque backdrop, the owned canvas uses
pixel-centered opaque color **and depth** before Three's normal transmission.
The final canvas and optional grain stay at the requested raster size. This
does not affect legacy rendering, external mode, or borrowed hosts.

Use an unscissored, single-sample, full-size canvas, a solid color or
transparent clear, supported built-in materials, and SDK-managed HDR if
needed. Fog and FogExp2 are supported; custom background, environment and fog
nodes, texture backgrounds, foreign environments, material overrides and cast
shadows are not. Do not use automatically updated LODs, custom scene/object
render callbacks or custom render sorting. Opaque native lines, points and
wireframes cannot be replayed at the enlarged raster size; set
`toggleAxis={false}` to omit the built-in axis helper. Supported transparent
draws keep Three's normal ordering at the requested size. The replay checks
visible, camera-layer-matching renderables with visible materials before
frustum culling; hiding unsupported objects or moving them to a different
layer excludes them from selection.

The buffer may contain at most 1,048,576 pixels, subject to the actual
graphics device's texture and attachment limits. WebGL2 requires renderable
RGBA16F (`EXT_color_buffer_float` or `EXT_color_buffer_half_float`). The
enlarged opaque pass costs extra GPU work and memory; lower `pixelDensity` if
the raster exceeds the limit. An unsupported opted-in scene reports a renderer
error rather than silently substituting a different graphics path.

Framework adapters pass `portableTransmission: { lifecycle, mesh }` to the
same selected `createGrain` render handle. `mesh` reads the exact installed
managed mesh; `isPortableTransmissionMesh` recognizes its live glass material.
Adapters use `trackOwnedCanvasCompletion` only for their own root after-render
observer when it forwards Three's original no-op callback; it does not opt
custom scene or object callbacks into replay.

### Selected HDR

`createEnvironment({ lease, invalidate, onState, onError })` owns its ambient light and selected HDR textures. Call `update(lightingSettings, envBasePath?)` initially and on changes. Core supplies `defaultEnvBasePath` and `environmentManifest` (`city.hdr`, `dawn.hdr`, `lobby.hdr`); a self-hosted base may be relative. Only the selected asset is requested. There is no global cache, retry, or eager HDR preload.

`lightType='3d'` uses ambient `brightness * Math.PI`; selected HDR loading/error uses ambient .4, and a successfully installed HDR uses ambient 0. Late obsolete results cannot replace current scene state. Disposal restores a borrowed environment only while the scene still contains the helper's own texture, and never disposes the borrowed texture. Dispose helpers before releasing the lease.

## Explicit source loans

Core's `createGradientSource<Canvas extends SourceCanvas = SourceCanvas>({ label? })` creates an independent framework-free handle. Import it and `GradientSourceHandle<Canvas>` / `CompletedFrame<Canvas>` from `@shadergradient/core`; specialize `Canvas` to `HTMLCanvasElement` for browser rendering/copying. The default `SourceCanvas` requires only readonly width/height and no DOM types. A label is diagnostic, not an ID lookup. A producer reserves a token with `attachProducer`, updates loading/error state with that token, and publishes only a fresh completed **selected final frame** when renderer health and environment disabled/ready permit it. `resetProducer` rotates authority before retiring/replacing the producer generation; `detachProducer` releases the reservation. `dispose` is terminal.

Views own `attachView(visible)` leases. `requestFrame()` creates a cancelable one-shot demand lease; release it when superseded or canceled. `subscribeDemand` exposes cached live demand without polling. Frame subscriptions alone do not create demand or replay an old canvas. Zero-demand GPU retirement is a source integration responsibility, not behavior hidden inside the protocol.

Core already invalidates when a view becomes visible or a new frame is requested. Use demand notifications to suspend, resume, or retire the producer; fulfilling a request decreases demand and must not itself schedule another frame.

`subscribeFrames((frame, token) => { ... })` receives a **synchronous loan**. Copy `frame.canvas` to a real 2D destination inside that callback; do not retain either the canvas or record, schedule an asynchronous copy, or treat a ready snapshot as copied pixels. Validate current binding/generation and visible nonzero destination layout. Use actual frame raster dimensions for cover cropping. A resize/rebind/reset requests a new final frame; nonready state and copy failure clear local pixels/readiness.

## Independent packed-consumer preparation

From the repository, after the parent has built and packed real Core/Three artifacts:

```sh
node tests/parity/engine-smoke.mjs \
  --core /absolute/path/to/shadergradient-core.tgz \
  --three /absolute/path/to/shadergradient-three.tgz \
  --out /var/tmp/shadergradient-engine-consumer
```

Optional `--env-base-path URL` selects self-hosted HDR assets. The output directory must be empty and outside the workspace. Preparation copies content-addressed tarballs, writes a Vite/HTML/client application, pins Three 0.186.1, and uses a root Bun `overrides` entry to resolve transitive Core from the supplied tarball. There are no workspace source aliases. **It does not install, build, launch, open a browser, or run checks.** The parent separately installs/builds/serves that directory and records actual results.

The real client includes all 12 variant and 10 public preset choices; validated color/noise/transform/time/loop/range/reflection/wireframe edits; grain/blending and selected HDR/base controls; actual backend/environment/source status; synchronous selected-final-frame 2D loans; zero-demand retirement; explicit pending-frame cancellation and producer reset; initialization cancellation, awaited teardown/restart, and real owned GPUDevice/context-loss actions. Opaque checker geometry and colored objects make glass transmission inspectable.

For parent automation it exposes `window.engineSmoke` with `snapshot`, `edit`, `seek`, `selectVariant`, `selectPreset`, `requestFrame`, `cancelFrame`, `resetProducer`, `restart`, `teardown`, `lose`, and terminal `dispose`, plus live `source`, `material`, `renderer`, and `owner` accessors. Query parameters `backend=webgl2`, `preset=NAME`, `variant=SHADER:TYPE`, and `paused=1` select initial cases. Snapshots/counters describe observed client work; preparation asserts no rendering pass, parity tolerance, performance result, or hardware capability. Full acceptance still requires joined public exports, independent installation, and real dual-backend rendering/lifecycle evidence.

## License

MIT. Distributed `LICENSE` and `THIRD-PARTY-NOTICES` retain the applicable attribution and third-party notices.

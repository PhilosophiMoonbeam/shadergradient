# Rendering contract — parity/WebGPU integrated handoff revision 2

**API/ownership handoff accepted by `shadergradient-od5.1.8`, not rendered-feature acceptance.** Revision 2 incorporates the single DOM-free Core Source owner, generic canvas loans, public strong TSL node kinds, glass-plane topology, displaced lighting vectors and effective fog decisions. The parent verified actual packed Core/domain/Source behavior and strict public types, SSR import isolation, installed-package byte identities, and the selected published framework renderer seams before this handoff. Downstream writers use this exact revision and its public signatures; full SDK backend, hydration, rendering, failure and lifecycle acceptance remains with the owning implementation issues. Existing native behavior is the starting contract; the modern pipeline decisions here supersede the classic-renderer-only parts of [SVELTE-NATIVE-CONTRACT.md](./SVELTE-NATIVE-CONTRACT.md), not its public names or source protocol.

## 1. Package and entry boundaries

- `@shadergradient/core` contains immutable shader/assets/preset descriptors, pure settings/time, and the single neutral Source protocol. Source canvas loans use the DOM-free `SourceCanvas` width/height generic below; framework factories specialize it to `HTMLCanvasElement`. Shared plain `Dispose`/`GradientError` types also live here. No Three, framework, DOM runtime/types, renderer, loader, clock, scheduler, or browser-global access, including on import.
- `@shadergradient/three` is a **concrete Three 0.186.1 engine**, not an engine-independent renderer or scheduler. Imports use `three`, `three/webgpu`, `three/tsl`, and revision-matched `three/addons/*`. No private/deep dependency imports. Exactly one Three installation/identity in a rendering tree. It owns no framework scheduler and must not add an independent SDK loop. r186's existing NodeFrame/renderer animation driver is explicitly coordinated with framework scheduling as specified in section 4; nulling its callback is not a public RAF stop.
- `@shadergradient/svelte` preserves its native root exports: `ShaderGradientCanvas`, `ShaderGradient`, `ShaderGradientSource`, `ShaderGradientView`, `createGradientSource`, `presets`, `presetsArray`, and the existing public type names. Its owned root becomes WebGPU-first with common-WebGL2 fallback. Borrowed classic Threlte hosts remain supported through the union below.
- `@shadergradient/react/webgpu` and `@shadergradient/vue/webgpu` are **additive, separately built graphs**. Both export `ShaderGradientCanvas`, `ShaderGradient`, `ShaderGradientSource`, `ShaderGradientView`, `createGradientSource`, `useGradientCanvas`, `presets`, `presetsArray`, and the public types below. They do not re-export a legacy root barrel. Modern components accept actual native Fiber children/Tres slots, never a React bridge.
- Existing React/Vue root exports, Framer/Figma imports, and legacy sourceId compatibility remain separate. Neither root JS nor root declarations unconditionally import/re-export the modern entry or `@shadergradient/three`. Do not blanket-upgrade React 18/Fiber 8 or legacy Three consumers. Modern Three is exactly `0.186.1`; the selected seams are Threlte `8.6.1`, React 18/Fiber `8.18.0`, and current Vue `3.5.45`/Tres `5.10.1`/VueUse `15.0.0`. User-approved Vue ecosystem modernization supersedes the earlier Vue/Tres peer selections while preserving the classic rendering API and Three 0.180+ root.
- **Complete Vue consumer selection:** lower Vue `3.5.22`, current Vue `3.5.45`, Tres `5.10.1`, VueUse `15.0.0`, Node.js 22+. Modern SDK components use public `@tresjs/core/webgpu`, which registers native common-renderer children; the classic SDK root remains on the separate base entry. Real full-starter checking—not minimal SDK imports—qualifies the complete native declaration graph. Earlier Vue `3.5.0` full consumers failed newer `DefineComponent`/`ShallowRef` and directive types; [Vue 3.5.22 widens the directive argument](https://github.com/vuejs/core/commit/4b7170625d0bc93b26a3343aeda98850c1138f82). Preserve those original failures and narrowly scoped passing probes; never suppress declarations or relabel historical evidence as the current stack's acceptance.
- Cross-package consumers import implemented public package exports, not `../another-package/src`, unpublished subpaths, copied implementation wrappers, or private module shims. Intra-package relative imports are normal. Root `@shadergradient/three` is the public engine import surface; module filenames below are writer boundaries, not promised package subpath exports.

## 2. Core domain (`settings-types.ts`, `settings.ts`, `time.ts`)

Move the native domain types without changing their keys. Core's existing `ShaderName`, `GradientType`, `PresetName`, `EnvironmentPreset`, and `Toggle` remain the single declarations; reuse them, do not define competing nominal variants. The following are exact public exports from Core's root (existing asset exports remain unchanged):

```ts
interface MeshSettings {
  type: GradientType
  shader: ShaderName
  color1: string
  color2: string
  color3: string
  uSpeed: number
  uStrength: number
  uDensity: number
  uFrequency: number
  uAmplitude: number
  reflection: number
  wireframe: boolean
  positionX: number
  positionY: number
  positionZ: number
  rotationX: number
  rotationY: number
  rotationZ: number // degrees
}
interface TimeSettings {
  animate: Toggle
  uTime: number
  loop: Toggle
  loopDuration: number
  range: 'enabled' | 'disabled'
  rangeStart: number
  rangeEnd: number
}
interface CameraSettings {
  cAzimuthAngle: number
  cPolarAngle: number
  cDistance: number
  cameraZoom: number
  smoothTime: number
  enableTransition: boolean
  zoomOut: boolean
}
interface LightingSettings {
  lightType: '3d' | 'env'
  brightness: number
  envPreset: EnvironmentPreset
}
interface EffectsSettings {
  grain: Toggle
  grainBlending: number
  toggleAxis: boolean
}
interface QuerySettings {
  control?: 'props' | 'query'
  urlString?: string
}
type ResolvedExternalSettings = Readonly<MeshSettings & TimeSettings>
type ResolvedGradientSettings = Readonly<
  MeshSettings &
    TimeSettings &
    CameraSettings &
    LightingSettings &
    EffectsSettings
>
type GradientSettingsInput = Partial<
  MeshSettings &
    TimeSettings &
    CameraSettings &
    LightingSettings &
    EffectsSettings
> &
  QuerySettings
type ExternalSettingsInput = Partial<MeshSettings & TimeSettings> &
  QuerySettings

function resolveGradientSettings(
  input?: GradientSettingsInput
): ResolvedGradientSettings
function resolveExternalSettings(
  input?: ExternalSettingsInput
): ResolvedExternalSettings
function advanceElapsed(
  elapsed: number,
  delta: number,
  advancing: boolean
): number
function resolveTime(elapsed: number, settings: Readonly<TimeSettings>): number
```

### Settings semantics

The four existing native functions are extracted, not redesigned. Precedence is complete halo defaults < valid defined explicit props < valid **first decoded query entry**, with query applied only when `control === 'query'`. Undefined, unknown, empty/invalid query values preserve the preceding layer; false and zero survive. External projection recognizes mesh/time keys only, including in query mode. There is no new `preset` prop: spread `presets[name].props`; ignore tool metadata.

Defaults: halo's visual values (plane/defaults, animate on, uTime 0, speed .4, strength 4, density 1.3, frequency 5.5, amplitude 1, colors `#ff5005/#dbba95/#d0bce1`, reflection .1, wireframe false, position `(-1.4,0,0)`, rotation `(0,10,50)` degrees, camera azimuth180/polar90/distance3.6/zoom1, brightness1.2, lightType3d, envPresetcity, grainon); native additions loopoff/duration5, rangedisabled/start0/end40, smoothTime .05, enableTransition true, zoomOut false, grainBlending1, toggleAxis false.

Finite numeric settings retain any finite value, including zero/negative, without new clamping. Query numbers trim, require nonempty text, and use finite `Number(value)`. Explicit booleans must be booleans; query booleans are exactly `true`/`false`. Enums are case-sensitive. Color grammar is trimmed `#RGB`, `#RRGGBB`, decimal `rgb(r,g,b)` integer channels 0–255, or `hsl(h,s%,l%)` with finite signed/exponent-capable hue and finite saturation/lightness 0–100. No alpha, names, CSS variables, or browser color parser.

URL handling strips the first literal `#` fragment **before** finding `?`. Accept raw queries with optional `?`, or text after the first `?` in URL/path; URL/path without `?` supplies no settings. Bare `key=value&...` is accepted. Use `URLSearchParams` decoding (`+` becomes space; hash colors require `%23`); duplicate keys always use the first entry, even invalid/empty. No indexed-array or later-key rescue. Canvas/Source/View configuration, callbacks, mode, and tool metadata are not query settings.

### Time semantics

Initialize caller-owned raw elapsed from resolved `uTime`. Add only finite positive deltas while temporal work is permitted. Do not multiply elapsed by `uSpeed`; that remains a shader input. Pause/reduced-motion/inactive intervals never sample wall time or accumulate a catch-up delta. Explicit finite changed `uTime`, including negative, seeks immediately; an unchanged declarative value is not a seek. Color/variant/geometry/HDR/camera/loop/range changes do not reset raw elapsed. A fresh Canvas generation starts from the current declarative `uTime`.

`resolveTime` first applies valid enabled loop duration D: `((elapsed % D) + D) % D`. Otherwise apply valid enabled range width W=end−start: `start + ((elapsed % W) + W) % W`. This is **offset-origin**, not subtract-start modulo: start10/end20 maps elapsed0→10, elapsed10→10, elapsed−1→19. Invalid/equal/reversed/nonfinite intervals return unchanged elapsed. The numeric frame helpers allocate nothing, create no clocks, and write no UI/prop state.

Native Gradient exposes optional `onElapsedTimeUpdate(elapsedTime: number)` (`@elapsed-time-update` in Vue). This is a **clock-state notification, not a render-success receipt**. Read that Gradient's existing initialized raw clock after synchronizing its material, before loop/range projection and shader speed—not a second clock or the projected material uniform. Notify initially when a committed handler binds, then only when raw elapsed changes; a replacement handler receives the current raw value even when unchanged. No callbacks occur during SSR or survive retirement, unsupported initialization or superseded generations. Notifications add no work or render path: a foreign host may keep drawing while paused without an unchanged callback stream. Rendering qualification independently joins actual current native frames and material uniforms. Nested `Source.gradient` forwards this callback; Canvas, Source and View do not expose it as a top-level option. Preserve this raw value for resume; feeding projected material time back into `uTime` applies range/loop projection twice.

## 3. Engine types and lifecycle

Engine interfaces in this section are exported from `@shadergradient/three` when implemented. Shared neutral Source types/runtime live in **Core** `source-types.ts`/`source.ts`, with plain `Dispose`/`GradientError` in Core `protocol-types.ts`; the Engine imports those still-consumed common types rather than implementing them again. Other Engine contracts remain in `types.ts` and concrete renderer transition code remains in `lifecycle.ts`. No obsolete Engine Source factory/type facade survives the cutover. `Read<T>` means a live getter, not an initial prop snapshot.

```ts
type Dispose = () => void
type Read<T> = () => T
type BackendPreference = 'auto' | 'webgl2'
type RendererBackend = 'webgpu' | 'webgl2'
type GradientRenderer = WebGLRenderer | WebGPURenderer
type RendererBinding =
  | {
      readonly kind: 'classic'
      readonly renderer: WebGLRenderer
      readonly backend: 'webgl2'
    }
  | {
      readonly kind: 'common'
      readonly renderer: WebGPURenderer
      readonly backend: RendererBackend
    }

interface GradientError {
  code:
    | 'missing-context'
    | 'duplicate-managed'
    | 'duplicate-producer'
    | 'unsupported-webgl'
    | 'unsupported-renderer'
    | 'renderer'
    | 'context-lost'
    | 'environment'
    | 'copy'
    | 'source-disposed'
  message: string
  cause?: unknown
}
interface LifecycleToken {
  readonly generation: number
  readonly identity: symbol
}
type LifecycleStatus =
  | 'deferred'
  | 'initializing'
  | 'initialized'
  | 'ready'
  | 'lost'
  | 'retiring'
  | 'disposed'
  | 'error'
  | 'unsupported'
type LifecycleState = Readonly<
  | {
      status: 'deferred' | 'initializing'
      generation: number
      backend?: never
      error?: never
    }
  | {
      status: 'initialized' | 'ready'
      generation: number
      backend: RendererBackend
      error?: never
    }
  | {
      status: 'lost' | 'error' | 'unsupported'
      generation: number
      backend?: RendererBackend
      error: GradientError
    }
  | {
      status: 'retiring' | 'disposed'
      generation: number
      backend?: RendererBackend
      error?: never
    }
>
type RendererState = LifecycleState

type LifecycleEvent =
  | { type: 'initialize' }
  | { type: 'initialized'; token: LifecycleToken; backend: RendererBackend }
  | { type: 'frame'; token: LifecycleToken }
  | {
      type: 'fail'
      token: LifecycleToken
      error: GradientError
      unsupported?: boolean
    }
  | { type: 'lose'; token: LifecycleToken; error: GradientError }
  | { type: 'retire' }
  | { type: 'dispose'; token: LifecycleToken }
interface LifecycleHandle {
  readonly state: LifecycleState
  readonly token: LifecycleToken
  dispatch(event: LifecycleEvent): boolean
  subscribe(listener: (state: LifecycleState) => void): Dispose
}
function createLifecycle(): LifecycleHandle

interface FrameSize {
  readonly width: number // observed logical CSS width, not raster-corrected width
  readonly height: number // observed logical CSS height
  readonly dpr: number // actual selected DPR, not window.devicePixelRatio
  readonly bufferWidth: number
  readonly bufferHeight: number
}
interface ManagedSceneLease {
  readonly scene: Scene
  readonly owner: symbol
  readonly active: boolean
  release: Dispose
}
interface SceneContext {
  acquireManaged(owner: symbol): ManagedSceneLease
}
type EnvironmentState = Readonly<
  | { status: 'disabled' | 'loading' | 'ready'; error?: never }
  | { status: 'error'; error: GradientError }
>
```

`unsupported-webgl` is preserved for native compatibility and denotes unavailable WebGL2 fallback/forced backend. `unsupported-renderer` denotes an incompatible renderer/entry, not absent WebGPU alone. The actual backend is never inferred from requested preference, `navigator.gpu`, renderer constructor/class name, or Tres's `isWebGPU` class flag. `auto` is successful on either actual common backend; there is no new WebGPU-required toggle.

### Transition rules (`lifecycle.ts`)

Creation is deferred/generation0 with an immutable token and no browser access. Each transition installs a frozen snapshot before notification. Subscriptions immediately receive the current snapshot, unsubscribe idempotently, and stop dispatching an obsolete snapshot if a preceding listener synchronously changes state. No state snapshot churn for successive ready frames.

| Event                         | Allowed state and exact effect                                                                                                                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| initialize                    | Deferred only: increment generation, issue a new token, enter initializing.                                                                                                                              |
| initialized(token,backend)    | Current initializing token only; record the **post-init actual** backend; enter initialized, not ready.                                                                                                  |
| frame(token)                  | Current initialized/ready token only; enter ready on first successful selected final render; repeated ready is accepted without snapshot allocation/notification.                                        |
| fail(token,error,unsupported) | Current initializing/initialized/ready token only; enter unsupported if explicitly classified, otherwise error; increment generation/rotate token to revoke all old callbacks. Preserve a known backend. |
| lose(token,error)             | Current initialized/ready token only; enter lost, preserve actual backend, increment generation/rotate token. Old frames/init completions cannot revive it.                                              |
| retire                        | Any nonterminal state except retiring: immediately increment generation/rotate token, clear publication authority, enter retiring; repeated retire is a no-op.                                           |
| dispose(token)                | Current retiring token only, after owned asynchronous cleanup settles: enter terminal disposed.                                                                                                          |

Stale/invalid/terminal events return false and do nothing. An accepted event returns true even if a listener reentrantly supersedes it; callers must recheck captured token identity and current state after notification before doing work. Only `initialize`, `fail`, `lose`, and `retire` rotate tokens. Error/lost state remains observable while the owner stops work/releases underlying GPU resources; explicit retirement is allowed afterward. Recovery is a **new owner/generation**, not an old-token transition from error/lost back to ready. There is no retry timer or global lifecycle store.

## 4. Owned renderer (`renderer.ts`)

```ts
interface RendererOptions {
  backend?: BackendPreference // auto
  preserveDrawingBuffer?: boolean // false, compatibility option; see below
  powerPreference?: WebGLPowerPreference // default
  onState?: (state: RendererState) => void
  onError?: (error: GradientError) => void
}
interface RendererOwner {
  readonly state: RendererState
  readonly renderer: WebGPURenderer | undefined
  readonly backend: RendererBackend | undefined
  initialize(canvas: HTMLCanvasElement): Promise<WebGPURenderer | undefined>
  resize(size: FrameSize): void
  completeFrame(): boolean
  reportError(error: GradientError): void
  dispose(): Promise<void>
}
function createRendererOwner(options?: RendererOptions): RendererOwner
function getRendererBackend(
  renderer: WebGPURenderer
): RendererBackend | undefined
```

`createRendererOwner` is SSR/import/create safe: no DOM/GPU access or renderer construction until `initialize` is called with a real client canvas. One owner is one renderer generation. Concurrent initialize calls share one in-flight initialization and must use the identical canvas; mismatched canvas is a renderer error. Initialization after disposal resolves undefined; cancellation during init resolves undefined after retirement, never a late renderer. Real initialization failures report a typed error, transition, and reject the initialization promise; every adapter attaches rejection handling immediately. Cancellation is synchronous generation revocation by `dispose()`, whose shared promise awaits initialization settling and underlying retirement. A new generation uses a new owner, never reuses a disposed common renderer.

Within initialize, publish the constructed real instance through `owner.renderer` synchronously before awaiting init; that getter alone is not a usable/ready signal. This permits Tres's synchronous factory to return the real instance while owner/manager both observe the same initialization. The renderer writer installs the instance-local disposal gate **before** exposing the instance. Canvas adapters do not stack a second gate: framework renderer.dispose calls and Canvas owner.dispose converge on that one recorded underlying disposal promise. A constructor failure exposes no renderer; the factory must throw the real typed failure and observe the initialization rejection, never return a stand-in.

Construct `new WebGPURenderer({ canvas, forceWebGL: backend === 'webgl2', ...revisionSupportedOptions })`; do not pre-acquire `canvas.getContext('webgl2')`, because that can prevent WebGPU selection on the same canvas. Await `renderer.init()`, then require `renderer.initialized` and inspect `renderer.backend.isWebGPUBackend` / `isWebGLBackend`. `getRendererBackend` returns undefined before initialization/for an unknown backend; unknown initialized backend is an actionable renderer error, not a default success. `isWebGPURenderer` is only a renderer-family discriminator. Lack of an adapter in auto mode is not itself an error when the renderer genuinely initializes its common WebGL2 fallback.

`initialized` means usable engine initialization; `completeFrame()` is called **only by the adapter after its selected final render succeeded**. It transitions ready, never renders itself. No direct render may follow a grain render, and no construction/context/framework onReady callback can call it. Uncaptured backend errors and render exceptions revoke ready state; callbacks do not convert failures into success. A later failed async backend operation must revoke previously published readiness even if submission returned synchronously.

Capture/wrap the public `renderer.onDeviceLost` and `renderer.onError` callbacks before initialization. Preserve required original behavior with the correct renderer receiver (notably device-loss bookkeeping), then report the current-generation typed failure once; conditional restoration must not overwrite a newer callback. Owned fallback WebGL `webglcontextlost` uses the captured canvas, calls `preventDefault()`, stops owned work, and transitions lost/context-lost. Retain only what is needed to observe the **actual** `webglcontextrestored` event, then retire the old owner and create one fresh generation. Native WebGPU device loss is terminal for that owner; no pretend WebGL restoration event or silent automatic retry. Explicit remount/configuration/new demand may create a fresh owner. Error/unsupported/lost never claim ready or publish frames. Classify unsupported only from a real backend/capability initialization failure proving no supported selected path; unrelated construction/shader/runtime failures are renderer errors.

For the initialized WebGPU backend, also observe its real public `GPUDevice.lost` promise, including `reason === 'destroyed'`. r186's WebGPUBackend deliberately filters that reason before `renderer.onDeviceLost`; relying on the renderer callback alone misses an externally destroyed live device. Guard owner/generation/device identity and observe rejection. Revoke authority before normal owned disposal, so its expected device destruction cannot emit a spurious loss. This path was exercised through actual `GPUDevice.destroy()` in all four installed consumer seams; it is not a synthetic event.

Canvas is the only renderer-disposal authority. Threlte/Tres may invoke disposal during framework teardown: install an **instance-local idempotent disposal gate** forwarding to the captured bound original, recording a shared retirement promise; Canvas awaits that gate too. Never mutate a prototype. Revoke callbacks/publication first, stop only the owned framework loop, detach helpers, release owned scene resources, await in-flight initialization/final work, then await original common `renderer.dispose()` exactly once. All disposal rejections must be observed/reported without resurrecting a component or causing unhandled rejection. A helper, managed Gradient, Source, View, material factory, or external binding may never dispose/force-loss/stop a borrowed renderer. Fiber's delayed root teardown must not reach already-disposed scene objects or dispose the engine twice; see section 9.

On the pinned Three r186.1 peer, retirement also releases this renderer's local texture and render-target bindings before native disposal. A borrowed texture can outlive the Canvas; leave that texture and other renderers' bindings intact. The owner tracks bindings weakly when Three first registers them, not on each draw. An absent public `Texture.dispose` event is expected for a still-live shared texture.

Native Canvas retirement is component-scoped: retain every owned initialization/disposal attempt across canceled waiting generations and final unmount. Publish final `disposed` only after all owned attempts succeed, never merely after the latest owner finishes. A distinct Canvas may initialize while an older Canvas retires. Source tracks all nested Canvas acknowledgements independently from its synchronously revoked Core publication authority: retired A cannot overwrite live B, and final B completion cannot acknowledge unsettled A.

Cleanup failure is not terminal success. Each Canvas reports retained original cleanup errors only after its owned attempts settle; Source may expose nested diagnostics but delays root cleanup errors until final/idle retirement and every nested acknowledgement. Deliver the actual latest-current `retiring` snapshot first; preserve each original typed error once and never fabricate `disposed` on failure. Normal current render/HDR errors remain immediate. Consumer callback exceptions escape unchanged outside graphics/disposal classification, never as synthetic cleanup acknowledgements.

`preserveDrawingBuffer` and `powerPreference` stay in native public types. Pass options only where r186 supports them; neither is a WebGPU capability claim or a requirement for mirror copying. Changing either retains native renderer-recreation semantics. Backend preference changes also recreate. Do not invent unsupported modern context fields to promise classic semantics. SSR/first hydration always remain deferred and canvas-free.

### Canonical driver versus dependency housekeeping

Inspected r186 `Renderer.init()` starts its internal Animation, whose `start()` recurses requestAnimationFrame and updates NodeFrame/inspector even without an application callback. Public `renderer.setAnimationLoop(null)` changes only the callback; it **does not stop that RAF**. Public renderer disposal stops it. No private `_animation` access, global RAF shim, source patch, or claim of zero browser RAF while a live common renderer is paused is permitted.

The invariant is one canonical **framework/engine scene driver**, one framework scheduler, and one selected final render path, with no independent SDK/mirror loop. Native Threlte already sets the renderer animation callback to `scheduler.run(time)`, so the stock engine driver is its framework driver, not an extra rendering loop. Preserve that public path. React's owned modern root uses `frameloop='never'` and root-scoped public `advance` from that existing renderer callback, not Fiber's additional RAF. Native hooks still execute inside the real framework scheduler. Paused means no SDK temporal ticks, draws, or mirror copies without explicit demand; it does not mean Three/Threlte internal bookkeeping RAF vanishes. Source zero-demand retirement actually disposes its hidden renderer and therefore removes that internal work.

**User-approved Vue housekeeping exception:** Tres 5.9's native `useCreateRafLoop` retains its VueUse RAF for before/render/after hooks, alongside r186's internal NodeFrame RAF. Its public `advance()` marks pending frames; it is not a synchronous scheduler tick. The user explicitly selected this stock-Tres integration rather than a literal single-physical-RAF blocker. Preserve one native Tres scheduler and one selected final render path, with **no independent SDK or mirror RAF**. Paused SDK time, draws and copies stop except explicit invalidations. Measure and disclose dependency housekeeping separately; owned renderer disposal stops Three's driver. Never use private `_animation`, a global RAF shim, invented public APIs or copied native hooks. This exception is modern Vue only; the native Threlte/Fiber driver integrations above remain unchanged.

Published Tres **5.10.1** metadata, public `webgpu.d.ts`/UseRendererOptions, `webgpu.js`, and base `src-D_6lJnFs.js` retain useRafFn (lines392–414), pending-only advance (472–475), and the separate scheduler loop (514–516). A scoped upgrade alone does not remove housekeeping, so the selected floor remains 5.9.0. [Published package](https://unpkg.com/@tresjs/core@5.10.1/). Parent real installed 5.9.0 consumers rendered through the initialized common WebGL2 backend, cancelled delayed initialization without readiness, observed post-init rejection, received actual context-loss events, and retired their owned renderer once. These are seam proofs, not full modern adapter acceptance or hardware-WebGPU certification.

### Sizing and paused redraw

Adapters retain true CSS width/height for camera aspect and grain frequency. For positive CSS dimensions and finite positive effective DPR, raster edges are `max(1, floor(cssEdge * dpr))`. Source/View cap rules below apply first. Zero-size layout is not drawable, starts no temporal work, and cannot publish a frame; do not fabricate 1px visibility for a zero-size View.

Use r186 public size/DPR/viewport APIs only. Correct subpixel minimum edges consistently in default framebuffer, viewport, scissor if owned, and all pipeline targets; `setSize(cssWidth,cssHeight)` alone floors to zero and is insufficient. The owned renderer may use raster-corrected logical dimensions `bufferEdge / dpr` with `setDrawingBufferSize`, while the lifecycle's `FrameSize.width/height` and camera projection continue to use original CSS dimensions. Reconcile/correct after framework sizing and before any selected render. Keep canvas CSS layout unchanged. Report **actual** final canvas dimensions in CompletedFrame, not the request or renderer's uncorrected fractional size. Never patch a borrowed host's framebuffer sizing or output defaults. Grain scene targets must also be positive integer buffer edges, including `1024×512, maxDimension=1` and extreme aspect ratios.

Resize/DPR/FOV changes invalidate one explicit frame while paused/inactive/reduced-motion; no clock advancement, restart, extra RAF, or gratuitous renderer reconstruction. A paused View resize cancels its prior pending request and waits for a **new completed producer frame**, not an old retained canvas.

## 5. Materials, displacement and noise

### Stable CPU-facing material handle (`types.ts`, `material.ts`)

`IUniform<T>` below is the public structural `{ value: T }` contract; node graphs bind these stable slots using revision-supported TSL uniforms/references. Consumers do not need to know internal node representation. These are exact fields, including stable aliases for the existing scalar/vector color forms:

```ts
type RGBSlots = readonly [IUniform<number>, IUniform<number>, IUniform<number>]
interface GradientUniforms {
  uTime: IUniform<number>
  uLoadingTime: IUniform<number>
  uSpeed: IUniform<number>
  uNoiseDensity: IUniform<number>
  uNoiseStrength: IUniform<number>
  uFrequency: IUniform<number>
  uAmplitude: IUniform<number>
  uLoop: IUniform<number>
  uLoopDuration: IUniform<number>
  uC1r: IUniform<number>
  uC1g: IUniform<number>
  uC1b: IUniform<number>
  uC2r: IUniform<number>
  uC2g: IUniform<number>
  uC2b: IUniform<number>
  uC3r: IUniform<number>
  uC3g: IUniform<number>
  uC3b: IUniform<number>
  uColor1: IUniform<Vector3>
  uColor2: IUniform<Vector3>
  uColor3: IUniform<Vector3>
  uIntensity: IUniform<number>
  readonly scalarRGB: readonly [RGBSlots, RGBSlots, RGBSlots]
  readonly vectorRGB: readonly [
    IUniform<Vector3>,
    IUniform<Vector3>,
    IUniform<Vector3>
  ]
}
interface MaterialHandle {
  readonly material: MeshPhysicalNodeMaterial
  readonly uniforms: GradientUniforms
  update(settings: ResolvedExternalSettings): void
  dispose: Dispose
}
function createMaterial(settings: ResolvedExternalSettings): MaterialHandle
```

No open string index signature is required: it would conflict with the tuple aliases. `scalarRGB[0]` is exactly `[uC1r,uC1g,uC1b]`, and `vectorRGB[0] === uColor1`, etc.; no separate values that can diverge. Slot objects, alias tuples, vectors, graph nodes, and material identity are stable for one factory result. `material.userData` may expose these same slots for existing observation patterns, but is not a second mutable uniform store.

Factory owns exactly its material/graphs and any resources it itself allocates; not geometry, mesh, scene, renderer, environment, or scheduler. `dispose` is idempotent and releases owned resources once. Caller owns `(shader,type)` variant selection: it creates/replaces the handle only when that pair changes, transfers the **current resolved animation time** into the new `uTime` before the next render, then retires the previous material. `update` never selects/rebuilds a variant and never overwrites `uTime` after construction. Do not pass a mismatched variant to update. Reflection/wireframe/noise/colors/transform edits do not reconstruct material. Native classic factory implements the same structural uniforms/update/dispose contract with `MeshPhysicalMaterial`; it is local to native classic binding, not an engine fallback.

Initialize `uTime` from settings, `uLoadingTime=1`, speed/density/strength/frequency/amplitude from their corresponding settings, `uLoop=1` only for loopon and a finite positive period, `uLoopDuration=validPeriod ? period : 5`, `uIntensity=.5`. `update` maps `uDensity→uNoiseDensity`, `uStrength→uNoiseStrength`, maintains loop slots, colors, wireframe, and roughness `1-reflection`. Do not mutate elapsed while synchronizing any of them. Degrees-to-radians conversion belongs to mesh transform synchronization, never Core.

Scalar RGB channels deliberately preserve native canonical numeric color behavior: parse with the deterministic Core grammar into reusable color scratch space, avoiding automatic sRGB decoding of authored scalar channels. Non-glass vectorRGB has identical numeric channels. Glass vectorRGB is the corresponding sRGB-to-linear conversion for physical tint; scalar aliases still hold authored channels. Thus scalar/vector forms have a documented color-space relationship, not accidentally inconsistent copies. Each owned modern renderer uses `LinearSRGBColorSpace` and `NoToneMapping`, matching the native comparison recipe; one final output stage owns conversion. Borrowed hosts retain their own output settings. No shader-family-local extra gamma/tone pass, global `ColorManagement`/ShaderChunk mutation, or accidental double conversion. A different display policy requires a separate evidenced recipe change, not adapter-specific improvisation.

### Graph handoffs (`noise.ts`, `displacement.ts`, `color.ts`, `matte.ts`, `glass.ts`)

These signatures are module-level named exports; final engine barrel exports them as listed in section 11. All graph/type declarations live in `types.ts`. Public `three/webgpu` typed `Node` expressions define the handoffs; public `three/tsl` builders produce them. Do not constrain expressions to one constructor overload's `VarNode` implementation: real references, attributes, uniforms and arithmetic must remain assignable without casts or extra graph wrappers. **One final-factory-owned `createGradientNodes(settings)` creates the CPU uniform container and every corresponding node reference.** All producers/consumers receive that same `GradientNodes`; they do not initialize their own uniforms, mutate settings, clone slots, or depend on another writer's material.ts implementation. This permits disjoint graph implementations after the type handoff is accepted.

```ts
type FloatNode = Node<'float'>
type Vec2Node = Node<'vec2'>
type Vec3Node = Node<'vec3'>
type MaterialVariant = Readonly<Pick<MeshSettings, 'shader' | 'type'>>
type MatteVariant = Readonly<{
  shader: Exclude<ShaderName, 'glass'>
  type: GradientType
}>
type GlassVariant = Readonly<{ shader: 'glass'; type: GradientType }>
interface GradientNodes {
  readonly uniforms: GradientUniforms
  readonly uTime: FloatNode
  readonly uLoadingTime: FloatNode
  readonly uSpeed: FloatNode
  readonly uNoiseDensity: FloatNode
  readonly uNoiseStrength: FloatNode
  readonly uFrequency: FloatNode
  readonly uAmplitude: FloatNode
  readonly uLoop: FloatNode
  readonly uLoopDuration: FloatNode
  readonly uIntensity: FloatNode
  readonly scalarRGB: readonly [Vec3Node, Vec3Node, Vec3Node]
  readonly vectorRGB: readonly [Vec3Node, Vec3Node, Vec3Node]
}
// material.ts, final assembly writer only:
function createGradientNodes(settings: ResolvedExternalSettings): GradientNodes

// noise.ts: scalar canonical classic/periodic Perlin and canonical rotations
function cnoise(position: Vec3Node): FloatNode
function pnoise(position: Vec3Node, repeat: Vec3Node): FloatNode
function rotateX(position: Vec3Node, angle: FloatNode): Vec3Node
function rotateY(position: Vec3Node, angle: FloatNode): Vec3Node
function rotateZ(position: Vec3Node, angle: FloatNode): Vec3Node

// displacement.ts: built once for the selected variant and shared node container
interface GradientDeformation {
  readonly positionNode: Vec3Node // local deformed vertex position
  readonly normalNode: Vec3Node // finite normalized VIEW-space lighting normal
  readonly position: Vec3Node // local vPos-compatible fragment varying
  readonly normal: Vec3Node // local deformed-normal fragment varying
  readonly displacement: FloatNode // canonical scalar varying
  readonly distortion: FloatNode // canonical vDistort-compatible varying
}
function createDisplacement(
  variant: MaterialVariant,
  nodes: GradientNodes
): GradientDeformation

// color.ts: defaults/positionMix/cosmic; no lighting/output transform here
function createColorNode(
  variant: MatteVariant,
  nodes: GradientNodes,
  deformation: GradientDeformation
): Vec3Node

// matte.ts: configures defaults/positionMix/cosmic, without material ownership
function configureMatte(
  material: MeshPhysicalNodeMaterial,
  variant: MatteVariant,
  nodes: GradientNodes,
  deformation: GradientDeformation
): void

// glass.ts: configures, does not own/dispose the supplied physical node material
function configureGlass(
  material: MeshPhysicalNodeMaterial,
  variant: GlassVariant,
  nodes: GradientNodes,
  deformation: GradientDeformation
): void
```

The final assembly writer alone owns `material.ts`: create GradientNodes once, create the MeshPhysicalNodeMaterial once, createDisplacement once, then call exactly one configureMatte/configureGlass. Nodes bind the stable CPU slots through public TSL uniform/reference APIs and never capture initial numbers as constants. The same central factory owns color parsing/CPU-slot initialization and subsequent CPU uniform update logic; graph writers only read the nodes. `configureMatte` assigns displacement/normal/color slots and matte physical defaults; `configureGlass` assigns displacement/normal/tint and glass physical defaults. Neither allocates another material/uniform container, chooses a renderer, disposes borrowed inputs, or writes final factory files. All references from graph modules to shared interfaces are type-only imports from types.ts, never runtime imports from material.ts; no graph/factory cycle.

Port actual Core GLSL formulas, not similarly named library noise or aesthetic approximations. Internal vector-noise/hash/fbm helpers preserve canonical constants and evaluation order; they need not become additional public interfaces. All portable shader math uses TSL `Fn` graphs, no `glslFn`, `wgslFn`, `onBeforeCompile`, ShaderMaterial, copied Three shader chunks, or per-frame graph construction. Normals must match displacement and coordinate spaces, with finite behavior at poles/zero gradients and correct double-sided lighting. Never feed a local normal to a view-space material slot.

**Explicit modern optical correction (M1.6, 2026-11-10):** the seven lit non-glass canonical vertices derive `vViewPosition` from undeformed `position`, despite projecting the deformed vertex. Modern node materials deliberately use the physically consistent displaced view position/direction together with the displaced, view-space-correct normal. Correcting the normal affects broad diffuse/HDR illumination as well as specular response; correcting the view direction also changes the cosmic-sphere rim input. Preserve canonical noise, palette, displacement, varying interpolation and time; do not promise identical legacy lit pixels or replace the stock public physical-node vertex path solely to emulate the old inconsistent eye vector or normal. Every modern adapter shares this correction; legacy React/Vue roots and Core GLSL assets remain unchanged. A same-camera/time/HDR normal intervention can establish lighting causality, but does not by itself qualify normal accuracy, grain/output conversion or final cross-framework appearance. Independent source adjudication and actual modern cross-framework output acceptance remain distinct.

For the `defaults` and `positionMix` sphere normals, compute each neighboring latitude as a signed relative angle from the authored center UV. Subtracting displaced positions separated by `0.001` makes a new, independently approximated absolute `asin` inconsistent with the center and magnifies platform error. The relative angle leaves visible displacement and phase unchanged and remains defined at either pole.

Preserve canonical effective fog ordering: only defaults/sphere and positionMix/sphere among matte variants apply scene fog after their final color assignment. Disable material fog for defaults/plane, defaults/waterPlane, both planar positionMix variants and all cosmic variants; their original output is unfogged (the five lit assets overwrite an earlier fog result). Glass retains its physical fog path. Never mutate the host's scene fog to enforce this material policy. Verify with actual fogged output, not property/source-text assertions.

Geometry remains adapter-owned and canonical: matte plane `PlaneGeometry(10,10,1,192)`, **glass plane** `PlaneGeometry(10,10,192,192)`, sphere `IcosahedronGeometry(1,64)`, waterPlane `PlaneGeometry(10,10,192,192)`. The glass-plane exception matches all existing framework geometry factories and resolves the two-dimensional waves; the earlier unconditional plane rule was a contract transcription error, not an intentional optical change. Crossing the glass boundary on a plane therefore replaces geometry as well as material. All four shader families × all three geometries are required. Geometry replacement does not reset time, mesh identity, camera, environment, or another Gradient. Owned geometry/material disposal must not race framework automatic disposal; designate one disposer and disable automatic disposal for manually owned primitives where required.

All modern variants use `MeshPhysicalNodeMaterial`. Non-glass: DoubleSide, metalness .2, roughness `1-reflection`. Glass: DoubleSide, metalness0, opaque classification (`transparent=false`, opacity1), transmission1, thickness .6, ior1.5, roughness `1-reflection`, with canonical glass displacement/normal/tint and stable uIntensity .5. Transmission must refract actual opaque scene content through Three's physical node path and reflect selected HDR, not mix a background screenshot or claim transparency from a class name. No new glass-specific public controls. configureMatte/configureGlass mutate only the supplied owned material once; they do not render, acquire HDR, take a scene lease, or dispose it. The final shared factory alone selects one configurator and owns cleanup.

## 6. Selected grain rendering (`grain.ts`)

```ts
interface GrainInput {
  readonly renderer: WebGPURenderer
  readonly lease: ManagedSceneLease
  readonly camera: Read<Camera>
  readonly size: Read<FrameSize>
  readonly settings: Read<
    Pick<ResolvedGradientSettings, 'grain' | 'grainBlending'>
  >
}
interface GrainHandle {
  update(): void
  render(delta: number): void
  dispose: Dispose
}
function createGrain(input: GrainInput): GrainHandle
```

This is an explicit lease on **renderer + scene + live camera + live size**, not a material-only pseudo-effect. It owns its RenderPipeline, scene pass, effect uniforms/nodes and targets, never the renderer/camera/scene/managed lease. Adapter synchronizes `update()` on relevant settings/size/camera changes and installs `render` through the single lifecycle replacement lease. No second task/RAF/clock or renderer setAnimationLoop from this helper.

Use r186 RenderPipeline/TSL equivalent of Core Halftone, preserving canonical deterministic spatial noise and CSS-pixel grain frequency. Stable blending/width/height slots change in place; time is not an implicit TSL timer. Use CSS dimensions for frequency and exact positive integer buffer dimensions for targets. Live camera changes must update scene-pass camera without retaining an obsolete camera. `grain='off'` bypass selects exactly one direct renderer scene render; `grain='on'` selects exactly one scene-pass/pipeline final render, with no trailing raw scene render. Internal physical transmission work does not count as a duplicate adapter scene render.

**Explicit modern alpha correction (M2.5, 2026-11-13):** preserve the sampled scene alpha unchanged through grain, independently of RGB values and blending strength. Core's legacy Halftone asset infers alpha from nonzero RGB channels; that inherited rule erases black physical glass with valid fractional transmittance and makes colored fractional-alpha pixels opaque. Modern grain retains the canonical RGB dot, masking and blend math, but returns the actual input alpha for every pixel, including opaque black. This correction is shared by all modern adapters; legacy Core GLSL and classic roots remain unchanged.

Qualify it through genuine public Source frame loans with held native time, fresh same-generation selected output, exact restored-direct RGBA, and unchanged exact View crop checks. In common WebGL2, a direct draw writes UNORM8; the grain draw samples an RGBA16F scene target before the same final byte conversion. Near a byte rounding boundary, direct alpha can differ from the correctly preserved sampled alpha. Require exact final alpha bytes after quantizing the native grain input, not a tolerance on direct-versus-grain bytes. Retain the direct comparison as diagnostic evidence.

RenderPipeline has its single final output conversion; do not also add an OutputPass or family-local display conversion. Its r186 output/target sizing behavior must be honored, not a guessed composer API. Dispose scene/effect nodes and their owned targets according to actual ownership before pipeline disposal; do not separately double-dispose targets owned by pass nodes. Dispose idempotently after replacement lease removal. Classic native hosts retain revision-matched local EffectComposer implementation, never mix it into the common renderer.

Successful synchronous final submission, current health/generation, and real nonzero output are prerequisites for completion publication. If real WebGPU canvas copy requires an awaited preparation barrier, keep that work inside the **same selected frame**, guard its generation, retain no borrowed frame outside callback, and notify only after actual readable output. This document does not claim such timing has been browser-proven. If the exact r186 public path cannot supply correct final-frame borrowing without another loop or retained canvas, that is a parent compatibility blocker, not permission for fake readiness, an unprocessed copy, or silent partial parity.

## 7. Selected HDR (`environment.ts`)

```ts
interface EnvironmentInput {
  readonly lease: ManagedSceneLease
  readonly lifecycle?: Pick<
    CanvasLifecycleContext,
    'binding' | 'rendererOwnership' | 'rendererState'
  >
  invalidate(): void
  onState?: (state: EnvironmentState) => void
  onError?: (error: GradientError) => void
}
interface EnvironmentHandle {
  readonly ambient: AmbientLight
  readonly state: EnvironmentState
  update(settings: Readonly<LightingSettings>, envBasePath?: string): void
  dispose: Dispose
}
function createEnvironment(input: EnvironmentInput): EnvironmentHandle
```

No framework effects in this module. Adapter calls update reactively, forwarding current callbacks through stable closures. Initial state is disabled until first update; adapter performs initial update before any publishable render. It attaches/removes only its own ambient light under its active managed lease.

Acquire only `environmentManifest[envPreset]`: city.hdr/dawn.hdr/lobby.hdr through r186 `HDRLoader` from `three/addons/loaders/HDRLoader.js`. Default is Core `defaultEnvBasePath`; normalize trailing slashes to one, preserve relative URLs, and do not consult window.location. No global cache, retries, browser-URL mutation, or unrelated preload. `3d`: state disabled and ambient `brightness * Math.PI`. Env loading/error: ambient .4. Only current decoded/installed selected HDR yields state ready and ambient0. Brightness-only edits do not reload HDR.

Every selection/base-path/lightType/lease change synchronously invalidates old request authority before callbacks can publish; callbacks compare generation **and live selection/lease**. Retain ownership of the loader's immediate DataTexture placeholder as well as the eventual loaded texture. Pending old requests may settle later: dispose their eventual owned resource exactly once on success/failure; never install it, emit old state/errors, invalidate a newer lease, or abort a coalesced loader request belonging to a host. Observe synchronous loader throws, HTTP/decode failure, and late results. No unhandled async error.

On current success set EquirectangularReflectionMapping, capture the then-current borrowed environment, and install the owned texture. Before replacing/releasing it, restore the captured environment **only if** `scene.environment === ownedTexture`; if a host installed another environment, leave it untouched. Dispose only owned textures, not borrowed host environment or renderer-managed PMREM internals. Remove the owned ambient and revoke callbacks before managed lease release. No ambient/HDR resource may outlive a failed initial managed subtree.

An owned common Canvas or Source prepares the selected HDR in Three's native PMREM cache before its first use. Preparation uses the same decoded texture and the default render target, without another draw of the scene. This prevents the pinned Three generator from retaining the grain pass's old target and does not alter a borrowed renderer's state. The cached result still follows the lifetime of the decoded HDR.

A normal Canvas can complete an output while selected HDR is loading; this is not HDR/source readiness. Source requires environment disabled/ready **and a fresh final frame after that transition**. Loading immediately clears source readiness/pixels. Failure sets the typed environment error and suppresses publication, even if ambient fallback renders. Changing color does not clear an HDR failure. A real lightType/preset/base-path transition may clear only the previous environment error; it cannot clear renderer/context loss. HDR success after renderer failure never revives source ready.

## 8. Shared explicit source protocol (Core `source-types.ts`, `source.ts`)

All existing native/framework names and methods survive. The **only behavioral protocol addition** is `subscribeDemand`; framework reactivity is a thin subscription specialization, not a second source implementation. Core is the sole neutral public owner: a preserved legacy Vue root must not import the r186 Engine merely to share Source state. Core declarations remain usable with strict ES2021 and no DOM ambient types. Renderer `createLifecycle` stays in Engine: Source has no runtime dependency on it.

```ts
type SourceState = Readonly<
  | {
      status: 'absent' | 'loading' | 'ready' | 'disposed'
      generation: number
      error?: never
    }
  | { status: 'error'; generation: number; error: GradientError }
>
interface SourceDemand {
  readonly visibleViews: number
  readonly pendingFrames: number
}
interface ProducerToken {
  readonly generation: number
  readonly identity: symbol
}
interface SourceCanvas {
  readonly width: number
  readonly height: number
}
interface CompletedFrame<Canvas extends SourceCanvas = SourceCanvas> {
  readonly canvas: Canvas
  readonly width: number
  readonly height: number
  readonly sequence: number
}
interface FrameLease {
  release: Dispose
}
interface SourceViewLease {
  setVisible(visible: boolean): void
  release: Dispose
}
interface SourceProducer {
  invalidate(): void
  onDemandChange(demand: SourceDemand): void
}
interface GradientSourceHandle<Canvas extends SourceCanvas = SourceCanvas> {
  readonly state: SourceState
  readonly demand: SourceDemand
  subscribe(listener: (state: SourceState) => void): Dispose
  subscribeDemand(listener: (demand: SourceDemand) => void): Dispose
  subscribeFrames(
    listener: (frame: CompletedFrame<Canvas>, token: ProducerToken) => void
  ): Dispose
  resetProducer(token: ProducerToken): ProducerToken | undefined
  attachProducer(producer: SourceProducer): ProducerToken
  setProducerState(
    token: ProducerToken,
    state: { status: 'loading' } | { status: 'error'; error: GradientError }
  ): boolean
  publishFrame(token: ProducerToken, frame: CompletedFrame<Canvas>): boolean
  detachProducer(token: ProducerToken): void
  attachView(visible: boolean): SourceViewLease
  requestFrame(): FrameLease
  dispose(): void
}
interface GradientSourceOptions {
  label?: string
}
function createGradientSource<Canvas extends SourceCanvas = SourceCanvas>(
  options?: GradientSourceOptions
): GradientSourceHandle<Canvas>
```

Each DOM framework's public types specialize Core without introducing another protocol:

```ts
type GradientSourceHandle =
  import('@shadergradient/core').GradientSourceHandle<HTMLCanvasElement>
type CompletedFrame =
  import('@shadergradient/core').CompletedFrame<HTMLCanvasElement>
function createGradientSource(
  options?: GradientSourceOptions
): GradientSourceHandle
```

The following adapter options use these specialized names. Engine final-render callbacks explicitly use Core `CompletedFrame<HTMLCanvasElement>`. Core itself never names a browser canvas class.

Ordinary TypeScript, no framework imports, DOM access at import/create, browser-only constructor checks, renderer state, or mutable global registries. State/demand getters expose immutable cached snapshots; snapshots change only on actual lifecycle/count transitions, never every frame. `CompletedFrame` is intentionally **not frozen persistent state**: producer reuses one internal record, updates its integer actual buffer dimensions/monotonic sequence, and lends its readonly view synchronously. Callers must not retain the record **or canvas**, queue asynchronous copying, or read it on a later resize. No per-frame arrays/records/vectors/colors/UI snapshots.

| Method                      | Exact behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| create                      | absent generation0; demand0/0; label is diagnostic, never rendezvous identity.                                                                                                                                                                                                                                                                                                                                                                                                        |
| subscribe / subscribeDemand | Immediately deliver current immutable snapshot, including terminal snapshot; return idempotent unsubscribe. Reentrant state/demand changes stop obsolete-snapshot delivery.                                                                                                                                                                                                                                                                                                           |
| subscribeFrames             | Future completed publications only; no old-buffer replay and no demand by subscription alone. After terminal disposal returns no-op.                                                                                                                                                                                                                                                                                                                                                  |
| attachProducer              | Throw Error with GradientError fields duplicate-producer/source-disposed when appropriate, leaving incumbent untouched. Otherwise increment generation, reserve producer identity, loading, return fresh token. Synchronously deliver current demand once; retained pre-producer requests invalidate once if still current. Recheck after every user callback; returning a now-stale token never authorizes caller work.                                                              |
| resetProducer               | Current token by object identity and generation only: increment generation, new token, loading, retain exclusive producer reservation/callbacks/demand. Stale/disposed returns undefined.                                                                                                                                                                                                                                                                                             |
| setProducerState            | Current token only; loading clears error/readiness, error retains provided typed error. Return false if stale/disposed, otherwise true.                                                                                                                                                                                                                                                                                                                                               |
| publishFrame                | Require current token/live producer, finite positive integer actual dimensions equal to canvas.width/height. Invalid/stale returns false. Mark ready before dispatch; capture frame-listener and pending-request boundaries **before** readiness callbacks. Before every callback and fulfillment recheck current token and ready snapshot. Reentrant detach/reset/error/dispose stops remaining old-frame delivery. Accepted publication returns true even if a callback revokes it. |
| requestFrame                | Retain a cancelable pending request even before producer attachment. Increment demand, invalidate current producer once if request still pending/current after callbacks. Fulfill only requests pending at publication start; a request created in readiness/frame/demand dispatch requires a later frame. Release after fulfill/cancel is no-op.                                                                                                                                     |
| attachView                  | Own one visibility lease. Becoming visible adds one count and invalidates current producer once, including paused producer; hidden/removal decrements once. Released/disposed lease cannot resurrect demand.                                                                                                                                                                                                                                                                          |
| detachProducer              | Current token only: increment generation, absent, clear producer authority. Retain views and unfulfilled requests for a later producer. Stale calls no-op.                                                                                                                                                                                                                                                                                                                            |
| dispose                     | Synchronously revoke/increment generation; terminal disposed; clear producer, requests and frame listeners; zero demand, notify, then clear listeners. Reentrant old operations cannot resurrect it. Future attachProducer/attachView/requestFrame throw source-disposed. Other handles unaffected.                                                                                                                                                                                   |

Callback lists use stable subscriptions with reentrancy checks, not per-frame snapshot copies. A producer callback may detach/reset/dispose or create demand synchronously; an old callback must not invalidate or mutate a replacement producer. New subscriptions created in a publication do not receive that publication. Listener exceptions propagate synchronously; stop the current dispatch and leave unseen frame requests pending rather than invent successful delivery. Terminal disposal still clears requests/listeners in finally. For setup operations that cannot return their newly acquired token/lease because their own immediate callback throws, roll back only that still-current reservation/request/view before rethrowing; never touch a reentrant replacement. subscribe/subscribeDemand remove their just-added subscription if initial delivery throws. An ordinary later listener throw is not an automatic renderer/source error or authority to detach someone else's producer.

### Framework source integration

Svelte `source.svelte.ts` wraps the shared factory and bridges state/demand subscriptions into `$state.raw` or `createSubscriber`-based getters. This is **necessary native reactivity**: a plain shared getter does not become rune-tracked automatically. Delegate every protocol method to the same underlying handle, preserve token identities, wire dispose/unsubscribe idempotently, and retain terminal getter values. Do not port the shared state machine into another rune class. Caller-created shared plain handles must still work in native components through component subscriptions.

React uses actual subscriptions (`useSyncExternalStore` or equivalent identity-safe hook); Vue uses shallow snapshots/subscriptions, never deep-proxies Three/frame/token objects. React StrictMode effect teardown/remount releases only that component's producer/view subscriptions, not caller handle disposal. Handles are per call/request; no global IDs/Map/WeakMap source registry. Native wrapper and React/Vue factory exports all satisfy this exact structural interface.

### Source allocation and View copying

A mounted Source reserves its producer token even with zero demand. No visible views **and** no pending frame leases means no hidden GPU Canvas: remove frame/environment subscriptions, rotate producer token **before** retiring the Canvas, retain reservation and small subscriptions. Initially zero-demand Source never initializes a renderer. New demand creates a fresh Canvas with lazyLoad forced false and active iff visibleViews>0; pending one-shot demand draws while active=false without advancing time. After fulfilling the last one-shot request, retire again. Reentrant demand during retirement must not be lost or revive an old generation. Source rebind/unmount detaches its current token before renderer cleanup; never dispose caller handle.

Source defaults CSS width/height1024; finite positive inputs round to at least1, invalid→1024. Source/View density defaults1; finite positive requested values clamp `[.25,2]`. maxDimension defaults2048; finite positive rounded integer clamps `[1,4096]`. Effective DPR is `min(requestedDensity, maxDimension/cssWidth, maxDimension/cssHeight)` and may fall below .25 due to edge cap. Each positive raster edge is then at least1. Source wrapper is hidden/decorative/noninteractive with genuine nonzero offscreen layout, not display:none/intersection gating. Canvas config cannot override source layout/children/fallback/active/density; lazyLoad is forced false. Dimension/DPR edits resize in place, not gratuitously recreate.

Source observes the lifecycle's selected final-frame and environment subscriptions. Publish only current healthy generation, environment disabled/ready, and actual final output **after** grain/HDR state synchronization. Source's Canvas/Gradient callbacks still receive each current error once; Source also routes it to its current onError and shared state. Remove subscriptions before token rotation/detach. No canvas lookup, ID selector, getContext(webgl2) probe, Source-owned loop, or fake frame when demand mounts a Canvas.

View owns wrapper + 2D canvas + visibility/size observers only. No camera/controls/renderer/grain. Zero layout means no visible demand. Intersection defaults threshold0/rootMargin0px; absent observer means visible. ResizeObserver fallback measures once and listens to owned window resize (not arbitrary layout polling). Hidden Views do not copy. On mount/reentry/rebind/CSS/DPR resize, cancel old request, clear local copied-ready, request one fresh frame, and wait for synchronous subscription. Source state nonready/rebind/dispose clears pixels immediately. A ready handle alone is not a copied-ready View.

During frame callback validate current bound handle, ready source state, `token.generation === source.state.generation`, visible nonzero current layout, and current request/producer generation. The shared publisher has already checked token object identity; View must not invent a private token lookup or retain a canvas to validate it later. Center cover crop with actual raster sourceW/H and bounded destinationW/H: `scale=max(destW/sourceW,destH/sourceH)`; source rect `((sourceW-destW/scale)/2, (sourceH-destH/scale)/2, destW/scale, destH/scale)`; draw synchronously to entire destination. A copy exception clears pixels, reports current copy error, and never marks local copied-ready. View fallback remains visible until a valid fresh copy, using the real handle snapshot (no fabricated source state). Retain no canvas/frame for later copying.

## 9. Adapter lifecycle and exact public props

The adapter owns framework scheduling, DOM/observers, motion/lazy behavior, and scene exclusion. The engine owns renderer-specific resources only. Public types below are exported by each modern entry and native root; framework composition types are defined in that adapter, not imported into Core/Three.

```ts
interface GradientCallbacks {
  onError?: (error: GradientError) => void
}
type CameraUpdate = {
  cAzimuthAngle: number
  cPolarAngle: number
} & (
  | { cDistance: number; cameraZoom?: never }
  | { cameraZoom: number; cDistance?: never }
  | { cDistance?: never; cameraZoom?: never }
)
type ManagedGradientProps = GradientSettingsInput &
  GradientCallbacks & {
    mode?: 'managed'
    onCameraUpdate?: (update: CameraUpdate) => void
    onElapsedTimeUpdate?: (elapsedTime: number) => void
  }
type ExternalGradientProps = ExternalSettingsInput &
  GradientCallbacks & {
    mode: 'external'
    onElapsedTimeUpdate?: (elapsedTime: number) => void
    onCameraUpdate?: never
  } & {
    [K in keyof (CameraSettings & LightingSettings & EffectsSettings)]?: never
  }
type ShaderGradientProps = ManagedGradientProps | ExternalGradientProps

type CanvasFallbackState =
  | { status: 'deferred'; error?: never }
  | { status: 'loading'; error?: never }
  | { status: 'unsupported'; error: GradientError }
  | { status: 'error'; error: GradientError }
interface CanvasOptions extends GradientCallbacks {
  backend?: BackendPreference
  onRendererState?: (state: RendererState) => void
  pixelDensity?: number
  fov?: number
  pointerEvents?: 'none' | 'auto'
  envBasePath?: string
  respectReducedMotion?: boolean
  active?: boolean
  lazyLoad?: boolean
  threshold?: number
  rootMargin?: string
  preserveDrawingBuffer?: boolean
  powerPreference?: WebGLPowerPreference
}
interface SourceOptions extends GradientCallbacks {
  source: GradientSourceHandle
  gradient?: ManagedGradientProps
  canvas?: Omit<CanvasOptions, 'active' | 'pixelDensity'>
  width?: number
  height?: number
  pixelDensity?: number
  maxDimension?: number
}
interface ViewOptions extends GradientCallbacks {
  source: GradientSourceHandle
  pixelDensity?: number
  maxDimension?: number
  threshold?: number
  rootMargin?: string
}
```

`CanvasOptions`, `SourceOptions`, and `ViewOptions` are public shared-shape names defined/exported in adapter types; existing `ShaderGradient*Props` are preserved. `onRendererState` describes a genuine current owner, not a request echo or an ownerless deferred placeholder. Deliver the real owner's initial deferred state and actual transition snapshots (initialized with inspected backend, ready only after final output, lost/error/retiring/disposed when applicable), not every frame. Internal deferred fallback/SSR HTML does not require a fabricated callback. Read committed callback replacement live and capture it for genuine post-unmount retirement; speculative renders cannot replace committed handlers or scene content. No new feature/preset/glass/debug/seek/scheduler controls are introduced. `onError` delivery is independent of state delivery, not a success signal.

### Svelte snippets — preserve names and composition

```ts
type WrapperAttributes = Omit<HTMLAttributes<HTMLDivElement>, 'children'>
type ShaderGradientCanvasProps = WrapperAttributes &
  CanvasOptions & {
    children?: Snippet
    fallback?: Snippet<[state: CanvasFallbackState]>
  }
type ShaderGradientSourceProps = WrapperAttributes &
  SourceOptions & {
    children?: Snippet
    fallback?: Snippet<[state: SourceState]>
  }
type ShaderGradientViewProps = WrapperAttributes &
  ViewOptions & {
    fallback?: Snippet<[state: SourceState]>
  }
```

Gradient has no DOM wrapper/children; Canvas/Source scene snippets execute only under the real initialized Threlte context. View has no scene snippet. Wrapper attributes/class/style/listeners remain on the div; `aria-hidden=true` default is consumer-overridable. Maintain Svelte 5.40 floor and getter/setter `createContext` pair; do not require newer tuple APIs/experimental async Svelte compilation.

Native internal exact additions/replacements:

```ts
type GradientMaterial = MeshPhysicalMaterial | MeshPhysicalNodeMaterial
interface MeshHandle {
  readonly mesh: Mesh<BufferGeometry, GradientMaterial>
  readonly material: GradientMaterial
  readonly uniforms: GradientUniforms
  readonly uTime: IUniform<number>
}
interface CanvasSceneProps {
  children?: Snippet
  onReady?: (lifecycle: CanvasLifecycleContext) => void
}
interface SceneRootProps extends CanvasSceneProps {
  canvas: HTMLCanvasElement
  dom: HTMLDivElement
  renderer: WebGPURenderer
  lifecycle: CanvasLifecycleContext
}
```

`types.ts` retains existing native helper type names and adapts renderer/material fields to the union. Mesh/material/uniform getters follow variant replacements; animation always reads the current getter, including while paused. `CanvasScene.svelte` is the existing below-context bridge and does not initialize another context or scheduler. New internal `SceneRoot.svelte` is mounted **only after guarded awaited renderer init**; synchronously call public `createThrelteContext(() => ({ canvas, dom, createRenderer: () => renderer, renderMode: 'on-demand', colorSpace: LinearSRGBColorSpace, toneMapping: NoToneMapping, dpr: lifecycle.size.dpr }))` in component setup, then render CanvasScene/children. Public createThrelteContext is exported from `@threlte/core`; there is no need to import Threlte's private Context component. Its real context constructs the single scheduler and owns its framework hooks. Preserve its current store subscriptions (`fromStore` for `.current` stores where required), not captured nonreactive `.current` reads.

The stock `@threlte/core/webgpu` Canvas exists but its installed 8.6.1 init promise has no rejection handler. Do not inherit that failure path or claim the subpath is unavailable. The owned wrapper handles initialization/rejection/cancellation and Canvas disposal gate, then supplies the initialized instance via the **public** createThrelteContext seam. `SceneRoot` is an ordinary initialized child boundary, not a second Canvas/renderer or experimental async component.

`useCanvasLifecycle(): CanvasLifecycleContext` remains native internal. With a real borrowed Threlte host, construct a per-host binding using the renderer family discriminator and inspected initialized backend, select local classic material/EffectComposer only for kind classic, and shared nodes/pipeline only for common. No package context but real framework context is a supported external host, not missing-context. Missing actual Threlte context throws/reports actionable missing-context. External binding never starts/stops a second host scheduler, disposes host renderer, changes host output policy, or installs managed helpers.

### React children and fallback

```ts
type WrapperAttributes = Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>
type ShaderGradientCanvasProps = WrapperAttributes &
  CanvasOptions & {
    children?: React.ReactNode
    fallback?: (state: CanvasFallbackState) => React.ReactNode
  }
type ShaderGradientSourceProps = WrapperAttributes &
  SourceOptions & {
    children?: React.ReactNode
    fallback?: (state: SourceState) => React.ReactNode
  }
type ShaderGradientViewProps = WrapperAttributes &
  ViewOptions & {
    fallback?: (state: SourceState) => React.ReactNode
  }
function useGradientCanvas(): CanvasLifecycleContext
```

Canvas/Source children are real Fiber scene children; View has no scene children. The hook requires a real Fiber root, returns the root-scoped lifecycle, and supports a compatible **initialized common-renderer host** without package Canvas context. A classic host is not silently converted/disposed; modern React/Vue entries report unsupported-renderer for it (classic hosts use the preserved root entry; native Svelte additionally supports its classic union).

Fiber 8.18 uses a **synchronous** `gl` factory and synchronous `createRoot().configure`. Never return a Promise from `gl` or assume Fiber 9 async API. Render the DOM wrapper/captured canvas first, initialize the shared owner on that exact canvas, then use public `createRoot(canvas).configure({ gl: initializedRenderer, frameloop:'never', linear:true, flat:true, dpr, size, ...publicEvents })` and `root.render(...)`. A narrow structural type adaptation to Fiber's public custom renderer interface may be needed; it must not conceal a missing runtime method, substitute a fake renderer, or widen the legacy peer contract. Native Fiber useThree/useFrame/events/scene children remain real. Propagate enclosing React context using supported public framework facilities where required; do not introspect React internals.

Owned Canvas uses r186's already-existing `renderer.setAnimationLoop` callback as the canonical driver and invokes public `advance(timestamp, false, rootState)` only when that root has temporal work or explicit dirty demand. Fiber `never` mode interprets supplied time as elapsed seconds, so convert the renderer's millisecond timestamp and maintain a root-local advancing timestamp: zero delta for first/paused explicit frames, finite active deltas only, no catch-up after idle. Do not pass raw milliseconds to advance. Fiber's ordinary `invalidate()` is a no-op in never mode: replace its root-local public store invalidate with the adapter's coalescing dirty-demand function, and restore conditionally during retirement; descendant useThree invalidation must still draw. Do not use global advance/all roots or global addAfterEffect. A compatible borrowed Fiber host keeps its host-selected scheduler/driver; the external adapter never switches its frameloop or callback.

One actual Fiber scheduler invocation drives controls→animation→selected render→synchronous completion. Use one positive-priority render takeover to avoid automatic rendering plus grain; no additional SDK RAF or renderer loop beside the canonical callback. Captured frame subscriptions belong to that root. Unmount deactivates/revokes publication immediately. Fiber 8 public root cleanup has delayed disposal; coordinate its public unmount callback and instance disposal gate/owned primitive disposal so owned objects are not torn down while the old root can render, and old delayed cleanup cannot touch a fresh generation. Use a fresh DOM canvas for remount generations if the prior public root has not finished retiring. StrictMode cleanup must remain safe before initialization resolves.

### Vue props, slots and events

```ts
type WrapperAttributes = Omit<
  import('vue').HTMLAttributes,
  'innerHTML' | 'textContent'
>
type ShaderGradientCanvasProps = WrapperAttributes & CanvasOptions
type ShaderGradientSourceProps = WrapperAttributes & SourceOptions
type ShaderGradientViewProps = WrapperAttributes & ViewOptions
interface ShaderGradientCanvasSlots {
  default?: () => import('vue').VNodeChild
  fallback?: (scope: { state: CanvasFallbackState }) => import('vue').VNodeChild
}
interface ShaderGradientSourceSlots {
  default?: () => import('vue').VNodeChild
  fallback?: (scope: { state: SourceState }) => import('vue').VNodeChild
}
interface ShaderGradientViewSlots {
  fallback?: (scope: { state: SourceState }) => import('vue').VNodeChild
}
// Typed emits; Vue listener props above are the same listeners, not a second dispatch.
interface ShaderGradientCanvasEvents {
  error: [error: GradientError]
  rendererState: [state: RendererState]
}
interface ShaderGradientEvents {
  error: [error: GradientError]
  cameraUpdate: [update: CameraUpdate]
}
interface ShaderGradientSourceEvents {
  error: [error: GradientError]
}
interface ShaderGradientViewEvents {
  error: [error: GradientError]
}
function useGradientCanvas(): CanvasLifecycleContext
```

Use `@error`, `@renderer-state`, and `@camera-update` in templates; `onError`, `onRendererState`, `onCameraUpdate` are their TS listener forms. Deliver through one listener channel, never manual invocation plus emit of the same listener. Native Canvas/Source retain normal listener arrays and Vue `.once` semantics through real asynchronous teardown; listener-only replacement must update the committed callback. Their existing listener props avoid runtime emit-filtered stale props and share component-scoped SDK once bookkeeping; externally synthesized imperative `$emit` calls do not share that bookkeeping. External Gradient's type forbids camera listener and managed fields. Gradient has no wrapper/default slot; additional scene content goes in Canvas/Source default slots. Declared listeners must not fall through onto div as browser events; normal attrs/class/style/DOM listeners apply only to wrapper. Slot fallback receives `{state}` exactly, not a second invented readiness object.

Tres 5.9's public renderer factory receives `{sizes,scene,camera,canvas}` and returns the real renderer **synchronously**; its renderer manager awaits common renderer `init()` and exposes initialized/error/render notifications. Supply the owner-created instance via this public factory with a single guarded initialization promise; observe rejection immediately and coordinate its framework disposal through Canvas's shared gate. Do not return a promise from the factory or equate Tres onReady (init + dimensions) with final output. Use one Tres scheduler and its public render-replacement notification seam. Current Tres `replaceRenderFunction` has no getter/restoration lease; capture the framework default path through the adapter's own root-scoped coordinator before takeover, and conditionally restore only an owned selected function. A borrowed host must expose a safely coordinated render lease through public integration or retain its untouched render path; never overwrite an unknown newer host function under the claim of restoration. No private renderer-manager import or patch of module exports.

### Common Canvas behavior

Defaults remain pixelDensity1, fov45, envBasePath Core default, respectReducedMotion true, active true, pointerEvents none, lazyLoad true, threshold0, rootMargin0px, preserveDrawingBuffer false, powerPreference default; add backendauto. Canvas DPR must be finite positive else1; FOV finite in `(0,180)` else45; threshold finite `[0,1]` else0. Wrapper needs consumer nonzero dimensions and does not invent full-screen layout. Explicit wrapper pointer-events style wins over default; interactive content needs consumer labels and pointerEvents auto.

Server/first hydration markup matches: wrapper and deferred fallback, no canvas/child scene initialization. Eligible mounted initialization shows loading; initialized still shows loading until real final render. Missing observer means eager eligibility. Lazy offscreen exit revokes generation, removes scene, awaits owned retirement, and shows the deferred fallback; the retired renderer still delivers its actual retiring/disposed snapshots. Deferred presentation is not a synthetic post-terminal renderer transition. Reentry starts a fresh time origin. Reduced motion defaults false before client observation, follows media only when respected, and gates temporal animation/control interpolation, never explicit redraws. active=false behaves the same temporal gate. Fresh settings/input/seek/size/HDR work still draws once. Unsupported/error/lost show appropriate fallback; no fallback means empty wrapper, not fabricated successful output. Wrapper remains stable across async initialization.

Native Canvas binds each physical canvas, renderer and scene error boundary to the same mount generation. The outgoing branch keeps that identity through lazy exit or replacement—even if Svelte evaluates it again before teardown—so it cannot initialize against the next canvas or handle an error for a different renderer.

Canvas-owned rendering reserves the native `renderer.render` method for physical completion validation. The React and Vue starters observe their real scene pass and join it to `subscribeAfterRender`; they do not replace that method or infer a completed frame from a control value.

## 10. Shared adapter context and scene ownership

This structural engine type is also re-exported as a public type by modern entries (native keeps it internal). It contains no framework types and is the **one handoff** used by Source, managed helpers, and context hooks; each adapter supplies its own implementation:

```ts
type FramePhase = 'controls' | 'animation'
interface CanvasSettings {
  pixelDensity: number
  fov: number
  envBasePath: string
  respectReducedMotion: boolean
}
interface ScheduledWork {
  tick(delta: number): void
  active: Read<boolean>
}
interface RenderReplacement {
  render(delta: number): void
}
interface CanvasLifecycleContext {
  readonly settings: CanvasSettings
  readonly reducedMotion: boolean
  readonly active: boolean
  readonly canvas: HTMLCanvasElement | undefined
  readonly renderer: GradientRenderer | undefined
  readonly binding: RendererBinding | undefined
  readonly rendererState: RendererState
  readonly rendererOwnership: 'canvas' | 'host'
  readonly size: FrameSize
  invalidate(): void
  registerWork(phase: FramePhase, work: ScheduledWork): Dispose
  replaceRender(owner: symbol, replacement: RenderReplacement): Dispose
  subscribeAfterRender(
    listener: (
      frame: import('@shadergradient/core').CompletedFrame<HTMLCanvasElement>
    ) => void
  ): Dispose
  readonly environmentState: EnvironmentState
  setEnvironmentState(owner: symbol, state: EnvironmentState | undefined): void
  subscribeEnvironment(listener: (state: EnvironmentState) => void): Dispose
  reportError(error: GradientError): void
}
```

Settings/context objects remain stable; Three instances are raw, not deep reactive proxies. Fixed framework tasks are created in legal framework initialization hooks; registerWork later only updates registrations, never invokes framework setup hooks from an effect. Controls precede animation; only active work asks for a later frame. One normal render **or** one replacement, then successful current final completion. Replacement acquisition rejects a second owner; release is idempotent and conditionally restores captured host autoRender/render function only if still owned. A borrowed host's own continuous/manual mode is not rewritten. Explicit invalidate on manual hosts uses its public one-frame advance mechanism, not an independent loop. Invalidation requested reentrantly during/after completion must survive framework current-frame reset and produce a later frame; one guarded coalescing microtask is permitted, never a second RAF.

SubscribeAfterRender has no replay, lends one stable record synchronously, and runs only for an actual selected completed output; framework init/onReady is not completion. Exceptions/failure cancel completion. Environment subscription immediately delivers current snapshot and changes only on real environment transitions; no manager means disabled. setEnvironmentState accepts only the active managed owner; undefined releases only that owner and cannot clear a newer owner's state.

Managed scene exclusion is rooted in the actual framework Canvas/scene context, shared between siblings, never a mutable module registry or a context installed only beneath the first Gradient. `SceneContext` has the exact shared acquireManaged signature above; every reservation returns one ManagedSceneLease and duplicate ownership throws duplicate-managed without disturbing incumbent. Native retains its existing SceneContext facade. React/Vue scene modules use these exact internal exports:

```ts
function createSceneContext(scene: Scene): SceneContext
function acquireManaged(context: SceneContext, owner: symbol): ManagedSceneLease
```

The calling root owns one context per actual scene and shares it with sibling gradients, including fallback binding under a compatible external framework Canvas. A registry attached to that actual root/scene instance is allowed; a module-global Map/WeakMap is not. Context creation reserves nothing; acquireManaged delegates to that context. No engine renderer ownership is acquired. Multiple external gradients may coexist. Cleanup removes grain/render replacement, axes, HDR/ambient, controls/camera and mesh work **before** releasing managed ownership; partial initial failure performs equivalent complete cleanup. Conditional camera/environment/render restoration preserves a newer host change.

React `context.tsx` defines the internal `GradientCanvasProvider` with `{ lifecycle: CanvasLifecycleContext; sceneContext: SceneContext; children?: React.ReactNode }` props, exports public `useGradientCanvas(): CanvasLifecycleContext`, and internal `useGradientScene(): SceneContext`. Vue `context.ts` defines internal `provideGradientCanvas(lifecycle: CanvasLifecycleContext, sceneContext: SceneContext): void`, public `useGradientCanvas(): CanvasLifecycleContext`, and internal `useGradientScene(): SceneContext`. Provider/provide is mounted/called below the real framework root. Optional package-context absence falls back to the real framework's initialized renderer/scene and one root-scoped bridge; missing actual framework context is missing-context, never an invented context. Public hooks never return a pending renderer as ready.

Managed owns its camera/controls/environment/grain/axes; external owns only its mesh/material/geometry/time and may observe host lighting. External never installs/removes host camera/environment/controls/axes/render replacement or resets renderer settings, never disposes host resources, and never accepts managed query/prop controls. A compatible external common host is initialized by its host before Gradient; adapter does not seize renderer initialization/disposal authority. No private framework package-context shim is permitted.

Camera behavior is common modern/native: degrees for azimuth/polar/mesh rotations; perspective camera initial snap, subsequent transitions only if enabled and motion permitted; plane/waterPlane zoom1 and distance setting, sphere distance14 and zoom setting; zoomOut plane `{zoom:1,distance:14}`, sphere `{zoom:5,distance:14}`. FOV/resize update projection without replacing camera. Controls target origin, maxDistance1000/restThreshold .01; left/one-touch rotate, middle/wheel plane DOLLY (dollySpeed5) or sphere ZOOM (dollySpeed10); right/two/three-touch disabled; no pan/gizmo UI. During interaction smoothTime0, restore configured smoothing at rest. Emit cameraUpdate at rest with integer rounded angles and `Number(value.toFixed(2))` distance for planes or zoom for sphere. Prefer finite control zoom, else finite camera zoom; if relevant scalar nonfinite omit it, never emit both distance and zoom. Callback replacement is live. No per-frame camera UI emission.

Apply a camera pose and its transition policy as one coherent prop update; do not snap new coordinates using a preceding `enableTransition` value. Canvas `active` and reduced motion gate control interpolation independently of the Gradient shader clock. A paused shader can therefore complete an explicitly requested camera transition, then return to rest.

## 11. Writer/export handoffs and deliberate legacy deltas

| Action / writer-owned modules                                                              | Required handoff                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.4 Core settings-types/settings/time/index                                                | Domain types and exactly four functions in section 2; retain old assets/presets. 3.1 migrates every native caller then removes obsolete local settings/time modules atomically.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2.1 three package/types/index                                                              | Define shared sections 3–10 types; package exact r186 peer and Core dependency. Initially type-only barrel for not-yet-implemented modules; no undefined runtime re-exports or stubs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 7.2 lifecycle.ts → 2.6 renderer.ts                                                         | createLifecycle, LifecycleHandle/State/Token/Event. Renderer owner consumes it, not an unrelated second boolean state machine.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 1.5 Core source-types.ts/source.ts/protocol-types.ts/index.ts                              | Core alone exports neutral Source types/factory with DOM-free canvas generics and shared plain error/disposal types. Remove old Engine Source files/factory/type exports and migrate direct callers; framework wrappers specialize HTML canvas without another protocol.                                                                                                                                                                                                                                                                                                                                                                                       |
| 2.2 noise.ts/displacement.ts; 2.3 color.ts/matte.ts; 2.4 glass.ts                          | Disjoint graph writers consume accepted GradientNodes/GradientDeformation interfaces. No writer touches material.ts or initializes duplicate uniforms. Type foundation first; graph implementations can then be concurrent.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2.5 grain.ts                                                                               | createGrain/GrainInput/GrainHandle; adapter installs renderer lease.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 2.6 renderer.ts                                                                            | createRendererOwner/getRendererBackend/RendererOwner/RendererOptions; no adapter scheduler.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2.7 environment.ts                                                                         | createEnvironment/EnvironmentInput/EnvironmentHandle; selected HDR ownership only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2.8 three material.ts/index.ts                                                             | Final factory assembly is this writer's exclusive ownership: createGradientNodes/createMaterial, shared uniform initialization/update/disposal, and selection of configureMatte/configureGlass. Final public runtime named exports: createLifecycle, createRendererOwner, getRendererBackend, createGradientNodes, createMaterial, createGrain, createEnvironment, cnoise, pnoise, rotateX, rotateY, rotateZ, createDisplacement, createColorNode, configureMatte, configureGlass; export consumed Engine types defined here. Source runtime/types belong only to Core, not an Engine facade. Add only landed implementations. No classic factory/shim export. |
| 3.1 native lib/index.ts/types.ts                                                           | Re-export Core domain types, preserve all native public names, add BackendPreference/RendererBackend/RendererState and the option/listener types. Internal union MeshHandle/CanvasLifecycleContext evolve as specified.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 3.2 Canvas/CanvasScene/SceneRoot/canvas-context/types                                      | Async owner plus real public Threlte initialization; retain native provideCanvasContext/getCanvasContext/useCanvasLifecycle and renderer-release helpers with union renderer parameters. 3.3/3.4 consume, not redefine protocol.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 3.3 Mesh/material/geometry                                                                 | Select local classic versus engine common material from binding.kind; stable live handles and disposal.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 3.4 animation/camera/environment/grain/ShaderGradient                                      | Bind shared domain/engine to native scheduler/managed leases. Local classic helpers remain only for classic binding; no portable-helper source copies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 3.5 source.svelte.ts/Source/View                                                           | Native subscription wrapper plus unchanged source method composition, add subscribeDemand forwarding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 4.3 React webgpu Canvas/context/types → 4.4 Gradient/camera/scene → 4.5 Source/View/source | Native Fiber implementations consume one engine/context; source.ts exposes shared factory and native subscription hooks, no alternate protocol. context.tsx defines provider + useGradientCanvas and owns adapter task/lease binding; never exports Fiber internals.                                                                                                                                                                                                                                                                                                                                                                                           |
| 4.6 React webgpu/index + build/manifest                                                    | Public modern primitives/hook/factory/presets/types exactly in sections 1/9/10; isolate root graph.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 5.3 Vue webgpu Canvas/context/types → 5.4 Gradient/scene → 5.5 Source/View                 | Native Tres implementations; context.ts defines root-scoped provide/useGradientCanvas and task/render lease coordinator, no global registries/private imports.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 5.6 Vue webgpu/index + build/manifest                                                      | Same modern public primitives/hook/factory/presets/types; typed slots/events, isolated legacy root graph.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

Public adapter type exports include all native existing types (`ShaderName`, `GradientType`, `PresetName`, `EnvironmentPreset`, `Toggle`, mesh/time/camera/lighting/effects settings, resolved/input/query settings, CameraUpdate, GradientError/Callbacks, managed/external/ShaderGradient props, CanvasFallbackState, WrapperAttributes, all four primitive props, SourceState/Demand, ProducerToken, CompletedFrame, FrameLease, SourceViewLease, SourceProducer, GradientSourceHandle/Options) plus BackendPreference, RendererBackend, RendererState, CanvasOptions, SourceOptions, ViewOptions. Modern React/Vue also export CanvasLifecycleContext and their Vue slot/event types where applicable. Native internal renderer/material/helper contexts are not new public runtime APIs. Type re-export ownership must not create two distinct protocol declarations.

Deliberate legacy deltas, not modern omissions:

- React root retains its existing query-string wholesale-query/index-array behavior and legacy temporal semantics, rather than silently migrating to native merge/offset-origin/frozen-delta semantics. Modern /webgpu uses section 2 exactly. Root spring/hover/editor/gizmo/tool props are not added to modern APIs.
- Legacy React material compatibility is local to each material and the installed Three revision. Missing optional chunks may be omitted; required output/color-space chunks retain their revision-supported equivalents. r150 glass also retains its native physical BSDF/specular definitions. Never rewrite global `ShaderChunk`, Core assets or presets to make an older renderer compile.
- Legacy React's committed material owner assigns the material through the mesh prop and disposes its original material once. Do not attach the same owner as a disposable primitive child: Fiber 8.0 recursively disposes it during parent teardown. Declarative geometry remains Fiber-owned.
- Glass follows the installed native `MeshPhysicalMaterial`, not cross-revision pixel identity. Same-revision transmission, backing-color and IOR controls are required alongside HDR/no-HDR output. Roughness is `1-reflection`; high roughness produces frosted glass, and native lighting/alpha differences must not be disguised as a canonical shader or palette correction.
- Vue root retains its supported broader peers/events/sourceId compatibility, with app/request-scoped rendezvous where required by its existing public API. Modern explicit handles never accept sourceId or install a global registry. Borrowed renderer disposal and stale environment restoration are defects to fix, not compatibility promises.
- Native classic Threlte binding retains classic MeshPhysicalMaterial/EffectComposer implementation only when binding.kind is classic. Common fallback is still WebGPURenderer + TSL + RenderPipeline with actual backend webgl2, **not** classic ShaderMaterial. No WebGLNodesHandler workaround is needed/promised.
- Core shader strings/presets remain assets for legacy users; portable engine implements their canonical math without rewriting old root imports. Framer/Figma publishing/deployment is not authorized by this contract.

## 12. Source basis and remaining acceptance authority

Repository evidence inspected for this decision: native [`types.ts`](../packages/shadergradient-svelte/src/lib/types.ts), [`source.svelte.ts`](../packages/shadergradient-svelte/src/lib/source.svelte.ts), [`material.ts`](../packages/shadergradient-svelte/src/lib/material.ts), [`environment.svelte.ts`](../packages/shadergradient-svelte/src/lib/environment.svelte.ts), [`ShaderGradientSource.svelte`](../packages/shadergradient-svelte/src/lib/ShaderGradientSource.svelte); [native contract](./SVELTE-NATIVE-CONTRACT.md); Core [`settings.ts`](../packages/shadergradient-core/src/settings.ts), [`time.ts`](../packages/shadergradient-core/src/time.ts), [`constants.ts`](../packages/shadergradient-core/src/constants.ts) and canonical [`shaders`](../packages/shadergradient-core/src/shaders); React [`ShaderGradient.tsx`](../packages/shadergradient/src/ShaderGradient/ShaderGradient.tsx), [`types.ts`](../packages/shadergradient/src/types.ts), material time helper; Vue [`ShaderGradient.ts`](../packages/shadergradient-vue/src/ShaderGradient.ts). Settings/time now live in Core, and native callers use its public package exports; no native private-helper compatibility path remains.

Primary Three r186 references:

- [Package public exports](https://github.com/mrdoob/three.js/blob/r186/package.json), [WebGPURenderer automatic fallback/forceWebGL](https://github.com/mrdoob/three.js/blob/r186/src/renderers/webgpu/WebGPURenderer.js).
- [Renderer init/initialized/backend/error/loss/dispose](https://github.com/mrdoob/three.js/blob/r186/src/renderers/common/Renderer.js), [CanvasTarget size/raster flooring](https://github.com/mrdoob/three.js/blob/r186/src/renderers/common/CanvasTarget.js).
- [MeshPhysicalNodeMaterial](https://github.com/mrdoob/three.js/blob/r186/src/materials/nodes/MeshPhysicalNodeMaterial.js), [NodeMaterial slots](https://github.com/mrdoob/three.js/blob/r186/src/materials/nodes/NodeMaterial.js), [public TSL exports](https://github.com/mrdoob/three.js/blob/r186/src/Three.TSL.js).
- [RenderPipeline output/disposal](https://github.com/mrdoob/three.js/blob/r186/src/renderers/common/RenderPipeline.js), [PassNode sizing/frame cadence](https://github.com/mrdoob/three.js/blob/r186/src/nodes/display/PassNode.js), [HDRLoader](https://github.com/mrdoob/three.js/blob/r186/examples/jsm/loaders/HDRLoader.js).

Installed public-framework source, not an executed compatibility result:

- Threlte 8.6.1 `package.json` exports both `.` and `./webgpu`; `dist/index.js` publicly exports createThrelteContext. `dist/components/Context/Context.svelte` only calls `createThrelteContext(() => rest)`. `dist/webgpu/Canvas.svelte` awaits init through `.then` without rejection handler. `dist/context/fragments/renderer.svelte.js` sets the framework animation callback and invokes renderer.dispose at teardown. [Published package source](https://unpkg.com/@threlte/core@8.6.1/dist/index.js), [published WebGPU Canvas](https://unpkg.com/@threlte/core@8.6.1/dist/webgpu/Canvas.svelte), [Threlte public docs](https://threlte.xyz/docs/reference/core/canvas).
- Fiber 8.18.0 `dist/events-776716bd.esm.js` createRendererInstance checks a synchronous factory result for `.render`; public `createRoot().configure` accepts a renderer instance; public unmount has delayed teardown. `dist/declarations/src/core/index.d.ts` exposes these APIs. [Published declarations](https://unpkg.com/@react-three/fiber@8.18.0/dist/declarations/src/core/index.d.ts), [public createRoot documentation](https://r3f.docs.pmnd.rs/api/canvas#custom-canvas).
- Tres 5.9.0 `dist/tres.js` useRendererManager calls a synchronous renderer factory, awaits common renderer init with rejection handling, separately emits dimension-based ready and successful render notifications, exposes replaceRenderFunction without a public getter, and calls renderer.dispose on unmount. [Published source](https://unpkg.com/@tresjs/core@5.9.0/dist/tres.js), [Tres public renderer docs](https://docs.tresjs.org/api/tres-canvas).

The parent owns compatibility/type-consumer probes, raw ESM/SSR imports, real backend/cancellation/loss/awaited-disposal execution, all12 variants/10presets, HDR races, grain/final-frame crop and paused-resize proofs. In particular: public framework custom-renderer structural compatibility, common renderer internal animation ownership, native WebGPU availability, and actual synchronous final-canvas readability must be **observed**, not inferred from source or from this document. No claimed passing gate or hardware capability is established here.

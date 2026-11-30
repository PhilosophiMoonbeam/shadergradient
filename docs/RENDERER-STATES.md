# Modern renderer states and ownership

This applies to `@shadergradient/svelte` and the React and Vue `/webgpu` entries.
Classic roots keep their own renderer and scheduling contracts. See the
[rendering contract](RENDERING-CONTRACT.md) for public APIs, compatibility, and
feature qualification.

| Transition | Observable boundary |
| --- | --- |
| `deferred` → `initializing` | The SSR wrapper and fallback do not allocate a renderer. Only a live, eligible client Canvas starts an owned generation. An eligible successor cannot initialize before its predecessor's disposal gate settles. |
| `initializing` → `initialized` | Asynchronous initialization completed for the current renderer owner and canvas. The resulting actual backend is observed, not inferred from `WebGPURenderer` or the requested mode. `auto` may select common WebGL2. |
| `initialized` → `ready` | A successful selected final draw produced physical output for the current generation. Mounting a native scene, completing initialization, recording a draw call, and rendering to an offscreen target do not individually establish readiness. Three's internal conversion pass may be part of genuine final output. |
| `initializing` → `unsupported` or `error` | An unavailable native WebGL2 context and an acquisition or renderer exception are distinct outcomes. A cancelled generation cannot acknowledge late initialization or publish a frame. |
| `initialized` / `ready` → `lost` | Revoke frame authority before any later publication. Actual WebGL2 restoration can start a fresh owner; it does not revive the old token. A native WebGPU device-loss result, including destruction, does not automatically recover that owner. |
| Live generation → `retiring` → `disposed` | Retirement revokes selection synchronously. `disposed` acknowledges settled owned cleanup, not just DOM removal. Failed cleanup is a diagnostic; it is not a disposal acknowledgement. An obsolete generation may settle internally without emitting a terminal callback to a newer selection. |

The state reducer lives in the [Core package](../packages/shadergradient-core/).
Physical backend and disposal gates belong to the
[Three renderer owner](../packages/shadergradient-three/src/renderer.ts).
Generation numbers are owner-local; compare owner, canvas, and generation
rather than assuming the integer uniquely identifies a renderer.

## Scheduling and borrowing

| Adapter | Owned driver | Borrowed boundary |
| --- | --- | --- |
| Svelte | The Threlte scheduler orders controls, temporal work and the selected render. A keyed Canvas branch keeps its exact renderer owner across asynchronous teardown and reentry. | The caller keeps its renderer and ordinary Threlte draw. Only an explicit replacement displaces the native task. A compatible classic renderer is not a common backend. |
| React | Three's existing animation callback advances its native Fiber root with `frameloop: 'never'`; the SDK orders controls, animation and one selected draw. | The host supplies invalidation or a root-local manual advance. Stock drawing alone does not yield a selected frame loan. Native render interception is confined to an explicit lease. |
| Vue | The Tres scheduler renders the selected lease or the native scene directly, not both. | The host retains the Tres render method and render mode. Compatible stock output or a selected replacement must join an actual native render to the host's on-render boundary. |

Pausing stops temporal advancement, not explicit redraw after a size or setting
change. Dependency housekeeping callbacks can still run; their existence does
not establish an extra SDK draw. A borrowed Gradient owns its mesh, material
and time, not the host renderer, camera, controls, lights, environment or
scheduler. Restoring an observed hook must not overwrite a newer host
assignment. For native Svelte WebGL2 loss, the outgoing scene can tear down
before restoration; the retained physical canvas listener, not a still-live
outgoing renderer, is what permits a fresh owner.

## Source and View

Source reserves one producer on the caller's Core handle. Visible views or
pending one-shots justify the hidden owned Canvas. One-shot-only demand can
render without advancing time. On loss, detach or last-demand release, remove
frame authority before asynchronous renderer cleanup. Release or rotate the
producer token; do not dispose the caller's handle. A new view or request must
not revive the old renderer or receive its obsolete frame.

Eligible frame loans join the current producer, renderer owner, generation,
canvas, physical dimensions, and environment eligibility. Deliveries are
synchronous; View copies the frame while borrowed and does not retain the source
canvas. If application code reenters rendering, it cannot continue to treat an
earlier loan as owning the canvas's current pixels. See
[Core Source](../packages/shadergradient-core/src/source.ts) for token and
publication authority.

## Qualification limits

A source review, a selected peer-cell build, an initialized backend, and a
completed physical frame are different evidence. Qualification reports name
actual engines, adapters, current package digests and selected cases; an
unavailable callback or hardware feature is not counted as a pass. Logical
retirement and observed resource cleanup do not measure GPU memory reclamation.

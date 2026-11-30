# Glass Studio · Next.js

An interactive material study using the additive public
`@shadergradient/react/webgpu` entry. One SDK-owned Canvas renders native Fiber
children, a procedural glass subject, city HDR reflections and real opaque scene
content. It does not substitute a separate demo-only glass material.

## Run locally

From the repository root, use the Bun and Node versions in the root
`package.json`. Bun installs dependencies and launches the scripts; Next.js
runs on Node.js from your `PATH`. Do not use `--bun` for Node SSR checks.

```sh
bun install --linker isolated --frozen-lockfile
bun run --filter @shadergradient/core build
bun run --filter @shadergradient/three build
bun run --filter @shadergradient/react build
bun run --filter example-nextjs-dev dev --hostname 127.0.0.1
```

Open <http://localhost:3004/>. The modern studies use React 18, Fiber 8.18.0,
Three 0.186.1 and matching r186 types. The app's public Next webpack aliases
resolve Three root/WebGPU/TSL/addon exports and Fiber from this consumer so the
SDK's intentionally unchanged legacy r169 development dependency cannot create
a second modern renderer or Fiber context. No private SDK source alias is used.

The Glass Studio (`/`), Canvas Study (`/customize-simple`) and Time Study (`/loop`)
use the modern entry. Other existing example routes retain their explicit
legacy root imports; they are not automatic fallback scenes for these studies.
Auto requests WebGPU first; Force common WebGL 2 selects the same modern
renderer's WebGL backend. The status reports the initialized backend, then
actual selected final-output dimensions only after HDR is ready or disabled.

These routes remain server-rendered client-component boundaries: headings,
controls and a useful pending scene are present before hydration. Renderer
initialization happens in the browser; page SSR is not disabled.

## What to inspect

- **Sphere:** a closed, gently deformed volume. Look for curved grid lines,
  displacement of the colored scene objects and reflected environment highlights.
- **Plane / Water:** open sheets, not solid lenses or closed water volumes.
  Their folds and waves change the straight scene detail behind them.
- **Tint / Roughness / Deformation:** change the actual SDK material/uniforms.
  Roughness maps to the public `reflection` prop as `1 - roughness`.
- **Backdrop:** lines reveal bending; checker tiles reveal surface distortion.
  These are opaque Three meshes in the same renderer, not CSS illustrations.
- **Show glass:** hides only the subject's Three group, keeping camera, lighting,
  material and paused time intact for an unobstructed comparison.
- **Reset view:** resets only the camera. **Reset all** restores the complete
  initial study, including deformation time. Motion starts paused when the
  browser requests reduced motion; explicit resume remains available.
- **Lens / Pixel density:** update the owned Canvas's public `fov` and
  `pixelDensity` props, including a redraw while paused, without a second
  scheduler or renderer. Reset all also restores these settings.
- **Canvas / Time studies:** pause and resume change native animation demand,
  not `uTime`. Only the seek control changes finite `uTime`; loop and range
  settings are interpreted by the native SDK timeline. Material/geometry edits
  retain the current time. Changing the backend deliberately remounts its
  Canvas; it begins a new renderer/timeline at the selected seek value.
- **Cosmic / Water plane:** the Time Study opens at **Midtone study** so the
  moving caustics remain visible. **Original (historical comparison)** replays
  the brighter exposure and its clipped highlights without resetting the canvas
  or playhead.

Physical transmission samples the renderer's opaque scene buffer. It cannot
refract a CSS background, underlying DOM, or arbitrary transparent content.
HDR lighting supplies the reflection cues; polished glass against an empty scene
may otherwise be difficult to see. These are real-time Three physical-material
approximations, not an offline ray-traced optical simulation.

The scoped studio palette remains readable under light and dark preferences.
Controls have DOM labels, focus indicators and keyboard-operable ranges; narrow
layouts keep the viewport and controls within the document width.

## Failure and validation

The studio reports real renderer/HDR failures and graphics-context loss. SDK
renderer states and native lifecycle after-render subscriptions distinguish
initialized from completed final output. Retired-owner cleanup diagnostics
remain visible in the console without replacing a successor's ready status.
It does not label a replacement material as successful glass.
Reload after fixing network or graphics availability. Remote
HDR assets require connectivity and CORS; see the repository HDR manifest/local
asset guidance for application hosting.

Qualification must include actual rendered sphere/sheet comparisons, stable
material and camera state, pause/seek/range/loop controls, lens and DPR changes
while paused, narrow layouts, HDR failure and late completion, and actual
context loss/reload. A typecheck or linked shader alone is not visual acceptance.
The migration is edit-only until the parent integration run performs production
build, SSR/hydration and browser/optical qualification; no passing checks are
claimed here.

The existing `/customize-simple` and `/loop` examples remain available.

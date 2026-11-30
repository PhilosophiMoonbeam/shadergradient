# ShaderGradient · Parity Lab

A side-by-side comparison studio for native React/Fiber, Svelte/Threlte and
Vue/Tres consumers of the public ShaderGradient SDK. One set of controls sends
matched requests to three independent native mounts; each column displays its
own visible output and observations. This is a public application, not the
standalone packed-consumer qualification harness or a pixel-diff test runner.

## Run locally

From the repository root, use the Bun and Node versions in the root
`package.json`. Bun installs dependencies and launches the scripts; Vite
runs on Node.js from your `PATH`. Do not use `--bun` for Node compatibility checks.

```sh
bun install --linker isolated --frozen-lockfile
bun run --filter @shadergradient/core build
bun run --filter @shadergradient/three build
bun run --filter @shadergradient/react build
bun run --filter @shadergradient/svelte build
bun run --filter @shadergradient/vue build
bun run --filter @shadergradient/parity-lab dev
```

Open <http://127.0.0.1:3130/>. The app's `dev` and `preview` scripts bind to
loopback, and its Vite configuration reserves port 3130 rather than silently
moving to another port. To produce and serve the application build after the
SDK packages have been built:

```sh
bun run --filter @shadergradient/parity-lab build
bun run --filter @shadergradient/parity-lab preview
```

The app also provides `bun run --filter @shadergradient/parity-lab check`.
These are commands to run, not a claim that any check or browser qualification
has passed.

## Compare like with like

- **Recipe:** choose among the shared 22 recipes: ten public Core presets and
  twelve shader/geometry variants. Presets are explicitly projected to a fixed
  phase, rather than presented as unmodified animated preset playback.
- **Backend — Auto / WebGL2:** automatic selection requests WebGPU first, then
  WebGL 2 where the actual renderer/capability supports that fallback. Explicit
  WebGL2 requests the common renderer's WebGL backend; it does not switch to a
  legacy SDK entry. The requested preference is separate from each column's
  observed initialized backend. `auto`, `navigator.gpu` presence, renderer class
  names and user-agent strings are not evidence of WebGPU execution or hardware
  acceleration.
- **Mode — Managed Canvas / External native host / Source + Views:** managed
  renders the SDK-owned scene surface; Source + Views uses a request-local
  caller-owned public Core Source handle with a native producer and three visible
  canvas copies. Mirrors have fixed square (256 × 256), wide (320 × 160) and tall
  (160 × 320) logical dimensions at the selected DPR. External mode renders the
  public gradient mesh in a native host-owned scene, leaving camera, environment,
  controls and render ownership with the host.
- **Raster profile, Width, Height and DPR:** apply the same producer/render
  dimensions to all three frameworks. Profiles include `square` (512 × 512 at
  DPR 1), `wide-dpr2` (640 × 360 at DPR 2), `tall-fractional` (320 × 480 at DPR
  1.25), and Custom. Read observed output dimensions as well as requested sizes.
- **Play animation / Raw phase (before uSpeed):** frozen recipes start paused at
  phase 2.5. Explicit phase changes redraw while paused; phase is the raw time
  input before shader speed is applied. Resumed animation is exploratory, not a
  claim that independently scheduled frameworks stay phase-locked frame by frame.
- **Grain / Grain blend / HDR lighting / HDR environment:** use common
  settings across all three columns, initially retaining the recipe policy.
- **Color 1/2/3 / Camera FOV:** make matched palette and lens overrides.
  **Reset recipe overrides** restores the selected recipe's values.
- **Refresh measurements** reads native observations; **Request Source frame**
  asks the Source producers for an explicit frame in Source mode. Neither action
  introduces an application animation loop. **Retire lab** unmounts the native
  owners and releases the shell-owned Source handles; reload to begin again.

Render size is not card size. At narrow widths each framework occupies a full
row; a wider fixed-size raster remains inside its labeled, keyboard-focusable
scroll region. Pan/scroll that region to inspect the entire image. CSS does not
silently shrink native canvases to fit the cards. Browser page zoom still works.

### Fixed phase and glass context

The pure `tests/parity/recipes.mjs` helper supplies the shared recipe catalogue,
settings-query serialization and review viewports. It consumes the public
`@shadergradient/core` namespace; importing this app/test helper is not importing
private SDK implementation. Fixed phase disables animation, transitions, loop
and range behavior for repeatable comparisons. Recipe camera, palette, exposure
and color/output policy are not automatically retuned to hide differences.

Neutral glass variants use the frozen opaque geometry/grid backdrop and HDR
context. Glass Studio is a separate optical study with its own authored scene,
framing and controls; matching its screenshots is not this lab's recipe contract.
Transmission samples opaque content in the same Three scene, not CSS, arbitrary
DOM or a simulated glass overlay. Sheets and closed volumes provide different
optical cues. The lab's dark green studio chrome is presentation only and never
stands in for renderer output.

The Managed Canvas and Source modes opt into
[portable transmission](../../packages/shadergradient-three/README.md#opt-in-to-portable-transmission).
They render opaque color and depth at matching pixel centers before normal glass
transmission. The final image, including grain, remains at the selected raster
size. External native hosts retain their Three settings and rendering paths.
In glass studies, lower the DPR if the managed raster exceeds 1,048,576 pixels.

## Read status honestly

Mounting, environment loading, pending final output, errors and retirement are
not interchangeable with ready. The comparison can become ready only when all
three mounts have genuine final-ready observations for the current request
revision, including the relevant visible Source copies and an observed actual
backend. A renderer initialization event alone is insufficient.

Metrics describe the native observations, including output size, identity,
Source state and available render/cleanup counts. Unknown or unmeasured values
remain unknown, not zero. Final-output sequence numbers, path-selection counts
and actual draw calls are different measurements; a selected path does not prove
a GPU draw. Hardware versus software execution is not inferred from API presence
or from a backend label. A ready comparison is not a pixel-equivalence certificate.

Initialization, unsupported-backend, HDR, copy and graphics-context errors remain
visible rather than being replaced with fake output or an automatic ready label.
Inspect the affected column and its error details. Correct the graphics/network
condition before remounting or reloading. The Vite public directory serves the
existing unmodified `packages/ui/assets/hdr/*.hdr` files at `/hdr/`; production
hosting must preserve valid HDR bytes and URLs, not return the SPA HTML fallback
for missing assets. External HDR hosting also needs appropriate CORS access.

## Ownership and cleanup

The shell owns its DOM, request revisions and request-local Core handles. Native
adapter entry points are `src/ReactScene.tsx`, `src/SvelteAdapter.ts` and
`src/VueScene.ts`; they implement the existing `src/contract.ts` interface.
SDK imports stay public: `@shadergradient/core`, `@shadergradient/three`,
`@shadergradient/react/webgpu`, `@shadergradient/svelte` and
`@shadergradient/vue/webgpu`. Vite resolves built package exports without aliases
to private SDK source. The HTML entry owns `#app`; `src/main.ts` owns its children
and imports `src/lab.css`, which reuses `apps/demo-studio.css` presentation.

The SDK Canvas alone owns renderer disposal. The shell awaits each native
adapter's unmount before disposing its caller-owned Source handle. Retirement is
idempotent, and late asynchronous completions cannot mark a successor request
ready. Backend/mode replacement and hot-module retirement must finish the old
owner's cleanup without a global Source registry or a second render scheduler.
Cleanup failures are meaningful diagnostics, not successful retirement receipts.

## Validation status

**Parent integration verification is pending.** This presentation/documentation
change has not executed installs, builds, checks, formatters or browser tests.
No all-browser compatibility, hardware qualification, pixel equivalence or
passing-test claim is made here.

The parent integration run must establish three visible native outputs, all
recipes and settings, actual automatic/WebGPU and explicit WebGL 2 behavior,
Source/View copies and demand, external ownership, paused redraws and fractional
resize, narrow-layout raster scrolling, errors, retirement and HMR cleanup.
A successful typecheck or compiled shader alone is not visual acceptance.

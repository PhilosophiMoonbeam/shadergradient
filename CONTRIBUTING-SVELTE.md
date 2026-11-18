# Contributing to the native Svelte SDK

The native implementation is `@shadergradient/svelte`, built with Svelte 5,
Threlte and Three.js. It is not a React bridge. Read the
[native package guide](packages/shadergradient-svelte/README.md),
[consumer examples and local installation guide](apps/examples/README.md), and
[browser qualification guide](tests/browser/README.md) alongside this document.
Core, Three engine and native version `0.1.0` are **local, unpublished artifacts**;
a successful local pack is not evidence of registry availability.

## Scoped toolchain

Use the root Node engine range, `^22.19.0 || ^24.11.0 || >=26.0.0`, and
the pinned `bun@1.4.4` for all current package operations (`engines.bun` is
`>=1.4.4`). Actual Node 22.19.0, 24.15.0 and 26.13.1 are distinct test-runtime
profiles, not Bun's reported Node compatibility version. Node 26.13.1 has only
been binary-verified here; no Node 26 consumer pass is claimed. The earlier
native qualification used Node 24.15.0; it does not establish every runtime
profile or renew evidence for the changed candidate. Keep consumer/compiled SSR
checks on actual Node; do not force their runtime with Bun's `--bun` flag.

| Native lane               | Qualified versions                                             |
| ------------------------- | -------------------------------------------------------------- |
| SDK and plain Svelte      | Svelte 5.40.0 lower / 5.57.3 current and maximum declared peer |
| SvelteKit                 | Kit 3.1.0, Svelte 5.57.1 lower / 5.57.3 current                |
| Scene peers               | `@threlte/core` 8.6.1 and `three` 0.186.1, exact               |
| Native compiler tooling   | TypeScript 6.0.3, svelte-check 4.7.7, `@types/three` 0.186.0   |
| Package producer          | `@sveltejs/package` 3.0.1                                      |
| Current consumers         | Vite 8.2.1, `@sveltejs/vite-plugin-svelte` 7.3.0               |
| Plain lower consumer only | Vite 7.1.4, plugin 6.2.1                                       |
| Kit adapter               | `@sveltejs/adapter-node` 6.0.0                                 |
| Browser runner            | Playwright 1.63.0                                              |

This version table records the earlier native qualification lane. The additive
common-engine candidate requires renewed packed-consumer, peer-bound, browser
and final-candidate evidence; earlier receipts do not qualify changed artifacts.

Kit's own Svelte floor is 5.57.1: do not force Svelte 5.40 into Kit 3.1.
These bounds are scoped native evidence, not permission to upgrade all legacy
React, Vue, UI, editor, TypeScript or Three dependencies. Root/core and existing
framework packages retain their own toolchains, including TypeScript 5.7.3.

SvelteKit 3 extends `$app/tsconfig`; it no longer generates the old `$lib`
alias. Use relative local imports, or explicitly declare Node `#lib` subpath
imports in the application's `package.json`. SDK imports remain public
`@shadergradient/svelte` imports. See the
[official Kit 3 migration guide](https://github.com/sveltejs/kit/blob/main/documentation/docs/60-appendix/35-migrating-to-sveltekit-3.md);
do not retrofit Kit 2 configuration to hide compiler diagnostics.

## Workspace build and development

From the repository root:

```sh
bun install --frozen-lockfile
bun run --filter @shadergradient/core build
bun run --filter @shadergradient/three build
bun run --filter @shadergradient/svelte build
```

Build core, then the Three engine, then native: native imports their generated
public exports. In separate terminals, watch core and native, then start the
consumer. After editing the engine, rebuild it before restarting the consumer:

```sh
bun run --filter @shadergradient/core dev
```

```sh
bun run --filter @shadergradient/svelte dev
```

```sh
bun run --filter example-svelte-dev dev --force
```

For Kit, use `bun run --filter example-sveltekit-dev dev --force` instead. Restart
Vite with `--force` after rebuilding a linked SDK to invalidate optimized linked
dependencies; do not diagnose stale optimized output as current package behavior.
Run initial builds before starting watchers. Stop only the processes you own.

Generated `.svelte-kit/` directories and `e2e-results/` are ignored. Keep these
local build caches and test artifacts out of source commits; preserve any
qualification evidence separately rather than committing generated output.

Consumer imports must come from `@shadergradient/svelte`; framework-neutral
shaders, presets, constants and types come from `@shadergradient/core` where
exported. Renderer/material primitives use public `@shadergradient/three`
exports. All three packages expose the public `.` entry. Do not introduce source
aliases, private `dist` subpaths, copied SDK shims, React adapters, or a second
public implementation to make a consumer pass. Native's `types`, `svelte` and
`default` export conditions are intentional. Raw Node can import neutral core;
raw Node parsing uncompiled `.svelte` files is not a native SSR qualification.
Compile native SSR through the actual Svelte toolchain and keep Kit SSR enabled.

### Six workspace studios

These are linked development apps, not the independent packed starters in
`apps/examples/*`. Run commands from the repository root after the install above.
Build the public packages first; none of these commands requires publishing:

```sh
bun run --filter @shadergradient/core build
bun run --filter @shadergradient/three build
bun run --filter @shadergradient/react build
bun run --filter @shadergradient/vue build
bun run --filter @shadergradient/svelte build
```

Start each desired app in its own terminal. Explicit Vite ports and strict-port
mode make the URLs reproducible instead of silently choosing another port:

| Studio                    | Root command                                                                                | Local URL                |
| ------------------------- | ------------------------------------------------------------------------------------------- | ------------------------ |
| React Color Studio        | `bun run --filter example-react-dev dev --host 127.0.0.1 --port 3009 --strictPort`             | `http://127.0.0.1:3009/` |
| Native Composition Studio | `bun run --filter example-svelte-dev dev --port 3110 --strictPort`                            | `http://127.0.0.1:3110/` |
| SvelteKit Page & Light     | `bun run --filter example-sveltekit-dev dev --host 127.0.0.1 --port 3111 --strictPort`         | `http://127.0.0.1:3111/` |
| Vue Palette Studio        | `bun run --filter example-vue-dev dev --host 127.0.0.1 --strictPort`                           | `http://127.0.0.1:3005/` |
| Nuxt Scene Journal        | `bun run --filter example-nuxtjs-dev dev --host 127.0.0.1`                                     | `http://127.0.0.1:3006/` |
| Next Glass Studio         | `bun run --filter example-nextjs-dev dev --hostname 127.0.0.1`                                | `http://127.0.0.1:3004/` |

Next's companion routes use the same server: Canvas Study is
`http://127.0.0.1:3004/customize-simple`; Time Study is
`http://127.0.0.1:3004/loop`. Keep the approved root Glass Studio distinct from
these focused studies. If a fixed port is occupied, stop only your own server
or resolve the conflict rather than treating another process as this app.

The React workspace app defaults to public `@shadergradient/react/webgpu`,
React 18.3.1, Fiber 8.18.0 and Three 0.186.1. Its explicit “Classic root”
selection compares the legacy `@shadergradient/react` renderer using the same
app-resolved Three/Fiber identity; it is not a separate r169 installation or the
older standalone React 19/registry example. `auto` prefers WebGPU and permits
common WebGL2 fallback; neither that selection nor a shared revision establishes
universal backend or pixel parity. SDK changes require rebuilding the relevant
public package (core, then engine, then adapters when changed). Restart Vite
consumers with `--force` to clear optimized linked dependencies. For production
compiler checks, run:

```sh
bun run --filter example-react-dev typecheck
bun run --filter example-react-dev build
bun run --filter example-svelte-dev check
bun run --filter example-svelte-dev build
bun run --filter example-sveltekit-dev check
bun run --filter example-sveltekit-dev build
bun run --filter example-vue-dev build
bun run --filter example-nuxtjs-dev typecheck
bun run --filter example-nuxtjs-dev build
bun run --filter example-nextjs-dev build
```

These are reproduction commands, not a claim that every build or browser gate
passes on the current candidate. Preserve the scoped legacy failures below.

#### What to observe

- React Color Studio and Vue Palette Studio foreground complete Core presets
  and live material/palette controls. Native Composition Studio adds real
  Threlte composition and ownership diagnostics. Exercise all ten presets and
  the four shader families across three geometries in their full-settings
  controls; a preset includes camera, geometry, lighting/HDR, grain and motion,
  not just three colors. An edited or recommended glass study is a remix, not
  evidence of an unchanged preset.
- Native Source/View surfaces mirror **completed frames** from one producer.
  Compare wide/tall cover crops and resize a paused View; copies must settle
  without a second scene renderer. Independent Canvases own separate contexts,
  while the external-mode host owns camera, lighting, renderer and effects.
  These are different composition contracts, not interchangeable preview tiles.
  Native Composition Studio reports owned-main underlying renderer calls,
  settlements and errors as one observation series; classic external-host
  disposal calls are separate. Unknown coverage stays `null`. Late retirement
  from an older canvas or app must not replace a live successor's state or
  remove another app's observation hooks.
- SvelteKit Page & Light and Nuxt Scene Journal keep meaningful editorial
  content and fallback markup in SSR. Inspect the response before JavaScript,
  then hydrate, change presets and navigate away/back. Keep Kit's existing
  request-specific isolation and native fixture paths intact; a mounted canvas
  alone does not establish hydration, navigation or rendered-pixel correctness.
  Page & Light uses public native Svelte primitives for its managed scene and
  Source/View study. `auto` reports the initialized WebGPU or common WebGL2
  backend; a renderer class or WebGL context lookup is not capability evidence.
  Its fixture observes actual material uniforms and native renderer retirement.
  Unobservable counters and WebGPU-only WebGL context fields remain `null`.
  Source handles belong to each page instance/request. Test a real paused View
  size change, duplicate-producer rejection, independent A/B demand, visible
  re-entry, graphics failure/recovery and client HMR—not just a mounted canvas.
- Next Canvas Study isolates camera, pixel density, surface/light and range
  tradeoffs. Time Study compares SDK looping with bounded shader-time ranges:
  a range wraps endpoints, while only applicable shader sampling is seamless.
  Observe actual material time and motion, not a decorative progress clock.
- Glass needs real opaque Three scene content behind the subject and actual
  HDR/environment lighting to judge refraction and highlights. A CSS backdrop
  is insufficient. Sphere is a closed volume; plane/water plane are sheets.
  Wait for HDR completion and compare with the unobstructed scene; do not infer
  pixel equivalence between legacy and common-engine paths or across backends.
- Check reduced-motion startup, explicit play/pause and edits while paused.
  One-shot prop/resize/HDR redraws are expected while time animation is stopped.
  Keep initializing, loading, ready and failure states honest; inspect actual
  frames, HDR failures and context-loss recovery rather than equating a DOM
  canvas with WebGL success. Check keyboard controls, 390px layouts and both
  browser color schemes as well as desktop.
- Vue and Nuxt retain the SDK's offscreen teardown: moving the preview out of
  view releases its context, and returning creates a fresh canvas. Pause is
  beside the preview, not at the end of the editing desk. Vue reseeds its
  declared initial time after lazy recreation; Nuxt retains the captured paused
  phase. Neither reports an offscreen palette fallback as a live WebGL scene.
  Applying a complete preset replaces a captured phase with that preset's seek;
  merely leaving and returning must not customize its camera or selection.
  Vue publishes its paused camera pose at the existing loop's idle boundary,
  which can precede CameraControls' rest event. Equivalent rest values use a
  `1e-6` numeric tolerance and modulo-360 azimuth comparison; polar angles use
  `1e-4` degrees to include Three's supported pole clamp. Real camera edits are
  variations, while reset restores the Core preset state without a render loop.
- Native Pause/Resume and Kit's individual controls edit the winning query
  parameter when typed query mode is active. Full URLs, paths, bare queries and
  fragments follow the SDK's URL syntax; unrelated camera, range and seek values
  remain in the query.

`apps/demo-studio.css` is shared **app presentation only**, imported directly by
workspace studios; it is not an SDK export or a dependency of the independent
starters. App-only styling does not need an SDK Changeset. The prior SDK glass
Changeset has its own material-behavior scope and must not be broadened to imply
that styling changes publish SDK code.

`apps/demo-query.ts` only extracts and edits demo query text. It does not validate
or resolve SDK settings, and consumers must not import private SDK source.
The independent full-feature qualification copies relocate these app-only files
inside each consumer root. Both files participate in preparation identity;
checkout-denied builds must not reach back into workspace apps. SDK packages and
the original standalone starters do not depend on this presentation layer.

The same root controller installs legacy Vue/Nuxt starters in its owned temporary
namespace using fresh local SDK tarballs and verifies exact JavaScript/declaration
bytes. It does not trust an older starter `node_modules`, mutate the original
starter manifests, or refresh unrelated dependency versions.

The browser matrix names the React workspace projects `react-studio` and
`react-studio-mobile`. Their managed integration server uses port 3109; the
explicit external development command above uses 3009. They cover the workspace
app, not independent packed React installation. The full `bun run test:e2e`
remains the single preparation owner described below; do not prepend another preparation or infer complete
cross-engine, performance, zero-error or F31 release qualification from a
targeted studio check.

## Ownership and runtime invariants

Preserve these contracts when changing implementation or examples:

- **Managed Canvas:** `ShaderGradientCanvas` owns its renderer lifecycle and
  Threlte context. The default managed `ShaderGradient` owns gradient camera,
  controls, lighting and effects. Allow one managed owner per context. Pass
  Gradient settings directly as props, not as a `settings` object.
- **External Canvas:** put `ShaderGradient mode="external"` in the host's
  Threlte Canvas. The host owns renderer, camera, lighting, controls and effects;
  the gradient contributes mesh/time only. Managed camera, lighting, effect and
  camera-callback props are rejected in external mode. Do not dispose borrowed
  host resources.
- **One scheduler and render path:** use the existing Threlte scheduling and
  selected render path. Do not add an independent requestAnimationFrame ticker,
  second renderer or duplicate composer draw. Grain/effect rendering and normal
  rendering must not both draw the same frame.
- **GPU deformation bounds:** the owned gradient mesh disables CPU frustum
  rejection because the undeformed geometry bound does not contain shader-driven
  vertices. Keep this consistent across native adapters; do not recompute approximate
  bounds per frame or mutate a host's camera/renderer to compensate.
- **Explicit Source handles:** create `createGradientSource()` per component,
  tree or SSR request, never in a shared module singleton. The caller owns its
  terminal `dispose()` operation. Source and View detach their own resources but
  do not dispose the caller's handle. Release subscriptions and one-shot
  `requestFrame()` leases when their owner ends.
- **One producer, many mirrors:** `ShaderGradientSource` receives a required
  `source`, nested `gradient` managed props and nested `canvas` options. It always
  mounts its built-in managed Gradient; its children add scene content rather
  than replace that Gradient. Views copy completed frames into 2D canvases with
  centered cover sizing. They are not independent cameras, renderers or pointer
  forwarders. A completed frame/canvas is borrowed for synchronous use only;
  copy its pixels immediately if retaining output. Do not retain the borrowed
  canvas/frame as a stable snapshot or read an unfinished draw.
- **Bounded backing stores:** Source defaults to 1024 × 1024, pixel density 1
  and maximum dimension 2048; View defaults to pixel density 1 and maximum
  dimension 2048. Preserve positive-size rounding and density bounds rather
  than allowing unbounded DPR-driven allocations.
- **SSR isolation:** no browser globals, WebGL construction or shared mutable
  renderer/handle state during server evaluation. Preserve fallback markup,
  hydration and independent concurrent requests; never solve SSR by disabling
  it or hiding a failure behind a browser-only import workaround.
- **Accessibility:** Source's producer wrapper is hidden, inert and
  `aria-hidden`; a Source fallback inside it is not a visible announcement.
  View is decorative (`aria-hidden`) by default. Put meaningful visible fallback
  UI adjacent to it or deliberately override the wrapper's `aria-hidden` for
  semantic fallback content. Canvas pixels are not accessible text. Keep actual
  DOM controls, focus behavior and keyboard alternatives accessible; do not
  promise built-in orbit keyboard controls.
- **Motion and failure:** respect reduced motion, visibility, lazy activation
  and explicit activity without accumulating timers or replaying hidden elapsed
  time. Reduced motion stops time animation, not all drawing: props, camera,
  resize and HDR completion can request a one-shot redraw. Preserve fallback,
  error, context-loss/restoration and terminal disposal behavior; do not swallow
  failures or invent a nonexistent Canvas/Source `onReady` callback.

Core ships an HDR manifest, not HDR binaries. Checked-in assets are
`packages/ui/assets/hdr/{city,dawn,lobby}.hdr`. Copy them into the application's
public `hdr` directory and configure `envBasePath` as described in the examples;
remote hosting requires suitable CORS. Use the actual Three r186 HDRLoader
path, not a guessed private core binary import.

## Checks and what they establish

These are commands for the integration owner, not an instruction for parallel
editing agents to run overlapping gates. Agents in the documentation workflow
edit only; the owner integrates and qualifies once after all writers finish.

Use the installed Biome first, scoped to the files being changed; from the root:

```sh
bun run biome check --html-formatter-enabled=true packages/shadergradient-svelte/src/lib
```

Biome formatting/linting does not replace native Svelte analysis, typechecking,
or consumer compilation. A fallback is allowed only for a documented concrete
Biome-unsupported construct or a specifically required check that Biome cannot
perform—not merely because Prettier/ESLint configuration already exists. If a
Svelte formatting fallback is necessary, use the native package's installed
Prettier 3 with plugin 4, never root Prettier 2 with that plugin: the unsupported
combination previously emitted empty files despite a successful exit.

After building core, the Three engine and native, the smaller checks are:

```sh
bun run --filter @shadergradient/core typecheck
bun run --filter @shadergradient/svelte typecheck
bun run test:svelte:contracts
bun run test:svelte:types
bun run --filter example-svelte-dev check
bun run --filter example-svelte-dev build
bun run --filter example-sveltekit-dev check
bun run --filter example-sveltekit-dev build
```

- Core/native typechecks check their implementation declarations and Svelte
  diagnostics. They are not consumer runtime proof.
- `test:svelte:contracts` runs semantic settings/time unit contracts. It does not
  render a browser or certify shader pixels.
- `test:svelte:types` compiles positive and deliberately negative public consumer
  fixtures, including managed/external ownership, callbacks and snippets, against
  generated exports. It does not install, build or prepare consumers itself.
- Workspace app checks/builds exercise the local app compiler and Kit build;
  they do not establish independence from workspace aliases or dependencies.

For actual artifact qualification:

```sh
bun run test:svelte:packages
```

This builds and packs core, the Three engine and native, installs outside-workspace plain/Kit
lower/current consumers, and runs actual compiler, production, compiled SSR and
browser runtime qualification. Linux isolation requires Bubblewrap and a real
Bun 1.4.4 executable installed outside the checkout; the checkout is hidden from the
consumers. Its public-import graph and installed-byte checks are not mocks or
source-text assertions. It retains an owned manifest and evidence; see the
examples guide for the independent manual setup and artifact locations.

The canonical full browser gate is:

```sh
bun run playwright install chromium firefox webkit
bun run test:e2e
```

The runner requires the Linux browser/system dependencies and Xvfb described in
the [browser guide](tests/browser/README.md). `test:e2e` owns **one** preparation,
one packed runtime qualification and serial browser project waves. Do not run
`prepare:e2e && test:e2e`; do not launch competing preparations. Native projects
have a preparation guard: directly invoking Playwright is not an equivalent
native entry point. Use `bun run test:e2e:native` for the native subset or
`bun run test:e2e:legacy` for legacy-only execution. A preparation-only run is
`bun run prepare:e2e`; reuse requires an unchanged validated manifest, not a bypass
of the guard. These subsets are not substitutes for the full final gate.

### Independent visual inspection

Use an isolated, named `playwright-cli` session to inspect real screenshots,
console diagnostics and asset responses. A canvas element or scene object is
not proof that its GPU program linked or that its output is correct. Preserve
failed captures and shader compiler logs before making a repair.

For a cross-framework comparison, freeze the complete Core preset, its declared
`uTime`, camera, shader, geometry, lighting and grain settings. Match the canvas
raster, DPR and backdrop; wait for actual completed frames and selected HDR
readiness. The playground's grain-blending control is an explicit override:
match it to the reference before judging noise differences. Record the actual
Three revision, output color space, GPU backend and uniforms beside each image.
Do not assume cross-revision PBR or glass output is pixel-identical.

Check responsive layouts as well as desktop canvases. Flex items containing a
canvas may need `min-w-0` to shrink below its intrinsic width; verify the Next
Glass Studio viewport and full-width controls remain usable without overflow.
Check light and dark browser color preferences too. Pair explicit backgrounds
with explicit foregrounds so inherited body theme colors cannot erase headings
or inactive controls; measure text contrast rather than inferring it from a
successful canvas draw.

Glass qualification requires actual opaque Three scene content behind the
subject and a real environment, not only a CSS background or a linked GPU
program. Verify recognizable refraction against an unobstructed-scene comparison
and environment highlights for all three shapes. Keep the camera, material and
paused time stable across comparison and view-only reset controls. The SDK glass
path uses opacity/transmission `1`, linear normalized tint vectors and
`roughness = 1 - reflection`; non-glass color conventions remain unchanged.

Next Glass Studio and the React studio's modern default use the public
`@shadergradient/react/webgpu` entry with Fiber `8.18.0`, React 18 and Three r186.
The React studio's explicit classic comparison uses that app's same r186 graph;
the SDK's legacy development dependencies still include Three r169. Preserve
consumer-local declaration resolution and the workspace's optional
`@types/three` peer extensions; do not substitute type casts or a global Three
upgrade for the selected lane's actual graph.
For Source/View, verify the actual completed-frame crop oracle and wait for
ResizeObserver/copy settlement after resizing a paused view, not just a Svelte
tick. Bulk image judgments require a frozen rubric and direct adjudication of
flagged frames; they do not replace execution.

Targeted inspection and repair checks do not renew the frozen full release
qualification. Run the final gates on one unchanged repaired candidate before
publication or claiming release readiness.

### Performance characterization

`tests/svelte/performance.mjs` consumes an actual retained F26 preparation
manifest for the same packed candidate. It does not prepare artifacts or own the
supplied servers. Use the instrumented workspace native and Vue fixture launch
commands in the browser guide. This is source-correlated workspace profiling,
not a claim that a packed production page was profiled. Do not substitute
arbitrary starter URLs or mutate candidate inputs after preparation. Keep those
owned servers alive for the run. With `NATIVE_URL`,
`VUE_URL`, `MANIFEST` and a uniquely owned on-disk `EVIDENCE_DIR` set to those
actual resources:

```sh
node tests/svelte/performance.mjs \
  --native-url "$NATIVE_URL" \
  --vue-url "$VUE_URL" \
  --manifest "$MANIFEST" \
  --output-dir "$EVIDENCE_DIR" \
  --cycles 100
```

Exactly 100 complete measured cycles after warm-up are required. The harness
records six allocation profiles, two heap snapshots, source/served-byte identity,
resource disposal and same-backend Vue observations. The existing harness records
candidate inputs but does not yet reject every changed preparation input; final
qualification requires the shared prepared-consumer freshness gate. Inspect and
adjudicate allocation/heap flags against their actual source: passing counters
alone are not zero allocation or GPU/driver leak proof. Do not shorten timings, remove
assertions, suppress traces or switch backends to erase a failure.

### Existing framework regressions

Build neutral core and the Three engine first, then preserve the existing framework/UI build lanes:

```sh
bun run --filter @shadergradient/react build
bun run --filter @shadergradient/vue build
bun run --filter ui build
(cd packages/shadergradient && bun run tsup --config tsup.framer.config.ts --out-dir dist-framer)
bun run --filter @shadergradient/framer-plugin build
bun run --filter @shadergradient/figma-plugin plugin:build
```

Keep the Framer bundle in the separate `dist-framer` output: do not replace the
normal React package output while qualifying its consumers. Framer/Figma bundle
builds and shared UI regressions are not proof inside the hosted editors. Record
pre-existing failures with their original scope and evidence; do not silently
repin dependencies, suppress the baseline or claim every legacy path passes.
The integration runner explicitly retains the F02 baseline of 22 known product
failures and 24 unexercised editor/Next limits. This is not a native regression
waiver or authorization for a blanket legacy upgrade.

## Scoped formatting

For native SDK source only, the package's `format:check` and `format` scripts
select Biome with its HTML/Svelte formatter enabled:

```sh
bun run --filter @shadergradient/svelte format:check
bun run --filter @shadergradient/svelte format
```

For narrower edits, pass the changed paths to the installed root CLI instead:
`bun run biome format --html-formatter-enabled=true --write packages/shadergradient-svelte/src/lib/Mesh.svelte`.
Use the concrete unsupported/required-check fallback rule above; existing
Prettier setup alone is not a reason to bypass Biome. Never combine root
Prettier 2 with the native Svelte plugin. Formatting remains separate from
`bun run --filter @shadergradient/svelte typecheck` and app `check` scripts.
Do not run repository-wide formatters as incidental cleanup. During parallel
agent work, leave formatting to the single integration owner after the union of
edits; agents do not run these commands.

## Reproducible local package trio

For a manual consumer install, choose a new absolute directory outside the
checkout (the example below uses `/var/tmp/shadergradient-native-manual-pack`).
Do not reuse another person's evidence directory.

```sh
mkdir /var/tmp/shadergradient-native-manual-pack
bun run --filter @shadergradient/core build
bun run --filter @shadergradient/three build
bun run --filter @shadergradient/svelte build
bun --cwd packages/shadergradient-core pm pack --destination /var/tmp/shadergradient-native-manual-pack
bun --cwd packages/shadergradient-three pm pack --destination /var/tmp/shadergradient-native-manual-pack
bun --cwd packages/shadergradient-svelte pm pack --destination /var/tmp/shadergradient-native-manual-pack
```

The resulting artifacts are `shadergradient-core-0.1.0.tgz`,
`shadergradient-three-0.1.0.tgz` and `shadergradient-svelte-0.1.0.tgz`. Install
**all three** into each independently scaffolded outside-workspace app. In that
app's `package.json`, merge these actual dependency and override paths:

```json
{
  "dependencies": {
    "@shadergradient/core": "file:/var/tmp/shadergradient-native-manual-pack/shadergradient-core-0.1.0.tgz",
    "@shadergradient/three": "file:/var/tmp/shadergradient-native-manual-pack/shadergradient-three-0.1.0.tgz",
    "@shadergradient/svelte": "file:/var/tmp/shadergradient-native-manual-pack/shadergradient-svelte-0.1.0.tgz"
  },
  "overrides": {
    "@shadergradient/core": "file:/var/tmp/shadergradient-native-manual-pack/shadergradient-core-0.1.0.tgz",
    "@shadergradient/three": "file:/var/tmp/shadergradient-native-manual-pack/shadergradient-three-0.1.0.tgz"
  }
}
```

Packed native depends on core and the Three engine `^0.1.0`; merely adding
direct tarballs does not replace transitive resolution. Both file overrides
prevent registry lookups or accidentally qualifying different artifacts. Follow the
[examples guide](apps/examples/README.md) for complete plain Svelte and Kit
scaffolding, exact peer/tool installation, self-contained components, builds and
SSR execution. Keep Kit SSR enabled and use public exports. Registry installation
instructions become applicable only after a separately authorized publication of
all three packages; they are not a promise that these versions exist remotely.

## Observed support, limitations and evidence ownership

The historical pre-common-engine qualification baseline recorded 34 browser projects, 1,808
rows: 1,684 passes and 124 adjudicated applicability skips, with zero unexpected,
flaky, unexecuted or unknown outcomes. All four outside-workspace packed
lower/current plain/Kit consumers passed runtime and SSR/type gates. This is a
local image-equivalent matrix, **not an actual hosted GitHub Actions run**.
Firefox WebGL2 worked both headless and headed using Mesa llvmpipe; the suite uses
headed Xvfb at 2560 × 2160. Do not repeat the obsolete claim that Firefox headless
WebGL is unavailable.

Touch projects emulate devices rather than exercise real phones/tablets.
Firefox uses `hasTouch=true` with `isMobile=false`; Firefox/WebKit lack the public
trusted touchMove operation used by Chromium, but actual tap, mouse and keyboard
scenarios execute. Protocol limits are not a blanket waiver of required paths.
WebKit privacy GPU labels are not physical-device proof. Hosted Framer/Figma
editors and real mobile hardware remain outside the demonstrated support.

F27's ordinary Chromium `launchOptions: {}` run observed SwiftShader and completed
100 cycles, 1,796 checks, six profiles and two heaps; all 57 allocation and 15 heap
flags were adjudicated. Overall JavaScript heap grew approximately 16.0 to
18.0 MB: this is not universal zero allocation. The separate opt-in
`E2E_CHROMIUM_VULKAN=1` AMD/RADV stress run crashed native Chromium with SIGFPE
(`FPE_INTDIV`, code 136). It is **not fixed** and is not a successful hardware
100-cycle result; no SDK cause has been established. Preserve that evidence
rather than claiming all hardware passes or applying speculative production fixes.

Acquire resources under a unique owner before starting work; register partially
acquired browsers, contexts, process groups, servers, temporary configurations
and directories so interruption cleans them up too. The performance harness owns
its browser/contexts, not the supplied servers. Preserve release/disposal evidence
and stop only owned processes; inspect cleanup failures rather than hiding them.
The package preparation budget is 4 GiB. Integration budgets include 3 GiB active
browser reports and 12 GiB for the whole owned CI tree; performance records caps
of 80 files / 256 MiB, two contexts, six profiles, two heaps and a 20-minute
deadline. Heap capture has separate raw/compressed bounds in its receipt.

Retain canonical lossless ZIP/HTML/JSON attachments and hashes, including failure
evidence. The integration retention policy keeps at most three verified inactive
owned runs up to 14 days old; hosted artifact retention is 14 days. Never prune
active or unknown owners, shared Bun/historical pnpm/browser caches, or unique proof. Archive
verification must cover contents and hashes before retiring expanded evidence;
no broad filesystem prune is an acceptable cleanup strategy.

## Release preparation is not publication

This guide does not authorize publishing, committing, pushing or syncing remotes.
The root `release` script invokes Changesets publish; it is not a local
qualification command and must not be used as one. Review all three public
artifacts, exports, declarations, licenses, notices and
consumer evidence in the separately authorized release-preparation work.

F29 documentation does not make the branch finally ready. F30 release preparation
and F31 remain separate work: F31 must qualify **one unchanged integrated
candidate** after documentation/release changes, with fresh full gates, current
100-cycle characterization and independent review. Do not mix receipts from
changed candidates or present the pre-final observations above as final approval.

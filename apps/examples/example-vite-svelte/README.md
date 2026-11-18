# Native Svelte + Vite shader studio

An independent Svelte 5 / Threlte 8 application using the public root
`@shadergradient/svelte` SDK, Core settings/presets and Three engine types.
No React/Vue runtime, checkout aliases or private SDK imports are required.

## Packages and commands

Use Bun 1.4.4 and the repository-supported Node range (^22.19.0 || ^24.11.0 || >=26.0.0). The manifest supports Svelte 5.40–5.57.3,
Threlte 8.6.1 and Three 0.186.1 (types 0.186.0). Vite/plugin/type tools are pinned
in this app, not inherited from the repository. Vite deduplicates the public
Svelte/Threlte/Three packages so one initialized native context owns the tree.

Core, Three engine and native Svelte are declared by their ordinary public names
at 0.1.0. **Those versions are not a claim of registry publication.** Before
publication, an integration owner must build and pack all three real packages and
supply exact public-name dependency overrides for those tarballs in a temporary
consumer preparation overlay, including transitive Core/engine resolutions.
Do not replace application dependencies with workspace links, private source
aliases, empty tarballs or absolute temporary paths. The integration owner alone
regenerates the app-local lock from the actual artifacts; a prior lock describing
old tarballs must not be used as evidence for current bytes.

Follow the [three-package portable handoff](../README.md#prepare-portable-public-package-consumers)
with `FRAMEWORK=svelte`. Carry the copied workspace, all three relative artifact
files and the real generated local lock; original-toolchain qualification is
separate from the lower/current peer matrix.

Once the named packages are available through the registry or the prepared
artifact overlay, copy this directory (without node_modules/build/dist/tarballs)
outside the checkout and use its own package boundary:

```sh
bun install --linker isolated # integration owner generates the actual bun.lock
bun install --linker isolated --frozen-lockfile
bun run check
bun run build
bun run preview --host 127.0.0.1 --port 3112
```

Use `bun run dev` for development on port 3012. Carry the consumer's root manifest
overrides and generated `bun.lock` with all three verified public tarballs.
Do not assume historical pnpm policy files enforce Bun peer or script policy.
These are qualification instructions, not claims of exercised checks.

## Explore

- All ten Core presets apply their full supported visual/time settings, with
  preset FOV and DPR sent separately to Canvas. Shape × shader selects all twelve
  variants; palettes, deformation, transforms, camera, HDR/ambient lighting,
  reflection, grain and axes remain editable.
- Auto requests WebGPU first; common WebGL2 explicitly selects the common renderer
  fallback. The status line reports the actual initialized backend and original
  native errors, not the preference or navigator.gpu.
- Pause keeps explicit edits and resize invalidation alive. Raw time changes seek;
  loop duration/range controls use Core's native semantics. Reduced motion is
  respected by default and is never advertised as an advancing clock.
- The query editor uses the public Core query resolver. Opening
  `/?preset=mint&shader=cosmic&type=sphere&animate=off&backend=webgl2`
  initializes that component's settings; encode color hashes as %23.
- “One explicit Source, two Views” demonstrates one producer and two native 2D
  mirror surfaces. The source factory receives only a label; dimensions/settings
  are Source component props. No mirror ticker or second scene scheduler exists.
- Dimensioned static palette fallback and accessible controls are SSR-safe.
  `src/App.svelte` accepts an optional `initialQuery` for a plain compiled SSR
  consumer; the browser entry supplies location.search without a server global.
- HDR uses the SDK's public remote asset manifest. An offline/failed environment
  remains an original visible error and cannot qualify final-ready output.

## Bounded observation

The component owns client-only `window.packedGradientStarter` with
`observe()` and idempotent async `unmount()`. Unmount removes its Canvas/Source
and waits for actual aggregate native retirement acknowledgments, including old
surfaces retired by explicit recreation. Cleanup failure rejects the original
error and remains non-disposed; the terminal hook is retained after removal.
Canvas alone disposes its renderer.

The app-local initialized snippet probe uses public Svelte context inspection,
public Engine lifecycle types and the real Threlte renderer/scene. Per-instance
render/renderAsync wrappers forward original this/arguments/result and restore
owned descriptors. Selected direct versus fullscreen-grain output is observed
from actual default-framebuffer rendering, then accepted only with a synchronous
lifecycle completed-output receipt and ready/disabled environment. Borrowed frame
canvases are never retained. Pipeline instance counts and raw elapsed time remain
null where not observable. `finalFrame.resolvedTime` reads the actual material
`uTime` after Core projection, before shader `uSpeed` multiplication—not the input
setting. Historical errors
are bounded and never overwritten with decorative success.

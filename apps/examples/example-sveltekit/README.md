# Native SvelteKit shader studio

An ordinary server-rendered SvelteKit 3.1 application with the public native
Svelte 5 / Threlte 8 ShaderGradient SDK. It does not use React/Vue, disable SSR,
borrow repository code, or create a browser renderer on the server.

## Independent packages

Bun 1.4.4 and Node ^22.19.0 || ^24.11.0 || >=26.0.0 are required. The app supports Svelte
5.40–5.57.3 with Threlte 8.6.1 and Three 0.186.1 (types 0.186.0). Kit, adapter-node,
Vite, TypeScript and check tools are app-local pinned dependencies.

The public Core, Three engine and native Svelte 0.1.0 package names are ordinary
manifest dependencies, **not a claim that these prereleases are published**.
Before publication the integration owner builds/packs all three genuine packages
and supplies exact public-name tarball overrides in a temporary consumer overlay,
including all transitive Core/engine references. No file/absolute/workspace source
specifier belongs in this app manifest. The owner generates the local lock from
those actual artifacts, never hand-authored integrities or a stale earlier pack.

The [portable three-package handoff](../README.md#prepare-portable-public-package-consumers),
with `FRAMEWORK=kit`, stages this exact app and its own toolchain. Keep all three
relative artifact files and the manager-generated local lock with the copied
workspace. The canonical original-starter gate is separate from the lower/current
peer matrix and does not substitute that matrix's tools/configuration.

Use the harness-prepared copy outside the checkout, excluding installed/generated
content and stale tarballs. Carry its root manifest overrides and actual `bun.lock`;
historical pnpm policy files do not establish Bun peer/engine enforcement.
Proceed only with verified local artifacts, or after actual registry publication:

```sh
bun install --linker isolated
bun install --linker isolated --frozen-lockfile
bun run check
bun run build
bun run preview --host 127.0.0.1 --port 3113
# Production adapter-node server after build (start explicitly invokes Node):
HOST=127.0.0.1 PORT=3113 bun run start
```

Use `bun run dev` for development; retain the generated lock for frozen installs.
Kit 3 config is inline in vite.config.js; check runs Kit sync before
svelte-check and build produces both client and server. Public dedupe selects one
Svelte/Threlte/Three context; no workspace-only alias is present. Never copy
node_modules, generated $app types, .svelte-kit or build output from another app.
The commands here are acceptance procedures, not exercised verification claims.

## Useful SSR and navigation

+page.server.ts returns each request's own validated preset, full query, title and
escaped bounded request label. No module-scoped mutable request data or Source
registry exists. Text, request diagnostics, all controls, and a dimensioned static
palette arrive as server HTML. Canvas owns the deferred client scene boundary.
The request key remounts a fresh component when Kit navigates to another query;
/away contains no scene, exercising retirement and fresh mounting on return.

Compare concurrently:

- /?preset=halo&request=alpha
- /?preset=mint&request=beta&shader=cosmic&type=sphere&animate=off&backend=webgl2

The data-request-label and data-request-preset attributes identify the response.
SSR must have useful content and zero canvas/HDR activity; hydration uses the same
request-local settings. Ordinary navigation remains enabled.

## Studio controls

All ten full Core presets and all twelve shader/shape variants are available.
Palette, deformation, transform, camera/FOV/DPR, ambient/HDR lighting, reflection,
grain and axes controls edit the actual public SDK props. The query editor invokes
Core's public resolver; query values override props and invalid values retain the
previous layer. Encode color hashes as %23.

Auto is WebGPU-first; explicit common WebGL2 uses the same native common pipeline.
The status shows the observed initialized backend, native RendererState and final
output readiness, never a requested preference presented as success. Original
errors remain visible, including HDR failures. Remote HDR assets must be reachable
or supplied through a real public asset base path in your application.

Pause prevents temporal work but not explicit edit/resize invalidation. Seek,
loop and range controls use native Core semantics, with reduced motion respected
by default. The explicit Source/two-Views option uses label-only factory options,
Source dimension/settings props, one producer, and no independent mirror ticker.
Recreate intentionally gives the scene a new native lifecycle; preset edits do not.

## Observation and retirement

The component's client-only window.packedGradientStarter exposes observe() and
idempotent async unmount(). It removes Canvas/Source and resolves only after every
actual native Canvas retirement acknowledgment, including retired/replaced
surfaces. Canvas alone disposes its owned renderer. Cleanup errors reject their
original typed object, remain non-disposed, and do not overwrite successor ready
state. Terminal metadata remains reachable after application/route removal.

An app-local initialized scene probe uses public Svelte getAllContexts, public
Engine lifecycle types, and public Threlte useThrelte. Actual per-renderer
render/renderAsync calls are counted by forwarding originals with unchanged
this/arguments/result and restoring exact owned descriptors. Actual
scene/default-framebuffer versus fullscreen output discriminates direct/grain;
only the synchronous selected completed lifecycle receipt plus actual environment
ready/disabled qualifies final-ready. No borrowed frame canvas is retained.
Pipeline instance count and raw elapsed time remain null when not observable.
`finalFrame.resolvedTime` instead reads the actual material `uTime` after Core
projection, before shader `uSpeed` multiplication—not the input setting.

The integration owner independently qualifies builds, plain SSR, useful Kit SSR,
hydration/request isolation, all variants, both backends, paused edits/resizes,
Source copying, original failures and aggregate teardown outside the checkout.
No such checks were run by the edit-only implementation worker.

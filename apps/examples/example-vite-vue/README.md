# ShaderGradient Vue + Vite

A standalone Vue 3.5 / Tres 5.9 modern `@shadergradient/vue/webgpu` consumer, using Three 0.186.1. Requires Node 22.19+.

Use Bun 1.4.4. After public-package preparation, run `bun run dev` and open http://localhost:3007. `bun run build` runs strict `vue-tsc` checking and creates the Vite production build. Before the new Core/Engine/framework releases are published, supply their current public package tarballs through root manifest overrides. Imports and dependencies must not point at checkout source or checked-in tarball filenames. Generate a real consumer `bun.lock`, then reproduce with `bun install --linker isolated --frozen-lockfile`.

Follow the [three-package portable staging procedure](../README.md#prepare-portable-public-package-consumers)
with `FRAMEWORK=vue`. Keep the original Vue/Tres/Vite/TypeScript versions and
configuration; a changed peer-matrix fixture is not this starter's acceptance.
Carry its manager-generated local lock, copied workspace and all three relative
artifact files when moving the bundle. Registry installation is a separate
postpublication procedure.

The explicit TypeScript type list includes `web-bluetooth`: Tres imports VueUse declarations that reference those browser types even when this demo does not use Bluetooth. Keep the direct `@types/web-bluetooth` development dependency; `skipLibCheck` remains disabled.

Every Core preset and all resolved palette, geometry, shader, camera, HDR, grain and time settings are editable. Select Auto for WebGPU with native common-WebGL2 fallback, or explicitly select Common WebGL2. `lightType=env` enables HDR; `3d` disables HDR. Drag to orbit. Pause and reduced-motion controls gate temporal work but permit explicit edits and resize. Query mode accepts a Gradient URL/query and overrides props until disabled. Original renderer and environment failures remain visible.

`App.vue` is server-importable and renders useful fallback content without creating a renderer. `main.ts` is the browser bootstrap. Public Vite dedupe selects one Three/Vue/Tres identity, without private SDK aliases or a React dependency graph.

The component-owned `window.packedGradientStarter` exposes metadata-only `observe()` and idempotent async `unmount()`. Final readiness requires selected completed output and ready/disabled HDR. Actual native renderer methods are forwarded unchanged and their instance descriptors restored at aggregate Canvas retirement. Borrowed frame canvases are never retained; Canvas alone disposes its renderer. `finalFrame.resolvedTime` reads the actual material `uTime` after Core projection, before shader `uSpeed` multiplication. Raw elapsed time, pipeline counts and post-scene late-frame metrics remain unknown (`null`). Async teardown waits for the aggregate Canvas callback and rejects the original cleanup error rather than claiming disposal.

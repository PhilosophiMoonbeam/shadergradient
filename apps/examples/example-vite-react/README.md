# ShaderGradient React + Vite

A standalone React 18.3.1 / Fiber 8.18 modern `@shadergradient/react/webgpu` consumer, using Three 0.186.1. Requires Node 22.19+.

Use Bun 1.4.4. After the public-package preparation below, run `bun run dev`. `bun run build` performs strict TypeScript checking and creates the Vite production build. Before the new Core/Engine/framework releases are published, supply their current public package tarballs through root manifest overrides; do not replace imports with checkout paths. Dependency declarations deliberately describe the eventual public packages, not local tarball filenames.

For an independently movable prepublication bundle, follow the
[three-package staging procedure](../README.md#prepare-portable-public-package-consumers)
with `FRAMEWORK=react`. Preserve the root manifest's React ambient-type overrides
alongside the harness's SDK tarball overrides.
`tsconfig.node.json` explicitly selects Node types; the original TypeScript 5.8
build must not accidentally include Three/browser ambient declarations.
Use the genuinely generated `bun.lock` and `bun install --linker isolated --frozen-lockfile`
in the outside-checkout consumer; historical locks do not qualify current bytes.

The editor exposes every Core preset and all resolved palette, geometry, shader, camera, HDR, grain and time settings. Select Auto for WebGPU with native common-WebGL2 fallback, or explicitly select Common WebGL2. `lightType=env` enables HDR; `3d` disables HDR. Drag to orbit. Active and reduced-motion controls gate temporal work, not explicit paused edits or resize. Query mode accepts a Gradient URL/query and overrides the prop editor until disabled. Renderer and environment failures remain visible.

`App.tsx` is server-importable and renders useful static fallback content without creating a renderer. `main.tsx` is the browser bootstrap. Vite's public dedupe configuration selects one Three/React/Fiber identity; it uses no SDK source aliases. Keep exact React ambient type overrides aligned when qualifying React 19/Fiber 9.

The client-owned `window.packedGradientStarter` exposes `observe()` metadata and idempotent async `unmount()`. Readiness requires a synchronous selected completed-frame callback and ready/disabled HDR. The helper forwards actual native renderer methods and restores their instance descriptors at aggregate Canvas retirement; it never disposes the renderer or stores borrowed frame canvases. `finalFrame.resolvedTime` reads the actual material `uTime` after Core projection, before shader `uSpeed` multiplication. Raw elapsed time, pipeline instance counts and post-scene late-frame counts remain unknown (`null`), not inferred from settings. Teardown waits for Canvas's aggregate retirement callback and rejects its original cleanup error.

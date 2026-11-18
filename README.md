# Shader Gradient v2

Customizable 3D, moving gradient for React. The v2 package is lean: it only ships the `ShaderGradient` renderer (and its canvas helper), while the stateless UI pieces now live in the separate `@shadergradient/ui` package.

![Intro](./assets/intro.gif)

# Table of contents

- 📦 [Installation](#installation)
- 📦 [Packages](#packages)
- 💻 [Usage](#usage)
- 📚 [Examples](#examples)
- 🎤 [Conference Talks](#conference-talks)
- 📝 [Contributing](#contributing)
- 🚀 [Future Plan](#future-plan)
- ⚖️ [License](#license)

# Installation

## Figma

[Figma Plugin](https://www.figma.com/community/plugin/1203016883447870818)

## Framer

[Framer Component (Copy this URL and paste it on Framer Canvas)](https://framer.com/m/ShaderGradient-oWuS.js)

## React

Install the released renderer and its runtime peers into your application with
Bun 1.4.4. The commands below target React 19; keep `react` and `react-dom` on the
same version. Unpublished Core/Three/Svelte 0.1 consumers instead require the
[public local-tarball preparation](./apps/examples/README.md#prepare-portable-public-package-consumers);
do not attempt their registry installation before actual publication.

```
bun add @shadergradient/react react@^19 react-dom@^19 @react-three/fiber@^9 three three-stdlib camera-controls use-sync-external-store@^1.4.0
bun add -D @types/three
```

Need the stateless control surfaces? Pull them from the `@shadergradient/ui` package (ESM build used by Framer/Figma), not from `@shadergradient/react`.

### Compatibility matrix

`@shadergradient/react` itself works on React 18 or 19, but the right `@react-three/fiber` version depends on your environment. **For Next.js 15 App Router specifically**, you must use R3F v9 + React 19 — R3F v8 is structurally incompatible with the App Router's vendored React 19 canary (see [#138](https://github.com/ruucm/shadergradient/issues/138) for the full trace).

| Environment                           | React          | @react-three/fiber   | three       |
| ------------------------------------- | -------------- | -------------------- | ----------- |
| **Next 15 — App Router**              | `^19.0.0`      | `^9.0.0`             | `>=0.158.0` |
| Next 14 / Next 15 Pages / Vite / etc. | `^18` or `^19` | matching `8.x`/`9.x` | `>=0.158.0` |

No `next.config` aliases or `transpilePackages` entries are required when you stay on these combinations.

For React 18 applications, use `react@^18 react-dom@^18 @react-three/fiber@^8`
instead of the three React 19/Fiber 9 packages in those commands. TypeScript
applications should also match `@types/react` and `@types/react-dom` to their
React major. The checked-in Vite React starter remains React `18.3.1`/Fiber
`8.18.0`; upgrading it to React 19 requires updating both runtime packages and
both type packages together, including its root manifest type overrides.

Explicitly install `use-sync-external-store@^1.4.0` for either React major.
Fiber `9.0.0` uses `zustand/traditional`, whose
[selector hook requires this package](https://github.com/pmndrs/zustand/blob/main/docs/reference/hooks/use-store-with-equality-fn.md).
Zustand declares it as an optional peer because other Zustand entry points do
not need it; it is required for this Fiber path, including server imports.
[`use-sync-external-store@1.4.0`](https://registry.npmjs.org/use-sync-external-store/1.4.0)
declares support for both React 18 and 19. Do not rely on a workspace's hoisted
copy or a package manager automatically installing optional peers. Keep the
[React/Fiber major pairing](https://r3f.docs.pmnd.rs/getting-started/installation)
even when using the additive `/webgpu` entry below.

### Local additive common-renderer entry

`@shadergradient/react/webgpu` is a separately built, unpublished entry; the
classic root above remains unchanged. Its native Fiber `ShaderGradientCanvas`
and `useGradientCanvas` have been exercised with React `18.3.1`/Fiber `8.18.0`
and React `19.2.0`/Fiber `9.8.2`, using Three `0.186.1`. Install the local Core,
Three-kernel and React tarballs together rather than aliasing workspace source.

Canvas defaults to `backend="auto"`: genuine WebGPU initialization selects
WebGPU or Three's common WebGL2 fallback. `backend="webgl2"` forces the latter;
the renderer class alone is not backend evidence. `onRendererState` distinguishes
initialization from successful physical final output. SSR keeps the stable
wrapper/fallback and hydrates normally.

The owning Canvas alone retires its renderer. Compatible initialized foreign
Fiber roots can be borrowed without disposing their renderer or changing their
camera, environment or controls. Pausing stops SDK time/draw/copy work while
explicit sizing and prop invalidations remain available. Callback observation
never executes host getter accessors or attests unobservable native output.
Scene replacement retires old SDK error observers; releasing the final observer
restores the original host callback without replacing newer host assignments.
Genuine native WebGPU error return/throw propagation and final host output were
exercised; the corresponding native WebGL2 error callback is capability-unavailable.

The same entry's native `ShaderGradient` consumes Core settings and time and
shares the r186 shader, geometry, HDR and grain kernel. Managed gradients own
camera, controls, environment and effects; external gradients own only their
mesh, material and time. Its feature qualification currently uses React
`18.3.1`/Fiber `8.18.0` on both common backends. Native Source/View are also
locally qualified for that cell; broader packed peer and final release
qualification remain separate gates.

The modern `onCameraUpdate` payload reports integer-degree azimuth/polar angles
and, when finite, either two-decimal `cDistance` for plane/water or `cameraZoom`
for a sphere. Those two scalar fields are mutually exclusive in the public type.

`ShaderGradientSource`, `ShaderGradientView` and `createGradientSource` use
explicit caller-owned handles. One Source owns one Canvas; Views copy its
completed final output into 2D canvases without creating another renderer.
Labels are diagnostic, not a global lookup key. Source/View never dispose a
supplied handle. Views keep fallback-only server/initial hydration HTML and
activate their canvas after client commit. An unrelated Source update does not
redraw a paused peer. A throwing Core frame subscriber keeps its original error
and does not retire a healthy renderer.

Create and dispose a client-owned handle in the same effect so development
StrictMode setup/cleanup replay receives a fresh owner:

```tsx
import { useEffect, useState } from 'react'
import {
  createGradientSource,
  ShaderGradientSource,
  ShaderGradientView,
} from '@shadergradient/react/webgpu'

export function MirroredGradient() {
  const [source, setSource] = useState<ReturnType<
    typeof createGradientSource
  > | null>(null)

  useEffect(() => {
    const next = createGradientSource({ label: 'preview' })
    setSource(next)
    return () => next.dispose()
  }, [])

  if (!source) return <p role='status'>Preparing shared gradient</p>

  return (
    <>
      <ShaderGradientSource
        source={source}
        width={640}
        height={360}
        gradient={{ type: 'plane', animate: 'off' }}
        canvas={{ backend: 'auto' }}
      />
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
        <ShaderGradientView source={source} style={{ height: 240 }} />
        <ShaderGradientView source={source} style={{ height: 240 }} />
      </div>
    </>
  )
}
```

## Vue 3 and Nuxt

Use `ShaderGradient` inside `ShaderGradientCanvas` from `@shadergradient/vue`.
See [installation and Vue/Nuxt usage](./packages/shadergradient-vue/README.md)
for installation commands, component examples, SSR fallbacks, and supported
dependency versions.

## Svelte 5 and SvelteKit

The native `@shadergradient/svelte` SDK uses Threlte, not a React bridge. It
provides managed gradients, mesh-only composition in a host-owned Threlte scene,
and one GPU Source mirrored into multiple 2D Views. Core, Three engine and native
packages are currently **local, unpublished `0.1.0` packages**, not registry releases.
See the [native SDK guide](./packages/shadergradient-svelte/README.md) for
availability, exact peers, SSR-safe examples, ownership, accessibility and limits,
and [Svelte contributor setup](./CONTRIBUTING-SVELTE.md) for all three local tarballs.

# Packages

- `@shadergradient/react`
  - Ships only the renderer: `ShaderGradient` and `ShaderGradientCanvas`.
  - No built-in store or controls. Use your own state or pair with `@shadergradient/ui`.
- `@shadergradient/ui`
  - Stateless UI/control components extracted from the core package for Framer/Figma usage.
  - Not published to npm; consumed as an ESM bundle (see `packages/ui`).
- `@shadergradient/vue`
  - Vue 3 renderer using TresJS, with an SSR-safe canvas for Nuxt usage.
  - See [Vue setup and Nuxt usage](./packages/shadergradient-vue/README.md).
- `@shadergradient/core`
  - Framework-neutral shaders, presets, settings/query/time behavior, explicit Source protocol and environment manifest.
  - Local, unpublished `0.1.0`; no framework or Three runtime dependency, and no HDR binaries.
- `@shadergradient/three`
  - Scoped Three r186 material, renderer lifecycle, HDR and grain kernel shared by native framework adapters.
  - Local, unpublished `0.1.0`; see the [kernel guide](./packages/shadergradient-three/README.md).
  - Additive modern rendering does not upgrade the existing React/Vue root entry's legacy scene peers.
- `@shadergradient/svelte`
  - Native Svelte 5/Threlte Canvas, Gradient, Source, View and explicit source handles.
  - Local, unpublished `0.1.0`; see the [native SDK guide](./packages/shadergradient-svelte/README.md).
- `shadergradient-old`
  - Legacy v1 package that bundled store + UI. Keep using this only if you rely on the old with-store build.

# Usage

Drop `ShaderGradient` inside `ShaderGradientCanvas` and drive it with props or a query string.

```tsx
import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/react'

function App() {
  return (
    <ShaderGradientCanvas
      style={{ position: 'absolute', inset: 0 }}
      pixelDensity={1.5}
      fov={45}
    >
      <ShaderGradient cDistance={32} cPolarAngle={125} />
    </ShaderGradientCanvas>
  )
}
```

Load settings from a URL (for example, one copied from [shadergradient.co/customize](https://www.shadergradient.co/customize)):

```tsx
<ShaderGradientCanvas>
  <ShaderGradient
    control='query'
    urlString='https://www.shadergradient.co/customize?animate=on&cDistance=3.6&cPolarAngle=90&color1=%2352ff89&color2=%23dbba95&color3=%23d0bce1&lightType=3d&shader=defaults&type=plane&uFrequency=5.5&uSpeed=0.4&uStrength=4'
  />
</ShaderGradientCanvas>
```

### Available Gradient Properties (Types)

```ts
type MeshT = {
  type?: 'plane' | 'sphere' | 'waterPlane'
  animate?: 'on' | 'off'
  uTime?: number
  uSpeed?: number
  uStrength?: number
  uDensity?: number
  uFrequency?: number
  uAmplitude?: number
  range?: 'enabled' | 'disabled' | string
  rangeStart?: number
  rangeEnd?: number
  loop?: 'on' | 'off'
  loopDuration?: number
  positionX?: number
  positionY?: number
  positionZ?: number
  rotationX?: number
  rotationY?: number
  rotationZ?: number
  color1?: string
  color2?: string
  color3?: string
  reflection?: number
  wireframe?: boolean
  shader?: string
  rotSpringOption?: any
  posSpringOption?: any
}

type GradientT = MeshT & {
  control?: 'query' | 'props'
  isFigmaPlugin?: boolean
  smoothTime?: number
  cAzimuthAngle?: number
  cPolarAngle?: number
  cDistance?: number
  cameraZoom?: number
  lightType?: '3d' | 'env'
  brightness?: number
  envPreset?: 'city' | 'dawn' | 'lobby'
  grain?: 'on' | 'off'
  grainBlending?: number
  zoomOut?: boolean
  toggleAxis?: boolean
  hoverState?: string
  enableTransition?: boolean
  enableCameraUpdate?: boolean
  urlString?: string
  onCameraUpdate?: (updates: Partial<GradientT>) => void
}
```

`ShaderGradientCanvas` also accepts `pixelDensity`, `fov`, `envBasePath`, GL overrides (`preserveDrawingBuffer`, `powerPreference`), and lazy-load controls (`lazyLoad`, `threshold`, `rootMargin`).

# Examples

- [Development apps versus standalone starters](./apps/examples/README.md)
- CRA Starter: [CodeSandbox](https://codesandbox.io/p/sandbox/github/ruucm/shadergradient/tree/main/apps/example-cra?file=%2Fsrc%2FApp.tsx)
- Next.js Starter (App Router): [CodeSandbox](https://codesandbox.io/p/sandbox/github/ruucm/shadergradient/tree/main/apps/example-nextjs-approuter)
- Next.js Starter: [CodeSandbox](https://codesandbox.io/p/sandbox/github/ruucm/shadergradient/tree/main/apps/example-nextjs)
- Vite + React Starter (React 18 by default; React 19 with matching Fiber/types): [CodeSandbox](https://codesandbox.io/p/sandbox/github/ruucm/shadergradient/tree/main/apps/examples/example-vite-react)
- [Vue + Vite Starter](./apps/examples/example-vite-vue/README.md)
- [Nuxt Starter](./apps/examples/example-nuxtjs/README.md)

Figma and Framer demos still use the UI package internally:

- [Figma GIF Example](https://framer.com/projects/shadergradient-co-package-origin--zugKWPH3hb4TzPLbtN8y-aV7Di?node=v1ySO756L)
- [Framer Remix (Login required)](https://framer.com/projects/new?duplicate=sJitbgOn6on6Savojbyk)

# Conference Talks

[![FEConf 2024 ShaderGradient](./assets/feconf.png)](https://www.youtube.com/watch?v=CSChpoiRTIY)

# Contributing

For Vue/Nuxt development, testing, and release notes, see the
[Vue contributor guide](./CONTRIBUTING-VUE.md).

## Setup

```
bun install --linker isolated --frozen-lockfile
```

## Start development

```
bun run dev
```

Root workspaces include immediate `apps/*` and `packages/*`, not nested starters.
Use `bun run --filter PACKAGE build` (or `dev` / `typecheck`) for a workspace,
and `bun --cwd DIR run SCRIPT` for an independent prepared consumer.
Use Biome first: `bunx @biomejs/biome check <paths>`. Framework compiler/type
checks are additional semantic checks Biome cannot perform. Other formatting or
linting needs a concrete unsupported syntax/check, not merely a legacy config.
The root `bun run test:e2e` owns one preparation; do not prepend preparation.
Keep explicit Node consumer/SSR checks on genuine Node.

## Release

```
bun run changeset
bun run version-packages
```

then commit changes (message like v1.x.x)

```sh
# Release to npm
bun run release

# Release it as ES Module (Hosted by GitHub Pages)
git push origin main
```

# Future Plan

- [x] Detatch framer-motion peer depenency (Seperate UI & Store Package)
- [x] Figma GIF Support
- [ ] More Shaders (Metalic, Glass, etc.)
- [x] Three.js version upgrade
- [x] Separate framer component bundles & shader gradient bundles
- [ ] Separate shader codes as a separate package, and make it reusable for JS, Vue, etc.
- [x] Framer Plugin
- [ ] Webflow Support
- [ ] Wix Support

# License

MIT © [ruucm](https://github.com/ruucm), [stone-skipper](https://github.com/stone-skipper)

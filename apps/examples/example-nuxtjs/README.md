# ShaderGradient Nuxt Starter

Standalone Nuxt 4 consumer example with SSR enabled, outside the monorepo
workspace. Requires Node 22.19+, 24.11+, or 26+ within the package's engine ranges.

## Before Publication

`@shadergradient/vue` is not published yet. This starter consumes a local package
tarball with no workspace dependencies or imports from repository source.
From the repository root, build/pack first. Before the consumer install lines,
the integration owner must stage this app outside checkout with verified public
Core/Three/Vue tarballs and complete root manifest overrides; use that prepared
directory instead of the source starter:

```sh
bun install --linker isolated --frozen-lockfile
bun run --filter @shadergradient/core build
bun run --filter @shadergradient/three build
bun run --filter @shadergradient/vue build
bun --cwd packages/shadergradient-vue pm pack --destination "$PWD/apps/examples/example-nuxtjs"
cd "$CONSUMER" # owner-prepared outside-checkout Nuxt consumer
bun install --linker isolated
bun install --linker isolated --frozen-lockfile
bun run dev
```

Open http://localhost:3008. Include the generated, Git-ignored tarball when copying
this folder outside the repository before publication. Repack and reinstall after
changing the library.

After publication, run
`bun add @shadergradient/vue@<published-version>` to replace
the tarball dependency and update the lockfile. No registry version is assumed
to exist yet.

## Nuxt Integration

Use Bun 1.4.4. Preserve the prepared consumer's root manifest overrides, verified
public Core/Three/Vue tarballs and genuinely generated `bun.lock` when copying.
The integration owner must supply all transitive SDK tarball overrides before
publication; packing Vue alone does not make unpublished Core/Three available.
Historical pnpm policy files do not establish Bun script/peer enforcement.

The page imports the components directly. `ShaderGradientCanvas` renders its
fallback on the server and initializes WebGL only after browser mounting. There
is no ShaderGradient Nuxt module or need to disable SSR for the page. The fixed
height reserves space before hydration; the pause control complements automatic
reduced-motion handling.

Use Biome first: `bunx @biomejs/biome check <paths>`. Nuxt/TypeScript type
checking is an additional semantic check Biome does not perform; an existing
`@nuxt/eslint` configuration alone is not a reason to bypass Biome.

```sh
bun run typecheck
bun run build
```

These commands do not verify browser hydration, GLSL compilation, or visual output.
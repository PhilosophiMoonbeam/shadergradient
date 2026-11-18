# Contributing to Vue/Nuxt Support

## Development

The changes on this branch are local, unpublished artifacts; a registry release
with the same package name does not establish that these changes are published.
Use the workspace apps or packed starters while reviewing the branch.

Use the repository's pinned **Bun 1.4.4** and supported Node engine range
(`^22.19.0 || ^24.11.0 || >=26.0.0`). From the repository root:

```sh
bun install --frozen-lockfile --linker isolated
bun run --filter @shadergradient/core build
bun run --filter @shadergradient/three build
bun run --filter @shadergradient/vue build
bun run --filter example-vue-dev dev
```

Build the public Core and Three dependencies before Vue: its build emits both
the classic root and the separate modern `/webgpu` entry. This does not upgrade
legacy renderer consumers; modern Three remains the engine's exact `0.186.1`.
Use `bun run --filter example-nuxtjs-dev dev` for Nuxt. The Vue development app
uses port 3005 and Nuxt uses 3006. Run
`bun run --filter @shadergradient/vue dev` in a separate terminal when editing
the library; the apps consume its built output.

For independent packaged consumers, follow the tarball instructions in the
[Vue starter](apps/examples/example-vite-vue/README.md) and
[Nuxt starter](apps/examples/example-nuxtjs/README.md). The
[example index](apps/examples/README.md) explains workspace versus standalone use.

## Validation

Run Biome first, scoped to the library and development apps:

```sh
bunx @biomejs/biome check packages/shadergradient-vue apps/example-vue-dev apps/example-nuxtjs-dev
```

Then run the complementary compiler/type and production-build checks:

```sh
bun run --filter @shadergradient/vue typecheck
bun run --filter @shadergradient/vue build
bun run --filter example-vue-dev build
bun run --filter example-nuxtjs-dev postinstall
bun run --filter example-nuxtjs-dev typecheck
bun run --filter example-nuxtjs-dev build
```

The library's typecheck runs `tsc --noEmit`; the Vue app's build runs
`vue-tsc --noEmit` before Vite. Nuxt's `postinstall` runs `nuxt prepare` to
regenerate framework types, and its typecheck runs `nuxt typecheck`. These are
semantic checks, not linters: Biome does not replace them or prove SSR behavior.
The root Biome configuration enables experimental full HTML/Vue support.
Use another formatter or linter only for a concrete unsupported syntax or
required check, not simply because a legacy ESLint configuration exists.

The Vue/Nuxt `lint` scripts now run Biome first. Supplemental ESLint retains
the configured Vue-specific `vue/valid-v-model`, `vue/valid-v-for` and
`vue/no-mutating-props` correctness checks; Biome's HTML/Vue parser alone does
not replace those directive and prop-mutation semantics. This is a concrete
framework check, not an exception for formatting or general TypeScript lint.

For the canonical browser/packed-consumer gate, follow the host prerequisites
in the [browser test guide](tests/browser/README.md), then run:

```sh
bun run playwright install --with-deps chromium firefox webkit
xvfb-run -a -s '-screen 0 2560x2160x24 -nolisten tcp' bun run test:e2e
```

`test:e2e` owns one preparation; do not prepend `prepare:e2e`. Preparation checks
fresh installed public JavaScript and declarations against the library builds.
Keep actual Node consumer/SSR checks on Node; launching scripts with Bun does
not change their runtime contract. The browser guide defines coverage and
limitations; these commands are instructions, not newly passing receipts.

## Before Release

When these branch changes are published, replace standalone tarball dependencies
with that actual published version and refresh their Bun lockfiles. A local pack
is not publication. The changeset belongs in the PR; the maintainer can combine
it with other changesets when preparing a release. Do not publish as part of
contributor validation.
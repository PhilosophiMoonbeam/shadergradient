# Standalone Examples

These folders are independent consumer starters, not workspace development apps.
Root workspaces are only immediate `apps/*` and `packages/*`. Use Bun **1.4.4**
(`packageManager: bun@1.4.4`), isolated installs and each prepared consumer's
genuinely generated `bun.lock`. Preserve root manifest overrides, including
React ambient-type bindings, when copying a prepared consumer outside checkout.

| Starter                                                | Framework             | ShaderGradient dependency                                              |
| ------------------------------------------------------ | --------------------- | ---------------------------------------------------------------------- |
| [example-nextjs](./example-nextjs/README.md)           | Next.js / React       | Published React package                                                |
| [example-vite-react](./example-vite-react/README.md)   | Vite / React          | Core + engine + React public packages; local packs before publication  |
| [example-vite-vue](./example-vite-vue/README.md)       | Vite / Vue            | Core + engine + Vue public packages; local packs before publication    |
| [example-nuxtjs](./example-nuxtjs/README.md)           | Nuxt / Vue            | Local release tarball until publication                                |
| [example-vite-svelte](./example-vite-svelte/README.md) | Plain Svelte 5 / Vite | Core + engine + Svelte public packages; local packs before publication |
| [example-sveltekit](./example-sveltekit/README.md)     | SvelteKit 3.1 / SSR   | Core + engine + Svelte public packages; local packs before publication |

The new Core/engine/adapters are not assumed to exist on npm. The four modern
starters keep ordinary public package dependencies; only the integration harness
supplies relative local-tarball overrides in a copied consumer. Carry all three
real artifacts and the manager-generated local lock when moving that copy.
Historical registry/older-pack locks are not qualification of current artifacts.
Never invent registry integrity values, use source aliases, or upgrade tools to
make a default starter pass. After actual publication, regenerate registry locks
from the real released versions. Installed dependencies and tarballs stay
untracked; these instructions do not publish anything.

The four modern starters include authentic `city.hdr`, `dawn.hdr` and
`lobby.hdr` files in `public/hdr` (Vite) or `static/hdr` (Kit). Their Canvas and
native Source use `envBasePath="/hdr/"`, so installed apps do not depend on a
checkout server or a remote HDR request. These unmodified consumer assets come
from `packages/ui/assets/hdr`; keep their filenames and bytes when copying a
starter. Core exports the environment manifest, not the HDR binaries.

For active library development, use the six workspace studios below. They
deliberately consume local public SDK builds. The independent starters above
consume packaged snapshots and need repacking and reinstallation after library
changes; this studio workflow does not change their dependencies or qualification.

## Linked workspace studios (not these starters)

From the repository root, use Bun 1.4.4 and the supported Node range below:

```sh
bun install --linker isolated --frozen-lockfile
bun run --filter @shadergradient/core build
bun run --filter @shadergradient/three build
bun run --filter @shadergradient/react build
bun run --filter @shadergradient/vue build
bun run --filter @shadergradient/svelte build
```

Run each desired server in a separate terminal:

| Workspace studio          | Root command                                                                        | URL                      |
| ------------------------- | ----------------------------------------------------------------------------------- | ------------------------ |
| React Color Studio | `bun run --filter example-react-dev dev --host 127.0.0.1 --port 3009 --strictPort` | `http://127.0.0.1:3009/` |
| Native Composition Studio | `bun run --filter example-svelte-dev dev --port 3110 --strictPort` | `http://127.0.0.1:3110/` |
| SvelteKit Page & Light | `bun run --filter example-sveltekit-dev dev --host 127.0.0.1 --port 3111 --strictPort` | `http://127.0.0.1:3111/` |
| Vue Palette Studio | `bun run --filter example-vue-dev dev --host 127.0.0.1 --strictPort` | `http://127.0.0.1:3005/` |
| Nuxt Scene Journal | `bun run --filter example-nuxtjs-dev dev --host 127.0.0.1` | `http://127.0.0.1:3006/` |
| Next Glass Studio | `bun run --filter example-nextjs-dev dev --hostname 127.0.0.1` | `http://127.0.0.1:3004/` |

Next also serves Canvas Study at `/customize-simple` and Time Study at `/loop`.
The linked React studio and independent Vite React starter use React 18.3.1 /
Fiber 8.18.0 with their own concrete Three lanes. A workspace build does not
establish independent packed installation or npm availability.

See [the six-studio contributor workflow](../../CONTRIBUTING-SVELTE.md#six-workspace-studios)
for each app's build/check commands and observation checklist: all ten complete
Core presets and full settings, native completed-frame Source/View mirrors
versus independent Canvas/host ownership, meaningful Kit/Nuxt SSR fallback and
navigation, and Next's actual camera/resolution and shader-time studies.
Glass needs opaque Three scene content and real HDR/environment light, not a
CSS backdrop. Inspect reduced motion, paused edits, loading/error/context-loss
states, keyboard controls and mobile layouts rather than treating a canvas
element as proof of rendered output.

`apps/demo-studio.css` shares presentation only among workspace demos; it is not
an SDK export and is not required by these independent starters. App-only styling
needs no SDK Changeset; the prior SDK glass Changeset retains its own scope.
These reproduction instructions make no full release, F31, cross-engine or
performance qualification claim. Keep existing failure evidence and run the
single-preparation full browser gate described in the contributor guide.

## Native Svelte starters

The native adapter is additive: these starters use `@shadergradient/svelte`, not
a React bridge. For linked SDK development use `apps/example-svelte-dev` and
`apps/example-sveltekit-dev`; independent starters instead exercise packaged
snapshots. See the [native package guide](../../packages/shadergradient-svelte/README.md)
for Canvas/Gradient and Source/View ownership, and the
[Svelte contributor guide](../../CONTRIBUTING-SVELTE.md) for the full qualification
matrix and development workflow.

Use Bun **1.4.4** and the repository-supported Node range
**^22.19.0 || ^24.11.0 || >=26.0.0** (historical qualification used Node **24.15.0**).
The current starters pin Svelte **5.57.3**, Threlte **8.6.1** and Three
**0.186.1**. Historical pnpm policy files do not prove Bun behavior.
Install inside the outside-checkout prepared consumer with its manifest overrides,
relative artifacts and actual generated `bun.lock`.

### Prepare portable public-package consumers

This procedure applies to **React, Vue, plain Svelte and Kit**. Use the original
app's own manifest, compiler, Vite configuration and tools—not a peer-matrix
overlay. The supported-peer matrix is a separate qualification.

From an installed checkout, build and pack the actual public packages:

```sh
REPO="$PWD"
ARTIFACTS="$(mktemp -d /var/tmp/shadergradient-starter-packs.XXXXXX)"
export REPO ARTIFACTS
bun run --filter @shadergradient/core build
bun run --filter @shadergradient/three build
bun run --filter @shadergradient/react build
bun run --filter @shadergradient/vue build
bun run --filter @shadergradient/svelte build
for PACKAGE in shadergradient-core shadergradient-three shadergradient shadergradient-vue shadergradient-svelte; do
  bun --cwd "$REPO/packages/$PACKAGE" pm pack --destination "$ARTIFACTS"
done
```

The integration owner supplies fresh SHA-verified public Core, Three engine and
framework tarballs to the current consumer harness. It stages the original app
outside checkout, pins direct and transitive public SDK names through root
manifest overrides, preserves React ambient-type overrides, and carries relative
artifact files with the consumer. No workspace/file source import or private-source
alias is acceptable. Core/Three/Svelte 0.1 registry requests currently return 404;
registry installation is available only after actual matching publication.

Use the owner-prepared consumer as `CONSUMER` below. Historical source locks remain
reference evidence only; do not relabel them as Bun-generated locks.

Generate the local lock and exercise the app's own commands:

```sh
cd "$CONSUMER"
bun install --linker isolated
bun install --linker isolated --frozen-lockfile
# Plain Svelte and Kit:
bun run check
# All four apps (React/Vue include their own strict type checks):
bun run build
bun run preview --host 127.0.0.1 --port 3112
# Kit's actual adapter-node SSR, after stopping its preview (start invokes Node):
HOST=127.0.0.1 PORT=3113 bun run start
```

Keep the generated lock, copied workspace and `.qualification/artifacts` together.
Move the **whole staged bundle**, excluding `node_modules` and generated outputs,
then install with `--frozen-lockfile`. Different SDK bytes require new
digest-qualified tarball names and a newly generated lock; an “Already up to
date” message is not freshness proof. Preserve old failure/lock evidence before
replacing owned disposable copies. Do not clear shared dependency stores.

Bun has no native strict-peer install flag. Qualification must inspect the actual
installed graph: real providers, version ranges, present optional peers, ambient
type bindings and Node engine compatibility. A successful install alone does not
prove this gate or rendering. Historical packageExtensions configuration is not
proof of undocumented Bun semantics.

For Kit, compare `/?preset=halo&request=alpha` and
`/?preset=mint&request=beta` without JavaScript, then hydrate and navigate through
`/away`. Useful request-local fallback HTML, zero SSR renderer/HDR activity, real
native pixels and aggregate retirement are separate requirements.
`window.packedGradientStarter.observe().finalFrame.resolvedTime` observes the
actual material `uTime` after Core projection, **before** shader `uSpeed`
multiplication; raw elapsed time remains unavailable where not observable.

The canonical `bun run test:e2e` command already owns **one preparation phase**. It
stages these four unmodified default-toolchain apps as `originalStarters`,
separately from lower/current peer cells, checks actual compiler dependency
graphs and compiled SSR, serves production output with the checkout hidden, and
qualifies controls/backend/time/resize/retirement. Do not prepend preparation or
treat a build, canvas element, CSS palette or requested backend as render proof.
See the [browser guide](../../tests/browser/README.md).

Use Biome first: `bunx @biomejs/biome check <paths>`. Framework `check`,
`vue-tsc` and TypeScript builds remain necessary for compiler/type semantics
Biome does not check. Another formatter/linter requires a demonstrated unsupported
syntax or semantic check, not merely an existing configuration.

Temporary pack/bundle directories are owned local inspection resources: keep
them only while needed, stop their previews first, and remove only directories
you created. No registry publication, cross-engine/performance acceptance or
F31 completion is implied by these setup commands.

# Native Svelte compatibility matrix

## Evidence status

**The orchestrator accepted all nine cells after executing them:** eight plain-Svelte combinations and the actual Kit 3.1 production consumer. Each passed raw neutral ESM import, compiled SSR with no server canvas, real hydration, all twelve shader/geometry renders and unmount/remount. This is pre-extraction fixture evidence, not final native-package certification. `matrix.json` records conservative implementation bounds; cell-local `advertisedBounds` remain null because each cell proves its exact tuple, not an independent publication range.

Parent-observed initial current-cell installation **failed** strict peer resolution: Vite **8.2.1** requires optional peer esbuild `^0.27.0 || ^0.28.0`, while the initial fixture pinned **0.25.10**. The complete failed-install output is retained in parent execution artifact `artifact://179`; preparation itself succeeded, but no runtime compatibility follows. The four Vite 8 plain cells and Kit cell now pin registry-confirmed **esbuild 0.28.1**; Vite 7 floor cells retain **0.25.10**. Strict peer checks remain enabled; the original failed attempt is not erased or relabeled as passing.

The parent subsequently observed current-cell **raw neutral import, compiled SSR with zero server canvas and client production build passing**, followed by a browser-harness failure: `TypeError` because `chromium` was undefined. The fixture-scoped Playwright CommonJS entry exposed only a default export through the original dynamic import. Parent retained the complete result as `evidence/matrix-current-before-loader-fix.json` and original output `artifact://182`. The harness now uses its existing fixture-scoped `createRequire` to load Playwright; no browser/rendering success is inferred before the parent reruns it. The parent also observed an ignored esbuild build-script warning; every isolated manifest now explicitly approves **only esbuild** through `pnpm.onlyBuiltDependencies`, without changing root policy. `observations.json` preserves both reported failures and their corrections.

All eight plain cells passed (`artifact://210`, with the current cell in `artifact://190`), and corrected Kit qualification passed (`artifact://222`). Parent acceptance inspected every retained JSON result: twelve passing cases per cell, zero shader/page errors, exact hydration, zero SSR canvases and one remounted canvas. The accepted result/lock hashes are indexed externally in `/home/bbferko/.cache/shadergradient-a0q/evidence/f03-accepted-matrix.json`. These cells used Playwright **1.62.1** and Chromium **151.0.7922.34**; the separate initial three-engine capability probe used root Playwright **1.63.0**, not this browser version.

Kit's first build failed with `config_file_unsupported` because Kit **3.1** no longer accepts `svelte.config.js`; it also reported missing generated `$app/tsconfig`. That failed result remains in the Kit cell's results/history. The corrected fixture configures `sveltekit({ adapter: adapter() })` directly in `vite.config.js` and removes the legacy file. Preparation invokes the **installed Kit 3.1 `svelte-kit sync` CLI** after writing the route and `tsconfig.json`; Kit bootstraps/generates its own configuration. The corrected production build, HTTP SSR response, exact-response hydration and twelve shader cases passed. Initial esbuild preparation still warned about `$app/tsconfig` before sync; that diagnostic is preserved, not promoted into a failed runtime or hidden by a handwritten placeholder.

These fixtures qualify the pre-extraction canonical shader/data/material approach, not the final `@shadergradient/core` or `@shadergradient/svelte` package. There is no fabricated core dependency. F26 owns actual packed-package certification. Previously observed feasibility at Svelte **5.57.1** in `SVELTE-ASSESSMENT.md` is not evidence for these **5.57.3** candidate cells.

## Candidate cells and isolated toolchains

All versions below are exact manifest pins. The eight plain consumers span the full 2 × 2 × 2 Cartesian product, so Svelte and Threlte floor failures can be distinguished from Three shader failures.

| Cell               | Svelte | Threlte core | Three   | Vite  | Svelte plugin | Status                                |
| ------------------ | ------ | ------------ | ------- | ----- | ------------- | ------------------------------------- |
| `p-s540-t800-r180` | 5.40.0 | 8.0.0        | 0.180.0 | 7.1.4 | 6.2.1         | Passed (parent)                       |
| `p-s540-t800-r186` | 5.40.0 | 8.0.0        | 0.186.1 | 7.1.4 | 6.2.1         | Passed (parent)                       |
| `p-s540-t861-r180` | 5.40.0 | 8.6.1        | 0.180.0 | 7.1.4 | 6.2.1         | Passed (parent)                       |
| `p-s540-t861-r186` | 5.40.0 | 8.6.1        | 0.186.1 | 7.1.4 | 6.2.1         | Passed (parent)                       |
| `p-s557-t800-r180` | 5.57.3 | 8.0.0        | 0.180.0 | 8.2.1 | 7.3.0         | Passed (parent)                       |
| `p-s557-t800-r186` | 5.57.3 | 8.0.0        | 0.186.1 | 8.2.1 | 7.3.0         | Passed (parent)                       |
| `p-s557-t861-r180` | 5.57.3 | 8.6.1        | 0.180.0 | 8.2.1 | 7.3.0         | Passed (parent)                       |
| `p-s557-t861-r186` | 5.57.3 | 8.6.1        | 0.186.1 | 8.2.1 | 7.3.0         | Passed (parent)                       |
| `kit-current`      | 5.57.3 | 8.6.1        | 0.186.1 | 8.2.1 | 7.3.0         | Passed after configuration correction |

The Kit cell additionally pins Kit **3.1.0**, adapter-node **6.0.0** and TypeScript **6.0.3**. Every cell records pnpm **10.12.4** and uses Node **>=22.17** as its fixture-toolchain requirement. This is not a new root Node engine or native runtime peer claim. esbuild **0.25.10** in Vite 7 floor cells and **0.28.1** in Vite 8 current/Kit cells perform the explicit canonical fixture build; Playwright **1.62.1** owns browser evidence.

The proposed plain-Svelte API floor is **5.40.0**, because the fixture actually calls `createContext`, provides a per-tree value and consumes it below Canvas. The lower toolchain's plugin 6.2.1 accepts Svelte `^5.0.0` and Vite `^6.3.0 || ^7.0.0`. Kit 3.1 instead requires Svelte `^5.57.1`, Vite `^8.0.12`, plugin `^7.0.0`, Node `>=22.17` and optional TypeScript `^6.0.0`. A Kit install conflict at Svelte 5.40 would therefore not demonstrate a library runtime failure; no intentionally incompatible Kit/5.40 cell is used as floor evidence.

Threlte 8.0.0 declares Svelte `>=5` and Three `>=0.155`; Threlte 8.6.1 declares Svelte `>=5` and Three `>=0.172`. Upstream peers are not ShaderGradient feature proof. F05's conservative selected native bounds are **Svelte `>=5.40.0 <=5.57.3`, Threlte `8.6.1`, Three `0.186.1`**. The Svelte interval has tested floor/current compilers; Threlte and Three remain exact demonstrated implementation pins rather than an inferred continuous Three interval or untested future patches. Passing 8.0/r180 shader cells do not certify native controls/HDR/composer APIs there. F26 must repeat real generated/packed native consumers at the selected bounds before final support is claimed.

## Historical orchestrator commands (not current execution instructions)

The following commands and pnpm policies describe the captured fixture toolchain.
They are preserved as historical evidence and are non-runnable under current
Bun-only policy; do not translate their receipts or claim a new Bun pass.

```sh
# Choose one listed cell; repeat independently for every row above.
CELL=tests/svelte/version-matrix/p-s540-t800-r180
npx --yes pnpm@10.12.4 --dir "$CELL" install --ignore-workspace --no-frozen-lockfile

# Install the matching browser once in the shared Playwright browser cache.
npx --yes pnpm@10.12.4 --dir "$CELL" exec playwright install chromium

# Retain this cell's own pnpm-lock.yaml, install diagnostics and complete results directory.
npx --yes pnpm@10.12.4 --dir "$CELL" run qualify

# Subsequent reproduction on the retained lock:
npx --yes pnpm@10.12.4 --dir "$CELL" install --ignore-workspace --frozen-lockfile
npx --yes pnpm@10.12.4 --dir "$CELL" run qualify
```

Historically, `prepare` was an install lifecycle script that built fixture data,
and the manifests used `pnpm.onlyBuiltDependencies: ["esbuild"]` for pnpm 10.
These retired feasibility probes still declare `packageManager: pnpm@10.12.4`,
retain pnpm metadata, and their shared qualifier reads `pnpm-lock.yaml`.
Installing them with Bun and running `qualify` is not a supported current recipe.
Do not migrate or relabel their old locks, commands, failures or results.
Their old Threlte 8.0 / Three r180 cells do not qualify current implementation support.

Current qualification instead uses `bun run test:e2e` from the repository root:
the canonical current/lower packed-package matrix and its current preparation
source, not `tests/svelte/version-matrix` feasibility probes. That command owns
one preparation phase; do not prepend preparation. The full current browser
matrix has not yet run. Root frozen installation, all five SDK builds and five
isolated installed-peer cases have passed, but do not establish browser acceptance.
Keep genuine Node consumer/SSR checks on Node. Use Biome first
(`bunx @biomejs/biome check <paths>`); compiler/type checks cover semantics
Biome does not perform.

### Native consumer exception boundary

A public `source.subscribeFrames` callback that throws is a consumer failure,
not a renderer failure. Its original thrown value remains observable; a healthy
Canvas/Source keeps its renderer generation and can satisfy a later explicit
frame request. Camera callbacks use the same separation from scheduled graphics
work. Genuine native rendering and cleanup failures remain renderer diagnostics.

The current native frame-consumer repair has a real Chromium/WebGL2 workspace
smoke: visible Source/View pixels, exact original error identity, unchanged
generation, and a later completed frame with zero pending requests. An immutable
older packed SDK reproduces the original erroneous renderer failure. This is
focused regression evidence, **not** renewed packed-package, camera-interaction,
WebGPU, or final integrated-candidate acceptance.

The historical `qualify` implementation performed preparation and raw Node import first, compiled SSR through Svelte-aware Vite tooling in plain cells, built the client, then ran production-preview hydration/browser checks. The historical Kit cell used a real Kit production build and its adapter-node server with SSR enabled, not `ssr: false` or a plain-Svelte SSR approximation. This describes the captured feasibility mechanism, not a current runnable Bun gate.

A failed install must retain the complete command, Node/pnpm version, stdout/stderr and peer/engine diagnostics beside the affected cell's evidence; it is **not** a passing or skipped runtime cell. A qualification failure writes `results/result.json` with the failing phase, error and all already observed data. Before writing a new qualification result, the runner archives the preceding complete `results/` directory into a unique `<cell>/results-history/<timestamp>-<uuid>/` directory, preserving prior logs, SSR HTML, observations and screenshots. The parent must still preserve install diagnostics and archive externally before any install lifecycle preparation can replace generated provenance. The runner stops at a prerequisite phase failure; shader cases that render but fail pixel/chunk/REVISION checks remain individually marked failed, and all twelve observations are collected before asserting aggregate success.

## What the fixtures measure

### Canonical source build and raw pure data

The initial nine-cell run bundled canonical shader/preset sources before extraction; that immutable provenance is retained in the accepted index and histories. After F04 moved those assets, `shared/prepare.mjs` imports the **actual public `@shadergradient/core` dependency** through its migrated Vue consumer, with no deleted-path fallback or source alias. It separately bundles the unchanged Vue material adapter, resolving that adapter's public core import normally and externalizing Three to the selected cell pin. The material-local adaptation and canonical shader values remain unchanged; no global `ShaderChunk` patch or divergent shader copy is introduced.

The generated `.fixture/pure.mjs` is a neutral ESM data fixture. A separate raw Node process traps browser APIs/fetch, imports it, and inspects ten presets and twelve shader pairs; raw Node never imports `.svelte`. Provenance hashes actual esbuild inputs. Historical `canonical-pre-extraction-fixture` records remain valid historical evidence; renewed `canonical-public-core-fixture` records identify the real built-core entry. Neither label certifies the final native package. Preserve initial artifacts rather than relabeling them; final packed-core/native certification belongs to F26.

After the public-core cutover, the orchestrator renewed `p-s540-t861-r186`, `p-s557-t861-r186`, and `kit-current`: **36 shader cases, raw neutral imports, compiled/production SSR, real hydration and remount passed again**, with zero shader/page errors (`artifact://267`). The separate index is `/home/bbferko/.cache/shadergradient-a0q/evidence/f03-public-core-renewal.json`. These are the selected implementation bounds; the original six additional tuples remain preserved pre-extraction evidence, not newly certified native APIs.

### Server boundary and exact initial hydration

`shared/App.svelte` statically imports Threlte, Three and the Scene component, but renders Canvas and Scene **only after `onMount`**. The server therefore renders a stable 640 × 360 layout/fallback, not browser scene snippets or a canvas. Plain cells server-render this component through Vite's Svelte compiler and `svelte/server`; fetch is trapped while loading and rendering. Kit executes its actual compiled server route in Node with a preload fetch guard. No HDR request, WebGL construction or browser DOM is needed on the server.

Plain qualification saves the exact server body into `results/ssr-body.html`, inserts that body into the production client document, holds hydration, checks the parsed server body/fallback with zero canvas and calls `hydrate` with `recover: false`. Browser serialization of boolean attributes is normalized only for the DOM equality assertion; the source body itself is not rewritten or replaced with a separately mounted approximation. Kit captures its entire production SSR document and serves those exact response bytes for the browser's initial navigation. Both require one visible canvas, fallback removal, unchanged layout, no hydration/mismatch/error diagnostics, and successful canvas unmount/remount. Kit uses its own normal hydration pipeline.

### Four shader families × three real geometries

Each cell renders `defaults`, `positionMix`, `cosmic`, `glass` against `plane`, `sphere`, `waterPlane`. Topology is canonical: plane `10 × 10, 1 × 192`, sphere icosahedron radius `1`, detail `64`, water plane `10 × 10, 192 × 192`. The probe uses deterministic time, halo settings/colors, an ambient/directional lighting fixture, linear output and no tone mapping. It does not claim HDR, composer, motion, final native feature parity or baseline screenshot equality.

The scene reads pixels in a Threlte render-stage task ordered **after the existing default render task**. There is no second render path, extra renderer or independent RAF. Per case it records exact Three `REVISION`, physical geometry parameters, actual shader-program presence, WebGL error, pixel range/nonzero count/hash, global `ShaderChunk` equality, per-tree context value and backend strings; a canvas PNG accompanies the observation. Shader compiler errors retain program/vertex/fragment logs. Console, failed requests, page errors and browser version are retained. Pixel evidence establishes visible nonblank output, not perceptual equality or GPU-leak absence. Manually created geometry/material are disposed by Scene; Canvas owns its renderer lifecycle.

## Evidence formats and promotion

- `matrix.json`: accepted fixture inventory and conservative F05 implementation bounds; not a claim of completed native-package certification.
- `<cell>/cell.json`: candidate pins/status; `cell.schema.json` defines the metadata shape.
- `<cell>/results/provenance.json`: hashed canonical input list; `provenance.schema.json` defines the provenance shape.
- `<cell>/results/result.json`: observed Node/direct dependency resolutions, lock hash, command phases/log paths, SSR and browser observations; `result.schema.json` defines the result shape.
- `<cell>/results-history/<timestamp>-<uuid>/`: previous complete qualification evidence, archived automatically before the next qualification.
- `<cell>/results/*.log`, SSR HTML and twelve PNGs: diagnostic artifacts. Generated dependencies/builds/evidence are ignored by the subtree's `.gitignore`; the orchestrator must archive selected evidence deliberately. Cell-local lockfiles are not ignored.

Promote a cell only after all required phases actually pass on its retained lock. Record failed cells without weakening shader/SSR assertions. Cite the named passing cell and its artifact hashes when selecting a bound. Keep plain-Svelte floor, Kit consumer toolchain and final native addon bounds separate. Update this document and metadata with observed results only; no package publication or full sprint acceptance follows from fixture implementation.

### Current canonical integration ownership

Run `bun run test:e2e:native` directly: it owns its preparation phase; do not prepend `prepare:e2e`. Use `bun run test:e2e` for the full selected framework matrix. This modern packed-consumer controller is separate from the historical compatibility fixtures above.

Use `--keep-artifacts` for deliberate reuse of a successful prepared namespace. A failed qualification or unverified cleanup retains its original owned namespace even without that flag. The root evidence includes both native and React/Vue runtime reports and their logs/captures; a cleanup exception must not replace the first failure, including falsy or noncoercible reasons. Preserve each failure's original report rather than treating a later successful run as its replacement.

Owned process release requires real leader/stdio closure and bounded disappearance of its exact POSIX process group, not only a resolved shutdown request. The root lease remains held if an imported operation cannot supply verified cleanup evidence. `bun run test:svelte:contracts` includes real OS regressions for a TERM-resistant descendant surviving its leader and for failed-spawn closure, plus the eight real-filesystem preparation-budget regressions below. Windows does not support this POSIX group proof; that capability limit is explicit, not a GPU success claim.

Historical evidence capacity is an operator gate, not permission to delete old originals. Verify a lossless archive before relocating eligible inactive namespaces; retain ownership, path mapping, checksums and expiry. Never retire active/shared services or unverified namespaces to clear the gate.

### Current Bun preparation integrity

The global prepared-consumer manifest uses schema **2**; original-starter source
handoffs use schema **3**. Build-graph and other evidence sidecars keep their own
schemas: a toolchain migration is not permission to rewrite old receipts.
Reuse requires a genuinely completed preparation, unchanged candidate inputs,
and successful current freshness validation. A changed preparation contract
requires fresh artifacts, not a modified old manifest.

Both native and framework final input inventories include the genuine
post-install `bun.lock`. Frozen installation, actual installed peer/provider
checks and complete SDK file-byte comparisons remain independent gates.
Installed SDK inventory validation rejects unexpected directories, symlinks and
special files before reading payloads. An unshipped top-level regular
`.bun-tag` is recorded as installer metadata only when its exact bytes equal the
SHA512 SRI of the selected SHA256-validated tarball; it is not a blanket ignored
filename. A tag shipped by the SDK remains ordinary checked payload.

Live disk-budget accounting may encounter a discovered descendant that was
removed by concurrent type-fixture cleanup. It tolerates only that descendant's
`ENOENT`, still charges temporary files that remain, and requires the owned root
to remain the same directory/device/inode. Root disappearance or replacement,
permission denial and other filesystem errors remain failures. Strict frozen
source, dependency and artifact freshness inventories do not gain this
live-accounting exception.

`tests/svelte/preparation-budget.test.mjs` exercises actual filesystem changes,
not invented error responses. The original eight cases passed on actual Node
22.19 and 24.15, including real unprivileged permission denial. The added
real-tree byte-accounting regression and all nine current cases passed on Node
24.15. These also run in the canonical native-contracts step; narrow results
do not certify rendered surfaces, hardware performance or final acceptance.

### Bun-only existing-framework tooling

The workspace retains Next **14.2.13** and applies the declared
`patches/next@14.2.13.patch` through Bun's supported `patchedDependencies`.
This is a targeted toolchain backport, not a legacy framework upgrade. It
recognizes Bun locks and actual Bun script-launcher metadata, uses Bun/Bunx
for package operations, and keeps registry credentials out of request URLs.
Independently installed Next 14 consumers must carry the same declared patch
bytes and their own genuine frozen Bun lock. Preparation and runtime freshness
checks hash every root-declared patch file; a changed patch invalidates the
prepared candidate.

Cold native/Wasm SWC acquisition delegates to Bun's own exact-version
`add --no-save --exact --ignore-scripts` in the real project context. Bun owns
registry, scope, dotenv, credential and integrity handling; the backport does
not maintain a second configuration parser. Genuine installed payloads populate
Next's standard fallback locations. No-save preserves manifests and lockfiles,
but can reconcile `node_modules`. Candidate acquisition is not compiler success:
Next must still load a compatible native binding, or its genuine Wasm path.

Disabled, non-debug telemetry now returns before writing `_events.json` or
spawning Next's detached flusher, preventing post-exit owned-file mutation.
Explicit `NEXT_TELEMETRY_DEBUG=1` retains upstream's local-only diagnostics;
that debug path does not send telemetry. Enabled telemetry behavior is unchanged.

`bun run` respects a CLI's Node shebang. Actual Node 22/24 consumer and SSR
checks remain Node checks; Bun's compatibility version is not Node evidence.
The legacy `next info` command is outside the active qualification harness and
still probes other package-manager executables. Do not invoke it under this
repository's Bun-only policy.

Preparation's disk budget counts every owned regular-file path, including
hardlinks, without following symlinks. File stats are bounded to 32 outstanding
operations; every batch settles before errors, directory descent or return.
Concurrent removal tolerates only `ENOENT`; permission failures and replacement
of the owned root remain failures. This avoids serialized per-file budget IO
without caching stale sizes or relaxing the four-GiB owned-tree ceiling.

### Portable studio inspection

`tests/parity/studio-cli.mjs` runs an already-served React, Next, Vue or Nuxt
studio through an existing dedicated `playwright-cli` session. The runner never
opens, closes or detaches the borrowed browser or caller page. Start the session
with a GPU-capable browser configuration appropriate to your machine; the runner
does not add unsafe GPU or software-renderer flags.

POSIX example, from the repository root, with the React studio already on port
5173:

```sh
SESSION_CWD=$(mktemp -d /var/tmp/shadergradient-studio.XXXXXX)
(cd "$SESSION_CWD" && bun run playwright-cli -s=sg-studio open about:blank)
bun run node tests/parity/studio-cli.mjs \
  --framework react --url http://127.0.0.1:5173/ \
  --backend auto --expect-backend webgpu \
  --session sg-studio --session-cwd "$SESSION_CWD" \
  --out "$SESSION_CWD/evidence"
jq '{status,complete,counts,backend,ownership,runner}' \
  "$SESSION_CWD/evidence/summary.json"
(cd "$SESSION_CWD" && bun run playwright-cli -s=sg-studio close)
```

Keep the CLI session's working directory unchanged: named sessions are
directory-scoped. The CLI daemon and runner must share the filesystem and
loopback network. The output root must be a new absolute path. Retain the
evidence before removing your owned scratch directory.

`summary.json` is bounded to 256 KiB. It contains actual initialized-backend
observations, per-case counts, original artifact paths/hashes and cleanup
evidence, not screenshots or encoded image data. Large original reports and PNG
files/archives remain separate. Hardware certification, raw elapsed time and
artistic parity are not inferred from a renderer class or successful draw.

Use `--case EXACT_NAME` repeatedly for a selected subset; that is not full-matrix
qualification. `--help` lists the invocation contract. Forced-main-GL auto/Source
scenarios require an independent `--expect-auto-backend` where applicable.
Next/Vue/Nuxt helpers force their main GL lane, so the runner rejects
`--backend auto --expect-backend webgl2` for those helpers rather than falsely
calling forced GL an automatic fallback. React supports that automatic-fallback
combination. Separate no-adapter coverage remains required.

Failures, partial results, missing capability, interruption and unverified
cleanup exit nonzero and retain evidence. SIGINT/SIGTERM first delivers
authenticated cancellation to the helper, then waits at most 120 seconds for
its final cleanup acknowledgement before terminating only the owned CLI client.
Page closure is not an SDK disposal acknowledgement. This inspection command
does not prepare packages or replace the canonical `test:e2e:native` gate above.

Next reports automated behavior and observed same-document SDK retirement
separately from image acceptance. Its full visual gate uses adjudication schema
**4**: actual `judge_batch` outputs, exact pre-frozen questions and intended
reference bindings inside the overall rubric hash, independent original PNGs,
and each image's observed backend. The judge receives verified immutable image
bytes in candidate-first/reference-second order, not mutable file paths.
Ordinary CLI automation does not invoke a model or invent this receipt; missing visual proof
remains partial and exits nonzero. Visible variants require rendered comparison;
glass-disabled comparators prove opaque-backdrop appearance and the functional
on/off transition, not a visually invented identity for hidden geometry.

## Primary sources

Consulted for fixture design; metadata remains distinct from exercised evidence:

- [Svelte context/createContext (introduced in 5.40)](https://svelte.dev/docs/svelte/context)
- [Svelte onMount (does not run on the server)](https://svelte.dev/docs/svelte/lifecycle-hooks)
- [Svelte hydrate imperative API](https://svelte.dev/docs/svelte/svelte#hydrate)
- [Svelte library packaging and pure entry distinction](https://svelte.dev/docs/kit/packaging)
- [Kit project structure and generated TypeScript configuration](https://svelte.dev/docs/kit/project-structure)
- [Kit 3 inline `sveltekit(config)` configuration; legacy config removal](https://svelte.dev/docs/kit/@sveltejs-kit-vite)
- [Kit generated `$app/tsconfig` contract](https://svelte.dev/docs/kit/$app-tsconfig)
- [Kit 3.1.0 exact registry metadata](https://registry.npmjs.org/@sveltejs/kit/3.1.0)
- [Adapter-node 6.0.0 metadata](https://registry.npmjs.org/@sveltejs/adapter-node/6.0.0)
- [Lower plugin 6.2.1 metadata](https://registry.npmjs.org/@sveltejs/vite-plugin-svelte/6.2.1)
- [Threlte 8.0.0 metadata](https://registry.npmjs.org/@threlte/core/8.0.0), [8.6.1 metadata](https://registry.npmjs.org/@threlte/core/8.6.1)
- [Threlte Canvas](https://threlte.xyz/docs/reference/core/canvas/), [useThrelte](https://threlte.xyz/docs/reference/core/use-threlte/), [task ordering](https://threlte.xyz/docs/reference/core/use-task/)
- [Three r186 renderer/shader diagnostics implementation](https://github.com/mrdoob/three.js/blob/r186/src/renderers/WebGLRenderer.js)
- [Bun dependency patches and cache-safe patch preparation](https://bun.sh/docs/pm/cli/patch)
- [Bun script execution and Node shebang behavior](https://bun.sh/docs/cli/run)
- [Bun configuration formats and precedence](https://bun.sh/docs/runtime/bunfig)

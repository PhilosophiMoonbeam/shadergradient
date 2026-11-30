# Package architecture and boundary evidence

Decision for `shadergradient-od5.7.1`, 2026-11-10. This is a **modular monorepo publishing a few cohesive in-process packages**, not a microservice architecture. A consuming application composes these modules into one rendering tree; in that sense its runtime is a modular monolith. Separate public artifacts are still necessary for framework, compiler, peer-version and legacy-entry isolation.

This document records the implemented package ownership and the boundary qualification contract. It is not itself a passing build, browser, GPU, hydration or resource receipt. [RENDERING-CONTRACT.md](./RENDERING-CONTRACT.md) remains the signature/lifecycle authority. Source protocol ownership is in Core; concrete renderer lifecycle ownership remains in Three. [FRAMEWORK-PARITY.md](./FRAMEWORK-PARITY.md) owns visual/compatibility decisions. Final acceptance requires the same fresh built artifacts and recorded graph evidence described below.

## Decision and concrete owners

| Public owner             | Concrete paths and responsibility                                                                                                                                                                                                                                                                                                                                                                                                  | Allowed SDK dependencies                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `@shadergradient/core`   | `packages/shadergradient-core/src/**`, public `src/index.ts`: canonical shaders/assets, settings, time, presets, the pure Source implementation/protocol and shared plain `Dispose`/`GradientError` types. Generic canvas loans require only width/height; no `HTMLCanvasElement`, Three, framework, DOM library, loader, clock or scheduler in Core.                                                                              | None: no runtime dependencies or peers.                                              |
| `@shadergradient/three`  | `packages/shadergradient-three/src/{renderer,lifecycle,types,material,noise,displacement,color,matte,glass,grain,environment}.ts`, public `src/index.ts`. Concrete Three 0.186.1 renderer/material/HDR/grain work, renderer transition state/backend types and instance-local ownership gates. Consumes Core's generic frame protocol specialized to `HTMLCanvasElement`; does not retain obsolete Source factory/type re-exports. | Core; exactly `three` 0.186.1 as the concrete renderer peer.                         |
| `@shadergradient/svelte` | `packages/shadergradient-svelte/src/lib/**`, public `src/lib/index.ts`. Native Svelte/Threlte composition, reactivity/subscription wrappers, Canvas scheduler/DOM boundary, Source/View components and framework-specialized public handle factory.                                                                                                                                                                                | Core and Three through public roots.                                                 |
| `@shadergradient/react`  | `packages/shadergradient/src/**`, existing `src/index.ts` root; separately built additive `/webgpu` provider. Native Fiber children/hooks/scheduler and DOM lifecycle belong to the adapter, not Engine.                                                                                                                                                                                                                           | Core; modern entry may use Three. Legacy root runtime **and declarations** must not. |
| `@shadergradient/vue`    | `packages/shadergradient-vue/src/**`, existing `src/index.ts` root; separately built additive `/webgpu` provider. Native Tres slots/composables/scheduler and DOM lifecycle belong to the adapter.                                                                                                                                                                                                                                 | Core; modern entry may use Three. Legacy root runtime **and declarations** must not. |
| Applications/editors     | `apps/examples/**`, `apps/parity-lab/**`, framework starters, site and plugin entrypoints. App-specific presentation, URL/router UI, assets and host integration; import SDK **public exports**, never another package's `src` or an unpublished dist file.                                                                                                                                                                        | Selected public adapter entry and, when genuinely needed, public Core/Three APIs.    |

The chosen dependency DAG is `applications → selected adapter → Three → Core`, with direct `adapter → Core` edges for pure state/domain work. No adapter depends on another adapter; neither Core nor Three imports a framework. These are logical dependency edges, not a demand to route all pure calls through Three. `packages/ui`, eslint/TypeScript/Tailwind tooling and editor deployment tooling have separate existing purposes and are not reorganized here.

### Why these packages, not another rewrite

- Core is independently useful without any browser or renderer: immutable assets/settings/time and now renderer-/DOM-free Source state. One canonical implementation prevents three divergent protocol/recipe state machines.
- Three contains actual shared renderer-specific code, not an umbrella engine API promising arbitrary backends. Its TSL material, revision-matched HDR acquisition and final grain path justify this cohesion. More packages per helper would add publication/version edges without an independent owner or release contract.
- Framework adapters necessarily own different lifecycle/context/scheduler seams. A Svelte-only rewrite would discard supported React/Vue/editor consumers, not remove this need. A React bridge is not native Svelte or Vue composition.
- An umbrella package/barrel would couple incompatible peers and make legacy imports reach modern renderer code. Public subpaths are separate built entry graphs, not aliases to the legacy barrel.
- Microservices cannot own synchronous GPU resources and borrowed final-frame canvas loans in a browser rendering tree. Network deployment/state machinery would add failure modes, not improve this boundary.

## Neutral protocol ownership: no compatibility shim

Core's public root owns the single pure Source implementation, DOM-free generic completed-frame loans and shared plain `Dispose`/`GradientError` types. A minimal width/height canvas loan grants no drawing or DOM capability.

Three keeps `createLifecycle`, renderer transition state/backend types and concrete renderer/material/environment/grain work. Its renderer specializes Core's `CompletedFrame` to `HTMLCanvasElement`; it does not re-export the obsolete Engine Source factory or types. Renderer lifecycle is not a second copy of Source state.

Framework public `createGradientSource` factories specialize that shared protocol to browser canvases. React, Vue and Svelte subscribe to the same Core state machine; none routes through another framework or a second protocol implementation. Legacy Vue's required `sourceId` rendezvous is application/request-scoped and uses that neutral protocol, not module-global source/view collections or a mirror RAF.

Core's strict ES2021/no-ambient-DOM compiler gate, raw public Node import/create/request-isolation proof and no-network/browser-work-at-import checks remain separate from the graph audit. Retain their evidence against the same final candidate rather than infer behavior from a dependency diagram.

**Completion gate:** inspect the reconciled public contracts and qualify **fresh final built artifacts after this cutover**. Historical packs containing Engine-owned Source are not final evidence. Missing modern React/Vue exports or an unmigrated Engine consumer leave completion open; do not substitute root imports, fake providers or skipped cells.

## Lifecycle, state and legitimate exceptions

- Core owns Source publication/demand/generation authority, not renderer transition state, wall clocks, GPU objects, DOM discovery, scheduling or mutable global registries. Engine retains its concrete renderer lifecycle state machine. Instances are explicit per request/application/owner.
- Canvas is the sole owned-renderer disposal authority. Engine's instance-local idempotent disposal gate coordinates legitimate framework teardown; no prototype mutation. A material, Gradient, Source or View does not dispose/force-loss a borrowed renderer.
- Managed Gradient acquires its scene-root lease and owns only the installed helpers. External Gradient owns mesh/geometry/material/time only and preserves the host scene, camera, environment, controls, output defaults and render path.
- Adapter scheduling selects the final render once; Source borrows the actual completed final canvas synchronously and View copies it within that publication. There is no SDK SourceMap, mirror loop or SDK RAF. Existing Tres/VueUse plus Three housekeeping is a disclosed dependency exception, not a claim of zero dependency RAF while paused. Actual paused time/draw/copy deltas require parent runtime measurement.
- Intra-package relative modules are normal. Cross-package private-source/deep-dist imports, another adapter's internals, and re-exporting the legacy root from a modern entry are not.
- Legacy React/Vue remain independent entry/declaration graphs with supported older peers and existing editor semantics. Package manifests may declare modern dependencies for additive exports, but a legacy public import may not reach Engine, `/webgpu`, `three/webgpu` or `three/tsl`; an independently installed strict-peer legacy cell must still succeed. No blanket legacy peer upgrade is justified by modern requirements.
- Third-party Three/framework module cycles are not an SDK package architecture cycle. The audit checks SDK package cycles, SDK-owned emitted-module cycles and SDK-owned package-build input cycles; it does not prohibit every internal cycle in third-party dependencies.
- Framer's separate build, Figma hosted iframe/message wiring, development socket servers and build-only dependencies are not modern SDK runtime exports. They require their own editor/build acceptance, not inclusion in Core/Three.

## Actual graph audit

`tests/parity/boundaries.mjs` is a **read-only consumer** of M8.3's preparation transaction, not another pack/build/install harness. Existing interfaces are `prepareNativeConsumers` / `loadPreparedNativeConsumers` in `tests/svelte/package-consumers.mjs`; React/Vue qualification is supplied by `tests/parity/package-consumers.mjs` through that same transaction. No import-time work, network/tool acquisition, production servers or browser is started by the boundary audit.

It consumes actual installed package roots and resolved dependency rows, package export maps, packed SHA256 inventories, Rollup/Vite resolved `importedIds`/`dynamicallyImportedIds`, emitted chunks, and available TypeScript resolved source-file inventories. It does **not** turn source wording or a regex for `import` into graph evidence.

Resolved inventories include modules eliminated by tree shaking. Every resolved SDK identity still receives packed-byte/export-isolation checks; runtime reachability, retained edges and consumer SDK cycles use emitted chunk modules with positive `renderedLength`. Reports retain both resolved and emitted module counts. A resolved-but-eliminated module is not evidence that its runtime shipped.

Rolldown's reserved `\0rolldown/runtime.js` may occur in actual output chunk metadata without appearing in its public resolution-module iterator ([runtime implementation](https://github.com/rolldown/rolldown/blob/v1.2.7/crates/rolldown/src/module_loader/runtime_module_task.rs)). The audit preserves those records separately as `outputOnlyRuntimeModules`, with their actual rendered lengths and containing chunks, without inventing source identities or graph edges. Only that exact bundler-internal ID can be output-only; other missing module records and all missing SDK dependency targets still fail. Unknown/non-finite rendered lengths are never treated as zero.

SvelteKit adapter-node 6's `#@sveltejs/adapter-node` is a different case: its [published build plugin](https://github.com/sveltejs/kit/blob/@sveltejs/adapter-node@6.0.0/packages/adapter-node/index.js) externalizes a private handoff to `../adapter-node.js`, generated after Vite completes. It is not a package `imports` alias. `frameworkHandoffs` reports this bounded framework-owned entry separately, validating the actual installed adapter identity/plugin and generated target/importer bytes against preparation inventories. Only the adapter's own recorded `src/env.js` and `src/handler.js` imports may reach it; SDK imports, other private specifiers, changed bytes and missing targets fail. No post-build source graph or SDK identity is invented for this generated framework entry.

The adapter's SSR graph also externalizes selected public SDK roots and Three peer exports. For that actual server graph, `ssrExternalResolutions` records fresh Node ESM resolution from the consumer, recorded source importers and emitted server chunks. A scoped synchronous [Node resolution hook](https://nodejs.org/api/module.html#synchronous-resolvespecifier-context-nextresolve) supplies only the consumer parent to the default resolver, preserving its export conditions; it is removed before any asynchronous work, creates no files and executes no resolved module. All contexts must resolve one identical file, within the isolated consumer's recorded release graph, with matching prepared dependency/file hashes. SDK externals must be selected public roots; Three subpaths must pass Node's published exports map and existing single-Three/version/legacy isolation checks. Unknown packages and private SDK subpaths still fail; no missing SDK source edges are synthesized from external records.

It rejects:

- absent selected Core/Three/native/modern React/modern Vue/legacy React/legacy Vue providers, runtime/declaration export targets, graph modules or chunks;
- resolved SDK files outside isolated consumer roots, outside packed inventories, with changed bytes, or with duplicate/workspace-aliased package identities;
- forbidden layer edges/frameworks, SDK package cycles and SDK-owned emitted-module cycles, including edges hidden behind recorded virtual bundler glue;
- cross-package SDK targets not named by the destination's actual public exports; adapter-to-adapter coupling is rejected regardless of whether its target is public;
- modern React/Vue graphs importing preserved root runtime/declarations, and legacy graphs importing the modern entry or modern Engine;
- Core runtime imports and Engine imports outside Core/Three; Core runtime dependency/peer declarations and framework/extra runtime dependencies declared by Engine.

The production graph and available independent-starter/minimal graphs are audited, not merely source package manifests. Compiler inventories from React/Vue additionally check foreign framework and legacy/modern declaration isolation. The existing native compiler controller does not expose a per-source-file declaration graph; its compiler qualification remains M8.3 evidence and is explicitly labeled, not fabricated. GPU/lifecycle/DOM/network-at-import/hydration claims require their separate parent-owned gates.

### Bundled-source provenance cannot be recovered from a consumer bundle

Core/Three/React/Vue use tsup/esbuild; those builds can inline a sibling private implementation and erase the original package edge before a consumer sees it. Therefore consumer graphs alone return `status: "built-import-boundaries-only"`, `finalAcceptance: false`. They are useful bounded evidence, not final M7.1 acceptance.

For final acceptance, retain metafiles **from the same existing package build**, with input identities and the final candidate fingerprint. Do not run an extra multipackage preparation phase just for this audit. The optional sidecar is JSON:

```json
{
  "schemaVersion": 1,
  "candidateFingerprint": "the prepared candidate.fingerprint",
  "graphs": [
    {
      "kind": "core",
      "workingDirectory": "/absolute/checkout/packages/shadergradient-core",
      "metafile": "/absolute/owned-evidence/core-metafile.json",
      "sha256": "sha256 of that metafile's bytes",
      "inputFiles": [
        {
          "path": "src/index.ts",
          "sha256": "sha256 captured for this build input"
        }
      ]
    }
  ]
}
```

`graphs` may contain multiple real build invocations per provider, but must cover **every public runtime export target** of the four bundled providers (`core`, `three`, `react`, `vue`). `inputFiles` must cover every metafile input using its exact metafile key. Paths inside the metafile are resolved against `workingDirectory`. The audit checks metafile/input hashes, checkout inputs against the prepared candidate identity, complete input edges and SDK-owned input cycles, forbidden externals, no bundled framework peer or sibling SDK implementation, and output byte counts/hashes against the actual packed distribution. Core/Engine inputs cannot inline dependencies outside their owner, preserving pure Core and one external Three identity. Native Svelte ships unbundled public component/modules; its downstream compiler graph and packed inventories provide its artifact provenance.

The schema uses esbuild's real `inputs[*].imports` and `outputs` metadata, not `analyzeMetafile` prose: [official metafile format](https://esbuild.github.io/api/#metafile). Missing/changed metadata is failure, not an inferred successful graph. The existing native preparation enables build-only capture with `SHADERGRADIENT_BUILD_GRAPHS`, namespaced by provider and legacy/modern invocation inside its owned artifact root. Each existing tsup invocation captures its actual esbuild result and filesystem input hashes; unsupported virtual inputs fail rather than receive invented identities. No capture files are written when the environment variable is unset, and metadata is never placed in SDK output directories or tarballs.

Preparation returns and persists `packageBuildGraphs: { path, sha256 }`; pass that exact `path` as the audit's `buildGraphs` option or `--build-graphs` argument. The sidecar is finalized with the existing transaction's candidate fingerprint after all providers are built and packed, without another preparation/build. The build-only helper is included in candidate identity. Output byte identity is joined to the actual packed inventory by the boundary audit, not inferred from consumer bundles.

`inputFiles[*].sha256` identifies raw filesystem bytes, including shader sources transformed by the existing GLSL `onLoad` plugin. It is not a hash of plugin-returned contents: esbuild's `inputs[*].bytes` can describe those transformed contents and must not be equated to raw file size ([on-load contents semantics](https://esbuild.github.io/plugins/#on-load-results)). The unchanged metafile retains that loaded-byte count and its actual edges. Provider configs (including the GLSL transformation), the capture helper and the lockfile are frozen by candidate identity; raw input hashes remain checked against that identity. Metafile hashes and exact packed output byte counts/hashes remain mandatory.

## Exact caller and CLI handoff

After the parent has prepared/loaded the final cutover candidate once:

```js
import { auditPreparedPackageBoundaries } from './tests/parity/boundaries.mjs'
const report = await auditPreparedPackageBoundaries(prepared, {
  signal,
  buildGraphs: '/absolute/owned-evidence/build-graphs.json',
  requireBuildGraphs: true,
})
```

`prepared` must be the unchanged handle just returned by `prepareNativeConsumers` or `loadPreparedNativeConsumers`; this fast API does not repeat their complete artifact/toolchain/inventory validation. It still checks used graph/package-file identities. It returns JSON-serializable scope, candidate identity, selected packages/exports, package edges, per-cell graph coverage and build provenance. It does not write evidence or close an issue; the parent retains the report with final acceptance receipts.

For a separate read-only process, `auditPackageBoundaries(manifestPath, options)` first calls `loadPreparedNativeConsumers` to validate reuse, then audits. CLI equivalent:

```sh
node tests/parity/boundaries.mjs --manifest /absolute/prepared-native-consumers.json --build-graphs /absolute/owned-evidence/build-graphs.json --require-build-graphs
```

JSON is printed to stdout; failure throws/exits nonzero. Omit `--build-graphs` only for an explicitly partial built-import report; `--require-build-graphs` prevents treating that partial report as acceptance. Unknown/missing arguments and missing selected providers fail. The audit never invokes preparation automatically.

The parent owns one post-provider execution, renewal of Core strict no-DOM/import-isolation proof, strict legacy/modern peer consumers, public export/type compatibility, final runtime/SSR/hydration and measured ownership/resource qualification. Keep the issue open until those final-byte receipts exist. This architecture change neither asserts their results nor reorganizes unrelated source/tooling.

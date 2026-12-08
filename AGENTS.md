# Agent Instructions

<!-- beads-integration:start -->
## Planning Work - Beads bootstrap

Use `bd` for all project task tracking, not TodoWrite, TaskCreate, or Markdown TODO lists. Read your available `beads` skill. Run `bd prime` when Beads context is missing or stale. Keep persistent project knowledge in Beads with `bd remember`, not `MEMORY.md` or ad hoc memory files.
<!-- beads-integration:end -->

## JavaScript toolchain

- Always use Bun/Bunx for project package operations: `bun install`, `bun run <script>`, and `bunx <tool>`.
- Never invoke `npm` or `npx`, directly or through scripts, subprocesses, or subagents. Use Bun/Bunx instead of pnpm or Yarn for project commands too.
- Translate commands from skills, upstream documentation, and historical handoffs to Bun/Bunx before executing them. Migrate incompatible active harnesses rather than silently falling back to another package manager.
- Keep explicitly required Node.js consumer/SSR compatibility checks on the actual supported Node.js versions; Bun execution is not evidence of Node compatibility. Node is a test runtime here, not an exception permitting npm/npx or another package manager.

## Formatting and linting

- Use Biome first for formatting and linting. Run `bunx @biomejs/biome check <paths>` or a Bun-run project script; use `--write` only for intentional fixes.
- Use another formatter/linter only for a concrete reason, such as unsupported syntax, a required check Biome cannot perform, or a demonstrated compatibility problem. State that reason; an existing Prettier/ESLint setup alone is not a reason to bypass Biome.
- Respect project configuration and style, scope changes to the task, and avoid repository-wide reformatting.
- Use Biome for Svelte when its installed version/configuration supports the files. If a justified Svelte fallback is needed, use the native package's compatible Prettier/plugin pairing; never mix the root legacy Prettier with the native Svelte plugin.

## Execution

Conservative execution is the default. Do not commit, push, or sync Dolt remotes unless explicitly authorized by the user or an opted-in repository profile. Current user/orchestrator prohibitions override profile authority.

Prevent interactive shell prompts: `cp`/`mv`/`rm`: `-f`; recursive `cp`/`rm`: `-rf`; `ssh`/`scp`: `-o BatchMode=yes`; `apt-get`: `-y`; `brew`: `HOMEBREW_NO_AUTO_UPDATE=1`.

If a required sync/push is blocked, stop and report the exact command and error. At handoff, report changed files, validation, issue status, and suggested next commands.

<!-- trail:start -->
## Trail — repo context graph

This repo is indexed in `.trail/cache/`: small linked markdown nodes that explain each
system and carry exact file:line spans, kept in sync with the code through git.

For ANY task here — understanding how something works, finding where code lives,
or scoping a change — get context from the graph before grepping or opening
source files. Re-ask freely (it's cheap) and reuse literal identifiers you
already have (symbol, error string, file name) as the query. New to this repo?
Run `trail map` first — a token-budgeted orientation (dir clusters, hubs,
hotspots), no LLM, no key.

- Run `trail ask "<your question>" --source` → ranked nodes with the relevant
  code spans inlined (each hit's ≤8-line crux by default; `--full` for whole
  definitions when the crux isn't enough). Match the tool to the task shape:
  for understanding or editing, the top node IS the answer — cite its
  `covers:` file:line spans and edit straight from `--source`. For
  exhaustive tasks ("every occurrence / every caller of this pattern"), ranked
  results are top-N, not complete — run `trail grep "<literal>"` instead
  (exhaustive over indexed files, grouped by enclosing symbol), falling back
  to raw `grep -rn` only for unindexed files.
- `trail skeleton <file>` → every definition's signature + span, ~10× cheaper
  than reading the file; use it to skim an API surface.
- `trail callers <symbol>` gives precomputed, exact edges — who calls this.
  Add `--direction out` for what it calls, or `--depth N` to walk
  transitively for the full blast radius. For structural questions, skip
  ranking and use this directly.
- Or browse: `.trail/cache/INDEX.md` lists every node; follow the links.
- Monorepos and folders of multiple repos rank fairly across sub-projects —
  hits carry `[scope/]` labels naming which one they're from. Narrow with
  `trail ask "<task>" --in <scope>/` once you know where you're working.

If a returned span is truncated ("+N more lines"), open the file at that exact
range before finalizing. Only open source files when a node genuinely lacks a
needed detail, and then at the exact file:line the node points to — never
re-read whole files.

After big code changes, refresh the graph with `trail build` (deterministic,
no API key, $0).
<!-- trail:end -->

<!-- resource-lifecycle:start -->
## Resource lifecycle and disk usage

Reuse compatible build trees, dependency caches, environments and development
containers without compromising isolation; avoid per-run clones and copies.
Treat per-run resources as disposable unless persistence is explicitly required.
Namespace or label owned containers, volumes, worktrees, browser profiles and
scratch; register cleanup before acquisition, clean up on success, failure and
interruption, and reconcile verified inactive leftovers on startup. Replacing
owned disposable containers must retire the old containers and anonymous volumes;
remove named volumes only with verified ownership and explicit disposable status.
Preserve active/shared services, persistent data, secrets, unique work and required
backups; never use broad host-wide pruning. Put large scratch on verified
disk-backed storage, not RAM-backed `/tmp`. Set size, age and count budgets for
caches, logs, captures and retained runs; keep compact evidence, bound concurrency,
verify cleanup and space afterward, and report intentional retention with its
purpose and expiry.
<!-- resource-lifecycle:end -->

### Shadergradient qualification scratch

- Use `bun run test:e2e` for integrated browser qualification. It owns the
  preparation and normally retires it after saving evidence. Use
  `--keep-artifacts` only for a planned handoff and reuse its manifest when the
  runner verifies it against the unchanged candidate.
- For custom parity or physical probes, separate disposable checkouts,
  dependency installs, build outputs and browser profiles from evidence at
  creation. Default to one scratch workspace per candidate and compatible
  toolchain. Declare the scratch byte budget before installing dependencies,
  check it before making another copy, and retire the previous disposable
  workspace before starting its replacement.
- At closeout, record the candidate, result, and required original captures or
  failure receipts in the Beads issue. Close the owned processes and retire the
  disposable tree after checking that the retained evidence is independent of it.
  Existing receipts cited by the docs or Beads require an explicit retention
  decision.

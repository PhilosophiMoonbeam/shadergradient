# Framer Plugin Template

This is a template for using the Framer Plugin API in a TypeScript project.

## Quickstart

From the repository root, run the plugin development server with Bun:

```bash
bun run --cwd apps/framer-plugin dev
```

Learn more: https://www.framer.com/developers/plugins/introduction

## Local Framer SDK bundle proof

From the repository root, with workspace dependencies built, build the SDK into
`/var/tmp`, check its production wrapper inputs, and serve the compiled bundle
in the local rendering fixture. This does not exercise the Framer editor host.

```bash
(
  set -e
  repo=$PWD
  proof=$(mktemp -d /var/tmp/shadergradient-framer.XXXXXX)
  trap 'rm -rf "$proof"' EXIT
  trap 'exit 1' INT TERM

  bun run --cwd packages/shadergradient build:framer --out-dir "$proof/sdk" --metafile
  jq -e '[.inputs | keys[] | select(startswith("react-cjs-prod:"))]
    | select(any(.[]; endswith("/react-reconciler.production.min.js"))
         and any(.[]; endswith("/react-reconciler-constants.production.min.js"))
         and any(.[]; endswith("/scheduler.production.min.js")))' "$proof/sdk/metafile-esm.json"

  export SHADERGRADIENT_EDITOR_ARTIFACT_ROOT="$proof/editor"
  export SHADERGRADIENT_EDITOR_HDR_ROOT="$repo/packages/ui/assets/hdr"
  export SHADERGRADIENT_EDITOR_FRAMER_ENTRY="$proof/sdk/index.mjs"
  config="$repo/tests/parity/editor-fixtures/vite.config.mjs"
  bun run --cwd apps/parity-lab vite build --config "$config"
  bun run --cwd apps/parity-lab vite preview --config "$config" --host 127.0.0.1 --port 5204 --strictPort
)
```

Open `http://127.0.0.1:5204/?editor=framer-bundle` while the preview runs.

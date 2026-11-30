import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

// Packed preparation already owns SDKs and its native/standalone Vite sources.
// These checkout inputs are built, served, or copied by runtime qualification.
const sourceRoots = [
  'apps/example-vue-dev',
  'apps/example-nuxtjs-dev',
  'apps/example-react-dev',
  'apps/example-nextjs-dev',
  'apps/examples/example-nuxtjs',
  'apps/parity-lab/src',
  'packages/ui/assets/hdr',
  'tests/svelte/contracts',
]
const excludedDirectories = new Set([
  'node_modules',
  '.git',
  '.cache',
  '.data',
  '.next',
  '.nuxt',
  '.output',
  '.swc',
  '.turbo',
  '.vercel',
  '.vite',
  '.vite-temp',
  'build',
  'coverage',
  'dist',
  'out',
])
// Workspace resolution uses the root Bun lock; the copied Nuxt starter gets
// a fresh Bun lock. Neither executes these app-local install references.
const excludedFiles = new Set([
  'bun.lock',
  'bun.lockb',
  'package-lock.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'yarn.lock',
  'next-env.d.ts',
  '.DS_Store',
  '.env',
  'CHANGELOG.md',
  '.envrc',
  'README.md',
])
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

export async function executionIdentity(root) {
  const paths = [
    'playwright.config.ts',
    'apps/demo-query.ts',
    'apps/demo-studio.css',
    'tests/parity/visual-policy.json',
    'tests/svelte/preparation-budget.test.mjs',
  ]
  for (const directory of ['tests/browser', 'tests/parity']) {
    for (const name of await readdir(join(root, directory)))
      if (/\.(?:mjs|ts)$/.test(name)) paths.push(`${directory}/${name}`)
  }

  async function collect(directory) {
    for (const item of await readdir(join(root, directory), {
      withFileTypes: true,
    })) {
      const { name } = item
      if (
        excludedDirectories.has(name) ||
        name.startsWith('.shadergradient-') ||
        name.startsWith('.sprint-') ||
        excludedFiles.has(name) ||
        (name.startsWith('.env.') && name.endsWith('.local')) ||
        /(?:\.(?:tsbuildinfo|pem|tgz|log|tmp|swp|swo)|~)$/.test(name)
      )
        continue
      const path = `${directory}/${name}`
      if (item.isDirectory()) await collect(path)
      else {
        assert.ok(item.isFile(), `Unexpected runtime source type: ${path}`)
        paths.push(path)
      }
    }
  }
  for (const directory of sourceRoots) {
    assert.ok(
      (await lstat(join(root, directory))).isDirectory(),
      `Expected runtime source directory: ${directory}`
    )
    await collect(directory)
  }

  const files = []
  for (const path of paths.sort())
    files.push({ path, sha256: digest(await readFile(join(root, path))) })
  return { fingerprint: digest(JSON.stringify(files)), files }
}

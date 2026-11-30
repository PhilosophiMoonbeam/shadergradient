import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, parse } from 'node:path'
import { fileURLToPath } from 'node:url'

const repository = fileURLToPath(new URL('../../../', import.meta.url))
const uiRoot = join(repository, 'packages/ui')
const sdkRequire = createRequire(
  join(repository, 'packages/shadergradient/package.json')
)
const uiRequire = createRequire(join(uiRoot, 'package.json'))
function packageRoot(require, name) {
  let directory = dirname(require.resolve(name))
  for (;;) {
    try {
      if (
        JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
          .name === name
      )
        return directory
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    const parent = dirname(directory)
    if (directory === parse(directory).root || parent === directory)
      throw new Error('No public package metadata for ' + name)
    directory = parent
  }
}
const fiberRoot = packageRoot(sdkRequire, '@react-three/fiber')
const fiberRequire = createRequire(join(fiberRoot, 'package.json'))
const artifactRoot = process.env.SHADERGRADIENT_EDITOR_ARTIFACT_ROOT
const hdrRoot = process.env.SHADERGRADIENT_EDITOR_HDR_ROOT
const framerEntry = process.env.SHADERGRADIENT_EDITOR_FRAMER_ENTRY
if (
  !artifactRoot ||
  !isAbsolute(artifactRoot) ||
  !hdrRoot ||
  !isAbsolute(hdrRoot) ||
  !framerEntry ||
  !isAbsolute(framerEntry)
)
  throw new Error(
    'Absolute owned editor artifact/HDR roots and SHADERGRADIENT_EDITOR_FRAMER_ENTRY are required'
  )
export default {
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: hdrRoot,
  cacheDir: join(artifactRoot, 'cache'),
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: [
      { find: /^@\//, replacement: join(uiRoot, 'src/') },
      {
        find: 'react-dom',
        replacement: packageRoot(fiberRequire, 'react-dom'),
      },
      { find: 'react', replacement: packageRoot(uiRequire, 'react') },
      { find: '@react-three/fiber', replacement: fiberRoot },
      { find: 'three', replacement: packageRoot(sdkRequire, 'three') },
      { find: 'framer', replacement: packageRoot(sdkRequire, 'framer') },
      { find: 'shadergradient-framer-output', replacement: framerEntry },
    ],
    dedupe: ['react', 'react-dom', '@react-three/fiber', 'three'],
  },
  plugins: [
    {
      name: 'editor-existing-public-sdk-dependencies',
      enforce: 'pre',
      async resolveId(source, importer) {
        if (
          source === '@shadergradient/react' ||
          source === '@shadergradient/core'
        )
          return this.resolve(source, join(uiRoot, 'src/index.ts'), {
            skipSelf: true,
          })
        if (
          importer?.startsWith(dirname(framerEntry) + '/') &&
          !source.startsWith('.') &&
          !source.startsWith('/') &&
          !source.startsWith('\0')
        )
          return this.resolve(
            source,
            join(repository, 'packages/shadergradient/package.json'),
            { skipSelf: true }
          )
      },
    },
  ],
  build: { outDir: join(artifactRoot, 'dist'), emptyOutDir: true },
  server: { host: '127.0.0.1', port: 5204, strictPort: true },
}

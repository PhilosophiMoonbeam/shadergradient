import { defineConfig, type Options } from 'tsup'
import { buildProvenance } from '../build-provenance.mjs'

export const modernBuild: Options = {
  esbuildPlugins: buildProvenance('react-modern-esm'),
  entry: ['src/webgpu/index.ts'],
  outDir: 'dist-webgpu',
  tsconfig: 'tsconfig.webgpu.json',
  format: ['esm'],
  platform: 'browser',
  dts: { entry: 'src/webgpu/index.ts' },
  clean: true,
  // Preserve PURE annotations so consumers can discard unused native branches.
  minifyIdentifiers: true,
  minifySyntax: true,
  banner: { js: '"use client";' },
  external: [
    '@shadergradient/core',
    '@shadergradient/three',
    'react',
    'react-dom',
    /^react-dom\//,
    '@react-three/fiber',
    'its-fine',
    'three',
    /^three\//,
  ],
}

export default defineConfig(modernBuild)

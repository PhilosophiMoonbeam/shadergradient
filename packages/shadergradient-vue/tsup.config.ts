import { defineConfig } from 'tsup'
import { modernBuild } from './tsup.webgpu.config'
import { buildProvenance } from '../build-provenance.mjs'

export default defineConfig([
  {
    esbuildPlugins: buildProvenance('vue-legacy-esm'),
    entry: ['src/index.ts'],
    format: ['esm'],
    dts: true,
    clean: true,
    external: ['vue', '@tresjs/core', 'three', '@shadergradient/core'],
  },
  modernBuild,
])

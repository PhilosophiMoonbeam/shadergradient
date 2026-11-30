import { defineConfig } from 'tsup'
import { buildProvenance } from '../build-provenance.mjs'

export default defineConfig({
  esbuildPlugins: buildProvenance('core-esm'),
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  target: 'es2021',
  platform: 'neutral',
  loader: { '.glsl': 'text' },
})

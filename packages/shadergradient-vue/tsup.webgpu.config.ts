import { defineConfig, type Options } from 'tsup'
import { buildProvenance } from '../build-provenance.mjs'

export const modernBuild: Options = {
  esbuildPlugins: buildProvenance('vue-modern-esm'),
  // Keep the public barrel a facade: unused native branches must not eagerly
  // register Tres's WebGPU catalogue when only handles or presets are imported.
  entry: {
    index: 'src/webgpu/index.ts',
    Canvas: 'src/webgpu/Canvas.ts',
    Gradient: 'src/webgpu/Gradient.ts',
    Source: 'src/webgpu/Source.ts',
    View: 'src/webgpu/View.ts',
    context: 'src/webgpu/context.ts',
    'source-handle': 'src/source-handle.ts',
  },
  outDir: 'dist-webgpu',
  format: ['esm'],
  splitting: true,
  dts: { entry: 'src/webgpu/index.ts' },
  clean: true,
  // App bundlers own minification; library minification strips PURE annotations.
  minify: false,
  external: [
    '@shadergradient/core',
    '@shadergradient/three',
    'vue',
    '@tresjs/core',
    'three',
    /^three\//,
  ],
}

export default defineConfig(modernBuild)

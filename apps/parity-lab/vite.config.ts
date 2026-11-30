import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import vue from '@vitejs/plugin-vue'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// Published peer bounds: React6 requires Vite8; Vue6.0.8 admits Vite8;
// Svelte7.3.0 requires Svelte>=5.46.4 and Vite8. No compiler/React bridge.
// https://unpkg.com/@vitejs/plugin-react@6.0.1/package.json
// https://unpkg.com/@vitejs/plugin-vue@6.0.8/package.json
// https://unpkg.com/@sveltejs/vite-plugin-svelte@7.3.0/package.json
export default defineConfig({
  plugins: [react({ include: /\.[jt]sx$/ }), svelte(), vue()],
  resolve: {
    // A native scene must never receive a second framework/Three identity.
    // Deliberately no source aliases: exercise built public package exports.
    dedupe: [
      'three',
      'react',
      'react-dom',
      '@react-three/fiber',
      'svelte',
      '@threlte/core',
      'vue',
      '@tresjs/core',
    ],
  },
  // Serve/copy the existing unmodified /hdr/*.hdr assets for every native lane.
  // Independent package consumers deliver the same hash-pinned bytes separately.
  publicDir: '../../packages/ui/assets',
  server: { host: '127.0.0.1', port: 3130, strictPort: true },
  preview: { host: '127.0.0.1', port: 3130, strictPort: true },
})

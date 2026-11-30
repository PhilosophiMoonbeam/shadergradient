import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

export default defineConfig({
  plugins: [svelte()],
  resolve: { dedupe: ['svelte', 'three', '@threlte/core'] },
  ssr: { noExternal: ['@threlte/core'] },
})

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  resolve: { dedupe: ['three', 'vue', '@tresjs/core'] },
  ssr: {
    noExternal: [
      '@shadergradient/vue',
      '@shadergradient/three',
      '@tresjs/core',
    ],
  },
})

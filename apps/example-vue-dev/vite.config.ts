import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // Linked SDK/engine consumers share native classes and framework contexts.
  resolve: {
    dedupe: ['three', 'vue', '@tresjs/core'],
  },
})

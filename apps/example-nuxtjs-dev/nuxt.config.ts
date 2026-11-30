import { defineNuxtConfig } from 'nuxt/config'

export default defineNuxtConfig({
  modules: ['@nuxt/eslint'],
  compatibilityDate: '2026-09-08',
  telemetry: false,
  // Linked SDK/engine consumers share native classes and framework contexts.
  vite: {
    resolve: {
      dedupe: ['three', 'vue', '@tresjs/core'],
    },
  },
  app: {
    head: {
      title: 'ShaderGradient Nuxt',
      htmlAttrs: { lang: 'en' },
    },
  },
})

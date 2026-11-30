import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ['three', 'react', 'react-dom', '@react-three/fiber'] },
  ssr: {
    noExternal: [
      '@shadergradient/react',
      '@shadergradient/three',
      '@react-three/fiber',
    ],
  },
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The Mythwired front page: the root of the domain, built beside dist/blackstone/.
export default defineConfig({
  root: 'home',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: false },
})

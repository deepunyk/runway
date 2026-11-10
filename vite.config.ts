import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base so the build works from any folder (itch.io, GitHub Pages, a zip).
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: true, allowedHosts: ['.ts.net'] },
})

/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// El .env vive en la raíz del repo (ver .env.example).
export default defineConfig({
  envDir: '..',
  plugins: [react(), tailwindcss()],
  // allowedHosts: permite compartir la app con un túnel público (cloudflared).
  server: { host: true, port: 5173, allowedHosts: ['.trycloudflare.com'] },
  preview: { host: true, port: 4173, allowedHosts: ['.trycloudflare.com'] },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})

/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// El .env vive en la raíz del repo (ver .env.example).
export default defineConfig({
  envDir: '..',
  plugins: [react(), tailwindcss()],
  server: { host: true, port: 5173 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})

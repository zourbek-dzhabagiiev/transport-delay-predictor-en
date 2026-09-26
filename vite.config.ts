/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dev-сервер слушает только localhost. Прокси /api на backend включите, когда он появится:
//   server: { proxy: { '/api': 'http://localhost:8000' } }
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173 },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'], globals: true },
})

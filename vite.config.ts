/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Прокси держит запросы браузера в пределах одного origin.
const proxy = { '/api/v1': 'http://127.0.0.1:8000' }
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
  preview: { host: '127.0.0.1', proxy },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'], globals: true },
})

/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_API_MODE?: 'mock' | 'http' | 'demo'
  readonly VITE_API_BASE_URL?: string
  readonly VITE_MAP_TILES_URL?: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}

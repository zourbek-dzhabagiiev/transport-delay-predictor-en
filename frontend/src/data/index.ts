import { httpApi } from './httpApi'
import { mockApi } from './mockApi'

/** HTTP by default; VITE_API_MODE=mock turns on the standalone demo. */
export const isHttpMode = import.meta.env.VITE_API_MODE !== 'mock'
export const api = isHttpMode ? httpApi : mockApi

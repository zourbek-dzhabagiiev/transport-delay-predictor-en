import { httpApi } from './httpApi'
import { mockApi } from './mockApi'

/** HTTP по умолчанию; VITE_API_MODE=mock включает автономное демо. */
export const isHttpMode = import.meta.env.VITE_API_MODE !== 'mock'
export const api = isHttpMode ? httpApi : mockApi

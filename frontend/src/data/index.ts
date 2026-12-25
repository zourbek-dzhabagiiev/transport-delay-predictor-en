import { demoApi } from './demoApi'
import { httpApi } from './httpApi'
import { mockApi } from './mockApi'

const mode = import.meta.env.VITE_API_MODE

/** HTTP by default; mock: standalone stubs; demo: recorded backend answers for hosting without a server. */
export const isDemo = mode === 'demo'
/** In the demo the screens behave as with a backend: recording, alerts, the ?at= step. */
export const isHttpMode = mode !== 'mock'
export const api = isDemo ? demoApi : isHttpMode ? httpApi : mockApi

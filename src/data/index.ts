import { httpApi } from './httpApi'
import { mockApi } from './mockApi'

/** Переключатель источника данных: VITE_API_MODE=http включает реальный backend, по умолчанию мок. */
export const api = import.meta.env.VITE_API_MODE === 'http' ? httpApi : mockApi

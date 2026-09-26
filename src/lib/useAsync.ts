import { useCallback, useEffect, useState } from 'react'

export type AsyncState<T> = { status: 'loading' } | { status: 'error'; error: Error } | { status: 'ready'; data: T }

/** Простой хук загрузки данных: loading -> ready | error. reload() повторяет запрос. */
export function useAsync<T>(load: () => Promise<T>): AsyncState<T> & { reload: () => void } {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let cancelled = false
    load().then(
      (data) => !cancelled && setState({ status: 'ready', data }),
      (error: Error) => !cancelled && setState({ status: 'error', error }),
    )
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load стабилен (api-объект), перезапуск только по tick
  }, [tick])
  // при повторной загрузке сначала показываем состояние loading
  const reload = useCallback(() => {
    setState({ status: 'loading' })
    setTick((n) => n + 1)
  }, [])
  return { ...state, reload }
}

import { useCallback, useEffect, useState } from 'react'
import type { SnapshotRequest } from '../data/api'

export type AsyncState<T> = { status: 'loading' } | { status: 'error'; error: Error } | { status: 'ready'; data: T }

export function useAsync<T>(load: (request: SnapshotRequest) => Promise<T>, at?: string, revision?: boolean): AsyncState<T> & { reload: () => void } {
  const [result, setResult] = useState<{ at: string; tick: number; revision?: boolean; state: AsyncState<T> }>()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (at === undefined) return
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
    load({ at, signal }).then(
      (data) => !controller.signal.aborted && setResult({ at, tick, revision, state: { status: 'ready', data } }),
      (error: Error) => !controller.signal.aborted && setResult({ at, tick, revision, state: { status: 'error', error } }),
    )
    return () => controller.abort()
  }, [at, load, revision, tick])
  const reload = useCallback(() => setTick((n) => n + 1), [])
  const state = result && result.at === at && result.tick === tick && result.revision === revision
    ? result.state : { status: 'loading' as const }
  return { ...state, reload }
}

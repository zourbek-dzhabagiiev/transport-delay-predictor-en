import { useCallback, useEffect, useState } from 'react'
import { api } from '../data'
import type { AlertRecord, Snapshot, SystemStatus } from '../types/domain'
import type { AsyncState } from './useAsync'

interface Frame {
  snapshot: Snapshot
  status: SystemStatus
  alerts: AlertRecord[]
}

const POLL_INTERVAL_MS = 2000

/** Опрашивает текущее состояние потока эмулятора, пока он выбран источником. */
export function useLiveFeed(enabled: boolean) {
  const [result, setResult] = useState<{ frame?: Frame; error?: Error }>({})
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let timer: number | undefined
    async function load() {
      const request = { source: 'emulator' as const, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) }
      try {
        const [snapshot, status, alerts] = await Promise.all([api.getSnapshot(request), api.getStatus(request), api.getAlerts(request)])
        if (controller.signal.aborted) return
        setResult({ frame: { snapshot, status, alerts } })
      } catch (cause) {
        if (controller.signal.aborted) return
        setResult((last) => ({ frame: last.frame, error: cause instanceof Error ? cause : new Error(String(cause)) }))
      }
      timer = window.setTimeout(load, POLL_INTERVAL_MS)
    }
    void load()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [enabled, tick])

  const retry = useCallback(() => setTick((n) => n + 1), [])
  const { frame, error } = result
  const snapshot: AsyncState<Snapshot> = frame
    ? { status: 'ready', data: frame.snapshot }
    : error ? { status: 'error', error } : { status: 'loading' }
  const alertState: AsyncState<AlertRecord[]> = frame
    ? { status: 'ready', data: frame.alerts }
    : error ? { status: 'error', error } : { status: 'loading' }

  return { snapshot, status: frame?.status, alerts: { ...alertState, reload: retry }, pending: false, error, retry }
}

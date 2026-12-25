import { useCallback, useEffect, useState } from 'react'
import { api, isHttpMode } from '../data'
import type { Snapshot, SystemStatus } from '../types/domain'
import type { AsyncState } from './useAsync'

interface Frame {
  snapshot: Snapshot
  status: SystemStatus
}

const REPLAY_INTERVAL_MS = 5000

/** One snapshot for header, map and card. Navigation does not reset the history clock. */
export function useHistoryReplay(enabled = true) {
  const [request, setRequest] = useState<{ at?: string }>({})
  const [result, setResult] = useState<{ request: typeof request; frame?: Frame; error?: Error }>()
  const [playing, setPlaying] = useState(false)
  const frame = result?.frame
  const pending = result?.request !== request
  const error = result?.error
  const next = frame?.snapshot.nextReplayT

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
    async function load() {
      try {
        const snapshot = await api.getSnapshot({ at: request.at, signal })
        const status = await api.getStatus({ at: snapshot.snapshotT, signal })
        if (!controller.signal.aborted) setResult({ request, frame: { snapshot, status } })
      } catch (cause) {
        if (controller.signal.aborted) return
        setResult((last) => ({ request, frame: last?.frame, error: cause instanceof Error ? cause : new Error(String(cause)) }))
        setPlaying(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [request])

  const advance = useCallback(() => {
    if (next && !pending && !error) setRequest({ at: next })
  }, [next, pending, error])

  useEffect(() => {
    if (!enabled || !isHttpMode || !playing || !next || pending || error) return
    const timer = window.setTimeout(advance, REPLAY_INTERVAL_MS)
    return () => window.clearTimeout(timer)
  }, [advance, enabled, error, next, pending, playing])

  const snapshot: AsyncState<Snapshot> = frame
    ? { status: 'ready', data: frame.snapshot }
    : error ? { status: 'error', error } : { status: 'loading' }

  return {
    snapshot, status: frame?.status, pending, error, next,
    playing: playing && Boolean(next),
    toggle: () => setPlaying((value) => !value),
    advance,
    reset: () => { setPlaying(false); setRequest({}) },
    retry: () => setRequest(error ? { ...request } : { at: frame?.snapshot.snapshotT }),
  }
}

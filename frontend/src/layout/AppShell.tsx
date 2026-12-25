import { useMemo, useState } from 'react'
import { NavLink, Outlet, useMatches, useNavigate, useSearchParams } from 'react-router-dom'
import { api, isDemo, isHttpMode } from '../data'
import { useHistoryReplay } from '../lib/useHistoryReplay'
import { useLiveFeed } from '../lib/useLiveFeed'
import { useAsync, type AsyncState } from '../lib/useAsync'
import { alertIncidentPath } from '../lib/alertIncidentPath'
import { withoutForecast } from '../lib/forecastAvailability'
import type { AlertRecord, ConnectionState, DataSource, Snapshot, SystemStatus } from '../types/domain'
import { formatDelay, hhmmss } from '../lib/format'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { Button } from '../components/Button'
import { Toast } from '../components/Toast'

const NAV = [
  { to: '/', label: 'Map', end: true },
  { to: '/alerts', label: 'Alerts' },
  { to: '/transport', label: 'Vehicles' },
  { to: '/scenarios', label: 'Scenarios' },
]

/** Context AppShell passes to screens through <Outlet context>. */
export interface ShellContext {
  status: SystemStatus
  snapshot: AsyncState<Snapshot>
  alerts: AsyncState<AlertRecord[]> & { reload: () => void }
  forecastUnavailable: boolean
  modelDown: boolean
}

/**
 * App shell: sidebar and header (title, update time, source, connection status, user).
 * To demo states, add ?state=offline or ?state=modelDown to the URL (see docs/frontend-guide.md).
 */
export function AppShell() {
  const [source, setSource] = useState<DataSource>(isHttpMode ? 'history' : 'emulator')
  const liveSelected = isHttpMode && source === 'emulator'
  const replay = useHistoryReplay(!liveSelected)
  const live = useLiveFeed(liveSelected)
  const feed = liveSelected ? live : replay
  const [params] = useSearchParams()
  const demo = isHttpMode ? null : params.get('state')
  const navigate = useNavigate()
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set())
  const dismiss = (id: string) => setDismissed((ids) => new Set(ids).add(id))
  // the page title comes from the route handle.title (see App.tsx)
  const title = (useMatches().at(-1)?.handle as { title?: string } | undefined)?.title ?? 'Dispatcher panel'

  const base: SystemStatus = feed.status ?? {
    connection: 'online', source, lastUpdateAt: '', maeS: null, baselineMaeS: null,
  }
  const connection: ConnectionState = demo === 'offline' || demo === 'degraded' || demo === 'modelDown' ? demo : base.connection
  // in history mode a lost emulator connection does not matter: data comes from the dataset
  const offlineNow = connection === 'offline' && source === 'emulator'
  const effective: SystemStatus = isHttpMode
    ? { ...base, connection: feed.error ? 'degraded' : base.connection }
    : { ...base, source, connection: source === 'history' && connection === 'offline' ? 'online' : connection, maeS: connection === 'modelDown' || offlineNow ? null : base.maeS }
  const modelDown = base.connection === 'modelDown' || effective.connection === 'modelDown'
  const forecastUnavailable = Boolean(feed.error) || modelDown || offlineNow
  const rawSnapshot = feed.snapshot.status === 'ready' ? feed.snapshot.data : undefined
  const telemetryOnly = useMemo(() => rawSnapshot && forecastUnavailable ? withoutForecast(rawSnapshot) : undefined,
    [rawSnapshot, forecastUnavailable])
  const snapshot: AsyncState<Snapshot> = telemetryOnly ? { status: 'ready', data: telemetryOnly } : feed.snapshot
  const at = rawSnapshot?.snapshotT
  const recordedAlerts = useAsync(api.getAlerts, liveSelected || (isHttpMode && modelDown) ? undefined : at, modelDown)
  const alerts = liveSelected ? live.alerts : recordedAlerts
  // time moves on between stream polls, so a live alert need not match the snapshot time
  const notification = isHttpMode && !forecastUnavailable && alerts.status === 'ready'
    ? (liveSelected ? alerts.data.slice(0, 1) : alerts.data.filter((alert) => alert.t === at))
      .find((alert) => alert.active && !dismissed.has(alert.id))
    : undefined

  return (
    <div className="shell">
      <nav className="sidebar on-dark" aria-label="Main navigation">
        <div className="sidebar__brand">Transit · Dispatch</div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-item${isActive ? ' nav-item--selected' : ''}`}>
            {n.label}
          </NavLink>
        ))}
      </nav>
      <div className="content">
        <header className="header">
          <h1 id="page-title">{title}</h1>
          {!isHttpMode && <span className="caption">Updated {hhmmss(effective.lastUpdateAt) || '…'}</span>}
          {liveSelected && effective.lastUpdateAt && <span className="caption">Last packet {hhmmss(effective.lastUpdateAt)}</span>}
          <div className="source-toggle" role="group" aria-label="Data source">
            {(['emulator', 'history'] as const).map((src) => (
              <button key={src} type="button" disabled={isDemo && src === 'emulator'} aria-pressed={source === src} className={source === src ? 'source-toggle__on' : ''} onClick={() => setSource(src)}>
                {src === 'emulator' ? 'Emulator' : 'History'}
              </button>
            ))}
          </div>
          {(feed.status || feed.error) && <ConnectionStatus state={effective.connection} />}
          <span className="user">
            <span className="user__avatar" aria-hidden="true">AM</span>
            Dispatcher A. Morgan
          </span>
        </header>
        {isDemo && (
          <p className="demo-note" role="note">
            <strong>Demo on synthetic data without a backend.</strong> The emulator and What if work only when the project runs with its backend.
          </p>
        )}
        {isHttpMode && !liveSelected && (
          <div className="replay-bar" role="group" aria-label="History playback">
            <div className="replay-bar__time">
              <span className="caption">Recording time</span>
              {effective.lastUpdateAt
                ? <time className="mono" dateTime={effective.lastUpdateAt.replace(' ', 'T')}>{effective.lastUpdateAt}</time>
                : <span>—</span>}
            </div>
            <Button variant="primary" className="replay-bar__play" disabled={!replay.next || Boolean(replay.error)} onClick={replay.toggle}>
              {replay.playing ? 'Pause' : 'Play'}
            </Button>
            <Button disabled={!replay.next || Boolean(replay.error)} loading={replay.pending && Boolean(replay.status)} onClick={replay.advance}>Next snapshot</Button>
            <Button disabled={!replay.status || replay.pending || Boolean(replay.error)} onClick={() => { replay.reset(); setDismissed(new Set()) }}>Restart</Button>
            {!replay.next && replay.status && !replay.error && <span className="caption">End of recording</span>}
          </div>
        )}
        <main className="body">
          {isHttpMode && feed.error && (
            <Banner tone="offline"
              text={liveSelected
                ? `No connection to the server.${at ? ` Last data at ${hhmmss(at)}. Forecast unavailable.` : ''}`
                : at ? `No connection to the history source. Last snapshot received: ${at}. Forecast unavailable.` : 'No connection to the history source.'}
              actions={[{ label: 'Try again', onClick: feed.retry }]}
              pending={feed.pending}
            />
          )}
          {isHttpMode && !feed.error && modelDown && (
            <Banner tone="model"
              text="Forecast model unavailable. Showing telemetry and, where known, deviations at the last stop."
              actions={[{ label: 'Check again', onClick: feed.retry }]}
              pending={feed.pending}
            />
          )}
          {offlineNow && !feed.error && (liveSelected ? (
            <Banner
              tone="offline"
              text={effective.lastUpdateAt
                ? `The emulator stopped sending packets. Showing data at ${hhmmss(effective.lastUpdateAt)} without a forecast.`
                : 'No packets from the emulator yet. The NDTP receiver is waiting for a connection.'}
              actions={[{ label: 'Switch to history', onClick: () => setSource('history') }]}
            />
          ) : (
            <Banner
              tone="offline"
              text={`Emulator offline. Showing data at ${hhmmss(effective.lastUpdateAt)}. Retrying in 12 s.`}
              actions={[
                { label: 'Reconnect', onClick: replay.retry },
                { label: 'Switch to history', onClick: () => setSource('history') },
              ]}
            />
          ))}
          {!isHttpMode && effective.connection === 'modelDown' && (
            <Banner
              tone="model"
              text="Forecast model unavailable. Telemetry is arriving; showing current deviations without a forecast. Next check in 30 s."
              actions={[
                { label: 'Check again', onClick: replay.retry },
                { label: 'Open log', onClick: () => navigate('/alerts') },
              ]}
            />
          )}
          <Outlet context={{ status: effective, snapshot, alerts, forecastUnavailable, modelDown } satisfies ShellContext} />
        </main>
        {notification && (
          <Toast
            key={notification.id}
            title={`New alert: vehicle ${notification.trId}`}
            text={`Delay forecast ${formatDelay(notification.forecastS)} at “${notification.targetAddress}”`}
            actionLabel="Open card"
            onAction={() => { dismiss(notification.id); navigate(alertIncidentPath(notification, !liveSelected)) }}
            onClose={() => dismiss(notification.id)}
          />
        )}
      </div>
    </div>
  )
}

function Banner({ tone, text, actions, pending = false }: { tone: 'offline' | 'model'; text: string; actions: { label: string; onClick: () => void }[]; pending?: boolean }) {
  return (
    <div className={`banner banner--${tone}`} role="alert">
      <span>{text}</span>
      <span className="banner__actions">
        {actions.map((a, i) => (
          <Button key={a.label} variant={i === 0 ? 'secondary' : 'primary'} loading={pending} onClick={a.onClick}>
            {a.label}
          </Button>
        ))}
      </span>
    </div>
  )
}

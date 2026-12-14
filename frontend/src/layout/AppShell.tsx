import { useMemo, useState } from 'react'
import { NavLink, Outlet, useMatches, useNavigate, useSearchParams } from 'react-router-dom'
import { api, isHttpMode } from '../data'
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
  { to: '/', label: 'Карта', end: true },
  { to: '/alerts', label: 'Алерты' },
  { to: '/transport', label: 'Транспорт' },
  { to: '/scenarios', label: 'Сценарии' },
]

/** Контекст, который AppShell отдаёт экранам через <Outlet context>. */
export interface ShellContext {
  status: SystemStatus
  snapshot: AsyncState<Snapshot>
  alerts: AsyncState<AlertRecord[]> & { reload: () => void }
  forecastUnavailable: boolean
  modelDown: boolean
}

/**
 * Каркас приложения: боковое меню, шапка (заголовок, обновление, источник, статус связи, пользователь).
 * Для демо состояний добавьте к адресу ?state=offline или ?state=modelDown (см. docs/frontend-guide.md).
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
  // заголовок страницы берётся из handle.title маршрута (см. App.tsx)
  const title = (useMatches().at(-1)?.handle as { title?: string } | undefined)?.title ?? 'Диспетчерская панель'

  const base: SystemStatus = feed.status ?? {
    connection: 'online', source, lastUpdateAt: '', maeS: null, baselineMaeS: null,
  }
  const connection: ConnectionState = demo === 'offline' || demo === 'degraded' || demo === 'modelDown' ? demo : base.connection
  // при работе по истории обрыв связи с эмулятором не мешает: данные берутся из датасета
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
  // между опросами потока время уходит вперёд, поэтому живой алерт не обязан совпадать с временем среза
  const notification = isHttpMode && !forecastUnavailable && alerts.status === 'ready'
    ? (liveSelected ? alerts.data.slice(0, 1) : alerts.data.filter((alert) => alert.t === at))
      .find((alert) => alert.active && !dismissed.has(alert.id))
    : undefined

  return (
    <div className="shell">
      <nav className="sidebar on-dark" aria-label="Основная навигация">
        <div className="sidebar__brand">Транспорт · Диспетчер</div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-item${isActive ? ' nav-item--selected' : ''}`}>
            {n.label}
          </NavLink>
        ))}
      </nav>
      <div className="content">
        <header className="header">
          <h1 id="page-title">{title}</h1>
          {!isHttpMode && <span className="caption">Обновлено {hhmmss(effective.lastUpdateAt) || '…'}</span>}
          {liveSelected && effective.lastUpdateAt && <span className="caption">Последний пакет {hhmmss(effective.lastUpdateAt)}</span>}
          <div className="source-toggle" role="group" aria-label="Источник данных">
            {(['emulator', 'history'] as const).map((src) => (
              <button key={src} type="button" aria-pressed={source === src} className={source === src ? 'source-toggle__on' : ''} onClick={() => setSource(src)}>
                {src === 'emulator' ? 'Эмулятор' : 'История'}
              </button>
            ))}
          </div>
          {(feed.status || feed.error) && <ConnectionStatus state={effective.connection} />}
          <span className="user">
            <span className="user__avatar" aria-hidden="true">АН</span>
            Диспетчер А. Носов
          </span>
        </header>
        {isHttpMode && !liveSelected && (
          <div className="replay-bar" role="group" aria-label="Воспроизведение истории">
            <div className="replay-bar__time">
              <span className="caption">Время в записи</span>
              {effective.lastUpdateAt
                ? <time className="mono" dateTime={effective.lastUpdateAt.replace(' ', 'T')}>{effective.lastUpdateAt}</time>
                : <span>—</span>}
            </div>
            <Button variant="primary" className="replay-bar__play" disabled={!replay.next || Boolean(replay.error)} onClick={replay.toggle}>
              {replay.playing ? 'Пауза' : 'Воспроизвести'}
            </Button>
            <Button disabled={!replay.next || Boolean(replay.error)} loading={replay.pending && Boolean(replay.status)} onClick={replay.advance}>Следующий срез</Button>
            <Button disabled={!replay.status || replay.pending || Boolean(replay.error)} onClick={() => { replay.reset(); setDismissed(new Set()) }}>В начало</Button>
            {!replay.next && replay.status && !replay.error && <span className="caption">Конец записи</span>}
          </div>
        )}
        <main className="body">
          {isHttpMode && feed.error && (
            <Banner tone="offline"
              text={liveSelected
                ? `Нет связи с сервером.${at ? ` Последние данные на ${hhmmss(at)}. Прогноз недоступен.` : ''}`
                : at ? `Нет связи с источником истории. Последний полученный срез на ${at}. Прогноз недоступен.` : 'Нет связи с источником истории.'}
              actions={[{ label: 'Повторить', onClick: feed.retry }]}
              pending={feed.pending}
            />
          )}
          {isHttpMode && !feed.error && modelDown && (
            <Banner tone="model"
              text="Модель прогноза недоступна. Показаны телеметрия и отклонения на последней остановке, где они известны."
              actions={[{ label: 'Повторить проверку', onClick: feed.retry }]}
              pending={feed.pending}
            />
          )}
          {offlineNow && !feed.error && (liveSelected ? (
            <Banner
              tone="offline"
              text={effective.lastUpdateAt
                ? `Эмулятор перестал присылать пакеты. Показаны данные на ${hhmmss(effective.lastUpdateAt)} без прогноза.`
                : 'От эмулятора ещё не было пакетов. Приёмник NDTP ждёт подключения.'}
              actions={[{ label: 'Перейти на историю', onClick: () => setSource('history') }]}
            />
          ) : (
            <Banner
              tone="offline"
              text={`Нет связи с эмулятором. Показаны данные на ${hhmmss(effective.lastUpdateAt)}. Повторная попытка через 12 с.`}
              actions={[
                { label: 'Переподключить', onClick: replay.retry },
                { label: 'Перейти на историю', onClick: () => setSource('history') },
              ]}
            />
          ))}
          {!isHttpMode && effective.connection === 'modelDown' && (
            <Banner
              tone="model"
              text="Модель прогноза недоступна. Телеметрия поступает, показаны текущие отклонения без прогноза. Повторная проверка через 30 с."
              actions={[
                { label: 'Повторить проверку', onClick: replay.retry },
                { label: 'Открыть журнал', onClick: () => navigate('/alerts') },
              ]}
            />
          )}
          <Outlet context={{ status: effective, snapshot, alerts, forecastUnavailable, modelDown } satisfies ShellContext} />
        </main>
        {notification && (
          <Toast
            key={notification.id}
            title={`Новый алерт: ТС ${notification.trId}`}
            text={`Прогноз задержки ${formatDelay(notification.forecastS)} на ост. «${notification.targetAddress}»`}
            actionLabel="Открыть карточку"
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

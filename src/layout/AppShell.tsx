import { useState } from 'react'
import { NavLink, Outlet, useMatches, useNavigate, useSearchParams } from 'react-router-dom'
import { isHttpMode } from '../data'
import { useHistoryReplay } from '../lib/useHistoryReplay'
import type { AsyncState } from '../lib/useAsync'
import type { ConnectionState, DataSource, Snapshot, SystemStatus } from '../types/domain'
import { hhmmss } from '../lib/format'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { Button } from '../components/Button'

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
}

/**
 * Каркас приложения: боковое меню, шапка (заголовок, обновление, источник, статус связи, пользователь).
 * Для демо состояний добавьте к адресу ?state=offline или ?state=modelDown (см. docs/frontend-guide.md).
 */
export function AppShell() {
  const replay = useHistoryReplay()
  const [params] = useSearchParams()
  const demo = isHttpMode ? null : params.get('state')
  const navigate = useNavigate()
  const [source, setSource] = useState<DataSource>('emulator')
  // заголовок страницы берётся из handle.title маршрута (см. App.tsx)
  const title = (useMatches().at(-1)?.handle as { title?: string } | undefined)?.title ?? 'Диспетчерская панель'

  const base: SystemStatus = replay.status ?? {
    connection: 'online', source: isHttpMode ? 'history' : 'emulator', lastUpdateAt: '', maeS: null, baselineMaeS: null,
  }
  const connection: ConnectionState = demo === 'offline' || demo === 'degraded' || demo === 'modelDown' ? demo : base.connection
  // при работе по истории обрыв связи с эмулятором не мешает: данные берутся из датасета
  const offlineNow = connection === 'offline' && source === 'emulator'
  const effective: SystemStatus = isHttpMode
    ? { ...base, connection: replay.error ? 'degraded' : base.connection }
    : { ...base, source, connection: source === 'history' && connection === 'offline' ? 'online' : connection, maeS: connection === 'modelDown' || offlineNow ? null : base.maeS }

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
          {isHttpMode ? (
            <span className="caption">Источник: {effective.source === 'history' ? 'История' : 'Эмулятор'}</span>
          ) : <div className="source-toggle" role="group" aria-label="Источник данных">
            {(['emulator', 'history'] as const).map((src) => (
              <button key={src} type="button" aria-pressed={source === src} className={source === src ? 'source-toggle__on' : ''} onClick={() => setSource(src)}>
                {src === 'emulator' ? 'Эмулятор' : 'История'}
              </button>
            ))}
          </div>}
          {(replay.status || replay.error) && <ConnectionStatus state={effective.connection} />}
          <span className="user">
            <span className="user__avatar" aria-hidden="true">АН</span>
            Диспетчер А. Носов
          </span>
        </header>
        {isHttpMode && effective.source === 'history' && (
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
            <Button disabled={!replay.status || replay.pending} onClick={replay.reset}>В начало</Button>
            {!replay.next && replay.status && !replay.error && <span className="caption">Конец записи</span>}
          </div>
        )}
        <main className="body">
          {isHttpMode && replay.error && (
            <Banner tone="offline"
              text={replay.status ? 'Не удалось обновить историю. Показан последний полученный срез.' : 'Не удалось загрузить историю.'}
              actions={[{ label: 'Повторить', onClick: replay.retry }]}
            />
          )}
          {offlineNow && (
            <Banner
              tone="offline"
              text={`Нет связи с эмулятором. Показаны данные на ${hhmmss(effective.lastUpdateAt)}. Повторная попытка через 12 с.`}
              actions={[
                { label: 'Переподключить', onClick: replay.retry },
                { label: 'Перейти на историю', onClick: () => setSource('history') },
              ]}
            />
          )}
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
          <Outlet context={{ status: effective, snapshot: replay.snapshot } satisfies ShellContext} />
        </main>
      </div>
    </div>
  )
}

function Banner({ tone, text, actions }: { tone: 'offline' | 'model'; text: string; actions: { label: string; onClick: () => void }[] }) {
  return (
    <div className={`banner banner--${tone}`} role="alert">
      <span>{text}</span>
      <span className="banner__actions">
        {actions.map((a, i) => (
          <Button key={a.label} variant={i === 0 ? 'secondary' : 'primary'} onClick={a.onClick}>
            {a.label}
          </Button>
        ))}
      </span>
    </div>
  )
}

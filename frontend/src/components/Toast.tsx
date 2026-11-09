import { Button } from './Button'

/** Уведомление внизу экрана. role="status": скринридер прочитает его вежливо, не перебивая. */
export function Toast({ title, text, actionLabel, onAction, onClose }: { title: string; text: string; actionLabel?: string; onAction?: () => void; onClose: () => void }) {
  return (
    <div className="toast" role="status">
      <div>
        <strong>{title}</strong>
        <p className="toast__text">{text}</p>
      </div>
      <div className="toast__actions">
        {actionLabel && (
          <Button variant="ghost" className="toast__btn" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
        <Button variant="ghost" className="toast__btn" onClick={onClose} aria-label="Закрыть уведомление">
          Закрыть
        </Button>
      </div>
    </div>
  )
}

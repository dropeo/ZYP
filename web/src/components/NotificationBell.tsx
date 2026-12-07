import { useEffect, useRef, useState } from 'react'
import { api, type Inbox } from '../lib/api'
import { dateTime } from '../lib/format'
import { t, td } from '../lib/i18n'

const POLL_MS = 15_000

export function NotificationBell() {
  const [inbox, setInbox] = useState<Inbox | null>(null)
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    const load = () =>
      api<Inbox>('/api/notifications?limit=12')
        .then((data) => active && setInbox(data))
        .catch(() => undefined)
    load()
    const id = setInterval(load, POLL_MS)
    window.addEventListener('atlas:refresh', load)
    return () => {
      active = false
      clearInterval(id)
      window.removeEventListener('atlas:refresh', load)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (next && inbox && inbox.unread > 0) {
      await api('/api/notifications/read-all', { method: 'POST' }).catch(() => undefined)
      setInbox({ ...inbox, unread: 0 })
    }
  }

  const unread = inbox?.unread ?? 0
  return (
    <div className="bell" ref={panel}>
      <button
        className="icon-button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={unread ? t(`Notificações, ${unread} por ler`, `Notifications, ${unread} unread`) : t('Notificações', 'Notifications')}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
          <path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && <span className="badge">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label={t('Notificações', 'Notifications')}>
          <h3>{t('Notificações', 'Notifications')}</h3>
          {!inbox?.items.length && <p className="muted">{t('Sem notificações.', 'No notifications.')}</p>}
          <ul>
            {inbox?.items.map((n) => (
              <li key={n.id} className={`note note-${n.kind.toLowerCase()}`}>
                <strong>{td(n.title)}</strong>
                <span>{td(n.body)}</span>
                <time>{dateTime(n.createdAt)}</time>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

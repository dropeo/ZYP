import { NavLink } from 'react-router'
import { logout, type Role } from '../lib/auth'
import { LiveClock } from './LiveClock'
import { NotificationBell } from './NotificationBell'

export function Logo() {
  return (
    <span className="logo">
      <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <ellipse cx="16" cy="16" rx="5" ry="11" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M5 16h22" stroke="currentColor" strokeWidth="1.8" />
      </svg>
      atlas
    </span>
  )
}

export function TopBar({ name, role }: { name: string; role: Role }) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Logo />
        <nav aria-label="Principal">
          {role === 'customer' ? (
            <>
              <NavLink to="/" end>
                Início
              </NavLink>
              <NavLink to="/transferir">Transferir</NavLink>
              <NavLink to="/transferencias">Histórico</NavLink>
            </>
          ) : (
            <NavLink to="/" end>
              Backoffice
            </NavLink>
          )}
        </nav>
        <div className="topbar-right">
          <LiveClock />
          {role === 'customer' && <NotificationBell />}
          <span className="user" title={name}>
            <span className="avatar" aria-hidden="true">
              {name
                .split(' ')
                .filter(Boolean)
                .map((p) => p[0])
                .slice(0, 2)
                .join('')}
            </span>
            <span className="user-name">{name.split(' ')[0]}</span>
          </span>
          <button className="link-button" onClick={logout}>
            Sair
          </button>
        </div>
      </div>
    </header>
  )
}

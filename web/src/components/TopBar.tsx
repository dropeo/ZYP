import { NavLink } from 'react-router'
import { logout, type Role } from '../lib/auth'
import { LiveClock } from './LiveClock'
import { NotificationBell } from './NotificationBell'

export function Logo() {
  return (
    <span className="logo">
      <svg width="24" height="24" viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true">
        <rect x="1.5" y="1.5" width="29" height="29" rx="8" strokeWidth="1.4" opacity=".55" />
        <path d="M8.5 24 16 8l7.5 16" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M11.4 18.6h9.2" strokeWidth="1.8" strokeLinecap="round" />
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

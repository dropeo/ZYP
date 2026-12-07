import { NavLink } from 'react-router'
import { logout, type Role } from '../lib/auth'
import { LiveClock } from './LiveClock'
import { NotificationBell } from './NotificationBell'
import { LangSwitch } from './LangSwitch'
import { t } from '../lib/i18n'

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
        <nav aria-label={t('Principal', 'Main')}>
          {role === 'customer' ? (
            <>
              <NavLink to="/" end>
                {t('Início', 'Home')}
              </NavLink>
              <NavLink to="/transferir">{t('Transferir', 'Transfer')}</NavLink>
              <NavLink to="/transferencias">{t('Histórico', 'History')}</NavLink>
            </>
          ) : (
            <NavLink to="/" end>
              Backoffice
            </NavLink>
          )}
        </nav>
        <div className="topbar-right">
          <LiveClock />
          <LangSwitch />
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
            {t('Sair', 'Sign out')}
          </button>
        </div>
      </div>
    </header>
  )
}

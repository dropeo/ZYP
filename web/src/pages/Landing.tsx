import { useState } from 'react'
import { demoLogin, login } from '../lib/auth'
import { LiveClock } from '../components/LiveClock'
import { Logo } from '../components/TopBar'

const IS_DEMO = import.meta.env.VITE_DEMO === 'true'

const DEMO = [
  { user: 'ana', role: 'Cliente', note: 'Conta corrente e poupança, com uma transferência à espera de análise' },
  { user: 'bruno', role: 'Cliente', note: 'Conta corrente' },
  { user: 'helena', role: 'Backoffice', note: 'Aprova ou recusa transferências retidas, bloqueia contas, vê a auditoria' },
]

export function Landing() {
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const start = () => {
    setState('busy')
    login().catch(() => setState('error'))
  }
  return (
    <div className="landing">
      <header className="landing-top">
        <Logo />
        <LiveClock />
      </header>
      <div className="landing-body">
      <main className="landing-main">
        <h1>
          Banco digital com
          <br />
          controle de risco em tempo real.
        </h1>
        <p className="lead">
          Contas, transferências e extratos num só lugar, com cada movimento verificado antes de sair.
        </p>
        <button className="button primary large" onClick={IS_DEMO ? () => demoLogin('ana') : start} disabled={state === 'busy'}>
          {state === 'busy' ? 'Abrindo…' : 'Entrar'}
        </button>
        {state === 'error' && (
          <p className="login-error" role="alert">O serviço de autenticação ainda está iniciando. Tente novamente dentro de instantes.</p>
        )}
        <details className="demo-users">
          <summary title="Perfis de demonstração" aria-label="Perfis de demonstração">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5" /><circle cx="17.5" cy="9" r="2.5" /><path d="M16.5 14.6c2.6.2 4.4 1.9 5 4.9" /></svg>
          </summary>
          <ul>
            {DEMO.map((d) => (
              <li key={d.user}>
                {IS_DEMO ? (
                  <button className="link" onClick={() => demoLogin(d.user)}>{d.user}</button>
                ) : (
                  <span><code>{d.user}</code> / <code>atlas2026</code></span>
                )}
                <span className="muted small">{d.role} · {d.note}</span>
              </li>
            ))}
          </ul>
        </details>
      </main>
      <div className="landing-art" aria-hidden="true">
        <div className="landing-card back" />
        <div className="landing-card mid">
          <Logo />
          <span className="card-chip" />
          <span className="card-num">•••• •••• •••• 2026</span>
          <svg className="card-line" viewBox="0 0 300 60" preserveAspectRatio="none">
            <path d="M0 48 L30 44 L60 46 L90 36 L120 38 L150 28 L180 31 L210 20 L240 23 L270 12 L300 8" />
          </svg>
        </div>
        <div className="landing-card zenith">
          <svg className="card-arcs" viewBox="0 0 200 200">
            {[30, 44, 58, 72, 86, 100, 114].map((r) => <circle key={r} cx="200" cy="0" r={r * 1.4} />)}
          </svg>
          <div className="card-top">
            <Logo />
            <span className="card-tier">Zenith</span>
          </div>
          <div className="card-mid">
            <span className="card-chip" />
            <svg className="card-tap" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M8 8.5a5 5 0 0 1 0 7M11.5 6a8.5 8.5 0 0 1 0 12M15 3.5a12 12 0 0 1 0 17" />
            </svg>
          </div>
          <div className="card-bottom">
            <span className="card-num">•••• 2026</span>
            <span className="card-metal">metal</span>
          </div>
        </div>
      </div>
      </div>
    </div>
  )
}

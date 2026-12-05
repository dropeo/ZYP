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
      <main className="landing-main">
        <h1>
          Banco digital com
          <br />
          controle de risco em tempo real.
        </h1>
        <p className="lead">
          Contas, transferências com análise de risco, extratos e backoffice. Razão em partidas dobradas, eventos
          em Kafka e login com Keycloak.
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
    </div>
  )
}

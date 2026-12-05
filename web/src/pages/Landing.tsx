import { useState } from 'react'
import { demoLogin, login } from '../lib/auth'
import { LiveClock } from '../components/LiveClock'
import { Logo } from '../components/TopBar'

const IS_DEMO = import.meta.env.VITE_DEMO === 'true'

const DEMO = [
  { user: 'ana', role: 'Cliente', note: 'Conta à ordem e poupança, com uma transferência à espera de análise' },
  { user: 'bruno', role: 'Cliente', note: 'Conta à ordem' },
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
          Banca digital com
          <br />
          controlo de risco em tempo real.
        </h1>
        <p className="lead">
          Contas, transferências com análise de risco, extratos e backoffice. Razão em partidas dobradas, eventos
          em Kafka e login com Keycloak.
        </p>
        <button className="button primary large" onClick={IS_DEMO ? () => demoLogin('ana') : start} disabled={state === 'busy'}>
          {state === 'busy' ? 'A abrir…' : 'Entrar'}
        </button>
        {state === 'error' && (
          <p className="login-error" role="alert">O serviço de autenticação ainda está a arrancar. Tente novamente dentro de instantes.</p>
        )}
        <details className="demo-users">
          <summary>perfis de demonstração</summary>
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
      <footer className="landing-foot muted small">Banco fictício, criado para demonstração. Nenhum dinheiro é real.</footer>
    </div>
  )
}

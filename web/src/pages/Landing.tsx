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
        {!IS_DEMO && (
          <button className="button primary large" onClick={start} disabled={state === 'busy'}>
            {state === 'busy' ? 'A abrir…' : 'Entrar'}
          </button>
        )}
        {state === 'error' && (
          <p className="login-error" role="alert">O serviço de autenticação ainda está a arrancar. Tente novamente dentro de instantes.</p>
        )}
        <section className="demo-users" aria-label="Contas de demonstração">
          <h2>{IS_DEMO ? 'Escolha um perfil para explorar' : 'Contas de demonstração'}</h2>
          <ul>
            {DEMO.map((d) => (
              <li key={d.user}>
                {IS_DEMO ? (
                  <button className="button primary" onClick={() => demoLogin(d.user)}>Entrar como {d.user}</button>
                ) : (
                  <span><code>{d.user}</code> / <code>atlas2026</code></span>
                )}
                <span className="pill">{d.role}</span>
                <span className="muted small">{d.note}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <footer className="landing-foot muted small">Banco fictício, criado para demonstração. Nenhum dinheiro é real.</footer>
    </div>
  )
}

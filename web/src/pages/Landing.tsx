import { useEffect, useRef, useState } from 'react'
import { demoLogin, login } from '../lib/auth'
import { LiveClock } from '../components/LiveClock'
import { Logo } from '../components/TopBar'
import { LangSwitch } from '../components/LangSwitch'
import { t } from '../lib/i18n'

const IS_DEMO = import.meta.env.VITE_DEMO === 'true'

// Nuvem à frente; depois do mais simples ao mais alto. O clique traz o seguinte de trás do baralho
const CARDS: { id: string; tier: [string, string] }[] = [
  { id: 'nuvem', tier: ['Nuvem', 'Cloud'] },
  { id: 'atlas', tier: ['Atlas', 'Atlas'] },
  { id: 'prata', tier: ['Prata', 'Silver'] },
  { id: 'ouro', tier: ['Ouro', 'Gold'] },
  { id: 'zenith', tier: ['Zenith', 'Zenith'] },
]

const DEMO: { user: string; role: [string, string]; note: [string, string] }[] = [
  { user: 'ana', role: ['Cliente', 'Customer'], note: ['Conta corrente e poupança, com uma transferência à espera de análise', 'Current and savings accounts, with a transfer awaiting review'] },
  { user: 'bruno', role: ['Cliente', 'Customer'], note: ['Conta corrente', 'Current account'] },
  { user: 'helena', role: ['Backoffice', 'Back office'], note: ['Aprova ou recusa transferências retidas, bloqueia contas, vê a auditoria', 'Approves or declines held transfers, freezes accounts, reads the audit log'] },
]

// Inclinação 3D que segue o cursor: uma mola por eixo, interrompível a qualquer momento
function useTilt() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const glares = el.querySelectorAll<HTMLElement>('.card-glare')
    const w = (2 * Math.PI) / 0.55 // response 0.55s
    const k = w * w
    const c = 2 * 0.8 * w // damping ratio 0.8: leve assentamento, sem quicar
    const rx = { pos: 0, vel: 0, target: 0 } // rotateX
    const ry = { pos: 0, vel: 0, target: 0 } // rotateY
    let raf = 0, last = 0
    const frame = (t: number) => {
      const dt = Math.min((t - last) / 1000, 1 / 30)
      last = t
      let moving = false
      for (const a of [rx, ry]) {
        a.vel += (k * (a.target - a.pos) - c * a.vel) * dt
        a.pos += a.vel * dt
        if (Math.abs(a.vel) > 0.01 || Math.abs(a.target - a.pos) > 0.01) moving = true
      }
      el.style.transform = `rotateX(${rx.pos}deg) rotateY(${ry.pos}deg)`
      const g = `radial-gradient(circle at ${50 + ry.pos * 4}% ${50 - rx.pos * 4}%, rgba(255, 255, 255, .16), transparent 55%)`
      glares.forEach((x) => (x.style.background = g))
      raf = moving ? requestAnimationFrame(frame) : 0
    }
    const kick = () => {
      if (!raf) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      const nx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth / 2)))
      const ny = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (innerHeight / 2)))
      rx.target = -ny * 12
      ry.target = nx * 16
      kick()
    }
    const onLeave = () => {
      rx.target = ry.target = 0
      kick()
    }
    addEventListener('pointermove', onMove)
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [])
  return ref
}

export function Landing() {
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const [top, setTop] = useState(0)
  const [dealt, setDealt] = useState(false)
  const stack = useTilt()
  const start = () => {
    setState('busy')
    login().catch(() => setState('error'))
  }
  return (
    <div className="landing">
      <header className="landing-top">
        <Logo />
        <div className="landing-tools">
          <LangSwitch />
          <LiveClock />
        </div>
      </header>
      <div className="landing-body">
      <main className="landing-main">
        <h1>
          {t('Banco digital com', 'Digital banking with')}
          <br />
          {t('controle de risco em tempo real.', 'real-time risk control.')}
        </h1>
        <p className="lead">
          {t('Contas, transferências e extratos num só lugar, com cada movimento verificado antes de sair.', 'Accounts, transfers and statements in one place, with every payment checked before it leaves.')}
        </p>
        <button className="button primary large" onClick={IS_DEMO ? () => demoLogin('ana') : start} disabled={state === 'busy'}>
          {state === 'busy' ? t('Abrindo…', 'Opening…') : t('Entrar', 'Sign in')}
        </button>
        {state === 'error' && (
          <p className="login-error" role="alert">{t('O serviço de autenticação ainda está iniciando. Tente novamente dentro de instantes.', 'The sign-in service is still starting. Please try again in a moment.')}</p>
        )}
        <details className="demo-users">
          <summary title={t('Perfis de demonstração', 'Demo profiles')} aria-label={t('Perfis de demonstração', 'Demo profiles')}>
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
                <span className="muted small">{t(...d.role)} · {t(...d.note)}</span>
              </li>
            ))}
          </ul>
        </details>
      </main>
      <div className="landing-art" aria-hidden="true">
        <div className="card-stack" ref={stack}>
          {CARDS.map((c, i) => {
            const pos = (i - top + CARDS.length) % CARDS.length
            return (
              <div
                key={c.id}
                className={`landing-card ${c.id}${pos === 0 && dealt ? ' enter' : ''}`}
                data-pos={pos}
                onClick={() => {
                  setDealt(true)
                  setTop((t) => (t + 1) % CARDS.length)
                }}
              >
                {c.id === 'nuvem' && <span className="card-mist" />}
                <span className="card-glare" />
                <svg className="card-arcs" viewBox="0 0 200 200">
                  {[30, 44, 58, 72, 86, 100, 114].map((r) => <circle key={r} cx="200" cy="0" r={r * 1.4} />)}
                </svg>
                <div className="card-top">
                  <Logo />
                  <span className="card-tier">{t(...c.tier)}</span>
                </div>
                <div className="card-mid">
                  <span className="card-chip" />
                  <svg className="card-tap" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                    <path d="M8 8.5a5 5 0 0 1 0 7M11.5 6a8.5 8.5 0 0 1 0 12M15 3.5a12 12 0 0 1 0 17" />
                  </svg>
                </div>
                <div className="card-bottom">
                  <span className="card-num">•••• 2026</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      </div>
    </div>
  )
}

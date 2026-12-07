import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import type { User } from 'oidc-client-ts'
import { api, ApiError, type Me } from './lib/api'
import { rolesOf, userManager } from './lib/auth'
import { TopBar } from './components/TopBar'
import { Landing } from './pages/Landing'
import { Dashboard } from './pages/Dashboard'
import { AccountPage } from './pages/AccountPage'
import { TransferPage } from './pages/TransferPage'
import { TransfersPage } from './pages/TransfersPage'
import { AdminPage } from './pages/AdminPage'
import { t, useLang } from './lib/i18n'

type Session = { status: 'loading' } | { status: 'anonymous' } | { status: 'ready'; user: User }

// O código de autorização só pode ser trocado uma vez, mesmo que o efeito corra duas vezes.
let callback: Promise<unknown> | null = null

function useSession(): Session {
  const [session, setSession] = useState<Session>({ status: 'loading' })
  useEffect(() => {
    const start = async () => {
      if (window.location.pathname === '/callback') {
        callback ??= userManager.signinRedirectCallback().catch(() => undefined)
        await callback
        window.history.replaceState({}, '', '/')
      }
      const user = await userManager.getUser()
      setSession(user && !user.expired ? { status: 'ready', user } : { status: 'anonymous' })
    }
    start()
    const onLoaded = (user: User) => setSession({ status: 'ready', user })
    const onSignedOut = () => setSession({ status: 'anonymous' })
    userManager.events.addUserLoaded(onLoaded)
    userManager.events.addUserSignedOut(onSignedOut)
    return () => {
      userManager.events.removeUserLoaded(onLoaded)
      userManager.events.removeUserSignedOut(onSignedOut)
    }
  }, [])
  return session
}

function CustomerApp({ name }: { name: string }) {
  const [me, setMe] = useState<Me | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    api<Me>('/api/me')
      .then(setMe)
      .catch((e) => setError(e instanceof ApiError ? e.message : t('Erro ao carregar', 'Could not load')))
  }, [tick])

  const refresh = () => setTick((t) => t + 1)
  return (
    <>
      <TopBar name={me?.fullName ?? name} role="customer" />
      {error && <div className="page"><div className="notice error">{error}</div></div>}
      {me && (
        <Routes>
          <Route path="/" element={<Dashboard me={me} />} />
          <Route path="/contas/:id" element={<AccountPage me={me} />} />
          <Route path="/transferir" element={<TransferPage me={me} onDone={refresh} />} />
          <Route path="/transferencias" element={<TransfersPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </>
  )
}

export function App() {
  const lang = useLang() // redesenha tudo quando o idioma muda
  useEffect(() => {
    document.title = t('Atlas · Banco Digital', 'Atlas · Digital Bank')
  }, [lang])
  const session = useSession()
  if (session.status === 'loading') return <div className="boot" aria-busy="true" />
  if (session.status === 'anonymous') return <Landing />

  const roles = rolesOf(session.user)
  const name = String(session.user.profile.name ?? session.user.profile.preferred_username ?? '')
  return (
    <BrowserRouter>
      {roles.includes('backoffice') ? (
        <>
          <TopBar name={name} role="backoffice" />
          <Routes>
            <Route path="*" element={<AdminPage />} />
          </Routes>
        </>
      ) : roles.includes('customer') ? (
        <CustomerApp name={name} />
      ) : (
        <div className="page"><div className="notice error">{t('Este usuário não tem acesso ao Atlas.', 'This user has no access to Atlas.')}</div></div>
      )}
    </BrowserRouter>
  )
}

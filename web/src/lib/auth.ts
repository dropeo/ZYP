import { UserManager, WebStorageStateStore, type User } from 'oidc-client-ts'
import { DEMO_USERS } from './demo'

const DEMO = import.meta.env.VITE_DEMO === 'true'
const origin = window.location.origin

const b64url = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')

// Demo build: no Keycloak. The session is an unsigned JWT kept in sessionStorage, decoded by demoFetch.
class FakeUserManager {
  private user: User | null = JSON.parse(sessionStorage.getItem('demo.user') ?? 'null')

  async getUser() {
    return this.user
  }

  async removeUser() {
    this.user = null
    sessionStorage.removeItem('demo.user')
  }

  async signinRedirect() {}

  async signinRedirectCallback() {
    return this.user
  }

  async signoutRedirect() {
    await this.removeUser()
    window.location.assign('/')
  }

  events = {
    addUserLoaded: () => {},
    removeUserLoaded: () => {},
    addUserSignedOut: () => {},
    removeUserSignedOut: () => {},
  }

  setUser(username: string) {
    const user = DEMO_USERS[username]
    if (!user) return
    const now = Math.floor(Date.now() / 1000)
    const profile = { sub: username, preferred_username: username, name: user.fullName, iss: 'demo', aud: 'atlas-web', iat: now, exp: now + 8 * 3600 }
    const token = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ ...profile, realm_access: { roles: [user.role] } })}.`
    this.user = { access_token: token, token_type: 'Bearer', scope: 'openid profile', profile, expires_at: profile.exp, expired: false } as unknown as User
    sessionStorage.setItem('demo.user', JSON.stringify(this.user))
  }
}

export const userManager = DEMO ? new FakeUserManager() : new UserManager({
  authority: `${origin}/auth/realms/atlas`,
  client_id: 'atlas-web',
  redirect_uri: `${origin}/callback`,
  post_logout_redirect_uri: origin,
  response_type: 'code',
  scope: 'openid profile',
  automaticSilentRenew: true,
  userStore: new WebStorageStateStore({ store: window.sessionStorage }),
})

export type Role = 'customer' | 'backoffice'

export function rolesOf(user: User | null): Role[] {
  if (!user) return []
  try {
    const payload = JSON.parse(atob(user.access_token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as {
      realm_access?: { roles?: string[] }
    }
    return (payload.realm_access?.roles ?? []).filter((r): r is Role => r === 'customer' || r === 'backoffice')
  } catch {
    return []
  }
}

export const login = () => (DEMO ? Promise.resolve() : userManager.signinRedirect())
export const logout = () => userManager.signoutRedirect()

export function demoLogin(username: string) {
  if (userManager instanceof FakeUserManager) {
    userManager.setUser(username)
    window.location.assign('/')
  }
}

import { UserManager, WebStorageStateStore, type User } from 'oidc-client-ts'
import { DEMO_USERS } from './demo'

const DEMO = import.meta.env.VITE_DEMO === 'true'
const origin = window.location.origin

class FakeUserManager {
  private user: User | null = null

  async getUser() {
    return this.user
  }

  async removeUser() {
    this.user = null
    sessionStorage.removeItem('demo.user')
  }

  async signinRedirect() {
    // no-op in demo
  }

  async signoutRedirect() {
    await this.removeUser()
  }

  async signinRedirectCallback() {
    return this.user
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
    const header = btoa(JSON.stringify({ alg: 'none' })).replace(/=+$/, '')
    const payload = btoa(JSON.stringify({ realm_access: { roles: [user.role] }, preferred_username: username, name: user.fullName, iss: 'demo', aud: 'atlas-web', exp: Math.floor(Date.now() / 1000) + 3600, iat: Math.floor(Date.now() / 1000) }))
      .replace(/=+$/, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
    this.user = { access_token: `demo.${header}.${payload}.`, token_type: 'Bearer', scope: 'openid profile', profile: { sub: username, preferred_username: username, name: user.fullName, iss: 'demo', aud: 'atlas-web', exp: Math.floor(Date.now() / 1000) + 3600, iat: Math.floor(Date.now() / 1000) }, expires_in: 3600, expired: false, scopes: ['openid', 'profile'] } as User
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

export function setDemoUser(username: string) {
  if (userManager instanceof FakeUserManager) {
    userManager.setUser(username)
  }
}

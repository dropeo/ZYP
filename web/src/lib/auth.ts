import { UserManager, WebStorageStateStore, type User } from 'oidc-client-ts'

// Authorization Code + PKCE contra o Keycloak, servido na mesma origem em /auth.
// O token fica no sessionStorage: desaparece ao fechar o separador.
const origin = window.location.origin

export const userManager = new UserManager({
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

export const login = () => userManager.signinRedirect()
export const logout = () => userManager.signoutRedirect()

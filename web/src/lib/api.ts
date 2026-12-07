import { userManager } from './auth'
import { demoFetch } from './demo'
import { apiError, t } from './i18n'

export const DEMO = import.meta.env.VITE_DEMO === 'true'

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message)
  }
}

const http = (path: string, init: RequestInit = {}) => (DEMO ? demoFetch(path, init) : fetch(path, init))

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const user = await userManager.getUser()
  const headers = new Headers(init.headers)
  if (user) headers.set('Authorization', `Bearer ${user.access_token}`)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const res = await http(path, { ...init, headers })
  if (res.status === 401) {
    await userManager.removeUser()
    await userManager.signinRedirect()
    throw new ApiError(401, 'UNAUTHORIZED', apiError('UNAUTHORIZED', 'Sessão expirada'))
  }
  if (!res.ok) {
    let problem: { code?: string; detail?: string; fields?: Record<string, string> } = {}
    try {
      problem = await res.json()
    } catch {
      /* resposta sem corpo */
    }
    throw new ApiError(res.status, problem.code ?? 'ERROR', apiError(problem.code ?? 'ERROR', problem.detail ?? t('Não foi possível concluir o pedido', 'The request could not be completed')), problem.fields)
  }
  return res
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await request(path, init)
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
}

export async function download(path: string, filename: string) {
  const res = await request(path)
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// ---- tipos devolvidos pela API ----

export interface Account {
  id: string
  iban: string
  name: string
  kind: 'CURRENT' | 'SAVINGS'
  status: 'ACTIVE' | 'FROZEN'
  balance: number
  currency: string
}

export interface Me {
  username: string
  fullName: string
  totalBalance: number
  accounts: Account[]
}

export interface Movement {
  id: number
  bookedAt: string
  kind: string
  description: string
  counterparty: string | null
  amount: number
  balanceAfter: number
}

export interface MonthTotals {
  month: string
  moneyIn: number
  moneyOut: number
}

export type TransferStatus = 'COMPLETED' | 'PENDING_REVIEW' | 'REJECTED'

export interface Transfer {
  id: string
  sourceIban: string
  destinationIban: string
  beneficiaryName: string
  amount: number
  description: string
  status: TransferStatus
  reasons: { code: string; label: string }[]
  createdAt: string
  decidedAt: string | null
  decisionNote: string | null
}

export interface PayeeCheck {
  result: 'MATCH' | 'CLOSE_MATCH' | 'NO_MATCH' | 'NOT_AVAILABLE' | 'INVALID_IBAN'
  suggestedName: string | null
}

export interface Notification {
  id: string
  kind: 'SENT' | 'RECEIVED' | 'HELD' | 'REJECTED'
  title: string
  body: string
  createdAt: string
  readAt: string | null
}

export interface Inbox {
  unread: number
  items: Notification[]
}

export interface Overview {
  customers: number
  deposits: number
  transfersToday: number
  pendingReview: number
  ledgerBalanced: boolean
}

export interface AdminTransfer {
  transfer: Transfer
  customer: string
}

export interface AdminAccount {
  id: string
  iban: string
  name: string
  kind: string
  status: 'ACTIVE' | 'FROZEN'
  balance: number
  holder: string
}

export interface AuditEntry {
  id: number
  at: string
  actor: string
  action: string
  target: string | null
  details: string
}

export interface Reconciliation {
  balanced: boolean
  entries: number
  unbalancedEntries: number
  ledgerTotal: number
  mismatchedAccounts: { iban: string; storedBalance: number; ledgerBalance: number }[]
  checkedAt: string
}

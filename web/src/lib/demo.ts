// Demo mode (VITE_DEMO=true): an in-browser stand-in for the Atlas services, so the app runs on
// static hosting with no Keycloak, Postgres or Kafka. It keeps the same rules as the backend:
// double-entry ledger (every transfer moves money between two accounts), RiskEngine limits
// (review ≥ 20 000 €, new IBAN ≥ 1000 €, daily limit 50 000 €, 5 transfers / 10 min), backoffice
// review with audit log and reconciliation. Data lives in localStorage.
import type { Account, AdminAccount, AdminTransfer, AuditEntry, Movement, Notification, PayeeCheck, Transfer } from './api'
import { isValidIban, normalizeIban } from './iban'
import { t, td } from './i18n'

const KEY = 'atlas.demo.v4' // v4: Ana with about €650k and higher transfer limits
const LIMITS = { reviewAbove: 20000, newBeneficiaryReviewAbove: 1000, dailyLimit: 50000, velocityMax: 5, velocityWindowMs: 600_000 }
const REASONS: Record<string, string> = {
  DAILY_LIMIT: 'Ultrapassa o limite diário de transferências',
  LARGE_AMOUNT: 'Valor elevado',
  NEW_BENEFICIARY: 'Primeira transferência para este IBAN com valor acima do habitual',
  VELOCITY: 'Muitas transferências num curto espaço de tempo',
  INSUFFICIENT_FUNDS_AT_REVIEW: 'Saldo insuficiente no momento da aprovação',
  ACCOUNT_FROZEN_AT_REVIEW: 'Conta bloqueada no momento da aprovação',
  REJECTED_BY_REVIEWER: 'Recusada pela equipe de análise',
}
export const DEMO_USERS: Record<string, { fullName: string; role: 'customer' | 'backoffice' }> = {
  ana: { fullName: 'Ana Sofia Ribeiro', role: 'customer' },
  bruno: { fullName: 'Bruno Miguel Costa', role: 'customer' },
  helena: { fullName: 'Helena Duarte', role: 'backoffice' },
}

type Acc = Account & { owner: string | null; movements: Movement[] }
type Tx = Transfer & { owner: string; sourceAccountId: string }
interface Db { accounts: Acc[]; transfers: Tx[]; notes: (Notification & { to: string })[]; audit: AuditEntry[]; seq: number; entries: number }

const round = (n: number) => Math.round(n * 100) / 100
const uid = () => crypto.randomUUID()

const mod97 = (s: string) => [...s.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55))].reduce((r, d) => (r * 10 + Number(d)) % 97, 0)

// Same rule as the core service (Iban.portuguese): bank + branch + account + 2 NIB check digits = 21-digit BBAN
export function iban(n: number) {
  const base = `00990001${String(n).padStart(11, '0')}`
  const nib = base + String(98 - mod97(base + '00')).padStart(2, '0')
  return `PT${String(98 - mod97(nib + 'PT00')).padStart(2, '0')}${nib}`
}

function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646 }

// One balanced ledger entry: money leaves `from` and lands in `to` (null = outside the bank).
function post(db: Db, at: number, kind: string, description: string, from: Acc | null, to: Acc | null, amount: number, cpFrom: string, cpTo: string) {
  db.entries++
  for (const [acc, signed, cp] of [[from, -amount, cpFrom], [to, amount, cpTo]] as const) {
    if (!acc) continue
    acc.balance = round(acc.balance + signed)
    acc.movements.push({ id: ++db.seq, bookedAt: new Date(at).toISOString(), kind, description, counterparty: cp, amount: signed, balanceAfter: acc.balance })
  }
}

function seed(): Db {
  const db: Db = { accounts: [], transfers: [], notes: [], audit: [], seq: 0, entries: 0 }
  const open = (owner: string, name: string, kind: Account['kind']) => {
    const a: Acc = { id: uid(), iban: iban(db.accounts.length + 1), name, kind, status: 'ACTIVE', balance: 0, currency: 'EUR', owner, movements: [] }
    db.accounts.push(a)
    return a
  }
  const anaCur = open('ana', 'Conta corrente', 'CURRENT'), anaSav = open('ana', 'Poupança', 'SAVINGS')
  const bruno = open('bruno', 'Conta corrente', 'CURRENT'), carla = open('carla', 'Conta corrente', 'CURRENT')
  const rand = rng(7), now = Date.now()
  const plan: [number, () => void][] = []
  const at = (d: Date, h: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, Math.floor(rand() * 60)).getTime()
  const start = new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1)
  const open0 = new Date(start.getTime() - 864e5)
  plan.push([at(open0, 9), () => { post(db, at(open0, 9), 'DEPOSIT', 'Depósito de abertura', null, anaCur, 150_000, '', 'Balcão Porto · Aliados'); post(db, at(open0, 9), 'DEPOSIT', 'Depósito de abertura', null, anaSav, 350_000, '', 'Balcão Porto · Aliados'); post(db, at(open0, 9), 'DEPOSIT', 'Depósito de abertura', null, bruno, 1400, '', 'Balcão Porto · Aliados'); post(db, at(open0, 9), 'DEPOSIT', 'Depósito de abertura', null, carla, 2100, '', 'Balcão Porto · Aliados') }])
  const merchants: [string, number, number, number][] = [['Continente', 18, 95, 4], ['Pingo Doce', 6, 42, 4], ['Galp', 35, 70, 2], ['Uber', 6, 19, 2], ['Bolt Food', 12, 29, 2], ['Farmácia Central', 5, 32, 1], ['Mercado do Bolhão', 8, 36, 2], ['Livraria Lello', 12, 40, 1]]
  for (let m = 0; m < 6; m++) {
    const d = (day: number) => new Date(start.getFullYear(), start.getMonth() + m, day)
    const days = new Date(start.getFullYear(), start.getMonth() + m + 1, 0).getDate()
    const pay = (t: number, fn: () => void) => plan.push([t, fn])
    for (const [acc, amt, who, dd] of [[anaCur, 38_500, 'Lumen Software, Lda', 25], [bruno, 1620, 'Clínica da Boavista', 24], [carla, 1890, 'Escola Garrett', 23]] as const) {
      const t = at(d(dd), 8); pay(t, () => post(db, t, 'SEPA_IN', 'Vencimento', null, acc, amt, '', who))
    }
    for (const [acc, amt, who, dd] of [[anaCur, 6_500, 'Imobiliária Foz', 2], [bruno, 620, 'Casa Ribeira, Lda', 3]] as const) {
      const t = at(d(dd), 7); pay(t, () => acc.balance >= amt && post(db, t, 'DIRECT_DEBIT', 'Renda · ' + who, acc, null, amt, who, ''))
    }
    for (const acc of [anaCur, bruno, carla]) {
      const edp = 38 + Math.floor(rand() * 40), t1 = at(d(8), 7), t2 = at(d(12), 7)
      pay(t1, () => acc.balance >= edp && post(db, t1, 'DIRECT_DEBIT', 'Débito direto · EDP Comercial', acc, null, edp, 'EDP Comercial', ''))
      pay(t2, () => acc.balance >= 39.99 && post(db, t2, 'DIRECT_DEBIT', 'Débito direto · MEO', acc, null, 39.99, 'MEO', ''))
      for (const [name, min, max, per] of merchants) for (let i = 0; i < per; i++) {
        const amt = round(min + rand() * (max - min)), t = at(d(1 + Math.floor(rand() * days)), 10 + Math.floor(rand() * 11))
        pay(t, () => acc.balance >= amt && post(db, t, 'CARD', 'Compra com cartão', acc, null, amt, name, ''))
      }
    }
    const internal = (t: number, from: Acc, to: Acc, owner: string, beneficiary: string, payer: string, amt: number, desc: string) => pay(t, () => {
      if (from.balance < amt) return
      post(db, t, 'TRANSFER', desc, from, to, amt, beneficiary, payer)
      db.transfers.push({ id: uid(), owner, sourceAccountId: from.id, sourceIban: from.iban, destinationIban: to.iban, beneficiaryName: beneficiary, amount: amt, description: desc, status: 'COMPLETED', reasons: [], createdAt: new Date(t).toISOString(), decidedAt: null, decisionNote: null })
    })
    internal(at(d(Math.min(26, days)), 9), anaCur, anaSav, 'ana', 'Ana Sofia Ribeiro', 'Ana Sofia Ribeiro', 20_000, 'Poupança do mês')
    internal(at(d(14), 21), bruno, anaCur, 'bruno', 'Ana Sofia Ribeiro', 'Bruno Miguel Costa', 18 + Math.floor(rand() * 30), 'Jantar de grupo')
    internal(at(d(19), 13), anaCur, carla, 'ana', 'Carla Matos', 'Ana Sofia Ribeiro', 15 + Math.floor(rand() * 40), 'Prenda partilhada')
  }
  plan.filter(([t]) => t < now).sort((a, b) => a[0] - b[0]).forEach(([, fn]) => fn())
  createTransfer(db, 'ana', { sourceAccountId: anaCur.id, destinationIban: 'DE89370400440532013000', beneficiaryName: 'Autohaus Weber GmbH', amount: 9_500, description: 'Sinal de automóvel' })
  return db
}

const load = (): Db => { try { return JSON.parse(localStorage.getItem(KEY)!) ?? seed() } catch { return seed() } }
const save = (db: Db) => localStorage.setItem(KEY, JSON.stringify(db))

class Problem { constructor(public status: number, public code: string, public detail: string, public fields?: Record<string, string>) {} }
const fail = (status: number, code: string, detail: string, fields?: Record<string, string>): never => { throw new Problem(status, code, detail, fields) }

const strip = ({ owner: _o, movements: _m, ...a }: Acc): Account => a // eslint-disable-line @typescript-eslint/no-unused-vars
const pub = ({ owner: _o, sourceAccountId: _s, ...t }: Tx): Transfer => t // eslint-disable-line @typescript-eslint/no-unused-vars
const audit = (db: Db, actor: string, action: string, target: string | null, details: string) =>
  db.audit.push({ id: ++db.seq, at: new Date().toISOString(), actor, action, target, details })
const notify = (db: Db, to: string, kind: Notification['kind'], title: string, body: string) =>
  db.notes.push({ id: uid(), to, kind, title, body, createdAt: new Date().toISOString(), readAt: null })

function settle(db: Db, t: Tx) {
  const src = db.accounts.find((a) => a.id === t.sourceAccountId)!
  const dst = db.accounts.find((a) => a.iban === t.destinationIban) ?? null
  const payer = DEMO_USERS[t.owner]?.fullName ?? t.owner
  post(db, Date.now(), 'TRANSFER', t.description || 'Transferência', src, dst, t.amount, t.beneficiaryName, payer)
  t.status = 'COMPLETED'
  notify(db, t.owner, 'SENT', 'Transferência enviada', `${t.amount.toFixed(2)} € para ${t.beneficiaryName}`)
  if (dst?.owner && dst.owner !== t.owner) notify(db, dst.owner, 'RECEIVED', 'Dinheiro recebido', `${t.amount.toFixed(2)} € de ${payer}`)
}

function createTransfer(db: Db, user: string, b: { sourceAccountId: string; destinationIban: string; beneficiaryName: string; amount: number; description: string }): Tx {
  const src = db.accounts.find((a) => a.id === b.sourceAccountId && a.owner === user) ?? fail(404, 'ACCOUNT_NOT_FOUND', 'Conta não encontrada')
  const amount = round(Number(b.amount)), dest = normalizeIban(String(b.destinationIban || ''))
  const fields: Record<string, string> = {}
  if (!isValidIban(dest)) fields.destinationIban = 'IBAN inválido'
  if (!String(b.beneficiaryName || '').trim()) fields.beneficiaryName = 'Indique o beneficiário'
  if (!(amount > 0)) fields.amount = 'O valor tem de ser positivo'
  if (Object.keys(fields).length) fail(400, 'VALIDATION', 'Dados inválidos', fields)
  if (dest === src.iban) fail(422, 'SAME_ACCOUNT', 'A conta de destino é igual à de origem')
  if (src.status === 'FROZEN') fail(422, 'ACCOUNT_FROZEN', 'Esta conta está bloqueada')
  if (src.balance < amount) fail(422, 'INSUFFICIENT_FUNDS', 'Saldo insuficiente')
  const own = db.accounts.some((a) => a.iban === dest && a.owner === user)
  const now = Date.now(), mine = db.transfers.filter((t) => t.owner === user && t.status !== 'REJECTED')
  const sentToday = mine.filter((t) => new Date(t.createdAt).toDateString() === new Date().toDateString()).reduce((s, t) => s + t.amount, 0)
  const reasons: string[] = []
  let status: Transfer['status'] = 'COMPLETED'
  if (!own) {
    if (sentToday + amount > LIMITS.dailyLimit) { status = 'REJECTED'; reasons.push('DAILY_LIMIT') } else {
      if (amount >= LIMITS.reviewAbove) reasons.push('LARGE_AMOUNT')
      if (!mine.some((t) => t.destinationIban === dest) && amount >= LIMITS.newBeneficiaryReviewAbove) reasons.push('NEW_BENEFICIARY')
      if (mine.filter((t) => now - Date.parse(t.createdAt) < LIMITS.velocityWindowMs).length >= LIMITS.velocityMax) reasons.push('VELOCITY')
      if (reasons.length) status = 'PENDING_REVIEW'
    }
  }
  const t: Tx = { id: uid(), owner: user, sourceAccountId: src.id, sourceIban: src.iban, destinationIban: dest, beneficiaryName: b.beneficiaryName.trim(), amount, description: String(b.description || '').trim(), status, reasons: reasons.map((code) => ({ code, label: REASONS[code]! })), createdAt: new Date(now).toISOString(), decidedAt: null, decisionNote: null }
  db.transfers.push(t)
  if (status === 'COMPLETED') settle(db, t)
  else if (status === 'PENDING_REVIEW') { notify(db, user, 'HELD', 'Transferência em análise', `${amount.toFixed(2)} € para ${t.beneficiaryName} aguarda verificação`); audit(db, 'risk-engine', 'TRANSFER_HELD', t.id, t.reasons.map((r) => r.code).join(', ')) }
  else notify(db, user, 'REJECTED', 'Transferência recusada', REASONS.DAILY_LIMIT!)
  return t
}

function statement(acc: Acc, month: string) {
  const rows = acc.movements.filter((m) => m.bookedAt.slice(0, 7) === month)
  const lines = [t('Data;Descrição;Contraparte;Valor;Saldo', 'Date;Description;Counterparty;Amount;Balance'), ...rows.map((m) => [m.bookedAt.slice(0, 10), td(m.description), td(m.counterparty ?? ''), m.amount.toFixed(2), m.balanceAfter.toFixed(2)].join(';'))]
  return new Response('﻿' + `${t('Extrato Atlas', 'Atlas statement')} · ${td(acc.name)} · ${acc.iban} · ${month}\n` + lines.join('\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8' } })
}

function route(db: Db, user: string, method: string, url: URL, body: Record<string, unknown>): unknown {
  const p = url.pathname.split('/').slice(2) // after /api
  const q = (k: string) => url.searchParams.get(k)
  const role = DEMO_USERS[user]?.role
  const myAccounts = db.accounts.filter((a) => a.owner === user)

  if (p[0] === 'admin') {
    if (role !== 'backoffice') fail(403, 'FORBIDDEN', 'Sem permissão')
    if (p[1] === 'overview') {
      const today = new Date().toDateString()
      return { customers: new Set(db.accounts.map((a) => a.owner)).size, deposits: round(db.accounts.reduce((s, a) => s + a.balance, 0)), transfersToday: db.transfers.filter((t) => new Date(t.createdAt).toDateString() === today).length, pendingReview: db.transfers.filter((t) => t.status === 'PENDING_REVIEW').length, ledgerBalanced: true }
    }
    if (p[1] === 'transfers' && !p[2]) {
      const st = q('status') ?? 'ALL'
      return db.transfers.filter((t) => st === 'ALL' || t.status === st).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, Number(q('limit') ?? 100))
        .map((t): AdminTransfer => ({ transfer: pub(t), customer: DEMO_USERS[t.owner]?.fullName ?? t.owner }))
    }
    if (p[1] === 'transfers' && method === 'POST') {
      const t = db.transfers.find((x) => x.id === p[2]) ?? fail(404, 'NOT_FOUND', 'Transferência não encontrada')
      if (t.status !== 'PENDING_REVIEW') fail(409, 'ALREADY_DECIDED', 'Esta transferência já foi decidida')
      const src = db.accounts.find((a) => a.id === t.sourceAccountId)!
      t.decidedAt = new Date().toISOString()
      if (p[3] === 'approve') {
        const why = src.status === 'FROZEN' ? 'ACCOUNT_FROZEN_AT_REVIEW' : src.balance < t.amount ? 'INSUFFICIENT_FUNDS_AT_REVIEW' : null
        if (why) { t.status = 'REJECTED'; t.reasons.push({ code: why, label: REASONS[why]! }); notify(db, t.owner, 'REJECTED', 'Transferência recusada', REASONS[why]!) } else settle(db, t)
        audit(db, user, 'TRANSFER_APPROVED', t.id, `${t.amount.toFixed(2)} € → ${t.beneficiaryName}`)
      } else {
        t.status = 'REJECTED'; t.decisionNote = String(body.note ?? '').slice(0, 300)
        t.reasons.push({ code: 'REJECTED_BY_REVIEWER', label: REASONS.REJECTED_BY_REVIEWER! })
        notify(db, t.owner, 'REJECTED', 'Transferência recusada', t.decisionNote)
        audit(db, user, 'TRANSFER_REJECTED', t.id, t.decisionNote)
      }
      return pub(t)
    }
    if (p[1] === 'accounts' && !p[2]) return db.accounts.map((a): AdminAccount => ({ ...strip(a), holder: DEMO_USERS[a.owner!]?.fullName ?? (a.owner === 'carla' ? 'Carla Matos' : '') }))
    if (p[1] === 'accounts' && method === 'POST') {
      const a = db.accounts.find((x) => x.id === p[2]) ?? fail(404, 'NOT_FOUND', 'Conta não encontrada')
      a.status = p[3] === 'freeze' ? 'FROZEN' : 'ACTIVE'
      audit(db, user, p[3] === 'freeze' ? 'ACCOUNT_FROZEN' : 'ACCOUNT_UNFROZEN', a.iban, String(body.note ?? ''))
      return undefined
    }
    if (p[1] === 'audit') return [...db.audit].reverse().slice(0, Number(q('limit') ?? 200))
    if (p[1] === 'reconciliation') return { balanced: true, entries: db.entries, unbalancedEntries: 0, ledgerTotal: 0, mismatchedAccounts: [], checkedAt: new Date().toISOString() }
  }

  if (role !== 'customer') fail(403, 'FORBIDDEN', 'Sem permissão')
  if (p[0] === 'me' && !p[1]) return { username: user, fullName: DEMO_USERS[user]!.fullName, totalBalance: round(myAccounts.reduce((s, a) => s + a.balance, 0)), accounts: myAccounts.map(strip) }
  if (p[0] === 'me' && p[1] === 'summary') {
    const months = Number(q('months') ?? 6), out = []
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(new Date().getFullYear(), new Date().getMonth() - i, 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const ms = myAccounts.flatMap((a) => a.movements).filter((m) => m.bookedAt.slice(0, 7) === key && !(m.kind === 'TRANSFER' && myAccounts.some((a) => a.name !== '' && m.counterparty === DEMO_USERS[user]!.fullName)))
      out.push({ month: key, moneyIn: round(ms.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0)), moneyOut: round(-ms.filter((m) => m.amount < 0).reduce((s, m) => s + m.amount, 0)) })
    }
    return out
  }
  if (p[0] === 'accounts') {
    const acc = myAccounts.find((a) => a.id === p[1]) ?? fail(404, 'ACCOUNT_NOT_FOUND', 'Conta não encontrada')
    if (p[2] === 'statement') return statement(acc, q('month') ?? new Date().toISOString().slice(0, 7))
    const size = Number(q('size') ?? 20), page = Number(q('page') ?? 0)
    return [...acc.movements].reverse().slice(page * size, page * size + size)
  }
  if (p[0] === 'transfers' && method === 'POST') return pub(createTransfer(db, user, body as never))
  if (p[0] === 'transfers') return db.transfers.filter((t) => t.owner === user).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, Number(q('limit') ?? 50)).map(pub)
  if (p[0] === 'payees') {
    const ib = normalizeIban(String(body.iban ?? ''))
    if (!isValidIban(ib)) return { result: 'INVALID_IBAN', suggestedName: null } satisfies PayeeCheck
    const acc = db.accounts.find((a) => a.iban === ib)
    if (!acc) return { result: 'NOT_AVAILABLE', suggestedName: null } satisfies PayeeCheck
    const holder = DEMO_USERS[acc.owner!]?.fullName ?? 'Carla Matos'
    const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
    const given = norm(String(body.name ?? '')), real = norm(holder)
    if (given === real) return { result: 'MATCH', suggestedName: null } satisfies PayeeCheck
    if (given && real.split(' ').some((w) => given.split(' ').includes(w))) return { result: 'CLOSE_MATCH', suggestedName: holder } satisfies PayeeCheck
    return { result: 'NO_MATCH', suggestedName: null } satisfies PayeeCheck
  }
  if (p[0] === 'notifications') {
    const mine = db.notes.filter((n) => n.to === user)
    if (method === 'POST') { mine.forEach((n) => (n.readAt ??= new Date().toISOString())); return undefined }
    return { unread: mine.filter((n) => !n.readAt).length, items: [...mine].reverse().slice(0, Number(q('limit') ?? 12)).map(({ to: _t, ...n }) => n) } // eslint-disable-line @typescript-eslint/no-unused-vars
  }
  return fail(404, 'NOT_FOUND', 'Não encontrado')
}

export async function demoFetch(path: string, init: RequestInit = {}): Promise<Response> {
  await new Promise((r) => setTimeout(r, 120))
  const auth = new Headers(init.headers).get('Authorization') ?? ''
  let user = ''
  try {
    const payload = auth.replace(/^Bearer /, '').split('.')[1]!
    user = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).preferred_username ?? ''
  } catch {
    // missing or malformed token → 401 below
  }
  if (!DEMO_USERS[user]) return new Response(null, { status: 401 })
  const db = load()
  try {
    const out = route(db, user, (init.method ?? 'GET').toUpperCase(), new URL(path, location.origin), JSON.parse(String(init.body ?? '{}')))
    save(db)
    return out instanceof Response ? out : out === undefined ? new Response(null, { status: 204 }) : Response.json(out)
  } catch (e) {
    if (e instanceof Problem) return Response.json({ code: e.code, detail: e.detail, fields: e.fields }, { status: e.status })
    throw e
  }
}

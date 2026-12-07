import { useSyncExternalStore } from 'react'

// PT/EN sem biblioteca: o texto fica junto do componente, t('pt', 'en').
// A App subscreve useLang(), por isso mudar de idioma volta a desenhar toda a árvore.
export type Lang = 'pt' | 'en'

const KEY = 'atlas.lang'
const listeners = new Set<() => void>()

function initial(): Lang {
  const saved = localStorage.getItem(KEY)
  if (saved === 'pt' || saved === 'en') return saved
  return navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en'
}

let lang: Lang = initial()
document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en'

export const getLang = () => lang

export function setLang(next: Lang) {
  lang = next
  localStorage.setItem(KEY, next)
  document.documentElement.lang = next === 'pt' ? 'pt-BR' : 'en'
  listeners.forEach((l) => l())
}

export function useLang() {
  return useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => void listeners.delete(cb)
  }, getLang)
}

export const t = (pt: string, en: string) => (lang === 'pt' ? pt : en)
export const locale = () => (lang === 'pt' ? 'pt-BR' : 'en-GB')

// Dados de demonstração e respostas da API chegam em português; traduzidos só na hora de mostrar.
const DATA: Record<string, string> = {
  'Conta corrente': 'Current account',
  'Poupança': 'Savings',
  'Compra com cartão': 'Card purchase',
  'Vencimento': 'Salary',
  'Depósito de abertura': 'Opening deposit',
  'Poupança do mês': 'Monthly savings',
  'Jantar de grupo': 'Group dinner',
  'Prenda partilhada': 'Shared gift',
  'Sinal de automóvel': 'Car down payment',
  'Transferência': 'Transfer',
  'Balcão Porto · Aliados': 'Porto branch · Aliados',
  'Transferência enviada': 'Transfer sent',
  'Dinheiro recebido': 'Money received',
  'Transferência em análise': 'Transfer under review',
  'Transferência recusada': 'Transfer declined',
  'Ultrapassa o limite diário de transferências': 'Exceeds the daily transfer limit',
  'Saldo insuficiente no momento da aprovação': 'Insufficient balance at approval time',
  'Conta bloqueada no momento da aprovação': 'Account frozen at approval time',
}

const PATTERNS: [RegExp, string][] = [
  [/^(.+) € para (.+) aguarda verificação$/, '€$1 to $2 is awaiting review'],
  [/^(.+) € para (.+)$/, '€$1 to $2'],
  [/^(.+) € de (.+)$/, '€$1 from $2'],
  [/^Renda · (.+)$/, 'Rent · $1'],
  [/^Débito direto · (.+)$/, 'Direct debit · $1'],
]

/** Traduz um texto vindo dos dados; o que não conhece fica como está. */
export function td(text: string | null | undefined): string {
  if (!text || lang === 'pt') return text ?? ''
  if (DATA[text]) return DATA[text]
  for (const [re, en] of PATTERNS) if (re.test(text)) return text.replace(re, en)
  return text
}

const REASONS: Record<string, [string, string]> = {
  DAILY_LIMIT: ['Ultrapassa o limite diário de transferências', 'Exceeds the daily transfer limit'],
  LARGE_AMOUNT: ['Valor elevado', 'Large amount'],
  NEW_BENEFICIARY: ['Primeira transferência para este IBAN com valor acima do habitual', 'First transfer to this IBAN above the usual amount'],
  VELOCITY: ['Muitas transferências num curto espaço de tempo', 'Too many transfers in a short time'],
  INSUFFICIENT_FUNDS_AT_REVIEW: ['Saldo insuficiente no momento da aprovação', 'Insufficient balance at approval time'],
  ACCOUNT_FROZEN_AT_REVIEW: ['Conta bloqueada no momento da aprovação', 'Account frozen at approval time'],
  REJECTED_BY_REVIEWER: ['Recusada pela equipe de análise', 'Declined by the review team'],
}

/** Motivo de risco pelo código; se o código for novo, usa o texto que veio da API. */
export const reason = (r: { code: string; label: string }) => {
  const pair = REASONS[r.code]
  return pair ? t(pair[0], pair[1]) : r.label
}

const ERRORS: Record<string, string> = {
  UNAUTHORIZED: 'Session expired',
  ACCOUNT_NOT_FOUND: 'Account not found',
  NOT_FOUND: 'Not found',
  VALIDATION: 'Invalid data',
  SAME_ACCOUNT: 'The destination account is the same as the source',
  ACCOUNT_FROZEN: 'This account is frozen',
  INSUFFICIENT_FUNDS: 'Insufficient balance',
  FORBIDDEN: 'Not allowed',
  ALREADY_DECIDED: 'This transfer has already been decided',
}

/** Mensagem de erro da API pelo código, no idioma atual. */
export const apiError = (code: string, detail: string) => (lang === 'en' && ERRORS[code]) || detail

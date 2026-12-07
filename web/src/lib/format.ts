import { locale } from './i18n'

const money = (opts: Intl.NumberFormatOptions) => (value: number) =>
  new Intl.NumberFormat(locale(), { style: 'currency', currency: 'EUR', ...opts }).format(value)

export const eur = money({})
export const eurSigned = money({ signDisplay: 'exceptZero' })
export const eurRound = money({ maximumFractionDigits: 0 })

export const day = (iso: string) =>
  new Date(iso).toLocaleDateString(locale(), { day: '2-digit', month: 'short', year: 'numeric' })

export const dayLong = (iso: string) =>
  new Date(iso).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export const monthShort = (yyyyMm: string) => {
  const [y, m] = yyyyMm.split('-').map(Number)
  return new Date(y!, m! - 1, 1).toLocaleDateString(locale(), { month: 'short' }).replace('.', '')
}

export const monthLong = (yyyyMm: string) => {
  const [y, m] = yyyyMm.split('-').map(Number)
  return new Date(y!, m! - 1, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
}

export const clock = (d: Date) =>
  d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

/** "PT50 0099 0001 ..." */
export const ibanGroups = (iban: string) => iban.replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?!$)/g, '$1 ')

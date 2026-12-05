const LOCALE = 'pt-BR'

const euro = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'EUR' })
const euroSigned = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'EUR', signDisplay: 'exceptZero' })
const euroCompact = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

export const eur = (value: number) => euro.format(value)
export const eurSigned = (value: number) => euroSigned.format(value)
export const eurRound = (value: number) => euroCompact.format(value)

export const day = (iso: string) =>
  new Date(iso).toLocaleDateString(LOCALE, { day: '2-digit', month: 'short', year: 'numeric' })

export const dayLong = (iso: string) =>
  new Date(iso).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export const monthShort = (yyyyMm: string) => {
  const [y, m] = yyyyMm.split('-').map(Number)
  return new Date(y!, m! - 1, 1).toLocaleDateString(LOCALE, { month: 'short' }).replace('.', '')
}

export const monthLong = (yyyyMm: string) => {
  const [y, m] = yyyyMm.split('-').map(Number)
  return new Date(y!, m! - 1, 1).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' })
}

export const clock = (d: Date) =>
  d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

/** "PT50 0099 0001 ..." */
export const ibanGroups = (iban: string) => iban.replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?!$)/g, '$1 ')

// Mesma validação que o servidor (ISO 13616, mod 97), para avisar antes de enviar.
const LENGTHS: Record<string, number> = {
  PT: 25, ES: 24, FR: 27, DE: 22, IT: 27, NL: 18, BE: 16, IE: 22, LU: 20, AT: 20, CH: 21, GB: 22,
}

export const normalizeIban = (raw: string) => raw.replace(/\s+/g, '').toUpperCase()

export function isValidIban(raw: string): boolean {
  const iban = normalizeIban(raw)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false
  const length = LENGTHS[iban.slice(0, 2)]
  if (!length || iban.length !== length) return false
  if (iban.startsWith('PT') && !/^\d{21}$/.test(iban.slice(4))) return false
  const rearranged = iban.slice(4) + iban.slice(0, 4)
  let remainder = 0
  for (const ch of rearranged) {
    const value = /\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 55
    remainder = value < 10 ? (remainder * 10 + value) % 97 : (remainder * 100 + value) % 97
  }
  return remainder === 1
}

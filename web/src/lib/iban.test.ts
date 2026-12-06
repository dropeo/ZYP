import { describe, expect, it } from 'vitest'
import { isValidIban, normalizeIban } from './iban'
import { ibanGroups } from './format'
import { iban as demoIban } from './demo'

describe('IBAN', () => {
  it.each([
    'PT50 0002 0123 1234 5678 9015 4',
    'pt50000201231234567890154',
    'DE89 3704 0044 0532 0130 00',
    'GB29 NWBK 6016 1331 9268 19',
  ])('aceita %s', (iban) => expect(isValidIban(iban)).toBe(true))

  it.each([
    'PT50 0002 0123 1234 5678 9015 5',
    'PT50 0002 0123 1234 5678 9015',
    'PT50 0002 0123 1234 5678 901A 4',
    'XX89 3704 0044 0532 0130 00',
    '',
  ])('recusa %s', (iban) => expect(isValidIban(iban)).toBe(false))

  it('normaliza e agrupa em blocos de quatro', () => {
    expect(normalizeIban(' pt50 0002 ')).toBe('PT500002')
    expect(ibanGroups('pt50000201231234567890154')).toBe('PT50 0002 0123 1234 5678 9015 4')
  })
})

describe('IBANs da demo', () => {
  it.each([1, 2, 3, 7, 42])('conta %i gera um IBAN português válido', (n) => {
    const generated = demoIban(n)
    expect(generated).toHaveLength(25)
    expect(isValidIban(generated)).toBe(true)
  })
})

import type { Movement } from '../lib/api'
import { dayLong, eur, eurSigned } from '../lib/format'
import { t, td } from '../lib/i18n'

const KIND_LABEL: Record<string, [string, string]> = {
  CARD: ['Cartão', 'Card'],
  TRANSFER: ['Transferência', 'Transfer'],
  SEPA_OUT: ['Transferência SEPA', 'SEPA transfer'],
  SEPA_IN: ['Transferência recebida', 'Incoming transfer'],
  DIRECT_DEBIT: ['Débito direto', 'Direct debit'],
  DEPOSIT: ['Depósito', 'Deposit'],
}

export function MovementList({ items, showBalance = false }: { items: Movement[]; showBalance?: boolean }) {
  if (!items.length) return <p className="muted empty">{t('Ainda não há movimentos.', 'No activity yet.')}</p>
  const groups = new Map<string, Movement[]>()
  for (const m of items) {
    const key = new Date(m.bookedAt).toDateString()
    groups.set(key, [...(groups.get(key) ?? []), m])
  }
  return (
    <div className="movements">
      {[...groups.values()].map((list) => (
        <section key={list[0]!.bookedAt}>
          <h4>{dayLong(list[0]!.bookedAt)}</h4>
          <ul>
            {list.map((m) => (
              <li key={m.id}>
                <span className={`kind kind-${m.kind.toLowerCase()}`} aria-hidden="true">
                  {(m.counterparty ?? m.description).slice(0, 1)}
                </span>
                <span className="what">
                  <strong>{td(m.counterparty ?? m.description)}</strong>
                  <span className="muted">
                    {KIND_LABEL[m.kind] ? t(...KIND_LABEL[m.kind]!) : m.kind}
                    {m.counterparty && m.description !== 'Compra com cartão' ? ` · ${td(m.description)}` : ''}
                  </span>
                </span>
                <span className="amounts">
                  <span className={m.amount > 0 ? 'credit' : 'debit'}>{eurSigned(m.amount)}</span>
                  {showBalance && <span className="muted small">{eur(m.balanceAfter)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

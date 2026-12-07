import { api, type Transfer } from '../lib/api'
import { dateTime, eur, ibanGroups } from '../lib/format'
import { useAsync } from '../lib/useAsync'
import { reason, t, td } from '../lib/i18n'

export const STATUS_LABEL = (s: Transfer['status']) =>
  ({ COMPLETED: t('Concluída', 'Completed'), PENDING_REVIEW: t('Em análise', 'Under review'), REJECTED: t('Recusada', 'Declined') })[s]

export function StatusPill({ status }: { status: Transfer['status'] }) {
  return <span className={`pill status-${status.toLowerCase()}`}>{STATUS_LABEL(status)}</span>
}

export function TransfersPage() {
  const transfers = useAsync(() => api<Transfer[]>('/api/transfers?limit=100'))
  return (
    <div className="page">
      <h1>{t('Histórico de transferências', 'Transfer history')}</h1>
      <section className="card">
        {!transfers.data && <div className="skeleton" style={{ height: 300 }} />}
        {transfers.data?.length === 0 && <p className="muted">{t('Ainda não fez transferências.', 'You have not made any transfers yet.')}</p>}
        {!!transfers.data?.length && (
          <table className="table stack">
            <thead>
              <tr>
                <th>{t('Data', 'Date')}</th>
                <th>{t('Beneficiário', 'Beneficiary')}</th>
                <th>{t('Descritivo', 'Reference')}</th>
                <th className="num">{t('Valor', 'Amount')}</th>
                <th>{t('Estado', 'Status')}</th>
              </tr>
            </thead>
            <tbody>
              {transfers.data.map((t) => (
                <tr key={t.id}>
                  <td>{dateTime(t.createdAt)}</td>
                  <td>
                    <strong>{t.beneficiaryName}</strong>
                    <div className="muted small mono">{ibanGroups(t.destinationIban)}</div>
                  </td>
                  <td>{td(t.description)}</td>
                  <td className="num">{eur(t.amount)}</td>
                  <td>
                    <StatusPill status={t.status} />
                    {t.reasons.length > 0 && t.status !== 'COMPLETED' && (
                      <div className="muted small">{t.reasons.map(reason).join(' · ')}</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

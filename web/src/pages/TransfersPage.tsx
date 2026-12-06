import { api, type Transfer } from '../lib/api'
import { dateTime, eur, ibanGroups } from '../lib/format'
import { useAsync } from '../lib/useAsync'

export const STATUS_LABEL: Record<Transfer['status'], string> = {
  COMPLETED: 'Concluída',
  PENDING_REVIEW: 'Em análise',
  REJECTED: 'Recusada',
}

export function StatusPill({ status }: { status: Transfer['status'] }) {
  return <span className={`pill status-${status.toLowerCase()}`}>{STATUS_LABEL[status]}</span>
}

export function TransfersPage() {
  const transfers = useAsync(() => api<Transfer[]>('/api/transfers?limit=100'))
  return (
    <div className="page">
      <h1>Histórico de transferências</h1>
      <section className="card">
        {!transfers.data && <div className="skeleton" style={{ height: 300 }} />}
        {transfers.data?.length === 0 && <p className="muted">Ainda não fez transferências.</p>}
        {!!transfers.data?.length && (
          <table className="table stack">
            <thead>
              <tr>
                <th>Data</th>
                <th>Beneficiário</th>
                <th>Descritivo</th>
                <th className="num">Valor</th>
                <th>Estado</th>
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
                  <td>{t.description}</td>
                  <td className="num">{eur(t.amount)}</td>
                  <td>
                    <StatusPill status={t.status} />
                    {t.reasons.length > 0 && t.status !== 'COMPLETED' && (
                      <div className="muted small">{t.reasons.map((r) => r.label).join(' · ')}</div>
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

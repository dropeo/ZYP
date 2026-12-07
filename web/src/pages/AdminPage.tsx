import { useState } from 'react'
import {
  api,
  ApiError,
  type AdminAccount,
  type AdminTransfer,
  type AuditEntry,
  type Overview,
  type Reconciliation,
} from '../lib/api'
import { dateTime, eur, ibanGroups } from '../lib/format'
import { useAsync } from '../lib/useAsync'
import { StatusPill } from './TransfersPage'
import { locale, reason, t as tr, td } from '../lib/i18n'

type Tab = 'review' | 'accounts' | 'audit' | 'ledger'

const ACTION_LABEL: Record<string, [string, string]> = {
  TRANSFER_CREATED: ['Transferência criada', 'Transfer created'],
  TRANSFER_HELD: ['Transferência retida', 'Transfer held'],
  TRANSFER_APPROVED: ['Transferência aprovada', 'Transfer approved'],
  TRANSFER_REJECTED: ['Transferência recusada', 'Transfer declined'],
  ACCOUNT_FROZEN: ['Conta bloqueada', 'Account frozen'],
  ACCOUNT_UNFROZEN: ['Conta desbloqueada', 'Account unfrozen'],
  STATEMENT_DOWNLOADED: ['Extrato descarregado', 'Statement downloaded'],
}

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('review')
  const overview = useAsync(() => api<Overview>('/api/admin/overview'))
  const o = overview.data

  return (
    <div className="page">
      <h1>{tr('Backoffice', 'Back office')}</h1>
      <section className="kpis">
        <div className="kpi"><span className="muted small">{tr('Clientes', 'Customers')}</span><strong>{o?.customers ?? '–'}</strong></div>
        <div className="kpi"><span className="muted small">{tr('Depósitos', 'Deposits')}</span><strong>{o ? eur(o.deposits) : '–'}</strong></div>
        <div className="kpi"><span className="muted small">{tr('Transferências hoje', 'Transfers today')}</span><strong>{o?.transfersToday ?? '–'}</strong></div>
        <div className={`kpi ${o?.pendingReview ? 'attention' : ''}`}>
          <span className="muted small">{tr('Em análise', 'Under review')}</span><strong data-testid="pending-count">{o?.pendingReview ?? '–'}</strong>
        </div>
        <div className={`kpi ${o ? (o.ledgerBalanced ? 'ok' : 'bad') : ''}`}>
          <span className="muted small">{tr('Razão', 'Ledger')}</span>
          <strong>{o ? (o.ledgerBalanced ? tr('✓ Equilibrado', '✓ Balanced') : tr('✕ Inconsistente', '✕ Inconsistent')) : '–'}</strong>
        </div>
      </section>

      <div className="tabs" role="tablist">
        {([
          ['review', tr('Fila de análise', 'Review queue')],
          ['accounts', tr('Contas', 'Accounts')],
          ['audit', tr('Auditoria', 'Audit log')],
          ['ledger', tr('Reconciliação', 'Reconciliation')],
        ] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'review' && <ReviewQueue onChange={overview.reload} />}
      {tab === 'accounts' && <Accounts />}
      {tab === 'audit' && <Audit />}
      {tab === 'ledger' && <Ledger />}
    </div>
  )
}

function ReviewQueue({ onChange }: { onChange: () => void }) {
  const queue = useAsync(() => api<AdminTransfer[]>('/api/admin/transfers?status=PENDING_REVIEW'))
  const recent = useAsync(() => api<AdminTransfer[]>('/api/admin/transfers?status=ALL&limit=15'))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const decide = async (id: string, action: 'approve' | 'reject') => {
    let body: string | undefined
    if (action === 'reject') {
      const note = window.prompt(tr('Motivo da recusa (fica registrado na auditoria):', 'Reason for declining (recorded in the audit log):'))
      if (!note?.trim()) return
      body = JSON.stringify({ note: note.trim() })
    }
    setBusy(id)
    setError(null)
    try {
      await api(`/api/admin/transfers/${id}/${action}`, { method: 'POST', body })
      queue.reload()
      recent.reload()
      onChange()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : tr('Erro ao decidir', 'Could not record the decision'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      {error && <div className="notice error" role="alert">{error}</div>}
      <section className="card">
        <h2>{tr('Aguardam decisão', 'Awaiting decision')}</h2>
        {queue.data?.length === 0 && <p className="muted">{tr('Nada para analisar.', 'Nothing to review.')}</p>}
        <ul className="queue">
          {queue.data?.map(({ transfer: t, customer }) => (
            <li key={t.id} data-testid="review-item">
              <div className="queue-main">
                <strong className="queue-amount">{eur(t.amount)}</strong>
                <span>
                  <b>{customer}</b> → {t.beneficiaryName}
                </span>
                <span className="muted small mono">{ibanGroups(t.sourceIban)} → {ibanGroups(t.destinationIban)}</span>
                <span className="muted small">“{td(t.description)}” · {dateTime(t.createdAt)}</span>
                <span className="reasons-inline">
                  {t.reasons.map((r) => <span key={r.code} className="pill warn">{reason(r)}</span>)}
                </span>
              </div>
              <div className="queue-actions">
                <button className="button" disabled={busy === t.id} onClick={() => decide(t.id, 'reject')}>{tr('Recusar', 'Decline')}</button>
                <button className="button primary" disabled={busy === t.id} onClick={() => decide(t.id, 'approve')}>{tr('Aprovar', 'Approve')}</button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>{tr('Atividade recente', 'Recent activity')}</h2>
        <table className="table">
          <thead>
            <tr><th>{tr('Data', 'Date')}</th><th>{tr('Cliente', 'Customer')}</th><th>{tr('Beneficiário', 'Beneficiary')}</th><th className="num">{tr('Valor', 'Amount')}</th><th>{tr('Estado', 'Status')}</th></tr>
          </thead>
          <tbody>
            {recent.data?.map(({ transfer: t, customer }) => (
              <tr key={t.id}>
                <td>{dateTime(t.createdAt)}</td>
                <td>{customer}</td>
                <td>{t.beneficiaryName}</td>
                <td className="num">{eur(t.amount)}</td>
                <td><StatusPill status={t.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  )
}

function Accounts() {
  const accounts = useAsync(() => api<AdminAccount[]>('/api/admin/accounts'))
  const toggle = async (a: AdminAccount) => {
    const freezing = a.status === 'ACTIVE'
    const note = window.prompt(freezing ? tr('Motivo do bloqueio:', 'Reason for freezing:') : tr('Motivo do desbloqueio:', 'Reason for unfreezing:'))
    if (note === null) return
    await api(`/api/admin/accounts/${a.id}/${freezing ? 'freeze' : 'unfreeze'}`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    })
    accounts.reload()
  }
  return (
    <section className="card">
      <table className="table">
        <thead>
          <tr><th>{tr('Titular', 'Holder')}</th><th>{tr('Conta', 'Account')}</th><th>IBAN</th><th className="num">{tr('Saldo', 'Balance')}</th><th>{tr('Estado', 'Status')}</th><th /></tr>
        </thead>
        <tbody>
          {accounts.data?.map((a) => (
            <tr key={a.id}>
              <td><strong>{a.holder}</strong></td>
              <td>{td(a.name)}</td>
              <td className="mono small">{ibanGroups(a.iban)}</td>
              <td className="num">{eur(a.balance)}</td>
              <td>{a.status === 'ACTIVE' ? <span className="pill ok">{tr('Ativa', 'Active')}</span> : <span className="pill bad">{tr('Bloqueada', 'Frozen')}</span>}</td>
              <td className="num">
                <button className="link-button" onClick={() => toggle(a)}>{a.status === 'ACTIVE' ? tr('Bloquear', 'Freeze') : tr('Desbloquear', 'Unfreeze')}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Audit() {
  const log = useAsync(() => api<AuditEntry[]>('/api/admin/audit?limit=200'))
  return (
    <section className="card">
      <p className="muted small">{tr('Registro só de escrita: a base de dados recusa alterações e remoções.', 'Append-only log: the database refuses updates and deletes.')}</p>
      <table className="table">
        <thead>
          <tr><th>{tr('Quando', 'When')}</th><th>{tr('Quem', 'Who')}</th><th>{tr('Ação', 'Action')}</th><th>{tr('Alvo', 'Target')}</th><th>{tr('Detalhes', 'Details')}</th></tr>
        </thead>
        <tbody>
          {log.data?.map((e) => (
            <tr key={e.id}>
              <td>{dateTime(e.at)}</td>
              <td>{e.actor}</td>
              <td>{ACTION_LABEL[e.action] ? tr(...ACTION_LABEL[e.action]!) : e.action}</td>
              <td className="mono small">{e.target}</td>
              <td className="mono small details">{e.details === '{}' ? '' : e.details}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Ledger() {
  const report = useAsync(() => api<Reconciliation>('/api/admin/reconciliation'))
  const r = report.data
  return (
    <section className="card">
      {r && (
        <>
          <div className={`notice ${r.balanced ? 'ok' : 'error'}`}>
            <strong>{r.balanced ? tr('✓ O razão está equilibrado', '✓ The ledger is balanced') : tr('✕ Foram encontradas inconsistências', '✕ Inconsistencies were found')}</strong>
            <span>{tr('Verificado às', 'Checked at')} {dateTime(r.checkedAt)}</span>
          </div>
          <dl className="summary">
            <dt>{tr('Lançamentos verificados', 'Entries checked')}</dt><dd>{r.entries.toLocaleString(locale())}</dd>
            <dt>{tr('Lançamentos que não somam zero', 'Entries that do not sum to zero')}</dt><dd>{r.unbalancedEntries}</dd>
            <dt>{tr('Soma de todos os movimentos', 'Sum of all movements')}</dt><dd>{eur(r.ledgerTotal)}</dd>
            <dt>{tr('Contas com saldo diferente dos movimentos', 'Accounts whose balance differs from their movements')}</dt><dd>{r.mismatchedAccounts.length}</dd>
          </dl>
        </>
      )}
      <p className="muted small">
        {tr('Confirma que o total que saiu das contas é igual ao total que entrou.', 'Confirms that the total that left the accounts equals the total that came in.')}
      </p>
      <button className="button" onClick={report.reload}>{tr('Verificar agora', 'Check now')}</button>
    </section>
  )
}

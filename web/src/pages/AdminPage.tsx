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

type Tab = 'review' | 'accounts' | 'audit' | 'ledger'

const ACTION_LABEL: Record<string, string> = {
  TRANSFER_CREATED: 'Transferência criada',
  TRANSFER_APPROVED: 'Transferência aprovada',
  TRANSFER_REJECTED: 'Transferência recusada',
  ACCOUNT_FROZEN: 'Conta bloqueada',
  ACCOUNT_UNFROZEN: 'Conta desbloqueada',
  STATEMENT_DOWNLOADED: 'Extrato descarregado',
}

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('review')
  const overview = useAsync(() => api<Overview>('/api/admin/overview'))
  const o = overview.data

  return (
    <div className="page">
      <h1>Backoffice</h1>
      <section className="kpis">
        <div className="kpi"><span className="muted small">Clientes</span><strong>{o?.customers ?? '–'}</strong></div>
        <div className="kpi"><span className="muted small">Depósitos</span><strong>{o ? eur(o.deposits) : '–'}</strong></div>
        <div className="kpi"><span className="muted small">Transferências hoje</span><strong>{o?.transfersToday ?? '–'}</strong></div>
        <div className={`kpi ${o?.pendingReview ? 'attention' : ''}`}>
          <span className="muted small">Em análise</span><strong data-testid="pending-count">{o?.pendingReview ?? '–'}</strong>
        </div>
        <div className={`kpi ${o ? (o.ledgerBalanced ? 'ok' : 'bad') : ''}`}>
          <span className="muted small">Razão</span>
          <strong>{o ? (o.ledgerBalanced ? '✓ Equilibrado' : '✕ Inconsistente') : '–'}</strong>
        </div>
      </section>

      <div className="tabs" role="tablist">
        {([
          ['review', 'Fila de análise'],
          ['accounts', 'Contas'],
          ['audit', 'Auditoria'],
          ['ledger', 'Reconciliação'],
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
      const note = window.prompt('Motivo da recusa (fica registado na auditoria):')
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
      setError(e instanceof ApiError ? e.message : 'Erro ao decidir')
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      {error && <div className="notice error" role="alert">{error}</div>}
      <section className="card">
        <h2>Aguardam decisão</h2>
        {queue.data?.length === 0 && <p className="muted">Nada para analisar.</p>}
        <ul className="queue">
          {queue.data?.map(({ transfer: t, customer }) => (
            <li key={t.id} data-testid="review-item">
              <div className="queue-main">
                <strong className="queue-amount">{eur(t.amount)}</strong>
                <span>
                  <b>{customer}</b> → {t.beneficiaryName}
                </span>
                <span className="muted small mono">{ibanGroups(t.sourceIban)} → {ibanGroups(t.destinationIban)}</span>
                <span className="muted small">“{t.description}” · {dateTime(t.createdAt)}</span>
                <span className="reasons-inline">
                  {t.reasons.map((r) => <span key={r.code} className="pill warn">{r.label}</span>)}
                </span>
              </div>
              <div className="queue-actions">
                <button className="button" disabled={busy === t.id} onClick={() => decide(t.id, 'reject')}>Recusar</button>
                <button className="button primary" disabled={busy === t.id} onClick={() => decide(t.id, 'approve')}>Aprovar</button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>Atividade recente</h2>
        <table className="table">
          <thead>
            <tr><th>Data</th><th>Cliente</th><th>Beneficiário</th><th className="num">Montante</th><th>Estado</th></tr>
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
    const note = window.prompt(freezing ? 'Motivo do bloqueio:' : 'Motivo do desbloqueio:')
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
          <tr><th>Titular</th><th>Conta</th><th>IBAN</th><th className="num">Saldo</th><th>Estado</th><th /></tr>
        </thead>
        <tbody>
          {accounts.data?.map((a) => (
            <tr key={a.id}>
              <td><strong>{a.holder}</strong></td>
              <td>{a.name}</td>
              <td className="mono small">{ibanGroups(a.iban)}</td>
              <td className="num">{eur(a.balance)}</td>
              <td>{a.status === 'ACTIVE' ? <span className="pill ok">Ativa</span> : <span className="pill bad">Bloqueada</span>}</td>
              <td className="num">
                <button className="link-button" onClick={() => toggle(a)}>{a.status === 'ACTIVE' ? 'Bloquear' : 'Desbloquear'}</button>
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
      <p className="muted small">Registo só de escrita: a base de dados recusa alterações e remoções.</p>
      <table className="table">
        <thead>
          <tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Alvo</th><th>Detalhes</th></tr>
        </thead>
        <tbody>
          {log.data?.map((e) => (
            <tr key={e.id}>
              <td>{dateTime(e.at)}</td>
              <td>{e.actor}</td>
              <td>{ACTION_LABEL[e.action] ?? e.action}</td>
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
            <strong>{r.balanced ? '✓ O razão está equilibrado' : '✕ Foram encontradas inconsistências'}</strong>
            <span>Verificado às {dateTime(r.checkedAt)}</span>
          </div>
          <dl className="summary">
            <dt>Lançamentos verificados</dt><dd>{r.entries.toLocaleString('pt-PT')}</dd>
            <dt>Lançamentos que não somam zero</dt><dd>{r.unbalancedEntries}</dd>
            <dt>Soma de todos os movimentos</dt><dd>{eur(r.ledgerTotal)}</dd>
            <dt>Contas com saldo diferente dos movimentos</dt><dd>{r.mismatchedAccounts.length}</dd>
          </dl>
        </>
      )}
      <p className="muted small">
        Cada transferência é registada em partidas dobradas: o que sai de uma conta entra noutra. A reconciliação
        confirma que nenhum dinheiro foi criado nem perdido. Corre também a cada minuto e alimenta um alerta no Prometheus.
      </p>
      <button className="button" onClick={report.reload}>Verificar agora</button>
    </section>
  )
}

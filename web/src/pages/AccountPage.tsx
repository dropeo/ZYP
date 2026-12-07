import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, download, type Me, type Movement } from '../lib/api'
import { eur, ibanGroups, monthLong } from '../lib/format'
import { useAsync } from '../lib/useAsync'
import { MovementList } from '../components/MovementList'
import { t, td } from '../lib/i18n'

const PAGE = 25

function lastMonths(n: number) {
  const now = new Date()
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
}

export function AccountPage({ me }: { me: Me }) {
  const { id } = useParams()
  const account = me.accounts.find((a) => a.id === id)
  const [page, setPage] = useState(0)
  const [copied, setCopied] = useState(false)
  const months = lastMonths(6)
  const [month, setMonth] = useState(months[0]!)
  const movements = useAsync(
    () => api<Movement[]>(`/api/accounts/${id}/movements?page=${page}&size=${PAGE}`),
    [id, page],
  )

  if (!account) {
    return (
      <div className="page">
        <p>{t('Conta não encontrada.', 'Account not found.')}</p>
        <Link to="/">{t('Voltar ao início', 'Back to home')}</Link>
      </div>
    )
  }

  const copy = async () => {
    await navigator.clipboard.writeText(account.iban)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="page">
      <Link to="/" className="back">← {t('Início', 'Home')}</Link>
      <section className="account-head card">
        <div>
          <p className="eyebrow">{td(account.name)}</p>
          <p className="hero-amount">{eur(account.balance)}</p>
          <button className="iban" onClick={copy} title={t('Copiar IBAN', 'Copy IBAN')}>
            {ibanGroups(account.iban)} <span className="muted small">{copied ? t('copiado ✓', 'copied ✓') : t('copiar', 'copy')}</span>
          </button>
        </div>
        <div className="statement">
          <label htmlFor="month" className="muted small">{t('Extrato mensal', 'Monthly statement')}</label>
          <div className="row">
            <select id="month" value={month} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => (
                <option key={m} value={m}>{monthLong(m)}</option>
              ))}
            </select>
            <button
              className="button"
              onClick={() => download(`/api/accounts/${account.id}/statement?month=${month}`, `${t('extrato', 'statement')}-atlas-${month}.pdf`)}
            >
              {t('Descarregar PDF', 'Download PDF')}
            </button>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>{t('Movimentos', 'Activity')}</h2>
        {movements.data ? <MovementList items={movements.data} showBalance /> : <div className="skeleton" style={{ height: 400 }} />}
        <div className="pager">
          <button className="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>{t('Mais recentes', 'Newer')}</button>
          <button className="button" disabled={(movements.data?.length ?? 0) < PAGE} onClick={() => setPage((p) => p + 1)}>
            {t('Mais antigos', 'Older')}
          </button>
        </div>
      </section>
    </div>
  )
}

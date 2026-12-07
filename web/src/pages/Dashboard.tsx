import { Link } from 'react-router'
import { api, type Me, type Movement, type MonthTotals } from '../lib/api'
import { eur, ibanGroups } from '../lib/format'
import { useAsync } from '../lib/useAsync'
import { t, td } from '../lib/i18n'
import { MonthlyChart } from '../components/MonthlyChart'
import { MovementList } from '../components/MovementList'

export function Dashboard({ me }: { me: Me }) {
  const main = me.accounts.find((a) => a.kind === 'CURRENT') ?? me.accounts[0]
  const summary = useAsync(() => api<MonthTotals[]>('/api/me/summary?months=6'))
  const recent = useAsync(
    () => (main ? api<Movement[]>(`/api/accounts/${main.id}/movements?size=8`) : Promise.resolve([])),
    [main?.id],
  )
  const thisMonth = summary.data?.at(-1)

  return (
    <div className="page">
      <section className="hero">
        <div>
          <p className="eyebrow">{t('Olá', 'Hello')}, {me.fullName.split(' ')[0]}</p>
          <p className="muted">{t('Saldo total', 'Total balance')}</p>
          <p className="hero-amount" data-testid="total-balance">{eur(me.totalBalance)}</p>
        </div>
        <div className="hero-actions">
          <Link className="button primary" to="/transferir">{t('Nova transferência', 'New transfer')}</Link>
        </div>
      </section>

      <section className="accounts">
        {me.accounts.map((a) => (
          <Link key={a.id} to={`/contas/${a.id}`} className={`account-card ${a.kind.toLowerCase()}`}>
            <span className="account-name">
              {td(a.name)}
              {a.status === 'FROZEN' && <span className="pill warn">{t('Bloqueada', 'Frozen')}</span>}
            </span>
            <span className="account-balance">{eur(a.balance)}</span>
            <span className="account-iban">{ibanGroups(a.iban)}</span>
          </Link>
        ))}
      </section>

      <div className="grid-2">
        <section className="card">
          <header className="card-head">
            <h2>{t('Entradas e saídas', 'Money in and out')}</h2>
            {thisMonth && (
              <span className="muted small">
                {t('Este mês', 'This month')}: <b className="credit">+{eur(thisMonth.moneyIn)}</b> · <b>−{eur(thisMonth.moneyOut)}</b>
              </span>
            )}
          </header>
          {summary.data ? <MonthlyChart data={summary.data} /> : <div className="skeleton" style={{ height: 240 }} />}
          <p className="muted small">{t('Transferências entre as suas contas não contam como entradas ou saídas.', 'Transfers between your own accounts do not count as money in or out.')}</p>
        </section>

        <section className="card">
          <header className="card-head">
            <h2>{t('Últimos movimentos', 'Recent activity')}</h2>
            {main && <Link to={`/contas/${main.id}`} className="small">{t('Ver todos', 'See all')}</Link>}
          </header>
          {recent.data ? <MovementList items={recent.data} /> : <div className="skeleton" style={{ height: 240 }} />}
        </section>
      </div>
    </div>
  )
}

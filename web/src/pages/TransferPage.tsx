import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, ApiError, type Me, type PayeeCheck, type Transfer } from '../lib/api'
import { eur, ibanGroups } from '../lib/format'
import { isValidIban, normalizeIban } from '../lib/iban'
import { useAsync } from '../lib/useAsync'
import { reason, t, td } from '../lib/i18n'

type Step = 'form' | 'review' | 'done'

interface Draft {
  sourceAccountId: string
  destinationIban: string
  beneficiaryName: string
  amount: string
  description: string
}

const PAYEE_MESSAGE = (r: PayeeCheck['result']) =>
  ({
    MATCH: t('O nome corresponde ao titular da conta.', 'The name matches the account holder.'),
    CLOSE_MATCH: t('O nome é parecido, mas não igual, ao do titular.', 'The name is close to, but not the same as, the holder’s.'),
    NO_MATCH: t('O nome não corresponde ao titular desta conta. Confirme os dados antes de continuar.', 'The name does not match the holder of this account. Check the details before you continue.'),
    NOT_AVAILABLE: t('Não é possível confirmar o nome do titular em contas de outros bancos.', 'The holder’s name cannot be confirmed for accounts at other banks.'),
    INVALID_IBAN: t('IBAN inválido.', 'Invalid IBAN.'),
  })[r]

// Ícones desenhados num só traço, no lugar de emoji (que muda de cara em cada aparelho)
const ICONS = {
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  x: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4M12 16.8v.2" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.2" /></>,
}

function Icon({ name, size = 16 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  )
}

export function TransferPage({ me, onDone }: { me: Me; onDone: () => void }) {
  const history = useAsync(() => api<Transfer[]>('/api/transfers?limit=50'))
  const [step, setStep] = useState<Step>('form')
  const [draft, setDraft] = useState<Draft>({
    sourceAccountId: me.accounts.find((a) => a.kind === 'CURRENT')?.id ?? me.accounts[0]?.id ?? '',
    destinationIban: '',
    beneficiaryName: '',
    amount: '',
    description: '',
  })
  const [payee, setPayee] = useState<PayeeCheck | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<Transfer | null>(null)
  const idempotencyKey = useRef<string>('')

  const source = me.accounts.find((a) => a.id === draft.sourceAccountId)
  const amount = Number(draft.amount.replace(',', '.'))

  const suggestions = useMemo(() => {
    const own = me.accounts
      .filter((a) => a.id !== draft.sourceAccountId)
      .map((a) => ({ iban: a.iban, name: me.fullName, label: `${td(a.name)} ${t('(sua)', '(yours)')}` }))
    const seen = new Set(own.map((o) => o.iban))
    const recent = (history.data ?? [])
      .filter((t) => {
        if (t.status !== 'COMPLETED' || seen.has(t.destinationIban)) return false
        seen.add(t.destinationIban)
        return true
      })
      .slice(0, 4)
      .map((t) => ({ iban: t.destinationIban, name: t.beneficiaryName, label: t.beneficiaryName }))
    return [...own, ...recent]
  }, [me, draft.sourceAccountId, history.data])

  const set = (key: keyof Draft) => (value: string) => {
    setDraft((d) => ({ ...d, [key]: value }))
    setFieldErrors((f) => ({ ...f, [key]: '' }))
    if (key === 'destinationIban' || key === 'beneficiaryName') setPayee(null)
  }

  const validate = () => {
    const errors: Record<string, string> = {}
    if (!isValidIban(draft.destinationIban)) errors.destinationIban = t('IBAN inválido', 'Invalid IBAN')
    if (source && normalizeIban(draft.destinationIban) === source.iban) errors.destinationIban = t('É a conta de origem', 'This is the source account')
    if (!draft.beneficiaryName.trim()) errors.beneficiaryName = t('Indique o nome do beneficiário', 'Enter the beneficiary’s name')
    if (!(amount > 0) || !/^\d+([.,]\d{1,2})?$/.test(draft.amount.trim())) errors.amount = t('Valor inválido', 'Invalid amount')
    else if (source && amount > source.balance) errors.amount = `${t('Saldo disponível', 'Available balance')}: ${eur(source.balance)}`
    if (!draft.description.trim()) errors.description = t('Indique um descritivo', 'Enter a reference')
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const toReview = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!validate()) return
    try {
      setPayee(
        await api<PayeeCheck>('/api/payees/verify', {
          method: 'POST',
          body: JSON.stringify({ iban: normalizeIban(draft.destinationIban), name: draft.beneficiaryName.trim() }),
        }),
      )
    } catch {
      setPayee(null)
    }
    idempotencyKey.current = crypto.randomUUID()
    setStep('review')
  }

  const confirm = async () => {
    setSending(true)
    setError(null)
    try {
      const transfer = await api<Transfer>('/api/transfers', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey.current },
        body: JSON.stringify({
          sourceAccountId: draft.sourceAccountId,
          destinationIban: normalizeIban(draft.destinationIban),
          beneficiaryName: draft.beneficiaryName.trim(),
          amount: Number(amount.toFixed(2)),
          description: draft.description.trim(),
        }),
      })
      setResult(transfer)
      setStep('done')
      onDone()
      setTimeout(() => window.dispatchEvent(new Event('atlas:refresh')), 1500)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('Não foi possível concluir a transferência', 'The transfer could not be completed'))
    } finally {
      setSending(false)
    }
  }

  const restart = () => {
    setDraft((d) => ({ ...d, destinationIban: '', beneficiaryName: '', amount: '', description: '' }))
    setPayee(null)
    setResult(null)
    setStep('form')
  }

  return (
    <div className="page narrow">
      <h1>{t('Transferir', 'Transfer')}</h1>
      <ol className="steps" aria-label={t('Passos', 'Steps')}>
        <li className={step === 'form' ? 'current' : 'past'}>{t('Dados', 'Details')}</li>
        <li className={step === 'review' ? 'current' : step === 'done' ? 'past' : ''}>{t('Confirmar', 'Confirm')}</li>
        <li className={step === 'done' ? 'current' : ''}>{t('Concluído', 'Done')}</li>
      </ol>

      {step === 'form' && (
        <form className="card form" onSubmit={toReview} noValidate>
          <label>
            {t('Conta de origem', 'From account')}
            <select value={draft.sourceAccountId} onChange={(e) => set('sourceAccountId')(e.target.value)}>
              {me.accounts.map((a) => (
                <option key={a.id} value={a.id} disabled={a.status !== 'ACTIVE'}>
                  {td(a.name)} · {eur(a.balance)}
                </option>
              ))}
            </select>
          </label>

          {suggestions.length > 0 && (
            <div className="chips" aria-label={t('Destinatários frequentes', 'Frequent recipients')}>
              {suggestions.map((s) => (
                <button
                  type="button"
                  key={s.iban}
                  className="chip"
                  onClick={() => {
                    set('destinationIban')(ibanGroups(s.iban))
                    set('beneficiaryName')(s.name)
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          <label>
            {t('IBAN do destinatário', 'Recipient IBAN')}
            <input
              name="iban"
              inputMode="text"
              autoComplete="off"
              placeholder="PT50 0000 0000 0000 0000 0000 0"
              value={draft.destinationIban}
              onChange={(e) => set('destinationIban')(ibanGroups(e.target.value).slice(0, 42))}
              aria-invalid={!!fieldErrors.destinationIban}
            />
            {fieldErrors.destinationIban && <span className="field-error">{fieldErrors.destinationIban}</span>}
          </label>
          <label>
            {t('Nome do beneficiário', 'Beneficiary name')}
            <input
              name="beneficiary"
              autoComplete="off"
              value={draft.beneficiaryName}
              maxLength={70}
              onChange={(e) => set('beneficiaryName')(e.target.value)}
              aria-invalid={!!fieldErrors.beneficiaryName}
            />
            {fieldErrors.beneficiaryName && <span className="field-error">{fieldErrors.beneficiaryName}</span>}
          </label>
          <div className="row">
            <label className="grow">
              {t('Valor (€)', 'Amount (€)')}
              <input
                name="amount"
                inputMode="decimal"
                placeholder="0,00"
                value={draft.amount}
                onChange={(e) => set('amount')(e.target.value.replace(/[^\d.,]/g, ''))}
                aria-invalid={!!fieldErrors.amount}
              />
              {fieldErrors.amount && <span className="field-error">{fieldErrors.amount}</span>}
            </label>
            <label className="grow-2">
              {t('Descritivo', 'Reference')}
              <input
                name="description"
                value={draft.description}
                maxLength={140}
                onChange={(e) => set('description')(e.target.value)}
                aria-invalid={!!fieldErrors.description}
              />
              {fieldErrors.description && <span className="field-error">{fieldErrors.description}</span>}
            </label>
          </div>
          <button className="button primary" type="submit">{t('Continuar', 'Continue')}</button>
        </form>
      )}

      {step === 'review' && (
        <section className="card">
          <dl className="summary">
            <dt>{t('De', 'From')}</dt>
            <dd>{td(source?.name)} · {source && ibanGroups(source.iban)}</dd>
            <dt>{t('Para', 'To')}</dt>
            <dd>
              <strong>{draft.beneficiaryName.trim()}</strong>
              <br />
              {ibanGroups(draft.destinationIban)}
            </dd>
            <dt>{t('Valor', 'Amount')}</dt>
            <dd className="big">{eur(amount)}</dd>
            <dt>{t('Descritivo', 'Reference')}</dt>
            <dd>{draft.description.trim()}</dd>
          </dl>

          {payee && (
            <div className={`notice payee-${payee.result.toLowerCase()}`} role="status">
              <strong className="notice-title">
                <Icon name={payee.result === 'MATCH' ? 'check' : payee.result === 'NO_MATCH' ? 'alert' : 'info'} />
                {t('Verificação do beneficiário', 'Payee check')}
              </strong>
              <span>{PAYEE_MESSAGE(payee.result)}</span>
              {payee.result === 'CLOSE_MATCH' && payee.suggestedName && (
                <button className="link-button" onClick={() => set('beneficiaryName')(payee.suggestedName!)}>
                  {t('Usar', 'Use')} “{payee.suggestedName}”
                </button>
              )}
            </div>
          )}

          {error && <div className="notice error" role="alert">{error}</div>}
          <div className="row end">
            <button className="button" onClick={() => setStep('form')} disabled={sending}>{t('Alterar', 'Edit')}</button>
            <button className="button primary" onClick={confirm} disabled={sending} data-testid="confirm-transfer">
              {sending ? t('Enviando…', 'Sending…') : `${t('Confirmar', 'Confirm')} ${eur(amount)}`}
            </button>
          </div>
        </section>
      )}

      {step === 'done' && result && (
        <section className={`card result result-${result.status.toLowerCase()}`} data-testid="transfer-result">
          <div className="result-icon" aria-hidden="true">
            <Icon name={result.status === 'COMPLETED' ? 'check' : result.status === 'PENDING_REVIEW' ? 'clock' : 'x'} size={26} />
          </div>
          <h2>
            {result.status === 'COMPLETED' && t('Transferência concluída', 'Transfer completed')}
            {result.status === 'PENDING_REVIEW' && t('Transferência em análise', 'Transfer under review')}
            {result.status === 'REJECTED' && t('Transferência não efetuada', 'Transfer not made')}
          </h2>
          <p>
            {eur(result.amount)} {t('para', 'to')} <strong>{result.beneficiaryName}</strong>
          </p>
          {result.status === 'PENDING_REVIEW' && (
            <p className="muted">{t('A equipe de segurança vai validar esta operação. O dinheiro só sai da conta depois da aprovação.', 'The security team will check this payment. The money only leaves the account once it is approved.')}</p>
          )}
          {result.reasons.length > 0 && (
            <ul className="reasons">
              {result.reasons.map((r) => <li key={r.code}>{reason(r)}</li>)}
            </ul>
          )}
          <div className="row center">
            <Link className="button" to="/">{t('Voltar ao início', 'Back to home')}</Link>
            <button className="button primary" onClick={restart}>{t('Nova transferência', 'New transfer')}</button>
          </div>
        </section>
      )}
    </div>
  )
}

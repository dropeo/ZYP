import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, ApiError, type Me, type PayeeCheck, type Transfer } from '../lib/api'
import { eur, ibanGroups } from '../lib/format'
import { isValidIban, normalizeIban } from '../lib/iban'
import { useAsync } from '../lib/useAsync'

type Step = 'form' | 'review' | 'done'

interface Draft {
  sourceAccountId: string
  destinationIban: string
  beneficiaryName: string
  amount: string
  description: string
}

const PAYEE_MESSAGE: Record<PayeeCheck['result'], string> = {
  MATCH: 'O nome corresponde ao titular da conta.',
  CLOSE_MATCH: 'O nome é parecido, mas não igual, ao do titular.',
  NO_MATCH: 'O nome não corresponde ao titular desta conta. Confirme os dados antes de continuar.',
  NOT_AVAILABLE: 'Não é possível confirmar o nome do titular em contas de outros bancos.',
  INVALID_IBAN: 'IBAN inválido.',
}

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
      .map((a) => ({ iban: a.iban, name: me.fullName, label: `${a.name} (sua)` }))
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
    if (!isValidIban(draft.destinationIban)) errors.destinationIban = 'IBAN inválido'
    if (source && normalizeIban(draft.destinationIban) === source.iban) errors.destinationIban = 'É a conta de origem'
    if (!draft.beneficiaryName.trim()) errors.beneficiaryName = 'Indique o nome do beneficiário'
    if (!(amount > 0) || !/^\d+([.,]\d{1,2})?$/.test(draft.amount.trim())) errors.amount = 'Valor inválido'
    else if (source && amount > source.balance) errors.amount = `Saldo disponível: ${eur(source.balance)}`
    if (!draft.description.trim()) errors.description = 'Indique um descritivo'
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
      setError(e instanceof ApiError ? e.message : 'Não foi possível concluir a transferência')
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
      <h1>Transferir</h1>
      <ol className="steps" aria-label="Passos">
        <li className={step === 'form' ? 'current' : 'past'}>Dados</li>
        <li className={step === 'review' ? 'current' : step === 'done' ? 'past' : ''}>Confirmar</li>
        <li className={step === 'done' ? 'current' : ''}>Concluído</li>
      </ol>

      {step === 'form' && (
        <form className="card form" onSubmit={toReview} noValidate>
          <label>
            Conta de origem
            <select value={draft.sourceAccountId} onChange={(e) => set('sourceAccountId')(e.target.value)}>
              {me.accounts.map((a) => (
                <option key={a.id} value={a.id} disabled={a.status !== 'ACTIVE'}>
                  {a.name} · {eur(a.balance)}
                </option>
              ))}
            </select>
          </label>

          {suggestions.length > 0 && (
            <div className="chips" aria-label="Destinatários frequentes">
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
            IBAN do destinatário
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
            Nome do beneficiário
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
              Valor (€)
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
              Descritivo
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
          <button className="button primary" type="submit">Continuar</button>
        </form>
      )}

      {step === 'review' && (
        <section className="card">
          <dl className="summary">
            <dt>De</dt>
            <dd>{source?.name} · {source && ibanGroups(source.iban)}</dd>
            <dt>Para</dt>
            <dd>
              <strong>{draft.beneficiaryName.trim()}</strong>
              <br />
              {ibanGroups(draft.destinationIban)}
            </dd>
            <dt>Valor</dt>
            <dd className="big">{eur(amount)}</dd>
            <dt>Descritivo</dt>
            <dd>{draft.description.trim()}</dd>
          </dl>

          {payee && (
            <div className={`notice payee-${payee.result.toLowerCase()}`} role="status">
              <strong className="notice-title">
                <Icon name={payee.result === 'MATCH' ? 'check' : payee.result === 'NO_MATCH' ? 'alert' : 'info'} />
                Verificação do beneficiário
              </strong>
              <span>{PAYEE_MESSAGE[payee.result]}</span>
              {payee.result === 'CLOSE_MATCH' && payee.suggestedName && (
                <button className="link-button" onClick={() => set('beneficiaryName')(payee.suggestedName!)}>
                  Usar “{payee.suggestedName}”
                </button>
              )}
            </div>
          )}

          {error && <div className="notice error" role="alert">{error}</div>}
          <div className="row end">
            <button className="button" onClick={() => setStep('form')} disabled={sending}>Alterar</button>
            <button className="button primary" onClick={confirm} disabled={sending} data-testid="confirm-transfer">
              {sending ? 'Enviando…' : `Confirmar ${eur(amount)}`}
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
            {result.status === 'COMPLETED' && 'Transferência concluída'}
            {result.status === 'PENDING_REVIEW' && 'Transferência em análise'}
            {result.status === 'REJECTED' && 'Transferência não efetuada'}
          </h2>
          <p>
            {eur(result.amount)} para <strong>{result.beneficiaryName}</strong>
          </p>
          {result.status === 'PENDING_REVIEW' && (
            <p className="muted">A equipe de segurança vai validar esta operação. O dinheiro só sai da conta depois da aprovação.</p>
          )}
          {result.reasons.length > 0 && (
            <ul className="reasons">
              {result.reasons.map((r) => <li key={r.code}>{r.label}</li>)}
            </ul>
          )}
          <div className="row center">
            <Link className="button" to="/">Voltar ao início</Link>
            <button className="button primary" onClick={restart}>Nova transferência</button>
          </div>
        </section>
      )}
    </div>
  )
}

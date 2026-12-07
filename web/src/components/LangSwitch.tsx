import { setLang, t, useLang, type Lang } from '../lib/i18n'

/** PT | EN em texto, pequeno e discreto; a escolha fica guardada no browser. */
export function LangSwitch() {
  const lang = useLang()
  return (
    <div className="lang-switch" role="group" aria-label={t('Idioma', 'Language')}>
      {(['pt', 'en'] as Lang[]).map((l, i) => (
        <span key={l}>
          {i > 0 && <span className="lang-sep" aria-hidden="true">|</span>}
          <button type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)} title={l === 'pt' ? 'Português' : 'English'}>
            {l.toUpperCase()}
          </button>
        </span>
      ))}
    </div>
  )
}

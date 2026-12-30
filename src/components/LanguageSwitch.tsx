import { setLang, t, useLang, type Lang } from '../i18n'
import { track } from '../lib/analytics'

/** 「中文 / EN」 switch. The choice is a device UI preference (see i18n/index.ts). */
export function LanguageSwitch({ className = '' }: { className?: string }) {
  const lang = useLang()
  const choose = (next: Lang) => {
    if (next === lang) return
    setLang(next)
    track('lang-switch')
  }
  return (
    <div className={`lang-switch ${className}`.trim()} role="group" aria-label={t('langSwitchLabel')} data-testid="lang-switch">
      <button
        type="button"
        className={`lang-option${lang === 'zh' ? ' active' : ''}`}
        aria-pressed={lang === 'zh'}
        lang="zh-CN"
        data-testid="lang-zh"
        onClick={() => choose('zh')}
      >
        中文
      </button>
      <button
        type="button"
        className={`lang-option${lang === 'en' ? ' active' : ''}`}
        aria-pressed={lang === 'en'}
        lang="en"
        data-testid="lang-en"
        onClick={() => choose('en')}
      >
        EN
      </button>
    </div>
  )
}

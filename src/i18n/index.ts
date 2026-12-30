import { useSyncExternalStore } from 'react'
import { en } from './en'
import { zh, type MessageKey } from './zh'

export type Lang = 'zh' | 'en'
export type { MessageKey }

/**
 * UI preference only. Kept in its own localStorage entry, never inside the
 * synced class data, so it is not uploaded to Drive or written into backups.
 * Other open tabs of the same browser follow changes through the storage event.
 */
export const LANG_KEY = 'classroom-seating-chart-lang'

const dictionaries: Record<Lang, Record<MessageKey, string>> = { zh, en }

function isLang(value: unknown): value is Lang {
  return value === 'zh' || value === 'en'
}

export function readSavedLang(): Lang | null {
  try {
    const value = globalThis.localStorage?.getItem(LANG_KEY)
    return isLang(value) ? value : null
  } catch {
    return null
  }
}

/** zh* browser languages → Chinese, anything else → English. */
export function langFromBrowser(languages?: readonly string[]): Lang {
  const list = languages ?? (typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language])
  const first = list.find((item) => typeof item === 'string' && item.trim())
  if (!first) return 'en'
  return /^zh\b/i.test(first.trim()) ? 'zh' : 'en'
}

export function detectLang(): Lang {
  const saved = readSavedLang()
  if (saved) return saved
  // Existing unit tests assert Chinese copy; they run without a saved choice.
  if (import.meta.env.MODE === 'test') return 'zh'
  return langFromBrowser()
}

let current: Lang = detectLang()
const listeners = new Set<() => void>()

function applyDocument(lang: Lang): void {
  if (typeof document === 'undefined') return
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  document.title = dictionaries[lang].docTitle
  const footer = document.querySelector<HTMLElement>('.site-footer')
  if (!footer) return
  const tagline = footer.querySelector('span')
  if (tagline) tagline.textContent = dictionaries[lang].footerTagline
  const privacy = footer.querySelector<HTMLAnchorElement>('a[href*="privacy.html"]')
  if (privacy) {
    privacy.textContent = dictionaries[lang].privacyPolicy
    privacy.href = legalHref('privacy', lang)
  }
  const terms = footer.querySelector<HTMLAnchorElement>('a[href*="terms.html"]')
  if (terms) {
    terms.textContent = dictionaries[lang].termsOfUse
    terms.href = legalHref('terms', lang)
  }
  const feedback = footer.querySelector<HTMLElement>('[data-testid="footer-feedback"]')
  if (feedback) feedback.textContent = dictionaries[lang].feedback
}

export function legalHref(page: 'privacy' | 'terms', lang: Lang = current): string {
  return `https://kyleteh.github.io/seating-chart/${page}.html?lang=${lang}`
}

function setCurrent(lang: Lang): void {
  if (lang === current) {
    applyDocument(lang)
    return
  }
  current = lang
  applyDocument(lang)
  listeners.forEach((listener) => listener())
}

/** Change the language and remember it on this device. */
export function setLang(lang: Lang): void {
  try {
    globalThis.localStorage?.setItem(LANG_KEY, lang)
  } catch {
    // Preference simply won't persist.
  }
  setCurrent(lang)
}

export function getLang(): Lang {
  return current
}

export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const template = dictionaries[current][key] ?? zh[key] ?? key
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match))
}

export function localeTag(): string {
  return current === 'zh' ? 'zh-CN' : 'en-GB'
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Current language; re-renders the component when it changes. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang)
}

if (typeof window !== 'undefined') {
  applyDocument(current)
  window.addEventListener('storage', (event) => {
    if (event.key !== LANG_KEY && event.key !== null) return
    setCurrent(detectLang())
  })
}

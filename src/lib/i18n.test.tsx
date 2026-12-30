// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import App from '../App'
import { en } from '../i18n/en'
import { zh } from '../i18n/zh'
import { LANG_KEY, detectLang, langFromBrowser, setLang } from '../i18n'
import { HAS_USED_KEY } from './driveGuard'
import { createSampleClass } from './sample'

let root: Root | null = null
let host: HTMLDivElement | null = null

function mount() {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(<App />))
}

function unmount() {
  if (root) act(() => root!.unmount())
  host?.remove()
  root = null
  host = null
}

function click(selector: string) {
  const el = document.querySelector<HTMLElement>(selector)
  expect(el, selector).not.toBeNull()
  act(() => el!.click())
}

/** Sample class and student names are data, not UI text. */
function stripData(text: string): string {
  let out = text.replace(/＋/g, '+')
  for (const name of ['高一甲班', ...createSampleClass().students.map((student) => student.chineseName)]) out = out.split(name).join('')
  return out
}

const CJK = /[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/

/** Visible CJK text that is neither sample/user data nor the switch's own 中文 label. */
function cjkLeftovers(): string[] {
  const out: string[] = []
  const dataSelector = [
    '.cn', '.print-cn', '.print-meta-value', '.class-switcher-name', '.class-menu-label', '.holding-chip',
    '.rule-student-picks', '.inspector-students', '.lang-switch', '.student-item', '.prelogin-file',
  ].join(',')
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let node: Node | null
  while ((node = walker.nextNode())) {
    const el = node.parentElement
    if (!el || el.closest('script,style') || el.closest(dataSelector)) continue
    // Rule summaries list student names (user data) next to translated text.
    if (el.closest('.rule-group-item .muted, .inspector-rule .muted, .saves-head .muted')) continue
    const text = node.textContent ?? ''
    if (CJK.test(stripData(text))) out.push(text.trim())
  }
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]')) {
    if (el.closest('.lang-switch')) continue
    for (const attr of ['aria-label', 'title', 'placeholder']) {
      const value = el.getAttribute(attr)
      if (!value || !CJK.test(value)) continue
      // Seat tooltips contain conflict messages with student names.
      if (attr === 'title' && el.closest('.seat') && !/^[\u3400-\u9fff]/.test(value)) continue
      out.push(`${attr}=${value}`)
    }
  }
  for (const el of document.querySelectorAll<HTMLInputElement>('input, textarea')) {
    if (el.closest('.student-item, .meta-grid, .history-item')) continue
    if (CJK.test(el.value)) out.push(`value=${el.value}`)
  }
  return out
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem(HAS_USED_KEY, '1')
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
})

afterEach(() => {
  unmount()
  setLang('zh')
  vi.unstubAllGlobals()
})

describe('language dictionaries', () => {
  it('have exactly the same keys and no empty strings', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
    for (const [key, value] of Object.entries(en)) expect(value, key).not.toBe('')
    for (const [key, value] of Object.entries(zh)) expect(value, key).not.toBe('')
  })

  it('use the same placeholders in both languages', () => {
    const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    for (const key of Object.keys(zh) as Array<keyof typeof zh>) {
      for (const name of names(zh[key])) expect(names(en[key]), `${key} missing {${name}}`).toContain(name)
    }
  })

  it('have no Chinese text in the English dictionary except the Drive file name', () => {
    for (const [key, value] of Object.entries(en)) if (key !== 'langSwitchLabel') expect(CJK.test(value), `${key}: ${value}`).toBe(false)
  })
})

describe('language detection', () => {
  it('uses Chinese for zh* browser languages and English otherwise', () => {
    expect(langFromBrowser(['zh-CN'])).toBe('zh')
    expect(langFromBrowser(['zh-TW'])).toBe('zh')
    expect(langFromBrowser(['zh'])).toBe('zh')
    expect(langFromBrowser(['en-US'])).toBe('en')
    expect(langFromBrowser(['ms-MY'])).toBe('en')
    expect(langFromBrowser(['zhuang'])).toBe('en')
  })

  it('prefers a saved choice over the browser language', () => {
    localStorage.setItem(LANG_KEY, 'en')
    expect(detectLang()).toBe('en')
    localStorage.setItem(LANG_KEY, 'zh')
    expect(detectLang()).toBe('zh')
  })
})

describe('language switch', () => {
  it('switches visible text and sets html lang', () => {
    setLang('zh')
    mount()
    expect(document.querySelector('[data-testid=tab-roster]')!.textContent).toBe('名单')
    expect(document.documentElement.lang).toBe('zh-CN')
    click('[data-testid=lang-en]')
    expect(document.querySelector('[data-testid=tab-roster]')!.textContent).toBe('Roster')
    expect(document.querySelector('h1')!.textContent).toBe('Seating Chart Editor')
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem(LANG_KEY)).toBe('en')
    expect(document.querySelector('[data-testid=lang-en]')!.getAttribute('aria-pressed')).toBe('true')
    click('[data-testid=lang-zh]')
    expect(document.querySelector('[data-testid=tab-roster]')!.textContent).toBe('名单')
    expect(document.documentElement.lang).toBe('zh-CN')
  })

  it('keeps the choice after a reload and does not touch class data', () => {
    setLang('zh')
    mount()
    unmount()
    mount()
    const before = localStorage.getItem('classroom-seating-chart-v1')
    click('[data-testid=lang-en]')
    const stored = localStorage.getItem('classroom-seating-chart-v1')
    unmount()
    // Simulate a reload: the module reads the saved choice again.
    expect(detectLang()).toBe('en')
    mount()
    expect(document.querySelector('[data-testid=tab-chart]')!.textContent).toBe('Chart')
    expect(stored).toBe(before)
    expect(localStorage.getItem('classroom-seating-chart-v1')).toBe(stored)
    if (stored) expect(stored).not.toContain(LANG_KEY)
  })

  it('follows a language change made in another tab', () => {
    setLang('zh')
    mount()
    localStorage.setItem(LANG_KEY, 'en')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: LANG_KEY, newValue: 'en' }))
    })
    expect(document.querySelector('[data-testid=tab-chart]')!.textContent).toBe('Chart')
  })

  it('shows no Chinese UI text in English on the main screens and dialogs', () => {
    setLang('en')
    mount()
    const leftovers: Record<string, string[]> = {}
    const check = (name: string) => {
      const found = cjkLeftovers()
      if (found.length) leftovers[name] = found
    }
    check('chart')
    click('[data-testid=class-switcher]')
    check('class menu')
    click('[data-testid=new-class]')
    click('[data-testid=class-switcher]')
    click('[data-testid^=delete-class-]')
    expect(document.querySelector('[data-testid=delete-class-confirm]')).not.toBeNull()
    check('delete class dialog')
    click('[data-testid=delete-class-cancel]')
    click('.seat')
    check('student selected')
    click('[data-testid=conflict-count]')
    check('conflicts')
    for (const tab of ['roster', 'rules', 'layout', 'print']) {
      click(`[data-testid=tab-${tab}]`)
      check(tab)
    }
    click('[data-testid=print-mode-color]')
    click('[data-testid=print-region-cell]')
    check('print colour')
    click('[data-testid=tab-rules]')
    click('[data-testid=add-rule-must_not_adjacent]')
    check('rule form')
    click('[data-testid=tab-chart]')
    click('[data-testid=save-snapshot]')
    for (const action of ['overwrite', 'restore']) {
      click(`[data-testid^=${action}-]`)
      expect(document.querySelector('[data-testid=snapshot-confirm]')).not.toBeNull()
      check(`snapshot ${action}`)
      click('[data-testid=snapshot-confirm-no]')
    }
    const deleteSnapshot = [...document.querySelectorAll<HTMLElement>('[data-testid^=delete-]')].find(
      (el) => !el.dataset.testid!.startsWith('delete-class'),
    )
    act(() => deleteSnapshot!.click())
    check('snapshot delete')
    click('[data-testid=snapshot-confirm-no]')
    click('[data-testid=drive-sign-in]')
    expect(document.querySelector('[data-testid=drive-prelogin]')).not.toBeNull()
    check('drive pre-login')
    click('[data-testid=drive-prelogin-cancel]')
    expect(leftovers).toEqual({})
  })

  it('shows no Chinese UI text in English onboarding, and restore-sample logic still works', () => {
    localStorage.removeItem(HAS_USED_KEY)
    setLang('en')
    mount()
    expect(document.querySelector('[data-testid=drive-onboarding]')).not.toBeNull()
    expect(cjkLeftovers()).toEqual([])
    click('[data-testid=onboarding-drive]')
    expect(document.querySelector('[data-testid=drive-prelogin]')).not.toBeNull()
    expect(cjkLeftovers()).toEqual([])
    click('[data-testid=drive-prelogin-cancel]')
    click('[data-testid=onboarding-sample]')
    click('[data-testid=tab-roster]')
    expect(document.querySelector('[data-testid=restore-sample]')).not.toBeNull()
    click('[data-testid=restore-sample]')
    expect(document.querySelector('[data-testid=restore-sample-confirm]')!.textContent).toContain('Restore sample class')
    click('[data-testid=restore-sample-cancel]')
    click('[data-testid=class-switcher]')
    click('[data-testid=new-class]')
    click('[data-testid=tab-roster]')
    expect(document.querySelector('[data-testid=restore-sample]')).toBeNull()
  })
})

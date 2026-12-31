// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import App from '../App'
import { setLang, type Lang } from '../i18n'
import { detectConflicts, displayName } from './conflicts'
import { createLayout } from './geometry'
import { monitorDisplayName, studentNames } from './names'
import { createEmptyClass, sequentialAssignment } from './sample'
import { createDefaultStore, importStoreJson, loadStore, saveStore, STORAGE_KEY } from './storage'
import type { AppStore } from './types'
import { HAS_USED_KEY } from './driveGuard'

let root: Root | null = null
let host: HTMLDivElement | null = null

function fixture(showSecondary: boolean): AppStore {
  const project = createEmptyClass('Demo class')
  project.students = [
    { id: 'a', seatNumber: '01', chineseName: '测试甲', englishName: 'Alex Example' },
    { id: 'b', seatNumber: '02', chineseName: '测试乙', englishName: '' },
    { id: 'c', seatNumber: '03', chineseName: '', englishName: 'Casey Sample' },
    { id: 'd', seatNumber: '04', chineseName: '测试丁', englishName: 'Drew Demo' },
  ]
  project.layout = createLayout(3, 3, [])
  project.assignment = sequentialAssignment(project.students.slice(0, 3), 3, 3)
  project.monitor = '测试甲'
  project.showEnglish = showSecondary
  const store = createDefaultStore()
  store.activeClassId = project.id
  store.classes = [project]
  return store
}

function mount(store: AppStore, lang: Lang) {
  saveStore(store)
  setLang(lang)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(<App />))
}

function el(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector)
  expect(found, selector).not.toBeNull()
  return found!
}
function click(selector: string) {
  const target = el(selector)
  act(() => target.click())
}
function seat(id: string) {
  const node = el(`[data-testid=seat-${id}]`)
  return {
    primary: node.querySelector('.cn')?.textContent ?? '',
    secondary: node.querySelector('.en')
      ? [...node.querySelectorAll('.en .en-line')].map((line) => line.textContent).join(' ')
      : (node.querySelector('.seat-secondary')?.textContent ?? ''),
  }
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
  if (root) act(() => root!.unmount())
  host?.remove()
  root = null
  host = null
  setLang('zh')
  vi.unstubAllGlobals()
})

describe.each(['zh', 'en'] as const)('name display in %s', (lang) => {
  it('shows the primary name and toggles the secondary name in seats, staging and selection', () => {
    mount(fixture(false), lang)
    const toggle = () => el('[data-testid=toggle-english]')
    const primary = lang === 'en' ? 'Alex Example' : '测试甲'
    const secondary = lang === 'en' ? '测试甲' : 'Alex Example'

    expect(seat('r1c1')).toEqual({ primary, secondary: '' })
    expect(seat('r1c2').primary).toBe('测试乙')
    expect(seat('r1c3').primary).toBe('Casey Sample')
    expect(el('[data-testid=bench-d]').textContent).toContain(lang === 'en' ? 'Drew Demo' : '测试丁')
    expect(el('[data-testid=bench-d]').textContent).not.toContain(lang === 'en' ? '测试丁' : 'Drew Demo')

    if (lang === 'en') {
      expect(toggle().querySelector('.chart-action-full')!.textContent).toBe('Show Chinese names')
    } else {
      expect(toggle().querySelector('.chart-action-short')!.textContent).toBe('英文名')
    }
    expect(toggle().getAttribute('aria-label')).toBe(lang === 'en' ? 'Show Chinese names' : '显示英文名')

    click('[data-testid=toggle-english]')
    expect(seat('r1c1')).toEqual({ primary, secondary })
    expect(seat('r1c2')).toEqual({ primary: '测试乙', secondary: '' })
    expect(seat('r1c3')).toEqual({ primary: 'Casey Sample', secondary: '' })
    expect(toggle().getAttribute('aria-label')).toBe(lang === 'en' ? 'Hide Chinese names' : '隐藏英文名')
    if (lang === 'en') expect(toggle().querySelector('.chart-action-full')!.textContent).toBe('Hide Chinese names')
    if (lang === 'en') {
      expect(el('[data-testid=bench-d]').textContent).toContain('Drew Demo')
      expect(el('[data-testid=bench-d]').textContent).toContain('测试丁')
    } else {
      // Chinese staging keeps its original compact display.
      expect(el('[data-testid=bench-d]').textContent).toBe('04测试丁')
    }
    expect(loadStore().classes[0].showEnglish).toBe(true)

    click('[data-testid=seat-r1c1]')
    expect(el('[data-testid=selected-student-name]').textContent).toContain(primary)

    click('[data-testid=toggle-english]')
    expect(seat('r1c1')).toEqual({ primary, secondary: '' })
    expect(loadStore().classes[0].showEnglish).toBe(false)
  })

  it.each([false, true])('renders the same names in preview and export sheets (secondary: %s)', (show) => {
    mount(fixture(show), lang)
    click('[data-testid=tab-print]')
    const sheets = [...document.querySelectorAll<HTMLElement>('[data-testid=print-sheet]')]
    expect(sheets).toHaveLength(2)
    for (const sheet of sheets) {
      const cells = [...sheet.querySelectorAll<HTMLElement>('.print-cell')]
      const occupied = (n: string) => cells.find((cell) => cell.textContent?.includes(`(${n})`))!
      const first = occupied('01')
      if (lang === 'en') {
        const p = first.querySelector<HTMLElement>('.print-fit-primary')!
        expect(p.firstChild!.textContent!.trim()).toBe('Alex Example')
        const s = first.querySelector<HTMLElement>('.print-fit-secondary')
        if (show) {
          expect(s!.textContent).toBe('测试甲')
          expect(s!.style.fontSize).toMatch(/em$/)
          expect(parseFloat(s!.style.fontSize)).toBeLessThan(1)
        } else expect(s).toBeNull()
        expect(sheet.textContent).toContain('Monitor: Alex Example')
        expect(sheet.querySelector('.print-title-box')!.textContent).not.toMatch(/[\u4e00-\u9fff]/)
      } else {
        expect(first.querySelector('.print-cn')!.textContent).toBe('测试甲')
        expect([...first.querySelectorAll('.print-en .en-line')].map((line) => line.textContent).join(' ')).toBe(show ? 'Alex Example' : '')
        expect(sheet.textContent).toContain('测试甲')
      }
      expect(occupied('02').textContent).toContain('测试乙')
      expect(occupied('03').textContent).toContain('Casey Sample')
    }
  })

  it('uses the language for conflict messages and roster notices', () => {
    const store = fixture(false)
    const project = store.classes[0]
    project.rules = [{ id: 'rule', type: 'must_not_adjacent', studentIds: ['a', 'b'], includeDiagonal: true }]
    setLang(lang)
    const messages = detectConflicts(project).map((conflict) => conflict.message).join('\n')
    expect(messages).toContain(lang === 'en' ? 'Drew Demo' : '测试丁')
    expect(displayName(project.students[0])).toBe(lang === 'en' ? 'Alex Example' : '测试甲')
    mount(store, lang)
    click('[data-testid=tab-roster]')
    expect(document.body.textContent).toContain(lang === 'en' ? 'Drew Demo' : '测试丁')
    const inputs = [...document.querySelectorAll<HTMLInputElement>('.student-item input')].map((input) => input.value)
    expect(inputs).toContain('测试甲')
    expect(inputs).toContain('Alex Example')
  })
})

describe('name fallbacks and saved settings', () => {
  it('handles whitespace, identical names, missing names and custom monitors', () => {
    const students = fixture(true).classes[0].students
    const empty = { id: 'e', seatNumber: '05', chineseName: '  ', englishName: '' }
    expect(studentNames(empty, true, 'en').primary).toBe('05')
    expect(studentNames({ ...students[0], chineseName: 'Alex Example' }, true, 'en').secondary).toBe('')
    expect(studentNames({ ...students[0], englishName: ' ' }, true, 'en')).toMatchObject({ primary: '测试甲', secondary: '' })
    expect(monitorDisplayName('测试甲', students, 'en')).toBe('Alex Example')
    expect(monitorDisplayName('测试甲', students, 'zh')).toBe('测试甲')
    expect(monitorDisplayName('Custom leader', students, 'en')).toBe('Custom leader')
  })

  it('keeps both saved values when switching languages and importing backups', () => {
    for (const value of [false, true]) {
      const store = fixture(value)
      saveStore(store)
      const raw = localStorage.getItem(STORAGE_KEY)!
      expect(importStoreJson(raw).classes[0].showEnglish).toBe(value)
    }
    mount(fixture(true), 'en')
    click('[data-testid=lang-zh]')
    expect(seat('r1c1')).toEqual({ primary: '测试甲', secondary: 'Alex Example' })
    click('[data-testid=lang-en]')
    expect(seat('r1c1')).toEqual({ primary: 'Alex Example', secondary: '测试甲' })
    expect(loadStore().classes[0].showEnglish).toBe(true)
  })

  it('updates when another tab changes the saved setting', () => {
    mount(fixture(false), 'en')
    const remote = fixture(true)
    const old = localStorage.getItem(STORAGE_KEY)
    saveStore(remote)
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', {
        key: STORAGE_KEY, oldValue: old, newValue: localStorage.getItem(STORAGE_KEY), storageArea: localStorage,
      }))
    })
    expect(seat('r1c1')).toEqual({ primary: 'Alex Example', secondary: '测试甲' })
  })
})

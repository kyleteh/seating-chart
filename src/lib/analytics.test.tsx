// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://kyleteh.github.io/seating-chart/"}
import goatScript from './__fixtures__/goatcounter-count.js.txt?raw'
import indexHtmlSource from '../../index.html?raw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createSampleClass } from './sample'
import { DEFAULT_PRINT_STYLE } from './printStyle'
import { STORAGE_KEY } from './storage'
import type { AppStore } from './types'

const html2canvasMock = vi.hoisted(() => vi.fn())
vi.mock('html2canvas', () => ({ default: html2canvasMock }))

type TestGlobal = typeof globalThis & {
  jsdom: { reconfigure: (settings: { url: string }) => void }
  goatcounter?: { count: (vars: unknown) => void }
  IS_REACT_ACT_ENVIRONMENT?: boolean
}
const g = globalThis as TestGlobal

let root: Root | null
let container: HTMLDivElement
let sent: string[]
let insertedUrls: string[]
let authMode: 'success' | 'popup_closed'

function setUrl(url: string) {
  g.jsdom.reconfigure({ url })
}

async function settle() {
  for (let i = 0; i < 3; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5))
    })
  }
}

function scripts(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll<HTMLScriptElement>('script[data-goatcounter]'))
}

async function loadScript() {
  const script = scripts()[0]
  expect(script).toBeTruthy()
  await act(async () => {
    new Function(goatScript)()
    script.dispatchEvent(new Event('load'))
  })
}

function events(): string[] {
  return sent.map((url) => new URL(url).searchParams).filter((p) => p.get('e') === 'true').map((p) => p.get('p') ?? '')
}

function seed() {
  const project = createSampleClass()
  project.className = 'PrivateClassName'
  project.rules = []
  const store: AppStore = { version: 1, activeClassId: project.id, classes: [project], printStyle: structuredClone(DEFAULT_PRINT_STYLE) }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
}

async function mount() {
  const { default: App } = await import('../App')
  root = createRoot(container)
  await act(async () => root!.render(<StrictMode><App /></StrictMode>))
  await settle()
}

async function click(id: string) {
  const element = container.querySelector<HTMLElement>('[data-testid="' + id + '"]')
  if (!element) throw new Error('Missing element ' + id)
  await act(async () => element.click())
  await settle()
}

async function clickText(text: string) {
  const element = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === text)
  if (!element) throw new Error('Missing button ' + text)
  await act(async () => element.click())
  await settle()
}

beforeEach(() => {
  vi.resetModules()
  g.IS_REACT_ACT_ENVIRONMENT = true
  setUrl('https://kyleteh.github.io/seating-chart/')
  localStorage.clear()
  sessionStorage.clear()
  document.head.innerHTML = ''
  document.body.innerHTML = ''
  delete g.goatcounter
  root = null
  sent = []
  insertedUrls = []
  authMode = 'success'
  container = document.createElement('div')
  document.body.appendChild(container)
  Object.defineProperty(navigator, 'sendBeacon', {
    configurable: true,
    value: vi.fn((url: string) => {
      sent.push(url)
      return true
    }),
  })
  Object.defineProperty(document, 'referrer', {
    configurable: true,
    value: 'https://example.org/referrer?email=private@example.com#secret-referrer',
  })
  const append = document.head.appendChild.bind(document.head)
  vi.spyOn(document.head, 'appendChild').mockImplementation(<T extends Node>(node: T): T => {
    if (node instanceof HTMLScriptElement && node.hasAttribute('data-goatcounter')) {
      insertedUrls.push(window.location.href)
    }
    return append(node)
  })
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const url = new URL(input)
    if (url.pathname === '/drive/v3/files') return new Response(JSON.stringify({ files: [] }), { status: 200 })
    if (url.hostname === 'www.googleapis.com') {
      return new Response(JSON.stringify({ id: 'file-1' }), { status: 200 })
    }
    return new Response('{}', { status: 200 })
  }))
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: (config) => ({
          requestAccessToken: () => {
            if (authMode === 'popup_closed') config.error_callback?.({ type: 'popup_closed' })
            else config.callback({ access_token: 'private-google-token', expires_in: 3600 })
          },
        }),
        revoke: () => {},
      },
    },
  }
  seed()
})

afterEach(async () => {
  if (root) await act(async () => root?.unmount())
  const safari = await import('./safariAuth')
  safari.setRedirectNavigatorForTests(null)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  for (const script of scripts()) {
    script.dispatchEvent(new Event('error'))
  }
  delete g.goatcounter
})

describe('analytics in the app', () => {
  it('strips the Safari OAuth token and query before loading, and counts one visit and one redirect login', async () => {
    sessionStorage.setItem('classroom-seating-chart-oauth-state', JSON.stringify({ state: 'private-state', createdAt: Date.now() }))
    setUrl('https://kyleteh.github.io/seating-chart/index.html?student=PrivateStudent#access_token=private-redirect-token&expires_in=3600&state=private-state')
    await mount()

    expect(insertedUrls).toEqual(['https://kyleteh.github.io/seating-chart/index.html'])
    expect(scripts()).toHaveLength(1)
    expect(scripts()[0].src).toBe('https://gc.zgo.at/count.js')
    expect(scripts()[0].getAttribute('data-goatcounter')).toBe('https://seating-chart.goatcounter.com/count')
    expect(sessionStorage.getItem('classroom-seating-chart-drive-token')).toContain('private-redirect-token')

    await click('class-switcher')
    await click('new-class')
    expect(sent).toEqual([])
    await loadScript()

    const params = sent.map((url) => new URL(url).searchParams)
    expect(params.map((p) => p.get('p'))).toEqual(['/seating-chart/', 'login-success', 'class-create'])
    expect(params[0].get('e')).toBeNull()
    expect(params[0].get('r')).toBe('https://example.org/referrer')
    expect(params.every((p) => !p.has('q'))).toBe(true)
    const payload = sent.map(decodeURIComponent).join(" ")
    for (const secret of ['private-redirect-token', 'private-state', 'PrivateStudent', 'PrivateClassName', 'private@example.com', 'secret-referrer']) {
      expect(payload).not.toContain(secret)
    }
  })

  it('records a cancelled Safari login', async () => {
    sessionStorage.setItem('classroom-seating-chart-oauth-state', JSON.stringify({ state: 's1', createdAt: Date.now() }))
    setUrl('https://kyleteh.github.io/seating-chart/#error=access_denied&state=s1')
    await mount()
    await loadScript()
    expect(events()).toEqual(['login-fail'])
  })

  it('sends Safari login-start before navigating away', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
    const safari = await import('./safariAuth')
    const atNavigation: string[][] = []
    safari.setRedirectNavigatorForTests(() => atNavigation.push(events()))
    await mount()
    await loadScript()
    await click('drive-sign-in')
    expect(events()).toEqual([])
    await click('drive-prelogin-continue')
    expect(atNavigation).toEqual([['login-start']])
  })

  it('sends an early Safari login-start before navigating when the script is still loading', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15')
    const safari = await import('./safariAuth')
    const atNavigation: string[][] = []
    safari.setRedirectNavigatorForTests(() => atNavigation.push(events()))
    await mount()
    setUrl('https://kyleteh.github.io/seating-chart/?private=query')
    await click('drive-sign-in')
    await click('drive-prelogin-continue')
    expect(atNavigation).toEqual([['login-start']])
    expect(sent.join('')).not.toContain('private')
    await loadScript()
    expect(events()).toEqual(['login-start'])
  })

  it('records popup login cancellation and success, but not a restored session', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')
    await mount()
    await loadScript()
    authMode = 'popup_closed'
    await click('drive-sign-in')
    await click('drive-prelogin-continue')
    expect(events()).toEqual(['login-start', 'login-fail'])

    authMode = 'success'
    await click('drive-prelogin-continue')
    expect(events()).toEqual(['login-start', 'login-fail', 'login-start', 'login-success'])
    expect(decodeURIComponent(sent.join(''))).not.toContain('private-google-token')
  })

  it('records class, roster, seating, snapshot, and export actions without private content', async () => {
    vi.spyOn(window, 'print').mockImplementation(() => {})
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: async () => [], ready: Promise.resolve() },
    })
    URL.createObjectURL = vi.fn(() => 'blob:test')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const blob = new Blob(['image'], { type: 'image/png' })
    Object.defineProperty(blob, 'arrayBuffer', { value: async () => new ArrayBuffer(4) })
    html2canvasMock.mockResolvedValue({
      width: 100,
      height: 100,
      toBlob: (callback: (b: Blob) => void) => callback(blob),
    })

    const initial = JSON.parse(localStorage.getItem(STORAGE_KEY)!) as AppStore
    const project = initial.classes[0]
    project.rules = [{ id: 'desk', type: 'must_desk_mate', studentIds: [project.students[0].id, project.students[project.students.length - 1].id] }]
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial))

    await mount()
    await loadScript()
    await click('nudge')
    await click('reshuffle-unlocked')
    await click('save-snapshot')
    await click('print-chart')
    await click('export-pdf')
    await clickText('导出高清图片')
    await act(async () => { await new Promise((r) => setTimeout(r, 400)) })

    const input = container.querySelector<HTMLInputElement>('input[type="file"][accept=".csv,.txt,.xlsx"]')!
    const file = new File(['PrivatePupil'], 'PrivateStudentFile.csv', { type: 'text/csv' })
    Object.defineProperty(file, 'text', { value: async () => 'PrivatePupil' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle()
    await click('class-switcher')
    await click('new-class')

    expect(events()).toEqual(expect.arrayContaining([
      'random-seat', 'nudge', 'snapshot-save', 'export-print', 'export-pdf', 'export-png', 'roster-import', 'class-create',
    ]))
    expect(events()).toHaveLength(8)
    const payload = decodeURIComponent(sent.join(" "))
    expect(payload).not.toContain('PrivatePupil')
    expect(payload).not.toContain('PrivateStudentFile')
    expect(payload).not.toContain('PrivateClassName')
    expect(payload).not.toContain('陈予安')
  }, 15000)

  it('opens the feedback form from both links and records feedback-open', async () => {
    const footer = document.createElement('footer')
    const indexHtml = new DOMParser().parseFromString(indexHtmlSource, 'text/html')
    footer.append(document.importNode(indexHtml.querySelector('.site-footer')!, true))
    document.body.appendChild(footer)

    await mount()
    await loadScript()
    const analytics = await import('./analytics')
    const feedback = await import('./feedback')
    feedback.bindFooterFeedback()

    for (const id of ['feedback-open', 'footer-feedback']) {
      const link = document.querySelector<HTMLAnchorElement>('[data-testid="' + id + '"]')
      expect(link).toBeTruthy()
      expect(link!.textContent?.trim()).toBe('意见反馈')
      expect(link!.getAttribute('href')).toBe('https://docs.google.com/forms/d/e/1FAIpQLSetE1rMIntQ5RACrqFTygqP-JNIgqh7x7x5AoaoVQuluBkIiw/viewform')
      expect(link!.target).toBe('_blank')
      expect(link!.rel).toBe('noopener noreferrer')
      expect(link!.closest('.no-print')).toBeTruthy()

      link!.addEventListener('click', (event) => event.preventDefault(), { once: true })
      await act(async () => link!.click())
    }
    await settle()

    expect(events()).toEqual(['feedback-open', 'feedback-open'])
    expect(sent.join(' ')).not.toContain('PrivateClassName')
    analytics.track('feedback-open')
    expect(events()).toHaveLength(3)
  })

  it('does not load analytics outside the production host', async () => {
    setUrl('http://localhost:5173/seating-chart/?test=1')
    await mount()
    await click('class-switcher')
    await click('new-class')
    expect(scripts()).toHaveLength(0)
    expect(sent).toEqual([])
    expect(window.location.search).toBe('?test=1')

    const analytics = await import('./analytics')
    setUrl('https://kyleteh.github.io.example.com/seating-chart/')
    analytics.initAnalytics()
    expect(scripts()).toHaveLength(0)
  })

  it('keeps the app working when the analytics script is blocked', async () => {
    await mount()
    await click('class-switcher')
    await click('new-class')
    await act(async () => { scripts()[0].dispatchEvent(new Event('error')) })
    expect(scripts()).toHaveLength(0)
    await click('class-switcher')
    await click('new-class')
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!) as AppStore
    expect(stored.classes).toHaveLength(3)
    expect(sent).toEqual([])
  })
})

describe('analytics module', () => {
  it('waits for an unconsumed OAuth fragment to be removed', async () => {
    const analytics = await import('./analytics')
    setUrl('https://kyleteh.github.io/seating-chart/#access_token=private-token&state=s')
    analytics.initAnalytics()
    analytics.track('class-create')
    expect(scripts()).toHaveLength(0)
    expect(window.location.hash).toContain('private-token')

    window.history.replaceState(null, '', '/seating-chart/')
    analytics.initAnalytics()
    expect(scripts()).toHaveLength(1)
  })

  it('removes later query strings and rejects arbitrary event names', async () => {
    const analytics = await import('./analytics')
    analytics.initAnalytics()
    await loadScript()
    setUrl('https://kyleteh.github.io/seating-chart/?name=PrivateStudent#section')
    g.goatcounter!.count({ path: 'class-create', title: 'Class created', event: true })
    analytics.track('PrivateStudent' as Parameters<typeof analytics.track>[0])
    analytics.track('snapshot-save')
    const payload = decodeURIComponent(sent.join(" "))
    expect(payload).not.toContain('PrivateStudent')
    expect(payload).not.toContain('section')
    expect(events()).toEqual(['class-create', 'snapshot-save'])
  })

  it('swallows tracking errors', async () => {
    const analytics = await import('./analytics')
    analytics.initAnalytics()
    await loadScript()
    g.goatcounter!.count = () => { throw new Error('blocked') }
    expect(() => analytics.track('class-create')).not.toThrow()
    expect(() => analytics.trackRedirectLoginStart()).not.toThrow()
  })

  it('drops queued events after a loading timeout', async () => {
    vi.useFakeTimers()
    const analytics = await import('./analytics')
    analytics.initAnalytics()
    analytics.track('class-create')
    vi.advanceTimersByTime(15000)
    expect(scripts()).toHaveLength(0)
    analytics.track('nudge')
    expect(sent).toEqual([])
  })
})

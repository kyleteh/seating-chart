// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import App from '../App'
import { detectInAppBrowser } from './googleAuth'
import { DRIVE_TOKEN_KEY, OAUTH_STATE_KEY, beginRedirectLogin, setRedirectNavigatorForTests, consumeRedirectReturn, readDriveToken, storeDriveToken, usesRedirectLogin } from './safariAuth'
import { compareArchiveTimes, formatArchiveTime } from './archiveCompare'
import { buildCloudPayload, createDriveWriteQueue, openCloudArchive, type DriveHttpRequest } from './driveSync'
import { serializeBackup } from './backup'
import { DRIVE_META_KEY } from './driveGuard'
import { DRIVE_SESSION_KEY } from './driveConfig'
import { createEmptyClass } from './sample'
import { DEFAULT_PRINT_STYLE } from './printStyle'
import { STORAGE_KEY } from './storage'
import type { AppStore } from './types'

function makeStore(name: string): AppStore {
  const project = createEmptyClass(name)
  project.id = 'class_' + name
  return { version: 1, activeClassId: project.id, classes: [project], printStyle: structuredClone(DEFAULT_PRINT_STYLE) }
}

const T1 = new Date(2026, 11, 30, 8, 30).toISOString()
const T2 = new Date(2026, 11, 30, 8, 35).toISOString()
const T3 = new Date(2026, 11, 30, 8, 40).toISOString()

describe('archive time comparison', () => {
  it('formats the full date and describes which side is newer', () => {
    expect(formatArchiveTime(T1)).toBe('2026/12/30 08:30')
    expect(compareArchiveTimes(T1, T2)).toEqual({ result: 'other', summary: '云端存档较新，比本机晚 5 分钟' })
    expect(compareArchiveTimes(T3, T2).result).toBe('local')
    expect(compareArchiveTimes(T1, new Date(T1).toISOString()).result).toBe('equal')
  })

  it('handles missing and invalid timestamps', () => {
    for (const missing of [null, '', 'not a date']) {
      expect(formatArchiveTime(missing)).toBe('没有时间记录')
      expect(compareArchiveTimes(missing, T2).result).toBe('unknown')
      expect(compareArchiveTimes(T1, missing).result).toBe('unknown')
      expect(compareArchiveTimes(missing, missing).result).toBe('unknown')
    }
  })
})

let cloud: string | null
let requests: DriveHttpRequest[]
let prompts: string[]
let failList: boolean
let requireInteraction = false
let authBehavior: 'success' | 'popup_closed' | 'popup_failed_to_open' | 'hang' = 'success'
let initCount = 0
let root: Root | null
let container: HTMLDivElement

function setupGoogle() {
  requireInteraction = false
  authBehavior = 'success'
  initCount = 0
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: (config) => {
          initCount += 1
          return {
            requestAccessToken: (override) => {
              prompts.push(override?.prompt ?? '')
              if (authBehavior === 'hang') return
              if (authBehavior === 'popup_closed' || authBehavior === 'popup_failed_to_open') {
                config.error_callback?.({ type: authBehavior })
                return
              }
              config.callback(requireInteraction && !override?.prompt ? { error: 'interaction_required' } : { access_token: 'test-token' })
            },
          }
        },
        revoke: () => {},
      },
    },
  }
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  sessionStorage.clear()
  cloud = buildCloudPayload(makeStore('cloud'), T2).text
  requests = []
  prompts = []
  failList = false
  root = null
  container = document.createElement('div')
  document.body.appendChild(container)
  setupGoogle()
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const method = (init?.method ?? 'GET') as DriveHttpRequest['method']
    const body = typeof init?.body === 'string' ? init.body : undefined
    requests.push({ method, url: input, body })
    const url = new URL(input)
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })
    if (method === 'GET' && url.pathname === '/drive/v3/files') {
      if (failList) return json({}, 500)
      return json({ files: cloud === null ? [] : [{ id: 'file-1', appProperties: { kind: 'main-backup' } }] })
    }
    if (method === 'GET') return cloud === null ? json({}, 404) : new Response(cloud, { status: 200 })
    if (method === 'PATCH') {
      cloud = body ?? ''
      return json({})
    }
    if (method === 'POST') {
      const marker = body?.indexOf('{"kind":"seating-chart-backup"') ?? -1
      cloud = marker >= 0 ? (body ?? '').slice(marker).split('\r\n--')[0] : (body ?? '')
      return json({ id: 'file-1' })
    }
    return json({}, 500)
  }))
})

afterEach(async () => {
  if (root) await act(async () => root?.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function seed(options: { connected?: boolean; dirty?: boolean; localTime?: string; noToken?: boolean } = {}) {
  const time = options.localTime ?? T1
  localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore('local')))
  localStorage.setItem(DRIVE_META_KEY, JSON.stringify({ lastModifiedAt: time, lastExportedAt: options.dirty ? null : time }))
  if (options.connected) {
    localStorage.setItem(DRIVE_SESSION_KEY, JSON.stringify({ driveConnected: true, driveFileId: 'file-1' }))
    // A returning user in the same tab session still has a valid token.
    if (!options.noToken) storeDriveToken('session-token', 3600)
  }
}

async function settle() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
  }
}

async function mount() {
  root = createRoot(container)
  await act(async () => root?.render(<App />))
  await settle()
}

function el(id: string): HTMLElement {
  const found = container.querySelector<HTMLElement>(`[data-testid="${id}"]`)
  if (!found) throw new Error(`Missing element ${id}: ${container.textContent?.slice(0, 500)}`)
  return found
}

async function click(id: string) {
  await act(async () => el(id).click())
  await settle()
}

function localName(): string {
  return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as AppStore).classes[0].className
}

describe('reconnect explanation', () => {
  it('asks before reconnecting, without contacting Google on page load', async () => {
    requireInteraction = true
    seed({ connected: true, noToken: true })
    await mount()
    expect(prompts).toEqual([])
    expect(el('drive-reconnect')).toBeTruthy()
    expect(container.querySelector('[data-testid="drive-prelogin"]')).toBeNull()
    await click('drive-reconnect')
    expect(el('drive-prelogin')).toBeTruthy()
    expect(prompts).toEqual([])
    await click('drive-prelogin-cancel')
    expect(el('drive-reconnect')).toBeTruthy()
  })
})

async function importFile(text: string) {
  const input = el('backup-file') as HTMLInputElement
  const file = new File([text], 'backup.json', { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: async () => text })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}

describe('pre-login explanation', () => {
  it('returns to onboarding on cancel and starts Google sign-in synchronously on continue', async () => {
    await mount()
    await click('onboarding-drive')
    expect(el('drive-prelogin').textContent).toContain('连接 Google Drive 同步你的座位表')
    expect(el('drive-prelogin').textContent).toContain('kyleteh.github.io')
    expect(el('drive-prelogin').querySelector('a')?.getAttribute('href')).toBe('https://kyleteh.github.io/seating-chart/privacy.html?lang=zh')
    expect(prompts).toEqual([])

    await click('drive-prelogin-cancel')
    expect(el('drive-onboarding')).toBeTruthy()
    expect(prompts).toEqual([])

    await click('onboarding-drive')
    let promptsDuringClick: string[] = []
    await act(async () => {
      el('drive-prelogin-continue').click()
      promptsDuringClick = [...prompts]
    })
    await settle()
    expect(promptsDuringClick).toEqual(['select_account'])
    expect(prompts).toEqual(['select_account'])
    expect(container.querySelector('[data-testid="drive-onboarding"]')).toBeNull()
  })

  it('guards the sync strip and leaves silent returning-user refresh alone', async () => {
    seed()
    await mount()
    await click('drive-sign-in')
    expect(el('drive-prelogin')).toBeTruthy()
    expect(prompts).toEqual([])
    await click('drive-prelogin-cancel')
    expect(el('drive-sign-in')).toBeTruthy()
    await act(async () => root?.unmount())
    root = null

    seed({ connected: true, noToken: true })
    await mount()
    expect(prompts).toEqual([])
    expect(container.querySelector('[data-testid="drive-prelogin"]')).toBeNull()
    expect(el('drive-reconnect')).toBeTruthy()
  })
})

describe('sync conflicts and import comparison', () => {
  it.each([T1, T2, T3])('asks before replacing unsynced local edits (local time %s)', async (localTime) => {
    const result = await openCloudArchive({
      request: async (req) => {
        const url = new URL(req.url)
        if (url.pathname === '/drive/v3/files') return { status: 200, body: JSON.stringify({ files: [{ id: 'f', appProperties: { kind: 'main-backup' } }] }) }
        return { status: 200, body: cloud ?? '' }
      },
      local: { lastModifiedAt: localTime, lastExportedAt: null },
      payload: buildCloudPayload(makeStore('local'), localTime).text,
    })
    expect(result.kind).toBe('conflict')
  })

  it('silently loads newer cloud data for a clean returning user', async () => {
    seed({ connected: true })
    await mount()
    expect(container.querySelector('[data-testid="drive-conflict"]')).toBeNull()
    expect(container.querySelector('[data-testid="drive-prelogin"]')).toBeNull()
    expect(localName()).toBe('cloud')
    expect(JSON.parse(localStorage.getItem(DRIVE_META_KEY)!).lastModifiedAt).toBe(T2)
    expect(requests.some((r) => r.method !== 'GET')).toBe(false)
  })

  it('shows the cloud as primary and preserves local data until the user chooses', async () => {
    seed({ connected: true, dirty: true, localTime: T1 })
    await mount()
    const dialog = el('drive-conflict')
    expect(dialog.textContent).toContain('云端存档较新，比本机晚 5 分钟')
    expect(el('compare-local').textContent).toContain('2026/12/30 08:30')
    expect(el('compare-local').textContent).toContain('较旧')
    expect(el('compare-other').textContent).toContain('较新')
    expect(el('drive-use-cloud').classList.contains('primary')).toBe(true)
    expect(el('drive-keep-local').classList.contains('primary')).toBe(false)
    expect(el('drive-keep-local').textContent).not.toContain('本地最新')
    expect(localName()).toBe('local')
    expect(requests.some((r) => r.method !== 'GET')).toBe(false)

    await click('drive-use-cloud')
    expect(localName()).toBe('cloud')
  })

  it('makes the local choice primary when unsynced local data is newer', async () => {
    seed({ connected: true, dirty: true, localTime: T3 })
    await mount()
    expect(el('drive-keep-local').classList.contains('primary')).toBe(true)
    expect(el('drive-use-cloud').classList.contains('primary')).toBe(false)
    await click('drive-keep-local')
    expect(JSON.parse(cloud!).classes[0].className).toBe('local')
  })

  it('does not overwrite a cloud archive changed by another device during the session', async () => {
    seed({ connected: true })
    await mount()
    cloud = buildCloudPayload(makeStore('other-device'), new Date(Date.now() + 3600000).toISOString()).text
    await importFile(serializeBackup(makeStore('imported'), 'all', 'class_imported', new Date(T1)))
    expect(el('backup-confirm').textContent).toContain('导入的备份文件')
    expect(el('compare-local').textContent).toContain('较新')
    expect(el('compare-other').textContent).toContain('较旧')
    await click('backup-replace')
    await settle()
    expect(el('drive-conflict')).toBeTruthy()
    expect(JSON.parse(cloud).classes[0].className).toBe('other-device')
    expect(localName()).toBe('imported')
    expect(requests.some((r) => r.method === 'PATCH')).toBe(false)
  })

  it('loads a newer cloud archive on manual sync when local data is clean', async () => {
    seed({ connected: true })
    await mount()
    cloud = buildCloudPayload(makeStore('other-device'), T3).text
    await click('drive-sync-now')
    expect(localName()).toBe('other-device')
    expect(requests.some((r) => r.method === 'PATCH')).toBe(false)
  })

  it('rechecks the cloud on retry after the initial read failed', async () => {
    seed({ connected: true, dirty: true })
    failList = true
    await mount()
    expect(el('drive-sync-bar').dataset.phase).toBe('error')
    failList = false
    await click('drive-retry')
    expect(el('drive-conflict')).toBeTruthy()
    expect(requests.some((r) => r.method === 'PATCH')).toBe(false)
  })

  it('shows equal or missing imported file times without inventing a newer side', async () => {
    seed()
    await mount()
    await importFile(serializeBackup(makeStore('imported'), 'all', 'class_imported', new Date(T1)))
    expect(el('compare-local').textContent).toContain('时间相同')
    expect(el('compare-other').textContent).toContain('时间相同')
    await importFile(JSON.stringify(makeStore('legacy')))
    expect(el('compare-other').textContent).toContain('没有时间记录')
    expect(el('backup-confirm').textContent).toContain('无法判断哪一份较新')
    expect(el('backup-confirm').querySelectorAll('.archive-badge')).toHaveLength(0)
  })

  it('skips a queued write when the pre-write check blocks it', async () => {
    const request = vi.fn(async () => ({ status: 200, body: '{}' }))
    const queue = createDriveWriteQueue({
      request,
      getFileId: () => 'f',
      setFileId: () => {},
      getPayload: () => ({ text: '{}', modifiedAt: T1 }),
      checkBeforeWrite: async () => false,
    })
    await queue.noteEdit(true)
    expect(request).not.toHaveBeenCalled()
  })
})

describe('mobile Google login recovery', () => {
  it.each([
    ['popup_closed', '已关闭'],
    ['popup_failed_to_open', '阻止了 Google 登录窗口'],
  ] as const)('recovers from %s and allows retry', async (behavior, message) => {
    await mount()
    await click('onboarding-drive')
    authBehavior = behavior
    await click('drive-prelogin-continue')
    expect(el('drive-auth-error').textContent).toContain(message)
    expect(container.textContent).not.toContain('正在从 Drive 读取…')

    authBehavior = 'success'
    await click('drive-prelogin-continue')
    expect(el('drive-sync-bar').dataset.phase).toBe('synced')
    expect(container.querySelector('[data-testid="drive-onboarding"]')).toBeNull()
  })

  it('lets the user cancel a popup that never responds and returns to onboarding', async () => {
    await mount()
    await click('onboarding-drive')
    authBehavior = 'hang'
    await click('drive-prelogin-continue')
    expect(el('drive-auth-waiting')).toBeTruthy()
    await click('drive-auth-cancel')
    expect(el('drive-auth-error')).toBeTruthy()
    await click('drive-prelogin-cancel')
    expect(el('drive-onboarding')).toBeTruthy()
  })

  it('times out an unanswered login and ignores its late callback', async () => {
    seed()
    await mount()
    await click('drive-sign-in')
    authBehavior = 'hang'
    await click('drive-prelogin-continue')
    // Cancel through a separate click is covered above; use a fresh module for deterministic timeout testing.
    const { cancelDriveSignIn } = await import('./googleAuth')
    await act(async () => cancelDriveSignIn())
    await settle()
    await click('drive-prelogin-cancel')

    vi.resetModules()
    const fresh = await import('./googleAuth')
    let late: (() => void) | undefined
    let calls = 0
    window.google = {
      accounts: {
        oauth2: {
          initTokenClient: (config) => ({
            requestAccessToken: () => {
              calls += 1
              if (calls === 1) late = () => config.callback({ access_token: 'late' })
              else config.callback({ access_token: 'fresh' })
            },
          }),
        },
      },
    }
    vi.useFakeTimers()
    const first = fresh.requestDriveToken('select_account')
    await vi.advanceTimersByTimeAsync(180000)
    expect(await first).toEqual({ token: null, reason: 'timeout' })
    late?.()
    expect(await fresh.requestDriveToken('select_account')).toEqual({ token: 'fresh', expiresIn: 3600 })
  })

  it('preloads and initializes Google before the user opens the login dialog', async () => {
    vi.resetModules()
    const { default: FreshApp } = await import('../App')
    const freshAuth = await import('./googleAuth')
    initCount = 0
    seed()
    root = createRoot(container)
    await act(async () => root?.render(<FreshApp />))
    await settle()
    expect(initCount).toBe(1)
    expect(prompts).toEqual([])
    expect(await freshAuth.loadGoogleIdentity()).toBe(true)
  })

  it('does not open a delayed popup when Google has not loaded, and allows retry after loading', async () => {
    vi.resetModules()
    const fresh = await import('./googleAuth')
    const google = window.google
    delete window.google
    expect(await fresh.requestDriveToken('select_account')).toEqual({ token: null, reason: 'not_ready' })
    const script = document.querySelector<HTMLScriptElement>('script[data-gis="seating-chart"]')
    expect(script).toBeTruthy()
    window.google = google
    script!.dispatchEvent(new Event('load'))
    await Promise.resolve()
    expect(prompts).toEqual([])
    expect(await fresh.requestDriveToken('select_account')).toEqual({ token: 'test-token', expiresIn: 3600 })
    script?.remove()
  })

  it('detects in-app browsers without flagging normal mobile browsers', () => {
    for (const ua of [
      'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile MicroMessenger/8.0',
      'Mozilla/5.0 (Linux; Android 14) WhatsApp/2.24',
      'Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/450.0]',
      'Mozilla/5.0 (Linux; Android 14; Pixel; wv) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
    ]) expect(detectInAppBrowser(ua)).toBeTruthy()
    for (const ua of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
    ]) expect(detectInAppBrowser(ua)).toBeNull()
  })

  it('shows copy-link instructions in an in-app browser', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Android MicroMessenger/8.0')
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    seed()
    await mount()
    await click('drive-sign-in')
    expect(el('drive-inapp-browser').textContent).toContain('微信')
    await click('drive-copy-link')
    expect(writeText).toHaveBeenCalledWith(window.location.origin + window.location.pathname)
    expect(el('drive-copy-link').textContent).toBe('已复制链接')
    expect(prompts).toEqual([])
  })
})

describe('Safari redirect login and returning users', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
  const macSafari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
  const chromeMac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  const chromeAndroid = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
  const crios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1'

  it('uses redirect login on Safari and iOS browsers, and popups elsewhere', () => {
    expect(usesRedirectLogin({ userAgent: iphone, platform: 'iPhone', maxTouchPoints: 5 })).toBe(true)
    expect(usesRedirectLogin({ userAgent: crios, platform: 'iPhone', maxTouchPoints: 5 })).toBe(true)
    expect(usesRedirectLogin({ userAgent: macSafari, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(true)
    expect(usesRedirectLogin({ userAgent: macSafari, platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true)
    expect(usesRedirectLogin({ userAgent: chromeMac, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false)
    expect(usesRedirectLogin({ userAgent: chromeAndroid, platform: 'Linux armv8l', maxTouchPoints: 5 })).toBe(false)
  })

  it('builds the Google redirect URL and stores a random state', () => {
    let target = ''
    beginRedirectLogin((url) => { target = url })
    const url = new URL(target)
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(url.searchParams.get('response_type')).toBe('token')
    expect(url.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file')
    expect(url.searchParams.get('redirect_uri')).toBe('https://kyleteh.github.io/seating-chart/')
    expect(url.searchParams.get('client_id')).toBe('510038044970-m412d41ktj56klrb5etpvcoo2j0554ra.apps.googleusercontent.com')
    const saved = JSON.parse(sessionStorage.getItem(OAUTH_STATE_KEY)!) as { state: string }
    expect(saved.state.length).toBeGreaterThanOrEqual(32)
    expect(url.searchParams.get('state')).toBe(saved.state)
  })

  function setHash(hash: string) {
    window.history.replaceState(null, '', '/seating-chart/' + hash)
  }

  it('accepts a matching state, returns the token, and strips the fragment', () => {
    sessionStorage.setItem(OAUTH_STATE_KEY, JSON.stringify({ state: 'abc123', createdAt: Date.now() }))
    setHash('#access_token=tok-1&expires_in=3599&state=abc123&token_type=Bearer')
    expect(consumeRedirectReturn()).toEqual({ kind: 'token', token: 'tok-1', expiresIn: 3599 })
    expect(window.location.hash).toBe('')
    expect(sessionStorage.getItem(OAUTH_STATE_KEY)).toBeNull()
  })

  it('rejects a mismatched state and reports access_denied', () => {
    sessionStorage.setItem(OAUTH_STATE_KEY, JSON.stringify({ state: 'abc123', createdAt: Date.now() }))
    setHash('#access_token=tok-1&state=other')
    expect(consumeRedirectReturn().kind).toBe('state_mismatch')
    expect(window.location.hash).toBe('')

    sessionStorage.setItem(OAUTH_STATE_KEY, JSON.stringify({ state: 'abc123', createdAt: Date.now() }))
    setHash('#error=access_denied&state=abc123')
    expect(consumeRedirectReturn().kind).toBe('denied')
    expect(window.location.hash).toBe('')
  })

  it('reuses a stored token until it is close to expiry', () => {
    storeDriveToken('tok', 3600, 1_000_000)
    expect(readDriveToken(1_000_000)).toBe('tok')
    expect(readDriveToken(1_000_000 + 3600_000)).toBeNull()
    expect(sessionStorage.getItem(DRIVE_TOKEN_KEY)).toBeNull()
  })

  it('does not open Google on load for a returning connected user, and reconnects after the explanation', async () => {
    seed({ connected: true, noToken: true })
    await mount()
    expect(prompts).toEqual([])
    expect(el('drive-reconnect')).toBeTruthy()
    expect(el('drive-sync-bar').textContent).not.toContain('正在从 Drive 读取')
    await click('drive-reconnect')
    expect(el('drive-prelogin')).toBeTruthy()
    expect(prompts).toEqual([])
    await click('drive-prelogin-continue')
    expect(prompts).toEqual(['select_account'])
    expect(el('drive-sync-bar').dataset.phase).toBe('synced')
    expect(localName()).toBe('cloud')
  })

  it('reuses a valid session token to read Drive without opening Google', async () => {
    seed({ connected: true })
    storeDriveToken('saved-token', 3600)
    await mount()
    expect(prompts).toEqual([])
    expect(el('drive-sync-bar').dataset.phase).toBe('synced')
    expect(localName()).toBe('cloud')
  })

  it('continues Drive sync after Safari returns with a token', async () => {
    seed({ connected: true })
    sessionStorage.setItem(OAUTH_STATE_KEY, JSON.stringify({ state: 'state-ok', createdAt: Date.now() }))
    setHash('#access_token=redirect-token&expires_in=3600&state=state-ok')
    await mount()
    expect(window.location.hash).toBe('')
    expect(prompts).toEqual([])
    expect(el('drive-sync-bar').dataset.phase).toBe('synced')
    expect(localName()).toBe('cloud')
    expect(readDriveToken()).toBe('redirect-token')
  })

  it('shows a retry message when Safari returns access_denied', async () => {
    seed()
    sessionStorage.setItem(OAUTH_STATE_KEY, JSON.stringify({ state: 'state-ok', createdAt: Date.now() }))
    setHash('#error=access_denied&state=state-ok')
    await mount()
    expect(window.location.hash).toBe('')
    expect(el('drive-auth-notice').textContent).toContain('取消了 Google 登录')
    expect(prompts).toEqual([])
  })

  it('redirects Safari instead of opening a popup after the explanation', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(iphone)
    let target = ''
    const assign = vi.fn((url: string) => { target = url })
    setRedirectNavigatorForTests(assign)
    seed()
    await mount()
    await click('drive-sign-in')
    expect(el('drive-prelogin')).toBeTruthy()
    await click('drive-prelogin-continue')
    expect(prompts).toEqual([])
    expect(assign).toHaveBeenCalledTimes(1)
    setRedirectNavigatorForTests(null)
    const url = new URL(target)
    expect(url.searchParams.get('redirect_uri')).toBe('https://kyleteh.github.io/seating-chart/')
    expect(url.searchParams.get('response_type')).toBe('token')
  })
})

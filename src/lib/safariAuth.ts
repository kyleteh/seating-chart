import { DRIVE_SCOPE, GOOGLE_CLIENT_ID } from './driveConfig'

export const OAUTH_REDIRECT_URI = 'https://kyleteh.github.io/seating-chart/'
export const OAUTH_STATE_KEY = 'classroom-seating-chart-oauth-state'
export const DRIVE_TOKEN_KEY = 'classroom-seating-chart-drive-token'
const STATE_MAX_AGE_MS = 30 * 60 * 1000
const EXPIRY_SKEW_MS = 60 * 1000

export interface BrowserIdentity {
  userAgent: string
  platform: string
  maxTouchPoints: number
}

function identity(): BrowserIdentity {
  if (typeof navigator === 'undefined') return { userAgent: '', platform: '', maxTouchPoints: 0 }
  return {
    userAgent: navigator.userAgent || '',
    platform: navigator.platform || '',
    maxTouchPoints: navigator.maxTouchPoints || 0,
  }
}

/** Safari on iPhone, iPad (including desktop UA), macOS, and other iOS browsers, which all use WebKit. */
export function usesRedirectLogin(info: BrowserIdentity = identity()): boolean {
  const ua = info.userAgent
  const iOS = /iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(info.platform) && info.maxTouchPoints > 1) || (/Macintosh/i.test(ua) && info.maxTouchPoints > 1)
  if (iOS) return true
  const safari = /Safari\//.test(ua) && /Version\//.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|OPiOS|Android/i.test(ua)
  return safari
}

function randomState(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function buildRedirectUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: OAUTH_REDIRECT_URI,
    response_type: 'token',
    scope: DRIVE_SCOPE,
    state,
    prompt: 'select_account',
    include_granted_scopes: 'true',
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
}

let redirectNavigator: (url: string) => void = (url) => window.location.assign(url)

/** Test hook: jsdom cannot override location.assign. */
export function setRedirectNavigatorForTests(navigate: ((url: string) => void) | null): void {
  redirectNavigator = navigate ?? ((url) => window.location.assign(url))
}

export function beginRedirectLogin(navigate: (url: string) => void = redirectNavigator): void {
  const state = randomState()
  sessionStorage.setItem(OAUTH_STATE_KEY, JSON.stringify({ state, createdAt: Date.now() }))
  navigate(buildRedirectUrl(state))
}

export type RedirectReturn =
  | { kind: 'none' }
  | { kind: 'token'; token: string; expiresIn: number }
  | { kind: 'denied' }
  | { kind: 'state_mismatch' }
  | { kind: 'error'; error: string }

function readSavedState(): { state: string; createdAt: number } | null {
  try {
    const raw = sessionStorage.getItem(OAUTH_STATE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as { state?: unknown; createdAt?: unknown }
    if (typeof value.state !== 'string') return null
    return { state: value.state, createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0 }
  } catch {
    return null
  }
}

function sameState(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

let consumedReturn: RedirectReturn | null = null

/** Read the OAuth result from the URL fragment and remove the fragment immediately. */
export function consumeRedirectReturn(now = Date.now()): RedirectReturn {
  if (typeof window === 'undefined') return { kind: 'none' }
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash
  // React StrictMode runs the startup effect twice; the fragment is already gone on the second run.
  if (!hash) return consumedReturn ?? { kind: 'none' }
  const params = new URLSearchParams(hash)
  const hasResult = params.has('access_token') || params.has('error') || params.has('state')
  if (!hasResult) return { kind: 'none' }
  consumedReturn = readRedirectResult(params, now)
  // Keep it only for StrictMode's immediate second effect, not for later mounts.
  setTimeout(() => {
    consumedReturn = null
  }, 0)
  return consumedReturn
}

function readRedirectResult(params: URLSearchParams, now: number): RedirectReturn {

  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)

  const saved = readSavedState()
  try {
    sessionStorage.removeItem(OAUTH_STATE_KEY)
  } catch {
    // Ignore storage failures; the state is single-use either way.
  }
  const returned = params.get('state') ?? ''
  if (!saved || !returned || !sameState(saved.state, returned) || now - saved.createdAt > STATE_MAX_AGE_MS) {
    return { kind: 'state_mismatch' }
  }
  const error = params.get('error')
  if (error === 'access_denied') return { kind: 'denied' }
  if (error) return { kind: 'error', error }
  const token = params.get('access_token')
  if (!token) return { kind: 'error', error: 'missing_token' }
  const expiresIn = Number(params.get('expires_in'))
  return { kind: 'token', token, expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600 }
}

export function storeDriveToken(token: string, expiresIn = 3600, now = Date.now()): void {
  try {
    sessionStorage.setItem(DRIVE_TOKEN_KEY, JSON.stringify({ token, expiresAt: now + expiresIn * 1000 }))
  } catch {
    // Without sessionStorage the token simply lives in memory for this page.
  }
}

export function readDriveToken(now = Date.now()): string | null {
  try {
    const raw = sessionStorage.getItem(DRIVE_TOKEN_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown }
    if (typeof value.token !== 'string' || typeof value.expiresAt !== 'number') return null
    if (value.expiresAt - EXPIRY_SKEW_MS <= now) {
      sessionStorage.removeItem(DRIVE_TOKEN_KEY)
      return null
    }
    return value.token
  } catch {
    return null
  }
}

/** The stored token with its expiry, for handing it to another open tab of this browser. */
export function readDriveTokenRecord(now = Date.now()): { token: string; expiresAt: number } | null {
  const token = readDriveToken(now)
  if (!token) return null
  try {
    const value = JSON.parse(sessionStorage.getItem(DRIVE_TOKEN_KEY) ?? 'null') as { expiresAt?: unknown } | null
    if (!value || typeof value.expiresAt !== 'number') return null
    return { token, expiresAt: value.expiresAt }
  } catch {
    return null
  }
}

/** Keep a token received from another open tab, with that tab's original expiry. */
export function storeDriveTokenUntil(token: string, expiresAt: number): void {
  try {
    sessionStorage.setItem(DRIVE_TOKEN_KEY, JSON.stringify({ token, expiresAt }))
  } catch {
    // Without sessionStorage the token simply lives in memory for this page.
  }
}

export function clearDriveToken(): void {
  try {
    sessionStorage.removeItem(DRIVE_TOKEN_KEY)
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}

export function redirectReturnMessage(result: RedirectReturn): string | null {
  if (result.kind === 'denied') return '你取消了 Google 登录或没有授权。本机数据仍然保留，可以再次点击连接 Google Drive。'
  if (result.kind === 'state_mismatch') return 'Google 登录返回的信息无法验证，可能已过期或不是从本页发起的。本机数据仍然保留，请重新点击连接 Google Drive。'
  if (result.kind === 'error') return 'Google 登录没有完成。本机数据仍然保留，请重新点击连接 Google Drive。'
  return null
}

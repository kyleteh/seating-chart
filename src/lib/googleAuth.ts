import { GOOGLE_CLIENT_ID, DRIVE_SCOPE } from './driveConfig'
import { t } from '../i18n'

const GIS_SRC = 'https://accounts.google.com/gsi/client'

interface TokenResponse {
  access_token?: string
  expires_in?: number | string
  error?: string
}

interface TokenClient {
  requestAccessToken: (override?: { prompt?: string }) => void
}

type GoogleOauth = {
  initTokenClient: (config: {
    client_id: string
    scope: string
    callback: (response: TokenResponse) => void
    error_callback?: (error: { type?: string; message?: string }) => void
  }) => TokenClient
  revoke?: (token: string, done?: () => void) => void
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOauth } }
  }
}

export type DriveAuthFailure =
  | 'unavailable'
  | 'not_ready'
  | 'interaction'
  | 'denied'
  | 'popup_blocked'
  | 'popup_closed'
  | 'cancelled'
  | 'timeout'
  | 'failed'

export type DriveTokenResult =
  | { token: string; expiresIn?: number }
  | { token: null; reason: DriveAuthFailure }

interface Attempt {
  prompt: '' | 'select_account'
  promise: Promise<DriveTokenResult>
  finish: (result: DriveTokenResult, discardClient?: boolean) => void
}

interface ClientEntry {
  api?: TokenClient
  attempt: Attempt | null
}

let loading: Promise<boolean> | null = null
let client: ClientEntry | null = null
let active: Attempt | null = null

function oauth(): GoogleOauth | null {
  return window.google?.accounts?.oauth2 ?? null
}

export function detectInAppBrowser(userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent): string | null {
  const patterns: Array<[RegExp, string]> = [
    [/MicroMessenger|wxwork/i, 'inAppWechat'],
    [/WhatsApp/i, 'WhatsApp'],
    [/FBAN|FBAV|FB_IAB|FBIOS|FB4A|Messenger/i, 'Facebook / Messenger'],
    [/Instagram/i, 'Instagram'],
    [/\bLine\//i, 'LINE'],
    [/Telegram/i, 'Telegram'],
    [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'],
    [/DingTalk|Lark|Feishu/i, 'inAppOffice'],
    [/Weibo/i, 'inAppWeibo'],
    [/Android.*(?:;\s*wv\b|;\s*wv\))/i, 'inAppGeneric'],
    [/Snapchat|LinkedInApp|Twitter/i, 'inAppGeneric'],
  ]
  return patterns.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null
}

export function driveAuthMessage(reason: DriveAuthFailure): string {
  switch (reason) {
    case 'unavailable':
      return t('authUnavailable')
    case 'not_ready':
      return t('authNotReady')
    case 'popup_blocked':
      return t('authPopupBlocked')
    case 'popup_closed':
    case 'cancelled':
      return t('authPopupClosed')
    case 'timeout':
      return t('authTimeout')
    case 'interaction':
    case 'denied':
      return t('authNotAuthorized')
    default:
      return t('authFailed')
  }
}

function ensureClient(): ClientEntry | null {
  if (client) return client
  const google = oauth()
  if (!google) return null
  const entry: ClientEntry = { attempt: null }
  entry.api = google.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: DRIVE_SCOPE,
    callback: (response) => {
      const attempt = entry.attempt
      if (!attempt) return
      if (response?.access_token) {
        const expiresIn = Number(response.expires_in)
        attempt.finish({ token: response.access_token, expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600 })
      }
      else if (response?.error === 'interaction_required' || attempt.prompt === '') attempt.finish({ token: null, reason: 'interaction' })
      else attempt.finish({ token: null, reason: 'denied' })
    },
    error_callback: (error) => {
      const attempt = entry.attempt
      if (!attempt) return
      let reason: DriveAuthFailure = 'failed'
      if (error?.type === 'popup_failed_to_open') reason = 'popup_blocked'
      else if (error?.type === 'popup_closed') reason = 'popup_closed'
      else if (error?.type === 'interaction_required' || /interaction/i.test(error?.message ?? '')) reason = 'interaction'
      attempt.finish({ token: null, reason }, true)
    },
  })
  client = entry
  return entry
}

function prepareClient(): boolean {
  try {
    return Boolean(ensureClient())
  } catch {
    client = null
    return false
  }
}

export function loadGoogleIdentity(): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false)
  if (oauth()) return Promise.resolve(prepareClient())
  if (loading) return loading
  loading = new Promise((resolve) => {
    let settled = false
    const script = document.createElement('script')
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      if (!ok) {
        loading = null
        if (!oauth()) script.remove()
      }
      resolve(ok)
    }
    script.src = GIS_SRC
    script.async = true
    script.dataset.gis = 'seating-chart'
    script.onload = () => finish(prepareClient())
    script.onerror = () => finish(false)
    const timer = window.setTimeout(() => finish(prepareClient()), 8000)
    document.head.appendChild(script)
  })
  return loading
}

function startRequest(prompt: '' | 'select_account'): Promise<DriveTokenResult> {
  let entry: ClientEntry | null
  try {
    entry = ensureClient()
  } catch {
    return Promise.resolve({ token: null, reason: 'unavailable' })
  }
  if (!entry?.api) return Promise.resolve({ token: null, reason: 'unavailable' })
  const owner = entry
  let resolve!: (result: DriveTokenResult) => void
  const promise = new Promise<DriveTokenResult>((r) => { resolve = r })
  let done = false
  const timer = window.setTimeout(() => {
    attempt.finish({ token: null, reason: 'timeout' }, true)
  }, prompt === '' ? 60000 : 180000)

  const attempt: Attempt = {
    prompt,
    promise,
    finish: (result, discardClient = false) => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      owner.attempt = null
      if (active === attempt) active = null
      if (discardClient && client === owner) {
        client = null
        // Prepare a fresh client for the next click, isolating late callbacks from the old one.
        prepareClient()
      }
      resolve(result)
    },
  }
  active = attempt
  owner.attempt = attempt
  try {
    owner.api!.requestAccessToken({ prompt })
  } catch {
    attempt.finish({ token: null, reason: 'failed' }, true)
  }
  return promise
}

export function cancelDriveSignIn(): void {
  active?.finish({ token: null, reason: 'cancelled' }, true)
}

function currentAttempt(): Attempt | null {
  return active
}

async function requestSilent(): Promise<DriveTokenResult> {
  if (detectInAppBrowser()) return { token: null, reason: 'interaction' }
  let waiting: Attempt | null
  while ((waiting = currentAttempt())) await waiting.promise
  const ready = await loadGoogleIdentity()
  if (!ready || !oauth()) return { token: null, reason: 'unavailable' }
  while ((waiting = currentAttempt())) await waiting.promise
  return startRequest('')
}

export function requestDriveToken(prompt: '' | 'select_account'): Promise<DriveTokenResult> {
  if (prompt === '') return requestSilent()
  if (active?.prompt === 'select_account') return active.promise
  if (active) active.finish({ token: null, reason: 'interaction' }, true)
  if (!prepareClient()) {
    void loadGoogleIdentity()
    // Do not open a popup later, after the browser's click activation has expired.
    return Promise.resolve({ token: null, reason: typeof navigator !== 'undefined' && navigator.onLine === false ? 'unavailable' : 'not_ready' })
  }
  // GIS must open its popup synchronously during the user's click.
  return startRequest(prompt)
}

export function revokeDriveToken(token: string | null): void {
  if (!token) return
  try {
    oauth()?.revoke?.(token)
  } catch {
    // Signing out locally still forgets the session when revoke is blocked.
  }
}

import { GOOGLE_CLIENT_ID, DRIVE_SCOPE } from './driveConfig'

const GIS_SRC = 'https://accounts.google.com/gsi/client'

interface TokenResponse {
  access_token?: string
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

export type DriveTokenResult =
  | { token: string }
  | { token: null; reason: 'unavailable' | 'interaction' | 'denied' }

let loading: Promise<boolean> | null = null
let client: TokenClient | null = null
let pending: ((result: DriveTokenResult) => void) | null = null
let currentPrompt: '' | 'select_account' = ''
let queue: Promise<DriveTokenResult> = Promise.resolve({ token: null, reason: 'denied' })

function oauth(): GoogleOauth | null {
  return window.google?.accounts?.oauth2 ?? null
}

export function loadGoogleIdentity(): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false)
  if (oauth()) return Promise.resolve(true)
  if (loading) return loading
  loading = new Promise((resolve) => {
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      if (!ok) loading = null
      resolve(ok)
    }
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.dataset.gis = 'seating-chart'
    script.onload = () => finish(Boolean(oauth()))
    script.onerror = () => finish(false)
    document.head.appendChild(script)
    window.setTimeout(() => finish(Boolean(oauth())), 8000)
  })
  return loading
}

function requestOnce(prompt: '' | 'select_account'): Promise<DriveTokenResult> {
  return new Promise((resolve) => {
    const google = oauth()
    if (!google) {
      resolve({ token: null, reason: 'unavailable' })
      return
    }
    if (!client) {
      client = google.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: DRIVE_SCOPE,
        callback: (response) => {
          const waiter = pending
          pending = null
          if (response.access_token) waiter?.({ token: response.access_token })
          else if (response.error === 'interaction_required' || currentPrompt === '') waiter?.({ token: null, reason: 'interaction' })
          else waiter?.({ token: null, reason: 'denied' })
        },
        error_callback: (error) => {
          const waiter = pending
          pending = null
          const interaction = error.type === 'interaction_required' || /interaction/i.test(error.message ?? '')
          waiter?.({ token: null, reason: interaction || currentPrompt === '' ? 'interaction' : 'denied' })
        },
      })
    }
    currentPrompt = prompt
    pending = resolve
    try {
      client.requestAccessToken({ prompt })
    } catch {
      pending = null
      resolve({ token: null, reason: 'unavailable' })
    }
  })
}

export function requestDriveToken(prompt: '' | 'select_account'): Promise<DriveTokenResult> {
  const run = queue
    .catch(() => ({ token: null, reason: 'denied' as const }))
    .then(async () => {
      const ready = await loadGoogleIdentity()
      if (!ready || !oauth()) return { token: null, reason: 'unavailable' as const }
      return requestOnce(prompt)
    })
  queue = run
  return run
}

export function revokeDriveToken(token: string | null): void {
  if (!token) return
  try {
    oauth()?.revoke?.(token)
  } catch {
    // Signing out locally still forgets the session when revoke is blocked.
  }
}

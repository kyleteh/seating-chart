export const ANALYTICS_ENDPOINT = 'https://seating-chart.goatcounter.com/count'
export const ANALYTICS_SCRIPT = 'https://gc.zgo.at/count.js'
const PAGE_PATH = '/seating-chart/'
const PAGE_TITLE = '班级座位表编排器 | Classroom Seating Chart Editor'

const EVENTS = {
  'login-start': 'Login started',
  'login-success': 'Login succeeded',
  'login-fail': 'Login failed or cancelled',
  'class-create': 'Class created',
  'roster-import': 'Roster imported',
  'random-seat': 'Random seating generated',
  'nudge': 'Seating nudged',
  'snapshot-save': 'Snapshot saved',
  'export-print': 'Print chart',
  'export-pdf': 'Export PDF',
  'export-png': 'Export PNG',
  'feedback-open': 'Feedback opened',
  'lang-switch': 'Language switched',
} as const

export type AnalyticsEvent = keyof typeof EVENTS

interface CountVars {
  path: string
  title: string
  event?: boolean
  referrer?: string
}

interface GoatCounter {
  count?: (vars: CountVars) => void
  get_data?: (vars?: CountVars) => Record<string, unknown>
  no_onload?: boolean
  no_events?: boolean
  path?: string
  title?: string
  referrer?: string
  endpoint?: string
}

type AnalyticsWindow = Window & { goatcounter?: GoatCounter }

let state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle'
let queue: AnalyticsEvent[] = []

function enabled(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined' && window.location.hostname === 'kyleteh.github.io'
}

/** Remove query strings and fragments before any analytics code can read the URL. */
function cleanUrl(): boolean {
  try {
    const href = window.location.href
    if (!href.includes('?') && !href.includes('#')) return true
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    // Never discard an OAuth result that the login handler has not consumed yet.
    if (hash.has('access_token') || hash.has('error') || hash.has('state')) return false
    window.history.replaceState(window.history.state, '', window.location.pathname)
    return !window.location.href.includes('?') && !window.location.href.includes('#')
  } catch {
    return false
  }
}

function safeReferrer(): string {
  try {
    if (!document.referrer) return ''
    const url = new URL(document.referrer)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    return url.origin + url.pathname
  } catch {
    return ''
  }
}

function send(vars: CountVars): void {
  try {
    if (!enabled() || state !== 'ready' || !cleanUrl()) return
    const gc = (window as AnalyticsWindow).goatcounter
    if (typeof gc?.count !== 'function') return
    gc.count({ ...vars, referrer: safeReferrer() })
  } catch {
    // Analytics must never interrupt the app.
  }
}

function sendEvent(event: AnalyticsEvent): void {
  try {
    if (!enabled() || state !== 'ready' || !cleanUrl()) return
    ;(window as AnalyticsWindow).goatcounter?.count?.({ path: event, title: EVENTS[event], event: true })
  } catch {
    // Ignore blocked or failing analytics.
  }
}

function flush(): void {
  const pending = queue
  queue = []
  for (const event of pending) sendEvent(event)
}

/** Call only after the app has consumed and removed any OAuth redirect result. */
export function initAnalytics(): void {
  try {
    if (!enabled() || state !== 'idle' || !cleanUrl()) return
    state = 'loading'
    const win = window as AnalyticsWindow
    win.goatcounter = {
      ...(win.goatcounter ?? {}),
      no_onload: true,
      no_events: true,
      path: PAGE_PATH,
      title: PAGE_TITLE,
      referrer: safeReferrer(),
      endpoint: ANALYTICS_ENDPOINT,
    }
    const script = document.createElement('script')
    script.async = true
    script.referrerPolicy = 'origin'
    script.setAttribute('data-goatcounter', ANALYTICS_ENDPOINT)
    const fail = () => {
      window.clearTimeout(timer)
      state = 'failed'
      queue = []
      script.remove()
    }
    const timer = window.setTimeout(fail, 15000)
    script.onerror = () => {
      try { fail() } catch { /* Ignore analytics errors. */ }
    }
    script.onload = () => {
      try {
        if (state !== 'loading') return
        window.clearTimeout(timer)
        const gc = win.goatcounter
        if (!gc || typeof gc.count !== 'function' || !cleanUrl()) {
          fail()
          return
        }
        gc.path = PAGE_PATH
        gc.title = PAGE_TITLE
        gc.referrer = safeReferrer()
        if (gc.get_data) {
          const original = gc.get_data
          gc.get_data = function (vars?: CountVars) {
            if (!cleanUrl()) return { p: null }
            const data = original.call(gc, vars)
            delete data.q
            return data
          }
        }
        state = 'ready'
        const pageView = () => {
          try {
            if (document.visibilityState === 'hidden' || (document.visibilityState as string) === 'prerender') {
              const onVisible = () => {
                if (document.visibilityState !== 'visible') return
                document.removeEventListener('visibilitychange', onVisible)
                send({ path: PAGE_PATH, title: PAGE_TITLE })
              }
              document.addEventListener('visibilitychange', onVisible)
            } else {
              send({ path: PAGE_PATH, title: PAGE_TITLE })
            }
          } catch {
            // Ignore analytics errors.
          }
        }
        pageView()
        flush()
      } catch {
        state = 'failed'
        queue = []
      }
    }
    script.src = ANALYTICS_SCRIPT
    document.head.appendChild(script)
  } catch {
    state = 'failed'
    queue = []
  }
}

export function track(event: AnalyticsEvent): void {
  try {
    if (!enabled() || !Object.prototype.hasOwnProperty.call(EVENTS, event)) return
    if (state === 'ready') sendEvent(event)
    else if (state !== 'failed' && queue.length < 100) queue.push(event)
  } catch {
    // Analytics must never interrupt the app.
  }
}

function directBeacon(path: string, title: string, event: boolean): void {
  const params = new URLSearchParams({
    p: path,
    t: title,
    s: String(window.screen.width),
    rnd: Math.random().toString(36).slice(2, 7),
  })
  if (event) params.set('e', 'true')
  const referrer = safeReferrer()
  if (referrer) params.set('r', referrer)
  const url = ANALYTICS_ENDPOINT + '?' + params.toString()
  if (!navigator.sendBeacon || !navigator.sendBeacon(url)) {
    const img = document.createElement('img')
    img.referrerPolicy = 'origin'
    img.hidden = true
    img.src = url
  }
}

/** Send login-start before leaving for Google, even if GoatCounter is still loading. */
export function trackRedirectLoginStart(): void {
  try {
    if (!enabled()) return
    track('login-start')
    if (state !== 'loading') return
    const pending = queue
    queue = []
    if (!cleanUrl()) return
    try {
      if (window.localStorage?.getItem('skipgc') === 't') return
    } catch {
      // Continue if browser storage is unavailable.
    }
    for (const event of pending) directBeacon(event, EVENTS[event], true)
  } catch {
    // Navigation must continue even if analytics fails.
  }
}

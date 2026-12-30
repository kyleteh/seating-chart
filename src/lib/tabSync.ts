import { DRIVE_SESSION_KEY } from './driveConfig'
import { DRIVE_META_KEY, readDriveMeta, type DriveMeta } from './driveGuard'
import { parseStore, STORAGE_KEY } from './storage'
import type { AppStore } from './types'

/**
 * Cross-tab coordination for one browser.
 * - Class data lives in localStorage; other tabs hear changes through the `storage` event.
 * - The Drive access token is never written to localStorage. Tabs pass it to each other
 *   over BroadcastChannel, and each tab keeps its copy in its own sessionStorage.
 */

export const TAB_CHANNEL_NAME = 'classroom-seating-chart-tabs'
export const DRIVE_WRITE_LOCK = 'classroom-seating-chart-drive-write'
const TOKEN_REPLY_WAIT_MS = 300

/** Everything in the store except which class this tab is looking at. */
export function sharedStoreContent(store: AppStore): string {
  return JSON.stringify([store.version, store.classes, store.printStyle])
}

export function sameSharedContent(a: AppStore, b: AppStore): boolean {
  return sharedStoreContent(a) === sharedStoreContent(b)
}

/** Parse a stored store; null when missing or unreadable (never falls back to the sample class). */
export function parseStoredStore(raw: string | null): AppStore | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as unknown
    if (!value || typeof value !== 'object') return null
    return parseStore(value)
  } catch {
    return null
  }
}

/** Take the other tab's data but keep this tab's selected class while it still exists. */
export function mergeRemoteStore(local: AppStore, remote: AppStore): AppStore {
  const keepLocal = remote.classes.some((item) => item.id === local.activeClassId)
  return keepLocal ? { ...remote, activeClassId: local.activeClassId } : remote
}

export type SaveDecision = 'write' | 'unchanged' | 'adopt-stored'

/**
 * Decide whether this tab may write its store.
 * If another tab wrote after this tab last read or wrote, and this tab has no unsaved
 * change of its own, writing would overwrite the other tab, so adopt the stored copy instead.
 */
export function decideStoreSave(args: { outgoing: string; stored: string | null; base: string | null; store: AppStore }): SaveDecision {
  const { outgoing, stored, base, store } = args
  if (stored === outgoing) return 'unchanged'
  if (stored !== null && stored !== base) {
    const storedStore = parseStoredStore(stored)
    const baseStore = parseStoredStore(base)
    if (storedStore && (!baseStore || sameSharedContent(store, baseStore))) return 'adopt-stored'
  }
  return 'write'
}

export interface StoredDriveState {
  store: AppStore | null
  raw: string | null
  meta: DriveMeta
}

export function readStoredDriveState(storage: Pick<Storage, 'getItem'> = localStorage): StoredDriveState {
  const raw = storage.getItem(STORAGE_KEY)
  return { store: parseStoredStore(raw), raw, meta: readDriveMeta(storage) }
}

/** Call `onChange` when another tab changes the store, the Drive meta, or the Drive session. */
export function listenForOtherTabs(onChange: (key: string, state: StoredDriveState) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const handler = (event: StorageEvent) => {
    if (event.storageArea && event.storageArea !== localStorage) return
    if (event.key !== null && event.key !== STORAGE_KEY && event.key !== DRIVE_META_KEY && event.key !== DRIVE_SESSION_KEY) return
    onChange(event.key ?? STORAGE_KEY, readStoredDriveState())
  }
  window.addEventListener('storage', handler)
  return () => window.removeEventListener('storage', handler)
}

export interface SharedToken {
  token: string
  expiresAt: number
}

type TabMessage =
  | { type: 'token-request'; from: string }
  | { type: 'token-reply'; to: string; token: string; expiresAt: number }
  | { type: 'token-offer'; token: string; expiresAt: number }
  | { type: 'signed-out' }

export interface TabChannelHandlers {
  /** This tab's valid token, if it has one. */
  getToken: () => SharedToken | null
  /** Another open tab signed in (or answered our request). */
  onToken: (token: SharedToken) => void
  /** Another open tab signed out or disconnected. */
  onSignedOut: () => void
}

export interface TabChannel {
  /** Ask other open tabs for a valid token. Resolves null if none answers in time. */
  requestToken: (waitMs?: number) => Promise<SharedToken | null>
  announceToken: (token: SharedToken) => void
  announceSignOut: () => void
  close: () => void
}

function newId(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return Math.random().toString(36).slice(2) + Date.now().toString(36)
  }
}

export function openTabChannel(handlers: TabChannelHandlers, name = TAB_CHANNEL_NAME): TabChannel {
  const id = newId()
  let channel: BroadcastChannel | null = null
  try {
    if (typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel(name)
  } catch {
    channel = null
  }
  const waiting = new Set<(token: SharedToken | null) => void>()

  const post = (message: TabMessage) => {
    try {
      channel?.postMessage(message)
    } catch {
      // Other tabs simply keep their own state if messaging fails.
    }
  }

  const valid = (token: unknown, expiresAt: unknown): SharedToken | null => {
    if (typeof token !== 'string' || !token || typeof expiresAt !== 'number') return null
    if (expiresAt - 60_000 <= Date.now()) return null
    return { token, expiresAt }
  }

  if (channel) {
    channel.onmessage = (event: MessageEvent<TabMessage>) => {
      const message = event.data
      if (!message || typeof message !== 'object') return
      if (message.type === 'token-request') {
        const mine = handlers.getToken()
        if (mine) post({ type: 'token-reply', to: message.from, token: mine.token, expiresAt: mine.expiresAt })
        return
      }
      if (message.type === 'token-reply') {
        if (message.to !== id) return
        const token = valid(message.token, message.expiresAt)
        if (!token) return
        for (const resolve of [...waiting]) resolve(token)
        return
      }
      if (message.type === 'token-offer') {
        const token = valid(message.token, message.expiresAt)
        if (token) handlers.onToken(token)
        return
      }
      if (message.type === 'signed-out') handlers.onSignedOut()
    }
  }

  return {
    requestToken: (waitMs = TOKEN_REPLY_WAIT_MS) => {
      if (!channel) return Promise.resolve(null)
      return new Promise((resolve) => {
        let done = false
        const finish = (token: SharedToken | null) => {
          if (done) return
          done = true
          waiting.delete(finish)
          clearTimeout(timer)
          resolve(token)
        }
        const timer = setTimeout(() => finish(null), waitMs)
        waiting.add(finish)
        post({ type: 'token-request', from: id })
      })
    },
    announceToken: (token) => post({ type: 'token-offer', token: token.token, expiresAt: token.expiresAt }),
    announceSignOut: () => post({ type: 'signed-out' }),
    close: () => {
      for (const resolve of [...waiting]) resolve(null)
      try {
        channel?.close()
      } catch {
        // Already closed.
      }
      channel = null
    },
  }
}

const LOCK_KEY = 'classroom-seating-chart-drive-lock'
const LOCK_TTL_MS = 30_000

async function withStorageLock<T>(task: () => Promise<T>): Promise<T> {
  const owner = newId()
  const deadline = Date.now() + LOCK_TTL_MS
  const readLock = (): { owner?: string; until?: number } | null => {
    try {
      return JSON.parse(localStorage.getItem(LOCK_KEY) ?? 'null') as { owner?: string; until?: number } | null
    } catch {
      return null
    }
  }
  for (;;) {
    const now = Date.now()
    const held = readLock()
    if (!held || typeof held.until !== 'number' || held.until < now) {
      try {
        localStorage.setItem(LOCK_KEY, JSON.stringify({ owner, until: now + LOCK_TTL_MS }))
      } catch {
        return task()
      }
      // Give a competing tab a moment to write, then confirm we still hold it.
      await new Promise((resolve) => setTimeout(resolve, 30))
      if (readLock()?.owner === owner) {
        try {
          return await task()
        } finally {
          if (readLock()?.owner === owner) localStorage.removeItem(LOCK_KEY)
        }
      }
    }
    if (now > deadline) return task()
    await new Promise((resolve) => setTimeout(resolve, 60))
  }
}

/** Run Drive reads/writes one tab at a time within this browser. */
export function withDriveLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (locks?.request) return locks.request(DRIVE_WRITE_LOCK, task) as Promise<T>
  if (typeof localStorage === 'undefined') return task()
  return withStorageLock(task)
}

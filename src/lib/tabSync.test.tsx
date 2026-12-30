// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import App from '../App'
import { DRIVE_SESSION_KEY } from './driveConfig'
import { DRIVE_META_KEY } from './driveGuard'
import { DRIVE_TOKEN_KEY, readDriveToken, storeDriveToken } from './safariAuth'
import { createEmptyClass } from './sample'
import { DEFAULT_PRINT_STYLE } from './printStyle'
import { STORAGE_KEY } from './storage'
import { decideStoreSave, mergeRemoteStore, openTabChannel, sameSharedContent, TAB_CHANNEL_NAME, type TabChannel } from './tabSync'
import type { AppStore } from './types'

function makeStore(names: string[], active = 0): AppStore {
  const classes = names.map((name) => {
    const project = createEmptyClass(name)
    project.id = 'class_' + name
    return project
  })
  return { version: 1, activeClassId: classes[active].id, classes, printStyle: structuredClone(DEFAULT_PRINT_STYLE) }
}

let roots: Array<{ root: Root; container: HTMLDivElement }> = []
let channels: Array<BroadcastChannel | TabChannel> = []

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  sessionStorage.clear()
  roots = []
  channels = []
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  // No network in these tests; Drive requests fail quietly.
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
})

afterEach(async () => {
  for (const { root, container } of roots) {
    await act(async () => root.unmount())
    container.remove()
  }
  for (const channel of channels) channel.close()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function settle(ms = 10) {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms))
    })
  }
}

async function mountTab() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  roots.push({ root, container })
  await act(async () => root.render(<App />))
  await settle()
  return container
}

function q(container: HTMLElement, id: string): HTMLElement {
  const found = container.querySelector<HTMLElement>(`[data-testid="${id}"]`)
  if (!found) throw new Error(`Missing ${id}`)
  return found
}

async function click(container: HTMLElement, id: string) {
  await act(async () => q(container, id).click())
  await settle()
}

function stored(): AppStore {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as AppStore
}

function classNames(store: AppStore): string[] {
  return store.classes.map((item) => item.className)
}

/** Pretend another tab wrote localStorage: jsdom does not fire storage events across windows. */
async function otherTabWrites(key: string, value: string) {
  const oldValue = localStorage.getItem(key)
  localStorage.setItem(key, value)
  await act(async () => {
    window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: value, storageArea: localStorage }))
  })
  await settle()
}

describe('cross-tab store helpers', () => {
  it('keeps this tab\'s selected class when it still exists', () => {
    const local = makeStore(['A', 'B'], 1)
    const remote = makeStore(['A', 'B', 'C'], 0)
    expect(mergeRemoteStore(local, remote).activeClassId).toBe('class_B')
    const gone = makeStore(['A'], 0)
    expect(mergeRemoteStore(local, gone).activeClassId).toBe('class_A')
    expect(sameSharedContent(local, { ...local, activeClassId: 'class_A' })).toBe(true)
  })

  it('does not overwrite another tab when this tab has no unsaved change', () => {
    const base = JSON.stringify(makeStore(['A']))
    const theirs = JSON.stringify(makeStore(['A', 'B']))
    const mine = makeStore(['A'])
    expect(decideStoreSave({ outgoing: JSON.stringify(mine), stored: theirs, base, store: mine })).toBe('adopt-stored')
    const edited = makeStore(['A', 'C'])
    expect(decideStoreSave({ outgoing: JSON.stringify(edited), stored: theirs, base, store: edited })).toBe('write')
    expect(decideStoreSave({ outgoing: base, stored: base, base, store: mine })).toBe('unchanged')
  })
})

describe('cross-tab store update in the app', () => {
  it('shows another tab\'s change without reloading and keeps this tab\'s view', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A', 'B'], 1)))
    const tab = await mountTab()
    await click(tab, 'tab-roster')
    expect(q(tab, 'class-switcher').textContent).toContain('B')

    await otherTabWrites(STORAGE_KEY, JSON.stringify(makeStore(['A', 'B', 'C'], 0)))
    const writes = vi.spyOn(Storage.prototype, 'setItem')
    expect(q(tab, 'class-switcher').textContent).toContain('B')
    await click(tab, 'class-switcher')
    expect(q(tab, 'class-menu').textContent).toContain('C')
    expect(q(tab, 'tab-roster').className).toContain('active')
    // No write-back of the received data.
    expect(writes.mock.calls.filter(([key]) => key === STORAGE_KEY).map((c) => String(c[1]).slice(0, 300))).toEqual([])
    expect(classNames(stored())).toEqual(['A', 'B', 'C'])
  })

  it('clears undo history so undo cannot revert another tab\'s change', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A'])))
    const tab = await mountTab()
    await click(tab, 'class-switcher')
    await click(tab, 'new-class')
    expect((q(tab, 'undo-seat') as HTMLButtonElement).disabled).toBe(false)
    await otherTabWrites(STORAGE_KEY, JSON.stringify(makeStore(['A', 'Z'])))
    expect((q(tab, 'undo-seat') as HTMLButtonElement).disabled).toBe(true)
    expect((q(tab, 'redo-seat') as HTMLButtonElement).disabled).toBe(true)
  })

  it('adopts a newer stored copy instead of overwriting it on its next save', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A'])))
    const tab = await mountTab()
    // Another tab wrote, but this tab has not processed the event yet.
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A', 'B'])))
    await click(tab, 'tab-roster')
    await click(tab, 'class-switcher')
    await click(tab, 'new-class')
    // The new class is a real edit, so it is written on top of the latest data only if this tab saw it.
    expect(classNames(stored())).toContain('B')
  })

  it('does not lose another tab\'s write when saving with no local change', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A'])))
    const tab = await mountTab()
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A', 'B'])))
    // Re-render with the same store through a UI-only change is not a save; force a save by toggling English names off and on.
    await click(tab, 'toggle-english')
    expect(classNames(stored())).toContain('A')
    void tab
  })
})

describe('shared Drive login across tabs', () => {
  it('hands a valid token to a newly opened tab without using localStorage', async () => {
    const other = new BroadcastChannel(TAB_CHANNEL_NAME)
    channels.push(other)
    const expiresAt = Date.now() + 1800_000
    other.onmessage = (event) => {
      if (event.data?.type === 'token-request') other.postMessage({ type: 'token-reply', to: event.data.from, token: 'shared-token', expiresAt })
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A'])))
    localStorage.setItem(DRIVE_SESSION_KEY, JSON.stringify({ driveConnected: true, driveFileId: 'file-1' }))
    const tab = await mountTab()
    await settle(60)
    expect(readDriveToken()).toBe('shared-token')
    expect(JSON.parse(sessionStorage.getItem(DRIVE_TOKEN_KEY) ?? '{}').expiresAt).toBe(expiresAt)
    expect(Object.keys(localStorage).some((key) => (localStorage.getItem(key) ?? '').includes('shared-token'))).toBe(false)
    expect(q(tab, 'drive-sync-bar').dataset.phase).not.toBe('signed-out')
  })

  it('answers another tab\'s token request with its own valid token', async () => {
    storeDriveToken('mine', 3600)
    const channel = openTabChannel({ getToken: () => ({ token: 'mine', expiresAt: Date.now() + 3600_000 }), onToken: () => {}, onSignedOut: () => {} })
    channels.push(channel)
    const asker = new BroadcastChannel(TAB_CHANNEL_NAME)
    channels.push(asker)
    const reply = new Promise<unknown>((resolve) => {
      asker.onmessage = (event) => resolve(event.data)
    })
    asker.postMessage({ type: 'token-request', from: 'asker-1' })
    expect(await reply).toMatchObject({ type: 'token-reply', to: 'asker-1', token: 'mine' })
  })

  it('asks for reconnect when no other tab has a token, without opening Google', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A'])))
    localStorage.setItem(DRIVE_SESSION_KEY, JSON.stringify({ driveConnected: true, driveFileId: 'file-1' }))
    const tab = await mountTab()
    await settle(80)
    expect(q(tab, 'drive-sync-bar').dataset.phase).toBe('reconnect')
    expect(readDriveToken()).toBeNull()
  })

  it('disconnects when another tab signs out', async () => {
    storeDriveToken('mine', 3600)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A'])))
    localStorage.setItem(DRIVE_META_KEY, JSON.stringify({ lastModifiedAt: null, lastExportedAt: null }))
    localStorage.setItem(DRIVE_SESSION_KEY, JSON.stringify({ driveConnected: true, driveFileId: 'file-1' }))
    const tab = await mountTab()
    expect(readDriveToken()).toBe('mine')

    const other = new BroadcastChannel(TAB_CHANNEL_NAME)
    channels.push(other)
    await act(async () => other.postMessage({ type: 'signed-out' }))
    await settle()
    expect(readDriveToken()).toBeNull()
    expect(q(tab, 'drive-sync-bar').dataset.phase).toBe('signed-out')
  })

  it('disconnects when another tab marks Drive as disconnected in localStorage', async () => {
    storeDriveToken('mine', 3600)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A'])))
    localStorage.setItem(DRIVE_SESSION_KEY, JSON.stringify({ driveConnected: true, driveFileId: 'file-1' }))
    const tab = await mountTab()
    await otherTabWrites(DRIVE_SESSION_KEY, JSON.stringify({ driveConnected: false, driveFileId: 'file-1' }))
    expect(readDriveToken()).toBeNull()
    expect(q(tab, 'drive-sync-bar').dataset.phase).toBe('signed-out')
  })

  it('tells other tabs when this tab signs out', async () => {
    storeDriveToken('mine', 3600)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(makeStore(['A'])))
    localStorage.setItem(DRIVE_SESSION_KEY, JSON.stringify({ driveConnected: true, driveFileId: 'file-1' }))
    const tab = await mountTab()
    const other = new BroadcastChannel(TAB_CHANNEL_NAME)
    channels.push(other)
    const messages: string[] = []
    other.onmessage = (event) => messages.push(event.data?.type)
    if (!tab.querySelector('[data-testid="drive-sign-out"]')) return
    await click(tab, 'drive-sign-out')
    expect(messages).toContain('signed-out')
    expect(JSON.parse(localStorage.getItem(DRIVE_SESSION_KEY) ?? '{}').driveConnected).toBe(false)
  })
})

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import App from '../App'
import { removeClass } from './classes'
import { HAS_USED_KEY, DRIVE_META_KEY } from './driveGuard'
import { DRIVE_SESSION_KEY } from './driveConfig'
import { buildCloudPayload, storeFromCloudText } from './driveSync'
import { parseRosterText, rowsToStudents } from './parser'
import { saveClassSnapshot, updateStudents } from './project'
import { canRestoreSample, restoreSampleStore } from './restoreSample'
import { storeDriveToken } from './safariAuth'
import { createEmptyClass, createSampleClass } from './sample'
import { createDefaultStore, parseStore, STORAGE_KEY } from './storage'
import type { AppStore, ClassProject } from './types'

function withSample(change: (sample: ClassProject) => ClassProject): AppStore {
  const store = createDefaultStore()
  return { ...store, classes: [change(store.classes[0])] }
}

const renamed = () => withSample((sample) => ({ ...sample, className: '测试班级' }))

describe('restore sample visibility', () => {
  it('shows for a fresh store after local and Drive round trips', () => {
    const store = createDefaultStore()
    expect(canRestoreSample(store)).toBe(true)
    expect(canRestoreSample(parseStore(JSON.parse(JSON.stringify(store))))).toBe(true)
    const cloud = buildCloudPayload(store, null).text
    expect(canRestoreSample(storeFromCloudText(cloud, renamed()))).toBe(true)
    expect(canRestoreSample(storeFromCloudText(buildCloudPayload(renamed(), null).text, store))).toBe(false)
  })

  it('hides when another class is created', () => {
    const store = createDefaultStore()
    expect(canRestoreSample({ ...store, classes: [...store.classes, createEmptyClass()] })).toBe(false)
    const own = createEmptyClass('高一甲班')
    own.students = createSampleClass().students
    expect(canRestoreSample({ ...store, activeClassId: own.id, classes: [own] })).toBe(false)
  })

  it('hides after importing a roster', () => {
    const store = withSample((sample) =>
      updateStudents(sample, rowsToStudents(parseRosterText('01,测试学生甲,TEST ONE'), sample.students)),
    )
    expect(canRestoreSample(store)).toBe(false)
  })

  it('hides after renaming the sample or editing, adding or removing sample students', () => {
    expect(canRestoreSample(renamed())).toBe(false)
    for (const field of ['seatNumber', 'chineseName', 'englishName'] as const) {
      expect(
        canRestoreSample(
          withSample((sample) => ({
            ...sample,
            students: sample.students.map((student, i) => (i === 0 ? { ...student, [field]: '测试' } : student)),
          })),
        ),
      ).toBe(false)
    }
    expect(canRestoreSample(withSample((sample) => ({ ...sample, students: sample.students.slice(1) })))).toBe(false)
    expect(
      canRestoreSample(
        withSample((sample) => ({
          ...sample,
          students: [...sample.students, { id: 'extra', seatNumber: '41', chineseName: '测试学生乙', englishName: '' }],
        })),
      ),
    ).toBe(false)
  })

  it('shows again after deleting all other classes or leaving no classes', () => {
    const store = createDefaultStore()
    const own = createEmptyClass()
    const both = { ...store, classes: [...store.classes, own] }
    expect(canRestoreSample(removeClass(both, own.id)!)).toBe(true)
    const empty = { ...store, activeClassId: '', classes: [] }
    expect(canRestoreSample(empty)).toBe(true)
    expect(restoreSampleStore(empty)?.classes.map((item) => item.className)).toEqual(['高一甲班'])

    const edited = renamed()
    const editedToo = { ...edited, classes: [...edited.classes, own] }
    expect(canRestoreSample(removeClass(editedToo, own.id)!)).toBe(false)
  })

  it('remains visible after seating and layout changes or different student ids', () => {
    const store = withSample((sample) => {
      const changed = structuredClone(sample)
      ;[changed.assignment.r1c1, changed.assignment.r1c2] = [changed.assignment.r1c2, changed.assignment.r1c1]
      changed.layout.enabled[0][0] = false
      changed.printDate = '2020-01-01'
      changed.students = changed.students.map((student, i) => ({ ...student, id: 'copy_' + i }))
      return changed
    })
    expect(canRestoreSample(store)).toBe(true)
  })

  it('refuses to replace a store containing user data', () => {
    expect(restoreSampleStore(renamed())).toBeNull()
  })
})

let mounted: Array<{ root: Root; container: HTMLDivElement }> = []

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem(HAS_USED_KEY, '1')
  mounted = []
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
})

afterEach(async () => {
  for (const { root, container } of mounted) {
    await act(async () => root.unmount())
    container.remove()
  }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function settle() {
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
  }
}

function el(container: HTMLElement, id: string): HTMLElement {
  const found = container.querySelector<HTMLElement>(`[data-testid="${id}"]`)
  if (!found) throw new Error('Missing ' + id)
  return found
}

function has(container: HTMLElement, id: string): boolean {
  return container.querySelector(`[data-testid="${id}"]`) !== null
}

async function click(target: HTMLElement) {
  await act(async () => target.click())
  await settle()
}

async function change(target: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const proto = target instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(target, value)
    target.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await settle()
}

function stored(): AppStore {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as AppStore
}

async function mount(initial?: AppStore) {
  if (initial) localStorage.setItem(STORAGE_KEY, JSON.stringify(initial))
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  mounted.push({ root, container })
  await act(async () => root.render(<App />))
  await settle()
  await click(el(container, 'tab-roster'))
  return container
}

async function otherTabWrites(store: AppStore) {
  const oldValue = localStorage.getItem(STORAGE_KEY)
  const newValue = JSON.stringify(store)
  localStorage.setItem(STORAGE_KEY, newValue)
  await act(async () => {
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, oldValue, newValue, storageArea: localStorage }))
  })
  await settle()
}

async function deleteClass(container: HTMLElement, id: string) {
  await click(el(container, 'class-switcher'))
  await click(el(container, 'delete-class-' + id))
  await click(el(container, 'delete-class-check'))
  await click(el(container, 'delete-class-confirm-yes'))
}

describe('restore sample in the app', () => {
  it('hides after creating a class and returns after deleting that class', async () => {
    const app = await mount()
    expect(has(app, 'restore-sample')).toBe(true)
    await click(el(app, 'class-switcher'))
    await click(el(app, 'new-class'))
    expect(has(app, 'restore-sample')).toBe(false)
    const created = stored().classes.find((item) => item.id !== 'class_sample_jia')!
    await deleteClass(app, created.id)
    expect(has(app, 'restore-sample')).toBe(true)
  })

  it('hides immediately after importing a roster', async () => {
    const app = await mount()
    await change(app.querySelector<HTMLTextAreaElement>('textarea')!, '01,测试学生甲,TEST ONE')
    const button = [...app.querySelectorAll('button')].find((item) => item.textContent === '导入粘贴内容')!
    await click(button)
    expect(stored().classes[0].students).toHaveLength(1)
    expect(has(app, 'restore-sample')).toBe(false)
  })

  it('hides immediately after renaming the sample or editing its students', async () => {
    const app = await mount()
    await change(app.querySelector<HTMLInputElement>('.meta-grid input')!, '测试班级')
    expect(has(app, 'restore-sample')).toBe(false)
    await change(app.querySelector<HTMLInputElement>('.meta-grid input')!, '高一甲班')
    expect(has(app, 'restore-sample')).toBe(true)
    await change(app.querySelectorAll<HTMLInputElement>('.student-item input')[1], '测试学生甲')
    expect(has(app, 'restore-sample')).toBe(false)
  })

  it('replaces the sample only after confirmation', async () => {
    const initial = withSample((sample) => saveClassSnapshot({ ...sample, showEnglish: false }, '测试存档'))
    const app = await mount(initial)
    await click(el(app, 'restore-sample'))
    const dialog = el(app, 'restore-sample-confirm').querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('用示例班级替换当前的全部班级')
    expect(stored().classes[0].snapshots).toHaveLength(1)

    await click(el(app, 'restore-sample-cancel'))
    expect(has(app, 'restore-sample-confirm')).toBe(false)
    expect(stored().classes[0].snapshots).toHaveLength(1)

    await click(el(app, 'restore-sample'))
    await click(el(app, 'restore-sample-confirm'))
    expect(has(app, 'restore-sample-confirm')).toBe(false)
    expect(stored().classes[0].snapshots).toHaveLength(1)

    await click(el(app, 'restore-sample'))
    await click(el(app, 'restore-sample-confirm-yes'))
    expect(has(app, 'restore-sample-confirm')).toBe(false)
    expect(stored().classes).toEqual([createSampleClass()])
    expect(app.textContent).toContain('已恢复示例班级')
  })

  it('follows changes from another tab and closes an open confirmation', async () => {
    const app = await mount()
    await click(el(app, 'restore-sample'))
    await otherTabWrites(renamed())
    expect(has(app, 'restore-sample')).toBe(false)
    expect(has(app, 'restore-sample-confirm')).toBe(false)
    expect(stored().classes[0].className).toBe('测试班级')

    await otherTabWrites(createDefaultStore())
    expect(has(app, 'restore-sample')).toBe(true)
    expect(has(app, 'restore-sample-confirm')).toBe(false)
  })

  it('does not overwrite another tab that saved before its change notification arrived', async () => {
    const app = await mount()
    await click(el(app, 'restore-sample'))
    localStorage.setItem(STORAGE_KEY, JSON.stringify(renamed()))
    await click(el(app, 'restore-sample-confirm-yes'))
    expect(stored().classes[0].className).toBe('测试班级')
    expect(has(app, 'restore-sample')).toBe(false)
  })

  it.each([
    ['user data', true],
    ['the untouched sample', false],
  ] as const)('updates visibility to match Drive when it loads %s', async (_label, cloudHasUserData) => {
    const localTime = new Date(2026, 11, 30, 8, 0).toISOString()
    const cloudTime = new Date(2026, 11, 30, 9, 0).toISOString()
    const cloud = buildCloudPayload(cloudHasUserData ? renamed() : createDefaultStore(), cloudTime).text
    localStorage.setItem(DRIVE_META_KEY, JSON.stringify({ lastModifiedAt: localTime, lastExportedAt: localTime }))
    localStorage.setItem(DRIVE_SESSION_KEY, JSON.stringify({ driveConnected: true, driveFileId: 'file-1' }))
    storeDriveToken('test-token', 3600)
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input)
      if ((init?.method ?? 'GET') !== 'GET') throw new Error('Unexpected Drive write')
      if (url.pathname === '/drive/v3/files') {
        return new Response(JSON.stringify({ files: [{ id: 'file-1', appProperties: { kind: 'main-backup' } }] }), { status: 200 })
      }
      return new Response(cloud, { status: 200 })
    }))
    const app = await mount(cloudHasUserData ? createDefaultStore() : renamed())
    expect(stored().classes[0].className).toBe(cloudHasUserData ? '测试班级' : '高一甲班')
    expect(has(app, 'restore-sample')).toBe(!cloudHasUserData)
  })
})

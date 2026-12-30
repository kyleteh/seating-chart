import { describe, expect, it, vi } from 'vitest'
import { createEmptyClass } from './sample'
import { DEFAULT_PRINT_STYLE } from './printStyle'
import { emptyDriveMeta, markDriveModified } from './driveGuard'
import {
  browserDriveRequest,
  buildCloudPayload,
  createDriveWriteQueue,
  openCloudArchive,
  type DriveHttpRequest,
  type DriveRequester,
} from './driveSync'
import type { AppStore } from './types'

function store(): AppStore {
  const project = createEmptyClass('云端班')
  project.id = 'class_cloud'
  return { version: 1, activeClassId: project.id, classes: [project], printStyle: structuredClone(DEFAULT_PRINT_STYLE) }
}

function mockDrive(handlers: {
  list?: (query: string) => { files: Array<{ id: string; name?: string; appProperties?: Record<string, string> }> }
  download?: (id: string) => { status: number; body: string }
  create?: (body: string) => { status: number; body: string }
  patch?: (id: string, body: string) => Promise<{ status: number; body: string }> | { status: number; body: string }
}): { request: DriveRequester; calls: DriveHttpRequest[] } {
  const calls: DriveHttpRequest[] = []
  const request: DriveRequester = async (req) => {
    calls.push(req)
    const url = new URL(req.url)
    if (req.method === 'GET' && url.pathname === '/drive/v3/files') {
      return { status: 200, body: JSON.stringify(handlers.list?.(url.searchParams.get('q') ?? '') ?? { files: [] }) }
    }
    if (req.method === 'GET' && url.searchParams.get('alt') === 'media') {
      const id = decodeURIComponent(url.pathname.split('/').pop() ?? '')
      return handlers.download?.(id) ?? { status: 404, body: '' }
    }
    if (req.method === 'POST') return handlers.create?.(req.body ?? '') ?? { status: 200, body: JSON.stringify({ id: 'created' }) }
    if (req.method === 'PATCH') {
      const id = decodeURIComponent(url.pathname.split('/').pop() ?? '')
      return (await handlers.patch?.(id, req.body ?? '')) ?? { status: 200, body: '{}' }
    }
    return { status: 500, body: '' }
  }
  return { request, calls }
}

describe('Google Drive single-file sync', () => {
  it('creates the fixed archive once when Drive has no matching file', async () => {
    const payload = buildCloudPayload(store(), null, new Date('2026-12-21T01:00:00.000Z'))
    const drive = mockDrive({
      list: () => ({ files: [] }),
      create: (body) => {
        expect(body).toContain('班级座位表编排器_云端存档.json')
        expect(body).toContain('"app":"seating-chart-editor"')
        expect(body).toContain('"kind":"main-backup"')
        expect(body).toContain(payload.text)
        return { status: 200, body: JSON.stringify({ id: 'file-new' }) }
      },
    })
    const result = await openCloudArchive({ request: drive.request, local: emptyDriveMeta(), payload: payload.text })
    expect(result).toEqual({ kind: 'created', fileId: 'file-new' })
    const queries = drive.calls.filter((call) => call.method === 'GET').map((call) => new URL(call.url).searchParams.get('q'))
    expect(queries[0]).toContain("appProperties has { key='app' and value='seating-chart-editor' }")
    expect(queries[0]).toContain('trashed=false')
    expect(queries[1]).toContain("name='班级座位表编排器_云端存档.json'")
    expect(drive.calls.filter((call) => call.method === 'POST')).toHaveLength(1)
  })

  it('automatically reads a newer cloud copy when local data is clean', async () => {
    const cloud = buildCloudPayload(store(), '2026-12-21T03:00:00.000Z', new Date('2026-12-21T03:00:00.000Z'))
    const drive = mockDrive({
      list: (query) => (query.includes('appProperties') ? { files: [{ id: 'file-1', appProperties: { app: 'seating-chart-editor', kind: 'main-backup' } }] } : { files: [] }),
      download: () => ({ status: 200, body: cloud.text }),
    })
    const stamp = '2026-12-21T02:00:00.000Z'
    const local = { lastModifiedAt: stamp, lastExportedAt: stamp }
    const result = await openCloudArchive({ request: drive.request, local, payload: '{}' })
    expect(result.kind).toBe('loaded')
    if (result.kind === 'loaded') {
      expect(result.fileId).toBe('file-1')
      expect(result.text).toContain('云端班')
    }
    expect(drive.calls.some((call) => call.method === 'POST' || call.method === 'PATCH')).toBe(false)
  })

  it('asks before overwriting newer unsynced local edits', async () => {
    const cloud = buildCloudPayload(store(), '2026-12-21T01:00:00.000Z', new Date('2026-12-21T01:00:00.000Z'))
    const drive = mockDrive({
      list: () => ({ files: [{ id: 'file-1', appProperties: { kind: 'main-backup' } }] }),
      download: () => ({ status: 200, body: cloud.text }),
    })
    const local = markDriveModified(emptyDriveMeta(), new Date('2026-12-21T04:00:00.000Z'))
    const result = await openCloudArchive({ request: drive.request, local, payload: '{"local":true}' })
    expect(result).toMatchObject({
      kind: 'conflict',
      fileId: 'file-1',
      cloudTime: '2026-12-21T01:00:00.000Z',
      localTime: '2026-12-21T04:00:00.000Z',
    })
    expect(drive.calls.some((call) => call.method === 'POST' || call.method === 'PATCH')).toBe(false)
  })

  it('debounces edits into one PATCH and serializes a later write to the same file id', async () => {
    let payload = 'v1'
    let fileId = 'file-1'
    let releaseFirst: () => void = () => {}
    let patches = 0
    const seen: string[] = []
    const drive = mockDrive({
      patch: async (id, body) => {
        patches += 1
        seen.push(`${id}:${body}`)
        if (patches === 1) await new Promise<void>((resolve) => { releaseFirst = resolve })
        return { status: 200, body: '{}' }
      },
    })
    const timerBox: { run: (() => void) | null } = { run: null }
    const queue = createDriveWriteQueue({
      request: drive.request,
      getFileId: () => fileId,
      setFileId: (id) => { fileId = id },
      getPayload: () => ({ text: payload, modifiedAt: '2026-12-21T05:00:00.000Z' }),
      schedule: (fn) => {
        timerBox.run = fn
        return 7
      },
      cancel: () => {
        timerBox.run = null
      },
      debounceMs: 1500,
    })

    void queue.noteEdit(false)
    payload = 'v2'
    void queue.noteEdit(false)
    expect(patches).toBe(0)
    timerBox.run?.()
    await Promise.resolve()
    expect(patches).toBe(1)
    expect(seen[0]).toBe('file-1:v2')

    payload = 'v3'
    const second = queue.noteEdit(true)
    await Promise.resolve()
    expect(patches).toBe(1)
    releaseFirst()
    await second
    await queue.whenIdle()
    expect(seen).toEqual(['file-1:v2', 'file-1:v3'])
    expect(drive.calls.filter((call) => call.method === 'PATCH').every((call) => call.url.includes('file-1') && call.url.includes('uploadType=media'))).toBe(true)
  })

  it('recreates the archive once when PATCH returns 404 and keeps the new file id', async () => {
    let fileId: string | null = 'file-old'
    const drive = mockDrive({
      patch: () => ({ status: 404, body: '' }),
      create: (body) => {
        expect(body).toContain('"kind":"main-backup"')
        expect(body).toContain('latest-local')
        return { status: 200, body: JSON.stringify({ id: 'file-new' }) }
      },
    })
    const queue = createDriveWriteQueue({
      request: drive.request,
      getFileId: () => fileId,
      setFileId: (id) => { fileId = id },
      getPayload: () => ({ text: 'latest-local', modifiedAt: '2026-12-21T06:00:00.000Z' }),
      schedule: () => 1,
      cancel: () => undefined,
    })
    await queue.noteEdit(true)
    expect(fileId).toBe('file-new')
    expect(drive.calls.filter((call) => call.method === 'PATCH')).toHaveLength(1)
    expect(drive.calls.filter((call) => call.method === 'POST')).toHaveLength(1)
    expect(drive.calls.find((call) => call.method === 'PATCH')?.url).toContain('file-old')
  })

  it('sends the bearer token with Drive API calls', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await browserDriveRequest(() => 'tok-1')({ method: 'GET', url: 'https://www.googleapis.com/drive/v3/files/x?alt=media' })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://www.googleapis.com/drive/v3/files/x?alt=media',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer tok-1' }) }),
    )
    vi.unstubAllGlobals()
  })
})

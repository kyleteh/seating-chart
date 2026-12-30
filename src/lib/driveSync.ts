import { applyBackup, parseBackupText, serializeBackup } from './backup'
import { DRIVE_APP, DRIVE_DEBOUNCE_MS, DRIVE_FILE_NAME, DRIVE_KIND, DRIVE_SESSION_KEY } from './driveConfig'
import { isDriveDirty, type DriveMeta } from './driveGuard'
import type { AppStore } from './types'

export interface DriveSession {
  driveConnected: boolean
  driveFileId: string | null
}

export interface DriveHttpRequest {
  method: 'GET' | 'POST' | 'PATCH'
  url: string
  body?: string
  contentType?: string
}

export interface DriveHttpResponse {
  status: number
  body: string
}

export type DriveRequester = (request: DriveHttpRequest) => Promise<DriveHttpResponse>

export interface CloudClock {
  lastModifiedAt: string | null
  exportedAt: string | null
}

export type CloudChoice = 'use-cloud' | 'ask'

export type OpenCloudResult =
  | { kind: 'created'; fileId: string }
  | { kind: 'loaded'; fileId: string; text: string }
  | { kind: 'conflict'; fileId: string; text: string; cloudTime: string | null; localTime: string | null }
  | { kind: 'error'; message: string; status?: number }

export class DriveStatusError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'DriveStatusError'
    this.status = status
  }
}

const APP_QUERY = `appProperties has { key='app' and value='${DRIVE_APP}' } and trashed=false`
const NAME_QUERY = `name='${DRIVE_FILE_NAME}' and trashed=false`

type ListedFile = { id: string; name?: string; appProperties?: Record<string, string> }

export function emptyDriveSession(): DriveSession {
  return { driveConnected: false, driveFileId: null }
}

export function readDriveSession(storage: Pick<Storage, 'getItem'>): DriveSession {
  try {
    const raw = storage.getItem(DRIVE_SESSION_KEY)
    if (!raw) return emptyDriveSession()
    const value = JSON.parse(raw) as Partial<DriveSession>
    return {
      driveConnected: value.driveConnected === true,
      driveFileId: typeof value.driveFileId === 'string' && value.driveFileId ? value.driveFileId : null,
    }
  } catch {
    return emptyDriveSession()
  }
}

export function writeDriveSession(storage: Pick<Storage, 'setItem'>, session: DriveSession): void {
  storage.setItem(DRIVE_SESSION_KEY, JSON.stringify(session))
}

export function buildCloudPayload(store: AppStore, lastModifiedAt: string | null, now = new Date()): { text: string; modifiedAt: string } {
  const exportedAt = now.toISOString()
  const modifiedAt = lastModifiedAt ?? exportedAt
  const raw = JSON.parse(serializeBackup(store, 'all', store.activeClassId, now)) as Record<string, unknown>
  raw.lastModifiedAt = modifiedAt
  raw.app = DRIVE_APP
  return { text: JSON.stringify(raw), modifiedAt }
}

export function cloudClockFromText(text: string): CloudClock {
  const value = JSON.parse(text) as { lastModifiedAt?: unknown; exportedAt?: unknown }
  return {
    lastModifiedAt: typeof value.lastModifiedAt === 'string' ? value.lastModifiedAt : null,
    exportedAt: typeof value.exportedAt === 'string' ? value.exportedAt : null,
  }
}

export function sameArchiveContent(a: string, b: string): boolean {
  if (a === b) return true
  try {
    const content = (text: string) => {
      const parsed = parseBackupText(text)
      return JSON.stringify([parsed.classes, parsed.activeClassId, parsed.printStyle])
    }
    return content(a) === content(b)
  } catch {
    return false
  }
}

export function decideCloudVsLocal(local: DriveMeta, identical = false): CloudChoice {
  if (!isDriveDirty(local) || identical) return 'use-cloud'
  return 'ask'
}

export function storeFromCloudText(text: string, current: AppStore): AppStore {
  return applyBackup(current, parseBackupText(text), 'replace')
}

export function browserDriveRequest(getToken: () => string): DriveRequester {
  return async (request) => {
    const headers: Record<string, string> = { Authorization: `Bearer ${getToken()}` }
    if (request.contentType) headers['Content-Type'] = request.contentType
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const response = await fetch(request.url, {
        method: request.method,
        headers,
        body: request.body,
        signal: controller.signal,
      })
      return { status: response.status, body: await response.text() }
    } finally {
      clearTimeout(timer)
    }
  }
}

function assertOk(response: DriveHttpResponse, fallback: string): void {
  if (response.status === 401 || response.status === 403) {
    throw new DriveStatusError(response.status, '需要重新登录 Google Drive')
  }
  if (response.status < 200 || response.status >= 300) {
    throw new DriveStatusError(response.status, fallback)
  }
}

async function listFiles(request: DriveRequester, query: string): Promise<ListedFile[]> {
  const params = new URLSearchParams({
    q: query,
    spaces: 'drive',
    fields: 'files(id,name,appProperties)',
    pageSize: '10',
  })
  const response = await request({
    method: 'GET',
    url: `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
  })
  assertOk(response, '读取 Google Drive 失败')
  const parsed = JSON.parse(response.body) as { files?: ListedFile[] }
  return (parsed.files ?? []).filter((file) => Boolean(file.id))
}

export async function findCloudFile(request: DriveRequester): Promise<string | null> {
  const byApp = await listFiles(request, APP_QUERY)
  const preferred = byApp.find((file) => file.appProperties?.kind === DRIVE_KIND) ?? byApp[0]
  if (preferred) return preferred.id
  const byName = await listFiles(request, NAME_QUERY)
  return byName[0]?.id ?? null
}

export async function downloadCloudFile(request: DriveRequester, fileId: string): Promise<string> {
  const response = await request({
    method: 'GET',
    url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
  })
  if (response.status === 404) throw new DriveStatusError(404, '云端存档不存在')
  assertOk(response, '读取 Google Drive 失败')
  return response.body
}

function multipartBody(payload: string): { body: string; contentType: string } {
  const boundary = `seating_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`
  const meta = {
    name: DRIVE_FILE_NAME,
    mimeType: 'application/json',
    appProperties: { app: DRIVE_APP, kind: DRIVE_KIND },
  }
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(meta),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    payload,
    `--${boundary}--`,
    '',
  ].join('\r\n')
  return { body, contentType: `multipart/related; boundary=${boundary}` }
}

export async function createCloudFile(request: DriveRequester, payload: string): Promise<string> {
  const packed = multipartBody(payload)
  const response = await request({
    method: 'POST',
    url: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    contentType: packed.contentType,
    body: packed.body,
  })
  assertOk(response, '建立 Google Drive 存档失败')
  const parsed = JSON.parse(response.body) as { id?: unknown }
  if (typeof parsed.id !== 'string' || !parsed.id) throw new DriveStatusError(response.status, '建立 Google Drive 存档失败')
  return parsed.id
}

export async function patchCloudFile(request: DriveRequester, fileId: string, payload: string): Promise<'ok' | 'missing'> {
  const response = await request({
    method: 'PATCH',
    url: `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`,
    contentType: 'application/json; charset=UTF-8',
    body: payload,
  })
  if (response.status === 404) return 'missing'
  assertOk(response, '同步到 Drive 失败')
  return 'ok'
}

export async function pushCloudFile(
  request: DriveRequester,
  fileId: string | null,
  payload: string,
): Promise<{ fileId: string; recreated: boolean }> {
  if (!fileId) {
    return { fileId: await createCloudFile(request, payload), recreated: false }
  }
  const patched = await patchCloudFile(request, fileId, payload)
  if (patched === 'ok') return { fileId, recreated: false }
  return { fileId: await createCloudFile(request, payload), recreated: true }
}

export function decideLoadedCloud(fileId: string, text: string, local: DriveMeta, localPayload: string): OpenCloudResult {
  const clock = cloudClockFromText(text)
  if (decideCloudVsLocal(local, sameArchiveContent(text, localPayload)) === 'use-cloud') return { kind: 'loaded', fileId, text }
  return {
    kind: 'conflict',
    fileId,
    text,
    cloudTime: clock.lastModifiedAt || clock.exportedAt,
    localTime: local.lastModifiedAt,
  }
}

export async function openCloudArchive(args: {
  request: DriveRequester
  local: DriveMeta
  payload: string
  cachedFileId?: string | null
}): Promise<OpenCloudResult> {
  try {
    let fileId = await findCloudFile(args.request)
    if (!fileId && args.cachedFileId) {
      try {
        const text = await downloadCloudFile(args.request, args.cachedFileId)
        return decideLoadedCloud(args.cachedFileId, text, args.local, args.payload)
      } catch (error) {
        if (!(error instanceof DriveStatusError) || error.status !== 404) throw error
      }
    }
    if (!fileId) {
      const created = await createCloudFile(args.request, args.payload)
      return { kind: 'created', fileId: created }
    }
    const text = await downloadCloudFile(args.request, fileId)
    return decideLoadedCloud(fileId, text, args.local, args.payload)
  } catch (error) {
    if (error instanceof DriveStatusError) return { kind: 'error', message: error.message, status: error.status }
    return { kind: 'error', message: '连接 Google Drive 失败' }
  }
}

export interface DriveWriteQueue {
  noteEdit: (immediate?: boolean) => Promise<void>
  flush: () => Promise<void>
  whenIdle: () => Promise<void>
}

export function createDriveWriteQueue(options: {
  request: DriveRequester
  getFileId: () => string | null
  setFileId: (fileId: string) => void
  getPayload: () => { text: string; modifiedAt: string }
  debounceMs?: number
  schedule?: (fn: () => void, ms: number) => number
  cancel?: (id: number) => void
  checkBeforeWrite?: (payload: string) => Promise<boolean>
  onSyncing?: () => void
  onSynced?: (modifiedAt: string, syncedAt: string) => void
  onError?: (error: unknown) => void
  now?: () => Date
  /** Serialize the check-and-write step, e.g. across tabs of the same browser. */
  runExclusive?: <T>(task: () => Promise<T>) => Promise<T>
}): DriveWriteQueue {
  const debounceMs = options.debounceMs ?? DRIVE_DEBOUNCE_MS
  const schedule = options.schedule ?? ((fn: () => void, ms: number) => setTimeout(fn, ms) as unknown as number)
  const cancel = options.cancel ?? ((id: number) => clearTimeout(id))
  const now = options.now ?? (() => new Date())
  let timer: number | null = null
  let pending = false
  let chain: Promise<void> = Promise.resolve()

  const enqueue = (task: () => Promise<void>): Promise<void> => {
    const run = chain.then(task, task)
    chain = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  const pushLatest = async (): Promise<void> => {
    if (options.runExclusive) return options.runExclusive(pushLatestNow)
    return pushLatestNow()
  }

  const pushLatestNow = async (): Promise<void> => {
    pending = false
    let payload = options.getPayload()
    options.onSyncing?.()
    try {
      if (options.checkBeforeWrite) {
        const allowed = await options.checkBeforeWrite(payload.text)
        if (!allowed) return
        // Include edits made while checking the cloud archive.
        payload = options.getPayload()
      }
      const result = await pushCloudFile(options.request, options.getFileId(), payload.text)
      options.setFileId(result.fileId)
      options.onSynced?.(payload.modifiedAt, now().toISOString())
    } catch (error) {
      pending = true
      options.onError?.(error)
      throw error
    }
  }

  const noteEdit = (immediate = false): Promise<void> => {
    pending = true
    if (timer !== null) {
      cancel(timer)
      timer = null
    }
    if (immediate) return enqueue(pushLatest)
    timer = schedule(() => {
      timer = null
      if (pending) void enqueue(pushLatest)
    }, debounceMs)
    return Promise.resolve()
  }

  const flush = (): Promise<void> => {
    if (timer !== null) {
      cancel(timer)
      timer = null
    }
    if (!pending) return chain
    return enqueue(pushLatest)
  }

  return { noteEdit, flush, whenIdle: () => chain }
}

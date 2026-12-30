import { STORAGE_KEY } from './storage'

export const HAS_USED_KEY = 'classroom-seating-chart-has-used'
export const DRIVE_META_KEY = 'classroom-seating-chart-drive-meta'
export const SESSION_REMINDER_KEY = 'classroom-seating-chart-drive-reminder'

export interface DriveMeta {
  lastModifiedAt: string | null
  lastExportedAt: string | null
}

export type BackupFreshness = 'newer' | 'older' | 'unknown'

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = Pick<Storage, 'getItem' | 'setItem'>

export function emptyDriveMeta(): DriveMeta {
  return { lastModifiedAt: null, lastExportedAt: null }
}

export function hasUsedBefore(storage: ReadableStorage): boolean {
  return storage.getItem(HAS_USED_KEY) === '1' || Boolean(storage.getItem(STORAGE_KEY))
}

export function markHasUsedBefore(storage: WritableStorage): void {
  storage.setItem(HAS_USED_KEY, '1')
}

export function readDriveMeta(storage: ReadableStorage): DriveMeta {
  try {
    const raw = storage.getItem(DRIVE_META_KEY)
    if (!raw) return emptyDriveMeta()
    const value = JSON.parse(raw) as Partial<DriveMeta>
    return {
      lastModifiedAt: typeof value.lastModifiedAt === 'string' ? value.lastModifiedAt : null,
      lastExportedAt: typeof value.lastExportedAt === 'string' ? value.lastExportedAt : null,
    }
  } catch {
    return emptyDriveMeta()
  }
}

export function writeDriveMeta(storage: WritableStorage, meta: DriveMeta): void {
  storage.setItem(DRIVE_META_KEY, JSON.stringify(meta))
}

export function isDriveDirty(meta: DriveMeta): boolean {
  if (!meta.lastModifiedAt) return false
  if (!meta.lastExportedAt) return true
  return meta.lastModifiedAt > meta.lastExportedAt
}

export function markDriveModified(meta: DriveMeta, now = new Date()): DriveMeta {
  // Keep a new edit dirty even if the cloud device's clock was ahead or the edit is in the same millisecond.
  const synced = meta.lastExportedAt ? Date.parse(meta.lastExportedAt) : NaN
  const time = !Number.isNaN(synced) && now.getTime() <= synced ? synced + 1 : now.getTime()
  return { ...meta, lastModifiedAt: new Date(time).toISOString() }
}

/** Adopt a cloud archive while preserving the time that archive was actually saved. */
export function markDriveCloudAdopted(cloudTime: string | null, now = new Date()): DriveMeta {
  if (!cloudTime || Number.isNaN(new Date(cloudTime).getTime())) {
    return { lastModifiedAt: null, lastExportedAt: now.toISOString() }
  }
  const stamp = new Date(cloudTime).toISOString()
  return { lastModifiedAt: stamp, lastExportedAt: stamp }
}

export function markDriveExported(meta: DriveMeta, now = new Date()): DriveMeta {
  return { ...meta, lastExportedAt: now.toISOString() }
}

export function markDriveImported(now = new Date()): DriveMeta {
  const stamp = now.toISOString()
  return { lastModifiedAt: stamp, lastExportedAt: stamp }
}

/** Advance the exported stamp without hiding a newer local edit that landed mid-upload. */
export function markDriveSyncedThrough(meta: DriveMeta, syncedModifiedAt: string | null, now = new Date()): DriveMeta {
  const stamp = syncedModifiedAt ?? now.toISOString()
  const lastModifiedAt = meta.lastModifiedAt ?? stamp
  const lastExportedAt = meta.lastExportedAt && meta.lastExportedAt >= stamp ? meta.lastExportedAt : stamp
  return { lastModifiedAt, lastExportedAt }
}

export function compareBackupFreshness(exportedAt: string | null, lastModifiedAt: string | null): BackupFreshness {
  if (!lastModifiedAt) return 'newer'
  if (!exportedAt) return 'unknown'
  return exportedAt >= lastModifiedAt ? 'newer' : 'older'
}

export function formatBackupClock(iso: string, withSeconds = false): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  const second = String(date.getSeconds()).padStart(2, '0')
  return withSeconds ? `${month}/${day} ${hour}:${minute}:${second}` : `${month}/${day} ${hour}:${minute}`
}

export function formatBackupTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function sessionReminderSeen(storage: ReadableStorage): boolean {
  return storage.getItem(SESSION_REMINDER_KEY) === '1'
}

export function markSessionReminderSeen(storage: WritableStorage): void {
  storage.setItem(SESSION_REMINDER_KEY, '1')
}

import { describe, expect, it } from 'vitest'
import { STORAGE_KEY } from './storage'
import {
  DRIVE_META_KEY,
  HAS_USED_KEY,
  compareBackupFreshness,
  emptyDriveMeta,
  hasUsedBefore,
  isDriveDirty,
  markDriveExported,
  markDriveImported,
  markDriveModified,
  markHasUsedBefore,
  readDriveMeta,
} from './driveGuard'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return {
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value
    },
  }
}

describe('drive backup guard', () => {
  it('treats a brand-new browser as unused and existing saved state as already used', () => {
    expect(hasUsedBefore(memoryStorage())).toBe(false)
    expect(hasUsedBefore(memoryStorage({ [STORAGE_KEY]: '{}' }))).toBe(true)
    const storage = memoryStorage()
    markHasUsedBefore(storage)
    expect(storage.getItem(HAS_USED_KEY)).toBe('1')
    expect(hasUsedBefore(storage)).toBe(true)
  })

  it('marks edits dirty, clears dirty only after a successful export, and stays dirty after cancel', () => {
    const edited = markDriveModified(emptyDriveMeta(), new Date('2026-12-21T10:00:00.000Z'))
    expect(isDriveDirty(edited)).toBe(true)

    const cancelled = edited
    expect(isDriveDirty(cancelled)).toBe(true)

    const exported = markDriveExported(edited, new Date('2026-12-21T10:05:00.000Z'))
    expect(isDriveDirty(exported)).toBe(false)

    const editedAgain = markDriveModified(exported, new Date('2026-12-21T10:06:00.000Z'))
    expect(isDriveDirty(editedAgain)).toBe(true)
  })

  it('treats a freshly imported backup as clean', () => {
    const imported = markDriveImported(new Date('2026-12-21T11:00:00.000Z'))
    expect(imported.lastModifiedAt).toBe(imported.lastExportedAt)
    expect(isDriveDirty(imported)).toBe(false)
    expect(readDriveMeta(memoryStorage({ [DRIVE_META_KEY]: JSON.stringify(imported) }))).toEqual(imported)
  })

  it('warns when the chosen backup is older than the current page', () => {
    expect(compareBackupFreshness('2026-12-21T12:00:00.000Z', '2026-12-21T11:00:00.000Z')).toBe('newer')
    expect(compareBackupFreshness('2026-12-21T12:00:00.000Z', null)).toBe('newer')
    expect(compareBackupFreshness('2026-12-21T10:00:00.000Z', '2026-12-21T11:00:00.000Z')).toBe('older')
    expect(compareBackupFreshness(null, '2026-12-21T11:00:00.000Z')).toBe('unknown')
  })
})

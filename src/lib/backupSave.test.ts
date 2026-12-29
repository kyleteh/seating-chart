import { describe, expect, it, vi } from 'vitest'
import { isAbortError, saveBackupFile, type BackupSaveDeps } from './backupSave'

function backupFile(): File {
  return new File(['{"kind":"seating-chart-backup"}'], '座位表备份_全部班级_2026-12-21.json', { type: 'application/json' })
}

function abortError(): Error {
  const error = new Error('cancelled')
  error.name = 'AbortError'
  return error
}

describe('backup save cascade', () => {
  it('shares the file when the browser can share files', async () => {
    const share = vi.fn(async () => undefined)
    const download = vi.fn()
    const deps: BackupSaveDeps = {
      canShare: () => true,
      share,
      download,
    }
    await expect(saveBackupFile(backupFile(), 'smart', deps)).resolves.toBe('shared')
    expect(share).toHaveBeenCalledOnce()
    expect(download).not.toHaveBeenCalled()
  })

  it('treats a cancelled share sheet as a silent cancel', async () => {
    const download = vi.fn()
    const deps: BackupSaveDeps = {
      canShare: () => true,
      share: async () => {
        throw abortError()
      },
      download,
    }
    await expect(saveBackupFile(backupFile(), 'smart', deps)).resolves.toBe('cancelled')
    expect(download).not.toHaveBeenCalled()
    expect(isAbortError(abortError())).toBe(true)
  })

  it('saves through the file picker when sharing is unavailable', async () => {
    const write = vi.fn(async () => undefined)
    const close = vi.fn(async () => undefined)
    const download = vi.fn()
    const deps: BackupSaveDeps = {
      canShare: () => false,
      share: async () => undefined,
      showSaveFilePicker: async () => ({
        createWritable: async () => ({ write, close }),
      }),
      download,
    }
    await expect(saveBackupFile(backupFile(), 'smart', deps)).resolves.toBe('saved')
    expect(write).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
    expect(download).not.toHaveBeenCalled()
  })

  it('falls back to a download when the picker is blocked, and stays quiet if the picker is cancelled', async () => {
    const download = vi.fn()
    const blocked: BackupSaveDeps = {
      showSaveFilePicker: async () => {
        throw new Error('blocked')
      },
      download,
    }
    await expect(saveBackupFile(backupFile(), 'smart', blocked)).resolves.toBe('downloaded')
    expect(download).toHaveBeenCalledOnce()

    const cancelledDownload = vi.fn()
    await expect(
      saveBackupFile(backupFile(), 'smart', {
        showSaveFilePicker: async () => {
          throw abortError()
        },
        download: cancelledDownload,
      }),
    ).resolves.toBe('cancelled')
    expect(cancelledDownload).not.toHaveBeenCalled()
  })

  it('downloads directly when asked, without opening the share sheet', async () => {
    const share = vi.fn(async () => undefined)
    const download = vi.fn()
    await expect(
      saveBackupFile(backupFile(), 'download', {
        canShare: () => true,
        share,
        download,
      }),
    ).resolves.toBe('downloaded')
    expect(share).not.toHaveBeenCalled()
    expect(download).toHaveBeenCalledOnce()
  })
})

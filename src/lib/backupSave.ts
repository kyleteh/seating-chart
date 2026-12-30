import { t } from '../i18n'
export type BackupSaveResult = 'shared' | 'saved' | 'downloaded' | 'cancelled'

export interface BackupFileHandle {
  createWritable: () => Promise<{
    write: (data: Blob) => Promise<void>
    close: () => Promise<void>
  }>
}

export interface BackupSaveDeps {
  canShare?: (data: ShareData) => boolean
  share?: (data: ShareData) => Promise<void>
  showSaveFilePicker?: (options: {
    suggestedName: string
    types: Array<{ description: string; accept: Record<string, string[]> }>
  }) => Promise<BackupFileHandle>
  download: (filename: string, blob: Blob) => void
}

export function isAbortError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'name' in error && (error as { name?: string }).name === 'AbortError')
}

export function browserBackupSaveDeps(download: BackupSaveDeps['download']): BackupSaveDeps {
  const nav = typeof navigator === 'undefined' ? undefined : navigator
  const picker = typeof window === 'undefined' ? undefined : (window as Window & { showSaveFilePicker?: BackupSaveDeps['showSaveFilePicker'] }).showSaveFilePicker
  return {
    canShare: nav?.canShare ? (data) => nav.canShare(data) : undefined,
    share: nav?.share ? (data) => nav.share(data) : undefined,
    showSaveFilePicker: picker ? (options) => picker(options) : undefined,
    download,
  }
}

async function downloadBackup(file: File, deps: BackupSaveDeps): Promise<BackupSaveResult> {
  deps.download(file.name, file)
  return 'downloaded'
}

export async function saveBackupFile(file: File, mode: 'smart' | 'download', deps: BackupSaveDeps): Promise<BackupSaveResult> {
  if (mode === 'download') return downloadBackup(file, deps)

  if (deps.canShare && deps.share) {
    const payload = { files: [file], title: t('backupShareTitle'), text: t('backupShareText') }
    try {
      if (deps.canShare(payload)) {
        await deps.share(payload)
        return 'shared'
      }
    } catch (error) {
      if (isAbortError(error)) return 'cancelled'
    }
  }

  if (deps.showSaveFilePicker) {
    try {
      const handle = await deps.showSaveFilePicker({
        suggestedName: file.name,
        types: [{ description: t('backupShareTitle'), accept: { 'application/json': ['.json'] } }],
      })
      const writable = await handle.createWritable()
      await writable.write(file)
      await writable.close()
      return 'saved'
    } catch (error) {
      if (isAbortError(error)) return 'cancelled'
    }
  }

  return downloadBackup(file, deps)
}

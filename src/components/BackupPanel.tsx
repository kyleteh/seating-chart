import { useState } from 'react'
import { backupFilename, serializeBackup, type BackupScope } from '../lib/backup'
import { browserBackupSaveDeps, saveBackupFile } from '../lib/backupSave'
import { downloadBlob } from '../lib/format'
import type { AppStore, ClassProject } from '../lib/types'
import { t } from '../i18n'

interface BackupPanelProps {
  store: AppStore
  project: ClassProject
  onRequestLoad: () => void
  onToast: (message: string) => void
}

export function BackupPanel({ store, project, onRequestLoad, onToast }: BackupPanelProps) {
  const [scope, setScope] = useState<BackupScope>('all')

  const save = async () => {
    const filename = backupFilename(scope, project.className)
    const file = new File([serializeBackup(store, scope, project.id)], filename, { type: 'application/json' })
    try {
      const result = await saveBackupFile(file, 'download', browserBackupSaveDeps(downloadBlob))
      if (result === 'cancelled') return
      onToast(t('backupDownloaded'))
    } catch {
      onToast(t('backupSaveFailed'))
    }
  }

  return (
    <section className="backup-panel local-backup" data-testid="backup-panel">
      <div className="saves-head">
        <strong>{t('backupTitle')}</strong>
      </div>
      <div className="backup-scope" role="group" aria-label={t('backupScope')}>
        <button
          className={`btn ${scope === 'all' ? 'active' : ''}`}
          type="button"
          data-testid="backup-scope-all"
          aria-pressed={scope === 'all'}
          onClick={() => setScope('all')}
        >
          {t('allClasses')}
        </button>
        <button
          className={`btn ${scope === 'class' ? 'active' : ''}`}
          type="button"
          data-testid="backup-scope-class"
          aria-pressed={scope === 'class'}
          onClick={() => setScope('class')}
        >
          {t('currentClass')}
        </button>
      </div>
      <div className="backup-actions">
        <button className="btn" type="button" data-testid="backup-download" onClick={() => void save()}>
          {t('exportJson')}
        </button>
        <button className="btn" type="button" data-testid="backup-load" onClick={onRequestLoad}>
          {t('importJson')}
        </button>
      </div>
      <p className="help">{t('backupHelp')}</p>
    </section>
  )
}

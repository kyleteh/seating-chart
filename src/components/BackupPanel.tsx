import { useState } from 'react'
import { backupFilename, serializeBackup, type BackupScope } from '../lib/backup'
import { browserBackupSaveDeps, saveBackupFile } from '../lib/backupSave'
import { downloadBlob } from '../lib/format'
import type { AppStore, ClassProject } from '../lib/types'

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
      onToast('已下载备份文件')
    } catch {
      onToast('备份没有保存成功')
    }
  }

  return (
    <section className="backup-panel local-backup" data-testid="backup-panel">
      <div className="saves-head">
        <strong>本地文件备份（可选）</strong>
      </div>
      <div className="backup-scope" role="group" aria-label="备份范围">
        <button
          className={`btn ${scope === 'all' ? 'active' : ''}`}
          type="button"
          data-testid="backup-scope-all"
          aria-pressed={scope === 'all'}
          onClick={() => setScope('all')}
        >
          全部班级
        </button>
        <button
          className={`btn ${scope === 'class' ? 'active' : ''}`}
          type="button"
          data-testid="backup-scope-class"
          aria-pressed={scope === 'class'}
          onClick={() => setScope('class')}
        >
          当前班级
        </button>
      </div>
      <div className="backup-actions">
        <button className="btn" type="button" data-testid="backup-download" onClick={() => void save()}>
          导出 .json
        </button>
        <button className="btn" type="button" data-testid="backup-load" onClick={onRequestLoad}>
          导入 .json
        </button>
      </div>
      <p className="help">需要时再把座位表存成 .json，或从本机文件恢复。登录 Google Drive 后会自动同步同一份云端存档。</p>
    </section>
  )
}

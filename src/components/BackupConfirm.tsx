import { compareBackupFreshness, formatBackupClock } from '../lib/driveGuard'
import type { BackupApplyMode, ParsedBackup } from '../lib/backup'

interface BackupConfirmProps {
  pending: ParsedBackup
  lastModifiedAt: string | null
  onConfirm: (mode: BackupApplyMode) => void
  onCancel: () => void
}

export function BackupConfirm({ pending, lastModifiedAt, onConfirm, onCancel }: BackupConfirmProps) {
  const freshness = compareBackupFreshness(pending.preview.exportedAt, lastModifiedAt)
  const sameMinute =
    Boolean(pending.preview.exportedAt && lastModifiedAt) &&
    formatBackupClock(pending.preview.exportedAt ?? '') === formatBackupClock(lastModifiedAt ?? '')
  const fileClock = pending.preview.exportedAt ? formatBackupClock(pending.preview.exportedAt, sameMinute) : ''
  const localClock = lastModifiedAt ? formatBackupClock(lastModifiedAt, sameMinute) : ''

  return (
    <div className="overlay" data-testid="backup-confirm">
      <div className="modal backup-modal" role="dialog" aria-modal="true" aria-labelledby="backup-confirm-title">
        <h2 id="backup-confirm-title">确认读取备份</h2>
        {freshness === 'older' ? (
          <p className="backup-freshness older" data-testid="backup-freshness">
            注意：这份备份（{fileClock}）比当前页面（{localClock}）更旧，确定要用旧版覆盖吗？
          </p>
        ) : freshness === 'newer' ? (
          <p className="backup-freshness newer" data-testid="backup-freshness">
            这份备份较新{fileClock ? `（${fileClock}）` : ''}，可放心读取恢复
          </p>
        ) : (
          <p className="backup-freshness older" data-testid="backup-freshness">
            这份备份没有时间，请确认是不是最新的再读取
          </p>
        )}
        <p>
          {pending.preview.scope === 'all' ? '全部班级备份' : '单个班级备份'}
          {pending.preview.legacy ? '（旧版文件）' : ''}
        </p>
        <ul className="backup-preview">
          <li>班级：{pending.preview.classNames.join('、')}</li>
          <li>学生：{pending.preview.studentCount} 人</li>
          <li>存档：{pending.preview.saveCount} 个</li>
        </ul>
        <div className="backup-actions">
          {pending.scope === 'all' ? (
            <>
              <button className="btn primary" type="button" data-testid="backup-merge" onClick={() => onConfirm('merge')}>
                合并导入（保留现有其他班级）
              </button>
              <button className="btn danger" type="button" data-testid="backup-replace" onClick={() => onConfirm('replace')}>
                完全覆盖全部数据
              </button>
            </>
          ) : (
            <button className="btn primary" type="button" data-testid="backup-import-class" onClick={() => onConfirm('merge')}>
              导入此班级
            </button>
          )}
          <button className="btn" type="button" data-testid="backup-cancel" onClick={onCancel}>
            取消
          </button>
        </div>
      </div>
    </div>
  )
}

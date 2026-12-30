import type { BackupApplyMode, ParsedBackup } from '../lib/backup'
import { compareArchiveTimes, countsOf, type ArchiveCounts } from '../lib/archiveCompare'
import { ArchiveComparison } from './ArchiveComparison'

interface BackupConfirmProps {
  pending: ParsedBackup
  lastModifiedAt: string | null
  localCounts?: ArchiveCounts | null
  onConfirm: (mode: BackupApplyMode) => void
  onCancel: () => void
}

export function BackupConfirm({ pending, lastModifiedAt, localCounts, onConfirm, onCancel }: BackupConfirmProps) {
  const fileTime = pending.preview.exportedAt
  const { result, summary } = compareArchiveTimes(lastModifiedAt, fileTime)
  const warning =
    result === 'local' ? '注意：这份备份较旧，确定要用旧版覆盖吗？'
    : result === 'unknown' ? `${summary}。请确认是不是想要的备份再读取。`
    : result === 'equal' ? '两份时间相同，但内容仍可能不同，请确认后再读取。'
    : '这份备份较新，可放心读取恢复'

  return (
    <div className="overlay" data-testid="backup-confirm">
      <div className="modal backup-modal sync-modal" role="dialog" aria-modal="true" aria-labelledby="backup-confirm-title">
        <h2 id="backup-confirm-title">确认读取备份</h2>
        <ArchiveComparison kind="file" localTime={lastModifiedAt} otherTime={fileTime} localCounts={localCounts} otherCounts={countsOf(pending.classes)} />
        <p>{warning}</p>
        <p>
          {pending.preview.scope === 'all' ? '全部班级备份' : '单个班级备份'}
          {pending.preview.legacy ? '（旧版文件）' : ''}
        </p>
        <ul className="backup-preview">
          <li>班级：{pending.preview.classNames.join('、')}</li>
          <li>学生：{pending.preview.studentCount} 人</li>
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

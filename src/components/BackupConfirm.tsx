import type { BackupApplyMode, ParsedBackup } from '../lib/backup'
import { compareArchiveTimes, countsOf, type ArchiveCounts } from '../lib/archiveCompare'
import { ArchiveComparison } from './ArchiveComparison'
import { t } from '../i18n'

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
    result === 'local' ? t('backupOlderWarning')
    : result === 'unknown' ? t('backupUnknownWarning', { summary })
    : result === 'equal' ? t('backupEqualWarning')
    : t('backupNewerOk')

  return (
    <div className="overlay" data-testid="backup-confirm">
      <div className="modal backup-modal sync-modal" role="dialog" aria-modal="true" aria-labelledby="backup-confirm-title">
        <h2 id="backup-confirm-title">{t('backupConfirmTitle')}</h2>
        <ArchiveComparison kind="file" localTime={lastModifiedAt} otherTime={fileTime} localCounts={localCounts} otherCounts={countsOf(pending.classes)} />
        <p>{warning}</p>
        <p>
          {pending.preview.scope === 'all' ? t('backupAllClasses') : t('backupOneClass')}
          {pending.preview.legacy ? t('backupLegacy') : ''}
        </p>
        <ul className="backup-preview">
          <li>{t('backupClasses', { names: pending.preview.classNames.join(t('listSep')) })}</li>
          <li>{t('backupStudents', { n: pending.preview.studentCount })}</li>
        </ul>
        <div className="backup-actions">
          {pending.scope === 'all' ? (
            <>
              <button className="btn primary" type="button" data-testid="backup-merge" onClick={() => onConfirm('merge')}>
                {t('backupMerge')}
              </button>
              <button className="btn danger" type="button" data-testid="backup-replace" onClick={() => onConfirm('replace')}>
                {t('backupReplace')}
              </button>
            </>
          ) : (
            <button className="btn primary" type="button" data-testid="backup-import-class" onClick={() => onConfirm('merge')}>
              {t('backupImportClass')}
            </button>
          )}
          <button className="btn" type="button" data-testid="backup-cancel" onClick={onCancel}>
            {t('cancel')}
          </button>
        </div>
      </div>
    </div>
  )
}

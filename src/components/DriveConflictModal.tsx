import type { ReactNode } from 'react'
import { compareArchiveTimes, type ArchiveCounts } from '../lib/archiveCompare'
import { ArchiveComparison } from './ArchiveComparison'
import { t } from '../i18n'

interface DriveConflictModalProps {
  localTime: string | null
  cloudTime: string | null
  localCounts?: ArchiveCounts | null
  cloudCounts?: ArchiveCounts | null
  onKeepLocal: () => void
  onUseCloud: () => void
}

export function DriveConflictModal({ localTime, cloudTime, localCounts, cloudCounts, onKeepLocal, onUseCloud }: DriveConflictModalProps) {
  const { result } = compareArchiveTimes(localTime, cloudTime)
  const local: ReactNode = (
    <button key="local" className={`btn${result === 'local' ? ' primary' : ''}`} type="button" data-testid="drive-keep-local" onClick={onKeepLocal}>
      {result === 'local' ? t('conflictKeepLocalLatest') : t('conflictKeepLocal')}
    </button>
  )
  const cloud: ReactNode = (
    <button key="cloud" className={`btn${result === 'other' ? ' primary' : ''}`} type="button" data-testid="drive-use-cloud" onClick={onUseCloud}>
      {t('conflictUseCloud')}
    </button>
  )
  return (
    <div className="overlay sync-overlay" data-testid="drive-conflict">
      <div className="modal backup-modal sync-modal" role="dialog" aria-modal="true" aria-labelledby="drive-conflict-title">
        <h2 id="drive-conflict-title">{t('conflictTitle')}</h2>
        <p>{t('conflictBody')}</p>
        <ArchiveComparison kind="cloud" localTime={localTime} otherTime={cloudTime} localCounts={localCounts} otherCounts={cloudCounts} />
        <div className="onboarding-actions">
          {result === 'other' ? <>{cloud}{local}</> : <>{local}{cloud}</>}
        </div>
      </div>
    </div>
  )
}

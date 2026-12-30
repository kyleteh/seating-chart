import type { ReactNode } from 'react'
import { compareArchiveTimes, type ArchiveCounts } from '../lib/archiveCompare'
import { ArchiveComparison } from './ArchiveComparison'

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
      {result === 'local' ? '以本地最新为准并同步到 Drive' : '保留本地存档并同步到 Drive'}
    </button>
  )
  const cloud: ReactNode = (
    <button key="cloud" className={`btn${result === 'other' ? ' primary' : ''}`} type="button" data-testid="drive-use-cloud" onClick={onUseCloud}>
      以 Drive 云端为准覆盖本地
    </button>
  )
  return (
    <div className="overlay sync-overlay" data-testid="drive-conflict">
      <div className="modal backup-modal sync-modal" role="dialog" aria-modal="true" aria-labelledby="drive-conflict-title">
        <h2 id="drive-conflict-title">本地和 Google Drive 的存档不一样</h2>
        <p>本机有尚未同步的改动，和云端内容不同。请比较下面两份存档，选一份保留，另一份会被覆盖。</p>
        <ArchiveComparison kind="cloud" localTime={localTime} otherTime={cloudTime} localCounts={localCounts} otherCounts={cloudCounts} />
        <div className="onboarding-actions">
          {result === 'other' ? <>{cloud}{local}</> : <>{local}{cloud}</>}
        </div>
      </div>
    </div>
  )
}

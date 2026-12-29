import { formatBackupClock } from '../lib/driveGuard'

interface DriveConflictModalProps {
  localTime: string | null
  cloudTime: string | null
  onKeepLocal: () => void
  onUseCloud: () => void
}

function clock(iso: string | null): string {
  if (!iso) return '没有时间记录'
  return formatBackupClock(iso) || '没有时间记录'
}

export function DriveConflictModal({ localTime, cloudTime, onKeepLocal, onUseCloud }: DriveConflictModalProps) {
  return (
    <div className="overlay" data-testid="drive-conflict">
      <div className="modal backup-modal" role="dialog" aria-modal="true" aria-labelledby="drive-conflict-title">
        <h2 id="drive-conflict-title">本地和 Google Drive 的存档不一样</h2>
        <p>两边都有改动。请选一份保留，另一份会被覆盖。</p>
        <ul className="backup-preview">
          <li>本机最近修改：{clock(localTime)}</li>
          <li>Drive 云端：{clock(cloudTime)}</li>
        </ul>
        <div className="onboarding-actions">
          <button className="btn primary" type="button" data-testid="drive-keep-local" onClick={onKeepLocal}>
            以本地最新为准并同步到 Drive
          </button>
          <button className="btn" type="button" data-testid="drive-use-cloud" onClick={onUseCloud}>
            以 Drive 云端为准覆盖本地
          </button>
        </div>
      </div>
    </div>
  )
}

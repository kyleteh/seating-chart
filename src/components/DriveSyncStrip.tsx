import { formatBackupTime } from '../lib/driveGuard'

export type DriveStripPhase = 'signed-out' | 'reading' | 'syncing' | 'synced' | 'error' | 'reconnect' | 'conflict'

interface DriveSyncStripProps {
  phase: DriveStripPhase
  syncedAt: string | null
  onSignIn: () => void
  onSync: () => void
  onSignOut: () => void
  onRetry: () => void
  onReconnect: () => void
  notice?: string | null
}

export function DriveSyncStrip({ phase, syncedAt, onSignIn, onSync, onSignOut, onRetry, onReconnect, notice }: DriveSyncStripProps) {
  if (phase === 'reconnect') {
    return (
      <div className="drive-sync reconnect no-print" data-testid="drive-sync-bar" data-phase="reconnect">
        {notice ? <p className="drive-auth-notice" role="alert" data-testid="drive-auth-notice">{notice}</p> : null}
        <button className="drive-reconnect" type="button" data-testid="drive-reconnect" onClick={onReconnect}>
          点击重新连接 Google Drive 读取最新存档
        </button>
      </div>
    )
  }

  if (phase === 'signed-out') {
    return (
      <div className="drive-sync signed-out no-print" data-testid="drive-sync-bar" data-phase="signed-out">
        {notice ? <p className="drive-auth-notice" role="alert" data-testid="drive-auth-notice">{notice}</p> : null}
        <button className="btn" type="button" data-testid="drive-sign-in" onClick={onSignIn}>
          登录 Google Drive 自动同步
        </button>
      </div>
    )
  }

  const syncedLabel = `已同步到 Drive · ${syncedAt ? formatBackupTime(syncedAt) : ''}`
  const label =
    phase === 'reading'
      ? '正在从 Drive 读取…'
      : phase === 'syncing'
        ? '正在同步到 Drive…'
        : phase === 'error'
          ? '同步失败 · 点击重试'
          : phase === 'conflict'
            ? '本地与云端存档不一致'
            : syncedLabel
  const tone = phase === 'error' ? 'error' : phase === 'synced' ? 'synced' : phase === 'conflict' ? 'conflict' : 'busy'

  return (
    <div className={`drive-sync ${tone} no-print`} data-testid="drive-sync-bar" data-phase={phase}>
      {phase === 'error' ? (
        <button className="drive-sync-text linkish" type="button" data-testid="drive-retry" onClick={onRetry}>
          {label}
        </button>
      ) : (
        <span className="drive-sync-text">{label}</span>
      )}
      <span className="drive-sync-actions">
        <button className="btn" type="button" data-testid="drive-sync-now" onClick={onSync}>
          立即同步
        </button>
        <button className="btn" type="button" data-testid="drive-sign-out" onClick={onSignOut}>
          退出
        </button>
      </span>
    </div>
  )
}

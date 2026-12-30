import { formatBackupTime } from '../lib/driveGuard'
import { t } from '../i18n'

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
          {t('driveReconnect')}
        </button>
      </div>
    )
  }

  if (phase === 'signed-out') {
    return (
      <div className="drive-sync signed-out no-print" data-testid="drive-sync-bar" data-phase="signed-out">
        {notice ? <p className="drive-auth-notice" role="alert" data-testid="drive-auth-notice">{notice}</p> : null}
        <button className="btn" type="button" data-testid="drive-sign-in" onClick={onSignIn}>
          {t('driveSignIn')}
        </button>
      </div>
    )
  }

  const syncedLabel = t('driveSynced', { time: syncedAt ? formatBackupTime(syncedAt) : '' })
  const label =
    phase === 'reading'
      ? t('driveReading')
      : phase === 'syncing'
        ? t('driveSyncing')
        : phase === 'error'
          ? t('driveError')
          : phase === 'conflict'
            ? t('driveConflict')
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
          {t('driveSyncNow')}
        </button>
        <button className="btn" type="button" data-testid="drive-sign-out" onClick={onSignOut}>
          {t('driveSignOut')}
        </button>
      </span>
    </div>
  )
}

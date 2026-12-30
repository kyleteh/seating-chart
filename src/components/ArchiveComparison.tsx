import { compareArchiveTimes, formatArchiveTime, parseArchiveTime, type ArchiveCounts } from '../lib/archiveCompare'
import { getLang, t } from '../i18n'

interface ArchiveComparisonProps {
  localTime: string | null
  otherTime: string | null
  localCounts?: ArchiveCounts | null
  otherCounts?: ArchiveCounts | null
  kind: 'cloud' | 'file'
}

export function ArchiveComparison({ localTime, otherTime, localCounts, otherCounts, kind }: ArchiveComparisonProps) {
  const otherLabel = kind === 'cloud' ? t('cloudArchive') : t('importedFile')
  const comparison = compareArchiveTimes(localTime, otherTime, otherLabel, kind === 'cloud' ? t('cloudShort') : t('importedFile'))

  const side = (id: 'local' | 'other') => {
    const isLocal = id === 'local'
    const time = isLocal ? localTime : otherTime
    const counts = isLocal ? localCounts : otherCounts
    const newer = comparison.result === id
    const badge =
      comparison.result === 'unknown' ? null : comparison.result === 'equal' ? t('sameTime') : newer ? t('newer') : t('older')
    return (
      <div className={`archive-card${newer ? ' newer' : ''}`} data-testid={`compare-${id}`}>
        <div className="archive-card-head">
          <strong>{isLocal ? t('localArchive') : kind === 'cloud' ? t('cloudArchiveFull') : t('importedBackup')}</strong>
          {badge ? <span className={`archive-badge${newer ? ' newer' : ''}`}>{badge}</span> : null}
        </div>
        <div>
          {isLocal ? t('savedTime') : kind === 'cloud' ? t('savedTime') : t('exportedTime')}{getLang() === 'zh' ? '：' : ': '}
          {parseArchiveTime(time) !== null ? <time dateTime={time ?? undefined}>{formatArchiveTime(time)}</time> : t('noTime')}
        </div>
        {counts ? <div className="archive-counts">{t('archiveCounts', { classes: counts.classes, snapshots: counts.snapshots })}</div> : null}
      </div>
    )
  }

  return (
    <div className="archive-comparison">
      <p className={`backup-freshness ${comparison.result === 'equal' ? 'neutral' : 'compare'}`} data-testid={kind === 'file' ? 'backup-freshness' : 'drive-conflict-summary'}>
        {comparison.summary}
      </p>
      <div className="archive-cards">
        {side('local')}
        {side('other')}
      </div>
    </div>
  )
}

import { compareArchiveTimes, formatArchiveTime, parseArchiveTime, type ArchiveCounts } from '../lib/archiveCompare'

interface ArchiveComparisonProps {
  localTime: string | null
  otherTime: string | null
  localCounts?: ArchiveCounts | null
  otherCounts?: ArchiveCounts | null
  kind: 'cloud' | 'file'
}

export function ArchiveComparison({ localTime, otherTime, localCounts, otherCounts, kind }: ArchiveComparisonProps) {
  const otherLabel = kind === 'cloud' ? '云端存档' : '导入文件'
  const comparison = compareArchiveTimes(localTime, otherTime, otherLabel, kind === 'cloud' ? '云端' : '导入文件')

  const side = (id: 'local' | 'other') => {
    const isLocal = id === 'local'
    const time = isLocal ? localTime : otherTime
    const counts = isLocal ? localCounts : otherCounts
    const newer = comparison.result === id
    const badge =
      comparison.result === 'unknown' ? null : comparison.result === 'equal' ? '时间相同' : newer ? '较新' : '较旧'
    return (
      <div className={`archive-card${newer ? ' newer' : ''}`} data-testid={`compare-${id}`}>
        <div className="archive-card-head">
          <strong>{isLocal ? '本机存档' : kind === 'cloud' ? 'Google Drive 云端存档' : '导入的备份文件'}</strong>
          {badge ? <span className={`archive-badge${newer ? ' newer' : ''}`}>{badge}</span> : null}
        </div>
        <div>
          {isLocal ? '保存时间' : kind === 'cloud' ? '保存时间' : '导出时间'}：
          {parseArchiveTime(time) !== null ? <time dateTime={time ?? undefined}>{formatArchiveTime(time)}</time> : '没有时间记录'}
        </div>
        {counts ? <div className="archive-counts">{counts.classes} 个班级 · {counts.snapshots} 个快照</div> : null}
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

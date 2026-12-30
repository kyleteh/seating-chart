import type { AppStore, ClassProject } from './types'
import { parseBackupText } from './backup'
import { t } from '../i18n'

export interface ArchiveCounts {
  classes: number
  snapshots: number
}

export function countsOf(classes: ClassProject[]): ArchiveCounts {
  return {
    classes: classes.length,
    snapshots: classes.reduce((sum, item) => sum + item.snapshots.length, 0),
  }
}

export function countsOfStore(store: AppStore): ArchiveCounts {
  return countsOf(store.classes)
}

export function countsOfText(text: string): ArchiveCounts | null {
  try {
    return countsOf(parseBackupText(text).classes)
  } catch {
    return null
  }
}

export function parseArchiveTime(value: string | null | undefined): number | null {
  if (!value || !value.trim()) return null
  const time = new Date(value).getTime()
  return Number.isNaN(time) ? null : time
}

export function formatArchiveTime(value: string | null | undefined): string {
  const time = parseArchiveTime(value)
  if (time === null) return t('noTime')
  const d = new Date(time)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function formatDifference(ms: number): string {
  const minutes = Math.floor(Math.abs(ms) / 60000)
  if (minutes < 1) return t('lessThanMinute')
  if (minutes < 60) return t('minutes', { n: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    const rest = minutes % 60
    return rest ? t('hoursMinutes', { h: hours, m: rest }) : t('hours', { n: hours })
  }
  const days = Math.floor(hours / 24)
  const rest = hours % 24
  return rest ? t('daysHours', { d: days, h: rest }) : t('days', { n: days })
}

export type ComparisonResult = 'local' | 'other' | 'equal' | 'unknown'

export function compareArchiveTimes(
  localTime: string | null | undefined,
  otherTime: string | null | undefined,
  otherName?: string,
  otherShortName?: string,
): { result: ComparisonResult; summary: string } {
  otherName ??= t('cloudArchive')
  otherShortName ??= t('cloudShort')
  const local = parseArchiveTime(localTime)
  const other = parseArchiveTime(otherTime)
  if (local === null || other === null) {
    const missing = local === null && other === null ? t('neitherHasTime') : local === null ? t('localNoTime') : t('otherNoTime', { name: otherName })
    return { result: 'unknown', summary: t('cannotTellNewer', { missing }) }
  }
  if (local === other) return { result: 'equal', summary: t('sameArchiveTime') }
  const diff = formatDifference(other - local)
  if (other > local) return { result: 'other', summary: t('otherNewer', { name: otherName, diff }) }
  return { result: 'local', summary: t('localNewer', { name: otherShortName, diff }) }
}

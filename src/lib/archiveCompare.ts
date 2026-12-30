import type { AppStore, ClassProject } from './types'
import { parseBackupText } from './backup'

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
  if (time === null) return '没有时间记录'
  const d = new Date(time)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function formatDifference(ms: number): string {
  const minutes = Math.floor(Math.abs(ms) / 60000)
  if (minutes < 1) return '不到 1 分钟'
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    const rest = minutes % 60
    return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`
  }
  const days = Math.floor(hours / 24)
  const rest = hours % 24
  return rest ? `${days} 天 ${rest} 小时` : `${days} 天`
}

export type ComparisonResult = 'local' | 'other' | 'equal' | 'unknown'

export function compareArchiveTimes(
  localTime: string | null | undefined,
  otherTime: string | null | undefined,
  otherName = '云端存档',
  otherShortName = '云端',
): { result: ComparisonResult; summary: string } {
  const local = parseArchiveTime(localTime)
  const other = parseArchiveTime(otherTime)
  if (local === null || other === null) {
    const missing = local === null && other === null ? '两边都没有时间记录' : local === null ? '本机没有时间记录' : `${otherName}没有时间记录`
    return { result: 'unknown', summary: `${missing}，无法判断哪一份较新` }
  }
  if (local === other) return { result: 'equal', summary: '两边存档时间相同，请查看内容后选择' }
  const diff = formatDifference(other - local)
  if (other > local) return { result: 'other', summary: `${otherName}较新，比本机晚 ${diff}` }
  return { result: 'local', summary: `本机存档较新，比${otherShortName}晚 ${diff}` }
}

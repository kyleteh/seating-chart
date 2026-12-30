import { parsePrintStyle, type PrintStyle } from './printStyle'
import { parseClassProject } from './storage'
import type { AppStore, ClassProject } from './types'
import { t } from '../i18n'

export const BACKUP_KIND = 'seating-chart-backup'
export const BACKUP_VERSION = 2

export type BackupScope = 'all' | 'class'
export type BackupApplyMode = 'merge' | 'replace'

export interface BackupPreview {
  scope: BackupScope
  classNames: string[]
  studentCount: number
  saveCount: number
  exportedAt: string | null
  legacy: boolean
}

export interface ParsedBackup {
  scope: BackupScope
  classes: ClassProject[]
  activeClassId: string
  printStyle: PrintStyle | null
  preview: BackupPreview
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function localDateStamp(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function safeBackupName(name: string): string {
  const cleaned = name.trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '')
  return cleaned || t('currentClass')
}

function localTimeStamp(date: Date): string {
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${localDateStamp(date)}_${hour}${minute}`
}

export function backupFilename(scope: BackupScope, className: string, date = new Date()): string {
  const stamp = localTimeStamp(date)
  if (scope === 'all') return `${t('backupFileBase')}_${t('backupFileAll')}_${stamp}.json`
  return `${t('backupFileBase')}_${safeBackupName(className)}_${stamp}.json`
}

function previewOf(scope: BackupScope, classes: ClassProject[], exportedAt: string | null, legacy: boolean): BackupPreview {
  return {
    scope,
    classNames: classes.map((item) => item.className),
    studentCount: classes.reduce((sum, item) => sum + item.students.length, 0),
    saveCount: classes.reduce((sum, item) => sum + item.snapshots.length, 0),
    exportedAt,
    legacy,
  }
}

function looksLikeClass(value: unknown): boolean {
  return isRecord(value) && (typeof value.className === 'string' || Array.isArray(value.students))
}

function parseClasses(value: unknown): ClassProject[] {
  if (!Array.isArray(value)) return []
  return value.filter(looksLikeClass).map(parseClassProject).filter((item): item is ClassProject => Boolean(item))
}

function activeId(classes: ClassProject[], preferred: unknown): string {
  return typeof preferred === 'string' && classes.some((item) => item.id === preferred) ? preferred : classes[0].id
}

export function serializeBackup(store: AppStore, scope: BackupScope, classId = store.activeClassId, now = new Date()): string {
  const exportedAt = now.toISOString()
  if (scope === 'class') {
    const project = store.classes.find((item) => item.id === classId) ?? store.classes[0]
    return JSON.stringify(
      {
        kind: BACKUP_KIND,
        version: BACKUP_VERSION,
        scope: 'class',
        exportedAt,
        class: project,
        printStyle: store.printStyle,
      },
      null,
      2,
    )
  }
  return JSON.stringify(
    {
      kind: BACKUP_KIND,
      version: BACKUP_VERSION,
      scope: 'all',
      exportedAt,
      activeClassId: store.activeClassId,
      classes: store.classes,
      printStyle: store.printStyle,
    },
    null,
    2,
  )
}

export function parseBackupText(text: string): ParsedBackup {
  let value: unknown
  try {
    value = JSON.parse(text) as unknown
  } catch {
    throw new Error(t('backupReadFailed'))
  }
  if (!isRecord(value)) throw new Error(t('backupNotSeating'))

  if (value.kind === BACKUP_KIND) {
    const exportedAt = typeof value.exportedAt === 'string' ? value.exportedAt : null
    const printStyle = value.printStyle === undefined ? null : parsePrintStyle(value.printStyle)
    if (value.scope === 'class') {
      if (!looksLikeClass(value.class)) throw new Error(t('backupClassIncomplete'))
      const project = parseClassProject(value.class)
      if (!project) throw new Error(t('backupClassIncomplete'))
      return {
        scope: 'class',
        classes: [project],
        activeClassId: project.id,
        printStyle,
        preview: previewOf('class', [project], exportedAt, false),
      }
    }
    const classes = parseClasses(value.classes)
    if (classes.length === 0) throw new Error(t('backupNoClasses'))
    return {
      scope: 'all',
      classes,
      activeClassId: activeId(classes, value.activeClassId),
      printStyle,
      preview: previewOf('all', classes, exportedAt, false),
    }
  }

  if (Array.isArray(value.classes)) {
    const classes = parseClasses(value.classes)
    if (classes.length === 0) throw new Error(t('backupNoClasses'))
    return {
      scope: 'all',
      classes,
      activeClassId: activeId(classes, value.activeClassId),
      printStyle: value.printStyle === undefined ? null : parsePrintStyle(value.printStyle),
      preview: previewOf('all', classes, null, true),
    }
  }

  if (looksLikeClass(value)) {
    const project = parseClassProject(value)
    if (!project) throw new Error(t('backupClassIncomplete'))
    return {
      scope: 'class',
      classes: [project],
      activeClassId: project.id,
      printStyle: value.printStyle === undefined ? null : parsePrintStyle(value.printStyle),
      preview: previewOf('class', [project], null, true),
    }
  }

  throw new Error(t('backupNotSeating'))
}

export function applyBackup(current: AppStore, backup: ParsedBackup, mode: BackupApplyMode): AppStore {
  if (mode === 'replace') {
    return {
      version: 1,
      activeClassId: activeId(backup.classes, backup.activeClassId),
      classes: backup.classes,
      printStyle: backup.printStyle ?? current.printStyle,
    }
  }

  const imported = new Map(backup.classes.map((item) => [item.id, item]))
  const classes = current.classes.map((item) => imported.get(item.id) ?? item)
  for (const item of backup.classes) {
    if (!current.classes.some((existing) => existing.id === item.id)) classes.push(item)
  }
  const preferred = backup.scope === 'class' ? backup.activeClassId : current.activeClassId
  return {
    version: 1,
    activeClassId: activeId(classes, preferred),
    classes,
    printStyle: current.printStyle,
  }
}

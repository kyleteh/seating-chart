import { createLayout } from './geometry'
import { DEFAULT_PRINT_STYLE, parsePrintStyle } from './printStyle'
import { createSampleClass, migrateSampleEnglishNames, migrateSampleLayout } from './sample'
import { syncAssignmentToLayout } from './project'
import type { AppStore, ClassProject, Layout, Rule, Snapshot, Student } from './types'

export const STORAGE_KEY = 'classroom-seating-chart-v1'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asBool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function asNumberArray(value: unknown): number[] {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'number') : []
}

function parseLayout(value: unknown): Layout {
  if (!isRecord(value)) return createSampleClass().layout
  const rows = typeof value.rows === 'number' ? value.rows : 6
  const cols = typeof value.cols === 'number' ? value.cols : 8
  const aisles = Array.isArray(value.aislesAfterCol) ? value.aislesAfterCol.map(Boolean) : []
  const enabled = Array.isArray(value.enabled)
    ? value.enabled.map((row) => (Array.isArray(row) ? row.map(Boolean) : []))
    : undefined
  return createLayout(rows, cols, aisles, enabled)
}

function parseStudents(value: unknown): Student[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(isRecord)
    .map((item, index) => ({
      id: asString(item.id, `stu_import_${index + 1}`),
      seatNumber: asString(item.seatNumber, String(index + 1).padStart(2, '0')),
      chineseName: asString(item.chineseName),
      englishName: asString(item.englishName),
    }))
}

function parseRules(value: unknown): Rule[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRecord).map((item, index) => ({
    id: asString(item.id, `rule_import_${index + 1}`),
    type: (asString(item.type, 'must_adjacent') as Rule['type']),
    studentIds: Array.isArray(item.studentIds) ? item.studentIds.filter((id) => typeof id === 'string') : [],
    adjacentScope: item.adjacentScope === 'lr' || item.adjacentScope === 'fb' || item.adjacentScope === 'both' ? item.adjacentScope : undefined,
    notAdjacentScope:
      item.notAdjacentScope === 'desk' ||
      item.notAdjacentScope === 'lr' ||
      item.notAdjacentScope === 'fb' ||
      item.notAdjacentScope === 'both'
        ? item.notAdjacentScope
        : undefined,
    includeDiagonal: asBool(item.includeDiagonal),
    seatId: typeof item.seatId === 'string' ? item.seatId : undefined,
    rows: asNumberArray(item.rows),
    cols: asNumberArray(item.cols),
  }))
}

function parseSnapshots(value: unknown): Snapshot[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRecord).map((item, index) => {
    const snapshot: Snapshot = {
      id: asString(item.id, `snap_${index + 1}`),
      name: asString(item.name, `快照 ${index + 1}`),
      createdAt: asString(item.createdAt, new Date().toISOString()),
      assignment: isRecord(item.assignment) ? (item.assignment as Record<string, string | null>) : {},
      lockedSeatIds: Array.isArray(item.lockedSeatIds)
        ? item.lockedSeatIds.filter((id) => typeof id === 'string')
        : [],
    }
    if (isRecord(item.layout)) snapshot.layout = parseLayout(item.layout)
    if (Array.isArray(item.rules)) snapshot.rules = parseRules(item.rules)
    return snapshot
  })
}

function classSnapshots(value: Record<string, unknown>): Snapshot[] {
  if (Array.isArray(value.snapshots)) return parseSnapshots(value.snapshots)
  if (Array.isArray(value.saves)) return parseSnapshots(value.saves)
  return []
}

export function parseClassProject(value: unknown): ClassProject | null {
  if (!isRecord(value)) return null
  const fallback = createSampleClass()
  return syncAssignmentToLayout(
    migrateSampleLayout(
      migrateSampleEnglishNames({
        id: asString(value.id, fallback.id),
        className: asString(value.className, '未命名班级'),
        monitor: asString(value.monitor),
        viceMonitor: asString(value.viceMonitor),
        printDate: asString(value.printDate, fallback.printDate),
        students: parseStudents(value.students),
        layout: parseLayout(value.layout),
        rules: parseRules(value.rules),
        assignment: isRecord(value.assignment) ? (value.assignment as Record<string, string | null>) : {},
        lockedSeatIds: Array.isArray(value.lockedSeatIds)
          ? value.lockedSeatIds.filter((id) => typeof id === 'string')
          : [],
        showEnglish: asBool(value.showEnglish, true),
        snapshots: classSnapshots(value),
        avoidPreviousDeskMate: asBool(value.avoidPreviousDeskMate),
        avoidPreviousSeat: asBool(value.avoidPreviousSeat),
        activeSnapshotId: typeof value.activeSnapshotId === 'string' ? value.activeSnapshotId : null,
      }),
    ),
  )
}

export function createDefaultStore(): AppStore {
  const sample = createSampleClass()
  return {
    version: 1,
    activeClassId: sample.id,
    classes: [sample],
    printStyle: structuredClone(DEFAULT_PRINT_STYLE),
  }
}

export function parseStore(value: unknown): AppStore {
  if (!isRecord(value)) return createDefaultStore()
  if (Array.isArray(value.classes)) {
    const classes = value.classes.map(parseClassProject).filter((item): item is ClassProject => Boolean(item))
    if (classes.length === 0) return createDefaultStore()
    const active = asString(value.activeClassId, classes[0].id)
    const activeClassId = classes.some((item) => item.id === active) ? active : classes[0].id
    const legacySaves = Array.isArray(value.snapshots) ? value.snapshots : Array.isArray(value.saves) ? value.saves : null
    if (legacySaves && classes.every((item) => item.snapshots.length === 0)) {
      const migrated = parseSnapshots(legacySaves)
      return {
        version: 1,
        activeClassId,
        classes: classes.map((item) => (item.id === activeClassId ? { ...item, snapshots: migrated } : item)),
        printStyle: parsePrintStyle(value.printStyle),
      }
    }
    return {
      version: 1,
      activeClassId,
      classes,
      printStyle: parsePrintStyle(value.printStyle),
    }
  }
  const single = parseClassProject(value)
  if (single) {
    return { version: 1, activeClassId: single.id, classes: [single], printStyle: parsePrintStyle(value.printStyle) }
  }
  return createDefaultStore()
}

export function loadStore(): AppStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createDefaultStore()
    return parseStore(JSON.parse(raw) as unknown)
  } catch {
    return createDefaultStore()
  }
}

export function saveStore(store: AppStore): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
}

export function exportStoreJson(store: AppStore): string {
  return JSON.stringify(store, null, 2)
}

export function importStoreJson(text: string): AppStore {
  return parseStore(JSON.parse(text) as unknown)
}

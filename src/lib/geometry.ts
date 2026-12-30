import type { AdjacentScope, Layout, NotAdjacentScope, SeatPos } from './types'
import { t } from '../i18n'

export const MIN_DIM = 3
export const MAX_DIM = 12

export function clampDim(value: number): number {
  if (!Number.isFinite(value)) return MIN_DIM
  return Math.min(MAX_DIM, Math.max(MIN_DIM, Math.round(value)))
}

export function seatId(row: number, col: number): string {
  return `r${row}c${col}`
}

export function parseSeatId(id: string): SeatPos | null {
  const match = /^r(\d+)c(\d+)$/.exec(id)
  if (!match) return null
  return { row: Number(match[1]), col: Number(match[2]) }
}

export function emptyEnabled(rows: number, cols: number, fill = true): boolean[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => fill))
}

export function normalizeAisles(cols: number, aislesAfterCol: boolean[] | undefined): boolean[] {
  const next = Array.from({ length: Math.max(0, cols - 1) }, (_, i) => Boolean(aislesAfterCol?.[i]))
  return next
}

export function createLayout(
  rows: number,
  cols: number,
  aislesAfterCol: boolean[],
  enabled?: boolean[][],
): Layout {
  const r = clampDim(rows)
  const c = clampDim(cols)
  const grid = emptyEnabled(r, c, true)
  if (enabled) {
    for (let row = 1; row <= r; row += 1) {
      for (let col = 1; col <= c; col += 1) {
        const previous = enabled[row - 1]?.[col - 1]
        if (typeof previous === 'boolean') grid[row - 1][col - 1] = previous
      }
    }
  }
  return {
    rows: r,
    cols: c,
    aislesAfterCol: normalizeAisles(c, aislesAfterCol),
    enabled: grid,
  }
}

export function resizeLayout(layout: Layout, rows: number, cols: number): Layout {
  return createLayout(rows, cols, layout.aislesAfterCol, layout.enabled)
}

export function isSeatEnabled(layout: Layout, row: number, col: number): boolean {
  if (row < 1 || col < 1 || row > layout.rows || col > layout.cols) return false
  return Boolean(layout.enabled[row - 1]?.[col - 1])
}

export function listEnabledSeats(layout: Layout): SeatPos[] {
  const seats: SeatPos[] = []
  for (let row = 1; row <= layout.rows; row += 1) {
    for (let col = 1; col <= layout.cols; col += 1) {
      if (isSeatEnabled(layout, row, col)) seats.push({ row, col })
    }
  }
  return seats
}

export function enabledSeatCount(layout: Layout): number {
  return listEnabledSeats(layout).length
}

export function totalSeatCount(layout: Layout): number {
  return layout.rows * layout.cols
}

export function disabledSeatIds(layout: Layout): string[] {
  const ids: string[] = []
  for (let row = 1; row <= layout.rows; row += 1) {
    for (let col = 1; col <= layout.cols; col += 1) {
      if (!isSeatEnabled(layout, row, col)) ids.push(seatId(row, col))
    }
  }
  return ids
}

export function seatingBalanceMessage(activeSeatCount: number, studentCount: number): string | null {
  if (activeSeatCount === studentCount) return null
  if (activeSeatCount > studentCount) {
    const extra = activeSeatCount - studentCount
    return t('balanceTooMany', { seats: activeSeatCount, students: studentCount, extra })
  }
  const missing = studentCount - activeSeatCount
  return t('balanceTooFew', { seats: activeSeatCount, students: studentCount, missing })
}

export function hasAisleBetween(layout: Layout, colA: number, colB: number): boolean {
  const lo = Math.min(colA, colB)
  const hi = Math.max(colA, colB)
  if (hi !== lo + 1) return false
  return Boolean(layout.aislesAfterCol[lo - 1])
}

export function isDeskMate(a: SeatPos, b: SeatPos, layout: Layout): boolean {
  return a.row === b.row && Math.abs(a.col - b.col) === 1 && !hasAisleBetween(layout, a.col, b.col)
}

export function isAdjLr(a: SeatPos, b: SeatPos): boolean {
  return a.row === b.row && Math.abs(a.col - b.col) === 1
}

export function isAdjFb(a: SeatPos, b: SeatPos): boolean {
  return a.col === b.col && Math.abs(a.row - b.row) === 1
}

export function isAdjBoth(a: SeatPos, b: SeatPos): boolean {
  return isAdjLr(a, b) || isAdjFb(a, b)
}

export function isAdjDiag(a: SeatPos, b: SeatPos): boolean {
  return Math.abs(a.row - b.row) === 1 && Math.abs(a.col - b.col) === 1
}

export function matchesAdjacentScope(a: SeatPos, b: SeatPos, scope: AdjacentScope): boolean {
  if (scope === 'lr') return isAdjLr(a, b)
  if (scope === 'fb') return isAdjFb(a, b)
  return isAdjBoth(a, b)
}

export function violatesNotAdjacent(
  a: SeatPos,
  b: SeatPos,
  layout: Layout,
  scope: NotAdjacentScope,
  includeDiagonal = false,
): boolean {
  let hit = false
  if (scope === 'desk') hit = isDeskMate(a, b, layout)
  else if (scope === 'lr') hit = isAdjLr(a, b)
  else if (scope === 'fb') hit = isAdjFb(a, b)
  else hit = isAdjBoth(a, b)
  if (includeDiagonal && isAdjDiag(a, b)) hit = true
  return hit
}

export function neighborSeats(
  pos: SeatPos,
  layout: Layout,
  kind: 'desk' | AdjacentScope | 'diag',
): SeatPos[] {
  const found: SeatPos[] = []
  for (const seat of listAllSeats(layout)) {
    if (seat.row === pos.row && seat.col === pos.col) continue
    if (!isSeatEnabled(layout, seat.row, seat.col)) continue
    const ok =
      kind === 'desk'
        ? isDeskMate(pos, seat, layout)
        : kind === 'diag'
          ? isAdjDiag(pos, seat)
          : matchesAdjacentScope(pos, seat, kind)
    if (ok) found.push(seat)
  }
  return found
}

export function listAllSeats(layout: Layout): SeatPos[] {
  const seats: SeatPos[] = []
  for (let row = 1; row <= layout.rows; row += 1) {
    for (let col = 1; col <= layout.cols; col += 1) seats.push({ row, col })
  }
  return seats
}

export function columnGroups(layout: Layout): number[][] {
  const groups: number[][] = []
  let current: number[] = [1]
  for (let col = 1; col < layout.cols; col += 1) {
    if (layout.aislesAfterCol[col - 1]) {
      groups.push(current)
      current = [col + 1]
    } else {
      current.push(col + 1)
    }
  }
  groups.push(current)
  return groups
}

export function aislePatternLabel(layout: Layout): string {
  return columnGroups(layout)
    .map((group) => String(group.length))
    .join(' | ')
}

export function displayRows(layout: Layout): number[] {
  return Array.from({ length: layout.rows }, (_, i) => i + 1)
}

export const PRESETS = [
  {
    id: 'paired-8x6',
    label: '8×6 双人桌（带走道）',
    rows: 6,
    cols: 8,
    aislesAfterCol: [false, true, false, true, false, true, false],
  },
  {
    id: 'single-7x6',
    label: '7×6 单人桌',
    rows: 6,
    cols: 7,
    aislesAfterCol: [true, true, true, true, true, true],
  },
  {
    id: 'mixed-2212',
    label: '单双混合（2-2-1-2）',
    rows: 6,
    cols: 7,
    aislesAfterCol: [false, true, false, true, true, false],
  },
  {
    id: 'mixed-1221',
    label: '单双混合（1-2-2-1）',
    rows: 6,
    cols: 6,
    aislesAfterCol: [true, false, true, false, true],
  },
] as const

export function applyPreset(presetId: string, previous?: Layout): Layout {
  const preset = PRESETS.find((item) => item.id === presetId) ?? PRESETS[0]
  return createLayout(preset.rows, preset.cols, [...preset.aislesAfterCol], previous?.enabled)
}

export function adjacentScopeLabel(scope: AdjacentScope): string {
  if (scope === 'lr') return t('scopeAdjLr')
  if (scope === 'fb') return t('scopeAdjFb')
  return t('scopeAdjBoth')
}

export function notAdjacentScopeLabel(scope: NotAdjacentScope, includeDiagonal = false): string {
  const base =
    scope === 'desk'
      ? t('scopeNotDesk')
      : scope === 'lr'
        ? t('scopeNotLr')
        : scope === 'fb'
          ? t('scopeNotFb')
          : t('scopeNotBoth')
  return includeDiagonal ? t('scopeWithDiagonal', { base }) : base
}

export function relationLabel(
  a: SeatPos,
  b: SeatPos,
  layout: Layout,
): '同桌' | '隔走道左右' | '左右相邻' | '前后相邻' | '斜对角' | null {
  if (isDeskMate(a, b, layout)) return '同桌'
  if (isAdjLr(a, b) && hasAisleBetween(layout, a.col, b.col)) return '隔走道左右'
  if (isAdjLr(a, b)) return '左右相邻'
  if (isAdjFb(a, b)) return '前后相邻'
  if (isAdjDiag(a, b)) return '斜对角'
  return null
}

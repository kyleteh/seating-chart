import { detectConflicts } from './conflicts'
import { isSeatEnabled, parseSeatId } from './geometry'
import type { ClassProject } from './types'
import { t } from '../i18n'

export interface NudgeOutcome {
  changed: boolean
  assignment: Record<string, string | null>
  movedCount: number
  before: number
  after: number
  message: string
}

function conflictCount(project: ClassProject, assignment: Record<string, string | null>): number {
  return detectConflicts({ ...project, assignment }).length
}

function conflictedStudentIds(project: ClassProject, assignment: Record<string, string | null>): Set<string> {
  const ids = new Set<string>()
  for (const conflict of detectConflicts({ ...project, assignment })) {
    for (const id of conflict.studentIds) ids.add(id)
  }
  return ids
}

function frozenSeats(project: ClassProject): Set<string> {
  const frozen = new Set(project.lockedSeatIds)
  for (const rule of project.rules) {
    if (rule.type !== 'fixed_seat') continue
    if (rule.seatId) frozen.add(rule.seatId)
    const studentId = rule.studentIds[0]
    if (!studentId) continue
    for (const [seat, occupant] of Object.entries(project.assignment)) {
      if (occupant === studentId) frozen.add(seat)
    }
  }
  return frozen
}

function movableSeats(project: ClassProject, frozen: Set<string>): string[] {
  return Object.keys(project.assignment).filter((seat) => {
    if (frozen.has(seat)) return false
    const pos = parseSeatId(seat)
    return Boolean(pos && isSeatEnabled(project.layout, pos.row, pos.col))
  })
}

function swap(assignment: Record<string, string | null>, a: string, b: string): Record<string, string | null> {
  const next = { ...assignment }
  const hold = next[a]
  next[a] = next[b]
  next[b] = hold
  return next
}

function movedCount(before: Record<string, string | null>, after: Record<string, string | null>): number {
  const beforeSeat = new Map<string, string>()
  const afterSeat = new Map<string, string>()
  for (const [seat, id] of Object.entries(before)) if (id) beforeSeat.set(id, seat)
  for (const [seat, id] of Object.entries(after)) if (id) afterSeat.set(id, seat)
  let count = 0
  for (const id of new Set([...beforeSeat.keys(), ...afterSeat.keys()])) {
    if (beforeSeat.get(id) !== afterSeat.get(id)) count += 1
  }
  return count
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const next = [...items]
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.min(index, Math.floor(random() * (index + 1)))
    const hold = next[index]
    next[index] = next[swapIndex]
    next[swapIndex] = hold
  }
  return next
}

function messageFor(before: number, after: number, moved: number, changed: boolean): string {
  if (!changed) return before === 0 ? '' : t('nudgeBlocked')
  if (after === 0) return t('nudgeSolved', { moved })
  return t('nudgeReduced', { moved, before, after })
}

/**
 * Resolve rule conflicts while moving as few seated students as possible.
 * Locked seats, fixed seats, and disabled seats stay put. Students in the holding bench are never added or removed.
 */
export function nudgeSeating(project: ClassProject, random: () => number = Math.random): NudgeOutcome {
  const start = project.assignment
  const before = conflictCount(project, start)
  if (before === 0) {
    return { changed: false, assignment: start, movedCount: 0, before: 0, after: 0, message: '' }
  }

  const frozen = frozenSeats(project)
  const movable = movableSeats(project, frozen)
  const movableSet = new Set(movable)

  const zero = firstZeroConflictSwap(project, start, movable, random)
  if (zero) {
    const moved = movedCount(start, zero)
    return { changed: true, assignment: zero, movedCount: moved, before, after: 0, message: messageFor(before, 0, moved, true) }
  }

  const searched = localSearch(project, start, before, movable, movableSet, random)
  if (!searched || searched.conflicts >= before) {
    return { changed: false, assignment: start, movedCount: 0, before, after: before, message: messageFor(before, before, 0, false) }
  }
  const moved = movedCount(start, searched.assignment)
  return {
    changed: true,
    assignment: searched.assignment,
    movedCount: moved,
    before,
    after: searched.conflicts,
    message: messageFor(before, searched.conflicts, moved, true),
  }
}

function firstZeroConflictSwap(
  project: ClassProject,
  start: Record<string, string | null>,
  movable: string[],
  random: () => number,
): Record<string, string | null> | null {
  const conflicted = conflictedStudentIds(project, start)
  const origins = movable.filter((seat) => {
    const occupant = start[seat]
    return Boolean(occupant && conflicted.has(occupant))
  })
  for (const seatA of shuffle(origins, random)) {
    for (const seatB of shuffle(movable, random)) {
      if (seatA === seatB) continue
      if (!start[seatA] && !start[seatB]) continue
      const next = swap(start, seatA, seatB)
      if (conflictCount(project, next) === 0) return next
    }
  }
  return null
}

function localSearch(
  project: ClassProject,
  start: Record<string, string | null>,
  startConflicts: number,
  movable: string[],
  movableSet: Set<string>,
  random: () => number,
): { assignment: Record<string, string | null>; conflicts: number } | null {
  let current = start
  let best = start
  let bestConflicts = startConflicts
  let bestMoved = 0

  for (let step = 0; step < 16; step += 1) {
    const nowConflicts = conflictCount(project, current)
    if (nowConflicts === 0) break
    const conflicted = conflictedStudentIds(project, current)
    const origins = movable.filter((seat) => {
      const occupant = current[seat]
      return Boolean(occupant && conflicted.has(occupant))
    })
    if (origins.length === 0) break

    let pick: Record<string, string | null> | null = null
    let pickConflicts = nowConflicts
    let pickMoved = movedCount(start, current)
    let pickScore = pickConflicts * 1000 + pickMoved

    for (const seatA of shuffle(origins, random)) {
      for (const seatB of shuffle(movable, random)) {
        if (seatA === seatB || !movableSet.has(seatA) || !movableSet.has(seatB)) continue
        if (!current[seatA] && !current[seatB]) continue
        const next = swap(current, seatA, seatB)
        const nextConflicts = conflictCount(project, next)
        const nextMoved = movedCount(start, next)
        const nextScore = nextConflicts * 1000 + nextMoved
        if (nextScore < pickScore) {
          pick = next
          pickConflicts = nextConflicts
          pickMoved = nextMoved
          pickScore = nextScore
        }
      }
    }

    if (!pick) break
    current = pick
    if (pickConflicts < bestConflicts || (pickConflicts === bestConflicts && pickMoved < bestMoved)) {
      best = pick
      bestConflicts = pickConflicts
      bestMoved = pickMoved
    }
    if (pickConflicts === 0) break
  }

  if (bestConflicts < startConflicts) return { assignment: best, conflicts: bestConflicts }
  return null
}

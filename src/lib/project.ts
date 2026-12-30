import { createLayout, isSeatEnabled, listEnabledSeats, parseSeatId, resizeLayout, seatId } from './geometry'
import { createId } from './sample'
import type { ClassProject, Layout, Rule, Snapshot, Student } from './types'
import { t } from '../i18n'

export type ShiftDirection = 'left' | 'right' | 'forward' | 'back'

function seatIsOpen(project: ClassProject, seat: string): boolean {
  const pos = parseSeatId(seat)
  return Boolean(pos && isSeatEnabled(project.layout, pos.row, pos.col))
}

export function cloneProject(project: ClassProject): ClassProject {
  return structuredClone(project)
}

export function migrateFixedSeatsToLocks(project: ClassProject): ClassProject {
  const next = cloneProject(project)
  const locked = new Set(next.lockedSeatIds)
  for (const rule of next.rules) {
    if (rule.type !== 'fixed_seat') continue
    const studentId = rule.studentIds[0]
    if (!studentId) continue
    const seat = findStudentSeat(next, studentId)
    if (seat) locked.add(seat)
  }
  next.lockedSeatIds = [...locked]
  next.rules = next.rules.filter((rule) => rule.type !== 'fixed_seat')
  return next
}

export function syncAssignmentToLayout(project: ClassProject): ClassProject {
  const next = migrateFixedSeatsToLocks(project)
  const enabled = new Set(listEnabledSeats(next.layout).map((pos) => seatId(pos.row, pos.col)))
  const studentIds = new Set(next.students.map((student) => student.id))
  const assignment: Record<string, string | null> = {}
  const used = new Set<string>()
  for (const id of enabled) {
    const occupant = next.assignment[id]
    if (occupant && studentIds.has(occupant) && !used.has(occupant)) {
      assignment[id] = occupant
      used.add(occupant)
    } else {
      assignment[id] = null
    }
  }
  next.assignment = assignment
  next.lockedSeatIds = next.lockedSeatIds.filter((id) => enabled.has(id) && Boolean(assignment[id]))
  next.rules = next.rules
    .map((rule) => ({
      ...rule,
      studentIds: rule.studentIds.filter((id) => studentIds.has(id)),
    }))
    .filter((rule) => {
      if (rule.type === 'prefer_row' || rule.type === 'prefer_col') return Boolean(rule.studentIds[0])
      return rule.studentIds.length >= 2
    })
  return next
}

export function setLayout(project: ClassProject, layout: Layout): ClassProject {
  return syncAssignmentToLayout({ ...cloneProject(project), layout })
}

export function toggleAisle(project: ClassProject, afterCol: number): ClassProject {
  const layout = cloneProject(project).layout
  const index = afterCol - 1
  if (index < 0 || index >= layout.aislesAfterCol.length) return project
  layout.aislesAfterCol[index] = !layout.aislesAfterCol[index]
  return setLayout(project, layout)
}

export function toggleSeatEnabled(project: ClassProject, row: number, col: number): ClassProject {
  const layout = cloneProject(project).layout
  if (row < 1 || col < 1 || row > layout.rows || col > layout.cols) return project
  layout.enabled[row - 1][col - 1] = !layout.enabled[row - 1][col - 1]
  return setLayout(project, layout)
}

export function disableSeat(project: ClassProject, row: number, col: number): ClassProject {
  if (!isSeatEnabled(project.layout, row, col)) return project
  return toggleSeatEnabled(project, row, col)
}

export function enableSeat(project: ClassProject, row: number, col: number): ClassProject {
  if (isSeatEnabled(project.layout, row, col)) return project
  return toggleSeatEnabled(project, row, col)
}

export function changeDimensions(project: ClassProject, rows: number, cols: number): ClassProject {
  return setLayout(project, resizeLayout(project.layout, rows, cols))
}

export function swapSeats(project: ClassProject, seatA: string, seatB: string): ClassProject {
  if (seatA === seatB) return project
  if (!seatIsOpen(project, seatA) || !seatIsOpen(project, seatB)) return project
  const next = cloneProject(project)
  if (!(seatA in next.assignment) || !(seatB in next.assignment)) return project
  const a = next.assignment[seatA]
  const b = next.assignment[seatB]
  next.assignment[seatA] = b
  next.assignment[seatB] = a
  const locked = new Set(next.lockedSeatIds)
  const aLocked = locked.has(seatA)
  const bLocked = locked.has(seatB)
  if (aLocked) locked.delete(seatA)
  if (bLocked) locked.delete(seatB)
  if (aLocked && next.assignment[seatB]) locked.add(seatB)
  if (bLocked && next.assignment[seatA]) locked.add(seatA)
  next.lockedSeatIds = [...locked]
  return next
}

export function placeStudent(project: ClassProject, studentId: string, targetSeat: string): ClassProject {
  const next = cloneProject(project)
  if (!seatIsOpen(project, targetSeat) || !(targetSeat in next.assignment)) return project
  let fromSeat: string | null = null
  for (const [seat, occupant] of Object.entries(next.assignment)) {
    if (occupant === studentId) fromSeat = seat
  }
  if (fromSeat === targetSeat) return project
  if (fromSeat) return swapSeats(project, fromSeat, targetSeat)
  const displaced = next.assignment[targetSeat]
  next.assignment[targetSeat] = studentId
  if (displaced) {
    // displaced student becomes unassigned
  }
  next.lockedSeatIds = next.lockedSeatIds.filter((id) => id !== targetSeat)
  return next
}

export function unassignStudent(project: ClassProject, studentId: string): ClassProject {
  const next = cloneProject(project)
  for (const seat of Object.keys(next.assignment)) {
    if (next.assignment[seat] === studentId) next.assignment[seat] = null
  }
  next.lockedSeatIds = next.lockedSeatIds.filter((id) => Boolean(next.assignment[id]))
  return next
}

export function moveStudentToBench(project: ClassProject, studentId: string): ClassProject {
  return unassignStudent(project, studentId)
}

export function dropOntoSeat(
  project: ClassProject,
  from: { kind: 'seat' | 'student'; id: string },
  targetSeat: string,
): ClassProject {
  if (!seatIsOpen(project, targetSeat) || !(targetSeat in project.assignment)) return project
  if (from.kind === 'seat') {
    if (from.id === targetSeat) return project
    return swapSeats(project, from.id, targetSeat)
  }
  return placeStudent(project, from.id, targetSeat)
}

export function fillEmptySeatsFromBench(project: ClassProject): ClassProject {
  const next = cloneProject(project)
  const waiting = unassignedStudents(next)
  const emptySeats = listEnabledSeats(next.layout)
    .map((pos) => seatId(pos.row, pos.col))
    .filter((id) => !next.assignment[id])
  waiting.forEach((student, index) => {
    const seat = emptySeats[index]
    if (seat) next.assignment[seat] = student.id
  })
  return next
}

function rotateOccupants(occupants: Array<string | null>, direction: 'left' | 'right' | 'forward' | 'back'): Array<string | null> {
  if (occupants.length <= 1) return occupants
  const next = occupants.slice()
  if (direction === 'left' || direction === 'forward') {
    const first = next.shift() ?? null
    next.push(first)
    return next
  }
  const last = next.pop() ?? null
  next.unshift(last)
  return next
}

function enabledSeatsInRow(project: ClassProject, row: number): string[] {
  const seats: string[] = []
  for (let col = 1; col <= project.layout.cols; col += 1) {
    if (isSeatEnabled(project.layout, row, col)) seats.push(seatId(row, col))
  }
  return seats
}

function enabledSeatsInCol(project: ClassProject, col: number): string[] {
  const seats: string[] = []
  for (let row = 1; row <= project.layout.rows; row += 1) {
    if (isSeatEnabled(project.layout, row, col)) seats.push(seatId(row, col))
  }
  return seats
}

export function shiftSeats(project: ClassProject, direction: ShiftDirection): ClassProject {
  const next = cloneProject(project)
  const lockedStudents = new Set(
    next.lockedSeatIds.map((seat) => next.assignment[seat]).filter((id): id is string => Boolean(id)),
  )
  const lines =
    direction === 'left' || direction === 'right'
      ? Array.from({ length: next.layout.rows }, (_, index) => enabledSeatsInRow(next, index + 1))
      : Array.from({ length: next.layout.cols }, (_, index) => enabledSeatsInCol(next, index + 1))
  for (const seats of lines) {
    const rotated = rotateOccupants(
      seats.map((seat) => next.assignment[seat] ?? null),
      direction,
    )
    seats.forEach((seat, index) => {
      next.assignment[seat] = rotated[index] ?? null
    })
  }
  next.lockedSeatIds = Object.entries(next.assignment)
    .filter(([, studentId]) => studentId && lockedStudents.has(studentId))
    .map(([seat]) => seat)
  return next
}

export function captureSnapshot(project: ClassProject, name: string, createdAt = new Date().toISOString()): Snapshot {
  const label = name.trim() || t('snapshotDefaultName', { n: project.snapshots.length + 1 })
  return {
    id: createId('snap'),
    name: label,
    createdAt,
    assignment: { ...project.assignment },
    lockedSeatIds: [...project.lockedSeatIds],
    layout: structuredClone(project.layout),
    rules: structuredClone(project.rules),
  }
}

export function saveClassSnapshot(project: ClassProject, name: string, createdAt?: string): ClassProject {
  const snapshot = captureSnapshot(project, name, createdAt)
  const next = cloneProject(project)
  next.snapshots = [snapshot, ...next.snapshots]
  next.activeSnapshotId = snapshot.id
  return next
}

export function restoreClassSnapshot(project: ClassProject, snapshotId: string): ClassProject {
  const snapshot = project.snapshots.find((item) => item.id === snapshotId)
  if (!snapshot) return project
  const next = cloneProject(project)
  if (snapshot.layout) next.layout = structuredClone(snapshot.layout)
  if (snapshot.rules) next.rules = structuredClone(snapshot.rules)
  next.assignment = { ...snapshot.assignment }
  next.lockedSeatIds = [...snapshot.lockedSeatIds]
  next.activeSnapshotId = snapshot.id
  return syncAssignmentToLayout(next)
}

export function overwriteClassSnapshot(project: ClassProject, snapshotId: string, savedAt = new Date().toISOString()): ClassProject {
  if (!project.snapshots.some((item) => item.id === snapshotId)) return project
  const next = cloneProject(project)
  next.snapshots = next.snapshots.map((item) => {
    if (item.id !== snapshotId) return item
    return {
      id: item.id,
      name: item.name,
      createdAt: savedAt,
      assignment: { ...project.assignment },
      lockedSeatIds: [...project.lockedSeatIds],
      layout: structuredClone(project.layout),
      rules: structuredClone(project.rules),
    }
  })
  next.activeSnapshotId = snapshotId
  return next
}

export function renameClassSnapshot(project: ClassProject, snapshotId: string, name: string): ClassProject {
  const next = cloneProject(project)
  next.snapshots = next.snapshots.map((item) => (item.id === snapshotId ? { ...item, name } : item))
  return next
}

export function deleteClassSnapshot(project: ClassProject, snapshotId: string): ClassProject {
  const next = cloneProject(project)
  next.snapshots = next.snapshots.filter((item) => item.id !== snapshotId)
  if (next.activeSnapshotId === snapshotId) next.activeSnapshotId = null
  return next
}

export function unlockAllSeats(project: ClassProject): ClassProject {
  const next = cloneProject(project)
  next.lockedSeatIds = []
  return next
}

export function toggleLock(project: ClassProject, seat: string): ClassProject {
  const next = cloneProject(project)
  if (!next.assignment[seat]) return project
  if (next.lockedSeatIds.includes(seat)) {
    next.lockedSeatIds = next.lockedSeatIds.filter((id) => id !== seat)
  } else {
    next.lockedSeatIds = [...next.lockedSeatIds, seat]
  }
  return next
}

export function unlockSeat(project: ClassProject, seat: string): ClassProject {
  if (!project.lockedSeatIds.includes(seat)) return project
  const next = cloneProject(project)
  next.lockedSeatIds = next.lockedSeatIds.filter((id) => id !== seat)
  return next
}

export function lockedStudents(project: ClassProject): Array<{ seatId: string; studentId: string }> {
  return project.lockedSeatIds
    .map((seatId) => ({ seatId, studentId: project.assignment[seatId] }))
    .filter((item): item is { seatId: string; studentId: string } => Boolean(item.studentId))
    .sort((a, b) => {
      const left = parseSeatId(a.seatId)
      const right = parseSeatId(b.seatId)
      if (!left || !right) return a.seatId.localeCompare(b.seatId)
      return left.row - right.row || left.col - right.col
    })
}

export function upsertRule(project: ClassProject, rule: Rule): ClassProject {
  if (rule.type === 'fixed_seat') {
    const studentId = rule.studentIds[0]
    const seat = studentId ? findStudentSeat(project, studentId) : null
    if (!seat || project.lockedSeatIds.includes(seat)) return project
    return toggleLock(project, seat)
  }
  const next = cloneProject(project)
  const index = next.rules.findIndex((item) => item.id === rule.id)
  if (index >= 0) next.rules[index] = rule
  else next.rules.push(rule)
  return next
}

export function removeRule(project: ClassProject, ruleId: string): ClassProject {
  const next = cloneProject(project)
  next.rules = next.rules.filter((rule) => rule.id !== ruleId)
  return next
}

export function updateStudents(project: ClassProject, students: Student[]): ClassProject {
  return syncAssignmentToLayout({ ...cloneProject(project), students })
}

export function findStudentSeat(project: ClassProject, studentId: string): string | null {
  for (const [seat, occupant] of Object.entries(project.assignment)) {
    if (occupant === studentId) return seat
  }
  return null
}

export function unassignedStudents(project: ClassProject): Student[] {
  const seated = new Set(Object.values(project.assignment).filter(Boolean))
  return project.students.filter((student) => !seated.has(student.id))
}

export function enabledCount(project: ClassProject): number {
  return listEnabledSeats(project.layout).length
}

export function seatEnabled(project: ClassProject, row: number, col: number): boolean {
  return isSeatEnabled(project.layout, row, col)
}

export { createLayout }

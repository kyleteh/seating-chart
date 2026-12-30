import { describe, expect, it } from 'vitest'
import { detectConflicts } from './conflicts'
import { seatId } from './geometry'
import {
  deleteClassSnapshot,
  dropOntoSeat,
  fillEmptySeatsFromBench,
  findStudentSeat,
  moveStudentToBench,
  overwriteClassSnapshot,
  removeRule,
  restoreClassSnapshot,
  saveClassSnapshot,
  shiftSeats,
  syncAssignmentToLayout,
  unassignedStudents,
  unlockAllSeats,
  toggleLock,
  toggleSeatEnabled,
} from './project'
import { solveSeating } from './solver'
import { createEmptyClass, createSampleClass } from './sample'

describe('holding bench and locks', () => {
  it('moves a seated student to the bench and leaves the original seat empty', () => {
    const project = createSampleClass()
    const seat = seatId(1, 1)
    const studentId = project.assignment[seat]!
    const next = moveStudentToBench(project, studentId)
    expect(next.assignment[seat]).toBeNull()
    expect(findStudentSeat(next, studentId)).toBeNull()
    expect(unassignedStudents(next).some((student) => student.id === studentId)).toBe(true)
  })

  it('places a bench student onto an empty seat and swaps when the seat is occupied', () => {
    const project = createSampleClass()
    const fromSeat = seatId(1, 1)
    const studentId = project.assignment[fromSeat]!
    const parked = moveStudentToBench(project, studentId)
    expect(parked.assignment[fromSeat]).toBeNull()
    const placed = dropOntoSeat(parked, { kind: 'student', id: studentId }, fromSeat)
    expect(placed.assignment[fromSeat]).toBe(studentId)

    const occupiedSeat = seatId(2, 2)
    const occupant = placed.assignment[occupiedSeat]!
    const swapped = dropOntoSeat(moveStudentToBench(placed, studentId), { kind: 'student', id: studentId }, occupiedSeat)
    expect(swapped.assignment[occupiedSeat]).toBe(studentId)
    expect(findStudentSeat(swapped, occupant)).toBeNull()
  })

  it('restores bench moves from the previous assignment snapshot', () => {
    const project = createSampleClass()
    const seat = seatId(3, 3)
    const studentId = project.assignment[seat]!
    const before = structuredClone(project.assignment)
    const moved = moveStudentToBench(project, studentId)
    expect(moved.assignment).not.toEqual(before)
    const undone = { ...moved, assignment: before }
    expect(undone.assignment[seat]).toBe(studentId)
    expect(findStudentSeat(undone, studentId)).toBe(seat)
  })

  it('does not treat bench students as seated neighbors', () => {
    const project = createSampleClass()
    project.rules = [{ id: 'desk', type: 'must_desk_mate', studentIds: ['stu_01', 'stu_02'] }]
    project.assignment[seatId(1, 1)] = 'stu_01'
    project.assignment[seatId(1, 2)] = 'stu_02'
    const parked = moveStudentToBench(project, 'stu_02')
    const conflicts = detectConflicts(parked)
    expect(conflicts.some((item) => item.message.includes('尚未入座') || item.message.includes('尚未安排座位'))).toBe(true)
    expect(conflicts.some((item) => item.message.includes('同桌') && item.seatIds.includes(seatId(1, 2)))).toBe(false)
  })

  it('fills empty seats from the bench and can unlock every seat', () => {
    const project = createSampleClass()
    const first = project.assignment[seatId(1, 1)]!
    const second = project.assignment[seatId(1, 2)]!
    let next = moveStudentToBench(project, first)
    next = moveStudentToBench(next, second)
    next = fillEmptySeatsFromBench(next)
    expect(unassignedStudents(next)).toHaveLength(0)
    next = toggleLock(next, seatId(1, 1))
    next = toggleLock(next, seatId(1, 2))
    expect(next.lockedSeatIds.length).toBe(2)
    expect(unlockAllSeats(next).lockedSeatIds).toHaveLength(0)
  })

  it('disables an occupied seat, parks the student, and clears the lock', () => {
    const project = createSampleClass()
    const seat = seatId(1, 1)
    const studentId = project.assignment[seat]!
    const locked = toggleLock(project, seat)
    const disabled = toggleSeatEnabled(locked, 1, 1)
    expect(disabled.layout.enabled[0][0]).toBe(false)
    expect(disabled.assignment[seat]).toBeUndefined()
    expect(findStudentSeat(disabled, studentId)).toBeNull()
    expect(unassignedStudents(disabled).some((student) => student.id === studentId)).toBe(true)
    expect(disabled.lockedSeatIds).not.toContain(seat)
  })

  it('refuses to place or drop a student onto a disabled seat', () => {
    const project = createSampleClass()
    const fromSeat = seatId(1, 1)
    const blocked = seatId(1, 2)
    const studentId = project.assignment[fromSeat]!
    const disabled = toggleSeatEnabled(project, 1, 2)
    const parked = moveStudentToBench(disabled, studentId)
    expect(dropOntoSeat(parked, { kind: 'student', id: studentId }, blocked).assignment[blocked]).toBeUndefined()
    expect(dropOntoSeat(disabled, { kind: 'seat', id: fromSeat }, blocked).assignment[fromSeat]).toBe(studentId)
  })

  it('moves a lock with the student when swapping and leaves the other student unlocked', () => {
    const project = createSampleClass()
    const seatA = seatId(1, 1)
    const seatB = seatId(2, 3)
    const studentA = project.assignment[seatA]!
    const studentB = project.assignment[seatB]!
    const locked = toggleLock(project, seatA)
    const swapped = dropOntoSeat(locked, { kind: 'seat', id: seatA }, seatB)
    expect(swapped.assignment[seatB]).toBe(studentA)
    expect(swapped.assignment[seatA]).toBe(studentB)
    expect(swapped.lockedSeatIds).toEqual([seatB])
    expect(swapped.lockedSeatIds).not.toContain(seatA)
  })

  it('keeps both students locked at their new seats when two locked students swap', () => {
    const project = createSampleClass()
    const seatA = seatId(1, 1)
    const seatB = seatId(3, 4)
    const studentA = project.assignment[seatA]!
    const studentB = project.assignment[seatB]!
    let next = toggleLock(project, seatA)
    next = toggleLock(next, seatB)
    next = dropOntoSeat(next, { kind: 'seat', id: seatA }, seatB)
    expect(next.assignment[seatB]).toBe(studentA)
    expect(next.assignment[seatA]).toBe(studentB)
    expect(next.lockedSeatIds).toContain(seatA)
    expect(next.lockedSeatIds).toContain(seatB)
    expect(next.lockedSeatIds).toHaveLength(2)
  })

  it('unlocks a locked student who is moved to the holding bench', () => {
    const project = createSampleClass()
    const seat = seatId(1, 1)
    const studentId = project.assignment[seat]!
    const locked = toggleLock(project, seat)
    const parked = moveStudentToBench(locked, studentId)
    expect(findStudentSeat(parked, studentId)).toBeNull()
    expect(parked.lockedSeatIds).not.toContain(seat)
  })

  it('reshuffles around the lock after the locked student has moved', () => {
    const project = createSampleClass()
    const seatA = seatId(1, 1)
    const seatB = seatId(4, 6)
    const studentA = project.assignment[seatA]!
    const moved = dropOntoSeat(toggleLock(project, seatA), { kind: 'seat', id: seatA }, seatB)
    expect(moved.lockedSeatIds).toEqual([seatB])
    const result = solveSeating(moved, { seed: 17, maxAttempts: 20, timeBudgetMs: 80 })
    expect(result.assignment[seatB]).toBe(studentA)
    expect(result.assignment[seatA]).not.toBe(studentA)
  })

  it('migrates a legacy fixed-seat rule into the lock on the student current seat', () => {
    const project = createSampleClass()
    const seat = findStudentSeat(project, 'stu_08')!
    project.rules = [{ id: 'fix', type: 'fixed_seat', studentIds: ['stu_08'], seatId: seatId(2, 4) }]
    project.lockedSeatIds = []
    const migrated = syncAssignmentToLayout(project)
    expect(migrated.rules.some((rule) => rule.type === 'fixed_seat')).toBe(false)
    expect(migrated.lockedSeatIds).toContain(seat)
    expect(migrated.assignment[seat]).toBe('stu_08')
  })
})

describe('whole-class shifts and per-class saves', () => {
  it('shifts every row left and wraps the first column to the right', () => {
    const project = createSampleClass()
    const first = project.assignment[seatId(1, 1)]
    const second = project.assignment[seatId(1, 2)]
    const last = project.assignment[seatId(1, 8)]
    const shifted = shiftSeats(project, 'left')
    expect(shifted.assignment[seatId(1, 1)]).toBe(second)
    expect(shifted.assignment[seatId(1, 8)]).toBe(first)
    expect(shifted.assignment[seatId(1, 7)]).toBe(last)
    expect(shiftSeats(shifted, 'right').assignment).toEqual(project.assignment)
  })

  it('shifts every row right and wraps the last column to the left', () => {
    const project = createSampleClass()
    const first = project.assignment[seatId(2, 1)]
    const last = project.assignment[seatId(2, 8)]
    const shifted = shiftSeats(project, 'right')
    expect(shifted.assignment[seatId(2, 1)]).toBe(last)
    expect(shifted.assignment[seatId(2, 2)]).toBe(first)
  })

  it('shifts every column forward toward the teacher desk and wraps the front row to the back', () => {
    const project = createSampleClass()
    const front = project.assignment[seatId(1, 1)]
    const second = project.assignment[seatId(2, 1)]
    const back = project.assignment[seatId(5, 1)]
    const shifted = shiftSeats(project, 'forward')
    expect(shifted.assignment[seatId(1, 1)]).toBe(second)
    expect(shifted.assignment[seatId(5, 1)]).toBe(front)
    expect(shifted.assignment[seatId(4, 1)]).toBe(back)
  })

  it('shifts every column back and wraps the last row to the front', () => {
    const project = createSampleClass()
    const front = project.assignment[seatId(1, 3)]
    const back = project.assignment[seatId(5, 3)]
    const shifted = shiftSeats(project, 'back')
    expect(shifted.assignment[seatId(1, 3)]).toBe(back)
    expect(shifted.assignment[seatId(2, 3)]).toBe(front)
  })

  it('skips disabled seats, leaves the bench untouched, and moves locks with students', () => {
    const project = createSampleClass()
    const parkedId = project.assignment[seatId(1, 8)]!
    let next = moveStudentToBench(project, parkedId)
    next = toggleSeatEnabled(next, 1, 4)
    const leftOfGap = next.assignment[seatId(1, 3)]
    const rightOfGap = next.assignment[seatId(1, 5)]
    const lockedStudent = next.assignment[seatId(1, 1)]!
    next = toggleLock(next, seatId(1, 1))
    const before = structuredClone(next)
    const shifted = shiftSeats(next, 'left')
    expect(shifted.layout.enabled[0][3]).toBe(false)
    expect(shifted.assignment[seatId(1, 4)] ?? null).toBeNull()
    expect(shifted.assignment[seatId(1, 3)]).toBe(rightOfGap)
    expect(shifted.assignment[seatId(1, 5)]).not.toBe(rightOfGap)
    expect(findStudentSeat(shifted, parkedId)).toBeNull()
    expect(shifted.lockedSeatIds).toEqual([findStudentSeat(shifted, lockedStudent)])
    expect(before.assignment[seatId(1, 3)]).toBe(leftOfGap)
    expect(shiftSeats(shifted, 'right').assignment).toEqual(before.assignment)
    expect(shiftSeats(shifted, 'right').lockedSeatIds).toEqual(before.lockedSeatIds)
  })

  it('keeps each class save list separate and restores only that class', () => {
    const classA = createSampleClass()
    const classB = createEmptyClass('高一乙班')
    const savedA = saveClassSnapshot(classA, '甲班早读', '2026-12-21T08:00:00.000Z')
    expect(savedA.snapshots).toHaveLength(1)
    expect(classB.snapshots).toHaveLength(0)
    expect(savedA.snapshots[0]?.name).toBe('甲班早读')
    expect(savedA.snapshots[0]?.layout?.rows).toBe(classA.layout.rows)
    expect(savedA.snapshots[0]?.rules).toEqual(classA.rules)

    const movedA = shiftSeats(savedA, 'left')
    const restoredA = restoreClassSnapshot(movedA, savedA.snapshots[0]!.id)
    expect(restoredA.assignment).toEqual(classA.assignment)
    expect(classB.assignment).toEqual(createEmptyClass('高一乙班').assignment)
    expect(classB.snapshots).toHaveLength(0)

    const savedB = saveClassSnapshot(classB, '乙班')
    expect(savedB.snapshots).toHaveLength(1)
    expect(savedA.snapshots.map((item) => item.name)).toEqual(['甲班早读'])
    expect(deleteClassSnapshot(savedA, savedA.snapshots[0]!.id).snapshots).toHaveLength(0)
    expect(savedB.snapshots).toHaveLength(1)
  })

  it('overwrites one snapshot with the current seating and leaves the others', () => {
    const saved = saveClassSnapshot(createSampleClass(), '早读', '2026-12-21T08:00:00.000Z')
    const withSecond = saveClassSnapshot(saved, '午读', '2026-12-21T09:00:00.000Z')
    const early = withSecond.snapshots.find((item) => item.name === '早读')!
    const noon = withSecond.snapshots.find((item) => item.name === '午读')!
    let current = shiftSeats(withSecond, 'left')
    current = toggleSeatEnabled(current, 2, 2)
    const lockedSeat = Object.keys(current.assignment).find((seat) => current.assignment[seat])
    if (lockedSeat) current = toggleLock(current, lockedSeat)
    const removedRule = current.rules[0]?.id
    if (removedRule) current = removeRule(current, removedRule)

    const overwritten = overwriteClassSnapshot(current, early.id, '2026-12-21T12:30:00.000Z')
    const updated = overwritten.snapshots.find((item) => item.id === early.id)!
    const untouched = overwritten.snapshots.find((item) => item.id === noon.id)!

    expect(overwritten.snapshots).toHaveLength(2)
    expect(updated.id).toBe(early.id)
    expect(updated.name).toBe('早读')
    expect(updated.createdAt).toBe('2026-12-21T12:30:00.000Z')
    expect(updated.assignment).toEqual(current.assignment)
    expect(updated.lockedSeatIds).toEqual(current.lockedSeatIds)
    expect(updated.layout).toEqual(current.layout)
    expect(updated.rules).toEqual(current.rules)
    expect(updated.assignment).not.toEqual(early.assignment)
    expect(untouched).toEqual(noon)
    expect(overwritten.activeSnapshotId).toBe(early.id)
  })
})

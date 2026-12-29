import { describe, expect, it } from 'vitest'
import { detectConflicts } from './conflicts'
import { createLayout, isDeskMate, parseSeatId, seatId } from './geometry'
import { nudgeSeating } from './nudge'
import type { ClassProject, Student } from './types'

function student(id: string, name: string): Student {
  return { id, seatNumber: id, chineseName: name, englishName: name }
}

function projectFor(
  seats: Record<string, string | null>,
  students: Student[],
  rules: ClassProject['rules'],
  locked: string[] = [],
  disabled: string[] = [],
): ClassProject {
  const layout = createLayout(3, 3, [false, false])
  for (const id of disabled) {
    const pos = parseSeatId(id)
    if (pos) layout.enabled[pos.row - 1][pos.col - 1] = false
  }
  return {
    id: 'class_test',
    className: '测试班',
    monitor: '',
    viceMonitor: '',
    printDate: '2026-12-21',
    students,
    layout,
    rules,
    assignment: seats,
    lockedSeatIds: locked,
    showEnglish: false,
    snapshots: [],
    avoidPreviousDeskMate: false,
    avoidPreviousSeat: false,
    activeSnapshotId: null,
  }
}

function filled(): Record<string, string | null> {
  return {
    [seatId(1, 1)]: 'A',
    [seatId(1, 2)]: 'C',
    [seatId(1, 3)]: 'B',
    [seatId(2, 1)]: 'L',
    [seatId(2, 2)]: 'D',
    [seatId(2, 3)]: 'E',
    [seatId(3, 1)]: 'F',
    [seatId(3, 2)]: 'G',
    [seatId(3, 3)]: 'H',
  }
}

const roster = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'L'].map((id) => student(id, id))

describe('微调 minimal conflict resolver', () => {
  it('does nothing when there are no conflicts', () => {
    const assignment = filled()
    assignment[seatId(1, 2)] = 'B'
    assignment[seatId(1, 3)] = 'C'
    const project = projectFor(assignment, roster, [{ id: 'desk', type: 'must_desk_mate', studentIds: ['A', 'B'] }])
    const outcome = nudgeSeating(project, () => 0.999)
    expect(outcome.changed).toBe(false)
    expect(outcome.movedCount).toBe(0)
    expect(outcome.assignment).toBe(project.assignment)
    expect(detectConflicts(project)).toHaveLength(0)
  })

  it('fixes a conflict with one swap and moves only those two students', () => {
    const project = projectFor(filled(), roster, [{ id: 'desk', type: 'must_desk_mate', studentIds: ['A', 'B'] }], [seatId(2, 1)])
    const before = detectConflicts(project).length
    expect(before).toBeGreaterThan(0)
    const outcome = nudgeSeating(project, () => 0.999)
    expect(outcome.changed).toBe(true)
    expect(outcome.after).toBe(0)
    expect(outcome.movedCount).toBe(2)
    expect(outcome.message).toBe('微调完成：仅移动了 2 位学生，已消除全部冲突')
    expect(outcome.assignment[seatId(2, 1)]).toBe('L')
    const seatA = Object.entries(outcome.assignment).find(([, id]) => id === 'A')?.[0]
    const seatB = Object.entries(outcome.assignment).find(([, id]) => id === 'B')?.[0]
    const posA = seatA ? parseSeatId(seatA) : null
    const posB = seatB ? parseSeatId(seatB) : null
    expect(posA && posB && isDeskMate(posA, posB, project.layout)).toBe(true)
    const moved = Object.keys(project.assignment).filter((seat) => project.assignment[seat] !== outcome.assignment[seat])
    expect(moved).toHaveLength(2)
  })

  it('keeps locked seats, disabled seats, and the holding bench unchanged', () => {
    const assignment: Record<string, string | null> = {
      [seatId(1, 1)]: 'P',
      [seatId(1, 3)]: 'A',
      [seatId(2, 1)]: 'L',
      [seatId(2, 3)]: 'D',
      [seatId(3, 1)]: 'Q',
      [seatId(3, 2)]: 'G',
      [seatId(3, 3)]: 'H',
    }
    const students = [...roster, student('U', '暂存')]
    const project = projectFor(
      assignment,
      students,
      [{ id: 'desk', type: 'must_desk_mate', studentIds: ['A', 'L'] }],
      [seatId(2, 1), seatId(1, 1), seatId(3, 1)],
      [seatId(2, 2)],
    )
    const outcome = nudgeSeating(project, () => 0.2)
    expect(outcome.changed).toBe(false)
    expect(outcome.message).toBe('当前锁定或条件下无法继续微调消除冲突')
    expect(outcome.assignment).toEqual(assignment)
    expect(outcome.assignment[seatId(2, 1)]).toBe('L')
    expect(outcome.assignment[seatId(1, 1)]).toBe('P')
    expect(outcome.assignment[seatId(3, 1)]).toBe('Q')
    expect(outcome.assignment[seatId(2, 2)]).toBeUndefined()
    expect(project.layout.enabled[1][1]).toBe(false)
    expect(Object.values(outcome.assignment)).not.toContain('U')
  })

  it('lowers conflicts when a full fix is blocked and can be undone in one step', () => {
    const project = projectFor(
      filled(),
      roster,
      [
        { id: 'desk', type: 'must_desk_mate', studentIds: ['A', 'B'] },
        { id: 'row', type: 'prefer_row', studentIds: ['L'], rows: [1] },
      ],
      [seatId(2, 1)],
    )
    const past = [structuredClone(project)]
    const outcome = nudgeSeating(project, () => 0.999)
    expect(outcome.changed).toBe(true)
    expect(outcome.before).toBe(2)
    expect(outcome.after).toBe(1)
    expect(outcome.movedCount).toBe(2)
    expect(outcome.message).toBe('微调完成：移动了 2 位学生，冲突从 2 条降至 1 条')
    expect(outcome.assignment[seatId(2, 1)]).toBe('L')
    const next = { ...structuredClone(project), assignment: outcome.assignment }
    const undone = past.pop()
    expect(undone?.assignment).toEqual(project.assignment)
    expect(detectConflicts(next)).toHaveLength(1)
    expect(detectConflicts(undone ?? project).length).toBe(2)
  })
})

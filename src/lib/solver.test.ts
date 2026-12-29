import { describe, expect, it } from 'vitest'
import { detectConflicts } from './conflicts'
import { isDeskMate, parseSeatId, seatId } from './geometry'
import { createSampleClass } from './sample'
import { solveSeating } from './solver'

describe('solver', () => {
  it('keeps locked seats fixed while reshuffling everyone else', () => {
    const project = createSampleClass()
    const lockedSeat = seatId(1, 1)
    const lockedStudent = project.assignment[lockedSeat]
    project.lockedSeatIds = [lockedSeat]
    const result = solveSeating(project, { seed: 7, maxAttempts: 20, timeBudgetMs: 80 })
    expect(result.assignment[lockedSeat]).toBe(lockedStudent)
  })

  it('satisfies a must-desk-mate rule on the paired layout', () => {
    const project = createSampleClass()
    project.rules = [{ id: 'desk', type: 'must_desk_mate', studentIds: ['stu_02', 'stu_03'] }]
    const result = solveSeating(project, { seed: 11, maxAttempts: 40, timeBudgetMs: 120 })
    const a = Object.entries(result.assignment).find(([, id]) => id === 'stu_02')?.[0]
    const b = Object.entries(result.assignment).find(([, id]) => id === 'stu_03')?.[0]
    expect(a && b).toBeTruthy()
    expect(isDeskMate(parseSeatId(a!)!, parseSeatId(b!)!, project.layout)).toBe(true)
    expect(result.conflicts.filter((item) => item.ruleId === 'desk')).toHaveLength(0)
  })

  it('returns the minimum-conflict layout when rules cannot all be satisfied', () => {
    const project = createSampleClass()
    project.students = project.students.slice(0, 2)
    project.assignment = {
      [seatId(1, 1)]: 'stu_01',
      [seatId(1, 2)]: 'stu_02',
    }
    for (let row = 1; row <= project.layout.rows; row += 1) {
      for (let col = 1; col <= project.layout.cols; col += 1) {
        const id = seatId(row, col)
        if (!(id in project.assignment)) project.assignment[id] = null
        if (!(row === 1 && (col === 1 || col === 2))) {
          project.layout.enabled[row - 1][col - 1] = false
        }
      }
    }
    project.rules = [
      { id: 'desk', type: 'must_desk_mate', studentIds: ['stu_01', 'stu_02'] },
      { id: 'not', type: 'must_not_adjacent', studentIds: ['stu_01', 'stu_02'], notAdjacentScope: 'desk' },
    ]
    const result = solveSeating(project, { seed: 3, maxAttempts: 12, timeBudgetMs: 60 })
    const conflicts = detectConflicts({ ...project, assignment: result.assignment })
    expect(conflicts.length).toBeGreaterThan(0)
    expect(result.unsatisfiedMessages.length).toBeGreaterThan(0)
  })

  it('never moves locked seats and reshuffles unlocked students, including those in the holding bench', () => {
    const project = createSampleClass()
    const lockedSeat = seatId(1, 1)
    const lockedStudent = project.assignment[lockedSeat]
    const parked = project.assignment[seatId(1, 2)]
    project.lockedSeatIds = [lockedSeat]
    project.assignment[seatId(1, 2)] = null
    const beforeUnlocked = Object.entries(project.assignment)
      .filter(([seat, studentId]) => seat !== lockedSeat && studentId)
      .map(([seat, studentId]) => `${seat}:${studentId}`)
      .sort()
      .join('|')
    const result = solveSeating(project, { seed: 23, maxAttempts: 30, timeBudgetMs: 80 })
    expect(result.assignment[lockedSeat]).toBe(lockedStudent)
    expect(Object.values(result.assignment)).toContain(parked)
    const afterUnlocked = Object.entries(result.assignment)
      .filter(([seat, studentId]) => seat !== lockedSeat && studentId)
      .map(([seat, studentId]) => `${seat}:${studentId}`)
      .sort()
      .join('|')
    expect(afterUnlocked).not.toBe(beforeUnlocked)
  })

  it('rejects generation when active seats and students are not equal', () => {
    const tooFewSeats = createSampleClass()
    tooFewSeats.layout.enabled[0][0] = false
    const fewerSeats = solveSeating(tooFewSeats, { seed: 1, maxAttempts: 4, timeBudgetMs: 20 })
    expect(fewerSeats.attempts).toBe(0)
    expect(fewerSeats.unsatisfiedMessages[0]).toContain('少于学生人数')

    const tooManySeats = createSampleClass()
    tooManySeats.layout.rows = 6
    tooManySeats.layout.enabled = [
      ...tooManySeats.layout.enabled,
      Array.from({ length: 8 }, () => true),
    ]
    const moreSeats = solveSeating(tooManySeats, { seed: 1, maxAttempts: 4, timeBudgetMs: 20 })
    expect(moreSeats.attempts).toBe(0)
    expect(moreSeats.unsatisfiedMessages[0]).toContain('多于学生人数')
  })

  it('generates only onto enabled seats when counts match', () => {
    const project = createSampleClass()
    project.students = project.students.slice(0, 39)
    project.layout.enabled[4][7] = false
    project.assignment[seatId(5, 8)] = null
    const result = solveSeating(project, { seed: 5, maxAttempts: 16, timeBudgetMs: 60 })
    expect(result.attempts).toBeGreaterThan(0)
    expect(result.assignment[seatId(5, 8)]).toBeUndefined()
    expect(Object.values(result.assignment).filter(Boolean)).toHaveLength(39)
    expect(Object.keys(result.assignment)).not.toContain(seatId(5, 8))
  })

  it('keeps a locked student on the seat they were moved to', () => {
    const project = createSampleClass()
    const target = seatId(2, 4)
    const studentId = project.assignment[seatId(1, 1)]
    project.assignment[seatId(1, 1)] = project.assignment[target]
    project.assignment[target] = studentId
    project.lockedSeatIds = [target]
    const result = solveSeating(project, { seed: 19, maxAttempts: 24, timeBudgetMs: 80 })
    expect(result.assignment[target]).toBe(studentId)
  })
})

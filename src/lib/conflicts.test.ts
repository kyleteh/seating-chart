import { describe, expect, it } from 'vitest'
import { detectConflicts, ruleDetail, ruleIsSatisfied, rulesForStudent } from './conflicts'
import { applyPreset, seatId } from './geometry'
import { createSampleClass } from './sample'
import type { ClassProject } from './types'

function projectWith(assignment: Record<string, string | null>, mutate?: (project: ClassProject) => void): ClassProject {
  const project = createSampleClass()
  project.layout = applyPreset('paired-8x6')
  project.assignment = assignment
  project.rules = []
  mutate?.(project)
  return project
}

describe('conflict detector', () => {
  it('reports a broken 必须同桌 rule in plain Chinese', () => {
    const assignment: Record<string, string | null> = {}
    for (let row = 1; row <= 6; row += 1) {
      for (let col = 1; col <= 8; col += 1) assignment[seatId(row, col)] = null
    }
    assignment[seatId(1, 1)] = 'stu_02'
    assignment[seatId(1, 3)] = 'stu_03'
    const project = projectWith(assignment, (item) => {
      item.students = item.students.filter((student) => student.id === 'stu_02' || student.id === 'stu_03')
      item.rules = [{ id: 'r1', type: 'must_desk_mate', studentIds: ['stu_02', 'stu_03'] }]
    })
    const conflicts = detectConflicts(project)
    expect(conflicts.some((item) => item.message.includes('违反「必须同桌」') && item.message.includes('林书瑶'))).toBe(true)
  })

  it('accepts desk mates and flags across-aisle neighbors only for 左右 scopes', () => {
    const assignment: Record<string, string | null> = {}
    for (let row = 1; row <= 6; row += 1) {
      for (let col = 1; col <= 8; col += 1) assignment[seatId(row, col)] = null
    }
    assignment[seatId(1, 2)] = 'stu_15'
    assignment[seatId(1, 3)] = 'stu_16'
    const base = projectWith(assignment, (item) => {
      item.students = item.students.filter((student) => student.id === 'stu_15' || student.id === 'stu_16')
    })

    const deskOnly = detectConflicts({
      ...base,
      rules: [{ id: 'n1', type: 'must_not_adjacent', studentIds: ['stu_15', 'stu_16'], notAdjacentScope: 'desk' }],
    })
    expect(deskOnly.filter((item) => item.ruleId === 'n1')).toHaveLength(0)

    const lr = detectConflicts({
      ...base,
      rules: [{ id: 'n2', type: 'must_not_adjacent', studentIds: ['stu_15', 'stu_16'], notAdjacentScope: 'lr' }],
    })
    expect(lr.some((item) => item.message.includes('隔走道左右相邻'))).toBe(true)

    const both = detectConflicts({
      ...base,
      rules: [{ id: 'n3', type: 'must_not_adjacent', studentIds: ['stu_15', 'stu_16'], notAdjacentScope: 'both' }],
    })
    expect(both.some((item) => item.message.includes('不得相邻'))).toBe(true)
  })

  it('detects front-back 不相邻 and optional diagonals', () => {
    const assignment: Record<string, string | null> = {}
    for (let row = 1; row <= 6; row += 1) {
      for (let col = 1; col <= 8; col += 1) assignment[seatId(row, col)] = null
    }
    assignment[seatId(1, 1)] = 'stu_15'
    assignment[seatId(2, 1)] = 'stu_16'
    const fb = projectWith(assignment, (item) => {
      item.students = item.students.filter((student) => student.id === 'stu_15' || student.id === 'stu_16')
      item.rules = [{ id: 'fb', type: 'must_not_adjacent', studentIds: ['stu_15', 'stu_16'], notAdjacentScope: 'both' }]
    })
    expect(detectConflicts(fb).some((item) => item.message.includes('前后相邻'))).toBe(true)

    assignment[seatId(2, 1)] = null
    assignment[seatId(2, 2)] = 'stu_16'
    const diag = projectWith(assignment, (item) => {
      item.students = item.students.filter((student) => student.id === 'stu_15' || student.id === 'stu_16')
      item.rules = [
        {
          id: 'dg',
          type: 'must_not_adjacent',
          studentIds: ['stu_15', 'stu_16'],
          notAdjacentScope: 'both',
          includeDiagonal: true,
        },
      ]
    })
    expect(detectConflicts(diag).some((item) => item.message.includes('斜对角'))).toBe(true)
  })

  it('flags row and column preferences', () => {
    const assignment: Record<string, string | null> = {}
    for (let row = 1; row <= 6; row += 1) {
      for (let col = 1; col <= 8; col += 1) assignment[seatId(row, col)] = null
    }
    assignment[seatId(4, 3)] = 'stu_06'
    const project = projectWith(assignment, (item) => {
      item.students = item.students.filter((student) => student.id === 'stu_06')
      item.rules = [{ id: 'row', type: 'prefer_row', studentIds: ['stu_06'], rows: [1, 2] }]
    })
    expect(detectConflicts(project).some((item) => item.message.includes('不在指定排（第1–2排）'))).toBe(true)
  })

  it('lists every rule for a selected student with live satisfaction', () => {
    const project = createSampleClass()
    const rules = rulesForStudent(project.rules, 'stu_06')
    expect(rules.map((rule) => rule.id)).toEqual(['rule_row_1'])
    const names = new Map(project.students.map((student) => [student.id, student]))
    expect(ruleDetail(rules[0], names, 'stu_06')).toBe('第1–2排')
    const conflicts = detectConflicts(project)
    expect(ruleIsSatisfied(rules[0], conflicts)).toBe(true)
  })
})

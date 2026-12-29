import {
  isDeskMate,
  notAdjacentScopeLabel,
  parseSeatId,
  relationLabel,
  violatesNotAdjacent,
  matchesAdjacentScope,
  adjacentScopeLabel,
} from './geometry'
import type { ClassProject, Conflict, Layout, Rule, SeatPos, Student } from './types'

export function invertAssignment(assignment: Record<string, string | null>): Map<string, string> {
  const map = new Map<string, string>()
  for (const [seat, studentId] of Object.entries(assignment)) {
    if (studentId) map.set(studentId, seat)
  }
  return map
}

export function studentById(students: Student[]): Map<string, Student> {
  return new Map(students.map((student) => [student.id, student]))
}

export function displayName(student: Student | undefined, fallback = '未知学生'): string {
  if (!student) return fallback
  return student.chineseName || student.englishName || student.seatNumber || fallback
}

function posOf(assignment: Record<string, string | null>, studentId: string): SeatPos | null {
  for (const [id, occupant] of Object.entries(assignment)) {
    if (occupant === studentId) return parseSeatId(id)
  }
  return null
}

function seatOf(assignment: Record<string, string | null>, studentId: string): string | null {
  for (const [id, occupant] of Object.entries(assignment)) {
    if (occupant === studentId) return id
  }
  return null
}

function pairIds(rule: Rule): Array<[string, string]> {
  const [head, ...rest] = rule.studentIds
  if (!head) return []
  return rest.filter((id) => id && id !== head).map((id) => [head, id])
}

function formatRows(rows: number[]): string {
  const sorted = [...rows].sort((a, b) => a - b)
  if (sorted.length === 0) return '未指定'
  const ranges: string[] = []
  let start = sorted[0]
  let prev = sorted[0]
  for (let i = 1; i <= sorted.length; i += 1) {
    const current = sorted[i]
    if (current === prev + 1) {
      prev = current
      continue
    }
    ranges.push(start === prev ? `第${start}排` : `第${start}–${prev}排`)
    start = current
    prev = current
  }
  return ranges.join('、')
}

function formatCols(cols: number[]): string {
  const sorted = [...cols].sort((a, b) => a - b)
  if (sorted.length === 0) return '未指定'
  return sorted.map((col) => `第${col}列`).join('、')
}

function conflict(
  rule: Rule,
  message: string,
  studentIds: string[],
  seatIds: string[],
  suffix: string,
): Conflict {
  return {
    id: `${rule.id}:${suffix}`,
    ruleId: rule.id,
    message,
    studentIds,
    seatIds: seatIds.filter(Boolean),
  }
}

export function detectConflicts(
  project: Pick<ClassProject, 'students' | 'layout' | 'rules' | 'assignment'>,
): Conflict[] {
  const names = studentById(project.students)
  const conflicts: Conflict[] = []
  const layout = project.layout

  for (const rule of project.rules) {
    if (rule.type === 'must_desk_mate' || rule.type === 'must_adjacent' || rule.type === 'must_not_adjacent') {
      for (const [aId, bId] of pairIds(rule)) {
        const a = names.get(aId)
        const b = names.get(bId)
        const aSeat = seatOf(project.assignment, aId)
        const bSeat = seatOf(project.assignment, bId)
        const aPos = aSeat ? parseSeatId(aSeat) : null
        const bPos = bSeat ? parseSeatId(bSeat) : null
        const aName = displayName(a)
        const bName = displayName(b)

        if (!aPos || !bPos) {
          const missing = !aPos ? aName : bName
          conflicts.push(
            conflict(
              rule,
              `「${ruleTitle(rule)}」尚未完成：${missing} 还未入座`,
              [aId, bId],
              [aSeat ?? '', bSeat ?? ''],
              `${aId}-${bId}-unseated`,
            ),
          )
          continue
        }

        if (rule.type === 'must_desk_mate' && !isDeskMate(aPos, bPos, layout)) {
          conflicts.push(
            conflict(
              rule,
              `违反「必须同桌」：${aName} 未与 ${bName} 同桌`,
              [aId, bId],
              [aSeat!, bSeat!],
              `${aId}-${bId}-desk`,
            ),
          )
        }

        if (rule.type === 'must_adjacent') {
          const scope = rule.adjacentScope ?? 'both'
          if (!matchesAdjacentScope(aPos, bPos, scope)) {
            conflicts.push(
              conflict(
                rule,
                `违反「必须相邻（${adjacentScopeLabel(scope)}）」：${aName} 与 ${bName} 不相邻`,
                [aId, bId],
                [aSeat!, bSeat!],
                `${aId}-${bId}-adj`,
              ),
            )
          }
        }

        if (rule.type === 'must_not_adjacent') {
          const scope = rule.notAdjacentScope ?? 'both'
          if (violatesNotAdjacent(aPos, bPos, layout, scope, Boolean(rule.includeDiagonal))) {
            const relation = relationLabel(aPos, bPos, layout) ?? '相邻'
            const scopeText = notAdjacentScopeLabel(scope, Boolean(rule.includeDiagonal))
            const detail =
              relation === '前后相邻'
                ? `与 ${bName} 前后相邻`
                : relation === '同桌'
                  ? `与 ${bName} 同桌`
                  : relation === '隔走道左右'
                    ? `与 ${bName} 隔走道左右相邻`
                    : relation === '斜对角'
                      ? `与 ${bName} 斜对角`
                      : `与 ${bName} ${relation}`
            conflicts.push(
              conflict(
                rule,
                `违反「不得相邻（${scopeText}）」：${detail}`,
                [aId, bId],
                [aSeat!, bSeat!],
                `${aId}-${bId}-not`,
              ),
            )
          }
        }
      }
      continue
    }

    const studentId = rule.studentIds[0]
    if (!studentId) continue
    const student = names.get(studentId)
    const name = displayName(student)
    const seat = seatOf(project.assignment, studentId)
    const pos = seat ? parseSeatId(seat) : null

    if (rule.type === 'fixed_seat') {
      const target = rule.seatId ?? ''
      if (!pos || seat !== target) {
        conflicts.push(
          conflict(
            rule,
            pos
              ? `违反「固定座位」：${name} 未坐在指定座位`
              : `违反「固定座位」：${name} 尚未入座`,
            [studentId],
            [seat ?? '', target],
            `${studentId}-fixed`,
          ),
        )
      }
    }

    if (rule.type === 'prefer_row') {
      const rows = rule.rows ?? []
      if (!pos || !rows.includes(pos.row)) {
        conflicts.push(
          conflict(
            rule,
            pos
              ? `不在指定排（${formatRows(rows)}）`
              : `${name} 尚未入座，无法满足指定排（${formatRows(rows)}）`,
            [studentId],
            [seat ?? ''],
            `${studentId}-row`,
          ),
        )
      }
    }

    if (rule.type === 'prefer_col') {
      const cols = rule.cols ?? []
      if (!pos || !cols.includes(pos.col)) {
        conflicts.push(
          conflict(
            rule,
            pos
              ? `不在指定列（${formatCols(cols)}）`
              : `${name} 尚未入座，无法满足指定列（${formatCols(cols)}）`,
            [studentId],
            [seat ?? ''],
            `${studentId}-col`,
          ),
        )
      }
    }
  }

  const seated = new Set(Object.values(project.assignment).filter(Boolean) as string[])
  for (const student of project.students) {
    if (!seated.has(student.id)) {
      conflicts.push({
        id: `unseated:${student.id}`,
        ruleId: `unseated:${student.id}`,
        message: `${displayName(student)} 尚未安排座位`,
        studentIds: [student.id],
        seatIds: [],
      })
    }
  }

  return conflicts
}

export function ruleTitle(rule: Rule): string {
  if (rule.type === 'must_desk_mate') return '必须同桌'
  if (rule.type === 'must_adjacent') return `必须相邻（${adjacentScopeLabel(rule.adjacentScope ?? 'both')}）`
  if (rule.type === 'must_not_adjacent') {
    return `不得相邻（${notAdjacentScopeLabel(rule.notAdjacentScope ?? 'both', Boolean(rule.includeDiagonal))}）`
  }
  if (rule.type === 'fixed_seat') return '固定座位'
  if (rule.type === 'prefer_row') return '指定排'
  return '指定列'
}

export function conflictsForSeat(conflicts: Conflict[], seatIdValue: string, studentId: string | null): Conflict[] {
  return conflicts.filter(
    (item) => item.seatIds.includes(seatIdValue) || (studentId ? item.studentIds.includes(studentId) : false),
  )
}

export function studentsWithRules(rules: Rule[]): Set<string> {
  const ids = new Set<string>()
  for (const rule of rules) {
    for (const id of rule.studentIds) ids.add(id)
  }
  return ids
}

export function rulesForStudent(rules: Rule[], studentId: string): Rule[] {
  return rules.filter((rule) => rule.studentIds.includes(studentId))
}

export function ruleIsSatisfied(rule: Rule, conflicts: Conflict[]): boolean {
  return !conflicts.some((item) => item.ruleId === rule.id)
}

export function ruleDetail(rule: Rule, names: Map<string, Student>, studentId: string): string {
  const others = rule.studentIds
    .filter((id) => id !== studentId)
    .map((id) => displayName(names.get(id)))
  if (rule.type === 'must_desk_mate' || rule.type === 'must_adjacent' || rule.type === 'must_not_adjacent') {
    return others.length ? others.join('、') : '未指定同学'
  }
  if (rule.type === 'prefer_row') return formatRows(rule.rows ?? [])
  if (rule.type === 'prefer_col') return formatCols(rule.cols ?? [])
  if (rule.type === 'fixed_seat') {
    const pos = rule.seatId ? parseSeatId(rule.seatId) : null
    return pos ? `第${pos.row}排第${pos.col}列` : '未指定座位'
  }
  return ''
}

export function previousDeskMateMap(
  previous: Record<string, string | null> | null | undefined,
  layout: Layout,
): Map<string, string> {
  const mates = new Map<string, string>()
  if (!previous) return mates
  const occupied: Array<{ seat: string; studentId: string; pos: SeatPos }> = []
  for (const [seat, studentId] of Object.entries(previous)) {
    const pos = parseSeatId(seat)
    if (studentId && pos) occupied.push({ seat, studentId, pos })
  }
  for (let i = 0; i < occupied.length; i += 1) {
    for (let j = i + 1; j < occupied.length; j += 1) {
      if (isDeskMate(occupied[i].pos, occupied[j].pos, layout)) {
        mates.set(occupied[i].studentId, occupied[j].studentId)
        mates.set(occupied[j].studentId, occupied[i].studentId)
      }
    }
  }
  return mates
}

export function countHardConflicts(conflicts: Conflict[]): number {
  return conflicts.filter((item) => !item.id.startsWith('unseated:')).length
}

export { posOf, seatOf, formatRows, formatCols }

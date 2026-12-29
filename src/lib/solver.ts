import {
  detectConflicts,
  invertAssignment,
  previousDeskMateMap,
} from './conflicts'
import {
  isDeskMate,
  isSeatEnabled,
  listEnabledSeats,
  matchesAdjacentScope,
  parseSeatId,
  seatId,
  seatingBalanceMessage,
  violatesNotAdjacent,
} from './geometry'
import { mulberry32, pickRandom, shuffleInPlace } from './rng'
import type { ClassProject, Rule, SeatPos, SolveOptions, SolveResult, Student } from './types'

interface SolveContext {
  project: ClassProject
  students: Student[]
  rules: Rule[]
  lockedSeats: Set<string>
  lockedStudents: Set<string>
  enabled: SeatPos[]
  enabledIds: string[]
  previousMates: Map<string, string>
  previousSeats: Map<string, string>
  avoidDesk: boolean
  avoidSeat: boolean
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

function cloneAssignment(assignment: Record<string, string | null>): Record<string, string | null> {
  return { ...assignment }
}

function emptyAssignment(enabledIds: string[]): Record<string, string | null> {
  const assignment: Record<string, string | null> = {}
  for (const id of enabledIds) assignment[id] = null
  return assignment
}

function studentSeat(assignment: Record<string, string | null>, studentId: string): string | null {
  for (const [seat, occupant] of Object.entries(assignment)) {
    if (occupant === studentId) return seat
  }
  return null
}

function hardness(studentId: string, rules: Rule[]): number {
  let score = 0
  for (const rule of rules) {
    if (!rule.studentIds.includes(studentId)) continue
    if (rule.type === 'fixed_seat') score += 100
    else if (rule.type === 'must_desk_mate') score += 40
    else if (rule.type === 'prefer_row' || rule.type === 'prefer_col') score += 24
    else if (rule.type === 'must_adjacent') score += 12
    else if (rule.type === 'must_not_adjacent') score += 10
  }
  return score
}

function deskMatePartners(studentId: string, rules: Rule[]): string[] {
  const partners = new Set<string>()
  for (const rule of rules) {
    if (rule.type !== 'must_desk_mate') continue
    if (!rule.studentIds.includes(studentId)) continue
    for (const id of rule.studentIds) {
      if (id !== studentId) partners.add(id)
    }
  }
  return [...partners]
}

function preferredRows(studentId: string, rules: Rule[]): number[] | null {
  const rows = new Set<number>()
  let found = false
  for (const rule of rules) {
    if (rule.type === 'prefer_row' && rule.studentIds[0] === studentId) {
      found = true
      for (const row of rule.rows ?? []) rows.add(row)
    }
  }
  return found ? [...rows] : null
}

function preferredCols(studentId: string, rules: Rule[]): number[] | null {
  const cols = new Set<number>()
  let found = false
  for (const rule of rules) {
    if (rule.type === 'prefer_col' && rule.studentIds[0] === studentId) {
      found = true
      for (const col of rule.cols ?? []) cols.add(col)
    }
  }
  return found ? [...cols] : null
}

function fixedSeatOf(studentId: string, rules: Rule[]): string | null {
  for (const rule of rules) {
    if (rule.type === 'fixed_seat' && rule.studentIds[0] === studentId && rule.seatId) return rule.seatId
  }
  return null
}

function seatAllowed(studentId: string, seat: string, ctx: SolveContext): boolean {
  const pos = parseSeatId(seat)
  if (!pos) return false
  const fixed = fixedSeatOf(studentId, ctx.rules)
  if (fixed && fixed !== seat) return false
  const rows = preferredRows(studentId, ctx.rules)
  if (rows && rows.length > 0 && !rows.includes(pos.row)) return false
  const cols = preferredCols(studentId, ctx.rules)
  if (cols && cols.length > 0 && !cols.includes(pos.col)) return false
  return true
}

function incrementalPenalty(
  studentId: string,
  seat: string,
  assignment: Record<string, string | null>,
  ctx: SolveContext,
): number {
  const pos = parseSeatId(seat)
  if (!pos) return 10_000
  let penalty = 0
  if (!seatAllowed(studentId, seat, ctx)) penalty += 80

  if (ctx.avoidSeat && ctx.previousSeats.get(studentId) === seat) penalty += 6

  for (const rule of ctx.rules) {
    if (!rule.studentIds.includes(studentId)) continue
    const others = rule.studentIds.filter((id) => id !== studentId)
    for (const otherId of others) {
      const otherSeat = studentSeat(assignment, otherId)
      if (!otherSeat) continue
      const otherPos = parseSeatId(otherSeat)
      if (!otherPos) continue
      if (rule.type === 'must_desk_mate' && !isDeskMate(pos, otherPos, ctx.project.layout)) penalty += 50
      if (rule.type === 'must_adjacent' && !matchesAdjacentScope(pos, otherPos, rule.adjacentScope ?? 'both')) {
        penalty += 30
      }
      if (
        rule.type === 'must_not_adjacent' &&
        violatesNotAdjacent(pos, otherPos, ctx.project.layout, rule.notAdjacentScope ?? 'both', Boolean(rule.includeDiagonal))
      ) {
        penalty += 30
      }
    }
  }

  if (ctx.avoidDesk) {
    const mate = ctx.previousMates.get(studentId)
    if (mate) {
      const mateSeat = studentSeat(assignment, mate)
      const matePos = mateSeat ? parseSeatId(mateSeat) : null
      if (matePos && isDeskMate(pos, matePos, ctx.project.layout)) penalty += 8
    }
  }

  return penalty
}

function scoreAssignment(assignment: Record<string, string | null>, ctx: SolveContext): number {
  const conflicts = detectConflicts({
    students: ctx.students,
    layout: ctx.project.layout,
    rules: ctx.rules,
    assignment,
  })
  let score = conflicts.length * 100
  if (ctx.avoidSeat || ctx.avoidDesk) {
    const inverted = invertAssignment(assignment)
    for (const student of ctx.students) {
      const seat = inverted.get(student.id)
      if (!seat) continue
      if (ctx.avoidSeat && ctx.previousSeats.get(student.id) === seat) score += 3
      if (ctx.avoidDesk) {
        const mate = ctx.previousMates.get(student.id)
        if (!mate) continue
        const mateSeat = inverted.get(mate)
        const a = parseSeatId(seat)
        const b = mateSeat ? parseSeatId(mateSeat) : null
        if (a && b && isDeskMate(a, b, ctx.project.layout)) score += 4
      }
    }
  }
  return score
}

function freeSeats(assignment: Record<string, string | null>, ctx: SolveContext): string[] {
  return ctx.enabledIds.filter((id) => !assignment[id] && !ctx.lockedSeats.has(id))
}

function place(assignment: Record<string, string | null>, seat: string, studentId: string): void {
  const current = studentSeat(assignment, studentId)
  if (current) assignment[current] = null
  assignment[seat] = studentId
}

function bestSeatFor(
  studentId: string,
  assignment: Record<string, string | null>,
  ctx: SolveContext,
  random: () => number,
): string | null {
  const candidates = freeSeats(assignment, ctx)
  if (candidates.length === 0) return null
  let best: string[] = []
  let bestScore = Infinity
  for (const seat of candidates) {
    const penalty = incrementalPenalty(studentId, seat, assignment, ctx)
    if (penalty < bestScore) {
      bestScore = penalty
      best = [seat]
    } else if (penalty === bestScore) {
      best.push(seat)
    }
  }
  return pickRandom(best, random) ?? candidates[0]
}

function tryPlaceDeskGroup(
  group: string[],
  assignment: Record<string, string | null>,
  ctx: SolveContext,
  random: () => number,
): boolean {
  const unseated = group.filter((id) => !studentSeat(assignment, id) && !ctx.lockedStudents.has(id))
  if (unseated.length === 0) return true

  if (unseated.length === 1) {
    const studentId = unseated[0]
    const seatedPartner = group.find((id) => studentSeat(assignment, id))
    if (seatedPartner) {
      const partnerPos = parseSeatId(studentSeat(assignment, seatedPartner)!)
      if (partnerPos) {
        const mates = freeSeats(assignment, ctx).filter((seat) => {
          const pos = parseSeatId(seat)
          return pos && isDeskMate(partnerPos, pos, ctx.project.layout) && seatAllowed(studentId, seat, ctx)
        })
        const chosen = pickRandom(mates, random)
        if (chosen) {
          place(assignment, chosen, studentId)
          return true
        }
      }
    }
    const seat = bestSeatFor(studentId, assignment, ctx, random)
    if (!seat) return false
    place(assignment, seat, studentId)
    return true
  }

  const pairs: Array<[string, string]> = []
  for (const a of ctx.enabledIds) {
    const aPos = parseSeatId(a)!
    for (const b of ctx.enabledIds) {
      if (a >= b) continue
      const bPos = parseSeatId(b)!
      if (isDeskMate(aPos, bPos, ctx.project.layout)) pairs.push([a, b])
    }
  }
  shuffleInPlace(pairs, random)

  const [first, second] = unseated
  let chosen: [string, string] | null = null
  let bestScore = Infinity
  for (const [seatA, seatB] of pairs) {
    if (assignment[seatA] || assignment[seatB]) continue
    if (ctx.lockedSeats.has(seatA) || ctx.lockedSeats.has(seatB)) continue
    const options: Array<[string, string]> = [
      [seatA, seatB],
      [seatB, seatA],
    ]
    for (const [s1, s2] of options) {
      const score =
        incrementalPenalty(first, s1, assignment, ctx) + incrementalPenalty(second, s2, assignment, ctx)
      if (score < bestScore) {
        bestScore = score
        chosen = [s1, s2]
      }
    }
  }
  if (!chosen) return false
  place(assignment, chosen[0], first)
  place(assignment, chosen[1], second)
  for (const extra of unseated.slice(2)) {
    const seat = bestSeatFor(extra, assignment, ctx, random)
    if (seat) place(assignment, seat, extra)
  }
  return true
}

function greedyAssign(
  base: Record<string, string | null>,
  remainingStudents: string[],
  ctx: SolveContext,
  random: () => number,
): Record<string, string | null> {
  const assignment = cloneAssignment(base)
  const placed = new Set(Object.values(assignment).filter(Boolean) as string[])

  const fixedFirst = remainingStudents
    .filter((id) => fixedSeatOf(id, ctx.rules))
    .sort((a, b) => hardness(b, ctx.rules) - hardness(a, ctx.rules))
  for (const studentId of fixedFirst) {
    if (placed.has(studentId)) continue
    const target = fixedSeatOf(studentId, ctx.rules)
    if (target && !assignment[target] && ctx.enabledIds.includes(target) && !ctx.lockedSeats.has(target)) {
      place(assignment, target, studentId)
      placed.add(studentId)
    }
  }

  const deskGroups: string[][] = []
  const seen = new Set<string>()
  for (const studentId of remainingStudents) {
    if (seen.has(studentId)) continue
    const partners = deskMatePartners(studentId, ctx.rules)
    if (partners.length === 0) continue
    const group = [studentId, ...partners.filter((id) => remainingStudents.includes(id) || ctx.lockedStudents.has(id))]
    for (const id of group) seen.add(id)
    deskGroups.push(group)
  }
  deskGroups.sort((a, b) => b.length - a.length)
  for (const group of deskGroups) {
    tryPlaceDeskGroup(group, assignment, ctx, random)
    for (const id of group) {
      if (studentSeat(assignment, id)) placed.add(id)
    }
  }

  const rest = remainingStudents
    .filter((id) => !studentSeat(assignment, id))
    .sort((a, b) => hardness(b, ctx.rules) - hardness(a, ctx.rules) || random() - 0.5)

  for (const studentId of rest) {
    const seat = bestSeatFor(studentId, assignment, ctx, random)
    if (seat) place(assignment, seat, studentId)
  }

  const leftoverSeats = freeSeats(assignment, ctx)
  const leftoverStudents = remainingStudents.filter((id) => !studentSeat(assignment, id))
  shuffleInPlace(leftoverSeats, random)
  leftoverStudents.forEach((studentId, index) => {
    const seat = leftoverSeats[index]
    if (seat) place(assignment, seat, studentId)
  })

  return assignment
}

function hillClimb(
  assignment: Record<string, string | null>,
  ctx: SolveContext,
  random: () => number,
  rounds: number,
): Record<string, string | null> {
  let current = cloneAssignment(assignment)
  let currentScore = scoreAssignment(current, ctx)
  const movable = ctx.students
    .map((student) => student.id)
    .filter((id) => !ctx.lockedStudents.has(id))

  for (let i = 0; i < rounds; i += 1) {
    if (currentScore === 0) break
    if (movable.length < 2) break
    const a = pickRandom(movable, random)!
    let b = pickRandom(movable, random)!
    if (a === b) b = movable[(movable.indexOf(a) + 1) % movable.length]
    const seatA = studentSeat(current, a)
    const seatB = studentSeat(current, b)
    if (!seatA && !seatB) continue
    const next = cloneAssignment(current)
    if (seatA) next[seatA] = null
    if (seatB) next[seatB] = null
    if (seatB) next[seatB] = a
    if (seatA) next[seatA] = b
    const nextScore = scoreAssignment(next, ctx)
    if (nextScore <= currentScore) {
      current = next
      currentScore = nextScore
    }
  }
  return current
}

function previousSeatMap(previous: Record<string, string | null> | null | undefined): Map<string, string> {
  const map = new Map<string, string>()
  if (!previous) return map
  for (const [seat, studentId] of Object.entries(previous)) {
    if (studentId) map.set(studentId, seat)
  }
  return map
}

function sanitizeAssignment(project: ClassProject): Record<string, string | null> {
  const enabled = listEnabledSeats(project.layout).map((pos) => seatId(pos.row, pos.col))
  const assignment = emptyAssignment(enabled)
  const used = new Set<string>()
  const studentIds = new Set(project.students.map((student) => student.id))
  for (const id of enabled) {
    const occupant = project.assignment[id]
    if (occupant && studentIds.has(occupant) && !used.has(occupant)) {
      assignment[id] = occupant
      used.add(occupant)
    }
  }
  return assignment
}

export function solveSeating(project: ClassProject, options: SolveOptions = {}): SolveResult {
  const started = nowMs()
  const maxAttempts = options.maxAttempts ?? 200
  const timeBudgetMs = options.timeBudgetMs ?? 120
  const random = mulberry32(options.seed ?? (Date.now() % 1_000_000_000))

  const enabled = listEnabledSeats(project.layout)
  const enabledIds = enabled.map((pos) => seatId(pos.row, pos.col))
  const balanceMessage = seatingBalanceMessage(enabled.length, project.students.length)
  if (balanceMessage) {
    const assignment = sanitizeAssignment(project)
    return {
      assignment,
      conflicts: detectConflicts({ ...project, assignment }),
      attempts: 0,
      elapsedMs: nowMs() - started,
      unsatisfiedMessages: [balanceMessage],
    }
  }
  const sanitized = sanitizeAssignment(project)
  const lockedSeats = new Set(
    project.lockedSeatIds.filter((id) => enabledIds.includes(id) && sanitized[id]),
  )
  const lockedStudents = new Set(
    [...lockedSeats].map((id) => sanitized[id]).filter(Boolean) as string[],
  )

  const previous =
    options.previousAssignment ??
    (project.activeSnapshotId
      ? project.snapshots.find((item) => item.id === project.activeSnapshotId)?.assignment
      : project.snapshots[0]?.assignment) ??
    null

  const ctx: SolveContext = {
    project,
    students: project.students,
    rules: project.rules,
    lockedSeats,
    lockedStudents,
    enabled,
    enabledIds,
    previousMates: previousDeskMateMap(previous, project.layout),
    previousSeats: previousSeatMap(previous),
    avoidDesk: Boolean(options.avoidPreviousDeskMate ?? project.avoidPreviousDeskMate),
    avoidSeat: Boolean(options.avoidPreviousSeat ?? project.avoidPreviousSeat),
  }

  const base = emptyAssignment(enabledIds)
  for (const seat of lockedSeats) base[seat] = sanitized[seat]

  const remaining = project.students.map((student) => student.id).filter((id) => !lockedStudents.has(id))

  let best = greedyAssign(base, remaining, ctx, random)
  best = hillClimb(best, ctx, random, 80)
  let bestScore = scoreAssignment(best, ctx)
  let attempts = 1

  while (attempts < maxAttempts) {
    if (nowMs() - started > timeBudgetMs && attempts >= 8) break
    const candidateRandom = mulberry32(((options.seed ?? 1) + attempts * 9973) >>> 0)
    let candidate = greedyAssign(base, remaining, ctx, candidateRandom)
    candidate = hillClimb(candidate, ctx, candidateRandom, 60)
    const score = scoreAssignment(candidate, ctx)
    if (score < bestScore) {
      best = candidate
      bestScore = score
    }
    attempts += 1
    if (bestScore === 0) break
  }

  const conflicts = detectConflicts({
    students: project.students,
    layout: project.layout,
    rules: project.rules,
    assignment: best,
  })

  return {
    assignment: best,
    conflicts,
    attempts,
    elapsedMs: nowMs() - started,
    unsatisfiedMessages: conflicts.map((item) => item.message),
  }
}

export function reshuffleUnlocked(project: ClassProject, options: SolveOptions = {}): SolveResult {
  return solveSeating(project, options)
}

export function canLockSeat(project: ClassProject, seat: string): boolean {
  const pos = parseSeatId(seat)
  if (!pos) return false
  return isSeatEnabled(project.layout, pos.row, pos.col) && Boolean(project.assignment[seat])
}


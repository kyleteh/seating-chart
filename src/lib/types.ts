export type AdjacentScope = 'both' | 'lr' | 'fb'
export type NotAdjacentScope = 'both' | 'desk' | 'lr' | 'fb'
export type RuleType =
  | 'must_desk_mate'
  | 'must_adjacent'
  | 'must_not_adjacent'
  | 'fixed_seat'
  | 'prefer_row'
  | 'prefer_col'

export interface Layout {
  rows: number
  cols: number
  /** aislesAfterCol[c - 1] is true when a 走道 sits between column c and c+1 */
  aislesAfterCol: boolean[]
  /** enabled[row - 1][col - 1] */
  enabled: boolean[][]
}

export interface Student {
  id: string
  seatNumber: string
  chineseName: string
  englishName: string
}

export interface Rule {
  id: string
  type: RuleType
  /** Pairwise: first id is the subject, remaining ids are counterparts. Position rules use a single id. */
  studentIds: string[]
  adjacentScope?: AdjacentScope
  notAdjacentScope?: NotAdjacentScope
  includeDiagonal?: boolean
  seatId?: string
  rows?: number[]
  cols?: number[]
}

export interface Snapshot {
  id: string
  name: string
  createdAt: string
  assignment: Record<string, string | null>
  lockedSeatIds: string[]
  layout?: Layout
  rules?: Rule[]
}

export interface ClassProject {
  id: string
  className: string
  monitor: string
  viceMonitor: string
  printDate: string
  students: Student[]
  layout: Layout
  rules: Rule[]
  assignment: Record<string, string | null>
  lockedSeatIds: string[]
  /** Show the secondary name: English in Chinese UI, Chinese in English UI.
   * The historical key is retained for local storage, backups, Drive and tab sync. */
  showEnglish: boolean
  snapshots: Snapshot[]
  avoidPreviousDeskMate: boolean
  avoidPreviousSeat: boolean
  activeSnapshotId: string | null
}

export interface AppStore {
  version: 1
  activeClassId: string
  classes: ClassProject[]
  printStyle: import('./printStyle').PrintStyle
}

export interface SeatPos {
  row: number
  col: number
}

export interface Conflict {
  id: string
  ruleId: string
  message: string
  studentIds: string[]
  seatIds: string[]
}

export interface SolveOptions {
  maxAttempts?: number
  timeBudgetMs?: number
  seed?: number
  avoidPreviousDeskMate?: boolean
  avoidPreviousSeat?: boolean
  previousAssignment?: Record<string, string | null> | null
}

export interface SolveResult {
  assignment: Record<string, string | null>
  conflicts: Conflict[]
  attempts: number
  elapsedMs: number
  unsatisfiedMessages: string[]
}

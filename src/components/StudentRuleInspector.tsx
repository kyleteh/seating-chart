import { useEffect, useMemo, useRef, useState } from 'react'
import { ruleDetail, ruleIsSatisfied, ruleTitle, rulesForStudent } from '../lib/conflicts'
import { adjacentScopeLabel, notAdjacentScopeLabel, parseSeatId } from '../lib/geometry'
import { findStudentSeat } from '../lib/project'
import { createId } from '../lib/sample'
import type {
  AdjacentScope,
  ClassProject,
  Conflict,
  NotAdjacentScope,
  Rule,
  RuleType,
  Student,
} from '../lib/types'

interface Props {
  project: ClassProject
  student: Student
  conflicts: Conflict[]
  names: Map<string, Student>
  onDeselect: () => void
  onMoveToBench: () => void
  onUnlock: () => void
  onUpsertRule: (rule: Rule, message: string) => void
  onRemoveRule: (ruleId: string) => void
}

interface RuleDraft {
  type: RuleType
  counterpartIds: string[]
  adjacentScope: AdjacentScope
  notAdjacentScope: NotAdjacentScope
  includeDiagonal: boolean
  rows: number[]
  cols: number[]
}

const RULE_TYPES: Array<[RuleType, string]> = [
  ['must_desk_mate', '必须同桌'],
  ['must_adjacent', '必须相邻'],
  ['must_not_adjacent', '不得相邻'],
  ['prefer_row', '指定排'],
  ['prefer_col', '指定列'],
]

function emptyDraft(studentSeatRow?: number, studentSeatCol?: number): RuleDraft {
  return {
    type: 'must_desk_mate',
    counterpartIds: [],
    adjacentScope: 'both',
    notAdjacentScope: 'both',
    includeDiagonal: false,
    rows: studentSeatRow ? [studentSeatRow] : [1],
    cols: studentSeatCol ? [studentSeatCol] : [1],
  }
}

function draftFromRule(rule: Rule, studentId: string): RuleDraft {
  return {
    type: rule.type,
    counterpartIds: rule.studentIds.filter((id) => id !== studentId),
    adjacentScope: rule.adjacentScope ?? 'both',
    notAdjacentScope: rule.notAdjacentScope ?? 'both',
    includeDiagonal: Boolean(rule.includeDiagonal),
    rows: rule.rows?.length ? [...rule.rows] : [1],
    cols: rule.cols?.length ? [...rule.cols] : [1],
  }
}

function isPairRule(type: RuleType): boolean {
  return type === 'must_desk_mate' || type === 'must_adjacent' || type === 'must_not_adjacent'
}

export function StudentRuleInspector({
  project,
  student,
  conflicts,
  names,
  onDeselect,
  onMoveToBench,
  onUnlock,
  onUpsertRule,
  onRemoveRule,
}: Props) {
  const seat = findStudentSeat(project, student.id)
  const pos = seat ? parseSeatId(seat) : null
  const locked = Boolean(seat && project.lockedSeatIds.includes(seat))
  const studentRules = useMemo(() => rulesForStudent(project.rules, student.id), [project.rules, student.id])
  const rootRef = useRef<HTMLElement>(null)

  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [student.id])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<RuleDraft>(() => emptyDraft(pos?.row, pos?.col))
  const [error, setError] = useState('')

  const startAdd = () => {
    setAdding(true)
    setEditingId(null)
    setDraft(emptyDraft(pos?.row, pos?.col))
    setError('')
  }

  const startEdit = (rule: Rule) => {
    setAdding(false)
    setEditingId(rule.id)
    setDraft(draftFromRule(rule, student.id))
    setError('')
  }

  const cancelEditor = () => {
    setAdding(false)
    setEditingId(null)
    setError('')
  }

  const saveDraft = (ruleId?: string) => {
    if (isPairRule(draft.type) && draft.counterpartIds.length === 0) {
      setError('请至少选择一位同学')
      return
    }
    if (draft.type === 'prefer_row' && draft.rows.length === 0) {
      setError('请至少选择一排')
      return
    }
    if (draft.type === 'prefer_col' && draft.cols.length === 0) {
      setError('请至少选择一列')
      return
    }
    const next: Rule = {
      id: ruleId ?? createId('rule'),
      type: draft.type,
      studentIds: isPairRule(draft.type) ? [student.id, ...draft.counterpartIds] : [student.id],
      adjacentScope: draft.adjacentScope,
      notAdjacentScope: draft.notAdjacentScope,
      includeDiagonal: draft.includeDiagonal,
      rows: draft.rows,
      cols: draft.cols,
    }
    onUpsertRule(next, ruleId ? '已调整条件' : '已添加条件')
    cancelEditor()
  }

  const editor = (
    <div className="inspector-editor" data-testid="rule-editor">
      <div className="chip-row">
        {RULE_TYPES.map(([type, label]) => (
          <button
            key={type}
            type="button"
            className={`chip ${draft.type === type ? 'active' : ''}`}
            onClick={() => setDraft((current) => ({ ...current, type }))}
          >
            {label}
          </button>
        ))}
      </div>
      {draft.type === 'must_adjacent' ? (
        <label className="field">
          相邻范围
          <select
            value={draft.adjacentScope}
            onChange={(event) => setDraft((current) => ({ ...current, adjacentScope: event.target.value as AdjacentScope }))}
          >
            <option value="both">{adjacentScopeLabel('both')}</option>
            <option value="lr">{adjacentScopeLabel('lr')}</option>
            <option value="fb">{adjacentScopeLabel('fb')}</option>
          </select>
        </label>
      ) : null}
      {draft.type === 'must_not_adjacent' ? (
        <>
          <label className="field">
            不相邻范围
            <select
              value={draft.notAdjacentScope}
              onChange={(event) =>
                setDraft((current) => ({ ...current, notAdjacentScope: event.target.value as NotAdjacentScope }))
              }
            >
              <option value="both">{notAdjacentScopeLabel('both')}</option>
              <option value="desk">{notAdjacentScopeLabel('desk')}</option>
              <option value="lr">{notAdjacentScopeLabel('lr')}</option>
              <option value="fb">{notAdjacentScopeLabel('fb')}</option>
            </select>
          </label>
          <label className="btn">
            <input
              type="checkbox"
              checked={draft.includeDiagonal}
              onChange={(event) => setDraft((current) => ({ ...current, includeDiagonal: event.target.checked }))}
            />
            含斜对角
          </label>
        </>
      ) : null}
      {draft.type === 'prefer_row' ? (
        <div className="chip-row">
          {Array.from({ length: project.layout.rows }, (_, i) => i + 1).map((row) => (
            <button
              key={row}
              type="button"
              className={`chip ${draft.rows.includes(row) ? 'active' : ''}`}
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  rows: current.rows.includes(row) ? current.rows.filter((item) => item !== row) : [...current.rows, row],
                }))
              }
            >
              第{row}排
            </button>
          ))}
        </div>
      ) : null}
      {draft.type === 'prefer_col' ? (
        <div className="chip-row">
          {Array.from({ length: project.layout.cols }, (_, i) => i + 1).map((col) => (
            <button
              key={col}
              type="button"
              className={`chip ${draft.cols.includes(col) ? 'active' : ''}`}
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  cols: current.cols.includes(col) ? current.cols.filter((item) => item !== col) : [...current.cols, col],
                }))
              }
            >
              第{col}列
            </button>
          ))}
        </div>
      ) : null}
      {isPairRule(draft.type) ? (
        <div className="chip-row inspector-students">
          {project.students
            .filter((item) => item.id !== student.id)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip ${draft.counterpartIds.includes(item.id) ? 'active' : ''}`}
                onClick={() =>
                  setDraft((current) => {
                    const exists = current.counterpartIds.includes(item.id)
                    return {
                      ...current,
                      counterpartIds: exists
                        ? current.counterpartIds.filter((id) => id !== item.id)
                        : [...current.counterpartIds, item.id],
                    }
                  })
                }
              >
                {item.chineseName}
              </button>
            ))}
        </div>
      ) : null}
      {error ? <p className="inspector-error">{error}</p> : null}
      <div className="action-row">
        <button className="btn primary" type="button" data-testid="save-rule-edit" onClick={() => saveDraft(editingId ?? undefined)}>
          保存
        </button>
        <button className="btn" type="button" onClick={cancelEditor}>
          取消
        </button>
      </div>
    </div>
  )

  return (
    <section ref={rootRef} className="student-inspector seat-actions" data-testid="student-inspector">
      <div className="inspector-head">
        <div>
          <strong data-testid="selected-student-name">
            {student.chineseName}（{student.seatNumber}）
          </strong>
          <div className="muted">{pos ? `第${pos.row}排第${pos.col}列` : '暂存区'}</div>
        </div>
        <button className="btn" type="button" data-testid="deselect-student" onClick={onDeselect}>
          取消选中
        </button>
      </div>
      <div className="action-row">
        {seat ? (
          <button className="btn" type="button" data-testid="move-to-bench" onClick={onMoveToBench}>
            移到暂存区
          </button>
        ) : (
          <span className="help">再点任意座位即可入座或互换。</span>
        )}
      </div>
      {locked && pos ? (
        <div className="inspector-lock" data-testid="student-lock-status">
          <span>已固定：第{pos.row}排第{pos.col}列</span>
          <button className="btn" type="button" data-testid="unlock-student" onClick={onUnlock}>
            解锁 / 取消
          </button>
        </div>
      ) : seat ? (
        <p className="help" data-testid="student-unlocked">
          未固定。点座位右上角锁头即可固定此排此列。
        </p>
      ) : null}
      <div className="inspector-rules" data-testid="selected-student-rules">
        {studentRules.length === 0 ? (
          <p className="help" data-testid="no-student-rules">
            暂无排座条件
          </p>
        ) : (
          studentRules.map((rule) => {
            const ok = ruleIsSatisfied(rule, conflicts)
            return (
              <div className="inspector-rule" key={rule.id} data-testid={`student-rule-${rule.id}`}>
                <div className="inspector-rule-row">
                  <button type="button" className="inspector-rule-main" onClick={() => startEdit(rule)}>
                    <span className={`status-badge ${ok ? 'ok' : 'bad'}`}>{ok ? '满足' : '冲突'}</span>
                    <span>
                      <strong>{ruleTitle(rule)}</strong>
                      <span className="muted"> · {ruleDetail(rule, names, student.id)}</span>
                    </span>
                  </button>
                  <div className="inspector-rule-actions">
                    <button className="btn" type="button" data-testid={`adjust-rule-${rule.id}`} onClick={() => startEdit(rule)}>
                      调整
                    </button>
                    <button
                      className="btn"
                      type="button"
                      data-testid={`delete-rule-${rule.id}`}
                      onClick={() => {
                        onRemoveRule(rule.id)
                        if (editingId === rule.id) cancelEditor()
                      }}
                    >
                      删除
                    </button>
                  </div>
                </div>
                {editingId === rule.id ? editor : null}
              </div>
            )
          })
        )}
      </div>

      {adding ? (
        editor
      ) : (
        <button className="btn primary" type="button" data-testid="add-student-rule" onClick={startAdd}>
          + 添加条件
        </button>
      )}
      <p className="help">点另一座位仍可互换；再点同一名同学可取消选中。</p>
    </section>
  )
}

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
import { getLang, t, type MessageKey } from '../i18n'
import { localizedStudentName, studentNames } from '../lib/names'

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

const RULE_TYPES: Array<[RuleType, MessageKey]> = [
  ['must_desk_mate', 'typeDeskMate'],
  ['must_adjacent', 'typeAdjacent'],
  ['must_not_adjacent', 'typeNotAdjacent'],
  ['prefer_row', 'typePreferRow'],
  ['prefer_col', 'typePreferCol'],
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
      setError(t('pickOneStudent'))
      return
    }
    if (draft.type === 'prefer_row' && draft.rows.length === 0) {
      setError(t('pickOneRow'))
      return
    }
    if (draft.type === 'prefer_col' && draft.cols.length === 0) {
      setError(t('pickOneCol'))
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
    onUpsertRule(next, ruleId ? t('ruleUpdated') : t('ruleAdded'))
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
            {t(label)}
          </button>
        ))}
      </div>
      {draft.type === 'must_adjacent' ? (
        <label className="field">
          {t('adjacentScope')}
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
            {t('notAdjacentScope')}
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
            {t('includeDiagonal')}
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
              {t('rowLabel', { row })}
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
              {t('colLabel', { col })}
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
                {localizedStudentName(item)}
              </button>
            ))}
        </div>
      ) : null}
      {error ? <p className="inspector-error">{error}</p> : null}
      <div className="action-row">
        <button className="btn primary" type="button" data-testid="save-rule-edit" onClick={() => saveDraft(editingId ?? undefined)}>
          {t('save')}
        </button>
        <button className="btn" type="button" onClick={cancelEditor}>
          {t('cancel')}
        </button>
      </div>
    </div>
  )

  return (
    <section ref={rootRef} className="student-inspector seat-actions" data-testid="student-inspector">
      <div className="inspector-head">
        <div>
          <strong data-testid="selected-student-name">
            {localizedStudentName(student)}{getLang() === 'zh' ? `（${student.seatNumber}）` : ` (${student.seatNumber})`}{studentNames(student, project.showEnglish).secondary && (getLang() === 'en' || !student.chineseName?.trim()) ? (
              <small className="student-secondary-inline"> {studentNames(student, project.showEnglish).secondary}</small>
            ) : null}
          </strong>
          <div className="muted">{pos ? t('rowColLabel', { row: pos.row, col: pos.col }) : t('benchShort')}</div>
        </div>
        <button className="btn" type="button" data-testid="deselect-student" onClick={onDeselect}>
          {t('deselect')}
        </button>
      </div>
      <div className="action-row">
        {seat ? (
          <button className="btn" type="button" data-testid="move-to-bench" onClick={onMoveToBench}>
            {t('moveToBench')}
          </button>
        ) : (
          <span className="help">{t('tapSeatToPlace')}</span>
        )}
      </div>
      {locked && pos ? (
        <div className="inspector-lock" data-testid="student-lock-status">
          <span>{t('lockedAt', { row: pos.row, col: pos.col })}</span>
          <button className="btn" type="button" data-testid="unlock-student" onClick={onUnlock}>
            {t('unlockCancel')}
          </button>
        </div>
      ) : seat ? (
        <p className="help" data-testid="student-unlocked">
          {t('notLockedHelp')}
        </p>
      ) : null}
      <div className="inspector-rules" data-testid="selected-student-rules">
        {studentRules.length === 0 ? (
          <p className="help" data-testid="no-student-rules">
            {t('noStudentRules')}
          </p>
        ) : (
          studentRules.map((rule) => {
            const ok = ruleIsSatisfied(rule, conflicts)
            return (
              <div className="inspector-rule" key={rule.id} data-testid={`student-rule-${rule.id}`}>
                <div className="inspector-rule-row">
                  <button type="button" className="inspector-rule-main" onClick={() => startEdit(rule)}>
                    <span className={`status-badge ${ok ? 'ok' : 'bad'}`}>{ok ? t('satisfied') : t('conflictBadge')}</span>
                    <span>
                      <strong>{ruleTitle(rule)}</strong>
                      <span className="muted"> · {ruleDetail(rule, names, student.id)}</span>
                    </span>
                  </button>
                  <div className="inspector-rule-actions">
                    <button className="btn" type="button" data-testid={`adjust-rule-${rule.id}`} onClick={() => startEdit(rule)}>
                      {t('adjust')}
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
                      {t('delete')}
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
          {t('addRule')}
        </button>
      )}
      <p className="help">{t('inspectorHelp')}</p>
    </section>
  )
}

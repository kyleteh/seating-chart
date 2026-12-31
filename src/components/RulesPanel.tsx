import { useMemo, useState } from 'react'
import { displayName, ruleIsSatisfied, ruleTitle } from '../lib/conflicts'
import { localizedStudentName } from '../lib/names'
import { adjacentScopeLabel, notAdjacentScopeLabel, parseSeatId } from '../lib/geometry'
import { lockedStudents } from '../lib/project'
import { RULE_CATEGORIES, rulesOfType } from '../lib/ruleGroups'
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
import { t } from '../i18n'

interface Props {
  project: ClassProject
  conflicts: Conflict[]
  names: Map<string, Student>
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onGenerate: () => void
  onToggleAvoidDeskMate: (value: boolean) => void
  onToggleAvoidSeat: (value: boolean) => void
  onSaveRule: (rule: Rule, message: string) => void
  onUnlockSeat: (seatId: string) => void
  onRemoveRule: (ruleId: string) => void
  onInvalid: (message: string) => void
}

interface RuleDraft {
  studentIds: string[]
  adjacentScope: AdjacentScope
  notAdjacentScope: NotAdjacentScope
  includeDiagonal: boolean
  rows: number[]
  cols: number[]
}

function emptyDraft(type: RuleType): RuleDraft {
  return {
    studentIds: [],
    adjacentScope: 'both',
    notAdjacentScope: 'both',
    includeDiagonal: false,
    rows: type === 'prefer_row' ? [1, 2] : [1],
    cols: [1],
  }
}

function draftFromRule(rule: Rule): RuleDraft {
  return {
    studentIds: [...rule.studentIds],
    adjacentScope: rule.adjacentScope ?? 'both',
    notAdjacentScope: rule.notAdjacentScope ?? 'both',
    includeDiagonal: Boolean(rule.includeDiagonal),
    rows: rule.rows?.length ? [...rule.rows] : [1],
    cols: rule.cols?.length ? [...rule.cols] : [1],
  }
}

function isPairType(type: RuleType): boolean {
  return type === 'must_desk_mate' || type === 'must_adjacent' || type === 'must_not_adjacent'
}

function ruleSummary(rule: Rule, names: Map<string, Student>): string {
  const people = rule.studentIds.map((id) => displayName(names.get(id))).join(t('listSep'))
  if (rule.type === 'prefer_row') return `${people} · ${(rule.rows ?? []).map((row) => t('rowLabel', { row })).join(t('listSep'))}`
  if (rule.type === 'prefer_col') return `${people} · ${(rule.cols ?? []).map((col) => t('colLabel', { col })).join(t('listSep'))}`
  return people
}

export function RulesPanel({
  project,
  conflicts,
  names,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onGenerate,
  onToggleAvoidDeskMate,
  onToggleAvoidSeat,
  onSaveRule,
  onUnlockSeat,
  onRemoveRule,
  onInvalid,
}: Props) {
  const [locksOpen, setLocksOpen] = useState(true)
  const [openTypes, setOpenTypes] = useState<RuleType[]>(() => RULE_CATEGORIES.map((category) => category.type))
  const locks = lockedStudents(project)
  const [addingType, setAddingType] = useState<RuleType | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<RuleDraft>(emptyDraft('must_desk_mate'))
  const [query, setQuery] = useState('')

  const students = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return project.students
    return project.students.filter((student) =>
      `${student.seatNumber} ${student.chineseName} ${student.englishName}`.toLowerCase().includes(q),
    )
  }, [project.students, query])

  const toggleOpen = (type: RuleType) => {
    setOpenTypes((current) => (current.includes(type) ? current.filter((item) => item !== type) : [...current, type]))
  }

  const startAdd = (type: RuleType) => {
    setAddingType(type)
    setEditingId(null)
    setDraft(emptyDraft(type))
    setQuery('')
    setOpenTypes((current) => (current.includes(type) ? current : [...current, type]))
  }

  const startEdit = (rule: Rule) => {
    setAddingType(null)
    setEditingId(rule.id)
    setDraft(draftFromRule(rule))
    setQuery('')
    setOpenTypes((current) => (current.includes(rule.type) ? current : [...current, rule.type]))
  }

  const cancelForm = () => {
    setAddingType(null)
    setEditingId(null)
    setQuery('')
  }

  const saveForm = (type: RuleType, ruleId?: string) => {
    if (draft.studentIds.length === 0) {
      onInvalid(t('pickStudentFirst'))
      return
    }
    if (isPairType(type) && draft.studentIds.length < 2) {
      onInvalid(t('pickTwoStudents'))
      return
    }
    if (type === 'prefer_row' && draft.rows.length === 0) {
      onInvalid(t('pickOneRow'))
      return
    }
    if (type === 'prefer_col' && draft.cols.length === 0) {
      onInvalid(t('pickOneCol'))
      return
    }
    onSaveRule(
      {
        id: ruleId ?? createId('rule'),
        type,
        studentIds: isPairType(type) ? draft.studentIds : [draft.studentIds[0]],
        adjacentScope: draft.adjacentScope,
        notAdjacentScope: draft.notAdjacentScope,
        includeDiagonal: draft.includeDiagonal,
        rows: draft.rows,
        cols: draft.cols,
      },
      ruleId ? t('ruleUpdated') : t('ruleAdded'),
    )
    cancelForm()
  }

  const form = (type: RuleType, ruleId?: string) => (
    <div className="rule-form" data-testid={ruleId ? `rule-edit-${ruleId}` : `rule-add-${type}`}>
      {type === 'must_adjacent' ? (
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
      {type === 'must_not_adjacent' ? (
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
      {type === 'prefer_row' ? (
        <>
          <div className="chip-row">
            <button
              type="button"
              className="chip"
              onClick={() => setDraft((current) => ({ ...current, rows: [1, 2].filter((row) => row <= project.layout.rows) }))}
            >
              {t('frontRows')}
            </button>
            <button
              type="button"
              className="chip"
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  rows: [project.layout.rows - 1, project.layout.rows].filter((row) => row >= 1),
                }))
              }
            >
              {t('backRows')}
            </button>
          </div>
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
        </>
      ) : null}
      {type === 'prefer_col' ? (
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
      <input className="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('searchPickStudent')} />
      <div className="chip-row rule-student-picks">
        {students.map((student) => (
          <button
            key={student.id}
            type="button"
            className={`chip ${draft.studentIds.includes(student.id) ? 'active' : ''}`}
            onClick={() =>
              setDraft((current) => {
                const exists = current.studentIds.includes(student.id)
                if (!isPairType(type)) return { ...current, studentIds: [student.id] }
                return {
                  ...current,
                  studentIds: exists ? current.studentIds.filter((id) => id !== student.id) : [...current.studentIds, student.id],
                }
              })
            }
          >
            {localizedStudentName(student)}
          </button>
        ))}
      </div>
      <div className="action-row">
        <button className="btn primary" type="button" data-testid="save-rule-form" onClick={() => saveForm(type, ruleId)}>
          {t('save')}
        </button>
        <button className="btn" type="button" onClick={cancelForm}>
          {t('cancel')}
        </button>
      </div>
    </div>
  )

  return (
    <section className="panel rules-panel" data-testid="rules-panel">
      <div className="rules-panel-head">
        <h2>{t('rulesTitle')}</h2>
        <div className="action-row">
          <button className="btn" type="button" onClick={onUndo} disabled={!canUndo}>
            {t('undo')}
          </button>
          <button className="btn" type="button" onClick={onRedo} disabled={!canRedo}>
            {t('redo')}
          </button>
          <button className="btn" type="button" data-testid="generate-from-rules" onClick={onGenerate}>
            {t('generateChart')}
          </button>
        </div>
      </div>

      <div className="rule-groups">
        <section className="rule-group" data-testid="rule-group-fixed_seat">
          <div className="rule-group-head">
            <button type="button" className="rule-group-toggle" onClick={() => setLocksOpen((open) => !open)} aria-expanded={locksOpen}>
              <strong>{t('fixedSeatsLocks')}</strong>
              <span className="rule-count">{t('ruleCount', { n: locks.length })}</span>
            </button>
          </div>
          {locksOpen ? (
            <div className="rule-group-body">
              {locks.length === 0 ? (
                <p className="help" data-testid="rule-empty-fixed_seat">
                  {t('noLocks')}
                </p>
              ) : (
                locks.map((item) => {
                  const pos = parseSeatId(item.seatId)
                  const student = names.get(item.studentId)
                  return (
                    <div className="rule-item rule-group-item" key={item.seatId} data-testid={`lock-rule-${item.studentId}`}>
                      <div className="rule-group-item-main">
                        <span className="status-badge ok">{t('satisfied')}</span>
                        <div>
                          <strong>{t('typeFixedSeat')}</strong>
                          <div className="muted">
                            {displayName(student)}
                            {pos ? ` · ${t('rowColLabel', { row: pos.row, col: pos.col })}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="action-row">
                        <button
                          className="btn"
                          type="button"
                          data-testid={`unlock-rule-${item.studentId}`}
                          onClick={() => onUnlockSeat(item.seatId)}
                        >
                          {t('unlockDelete')}
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          ) : null}
        </section>
        {RULE_CATEGORIES.map((category) => {
          const rules = rulesOfType(project.rules, category.type)
          const conflictCount = rules.filter((rule) => !ruleIsSatisfied(rule, conflicts)).length
          const open = openTypes.includes(category.type)
          return (
            <section className="rule-group" key={category.type} data-testid={`rule-group-${category.type}`}>
              <div className="rule-group-head">
                <button type="button" className="rule-group-toggle" onClick={() => toggleOpen(category.type)} aria-expanded={open}>
                  <strong>{t(category.title)}</strong>
                  <span className="rule-count">{t('ruleCount', { n: rules.length })}</span>
                  {conflictCount > 0 ? <span className="rule-conflict-count">{t('conflictCountShort', { n: conflictCount })}</span> : null}
                </button>
                <button
                  type="button"
                  className="btn"
                  data-testid={`add-rule-${category.type}`}
                  onClick={() => startAdd(category.type)}
                >
                  {t('addShort')}
                </button>
              </div>
              {open ? (
                <div className="rule-group-body">
                  {addingType === category.type ? form(category.type) : null}
                  {rules.length === 0 && addingType !== category.type ? (
                    <p className="help" data-testid={`rule-empty-${category.type}`}>
                      {t('noneYet')}
                    </p>
                  ) : null}
                  {rules.map((rule) => {
                    const ok = ruleIsSatisfied(rule, conflicts)
                    return (
                      <div className="rule-item rule-group-item" key={rule.id} data-testid={`rule-item-${rule.id}`}>
                        <div className="rule-group-item-main">
                          <span className={`status-badge ${ok ? 'ok' : 'bad'}`}>{ok ? t('satisfied') : t('conflictBadge')}</span>
                          <div>
                            <strong>{ruleTitle(rule)}</strong>
                            <div className="muted">{ruleSummary(rule, names)}</div>
                          </div>
                        </div>
                        <div className="action-row">
                          <button className="btn" type="button" data-testid={`edit-rule-${rule.id}`} onClick={() => startEdit(rule)}>
                            {t('adjust')}
                          </button>
                          <button
                            className="btn"
                            type="button"
                            data-testid={`delete-rule-${rule.id}`}
                            onClick={() => {
                              onRemoveRule(rule.id)
                              if (editingId === rule.id) cancelForm()
                            }}
                          >
                            {t('delete')}
                          </button>
                        </div>
                        {editingId === rule.id ? form(rule.type, rule.id) : null}
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </section>
          )
        })}
      </div>

      <label className="btn" style={{ marginTop: 8 }}>
        <input
          type="checkbox"
          checked={project.avoidPreviousDeskMate}
          onChange={(event) => onToggleAvoidDeskMate(event.target.checked)}
        />
        {t('avoidPreviousDeskMate')}
      </label>
      <label className="btn">
        <input type="checkbox" checked={project.avoidPreviousSeat} onChange={(event) => onToggleAvoidSeat(event.target.checked)} />
        {t('avoidPreviousSeat')}
      </label>
    </section>
  )
}

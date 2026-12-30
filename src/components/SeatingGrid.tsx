import { columnGroups, displayRows, isSeatEnabled, seatId } from '../lib/geometry'
import { EnglishName } from './EnglishName'
import { conflictsForSeat, studentsWithRules } from '../lib/conflicts'
import type { ClassProject, Conflict, Student } from '../lib/types'
import { t } from '../i18n'

interface Props {
  project: ClassProject
  conflicts: Conflict[]
  layoutMode: boolean
  selectedSeat: string | null
  pulseSeats: string[]
  showEnglish: boolean
  onSeatClick: (seat: string, row: number, col: number) => void
  onAisleToggle: (afterCol: number) => void
  onSeatDrop: (from: { kind: 'seat' | 'student'; id: string }, targetSeat: string) => void
  onToggleLock: (seat: string) => void
  onToggleDisabled: (row: number, col: number) => void
}

function lookup(students: Student[]): Map<string, Student> {
  return new Map(students.map((student) => [student.id, student]))
}

export function SeatingGrid({
  project,
  conflicts,
  layoutMode,
  selectedSeat,
  pulseSeats,
  showEnglish,
  onSeatClick,
  onAisleToggle,
  onSeatDrop,
  onToggleLock,
  onToggleDisabled,
}: Props) {
  const names = lookup(project.students)
  const ruled = studentsWithRules(project.rules)
  const rows = displayRows(project.layout)
  const groups = columnGroups(project.layout)
  const podium = <div className="podium">{t('podium')}</div>

  return (
    <>
      {podium}
      <div className="chart-scroll">
        <div className="grid-wrap" data-testid="seating-grid">
          <div className="col-heads">
            <div className="row-label" />
            {Array.from({ length: project.layout.cols }, (_, i) => i + 1).map((col) => (
              <div key={col} style={{ display: 'flex' }}>
                <div className="col-label">{t('colLabel', { col })}</div>
                {col < project.layout.cols ? (
                  <button
                    type="button"
                    className={`aisle-toggle ${project.layout.aislesAfterCol[col - 1] ? 'on' : ''}`}
                    data-testid={`aisle-${col}`}
                    title={project.layout.aislesAfterCol[col - 1] ? t('aisleRemove') : t('aisleAdd')}
                    onClick={() => onAisleToggle(col)}
                  >
                    {project.layout.aislesAfterCol[col - 1] ? t('aisle') : '·'}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          {rows.map((row) => (
            <div className="seat-row" key={row}>
              <div className="row-label">{t('rowLabel', { row })}</div>
              {groups.map((group, groupIndex) => (
                <div key={`${row}-${group.join('-')}`} style={{ display: 'flex' }}>
                  <div className="desk-group">
                    {group.map((col) => {
                      const id = seatId(row, col)
                      const enabled = isSeatEnabled(project.layout, row, col)
                      const studentId = enabled ? project.assignment[id] : null
                      const student = studentId ? names.get(studentId) : undefined
                      const seatConflicts = conflictsForSeat(conflicts, id, studentId)
                      const locked = project.lockedSeatIds.includes(id)
                      return (
                        <div
                          role="button"
                          tabIndex={0}
                          key={id}
                          className={[
                            'seat',
                            enabled ? '' : 'disabled',
                            student ? '' : 'empty',
                            selectedSeat === id ? 'selected' : '',
                            locked ? 'locked' : '',
                            seatConflicts.length ? 'conflict' : '',
                            pulseSeats.includes(id) ? 'pulse' : '',
                          ].join(' ')}
                          data-testid={`seat-${id}`}
                          draggable={Boolean(student) && !layoutMode}
                          onDragStart={(event) => {
                            if (!student) return
                            if ((event.target as HTMLElement).closest('.seat-lock')) {
                              event.preventDefault()
                              return
                            }
                            event.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'seat', id }))
                          }}
                          onDragOver={(event) => {
                            if (enabled) event.preventDefault()
                          }}
                          onDrop={(event) => {
                            event.preventDefault()
                            if (!enabled) return
                            const raw = event.dataTransfer.getData('text/plain')
                            if (!raw) return
                            try {
                              const payload = JSON.parse(raw) as { kind: 'seat' | 'student'; id: string }
                              onSeatDrop(payload, id)
                            } catch {
                              /* ignore malformed drops */
                            }
                          }}
                          onClick={() => onSeatClick(id, row, col)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault()
                              onSeatClick(id, row, col)
                            }
                          }}
                          title={seatConflicts.map((item) => item.message).join('\n')}
                        >
                          {ruled.has(studentId ?? '') ? <span className="rule-dot" /> : null}
                          {seatConflicts.length ? <span className="badge">!</span> : null}
                          {student && !layoutMode ? (
                            <button
                              type="button"
                              className={`seat-lock ${locked ? 'on' : ''}`}
                              data-testid={`lock-${id}`}
                              aria-label={locked ? t('unlockSeat') : t('lockSeat')}
                              draggable={false}
                              onPointerDown={(event) => {
                                event.stopPropagation()
                              }}
                              onMouseDown={(event) => {
                                event.stopPropagation()
                              }}
                              onDragStart={(event) => {
                                event.preventDefault()
                                event.stopPropagation()
                              }}
                              onClick={(event) => {
                                event.preventDefault()
                                event.stopPropagation()
                                onToggleLock(id)
                              }}
                            >
                              {locked ? '🔒' : '🔓'}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={`seat-block ${enabled ? '' : 'restore'}`}
                            data-testid={`block-${id}`}
                            aria-label={enabled ? t('disableSeat') : t('enableSeat')}
                            draggable={false}
                            onPointerDown={(event) => {
                              event.stopPropagation()
                            }}
                            onMouseDown={(event) => {
                              event.stopPropagation()
                            }}
                            onDragStart={(event) => {
                              event.preventDefault()
                              event.stopPropagation()
                            }}
                            onClick={(event) => {
                              event.preventDefault()
                              event.stopPropagation()
                              onToggleDisabled(row, col)
                            }}
                          >
                            {enabled ? '×' : '＋'}
                          </button>
                          {!enabled ? (
                            <span>{t('disabledSeat')}</span>
                          ) : student ? (
                            <>
                              <span className="num">{student.seatNumber}</span>
                              <span className="cn">{student.chineseName}</span>
                              {showEnglish ? <EnglishName name={student.englishName} className="en" fontSizePx={10} minFontSizePx={8} /> : null}
                            </>
                          ) : (
                            <span className="muted">{t('emptySeat')}</span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                  {groupIndex < groups.length - 1 ? <div className="aisle-gap on">{t('aisle')}</div> : null}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

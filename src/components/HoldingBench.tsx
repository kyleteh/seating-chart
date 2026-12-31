import type { Student } from '../lib/types'
import { t, useLang } from '../i18n'
import { localizedStudentName, studentNames } from '../lib/names'

interface Props {
  students: Student[]
  showSecondary?: boolean
  selectedStudentId: string | null
  onSelect: (studentId: string) => void
  onDropStudent: (from: { kind: 'seat' | 'student'; id: string }) => void
  onFillEmpty: () => void
}

export function HoldingBench({ students, showSecondary = false, selectedStudentId, onSelect, onDropStudent, onFillEmpty }: Props) {
  const lang = useLang()
  return (
    <section
      className="holding-bench"
      data-testid="holding-bench"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        const raw = event.dataTransfer.getData('text/plain')
        if (!raw) return
        try {
          onDropStudent(JSON.parse(raw) as { kind: 'seat' | 'student'; id: string })
        } catch {
          /* ignore malformed drops */
        }
      }}
    >
      <div className="holding-head">
        <strong>{t('benchTitle')}</strong>
        <span className="muted">{students.length ? t('benchWaiting', { n: students.length }) : t('benchDragHint')}</span>
        <button className="btn" type="button" data-testid="fill-bench" onClick={onFillEmpty} disabled={students.length === 0}>
          {t('benchFillAll')}
        </button>
      </div>
      <div className="holding-list">
        {students.length === 0 ? <span className="help">{t('benchEmpty')}</span> : null}
        {students.map((student) => (
          <button
            key={student.id}
            type="button"
            className={`holding-chip ${selectedStudentId === student.id ? 'active' : ''}`}
            data-testid={`bench-${student.id}`}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'student', id: student.id }))
            }}
            onClick={() => onSelect(student.id)}
          >
            <span className="num">{student.seatNumber}</span>
            {lang === 'zh' && student.chineseName?.trim() ? (
              <span>{student.chineseName}</span>
            ) : (
              <span className="compact-student-names">
                <span>{localizedStudentName(student, lang)}</span>
                {studentNames(student, showSecondary, lang).secondary ? (
                  <small>{studentNames(student, showSecondary, lang).secondary}</small>
                ) : null}
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  )
}

import type { Student } from '../lib/types'

interface Props {
  students: Student[]
  selectedStudentId: string | null
  onSelect: (studentId: string) => void
  onDropStudent: (from: { kind: 'seat' | 'student'; id: string }) => void
  onFillEmpty: () => void
}

export function HoldingBench({ students, selectedStudentId, onSelect, onDropStudent, onFillEmpty }: Props) {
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
        <strong>暂存区 / 闲置区</strong>
        <span className="muted">{students.length ? `${students.length} 人待安排` : '可把同学拖到这里暂存'}</span>
        <button className="btn" type="button" data-testid="fill-bench" onClick={onFillEmpty} disabled={students.length === 0}>
          全部放回空位
        </button>
      </div>
      <div className="holding-list">
        {students.length === 0 ? <span className="help">暂存区是空的。点选座位上的同学后，可点「移到暂存区」。</span> : null}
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
            <span>{student.chineseName}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

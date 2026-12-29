import { padSeatNumber } from './format'
import { createId } from './sample'
import type { Student } from './types'

export interface ParsedRosterRow {
  seatNumber: string
  chineseName: string
  englishName: string
}

const HEADER_HINTS = ['座号', '学号', '编号', '中文', '姓名', '英文', 'english', 'name', 'seat']

function looksLikeHeader(cells: string[]): boolean {
  const joined = cells.join(' ').toLowerCase()
  return HEADER_HINTS.some((hint) => joined.includes(hint.toLowerCase()))
}

function splitLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((cell) => cell.trim())
  if (line.includes(',')) return line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''))
  if (line.includes('，')) return line.split('，').map((cell) => cell.trim())
  return line.trim().split(/\s+/).filter(Boolean)
}

function isSeatToken(value: string): boolean {
  return /^\d{1,3}$/.test(value.trim())
}

function hasCjk(value: string): boolean {
  return /[\u3400-\u9fff]/.test(value)
}

export function parseRosterText(text: string): ParsedRosterRow[] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const rows: ParsedRosterRow[] = []
  lines.forEach((line, index) => {
    const cells = splitLine(line).filter((cell) => cell.length > 0)
    if (cells.length === 0) return
    if (index === 0 && looksLikeHeader(cells)) return

    let seatNumber = ''
    let chineseName = ''
    let englishName = ''

    if (cells.length === 1) {
      if (hasCjk(cells[0])) chineseName = cells[0]
      else englishName = cells[0]
    } else if (isSeatToken(cells[0])) {
      seatNumber = padSeatNumber(cells[0])
      chineseName = cells[1] ?? ''
      englishName = cells.slice(2).join(' ')
    } else if (hasCjk(cells[0])) {
      chineseName = cells[0]
      englishName = cells.slice(1).join(' ')
    } else {
      englishName = cells[0]
      chineseName = cells[1] ?? ''
      if (cells[2] && isSeatToken(cells[2])) seatNumber = padSeatNumber(cells[2])
    }

    if (!chineseName && !englishName) return
    rows.push({
      seatNumber,
      chineseName,
      englishName,
    })
  })

  return rows.map((row, index) => ({
    ...row,
    seatNumber: row.seatNumber || padSeatNumber(String(index + 1)),
  }))
}

export function rowsToStudents(rows: ParsedRosterRow[], existing: Student[] = []): Student[] {
  const used = new Set(existing.map((student) => student.id))
  return rows.map((row) => {
    const match = existing.find(
      (student) =>
        student.seatNumber === row.seatNumber ||
        (row.chineseName && student.chineseName === row.chineseName),
    )
    const id = match?.id ?? createId('stu')
    used.add(id)
    return {
      id,
      seatNumber: row.seatNumber,
      chineseName: row.chineseName,
      englishName: row.englishName,
    }
  })
}

export function parseCsv(text: string): ParsedRosterRow[] {
  return parseRosterText(text)
}

export function studentsToCsv(students: Student[], assignmentNote?: Array<{ student: Student; row?: number; col?: number }>): string {
  const header = assignmentNote ? '座号,中文名,英文名,排,列' : '座号,中文名,英文名'
  const lines = [header]
  if (assignmentNote) {
    for (const item of assignmentNote) {
      lines.push(
        [item.student.seatNumber, item.student.chineseName, item.student.englishName, item.row ?? '', item.col ?? '']
          .map(csvEscape)
          .join(','),
      )
    }
  } else {
    for (const student of students) {
      lines.push([student.seatNumber, student.chineseName, student.englishName].map(csvEscape).join(','))
    }
  }
  return `\uFEFF${lines.join('\n')}`
}

function csvEscape(value: string | number): string {
  const text = String(value)
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

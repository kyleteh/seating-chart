import { padSeatNumber } from './format'
import { createId } from './sample'
import type { Student } from './types'
import { t } from '../i18n'

export interface ParsedRosterRow {
  seatNumber: string
  chineseName: string
  englishName: string
}

const HEADER_HINTS = ['座号', '学号', '编号', '中文', '姓名', '英文', 'english', 'name', 'seat']
const SPACE_CHARS = String.raw`\p{White_Space}\u180E\u200B-\u200D\u2060\uFEFF`
const ALL_SPACE = new RegExp(`[${SPACE_CHARS}]`, 'gu')
const SPACE_RUN = new RegExp(`[${SPACE_CHARS}]+`, 'gu')
const EDGE_SPACE = new RegExp(`^[${SPACE_CHARS}]+|[${SPACE_CHARS}]+$`, 'gu')

function cleanCell(value: string): string {
  return value.replace(EDGE_SPACE, '')
}

function normalizeChinese(value: string): string {
  return value.replace(ALL_SPACE, '')
}

function normalizeEnglish(value: string): string {
  return cleanCell(value).replace(SPACE_RUN, ' ')
}

function normalizeDigits(value: string): string {
  return value.replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - 0xff10))
}

function looksLikeHeader(cells: string[]): boolean {
  const joined = cells.join(' ').toLowerCase()
  return HEADER_HINTS.some((hint) => joined.includes(hint.toLowerCase()))
}

function unquote(cell: string): string {
  const value = cleanCell(cell)
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return cleanCell(value.slice(1, -1).replace(/""/g, '"'))
  }
  return value.replace(/^"|"$/g, '')
}

function splitCsv(line: string, delimiter: string): string[] {
  const cells: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        cell += '""'
        i += 1
      } else {
        quoted = !quoted
        cell += char
      }
    } else if (char === delimiter && !quoted) {
      cells.push(unquote(cell))
      cell = ''
    } else {
      cell += char
    }
  }
  cells.push(unquote(cell))
  return cells
}

function splitLine(line: string): string[] | null {
  if (line.includes('\t')) return line.split('\t').map(cleanCell)
  if (line.includes(',')) return splitCsv(line, ',')
  if (line.includes('，')) return splitCsv(line, '，')
  return null
}

function isSeatToken(value: string): boolean {
  return /^[0-9]{1,3}$/.test(normalizeDigits(cleanCell(value)))
}

function seat(value: string): string {
  return padSeatNumber(normalizeDigits(cleanCell(value)))
}

function hasCjk(value: string): boolean {
  return /[\u3400-\u9fff\uf900-\ufaff\u{20000}-\u{2fa1f}]/u.test(value)
}

function byContent(tokens: string[]): { chineseName: string; englishName: string } {
  const chinese: string[] = []
  const english: string[] = []
  for (const token of tokens) {
    if (!token) continue
    if (hasCjk(token)) chinese.push(token)
    else english.push(token)
  }
  return {
    chineseName: normalizeChinese(chinese.join('')),
    englishName: normalizeEnglish(english.join(' ')),
  }
}

function parseColumns(cells: string[]): ParsedRosterRow {
  if (isSeatToken(cells[0])) {
    return {
      seatNumber: seat(cells[0]),
      chineseName: normalizeChinese(cells[1] ?? ''),
      englishName: normalizeEnglish(cells.slice(2).filter(Boolean).join(' ')),
    }
  }

  let seatNumber = ''
  let names = cells
  const lastIndex = cells.reduce((last, cell, index) => (cell ? index : last), -1)
  if (lastIndex > 0 && isSeatToken(cells[lastIndex]) && cells.slice(0, lastIndex).some(Boolean)) {
    seatNumber = seat(cells[lastIndex])
    names = cells.slice(0, lastIndex)
  }
  return { seatNumber, ...byContent(names) }
}

function parseSpaces(line: string): ParsedRosterRow {
  const tokens = cleanCell(line).split(SPACE_RUN).filter(Boolean)
  let seatNumber = ''
  if (tokens.length > 1 && isSeatToken(tokens[0])) {
    seatNumber = seat(tokens.shift()!)
  } else if (tokens.length > 1 && isSeatToken(tokens[tokens.length - 1])) {
    seatNumber = seat(tokens.pop()!)
  }

  if (!tokens.some(hasCjk)) {
    return { seatNumber, chineseName: '', englishName: normalizeEnglish(tokens.join(' ')) }
  }
  return { seatNumber, ...byContent(tokens) }
}

function stripBom(line: string): string {
  return line.replace(/^([^\S\r\n]*)\uFEFF/, '$1')
}

export function parseRosterText(text: string): ParsedRosterRow[] {
  const lines = text
    .replace(/^\uFEFF+/, '')
    .split(/\r\n|\n|\r/)
    .filter((line) => cleanCell(line).length > 0)

  const rows: ParsedRosterRow[] = []
  lines.forEach((rawLine, index) => {
    const line = stripBom(rawLine)
    const cells = splitLine(line)
    if (index === 0 && looksLikeHeader(cells ?? [normalizeHeader(line)])) return

    const { seatNumber, chineseName, englishName } = cells ? parseColumns(cells) : parseSpaces(line)
    if (!chineseName && !englishName) return
    rows.push({ seatNumber, chineseName, englishName })
  })

  return rows.map((row, index) => ({
    ...row,
    seatNumber: row.seatNumber || padSeatNumber(String(index + 1)),
  }))
}

function normalizeHeader(line: string): string {
  return line.replace(ALL_SPACE, '')
}

export function rowsToStudents(rows: ParsedRosterRow[], existing: Student[] = []): Student[] {
  const used = new Set(existing.map((student) => student.id))
  return rows.map((row) => {
    const chinese = normalizeChinese(row.chineseName)
    const match = existing.find(
      (student) =>
        student.seatNumber === row.seatNumber ||
        (chinese && normalizeChinese(student.chineseName) === chinese),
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
  const header = (assignmentNote ? [t('csvSeat'), t('csvChinese'), t('csvEnglish'), t('csvRow'), t('csvCol')] : [t('csvSeat'), t('csvChinese'), t('csvEnglish')]).join(',')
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

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { parseRosterText, rowsToStudents } from './parser'
import { gridToText, readXlsxGrid } from './xlsx'

const row = (seatNumber: string, chineseName: string, englishName: string) => ({
  seatNumber,
  chineseName,
  englishName,
})

// Build a minimal workbook so the test exercises the actual xlsx reader.
function makeXlsx(grid: string[][]): ArrayBuffer {
  const sheetRows = grid.map((cells, r) => {
    const content = cells
      .map((value, c) => value === '' ? '' : `<c r="${String.fromCharCode(65 + c)}${r + 1}" t="inlineStr"><is><t>${value}</t></is></c>`)
      .join('')
    return `<row r="${r + 1}">${content}</row>`
  }).join('')

  const encoder = new TextEncoder()
  const name = encoder.encode('xl/worksheets/sheet1.xml')
  const data = encoder.encode(`<worksheet><sheetData>${sheetRows}</sheetData></worksheet>`)
  const localSize = 30 + name.length + data.length
  const centralSize = 46 + name.length
  const buffer = new ArrayBuffer(localSize + centralSize + 22)
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)

  view.setUint32(0, 0x04034b50, true)
  view.setUint32(18, data.length, true)
  view.setUint32(22, data.length, true)
  view.setUint16(26, name.length, true)
  bytes.set(name, 30)
  bytes.set(data, 30 + name.length)

  view.setUint32(localSize, 0x02014b50, true)
  view.setUint32(localSize + 20, data.length, true)
  view.setUint32(localSize + 24, data.length, true)
  view.setUint16(localSize + 28, name.length, true)
  bytes.set(name, localSize + 46)

  const end = localSize + centralSize
  view.setUint32(end, 0x06054b50, true)
  view.setUint16(end + 8, 1, true)
  view.setUint16(end + 10, 1, true)
  view.setUint32(end + 12, centralSize, true)
  view.setUint32(end + 16, localSize, true)
  return buffer
}

describe('roster parser', () => {
  it('reads tab, comma and space separated rows', () => {
    const tab = parseRosterText('座号\t中文名\t英文名\n01\t陈予安\tChen Yu An\n02\t林书瑶\tLin Shu Yao')
    expect(tab).toHaveLength(2)
    expect(tab[0]).toMatchObject({ seatNumber: '01', chineseName: '陈予安', englishName: 'Chen Yu An' })

    const csv = parseRosterText('1,周子墨,Zhou Zi Mo')
    expect(csv[0].seatNumber).toBe('01')

    const spaced = parseRosterText('03 黄嘉宁 Huang Jia Ning')
    expect(spaced[0].chineseName).toBe('黄嘉宁')
    expect(spaced[0].englishName).toBe('Huang Jia Ning')
  })

  it('removes all whitespace from Chinese names and normalizes English names', () => {
    expect(parseRosterText('01\t 陈 \u3000予\u00a0安\u200b\u200d\ufeff \t  Amy\u3000\u00a0  Lee\tAnn ')).toEqual([
      row('01', '陈予安', 'Amy Lee'),
    ].map(() => row('01', '陈予安', 'Amy Lee Ann')))
    expect(parseRosterText('陈 予安')).toEqual([row('01', '陈予安', '')])
    expect(parseRosterText('Amy\u3000\u00a0\u200b  Lee')).toEqual([row('01', '', 'Amy Lee')])
  })

  it('keeps empty Chinese cells in tab-separated rows', () => {
    expect(parseRosterText('05\t\tAmy Lee\n06\t林书瑶\t\n\t\tLee Ann\n\t周子墨\tZhou Zi Mo')).toEqual([
      row('05', '', 'Amy Lee'),
      row('06', '林书瑶', ''),
      row('03', '', 'Lee Ann'),
      row('04', '周子墨', 'Zhou Zi Mo'),
    ])
    expect(parseRosterText('05\t\tAmy')).toEqual([row('05', '', 'Amy')])
  })

  it('identifies tab-separated names without a leading seat by content', () => {
    expect(parseRosterText('Amy Lee\t陈予安\n林书瑶\t\tLin Shu Yao\n\t周子墨\tZhou\nChen Yu An\t陈予安\t08')).toEqual([
      row('01', '陈予安', 'Amy Lee'),
      row('02', '林书瑶', 'Lin Shu Yao'),
      row('03', '周子墨', 'Zhou'),
      row('08', '陈予安', 'Chen Yu An'),
    ])
  })

  it('removes spaces inside tab-separated Chinese name cells', () => {
    expect(parseRosterText('01\t陈 予安\tChen Yu An\n02\t林\u3000书\u00a0瑶\tLin  Shu Yao')).toEqual([
      row('01', '陈予安', 'Chen Yu An'),
      row('02', '林书瑶', 'Lin Shu Yao'),
    ])
  })

  it('reads a single column of Chinese names containing spaces', () => {
    expect(parseRosterText('陈 予安\n林\u3000书\u00a0瑶\n周子墨')).toEqual([
      row('01', '陈予安', ''),
      row('02', '林书瑶', ''),
      row('03', '周子墨', ''),
    ])
  })

  it('reads a single column of English names', () => {
    expect(parseRosterText('  Amy   Lee  \nChen\u3000Yu An')).toEqual([
      row('01', '', 'Amy Lee'),
      row('02', '', 'Chen Yu An'),
    ])
  })

  it('reads space-separated rows with a seat and both names', () => {
    expect(parseRosterText('01 陈 予安 Chen Yu An\n１２　林　书瑶\u00a0Lin Shu Yao\n03 周子墨')).toEqual([
      row('01', '陈予安', 'Chen Yu An'),
      row('12', '林书瑶', 'Lin Shu Yao'),
      row('03', '周子墨', ''),
    ])
  })

  it('reads space-separated rows without a seat', () => {
    expect(parseRosterText('陈 予安 Chen Yu An\n林书瑶 Lin')).toEqual([
      row('01', '陈予安', 'Chen Yu An'),
      row('02', '林书瑶', 'Lin'),
    ])
  })

  it('reads English-first space-separated rows and trailing seats', () => {
    expect(parseRosterText('Chen Yu An 陈 予安 01\nLin Shu Yao 林书瑶\n09 Zhou Zi Mo 周子墨')).toEqual([
      row('01', '陈予安', 'Chen Yu An'),
      row('02', '林书瑶', 'Lin Shu Yao'),
      row('09', '周子墨', 'Zhou Zi Mo'),
    ])
  })

  it('keeps empty CSV cells and removes quotes', () => {
    expect(parseRosterText('"05",""," Amy   Lee "\n"０６"," 陈　予安 ","Chen Yu An"\n,,\nAmy Lee,,周子墨')).toEqual([
      row('05', '', 'Amy Lee'),
      row('06', '陈予安', 'Chen Yu An'),
      row('03', '周子墨', 'Amy Lee'),
    ])
    expect(parseRosterText('07，，Lee Ann')).toEqual([row('07', '', 'Lee Ann')])
  })

  it.each([
    ['座号', '中文名', '英文名'].join('\t'),
    '"No","中文名","English Name"',
    '座号 中文名 英文名',
    'Name',
  ])('skips header %s, including with BOM and blank lines', (header) => {
    const data = header.includes('\t') ? '01\t陈予安\tChen Yu An' : '01 陈予安 Chen Yu An'
    const input = ['\uFEFF', '', '  ', header, '', data, '\t\t', '\u3000'].join('\r\n')
    expect(parseRosterText(input)).toEqual([row('01', '陈予安', 'Chen Yu An')])
  })

  it('reads xlsx-derived text through the same tab-separated path', async () => {
    const grid = await readXlsxGrid(makeXlsx([
      ['座号', '中文名', '英文名'],
      ['01', '陈 予安', 'Chen  Yu An'],
      ['02', '', 'Amy Lee'],
      [],
      ['03', '', ''],
      ['', '林　书瑶', 'Lin Shu Yao'],
      ['06', '周子墨', ''],
    ]))
    const text = gridToText(grid)
    expect(text.split('\n')[2]).toBe('02\t\tAmy Lee')
    expect(parseRosterText(text)).toEqual([
      row('01', '陈予安', 'Chen Yu An'),
      row('02', '', 'Amy Lee'),
      row('03', '林书瑶', 'Lin Shu Yao'),
      row('06', '周子墨', ''),
    ])
    expect(gridToText([['陈 予安'], ['Amy Lee']])).toBe('陈 予安\nAmy Lee')
    expect(gridToText([['01', '陈\t予安', 'Chen\nYu An']])).toBe('01\t陈 予安\tChen Yu An')
  })

  it('matches existing students by seat or normalized Chinese name', () => {
    const existing = [
      { id: 'a', seatNumber: '01', chineseName: '测试甲', englishName: '' },
      { id: 'b', seatNumber: '02', chineseName: '陈　予安', englishName: '' },
    ]
    const students = rowsToStudents(parseRosterText('01\t测试丙\tTest C\n09\t陈 予安\tChen Yu An\n10\t测试丁\tTest D'), existing)
    expect(students[0].id).toBe('a')
    expect(students[1].id).toBe('b')
    expect(['a', 'b']).not.toContain(students[2].id)
  })
})

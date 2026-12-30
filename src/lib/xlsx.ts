import { t } from '../i18n'
const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50

function u16(view: DataView, offset: number): number {
  return view.getUint16(offset, true)
}

function u32(view: DataView, offset: number): number {
  return view.getUint32(offset, true)
}

function findEocd(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const min = Math.max(0, bytes.length - 22 - 65535)
  for (let i = bytes.length - 22; i >= min; i -= 1) {
    if (u32(view, i) === EOCD) return i
  }
  throw new Error(t('xlsxUnknown'))
}

async function inflate(data: Uint8Array, method: number): Promise<Uint8Array> {
  if (method === 0) return data
  if (method !== 8) throw new Error(t('xlsxCompression'))
  if (typeof DecompressionStream === 'undefined') {
    throw new Error(t('xlsxNoDecompress'))
  }
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const buffer = await new Response(stream).arrayBuffer()
  return new Uint8Array(buffer)
}

async function unzip(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const eocd = findEocd(bytes)
  const entries = u16(view, eocd + 10)
  let offset = u32(view, eocd + 16)
  const files = new Map<string, Uint8Array>()

  for (let i = 0; i < entries; i += 1) {
    if (u32(view, offset) !== CENTRAL) throw new Error(t('xlsxDirBroken'))
    const method = u16(view, offset + 10)
    const compressed = u32(view, offset + 20)
    const nameLen = u16(view, offset + 28)
    const extraLen = u16(view, offset + 30)
    const commentLen = u16(view, offset + 32)
    const localOffset = u32(view, offset + 42)
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLen))
    if (u32(view, localOffset) !== LOCAL) throw new Error(t('xlsxContentBroken'))
    const localNameLen = u16(view, localOffset + 26)
    const localExtraLen = u16(view, localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    const payload = bytes.subarray(dataStart, dataStart + compressed)
    files.set(name, await inflate(payload, method))
    offset += 46 + nameLen + extraLen + commentLen
  }
  return files
}

function xmlText(bytes: Uint8Array | undefined): string {
  if (!bytes) return ''
  return new TextDecoder('utf-8').decode(bytes)
}

function parseSharedStrings(xml: string): string[] {
  if (!xml) return []
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  return [...doc.getElementsByTagName('si')].map((node) =>
    [...node.getElementsByTagName('t')].map((item) => item.textContent ?? '').join(''),
  )
}

function colIndex(cellRef: string): number {
  const letters = cellRef.replace(/\d+/g, '')
  let index = 0
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64)
  return index - 1
}

function rowIndex(cellRef: string): number {
  return Number(cellRef.replace(/\D+/g, '')) - 1
}

function cellValue(cell: Element, shared: string[]): string {
  const type = cell.getAttribute('t')
  if (type === 'inlineStr') {
    return [...cell.getElementsByTagName('t')].map((item) => item.textContent ?? '').join('')
  }
  const raw = cell.getElementsByTagName('v')[0]?.textContent ?? ''
  if (type === 's') return shared[Number(raw)] ?? ''
  return raw
}

function firstSheetPath(files: Map<string, Uint8Array>): string {
  const workbook = xmlText(files.get('xl/workbook.xml'))
  const rels = xmlText(files.get('xl/_rels/workbook.xml.rels'))
  if (workbook && rels) {
    const book = new DOMParser().parseFromString(workbook, 'application/xml')
    const sheet = book.getElementsByTagName('sheet')[0]
    const relId = sheet?.getAttribute('r:id') ?? sheet?.getAttribute('id')
    if (relId) {
      const relDoc = new DOMParser().parseFromString(rels, 'application/xml')
      const rel = [...relDoc.getElementsByTagName('Relationship')].find((item) => item.getAttribute('Id') === relId)
      const target = rel?.getAttribute('Target')
      if (target) {
        const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`
        if (files.has(path)) return path
      }
    }
  }
  if (files.has('xl/worksheets/sheet1.xml')) return 'xl/worksheets/sheet1.xml'
  const fallback = [...files.keys()].find((name) => name.startsWith('xl/worksheets/sheet'))
  if (!fallback) throw new Error(t('xlsxNoSheet'))
  return fallback
}

export async function readXlsxGrid(buffer: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buffer)
  const shared = parseSharedStrings(xmlText(files.get('xl/sharedStrings.xml')))
  const sheetXml = xmlText(files.get(firstSheetPath(files)))
  const doc = new DOMParser().parseFromString(sheetXml, 'application/xml')
  const grid: string[][] = []
  for (const cell of [...doc.getElementsByTagName('c')]) {
    const ref = cell.getAttribute('r')
    if (!ref) continue
    const row = rowIndex(ref)
    const col = colIndex(ref)
    if (!grid[row]) grid[row] = []
    grid[row][col] = cellValue(cell, shared)
  }
  return grid.map((row) => {
    const width = row?.length ?? 0
    return Array.from({ length: width }, (_, i) => row?.[i] ?? '')
  })
}

export function gridToText(grid: string[][]): string {
  const rows = Array.from(grid, (row) => Array.from(row ?? [], (cell) => (cell ?? '').replace(/[\t\r\n]+/g, ' ')))
  let width = 0
  for (const row of rows) {
    row.forEach((cell, index) => {
      if (cell.length > 0) width = Math.max(width, index + 1)
    })
  }
  return rows
    .map((row) => {
      if (!row.some((cell) => cell.length > 0)) return ''
      return Array.from({ length: width }, (_, index) => row[index] ?? '').join('\t')
    })
    .join('\n')
}

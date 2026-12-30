import type { MessageKey } from '../i18n'
export type PrintMode = 'bw' | 'color'
export type PrintRegion = 'page' | 'cell' | 'aisle' | 'teacher' | 'text'
export type ChineseFontId = 'kaiti' | 'songti' | 'heiti' | 'fangsong'
export type LatinFontId = 'times' | 'georgia' | 'arial' | 'verdana'

export interface PrintColors {
  page: string
  cell: string
  aisle: string
  teacher: string
  text: string
}

export interface PrintStyle {
  mode: PrintMode
  colors: PrintColors
  chineseFont: ChineseFontId
  englishFont: LatinFontId
  numberFont: LatinFontId
  chineseSize: number
  englishSize: number
  numberSize: number
}

export const PRINT_REGIONS: Array<{ id: PrintRegion; label: MessageKey }> = [
  { id: 'page', label: 'regionPage' },
  { id: 'cell', label: 'regionCell' },
  { id: 'aisle', label: 'regionAisle' },
  { id: 'teacher', label: 'regionTeacher' },
  { id: 'text', label: 'regionText' },
]

export const CHINESE_FONTS: Array<{ id: ChineseFontId; label: MessageKey; stack: string }> = [
  { id: 'kaiti', label: 'fontKaiti', stack: "KaiTi, 'TW-Kai', 'Kaiti SC', STKaiti, serif" },
  { id: 'songti', label: 'fontSongti', stack: "SimSun, 'Songti SC', 'Noto Serif SC', serif" },
  { id: 'heiti', label: 'fontHeiti', stack: "SimHei, 'Heiti SC', 'Noto Sans SC', sans-serif" },
  { id: 'fangsong', label: 'fontFangsong', stack: "FangSong, STFangsong, 'Zhuque Fangsong', serif" },
]

export const LATIN_FONTS: Array<{ id: LatinFontId; label: string; stack: string }> = [
  { id: 'times', label: 'Times New Roman', stack: "'Times New Roman', Tinos, Times, 'Liberation Serif', serif" },
  { id: 'georgia', label: 'Georgia', stack: "Georgia, Gelasio, 'Times New Roman', serif" },
  { id: 'arial', label: 'Arial', stack: "Arial, Arimo, 'Liberation Sans', sans-serif" },
  { id: 'verdana', label: 'Verdana', stack: "Verdana, 'Noto Sans', sans-serif" },
]

export const BW_COLORS: PrintColors = {
  page: '#ffffff',
  cell: '#ffffff',
  aisle: '#ffffff',
  teacher: '#ffffff',
  text: '#111111',
}

export const DEFAULT_COLOR_COLORS: PrintColors = {
  page: '#f4efe4',
  cell: '#fffaf1',
  aisle: '#d7eadc',
  teacher: '#e5f0ea',
  text: '#1f2a24',
}

export const PRINT_SWATCHES = ['#ffffff', '#f4efe4', '#fffaf1', '#fde8e6', '#fef0c7', '#e5f3ef', '#d7eadc', '#e5f0ea', '#dbe7f5', '#1f2a24', '#111111', '#1f6f62', '#8d6b3e', '#175cd3']

export const DEFAULT_PRINT_STYLE: PrintStyle = {
  mode: 'bw',
  colors: { ...DEFAULT_COLOR_COLORS },
  chineseFont: 'kaiti',
  englishFont: 'times',
  numberFont: 'times',
  chineseSize: 26,
  englishSize: 12,
  numberSize: 22,
}

export const MIN_PRINT_FONT = 10
export const MAX_PRINT_FONT = 36

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function asHex(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback
}

function asSize(value: unknown, fallback: number): number {
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.min(MAX_PRINT_FONT, Math.max(MIN_PRINT_FONT, Math.round(numeric)))
}

function asChineseFont(value: unknown): ChineseFontId {
  return CHINESE_FONTS.some((item) => item.id === value) ? (value as ChineseFontId) : DEFAULT_PRINT_STYLE.chineseFont
}

function asLatinFont(value: unknown, fallback: LatinFontId): LatinFontId {
  return LATIN_FONTS.some((item) => item.id === value) ? (value as LatinFontId) : fallback
}

export function parsePrintStyle(value: unknown): PrintStyle {
  if (!isRecord(value)) return structuredClone(DEFAULT_PRINT_STYLE)
  const colors = isRecord(value.colors) ? value.colors : {}
  return {
    mode: value.mode === 'color' ? 'color' : 'bw',
    colors: {
      page: asHex(colors.page, DEFAULT_COLOR_COLORS.page),
      cell: asHex(colors.cell, DEFAULT_COLOR_COLORS.cell),
      aisle: asHex(colors.aisle, DEFAULT_COLOR_COLORS.aisle),
      teacher: asHex(colors.teacher, DEFAULT_COLOR_COLORS.teacher),
      text: asHex(colors.text, DEFAULT_COLOR_COLORS.text),
    },
    chineseFont: asChineseFont(value.chineseFont),
    englishFont: asLatinFont(value.englishFont, DEFAULT_PRINT_STYLE.englishFont),
    numberFont: asLatinFont(value.numberFont, DEFAULT_PRINT_STYLE.numberFont),
    chineseSize: asSize(value.chineseSize, DEFAULT_PRINT_STYLE.chineseSize),
    englishSize: asSize(value.englishSize, DEFAULT_PRINT_STYLE.englishSize),
    numberSize: asSize(value.numberSize, DEFAULT_PRINT_STYLE.numberSize),
  }
}

export function activePrintColors(style: PrintStyle): PrintColors {
  return style.mode === 'color' ? style.colors : BW_COLORS
}

export function chineseFontStack(id: ChineseFontId): string {
  return CHINESE_FONTS.find((item) => item.id === id)?.stack ?? CHINESE_FONTS[0].stack
}

export function latinFontStack(id: LatinFontId): string {
  return LATIN_FONTS.find((item) => item.id === id)?.stack ?? LATIN_FONTS[0].stack
}

function stackFamilies(stack: string): string[] {
  return stack.split(',').map((item) => item.trim()).filter(Boolean)
}

export function printFontLoadSpecs(style: PrintStyle): string[] {
  const chinese = stackFamilies(chineseFontStack(style.chineseFont))
  const english = stackFamilies(latinFontStack(style.englishFont))
  const numbers = stackFamilies(latinFontStack(style.numberFont))
  return [
    ...chinese.map((family) => `${style.chineseSize}px ${family}`),
    ...english.map((family) => `${style.englishSize}px ${family}`),
    ...numbers.map((family) => `${style.numberSize}px ${family}`),
    `24px ${chinese[0] ?? 'KaiTi'}`,
    `16px ${chinese[0] ?? 'KaiTi'}`,
  ]
}

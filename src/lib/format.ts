export interface EnglishNameFormatOptions {
  maxWidthPx: number
  fontSizePx?: number
  minFontSizePx?: number
  fontFamily?: string
  measureText?: (text: string, fontSizePx: number) => number
  allowShrink?: boolean
  /** Break a still-too-wide line onto more lines, then shrink any leftover word. */
  extraWrap?: boolean
}

export interface EnglishNameSeatFormat {
  lines: string[]
  fontSizePx: number
  wrapped: boolean
}

const COMPOUND_SURNAMES = new Set([
  'OU YANG',
  'AU YEONG',
  'AO YANG',
  'SI TU',
  'SZE TO',
  'SHANG GUAN',
  'ZHU GE',
  'DONG FANG',
  'HUANG FU',
  'NAM GONG',
  'NAN GONG',
  'DUAN MU',
  'XIA HOU',
  'GONG SUN',
  'MU RONG',
  'LING HU',
  'ZHANG SUN',
  'YU WEN',
  'SITU',
  'SETO',
])

const PATRONYMIC_MARKERS = new Set(['BIN', 'BINTI', 'A/L', 'A/P'])

export function normalizeEnglishName(rawName: string): string {
  return rawName.trim().replace(/\s+/g, ' ')
}

export function splitEnglishName(rawName: string): { surname: string; givenName: string } {
  const cleaned = normalizeEnglishName(rawName)
  if (!cleaned) return { surname: '', givenName: '' }

  const comma = cleaned.indexOf(',')
  if (comma >= 0) {
    return {
      surname: cleaned.slice(0, comma).trim(),
      givenName: cleaned.slice(comma + 1).trim(),
    }
  }

  const tokens = cleaned.split(' ').filter(Boolean)
  if (tokens.length <= 1) return { surname: cleaned, givenName: '' }

  const upper = tokens.map((token) => token.toUpperCase())
  const markerIndex = upper.findIndex((token) => PATRONYMIC_MARKERS.has(token))
  if (markerIndex > 0) {
    return {
      surname: tokens.slice(0, markerIndex).join(' '),
      givenName: tokens.slice(markerIndex).join(' '),
    }
  }

  if (tokens.length >= 3 && COMPOUND_SURNAMES.has(`${upper[0]} ${upper[1]}`)) {
    return {
      surname: `${tokens[0]} ${tokens[1]}`,
      givenName: tokens.slice(2).join(' '),
    }
  }

  return {
    surname: tokens[0],
    givenName: tokens.slice(1).join(' '),
  }
}

export function estimateTextWidth(text: string, fontSizePx: number): number {
  let width = 0
  for (const char of text) {
    if (char === ' ') width += fontSizePx * 0.33
    else if (/[A-Z]/.test(char)) width += fontSizePx * 0.68
    else if (/[a-z]/.test(char)) width += fontSizePx * 0.52
    else width += fontSizePx * 0.62
  }
  return width
}

export function measureTextWidth(
  text: string,
  fontSizePx: number,
  fontFamily = '"Noto Sans SC", "PingFang SC", sans-serif',
): number {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (context) {
      context.font = `${fontSizePx}px ${fontFamily}`
      return context.measureText(text).width
    }
  }
  return estimateTextWidth(text, fontSizePx)
}

export function formatEnglishNameForSeat(
  rawName: string,
  options: EnglishNameFormatOptions,
): EnglishNameSeatFormat {
  const cleaned = normalizeEnglishName(rawName)
  const fontSizePx = options.fontSizePx ?? 11
  const minFontSizePx = options.minFontSizePx ?? 9
  const measure = options.measureText ?? ((text, size) => measureTextWidth(text, size, options.fontFamily))
  if (!cleaned) return { lines: [], fontSizePx, wrapped: false }

  if (measure(cleaned, fontSizePx) <= options.maxWidthPx) {
    return { lines: [cleaned], fontSizePx, wrapped: false }
  }

  const { surname, givenName } = splitEnglishName(cleaned)
  const baseLines = givenName ? [surname, givenName] : [surname]
  const wrapWords = (text: string, size: number): string[] => {
    const words = text.split(' ').filter(Boolean)
    const wrapped: string[] = []
    let current = ''
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (!current || measure(candidate, size) <= options.maxWidthPx) current = candidate
      else {
        wrapped.push(current)
        current = word
      }
    }
    if (current) wrapped.push(current)
    return wrapped
  }
  let size = fontSizePx
  let lines = options.extraWrap ? baseLines.flatMap((line) => wrapWords(line, size)) : baseLines
  if (options.allowShrink === false && !options.extraWrap) return { lines, fontSizePx: size, wrapped: lines.length > 1 }
  const refill = () => {
    lines = options.extraWrap ? baseLines.flatMap((line) => wrapWords(line, size)) : baseLines
  }
  if (options.allowShrink === false) {
    return { lines, fontSizePx: size, wrapped: lines.length > 1 }
  }
  const floor = Math.min(minFontSizePx, 8)
  const widest = () => Math.max(...lines.map((line) => measure(line, size)))
  while (size > minFontSizePx && widest() > options.maxWidthPx) {
    size = Math.max(minFontSizePx, Number((size - 0.5).toFixed(1)))
    refill()
  }
  while (size > floor && widest() > options.maxWidthPx) {
    size = Math.max(floor, Number((size - 0.5).toFixed(1)))
    refill()
  }
  return { lines, fontSizePx: size, wrapped: lines.length > 1 }
}

export function padSeatNumber(value: string): string {
  const trimmed = value.trim()
  if (/^\d+$/.test(trimmed)) return trimmed.padStart(2, '0')
  return trimmed
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8'): void {
  downloadBlob(filename, new Blob([text], { type: mime }))
}

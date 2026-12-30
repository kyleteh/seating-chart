import { describe, expect, it } from 'vitest'
import { formatEnglishNameForSeat, normalizeEnglishName, splitEnglishName } from './format'

const measure = (text: string, fontSizePx: number) => text.length * fontSizePx * 0.6

describe('formatEnglishNameForSeat', () => {
  it('normalizes whitespace before measuring', () => {
    expect(normalizeEnglishName('  TAN   WEI  MING ')).toBe('TAN WEI MING')
    const result = formatEnglishNameForSeat('  NG   EN ', {
      maxWidthPx: 120,
      fontSizePx: 11,
      measureText: measure,
    })
    expect(result.lines).toEqual(['NG EN'])
  })

  it('keeps short names on one line when they fit', () => {
    for (const name of ['NG EN', 'LEE YI', 'TAN BOON']) {
      const result = formatEnglishNameForSeat(name, {
        maxWidthPx: 120,
        fontSizePx: 11,
        measureText: measure,
      })
      expect(result.wrapped).toBe(false)
      expect(result.lines).toEqual([name])
    }
  })

  it('wraps a long standard name with surname first and given name second', () => {
    const result = formatEnglishNameForSeat('TAN WEI MING', {
      maxWidthPx: 40,
      fontSizePx: 11,
      measureText: measure,
    })
    expect(result.wrapped).toBe(true)
    expect(result.lines).toEqual(['TAN', 'WEI MING'])
  })

  it('keeps compound surnames together on the first line', () => {
    expect(splitEnglishName('OU YANG ZI XUAN')).toEqual({ surname: 'OU YANG', givenName: 'ZI XUAN' })
    const result = formatEnglishNameForSeat('OU YANG ZI XUAN', {
      maxWidthPx: 40,
      fontSizePx: 11,
      measureText: measure,
    })
    expect(result.lines).toEqual(['OU YANG', 'ZI XUAN'])
  })

  it('splits comma-separated names', () => {
    expect(splitEnglishName('LIM, JIA HUI')).toEqual({ surname: 'LIM', givenName: 'JIA HUI' })
    const result = formatEnglishNameForSeat('LIM, JIA HUI', {
      maxWidthPx: 36,
      fontSizePx: 11,
      measureText: measure,
    })
    expect(result.lines).toEqual(['LIM', 'JIA HUI'])
  })

  it('breaks Malay and Indian names before patronymic markers', () => {
    expect(splitEnglishName('AHMAD BIN ALI')).toEqual({ surname: 'AHMAD', givenName: 'BIN ALI' })
    expect(splitEnglishName('SITI BINTI ABU')).toEqual({ surname: 'SITI', givenName: 'BINTI ABU' })
    expect(splitEnglishName('KUMAR A/L RAJU')).toEqual({ surname: 'KUMAR', givenName: 'A/L RAJU' })
    expect(splitEnglishName('DEVI A/P MUTHU')).toEqual({ surname: 'DEVI', givenName: 'A/P MUTHU' })
  })

  it('shrinks the font when a long given name still does not fit', () => {
    const result = formatEnglishNameForSeat('WONG KAH HOE NICHOLAS', {
      maxWidthPx: 48,
      fontSizePx: 11,
      minFontSizePx: 9,
      measureText: measure,
    })
    expect(result.lines).toEqual(['WONG', 'KAH HOE NICHOLAS'])
    expect(result.fontSizePx).toBeLessThan(11)
    expect(result.fontSizePx).toBeGreaterThanOrEqual(8)
  })

  it('keeps a uniform English size when shrinking is disabled', () => {
    const result = formatEnglishNameForSeat('WONG KAH HOE NICHOLAS', {
      maxWidthPx: 48,
      fontSizePx: 14,
      minFontSizePx: 14,
      allowShrink: false,
      measureText: measure,
    })
    expect(result.lines).toEqual(['WONG', 'KAH HOE NICHOLAS'])
    expect(result.fontSizePx).toBe(14)
    expect(result.wrapped).toBe(true)
  })

  it('wraps or shrinks a long print line so every letter stays inside the cell', () => {
    for (const name of ['CHONG YI XUAN VALERIE', 'WONG KAH HOE NICHOLAS']) {
      const result = formatEnglishNameForSeat(name, {
        maxWidthPx: 90,
        fontSizePx: 16,
        minFontSizePx: 8,
        allowShrink: true,
        extraWrap: true,
        measureText: measure,
      })
      expect(result.lines.join('')).toContain(name.split(' ').at(-1) ?? '')
      for (const line of result.lines) expect(measure(line, result.fontSizePx)).toBeLessThanOrEqual(90)
    }
  })
})

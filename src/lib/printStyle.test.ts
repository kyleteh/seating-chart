import { describe, expect, it } from 'vitest'
import { DEFAULT_PRINT_STYLE, parsePrintStyle } from './printStyle'

describe('print style persistence', () => {
  it('falls back to black-and-white KaiTi and Times defaults', () => {
    expect(parsePrintStyle(null)).toEqual(DEFAULT_PRINT_STYLE)
  })

  it('keeps a saved color palette and clamps font sizes', () => {
    const parsed = parsePrintStyle({
      mode: 'color',
      colors: { page: '#f4efe4', cell: '#fffaf1', aisle: '#d7eadc', teacher: '#e5f0ea', text: '#1f2a24' },
      chineseFont: 'songti',
      englishFont: 'georgia',
      numberFont: 'arial',
      chineseSize: 99,
      englishSize: 3,
      numberSize: 18,
    })
    expect(parsed.mode).toBe('color')
    expect(parsed.chineseFont).toBe('songti')
    expect(parsed.englishFont).toBe('georgia')
    expect(parsed.numberFont).toBe('arial')
    expect(parsed.chineseSize).toBe(36)
    expect(parsed.englishSize).toBe(10)
    expect(parsed.numberSize).toBe(18)
    expect(parsed.colors.aisle).toBe('#d7eadc')
  })
})

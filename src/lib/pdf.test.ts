import { describe, expect, it } from 'vitest'
import { A4_LANDSCAPE_PAGE, buildA4LandscapePdf } from './pdf'

const TINY_JPEG = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xd9,
])

describe('A4 landscape PDF builder', () => {
  it('writes a single landscape A4 page', async () => {
    const blob = buildA4LandscapePdf(TINY_JPEG, 1200, 800)
    const text = await blob.text()
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('/Count 1')
    expect(text).toContain(`/MediaBox [0 0 ${A4_LANDSCAPE_PAGE.widthPt} ${A4_LANDSCAPE_PAGE.heightPt}]`)
    expect(A4_LANDSCAPE_PAGE.widthPt).toBeGreaterThan(A4_LANDSCAPE_PAGE.heightPt)
    expect(text).toContain('%%EOF')
  })
})

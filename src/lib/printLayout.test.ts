import { describe, expect, it } from 'vitest'
import { PRINT_PAGE, fitPrintMetrics, printGridSizeMm } from './printLayout'

describe('print layout fitting', () => {
  it.each([
    [6, 6, 2],
    [6, 7, 6],
    [6, 8, 3],
    [7, 10, 4],
    [12, 12, 11],
  ])('fits a %i×%i chart with %i aisles onto one A4 landscape page', (rows, cols, aisles) => {
    const size = printGridSizeMm(rows, cols, aisles)
    const metrics = fitPrintMetrics(rows, cols, aisles)
    expect(size.width).toBeLessThanOrEqual(PRINT_PAGE.widthMm + 0.01)
    expect(size.height).toBeLessThanOrEqual(PRINT_PAGE.heightMm + 0.01)
    expect(metrics.seatW).toBeGreaterThan(0)
    expect(metrics.seatH).toBeGreaterThan(0)
    expect(metrics.nameSize).toBeGreaterThanOrEqual(11)
    expect(metrics.englishSize).toBeGreaterThanOrEqual(10)
  })

  it('uses larger seat text on a typical 5×8 classroom chart', () => {
    const metrics = fitPrintMetrics(5, 8, 3)
    expect(metrics.nameSize).toBeGreaterThanOrEqual(22)
    expect(metrics.englishSize).toBeGreaterThanOrEqual(22)
  })
})

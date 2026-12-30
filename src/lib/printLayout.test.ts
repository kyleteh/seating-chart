import { describe, expect, it } from 'vitest'
import { PRINT_PAGE, fitPrintMetrics, printGridSizeMm, printRowBudgetMm } from './printLayout'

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
    expect(metrics.nameSize).toBeGreaterThanOrEqual(18)
    expect(metrics.englishSize).toBeGreaterThanOrEqual(14)
  })

  it.each([5, 6, 7, 8])('keeps the last row border inside a 12mm bottom margin for %i rows', (rows) => {
    const size = printGridSizeMm(rows, 8, 3)
    expect(PRINT_PAGE.marginBottomMm).toBeGreaterThanOrEqual(12)
    expect(PRINT_PAGE.marginXMm).toBe(PRINT_PAGE.marginXMm)
    expect(size.height).toBeLessThanOrEqual(PRINT_PAGE.heightMm + 0.01)
    expect(PRINT_PAGE.heightMm - size.height).toBeLessThan(0.05)
    expect(printRowBudgetMm(rows)).toBeGreaterThan(rows * 8)
    expect(size.width).toBeLessThanOrEqual(PRINT_PAGE.widthMm + 0.01)
    expect(PRINT_PAGE.widthMm - size.width).toBeLessThan(0.05)
  })
})

export const PRINT_PAGE = {
  widthMm: 277,
  heightMm: 190,
  headerMm: 46,
  aisleMm: 7,
  rowGapMm: 1.1,
  padXMm: 4.2,
  padYMm: 2.2,
} as const

export interface PrintMetrics {
  seatW: number
  seatH: number
  nameSize: number
  englishSize: number
}

const PX_PER_MM = 96 / 25.4

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function fitPrintMetrics(rows: number, cols: number, aisleCount: number): PrintMetrics {
  const safeRows = Math.max(1, rows)
  const safeCols = Math.max(1, cols)
  const usableW =
    PRINT_PAGE.widthMm - PRINT_PAGE.padXMm * 2 - Math.max(0, aisleCount) * PRINT_PAGE.aisleMm
  const usableH =
    PRINT_PAGE.heightMm -
    PRINT_PAGE.padYMm * 2 -
    PRINT_PAGE.headerMm -
    Math.max(0, safeRows - 1) * PRINT_PAGE.rowGapMm
  const seatW = usableW / safeCols
  const seatH = usableH / safeRows
  const cellHpx = seatH * PX_PER_MM
  const cellWpx = seatW * PX_PER_MM
  const fitNameByWidth = (cellWpx - 5) / 4.55
  const nameSize = Math.round(clamp(Math.min(cellHpx * 0.34, fitNameByWidth), 12, 28))
  const remainingH = Math.max(18, cellHpx - nameSize * 1.18 - 5)
  const englishSize = Math.round(
    clamp(Math.min(remainingH / 2.18, cellWpx * 0.28, nameSize * 1.08), 10, 26),
  )
  return { seatW, seatH, nameSize, englishSize }
}

export function printGridSizeMm(rows: number, cols: number, aisleCount: number): { width: number; height: number } {
  const metrics = fitPrintMetrics(rows, cols, aisleCount)
  return {
    width:
      PRINT_PAGE.padXMm * 2 +
      cols * metrics.seatW +
      Math.max(0, aisleCount) * PRINT_PAGE.aisleMm,
    height:
      PRINT_PAGE.padYMm * 2 +
      PRINT_PAGE.headerMm +
      rows * metrics.seatH +
      Math.max(0, rows - 1) * PRINT_PAGE.rowGapMm,
  }
}

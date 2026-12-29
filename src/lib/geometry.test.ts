import { describe, expect, it } from 'vitest'
import {
  applyPreset,
  createLayout,
  displayRows,
  enabledSeatCount,
  isAdjBoth,
  isAdjDiag,
  isAdjFb,
  isAdjLr,
  isDeskMate,
  matchesAdjacentScope,
  PRESETS,
  seatingBalanceMessage,
  violatesNotAdjacent,
} from './geometry'

const paired = applyPreset('paired-8x6')
const singles = applyPreset('single-7x6')
const mixed2212 = applyPreset('mixed-2212')
const mixed1221 = applyPreset('mixed-1221')

describe('geometry engine', () => {
  it('models paired 8x6 desks with aisles after columns 2, 4 and 6', () => {
    expect(paired.cols).toBe(8)
    expect(paired.rows).toBe(6)
    expect(paired.aislesAfterCol).toEqual([false, true, false, true, false, true, false])
    expect(isDeskMate({ row: 1, col: 1 }, { row: 1, col: 2 }, paired)).toBe(true)
    expect(isDeskMate({ row: 1, col: 2 }, { row: 1, col: 3 }, paired)).toBe(false)
    expect(isAdjLr({ row: 1, col: 2 }, { row: 1, col: 3 })).toBe(true)
  })

  it('treats every neighboring column as an aisle in the single-desk preset', () => {
    expect(singles.aislesAfterCol.every(Boolean)).toBe(true)
    expect(isDeskMate({ row: 2, col: 1 }, { row: 2, col: 2 }, singles)).toBe(false)
    expect(isAdjLr({ row: 2, col: 1 }, { row: 2, col: 2 })).toBe(true)
  })

  it('supports mixed 2-2-1-2 and 1-2-2-1 aisle patterns', () => {
    expect(mixed2212.aislesAfterCol).toEqual([false, true, false, true, true, false])
    expect(isDeskMate({ row: 1, col: 1 }, { row: 1, col: 2 }, mixed2212)).toBe(true)
    expect(isDeskMate({ row: 1, col: 3 }, { row: 1, col: 4 }, mixed2212)).toBe(true)
    expect(isDeskMate({ row: 1, col: 4 }, { row: 1, col: 5 }, mixed2212)).toBe(false)
    expect(isDeskMate({ row: 1, col: 5 }, { row: 1, col: 6 }, mixed2212)).toBe(false)
    expect(isDeskMate({ row: 1, col: 6 }, { row: 1, col: 7 }, mixed2212)).toBe(true)

    expect(mixed1221.aislesAfterCol).toEqual([true, false, true, false, true])
    expect(isDeskMate({ row: 3, col: 1 }, { row: 3, col: 2 }, mixed1221)).toBe(false)
    expect(isDeskMate({ row: 3, col: 2 }, { row: 3, col: 3 }, mixed1221)).toBe(true)
    expect(isDeskMate({ row: 3, col: 4 }, { row: 3, col: 5 }, mixed1221)).toBe(true)
    expect(isDeskMate({ row: 3, col: 5 }, { row: 3, col: 6 }, mixed1221)).toBe(false)
  })

  it('keeps 同桌 as a subset of 左右相邻, which is a subset of 相邻', () => {
    const pairs = [
      [{ row: 1, col: 1 }, { row: 1, col: 2 }],
      [{ row: 1, col: 2 }, { row: 1, col: 3 }],
      [{ row: 1, col: 1 }, { row: 2, col: 1 }],
      [{ row: 1, col: 1 }, { row: 2, col: 2 }],
      [{ row: 1, col: 1 }, { row: 1, col: 4 }],
    ] as const

    for (const layout of [paired, singles, mixed2212, mixed1221]) {
      for (const [a, b] of pairs) {
        if (isDeskMate(a, b, layout)) {
          expect(isAdjLr(a, b)).toBe(true)
          expect(isAdjBoth(a, b)).toBe(true)
        }
        if (isAdjLr(a, b)) expect(isAdjBoth(a, b)).toBe(true)
      }
    }
  })

  it('detects front-back adjacency independently of aisles', () => {
    expect(isAdjFb({ row: 1, col: 3 }, { row: 2, col: 3 })).toBe(true)
    expect(isAdjFb({ row: 1, col: 3 }, { row: 3, col: 3 })).toBe(false)
    expect(isAdjBoth({ row: 1, col: 3 }, { row: 2, col: 3 })).toBe(true)
    expect(matchesAdjacentScope({ row: 1, col: 3 }, { row: 2, col: 3 }, 'fb')).toBe(true)
    expect(matchesAdjacentScope({ row: 1, col: 3 }, { row: 2, col: 3 }, 'lr')).toBe(false)
  })

  it('applies 不相邻 scopes, including the optional diagonal toggle', () => {
    const deskPair = [{ row: 1, col: 1 }, { row: 1, col: 2 }] as const
    const aislePair = [{ row: 1, col: 2 }, { row: 1, col: 3 }] as const
    const frontBack = [{ row: 1, col: 1 }, { row: 2, col: 1 }] as const
    const diagonal = [{ row: 1, col: 1 }, { row: 2, col: 2 }] as const

    expect(violatesNotAdjacent(deskPair[0], deskPair[1], paired, 'desk')).toBe(true)
    expect(violatesNotAdjacent(aislePair[0], aislePair[1], paired, 'desk')).toBe(false)
    expect(violatesNotAdjacent(aislePair[0], aislePair[1], paired, 'lr')).toBe(true)
    expect(violatesNotAdjacent(frontBack[0], frontBack[1], paired, 'lr')).toBe(false)
    expect(violatesNotAdjacent(frontBack[0], frontBack[1], paired, 'fb')).toBe(true)
    expect(violatesNotAdjacent(frontBack[0], frontBack[1], paired, 'both')).toBe(true)
    expect(violatesNotAdjacent(diagonal[0], diagonal[1], paired, 'both')).toBe(false)
    expect(violatesNotAdjacent(diagonal[0], diagonal[1], paired, 'both', true)).toBe(true)
    expect(isAdjDiag(diagonal[0], diagonal[1])).toBe(true)
  })

  it('reports exact seat-count mismatches in both directions', () => {
    expect(seatingBalanceMessage(40, 40)).toBeNull()
    expect(seatingBalanceMessage(48, 40)).toContain('多于学生人数（40）')
    expect(seatingBalanceMessage(48, 40)).toContain('多出 8 个座位')
    expect(seatingBalanceMessage(39, 40)).toContain('少于学生人数（40）')
    expect(seatingBalanceMessage(39, 40)).toContain('缺少 1 个座位')
  })

  it('keeps newly added rows and columns enabled when the classroom grows', () => {
    const current = createLayout(5, 8, [false, true, false, true, false, true, false])
    current.enabled[0][0] = false
    const grown = createLayout(6, 8, current.aislesAfterCol, current.enabled)
    expect(grown.enabled[0][0]).toBe(false)
    expect(grown.enabled[5].every(Boolean)).toBe(true)
    expect(enabledSeatCount(grown)).toBe(47)
  })

  it('always lists rows from the teacher desk downward', () => {
    expect(displayRows(createLayout(5, 8, []))).toEqual([1, 2, 3, 4, 5])
  })

  it('lets teachers toggle an aisle between any two columns', () => {
    const custom = createLayout(4, 5, [false, false, true, false])
    expect(isDeskMate({ row: 1, col: 1 }, { row: 1, col: 2 }, custom)).toBe(true)
    expect(isDeskMate({ row: 1, col: 2 }, { row: 1, col: 3 }, custom)).toBe(true)
    expect(isDeskMate({ row: 1, col: 3 }, { row: 1, col: 4 }, custom)).toBe(false)
    expect(PRESETS).toHaveLength(4)
  })
})

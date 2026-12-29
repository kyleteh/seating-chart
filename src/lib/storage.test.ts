import { describe, expect, it } from 'vitest'
import { createSampleClass } from './sample'
import { parseClassProject, parseStore } from './storage'

describe('sample English name migration', () => {
  it('upgrades legacy pinyin sample names without changing custom edits', () => {
    const sample = createSampleClass()
    const legacy = {
      ...sample,
      students: sample.students.map((student) =>
        student.seatNumber === '01'
          ? { ...student, englishName: 'Chen Yu An' }
          : student.seatNumber === '02'
            ? { ...student, englishName: 'Custom Name' }
            : student,
      ),
    }
    const parsed = parseClassProject(legacy)
    expect(parsed?.students.find((student) => student.seatNumber === '01')?.englishName).toBe('TAN WEI MING')
    expect(parsed?.students.find((student) => student.seatNumber === '02')?.englishName).toBe('Custom Name')
  })

  it('replaces the retired sample English name for seat 09', () => {
    const sample = createSampleClass()
    const legacy = {
      ...sample,
      students: sample.students.map((student) =>
        student.seatNumber === '09' ? { ...student, englishName: 'TEH KAI YAW' } : student,
      ),
    }
    const parsed = parseClassProject(legacy)
    expect(parsed?.students.find((student) => student.seatNumber === '09')?.englishName).toBe('ZHU QI MING')
  })

  it('keeps disabled seats through JSON parse and balances the legacy sample layout', () => {
    const sample = createSampleClass()
    expect(sample.layout.rows).toBe(5)
    expect(sample.layout.cols).toBe(8)
    expect(sample.students).toHaveLength(40)
    sample.layout.enabled[0][0] = false
    sample.assignment['r1c1'] = null
    const parsed = parseClassProject(sample)
    expect(parsed?.layout.enabled[0][0]).toBe(false)

    const legacy = {
      ...createSampleClass(),
      layout: {
        rows: 6,
        cols: 8,
        aislesAfterCol: [false, true, false, true, false, true, false],
        enabled: Array.from({ length: 6 }, () => Array.from({ length: 8 }, () => true)),
      },
      assignment: {
        ...createSampleClass().assignment,
        r6c1: null,
        r6c2: null,
        r6c3: null,
        r6c4: null,
        r6c5: null,
        r6c6: null,
        r6c7: null,
        r6c8: null,
      },
    }
    const migrated = parseClassProject(legacy)
    expect(migrated?.layout.rows).toBe(5)
    expect(migrated?.students).toHaveLength(40)
  })

  it('migrates a legacy fixed-seat rule into the unified lock state', () => {
    const sample = createSampleClass()
    const seat = Object.entries(sample.assignment).find(([, studentId]) => studentId === 'stu_08')?.[0]
    const parsed = parseClassProject({
      ...sample,
      lockedSeatIds: [],
      rules: [{ id: 'fix', type: 'fixed_seat', studentIds: ['stu_08'], seatId: 'r2c4' }],
    })
    expect(seat).toBeTruthy()
    expect(parsed?.rules.some((rule) => rule.type === 'fixed_seat')).toBe(false)
    expect(parsed?.lockedSeatIds).toContain(seat)
  })

  it('ignores a saved bottom-desk perspective from older projects', () => {
    const parsed = parseClassProject({
      ...createSampleClass(),
      perspective: 'student',
    })
    expect(parsed).not.toBeNull()
    expect(parsed && 'perspective' in parsed).toBe(false)
  })

  it('restores saved print style from a JSON backup and defaults older stores', () => {
    const restored = parseStore({
      version: 1,
      activeClassId: 'class_sample_jia',
      classes: [createSampleClass()],
      printStyle: { mode: 'color', chineseFont: 'heiti', englishSize: 16 },
    })
    expect(restored.printStyle.mode).toBe('color')
    expect(restored.printStyle.chineseFont).toBe('heiti')
    expect(restored.printStyle.englishSize).toBe(16)

    const legacy = parseStore({
      version: 1,
      activeClassId: 'class_sample_jia',
      classes: [createSampleClass()],
    })
    expect(legacy.printStyle.mode).toBe('bw')
    expect(legacy.printStyle.chineseFont).toBe('kaiti')
  })

  it('keeps per-class saves through JSON parse and migrates a legacy shared save list onto the active class only', () => {
    const classA = createSampleClass()
    classA.snapshots = [
      {
        id: 'snap_a',
        name: '甲班存档',
        createdAt: '2026-12-21T08:00:00.000Z',
        assignment: { ...classA.assignment },
        lockedSeatIds: [],
        layout: classA.layout,
        rules: classA.rules,
      },
    ]
    const classB = { ...createSampleClass(), id: 'class_yi', className: '高一乙班', snapshots: [] }
    const parsed = parseStore({
      version: 1,
      activeClassId: classA.id,
      classes: [classA, classB],
    })
    expect(parsed.classes.find((item) => item.id === classA.id)?.snapshots.map((item) => item.name)).toEqual(['甲班存档'])
    expect(parsed.classes.find((item) => item.id === 'class_yi')?.snapshots).toEqual([])

    const legacy = parseStore({
      version: 1,
      activeClassId: classA.id,
      classes: [
        { ...createSampleClass(), snapshots: [] },
        { ...classB, snapshots: [] },
      ],
      snapshots: [
        {
          id: 'legacy_snap',
          name: '旧存档',
          createdAt: '2026-12-01T08:00:00.000Z',
          assignment: { ...classA.assignment },
          lockedSeatIds: ['r1c1'],
        },
      ],
    })
    expect(legacy.classes.find((item) => item.id === classA.id)?.snapshots[0]?.name).toBe('旧存档')
    expect(legacy.classes.find((item) => item.id === 'class_yi')?.snapshots).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { removeClass } from './classes'
import { createEmptyClass, createSampleClass } from './sample'
import { DEFAULT_PRINT_STYLE } from './printStyle'
import type { AppStore } from './types'

function storeWith(activeId: string, ...classes: AppStore['classes']): AppStore {
  return { version: 1, activeClassId: activeId, classes, printStyle: structuredClone(DEFAULT_PRINT_STYLE) }
}

describe('per-row class delete', () => {
  it('keeps the active class when another class is deleted', () => {
    const active = createSampleClass()
    const other = { ...createEmptyClass('班级 2'), id: 'class_two', students: [], snapshots: [] }
    const store = storeWith(active.id, active, other)
    const next = removeClass(store, other.id)
    expect(next?.activeClassId).toBe(active.id)
    expect(next?.classes.map((item) => item.id)).toEqual([active.id])
    expect(next?.classes[0]?.students).toHaveLength(active.students.length)
  })

  it('switches to a remaining class when the active class is deleted', () => {
    const active = createSampleClass()
    const other = { ...createEmptyClass('班级 2'), id: 'class_two' }
    const third = { ...createEmptyClass('班级 3'), id: 'class_three' }
    const store = storeWith(other.id, active, other, third)
    const next = removeClass(store, other.id)
    expect(next?.classes.map((item) => item.id)).toEqual([active.id, third.id])
    expect(next?.activeClassId).toBe(active.id)
    expect(next?.classes.some((item) => item.id === other.id)).toBe(false)
  })

  it('refuses to delete the last class', () => {
    const only = createSampleClass()
    expect(removeClass(storeWith(only.id, only), only.id)).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { applyBackup, backupFilename, parseBackupText, serializeBackup } from './backup'
import { createDefaultStore } from './storage'
import { createSampleClass } from './sample'
import type { AppStore } from './types'

function twoClassStore(): AppStore {
  const first = createSampleClass()
  first.snapshots = [
    {
      id: 'snap_jia',
      name: '甲班存档',
      createdAt: '2026-12-21T08:00:00.000Z',
      assignment: { ...first.assignment },
      lockedSeatIds: ['r1c2'],
      layout: first.layout,
      rules: first.rules,
    },
  ]
  first.lockedSeatIds = ['r1c2']
  first.layout.enabled[0][0] = false
  const second = { ...createSampleClass(), id: 'class_yi', className: '高一乙班', snapshots: [] }
  return {
    version: 1,
    activeClassId: first.id,
    classes: [first, second],
    printStyle: { ...createDefaultStore().printStyle, mode: 'color', chineseFont: 'heiti' },
  }
}

describe('backup serialization and import', () => {
  it('names all-class and single-class backup files', () => {
    const date = new Date(2026, 11, 22, 1, 5)
    expect(backupFilename('all', '高一甲班', date)).toBe('座位表备份_全部班级_2026-12-22_0105.json')
    expect(backupFilename('class', '高一/甲班', date)).toBe('座位表备份_高一_甲班_2026-12-22_0105.json')
  })

  it('serializes every class, lock, disabled seat, save, and print setting', () => {
    const store = twoClassStore()
    const parsed = parseBackupText(serializeBackup(store, 'all', store.activeClassId, new Date('2026-12-21T08:00:00.000Z')))
    expect(parsed.scope).toBe('all')
    expect(parsed.classes.map((item) => item.className)).toEqual(['高一甲班', '高一乙班'])
    expect(parsed.classes[0].lockedSeatIds).toEqual(['r1c2'])
    expect(parsed.classes[0].layout.enabled[0][0]).toBe(false)
    expect(parsed.classes[0].snapshots[0]?.name).toBe('甲班存档')
    expect(parsed.printStyle?.mode).toBe('color')
    expect(parsed.printStyle?.chineseFont).toBe('heiti')
    expect(parsed.preview.studentCount).toBe(80)
    expect(parsed.preview.saveCount).toBe(1)
    expect(parsed.preview.exportedAt).toBe('2026-12-21T08:00:00.000Z')
  })

  it('serializes only the current class when asked', () => {
    const store = twoClassStore()
    const parsed = parseBackupText(serializeBackup(store, 'class', 'class_yi'))
    expect(parsed.scope).toBe('class')
    expect(parsed.classes).toHaveLength(1)
    expect(parsed.classes[0].className).toBe('高一乙班')
    expect(parsed.preview.classNames).toEqual(['高一乙班'])
  })

  it('reads older full-store and single-class backups', () => {
    const store = twoClassStore()
    const legacyAll = parseBackupText(JSON.stringify(store))
    expect(legacyAll.preview.legacy).toBe(true)
    expect(legacyAll.scope).toBe('all')
    expect(legacyAll.classes).toHaveLength(2)

    const legacyClass = parseBackupText(JSON.stringify(store.classes[1]))
    expect(legacyClass.preview.legacy).toBe(true)
    expect(legacyClass.scope).toBe('class')
    expect(legacyClass.classes[0].className).toBe('高一乙班')
  })

  it('rejects files that are not seating backups', () => {
    expect(() => parseBackupText('{')).toThrow('无法读取这个备份文件')
    expect(() => parseBackupText(JSON.stringify({ hello: 'world' }))).toThrow('这不是座位表备份文件')
    expect(() => parseBackupText(JSON.stringify({ kind: 'seating-chart-backup', scope: 'all', classes: [] }))).toThrow('这个备份里没有班级')
  })

  it('merges imported classes and keeps classes that are not in the file', () => {
    const current = twoClassStore()
    const incomingClass = { ...createSampleClass(), id: 'class_bing', className: '高一丙班', students: createSampleClass().students.slice(0, 3) }
    const backup = parseBackupText(
      serializeBackup(
        { version: 1, activeClassId: incomingClass.id, classes: [incomingClass], printStyle: current.printStyle },
        'all',
      ),
    )
    const merged = applyBackup(current, backup, 'merge')
    expect(merged.classes.map((item) => item.className)).toEqual(['高一甲班', '高一乙班', '高一丙班'])
    expect(merged.classes[2].students).toHaveLength(3)
    expect(merged.activeClassId).toBe(current.activeClassId)
    expect(merged.printStyle.mode).toBe('color')
  })

  it('replaces every class and restores print settings', () => {
    const current = twoClassStore()
    const only = { ...createSampleClass(), id: 'class_only', className: '高二甲班' }
    const backup = parseBackupText(
      serializeBackup(
        {
          version: 1,
          activeClassId: only.id,
          classes: [only],
          printStyle: { ...current.printStyle, mode: 'bw', chineseFont: 'songti' },
        },
        'all',
      ),
    )
    const replaced = applyBackup(current, backup, 'replace')
    expect(replaced.classes.map((item) => item.className)).toEqual(['高二甲班'])
    expect(replaced.activeClassId).toBe('class_only')
    expect(replaced.printStyle.chineseFont).toBe('songti')
  })

  it('imports one class without removing the others', () => {
    const current = twoClassStore()
    const updated = { ...current.classes[0], className: '高一甲班（新）', students: current.classes[0].students.slice(0, 2) }
    const backup = parseBackupText(serializeBackup({ ...current, classes: [updated], activeClassId: updated.id }, 'class', updated.id))
    const merged = applyBackup(current, backup, 'merge')
    expect(merged.classes.map((item) => item.className)).toEqual(['高一甲班（新）', '高一乙班'])
    expect(merged.classes[0].students).toHaveLength(2)
    expect(merged.activeClassId).toBe(updated.id)
  })
})

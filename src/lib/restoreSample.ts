import { createSampleClass, migrateSampleEnglishNames } from './sample'
import type { AppStore, Student } from './types'

function rosterOf(students: Student[]): string {
  return JSON.stringify(
    students.map((student) => JSON.stringify([student.seatNumber, student.chineseName, student.englishName])).sort(),
  )
}

/**
 * Derived from the current (synced) store, so every tab and Drive copy agrees.
 * The sample stays eligible after seat shuffling, layout, lock, print-setting,
 * monitor, rule or snapshot changes; only its identity, name and roster matter.
 */
export function canRestoreSample(store: AppStore): boolean {
  if (store.classes.length === 0) return true
  if (store.classes.length !== 1) return false
  const sample = createSampleClass()
  const current = migrateSampleEnglishNames(store.classes[0])
  return (
    current.id === sample.id &&
    current.className === sample.className &&
    rosterOf(current.students) === rosterOf(sample.students)
  )
}

/** Replace all classes only if the latest store still has no user classes or rosters. */
export function restoreSampleStore(store: AppStore): AppStore | null {
  if (!canRestoreSample(store)) return null
  const sample = createSampleClass()
  return { ...store, activeClassId: sample.id, classes: [sample] }
}

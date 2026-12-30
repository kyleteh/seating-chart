import type { AppStore } from './types'

/** Drop one class. Deleting the active class selects another remaining class. The last class cannot be removed. */
export function removeClass(store: AppStore, classId: string): AppStore | null {
  if (store.classes.length <= 1) return null
  if (!store.classes.some((item) => item.id === classId)) return store
  const classes = store.classes.filter((item) => item.id !== classId)
  const activeClassId = store.activeClassId === classId ? classes[0].id : store.activeClassId
  return { ...store, classes, activeClassId }
}

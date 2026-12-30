import type { AppStore, ClassProject } from './types'

function same(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Three-way merge used when this tab saves but another tab wrote first.
 * For each class: a class only one side changed keeps that change; a class both sides
 * changed keeps this tab's version. Classes added on either side are kept.
 */
export function mergeConcurrentStores(base: AppStore, local: AppStore, remote: AppStore): AppStore {
  const baseById = new Map(base.classes.map((item) => [item.id, item]))
  const localById = new Map(local.classes.map((item) => [item.id, item]))
  const remoteById = new Map(remote.classes.map((item) => [item.id, item]))
  const order: string[] = []
  for (const item of [...remote.classes, ...local.classes]) if (!order.includes(item.id)) order.push(item.id)

  const classes: ClassProject[] = []
  for (const id of order) {
    const b = baseById.get(id)
    const l = localById.get(id)
    const r = remoteById.get(id)
    let chosen: ClassProject | undefined
    if (!b) {
      chosen = l ?? r
    } else {
      const localChanged = !l || !same(l, b)
      const remoteChanged = !r || !same(r, b)
      if (localChanged && remoteChanged) chosen = l
      else if (localChanged) chosen = l
      else chosen = r
    }
    if (chosen) classes.push(chosen)
  }
  if (classes.length === 0) return local

  const printStyle = same(local.printStyle, base.printStyle) ? remote.printStyle : local.printStyle
  const wanted = local.activeClassId
  const activeClassId = classes.some((item) => item.id === wanted)
    ? wanted
    : classes.some((item) => item.id === remote.activeClassId)
      ? remote.activeClassId
      : classes[0].id
  return { ...local, classes, printStyle, activeClassId }
}

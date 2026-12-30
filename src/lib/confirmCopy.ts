export type SnapshotConfirmAction = 'overwrite' | 'restore' | 'delete'

export interface ConfirmCopy {
  title: string
  body: string
  confirm: string
  danger: boolean
}

export function snapshotConfirmCopy(action: SnapshotConfirmAction, name: string): ConfirmCopy {
  if (action === 'overwrite') {
    return {
      title: '覆盖存档',
      body: `确定用当前座位表覆盖存档「${name}」吗？`,
      confirm: '确认覆盖',
      danger: false,
    }
  }
  if (action === 'restore') {
    return {
      title: '恢复存档',
      body: `确定恢复存档「${name}」吗？当前页面排座将被替换（恢复后仍可点「撤销」退回）。`,
      confirm: '确认恢复',
      danger: false,
    }
  }
  return {
    title: '删除存档',
    body: `确定删除存档「${name}」吗？删除后无法找回。`,
    confirm: '确认删除',
    danger: true,
  }
}

export function deleteClassConfirmCopy(className: string, studentCount: number, saveCount: number): ConfirmCopy & { check: string } {
  return {
    title: `删除班级「${className}」`,
    body: `将永久删除该班级的 ${studentCount} 名学生、排座条件及 ${saveCount} 个存档，无法恢复。`,
    confirm: '确认永久删除',
    check: '我确认要永久删除此班级',
    danger: true,
  }
}

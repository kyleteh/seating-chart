import { describe, expect, it } from 'vitest'
import { deleteClassConfirmCopy, snapshotConfirmCopy } from './confirmCopy'

describe('confirmation copy', () => {
  it('asks before overwriting, restoring, or deleting a named snapshot', () => {
    expect(snapshotConfirmCopy('overwrite', '早读')).toEqual({
      title: '覆盖存档',
      body: '确定用当前座位表覆盖存档「早读」吗？',
      confirm: '确认覆盖',
      danger: false,
    })
    expect(snapshotConfirmCopy('restore', '午读')).toEqual({
      title: '恢复存档',
      body: '确定恢复存档「午读」吗？当前页面排座将被替换（恢复后仍可点「撤销」退回）。',
      confirm: '确认恢复',
      danger: false,
    })
    expect(snapshotConfirmCopy('delete', '晚读')).toEqual({
      title: '删除存档',
      body: '确定删除存档「晚读」吗？删除后无法找回。',
      confirm: '确认删除',
      danger: true,
    })
  })

  it('names the class, student count, and snapshot count before a permanent delete', () => {
    expect(deleteClassConfirmCopy('高一甲班', 40, 2)).toEqual({
      title: '删除班级「高一甲班」',
      body: '将永久删除该班级的 40 名学生、排座条件及 2 个存档，无法恢复。',
      confirm: '确认永久删除',
      check: '我确认要永久删除此班级',
      danger: true,
    })
  })
})
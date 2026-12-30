import { t } from '../i18n'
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
      title: t('overwriteSnapshotTitle'),
      body: t('overwriteSnapshotBody', { name }),
      confirm: t('confirmOverwrite'),
      danger: false,
    }
  }
  if (action === 'restore') {
    return {
      title: t('restoreSnapshotTitle'),
      body: t('restoreSnapshotBody', { name }),
      confirm: t('confirmRestore'),
      danger: false,
    }
  }
  return {
    title: t('deleteSnapshotTitle'),
    body: t('deleteSnapshotBody', { name }),
    confirm: t('confirmDelete'),
    danger: true,
  }
}

export function deleteClassConfirmCopy(className: string, studentCount: number, saveCount: number): ConfirmCopy & { check: string } {
  return {
    title: t('deleteClassTitle', { name: className }),
    body: t('deleteClassBody', { students: studentCount, saves: saveCount }),
    confirm: t('confirmDeleteForever'),
    check: t('deleteClassCheck'),
    danger: true,
  }
}

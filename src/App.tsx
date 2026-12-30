import { useEffect, useMemo, useRef, useState } from 'react'
import html2canvas from 'html2canvas'
import { DimensionField } from './components/DimensionField'
import { BackupConfirm } from './components/BackupConfirm'
import { BackupPanel } from './components/BackupPanel'
import { DriveConflictModal } from './components/DriveConflictModal'
import { DriveAuthWaiting, DrivePreLoginModal } from './components/DrivePreLoginModal'
import type { DriveAuthFailure } from './lib/googleAuth'
import { countsOfStore, countsOfText } from './lib/archiveCompare'
import { DriveOnboarding } from './components/DriveOnboarding'
import { DriveSyncStrip } from './components/DriveSyncStrip'
import { HoldingBench } from './components/HoldingBench'
import { PrintDesigner } from './components/PrintDesigner'
import { PrintSheet } from './components/PrintSheet'
import { RulesPanel } from './components/RulesPanel'
import { SeatingGrid } from './components/SeatingGrid'
import { StudentRuleInspector } from './components/StudentRuleInspector'
import { removeClass } from './lib/classes'
import { deleteClassConfirmCopy, snapshotConfirmCopy, type SnapshotConfirmAction } from './lib/confirmCopy'
import { detectConflicts, ruleTitle, studentById } from './lib/conflicts'
import { applyBackup, parseBackupText, type BackupApplyMode, type ParsedBackup } from './lib/backup'
import {
  hasUsedBefore,
  isDriveDirty,
  markDriveCloudAdopted,
  markDriveModified,
  markHasUsedBefore,
  readDriveMeta,
  writeDriveMeta,
  type DriveMeta,
} from './lib/driveGuard'
import { nudgeSeating } from './lib/nudge'
import { useDriveSync } from './lib/useDriveSync'
import { initAnalytics, track } from './lib/analytics'
import { FEEDBACK_URL } from './lib/feedback'
import { downloadBlob, downloadText } from './lib/format'
import { buildA4LandscapePdf } from './lib/pdf'
import {
  enabledSeatCount,
  isSeatEnabled,
  parseSeatId,
  seatingBalanceMessage,
} from './lib/geometry'
import { parseRosterText, rowsToStudents, studentsToCsv } from './lib/parser'
import {
  changeDimensions,
  dropOntoSeat,
  fillEmptySeatsFromBench,
  findStudentSeat,
  moveStudentToBench,
  placeStudent,
  deleteClassSnapshot,
  overwriteClassSnapshot,
  removeRule,
  renameClassSnapshot,
  restoreClassSnapshot,
  saveClassSnapshot,
  shiftSeats,
  syncAssignmentToLayout,
  toggleAisle,
  toggleLock,
  toggleSeatEnabled,
  unlockAllSeats,
  unlockSeat,
  unassignedStudents,
  updateStudents,
  upsertRule,
} from './lib/project'
import { createEmptyClass, createId } from './lib/sample'
import { canRestoreSample, restoreSampleStore } from './lib/restoreSample'
import { activePrintColors, printFontLoadSpecs, type PrintRegion, type PrintStyle } from './lib/printStyle'
import { solveSeating } from './lib/solver'
import { loadStore, saveStore, STORAGE_KEY } from './lib/storage'
import { DRIVE_SESSION_KEY } from './lib/driveConfig'
import { decideStoreSave, listenForOtherTabs, mergeRemoteStore, parseStoredStore, sameSharedContent } from './lib/tabSync'
import { buildCloudPayload } from './lib/driveSync'
import { mergeConcurrentStores } from './lib/storeMerge'
import { gridToText, readXlsxGrid } from './lib/xlsx'
import type {
  AppStore,
  ClassProject,
  Rule,
  Student,
} from './lib/types'

type PageTab = 'chart' | 'roster' | 'rules' | 'layout' | 'print'
type PendingRule = 'must_desk_mate' | 'must_adjacent' | 'must_not_adjacent' | null

function cloneStore(store: AppStore): AppStore {
  return structuredClone(store)
}

function activeClass(store: AppStore): ClassProject {
  return store.classes.find((item) => item.id === store.activeClassId) ?? store.classes[0]
}

function replaceClass(store: AppStore, project: ClassProject): AppStore {
  return {
    ...store,
    classes: store.classes.map((item) => (item.id === project.id ? project : item)),
  }
}

export default function App() {
  const [store, setStore] = useState<AppStore>(() => loadStore())
  const [past, setPast] = useState<AppStore[]>([])
  const [future, setFuture] = useState<AppStore[]>([])
  const [selectedSeat, setSelectedSeat] = useState<string | null>(null)
  const [selectedStudent, setSelectedStudent] = useState<string | null>(null)
  const [pendingRule, setPendingRule] = useState<PendingRule>(null)
  const [pulseSeats, setPulseSeats] = useState<string[]>([])
  const [conflictsOpen, setConflictsOpen] = useState(false)
  const [pageTab, setPageTab] = useState<PageTab>('chart')
  const [printRegion, setPrintRegion] = useState<PrintRegion | null>(null)
  const [printPickerAt, setPrintPickerAt] = useState<{ x: number; y: number } | null>(null)
  const [saveLabel, setSaveLabel] = useState('')
  const [snapshotPrompt, setSnapshotPrompt] = useState<{ action: SnapshotConfirmAction; id: string; name: string } | null>(null)
  const [deleteClassId, setDeleteClassId] = useState<string | null>(null)
  const [deleteClassArmed, setDeleteClassArmed] = useState(false)
  const [restoreSampleOpen, setRestoreSampleOpen] = useState(false)
  const [classMenuOpen, setClassMenuOpen] = useState(false)
  const layoutMode = pageTab === 'layout'
  const [toast, setToast] = useState('')
  const [rosterPaste, setRosterPaste] = useState('')
  const [search, setSearch] = useState('')
  const [showOnboarding, setShowOnboarding] = useState(() => !hasUsedBefore(localStorage))
  const [driveMeta, setDriveMeta] = useState<DriveMeta>(() => readDriveMeta(localStorage))
  const [preLogin, setPreLogin] = useState<'onboarding' | 'app' | null>(null)
  const [loginError, setLoginError] = useState<DriveAuthFailure | null>(null)
  const [pendingBackup, setPendingBackup] = useState<ParsedBackup | null>(null)
  const storeRef = useRef(store)
  const metaRef = useRef(driveMeta)
  useEffect(() => {
    storeRef.current = store
    metaRef.current = driveMeta
  })
  const backupFileRef = useRef<HTMLInputElement>(null)
  const printRef = useRef<HTMLDivElement>(null)
  const project = activeClass(store)
  const conflicts = useMemo(() => detectConflicts(project), [project])
  const names = useMemo(() => studentById(project.students), [project.students])
  const activeSeatCount = enabledSeatCount(project.layout)
  const balanceMessage = seatingBalanceMessage(activeSeatCount, project.students.length)

  // Raw localStorage text this tab last read or wrote; used to notice writes from other tabs.
  const baseRawRef = useRef<string | null | undefined>(undefined)
  // The store object last applied from another tab; it is not written back.
  const remoteStoreRef = useRef<AppStore | null>(null)

  const applyRemoteStore = (remote: AppStore, raw: string | null) => {
    baseRawRef.current = raw
    const local = storeRef.current
    if (sameSharedContent(local, remote)) return
    const next = mergeRemoteStore(local, remote)
    remoteStoreRef.current = next
    storeRef.current = next
    setStore(next)
    // Another tab's change must not be undoable from here.
    setPast([])
    setFuture([])
    const shown = activeClass(next)
    if (shown.id !== activeClass(local).id) {
      setSelectedSeat(null)
      setSelectedStudent(null)
    } else {
      setSelectedStudent((id) => (id && !shown.students.some((student) => student.id === id) ? null : id))
    }
    setDeleteClassId((id) => (id && !next.classes.some((item) => item.id === id) ? null : id))
    setSnapshotPrompt((prompt) =>
      prompt && !next.classes.some((item) => item.snapshots.some((snapshot) => snapshot.id === prompt.id)) ? null : prompt,
    )
  }

  useEffect(() => {
    if (baseRawRef.current === undefined) {
      try {
        baseRawRef.current = localStorage.getItem(STORAGE_KEY)
      } catch {
        baseRawRef.current = null
      }
    }
    if (remoteStoreRef.current === store) return
    let stored: string | null = null
    try {
      stored = localStorage.getItem(STORAGE_KEY)
    } catch {
      stored = null
    }
    const outgoing = JSON.stringify(store)
    const base = baseRawRef.current ?? null
    if (stored !== null && stored !== base && stored !== outgoing) {
      const storedStore = parseStoredStore(stored)
      const baseStore = parseStoredStore(base)
      // Another tab wrote first and this tab also changed something: combine both instead of overwriting.
      if (storedStore && baseStore && !sameSharedContent(store, baseStore) && !sameSharedContent(store, storedStore)) {
        const merged = mergeConcurrentStores(baseStore, store, storedStore)
        if (!sameSharedContent(merged, store) || merged.activeClassId !== store.activeClassId) {
          remoteStoreRef.current = merged
          storeRef.current = merged
          setStore(merged)
        }
        saveStore(merged)
        baseRawRef.current = JSON.stringify(merged)
        return
      }
    }
    const decision = decideStoreSave({ outgoing, stored, base, store })
    if (decision === 'adopt-stored' && stored) {
      const remote = parseStoredStore(stored)
      if (remote) {
        applyRemoteStore(remote, stored)
        return
      }
    }
    if (decision !== 'unchanged') saveStore(store)
    baseRawRef.current = outgoing
  }, [store])


  useEffect(() => {
    document.documentElement.style.setProperty('--print-page', activePrintColors(store.printStyle).page)
  }, [store.printStyle])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3600)
    return () => window.clearTimeout(timer)
  }, [toast])

  const rememberDriveMeta = (next: DriveMeta) => {
    metaRef.current = next
    writeDriveMeta(localStorage, next)
    setDriveMeta(next)
  }

  const adoptCloudStore = (next: AppStore, cloudTime: string | null) => {
    storeRef.current = next
    setStore(next)
    setPast([])
    setFuture([])
    rememberDriveMeta(markDriveCloudAdopted(cloudTime))
    setSelectedSeat(null)
    setSelectedStudent(null)
  }

  const drive = useDriveSync({
    storeRef,
    metaRef,
    onCloudStore: adoptCloudStore,
    onMeta: rememberDriveMeta,
    onToast: setToast,
  })

  // useDriveSync registers its startup effect first, so any OAuth fragment is already removed.
  useEffect(() => {
    initAnalytics()
  }, [])

  const afterLocalEdit = (immediate = false) => {
    const next = markDriveModified(metaRef.current)
    rememberDriveMeta(next)
    drive.noteEdit(immediate)
  }

  useEffect(() => {
    return listenForOtherTabs((key, state) => {
      if (state.store && state.raw !== baseRawRef.current) applyRemoteStore(state.store, state.raw)
      const meta = state.meta
      const mine = metaRef.current
      if (meta.lastModifiedAt !== mine.lastModifiedAt || meta.lastExportedAt !== mine.lastExportedAt) {
        const uploaded = meta.lastExportedAt !== mine.lastExportedAt
        metaRef.current = meta
        setDriveMeta(meta)
        if (uploaded && state.store) drive.noteRemoteUpload(buildCloudPayload(state.store, meta.lastModifiedAt).text)
      }
      if (key === DRIVE_SESSION_KEY || key === STORAGE_KEY) drive.syncSessionFromStorage()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (drive.phase === 'signed-out' || !isDriveDirty(metaRef.current)) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [drive.phase])

  const finishOnboarding = () => {
    markHasUsedBefore(localStorage)
    setShowOnboarding(false)
  }

  const openBackupPicker = () => {
    backupFileRef.current?.click()
  }

  const onBackupFile = async (file: File) => {
    try {
      setPendingBackup(parseBackupText(await file.text()))
    } catch (error) {
      setToast(error instanceof Error ? error.message : '无法读取这个备份文件')
    }
  }

  const confirmBackup = (mode: BackupApplyMode) => {
    if (!pendingBackup) return
    const next = applyBackup(store, pendingBackup, mode)
    const message =
      mode === 'replace'
        ? `已覆盖为备份中的 ${pendingBackup.classes.length} 个班级`
        : pendingBackup.scope === 'class'
          ? `已导入班级 ${pendingBackup.classes[0]?.className ?? ''}`.trim()
          : `已合并导入 ${pendingBackup.classes.length} 个班级`
    setPendingBackup(null)
    commit(next, message, true)
    setSelectedSeat(null)
    setSelectedStudent(null)
  }

  const commit = (next: AppStore, message?: string, immediate = false) => {
    storeRef.current = next
    setPast((items) => [...items.slice(-49), cloneStore(store)])
    setFuture([])
    setStore(next)
    afterLocalEdit(immediate)
    if (message) setToast(message)
  }

  const updateProject = (nextProject: ClassProject, message?: string, immediate = false) => {
    commit(replaceClass(store, syncAssignmentToLayout(nextProject)), message, immediate)
  }

  const updatePrintStyle = (printStyle: PrintStyle) => {
    const next = { ...storeRef.current, printStyle }
    storeRef.current = next
    setStore(next)
    afterLocalEdit(false)
  }

  const undo = () => {
    const previous = past[past.length - 1]
    if (!previous) return
    setPast((items) => items.slice(0, -1))
    setFuture((items) => [cloneStore(store), ...items])
    const restored = { ...previous, printStyle: store.printStyle }
    storeRef.current = restored
    setStore(restored)
    setToast('')
    afterLocalEdit(false)
  }

  const redo = () => {
    const next = future[0]
    if (!next) return
    setFuture((items) => items.slice(1))
    setPast((items) => [...items, cloneStore(store)])
    const restored = { ...next, printStyle: store.printStyle }
    storeRef.current = restored
    setStore(restored)
    setToast('')
    afterLocalEdit(false)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && key === 'z' && !event.shiftKey) {
        event.preventDefault()
        undo()
      }
      if ((event.ctrlKey || event.metaKey) && (key === 'y' || (key === 'z' && event.shiftKey))) {
        event.preventDefault()
        redo()
      }
      if (event.key === 'Escape') {
        setRestoreSampleOpen(false)
        setClassMenuOpen(false)
        setSelectedSeat(null)
        setSelectedStudent(null)
        setPendingRule(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const flashSeats = (seatIds: string[]) => {
    setPulseSeats(seatIds)
    window.setTimeout(() => setPulseSeats([]), 1600)
  }

  const generate = (reshuffle = false) => {
    if (balanceMessage) {
      setToast(balanceMessage)
      return
    }
    const previous =
      project.snapshots.find((item) => item.id === project.activeSnapshotId)?.assignment ??
      project.snapshots[0]?.assignment ??
      project.assignment
    const result = solveSeating(project, {
      previousAssignment: previous,
      avoidPreviousDeskMate: project.avoidPreviousDeskMate,
      avoidPreviousSeat: project.avoidPreviousSeat,
    })
    const next = { ...project, assignment: result.assignment }
    const lockedCount = project.lockedSeatIds.length
    updateProject(
      next,
      result.conflicts.length
        ? `已生成座位，仍有 ${result.conflicts.length} 处条件未完全满足`
        : reshuffle
          ? lockedCount
            ? `已随机重排未锁定座位，保留已锁 ${lockedCount} 座`
            : '已随机排座'
          : '座位已生成，全部条件已满足',
    )
    track('random-seat')
  }

  const moveToBench = (studentId: string) => {
    updateProject(moveStudentToBench(project, studentId), '已移到暂存区')
    setSelectedSeat(null)
    setSelectedStudent(null)
  }

  const handleSeatClick = (seat: string, row: number, col: number) => {
    if (!isSeatEnabled(project.layout, row, col)) {
      updateProject(toggleSeatEnabled(project, row, col), '已恢复该座位')
      setSelectedSeat(null)
      setSelectedStudent(null)
      return
    }
    if (layoutMode) {
      updateProject(toggleSeatEnabled(project, row, col), '已禁止该座位排座')
      setSelectedSeat(null)
      setSelectedStudent(null)
      return
    }
    const occupant = project.assignment[seat]
    if (pendingRule && occupant) {
      if (!selectedStudent) {
        setSelectedStudent(occupant)
        setSelectedSeat(seat)
        setToast('再点另一位同学以添加规则')
        return
      }
      if (selectedStudent !== occupant) {
        const rule: Rule = {
          id: createId('rule'),
          type: pendingRule,
          studentIds: [selectedStudent, occupant],
          adjacentScope: 'both',
          notAdjacentScope: 'both',
        }
        updateProject(upsertRule(project, rule), `已添加「${ruleTitle(rule)}」`)
        setPendingRule(null)
        setSelectedStudent(null)
        setSelectedSeat(null)
        return
      }
    }
    if (selectedStudent && !findStudentSeat(project, selectedStudent)) {
      updateProject(placeStudent(project, selectedStudent, seat), occupant ? '已与暂存区同学互换' : '已从暂存区入座')
      setSelectedStudent(null)
      setSelectedSeat(null)
      return
    }
    if (selectedStudent && !occupant) {
      updateProject(placeStudent(project, selectedStudent, seat), '已安排入座')
      setSelectedStudent(null)
      setSelectedSeat(null)
      return
    }
    if (selectedSeat === seat || (selectedStudent && occupant === selectedStudent)) {
      setSelectedSeat(null)
      setSelectedStudent(null)
      setPendingRule(null)
      return
    }
    if (selectedSeat && selectedSeat !== seat) {
      updateProject(dropOntoSeat(project, { kind: 'seat', id: selectedSeat }, seat), '已交换座位')
      setSelectedSeat(null)
      setSelectedStudent(null)
      return
    }
    setSelectedSeat(seat)
    setSelectedStudent(occupant)
  }

  const handleDrop = (from: { kind: 'seat' | 'student'; id: string }, targetSeat: string) => {
    const occupied = Boolean(project.assignment[targetSeat])
    updateProject(
      dropOntoSeat(project, from, targetSeat),
      from.kind === 'student' ? (occupied ? '已与暂存区同学互换' : '已从暂存区入座') : '已交换座位',
    )
  }

  const importRosterRows = (text: string) => {
    const rows = parseRosterText(text)
    if (rows.length === 0) {
      setToast('没有识别到学生名单')
      return
    }
    updateProject(updateStudents(project, rowsToStudents(rows, project.students)), `已导入 ${rows.length} 名学生`)
    setRosterPaste('')
    track('roster-import')
  }

  const onUpload = async (file: File) => {
    const name = file.name.toLowerCase()
    if (name.endsWith('.csv') || name.endsWith('.txt')) {
      importRosterRows(await file.text())
      return
    }
    if (name.endsWith('.xlsx')) {
      const grid = await readXlsxGrid(await file.arrayBuffer())
      importRosterRows(gridToText(grid))
      return
    }
    setToast('请上传 csv 或 xlsx 文件')
  }

  const capturePrintSheet = async () => {
    const root = printRef.current
    const sheet = root?.querySelector('.print-sheet') as HTMLElement | null
    if (!root || !sheet) return null
    await Promise.all([
      ...printFontLoadSpecs(store.printStyle).map((spec) => document.fonts.load(spec, '班级学生座位表 ZHU QI MING (09)')),
      document.fonts.load('24px KaiTi', '班级学生座位表正班长副班长教师用桌'),
      document.fonts.load('18px "Times New Roman"', 'ZHU QI MING (09)'),
      document.fonts.load('18px "Noto Serif SC"', '班级学生座位表'),
      document.fonts.load('18px "Noto Sans SC"', '班级学生座位表'),
      document.fonts.load('18px "Zhuque Fangsong"', '班级学生座位表'),
    ])
    await document.fonts.ready
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 160)
    })
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })
    const previous = root.style.cssText
    root.style.position = 'fixed'
    root.style.left = '0'
    root.style.top = '0'
    root.style.zIndex = '-1'
    root.style.opacity = '1'
    try {
      return await html2canvas(sheet, {
        backgroundColor: activePrintColors(store.printStyle).page,
        scale: 3,
        useCORS: true,
        windowWidth: Math.ceil(sheet.scrollWidth) + 8,
        windowHeight: Math.ceil(sheet.scrollHeight) + 8,
      })
    } finally {
      root.style.cssText = previous
    }
  }

  const exportPng = async () => {
    const canvas = await capturePrintSheet()
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (blob) {
        downloadBlob(`${project.className}-座位表.png`, blob)
        track('export-png')
      }
    })
  }

  const exportPdf = async () => {
    const canvas = await capturePrintSheet()
    if (!canvas) return
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.93))
    if (!jpeg) return
    const pdf = buildA4LandscapePdf(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height)
    downloadBlob(`${project.className}-座位表.pdf`, pdf)
    track('export-pdf')
    setToast('已导出 A4 横向 PDF')
  }

  const exportCsv = () => {
    const rows = project.students.map((student) => {
      const seat = findStudentSeat(project, student.id)
      const pos = seat ? parseSeatId(seat) : null
      return { student, row: pos?.row, col: pos?.col }
    })
    downloadText(`${project.className}-座位表.csv`, studentsToCsv(project.students, rows), 'text/csv;charset=utf-8')
  }

  const saveSnapshot = () => {
    updateProject(saveClassSnapshot(project, saveLabel), '已保存当前存档', true)
    setSaveLabel('')
    track('snapshot-save')
  }

  const confirmSnapshot = () => {
    if (!snapshotPrompt) return
    const { action, id, name } = snapshotPrompt
    setSnapshotPrompt(null)
    if (action === 'overwrite') updateProject(overwriteClassSnapshot(project, id), `已覆盖存档「${name}」`, true)
    else if (action === 'restore') updateProject(restoreClassSnapshot(project, id), '已恢复该存档')
    else updateProject(deleteClassSnapshot(project, id), '已删除存档')
  }

  const runNudge = () => {
    const outcome = nudgeSeating(project)
    if (!outcome.changed) {
      setToast(outcome.message)
      return
    }
    updateProject({ ...project, assignment: outcome.assignment }, outcome.message)
    track('nudge')
  }

  const shiftChart = (direction: 'left' | 'right' | 'forward' | 'back', message: string) => {
    const next = shiftSeats(project, direction)
    updateProject(next, message)
    if (selectedStudent) setSelectedSeat(findStudentSeat(next, selectedStudent))
  }

  const snapshotCopy = snapshotPrompt ? snapshotConfirmCopy(snapshotPrompt.action, snapshotPrompt.name) : null
  const deleteTarget = store.classes.find((item) => item.id === deleteClassId) ?? null
  const deleteClassCopy = deleteTarget
    ? deleteClassConfirmCopy(deleteTarget.className, deleteTarget.students.length, deleteTarget.snapshots.length)
    : null
  const showRestoreSample = useMemo(() => canRestoreSample(store), [store])

  if (!showRestoreSample && restoreSampleOpen) setRestoreSampleOpen(false)

  const confirmRestoreSample = () => {
    if (!restoreSampleOpen) return
    setRestoreSampleOpen(false)
    const latest = storeRef.current
    // Another tab may have written data before its storage event reaches this tab.
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw !== null && raw !== baseRawRef.current) {
        const saved = parseStoredStore(raw)
        if (saved && !canRestoreSample(saved)) {
          applyRemoteStore(saved, raw)
          setToast('班级数据已更新，未恢复示例班级')
          return
        }
      }
    } catch {
      // Local storage may be unavailable; still check the current in-memory store.
    }
    const next = restoreSampleStore(latest)
    if (!next) {
      setToast('班级数据已更新，未恢复示例班级')
      return
    }
    commit(next, '已恢复示例班级')
  }
  const selected = selectedStudent ? names.get(selectedStudent) : undefined
  const filteredStudents = project.students.filter((student) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return `${student.seatNumber} ${student.chineseName} ${student.englishName}`.toLowerCase().includes(q)
  })

  const switchClass = (classId: string) => {
    setClassMenuOpen(false)
    if (classId === store.activeClassId) return
    commit({ ...store, activeClassId: classId })
    setSelectedSeat(null)
    setSelectedStudent(null)
    setSaveLabel('')
  }

  const createClass = () => {
    setClassMenuOpen(false)
    const created = createEmptyClass(`班级 ${store.classes.length + 1}`)
    commit({ ...store, classes: [...store.classes, created], activeClassId: created.id }, '已新建班级', true)
    setSelectedSeat(null)
    setSelectedStudent(null)
    setSaveLabel('')
    track('class-create')
  }

  const askDeleteClass = (classId: string) => {
    if (store.classes.length <= 1) return
    setClassMenuOpen(false)
    setDeleteClassArmed(false)
    setDeleteClassId(classId)
  }

  const closeDeleteClass = () => {
    setDeleteClassId(null)
    setDeleteClassArmed(false)
  }

  const confirmDeleteClass = () => {
    if (!deleteClassArmed || !deleteClassId) return
    const target = store.classes.find((item) => item.id === deleteClassId)
    const next = removeClass(store, deleteClassId)
    if (!next || !target) {
      setToast('至少保留一个班级')
      closeDeleteClass()
      return
    }
    storeRef.current = next
    setPast([])
    setFuture([])
    setStore(next)
    if (target.id === project.id) {
      setSelectedSeat(null)
      setSelectedStudent(null)
    }
    closeDeleteClass()
    afterLocalEdit(true)
    setToast(`已删除班级「${target.className}」`)
  }

  const generateAndShowChart = () => {
    setPageTab('chart')
    if (balanceMessage) {
      setToast(balanceMessage)
      return
    }
    generate(true)
  }

  return (
    <div
      className="app-shell"
      onClick={(event) => {
        const target = event.target as HTMLElement
        if (!target.closest('.class-switcher')) setClassMenuOpen(false)
        if (target.closest('.seat, .holding-chip, .seat-actions, .student-inspector, .student-item, .print-color-popover, button, input, select, textarea, a, label, .overlay')) {
          return
        }
        setSelectedSeat(null)
        setSelectedStudent(null)
      }}
    >
      <header className="topbar no-print">
        <div className="brand">
          <h1>班级座位表编排器</h1>
        </div>
        <div className="class-switcher">
          <button
            className="btn class-switcher-button"
            type="button"
            aria-haspopup="menu"
            aria-expanded={classMenuOpen}
            aria-label="选择班级"
            data-testid="class-switcher"
            onClick={() => setClassMenuOpen((open) => !open)}
          >
            <span className="class-switcher-name">{project.className}</span>
            <span aria-hidden="true">▾</span>
          </button>
          {classMenuOpen ? (
            <div className="class-menu" role="menu" data-testid="class-menu">
              {store.classes.map((item) => (
                <div key={item.id} className={`class-menu-row ${item.id === store.activeClassId ? 'active' : ''}`}>
                  <button
                    className="class-menu-item"
                    type="button"
                    role="menuitemradio"
                    aria-checked={item.id === store.activeClassId}
                    onClick={() => switchClass(item.id)}
                  >
                    <span className="class-menu-check" aria-hidden="true">{item.id === store.activeClassId ? '✓' : ''}</span>
                    <span className="class-menu-label">{item.className}</span>
                  </button>
                  {store.classes.length > 1 ? (
                    <button
                      className="class-row-delete"
                      type="button"
                      data-testid={`delete-class-${item.id}`}
                      onClick={(event) => {
                        event.stopPropagation()
                        askDeleteClass(item.id)
                      }}
                    >
                      删除
                    </button>
                  ) : null}
                </div>
              ))}
              <div className="class-menu-divider" />
              <button className="class-menu-item" type="button" role="menuitem" data-testid="new-class" onClick={createClass}>
                <span className="class-menu-check" aria-hidden="true">＋</span>
                <span>新建班级</span>
              </button>
            </div>
          ) : null}
        </div>
        <nav className="page-tabs" aria-label="页面">
          {(
            [
              ['chart', '座位表'],
              ['roster', '名单'],
              ['rules', '条件'],
              ['layout', '布局'],
              ['print', '打印'],
            ] as Array<[PageTab, string]>
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              className={`tab ${pageTab === tab ? 'active' : ''}`}
              data-testid={`tab-${tab}`}
              onClick={() => setPageTab(tab)}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      {showOnboarding ? null : (
        <DriveSyncStrip
          phase={drive.phase}
          syncedAt={drive.syncedAt}
          onSignIn={() => setPreLogin('app')}
          onSync={drive.syncNow}
          onSignOut={drive.signOut}
          onRetry={drive.retry}
          onReconnect={() => setPreLogin('app')}
          notice={drive.authNotice}
        />
      )}

      {(pageTab === 'chart' || pageTab === 'layout') && balanceMessage ? (
        <section className="conflict-bar bad no-print" data-testid="seat-balance-alert">
          {balanceMessage}
        </section>
      ) : null}

      {pageTab === 'chart' ? (
        <section className={`conflict-bar no-print ${conflicts.length ? 'bad' : ''}`} data-testid="conflict-bar">
          <div className="conflict-head">
            <button className="linkish" type="button" data-testid="conflict-count" onClick={() => setConflictsOpen((value) => !value)}>
              {conflicts.length ? `${conflicts.length} 条冲突` : '全部条件已满足 (0 冲突)'}
            </button>
            {conflicts.length > 0 ? (
              <button className="btn nudge-btn" type="button" data-testid="nudge" onClick={runNudge}>
                微调
              </button>
            ) : null}
          </div>
          {conflictsOpen && conflicts.length > 0 ? (
            <div className="conflict-list">
              {conflicts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="conflict-item"
                  onClick={() => flashSeats(item.seatIds)}
                >
                  {item.message}
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <main className="workspace">
        <section className={`panel chart-panel ${pageTab === 'chart' || pageTab === 'layout' ? '' : 'page-hidden'}`}>
          {pageTab === 'chart' ? (
            <>
              <div className="lock-toolbar" data-testid="lock-toolbar">
                <div className="chart-actions" data-testid="chart-actions">
                  <button
                    className="btn primary"
                    type="button"
                    data-testid="reshuffle-unlocked"
                    aria-label={project.lockedSeatIds.length ? `随机重排，保留已锁 ${project.lockedSeatIds.length} 座` : '随机排座'}
                    title={project.lockedSeatIds.length ? `随机重排，保留已锁 ${project.lockedSeatIds.length} 座` : '随机排座'}
                    onClick={() => generate(true)}
                  >
                    <span className="chart-action-full">
                      {project.lockedSeatIds.length ? `随机重排（锁 ${project.lockedSeatIds.length}）` : '随机排座'}
                    </span>
                    <span className="chart-action-short">
                      {project.lockedSeatIds.length ? `随机·${project.lockedSeatIds.length}` : '随机'}
                    </span>
                  </button>
                  <button className="btn" type="button" data-testid="undo-seat" onClick={undo} disabled={past.length === 0}>
                    撤销
                  </button>
                  <button className="btn" type="button" data-testid="redo-seat" onClick={redo} disabled={future.length === 0}>
                    重做
                  </button>
                  <button
                    className={`btn chart-english${project.showEnglish ? ' active' : ''}`}
                    type="button"
                    data-testid="toggle-english"
                    aria-pressed={project.showEnglish}
                    aria-label={project.showEnglish ? '隐藏英文名' : '显示英文名'}
                    title={project.showEnglish ? '隐藏英文名' : '显示英文名'}
                    onClick={() => updateProject({ ...project, showEnglish: !project.showEnglish }, project.showEnglish ? '已隐藏英文名' : '已显示英文名')}
                  >
                    <span className="chart-action-full">显示英文名</span>
                    <span className="chart-action-short">英文名</span>
                  </button>
                </div>
                {project.lockedSeatIds.length > 0 ? (
                  <div className="chart-lock-row">
                    <span className="chart-lock-count">已锁 {project.lockedSeatIds.length} 座</span>
                    <button className="btn" type="button" data-testid="unlock-all" onClick={() => updateProject(unlockAllSeats(project), '已全部解锁')}>
                      全部解锁
                    </button>
                  </div>
                ) : (
                  <span className="help">点座位右上角的锁头即可固定该同学的排和列，拖动或互换后锁头会跟着走。</span>
                )}
              </div>
              <div className="shift-bar" data-testid="shift-bar">
                <span className="shift-label">
                  <span className="shift-label-full">整体平移</span>
                  <span className="shift-label-short">平移</span>
                </span>
                <button className="btn" type="button" data-testid="shift-left" aria-label="左移一列" title="左移一列" onClick={() => shiftChart('left', '已左移一列')}>
                  ←左
                </button>
                <button className="btn" type="button" data-testid="shift-right" aria-label="右移一列" title="右移一列" onClick={() => shiftChart('right', '已右移一列')}>
                  →右
                </button>
                <button className="btn" type="button" data-testid="shift-forward" aria-label="前移一排" title="前移一排" onClick={() => shiftChart('forward', '已前移一排')}>
                  ↑前
                </button>
                <button className="btn" type="button" data-testid="shift-back" aria-label="后移一排" title="后移一排" onClick={() => shiftChart('back', '已后移一排')}>
                  ↓后
                </button>
              </div>
              <HoldingBench
                students={unassignedStudents(project)}
                selectedStudentId={selectedStudent && !findStudentSeat(project, selectedStudent) ? selectedStudent : null}
                onSelect={(studentId) => {
                  if (selectedStudent === studentId && !findStudentSeat(project, studentId)) {
                    setSelectedStudent(null)
                    setSelectedSeat(null)
                    return
                  }
                  if (selectedStudent && findStudentSeat(project, selectedStudent) && selectedStudent !== studentId) {
                    moveToBench(selectedStudent)
                    return
                  }
                  setSelectedStudent(studentId)
                  setSelectedSeat(null)
                }}
                onDropStudent={(from) => {
                  const studentId = from.kind === 'seat' ? project.assignment[from.id] : from.id
                  if (studentId) moveToBench(studentId)
                }}
                onFillEmpty={() => updateProject(fillEmptySeatsFromBench(project), '已把暂存区同学放回空位')}
              />
            </>
          ) : (
            <div className="action-row" style={{ marginBottom: 10 }}>
              <DimensionField
                label="排数"
                value={project.layout.rows}
                testId="layout-rows"
                onCommit={(rows) => updateProject(changeDimensions(project, rows, project.layout.cols))}
              />
              <DimensionField
                label="列数"
                value={project.layout.cols}
                testId="layout-cols"
                onCommit={(cols) => updateProject(changeDimensions(project, project.layout.rows, cols))}
              />
              <button className="btn primary" type="button" data-testid="generate-from-layout" onClick={generateAndShowChart}>
                生成座位表 →
              </button>
              <p className="help">点格子左下角的 × 可禁止排座；再点禁用格子可恢复。点击列与列之间的分隔可开关走道。</p>
            </div>
          )}
          <SeatingGrid
            project={project}
            conflicts={conflicts}
            layoutMode={layoutMode}
            selectedSeat={selectedSeat}
            pulseSeats={pulseSeats}
            showEnglish={project.showEnglish}
            onSeatClick={handleSeatClick}
            onAisleToggle={(afterCol) => updateProject(toggleAisle(project, afterCol))}
            onSeatDrop={handleDrop}
            onToggleLock={(seat) => updateProject(toggleLock(project, seat), project.lockedSeatIds.includes(seat) ? '已取消固定' : '已固定座位')}
            onToggleDisabled={(row, col) => {
              const enabled = isSeatEnabled(project.layout, row, col)
              updateProject(toggleSeatEnabled(project, row, col), enabled ? '已禁止该座位排座' : '已恢复该座位')
              setSelectedSeat(null)
              setSelectedStudent(null)
            }}
          />
          {pageTab === 'chart' && selected ? (
            <StudentRuleInspector
              key={selected.id}
              project={project}
              student={selected}
              conflicts={conflicts}
              names={names}
              onDeselect={() => {
                setSelectedSeat(null)
                setSelectedStudent(null)
                setPendingRule(null)
              }}
              onMoveToBench={() => moveToBench(selected.id)}
              onUnlock={() => {
                const seat = findStudentSeat(project, selected.id)
                if (seat) updateProject(unlockSeat(project, seat), '已取消固定')
              }}
              onUpsertRule={(rule, message) => updateProject(upsertRule(project, rule), message)}
              onRemoveRule={(ruleId) => updateProject(removeRule(project, ruleId), '已删除条件')}
            />
          ) : pageTab === 'chart' ? (
            <p className="help">点选一名同学后再点另一座位即可互换。再点一次同一名同学可取消选中。也可把同学拖到暂存区，或点座位右上角锁头固定该同学的排和列。</p>
          ) : null}
          {pageTab === 'chart' ? (
            <div className="history-list" style={{ marginTop: 12 }} data-testid="class-saves">
              <div className="saves-head">
                <strong>存档</strong>
                <span className="muted">{project.className}</span>
              </div>
              <div className="action-row">
                <input
                  className="search"
                  value={saveLabel}
                  onChange={(event) => setSaveLabel(event.target.value)}
                  placeholder="存档名称（可选）"
                  data-testid="save-label"
                  aria-label="存档名称"
                />
                <button className="btn" type="button" data-testid="save-snapshot" onClick={saveSnapshot}>
                  保存当前存档
                </button>
              </div>
              {project.snapshots.length === 0 ? (
                <p className="help" data-testid="no-class-saves">
                  本班暂无存档
                </p>
              ) : null}
              {project.snapshots.map((snapshot) => (
                <div className="history-item" key={snapshot.id} data-testid={`save-${snapshot.id}`}>
                  <div className="snapshot-main">
                    <input
                      value={snapshot.name}
                      aria-label="重命名存档"
                      onChange={(event) => updateProject(renameClassSnapshot(project, snapshot.id, event.target.value))}
                    />
                    <div className="muted">{new Date(snapshot.createdAt).toLocaleString('zh-CN')}</div>
                  </div>
                  <div className="snapshot-actions">
                    <button
                      className="btn"
                      type="button"
                      data-testid={`overwrite-${snapshot.id}`}
                      onClick={() => setSnapshotPrompt({ action: 'overwrite', id: snapshot.id, name: snapshot.name })}
                    >
                      覆盖
                    </button>
                    <button
                      className="btn"
                      type="button"
                      data-testid={`restore-${snapshot.id}`}
                      onClick={() => setSnapshotPrompt({ action: 'restore', id: snapshot.id, name: snapshot.name })}
                    >
                      恢复
                    </button>
                    <button
                      className="btn"
                      type="button"
                      data-testid={`delete-${snapshot.id}`}
                      onClick={() => setSnapshotPrompt({ action: 'delete', id: snapshot.id, name: snapshot.name })}
                    >
                      删除
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          {pageTab === 'chart' ? (
            <BackupPanel store={store} project={project} onToast={setToast} onRequestLoad={openBackupPicker} />
          ) : null}
        </section>

        <aside className={`side ${pageTab === 'roster' || pageTab === 'rules' || pageTab === 'print' ? '' : 'page-hidden'}`}>
          <div className={`side-block ${pageTab === 'roster' ? '' : 'page-hidden'}`}>
            <section className="panel">
              <div className="roster-feedback-head">
                <h2>班级与名单</h2>
                <a
                className="feedback-button no-print"
                data-testid="feedback-open"
                href={FEEDBACK_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track('feedback-open')}
              >
                意见反馈
              </a>
              </div>
              {showRestoreSample ? (
                <div className="action-row" style={{ marginBottom: 10 }}>
                  <button
                    className="btn restore-sample-button"
                    type="button"
                    data-testid="restore-sample"
                    onClick={() => {
                      if (canRestoreSample(storeRef.current)) setRestoreSampleOpen(true)
                    }}
                  >
                    恢复示例班级
                  </button>
                </div>
              ) : null}
              <div className="meta-grid">
                <label className="field">
                  班级名称
                  <input value={project.className} onChange={(event) => updateProject({ ...project, className: event.target.value })} />
                </label>
                <label className="field">
                  正班长
                  <input value={project.monitor} onChange={(event) => updateProject({ ...project, monitor: event.target.value })} />
                </label>
                <label className="field">
                  副班长
                  <input value={project.viceMonitor} onChange={(event) => updateProject({ ...project, viceMonitor: event.target.value })} />
                </label>
              </div>
              <label className="field" style={{ marginTop: 8 }}>
                粘贴名单（座号 / 中文名 / 英文名）
                <textarea value={rosterPaste} onChange={(event) => setRosterPaste(event.target.value)} placeholder="可直接从 Excel 或表格粘贴" />
              </label>
              <div className="action-row">
                <button className="btn" type="button" onClick={() => importRosterRows(rosterPaste)}>
                  导入粘贴内容
                </button>
                <label className="btn">
                  上传 csv / xlsx
                  <input
                    type="file"
                    accept=".csv,.txt,.xlsx"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) void onUpload(file)
                      event.target.value = ''
                    }}
                  />
                </label>
              </div>
              <div className="action-row" style={{ margin: '8px 0' }}>
                <input className="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索学生" />
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    const nextNumber = String(project.students.length + 1).padStart(2, '0')
                    const student: Student = { id: createId('stu'), seatNumber: nextNumber, chineseName: '新同学', englishName: '' }
                    updateProject(updateStudents(project, [...project.students, student]))
                  }}
                >
                  添加学生
                </button>
              </div>
              <div className="student-list">
                {filteredStudents.map((student) => (
                  <div
                    key={student.id}
                    className={`student-item ${findStudentSeat(project, student.id) ? '' : 'unassigned'}`}
                    draggable
                    onDragStart={(event) => event.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'student', id: student.id }))}
                    onClick={() => {
                      setSelectedStudent(student.id)
                      setSelectedSeat(findStudentSeat(project, student.id))
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <input
                        value={student.seatNumber}
                        onChange={(event) =>
                          updateProject(
                            updateStudents(
                              project,
                              project.students.map((item) => (item.id === student.id ? { ...item, seatNumber: event.target.value } : item)),
                            ),
                          )
                        }
                      />
                      <input
                        value={student.chineseName}
                        onChange={(event) =>
                          updateProject(
                            updateStudents(
                              project,
                              project.students.map((item) => (item.id === student.id ? { ...item, chineseName: event.target.value } : item)),
                            ),
                          )
                        }
                      />
                      <input
                        value={student.englishName}
                        onChange={(event) =>
                          updateProject(
                            updateStudents(
                              project,
                              project.students.map((item) => (item.id === student.id ? { ...item, englishName: event.target.value } : item)),
                            ),
                          )
                        }
                      />
                    </div>
                    <button
                      className="btn"
                      type="button"
                      onClick={() => updateProject(updateStudents(project, project.students.filter((item) => item.id !== student.id)))}
                    >
                      删除
                    </button>
                  </div>
                ))}
              </div>
              {unassignedStudents(project).length > 0 ? (
                <p className="help">未入座：{unassignedStudents(project).map((student) => student.chineseName).join('、')}</p>
              ) : null}
            </section>
          </div>

          <div className={`side-block ${pageTab === 'rules' ? '' : 'page-hidden'}`}>
            <RulesPanel
              key={project.id}
              project={project}
              conflicts={conflicts}
              names={names}
              canUndo={past.length > 0}
              canRedo={future.length > 0}
              onUndo={undo}
              onRedo={redo}
              onGenerate={generateAndShowChart}
              onToggleAvoidDeskMate={(value) => updateProject({ ...project, avoidPreviousDeskMate: value })}
              onToggleAvoidSeat={(value) => updateProject({ ...project, avoidPreviousSeat: value })}
              onSaveRule={(rule, message) => updateProject(upsertRule(project, rule), message)}
              onUnlockSeat={(seatId) => updateProject(unlockSeat(project, seatId), '已取消固定')}
              onRemoveRule={(ruleId) => updateProject(removeRule(project, ruleId), '已删除条件')}
              onInvalid={setToast}
            />
          </div>

          <div className={`side-block ${pageTab === 'print' ? '' : 'page-hidden'}`}>
            <section className="panel print-panel">
              <h2>打印与导出</h2>
              <div className="action-row" style={{ marginBottom: 10 }}>
                <button className="btn primary" type="button" data-testid="export-pdf" onClick={() => void exportPdf()}>
                  导出 PDF
                </button>
                <button className="btn" type="button" data-testid="print-chart" onClick={() => {
                  track('export-print')
                  window.print()
                }}>
                  打印
                </button>
                <button className="btn" type="button" onClick={() => void exportPng()}>
                  导出高清图片
                </button>
                <button className="btn" type="button" onClick={exportCsv}>
                  导出 CSV
                </button>
              </div>
              <PrintDesigner
                style={store.printStyle}
                selectedRegion={printRegion}
                pickerAt={printPickerAt}
                onChange={updatePrintStyle}
                onSelectRegion={(region, point) => {
                  setPrintRegion(region)
                  setPrintPickerAt(point ?? null)
                }}
              />
              <div className="print-preview-wrap">
                <PrintSheet
                  project={project}
                  style={store.printStyle}
                  interactive
                  selectedRegion={printRegion}
                  onSelectRegion={(region, point) => {
                    setPrintRegion(region)
                    setPrintPickerAt(point ?? null)
                  }}
                />
              </div>
              <p className="help">未登录时，你的学生名单和座位表数据只在本机。登录 Google Drive 后，存档会同步到你自己的云端硬盘。网站使用 GoatCounter 统计匿名访问和功能使用次数，不发送学生或座位表数据。示例名单全部为虚构数据。</p>
            </section>
          </div>
        </aside>
      </main>

      <div className="print-root" ref={printRef}>
        <PrintSheet project={project} style={store.printStyle} />
      </div>
      {toast ? <div className="toast">{toast}</div> : null}
      {snapshotPrompt ? (
        <div className="overlay no-print" data-testid="snapshot-confirm" onClick={() => setSnapshotPrompt(null)}>
          <div className="modal backup-modal" role="dialog" aria-modal="true" aria-labelledby="snapshot-confirm-title" onClick={(event) => event.stopPropagation()}>
            <h2 id="snapshot-confirm-title">{snapshotCopy?.title}</h2>
            <p>{snapshotCopy?.body}</p>
            <div className="confirm-actions">
              <button className="btn" type="button" data-testid="snapshot-confirm-no" onClick={() => setSnapshotPrompt(null)}>
                取消
              </button>
              <button
                className={`btn ${snapshotCopy?.danger ? 'danger' : 'primary'}`}
                type="button"
                data-testid="snapshot-confirm-yes"
                onClick={confirmSnapshot}
              >
                {snapshotCopy?.confirm}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {deleteClassId && deleteClassCopy ? (
        <div className="overlay no-print" data-testid="delete-class-confirm" onClick={closeDeleteClass}>
          <div className="modal backup-modal" role="dialog" aria-modal="true" aria-labelledby="delete-class-title" onClick={(event) => event.stopPropagation()}>
            <h2 id="delete-class-title">{deleteClassCopy.title}</h2>
            <p>{deleteClassCopy.body}</p>
            <label className="confirm-check">
              <input
                type="checkbox"
                checked={deleteClassArmed}
                data-testid="delete-class-check"
                onChange={(event) => setDeleteClassArmed(event.target.checked)}
              />
              {deleteClassCopy.check}
            </label>
            <div className="confirm-actions">
              <button className="btn" type="button" data-testid="delete-class-cancel" onClick={closeDeleteClass}>
                取消
              </button>
              <button className="btn danger" type="button" data-testid="delete-class-confirm-yes" disabled={!deleteClassArmed} onClick={confirmDeleteClass}>
                {deleteClassCopy.confirm}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {restoreSampleOpen && showRestoreSample ? (
        <div className="overlay no-print" data-testid="restore-sample-confirm" onClick={() => setRestoreSampleOpen(false)}>
          <div className="modal backup-modal" role="dialog" aria-modal="true" aria-labelledby="restore-sample-title" aria-describedby="restore-sample-body" onClick={(event) => event.stopPropagation()}>
            <h2 id="restore-sample-title">恢复示例班级</h2>
            <p id="restore-sample-body">将用示例班级替换当前的全部班级。确定恢复吗？</p>
            <div className="confirm-actions restore-sample-actions">
              <button className="btn" type="button" data-testid="restore-sample-cancel" autoFocus onClick={() => setRestoreSampleOpen(false)}>
                取消
              </button>
              <button className="btn danger" type="button" data-testid="restore-sample-confirm-yes" onClick={confirmRestoreSample}>
                确认恢复
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <input
        ref={backupFileRef}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="backup-file"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void onBackupFile(file)
          event.target.value = ''
        }}
      />
      {showOnboarding && preLogin !== 'onboarding' && !(drive.authorizing && showOnboarding) ? (
        <DriveOnboarding
          onConnectDrive={() => setPreLogin('onboarding')}
          onStartSample={finishOnboarding}
          onImportLocal={() => {
            finishOnboarding()
            openBackupPicker()
          }}
        />
      ) : null}
      {preLogin ? (
        <DrivePreLoginModal
          fromOnboarding={preLogin === 'onboarding'}
          error={loginError}
          onContinue={() => {
            const origin = preLogin
            void drive.signIn().then((failure) => {
              if (failure) {
                setLoginError(failure)
                setPreLogin(origin)
              } else if (origin === 'onboarding') {
                finishOnboarding()
              }
            })
            setLoginError(null)
            setPreLogin(null)
          }}
          onCancel={() => {
            setLoginError(null)
            setPreLogin(null)
          }}
        />
      ) : null}
      {drive.authorizing ? <DriveAuthWaiting onCancel={drive.cancelSignIn} /> : null}
      {drive.conflict ? (
        <DriveConflictModal
          localTime={driveMeta.lastModifiedAt ?? drive.conflict.localTime}
          cloudTime={drive.conflict.cloudTime}
          localCounts={countsOfStore(store)}
          cloudCounts={countsOfText(drive.conflict.text)}
          onKeepLocal={drive.keepLocal}
          onUseCloud={drive.useCloud}
        />
      ) : null}
      {pendingBackup ? (
        <BackupConfirm
          pending={pendingBackup}
          lastModifiedAt={driveMeta.lastModifiedAt}
          localCounts={countsOfStore(store)}
          onConfirm={confirmBackup}
          onCancel={() => setPendingBackup(null)}
        />
      ) : null}
    </div>
  )
}

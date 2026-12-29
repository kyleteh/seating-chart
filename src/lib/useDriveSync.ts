import { useEffect, useRef, useState } from 'react'
import type { DriveStripPhase } from '../components/DriveSyncStrip'
import { browserDriveRequest, buildCloudPayload, createDriveWriteQueue, openCloudArchive, readDriveSession, storeFromCloudText, writeDriveSession, type DriveSession, type DriveWriteQueue, type OpenCloudResult } from './driveSync'
import { isDriveDirty, markDriveSyncedThrough, type DriveMeta } from './driveGuard'
import { requestDriveToken, revokeDriveToken } from './googleAuth'
import type { AppStore } from './types'

interface UseDriveSyncOptions {
  storeRef: { current: AppStore }
  metaRef: { current: DriveMeta }
  onCloudStore: (store: AppStore) => void
  onMeta: (meta: DriveMeta) => void
  onToast: (message: string) => void
}

export interface DriveConflictState {
  text: string
  localTime: string | null
  cloudTime: string | null
}

let cloudOpen: Promise<OpenCloudResult> | null = null

function beginOpen(args: Parameters<typeof openCloudArchive>[0]): Promise<OpenCloudResult> {
  if (!cloudOpen) {
    cloudOpen = openCloudArchive(args).finally(() => {
      cloudOpen = null
    })
  }
  return cloudOpen
}

export function useDriveSync({ storeRef, metaRef, onCloudStore, onMeta, onToast }: UseDriveSyncOptions) {
  const initial = readDriveSession(localStorage)
  const fileIdRef = useRef<string | null>(initial.driveFileId)
  const tokenRef = useRef<string | null>(null)
  const queueRef = useRef<DriveWriteQueue | null>(null)
  const conflictRef = useRef<DriveConflictState | null>(null)
  const readyRef = useRef(false)
  const uploadedStampRef = useRef<string | null>(null)
  const noteEditRef = useRef<(immediate?: boolean) => void>(() => {})
  const callbacks = useRef({ onCloudStore, onMeta, onToast })
  useEffect(() => {
    callbacks.current = { onCloudStore, onMeta, onToast }
  })

  const [phase, setPhase] = useState<DriveStripPhase>(initial.driveConnected ? 'reading' : 'signed-out')
  const [syncedAt, setSyncedAt] = useState<string | null>(null)
  const [conflict, setConflict] = useState<DriveConflictState | null>(null)

  const persist = (session: DriveSession) => {
    writeDriveSession(localStorage, session)
  }

  const ensureQueue = () => {
    if (!tokenRef.current) return null
    if (!queueRef.current) {
      queueRef.current = createDriveWriteQueue({
        request: browserDriveRequest(() => tokenRef.current ?? ''),
        getFileId: () => fileIdRef.current,
        setFileId: (fileId) => {
          fileIdRef.current = fileId
          persist({ driveConnected: true, driveFileId: fileId })
        },
        getPayload: () => buildCloudPayload(storeRef.current, metaRef.current.lastModifiedAt),
        onSyncing: () => setPhase('syncing'),
        onSynced: (modifiedAt, syncedAtIso) => {
          callbacks.current.onMeta(markDriveSyncedThrough(metaRef.current, modifiedAt))
          setSyncedAt(syncedAtIso)
          setPhase((current) => (current === 'reconnect' ? current : 'synced'))
        },
        onError: (error) => {
          const status = typeof error === 'object' && error && 'status' in error ? Number((error as { status?: number }).status) : 0
          if (status === 401 || status === 403) {
            readyRef.current = false
            setPhase('reconnect')
            return
          }
          setPhase('error')
        },
      })
    }
    return queueRef.current
  }

  const applyOpen = (result: OpenCloudResult, cancelled: () => boolean) => {
    if (cancelled()) return
    if (result.kind === 'error') {
      if (result.status === 401 || result.status === 403) setPhase('reconnect')
      else setPhase('error')
      return
    }
    fileIdRef.current = result.fileId
    persist({ driveConnected: true, driveFileId: result.fileId })
    if (result.kind === 'created') {
      const nowIso = new Date().toISOString()
      callbacks.current.onMeta(markDriveSyncedThrough(metaRef.current, uploadedStampRef.current))
      setSyncedAt(nowIso)
      setPhase('synced')
      callbacks.current.onToast('已在 Google Drive 建立专属存档并同步')
    } else if (result.kind === 'loaded') {
      try {
        callbacks.current.onCloudStore(storeFromCloudText(result.text, storeRef.current))
        setSyncedAt(new Date().toISOString())
        setPhase('synced')
        callbacks.current.onToast('已从 Google Drive 读取最新存档')
      } catch {
        setPhase('error')
        callbacks.current.onToast('云端存档无法读取')
      }
    } else {
      const next = { text: result.text, localTime: result.localTime, cloudTime: result.cloudTime }
      conflictRef.current = next
      setConflict(next)
      setPhase('conflict')
    }
    readyRef.current = result.kind === 'loaded' || result.kind === 'created'
    if (readyRef.current) {
      queueMicrotask(() => {
        if (!cancelled() && readyRef.current && isDriveDirty(metaRef.current)) noteEditRef.current(false)
      })
    }
  }

  const pull = async (cancelled: () => boolean = () => false) => {
    if (!tokenRef.current) {
      setPhase('reconnect')
      return
    }
    setPhase('reading')
    const payload = buildCloudPayload(storeRef.current, metaRef.current.lastModifiedAt)
    uploadedStampRef.current = payload.modifiedAt
    const result = await beginOpen({
      request: browserDriveRequest(() => tokenRef.current ?? ''),
      local: metaRef.current,
      payload: payload.text,
      cachedFileId: fileIdRef.current,
    })
    applyOpen(result, cancelled)
  }

  const pullRef = useRef(pull)
  useEffect(() => {
    pullRef.current = pull
  })

  useEffect(() => {
    if (!initial.driveConnected) return
    let cancelled = false
    void (async () => {
      const token = await requestDriveToken('')
      if (cancelled) return
      if (!token.token) {
        setPhase('reconnect')
        return
      }
      tokenRef.current = token.token
      await pullRef.current(() => cancelled)
    })()
    return () => {
      cancelled = true
    }
    // Startup read runs once. Later sign-in uses signIn().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const noteEdit = (immediate = false) => {
    if (!readyRef.current || !tokenRef.current || conflictRef.current) return
    if (!immediate && !isDriveDirty(metaRef.current)) return
    void ensureQueue()?.noteEdit(immediate)
  }
  useEffect(() => {
    noteEditRef.current = noteEdit
  })

  const signIn = async () => {
    setPhase('reading')
    const token = await requestDriveToken('select_account')
    if ('reason' in token) {
      setPhase(readDriveSession(localStorage).driveConnected ? 'reconnect' : 'signed-out')
      callbacks.current.onToast(
        token.reason === 'unavailable'
          ? '当前网络无法加载 Google 登录，数据仍只在本机'
          : '未登录 Google Drive，数据仍只在本机',
      )
      return
    }
    tokenRef.current = token.token
    persist({ driveConnected: true, driveFileId: fileIdRef.current })
    await pull()
  }

  const signOut = () => {
    const token = tokenRef.current
    tokenRef.current = null
    queueRef.current = null
    readyRef.current = false
    conflictRef.current = null
    setConflict(null)
    revokeDriveToken(token)
    persist({ driveConnected: false, driveFileId: fileIdRef.current })
    setPhase('signed-out')
  }

  const keepLocal = () => {
    conflictRef.current = null
    setConflict(null)
    readyRef.current = true
    void ensureQueue()?.noteEdit(true)
  }

  const useCloud = () => {
    const pending = conflictRef.current
    if (!pending) return
    conflictRef.current = null
    setConflict(null)
    try {
      callbacks.current.onCloudStore(storeFromCloudText(pending.text, storeRef.current))
      setSyncedAt(new Date().toISOString())
      setPhase('synced')
      readyRef.current = true
      callbacks.current.onToast('已从 Google Drive 读取最新存档')
    } catch {
      setPhase('error')
      callbacks.current.onToast('云端存档无法读取')
    }
  }

  return {
    phase,
    syncedAt,
    conflict,
    signIn,
    signOut,
    syncNow: () => {
      if (!tokenRef.current) {
        void signIn()
        return
      }
      if (conflictRef.current) return
      readyRef.current = true
      void ensureQueue()?.noteEdit(true)
    },
    retry: () => {
      if (!tokenRef.current) {
        void signIn()
        return
      }
      readyRef.current = true
      if (!fileIdRef.current) void pull()
      else void ensureQueue()?.noteEdit(true)
    },
    reconnect: () => {
      void signIn()
    },
    noteEdit,
    keepLocal,
    useCloud,
  }
}

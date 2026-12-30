import { useEffect, useRef, useState } from 'react'
import type { DriveStripPhase } from '../components/DriveSyncStrip'
import { browserDriveRequest, buildCloudPayload, cloudClockFromText, createDriveWriteQueue, decideLoadedCloud, downloadCloudFile, findCloudFile, DriveStatusError, openCloudArchive, readDriveSession, sameArchiveContent, storeFromCloudText, writeDriveSession, type DriveSession, type DriveWriteQueue, type OpenCloudResult } from './driveSync'
import { isDriveDirty, markDriveSyncedThrough, type DriveMeta } from './driveGuard'
import { cancelDriveSignIn, loadGoogleIdentity, requestDriveToken, revokeDriveToken, type DriveAuthFailure } from './googleAuth'
import { beginRedirectLogin, clearDriveToken, consumeRedirectReturn, readDriveToken, readDriveTokenRecord, redirectReturnMessage, storeDriveToken, storeDriveTokenUntil, usesRedirectLogin } from './safariAuth'
import { openTabChannel, withDriveLock, type SharedToken, type TabChannel } from './tabSync'
import { saveStore } from './storage'
import { track, trackRedirectLoginStart } from './analytics'
import type { AppStore } from './types'
import { t } from '../i18n'

interface UseDriveSyncOptions {
  storeRef: { current: AppStore }
  metaRef: { current: DriveMeta }
  onCloudStore: (store: AppStore, cloudTime: string | null) => void
  onMeta: (meta: DriveMeta) => void
  onToast: (message: string) => void
}

export interface DriveConflictState {
  text: string
  localTime: string | null
  cloudTime: string | null
}

const FOCUS_CHECK_INTERVAL_MS = 30_000

let cloudOpen: Promise<OpenCloudResult> | null = null

function beginOpen(args: Parameters<typeof openCloudArchive>[0]): Promise<OpenCloudResult> {
  if (!cloudOpen) {
    cloudOpen = openCloudArchive(args).finally(() => {
      cloudOpen = null
    })
  }
  return cloudOpen
}

function timeOfCloud(text: string): string | null {
  try {
    const clock = cloudClockFromText(text)
    return clock.lastModifiedAt || clock.exportedAt
  } catch {
    return null
  }
}

export function useDriveSync({ storeRef, metaRef, onCloudStore, onMeta, onToast }: UseDriveSyncOptions) {
  const initial = readDriveSession(localStorage)
  const fileIdRef = useRef<string | null>(initial.driveFileId)
  const tokenRef = useRef<string | null>(null)
  const queueRef = useRef<DriveWriteQueue | null>(null)
  const conflictRef = useRef<DriveConflictState | null>(null)
  const readyRef = useRef(false)
  const baselineRef = useRef<string | null>(null)
  const uploadedStampRef = useRef<string | null>(null)
  const checkedPayloadRef = useRef<string | null>(null)
  const sessionRef = useRef(0)
  const noteEditRef = useRef<(immediate?: boolean) => void>(() => {})
  const callbacks = useRef({ onCloudStore, onMeta, onToast })
  useEffect(() => {
    callbacks.current = { onCloudStore, onMeta, onToast }
  })

  const [phase, setPhase] = useState<DriveStripPhase>(initial.driveConnected ? 'reading' : 'signed-out')
  const [syncedAt, setSyncedAt] = useState<string | null>(null)
  const [conflict, setConflict] = useState<DriveConflictState | null>(null)
  const [authorizing, setAuthorizing] = useState(false)
  const [authNotice, setAuthNotice] = useState<string | null>(null)
  const authorizingRef = useRef(false)

  const persist = (session: DriveSession) => {
    writeDriveSession(localStorage, session)
  }

  const currentPayload = () => buildCloudPayload(storeRef.current, metaRef.current.lastModifiedAt)

  const showConflict = (text: string) => {
    const next = { text, localTime: metaRef.current.lastModifiedAt, cloudTime: timeOfCloud(text) }
    conflictRef.current = next
    readyRef.current = false
    setConflict(next)
    setPhase('conflict')
  }

  const adopt = (text: string) => {
    try {
      callbacks.current.onCloudStore(storeFromCloudText(text, storeRef.current), timeOfCloud(text))
      baselineRef.current = text
      setSyncedAt(new Date().toISOString())
      setPhase('synced')
      callbacks.current.onToast(t('driveLoaded'))
      return true
    } catch {
      setPhase('error')
      callbacks.current.onToast(t('driveCloudUnreadable'))
      return false
    }
  }

  const ensureQueue = () => {
    if (!tokenRef.current) return null
    if (!queueRef.current) {
      const session = sessionRef.current
      const request = browserDriveRequest(() => tokenRef.current ?? '')
      queueRef.current = createDriveWriteQueue({
        request,
        getFileId: () => fileIdRef.current,
        setFileId: (fileId) => {
          fileIdRef.current = fileId
          persist({ driveConnected: true, driveFileId: fileId })
        },
        getPayload: () => {
          const payload = currentPayload()
          checkedPayloadRef.current = payload.text
          return payload
        },
        checkBeforeWrite: async () => {
          if (session !== sessionRef.current) return false
          if (conflictRef.current) {
            setPhase('conflict')
            return false
          }
          if (!readyRef.current) return false
          const fileId = fileIdRef.current
          if (!fileId) return true
          let remote: string
          try {
            remote = await downloadCloudFile(request, fileId)
          } catch (error) {
            // A deleted archive is recreated by the existing write path.
            if (error instanceof DriveStatusError && error.status === 404) return session === sessionRef.current && readyRef.current
            throw error
          }
          if (session !== sessionRef.current) return false
          if (!readyRef.current || conflictRef.current) {
            if (conflictRef.current) setPhase('conflict')
            return false
          }
          if (remote === baselineRef.current) return true
          const local = currentPayload().text
          if (sameArchiveContent(remote, local)) {
            baselineRef.current = remote
            return true
          }
          if (!isDriveDirty(metaRef.current)) {
            readyRef.current = adopt(remote)
            return false
          }
          showConflict(remote)
          return false
        },
        onSyncing: () => setPhase('syncing'),
        onSynced: (modifiedAt, syncedAtIso) => {
          if (session !== sessionRef.current) return
          baselineRef.current = checkedPayloadRef.current
          callbacks.current.onMeta(markDriveSyncedThrough(metaRef.current, modifiedAt))
          setSyncedAt(syncedAtIso)
          setPhase((current) => (current === 'reconnect' || current === 'conflict' ? current : 'synced'))
        },
        runExclusive: withDriveLock,
        onError: (error) => {
          if (session !== sessionRef.current) return
          const status = typeof error === 'object' && error && 'status' in error ? Number((error as { status?: number }).status) : 0
          if (status === 401 || status === 403) {
            clearDriveToken()
            tokenRef.current = null
            readyRef.current = false
            setPhase('reconnect')
            return
          }
          setPhase(conflictRef.current ? 'conflict' : 'error')
        },
      })
    }
    return queueRef.current
  }

  const applyOpen = (initialResult: OpenCloudResult, cancelled: () => boolean) => {
    if (cancelled()) return
    let result = initialResult
    if (result.kind === 'error') {
      if (result.status === 401 || result.status === 403) {
        clearDriveToken()
        tokenRef.current = null
        setPhase('reconnect')
      }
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
      callbacks.current.onToast(t('driveCreated'))
    } else {
      // Re-check against the current local data in case the user edited while Drive was loading.
      try {
        result = decideLoadedCloud(result.fileId, result.text, metaRef.current, currentPayload().text)
      } catch {
        setPhase('error')
        callbacks.current.onToast(t('driveCloudUnreadable'))
        readyRef.current = false
        return
      }
      if (result.kind === 'loaded') {
        if (!adopt(result.text)) {
          readyRef.current = false
          return
        }
      } else if (result.kind === 'conflict') {
        showConflict(result.text)
      }
    }
    readyRef.current = result.kind === 'loaded' || result.kind === 'created'
    if (readyRef.current) {
      queueMicrotask(() => {
        if (!cancelled() && readyRef.current && isDriveDirty(metaRef.current)) noteEditRef.current(false)
      })
    }
  }

  const pull = async (cancelled: () => boolean = () => false) => {
    try {
      await pullOnce(cancelled)
    } catch {
      if (!cancelled()) {
        readyRef.current = false
        setPhase('error')
        callbacks.current.onToast(t('driveReadFailed'))
      }
    }
  }

  const pullOnce = async (cancelled: () => boolean) => {
    if (!tokenRef.current) {
      setPhase('reconnect')
      return
    }
    readyRef.current = false
    setPhase('reading')
    const session = sessionRef.current
    await queueRef.current?.whenIdle().catch(() => undefined)
    if (cancelled() || session !== sessionRef.current) return
    const payload = currentPayload()
    uploadedStampRef.current = payload.modifiedAt
    const result = await withDriveLock(() =>
      beginOpen({
        request: browserDriveRequest(() => tokenRef.current ?? ''),
        local: metaRef.current,
        payload: payload.text,
        cachedFileId: fileIdRef.current,
      }),
    )
    if (result.kind === 'created') baselineRef.current = payload.text
    applyOpen(result, () => cancelled() || session !== sessionRef.current)
  }

  const pullRef = useRef(pull)
  useEffect(() => {
    pullRef.current = pull
  })

  useEffect(() => {
    void loadGoogleIdentity()
  }, [])

  const redirectAnalyticsTracked = useRef(false)
  useEffect(() => {
    let cancelled = false
    // Never call Google's token client on page load: it has no truly silent mode and can open a login popup.
    const returned = consumeRedirectReturn()
    if (returned.kind !== 'none' && !redirectAnalyticsTracked.current) {
      redirectAnalyticsTracked.current = true
      track(returned.kind === 'token' ? 'login-success' : 'login-fail')
    }
    if (returned.kind === 'token') {
      storeDriveToken(returned.token, returned.expiresIn)
      tokenRef.current = returned.token
      announceToken()
      persist({ driveConnected: true, driveFileId: fileIdRef.current })
      void pullRef.current(() => cancelled)
      return () => {
        cancelled = true
      }
    }
    if (returned.kind !== 'none') {
      const message = redirectReturnMessage(returned)
      setAuthNotice(message)
      if (message) callbacks.current.onToast(message)
      setPhase(initial.driveConnected ? 'reconnect' : 'signed-out')
      return
    }
    if (!initial.driveConnected) return
    const saved = readDriveToken()
    if (saved) {
      tokenRef.current = saved
      void pullRef.current(() => cancelled)
      return () => {
        cancelled = true
      }
    }
    // A newly opened tab has no sessionStorage token; another open tab of this browser may have one.
    // Show the reconnect state meanwhile; it switches to reading if a token arrives.
    setPhase('reconnect')
    void getChannel().requestToken().then((shared) => {
      if (cancelled) return
      if (!shared || !readDriveSession(localStorage).driveConnected) {
        setPhase('reconnect')
        return
      }
      storeDriveTokenUntil(shared.token, shared.expiresAt)
      tokenRef.current = shared.token
      void pullRef.current(() => cancelled)
    })
    return () => {
      cancelled = true
    }
    // Startup read runs once. Later sign-in uses signIn().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const noteEdit = (immediate = false) => {
    if (!readyRef.current || !tokenRef.current || conflictRef.current) return
    if (!immediate && !isDriveDirty(metaRef.current)) return
    void ensureQueue()?.noteEdit(immediate).catch(() => undefined)
  }
  useEffect(() => {
    noteEditRef.current = noteEdit
  })

  const signIn = async (): Promise<DriveAuthFailure | null> => {
    if (authorizingRef.current) return null
    setAuthNotice(null)
    if (usesRedirectLogin()) {
      let trackedRedirect = false
      try {
        // Persist the latest local data before leaving the page.
        saveStore(storeRef.current)
        trackedRedirect = true
        trackRedirectLoginStart()
        beginRedirectLogin()
        setPhase('reading')
      } catch {
        if (!trackedRedirect) track('login-start')
        track('login-fail')
        callbacks.current.onToast(t('driveLoginNavigateFailed'))
        return 'failed'
      }
      return null
    }
    authorizingRef.current = true
    setAuthorizing(true)
    track('login-start')
    let tokenPromise: ReturnType<typeof requestDriveToken>
    try {
      // Start authorization before any await so the browser keeps the user's click activation.
      tokenPromise = requestDriveToken('select_account')
    } catch {
      tokenPromise = Promise.resolve({ token: null, reason: 'failed' })
    }
    setPhase('reading')
    let token: Awaited<typeof tokenPromise>
    try {
      token = await tokenPromise
    } catch {
      token = { token: null, reason: 'failed' }
    }
    authorizingRef.current = false
    setAuthorizing(false)
    if ('reason' in token) {
      track('login-fail')
      setPhase(conflictRef.current ? 'conflict' : readDriveSession(localStorage).driveConnected ? 'reconnect' : 'signed-out')
      return token.reason
    }
    track('login-success')
    tokenRef.current = token.token
    storeDriveToken(token.token, token.expiresIn ?? 3600)
    announceToken()
    try {
      persist({ driveConnected: true, driveFileId: fileIdRef.current })
      conflictRef.current = null
      setConflict(null)
      await pull()
    } catch {
      readyRef.current = false
      setPhase('error')
      callbacks.current.onToast(t('driveConnectFailed'))
    }
    return null
  }

  const disconnectLocally = () => {
    clearDriveToken()
    setAuthNotice(null)
    sessionRef.current += 1
    tokenRef.current = null
    queueRef.current = null
    readyRef.current = false
    baselineRef.current = null
    conflictRef.current = null
    setConflict(null)
    setPhase('signed-out')
  }

  const signOut = () => {
    const token = tokenRef.current
    disconnectLocally()
    revokeDriveToken(token)
    persist({ driveConnected: false, driveFileId: fileIdRef.current })
    getChannel().announceSignOut()
  }

  const announceToken = () => {
    const record = readDriveTokenRecord()
    if (record) getChannel().announceToken(record)
  }

  const acceptSharedToken = (shared: SharedToken) => {
    if (tokenRef.current || authorizingRef.current) return
    if (!readDriveSession(localStorage).driveConnected) return
    storeDriveTokenUntil(shared.token, shared.expiresAt)
    tokenRef.current = shared.token
    void pullRef.current()
  }

  const channelRef = useRef<TabChannel | null>(null)
  const remoteHandlers = useRef({ acceptSharedToken, disconnectLocally })
  useEffect(() => {
    remoteHandlers.current = { acceptSharedToken, disconnectLocally }
  })
  // Created on first use so it exists before the startup effect asks other tabs for a token.
  const getChannel = () => {
    if (!channelRef.current) {
      channelRef.current = openTabChannel({
        getToken: () => readDriveTokenRecord(),
        onToken: (token) => remoteHandlers.current.acceptSharedToken(token),
        onSignedOut: () => remoteHandlers.current.disconnectLocally(),
      })
    }
    return channelRef.current
  }
  useEffect(() => {
    getChannel()
    return () => {
      channelRef.current?.close()
      channelRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Another tab changed the Drive session in localStorage. */
  const syncSessionFromStorage = () => {
    const session = readDriveSession(localStorage)
    if (session.driveFileId) fileIdRef.current = session.driveFileId
    if (!session.driveConnected) {
      if (tokenRef.current || readyRef.current) disconnectLocally()
      else setPhase('signed-out')
      return
    }
    if (tokenRef.current) return
    void (getChannel().requestToken()).then((shared) => {
      if (shared) remoteHandlers.current.acceptSharedToken(shared)
    })
  }

  /** Another tab uploaded, so its uploaded copy is now this tab's Drive baseline too. */
  const noteRemoteUpload = (uploadedText: string | null) => {
    if (uploadedText !== null && !conflictRef.current) baselineRef.current = uploadedText
  }

  const focusCheck = async () => {
    const token = tokenRef.current
    if (!token || !readDriveToken() || !readDriveSession(localStorage).driveConnected) return
    if (conflictRef.current || authorizingRef.current || !readyRef.current) return
    const session = sessionRef.current
    const request = browserDriveRequest(() => tokenRef.current ?? '')
    try {
      const remote = await withDriveLock(async () => {
        const fileId = (await findCloudFile(request)) ?? fileIdRef.current
        if (!fileId) return null
        fileIdRef.current = fileId
        return downloadCloudFile(request, fileId)
      })
      if (remote === null || session !== sessionRef.current || conflictRef.current) return
      if (remote === baselineRef.current) return
      const local = currentPayload().text
      if (sameArchiveContent(remote, local)) {
        baselineRef.current = remote
        return
      }
      if (!isDriveDirty(metaRef.current)) {
        readyRef.current = adopt(remote)
        return
      }
      // Unsynced local edits: only ask when the Drive copy is newer than what this browser last synced.
      const cloudTime = timeOfCloud(remote)
      const syncedAtLocal = metaRef.current.lastExportedAt
      if (cloudTime && syncedAtLocal && cloudTime <= syncedAtLocal) return
      showConflict(remote)
    } catch (error) {
      if (session !== sessionRef.current) return
      const status = error instanceof DriveStatusError ? error.status : 0
      if (status === 401 || status === 403) {
        clearDriveToken()
        tokenRef.current = null
        readyRef.current = false
        setPhase('reconnect')
      }
    }
  }

  const focusCheckRef = useRef(focusCheck)
  useEffect(() => {
    focusCheckRef.current = focusCheck
  })
  const lastFocusCheckRef = useRef(0)
  if (lastFocusCheckRef.current === 0) lastFocusCheckRef.current = Date.now()
  useEffect(() => {
    const onActive = () => {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - lastFocusCheckRef.current < FOCUS_CHECK_INTERVAL_MS) return
      lastFocusCheckRef.current = now
      void focusCheckRef.current()
    }
    document.addEventListener('visibilitychange', onActive)
    window.addEventListener('focus', onActive)
    return () => {
      document.removeEventListener('visibilitychange', onActive)
      window.removeEventListener('focus', onActive)
    }
  }, [])



  const keepLocal = () => {
    const pending = conflictRef.current
    if (!pending) return
    // Only replace the cloud version the user saw; if it changes again, ask again.
    baselineRef.current = pending.text
    conflictRef.current = null
    setConflict(null)
    readyRef.current = true
    void ensureQueue()?.noteEdit(true).catch(() => undefined)
  }

  const useCloud = () => {
    const pending = conflictRef.current
    if (!pending) return
    conflictRef.current = null
    setConflict(null)
    readyRef.current = adopt(pending.text)
  }

  const manualSync = () => {
    if (conflictRef.current || authorizingRef.current) return
    if (!tokenRef.current) {
      setPhase('reconnect')
      return
    }
    if (!readyRef.current || !fileIdRef.current) {
      void pull()
      return
    }
    void ensureQueue()?.noteEdit(true).catch(() => undefined)
  }

  return {
    phase,
    syncedAt,
    conflict,
    signIn,
    signOut,
    authorizing,
    authNotice,
    cancelSignIn: cancelDriveSignIn,
    syncNow: manualSync,
    retry: manualSync,
    noteEdit,
    keepLocal,
    useCloud,
    syncSessionFromStorage,
    noteRemoteUpload,
  }
}

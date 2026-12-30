import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DRIVE_FILE_NAME } from '../lib/driveConfig'
import { detectInAppBrowser, driveAuthMessage, loadGoogleIdentity, type DriveAuthFailure } from '../lib/googleAuth'
import { legalHref, t } from '../i18n'

/** Split a translated sentence at a placeholder and insert a React node there. */
function rich(text: string, marker: string, node: ReactNode) {
  const [before, after = ''] = text.split(marker)
  return (<>{before}{node}{after}</>)
}

export function CopyAppLink({ primary = false }: { primary?: boolean }) {
  const link = window.location.origin + window.location.pathname
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setStatus('copied')
      return
    } catch {
      // Some in-app browsers do not allow the Clipboard API.
    }
    const area = document.createElement('textarea')
    area.value = link
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    try {
      area.select()
      if (document.execCommand('copy')) {
        setStatus('copied')
        return
      }
    } catch {
      // Fall back to showing the link for manual copying.
    } finally {
      area.remove()
    }
    setStatus('manual')
  }

  return (
    <div className="copy-app-link">
      <button type="button" className={primary ? 'btn primary' : 'btn'} data-testid="drive-copy-link" onClick={() => void copy()}>
        {status === 'copied' ? t('copiedLink') : t('copyLink')}
      </button>
      {status === 'manual' ? (
        <label>
          {t('copyManually')}
          <input readOnly value={link} onFocus={(event) => event.currentTarget.select()} aria-label={t('appLink')} />
        </label>
      ) : null}
      <span className="copy-status" role="status">{status === 'copied' ? t('pasteInBrowser') : ''}</span>
    </div>
  )
}

export function DriveAuthWaiting({ onCancel }: { onCancel: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onCancel])

  return (
    <div className="overlay sync-overlay" data-testid="drive-auth-waiting">
      <div className="modal backup-modal sync-modal" role="dialog" aria-modal="true" aria-labelledby="drive-auth-waiting-title">
        <h2 id="drive-auth-waiting-title">{t('waitingTitle')}</h2>
        <p role="status">{t('waitingBody')}</p>
        <p>{t('waitingHelp')}</p>
        <div className="onboarding-actions">
          <button type="button" className="btn" data-testid="drive-auth-cancel" onClick={onCancel} autoFocus>{t('cancelLogin')}</button>
          <CopyAppLink />
        </div>
      </div>
    </div>
  )
}

interface DrivePreLoginModalProps {
  fromOnboarding: boolean
  onContinue: () => void
  onCancel: () => void
  error?: DriveAuthFailure | null
}

export function DrivePreLoginModal({ fromOnboarding, onContinue, onCancel, error }: DrivePreLoginModalProps) {
  const [inApp] = useState(() => detectInAppBrowser())
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>(() => window.google?.accounts?.oauth2 ? 'ready' : 'loading')
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef(onCancel)
  useEffect(() => {
    cancelRef.current = onCancel
  })

  useEffect(() => {
    let mounted = true
    void loadGoogleIdentity().then((ok) => {
      if (mounted) setLoadState(ok ? 'ready' : 'failed')
    })
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialogRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        cancelRef.current()
      } else if (event.key === 'Tab' && dialogRef.current) {
        const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'))
        if (!items.length) return
        const first = items[0]
        const last = items[items.length - 1]
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      mounted = false
      document.removeEventListener('keydown', onKey)
      if (previous?.isConnected) previous.focus()
    }
  }, [])

  return (
    <div className="overlay sync-overlay" data-testid="drive-prelogin">
      <div ref={dialogRef} tabIndex={-1} className="modal backup-modal sync-modal" role="dialog" aria-modal="true" aria-labelledby="drive-prelogin-title">
        <h2 id="drive-prelogin-title">{t('preloginTitle')}</h2>
        {error ? (
          <div className="prelogin-notice error" role="alert" data-testid="drive-auth-error">
            <strong>{driveAuthMessage(error)}</strong>
            {!inApp ? (
              <>
                <span>{t('preloginInAppHint')}</span>
                <CopyAppLink />
              </>
            ) : null}
          </div>
        ) : null}
        {inApp ? (
          <div className="prelogin-notice" role="alert" data-testid="drive-inapp-browser">
            <strong>{t('openInBrowserTitle')}</strong>
            <span>{t('inAppBody', { browser: inApp === 'inAppGeneric' ? t('inAppGeneric') : t('inAppNamed', { app: inApp === 'inAppWechat' || inApp === 'inAppOffice' || inApp === 'inAppWeibo' ? t(inApp) : inApp }) })}</span>
            <CopyAppLink primary />
          </div>
        ) : null}
        <dl className="prelogin-points">
          <div>
            <dt>{t('purposeTitle')}</dt>
            <dd>{rich(t('purposeBody', { file: '%%' }), '%%', <strong className="prelogin-file">{DRIVE_FILE_NAME}</strong>)}</dd>
          </div>
          <div>
            <dt>{t('privacyTitle')}</dt>
            <dd>{t('privacyBody')}</dd>
          </div>
          <div>
            <dt>{t('nextTitle')}</dt>
            <dd>{rich(t('nextBody', { host: '%%' }), '%%', <strong>kyleteh.github.io</strong>)}</dd>
          </div>
        </dl>
        <p className="prelogin-privacy">
          {t('learnMore')}<a href={legalHref('privacy')} target="_blank" rel="noopener noreferrer">{t('privacyPolicy')}</a>
        </p>
        {!inApp && loadState !== 'ready' ? (
          <p className="prelogin-return" role="status">
            {loadState === 'loading' ? t('preparingLogin') : t('loginLoadFailed')}
            {loadState === 'failed' ? (
              <> <button type="button" className="linkish-prelogin" onClick={() => {
                setLoadState('loading')
                void loadGoogleIdentity().then((ok) => setLoadState(ok ? 'ready' : 'failed'))
              }}>{t('reload')}</button></>
            ) : null}
          </p>
        ) : null}
        <div className="onboarding-actions">
          <button className={inApp ? 'btn' : 'btn primary'} type="button" data-testid="drive-prelogin-continue" onClick={onContinue}>
            {t('continueLogin')}
          </button>
          <button className="btn" type="button" data-testid="drive-prelogin-cancel" onClick={onCancel}>
            {t('notNow')}
          </button>
        </div>
        {fromOnboarding ? <p className="prelogin-return">{t('notNowReturn')}</p> : null}
      </div>
    </div>
  )
}

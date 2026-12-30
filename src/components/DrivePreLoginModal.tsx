import { useEffect, useRef, useState } from 'react'
import { DRIVE_FILE_NAME } from '../lib/driveConfig'
import { detectInAppBrowser, driveAuthMessage, loadGoogleIdentity, type DriveAuthFailure } from '../lib/googleAuth'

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
        {status === 'copied' ? '已复制链接' : '复制链接'}
      </button>
      {status === 'manual' ? (
        <label>
          请长按或选中下面的链接，手动复制：
          <input readOnly value={link} onFocus={(event) => event.currentTarget.select()} aria-label="应用链接" />
        </label>
      ) : null}
      <span className="copy-status" role="status">{status === 'copied' ? '请打开 Chrome 或 Safari，粘贴链接即可。' : ''}</span>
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
        <h2 id="drive-auth-waiting-title">正在等待 Google 登录</h2>
        <p role="status">请在 Google 窗口中完成登录。完成后会自动读取并同步你的存档。</p>
        <p>如果 Google 窗口是空白的，或已经关闭，请取消后重试，也可以在 Chrome 或 Safari 中打开本网址。</p>
        <div className="onboarding-actions">
          <button type="button" className="btn" data-testid="drive-auth-cancel" onClick={onCancel} autoFocus>取消登录</button>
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
        <h2 id="drive-prelogin-title">连接 Google Drive 同步你的座位表</h2>
        {error ? (
          <div className="prelogin-notice error" role="alert" data-testid="drive-auth-error">
            <strong>{driveAuthMessage(error)}</strong>
            {!inApp ? (
              <>
                <span>如果是在微信、WhatsApp、Facebook 等应用内打开的，请复制链接，用 Chrome 或 Safari 打开。</span>
                <CopyAppLink />
              </>
            ) : null}
          </div>
        ) : null}
        {inApp ? (
          <div className="prelogin-notice" role="alert" data-testid="drive-inapp-browser">
            <strong>请在 Chrome 或 Safari 中打开</strong>
            <span>{inApp === '应用内' ? '当前应用内浏览器' : `当前的${inApp}内置浏览器`}可能无法完成 Google 登录，甚至显示白屏。请点右上角菜单，选择「在浏览器中打开」，或复制链接后用 Chrome、Safari 打开。</span>
            <CopyAppLink primary />
          </div>
        ) : null}
        <dl className="prelogin-points">
          <div>
            <dt>用途</dt>
            <dd>自动保存和读取你自己 Google Drive 中的座位表、学生名单和快照，统一存放在一个文件 <strong className="prelogin-file">{DRIVE_FILE_NAME}</strong> 里，让手机和电脑保持同步。</dd>
          </div>
          <div>
            <dt>最小权限与隐私</dt>
            <dd>只访问本工具创建的这个文件，无法查看或修改你 Drive 里的其他文件。学生名单和座位表数据只在你的浏览器和你自己的 Google Drive 之间传输。本网站另通过 GoatCounter 收集匿名使用统计，不包含学生或座位表数据。</dd>
          </div>
          <div>
            <dt>下一步</dt>
            <dd>点击下方按钮后，会打开 Google 官方登录页面。页面上会显示 <strong>kyleteh.github.io</strong>，这就是本工具的网址，请放心继续。</dd>
          </div>
        </dl>
        <p className="prelogin-privacy">
          了解更多：<a href="https://kyleteh.github.io/seating-chart/privacy.html" target="_blank" rel="noopener noreferrer">隐私政策 / Privacy Policy</a>
        </p>
        {!inApp && loadState !== 'ready' ? (
          <p className="prelogin-return" role="status">
            {loadState === 'loading' ? '正在准备 Google 登录…' : '暂时无法加载 Google 登录，请检查网络后重试。'}
            {loadState === 'failed' ? (
              <> <button type="button" className="linkish-prelogin" onClick={() => {
                setLoadState('loading')
                void loadGoogleIdentity().then((ok) => setLoadState(ok ? 'ready' : 'failed'))
              }}>重新加载</button></>
            ) : null}
          </p>
        ) : null}
        <div className="onboarding-actions">
          <button className={inApp ? 'btn' : 'btn primary'} type="button" data-testid="drive-prelogin-continue" onClick={onContinue}>
            继续前往 Google 登录
          </button>
          <button className="btn" type="button" data-testid="drive-prelogin-cancel" onClick={onCancel}>
            暂不登录
          </button>
        </div>
        {fromOnboarding ? <p className="prelogin-return">暂不登录会返回上一步，你仍可试用示例班级或导入本地文件。</p> : null}
      </div>
    </div>
  )
}

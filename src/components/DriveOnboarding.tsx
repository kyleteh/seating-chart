interface DriveOnboardingProps {
  onConnectDrive: () => void
  onStartSample: () => void
  onImportLocal: () => void
}

export function DriveOnboarding({ onConnectDrive, onStartSample, onImportLocal }: DriveOnboardingProps) {
  return (
    <div className="overlay" data-testid="drive-onboarding">
      <div className="modal backup-modal" role="dialog" aria-modal="true" aria-labelledby="drive-onboarding-title">
        <h2 id="drive-onboarding-title">第一次打开座位表</h2>
        <p>班级座位表编排器可按条件编排教室座位、交换座位、保存快照，并打印或导出 A4 横版座位表。</p>
        <p>登录你自己的 Google 账号后，会自动读取并同步你自己 Google Drive 中的云端存档。也可以先在这台设备试用示例班级。</p>
        <div className="onboarding-actions">
          <button className="btn primary" type="button" data-testid="onboarding-drive" onClick={onConnectDrive}>
            登录 Google Drive（自动读取 / 同步云端存档）
          </button>
          <button className="btn" type="button" data-testid="onboarding-sample" onClick={onStartSample}>
            先试用示例班级（仅存本机）
          </button>
        </div>
        <button className="onboarding-import" type="button" data-testid="onboarding-import" onClick={onImportLocal}>
          导入本地 .json
        </button>
        <p className="onboarding-legal">
          <a href="https://kyleteh.github.io/seating-chart/privacy.html" target="_blank" rel="noopener noreferrer">隐私政策 / Privacy Policy</a>
          {' · '}
          <a href="https://kyleteh.github.io/seating-chart/terms.html" target="_blank" rel="noopener noreferrer">使用条款</a>
        </p>
      </div>
    </div>
  )
}

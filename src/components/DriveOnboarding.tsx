import { legalHref, t } from '../i18n'

import { LanguageSwitch } from './LanguageSwitch'
interface DriveOnboardingProps {
  onConnectDrive: () => void
  onStartSample: () => void
  onImportLocal: () => void
}

export function DriveOnboarding({ onConnectDrive, onStartSample, onImportLocal }: DriveOnboardingProps) {
  return (
    <div className="overlay" data-testid="drive-onboarding">
      <div className="modal backup-modal" role="dialog" aria-modal="true" aria-labelledby="drive-onboarding-title">
        <LanguageSwitch className="onboarding-lang" />
        <h2 id="drive-onboarding-title">{t('onboardingTitle')}</h2>
        <p>{t('onboardingIntro')}</p>
        <p>{t('onboardingDrive')}</p>
        <div className="onboarding-actions">
          <button className="btn primary" type="button" data-testid="onboarding-drive" onClick={onConnectDrive}>
            {t('onboardingConnect')}
          </button>
          <button className="btn" type="button" data-testid="onboarding-sample" onClick={onStartSample}>
            {t('onboardingSample')}
          </button>
        </div>
        <button className="onboarding-import" type="button" data-testid="onboarding-import" onClick={onImportLocal}>
          {t('onboardingImport')}
        </button>
        <p className="onboarding-legal">
          <a href={legalHref('privacy')} target="_blank" rel="noopener noreferrer">{t('privacyPolicy')}</a>
          {' · '}
          <a href={legalHref('terms')} target="_blank" rel="noopener noreferrer">{t('termsOfUse')}</a>
        </p>
      </div>
    </div>
  )
}

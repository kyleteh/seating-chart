import { track } from './analytics'

export const FEEDBACK_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSetE1rMIntQ5RACrqFTygqP-JNIgqh7x7x5AoaoVQuluBkIiw/viewform'

export function bindFooterFeedback(): void {
  document.querySelector<HTMLAnchorElement>('[data-testid="footer-feedback"]')?.addEventListener('click', () => {
    track('feedback-open')
  })
}

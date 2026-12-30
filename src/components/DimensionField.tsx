import { useState } from 'react'
import { MAX_DIM, MIN_DIM, clampDim } from '../lib/geometry'
import { t } from '../i18n'

interface Props {
  label: string
  value: number
  testId: string
  onCommit: (value: number) => void
}

function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 2)
}

export function DimensionField({ label, value, testId, onCommit }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? String(value)

  const commitDraft = (raw: string) => {
    const next = raw === '' ? value : clampDim(Number(raw))
    setDraft(null)
    if (next !== value) onCommit(next)
  }

  const step = (delta: number) => {
    const next = clampDim(value + delta)
    setDraft(null)
    if (next !== value) onCommit(next)
  }

  return (
    <label className="field">
      {label}
      <span className="dim-stepper">
        <button type="button" className="icon-btn" aria-label={t('decreaseLabel', { label })} onClick={() => step(-1)}>
          −
        </button>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          data-testid={testId}
          value={shown}
          onFocus={() => setDraft(String(value))}
          onChange={(event) => {
            const next = digitsOnly(event.target.value)
            setDraft(next)
            if (next === '') return
            const parsed = Number(next)
            if (parsed >= MIN_DIM && parsed <= MAX_DIM) onCommit(parsed)
          }}
          onBlur={(event) => commitDraft(digitsOnly(event.target.value))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commitDraft(digitsOnly((event.target as HTMLInputElement).value))
              ;(event.target as HTMLInputElement).blur()
            }
          }}
        />
        <button type="button" className="icon-btn" aria-label={t('increaseLabel', { label })} onClick={() => step(1)}>
          +
        </button>
      </span>
    </label>
  )
}

import { useEffect, useState } from 'react'
import {
  CHINESE_FONTS,
  DEFAULT_COLOR_COLORS,
  LATIN_FONTS,
  MAX_PRINT_FONT,
  MIN_PRINT_FONT,
  PRINT_REGIONS,
  PRINT_SWATCHES,
  type ChineseFontId,
  type LatinFontId,
  type PrintRegion,
  type PrintStyle,
} from '../lib/printStyle'
import { t, useLang, type MessageKey } from '../i18n'

interface Props {
  style: PrintStyle
  selectedRegion: PrintRegion | null
  pickerAt: { x: number; y: number } | null
  onChange: (next: PrintStyle) => void
  onSelectRegion: (region: PrintRegion | null, point?: { x: number; y: number } | null) => void
}

function clampSize(value: number): number {
  return Math.min(MAX_PRINT_FONT, Math.max(MIN_PRINT_FONT, Math.round(value)))
}

function SizeControl({
  label,
  testId,
  value,
  onCommit,
}: {
  label: string
  testId: string
  value: number
  onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? String(value)

  const commit = (raw: string) => {
    const next = raw === '' ? value : clampSize(Number(raw))
    setDraft(null)
    if (next !== value) onCommit(next)
  }

  return (
    <label className="print-size-control">
      <span>{label}</span>
      <span className="dim-stepper">
        <button type="button" className="icon-btn" aria-label={t('shrinkLabel', { label })} onClick={() => onCommit(clampSize(value - 1))}>
          −
        </button>
        <input
          type="text"
          inputMode="numeric"
          data-testid={testId}
          value={shown}
          onFocus={() => setDraft(String(value))}
          onChange={(event) => {
            const next = event.target.value.replace(/\D/g, '').slice(0, 2)
            setDraft(next)
            if (next === '') return
            const parsed = Number(next)
            if (parsed >= MIN_PRINT_FONT && parsed <= MAX_PRINT_FONT) onCommit(parsed)
          }}
          onBlur={(event) => commit(event.target.value.replace(/\D/g, ''))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit((event.target as HTMLInputElement).value.replace(/\D/g, ''))
            }
          }}
        />
        <button type="button" className="icon-btn" aria-label={t('growLabel', { label })} onClick={() => onCommit(clampSize(value + 1))}>
          +
        </button>
      </span>
      <input
        type="range"
        min={MIN_PRINT_FONT}
        max={MAX_PRINT_FONT}
        value={value}
        aria-label={t('sliderLabel', { label })}
        onChange={(event) => onCommit(clampSize(Number(event.target.value)))}
      />
      <strong data-testid={`${testId}-value`}>{value}px</strong>
    </label>
  )
}

function clampPicker(point: { x: number; y: number }): { left: number; top: number } {
  const width = 280
  const height = 168
  const left = Math.min(Math.max(8, point.x + 12), Math.max(8, window.innerWidth - width - 8))
  const top = Math.min(Math.max(8, point.y + 12), Math.max(8, window.innerHeight - height - 8))
  return { left, top }
}

function ColorEditor({
  style,
  selected,
  onChange,
  onPicked,
}: {
  style: PrintStyle
  selected: { id: PrintRegion; label: MessageKey }
  onChange: (next: PrintStyle) => void
  onPicked?: () => void
}) {
  return (
    <>
      <div className="print-color-panel-head">{t('editingColor', { region: t(selected.label) })}</div>
      <div className="print-swatches">
        {PRINT_SWATCHES.map((color) => (
          <button
            key={color}
            type="button"
            className="print-swatch"
            aria-label={`${t(selected.label)} ${color}`}
            style={{ background: color }}
            onClick={() => {
              onChange({ ...style, colors: { ...style.colors, [selected.id]: color } })
              onPicked?.()
            }}
          />
        ))}
        <label className="print-custom-color">
          {t('customColor')}
          <input
            type="color"
            data-testid="print-custom-color"
            value={style.colors[selected.id]}
            onChange={(event) => onChange({ ...style, colors: { ...style.colors, [selected.id]: event.target.value } })}
          />
        </label>
      </div>
    </>
  )
}

export function PrintDesigner({ style, selectedRegion, pickerAt, onChange, onSelectRegion }: Props) {
  const lang = useLang()
  const selected = PRINT_REGIONS.find((item) => item.id === selectedRegion) ?? null

  useEffect(() => {
    if (!selectedRegion) return
    document.querySelector('[data-testid="print-color-panel"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedRegion])

  return (
    <div className="print-designer" data-testid="print-designer">
      <div className="print-font-grid">
        <label className="field">
          {t('chineseFont')}
          <select
            data-testid="print-cn-font"
            value={style.chineseFont}
            onChange={(event) => onChange({ ...style, chineseFont: event.target.value as ChineseFontId })}
          >
            {CHINESE_FONTS.map((font) => (
              <option key={font.id} value={font.id}>
                {t(font.label)}
              </option>
            ))}
          </select>
        </label>
        <SizeControl
          label={t(lang === 'en' ? 'mainNameSize' : 'chineseSize')}
          testId="print-cn-size"
          value={style.chineseSize}
          onCommit={(chineseSize) => onChange({ ...style, chineseSize })}
        />
        <label className="field">
          {t('englishFont')}
          <select
            data-testid="print-en-font"
            value={style.englishFont}
            onChange={(event) => onChange({ ...style, englishFont: event.target.value as LatinFontId })}
          >
            {LATIN_FONTS.map((font) => (
              <option key={font.id} value={font.id}>
                {font.label}
              </option>
            ))}
          </select>
        </label>
        <SizeControl
          label={t(lang === 'en' ? 'secondaryNameSize' : 'englishSize')}
          testId="print-en-size"
          value={style.englishSize}
          onCommit={(englishSize) => onChange({ ...style, englishSize })}
        />
        <label className="field">
          {t('numberFont')}
          <select
            data-testid="print-num-font"
            value={style.numberFont}
            onChange={(event) => onChange({ ...style, numberFont: event.target.value as LatinFontId })}
          >
            {LATIN_FONTS.map((font) => (
              <option key={font.id} value={font.id}>
                {font.label}
              </option>
            ))}
          </select>
        </label>
        <SizeControl
          label={t('numberSize')}
          testId="print-num-size"
          value={style.numberSize}
          onCommit={(numberSize) => onChange({ ...style, numberSize })}
        />
      </div>

      <div className="action-row print-mode-row">
        <button
          type="button"
          className={`btn ${style.mode === 'bw' ? 'active' : ''}`}
          data-testid="print-mode-bw"
          onClick={() => {
            onSelectRegion(null)
            onChange({ ...style, mode: 'bw' })
          }}
        >
          {t('blackWhite')}
        </button>
        <button
          type="button"
          className={`btn ${style.mode === 'color' ? 'active' : ''}`}
          data-testid="print-mode-color"
          onClick={() => onChange({ ...style, mode: 'color' })}
        >
          {t('colorMode')}
        </button>
        {style.mode === 'color' ? (
          <button
            type="button"
            className="btn"
            data-testid="print-reset-colors"
            onClick={() => onChange({ ...style, colors: { ...DEFAULT_COLOR_COLORS } })}
          >
            {t('resetColors')}
          </button>
        ) : null}
      </div>

      {style.mode === 'color' ? (
        <>
          <div className="print-region-chips" data-testid="print-region-chips">
            {PRINT_REGIONS.map((region) => (
              <button
                key={region.id}
                type="button"
                className={`chip ${selectedRegion === region.id ? 'active' : ''}`}
                data-testid={`print-region-${region.id}`}
                onClick={() => onSelectRegion(region.id)}
              >
                <span className="print-color-dot" style={{ background: style.colors[region.id] }} />
                {t(region.label)}
              </button>
            ))}
          </div>
          {selected ? (
            <div className="print-color-panel" data-testid="print-color-panel">
              <ColorEditor style={style} selected={selected} onChange={onChange} />
            </div>
          ) : (
            <p className="help">{t('printDesignerHelp')}</p>
          )}
          {selected && pickerAt ? (
            <div
              className="print-color-popover"
              data-testid="print-color-popover"
              style={clampPicker(pickerAt)}
              onClick={(event) => event.stopPropagation()}
            >
              <ColorEditor
                style={style}
                selected={selected}
                onChange={onChange}
                onPicked={() => onSelectRegion(selected.id, null)}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

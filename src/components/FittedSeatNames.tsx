import { useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react'
import type { Student } from '../lib/types'
import { studentNames } from '../lib/names'
import { chineseFontStack, latinFontStack, type PrintStyle } from '../lib/printStyle'
import { useLang } from '../i18n'

interface Props {
  student: Student
  showSecondary: boolean
  style: PrintStyle
  selected?: boolean
  onSelectText?: (event: MouseEvent) => void
}

/** Print names for the English UI, fitted to both the width and height of one cell. */
export function FittedSeatNames({ student, showSecondary, style, selected = false, onSelectText }: Props) {
  const lang = useLang()
  const ref = useRef<HTMLDivElement>(null)
  const names = studentNames(student, showSecondary, lang)
  const primarySize = style.chineseSize
  // Keep the secondary name visually smaller, even if the saved font sizes were customised.
  const secondarySize = Math.min(style.englishSize, Math.max(6, Math.floor(style.chineseSize * 0.6)))
  const numberSize = Math.min(style.numberSize, style.chineseSize)
  const chineseFamily = chineseFontStack(style.chineseFont)
  const englishFamily = latinFontStack(style.englishFont)
  const numberFamily = latinFontStack(style.numberFont)
  const family = (which: 'zh' | 'en') => which === 'zh' ? chineseFamily : englishFamily

  const fit = useCallback(() => {
    const inner = ref.current
    const cell = inner?.parentElement
    if (!inner || !cell || !cell.clientWidth || !cell.clientHeight) return
    const css = getComputedStyle(cell)
    const cellRect = cell.getBoundingClientRect()
    const width = cell.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
    const height = cell.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom)

    const fits = (value: number) => {
      inner.style.fontSize = `${primarySize * value}px`
      if (inner.getBoundingClientRect().height > height + 0.25) return false
      const walker = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT)
      let node: Node | null
      while ((node = walker.nextNode())) {
        if (!node.textContent?.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const rect of range.getClientRects()) {
          if (rect.width > width + 0.5) return false
          if (rect.top < cellRect.top || rect.bottom > cellRect.bottom) return false
        }
      }
      return true
    }

    const search = () => {
      if (fits(1)) return 1
      let low = 0.05
      let high = 1
      for (let i = 0; i < 10; i++) {
        const mid = (low + high) / 2
        if (fits(mid)) low = mid
        else high = mid
      }
      return low
    }

    // Prefer shrinking slightly over splitting a word in the middle.
    inner.classList.remove('break-long')
    const whole = search()
    let result = whole
    if (whole * primarySize < 12 && whole < 1) {
      inner.classList.add('break-long')
      const broken = search()
      if (broken > whole * 1.25) result = broken
      else inner.classList.remove('break-long')
    }
    inner.style.fontSize = `${primarySize * result}px`
  }, [primarySize])

  useLayoutEffect(() => {
    fit()
  }, [fit, names.primary, names.secondary, student.seatNumber, secondarySize, numberSize, chineseFamily, englishFamily, numberFamily])

  useEffect(() => {
    const cell = ref.current?.parentElement
    if (!cell) return
    let lastWidth = cell.clientWidth
    let lastHeight = cell.clientHeight
    const observer = new ResizeObserver(() => {
      if (cell.clientWidth === lastWidth && cell.clientHeight === lastHeight) return
      lastWidth = cell.clientWidth
      lastHeight = cell.clientHeight
      fit()
    })
    observer.observe(cell)
    document.fonts?.addEventListener?.('loadingdone', fit)
    window.addEventListener('beforeprint', fit)
    void document.fonts?.ready.then(fit)
    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener?.('loadingdone', fit)
      window.removeEventListener('beforeprint', fit)
    }
  }, [fit, names.primary, names.secondary])

  const attrs = { 'data-print-region': 'text', onClick: onSelectText }
  const selectedClass = selected ? ' print-region-selected' : ''

  return (
    <div className="print-fit" ref={ref} style={{ fontSize: primarySize }}>
      <div
        {...attrs}
        className={`print-fit-primary print-fit-main${selectedClass}`}
        style={{ fontFamily: family(names.primaryLang) }}
      >
        {names.primary}{' '}
        <span className="print-fit-number print-latin" style={{ fontSize: `${numberSize / primarySize}em`, fontFamily: numberFamily }}>
          ({student.seatNumber})
        </span>
      </div>
      {names.secondary ? (
        <div
          {...attrs}
          className={`print-fit-secondary${selectedClass}`}
          style={{ fontSize: `${secondarySize / primarySize}em`, fontFamily: family(names.secondaryLang) }}
        >
          {names.secondary}
        </div>
      ) : null}
    </div>
  )
}

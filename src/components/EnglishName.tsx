import { useLayoutEffect, useRef, useState } from 'react'
import { formatEnglishNameForSeat, type EnglishNameSeatFormat } from '../lib/format'

interface Props {
  name: string
  className?: string
  fontSizePx?: number
  minFontSizePx?: number
  allowShrink?: boolean
  extraWrap?: boolean
  fontFamily?: string
}

export function EnglishName({
  name,
  className,
  fontSizePx = 10,
  minFontSizePx = 8,
  allowShrink = true,
  extraWrap = false,
  fontFamily,
}: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [formatted, setFormatted] = useState<EnglishNameSeatFormat>(() =>
    formatEnglishNameForSeat(name, { maxWidthPx: 999, fontSizePx, minFontSizePx }),
  )

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return

    const apply = () => {
      const width = node.clientWidth || node.parentElement?.clientWidth || 64
      const family = getComputedStyle(node).fontFamily
      setFormatted(
        formatEnglishNameForSeat(name, {
          maxWidthPx: Math.max(24, width - 1),
          fontSizePx,
          minFontSizePx,
          fontFamily: family,
          allowShrink,
          extraWrap,
        }),
      )
    }

    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(node)
    void document.fonts?.ready.then(apply)
    return () => observer.disconnect()
  }, [name, fontSizePx, minFontSizePx, allowShrink, extraWrap, fontFamily])

  if (!formatted.lines.length) return null
  return (
      <div
      ref={ref}
      className={className}
      style={{ fontSize: formatted.fontSizePx, width: '100%', fontFamily }}
    >
      {formatted.lines.map((line, index) => (
        <div key={`${index}-${line}`} className="en-line">
          {line}
        </div>
      ))}
    </div>
  )
}

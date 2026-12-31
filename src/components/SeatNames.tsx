import { useLayoutEffect, useRef } from 'react'
import { EnglishName } from './EnglishName'
import { studentNames } from '../lib/names'
import type { Student } from '../lib/types'
import { useLang } from '../i18n'

function PrimaryName({ name }: { name: string }) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const fit = () => {
      if (!node.clientWidth) return
      node.style.fontSize = '14px'
      node.style.overflowWrap = 'normal'
      let size = 14
      while (size > 9 && node.scrollWidth > node.clientWidth) {
        size -= 0.5
        node.style.fontSize = `${size}px`
      }
      // Only exceptionally long single words need to break across lines.
      if (node.scrollWidth > node.clientWidth) node.style.overflowWrap = 'anywhere'
    }
    fit()
    let width = node.clientWidth
    const observer = new ResizeObserver(() => {
      if (node.clientWidth !== width) {
        width = node.clientWidth
        fit()
      }
    })
    observer.observe(node)
    document.fonts?.addEventListener?.('loadingdone', fit)
    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener?.('loadingdone', fit)
    }
  }, [name])

  return <span ref={ref} className="cn seat-primary-fit">{name}</span>
}

export function SeatNames({ student, showSecondary }: { student: Student; showSecondary: boolean }) {
  const lang = useLang()
  if (lang === 'zh' && student.chineseName?.trim()) {
    return (
      <>
        <span className="cn">{student.chineseName}</span>
        {showSecondary ? <EnglishName name={student.englishName} className="en" fontSizePx={10} minFontSizePx={8} /> : null}
      </>
    )
  }
  const names = studentNames(student, showSecondary, lang)
  return (
    <>
      <PrimaryName name={names.primary} />
      {names.secondary ? <span className="seat-secondary">{names.secondary}</span> : null}
    </>
  )
}

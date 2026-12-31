import { Fragment, type MouseEvent } from 'react'
import { columnGroups, displayRows, isSeatEnabled, seatId } from '../lib/geometry'
import { fitPrintMetrics } from '../lib/printLayout'
import {
  activePrintColors,
  chineseFontStack,
  latinFontStack,
  type PrintRegion,
  type PrintStyle,
} from '../lib/printStyle'
import { EnglishName } from './EnglishName'
import { FittedSeatNames } from './FittedSeatNames'
import { monitorDisplayName } from '../lib/names'
import type { ClassProject, Student } from '../lib/types'
import { t, useLang } from '../i18n'

interface Props {
  project: ClassProject
  style: PrintStyle
  interactive?: boolean
  selectedRegion?: PrintRegion | null
  onSelectRegion?: (region: PrintRegion, point?: { x: number; y: number }) => void
}

function studentMap(students: Student[]): Map<string, Student> {
  return new Map(students.map((student) => [student.id, student]))
}

export function PrintSheet({ project, style, interactive = false, selectedRegion = null, onSelectRegion }: Props) {
  const lang = useLang()
  const names = studentMap(project.students)
  const rows = displayRows(project.layout)
  const groups = columnGroups(project.layout)
  const aisleCount = Math.max(0, groups.length - 1)
  const { seatW, seatH } = fitPrintMetrics(project.layout.rows, project.layout.cols, aisleCount)
  const colors = activePrintColors(style)
  const chineseFamily = chineseFontStack(style.chineseFont)
  const englishFamily = latinFontStack(style.englishFont)
  const numberFamily = latinFontStack(style.numberFont)

  const select = (region: PrintRegion) => (event: MouseEvent) => {
    if (!interactive || style.mode !== 'color') return
    event.stopPropagation()
    onSelectRegion?.(region, { x: event.clientX, y: event.clientY })
  }

  const regionClass = (region: PrintRegion) =>
    interactive && style.mode === 'color' && selectedRegion === region ? 'print-region-selected' : ''

  return (
    <div
      className={`print-sheet landscape lang-${lang} ${interactive ? 'print-sheet-interactive' : ''} ${regionClass('page')}`}
      data-testid="print-sheet"
      data-print-region="page"
      onClick={select('page')}
      style={{
        ['--print-seat-w' as string]: `${seatW}mm`,
        ['--print-seat-h' as string]: `${seatH}mm`,
        ['--print-cn-size' as string]: `${style.chineseSize}px`,
        ['--print-en-size' as string]: `${style.englishSize}px`,
        ['--print-num-size' as string]: `${style.numberSize}px`,
        ['--print-cn-font' as string]: chineseFamily,
        ['--print-en-font' as string]: englishFamily,
        ['--print-num-font' as string]: numberFamily,
        ['--print-page' as string]: colors.page,
        ['--print-cell' as string]: colors.cell,
        ['--print-aisle' as string]: colors.aisle,
        ['--print-teacher' as string]: colors.teacher,
        ['--print-text' as string]: colors.text,
        background: colors.page,
        color: colors.text,
        fontFamily: chineseFamily,
      }}
    >
      <div
        className={`print-title-box ${regionClass('text')}`}
        data-print-region="text"
        onClick={select('text')}
      >
        {t('sheetTitle')}
      </div>
      <div className="print-meta">
        <div className="print-meta-left">
          <span className={`print-meta-label ${regionClass('text')}`} data-print-region="text" onClick={select('text')}>
            {t('sheetClass')}
          </span>
          <span className={`print-meta-value ${regionClass('text')}`} data-print-region="text" onClick={select('text')}>
            {project.className}
          </span>
        </div>
        <div className="print-meta-right">
          <div>
            <span className={`print-meta-label ${regionClass('text')}`} data-print-region="text" onClick={select('text')}>
              {t('sheetMonitor')}
            </span>
            <span className={`print-meta-value ${regionClass('text')}`} data-print-region="text" onClick={select('text')}>
              {monitorDisplayName(project.monitor, project.students, lang) || '—'}
            </span>
          </div>
          <div>
            <span className={`print-meta-label ${regionClass('text')}`} data-print-region="text" onClick={select('text')}>
              {t('sheetViceMonitor')}
            </span>
            <span className={`print-meta-value ${regionClass('text')}`} data-print-region="text" onClick={select('text')}>
              {monitorDisplayName(project.viceMonitor, project.students, lang) || '—'}
            </span>
          </div>
        </div>
      </div>
      <div
        className={`print-podium ${regionClass('teacher')}`}
        data-print-region="teacher"
        onClick={select('teacher')}
      >
        {t('sheetTeacher')}
      </div>
      <div className="print-grid">
        {rows.map((row) => (
          <div className="print-row" key={row}>
            {groups.map((group, groupIndex) => (
              <Fragment key={`${row}-${group.join('-')}`}>
                <div className="print-desk" style={{ flex: group.length }}>
                  {group.map((col) => {
                    const id = seatId(row, col)
                    const enabled = isSeatEnabled(project.layout, row, col)
                    const student = enabled ? names.get(project.assignment[id] ?? '') : undefined
                    return (
                      <div
                        className={`print-cell ${enabled ? '' : 'print-cell-blank'} ${regionClass('cell')}`}
                        key={id}
                        data-print-region="cell"
                        onClick={select('cell')}
                      >
                        {student && (lang === 'en' || !student.chineseName?.trim()) ? (
                          <FittedSeatNames
                            student={student}
                            showSecondary={project.showEnglish}
                            style={style}
                            selected={interactive && style.mode === 'color' && selectedRegion === 'text'}
                            onSelectText={select('text')}
                          />
                        ) : student ? (
                          <>
                            <div className="print-name">
                              <span
                                className={`print-cn ${regionClass('text')}`}
                                data-print-region="text"
                                onClick={select('text')}
                              >
                                {student.chineseName}
                              </span>
                              <span
                                className={`print-latin ${regionClass('text')}`}
                                data-print-region="text"
                                onClick={select('text')}
                              >
                                ({student.seatNumber})
                              </span>
                            </div>
                            {project.showEnglish ? (
                              <div
                                className={`print-en-wrap ${regionClass('text')}`}
                                data-print-region="text"
                                onClick={select('text')}
                              >
                                <EnglishName
                                  name={student.englishName}
                                  className="print-en"
                                  fontSizePx={style.englishSize}
                                  minFontSizePx={Math.max(7, Math.round(style.englishSize * 0.55))}
                                  allowShrink
                                  extraWrap
                                  fontFamily={englishFamily}
                                />
                              </div>
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
                {groupIndex < groups.length - 1 ? (
                  <div
                    className={`print-aisle ${regionClass('aisle')}`}
                    data-print-region="aisle"
                    aria-hidden="true"
                    onClick={select('aisle')}
                  />
                ) : null}
              </Fragment>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

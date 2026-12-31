import { getLang, type Lang } from '../i18n'
import type { Student } from './types'

export interface StudentNames {
  primary: string
  secondary: string
  primaryLang: Lang
  secondaryLang: Lang
}

/** Primary name follows the UI language; the other name is optional and never duplicated as a fallback. */
export function studentNames(student: Student, showSecondary: boolean, lang: Lang = getLang()): StudentNames {
  const chinese = student.chineseName?.trim() ? student.chineseName : ''
  const english = student.englishName?.trim() ? student.englishName : ''
  const preferred = lang === 'en' ? english : chinese
  const other = lang === 'en' ? chinese : english
  const otherLang: Lang = lang === 'en' ? 'zh' : 'en'
  if (!preferred) {
    return {
      primary: other || student.seatNumber || '',
      secondary: '',
      primaryLang: other ? otherLang : lang,
      secondaryLang: lang,
    }
  }
  return {
    primary: preferred,
    secondary: showSecondary && other && (lang !== 'en' || other !== preferred) ? other : '',
    primaryLang: lang,
    secondaryLang: otherLang,
  }
}

/** Compact labels preserve the existing Chinese rendering whenever a Chinese name exists. */
export function localizedStudentName(student: Student, lang: Lang = getLang()): string {
  if (lang === 'zh' && student.chineseName) return student.chineseName
  return studentNames(student, false, lang).primary
}

/** Monitor headings are free text. Translate only an unambiguous match to a student's Chinese name. */
export function monitorDisplayName(value: string, students: Student[], lang: Lang = getLang()): string {
  if (lang !== 'en' || !value.trim()) return value
  const matches = students.filter((student) => student.chineseName && student.chineseName === value.trim())
  const displayed = new Set(matches.map((student) => localizedStudentName(student, lang)))
  return displayed.size === 1 ? [...displayed][0] : value
}

import type { Rule, RuleType } from './types'
import type { MessageKey } from '../i18n'

export interface RuleCategory {
  type: RuleType
  title: MessageKey
}

export const RULE_CATEGORIES: RuleCategory[] = [
  { type: 'prefer_row', title: 'catPreferRow' },
  { type: 'prefer_col', title: 'catPreferCol' },
  { type: 'must_desk_mate', title: 'catDeskMate' },
  { type: 'must_adjacent', title: 'catAdjacent' },
  { type: 'must_not_adjacent', title: 'catNotAdjacent' },
]

export function rulesOfType(rules: Rule[], type: RuleType): Rule[] {
  return rules.filter((rule) => rule.type === type)
}

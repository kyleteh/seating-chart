import type { Rule, RuleType } from './types'

export interface RuleCategory {
  type: RuleType
  title: string
}

export const RULE_CATEGORIES: RuleCategory[] = [
  { type: 'prefer_row', title: '排位范围（前排 / 后排 / 指定排）' },
  { type: 'prefer_col', title: '指定列' },
  { type: 'must_desk_mate', title: '必须同桌' },
  { type: 'must_adjacent', title: '必须相邻' },
  { type: 'must_not_adjacent', title: '禁止相邻' },
]

export function rulesOfType(rules: Rule[], type: RuleType): Rule[] {
  return rules.filter((rule) => rule.type === type)
}

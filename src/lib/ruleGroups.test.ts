import { describe, expect, it } from 'vitest'
import { t } from '../i18n'
import { RULE_CATEGORIES, rulesOfType } from './ruleGroups'
import { createSampleRules } from './sample'

describe('rule categories', () => {
  it('covers every editable engine rule type and groups the sample rules', () => {
    expect(RULE_CATEGORIES.map((item) => item.type)).toEqual([
      'prefer_row',
      'prefer_col',
      'must_desk_mate',
      'must_adjacent',
      'must_not_adjacent',
    ])
    expect(RULE_CATEGORIES.map((item) => t(item.title))).toEqual([
      '排位范围（前排 / 后排 / 指定排）',
      '指定列',
      '必须同桌',
      '必须相邻',
      '禁止相邻',
    ])
    const rules = createSampleRules()
    expect(rulesOfType(rules, 'must_desk_mate')).toHaveLength(1)
    expect(rulesOfType(rules, 'prefer_row')[0]?.id).toBe('rule_row_1')
    expect(rulesOfType(rules, 'fixed_seat')).toHaveLength(0)
  })
})

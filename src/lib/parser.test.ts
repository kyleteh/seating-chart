import { describe, expect, it } from 'vitest'
import { parseRosterText } from './parser'

describe('roster parser', () => {
  it('reads tab, comma and space separated rows', () => {
    const tab = parseRosterText('座号\t中文名\t英文名\n01\t陈予安\tChen Yu An\n02\t林书瑶\tLin Shu Yao')
    expect(tab).toHaveLength(2)
    expect(tab[0]).toMatchObject({ seatNumber: '01', chineseName: '陈予安', englishName: 'Chen Yu An' })

    const csv = parseRosterText('1,周子墨,Zhou Zi Mo')
    expect(csv[0].seatNumber).toBe('01')

    const spaced = parseRosterText('03 黄嘉宁 Huang Jia Ning')
    expect(spaced[0].chineseName).toBe('黄嘉宁')
    expect(spaced[0].englishName).toBe('Huang Jia Ning')
  })
})

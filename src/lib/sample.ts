import { createLayout, PRESETS, seatId } from './geometry'
import type { ClassProject, Rule, Student } from './types'

const SAMPLE_STUDENTS: Array<[string, string, string]> = [
  ['01', '陈予安', 'TAN WEI MING'],
  ['02', '林书瑶', 'LIM JIA HUI'],
  ['03', '周子墨', 'NG EN'],
  ['04', '黄嘉宁', 'LEE YI'],
  ['05', '吴思涵', 'TAN BOON'],
  ['06', '郑雨桐', 'CHONG YI XUAN VALERIE'],
  ['07', '孙浩然', 'WONG KAH HOE NICHOLAS'],
  ['08', '马晓彤', 'OU YANG ZI XUAN'],
  ['09', '朱启明', 'ZHU QI MING'],
  ['10', '胡佳琪', 'NG ZI QIAN'],
  ['11', '郭子轩', 'CHONG YI XUAN'],
  ['12', '何雨萱', 'WONG KAH HOE'],
  ['13', '高明哲', 'GAO MING ZHE'],
  ['14', '罗欣怡', 'LUO XIN YI'],
  ['15', '梁俊杰', 'LIANG JUN JIE'],
  ['16', '宋雅琴', 'SONG YA QIN'],
  ['17', '唐一诺', 'TANG YI NUO'],
  ['18', '许文博', 'XU WEN BO'],
  ['19', '邓诗涵', 'DENG SHI HAN'],
  ['20', '冯宇航', 'FENG YU HANG'],
  ['21', '曹雨泽', 'CAO YU ZE'],
  ['22', '彭佳慧', 'PENG JIA HUI'],
  ['23', '曾子睿', 'ZENG ZI RUI'],
  ['24', '萧婉清', 'XIAO WAN QING'],
  ['25', '蔡明轩', 'CAI MING XUAN'],
  ['26', '潘语嫣', 'PAN YU YAN'],
  ['27', '袁浩宇', 'YUAN HAO YU'],
  ['28', '于心怡', 'YU XIN YI'],
  ['29', '董嘉懿', 'DONG JIA YI'],
  ['30', '余思远', 'YU SI YUAN'],
  ['31', '叶芷晴', 'YE ZHI QING'],
  ['32', '程沐阳', 'CHENG MU YANG'],
  ['33', '苏晚晴', 'SU WAN QING'],
  ['34', '吕承泽', 'LV CHENG ZE'],
  ['35', '丁若溪', 'DING RUO XI'],
  ['36', '任嘉树', 'REN JIA SHU'],
  ['37', '沈安琪', 'SHEN AN QI'],
  ['38', '姚俊熙', 'YAO JUN XI'],
  ['39', '卢雨菲', 'LU YU FEI'],
  ['40', '蒋明辉', 'JIANG MING HUI'],
]

export function createId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`
}

export function todayIsoDate(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

const LEGACY_SAMPLE_ENGLISH: Record<string, string> = {
  '01': 'Chen Yu An',
  '02': 'Lin Shu Yao',
  '03': 'Zhou Zi Mo',
  '04': 'Huang Jia Ning',
  '05': 'Wu Si Han',
  '06': 'Zheng Yu Tong',
  '07': 'Sun Hao Ran',
  '08': 'Ma Xiao Tong',
  '09': 'Zhu Qi Ming',
  '10': 'Hu Jia Qi',
  '11': 'Guo Zi Xuan',
  '12': 'He Yu Xuan',
  '13': 'Gao Ming Zhe',
  '14': 'Luo Xin Yi',
  '15': 'Liang Jun Jie',
  '16': 'Song Ya Qin',
  '17': 'Tang Yi Nuo',
  '18': 'Xu Wen Bo',
  '19': 'Deng Shi Han',
  '20': 'Feng Yu Hang',
  '21': 'Cao Yu Ze',
  '22': 'Peng Jia Hui',
  '23': 'Zeng Zi Rui',
  '24': 'Xiao Wan Qing',
  '25': 'Cai Ming Xuan',
  '26': 'Pan Yu Yan',
  '27': 'Yuan Hao Yu',
  '28': 'Yu Xin Yi',
  '29': 'Dong Jia Yi',
  '30': 'Yu Si Yuan',
  '31': 'Ye Zhi Qing',
  '32': 'Cheng Mu Yang',
  '33': 'Su Wan Qing',
  '34': 'Lv Cheng Ze',
  '35': 'Ding Ruo Xi',
  '36': 'Ren Jia Shu',
  '37': 'Shen An Qi',
  '38': 'Yao Jun Xi',
  '39': 'Lu Yu Fei',
  '40': 'Jiang Ming Hui',
}

export function createSampleStudents(): Student[] {
  return SAMPLE_STUDENTS.map(([seatNumber, chineseName, englishName]) => ({
    id: `stu_${seatNumber}`,
    seatNumber,
    chineseName,
    englishName,
  }))
}

export function migrateSampleEnglishNames<T extends { id: string; students: Student[] }>(project: T): T {
  if (project.id !== 'class_sample_jia') return project
  const modern = new Map(createSampleStudents().map((student) => [student.seatNumber, student]))
  let changed = false
  const students = project.students.map((student) => {
    const sample = modern.get(student.seatNumber)
    const legacy = LEGACY_SAMPLE_ENGLISH[student.seatNumber]
    if (
      sample &&
      student.chineseName === sample.chineseName &&
      (student.englishName === legacy || (student.seatNumber === '09' && student.englishName === 'TEH KAI YAW'))
    ) {
      changed = true
      return { ...student, englishName: sample.englishName }
    }
    return student
  })
  return changed ? { ...project, students } : project
}

export function createSampleRules(): Rule[] {
  return [
    {
      id: 'rule_desk_1',
      type: 'must_desk_mate',
      studentIds: ['stu_02', 'stu_03'],
    },
    {
      id: 'rule_not_1',
      type: 'must_not_adjacent',
      studentIds: ['stu_15', 'stu_16'],
      notAdjacentScope: 'both',
      includeDiagonal: false,
    },
    {
      id: 'rule_row_1',
      type: 'prefer_row',
      studentIds: ['stu_06'],
      rows: [1, 2],
    },
    {
      id: 'rule_col_1',
      type: 'prefer_col',
      studentIds: ['stu_07'],
      cols: [1],
    },
    {
      id: 'rule_adj_1',
      type: 'must_adjacent',
      studentIds: ['stu_11', 'stu_12'],
      adjacentScope: 'both',
    },
  ]
}

export function sequentialAssignment(students: Student[], rows: number, cols: number): Record<string, string | null> {
  const assignment: Record<string, string | null> = {}
  let index = 0
  for (let row = 1; row <= rows; row += 1) {
    for (let col = 1; col <= cols; col += 1) {
      assignment[seatId(row, col)] = students[index]?.id ?? null
      index += 1
    }
  }
  return assignment
}

export function migrateSampleLayout<T extends { id: string; students: Student[]; layout: ClassProject['layout']; assignment: ClassProject['assignment'] }>(
  project: T,
): T {
  if (project.id !== 'class_sample_jia' || project.students.length !== 40) return project
  if (project.layout.rows !== 6 || project.layout.cols !== 8) return project
  const row6Occupied = Array.from({ length: 8 }, (_, index) => project.assignment[seatId(6, index + 1)]).some(Boolean)
  if (row6Occupied) return project
  const layout = createLayout(5, 8, [...PRESETS[0].aislesAfterCol], project.layout.enabled)
  const assignment: Record<string, string | null> = {}
  for (let row = 1; row <= 5; row += 1) {
    for (let col = 1; col <= 8; col += 1) {
      assignment[seatId(row, col)] = project.assignment[seatId(row, col)] ?? null
    }
  }
  return { ...project, layout, assignment }
}

export function createSampleClass(): ClassProject {
  const students = createSampleStudents()
  const preset = PRESETS[0]
  const layout = createLayout(5, preset.cols, [...preset.aislesAfterCol])
  return {
    id: 'class_sample_jia',
    className: '高一甲班',
    monitor: '陈予安',
    viceMonitor: '林书瑶',
    printDate: todayIsoDate(),
    students,
    layout,
    rules: createSampleRules(),
    assignment: sequentialAssignment(students, layout.rows, layout.cols),
    lockedSeatIds: [],
    showEnglish: true,
    snapshots: [],
    avoidPreviousDeskMate: false,
    avoidPreviousSeat: false,
    activeSnapshotId: null,
  }
}

export function createEmptyClass(name = '新班级'): ClassProject {
  const preset = PRESETS[0]
  const layout = createLayout(preset.rows, preset.cols, [...preset.aislesAfterCol])
  return {
    id: createId('class'),
    className: name,
    monitor: '',
    viceMonitor: '',
    printDate: todayIsoDate(),
    students: [],
    layout,
    rules: [],
    assignment: sequentialAssignment([], layout.rows, layout.cols),
    lockedSeatIds: [],
    showEnglish: true,
    snapshots: [],
    avoidPreviousDeskMate: false,
    avoidPreviousSeat: false,
    activeSnapshotId: null,
  }
}

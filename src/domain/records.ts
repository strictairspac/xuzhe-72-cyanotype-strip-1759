import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {key: 'seconds', label: '试条曝光时间', type: 'number', unit: '秒', min: 1, max: 7200, step: 1},
  {key: 'light', label: '亮部相对密度', type: 'number', min: 0, max: 3, step: 0.01},
  {key: 'mid', label: '中调相对密度', type: 'number', min: 0, max: 3, step: 0.01},
  {key: 'dark', label: '深蓝相对密度', type: 'number', min: 0, max: 3, step: 0.01},
  {key: 'quality', label: '扫描有效性', type: 'select', options: ['有效', '重扫']},
]

export const seedRecords: Item[] = [
  {id: 'C030', name: '试条 · 30 秒', group: '短曝端', values: {seconds: 30, light: 0.02, mid: 0.13, dark: 0.44, quality: '有效'}, note: '叶缘及纸白区分良好，叶脉近浅灰。'},
  {id: 'C045', name: '试条 · 45 秒', group: '短曝端', values: {seconds: 45, light: 0.04, mid: 0.28, dark: 0.63, quality: '有效'}, note: '深蓝样仍看得出纸纤维。'},
  {id: 'C060', name: '试条 · 60 秒', group: '短曝端', values: {seconds: 60, light: 0.06, mid: 0.49, dark: 0.86, quality: '有效'}, note: '叶脉开始成形，记录中调读数。'},
  {id: 'C075', name: '试条 · 75 秒', group: '叶片中段', values: {seconds: 75, light: 0.08, mid: 0.64, dark: 0.97, quality: '有效'}, note: '原片叶脉附近的局部反光轻微。'},
  {id: 'C090', name: '试条 · 90 秒', group: '叶片中段', values: {seconds: 90, light: 0.12, mid: 0.61, dark: 1.09, quality: '有效'}, note: '原始中调读数稍低，需检查它如何影响配对。'},
  {id: 'C105', name: '试条 · 105 秒', group: '叶片中段', values: {seconds: 105, light: 0.16, mid: 0.83, dark: 1.17, quality: '有效'}, note: '亮部青灰更显，深色区域连续。'},
  {id: 'C120', name: '试条 · 120 秒', group: '长曝端', values: {seconds: 120, light: 0.20, mid: 0.90, dark: 1.22, quality: '有效'}, note: '留作深蓝偏好档比对。'},
  {id: 'C150', name: '试条 · 150 秒', group: '长曝端', values: {seconds: 150, light: 0.31, mid: 1.04, dark: 1.27, quality: '有效'}, note: '亮部泛蓝，保留为长曝区曲线端点。'},
]

import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  {key: 'lightCeil', label: '亮部最大密度', type: 'number', min: 0, max: 3, step: 0.01},
  {key: 'midFloor', label: '中调最小密度', type: 'number', min: 0, max: 3, step: 0.01},
  {key: 'midCeil', label: '中调最大密度', type: 'number', min: 0, max: 3, step: 0.01},
  {key: 'darkFloor', label: '深蓝最小密度', type: 'number', min: 0, max: 3, step: 0.01},
]

export const scenarios: Scenario[] = [
  {name: '原片常规档', description: '保留亮部留白，给叶脉中调和深蓝样留出适当密度。', values: {lightCeil: 0.15, midFloor: 0.55, midCeil: 0.8, darkFloor: 1}},
  {name: '纸白优先', description: '画面留白加严，同时仍需达到深蓝目标，检查两项是否冲突。', values: {lightCeil: 0.09, midFloor: 0.5, midCeil: 0.65, darkFloor: 1.06}},
  {name: '深蓝样片', description: '缩小留白区域，换用较深的投影布景样片预期。', values: {lightCeil: 0.24, midFloor: 0.76, midCeil: 0.99, darkFloor: 1.17}},
]

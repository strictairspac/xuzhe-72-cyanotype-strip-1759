import type { Item, Parameters, PlotLayout, Result } from '../core/types'
import { firstAtLeast, lastAtMost, nondecreasing, type Point } from './curve'

const keys = ['light', 'mid', 'dark'] as const
const labels = {light: '亮部', mid: '中调', dark: '深蓝'}
const number = (value: string | number | undefined, fallback: number, min: number, max: number) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback
}
const secondsLabel = (value: number | undefined) => value === undefined ? '未达到' : `${value.toFixed(1)} 秒`

function diagram(fits: Record<typeof keys[number], Point[]>, first: number, last: number, low: number, high: number): PlotLayout {
  const width = 360
  const height = 150
  const padding = 15
  const maxDensity = Math.max(1, ...fits.dark.map(point => point.value), ...fits.mid.map(point => point.value), ...fits.light.map(point => point.value))
  const x = (value: number) => padding + (value - first) / (last - first) * (width - 2 * padding)
  const y = (value: number) => height - padding - value / maxDensity * (height - 2 * padding)
  return {
    width, height,
    blocks: low < high ? [{x: x(low), y: padding, width: x(high) - x(low), height: height - 2 * padding, tone: 'good', label: '曝光窗口'}] : [],
    paths: keys.map((key, index) => ({tone: (['warn', 'neutral', 'good'] as const)[index], points: fits[key].map(point => [x(point.seconds), y(point.value)])})),
  }
}

export function evaluate(items: Item[], parameters: Parameters): Result {
  const bright = number(parameters.lightCeil, 0.15, 0, 3)
  const midMin = number(parameters.midFloor, 0.55, 0, 3)
  const midMax = number(parameters.midCeil, 0.8, 0, 3)
  const dark = number(parameters.darkFloor, 1, 0, 3)
  const usable = items.filter(item => item.values.quality === '有效')
  const buckets = new Map<number, Item[]>()
  for (const item of usable) {
    const seconds = number(item.values.seconds, 1, 1, 7200)
    const batch = buckets.get(seconds) ?? []
    batch.push(item)
    buckets.set(seconds, batch)
  }
  const at = [...buckets.keys()].sort((a, b) => a - b)
  const fits = Object.fromEntries(keys.map(key => [key, nondecreasing(at.map(seconds => {
    const entries = buckets.get(seconds)!
    return {seconds, value: entries.reduce((sum, item) => sum + number(item.values[key], 0, 0, 3), 0) / entries.length, weight: entries.length}
  }))])) as Record<typeof keys[number], Point[]>
  const lightUntil = lastAtMost(fits.light, bright)
  const midFrom = firstAtLeast(fits.mid, midMin)
  const midUntil = lastAtMost(fits.mid, midMax)
  const darkFrom = firstAtLeast(fits.dark, dark)
  const missing = [lightUntil, midFrom, midUntil, darkFrom].some(value => value === undefined)
  const low = missing ? Infinity : Math.max(midFrom!, darkFrom!)
  const high = missing ? -Infinity : Math.min(lightUntil!, midUntil!)
  const lowSecond = Math.ceil(low - 1e-8)
  const highSecond = Math.floor(high + 1e-8)
  const canUse = at.length >= 2 && midMin <= midMax && lowSecond <= highSecond
  const chosen = canUse ? Math.round((lowSecond + highSecond) / 2) : undefined
  const darkConflict = darkFrom !== undefined && lightUntil !== undefined && darkFrom > lightUntil
  const headline = at.length < 2 ? '至少需要两个不同的有效曝光档'
    : midMin > midMax ? '请校对中调密度的上下限'
    : chosen !== undefined ? `建议曝光 ${chosen} 秒`
    : darkConflict ? '亮部与深蓝暂无共同曝光'
    : low <= high ? '共同窗口内没有整秒曝光档'
    : '当前试条暂无共同曝光'
  return {
    headline,
    summary: `共有 ${at.length} 个不同曝光档，${items.length - usable.length} 条待重扫。只在实测区间内反查，先用推荐档做印样复核。`,
    metrics: [
      {label: '亮部最迟', value: secondsLabel(lightUntil), detail: `相对密度最多 ${bright.toFixed(2)}`},
      {label: '深蓝最早', value: secondsLabel(darkFrom), detail: `相对密度至少 ${dark.toFixed(2)}`},
      {label: '中调范围', value: `${secondsLabel(midFrom)} – ${secondsLabel(midUntil)}`, detail: `密度 ${midMin.toFixed(2)}–${midMax.toFixed(2)}`},
      {label: '共同窗口', value: at.length >= 2 && midMin <= midMax && low <= high ? `${low.toFixed(1)}–${high.toFixed(1)} 秒` : '无', detail: '按亮、中、深三个区域同时达标判定'},
    ],
    findings: [
      ...at.map((seconds, index) => {
        const entries = buckets.get(seconds)!
        const passed = seconds >= low && seconds <= high && midMin <= midMax
        return {id: String(seconds), title: `${seconds} 秒试条`, detail: keys.map(key => `${labels[key]} ${fits[key][index].value.toFixed(3)}`).join(' · ') + `。合并 ${entries.length} 条读数。`, value: passed ? '档位达标' : '档位条件不足', tone: passed ? 'good' as const : 'warn' as const}
      }),
      ...items.filter(item => item.values.quality !== '有效').map(item => ({id: item.id, title: item.name, detail: '本次重扫标记已排除，不参与拟合。', value: '待重扫', tone: 'neutral' as const})),
    ],
    plot: {
      title: '曝光曲线与逐档深蓝密度',
      unit: '相对密度',
      variant: 'line',
      marks: fits.dark.map(point => ({label: `${point.seconds} 秒`, value: Number(point.value.toFixed(3)), limit: dark})),
      ...(at.length >= 2 ? {layout: diagram(fits, at[0], at[at.length - 1], low, high)} : {}),
    },
  }
}

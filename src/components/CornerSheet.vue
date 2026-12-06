<script setup lang="ts">
import { computed } from 'vue'
import type { CornerId, CutOrientation, HalfSide } from '../domain/retention'
import { CORNERS } from '../domain/retention'

const props = withDefaults(defineProps<{
  corners?: CornerId[]
  orientation?: CutOrientation
  activeSide?: HalfSide
  caption?: string
}>(), {
  corners: () => ['TL', 'TR', 'BL', 'BR'] as CornerId[],
  orientation: undefined,
  activeSide: undefined,
  caption: '',
})

const sheet = { x: 24, y: 26, w: 232, h: 150 }
const spots: Record<CornerId, { x: number; y: number; lx: number; ly: number; anchor: 'start' | 'end' }> = {
  TL: { x: 46, y: 48, lx: 24, ly: 18, anchor: 'start' },
  TR: { x: 234, y: 48, lx: 256, ly: 18, anchor: 'end' },
  BL: { x: 46, y: 154, lx: 24, ly: 194, anchor: 'start' },
  BR: { x: 234, y: 154, lx: 256, ly: 194, anchor: 'end' },
}
const cornerIds: CornerId[] = ['TL', 'TR', 'BL', 'BR']

const cutLine = computed(() => {
  if (props.orientation === 'vertical') {
    const x = sheet.x + sheet.w / 2
    return { x1: x, y1: sheet.y, x2: x, y2: sheet.y + sheet.h, labelX: x + 6, labelY: sheet.y + 14, text: '竖裁线' }
  }
  if (props.orientation === 'horizontal') {
    const y = sheet.y + sheet.h / 2
    return { x1: sheet.x, y1: y, x2: sheet.x + sheet.w, y2: y, labelX: sheet.x + 8, labelY: y - 5, text: '横裁线' }
  }
  return undefined
})

const activeRegion = computed(() => {
  if (!props.orientation || !props.activeSide) return undefined
  const { x, y, w, h } = sheet
  const midX = x + w / 2
  const midY = y + h / 2
  switch (props.activeSide) {
    case 'left': return { x, y, w: w / 2, h }
    case 'right': return { x: midX, y, w: w / 2, h }
    case 'top': return { x, y, w, h: h / 2 }
    case 'bottom': return { x, y: midY, w, h: h / 2 }
    default: return undefined
  }
})

function present(corner: CornerId) {
  return props.corners.includes(corner)
}
</script>

<template>
  <figure class="corner-sheet">
    <svg viewBox="0 0 280 200" role="img" :aria-label="`蓝晒原样四角示意图：${corners.map(c => CORNERS[c].label).join('、')}${orientation ? '，含裁线' : ''}`">
      <defs>
        <pattern id="retention-paper-grain" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="2.5" cy="3.5" r="0.7" fill="#f4ead2" opacity="0.16" />
          <circle cx="9" cy="10" r="0.55" fill="#f4ead2" opacity="0.12" />
          <circle cx="12" cy="2" r="0.45" fill="#0d2c49" opacity="0.18" />
        </pattern>
      </defs>

      <!-- 纸幅 -->
      <rect :x="sheet.x" :y="sheet.y" :width="sheet.w" :height="sheet.h" rx="3"
        fill="#2c5b88" stroke="#1d3f61" stroke-width="1.5" />
      <rect :x="sheet.x" :y="sheet.y" :width="sheet.w" :height="sheet.h" rx="3"
        fill="url(#retention-paper-grain)" />

      <!-- 外借/留存侧高亮 -->
      <rect v-if="activeRegion" :x="activeRegion.x" :y="activeRegion.y" :width="activeRegion.w" :height="activeRegion.h"
        fill="#e8d3a2" opacity="0.2" />

      <!-- 裁线 -->
      <line v-if="cutLine" :x1="cutLine.x1" :y1="cutLine.y1" :x2="cutLine.x2" :y2="cutLine.y2"
        stroke="#f2e6c8" stroke-width="1.6" stroke-dasharray="6 5" />
      <text v-if="cutLine" :x="cutLine.labelX" :y="cutLine.labelY" class="cut-label">{{ cutLine.text }}</text>

      <!-- 四角斑：本件所有为实斑，不在本件的为虚位 -->
      <g v-for="corner in cornerIds" :key="corner">
        <circle v-if="present(corner)" :cx="spots[corner].x" :cy="spots[corner].y" r="10"
          fill="#e7d7b2" stroke="#b99a63" stroke-width="1.4" />
        <circle v-if="present(corner)" :cx="spots[corner].x - 2.5" :cy="spots[corner].y - 2.5" r="2.4"
          fill="#c9b184" opacity="0.8" />
        <circle v-else :cx="spots[corner].x" :cy="spots[corner].y" r="10"
          fill="none" stroke="#f2e6c8" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.45" />
        <text :x="spots[corner].lx" :y="spots[corner].ly" :text-anchor="spots[corner].anchor" class="corner-label">
          {{ CORNERS[corner].short }}斑
        </text>
      </g>
    </svg>
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
</template>

<style scoped>
.corner-sheet { margin: 0; }
.corner-sheet svg { display: block; width: 100%; height: auto; max-width: 340px; margin: 0 auto; }
.corner-label { fill: var(--muted); font-size: 11px; font-weight: 600; font-family: var(--heading); }
.cut-label { fill: #cbb98f; font-size: 10px; font-family: var(--code); }
figcaption { text-align: center; font-size: 12px; color: var(--muted); margin-top: 2px; }
</style>

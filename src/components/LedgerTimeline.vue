<script setup lang="ts">
import { computed } from 'vue'
import { EVENT_TYPE_LABEL } from '../domain/retention'
import type { LedgerEvent } from '../domain/retention'
import { rowTime } from '../core/workspace'

const props = defineProps<{ events: LedgerEvent[]; limit?: number }>()
const rows = computed(() => [...props.events].reverse().slice(0, props.limit ?? 60))
</script>

<template>
  <section class="panel timeline-panel">
    <div class="actions">
      <h2>留样事件簿</h2>
      <StatusPill tone="neutral">{{ events.length }} 条留痕</StatusPill>
    </div>
    <ol class="timeline">
      <li v-for="event in rows" :key="event.id" :class="`t-${event.type}`">
        <span class="timeline-dot" aria-hidden="true" />
        <div class="timeline-body">
          <div class="timeline-meta">
            <StatusPill :tone="event.type === 'claim_rejected' || event.type === 'action_blocked' || event.type === 'dispatch_interrupted' ? 'warn' : 'good'">
              {{ EVENT_TYPE_LABEL[event.type] }}
            </StatusPill>
            <small class="mono">{{ rowTime(event.at) }}</small>
          </div>
          <p>{{ event.message }}</p>
        </div>
      </li>
      <li v-if="!rows.length" class="timeline-empty">暂无事件。</li>
    </ol>
  </section>
</template>

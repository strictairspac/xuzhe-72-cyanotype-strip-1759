<script setup lang="ts">
import { computed } from 'vue'
import type { ScopeView } from '../domain/retention'

const props = defineProps<{ scope: ScopeView }>()
const tone = computed<'room' | 'borrower'>(() => props.scope.roleLabel.includes('留存') ? 'room' : 'borrower')
</script>

<template>
  <article class="scope-card" :class="tone">
    <header class="scope-head">
      <h4>{{ scope.title }}</h4>
      <StatusPill :tone="tone === 'room' ? 'good' : 'warn'">{{ scope.roleLabel }}</StatusPill>
    </header>
    <p class="scope-corner">{{ scope.cornerText }}</p>
    <ul class="scope-list can">
      <li v-for="(item, index) in scope.can" :key="`can-${index}`">{{ item }}</li>
    </ul>
    <ul class="scope-list cannot">
      <li v-for="(item, index) in scope.cannot" :key="`cannot-${index}`">{{ item }}</li>
    </ul>
  </article>
</template>

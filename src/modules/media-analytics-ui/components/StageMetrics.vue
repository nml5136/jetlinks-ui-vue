<template>
  <a-table
    row-key="stage"
    :data-source="stages"
    :pagination="false"
    size="small"
    :scroll="{ x: 540 }"
  >
    <a-table-column
      :title="tr('处理阶段')"
      :width="190"
    >
      <template #default="{ record }">{{ term(record.stage) }}</template>
    </a-table-column>
    <a-table-column
      :title="tr('调用次数')"
      data-index="calls"
      align="right"
    />
    <a-table-column
      v-for="field in fields"
      :key="field.key"
      :title="field.title + ' (ms)'"
      align="right"
    >
      <template #default="{ record }">{{ ms(record[field.key]) }}</template>
    </a-table-column>
  </a-table>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Metrics } from '../api/types'
import { term, numeric, tr } from '../format'
const props = defineProps<{ metrics: Metrics }>()
const fields = computed(() => [
  { title: tr('平均'), key: 'mean_us' },
  { title: 'P95', key: 'p95_us' },
  { title: 'P99', key: 'p99_us' },
  { title: tr('最大'), key: 'max_us' }
])
const stages = computed(() =>
  Object.entries(props.metrics.analysis.timing || {}).map(([stage, v]) => ({ stage, ...v }))
)
const ms = (v?: number) => (v == null ? '—' : numeric(v / 1000))
</script>

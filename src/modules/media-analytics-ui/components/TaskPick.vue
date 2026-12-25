<template>
  <a-select
    :value="state.task || undefined"
    :placeholder="tr('选择分析任务')"
    show-search
    option-filter-prop="label"
    :options="items"
    :aria-label="tr('选择分析任务')"
    class="va-picker"
    @change="(value) => routeTo(state.tab, String(value))"
  />
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useWorkspace } from '../workspace'
import { tr } from '../format'
const { state, routeTo } = useWorkspace()
const items = computed(() => state.graphs.map((x) => ({ label: x.graph + ' · r' + x.revision, value: x.graph })))
</script>

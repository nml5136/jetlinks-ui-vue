<template>
  <details
    class="va-raw"
    :open="open"
  >
    <summary>{{ title || tr('数据详情') }}</summary>
    <pre>{{ pretty(value) }}</pre>
  </details>
</template>
<script setup lang="ts">
import { pretty, tr } from '../format'
defineProps<{ value: unknown; title?: string; open?: boolean }>()
</script>

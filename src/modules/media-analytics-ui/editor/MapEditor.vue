<template>
  <div>
    <div class="va-tools">
      <b>{{ title }}</b>
      <a-button
        type="link"
        size="small"
        @click="add"
      >
        <PlusOutlined />
        {{ tr('添加') }}
      </a-button>
    </div>
    <div
      v-for="([key, current], i) in rows"
      :key="i"
      class="va-row"
      style="margin-bottom: 8px"
    >
      <a-input
        :value="key"
        style="width: 30%"
        :placeholder="keyName"
        :aria-label="keyName"
        @update:value="(s) => set(i, String(s), current)"
      />
      <a-select
        v-if="choices"
        class="va-flex"
        :options="choices"
        :value="String(current)"
        :aria-label="valueName"
        @change="(v) => set(i, key, String(v))"
      />
      <a-input-number
        v-else-if="numeric"
        class="va-flex"
        :value="Number(current)"
        :aria-label="valueName"
        @change="(v) => set(i, key, Number(v))"
      />
      <a-input
        v-else
        class="va-flex"
        :value="String(current)"
        :placeholder="valueName"
        :aria-label="valueName"
        @update:value="(v) => set(i, key, String(v))"
      />
      <a-button
        type="text"
        danger
        size="small"
        :aria-label="tr('删除')"
        @click="remove(i)"
      >
        <DeleteOutlined />
      </a-button>
    </div>
  </div>
</template>
<script setup lang="ts" generic="V extends string | number">
import { computed } from 'vue'
import { message } from 'ant-design-vue'
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons-vue'
import { tr } from '../format'
import { unique } from './graph'
const props = defineProps<{
  title: string
  value?: Record<string, V>
  keyName: string
  valueName: string
  choices?: { label: string; value: string }[]
  numeric?: boolean
}>()
const emit = defineEmits<{ 'update:value': [v: Record<string, V>] }>()
const rows = computed(() => Object.entries(props.value || {}) as [string, V][])
function add() {
  const key = unique(
    rows.value.map(([id]) => ({ id })),
    'key'
  )
  emit('update:value', { ...props.value, [key]: (props.numeric ? 0 : props.choices?.[0].value || '') as V })
}
function remove(i: number) {
  emit('update:value', Object.fromEntries(rows.value.filter((_, j) => j !== i)))
}
function set(i: number, k: string, v: string | number) {
  if (rows.value.some(([key], j) => key === k && j !== i)) {
    message.warning(tr('标识重复'))
    return
  }
  const next = rows.value.slice()
  next[i] = [k, v as V]
  emit('update:value', Object.fromEntries(next))
}
</script>

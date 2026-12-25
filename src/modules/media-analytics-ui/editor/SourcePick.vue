<template>
  <a-select
    :value="value || undefined"
    allow-clear
    show-search
    option-filter-prop="label"
    :placeholder="tr('选择视频通道或样本')"
    :aria-label="tr('选择视频源')"
    style="width: 100%"
    :options="options"
    @change="(v) => emit('update:value', v ? String(v) : '')"
  >
    <template #option="{ label, value: source }">
      <div>
        <component :is="inputs.find((s) => s.value === source)?.sample ? FilePlayIcon : VideoCameraOutlined" />
        {{ label }}
      </div>
    </template>
    <template #notFoundContent>{{ tr('没有可用映射，请检查通道和分析源配置') }}</template>
  </a-select>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { PlaySquareOutlined as FilePlayIcon, VideoCameraOutlined } from '@ant-design/icons-vue'
import { useWorkspace } from '../workspace'
import { tr } from '../format'
defineProps<{ value?: string }>()
const emit = defineEmits<{ 'update:value': [value: string] }>()
const { inputs } = useWorkspace()
const options = computed(() =>
  inputs.value.map((i) => ({ label: (i.sample ? tr('样本') : tr('摄像机')) + ' · ' + i.label, value: i.value }))
)
</script>

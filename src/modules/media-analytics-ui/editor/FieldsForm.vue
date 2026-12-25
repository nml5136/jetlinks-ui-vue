<template>
  <div class="va-form">
    <div
      v-for="f in fields"
      :key="f.name"
      class="va-field"
      :class="{ 'va-full': f.shape || f.complex }"
    >
      <span>
        {{ f.label }}
        <span
          v-if="required?.includes(f.name)"
          class="va-error"
        >
          *
        </span>
        <span
          v-if="f.schema.unit"
          class="va-muted"
        >
          ({{ f.schema.unit }})
        </span>
      </span>
      <a-select
        v-if="options?.[f.name] || f.options.length"
        :aria-label="f.label"
        :options="options?.[f.name] || f.options"
        :mode="f.multiple ? 'multiple' : undefined"
        show-search
        option-filter-prop="label"
        allow-clear
        :value="selection(values[f.name] ?? f.schema.default)"
        @change="(v) => set(f.name, v)"
      />
      <DrawPlane
        v-else-if="f.shape"
        :image="image"
        :kind="f.shape"
        :model-value="values[f.name] ?? f.schema.default"
        @update:model-value="(v) => set(f.name, v)"
      />
      <a-input-number
        v-else-if="['integer', 'number'].includes(f.schema.type || '')"
        :min="f.schema.minimum"
        :max="f.schema.maximum"
        :precision="f.schema.type === 'integer' ? 0 : undefined"
        :aria-label="f.label"
        :value="numberValue(values[f.name] ?? f.schema.default)"
        @change="(v) => set(f.name, v ?? undefined)"
      />
      <a-switch
        v-else-if="f.schema.type === 'boolean'"
        :aria-label="f.label"
        :checked="!!(values[f.name] ?? f.schema.default)"
        @change="(v) => set(f.name, v)"
      />
      <a-select
        v-else-if="f.multiple"
        mode="tags"
        :aria-label="f.label"
        :token-separators="[',', '，']"
        :value="selection(values[f.name] ?? f.schema.default) || []"
        @change="(v) => set(f.name, v)"
      />
      <JsonInput
        v-else-if="f.complex"
        :label="f.label"
        :value="values[f.name] ?? f.schema.default"
        @update:value="(v) => set(f.name, v)"
      />
      <a-input
        v-else
        :aria-label="f.label"
        :value="String(values[f.name] ?? f.schema.default ?? '')"
        @update:value="(v) => set(f.name, v)"
      />
      <small
        v-if="f.schema.description"
        class="va-muted"
      >
        {{ f.schema.description }}
      </small>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Parameters, Fields } from '../api/types'
import { tr, term } from '../format'
import DrawPlane from './DrawPlane.vue'
import JsonInput from './JsonInput.vue'
const props = defineProps<{
  definitions: Parameters
  values: Fields
  required?: string[]
  image?: string
  options?: Record<string, { label: string; value: string }[]>
}>()
const emit = defineEmits<{ 'update:values': [values: Fields] }>()
const labels: Record<string, string> = {
  timeout_us: '批处理超时（μs）',
  queue: '队列深度',
  latency_ms: '接收延迟（ms）',
  surface: '像素格式',
  pre_sec: '事前录像（秒）',
  post_sec: '事后录像（秒）',
  budget_mb: '内存预算（MB）',
  instruction: '提示内容',
  provider: '提供方标识',
  triggers: '触发条件',
  min_score: '最低置信度',
  max_score: '最高置信度',
  sample_rate: '抽样率',
  before_frames: '前置帧数',
  after_frames: '后置帧数',
  spacing_ms: '帧间隔（ms）',
  cooldown_ms: '冷却时间（ms）',
  max_per_minute: '每分钟上限',
  manifest_sha: '清单摘要',
  split: '用途',
  samples: '样本数',
  license_ref: '许可依据',
  group: '分组',
  ports: '关联端口',
  mode: '模式',
  window_ms: '时间窗口（ms）',
  lateness_ms: '容许迟到（ms）',
  code: '业务编码',
  zone: '监控区域',
  line: '警戒线',
  exclude: '排除区域',
  anchor: '定位点',
  score: '置信度',
  min_height: '最小高度占比',
  model: '模型节点',
  pose: '姿态节点',
  labels: '类别',
  label: '目标类别',
  point: '点位',
  text: '文本',
  states: '状态值',
  hits: '命中次数',
  hold_ms: '持续时间（ms）',
  unit: '单位',
  angle: '角度',
  metric: '指标',
  relation: '比较方式',
  threshold: '阈值',
  max_age_ms: '最大样本年龄（ms）',
  max_interval_ms: '最大间隔（ms）',
  at_least: '最少数量',
  at_most: '最多数量',
  direction: '方向',
  fraction: '占用比例',
  distance: '距离',
  action: '动作',
  timeout_ms: '超时（ms）',
  reasons: '原因'
}
const numberValue = (value: unknown) => (typeof value === 'number' ? value : undefined)
const selection = (v: unknown) =>
  Array.isArray(v) ? v.map(String) : typeof v === 'number' || typeof v === 'string' ? v : undefined
const fields = computed(() =>
  Object.entries(props.definitions).map(([name, original]) => {
    const schema = { ...original, ...original.anyOf?.find((v) => v.type !== 'null') }
    const type = schema.type
    const shape =
      type === 'polygon' || type === 'line' || type === 'box'
        ? type
        : type === 'array' && schema.items?.type === 'array' && schema.items?.maxItems === 2
        ? schema.maxItems === 2
          ? 'line'
          : 'polygon'
        : undefined
    const title = labels[name] ? tr(labels[name]) : schema.title || name
    const multiple = type === 'strings' || (type === 'array' && schema.items?.type === 'string')
    const list = schema.enum || schema.items?.enum || schema.choices || []
    return {
      name,
      schema,
      shape: shape as 'line' | 'polygon' | 'box' | undefined,
      label: original.type === 'name' || original.unit || original.choices ? original.title || title : title,
      multiple,
      complex: !shape && !multiple && (type === 'array' || type === 'object' || !!schema.$ref),
      options: list.map((value) => ({ label: term(value), value }))
    }
  })
)
function set(key: string, v: unknown) {
  const data = { ...props.values }
  if (v === undefined) delete data[key]
  else data[key] = v
  emit('update:values', data)
}
</script>

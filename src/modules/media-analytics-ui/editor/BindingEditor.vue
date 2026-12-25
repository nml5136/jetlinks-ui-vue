<template>
  <div class="va-tools">
    <div class="va-row va-flex">
      <a-select
        v-model:value="index"
        style="min-width: 220px"
        :aria-label="tr('业务绑定')"
        :options="graph.bindings.map((b, i) => ({ value: i, label: b.id + ' · ' + b.code }))"
        :placeholder="tr('选择业务绑定')"
      />
      <a-button
        :disabled="!graph.nodes.length"
        @click="add"
      >
        <PlusOutlined />
        {{ tr('添加业务绑定') }}
      </a-button>
    </div>
    <a-popconfirm
      v-if="b"
      :title="tr('删除此业务绑定？')"
      @confirm="remove"
    >
      <a-button
        type="link"
        danger
      >
        {{ tr('删除绑定') }}
      </a-button>
    </a-popconfirm>
  </div>
  <a-empty
    v-if="!b"
    :description="tr('选择分析节点并设置输出规则')"
  />
  <template v-else>
    <div class="va-form va-gap">
      <label class="va-field">
        {{ tr('绑定标识') }}
        <a-input v-model:value="b.id" />
      </label>
      <label class="va-field">
        {{ tr('业务编码') }}
        <a-input v-model:value="b.code" />
      </label>
      <label class="va-field">
        {{ tr('视频源') }}
        <a-select
          v-model:value="b.source"
          :options="labelOptions(graph.sources)"
        />
      </label>
      <label class="va-field">
        {{ tr('输出节点') }}
        <a-select
          :value="b.root"
          show-search
          :options="roots"
          @change="select"
        />
      </label>
      <label class="va-field">
        {{ tr('输出模式') }}
        <a-select
          :value="b.mode"
          :options="modes"
          @change="(v) => mode(String(v))"
        />
      </label>
      <label
        v-for="field in timings"
        :key="field.key"
        class="va-field"
      >
        {{ tr(field.name) }}{{ field.key.endsWith('_ms') ? ' (ms)' : '' }}
        <a-input-number
          v-model:value="b[field.key]"
          :min="field.min"
          :precision="0"
          :placeholder="String(field.fallback)"
        />
      </label>
    </div>
    <template v-if="b.mode === 'sample' && root?.op === 'reading'">
      <div class="va-row va-gap">
        <strong>{{ tr('仪表越限与失效') }}</strong>
        <a-switch
          :checked="!!b.limits"
          @change="(v) => toggleLimits(!!v)"
        />
      </div>
      <div
        v-if="b.limits"
        class="va-form va-gap"
      >
        <label
          v-for="item in limits"
          :key="item.key"
          class="va-field"
        >
          {{ tr(item.text) }}
          <a-input-number
            v-model:value="b.limits[item.key]"
            :min="item.min"
            :step="item.step || 1"
          />
        </label>
      </div>
    </template>
    <template v-if="b.mode !== 'health'">
      <hr class="va-divider" />
      <div class="va-tools">
        <div class="va-row">
          <a-checkbox
            v-model:checked="b.evidence"
            :disabled="!!b.review"
          >
            {{ tr('事件截图') }}
          </a-checkbox>
          <a-checkbox
            v-model:checked="b.record"
            :disabled="sample"
          >
            {{ tr('联动录像（仅实时流）') }}
          </a-checkbox>
          <a-checkbox
            :checked="b.review"
            @change="(e) => review(e.target.checked)"
          >
            {{ tr('VLM 复核') }}
          </a-checkbox>
        </div>
        <a-select
          v-if="b.review"
          :value="refKey(b.review_policy) || undefined"
          :placeholder="tr('可选复核策略')"
          style="min-width: 220px"
          allow-clear
          :options="policies.map((a) => ({ value: refKey(a), label: assetLabel(a) }))"
          @change="policy"
        />
      </div>
      <div class="va-tools">
        <strong>
          {{ tr('生效时段') }}
          <span class="va-muted">{{ tr('留空表示全天，跨午夜按起始日计算') }}</span>
        </strong>
        <a-button
          size="small"
          @click="schedule"
        >
          <PlusOutlined />
          {{ tr('添加时段') }}
        </a-button>
      </div>
      <div
        v-for="(window, i) in b.schedule"
        :key="i"
        class="va-row va-gap"
      >
        <a-checkbox-group
          v-model:value="window.weekdays"
          :options="days"
        />
        <input
          type="time"
          :value="formatTime(window.start)"
          :aria-label="tr('开始时间')"
          @change="(e) => (window.start = minutes(e, window.start))"
        />
        <span>–</span>
        <input
          type="time"
          :value="formatTime(window.end)"
          :aria-label="tr('结束时间')"
          @change="(e) => (window.end = minutes(e, window.end, true))"
        />
        <a-input-number
          v-model:value="window.offset_minutes"
          :min="-720"
          :max="840"
          :step="30"
          :precision="0"
          :aria-label="tr('时区偏移（分钟）')"
          addon-before="UTC (min)"
          style="width: 170px"
        />
        <a-button
          type="text"
          danger
          :aria-label="tr('删除时段')"
          @click="b.schedule?.splice(i, 1)"
        >
          <DeleteOutlined />
        </a-button>
      </div>
    </template>
  </template>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons-vue'
import type { Graph } from '../api/types'
import { tr, term, assetLabel, refKey, refOf } from '../format'
import { useWorkspace } from '../workspace'
import { labelOptions, modeFor, bindingFor } from './graph'
const props = defineProps<{ graph: Graph; focus?: string }>()
const { state, inputs } = useWorkspace()
const index = ref(0)
watch(
  () => props.focus,
  (v) => {
    if (v)
      index.value = Math.max(
        0,
        props.graph.bindings.findIndex((r) => r.id === v)
      )
  },
  { immediate: true }
)
const b = computed(() => props.graph.bindings[index.value])
const root = computed(() => props.graph.nodes.find((n) => n.id === b.value?.root))
const sample = computed(() => props.graph.sources.some((s) => inputs.value.some((i) => i.sample && i.value === s.ref)))
const roots = computed(() => props.graph.nodes.map((n) => ({ value: n.id, label: n.id + ' · ' + term(n.op) })))
const modes = computed(() =>
  ['alarm', 'pulse', 'counter', 'sample', 'health'].map((value) => ({ value, label: term(value) }))
)
const timings = computed(() => {
  const debounce = ['sample', 'alarm'].includes(b.value?.mode)
  return (
    [
      { key: 'period_ms', name: '采样周期', min: 1, fallback: 200 },
      { key: 'max_gap_ms', name: '最大允许间隔', min: 1, fallback: Math.max(300, (b.value?.period_ms || 200) * 2) },
      { key: 'hits', name: '连续命中', min: 1, fallback: 1 },
      { key: 'hold_ms', name: '持续时间', min: 0, fallback: 0 },
      { key: 'recover_ms', name: '恢复时间', min: 0, fallback: 0 },
      { key: 'recover_hits', name: '连续恢复', min: 1, fallback: 2 },
      { key: 'cooldown_ms', name: '冷却时间', min: 0, fallback: 0 },
      { key: 'repeat_ms', name: '重复通知间隔', min: 0, fallback: 0 }
    ] as const
  ).filter((_, i) => i < 2 || debounce || i === 6)
})
const limits: {
  key: 'high' | 'low' | 'stale_ms' | 'unreadable_ms' | 'hysteresis' | 'jump'
  text: string
  min?: number
  step?: number
}[] = [
  { key: 'low', text: '下限', step: 0.01 },
  { key: 'high', text: '上限', step: 0.01 },
  { key: 'hysteresis', text: '回差', min: 0, step: 0.01 },
  { key: 'jump', text: '跳变', min: 0, step: 0.01 },
  { key: 'unreadable_ms', text: '拒读超时（ms）', min: 0 },
  { key: 'stale_ms', text: '失效超时（ms）', min: 100 }
]
const days = computed(() =>
  ['一', '二', '三', '四', '五', '六', '日'].map((label, i) => ({ label: tr('周' + label), value: i + 1 }))
)
const policies = computed(() => state.assets.filter((a) => a.kind === 'review' && a.status === 'RELEASED'))
function policy(key: unknown) {
  const a = policies.value.find((p) => refKey(p) === key)
  b.value.review_policy = a ? refOf(a) : undefined
}
function toggleLimits(enabled: boolean) {
  b.value.limits = enabled
    ? { stale_ms: Math.max(b.value.period_ms, 60000), unreadable_ms: 3000, hysteresis: 0 }
    : undefined
}
function review(on: boolean) {
  b.value.review = on
  if (on) b.value.evidence = true
  else delete b.value.review_policy
}
function schedule() {
  ;(b.value.schedule ??= []).push({ weekdays: [1, 2, 3, 4, 5, 6, 7], start: 480, end: 1080, offset_minutes: 480 })
}
function formatTime(v: number) {
  return String(Math.floor(v / 60) % 24).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0')
}
function minutes(e: Event, old: number, end = false) {
  const t = (e.target as HTMLInputElement).value
  if (!t) return old
  const [h, m] = t.split(':').map(Number)
  return end && h + m === 0 ? 1440 : h * 60 + m
}
function mode(value: string) {
  const target = b.value
  target.mode = value
  if (value !== 'sample') delete target.limits
  if (['pulse', 'counter', 'health'].includes(value)) {
    target.hits = 1
    target.hold_ms = 0
  }
  if (value === 'health') {
    review(false)
    target.record = false
    target.evidence = false
    target.schedule = []
  }
}
function select(key: unknown) {
  b.value.root = String(key)
  if (!root.value) return
  mode(modeFor(root.value))
  if (root.value.op === 'inspect') review(true)
  if (root.value.op === 'device') delete b.value.limits
  const point = props.graph.points?.find((p) => p.id === root.value?.point)
  if (point) b.value.source = point.source
}
function add() {
  const n = props.graph.nodes.at(-1)
  if (!n) return
  props.graph.bindings.push(bindingFor(props.graph, n))
  index.value = props.graph.bindings.length - 1
}
function remove() {
  props.graph.bindings.splice(index.value, 1)
  index.value = Math.max(0, index.value - 1)
}
</script>
<style scoped>
input[type='time'] {
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--va-line);
  border-radius: 4px;
}
</style>

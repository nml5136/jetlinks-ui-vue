<template>
  <a-table
    :data-source="rows"
    row-key="graph"
    :pagination="false"
    :scroll="{ x: compact ? 470 : 790 }"
    size="middle"
  >
    <a-table-column
      :title="tr('任务名称')"
      key="graph"
      :width="compact ? 175 : 230"
    >
      <template #default="{ record }">
        <button
          class="va-link"
          @click="open(record)"
        >
          {{ record.graph }}
        </button>
        <div class="va-muted">r{{ record.revision }} · {{ when(record.updated_ms) }}</div>
      </template>
    </a-table-column>
    <a-table-column
      :title="tr('运行状态')"
      key="state"
    >
      <template #default="{ record }">
        <a-tooltip
          v-if="failures[record.graph]"
          :title="failures[record.graph]"
        >
          <StatusTag value="UNKNOWN" />
        </a-tooltip>
        <StatusTag
          v-else-if="states[record.graph]"
          :value="actual(record)"
        />
        <a-spin
          v-else
          size="small"
        />
      </template>
    </a-table-column>
    <a-table-column
      key="frames"
      :title="tr('分析帧数')"
      align="right"
    >
      <template #default="{ record }">{{ numeric(states[record.graph]?.node?.metrics?.analysis?.frames) }}</template>
    </a-table-column>
    <a-table-column
      v-if="!compact"
      key="count"
      :title="tr('累计检测目标')"
      align="right"
    >
      <template #default="{ record }">
        {{ numeric(states[record.graph]?.node?.metrics?.analysis?.detections) }}
      </template>
    </a-table-column>
    <a-table-column
      key="actions"
      :title="tr('操作')"
      align="right"
      :width="compact ? 90 : 270"
    >
      <template #default="{ record }">
        <a-space :size="14">
          <button
            class="va-link"
            @click="open(record)"
          >
            {{ tr('详情') }}
          </button>
          <template v-if="!compact">
            <button
              class="va-link"
              @click="routeTo('events', record.graph)"
            >
              {{ tr('事件') }}
            </button>
            <button
              v-if="can('save')"
              class="va-link"
              @click="state.editor = { summary: record }"
            >
              {{ tr('编辑') }}
            </button>
            <button
              v-if="can('save')"
              class="va-link"
              @click="state.editor = { summary: record, copy: true }"
            >
              {{ tr('复制') }}
            </button>
            <a-popconfirm
              v-if="canPublish && record.target === 'RUNNING' && actual(record) !== 'EOS'"
              :title="tr('确定停止此任务的全部通道？')"
              @confirm="stop(record)"
            >
              <button
                class="va-link"
                :disabled="saving"
              >
                {{ tr('停止') }}
              </button>
            </a-popconfirm>
            <button
              v-else-if="canPublish"
              class="va-link"
              @click="state.editor = { summary: record }"
            >
              {{ tr('重新发布') }}
            </button>
          </template>
        </a-space>
      </template>
    </a-table-column>
    <template #emptyText>
      <a-empty :description="tr('没有符合条件的任务')" />
    </template>
  </a-table>
  <a-pagination
    v-if="!compact && filtered.length > 10"
    v-model:current="page"
    :page-size="10"
    :total="filtered.length"
    :show-size-changer="false"
    style="margin-top: 16px; text-align: right"
  />
  <a-alert
    v-if="failure"
    type="error"
    show-icon
    :message="failure"
  />
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useAction, useWorkspace } from '../workspace'
import type { NodeStatus, Summary } from '../api/types'
import { api, errorText } from '../api'
import { tr, numeric, when } from '../format'
import StatusTag from './StatusTag.vue'
const props = defineProps<{ compact?: boolean; search?: string; target?: string }>()
const emit = defineEmits<{ detail: [row: Summary] }>()
const { state, routeTo, can, canPublish, refresh } = useWorkspace()
const { saving, failure, run } = useAction()
const page = ref(1)
const filtered = computed(() =>
  state.graphs.filter(
    (g) =>
      (!props.target || props.target === g.target) &&
      (!props.search || g.graph.toLowerCase().includes(props.search.trim().toLowerCase()))
  )
)
watch(filtered, () => {
  page.value = 1
})
const rows = computed(() =>
  props.compact ? filtered.value.slice(0, 5) : filtered.value.slice((page.value - 1) * 10, page.value * 10)
)
const states = shallowRef<Record<string, NodeStatus>>({})
const failures = shallowRef<Record<string, string>>({})
function actual(row: Summary) {
  const s = states.value[row.graph]
  if (failures.value[row.graph]) return 'UNAVAILABLE'
  return s?.node?.state || (s?.target === 'STOPPED' || s?.target === 'COMPLETED' ? s.target : 'UNKNOWN')
}
watch(
  () => [rows.value, state.reload, state.isActive] as const,
  ([values], _, cleanup) => {
    const ctl = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    cleanup(() => {
      ctl.abort()
      clearTimeout(timer)
    })
    if (!state.isActive || !values.length) return
    async function update() {
      const queue = values.slice()
      const service = api(state.scope, ctl.signal)
      const load = async () => {
        while (queue.length && !ctl.signal.aborted) {
          const row = queue.shift()!
          try {
            const result = await service.state(row.graph)
            if (ctl.signal.aborted) return
            states.value = { ...states.value, [row.graph]: result }
            failures.value = { ...failures.value, [row.graph]: '' }
          } catch (e) {
            if (!ctl.signal.aborted) failures.value = { ...failures.value, [row.graph]: errorText(e) }
          }
        }
      }
      if (!document.hidden) await Promise.all(Array.from({ length: Math.min(3, values.length) }, load))
      if (!ctl.signal.aborted) timer = setTimeout(update, 10000)
    }
    void update()
  },
  { immediate: true }
)
function open(row: Summary) {
  if (props.compact) {
    state.openTask = row.graph
    routeTo('tasks', row.graph)
  } else emit('detail', row)
}
const stop = (row: Summary) =>
  run(async () => {
    await api(state.scope).stop(row.graph, row.revision)
    await refresh(row.graph)
  }, '停止请求已完成')
</script>

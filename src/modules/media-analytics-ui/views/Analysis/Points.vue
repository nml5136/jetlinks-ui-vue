<template>
  <div class="va-panel va-gap">
    <div class="va-tools">
      <a-space wrap>
        <TaskPick />
        <a-radio-group
          v-model:value="group"
          :options="groups"
          option-type="button"
        />
      </a-space>
      <a-space wrap>
        <a-button
          :loading="busy"
          @click="refresh++"
        >
          <ReloadOutlined />
          {{ tr('刷新读数') }}
        </a-button>
        <a-button
          v-if="active && can('save')"
          @click="edit()"
        >
          {{ tr('管理点位') }}
        </a-button>
        <a-button
          type="primary"
          v-if="can('save')"
          @click="state.editor = { mode: 'point' }"
        >
          <PlusOutlined />
          {{ tr('新建点位任务') }}
        </a-button>
      </a-space>
    </div>
    <a-alert
      v-if="error || problem"
      type="warning"
      show-icon
      :message="error || problem"
      class="va-gap"
    />
    <a-alert
      v-if="disconnected"
      type="warning"
      show-icon
      class="va-gap"
      :message="tr('读数更新失败，当前值已隐藏。请检查视频源和分析服务。')"
    />
    <a-table
      :data-source="rows"
      row-key="point"
      size="middle"
      :pagination="{ pageSize: 10, showSizeChanger: false }"
      :scroll="{ x: 880 }"
      :loading="busy && !rows.length"
    >
      <a-table-column
        :title="tr('点位 / 版本')"
        :width="168"
      >
        <template #default="{ record }">
          <button
            class="va-link"
            @click="id = record.point"
          >
            {{ record.point }}
          </button>
          · {{ record.calibration }}
        </template>
      </a-table-column>
      <a-table-column :title="tr('类型')">
        <template #default="{ record }">{{ term(record.config?.kind || record.last?.body?.type) }}</template>
      </a-table-column>
      <a-table-column :title="tr('当前值')">
        <template #default="{ record }">
          <b>{{ current(record) }}</b>
        </template>
      </a-table-column>
      <a-table-column :title="tr('质量')">
        <template #default="{ record }"><StatusTag :value="disconnected ? 'UNKNOWN' : record.status" /></template>
      </a-table-column>
      <a-table-column :title="tr('最近有效值')">
        <template #default="{ record }">{{ reading(record.last_good?.body) }}</template>
      </a-table-column>
      <a-table-column
        :title="tr('采集时间')"
        :width="184"
      >
        <template #default="{ record }">{{ when(record.last?.frame?.utc_ms) }}</template>
      </a-table-column>
      <a-table-column
        :title="tr('操作')"
        :width="114"
        fixed="right"
      >
        <template #default="{ record }">
          <a-space>
            <button
              class="va-link"
              @click="id = record.point"
            >
              {{ tr('趋势') }}
            </button>
            <button
              v-if="can('save')"
              class="va-link"
              @click="edit(record.point)"
            >
              {{ tr('标定') }}
            </button>
          </a-space>
        </template>
      </a-table-column>
      <template #emptyText><a-empty :description="tr('当前任务没有此类点位')" /></template>
    </a-table>
  </div>
  <div
    v-if="selected"
    class="va-cols"
  >
    <div class="va-panel">
      <div class="va-tools">
        <span class="va-title">{{ selected.point }} · {{ tr('历史趋势') }}</span>
        <span class="va-muted">
          {{ tr('当前标定版本') }} {{ selected.calibration }} · {{ history.length }} {{ tr('条记录') }}
        </span>
      </div>
      <div
        class="va-kv va-gap"
        v-if="selected.config"
      >
        <span>{{ tr('视频源') }}</span>
        <span>{{ selected.config.source }}</span>
        <span v-if="!equipment">{{ tr('量程') }}</span>
        <span v-if="!equipment">
          {{ selected.config.minimum ?? '—' }} ~ {{ selected.config.maximum ?? '—' }} {{ selected.config.unit }}
        </span>
      </div>
      <a-alert
        v-if="eventsError"
        type="error"
        :message="eventsError"
      />
      <ReadingTrend
        v-if="history.length"
        :rows="history"
        :unit="selected.config?.unit"
        :device="equipment"
        @select="(v) => (state.inspect = v)"
      />
      <a-empty
        v-else
        :description="tr('暂无匹配的采样记录')"
      />
      <div class="va-muted">
        {{ tr('仅显示当前修订与标定版本，拒读处断开。') }} {{ over ? tr('最近 1000 条采样记录') : '' }}
      </div>
    </div>
    <div class="va-panel">
      <div class="va-tools">
        <span class="va-title">{{ tr('最近采样') }}</span>
        <button
          class="va-link"
          @click="routeTo('events')"
        >
          {{ tr('分析事件') }}
        </button>
      </div>
      <div
        v-for="event in history.slice(0, 6)"
        :key="event.id"
        class="va-row va-list-line"
      >
        <button
          class="va-link va-flex"
          @click="state.inspect = event"
        >
          {{ when(event.frame.utc_ms) }}
        </button>
        <b>{{ reading(event.body) }}</b>
        <StatusTag :value="event.body.quality" />
      </div>
      <RecordView
        v-if="selected.last"
        :title="tr('识别质量详情')"
        :value="selected.last.body"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch, shallowRef } from 'vue'
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import type { Instrument } from '../../api/types'
import { api, errorText } from '../../api'
import { useTaskData, useWorkspace } from '../../workspace'
import { useEvents } from '../../events'
import { tr, term, reading, when } from '../../format'
import TaskPick from '../../components/TaskPick.vue'
import StatusTag from '../../components/StatusTag.vue'
import RecordView from '../../components/RecordView.vue'
import ReadingTrend from '../../components/ReadingTrend.vue'
const { state, active, routeTo, can } = useWorkspace()
const group = ref(state.pointGroup || 'instrument')
state.pointGroup = undefined
const equipment = computed(() => group.value === 'equipment')
const groups = computed(() => ['instrument', 'equipment'].map((value) => ({ label: term(value), value })))
const id = ref(''),
  refresh = ref(0)
const { spec, error } = useTaskData({ spec: true })
const { items, over, error: eventsError } = useEvents(computed(() => (equipment.value ? 'device' : 'reading')))
const list = shallowRef<Instrument[]>([])
const busy = ref(false),
  problem = ref(''),
  disconnected = ref(false)
const rows = computed(() => {
  const foreign = new Map(list.value.map((p) => [p.point, p]))
  return (spec.value?.points || [])
    .filter((p) => equipment.value === (['lamp', 'valve', 'surface'].includes(p.kind) || p.output === 'state'))
    .map((p) => {
      const row = foreign.get(p.id)
      const ok = row && row.calibration === p.version
      return {
        ...(ok
          ? row
          : {
              point: p.id,
              calibration: p.version,
              stale: true,
              status: 'UNSAMPLED',
              last: undefined,
              last_good: undefined
            }),
        config: p
      }
    })
})
const selected = computed(() => rows.value.find((r) => r.point === id.value) || rows.value[0])
const history = computed(() =>
  items.value.filter(
    (e) =>
      e.revision === active.value?.revision &&
      e.body.point === selected.value?.point &&
      e.body.calibration === selected.value?.calibration
  )
)
const current = (r: Instrument) => (r.status === 'GOOD' && !r.stale && !disconnected.value ? reading(r.current) : '—')
const edit = (point?: string) => {
  state.editor = { summary: active.value, mode: 'point', point }
}
watch(
  () => [state.task, active.value?.revision, state.scope, state.isActive, state.reload, refresh.value] as const,
  ([name, revision, scope], old, cleanup) => {
    const ctl = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    cleanup(() => {
      clearTimeout(timer)
      ctl.abort()
    })
    if (name !== old?.[0] || revision !== old?.[1] || scope !== old?.[2]) {
      list.value = []
      id.value = ''
    }
    problem.value = ''
    busy.value = false
    if (!name || !state.isActive) return
    async function load() {
      busy.value = true
      try {
        const data = await api(scope, ctl.signal).readings(name)
        if (!ctl.signal.aborted) {
          list.value = data
          problem.value = ''
          disconnected.value = false
        }
      } catch (e) {
        if (!ctl.signal.aborted) {
          problem.value = errorText(e)
          disconnected.value = true
        }
      } finally {
        if (!ctl.signal.aborted) {
          busy.value = false
          timer = setTimeout(load, 5000)
        }
      }
    }
    void load()
  },
  { immediate: true }
)
</script>

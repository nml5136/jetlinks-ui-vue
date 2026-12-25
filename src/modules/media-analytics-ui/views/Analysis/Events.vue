<template>
  <div class="va-panel">
    <div class="va-tools">
      <a-radio-group
        v-model:value="group"
        :options="groups"
        option-type="button"
      />
      <a-space
        wrap
        v-if="group !== 'correlation'"
      >
        <TaskPick />
        <a-button
          v-if="!historical"
          @click="paused = !paused"
        >
          {{ paused ? tr('继续更新') : tr('暂停更新') }}
        </a-button>
        <a-button
          v-if="!historical"
          :loading="loading"
          @click="next"
        >
          <ReloadOutlined />
          {{ tr('更新') }}
        </a-button>
      </a-space>
      <a-button
        v-else
        :loading="saving"
        @click="load(0)"
      >
        <ReloadOutlined />
        {{ tr('刷新') }}
      </a-button>
    </div>
    <template v-if="group !== 'correlation'">
      <div class="va-tools">
        <a-space wrap>
          <a-input-search
            v-model:value="keyword"
            style="width: 226px"
            :placeholder="tr('编码、对象或视频源')"
            allow-clear
          />
          <a-select
            v-model:value="transition"
            style="width: 140px"
            :placeholder="tr('事件状态')"
            allow-clear
            :options="transitions"
          />
          <a-range-picker
            v-model:value="range"
            show-time
            :placeholder="[tr('开始时间'), tr('结束时间')]"
          />
          <a-checkbox v-model:checked="proof">{{ tr('仅看有证据的事件') }}</a-checkbox>
        </a-space>
        <small class="va-muted">{{ more ? tr('正在追赶事件游标') : tr('当前游标') }} · {{ cursor }}</small>
      </div>
      <a-alert
        v-if="error"
        type="error"
        show-icon
        :message="error"
      />
      <a-alert
        v-if="over"
        type="info"
        class="va-gap"
        :message="tr('筛选范围为当前窗口的 1000 条数据，可按游标查看历史。')"
      />
      <a-table
        :data-source="filtered"
        row-key="id"
        :loading="loading && !items.length"
        :scroll="{ x: 930 }"
        :pagination="{ pageSize: 12, showSizeChanger: false }"
      >
        <a-table-column
          :title="tr('采集时间')"
          :width="188"
        >
          <template #default="{ record }">{{ when(record.frame.utc_ms) }}</template>
        </a-table-column>
        <a-table-column :title="tr('编码 / 类型')">
          <template #default="{ record }">
            <button
              class="va-link"
              @click="state.inspect = record"
            >
              {{ record.code }} · {{ term(record.kind) }}
            </button>
          </template>
        </a-table-column>
        <a-table-column :title="tr('视频源')">
          <template #default="{ record }">{{ record.frame.source }}</template>
        </a-table-column>
        <a-table-column :title="tr('对象')">
          <template #default="{ record }">{{ record.subject || record.binding }}</template>
        </a-table-column>
        <a-table-column :title="tr('状态')">
          <template #default="{ record }">
            <StatusTag :value="record.transition" />
            {{ record.body.valid ? reading(record.body) : '' }}
          </template>
        </a-table-column>
        <a-table-column
          :title="tr('证据')"
          :width="128"
        >
          <template #default="{ record }">
            <a-space>
              <CameraOutlined v-if="record.evidence" />
              <PlaySquareOutlined v-if="record.clip" />
              <a-tag
                v-if="record.review"
                color="purple"
              >
                VLM
              </a-tag>
              <span v-if="!record.evidence && !record.clip && !record.review">—</span>
            </a-space>
          </template>
        </a-table-column>
        <a-table-column
          :title="tr('操作')"
          :width="108"
          fixed="right"
        >
          <template #default="{ record }">
            <button
              class="va-link"
              @click="state.inspect = record"
            >
              {{ can('review') ? tr('详情与复核') : tr('查看详情') }}
            </button>
          </template>
        </a-table-column>
      </a-table>
      <div class="va-row">
        <span class="va-muted">{{ tr('从指定游标读取历史') }}</span>
        <a-input-number
          v-model:value="start"
          :min="0"
          :precision="0"
        />
        <a-button
          size="small"
          :disabled="!state.task"
          @click="history(start)"
        >
          {{ tr('读取') }}
        </a-button>
        <a-button
          v-if="historical"
          size="small"
          @click="history(cursor)"
        >
          {{ tr('后续记录') }}
        </a-button>
        <a-button
          v-if="historical"
          type="link"
          size="small"
          @click="resume"
        >
          {{ tr('返回实时窗口') }}
        </a-button>
      </div>
    </template>
    <template v-else>
      <a-alert
        v-if="failure"
        type="warning"
        :message="failure"
      />
      <a-empty
        v-if="!links.length && !saving"
        :description="tr('当前空间暂无跨机位关联结果')"
      />
      <div
        v-for="row in links"
        :key="String(row.id)"
        class="va-list-line"
      >
        <div class="va-row">
          <a-tag color="blue">{{ row.code }}</a-tag>
          <b>{{ row.rule }} · {{ row.version }}</b>
          {{ when(Number(row.utc_ms)) }}
        </div>
        <RecordView
          open
          :title="tr('关联输入')"
          :value="row.inputs"
        />
      </div>
      <a-button
        v-if="hasNext"
        :loading="saving"
        @click="load(offset)"
      >
        {{ tr('更多记录') }}
      </a-button>
    </template>
  </div>
</template>
<script setup lang="ts">
import { ref, computed, shallowRef, watch } from 'vue'
import type { Dayjs } from 'dayjs'
import { ReloadOutlined, CameraOutlined, PlaySquareOutlined } from '@ant-design/icons-vue'
import type { Fields } from '../../api/types'
import { api } from '../../api'
import { tr, term, when, reading } from '../../format'
import { useWorkspace, useAction } from '../../workspace'
import { useEvents } from '../../events'
import TaskPick from '../../components/TaskPick.vue'
import RecordView from '../../components/RecordView.vue'
import StatusTag from '../../components/StatusTag.vue'
const { state, can } = useWorkspace()
const { saving, failure, run } = useAction()
const { items, alerts, loading, paused, error, over, more, next, cursor, history, resume, historical } = useEvents()
const group = ref('alerts')
const groups = computed(() => [
  { label: tr('告警与变化'), value: 'alerts' },
  { label: tr('全部记录'), value: 'all' },
  { label: tr('跨机位关联'), value: 'correlation' }
])
const keyword = ref(''),
  transition = ref<string>(),
  proof = ref(false),
  start = ref(0)
const range = ref<[Dayjs, Dayjs]>()
const rows = computed(() => (group.value === 'alerts' ? alerts.value : items.value))
const transitions = computed(() =>
  [...new Set(rows.value.map((e) => e.transition))].map((value) => ({ value, label: term(value) }))
)
const filtered = computed(() =>
  rows.value.filter(
    (e) =>
      (!proof.value || e.evidence || e.clip) &&
      (!transition.value || e.transition === transition.value) &&
      (!range.value?.length ||
        (e.frame.utc_ms >= range.value[0].valueOf() && e.frame.utc_ms <= range.value[1].valueOf())) &&
      [e.id, e.code, e.binding, e.subject, e.frame.source]
        .join(' ')
        .toLowerCase()
        .includes(keyword.value.trim().toLowerCase())
  )
)
const links = shallowRef<Fields[]>([]),
  offset = ref(0),
  hasNext = ref(false)
function load(after: number) {
  void run(async () => {
    const page = await api(state.scope).correlations(after)
    links.value = after ? [...links.value, ...page.items] : page.items
    offset.value = page.next
    hasNext.value = page.items.length >= 100 && page.next > after
  })
}
watch(group, (v) => {
  transition.value = undefined
  if (v === 'correlation') load(0)
})
</script>

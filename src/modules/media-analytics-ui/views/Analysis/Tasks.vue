<template>
  <div class="va-panel">
    <div class="va-tools">
      <a-space wrap>
        <a-input-search
          v-model:value="search"
          allow-clear
          :placeholder="tr('搜索任务名称')"
          style="width: 230px"
        />
        <a-select
          v-model:value="target"
          allow-clear
          :placeholder="tr('部署目标')"
          style="width: 136px"
          :options="[
            { label: tr('已启用'), value: 'RUNNING' },
            { label: tr('已停止'), value: 'STOPPED' },
            { label: tr('已完成'), value: 'COMPLETED' }
          ]"
        />
      </a-space>
      <a-space
        wrap
        v-if="can('save')"
      >
        <a-button @click="state.editor = { mode: 'area' }">{{ tr('配置区域') }}</a-button>
        <a-button
          type="primary"
          @click="state.editor = {}"
        >
          <PlusOutlined />
          {{ tr('新建任务') }}
        </a-button>
      </a-space>
    </div>
    <TaskList
      :target="target"
      :search="search"
      @detail="show"
    />
    <a-drawer
      :open="!!selected"
      :width="720"
      :title="selected?.graph"
      root-class-name="va-dialog"
      :destroy-on-close="true"
      @close="hide"
    >
      <template v-if="selected">
        <div class="va-tools">
          <a-space>
            <StatusTag :value="runtime?.node?.state" />
            <span>r{{ selected.revision }}</span>
          </a-space>
          <a-space>
            <a-button @click="routeTo('monitor', selected.graph)">{{ tr('运行监控') }}</a-button>
            <a-button
              v-if="can('save')"
              type="primary"
              @click="edit"
            >
              {{ tr('编辑任务') }}
            </a-button>
          </a-space>
        </div>
        <a-alert
          v-if="error || failure"
          type="error"
          show-icon
          :message="error || failure"
        />
        <a-skeleton
          v-if="busy && !spec"
          active
        />
        <template v-if="spec">
          <div class="va-kv">
            <span>{{ tr('视频源') }}</span>
            <span>
              {{ spec.sources.map((src) => inputs.find((i) => i.value === src.ref)?.label || src.ref).join('、') }}
            </span>
            <span>{{ tr('模型') }}</span>
            <span>
              {{ spec.models?.map((m) => (m.provider ? refKey(m.provider) : short(m.artifact))).join(' · ') || '—' }}
            </span>
            <span>{{ tr('点位') }}</span>
            <span>{{ spec.points?.map((p) => p.id).join('、') || '—' }}</span>
            <span>{{ tr('业务绑定') }}</span>
            <span>{{ spec.bindings.map((b) => b.code + ' · ' + b.period_ms + ' ms').join(' / ') }}</span>
          </div>
          <h3 class="va-section">{{ tr('处理流程') }}</h3>
          <GraphView
            :nodes="spec.nodes"
            :bindings="spec.bindings"
          />
          <RecordView
            :title="tr('完整任务定义')"
            :value="spec"
          />
        </template>
        <h3 class="va-section">{{ tr('修订记录') }}</h3>
        <a-table
          size="small"
          :pagination="{ pageSize: 6, showSizeChanger: false }"
          :data-source="history"
          row-key="revision"
        >
          <a-table-column
            title="#"
            data-index="revision"
          />
          <a-table-column :title="tr('变更时间')">
            <template #default="{ record }">{{ when(record.created_ms) }}</template>
          </a-table-column>
          <a-table-column :title="tr('状态')">
            <template #default="{ record }"><StatusTag :value="record.status" /></template>
          </a-table-column>
          <a-table-column :title="tr('操作')">
            <template #default="{ record }">
              <a-space>
                <button
                  class="va-link"
                  @click="loadRevision(record)"
                >
                  {{ tr('查看') }}
                </button>
                <a-popconfirm
                  v-if="canPublish && record.status === 'ACCEPTED' && selected.revision !== record.revision"
                  :title="tr('确认按历史版本恢复？相关通道可能短暂中断。')"
                  @confirm="rollback(record)"
                >
                  <button
                    :disabled="saving"
                    class="va-link"
                  >
                    {{ tr('回滚') }}
                  </button>
                </a-popconfirm>
              </a-space>
            </template>
          </a-table-column>
        </a-table>
        <RecordView
          v-if="old"
          open
          :value="old"
          :title="tr('历史配置') + ' · r' + oldRev"
        />
      </template>
    </a-drawer>
  </div>
</template>
<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import { PlusOutlined } from '@ant-design/icons-vue'
import type { Graph, Summary, Revision } from '../../api/types'
import { api, errorText } from '../../api'
import { useAction, useWorkspace, useTaskData } from '../../workspace'
import { tr, when, refKey, short } from '../../format'
import RecordView from '../../components/RecordView.vue'
import TaskList from '../../components/TaskList.vue'
import StatusTag from '../../components/StatusTag.vue'
import GraphView from '../../components/GraphView.vue'
const { state, can, canPublish, refresh, inputs, routeTo } = useWorkspace()
const { spec, runtime, error, busy } = useTaskData({ spec: true, metrics: true })
const { saving, failure, run } = useAction()
const search = ref('')
const target = ref<string>()
const selected = ref<Summary>()
const history = ref<Revision[]>([])
const old = shallowRef<Graph>()
const oldRev = ref(0)
function hide() {
  selected.value = undefined
  old.value = undefined
  failure.value = ''
}
function show(row: Summary) {
  routeTo('tasks', row.graph)
  selected.value = row
}
function edit() {
  const row = selected.value
  hide()
  state.editor = { summary: row }
}
watch(selected, async (row, _, clean) => {
  history.value = []
  old.value = undefined
  if (!row) return
  const ctl = new AbortController()
  clean(() => ctl.abort())
  try {
    const r = await api(state.scope, ctl.signal).versions(row.graph)
    if (!ctl.signal.aborted) history.value = r
  } catch (e) {
    if (!ctl.signal.aborted) failure.value = errorText(e)
  }
})
function loadRevision(row: Revision) {
  const active = selected.value
  if (active)
    void run(async () => {
      const rev = await api(state.scope).spec(active.graph, row.revision)
      if (selected.value === active) {
        oldRev.value = row.revision
        old.value = rev
      }
    })
}
function rollback(row: Revision) {
  const active = selected.value
  if (active)
    void run(async () => {
      await api(state.scope).rollback(active.graph, active.revision, row.revision)
      hide()
      await refresh(active.graph)
    }, '回滚已完成')
}
watch(
  () => state.openTask,
  (id) => {
    if (!id) return
    const row = state.graphs.find((r) => r.graph === id)
    state.openTask = undefined
    if (row) show(row)
  },
  { immediate: true }
)
watch(
  () => [state.graphs, state.task] as const,
  ([rows, task]) => {
    if (!selected.value) return
    const row = rows.find((r) => r.graph === selected.value?.graph)
    if (!row || row.graph !== task) hide()
    else if (row.revision !== selected.value.revision) selected.value = row
  }
)
</script>

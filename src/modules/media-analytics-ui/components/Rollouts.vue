<template>
  <div class="va-tools">
    <div class="va-row">
      <b>{{ tr('模型灰度升级') }}</b>
      <span class="va-muted">{{ tr('同一模型节点分组替换，观察通过后再推进下一组。') }}</span>
    </div>
    <a-space>
      <a-button
        :loading="loading"
        @click="reload"
      >
        <ReloadOutlined />
        {{ tr('刷新') }}
      </a-button>
      <a-button
        v-if="allowed"
        type="primary"
        @click="create"
      >
        <PlusOutlined />
        {{ tr('新建灰度计划') }}
      </a-button>
    </a-space>
  </div>
  <a-alert
    v-if="problem"
    show-icon
    type="error"
    :message="problem"
    class="va-gap"
  />
  <a-alert
    v-if="!allowed"
    show-icon
    type="info"
    class="va-gap"
    :message="tr('灰度操作需要发布和视频预览权限。测试空间还需任务编辑权限。')"
  />
  <a-table
    row-key="id"
    :data-source="plans"
    :pagination="{ pageSize: 10, showSizeChanger: false }"
    :scroll="{ x: 650 }"
  >
    <a-table-column :title="tr('计划标识')">
      <template #default="{ record }">
        <button
          class="va-link"
          @click="show(record)"
        >
          {{ record.id }}
        </button>
      </template>
    </a-table-column>
    <a-table-column
      :title="tr('版本')"
      data-index="version"
    />
    <a-table-column :title="tr('状态')">
      <template #default="{ record }"><StatusTag :value="record.state" /></template>
    </a-table-column>
    <a-table-column :title="tr('最近变更')">
      <template #default="{ record }">{{ when(record.updated_ms) }}</template>
    </a-table-column>
    <a-table-column
      :title="tr('操作')"
      :width="110"
    >
      <template #default="{ record }">
        <button
          class="va-link"
          @click="show(record)"
        >
          {{ tr('查看详情') }}
        </button>
      </template>
    </a-table-column>
  </a-table>
  <a-drawer
    :open="open"
    :title="active?.id || tr('新建灰度计划')"
    width="min(810px,100vw)"
    root-class-name="va-dialog"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    @close="hide"
  >
    <a-alert
      v-if="failure"
      class="va-gap"
      show-icon
      type="error"
      :message="failure"
    />
    <a-skeleton
      v-if="loading && !active"
      active
    />
    <template v-else-if="active">
      <div class="va-tools">
        <a-space>
          <StatusTag :value="active.state" />
          <span>v{{ active.version }}</span>
        </a-space>
        <a-button
          :loading="saving"
          @click="show(active)"
        >
          {{ tr('刷新进度') }}
        </a-button>
      </div>
      <template v-if="active.request">
        <div class="va-kv">
          <span>{{ tr('模型节点') }}</span>
          <span>{{ active.request.placement }}</span>
          <span>{{ tr('目标模型') }}</span>
          <span>{{ providerKey(active.request.provider) }}</span>
          <span>{{ tr('当前分组') }}</span>
          <span>
            {{ Math.min((active.group || 0) + 1, active.request.groups.length) }} / {{ active.request.groups.length }}
          </span>
        </div>
        <div
          v-for="(rows, i) in active.request.groups"
          :key="i"
          class="va-list-line"
        >
          <strong>{{ tr('分组') }} {{ i + 1 }}</strong>
          <div
            v-for="entry in rows"
            :key="entry.graph"
            class="va-row"
          >
            <button
              class="va-link"
              @click="routeTo('monitor', entry.graph)"
            >
              {{ entry.graph }}
            </button>
            <span>r{{ entry.expected }}</span>
            <StatusTag :value="stage(entry.graph)" />
          </div>
        </div>
      </template>
      <template v-if="allowed && actions.length">
        <a-alert
          v-if="active.state === 'ROLLBACK_PENDING'"
          type="error"
          class="va-gap"
          show-icon
          :message="tr('部分任务尚未恢复，请核对部署状态和人工变更后重试回滚。')"
        />
        <div class="va-section">{{ tr('操作原因') }}</div>
        <a-input
          v-model:value="reason"
          :maxlength="256"
          :placeholder="tr('填写变更原因')"
          class="va-gap"
        />
        <a-space wrap>
          <a-popconfirm
            v-for="step in actions"
            :key="step"
            :title="confirmText(step)"
            @confirm="advance(step)"
          >
            <a-button
              :type="step === 'advance' ? 'primary' : 'default'"
              :danger="step !== 'advance'"
              :loading="saving"
              :disabled="!reason.trim()"
            >
              {{ term(step) }}
            </a-button>
          </a-popconfirm>
        </a-space>
      </template>
      <RecordView
        :value="active.request"
        :title="tr('灰度策略')"
      />
      <RecordView
        :value="active.targets"
        :title="tr('各任务发布影响')"
      />
      <RecordView
        :value="active.warmups"
        :title="tr('引擎预热结果')"
      />
      <RecordView
        open
        :value="active.history"
        :title="tr('变更记录')"
      />
    </template>
    <template v-else-if="creating">
      <a-alert
        type="info"
        show-icon
        class="va-gap"
        :message="tr('先校验全部基线和引擎并执行预热。计划就绪后，仍需手动推进首组。')"
      />
      <div class="va-form va-gap">
        <label class="va-field">
          {{ tr('计划标识') }}
          <a-input
            v-model:value="id"
            :maxlength="63"
            :aria-label="tr('计划标识')"
          />
        </label>
        <label class="va-field">
          {{ tr('模型节点') }}
          <a-input
            v-model:value="placement"
            :maxlength="63"
            :aria-label="tr('模型节点')"
          />
        </label>
      </div>
      <div class="va-gap"><ProviderPick v-model:value="provider" /></div>
      <div class="va-tools">
        <b>{{ tr('分组顺序') }}</b>
        <a-button
          size="small"
          :disabled="groups.length >= 32"
          @click="groups.push([])"
        >
          <PlusOutlined />
          {{ tr('添加分组') }}
        </a-button>
      </div>
      <div
        v-for="(group, i) in groups"
        :key="i"
        class="va-row va-gap"
      >
        <span>{{ tr('分组') }} {{ i + 1 }}</span>
        <a-select
          v-model:value="groups[i]"
          mode="multiple"
          class="va-flex"
          :aria-label="tr('选择已启用任务')"
          option-filter-prop="label"
          show-search
          :placeholder="tr('选择已启用任务')"
          :options="choices(i)"
        />
        <a-button
          :disabled="groups.length <= 1"
          type="text"
          danger
          :aria-label="tr('删除分组')"
          @click="groups.splice(i, 1)"
        >
          <DeleteOutlined />
        </a-button>
      </div>
      <div class="va-section">{{ tr('观察与自动回滚条件') }}</div>
      <div class="va-form va-gap">
        <label
          class="va-field"
          v-for="field in limits"
          :key="field.key"
        >
          {{ tr(field.name) }}
          <a-input-number
            v-model:value="policy[field.key]"
            :min="field.min"
            :max="field.max"
            :precision="0"
          />
        </label>
      </div>
      <a-popconfirm
        :title="tr('确认准备灰度计划并占用预热资源？')"
        @confirm="prepare"
      >
        <a-button
          type="primary"
          :loading="saving"
          :disabled="!valid"
        >
          {{ tr('校验并预热') }}
        </a-button>
      </a-popconfirm>
    </template>
  </a-drawer>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, onMounted, onBeforeUnmount } from 'vue'
import { DeleteOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue'
import { useWorkspace, useAction } from '../workspace'
import type { Rollout, Provider, Summary } from '../api/types'
import { api, errorText } from '../api'
import { tr, term, when, providerKey } from '../format'
import { identifier } from '../editor/graph'
import ProviderPick from '../editor/ProviderPick.vue'
import StatusTag from './StatusTag.vue'
import RecordView from './RecordView.vue'
const { state, can, routeTo, refresh } = useWorkspace()
const { saving, failure, run } = useAction()
const allowed = computed(() => can('publish') && state.status.play && (state.scope === 'live' || can('save')))
const plans = shallowRef<Rollout[]>([]),
  active = shallowRef<Rollout>()
const open = ref(false),
  creating = ref(false),
  loading = ref(false)
const id = ref(''),
  placement = ref('main'),
  provider = ref<Provider>(),
  reason = ref(''),
  problem = ref('')
const groups = ref<string[][]>([[]])
const candidates = shallowRef<Summary[]>([])
const defaults = () => ({
  min_frames_per_source: 10,
  observe_ms: 5000,
  max_drops: 0,
  max_p95_ms: 1000,
  readiness_timeout_ms: 90000
})
const policy = ref(defaults())
const limits = [
  { key: 'min_frames_per_source', name: '每路最少帧数', min: 1, max: 1000000 },
  { key: 'observe_ms', name: '观察时间（ms）', min: 0, max: 86400000 },
  { key: 'max_drops', name: '每路最大过载丢帧', min: 0, max: 1000000 },
  { key: 'max_p95_ms', name: '合批至投递最大 P95（ms）', min: 1, max: 60000 },
  { key: 'readiness_timeout_ms', name: '就绪超时（ms）', min: 1000, max: 86400000 }
] as const
const valid = computed(
  () =>
    identifier.test(id.value) &&
    identifier.test(placement.value) &&
    !!provider.value &&
    groups.value.every((g) => g.length > 0 && g.length <= 16) &&
    groups.value.flat().length <= 64
)
const actions = computed(() => {
  switch (active.value?.state) {
    case 'READY':
    case 'OBSERVING':
    case 'APPLYING':
      return ['advance', 'rollback']
    case 'COMPLETE':
      return ['rollback', 'finalize']
    case 'ROLLBACK_PENDING':
    case 'ROLLING_BACK':
      return ['rollback']
    default:
      return []
  }
})
const client = api(state.scope)
function stage(name: string) {
  const target = active.value?.targets?.[name]
  return target && typeof target === 'object' && 'stage' in target ? String(target.stage) : ''
}
function choices(i: number) {
  const others = new Set(groups.value.flatMap((g, j) => (j === i ? [] : g)))
  return candidates.value.map((g) => ({
    label: g.graph + ' · r' + g.revision,
    value: g.graph,
    disabled: others.has(g.graph)
  }))
}
function confirmText(action: string) {
  return action === 'finalize'
    ? tr('关闭回滚窗口后，不能从本计划回滚。是否继续？')
    : action === 'rollback'
    ? tr('确认按计划恢复已变更的任务？')
    : tr('确认校验观察结果并推进灰度计划？')
}
let ctl: AbortController | undefined
async function reload() {
  ctl?.abort()
  const request = new AbortController()
  ctl = request
  loading.value = true
  problem.value = ''
  try {
    const list = await api(state.scope, request.signal).rollouts()
    if (!request.signal.aborted) plans.value = list
  } catch (e) {
    if (!request.signal.aborted) problem.value = errorText(e)
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}
onMounted(reload)
onBeforeUnmount(() => ctl?.abort())
function hide() {
  if (!saving.value) {
    open.value = false
    active.value = undefined
    failure.value = ''
    reason.value = ''
  }
}
function show(row: Rollout) {
  open.value = true
  creating.value = false
  reason.value = ''
  void run(async () => {
    active.value = await client.rollout(row.id)
  })
}
function create() {
  creating.value = true
  active.value = undefined
  open.value = true
  candidates.value = state.graphs.filter((g) => g.target === 'RUNNING')
  id.value = ''
  placement.value = 'main'
  groups.value = [[]]
  provider.value = undefined
  policy.value = defaults()
  failure.value = ''
}
function prepare() {
  if (!valid.value) return
  void run(async () => {
    const data = await client.prepare({
      id: id.value,
      placement: placement.value,
      provider: provider.value,
      ...policy.value,
      groups: groups.value.map((g) =>
        g.map((graph) => ({ graph, expected: candidates.value.find((c) => c.graph === graph)?.revision }))
      )
    })
    creating.value = false
    active.value = await client.rollout(data.id)
    await reload()
  }, '灰度计划已准备')
}
function advance(action: string) {
  const current = active.value
  if (!current || !actions.value.includes(action) || !reason.value.trim()) return
  void run(async () => {
    const data = await client.step(current, action, reason.value.trim())
    reason.value = ''
    active.value = await client.rollout(data.id)
    await Promise.all([reload(), refresh()])
  }, '灰度状态已更新')
}
</script>

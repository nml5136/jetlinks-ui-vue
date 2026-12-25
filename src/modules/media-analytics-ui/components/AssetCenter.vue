<template>
  <div class="va-tools">
    <a-space wrap>
      <a-input-search
        v-model:value="search"
        style="width: 238px"
        allow-clear
        :placeholder="tr('查找名称、标识或版本')"
      />
      <a-select
        v-model:value="status"
        style="width: 134px"
        allow-clear
        :placeholder="tr('生命周期')"
        :options="states"
      />
      <a-select
        v-if="kind === 'template'"
        v-model:value="scene"
        style="width: 148px"
        allow-clear
        :placeholder="tr('业务场景')"
        :options="scenes"
      />
      <a-select
        v-if="kind === 'model'"
        v-model:value="capability"
        style="width: 210px"
        allow-clear
        :placeholder="tr('模型能力')"
        :options="capabilities"
      />
    </a-space>
    <a-space wrap>
      <a-button
        v-if="kind === 'model'"
        :disabled="compare.length !== 2"
        @click="comparing = true"
      >
        {{ tr('对比版本') }} · {{ compare.length }}/2
      </a-button>
      <a-button
        v-if="can('manage') && kind !== 'plugin'"
        type="primary"
        @click="edit()"
      >
        <PlusOutlined />
        {{ tr('注册') }}{{ term(kind) }}
      </a-button>
    </a-space>
  </div>
  <a-alert
    v-if="kind === 'plugin'"
    class="va-gap"
    type="info"
    show-icon
    :message="
      tr('本机审核安装插件后，刷新目录即可使用。浏览器不接收可执行文件。') +
      ' ' +
      (state.discovery?.extension_abi || '')
    "
  />
  <a-table
    :data-source="rows"
    :row-key="refKey"
    :pagination="{ pageSize: 10, showSizeChanger: false }"
    :scroll="{ x: 880 }"
  >
    <a-table-column
      v-if="kind === 'model'"
      :title="tr('对比')"
      :width="64"
    >
      <template #default="{ record }">
        <a-checkbox
          :aria-label="tr('对比') + refKey(record)"
          :checked="matches(record)"
          :disabled="!matches(record) && compare.length >= 2"
          @change="toggle(record)"
        />
      </template>
    </a-table-column>
    <a-table-column
      :title="tr('名称 / 标识')"
      :width="200"
    >
      <template #default="{ record }">
        <button
          class="va-link"
          @click="show(record)"
        >
          {{ record.definition.title }}
        </button>
        <div class="va-muted">{{ record.id }}</div>
      </template>
    </a-table-column>
    <a-table-column
      :title="tr('版本')"
      data-index="version"
      :width="96"
    />
    <a-table-column :title="tr('能力与依赖')">
      <template #default="{ record }">
        <a-tag
          v-for="tag in tags(record)"
          :key="tag"
        >
          {{ tag }}
        </a-tag>
        <small
          v-if="!tags(record).length"
          class="va-muted"
        >
          {{ record.definition.description || short(record.digest) }}
        </small>
      </template>
    </a-table-column>
    <a-table-column
      :title="tr('状态')"
      :width="94"
    >
      <template #default="{ record }"><StatusTag :value="record.status" /></template>
    </a-table-column>
    <a-table-column
      :title="tr('最近变更')"
      :width="170"
    >
      <template #default="{ record }">{{ when(record.updated_ms) }}</template>
    </a-table-column>
    <a-table-column
      :title="tr('操作')"
      fixed="right"
      :width="208"
    >
      <template #default="{ record }">
        <a-space wrap>
          <button
            class="va-link"
            @click="show(record)"
          >
            {{ tr('详情') }}
          </button>
          <button
            v-if="can('manage') && kind !== 'plugin'"
            class="va-link"
            @click="edit(record)"
          >
            {{ tr('新版本') }}
          </button>
          <button
            v-if="['model', 'template'].includes(kind) && record.status === 'RELEASED' && can('save')"
            class="va-link"
            @click="launch(record)"
          >
            {{ tr('创建任务') }}
          </button>
        </a-space>
      </template>
    </a-table-column>
    <template #emptyText><a-empty :description="tr('当前目录暂无匹配版本')" /></template>
  </a-table>
  <a-drawer
    :open="!!detail"
    :title="detail?.definition.title"
    width="min(766px,100vw)"
    root-class-name="va-dialog"
    :mask-closable="!saving"
    @close="hide"
  >
    <template v-if="detail">
      <div class="va-tools">
        <a-space wrap>
          <b>{{ refKey(detail) }}</b>
          <StatusTag :value="detail.status" />
        </a-space>
        <a-button
          v-if="can('manage') && kind !== 'plugin'"
          @click="edit(detail)"
        >
          {{ tr('注册新版本') }}
        </a-button>
      </div>
      <a-alert
        v-if="failure"
        :message="failure"
        type="error"
        class="va-gap"
        show-icon
      />
      <div class="va-kv va-gap">
        <span>{{ tr('说明') }}</span>
        <span>{{ detail.definition.description || '—' }}</span>
        <span>{{ tr('版本摘要') }}</span>
        <span>{{ detail.digest }}</span>
        <span>{{ tr('依赖版本') }}</span>
        <span>{{ detail.dependencies?.map(refKey).join(' · ') || '—' }}</span>
      </div>
      <div
        v-if="mayChange && next.length"
        class="va-gap"
      >
        <div class="va-row va-gap">
          <a-select
            v-model:value="target"
            :aria-label="tr('变更状态')"
            :options="next"
            :placeholder="tr('变更状态')"
            style="width: 140px"
          />
          <a-input
            v-model:value="reason"
            class="va-flex"
            :maxlength="256"
            :placeholder="tr('填写变更原因')"
          />
          <a-popconfirm
            :title="tr('确认变更此版本的生命周期？') + ' ' + term(target)"
            @confirm="transition"
          >
            <a-button
              :type="target === 'RETIRED' ? 'default' : 'primary'"
              :danger="target === 'RETIRED'"
              :loading="saving"
              :disabled="!target || !reason.trim()"
            >
              {{ tr('提交变更') }}
            </a-button>
          </a-popconfirm>
        </div>
        <a-alert
          v-if="target === 'RETIRED'"
          type="warning"
          show-icon
          :message="tr('退役后不能再次启用，请先检查任务引用及回滚窗口。')"
        />
      </div>
      <a-skeleton
        v-if="loading"
        active
      />
      <template v-else>
        <template v-if="detail.engines">
          <div class="va-section">{{ tr('引擎变体') }}</div>
          <div
            v-for="(engine, name) in detail.engines"
            :key="name"
            class="va-list-line"
          >
            <div class="va-row">
              <b>{{ name }}</b>
              <a-tag color="blue">{{ engine.family }}</a-tag>
              {{ engine.width }} × {{ engine.height }} · {{ engine.precision }} · Batch {{ engine.batch }}
            </div>
            <div class="va-muted">{{ engine.gpu }} · SM {{ engine.sm }} · TensorRT {{ engine.trt }}</div>
            <div class="va-muted va-mono">{{ tr('引擎摘要') }} · {{ engine.engine_sha }}</div>
            <RecordView
              :value="engine"
              :title="tr('完整引擎信息')"
            />
          </div>
        </template>
        <GraphView
          v-if="detail.definition.graph?.nodes"
          :nodes="detail.definition.graph.nodes"
          :bindings="detail.definition.graph.bindings"
        />
        <GraphView
          v-if="detail.definition.nodes"
          :nodes="detail.definition.nodes"
        />
        <div
          v-if="detail.definition.parameters"
          class="va-section"
        >
          {{ tr('可配置参数') }}
        </div>
        <div
          v-for="(p, k) in detail.definition.parameters"
          :key="k"
          class="va-row va-list-line"
        >
          <b>{{ p.title || k }}</b>
          <a-tag>{{ p.type }}</a-tag>
          {{ p.default ?? tr('必填') }} {{ p.unit }}
          <span class="va-muted">{{ p.description }}</span>
        </div>
        <RecordView
          :value="detail.definition"
          :title="tr('版本定义')"
        />
        <RecordView
          :value="detail.usage || []"
          :title="tr('任务与灰度引用') + ' · ' + (detail.usage?.length || 0)"
        />
        <div class="va-section">{{ tr('变更记录') }}</div>
        <div
          v-for="h in detail.history"
          :key="String(h.seq)"
          class="va-row va-list-line"
        >
          <small class="va-muted">{{ when(Number(h.at_ms)) }}</small>
          <StatusTag :value="String(h.new)" />
          {{ h.reason }}
        </div>
      </template>
    </template>
  </a-drawer>
  <a-drawer
    :open="comparing"
    :title="tr('模型版本对比')"
    width="min(880px,100vw)"
    root-class-name="va-dialog"
    @close="comparing = false"
  >
    <template v-if="comparing && compare.length === 2">
      <a-alert
        v-if="!sameDataset"
        class="va-gap"
        type="warning"
        show-icon
        :message="tr('未确认相同数据集版本，登记指标只供查阅。请用相同样本做对照试验。')"
      />
      <div class="va-pair">
        <div
          v-for="a in compare"
          :key="refKey(a)"
        >
          <div class="va-title">{{ assetLabel(a) }}</div>
          <div class="va-muted">{{ refKey(a) }} · {{ refKey(a.definition.dataset) || tr('未关联数据集') }}</div>
          <div class="va-row">
            <a-tag
              v-for="t in tags(a)"
              :key="t"
            >
              {{ t }}
            </a-tag>
          </div>
          <RecordView
            :value="a.definition.variants"
            :title="tr('引擎变体')"
          />
        </div>
      </div>
      <h3 class="va-section">{{ tr('登记指标') }}</h3>
      <a-table
        :data-source="measures"
        row-key="id"
        :pagination="false"
        size="small"
      >
        <a-table-column
          :title="tr('指标')"
          data-index="id"
        />
        <a-table-column
          v-for="(a, i) in compare"
          :key="refKey(a)"
          :title="refKey(a)"
          align="right"
        >
          <template #default="{ record }">{{ numeric(record.values[i]) }}</template>
        </a-table-column>
      </a-table>
      <a-button
        v-if="state.scope === 'test'"
        style="margin-top: 12px"
        @click="routeTo('lab')"
      >
        {{ tr('前往算法实验室') }}
      </a-button>
    </template>
  </a-drawer>
  <AssetEditor
    v-if="editor"
    :kind="kind"
    :base="editor.base"
    @close="editor = undefined"
    @success="created"
  />
</template>
<script setup lang="ts">
import { ref, shallowRef, computed, watch, onBeforeUnmount } from 'vue'
import { PlusOutlined } from '@ant-design/icons-vue'
import { useWorkspace, useAction } from '../workspace'
import { api, errorText } from '../api'
import type { Asset, Kind } from '../api/types'
import { term, tr, numeric, assetLabel, when, short, refKey } from '../format'
import StatusTag from './StatusTag.vue'
import RecordView from './RecordView.vue'
import GraphView from './GraphView.vue'
import AssetEditor from '../editor/AssetEditor.vue'
const props = defineProps<{ kind: Kind }>()
const { state, can, refresh, routeTo } = useWorkspace()
const { saving, failure, run } = useAction()
const lifecycle: Record<string, string[]> = {
  DRAFT: ['VALIDATED', 'RETIRED'],
  VALIDATED: ['RELEASED', 'RETIRED'],
  RELEASED: ['DISABLED', 'RETIRED'],
  DISABLED: ['RELEASED', 'RETIRED'],
  RETIRED: []
}
const mayChange = computed(() => can('manage') && (state.scope === 'test' || can('publish')))
const search = ref(''),
  status = ref<string>(),
  scene = ref<string | undefined>(props.kind === 'template' ? state.scene : undefined)
const capability = ref<string>()
const states = computed(() => Object.keys(lifecycle).map((value) => ({ label: term(value), value })))
const scenes = computed(() =>
  ['personnel', 'instrument', 'equipment', 'spatial'].map((value) => ({ label: term(value), value }))
)
const all = computed(() => state.assets.filter((a) => a.kind === props.kind))
const capabilities = computed(() =>
  [...new Set(all.value.flatMap((a) => Object.keys(a.definition.capabilities || {})))].map((value) => ({
    label: value,
    value
  }))
)
const rows = computed(() =>
  all.value
    .filter(
      (a) =>
        (!scene.value || a.definition.scenes?.includes(scene.value)) &&
        (!status.value || a.status === status.value) &&
        (!capability.value || Object.hasOwn(a.definition.capabilities || {}, capability.value)) &&
        [a.id, a.version, a.definition.title].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())
    )
    .sort((a, b) => b.updated_ms - a.updated_ms)
)
const detail = shallowRef<Asset>(),
  editor = shallowRef<{ base?: Asset }>()
const reason = ref(''),
  target = ref<string>(),
  loading = ref(false)
const next = computed(() =>
  (lifecycle[detail.value?.status || ''] || []).map((value) => ({ value, label: term(value) }))
)
const compare = shallowRef<Asset[]>([]),
  comparing = ref(false)
const dataset = computed(() => compare.value.map((a) => refKey(a.definition.dataset)))
const sameDataset = computed(
  () => dataset.value.length === 2 && !!dataset.value[0] && dataset.value[0] === dataset.value[1]
)
const measures = computed(() =>
  [...new Set(compare.value.flatMap((a) => Object.keys(a.definition.metrics || {})))].map((id) => ({
    id,
    values: compare.value.map((a) => a.definition.metrics?.[id])
  }))
)
const matches = (a: Asset) => compare.value.some((c) => refKey(c) === refKey(a))
function toggle(a: Asset) {
  compare.value = matches(a) ? compare.value.filter((c) => refKey(c) !== refKey(a)) : [...compare.value, a].slice(-2)
}
watch(
  () => state.reload,
  () => {
    compare.value = compare.value.map((a) => all.value.find((v) => refKey(v) === refKey(a)) || a)
  }
)
function tags(a: Asset) {
  const d = a.definition
  if (a.kind === 'model') return Object.entries(d.capabilities || {}).map(([k, v]) => k + ' / ' + v)
  if (a.kind === 'template') return d.scenes?.map(term) || []
  if (a.kind === 'review') return d.triggers?.map(term) || []
  if (a.kind === 'behavior') return [Object.values(d.inputs || {}).join(' + ') + ' → ' + term(d.output)]
  if (a.kind === 'plugin') return [term(d.input) + ' → ' + term(d.output)]
  return []
}
function launch(a: Asset) {
  state.editor = props.kind === 'template' ? { mode: 'template', template: a } : { mode: 'custom', model: a }
}
let request: AbortController | undefined
function hide() {
  request?.abort()
  detail.value = undefined
  failure.value = ''
}
onBeforeUnmount(() => request?.abort())
async function show(a: Asset) {
  request?.abort()
  const ctl = new AbortController()
  request = ctl
  detail.value = a
  failure.value = ''
  reason.value = ''
  target.value = undefined
  loading.value = true
  try {
    const result = await api(state.scope, ctl.signal).detail(a)
    if (!ctl.signal.aborted) detail.value = result
  } catch (e) {
    if (!ctl.signal.aborted) failure.value = errorText(e)
  } finally {
    if (!ctl.signal.aborted) loading.value = false
  }
}
function edit(a?: Asset) {
  hide()
  editor.value = { base: a }
}
async function created(a: Asset) {
  editor.value = undefined
  await refresh()
  await show(a)
}
function transition() {
  const a = detail.value,
    t = target.value
  if (!a || !t || !reason.value.trim()) return
  void run(async () => {
    const result = await api(state.scope).transition(a, t, reason.value.trim())
    await refresh()
    if (detail.value === a) await show(result)
  }, '版本状态已变更')
}
</script>

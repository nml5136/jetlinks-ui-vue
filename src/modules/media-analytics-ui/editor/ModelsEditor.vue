<template>
  <div class="va-tools">
    <div>
      <strong>{{ tr('推理模型') }}</strong>
      <span class="va-muted">{{ tr('同路视频共享基础检测和跟踪结果') }}</span>
    </div>
    <a-space wrap>
      <a-button
        :loading="catalogLoading"
        :disabled="state.loading"
        @click="refreshCatalog"
      >
        <ReloadOutlined />
        {{ tr('刷新模型版本') }}
      </a-button>
      <a-button
        :disabled="(graph.models?.length || 0) >= 24"
        @click="add"
      >
        <PlusOutlined />
        {{ tr('添加模型节点') }}
      </a-button>
    </a-space>
  </div>
  <a-alert
    v-if="modelHint && !catalogLoading && graph.models?.some((m) => !m.artifact && !m.provider)"
    class="va-gap"
    type="warning"
    show-icon
    :message="modelHint"
  >
    <template
      v-if="modelsUrl"
      #action
    >
      <a-button
        :href="modelsUrl"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ tr('模型仓库') }}
        <ExportOutlined />
      </a-button>
    </template>
  </a-alert>
  <a-empty
    v-if="!graph.models?.length"
    :description="tr('仪表、画质等任务可以不挂载模型')"
  />
  <div
    v-for="(m, i) in graph.models"
    :key="i"
    class="va-list-line"
  >
    <div class="va-row">
      <a-input
        :value="m.id"
        style="width: 150px"
        :aria-label="tr('模型节点')"
        @change="(e) => rename(m, e.target.value || '')"
      />
      <a-select
        style="width: 145px"
        :aria-label="tr('推理位置')"
        :options="modes"
        :value="m.mode"
        @change="(v) => mode(m, String(v))"
      />
      <div class="va-flex">
        <ProviderPick
          :value="m.provider"
          @update:value="
            (p) => {
              m.provider = p
              delete m.artifact
            }
          "
        />
      </div>
      <a-popconfirm
        :title="tr('删除节点后，请检查引用它的算法。')"
        @confirm="graph.models?.splice(i, 1)"
      >
        <a-button
          type="text"
          danger
          :aria-label="tr('删除模型节点')"
        >
          <DeleteOutlined />
        </a-button>
      </a-popconfirm>
    </div>
    <span
      class="va-muted"
      v-if="m.artifact"
    >
      {{ tr('固定引擎摘要') }} · {{ m.artifact }}
    </span>
    <div
      v-if="m.selector"
      class="va-form"
      style="margin-top: 12px"
    >
      <label class="va-field">
        {{ tr('裁剪上游') }}
        <a-select
          v-model:value="m.selector.via"
          allow-clear
          :placeholder="tr('主跟踪目标')"
          :options="labelOptions(graph.models?.filter((o) => o !== m && o.mode === 'object') || [])"
        />
      </label>
      <label class="va-field">
        {{ tr('裁剪类别') }}
        <a-select
          mode="tags"
          :token-separators="[',', '，']"
          v-model:value="m.selector.labels"
        />
      </label>
      <label class="va-field">
        {{ tr('最低置信度') }}
        <a-input-number
          v-model:value="m.selector.min_score"
          :min="0"
          :max="1"
          :step="0.05"
        />
      </label>
      <label class="va-field">
        {{ tr('每帧最大目标数') }}
        <a-input-number
          v-model:value="m.limit"
          :min="1"
          :max="128"
          :precision="0"
        />
      </label>
    </div>
  </div>
</template>
<script setup lang="ts">
import { PlusOutlined, DeleteOutlined, ExportOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { Graph, Placement } from '../api/types'
import { term, tr } from '../format'
import { pageName } from '../routing'
import { useWorkspace } from '../workspace'
import { unique, labelOptions } from './graph'
import ProviderPick from './ProviderPick.vue'
const props = defineProps<{ graph: Graph }>()
const { state, modelHint, catalogLoading, refreshCatalog } = useWorkspace()
const router = useRouter()
const modelsUrl = computed(() => {
  const directory = router.hasRoute('video-analytics')
  const name = directory ? pageName('models') : 'video-analysis'
  if (router.hasRoute(name))
    return router.resolve({ name, query: { space: state.scope, section: directory ? undefined : 'models' } }).href
})
const modes = computed(() => ['primary', 'frame', 'object', 'field'].map((value) => ({ value, label: term(value) })))
// V4 requires tracking exactly when the graph has a primary detector.
watch(
  () => !!props.graph.models?.some((m) => m.mode === 'primary'),
  (primary) => {
    const pipeline = props.graph.pipeline
    if (!primary) pipeline.tracker = 'off'
    else if (pipeline.tracker === 'off') pipeline.tracker = 'nvdcf'
  }
)
function add() {
  const items = (props.graph.models ??= [])
  items.push({ id: unique(items, 'model'), mode: items.length ? 'frame' : 'primary' })
}
function rename(m: Placement, id: string) {
  if (props.graph.models?.some((r) => r !== m && r.id === id)) return
  for (const n of props.graph.nodes) {
    if (n.model === m.id) n.model = id
    if (n.pose === m.id) n.pose = id
  }
  for (const p of props.graph.points || []) {
    if (p.digital?.ocr === m.id && p.digital) p.digital.ocr = id
    if (p.locator === m.id) p.locator = id
  }
  for (const other of props.graph.models || [])
    if (other.selector?.via === m.id && other.selector) other.selector.via = id
  m.id = id
}
function mode(m: Placement, value: string) {
  m.mode = value
  if (value === 'object') m.selector = { labels: ['person'], min_score: 0 }
  else delete m.selector
}
</script>

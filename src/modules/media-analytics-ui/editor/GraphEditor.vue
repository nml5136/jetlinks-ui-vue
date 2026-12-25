<template>
  <div class="va-tools">
    <div class="va-row va-flex">
      <a-select
        v-model:value="op"
        style="min-width: 220px"
        show-search
        :aria-label="tr('选择算子')"
        option-filter-prop="label"
        :options="operators"
      />
      <a-button
        :disabled="!op || graph.nodes.length >= 256"
        @click="add"
      >
        <PlusOutlined />
        {{ tr('添加节点') }}
      </a-button>
    </div>
    <div class="va-row">
      <span class="va-muted">{{ tr('参考画面') }}</span>
      <a-select
        v-if="graph.sources.length > 1"
        v-model:value="camera"
        :options="labelOptions(graph.sources)"
        style="width: 140px"
      />
      <ReferenceImage
        :key="camera"
        :device-id="device"
        @update:image="(v) => (image = v)"
      />
    </div>
  </div>
  <GraphView
    :nodes="graph.nodes"
    :bindings="graph.bindings"
    editable
    :selected="selected?.id"
    @select="select"
  />
  <template v-if="selected">
    <div
      class="va-tools"
      style="margin-top: 20px"
    >
      <a-space wrap>
        <b>{{ term(selected.op) }}</b>
        <a-input
          style="width: 170px"
          :aria-label="tr('节点标识')"
          :value="selected.id"
          @change="(e) => rename(e.target.value || '')"
        />
        <small
          v-if="metadata"
          class="va-muted"
        >
          {{ tr('输出') }} · {{ metadata.outputs.map(term).join(' / ') }}
        </small>
      </a-space>
      <a-space>
        <a-button
          @click="bind"
          size="small"
        >
          {{ tr('绑定业务') }}
        </a-button>
        <a-popconfirm
          v-if="!references.length"
          :title="tr('删除当前节点？')"
          @confirm="remove"
        >
          <a-button
            danger
            type="link"
            size="small"
          >
            {{ tr('删除') }}
          </a-button>
        </a-popconfirm>
        <a-tooltip
          v-else
          :title="tr('请先解除引用') + ' · ' + references.join(', ')"
        >
          <span class="va-muted">{{ tr('已被引用') }}</span>
        </a-tooltip>
      </a-space>
    </div>
    <div class="va-form va-gap">
      <label
        v-if="metadata?.max_dependencies"
        class="va-field va-full"
      >
        {{ tr('上游节点（按选择顺序）') }} · {{ metadata.min_dependencies }} – {{ metadata.max_dependencies }} ·
        {{ metadata.inputs.join(' / ') }}
        <a-select
          mode="multiple"
          show-search
          :value="selected.deps || []"
          :options="upstream"
          :aria-label="tr('上游节点')"
          @change="setUpstream"
        />
      </label>
      <label
        v-if="custom"
        class="va-field"
      >
        {{ term(custom) }}
        <a-select
          :value="refKey(selected.behavior || selected.call?.plugin) || undefined"
          :options="available.map((a) => ({ label: assetLabel(a), value: refKey(a) }))"
          :placeholder="tr('选择已发布版本')"
          :aria-label="tr('选择已发布版本')"
          @change="pick"
        />
      </label>
      <label
        v-for="(type, key) in asset?.definition.inputs"
        :key="key"
        class="va-field"
      >
        {{ key }} · {{ type }}
        <a-select
          v-if="selected.inputs"
          v-model:value="selected.inputs[key]"
          :options="upstream"
          :aria-label="String(key)"
        />
      </label>
    </div>
    <FieldsForm
      v-if="asset && custom && selected.op === 'behavior'"
      :definitions="asset.definition.parameters || {}"
      :values="selected.params || {}"
      :image="image"
      @update:values="setParams"
    />
    <FieldsForm
      v-else-if="asset && selected.call"
      :definitions="asset.definition.parameters || {}"
      v-model:values="selected.call.params"
      :image="image"
    />
    <FieldsForm
      :key="index"
      :definitions="fields"
      :required="schema?.required"
      :values="selected"
      :image="image"
      :options="choices"
      @update:values="v=>graph.nodes[index]=v as Operator"
    />
    <div v-if="selected.op === 'inside'">
      <div class="va-section">
        {{ tr('排除区域') }}
        <a-button
          type="link"
          size="small"
          @click="appendZone"
        >
          {{ tr('增加排除区') }}
        </a-button>
      </div>
      <div
        v-for="(zone, i) in exclusions"
        :key="i"
        class="va-gap"
      >
        <DrawPlane
          :model-value="zone"
          kind="polygon"
          :image="image"
          :overlays="mainZone"
          @update:model-value="v=>exclusions[i]=v as Area"
        />
        <a-button
          type="link"
          danger
          size="small"
          @click="exclusions.splice(i, 1)"
        >
          {{ tr('删除排除区') }}
        </a-button>
      </div>
    </div>
    <RecordView
      :title="tr('节点定义')"
      :value="selected"
    />
  </template>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { PlusOutlined } from '@ant-design/icons-vue'
import type { Area, Fields, Graph, Operator } from '../api/types'
import { tr, term, assetLabel, refKey, refOf } from '../format'
import { useWorkspace } from '../workspace'
import { unique, labelOptions, dependants, renameNode, bindingFor } from './graph'
import ReferenceImage from './ReferenceImage.vue'
import FieldsForm from './FieldsForm.vue'
import GraphView from '../components/GraphView.vue'
import RecordView from '../components/RecordView.vue'
import DrawPlane from './DrawPlane.vue'
const props = defineProps<{ graph: Graph }>()
const emit = defineEmits<{ binding: [id: string] }>()
const { state, inputs } = useWorkspace()
const op = ref('objects')
const image = ref('')
const camera = ref(props.graph.sources[0]?.id)
const device = computed(
  () => inputs.value.find((x) => x.value === props.graph.sources.find((s) => s.id === camera.value)?.ref)?.deviceId
)
const operators = computed(() =>
  Object.keys(state.discovery?.operator_metadata || {}).map((value) => ({ value, label: term(value) + ' · ' + value }))
)
const index = ref(Math.max(0, props.graph.nodes.length - 1))
const selected = computed(() => props.graph.nodes[index.value])
const metadata = computed(() => state.discovery?.operator_metadata[selected.value?.op])
const schema = computed(() => state.discovery?.operator_schema.$defs[metadata.value?.schema?.split('/').pop() || ''])
const fields = computed(() =>
  Object.fromEntries(
    Object.entries(schema.value?.properties || {}).filter(
      ([k]) => !['id', 'op', 'deps', 'inputs', 'params', 'behavior', 'call', 'exclude'].includes(k)
    )
  )
)
const custom = computed(() =>
  selected.value?.op === 'behavior' ? 'behavior' : selected.value?.op === 'extension' ? 'plugin' : ''
)
const available = computed(() =>
  state.assets.filter((a) => a.kind === custom.value && a.status === 'RELEASED' && a.definition.input !== 'rgb')
)
const asset = computed(() =>
  available.value.find((a) => refKey(a) === refKey(selected.value?.behavior || selected.value?.call?.plugin))
)
const references = computed(() => (selected.value ? dependants(props.graph, selected.value) : []))
const choices = computed(() => {
  const models = props.graph.models || []
  return {
    model: labelOptions(models),
    pose: labelOptions(models),
    point: labelOptions(
      (props.graph.points || []).filter(
        (p) =>
          (selected.value?.op === 'reading') ===
          (p.kind === 'analog' || p.kind === 'digital' || p.output === 'measurement')
      )
    )
  }
})
const exclusions = computed(() => (Array.isArray(selected.value?.exclude) ? (selected.value.exclude as Area[]) : []))
const mainZone = computed(() => (Array.isArray(selected.value?.zone) ? [selected.value.zone as Area] : []))
const upstream = computed(() => {
  const blocked = new Set([selected.value?.id])
  // Exclude transitive downstream nodes as well as the current node.
  for (let changed = true; changed; ) {
    changed = false
    for (const node of props.graph.nodes) {
      if (blocked.has(node.id)) continue
      if ([...(node.deps || []), ...Object.values(node.inputs || {})].some((id) => blocked.has(id))) {
        blocked.add(node.id)
        changed = true
      }
    }
  }
  return props.graph.nodes
    .filter((n) => !blocked.has(n.id))
    .map((n) => ({ label: n.id + ' · ' + term(n.op), value: n.id }))
})
function select(id: string) {
  index.value = props.graph.nodes.findIndex((n) => n.id === id)
}
function rename(id: string) {
  if (selected.value) renameNode(props.graph, selected.value, id)
}
function pick(value: unknown) {
  const a = available.value.find((x) => refKey(x) === value)
  if (!a) return
  if (a.kind === 'behavior') Object.assign(selected.value, { inputs: {}, behavior: refOf(a), params: {} })
  else selected.value.call = { plugin: refOf(a), params: {} }
}
function setParams(v: Fields) {
  selected.value.params = v
}
function setUpstream(v: unknown) {
  if (Array.isArray(v)) selected.value.deps = v.slice(-(metadata.value?.max_dependencies || 1))
}
function appendZone() {
  if (!Array.isArray(selected.value.exclude)) selected.value.exclude = []
  ;(selected.value.exclude as Area[]).push([])
}
function add() {
  const prev = selected.value
  const meta = state.discovery?.operator_metadata[op.value]
  const node: Operator = { op: op.value, id: unique(props.graph.nodes, op.value) }
  if (meta?.min_dependencies && prev) node.deps = [prev.id]
  if (node.op === 'objects') {
    node.model = props.graph.models?.find((m) => m.mode === 'primary')?.id
    node.labels = ['person']
  }
  if (node.op === 'behavior') node.inputs = {}
  props.graph.nodes.push(node)
  index.value = props.graph.nodes.length - 1
}
function remove() {
  if (references.value.length) return
  props.graph.nodes.splice(index.value, 1)
  index.value = Math.max(0, index.value - 1)
}
function bind() {
  const b = bindingFor(props.graph, selected.value, camera.value)
  props.graph.bindings.push(b)
  emit('binding', b.id)
}
</script>

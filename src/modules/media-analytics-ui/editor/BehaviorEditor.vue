<template>
  <MapEditor
    :title="tr('输入端口')"
    :value="definition.inputs"
    :key-name="tr('端口标识')"
    :value-name="tr('数据类型')"
    :choices="ports"
    @update:value="replaceInputs"
  />
  <div
    class="va-tools"
    style="margin-top: 16px"
  >
    <div class="va-row">
      <a-select
        v-model:value="op"
        :options="operators"
        :aria-label="tr('选择算子')"
        show-search
        option-filter-prop="label"
        style="width: 216px"
      />
      <a-button
        :disabled="nodes.length >= 64"
        @click="add"
      >
        <PlusOutlined />
        {{ tr('添加节点') }}
      </a-button>
    </div>
    <div class="va-row">
      <span class="va-muted">{{ tr('输出') }}</span>
      <a-select
        v-model:value="definition.root"
        :options="labelOptions(nodes)"
        style="width: 146px"
        :aria-label="tr('输出节点')"
      />
      <a-select
        v-model:value="definition.output"
        :options="outputs"
        style="width: 126px"
        :aria-label="tr('输出类型')"
      />
    </div>
  </div>
  <GraphView
    :nodes="drawing"
    editable
    :selected="node?.id"
    @select="select"
  />
  <div
    v-if="node"
    :key="node.id"
  >
    <div
      class="va-tools"
      style="margin-top: 12px"
    >
      <strong>{{ node.id }} · {{ term(node.op) }}</strong>
      <a-button
        type="link"
        danger
        @click="remove"
      >
        {{ tr('删除节点') }}
      </a-button>
    </div>
    <label
      class="va-field va-gap"
      v-if="meta?.max_dependencies"
    >
      {{ tr('上游节点（按选择顺序）') }} · {{ meta.min_dependencies }} – {{ meta.max_dependencies }}
      <a-select
        mode="multiple"
        :options="options"
        v-model:value="node.deps"
        :aria-label="tr('上游节点')"
      />
    </label>
    <div
      v-for="(field, key) in fields"
      :key="key"
      class="va-list-line"
    >
      <div class="va-tools">
        <b>{{ field.title || key }}</b>
        <a-checkbox
          v-if="fieldType(field)"
          :checked="!!parameter(node[key])"
          @change="(e) => toggle(String(key), field, e.target.checked)"
        >
          {{ tr('作为可配置参数') }}
        </a-checkbox>
      </div>
      <template v-if="parameter(node[key]) && param(node[key])">
        <div class="va-form">
          <label class="va-field">
            {{ tr('参数标识') }}
            <a-input
              disabled
              :value="parameter(node[key])"
            />
          </label>
          <label class="va-field">
            {{ tr('显示名称') }}
            <a-input
              :value="param(node[key])?.title"
              @change="(e) => setTitle(node[key], e.target.value)"
            />
          </label>
        </div>
      </template>
      <FieldsForm
        v-else
        :definitions="{ [key]: field }"
        :values="node"
        @update:values="v=>nodes[position]=v as Operator"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { message } from 'ant-design-vue'
import { PlusOutlined } from '@ant-design/icons-vue'
import type { Definition, Field, Operator } from '../api/types'
import { term, tr } from '../format'
import { useWorkspace } from '../workspace'
import { unique, labelOptions } from './graph'
import FieldsForm from './FieldsForm.vue'
import MapEditor from './MapEditor.vue'
import GraphView from '../components/GraphView.vue'
const props = defineProps<{ definition: Definition }>()
const { state } = useWorkspace()
const op = ref('inside'),
  position = ref(0)
const nodes = computed(() => props.definition.nodes || [])
const node = computed(() => nodes.value[position.value])
const meta = computed(() => state.discovery?.operator_metadata[node.value?.op])
const ports = computed(() =>
  ['track', 'scene', 'reading', 'device', 'boxes', 'cluster'].map((value) => ({ label: term(value), value }))
)
const outputs = computed(() => ['track', 'scene', 'pulse', 'cluster'].map((value) => ({ label: term(value), value })))
const operators = computed(() =>
  Object.keys(state.discovery?.operators || {})
    .filter((x) => x !== 'behavior')
    .map((value) => ({ label: term(value) + ' · ' + value, value }))
)
const drawing = computed(() => [
  ...Object.entries(props.definition.inputs || {}).map(([k, op]) => ({ id: '$' + k, op })),
  ...nodes.value
])
const options = computed(() => labelOptions(drawing.value.filter((n) => n !== node.value)))
const fields = computed(() => {
  const spec = state.discovery?.operator_schema.$defs[meta.value?.schema.split('/').pop() || '']
  return Object.fromEntries(Object.entries(spec?.properties || {}).filter(([k]) => !['id', 'deps', 'op'].includes(k)))
})
function replaceInputs(next: Record<string, string>) {
  const old = Object.keys(props.definition.inputs || {}),
    keys = Object.keys(next)
  if (old.length === keys.length)
    for (const n of nodes.value)
      if (n.deps)
        n.deps = n.deps.map((id) => {
          const index = old.indexOf(id.slice(1))
          return id.startsWith('$') && index >= 0 ? '$' + keys[index] : id
        })
  props.definition.inputs = next
}
function select(id: string) {
  const i = nodes.value.findIndex((n) => n.id === id)
  if (i >= 0) position.value = i
}
function add() {
  const id = unique(nodes.value, op.value)
  const deps = state.discovery?.operator_metadata[op.value]?.min_dependencies
    ? [node.value?.id || drawing.value[0]?.id].filter(Boolean)
    : []
  const list = (props.definition.nodes ??= [])
  list.push({ id, op: op.value, deps })
  props.definition.root = id
  position.value = list.length - 1
}
function remove() {
  const id = node.value.id
  if (nodes.value.some((n) => n.deps?.includes(id))) {
    message.warning(tr('请先解除下游算法引用'))
    return
  }
  const refs = Object.values(node.value).map(parameter).filter(Boolean)
  nodes.value.splice(position.value, 1)
  if (props.definition.root === id) props.definition.root = nodes.value.at(-1)?.id
  for (const k of refs)
    if (!nodes.value.some((n) => Object.values(n).some((v) => parameter(v) === k)))
      delete props.definition.parameters?.[k]
  position.value = Math.max(0, position.value - 1)
}
function parameter(v: unknown) {
  return v && typeof v === 'object' && '$param' in v && typeof v.$param === 'string' ? v.$param : ''
}
const param = (v: unknown) => props.definition.parameters?.[parameter(v)]
function setTitle(v: unknown, title?: string) {
  const item = param(v)
  if (item) item.title = title
}
function fieldType(f: Field) {
  const s = f.anyOf?.find((v) => v.type !== 'null') || f
  if (s.type === 'array' && s.items?.type === 'array' && s.items.maxItems === 2)
    return s.maxItems === 2 ? 'line' : 'polygon'
  if (s.type === 'array' && s.items?.type === 'string') return 'strings'
  return ['number', 'integer', 'string', 'boolean'].includes(s.type || '') ? s.type : undefined
}
function toggle(key: string, f: Field, enabled: boolean) {
  const params = (props.definition.parameters ??= {})
  if (enabled) {
    const name = unique(
      Object.keys(params).map((id) => ({ id })),
      key
    )
    params[name] = {
      type: fieldType(f),
      title: f.title || key,
      default: node.value[key] ?? f.default,
      minimum: f.minimum,
      maximum: f.maximum,
      choices: f.enum
    }
    node.value[key] = { $param: name }
  } else {
    const name = parameter(node.value[key])
    node.value[key] = params[name]?.default ?? undefined
    if (!nodes.value.some((n) => Object.values(n).some((v) => parameter(v) === name))) delete params[name]
  }
}
</script>

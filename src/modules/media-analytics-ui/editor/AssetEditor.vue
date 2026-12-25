<template>
  <a-drawer
    open
    width="min(860px,100vw)"
    :title="(base ? tr('注册新版本') : tr('注册')) + ' · ' + term(kind)"
    root-class-name="va-dialog"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    @close="emit('close')"
  >
    <a-alert
      v-if="base"
      type="info"
      class="va-gap"
      :message="tr('从已有定义复制。保存后创建独立的新版本，已运行任务继续使用原版本。')"
    />
    <div class="va-tools">
      <a-space wrap>
        <input
          ref="file"
          type="file"
          accept=".json,application/json"
          hidden
          @change="loadFile"
        />
        <a-button @click="file?.click()">
          <ImportOutlined />
          {{ tr('导入定义') }}
        </a-button>
        <a-button
          v-if="!raw"
          @click="begin"
        >
          {{ tr('编辑完整 JSON') }}
        </a-button>
        <a-button
          v-else
          @click="back"
        >
          {{ tr('应用到表单') }}
        </a-button>
      </a-space>
      <span class="va-muted">{{ tr('首次登记为草稿，验证通过后方可发布。') }}</span>
    </div>
    <a-textarea
      v-if="raw"
      v-model:value="text"
      :rows="24"
      class="va-code"
      spellcheck="false"
      :aria-label="tr('定义 JSON')"
    />
    <template v-else>
      <div class="va-form">
        <label class="va-field">
          {{ tr('标识') }}
          <a-input
            v-model:value="value.id"
            :maxlength="63"
            :disabled="!!base"
            :aria-label="tr('标识')"
          />
        </label>
        <label class="va-field">
          {{ tr('版本') }}
          <a-input
            v-model:value="value.version"
            :maxlength="63"
            :aria-label="tr('版本')"
          />
        </label>
        <label class="va-field">
          {{ tr('名称') }}
          <a-input
            v-model:value="value.title"
            :maxlength="128"
            :aria-label="tr('名称')"
          />
        </label>
        <label class="va-field va-full">
          {{ tr('说明') }}
          <a-textarea
            v-model:value="value.description"
            :rows="2"
            :maxlength="1024"
          />
        </label>
      </div>
      <hr class="va-divider" />
      <template v-if="kind === 'model'">
        <a-alert
          show-icon
          type="info"
          class="va-gap"
          :message="tr('先在分析节点构建并校验 TensorRT 引擎。登记的模型标识和版本必须与引擎一致。')"
        />
        <MapEditor
          :title="tr('引擎变体')"
          v-model:value="value.variants"
          :key-name="tr('变体名称')"
          :value-name="tr('已安装的引擎摘要（64 位）')"
        />
        <MapEditor
          :title="tr('模型能力')"
          v-model:value="value.capabilities"
          :key-name="tr('能力标识')"
          :value-name="tr('接口版本')"
        />
        <MapEditor
          :title="tr('标签映射')"
          v-model:value="value.labels"
          :key-name="tr('原始标签')"
          :value-name="tr('统一标签')"
        />
        <MapEditor
          :title="tr('评测指标')"
          v-model:value="value.metrics"
          :key-name="tr('指标')"
          :value-name="tr('数值')"
          numeric
        />
        <div class="va-form va-gap">
          <label class="va-field">
            {{ tr('训练记录') }}
            <a-input
              v-model:value="value.training"
              :maxlength="512"
            />
          </label>
          <label class="va-field">
            {{ tr('构建档案摘要') }}
            <a-input
              :value="value.build_sha"
              @update:value="(v) => (value.build_sha = v || undefined)"
            />
          </label>
        </div>
      </template>
      <template v-if="kind === 'template'">
        <div class="va-field va-gap">
          {{ tr('业务场景') }}
          <a-checkbox-group
            v-model:value="value.scenes"
            :options="scenes"
          />
        </div>
        <div class="va-row va-gap">
          <a-select
            v-model:value="task"
            class="va-flex"
            show-search
            option-filter-prop="label"
            :placeholder="tr('从已有任务提取模板')"
            :aria-label="tr('选择分析任务')"
            :options="tasks"
          />
          <a-popconfirm
            :title="tr('重新提取将替换当前模板的参数、模型槽位和流程。')"
            @confirm="extract"
          >
            <a-button
              :loading="saving"
              :disabled="!task"
            >
              {{ tr('提取模板') }}
            </a-button>
          </a-popconfirm>
        </div>
        <p class="va-muted">{{ tr('视频源转换为参数，模型版本转换为能力槽位。点位和区域仍须逐通道核实。') }}</p>
        <GraphView
          v-if="value.graph?.nodes"
          :nodes="value.graph.nodes"
          :bindings="value.graph.bindings"
        />
        <RecordView
          :value="{ parameters: value.parameters, providers: value.providers, graph: value.graph }"
          :title="tr('模板定义')"
        />
      </template>
      <BehaviorEditor
        v-if="kind === 'behavior'"
        :definition="value"
      />
      <div
        v-if="links.length"
        class="va-form va-gap"
      >
        <label
          v-for="k in links"
          :key="k"
          class="va-field"
        >
          {{ term(k) }}
          <a-select
            :value="refKey(value[k]) || undefined"
            :options="library(k)"
            allow-clear
            @change="(v) => link(k, v)"
          />
        </label>
      </div>
      <FieldsForm
        v-if="schema"
        :definitions="fields"
        :required="schema.required"
        :values="value as unknown as Fields"
        @update:values="v=>value=v as unknown as Definition"
      />
    </template>
    <template #footer>
      <a-alert
        v-if="failure"
        type="error"
        show-icon
        :message="failure"
        class="va-gap"
      />
      <div
        class="va-row"
        style="justify-content: flex-end"
      >
        <a-button
          :disabled="saving"
          @click="emit('close')"
        >
          {{ tr('取消') }}
        </a-button>
        <a-button
          type="primary"
          :loading="saving"
          @click="submit"
        >
          {{ tr('注册草稿') }}
        </a-button>
      </div>
    </template>
  </a-drawer>
</template>
<script setup lang="ts">
import { ref, computed } from 'vue'
import { ImportOutlined } from '@ant-design/icons-vue'
import { api, errorText } from '../api'
import type { Asset, Definition, Fields, Kind } from '../api/types'
import { useWorkspace, useAction } from '../workspace'
import { tr, term, copy, refKey, refOf, pretty, assetLabel } from '../format'
import { identifier, templateFrom } from './graph'
import { provideFieldValidation } from './validation'
import FieldsForm from './FieldsForm.vue'
import MapEditor from './MapEditor.vue'
import BehaviorEditor from './BehaviorEditor.vue'
import RecordView from '../components/RecordView.vue'
import GraphView from '../components/GraphView.vue'
const props = defineProps<{ kind: Kind; base?: Asset }>()
const emit = defineEmits<{ close: []; success: [asset: Asset] }>()
const { state } = useWorkspace()
const { saving, failure, run } = useAction()
const checkFields = provideFieldValidation()
const scenes = computed(() =>
  ['personnel', 'spatial', 'instrument', 'equipment'].map((value) => ({ label: term(value), value }))
)
const tasks = computed(() => state.graphs.map((g) => ({ value: g.graph, label: g.graph + ' · r' + g.revision })))
const task = ref<string>()
const file = ref<HTMLInputElement>()
const text = ref(''),
  raw = ref(false)
function init(): Definition {
  if (props.base) {
    const item = copy(props.base.definition)
    item.version = ''
    // Engine references and build provenance belong to the old version.
    if (item.kind === 'model') {
      item.variants = { default: '' }
      item.metrics = {}
      delete item.build_sha
    }
    return item
  }
  const value: Definition = { id: '', version: '1.0.0', title: '', kind: props.kind }
  if (props.kind === 'model')
    Object.assign(value, { variants: { default: '' }, capabilities: { 'object.person.detect': '1' } })
  if (props.kind === 'behavior')
    Object.assign(value, { inputs: { subjects: 'track' }, output: 'track', nodes: [], parameters: {} })
  if (props.kind === 'template') value.scenes = []
  return value
}
const value = ref<Definition>(init())
const links = computed<('dataset' | 'prompt' | 'vlm')[]>(() =>
  props.kind === 'model' ? ['dataset'] : props.kind === 'review' ? ['prompt', 'vlm'] : []
)
const library = (k: string) =>
  state.assets
    .filter((a) => a.kind === k && a.status === 'RELEASED')
    .map((a) => ({ label: assetLabel(a), value: refKey(a) }))
function link(k: 'dataset' | 'vlm' | 'prompt', id: unknown) {
  const row = state.assets.find((a) => a.kind === k && refKey(a) === id)
  value.value[k] = row ? refOf(row) : undefined
}
const schema = computed(() =>
  Object.values(state.discovery?.asset_schema?.$defs || {}).find((s) => s.properties?.kind?.const === props.kind)
)
const fields = computed(() =>
  Object.fromEntries(
    Object.entries(schema.value?.properties || {}).filter(
      ([k]) =>
        ![
          'kind',
          'id',
          'version',
          'title',
          'description',
          'dataset',
          'training',
          'metrics',
          'capabilities',
          'variants',
          'labels',
          'build_sha',
          'nodes',
          'inputs',
          'output',
          'root',
          'parameters',
          'graph',
          'scenes',
          'providers',
          'prompt',
          'vlm'
        ].includes(k)
    )
  )
)
function begin() {
  try {
    checkFields()
    text.value = pretty(value.value)
    raw.value = true
    failure.value = ''
  } catch (e) {
    failure.value = errorText(e)
  }
}
function parse() {
  const obj = JSON.parse(text.value)
  if (!obj || obj.kind !== props.kind) throw new Error(tr('定义类型与当前目录不一致'))
  if (props.base && obj.id !== props.base.id) throw new Error(tr('升级版本不能变更原标识'))
  if (obj.nodes != null && (!Array.isArray(obj.nodes) || obj.nodes.some((n: unknown) => !n || typeof n !== 'object')))
    throw new Error(tr('请检查节点格式'))
  return obj as Definition
}
function back() {
  try {
    value.value = parse()
    raw.value = false
    failure.value = ''
  } catch (e) {
    failure.value = errorText(e)
  }
}
async function loadFile(e: Event) {
  const el = e.target as HTMLInputElement
  const next = el.files?.[0]
  el.value = ''
  if (!next) return
  if (next.size > 1024 * 1024) {
    failure.value = tr('定义文件不能超过 1 MB')
    return
  }
  try {
    text.value = await next.text()
    raw.value = true
    parse()
    failure.value = ''
  } catch (e) {
    failure.value = errorText(e)
  }
}
function extract() {
  const row = state.graphs.find((g) => g.graph === task.value)
  if (!row) return
  void run(async () => {
    const graph = await api(state.scope).spec(row.graph, row.revision)
    Object.assign(value.value, templateFrom(graph))
  })
}
function submit() {
  void run(async () => {
    if (!raw.value) checkFields()
    const definition = raw.value ? parse() : copy(value.value)
    if (!identifier.test(definition.id) || !identifier.test(definition.version) || !definition.title?.trim())
      throw new Error(tr('请填写有效标识、版本和名称'))
    if (state.assets.some((a) => a.kind === definition.kind && refKey(a) === refKey(definition)))
      throw new Error(tr('该版本已存在，请使用新的版本号'))
    const saved = await api(state.scope).register(definition)
    emit('success', saved)
  }, '已注册草稿')
}
</script>

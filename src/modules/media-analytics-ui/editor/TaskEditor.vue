<template>
  <a-drawer
    open
    root-class-name="va-dialog"
    width="min(1140px, 100vw)"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    :title="title"
    @close="close"
  >
    <template #extra>
      <a-tag :color="state.scope === 'live' ? 'orange' : 'blue'">
        {{ state.scope === 'live' ? tr('生产空间') : tr('测试空间') }}
      </a-tag>
      <a-tag v-if="editing">{{ tr('当前修订') }} · r{{ expected }}</a-tag>
    </template>
    <a-skeleton
      v-if="loading"
      active
      :paragraph="{ rows: 10 }"
    />
    <a-result
      v-else-if="loadError"
      status="error"
      :title="tr('加载任务失败')"
      :sub-title="loadError"
    />
    <template v-else>
      <div class="va-tools">
        <div class="va-row va-flex">
          <span>{{ tr('任务标识') }}</span>
          <a-input
            :disabled="editing"
            :aria-label="tr('任务标识')"
            class="va-flex"
            :maxlength="63"
            v-model:value="name"
            :placeholder="tr('字母或数字开头，可含点、短横线和下划线')"
          />
        </div>
        <a-radio-group
          v-if="!existing"
          v-model:value="mode"
          option-type="button"
          :options="modes"
        />
        <a-popconfirm
          v-else-if="mode === 'template'"
          :title="tr('展开为自定义任务后，任务将解除与模板的版本绑定。')"
          @confirm="detach"
        >
          <a-button :loading="saving">{{ tr('展开为自定义编排') }}</a-button>
        </a-popconfirm>
      </div>
      <div v-show="!preview">
        <TemplateEditor
          v-if="mode === 'template'"
          :draft="draft"
        />
        <a-tabs
          v-else
          v-model:activeKey="section"
          @change="sectionChanged"
        >
          <a-tab-pane
            :disabled="raw"
            key="source"
            :tab="tr('视频源') + ' · ' + graph.sources.length"
          >
            <SourcesEditor :graph="graph" />
          </a-tab-pane>
          <a-tab-pane
            :disabled="raw"
            key="models"
            :tab="tr('推理模型') + ' · ' + (graph.models?.length || 0)"
          >
            <ModelsEditor :graph="graph" />
          </a-tab-pane>
          <a-tab-pane
            :disabled="raw"
            key="point"
            :tab="tr('点位标定') + ' · ' + (graph.points?.length || 0)"
          >
            <PointEditor
              :graph="graph"
              :focus="options.point"
            />
          </a-tab-pane>
          <a-tab-pane
            :disabled="raw"
            key="graph"
            :tab="tr('算法编排') + ' · ' + graph.nodes.length"
          >
            <GraphEditor
              :graph="graph"
              @binding="openBinding"
            />
          </a-tab-pane>
          <a-tab-pane
            :disabled="raw"
            key="binding"
            :tab="tr('业务绑定') + ' · ' + graph.bindings.length"
          >
            <BindingEditor
              :graph="graph"
              :focus="binding"
            />
          </a-tab-pane>
          <a-tab-pane
            key="raw"
            :tab="tr('高级配置')"
          >
            <p class="va-muted">
              {{ tr('高级模式保留完整任务定义。修改后须重新校验，任务标识与空间由当前页面指定。') }}
            </p>
            <a-textarea
              v-if="raw"
              v-model:value="rawText"
              class="va-code"
              spellcheck="false"
              :rows="20"
              :aria-label="tr('任务配置 JSON')"
            />
            <a-button
              v-if="raw"
              type="link"
              @click="discard"
            >
              {{ tr('放弃文本修改，返回表单') }}
            </a-button>
            <template v-else>
              <a-button @click="editText">{{ tr('进入文本编辑') }}</a-button>
              <RecordView
                open
                :value="{ ...graph, graph: name }"
                :title="tr('完整任务定义')"
              />
            </template>
          </a-tab-pane>
        </a-tabs>
      </div>
      <template v-if="preview">
        <a-alert
          :type="preview.impact.in_place || !editing ? 'success' : 'warning'"
          show-icon
          :message="summaryText"
        />
        <h3 class="va-section">{{ tr('发布影响') }}</h3>
        <div class="va-kv">
          <span>{{ tr('启动视频源') }}</span>
          <span>{{ join(preview.impact.starting_sources) }}</span>
          <span>{{ tr('停止视频源') }}</span>
          <span>{{ join(preview.impact.stopping_sources) }}</span>
          <span>{{ tr('保留业务状态') }}</span>
          <span>{{ join(preview.impact.preserved_bindings) }}</span>
          <span>{{ tr('初始化业务状态') }}</span>
          <span>{{ join(preview.impact.initialized_bindings) }}</span>
          <span>{{ tr('采样周期') }}</span>
          <span>{{ preview.sources.map(([id, ms]) => id + ' · ' + ms + ' ms').join(' / ') }}</span>
          <span>{{ tr('配置摘要') }}</span>
          <span>{{ preview.digest }}</span>
        </div>
        <h3 class="va-section">{{ tr('算子执行顺序') }}</h3>
        <div class="va-row va-gap">
          <a-tag
            v-for="(key, i) in preview.order"
            :key="key"
            color="blue"
          >
            {{ i + 1 }} · {{ key }}
          </a-tag>
        </div>
        <GraphView
          v-if="candidate"
          :nodes="candidate.nodes"
          :bindings="candidate.bindings"
        />
        <RecordView
          :title="tr('待发布定义')"
          :value="candidate"
        />
      </template>
    </template>
    <template #footer>
      <a-alert
        v-if="failure"
        type="error"
        show-icon
        class="va-gap"
        :message="failure"
      />
      <div
        class="va-tools"
        style="margin: 4px 0"
      >
        <a-checkbox
          v-if="editing"
          v-model:checked="inPlace"
          :disabled="saving"
        >
          {{ tr('只允许原地更新，禁止重建流水线') }}
        </a-checkbox>
        <span
          v-else
          class="va-muted"
        >
          {{ tr('发布前将调用分析服务校验配置和依赖') }}
        </span>
        <a-space wrap>
          <a-button
            :disabled="saving"
            @click="close"
          >
            {{ tr('取消') }}
          </a-button>
          <a-button
            v-if="preview"
            :disabled="saving"
            @click="invalidate"
          >
            {{ tr('继续编辑') }}
          </a-button>
          <a-button
            v-if="!preview"
            type="primary"
            :disabled="loading || !!loadError"
            :loading="saving"
            @click="validate"
          >
            {{ tr('校验并预览') }}
          </a-button>
          <a-popconfirm
            v-else-if="canPublish"
            :title="state.scope === 'live' ? tr('确认将此修订部署到生产空间？') : tr('确认运行此测试任务？')"
            @confirm="publish"
          >
            <a-button
              type="primary"
              :danger="state.scope === 'live'"
              :loading="saving"
            >
              {{ state.scope === 'live' ? tr('发布到生产') : tr('启动测试') }}
            </a-button>
          </a-popconfirm>
          <span
            v-else
            class="va-muted"
          >
            {{ tr('缺少生产发布权限') }}
          </span>
        </a-space>
      </div>
    </template>
  </a-drawer>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, onMounted, onBeforeUnmount, watch } from 'vue'
import { Modal } from 'ant-design-vue'
import { provideFieldValidation } from './validation'
import { isEqual } from 'lodash-es'
import { api, errorText } from '../api'
import type { Asset, Graph, Preview, Fleet, Instance } from '../api/types'
import { useWorkspace, useAction, type EditorOptions } from '../workspace'
import { tr, term, copy, pretty, emptyGraph } from '../format'
import { addArea, checkGraph, MissingModelVersion, modelProvider, identifier, startInstance } from './graph'
import GraphView from '../components/GraphView.vue'
import RecordView from '../components/RecordView.vue'
import TemplateEditor from './TemplateEditor.vue'
import SourcesEditor from './SourcesEditor.vue'
import ModelsEditor from './ModelsEditor.vue'
import PointEditor from './PointEditor.vue'
import GraphEditor from './GraphEditor.vue'
import BindingEditor from './BindingEditor.vue'
const props = defineProps<{ options: EditorOptions }>()
const emit = defineEmits<{ close: [] }>()
const { state, canPublish, refresh, routeTo } = useWorkspace()
const { saving, failure, run } = useAction()
const opt = props.options
const checkFields = provideFieldValidation()
const controller = new AbortController()
const client = api(state.scope, controller.signal)
const editing = !!opt.summary && !opt.copy
const existing = !!opt.summary
const expected = editing ? opt.summary!.revision : 0
const loading = ref(existing)
const loadError = ref('')
const name = ref(opt.summary ? opt.summary.graph + (opt.copy ? '-copy' : '') : '')
const graph = ref<Graph>(emptyGraph(state.scope, opt.source))
const title = computed(() => (editing ? tr('编辑任务') : opt.copy ? tr('复制任务') : tr('新建任务')))
const modes = computed(() => [
  { label: tr('业务模板'), value: 'template' },
  { label: tr('自定义编排'), value: 'custom' }
])
const firstTemplate = opt.template || state.assets.find((a) => a.kind === 'template' && a.status === 'RELEASED')
const mode = ref<'template' | 'custom'>(
  opt.mode === 'template' || (!opt.mode && !opt.model && firstTemplate) ? 'template' : 'custom'
)
const section = ref(opt.mode === 'point' && existing ? 'point' : opt.mode === 'area' ? 'graph' : 'source')
const binding = ref('')
const draft = ref<Fleet>({ graph: '', cameras: {} })
const inPlace = ref(false)
const raw = ref(false),
  rawText = ref('')
const preview = shallowRef<Preview>()
const candidate = shallowRef<Graph>()
const original = shallowRef<Graph>()
const inputs = computed(() =>
  JSON.stringify([mode.value, name.value, graph.value, draft.value, inPlace.value, raw.value, rawText.value])
)
const baseline = ref('')
let changes = 0
const summaryText = computed(() =>
  !preview.value
    ? ''
    : tr('校验通过') +
      ' · r' +
      preview.value.revision +
      ' · ' +
      term(preview.value.impact.action) +
      ' · ' +
      (preview.value.impact.in_place
        ? tr('原地更新')
        : editing
        ? tr('将重建流水线，视频分析可能短暂中断')
        : tr('启动新任务'))
)
const join = (a?: string[]) => a?.join(' · ') || tr('无')
function invalidate() {
  changes++
  preview.value = undefined
  candidate.value = undefined
  failure.value = ''
}
watch(inputs, invalidate, { flush: 'sync' })
function openBinding(id: string) {
  binding.value = id
  section.value = 'binding'
}
function sectionChanged(key: unknown) {
  if (raw.value && key !== 'raw') section.value = 'raw'
}
function editText() {
  try {
    checkFields()
    rawText.value = pretty({ ...graph.value, graph: name.value })
    raw.value = true
  } catch (e) {
    failure.value = errorText(e)
  }
}
function discard() {
  raw.value = false
  rawText.value = ''
  section.value = 'source'
}
function initTemplate(a?: Asset) {
  const instance: Instance = a
    ? startInstance('view-cam1', a, opt.source)
    : { graph: 'view-cam1', template: { id: '', version: '' }, values: {}, providers: {} }
  draft.value.cameras = { cam1: instance }
}
onMounted(async () => {
  try {
    if (opt.summary) {
      const loaded = await client.spec(opt.summary.graph, opt.summary.revision)
      if (controller.signal.aborted) return
      original.value = loaded
      const data = copy(loaded)
      mode.value = data.instance ? 'template' : 'custom'
      if (data.instance) {
        draft.value =
          'cameras' in data.instance
            ? copy(data.instance)
            : { graph: data.graph, cameras: { cam1: copy(data.instance) } }
      }
      delete data.instance
      graph.value = data
    } else {
      initTemplate(firstTemplate)
      if (opt.model) {
        graph.value.models = [{ id: 'main', mode: 'primary', provider: modelProvider(opt.model) }]
        graph.value.pipeline.tracker = 'nvdcf'
      }
      if (opt.mode === 'area') addArea(graph.value)
    }
    baseline.value = inputs.value
  } catch (e) {
    loadError.value = errorText(e)
  } finally {
    loading.value = false
  }
})
onBeforeUnmount(() => controller.abort())
function close() {
  if (saving.value) return
  if (!baseline.value || inputs.value === baseline.value) emit('close')
  else Modal.confirm({ title: tr('放弃未发布的修改？'), onOk: () => emit('close') })
}
function instance() {
  checkFields()
  const list = Object.values(draft.value.cameras)
  if (!list.length || list.some((x) => !x.template.id)) throw new Error(tr('请选择业务模板'))
  const wasFleet = original.value?.instance && 'cameras' in original.value.instance
  if (list.length === 1 && !wasFleet) return { ...copy(list[0]), graph: name.value }
  return { ...copy(draft.value), graph: name.value }
}
function detach() {
  void run(async () => {
    const rev = changes
    const data = await client.instantiate(instance())
    if (changes !== rev) return
    delete data.instance
    graph.value = data
    mode.value = 'custom'
    section.value = opt.mode === 'point' ? 'point' : 'source'
  })
}
function validate() {
  void run(async () => {
    const rev = changes
    if (!raw.value) checkFields()
    if (!identifier.test(name.value)) throw new Error(tr('请填写有效的任务标识'))
    if (!editing && state.graphs.some((g) => g.graph === name.value))
      throw new Error(tr('任务标识已存在，请使用新标识'))
    let value: Graph
    if (mode.value === 'template') value = await client.instantiate(instance())
    else {
      const v = raw.value ? JSON.parse(rawText.value) : copy(graph.value)
      value = { ...v, graph: name.value, test: state.scope === 'test' }
      delete value.instance
    }
    if (changes !== rev) return
    try {
      checkGraph(value)
    } catch (e) {
      if (e instanceof MissingModelVersion && !raw.value && mode.value === 'custom') section.value = 'models'
      throw e
    }
    if (editing)
      for (const p of value.points || []) {
        const before = original.value?.points?.find((old) => old.id === p.id)
        if (before && before.version === p.version && !isEqual(before, p))
          throw new Error(p.id + ' · ' + tr('标定内容已变更，请指定新的标定版本'))
      }
    const checked = await client.validate(value, expected, inPlace.value)
    if (changes !== rev || controller.signal.aborted) return
    if (!raw.value) checkFields()
    candidate.value = value
    preview.value = checked
  })
}
function publish() {
  void run(async () => {
    const value = candidate.value,
      checked = preview.value
    if (!value || !checked || !canPublish.value) throw new Error(tr('请重新校验后再发布'))
    try {
      await client.apply(value, expected, inPlace.value, checked.digest)
    } catch (e) {
      invalidate()
      throw e
    }
    if (controller.signal.aborted) return
    emit('close')
    await refresh(value.graph)
    routeTo(state.tab === 'lab' ? 'lab' : 'tasks', value.graph)
    if (state.tab === 'tasks') state.openTask = value.graph
  }, '任务已发布')
}
</script>

<template>
  <div class="va-panel va-gap">
    <div class="va-tools">
      <div class="va-title">{{ tr('测试素材') }}</div>
      <a-space wrap>
        <input
          ref="file"
          type="file"
          hidden
          accept=".mov,.mp4,.jpg,.jpeg,.png"
          @change="upload"
        />
        <a-button
          v-if="can('save') && state.status.upload"
          :loading="saving"
          @click="file?.click()"
        >
          <UploadOutlined />
          {{ tr('导入图片或视频') }}
        </a-button>
        <a-button
          v-if="can('save')"
          type="primary"
          :disabled="!source"
          @click="state.editor = { source }"
        >
          <ExperimentOutlined />
          {{ tr('创建测试任务') }}
        </a-button>
      </a-space>
    </div>
    <div class="va-row va-gap">
      <div style="flex: 1 1 250px"><SourcePick v-model:value="source" /></div>
      <span class="va-muted">
        {{ tr('测试样本') }} {{ state.samples.length }} · {{ tr('实时通道') }}
        {{ inputs.filter((i) => !i.sample).length }}
      </span>
    </div>
    <div class="va-muted">
      {{
        state.status.upload
          ? tr('支持 JPG、PNG、MP4 和 MOV，单文件上限 100 MB，视频最多保留前 5 分钟。')
          : tr('本站未开放上传，可使用预置样本或已接入的实时通道。')
      }}
    </div>
    <a-alert
      v-if="failure"
      type="error"
      :message="failure"
    />
  </div>
  <div class="va-panel va-gap">
    <div class="va-tools">
      <a-space wrap>
        <TaskPick />
        <StatusTag :value="runtime?.node?.state || runtime?.target" />
        <a-tag
          v-if="spec?.pipeline.trace"
          color="blue"
        >
          {{ tr('已启用逐帧跟踪') }}
        </a-tag>
      </a-space>
      <a-space
        wrap
        v-if="active && can('save')"
      >
        <a-button @click="state.editor = { summary: active }">{{ tr('调整参数') }}</a-button>
        <a-button @click="state.editor = { summary: active, copy: true }">
          <CopyOutlined />
          {{ tr('复制为对照任务') }}
        </a-button>
      </a-space>
    </div>
    <a-alert
      v-if="error || runtime?.last_error"
      type="error"
      show-icon
      :message="error || runtime?.last_error"
    />
    <a-skeleton
      v-if="busy && !spec"
      active
    />
    <a-empty
      v-else-if="!active || !spec"
      :description="tr('请选择测试任务')"
    />
    <template v-else>
      <div class="va-kv va-gap">
        <span>{{ tr('视频源') }}</span>
        <span>{{ spec.sources.map((s) => inputs.find((x) => x.value === s.ref)?.label || s.ref).join(' · ') }}</span>
        <span>{{ tr('模型版本') }}</span>
        <span>{{ models(spec) }}</span>
        <span>{{ tr('分析帧数') }}</span>
        <span>{{ numeric(runtime?.node?.metrics?.analysis.frames) }}</span>
      </div>
      <a-radio-group
        v-model:value="view"
        class="va-gap va-types"
        option-type="button"
        :options="views"
      />
      <TraceViewer
        v-if="view === 'trace' && can('save')"
        :key="active.graph + ':' + active.revision"
        :graph="spec"
        :revision="active.revision"
      />
      <ScorePanel
        v-else-if="view === 'score' && can('save')"
        :key="'eval-' + active.graph + ':' + active.revision"
        :graph="spec"
        :runtime="runtime"
      />
      <StageMetrics
        v-else-if="view === 'performance' && runtime?.node?.metrics"
        :metrics="runtime.node.metrics"
      />
      <template v-else-if="view === 'compare'">
        <div class="va-tools">
          <a-select
            v-model:value="other"
            class="va-picker"
            :aria-label="tr('选择对照任务')"
            show-search
            option-filter-prop="label"
            :placeholder="tr('选择对照任务')"
            :options="options"
          />
          <a-button
            :loading="comparing"
            :disabled="!other"
            @click="tick++"
          >
            <ReloadOutlined />
            {{ tr('更新') }}
          </a-button>
        </div>
        <a-alert
          v-if="comparisonError"
          type="warning"
          :message="comparisonError"
        />
        <template v-else-if="baseline && comparison">
          <a-alert
            v-if="!sameInput"
            type="warning"
            show-icon
            :message="tr('对照任务的视频源、采样周期或回放条件不同，不能直接比较。')"
          />
          <a-alert
            v-else-if="!finished"
            type="info"
            show-icon
            :message="tr('两组任务均回放结束后才能对比累计指标。')"
          />
          <template v-else>
            <a-alert
              v-if="!sameRules"
              type="warning"
              show-icon
              :message="tr('两组分析规则或流水线不同，差异不能单独归因于模型。')"
            />
            <a-table
              :data-source="comparisonRows"
              row-key="label"
              size="small"
              :pagination="false"
            >
              <a-table-column
                :title="tr('指标')"
                data-index="label"
              />
              <a-table-column
                :title="active.graph"
                data-index="left"
              />
              <a-table-column
                :title="other"
                data-index="right"
              />
            </a-table>
            <p class="va-muted">{{ tr('目标数量和时延只反映运行表现，准确性应分别用真值标注评估。') }}</p>
          </template>
        </template>
      </template>
      <a-empty
        v-else
        :description="tr('当前任务没有运行指标')"
      />
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, shallowRef, ref, watch } from 'vue'
import { ReloadOutlined, CopyOutlined, ExperimentOutlined, UploadOutlined } from '@ant-design/icons-vue'
import type { Graph, NodeStatus, Metrics } from '../../api/types'
import { useWorkspace, useTaskData, useAction } from '../../workspace'
import { api, errorText } from '../../api'
import { tr, providerKey, short, numeric } from '../../format'
import SourcePick from '../../editor/SourcePick.vue'
import TaskPick from '../../components/TaskPick.vue'
import StageMetrics from '../../components/StageMetrics.vue'
import StatusTag from '../../components/StatusTag.vue'
import TraceViewer from '../../lab/TraceViewer.vue'
import ScorePanel from '../../lab/ScorePanel.vue'
const { state, active, can, refresh, inputs } = useWorkspace()
const { spec, runtime, error, busy } = useTaskData({ spec: true, metrics: true, poll: true })
const { saving, failure, run } = useAction()
const view = ref(can('save') ? 'trace' : 'performance')
const source = ref(''),
  file = ref<HTMLInputElement>()
const views = computed(() =>
  [
    { label: tr('逐帧调试'), value: 'trace' },
    { label: tr('运行性能'), value: 'performance' },
    { label: tr('任务对照'), value: 'compare' },
    { label: tr('精度评估'), value: 'score' }
  ].filter((row) => can('save') || ['performance', 'compare'].includes(row.value))
)
const models = (g: Graph) =>
  (g.models || []).map((m) => (m.provider ? providerKey(m.provider) : short(m.artifact))).join(', ') || '—'
const other = ref<string>(),
  tick = ref(0),
  comparisonError = ref(''),
  comparing = ref(false)
const comparison = shallowRef<NodeStatus>(),
  baseline = shallowRef<Graph>()
const options = computed(() =>
  state.graphs
    .filter((g) => g.graph !== state.task)
    .map((g) => ({ label: g.graph + ' · r' + g.revision, value: g.graph }))
)
watch(
  () => state.task,
  () => {
    other.value = undefined
  }
)
watch(
  () => [other.value, state.reload, tick.value, view.value, state.isActive] as const,
  async ([id], _, clean) => {
    const ctl = new AbortController()
    clean(() => ctl.abort())
    baseline.value = undefined
    comparison.value = undefined
    comparisonError.value = ''
    comparing.value = false
    const row = state.graphs.find((g) => g.graph === id)
    if (!row || view.value !== 'compare' || !state.isActive) return
    comparing.value = true
    const client = api('test', ctl.signal)
    try {
      const [g, r] = await Promise.all([client.spec(row.graph, row.revision), client.state(row.graph)])
      if (!ctl.signal.aborted) {
        baseline.value = g
        comparison.value = r
      }
    } catch (e) {
      if (!ctl.signal.aborted) comparisonError.value = errorText(e)
    } finally {
      if (!ctl.signal.aborted) comparing.value = false
    }
  }
)
const key = (g: Graph) =>
  JSON.stringify([
    g.sources.map((s) => [s.id, s.ref, s.loop || false]).sort(),
    g.bindings.map((b) => [b.source, b.period_ms]).sort()
  ])
const sameInput = computed(
  () =>
    spec.value &&
    baseline.value &&
    key(spec.value) === key(baseline.value) &&
    spec.value.sources.every((s) => !s.loop && inputs.value.some((i) => i.sample && i.value === s.ref))
)
const rules = (g?: Graph) =>
  JSON.stringify([
    g?.sources,
    g?.bindings,
    g?.pipeline,
    g?.nodes,
    g?.points,
    g?.gpu,
    g?.models?.map(({ provider, artifact, ...rest }) => rest)
  ])
const sameRules = computed(() => rules(spec.value) === rules(baseline.value))
const finished = computed(() =>
  [runtime.value, comparison.value].every((n) => n?.node?.state === 'EOS' && n.node.revision === n.revision)
)
const comparisonRows = computed(() => {
  const toRows = (m?: Metrics) => {
    const p95 = m?.analysis.timing?.mux_to_outbox?.p95_us
    return [
      numeric(m?.analysis.frames),
      numeric(m?.analysis.detections),
      numeric(m?.outbox?.committed),
      p95 == null ? '—' : numeric(p95 / 1000),
      m ? numeric(Object.values(m.sources).reduce((s, v) => s + v.dropped_overload, 0)) : '—'
    ]
  }
  const left = toRows(runtime.value?.node?.metrics),
    right = toRows(comparison.value?.node?.metrics)
  return [
    { label: tr('模型版本'), left: models(spec.value!), right: models(baseline.value!) },
    ...['分析帧数', '检测目标总数', '已提交事件', '合批到投递 P95（ms）', '过载丢帧'].map((t, i) => ({
      label: tr(t),
      left: left[i],
      right: right[i]
    }))
  ]
})
function upload(e: Event) {
  const element = e.target as HTMLInputElement
  const f = element.files?.[0]
  element.value = ''
  if (!f) return
  void run(async () => {
    if (f.size > 100 * 1024 * 1024) throw new Error(tr('样本不能超过 100 MB'))
    const result = await api('test').upload(f)
    await refresh()
    source.value = result.ref
  }, '已导入测试样本')
}
</script>

<template>
  <div class="va-tools">
    <div>
      <b>{{ tr('通道与样本') }}</b>
      <span class="va-muted">· {{ tr('同一路视频只解码一次') }}</span>
    </div>
    <a-button
      :disabled="graph.sources.length >= 64"
      @click="append"
    >
      <PlusOutlined />
      {{ tr('添加视频源') }}
    </a-button>
  </div>
  <a-alert
    v-if="!inputs.length"
    type="warning"
    show-icon
    :message="tr('没有可用映射，请检查通道和分析源配置')"
  />
  <div
    v-for="(s, i) in graph.sources"
    :key="i"
    class="va-list-line"
  >
    <div class="va-row">
      <a-input
        style="width: 158px"
        :value="s.id"
        :aria-label="tr('视频源标识')"
        @change="(e) => rename(s, e.target.value || '')"
      />
      <div class="va-flex">
        <SourcePick
          :value="s.ref"
          @update:value="(v) => change(s, v)"
        />
      </div>
      <a-checkbox
        v-if="isSample(s.ref)"
        v-model:checked="s.loop"
      >
        {{ tr('循环回放') }}
      </a-checkbox>
      <a-checkbox
        :checked="s.quality?.static"
        @change="(e) => setStatic(s, e.target.checked)"
      >
        {{ tr('静态画面') }}
      </a-checkbox>
      <a-popconfirm
        :title="tr('删除后请核对点位和业务绑定。')"
        @confirm="graph.sources.splice(i, 1)"
      >
        <a-button
          danger
          type="text"
          :disabled="graph.sources.length <= 1"
          :aria-label="tr('删除视频源')"
        >
          <DeleteOutlined />
        </a-button>
      </a-popconfirm>
    </div>
    <small
      v-if="s.ref && !inputs.some((input) => input.value === s.ref)"
      class="va-error"
    >
      {{ tr('该视频源已不可用，请重新选择') }}
    </small>
  </div>
  <div class="va-section">{{ tr('流水线配置') }}</div>
  <div class="va-form va-gap">
    <label class="va-field">
      {{ tr('GPU 编号') }}
      <a-input-number
        v-model:value="graph.gpu"
        :min="0"
        :max="63"
        :precision="0"
      />
    </label>
    <label class="va-field">
      {{ tr('目标跟踪') }}
      <a-select
        v-model:value="graph.pipeline.tracker"
        :options="trackers"
      />
    </label>
    <label
      v-if="graph.test"
      class="va-field"
    >
      {{ tr('保存逐帧跟踪数据') }}
      <a-switch v-model:checked="graph.pipeline.trace" />
    </label>
    <label
      v-if="!graph.sources.some((s) => isSample(s.ref))"
      class="va-field"
    >
      {{ tr('实时流预留槽位') }}
      <a-input-number
        v-model:value="graph.pipeline.live_slots"
        :min="0"
        :max="64"
        :precision="0"
        placeholder="0"
      />
    </label>
  </div>
  <details class="va-raw">
    <summary>{{ tr('批处理、延迟和录像参数') }}</summary>
    <FieldsForm
      :definitions="pipelineFields"
      :values="graph.pipeline"
      @update:values="updatePipeline"
    />
  </details>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons-vue'
import type { Fields, Graph } from '../api/types'
import { useWorkspace } from '../workspace'
import { tr } from '../format'
import { unique } from './graph'
import FieldsForm from './FieldsForm.vue'
import SourcePick from './SourcePick.vue'
const props = defineProps<{ graph: Graph }>()
type Source = Graph['sources'][number]
const { inputs, state } = useWorkspace()
const isSample = (ref: string) => inputs.value.some((i) => i.value === ref && i.sample)
const trackers = computed(() =>
  ['nvdcf', 'nvsort', 'iou', 'off'].map((value) => ({
    value,
    label: value === 'off' ? tr('关闭') : value.toUpperCase()
  }))
)
const pipelineFields = computed(() =>
  Object.fromEntries(
    Object.entries(state.discovery?.graph_schema?.$defs.Pipeline?.properties || {}).filter(
      ([k]) => !['tracker', 'trace', 'live_slots'].includes(k)
    )
  )
)
function updatePipeline(v: Fields) {
  props.graph.pipeline = v as Graph['pipeline']
}
function append() {
  props.graph.sources.push({ id: unique(props.graph.sources, 'view'), ref: '' })
}
function setStatic(s: Source, v: boolean) {
  s.quality = { ...s.quality, static: v }
}
function change(s: Source, v: string) {
  if (s.ref !== v) for (const p of props.graph.points || []) if (p.source === s.id) p.anchors = []
  s.ref = v
  if (!isSample(v)) s.loop = false
  else props.graph.pipeline.live_slots = 0
}
function rename(s: Source, id: string) {
  if (props.graph.sources.some((other) => other !== s && other.id === id)) return
  for (const b of props.graph.bindings) if (b.source === s.id) b.source = id
  for (const p of props.graph.points || []) if (p.source === s.id) p.source = id
  s.id = id
}
</script>

<template>
  <div class="va-tools">
    <div class="va-row">
      <a-select
        style="width: 210px"
        show-search
        option-filter-prop="label"
        :value="point ? index : undefined"
        :aria-label="tr('选择点位')"
        :placeholder="tr('选择点位')"
        :options="options"
        @change="(v) => (index = Number(v))"
      />
      <a-select
        style="width: 170px"
        v-model:value="kind"
        :aria-label="tr('点位类型')"
        :options="kinds"
      />
      <a-button
        :disabled="(graph.points?.length || 0) >= 128"
        @click="add"
      >
        <PlusOutlined />
        {{ tr('添加点位') }}
      </a-button>
    </div>
    <a-popconfirm
      v-if="point"
      :title="tr('删除该点位、它的直接读数节点和采样绑定？')"
      @confirm="remove"
    >
      <a-button
        type="link"
        danger
      >
        {{ tr('删除点位') }}
      </a-button>
    </a-popconfirm>
  </div>
  <a-empty
    v-if="!point"
    :description="tr('添加仪表或设备，自动创建读数节点和采样绑定。')"
  />
  <template v-else>
    <a-alert
      v-if="state.scope === 'live'"
      class="va-gap"
      type="warning"
      show-icon
      :message="tr('生产点位须有两个以上互不重叠的固定参照区，并由现场人员审核对应标定版本。')"
    />
    <div class="va-form va-gap">
      <label class="va-field">
        {{ tr('点位标识') }}
        <a-input
          :value="point.id"
          @change="(e) => rename(e.target.value || '')"
        />
      </label>
      <label class="va-field">
        {{ tr('标定版本') }}
        <a-input v-model:value="point.version" />
      </label>
      <label class="va-field">
        {{ tr('所属视频源') }}
        <a-select
          :value="point.source"
          :options="labelOptions(graph.sources)"
          @change="changeSource"
        />
      </label>
      <label
        v-if="measurement"
        class="va-field"
      >
        {{ tr('单位') }}
        <a-input
          v-model:value="point.unit"
          :maxlength="24"
          placeholder="MPa"
        />
      </label>
      <label
        v-if="measurement"
        class="va-field"
      >
        {{ tr('量程下限') }}
        <a-input-number
          v-model:value="point.minimum"
          :step="0.1"
        />
      </label>
      <label
        v-if="measurement"
        class="va-field"
      >
        {{ tr('量程上限') }}
        <a-input-number
          v-model:value="point.maximum"
          :step="0.1"
        />
      </label>
      <label
        v-if="measurement"
        class="va-field"
      >
        {{ tr('读数系数') }}
        <a-input-number
          v-model:value="point.scale"
          :min="0.000001"
          :step="0.1"
          placeholder="1"
        />
      </label>
      <label class="va-field">
        {{ tr('校正宽度') }}
        <a-input-number
          v-model:value="point.width"
          :min="32"
          :max="1024"
          :precision="0"
        />
      </label>
      <label class="va-field">
        {{ tr('校正高度') }}
        <a-input-number
          v-model:value="point.height"
          :min="24"
          :max="1024"
          :precision="0"
        />
      </label>
      <label
        v-if="locators.length || point.locator"
        class="va-field"
      >
        {{ tr('目标定位模型') }}
        <a-select
          :value="point.locator"
          allow-clear
          :options="locators"
          @change="locator"
        />
      </label>
      <label
        v-if="point.locator"
        class="va-field"
      >
        {{ tr('目标类别') }}
        <a-input v-model:value="point.label" />
      </label>
    </div>
    <div class="va-pair">
      <div>
        <div class="va-tools">
          <strong>{{ tr('原图四角标定') }}</strong>
          <ReferenceImage
            :key="source"
            :device-id="device"
            @update:image="(v) => (original = v)"
          />
        </div>
        <DrawPlane
          v-model="point.quad"
          :image="original"
          kind="quad"
          :overlays="others"
        />
        <a-alert
          v-if="error"
          type="warning"
          :message="error"
          style="margin-top: 8px"
        />
        <small
          v-else
          class="va-muted"
        >
          {{ tr('绿色为同通道其他点位，蓝色为当前点位。修改四角或校正尺寸后须重新采集参照区。') }}
        </small>
        <div
          class="va-tools"
          style="margin-top: 16px"
        >
          <strong>{{ tr('固定参照区') }} · {{ point.anchors?.length || 0 }} / 8</strong>
          <a-button
            size="small"
            @click="anchoring = !anchoring"
          >
            {{ anchoring ? tr('返回读数设置') : tr('采集参照区') }}
          </a-button>
        </div>
        <div class="va-row">
          <a-tag
            v-for="(anchor, i) in point.anchors"
            :key="i"
            closable
            @close.prevent="point.anchors?.splice(i, 1)"
          >
            {{ i + 1 }} · {{ Math.round(anchor.box[2] * point.width) }} ×
            {{ Math.round(anchor.box[3] * point.height) }} px
          </a-tag>
        </div>
      </div>
      <div>
        <a-alert
          v-if="!rectified"
          type="info"
          show-icon
          class="va-gap"
          :message="tr('选择参考图并完成四角标定后，在这里查看校正画面。')"
        />
        <template v-if="anchoring">
          <p class="va-muted">{{ tr('在校正画面选择固定、高对比度的表盘标记。避开指针、数字和活动部件。') }}</p>
          <DrawPlane
            :key="point.anchors?.length"
            :model-value="box"
            :image="rectified"
            kind="box"
            :overlays="anchors"
            @update:model-value="v=>box=v as Box"
          />
          <a-button
            style="margin-top: 8px"
            :disabled="!canvas || box?.length !== 4 || (point.anchors?.length || 0) >= 8"
            @click="sample"
          >
            {{ tr('添加参照区') }}
          </a-button>
        </template>
        <PointDetails
          v-else
          :key="index + '-' + point.kind"
          :point="point"
          :image="rectified"
          :models="graph.models"
        />
      </div>
    </div>
    <RecordView
      :value="point"
      :title="tr('标定数据')"
    />
  </template>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { message } from 'ant-design-vue'
import { PlusOutlined } from '@ant-design/icons-vue'
import type { Box, Calibration, Graph } from '../api/types'
import { term, tr, assetLabel, refKey } from '../format'
import { errorText } from '../api'
import { useWorkspace } from '../workspace'
import { addPoint, labelOptions } from './graph'
import { convex, corners, landmark, rectify } from './geometry'
import DrawPlane from './DrawPlane.vue'
import PointDetails from './PointDetails.vue'
import ReferenceImage from './ReferenceImage.vue'
import RecordView from '../components/RecordView.vue'
const props = defineProps<{ graph: Graph; focus?: string }>()
const { state, inputs } = useWorkspace()
const index = ref(Math.max(0, props.graph.points?.findIndex((p) => p.id === props.focus) ?? 0))
const options = computed(
  () => props.graph.points?.map((p, i) => ({ label: p.id + ' · ' + term(p.kind), value: i })) || []
)
const point = computed(() => props.graph.points?.[index.value])
const kind = ref<string>('analog')
const plugins = computed(() =>
  state.assets.filter((a) => a.kind === 'plugin' && a.status === 'RELEASED' && a.definition.input === 'rgb')
)
const kinds = computed(() =>
  ['analog', 'digital', 'lamp', 'valve', 'surface']
    .map((value) => ({ value, label: term(value) }))
    .concat(plugins.value.map((p) => ({ value: refKey(p), label: assetLabel(p) })))
)
const source = computed(() => props.graph.sources.find((s) => s.id === point.value?.source)?.ref)
const device = computed(() => inputs.value.find((i) => i.value === source.value)?.deviceId)
const measurement = computed(() => point.value?.analog || point.value?.digital || point.value?.output === 'measurement')
const original = ref(''),
  rectified = ref(''),
  error = ref('')
const anchoring = ref(false)
const box = ref<Box>()
const canvas = shallowRef<HTMLCanvasElement>()
const others = computed(() =>
  props.graph.points
    ?.filter((p) => p !== point.value && p.source === point.value?.source && p.quad.length === 4)
    .map((p) => p.quad)
)
const anchors = computed(() => point.value?.anchors?.map((a) => corners(a.box)))
const locators = computed(() =>
  labelOptions(props.graph.models?.filter((m) => ['primary', 'frame'].includes(m.mode)) || [])
)
function locator(v: unknown) {
  if (!point.value) return
  if (v) point.value.locator = String(v)
  else {
    delete point.value.locator
    delete point.value.label
  }
}
const coordinateKey = computed(() =>
  JSON.stringify([point.value?.quad, point.value?.width, point.value?.height, source.value])
)
watch(
  () => [point.value, coordinateKey.value, original.value] as const,
  ([p, key, url], old, clean) => {
    let stale = false
    box.value = undefined
    rectified.value = ''
    canvas.value = undefined
    error.value = ''
    if (old?.[0] !== p) anchoring.value = false
    else if (p && key !== old?.[1] && p.anchors?.length) p.anchors = []
    if (!p || p.quad.length !== 4) return
    if (!convex(p.quad)) {
      error.value = tr('四角必须按顺序组成凸四边形')
      return
    }
    if (!url) return
    const timer = setTimeout(async () => {
      try {
        const image = await rectify(url, p.quad, p.width, p.height)
        if (!stale) {
          canvas.value = image
          rectified.value = image.toDataURL('image/png')
        }
      } catch (e) {
        if (!stale) error.value = errorText(e)
      }
    }, 100)
    clean(() => {
      stale = true
      clearTimeout(timer)
    })
  },
  { immediate: true }
)
function changeSource(v: unknown) {
  const p = point.value
  if (!p) return
  p.source = String(v)
  const nodes = props.graph.nodes.filter((n) => n.point === p.id)
  for (const b of props.graph.bindings) if (nodes.some((n) => n.id === b.root)) b.source = p.source
}
function rename(v: string) {
  if (!point.value || props.graph.points?.some((p) => p !== point.value && p.id === v)) return
  for (const n of props.graph.nodes) if (n.point === point.value.id) n.point = v
  point.value.id = v
}
function add() {
  const plugin = plugins.value.find((a) => refKey(a) === kind.value)
  addPoint(
    props.graph,
    plugin ? 'extension' : (kind.value as Calibration['kind']),
    undefined,
    point.value?.source,
    plugin
  )
  index.value = (props.graph.points?.length || 1) - 1
}
function remove() {
  const p = point.value
  if (!p) return
  const ids = props.graph.nodes.filter((n) => n.point === p.id && ['reading', 'device'].includes(n.op)).map((n) => n.id)
  if (
    props.graph.nodes.some((n) => [...(n.deps || []), ...Object.values(n.inputs || {})].some((id) => ids.includes(id)))
  ) {
    message.warning(tr('请先解除下游算法引用'))
    return
  }
  props.graph.nodes = props.graph.nodes.filter((n) => !ids.includes(n.id))
  props.graph.bindings = props.graph.bindings.filter((b) => !ids.includes(b.root))
  props.graph.points?.splice(index.value, 1)
  index.value = Math.max(0, index.value - 1)
}
function sample() {
  const p = point.value
  if (!p || !canvas.value || !box.value) return
  try {
    const entry = landmark(canvas.value, box.value)
    const [x, y, w, h] = entry.box
    if (p.anchors?.some(({ box: [a, b, c, d] }) => x + w > a && a + c > x && y + h > b && b + d > y))
      throw new Error(tr('固定参照区不能重叠'))
    const rows = (p.anchors ??= [])
    rows.push(entry)
    box.value = undefined
  } catch (e) {
    message.warning(errorText(e))
  }
}
</script>

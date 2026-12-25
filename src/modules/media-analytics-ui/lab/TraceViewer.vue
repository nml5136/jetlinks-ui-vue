<template>
  <div class="va-tools">
    <b>{{ tr('逐帧调试') }}</b>
    <a-space wrap>
      <a-input-number
        v-model:value="after"
        :min="0"
        :precision="0"
        :addon-before="tr('游标')"
        style="width: 154px"
      />
      <a-button
        size="small"
        :loading="loading"
        @click="reload++"
      >
        {{ tr('读取') }}
      </a-button>
      <a-button
        size="small"
        :disabled="!next || loading"
        @click="loadNext"
      >
        {{ tr('下一批') }}
      </a-button>
    </a-space>
  </div>
  <a-alert
    v-if="error || mediaError"
    class="va-gap"
    type="warning"
    show-icon
    :message="error || mediaError"
  />
  <a-skeleton
    v-if="loading && !rows.length"
    active
  />
  <a-empty
    v-else-if="!current"
    :description="tr('本批次没有跟踪记录，请检查任务跟踪开关或游标。')"
  />
  <template v-else>
    <div class="va-tools">
      <div class="va-row">
        <a-button
          size="small"
          :disabled="i <= 0"
          :aria-label="tr('上一帧')"
          @click="i--"
        >
          <LeftOutlined />
        </a-button>
        <span>{{ i + 1 }} / {{ rows.length }}</span>
        <a-button
          size="small"
          :disabled="i >= rows.length - 1"
          :aria-label="tr('下一帧')"
          @click="i++"
        >
          <RightOutlined />
        </a-button>
        <span class="va-muted">
          {{ current.frame.source }} · r{{ current.revision }} · {{ current.frame.pts_ms }} ms · #{{ current.cursor }}
        </span>
      </div>
      <a-button
        v-if="canPlay && !url"
        size="small"
        :loading="fetching"
        @click="open"
      >
        {{ tr('加载对应样本画面') }}
      </a-button>
    </div>
    <a-slider
      v-if="rows.length > 1"
      v-model:value="i"
      :min="0"
      :max="rows.length - 1"
      :tip-formatter="frameLabel"
    />
    <div class="va-cols">
      <div
        class="canvas"
        :style="{ aspectRatio: current.frame.width + '/' + current.frame.height }"
      >
        <video
          v-if="url"
          ref="video"
          :src="url"
          muted
          playsinline
          preload="auto"
          @loadedmetadata="seek"
          @seeked="synced"
          @loadeddata="synced"
          @error="fail"
        />
        <svg
          v-if="!url || ready"
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            v-for="(trail, k) in trails"
            :key="k"
            :points="trail"
            fill="none"
            stroke="#ffbc41"
            stroke-width="2"
            vector-effect="non-scaling-stroke"
          />
          <rect
            v-for="(obj, n) in objects"
            :key="'box' + n"
            :x="obj.box[0] * 1000"
            :y="obj.box[1] * 1000"
            :width="obj.box[2] * 1000"
            :height="obj.box[3] * 1000"
            fill="#42e2b018"
            stroke="#42e2b0"
            stroke-width="1.5"
            vector-effect="non-scaling-stroke"
          />
          <polygon
            v-for="point in points"
            :key="point.id"
            :points="path(point.quad)"
            fill="#30c6ff16"
            stroke="#30c6ff"
            stroke-width="1.5"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <template v-if="!url || ready">
          <span
            v-for="(obj, n) in objects"
            :key="'tag' + n"
            class="tag"
            :style="{ left: obj.box[0] * 100 + '%', top: obj.box[1] * 100 + '%' }"
          >
            {{ obj.label }} {{ obj.track ? '#' + obj.track : '' }} {{ Math.round(obj.score * 100) }}%
          </span>
          <span
            v-for="p in points"
            :key="'p' + p.id"
            class="tag point"
            :style="{ left: p.quad[0][0] * 100 + '%', top: p.quad[0][1] * 100 + '%' }"
          >
            {{ p.id }}
          </span>
        </template>
        <span
          v-if="!url"
          class="hint"
        >
          {{ tr('坐标示意图，无原始画面') }}
        </span>
        <span
          v-else-if="!ready"
          class="hint"
        >
          {{ tr('定位样本帧') }}
        </span>
      </div>
      <div>
        <div class="va-row va-gap">
          <a-tag>{{ tr('检测目标') }} {{ objects.length }}</a-tag>
          <a-tag>{{ tr('点位') }} {{ Object.keys(readings).length }}</a-tag>
          <a-tag>{{ tr('轨迹') }} {{ trails.length }}</a-tag>
        </div>
        <div
          v-for="(result, id) in readings"
          :key="id"
          class="va-row va-list-line"
        >
          <b>{{ id }}</b>
          {{ reading(result) }}
          <StatusTag :value="result.quality" />
        </div>
        <div
          v-for="(obj, n) in objects.slice(0, 6)"
          :key="n"
          class="va-row va-list-line"
        >
          <span>{{ obj.model }}</span>
          <b>{{ obj.label }}</b>
          <span>{{ numeric(obj.score) }}</span>
        </div>
        <RecordView
          :value="current.facts"
          :title="tr('逐帧原始结果')"
        />
      </div>
    </div>
  </template>
</template>
<script setup lang="ts">
import { ref, shallowRef, computed, watch, onBeforeUnmount } from 'vue'
import { LeftOutlined, RightOutlined } from '@ant-design/icons-vue'
import { useWorkspace } from '../workspace'
import { api, errorText } from '../api'
import type { Area, Box, Graph, Observation, Trace } from '../api/types'
import { tr, numeric, reading } from '../format'
import StatusTag from '../components/StatusTag.vue'
import RecordView from '../components/RecordView.vue'
const props = defineProps<{ graph: Graph; revision: number }>()
const { state, can } = useWorkspace()
const rows = shallowRef<Trace[]>([])
const i = ref(0),
  after = ref(0),
  reload = ref(0),
  next = ref(0)
const loading = ref(false),
  error = ref(''),
  fetching = ref(false),
  mediaError = ref(''),
  url = ref(''),
  ready = ref(false)
const video = ref<HTMLVideoElement>()
const current = computed<Trace | undefined>(() => rows.value[i.value])
const path = (a: Area) => a.map(([x, y]) => x * 1000 + ',' + y * 1000).join(' ')
const points = computed(
  () =>
    props.graph.points?.filter(
      (p) => p.source === current.value?.frame.source && current.value?.revision === props.revision
    ) || []
)
const readings = computed(() => (current.value?.facts.readings || {}) as Record<string, Observation>)
const frameLabel = (k?: number) => (k == null ? '' : rows.value[k]?.frame.pts_ms + ' ms')
const source = computed(() =>
  current.value?.revision === props.revision
    ? props.graph.sources.find((s) => s.id === current.value?.frame.source)?.ref
    : undefined
)
const canPlay = computed(
  () =>
    can('evidence') &&
    can('save') &&
    !!source.value &&
    /^sample-[a-f0-9]{32}$/.test(source.value) &&
    !current.value?.frame.live
)
interface Detection {
  model: string
  box: Box
  label: string
  track?: string
  score: number
}
function detections(row?: Trace): Detection[] {
  const list = row?.facts.objects
  const data = Array.isArray(list) && list.length ? list : row?.facts.predictions
  return Array.isArray(data) ? data.filter((d) => Array.isArray(d?.box) && d.box.length === 4) : []
}
const objects = computed(() => detections(current.value))
const trails = computed(() => {
  const row = current.value
  if (!row) return []
  return objects.value
    .filter((d) => d.track)
    .map((obj) => {
      const points: Area = []
      for (const r of rows.value.slice(Math.max(0, i.value - 19), i.value + 1)) {
        if (r.frame.source !== row.frame.source || r.frame.session !== row.frame.session || r.revision !== row.revision)
          continue
        const box = detections(r).find((d) => d.track === obj.track && d.model === obj.model)?.box
        if (box) points.push([box[0] + box[2] / 2, box[1] + box[3]])
      }
      return points.length > 1 ? path(points) : ''
    })
    .filter(Boolean)
})
watch(
  () => [reload.value, state.isActive, state.reload],
  async (_, __, cleanup) => {
    if (!state.isActive) return
    const ctl = new AbortController()
    cleanup(() => ctl.abort())
    error.value = ''
    loading.value = true
    try {
      const items = await api('test', ctl.signal).trace(props.graph.graph, after.value || 0)
      if (ctl.signal.aborted) return
      i.value = 0
      rows.value = items
      next.value = items.length === 50 ? items.at(-1)!.cursor : 0
    } catch (e) {
      if (!ctl.signal.aborted) error.value = errorText(e)
    } finally {
      if (!ctl.signal.aborted) loading.value = false
    }
  },
  { immediate: true }
)
let request: AbortController | undefined
function loadNext() {
  after.value = next.value
  reload.value++
}

function clear() {
  request?.abort()
  if (url.value) URL.revokeObjectURL(url.value)
  fetching.value = false
  url.value = ''
  ready.value = false
  mediaError.value = ''
}
function fail() {
  clear()
  mediaError.value = tr('样本画面与当前帧不匹配或无法解码')
}
function seek() {
  const v = video.value,
    t = current.value?.frame
  ready.value = false
  if (!v || !t || v.readyState < 1) return
  if (v.videoWidth !== t.width || v.videoHeight !== t.height || t.pts_ms < 0 || t.pts_ms / 1000 >= v.duration)
    return fail()
  v.currentTime = t.pts_ms / 1000
}
function synced() {
  const v = video.value,
    t = current.value?.frame
  ready.value = !!v && !!t && !v.seeking && Math.abs(v.currentTime - t.pts_ms / 1000) < 0.02
}
async function open() {
  if (!source.value || !canPlay.value) return
  clear()
  fetching.value = true
  const ctl = new AbortController()
  request = ctl
  try {
    const blob = await api('test', ctl.signal).sampleMedia(source.value)
    if (!ctl.signal.aborted) url.value = URL.createObjectURL(blob)
  } catch (e) {
    if (!ctl.signal.aborted) mediaError.value = errorText(e)
  } finally {
    if (!ctl.signal.aborted) fetching.value = false
  }
}
watch(() => [source.value, state.isActive], clear)
watch(current, seek, { flush: 'post' })
onBeforeUnmount(clear)
</script>
<style scoped>
.canvas {
  width: 100%;
  position: relative;
  overflow: hidden;
  border-radius: 6px;
  background-color: #15243a;
  background-image: linear-gradient(#26374f 1px, transparent 1px), linear-gradient(90deg, #26374f 1px, transparent 1px);
  background-size: 10% 10%;
}
.canvas svg,
.canvas video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.tag,
.hint {
  position: absolute;
  padding: 2px 5px;
  font-size: 11px;
  line-height: 16px;
  background: #0b493ce8;
  color: #fff;
  max-width: 80%;
  overflow: hidden;
  white-space: nowrap;
}
.point {
  background: #124a92d9;
}
.hint {
  bottom: 5px;
  left: 5px;
  background: #112238bf;
}
</style>

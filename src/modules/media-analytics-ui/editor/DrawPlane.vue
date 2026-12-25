<template>
  <div class="draw-plane">
    <div
      class="stage"
      :style="{ aspectRatio: String(aspect), maxWidth: 'min(100%, ' + Math.round(430 * aspect) + 'px)' }"
    >
      <img
        v-if="image"
        :src="image"
        alt=""
        draggable="false"
        @load="imageLoaded"
      />
      <svg
        ref="svg"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        :aria-label="title || tr('区域绘制')"
        tabindex="0"
        @pointerdown="draw"
        @pointermove="move"
        @pointerup="end"
        @pointercancel="end"
        @keydown.delete.prevent="undo"
        @contextmenu.prevent="undo"
      >
        <polygon
          v-for="(region, i) in overlays"
          :key="i"
          class="old"
          :points="path(region)"
        />
        <polygon
          v-if="shown.length >= 3"
          :points="path(shown)"
          class="shape"
        />
        <polyline
          v-else-if="shown.length > 1"
          :points="path(shown)"
          class="shape"
          fill="none"
        />
      </svg>
      <button
        v-for="([x, y], i) in pts"
        :key="i"
        type="button"
        :style="{ left: x * 100 + '%', top: y * 100 + '%' }"
        :aria-label="tr('顶点') + ' ' + (i + 1)"
        @pointerdown.prevent="grab($event, i)"
        @keydown="nudge($event, i)"
      >
        {{ i + 1 }}
      </button>
    </div>
    <div
      class="va-tools"
      style="margin: 8px 0 0"
    >
      <small class="va-muted">{{ hint }} · {{ pts.length }}{{ max !== 128 ? '/' + max : '' }}</small>
      <a-space>
        <a-button
          size="small"
          :disabled="!pts.length"
          @click="undo"
        >
          {{ tr('撤销顶点') }}
        </a-button>
        <a-button
          size="small"
          :disabled="!pts.length"
          @click="publish([])"
        >
          {{ tr('重绘') }}
        </a-button>
      </a-space>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Point, Area, Box } from '../api/types'
import { unit, corners, boxBetween } from './geometry'
import { useFieldError } from './validation'
import { tr } from '../format'
const props = defineProps<{
  modelValue?: unknown
  kind: 'quad' | 'line' | 'polygon' | 'box' | 'point'
  image?: string
  overlays?: Area[]
  title?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: Area | Box | Point] }>()
const aspect = ref(16 / 9)
const svg = ref<SVGSVGElement>()
const pts = ref<Area>([])
const report = useFieldError()
watch(
  () => props.kind === 'box' && pts.value.length === 1,
  (pending) => report(pending ? tr('请完成矩形框选或撤销顶点') : undefined),
  { flush: 'sync' }
)
let dragging = -1
let boxStart: Point | undefined
const max = computed(() => ({ quad: 4, line: 2, polygon: 128, box: 2, point: 1 }[props.kind]))
const hint = computed(() =>
  tr(
    {
      quad: '依次点选左上、右上、右下、左下',
      line: '点击起点和终点',
      polygon: '点击增加顶点，拖动调整位置',
      box: '拖动框选或点选两个对角',
      point: '单击选取位置'
    }[props.kind]
  )
)
const shown = computed(() =>
  props.kind === 'box' && pts.value.length === 2 ? corners(boxBetween(pts.value[0], pts.value[1])) : pts.value
)
function path(a: Area) {
  return a.map(([x, y]) => x * 1000 + ',' + y * 1000).join(' ')
}
function imageLoaded(e: Event) {
  const image = e.target as HTMLImageElement
  aspect.value = image.naturalWidth / image.naturalHeight
}
watch(
  () => [props.modelValue, props.kind] as const,
  ([value, kind]) => {
    if (!Array.isArray(value) || !value.length) pts.value = []
    else if (kind === 'box' && value.length === 4) {
      const [x, y, w, h] = value
      pts.value = [
        [x, y],
        [x + w, y + h]
      ]
    } else if (kind === 'point') pts.value = [value as Point]
    else pts.value = value.filter((v) => Array.isArray(v) && v.length === 2).map(([x, y]) => [x, y])
  },
  { immediate: true, deep: true }
)
function publish(p: Area) {
  pts.value = p
  if (props.kind === 'box') {
    if (p.length === 2) emit('update:modelValue', boxBetween(p[0], p[1]))
    else if (!p.length) emit('update:modelValue', [])
  } else if (props.kind === 'point') emit('update:modelValue', p[0] || [])
  else emit('update:modelValue', p)
}
function coords(e: PointerEvent): Point {
  const r = svg.value!.getBoundingClientRect()
  return [unit((e.clientX - r.left) / r.width), unit((e.clientY - r.top) / r.height)]
}
function grab(e: PointerEvent, i: number) {
  dragging = i
  svg.value?.setPointerCapture(e.pointerId)
}
function draw(e: PointerEvent) {
  if (e.button !== 0) return
  const p = coords(e)
  if (props.kind === 'box') {
    if (pts.value.length === 1) {
      publish([pts.value[0], p])
      return
    }
    pts.value = [p]
    boxStart = p
    svg.value?.setPointerCapture(e.pointerId)
    return
  }
  if (props.kind === 'point') publish([p])
  else if (pts.value.length < max.value) publish([...pts.value, p])
}
function move(e: PointerEvent) {
  if (boxStart) {
    const p = coords(e)
    if (Math.hypot(p[0] - boxStart[0], p[1] - boxStart[1]) > 0.005) pts.value = [boxStart, p]
  }
  if (dragging >= 0) {
    const area = pts.value.slice()
    area[dragging] = coords(e)
    publish(area)
  }
}
function end() {
  if (boxStart && pts.value.length === 2) publish(pts.value)
  dragging = -1
  boxStart = undefined
}
function undo() {
  publish(props.kind === 'box' ? [] : pts.value.slice(0, -1))
}
function nudge(e: KeyboardEvent, i: number) {
  if (e.key === 'Delete') return undo()
  const delta: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  if (!delta[e.key]) return
  e.preventDefault()
  const [dx, dy] = delta[e.key],
    a = pts.value.slice()
  a[i] = [unit(a[i][0] + dx * 0.001), unit(a[i][1] + dy * 0.001)]
  publish(a)
}
</script>
<style scoped>
.draw-plane {
  padding: 11px 12px;
  background: var(--va-tint);
  border-radius: 6px;
}
.stage {
  position: relative;
  margin: auto;
  background: linear-gradient(#27364d 1px, transparent 1px), linear-gradient(90deg, #27364d 1px, transparent 1px),
    #18263a;
  background-size: 10% 10%;
  touch-action: none;
}
.stage img,
.stage svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  user-select: none;
}
.stage svg {
  cursor: crosshair;
}
.stage button {
  position: absolute;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  padding: 0;
  width: 19px;
  height: 19px;
  font: 11px/16px sans-serif;
  cursor: move;
  border: 1.5px solid white;
  color: white;
  background: #155eee;
  box-shadow: 0 1px 4px #0004;
  touch-action: none;
}
.shape,
.old {
  stroke-width: 2;
  stroke: #4cd8ff;
  fill: #35c5ff2b;
  vector-effect: non-scaling-stroke;
}
.old {
  stroke: #32e7a3;
  fill: #32e7a32b;
}
</style>

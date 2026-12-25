<template>
  <div
    ref="element"
    class="trend"
    role="img"
    :aria-label="tr('历史趋势')"
  />
</template>
<script setup lang="ts">
import { ref, watch, onBeforeUnmount, onMounted, onActivated, onDeactivated } from 'vue'
import * as echarts from 'echarts'
import type { AnalysisEvent } from '../api/types'
import { tr, when, term } from '../format'
const props = defineProps<{ rows: AnalysisEvent[]; unit?: string; device?: boolean }>()
const emit = defineEmits<{ select: [item: AnalysisEvent] }>()
const element = ref<HTMLElement>()
let chart: echarts.ECharts | undefined
let observer: ResizeObserver | undefined
function draw() {
  if (!chart) return
  const ordered = props.rows.slice().reverse()
  const states = [...new Set(ordered.map((r) => r.body.state).filter((v): v is string => !!v))]
  const data = ordered.map((r) =>
    r.body.valid ? (props.device ? states.indexOf(r.body.state || '') : r.body.value) : null
  )
  chart.setOption(
    {
      animation: false,
      grid: { top: 25, left: 18, right: 24, bottom: 32, containLabel: true },
      tooltip: {
        trigger: 'axis',
        renderMode: 'richText',
        valueFormatter: (v: unknown) =>
          v == null ? tr('拒读') : props.device ? term(states[Number(v)]) : String(v) + ' ' + (props.unit || '')
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: ordered.map((e) => when(e.frame.utc_ms)),
        axisLabel: { formatter: (s: string) => s.slice(11), hideOverlap: true }
      },
      yAxis: props.device
        ? { type: 'category', data: states.map(term) }
        : { type: 'value', scale: true, name: props.unit || '' },
      dataZoom: [{ type: 'inside' }, { type: 'slider', height: 16, bottom: 3 }],
      series: [
        {
          type: 'line',
          name: props.device ? tr('设备状态') : tr('有效读数'),
          data,
          connectNulls: false,
          step: props.device ? 'end' : false,
          showSymbol: ordered.length < 80,
          symbolSize: 6,
          itemStyle: { color: '#315efb' },
          areaStyle: props.device ? undefined : { color: 'rgba(49,94,251,0.09)' }
        }
      ]
    },
    { notMerge: true }
  )
}
function attach() {
  if (!element.value || chart) return
  chart = echarts.init(element.value)
  chart.on('click', (e) => {
    const item = props.rows[props.rows.length - e.dataIndex - 1]
    if (item) emit('select', item)
  })
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(element.value)
  draw()
}
function dispose() {
  observer?.disconnect()
  chart?.dispose()
  chart = undefined
}
watch(() => [props.rows, props.unit, props.device], draw)
onMounted(attach)
onActivated(attach)
onDeactivated(dispose)
onBeforeUnmount(dispose)
</script>
<style scoped>
.trend {
  height: 248px;
  min-width: 0;
  width: 100%;
}
</style>

<template>
  <div class="va-tools">
    <strong>{{ tr('回放精度评估') }}</strong>
    <a-space wrap>
      <input
        hidden
        ref="file"
        type="file"
        accept=".json,application/json"
        @change="load"
      />
      <a-button
        :disabled="!eligible || saving"
        @click="file?.click()"
      >
        {{ tr('导入真值标注') }}
      </a-button>
      <a-button
        :disabled="!eligible || saving"
        @click="exportResults"
      >
        {{ tr('导出回放结果') }}
      </a-button>
    </a-space>
  </div>
  <p class="va-muted">
    {{ tr('使用 V4 评测标注格式，仅评估当前修订的单次完整回放。浏览器计算结果供调试，正式验收使用离线评测工具。') }}
  </p>
  <a-alert
    v-if="!eligible"
    type="info"
    :message="tr('请先选择已结束、未循环的文件回放任务。')"
  />
  <a-alert
    v-if="failure"
    type="error"
    :message="failure"
  />
  <a-spin v-if="saving" />
  <template v-if="result">
    <div class="va-tools">
      <b>{{ result.graph }} · r{{ result.revision }} · {{ result.basis }}</b>
      <a-button
        size="small"
        @click="save('preview', result)"
      >
        {{ tr('导出评估明细') }}
      </a-button>
    </div>
    <div
      v-for="(e, i) in result.events"
      :key="i"
      class="va-list-line"
    >
      <strong>{{ e.code }} · {{ e.binding }}</strong>
      <div class="va-row">
        <a-tag color="green">TP {{ e.tp }}</a-tag>
        <a-tag color="orange">FP {{ e.fp }}</a-tag>
        <a-tag color="red">FN {{ e.fn }}</a-tag>
        <span>{{ tr('精确率') }} {{ percent(e.precision) }}</span>
        <span>{{ tr('召回率') }} {{ percent(e.recall) }}</span>
        <span>{{ tr('时间偏差') }} P95 {{ e.timing_p95_ms ?? '—' }} ms</span>
      </div>
    </div>
    <div
      v-for="(m, i) in result.meters"
      :key="i"
      class="va-list-line"
    >
      <b>{{ m.point }} · {{ term(m.kind) }}</b>
      <div class="va-row">
        <span>{{ tr('有效覆盖率') }} {{ percent(m.coverage) }}</span>
        <span v-if="m.kind === 'analog'">{{ tr('满量程误差') }} P95 {{ percent(m.p95_span_error) }}</span>
        <span v-else>{{ tr('整字段准确率') }} {{ percent(m.exact_field) }}</span>
        <a-tag>{{ tr('拒读') }} {{ m.rejected }}</a-tag>
        <a-tag :color="m.faults.length ? 'red' : 'green'">{{ tr('异常记录') }} {{ m.faults.length }}</a-tag>
      </div>
    </div>
    <RecordView
      :title="tr('评估明细')"
      :value="result"
    />
  </template>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, onBeforeUnmount } from 'vue'
import type { Graph, AnalysisEvent, NodeStatus } from '../api/types'
import { api } from '../api'
import { useAction, useWorkspace } from '../workspace'
import { tr, term, pretty } from '../format'
import { evaluate, type Annotations } from './evaluate'
import RecordView from '../components/RecordView.vue'
const props = defineProps<{ graph: Graph; runtime?: NodeStatus }>()
const { active, state, inputs } = useWorkspace()
const { saving, run, failure } = useAction()
const eligible = computed(
  () =>
    props.runtime?.node?.state === 'EOS' &&
    props.runtime.node.revision === active.value?.revision &&
    props.graph.test &&
    props.graph.sources.every((s) => !s.loop && inputs.value.some((opt) => opt.sample && s.ref === opt.value))
)
const percent = (v: number | null) => (v === null ? '—' : (v * 100).toFixed(2) + '%')
const file = ref<HTMLInputElement>()
const result = shallowRef<ReturnType<typeof evaluate>>()
const ctl = new AbortController()
onBeforeUnmount(() => ctl.abort())
async function events() {
  const id = active.value
  if (!eligible.value || !id) throw new Error(tr('请先选择已结束、未循环的文件回放任务。'))
  const data: AnalysisEvent[] = []
  const client = api(state.scope, ctl.signal)
  let cursor = 0
  for (let i = 0; i < 101; i++) {
    const page = await client.events(id.graph, cursor)
    data.push(...page.items.filter((e) => e.revision === id.revision))
    if (page.items.length < 200) return data
    if (page.next <= cursor) throw new Error(tr('事件游标未推进'))
    cursor = page.next
  }
  throw new Error(tr('记录量过大，请使用离线评测工具。'))
}
function save(name: string, obj: unknown) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([pretty(obj)], { type: 'application/json' }))
  link.href = url
  link.download = props.graph.graph + '-' + name + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function exportResults() {
  void run(async () => save('result', { events: await events() }))
}
function load(e: Event) {
  const element = e.target as HTMLInputElement
  const f = element.files?.[0]
  element.value = ''
  if (!f) return
  result.value = undefined
  void run(async () => {
    if (f.size > 4 * 1024 * 1024) throw new Error(tr('标注文件不能超过 4 MB'))
    const labels: Annotations = JSON.parse(await f.text())
    if (labels.graph !== active.value?.graph || labels.revision !== active.value?.revision)
      throw new Error(tr('标注与当前任务或修订不符'))
    const data = await events()
    result.value = evaluate(labels, data)
  })
}
</script>

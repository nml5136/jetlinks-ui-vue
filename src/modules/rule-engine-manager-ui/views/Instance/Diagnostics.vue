<template>
  <a-spin :spinning="loading">
    <a-alert v-if="!loading && row.state.value === 'started' && !running" type="warning"
             :message="t('Visual.unhealthy')" show-icon />
    <a-alert v-if="!loading && row.state.value === 'disable' && active.length && !row.pending"
             type="warning" :message="t('Visual.cleanupNeeded')" show-icon>
      <template #action>
        <a-popconfirm :title="t('Visual.confirmControl', [t('Instance.index.020452-2'), row.modelVersion])" @confirm="retryStop">
          <j-permission-button hasPermission="rule-engine/Instance:stop" size="small">
            {{ t('Visual.retryStop') }}
          </j-permission-button>
        </a-popconfirm>
      </template>
    </a-alert>
    <h4>{{ t('Visual.tasks') }} ({{ active.length }})</h4>
    <a-table size="small" :columns="taskColumns" :data-source="active" row-key="nodeId"
             :pagination="{ pageSize: 8, hideOnSinglePage: true }">
      <template #bodyCell="{ column: col, record }">
        <span v-if="col.dataIndex === 'nodeId'" :title="record.nodeId">{{ record.name || record.nodeId }}</span>
        <template v-else-if="col.dataIndex === 'state'">
          <a-badge :status="record.state === 'running' ? 'success' : 'warning'"
                   :text="taskState(record.state)" />
          <a-popconfirm v-if="running && record.executor === 'visual-inject'" :title="t('Visual.confirmInject')"
                        @confirm="inject(record)">
            <j-permission-button hasPermission="rule-engine/Instance:start" type="link" size="small" :loading="injecting">
              {{ t('Visual.inject') }}
            </j-permission-button>
          </a-popconfirm>
        </template>
      </template>
    </a-table>
    <template v-if="canDebug">
      <h4>{{ t('Visual.events') }}</h4>
      <p class="history-hint">{{ t('Visual.historyHint') }}</p>
      <div v-if="running" class="stream-controls">
        <a-select v-model:value="selected" class="node-select" :options="nodeOptions" :disabled="live"
                  :placeholder="t('Visual.selectNode')" />
        <a-button :type="live ? 'default' : 'primary'" :disabled="!selected" @click="live ? stop() : startLive()">
          {{ t(live ? 'Visual.stopLive' : 'Visual.live') }}
        </a-button>
        <a-badge v-if="live" :status="connected ? 'processing' : 'warning'"
                 :text="t(connected ? 'Visual.connected' : 'Visual.connecting')" />
      </div>
      <a-alert v-if="gap" class="notice" type="warning" :message="t('Visual.gap', [omitted])" show-icon />
      <a-alert v-if="ended" class="notice" type="info" :message="t('Visual.streamEnded')" show-icon />
      <a-table size="small" :columns="eventColumns" :data-source="recent" row-key="key"
               :pagination="{ pageSize: 5, hideOnSinglePage: true }">
        <template #bodyCell="{ column: col, record }">
          <span v-if="col.dataIndex === 'nodeId'" :title="record.nodeId">
            {{ taskNames.get(record.nodeId) || record.nodeId }}
          </span>
          <span v-if="col.dataIndex === 'summary'" :title="record.details">{{ record.summary }}</span>
        </template>
      </a-table>
      <h4>{{ t('Visual.receipts') }}</h4>
      <p class="history-hint">{{ t('Visual.receiptHint') }}</p>
      <a-table size="small" :columns="receiptColumns" :data-source="actions" row-key="id"
               :pagination="{ pageSize: 5, hideOnSinglePage: true }">
        <template #bodyCell="{ column: col, record }">
          <template v-if="col.dataIndex === 'status'">
            <a-tag :color="statusColors[record.status]">{{ t('Visual.' + record.status) }}</a-tag>
          </template>
        </template>
      </a-table>
      <a-space v-if="receiptPage > 0 || actions.length === 20" class="pages">
        <a-button size="small" :disabled="receiptPage === 0" @click="loadReceipts(receiptPage - 1)">{{ t('Visual.newer') }}</a-button>
        <a-button size="small" :disabled="actions.length < 20" @click="loadReceipts(receiptPage + 1)">{{ t('Visual.older') }}</a-button>
      </a-space>
      <h4>{{ t('Visual.operations') }}</h4>
      <a-table size="small" :columns="logColumns" :data-source="operations" row-key="id"
               :pagination="{ pageSize: 5, hideOnSinglePage: true }" />
    </template>
  </a-spin>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { wsClient } from '@jetlinks-web/core'
import { useAuthStore } from '@/store'
import {
  tasks, events, logs, receipts, requestToken, injectMessage, type Task, type FlowRow, type Operation, type Receipt, type ResultEvent
} from '../../api/instance'
import { runControl } from './operation'
import { onlyMessage } from '@jetlinks-web/utils'

const { t } = useI18n()
const props = defineProps<{ row: FlowRow }>()
const emit = defineEmits(['changed'])
const canDebug = useAuthStore().hasPermission('rule-engine/Instance:debug')
const loading = ref(true)
const active = ref<Task[]>([])
const running = computed(() => props.row.accepting && active.value.length > 0 && active.value.every(task =>
  task.state === 'running' && task.version === props.row.modelVersion))
const operations = ref<(Operation & { time: string })[]>([])
const actions = ref<(Omit<Receipt, 'action'> & { action: string; cycle: string; time: string })[]>([])
const receiptPage = ref(0)
const column = (label: string, dataIndex: string, width?: number) => ({ title: t(label), dataIndex, width, ellipsis: true })
const taskState = (state: string) => ['running', 'inactive', 'unknown'].includes(state) ? t('Visual.' + state) : state
const taskNames = computed(() => new Map(active.value.map(task => [task.nodeId, task.name])))
const taskColumns = [
  column('Visual.node', 'nodeId'), column('Visual.type', 'executor'),
  column('Visual.version', 'version', 90), column('Instance.index.020452-4', 'state', 118)
]
const eventColumns = [
  column('Visual.time', 'time', 100), column('Visual.node', 'nodeId'), column('Visual.runId', 'runId', 105),
  column('Visual.outcome', 'outcome'), column('Visual.data', 'summary')
]
const logColumns = [
  column('Visual.time', 'time', 178), column('Instance.index.020452-6', 'action', 100), column('Visual.version', 'targetVersion', 80),
  column('Visual.actor', 'actorId'), column('Visual.outcome', 'message')
]
const receiptColumns = [
  column('Visual.sourceTime', 'time', 178), column('Visual.cycle', 'cycle', 102), column('Visual.version', 'version', 76),
  column('Instance.index.020452-6', 'action'), column('Visual.resource', 'resource'), column('Visual.outcome', 'status')
]
const statusColors: Record<string, string> = {
  accepted: 'processing', delivered: 'success', confirmed: 'success', notSubmitted: 'warning', failed: 'error', unknown: 'warning'
}

const injecting = ref(false)
let afterInject: ReturnType<typeof setTimeout> | undefined
let disposed = false

// Injection acknowledges admission. Downstream tasks may finish after that response.
async function updateAfterInject() {
  if (disposed || !canDebug) return
  const latest = await events(props.row.id)
  if (disposed || latest.status !== 200) return
  merge(latest.result)
  if (receiptPage.value === 0 && latest.result.some(event => /^(trigger|relieve|notify)-/.test(event.outcome))) {
    await loadReceipts(0)
  }
}

async function inject(task: Task) {
  if (injecting.value || !running.value) return
  injecting.value = true
  try {
    if ((await injectMessage(props.row.id, task.nodeId, props.row.modelVersion)).status === 200) {
      onlyMessage(t('Visual.injected'), 'success')
      if (canDebug && !disposed) {
        clearTimeout(afterInject)
        afterInject = setTimeout(() => void updateAfterInject().catch(() => {}), 1000)
        await updateAfterInject()
      }
    }
  } finally {
    injecting.value = false
  }
}

async function retryStop() {
  if (loading.value) return
  loading.value = true
  try {
    await runControl(props.row, 'stop', t)
  } finally {
    loading.value = false
    emit('changed')
  }
}

const actionNames: Record<string, string> = {
  start: t('Instance.index.020452-9'), stop: t('Instance.index.020452-2'),
  publish: t('Visual.publish'), rollback: t('Visual.rollback')
}
const outcomes: Record<string, string> = {
  input: t('Visual.input'), output: t('Visual.output'), result: t('Visual.result'), filtered: t('Visual.filtered'),
  dropped: t('Visual.dropped'), failed: t('Visual.nodeFailed'), 'missing-field': t('Visual.missingField'),
  sent: t('Visual.sent'), 'plugin-failed': t('Visual.pluginFailed'),
  'binding-unavailable': t('Visual.bindingUnavailable'), 'alarm-unconfirmed': t('Visual.alarmUnconfirmed'),
  'alarm-unavailable': t('Visual.alarmUnavailable'),
  'input-overflow': t('Visual.inputOverflow'), 'input-failed': t('Visual.inputFailed'),
  'notify-unconfirmed': t('Visual.notifyUnconfirmed'), 'unavailable-device': t('Visual.unavailableDevice')
}
const outcome = (value: string) => {
  if (value.startsWith('ports ')) return t('Visual.ports', [(value.match(/\d+/g) || []).map(i => Number(i) + 1).join(', ')])
  const [, action, state] = /^(trigger|relieve|notify)-(confirmed|accepted|unknown|failed|notSubmitted|duplicate)$/.exec(value) || []
  return action ? t('Visual.' + action) + ' · ' + t('Visual.' + state) : outcomes[value] || value
}

const records = ref<ResultEvent[]>([])
const selected = ref<string>()
const nodeOptions = computed(() => active.value.map(task => ({
  value: task.nodeId, label: (task.name || task.executor) + ' · ' + task.nodeId
})))
const live = ref(false)
const connected = ref(false)
const gap = ref(false)
const ended = ref(false)
const omitted = ref(0)
let stream: { unsubscribe(): void } | undefined
let connection: { unsubscribe(): void } | undefined
let connectTimeout: ReturnType<typeof setTimeout> | undefined
function summary(data: ResultEvent['summary']) {
  const value = data.value ?? data.times
  return [value != null ? String(value) + (data.unit || '') : '', data.quality].filter(Boolean).join(' · ') || '—'
}
const recent = computed(() => records.value.filter(event => !live.value || event.nodeId === selected.value).map(event => ({
  key: event.runId + '-' + event.sequence, runId: event.runId,
  nodeId: event.nodeId, outcome: outcome(event.outcome), time: new Date(event.timestamp).toLocaleTimeString(),
  summary: summary(event.summary),
  details: Object.entries(event.summary).map(([field, value]) => `${field} = ${value}`).join(', ')
})))

function merge(incoming: ResultEvent[]) {
  const byId = new Map(records.value.map(event => [event.runId + '-' + event.sequence, event]))
  for (const event of incoming) {
    if (event.instanceId === props.row.id && event.version === props.row.modelVersion) {
      byId.set(event.runId + '-' + event.sequence, event)
    }
  }
  records.value = Array.from(byId.values()).sort((a, b) => b.timestamp - a.timestamp || b.sequence - a.sequence).slice(0, 100)
}

function stop() {
  clearTimeout(connectTimeout)
  stream?.unsubscribe()
  connection?.unsubscribe()
  stream = connection = undefined
  live.value = false
  connected.value = false
}

function watchConnection() {
  clearTimeout(connectTimeout)
  connectTimeout = setTimeout(() => {
    if (live.value && !connected.value) {
      stop()
      ended.value = true
    }
  }, 30000)
}

function startLive() {
  stop()
  if (!canDebug || !running.value || !selected.value) return
  live.value = true
  ended.value = gap.value = false
  omitted.value = 0
  const topic = `/rule-engine/${props.row.id}/${selected.value}/event/result`
  const requestId = 'visual-' + requestToken()
  const latest = records.value.find(event => event.nodeId === selected.value)
  const parameters = { version: props.row.modelVersion, after: latest?.sequence ?? 0, runId: latest?.runId }
  watchConnection()
  connection = wsClient.connectionEvents$.subscribe(event => {
    if (event.type === 'disconnected') {
      connected.value = false
      gap.value = true
      watchConnection()
    }
  })
  // The shared client replays this request after reconnect, using the most recent acknowledged cursor.
  stream = wsClient.getWebSocket(requestId, topic, parameters).subscribe({
    next: message => {
      const page = message.payload as { events: ResultEvent[]; next: number; runId: string; gap: boolean; dropped: number; version: number }
      if (!live.value || message.requestId !== requestId || message.topic !== topic || page?.version !== parameters.version) return
      clearTimeout(connectTimeout)
      connected.value = true
      gap.value ||= page.gap
      omitted.value += page.dropped
      parameters.after = page.next
      parameters.runId = page.runId
      merge(page.events)
      if (page.events.some(event => /^(trigger|relieve|notify)-/.test(event.outcome))) void loadReceipts(0)
    },
    complete: () => {
      stop()
      ended.value = true
    }
  })
}

async function loadReceipts(page: number) {
  const response = await receipts(props.row.id, page)
  if (response.status === 200) {
    receiptPage.value = page
    actions.value = response.result.map(item => ({
      ...item, action: t('Visual.' + item.action), cycle: item.cycleId.slice(0, 8),
      time: new Date(item.sourceTime).toLocaleString()
    }))
  }
}

onMounted(async () => {
  const id = props.row.id
  try {
    const response = await tasks(id)
    if (response.status === 200) {
      active.value = response.result
      selected.value = (active.value.find(task => task.executor === 'visual-trace') ?? active.value[0])?.nodeId
    }
    if (canDebug) {
      const [latest, log] = await Promise.all([events(id), logs(id), loadReceipts(0)])
      if (latest.status === 200) merge(latest.result)
      if (log.status === 200) {
        operations.value = log.result.map(item => ({
          ...item, time: new Date(item.updatedAt).toLocaleString(), action: actionNames[item.action] || item.action
        }))
      }
    }
  } finally {
    loading.value = false
  }
})
onDeactivated(stop)
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(afterInject)
  stop()
})
</script>

<style scoped>
h4 { margin: 18px 0 10px; font-weight: 600; }
.history-hint { margin: 0 0 10px; color: rgba(0, 0, 0, .6); }
.stream-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; }
.notice { margin-bottom: 12px; }
.node-select { width: 260px; }
.pages { margin-top: 8px; }
</style>

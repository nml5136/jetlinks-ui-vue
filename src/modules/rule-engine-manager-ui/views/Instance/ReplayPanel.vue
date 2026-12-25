<template>
  <a-space direction="vertical" class="panel" :size="16">
    <a-alert type="info" :message="t('Visual.replayHint')" show-icon />
    <a-space v-if="canValidate">
      <a-button :loading="loading" @click="check">{{ t('Visual.validate') }}</a-button>
      <a-tag v-if="validation?.valid" color="success">{{ t('Visual.compatible', [validation.nodes.length]) }}</a-tag>
    </a-space>
    <a-alert v-for="(issue, index) in validation?.errors" :key="index" type="error"
             :message="[issue.nodeId, issue.field, issue.message].filter(Boolean).join(' · ')" show-icon />
    <template v-if="canSimulate && (!canValidate || validation?.valid)">
      <a-form layout="vertical">
        <a-form-item :label="t('Visual.source')">
          <a-select v-if="canValidate" v-model:value="source" :options="sources" />
          <a-input v-else v-model:value="source" :maxlength="64" />
        </a-form-item>
        <a-form-item>
          <a-space wrap>
            <a-switch v-model:checked="advanced" />
            <span>{{ t('Visual.advanced') }}</span>
            <a-button v-if="isProperty" type="link" size="small" @click="fillExample">{{ t('Visual.loadWindowSample') }}</a-button>
          </a-space>
        </a-form-item>
        <a-form-item v-if="advanced" :label="t('Visual.timeline')">
          <a-textarea v-model:value="series" :auto-size="{ minRows: 5, maxRows: 12 }" :maxlength="25000" />
          <div class="hint">{{ t('Visual.sampleHint') }}</div>
        </a-form-item>
        <a-form-item v-else :label="t('Visual.samples')">
          <a-input v-model:value="values" placeholder="79,80,82,76,75,74" />
        </a-form-item>
        <a-form-item v-if="!advanced" :label="t('Visual.interval')">
          <a-input-number v-model:value="interval" :precision="0" :min="1" :max="3600000" />
        </a-form-item>
        <a-button type="primary" :loading="loading" :disabled="!source || !(advanced ? series : values).trim()" @click="play">
          {{ t('Visual.simulate') }}
        </a-button>
      </a-form>
      <template v-if="steps.length">
        <a-alert type="success" show-icon :message="t('Visual.replaySummary', [steps.length, previewCount])" />
        <a-table size="small" :columns="columns" :data-source="steps" row-key="index"
                 :pagination="{ pageSize: 10 }">
          <template #bodyCell="{ column, record }">
            <span v-if="column.dataIndex === 'nodeId'" :title="record.nodeId">{{ nodeName(record.nodeId) }}</span>
          </template>
        </a-table>
      </template>
    </template>
  </a-space>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { useAuthStore } from '@/store'
import { simulate, validate, type FlowRow, type Validation, type Sample } from '../../api/instance'

const { t } = useI18n()
const props = defineProps<{ row: FlowRow }>()
const auth = useAuthStore()
const canValidate = auth.hasPermission('rule-engine/Instance:validate')
const canSimulate = auth.hasPermission('rule-engine/Instance:simulate')
const validation = ref<Validation>()
const source = ref('')
const isProperty = computed(() => validation.value?.nodes.some(node => node.id === source.value && node.type === 'device-property'))
const nodeName = (id: string) => validation.value?.nodes.find(node => node.id === id)?.name || id
const sources = computed(() => (validation.value?.nodes || [])
  .filter(node => node.source ?? ['timer', 'device-property', 'device-event', 'device-state', 'alarm-state',
    'inject', 'http in', 'mqtt in', 'kafka-consumer', 'rabbitmq-consumer', 'device-gateway',
    'tcp in', 'udp in', 'websocket in'].includes(node.type))
  .map(node => ({ label: `${node.name || node.type} · ${node.id}`, value: node.id })))
const values = ref('79,80,82,76,75,74')
const interval = ref(1000)
const advanced = ref(false)
const series = ref('')
const loading = ref(false)
const steps = ref<{ index: number; type: string; time: string; nodeId: string; targets: string; value: string; preview: string }[]>([])
const previewCount = computed(() => steps.value.filter(step => step.preview !== '—').length)
const columns = [
  { title: t('Visual.time'), dataIndex: 'time', width: 105 },
  { title: t('Visual.node'), dataIndex: 'nodeId', ellipsis: true },
  { title: t('Visual.type'), dataIndex: 'type', ellipsis: true },
  { title: t('Visual.value'), dataIndex: 'value', width: 90 },
  { title: t('Visual.preview'), dataIndex: 'preview', ellipsis: true },
  { title: t('Visual.next'), dataIndex: 'targets', ellipsis: true }
]

function fillExample() {
  const seconds = [0, 1, 2, 3, 4, 5, 6, 7, 13, 2, 14, 15, 16]
  const ids = ['m0', 'm1', 'm1', 'm2', 'm3', 'm4', 'm5', 'bad', 'm6', 'late', 'm7', 'm8', 'm9']
  series.value = [79, 80, 80, 83, 84, 77, 74, 74, 75, 70, 74, 81, 82].map((value, i) =>
    JSON.stringify({ at: seconds[i] * 1000, received: i === 9 ? 13000 : undefined,
      value, messageId: ids[i], quality: i === 7 ? 'BAD' : 'GOOD' })).join('\n')
  advanced.value = true
  steps.value = []
}

async function check() {
  loading.value = true
  try {
    steps.value = []
    const response = await validate(props.row)
    if (response.status === 200) {
      validation.value = response.result
      source.value = sources.value[0]?.value || ''
    }
  } finally {
    loading.value = false
  }
}

function readSamples(now: number): Sample[] {
  if (!advanced.value) {
    const data = values.value.split(/[,，]/).map(item => item.trim())
    if (!interval.value || data.length > 100 || data.some(item => !item || !Number.isFinite(Number(item)))) {
      throw new TypeError()
    }
    return data.map((item, index) => ({
      nodeId: source.value, timestamp: now + interval.value * index, value: Number(item), quality: 'GOOD'
    }))
  }
  const lines = series.value.trim().split(/\r?\n/)
  if (lines.length > 100) throw new TypeError()
  return lines.map(line => {
    const item = JSON.parse(line)
    const received = item.received ?? item.at
    if (!Number.isSafeInteger(item.at) || item.at < 0 || !Number.isSafeInteger(received) || received < item.at ||
        !['number', 'boolean', 'string'].includes(typeof item.value) ||
        (item.quality !== undefined && item.quality !== 'GOOD' && item.quality !== 'BAD') ||
        (item.messageId !== undefined && typeof item.messageId !== 'string')) throw new TypeError()
    return { nodeId: source.value, timestamp: now + item.at, receivedAt: now + received,
      value: item.value, messageId: item.messageId, quality: item.quality ?? 'GOOD' }
  })
}

async function play() {
  const now = Date.now()
  let samples: Sample[]
  steps.value = []
  try {
    samples = readSamples(now)
  } catch {
    onlyMessage(t(advanced.value ? 'Visual.invalidSeries' : 'Visual.invalidSample'), 'warning')
    return
  }
  loading.value = true
  try {
    const response = await simulate(props.row, samples)
    if (response.status === 200) {
      steps.value = response.result.map((step, index) => ({
        index, nodeId: step.nodeId, type: step.type, time: '+' + (step.time - now) + ' ms',
        targets: step.targets.map(nodeName).join(', ') || '—', value: String(step.data.value ?? step.data.times ?? '—'),
        preview: step.data.preview
          ? t('Visual.' + step.data.preview) + ' · ' + String(step.data.channel ?? step.data.alarm)
          : '—'
      }))
    }
  } finally {
    loading.value = false
  }
}

onMounted(() => { if (canValidate) check() })
</script>

<style scoped>
.panel { width: 100%; }
.hint { margin-top: 6px; color: rgba(0, 0, 0, .6); }
</style>

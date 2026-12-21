<template>
  <a-drawer open :width="780" :title="flow.name" @close="emit('close')">
    <template #extra>
      <a-button :loading="loading" @click="reload"><AIcon type="ReloadOutlined" /> {{ t('Visual.refresh') }}</a-button>
    </template>
    <a-spin :spinning="loading">
      <div class="flow-meta tag-row">
        <a-tag v-if="flow.state.value === 'started' && !flow.accepting && !flow.pending" color="orange">
          {{ t('Visual.inactive') }}
        </a-tag>
        <a-tag v-else :color="flow.state.value === 'started' ? 'green' : 'default'">{{ flow.state.text }}</a-tag>
        <span>{{ t('Visual.published') }} {{ flow.modelVersion ? 'v' + flow.modelVersion : '—' }}</span>
        <a-button v-if="flow.modelVersion" type="link" size="small" @click="viewPublished">
          {{ t('Visual.viewPublished') }}
        </a-button>
        <a-tag v-if="flow.pending" color="processing">{{ t('Visual.busy') }}</a-tag>
        <a-tag v-if="flow.dirty" color="orange">{{ t('Visual.dirty') }}</a-tag>
      </div>
      <a-alert v-if="pending && flow.pending" :message="pending.action === 'stop' || pending.stopId
                 ? t('Visual.stopping') : t('Visual.candidate', [pending.targetVersion])"
               type="info" show-icon>
        <template #action v-if="pending.action !== 'stop' && !pending.stopId && can('stop')">
          <a-popconfirm :title="t('Visual.confirmInterrupt')" @confirm="interrupt">
            <a-button size="small" danger>{{ t('Instance.index.020452-2') }}</a-button>
          </a-popconfirm>
        </template>
      </a-alert>
      <a-alert v-if="!flow.runtimeEnabled" :message="t('Visual.runtimeOff')" type="info" show-icon />
      <a-tabs v-model:activeKey="tab">
        <a-tab-pane key="versions" :tab="t('Visual.versions')">
          <a-space direction="vertical" class="full" :size="14">
            <a-alert v-if="flow.dirty && flow.baseVersion !== flow.modelVersion" type="warning"
                     :message="t('Visual.baseChanged', [flow.baseVersion, flow.modelVersion])" show-icon />
            <div v-if="can('submit') && flow.dirty" class="submit">
              <a-input v-model:value="reason" :maxlength="512" :placeholder="t('Visual.reason')" />
              <a-popconfirm :title="t('Visual.confirmSubmit', [flow.modelVersion])" @confirm="freeze()">
                <a-button type="primary" :disabled="!!flow.pending">{{ t('Visual.submit') }}</a-button>
              </a-popconfirm>
            </div>
            <a-empty v-if="!history.length && !loading" :description="t('Visual.noVersions')" />
            <article v-for="version in history" :key="version.version" class="version">
              <div class="version-top">
                <div class="tag-row">
                  <strong>v{{ version.version }}</strong>
                  <a-tag :color="colors[version.reviewState]">{{ t('Visual.' + version.reviewState) }}</a-tag>
                  <a-tag v-if="version.version === flow.modelVersion" color="blue">{{ t('Visual.current') }}</a-tag>
                  <a-tag v-if="version.sourceVersion">{{ t('Visual.rollbackFrom', [version.sourceVersion]) }}</a-tag>
                </div>
                <span class="muted">{{ new Date(version.submittedAt).toLocaleString() }}</span>
              </div>
              <div class="muted">{{ t('Visual.submitter') }} {{ version.submitterId }} · {{ t('Visual.base') }} v{{ version.baseVersion }}</div>
              <div v-if="version.reason" class="note">{{ version.reason }}</div>
              <div v-if="version.reviewerId" class="muted">
                {{ t('Visual.reviewer') }} {{ version.reviewerId }} {{ version.reviewComment }}
              </div>
              <div class="version-actions">
                <a-button type="link" size="small" @click="inspect(version)">{{ t('Visual.compare') }}</a-button>
                <a-button v-if="version.publishedAt && can('export')" type="link" size="small"
                          @click="download(version.version)">{{ t('Visual.export') }}</a-button>
                <a-button v-if="version.publishedAt && version.version < flow.modelVersion && can('submit')"
                          type="link" size="small" :disabled="!!flow.pending" @click="rollbackSource = version.version">
                  {{ t('Visual.requestRollback') }}
                </a-button>
                <a-popconfirm
                  v-if="version.reviewState === 'approved' && version.baseVersion === flow.modelVersion &&
                        !version.publishedAt && can(version.sourceVersion ? 'rollback' : 'publish')"
                  :title="t(flow.state.value === 'started' ? 'Visual.confirmSwitch' : 'Visual.confirmPublish', [version.version])"
                  @confirm="release(version)"
                >
                  <a-button type="primary" size="small" :disabled="!!flow.pending">
                    {{ t(version.sourceVersion ? 'Visual.rollback' : 'Visual.publish') }}
                  </a-button>
                </a-popconfirm>
              </div>
              <div v-if="rollbackSource === version.version" class="submit">
                <a-input v-model:value="rollbackReason" :maxlength="512" :placeholder="t('Visual.rollbackReason')" />
                <a-button type="primary" :disabled="!rollbackReason.trim()" @click="freeze(version.version)">{{ t('Visual.submit') }}</a-button>
                <a-button @click="rollbackSource = undefined">{{ t('Save.index.020451-3') }}</a-button>
              </div>
            </article>
          </a-space>
        </a-tab-pane>
        <a-tab-pane v-if="can('validate') || can('simulate')" key="simulate" :tab="t('Visual.test')">
          <ReplayPanel :key="flow.rev" :row="flow" />
        </a-tab-pane>
        <a-tab-pane key="tasks" :tab="t('Visual.diagnostics')">
          <Diagnostics v-if="tab === 'tasks'" :key="refreshId" :row="flow" @changed="reload(); emit('success')" />
        </a-tab-pane>
      </a-tabs>
    </a-spin>
    <a-modal v-if="inspected" open :width="820" :title="t('Visual.compareVersion', [inspected.version])"
             :footer="null" @cancel="inspected = undefined">
      <a-alert type="info" :message="t('Visual.compareHint', [flow.modelVersion])" show-icon />
      <div v-if="resources.length" class="resources">
        <strong>{{ t('Visual.boundResources') }}</strong>
        <div class="tag-row">
          <a-tag v-for="resource of resources" :key="resource.kind + '/' + resource.alias"
                 :color="mappingColors[resource.change]">
            {{ t('Visual.kind.' + resource.kind) }} · {{ resource.alias }} · {{ t('Visual.' + resource.change) }}
          </a-tag>
        </div>
      </div>
      <a-alert v-if="mappingChanged" type="warning" :message="t('Visual.mappingChanged')" show-icon>
        <template #action v-if="can('submit') && inspected.version === flow.modelVersion && !flow.dirty">
          <a-popconfirm :title="t('Visual.confirmSubmit', [flow.modelVersion])" @confirm="freeze()">
            <a-button size="small" :disabled="!!flow.pending" :loading="loading">{{ t('Visual.resubmit') }}</a-button>
          </a-popconfirm>
        </template>
      </a-alert>
      <a-table size="small" :columns="changesColumns" :data-source="changes" row-key="id" :pagination="false" :scroll="{ y: 250 }">
        <template #bodyCell="{ column, record }">
          <div v-if="column.dataIndex === 'changes'" class="change-list">{{ record.changes }}</div>
        </template>
      </a-table>
      <details>
        <summary>{{ t('Visual.frozen') }}</summary>
        <pre class="code">{{ JSON.stringify(snapshot, null, 2) }}</pre>
      </details>
      <div v-if="can('review') && inspected.reviewState === 'pending' && inspected.baseVersion === flow.modelVersion" class="review">
        <a-alert type="warning" :message="t('Visual.independent')" show-icon />
        <a-textarea v-model:value="comment" :rows="2" :maxlength="512" :placeholder="t('Visual.reviewNote')" />
        <a-space>
          <a-button type="primary" :disabled="mappingChanged" :loading="loading" @click="decide(true)">{{ t('Visual.approve') }}</a-button>
          <a-button danger :disabled="!comment.trim()" :loading="loading" @click="decide(false)">{{ t('Visual.reject') }}</a-button>
        </a-space>
      </div>
    </a-modal>
  </a-drawer>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { BASE_API } from '@jetlinks-web/constants'
import { useAuthStore } from '@/store'
import {
  describe, exportFlow, getOperation, review, submit, versionDetail, versions,
  type CanvasNode, type FlowRow, type Operation, type Version, type VersionDetail
} from '../../api/instance'
import { runControl } from './operation'
import ReplayPanel from './ReplayPanel.vue'
import Diagnostics from './Diagnostics.vue'

const { t } = useI18n()
const props = defineProps<{ row: FlowRow }>()
const emit = defineEmits(['success', 'close'])
const auth = useAuthStore()
const can = (action: string) => auth.hasPermission('rule-engine/Instance:' + action)
const flow = ref(props.row)
const pending = ref<Operation>()
const history = ref<Version[]>([])
const refreshId = ref(0)
const tab = ref('versions')
const loading = ref(false)
const inspected = ref<Version>()
const comment = ref('')
const rollbackSource = ref<number>()
const rollbackReason = ref('')
const reason = ref('')
const snapshot = ref<CanvasNode[]>([])
const resources = ref<VersionDetail['resources']>([])
const mappingChanged = ref(false)
const mappingColors = { added: 'green', removed: 'red', unchanged: 'default', reassigned: 'orange' }
const changes = ref<{ id: string; type: string; changes: string }[]>([])
const colors = { pending: 'orange', approved: 'green', rejected: 'red' }
const changesColumns = [
  { title: t('Visual.nodeId'), dataIndex: 'id', width: 210, ellipsis: true },
  { title: t('Visual.type'), dataIndex: 'type', width: 160, ellipsis: true },
  { title: t('Visual.changes'), dataIndex: 'changes' }
]

function viewPublished() {
  const url = BASE_API + '/rule-editor/index.html?view=published#flow/' + encodeURIComponent(flow.value.id)
  window.open(url, '_blank', 'noopener')
}

async function reload() {
  loading.value = true
  try {
    const [summary, list] = await Promise.all([describe(props.row.id), versions(props.row.id)])
    if (summary.status === 200 && list.status === 200) {
      flow.value = summary.result
      history.value = list.result
      pending.value = flow.value.pending ? (await getOperation(flow.value.id, flow.value.pending)).result : undefined
      refreshId.value++
    }
  } finally {
    loading.value = false
  }
}

async function interrupt() {
  if (loading.value) return
  loading.value = true
  try {
    await runControl(flow.value, 'stop', t)
  } finally {
    await reload()
    emit('success')
  }
}

async function freeze(source?: number) {
  if (loading.value) return
  loading.value = true
  try {
    const response = await submit(flow.value, source ? rollbackReason.value : reason.value, source)
    if (response.status !== 200) return
    reason.value = ''
    rollbackReason.value = ''
    rollbackSource.value = undefined
    inspected.value = undefined
    onlyMessage(t('Visual.submitted'))
    await reload()
  } finally {
    loading.value = false
  }
}

function fieldValue(value: unknown) {
  const text = JSON.stringify(value) ?? '—'
  return text.length > 160 ? text.slice(0, 160) + '…' : text
}

function compareNode(before: CanvasNode, after: CanvasNode) {
  const fields = new Set([...Object.keys(before), ...Object.keys(after)])
  const lines: string[] = []
  for (const key of fields) {
    if (['x', 'y', 'wires'].includes(key)) continue
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue
    lines.push(key + '  ' + fieldValue(before[key]) + ' → ' + fieldValue(after[key]))
  }
  const portCount = Math.max(before.wires?.length || 0, after.wires?.length || 0)
  for (let i = 0; i < portCount; i++) {
    const previous = before.wires?.[i]?.join(', ') || '—'
    const next = after.wires?.[i]?.join(', ') || '—'
    if (previous !== next) lines.push(t('Visual.outputPort', [i + 1]) + '  ' + previous + ' → ' + next)
  }
  if (before.x !== after.x || before.y !== after.y) lines.push(t('Visual.layout'))
  return lines.join('\n') || '—'
}

async function inspect(version: Version) {
  loading.value = true
  try {
    const result = await versionDetail(flow.value.id, version.version)
    if (result.status !== 200) return
    const current = flow.value.modelVersion
      ? await versionDetail(flow.value.id, flow.value.modelVersion)
      : undefined
    if (current && current.status !== 200) return
    snapshot.value = result.result.flows
    resources.value = result.result.resources || []
    mappingChanged.value = result.result.mappingCurrent === false
    const base = new Map((current?.result.flows || []).map(node => [node.id, node]))
    const next = new Map(snapshot.value.map(node => [node.id, node]))
    changes.value = Array.from(new Set([...base.keys(), ...next.keys()])).map(id => {
      const before = base.get(id)
      const after = next.get(id)
      const type = (before || after)!.type
      if (!before || !after) return { id, type, changes: t(before ? 'Visual.removed' : 'Visual.added') }
      return { id, type, changes: compareNode(before, after) }
    })
    comment.value = ''
    inspected.value = version
  } finally {
    loading.value = false
  }
}

async function decide(approved: boolean) {
  if (!inspected.value || loading.value) return
  loading.value = true
  try {
    const response = await review(flow.value.id, inspected.value.version, approved, comment.value)
    if (response.status !== 200) return
    inspected.value = undefined
    onlyMessage(t('Instance.index.020452-11'))
    await reload()
  } finally {
    loading.value = false
  }
}

async function release(version: Version) {
  if (loading.value) return
  loading.value = true
  try {
    await runControl(flow.value, version.sourceVersion ? 'rollback' : 'publish', t, version.version)
  } finally {
    emit('success')
    await reload()
  }
}

async function download(version: number) {
  const response = await exportFlow(flow.value.id, version)
  if (response.status !== 200) return
  const blob = new Blob([JSON.stringify(response.result, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `visual-rule-v${version}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
onMounted(reload)
</script>

<style scoped lang="less">
.flow-meta { margin-bottom: 12px; }
.tag-row, .version-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.tag-row :deep(.ant-tag) { margin-right: 0; white-space: normal; overflow-wrap: anywhere; }
.version-actions + .submit { margin-top: 10px; }
.full { width: 100%; }
.submit, .version-top { display: flex; align-items: center; gap: 8px; justify-content: space-between; }
.version { border: 1px solid #edf0f5; border-radius: 6px; padding: 16px; }
.version-top { margin-bottom: 8px; }
.muted { color: rgba(0, 0, 0, .55); font-size: 13px; margin-bottom: 8px; overflow-wrap: anywhere; }
.note { margin-bottom: 6px; white-space: pre-wrap; overflow-wrap: anywhere; }
.change-list { white-space: pre-wrap; overflow-wrap: anywhere; }
.resources { display: grid; gap: 8px; margin: 12px 0; max-height: 132px; overflow: auto; }
.review { display: grid; gap: 10px; margin-top: 16px; }
details { margin: 12px 0; }
summary { color: @primary-color; cursor: pointer; }
.code { margin-top: 8px; max-height: 235px; padding: 12px; background: #f6f8fb; overflow: auto; }
</style>

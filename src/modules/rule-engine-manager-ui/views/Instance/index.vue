<template>
  <j-page-container>
    <pro-search :columns="search" target="rule-engine-instance" @search="handleSearch" />
    <FullPage>
      <JProTable
        ref="table"
        :columns="columns"
        :request="queryList"
        :defaultParams="{ sorts: [{ name: 'createTime', order: 'desc' }] }"
        modeValue="CARD"
        :params="params"
      >
        <template #headerLeftRender>
          <a-space>
            <j-permission-button type="primary" hasPermission="rule-engine/Instance:add" @click="edit()">
              <template #icon><AIcon type="PlusOutlined" /></template>
              {{ t('Instance.index.020452-0') }}
            </j-permission-button>
            <j-permission-button hasPermission="rule-engine/Instance:import" @click="importing = true">
              <template #icon><AIcon type="ImportOutlined" /></template>
              {{ t('Visual.import') }}
            </j-permission-button>
          </a-space>
        </template>
        <template #card="row">
          <CardBox
            v-bind="row" :value="row" :actions="actions(row, true)"
            :status="status(row)" :statusText="statusText(row)" :statusNames="states"
            @click="openEditor(row)"
          >
            <template #img><img :src="InstanceImages.scene" alt="" /></template>
            <template #content>
              <button type="button" class="flow-name" :title="row.name" @click.stop="openEditor(row)">
                {{ row.name }}
              </button>
              <div class="flow-description"><j-ellipsis>{{ row.description || '—' }}</j-ellipsis></div>
              <a-space :size="8" wrap>
                <a-button type="link" size="small" class="flow-action" @click.stop="openEditor(row)">
                  <AIcon type="ApartmentOutlined" /> {{ t('Visual.canvas') }}
                </a-button>
                <span>{{ published(row) }}</span>
                <a-tag v-if="row.pending" color="processing">{{ t('Visual.busy') }}</a-tag>
                <a-tag v-else-if="row.dirty" color="orange">{{ t('Visual.dirty') }}</a-tag>
              </a-space>
            </template>
            <template #actions="item">
              <j-permission-button
                :hasPermission="item.hasPermission" :disabled="item.disabled"
                :popConfirm="item.popConfirm" :tooltip="item.tooltip" @click="item.onClick"
              >
                <AIcon :type="item.icon" />
                <span v-if="item.key !== 'delete'">{{ item.text }}</span>
              </j-permission-button>
            </template>
          </CardBox>
        </template>
        <template #state="row">
          <JBadgeStatus :text="statusText(row)" :status="status(row)" :statusNames="states" />
        </template>
        <template #modelVersion="row">
          <a-space>
            {{ published(row) }}
            <a-tag v-if="row.pending" color="processing">{{ t('Visual.busy') }}</a-tag>
            <a-tag v-else-if="row.dirty" color="orange">{{ t('Visual.dirty') }}</a-tag>
          </a-space>
        </template>
        <template #action="row">
          <a-space>
            <j-permission-button
              v-for="item in actions(row, false)" :key="item.key" type="link" class="flow-action"
              :disabled="item.disabled" :popConfirm="item.popConfirm" :tooltip="item.tooltip"
              :hasPermission="item.hasPermission" :danger="item.key === 'delete'" @click="item.onClick"
            >
              <template #icon><AIcon :type="item.icon" /></template>
            </j-permission-button>
          </a-space>
        </template>
      </JProTable>
    </FullPage>
    <Save v-if="editing" :data="current" @success="refresh" @close-save="editing = false" />
    <ImportFlow v-if="importing" @close="importing = false" @success="refresh" />
    <FlowDrawer v-if="selected" :row="selected" @close="selected = undefined" @success="refresh" />
  </j-page-container>
</template>

<script lang="ts" setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouterParams } from '@jetlinks-web/hooks'
import { BASE_API } from '@jetlinks-web/constants'
import { onlyMessage } from '@jetlinks-web/utils'
import { useAuthStore } from '@/store'
import { InstanceImages } from '../../assets'
import { deleteRule, queryList, type FlowRow } from '../../api/instance'
import { runControl } from './operation'
import Save from './Save/index.vue'
import ImportFlow from './ImportFlow.vue'
import FlowDrawer from './FlowDrawer.vue'

const { t } = useI18n()
const auth = useAuthStore()
const table = ref<{ reload: () => void }>()
const params = ref<Record<string, unknown>>({})
const selected = ref<FlowRow>()
const current = ref<FlowRow>()
const editing = ref(false)
const importing = ref(false)
const routerParams = useRouterParams()
const states = { started: 'processing', disable: 'default', inactive: 'warning' }
const status = (row: FlowRow) => row.state?.value === 'started' && !row.accepting && !row.pending
  ? 'inactive' : row.state?.value
const statusText = (row: FlowRow) => status(row) === 'inactive' ? t('Visual.inactive') : row.state?.text
const search = [
  { title: t('Instance.index.020452-3'), key: 'name', dataIndex: 'name', search: { type: 'string' } },
  { title: t('Instance.index.020452-4'), key: 'state', dataIndex: 'state',
    search: { type: 'select', options: [
      { label: t('Instance.index.020452-1'), value: 'started' },
      { label: t('Instance.index.020452-2'), value: 'disable' }
    ] } },
  { title: t('Instance.index.020452-5'), key: 'description', dataIndex: 'description', search: { type: 'string' } }
]
const columns = [
  { title: t('Instance.index.020452-3'), key: 'name', dataIndex: 'name', ellipsis: true },
  { title: t('Instance.index.020452-4'), key: 'state', dataIndex: 'state', scopedSlots: true },
  { title: t('Visual.published'), key: 'modelVersion', dataIndex: 'modelVersion', scopedSlots: true },
  { title: t('Instance.index.020452-5'), key: 'description', dataIndex: 'description', ellipsis: true },
  { title: t('Instance.index.020452-6'), key: 'action', fixed: 'right', width: 215, scopedSlots: true }
]
const published = (row: FlowRow) => row.modelVersion ? 'v' + row.modelVersion : t('Visual.unpublished')
const refresh = () => table.value?.reload()
const handleSearch = (value: Record<string, unknown>) => { params.value = value }
const edit = (row?: FlowRow) => {
  current.value = row
  editing.value = true
}
const openEditor = (row: FlowRow) => {
  if (!row.modelVersion && !auth.hasPermission(['rule-engine/Instance:update', 'rule-engine/Instance:add'])) {
    onlyMessage(t('Visual.noPublished'), 'warning')
    return
  }
  window.open(`${BASE_API}/rule-editor/index.html#flow/${encodeURIComponent(row.id)}`, '_blank', 'noopener')
}
const actions = (row: FlowRow, card: boolean) => {
  const running = row.state?.value === 'started'
  const busy = !!row.pending
  const change = running || busy ? 'stop' : 'start'
  const title = t(change === 'stop' ? 'Instance.index.020452-2' : 'Instance.index.020452-9')
  return [
    { key: 'update', text: t('Instance.index.020452-7'), icon: 'EditOutlined', disabled: busy,
      onClick: () => edit(row) },
    { key: 'view', text: t('Visual.canvas'), icon: 'ApartmentOutlined', onClick: () => openEditor(row) },
    { key: 'manage', text: t('Visual.manage'), icon: 'BranchesOutlined', onClick: () => { selected.value = row } },
    { key: change, text: title, icon: change === 'stop' ? 'StopOutlined' : 'PlayCircleOutlined',
      disabled: change === 'start' && (!row.runtimeEnabled || !row.modelVersion),
      hint: change === 'stop' ? title : !row.modelVersion ? t('Visual.noPublished') : !row.runtimeEnabled ? t('Visual.runtimeOff') : title,
      popConfirm: {
        title: busy ? t('Visual.confirmInterrupt') : t('Visual.confirmControl', [title, row.modelVersion]),
        onConfirm: async () => {
          try { await runControl(row, change, t) } finally { refresh() }
        }
      } },
    { key: 'delete', text: t('Instance.index.020452-13'), icon: 'DeleteOutlined', disabled: running || busy,
      hint: running ? t('Instance.index.020452-14') : t('Instance.index.020452-13'),
      popConfirm: {
        title: t('Instance.index.020452-15'),
        onConfirm: async () => {
          if ((await deleteRule(row)).status === 200) {
            onlyMessage(t('Instance.index.020452-11'))
            refresh()
          }
        }
      } }
  ].filter(item => !card || item.key !== 'view').map(item => ({
    ...item, tooltip: { title: item.hint || item.text },
    hasPermission: ['manage', 'view'].includes(item.key) ? true : 'rule-engine/Instance:' + item.key
  }))
}

onMounted(() => {
  if (routerParams.params.value?.save && auth.hasPermission('rule-engine/Instance:add')) edit()
  window.addEventListener('focus', refresh)
})
onUnmounted(() => window.removeEventListener('focus', refresh))
</script>

<style scoped>
.flow-name {
  width: calc(100% - 96px);
  padding: 0;
  overflow: hidden;
  color: inherit;
  font-size: 16px;
  font-weight: 600;
  text-align: left;
  white-space: nowrap;
  text-overflow: ellipsis;
  background: none;
  border: 0;
  cursor: pointer;
}
.flow-name:hover { color: #1677ff; }
.flow-description { margin: 5px 0; color: rgba(0, 0, 0, .55); }
.flow-action { padding: 0; }
</style>

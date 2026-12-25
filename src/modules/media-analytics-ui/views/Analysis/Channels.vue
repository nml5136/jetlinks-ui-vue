<template>
  <div class="va-panel">
    <div class="va-tools">
      <a-space wrap>
        <a-input-search
          v-model:value="keyword"
          allow-clear
          :placeholder="tr('搜索摄像机、设备或通道编号')"
          style="width: 254px"
        />
        <a-select
          v-model:value="filter"
          :aria-label="tr('筛选通道')"
          style="width: 132px"
          :options="filters"
        />
        <span class="va-muted">{{ tr('可分析通道') }} {{ readyCount }} / {{ channels.length }}</span>
      </a-space>
      <a-space wrap>
        <a-button
          v-if="readyCount && channels.some((c) => c.enabled && !c.usable) && can('configure') && settingsUrl"
          :href="settingsUrl"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ tr('设置中继映射') }}
        </a-button>
        <a-button
          :loading="busy"
          @click="reload"
        >
          <ReloadOutlined />
          {{ tr('刷新通道') }}
        </a-button>
        <a-button
          v-if="menu.hasMenu('video-binding')"
          :href="accessUrl"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ tr('管理视频接入') }}
          <ExportOutlined />
        </a-button>
      </a-space>
    </div>
    <a-alert
      v-if="failure"
      :message="failure"
      show-icon
      type="error"
      class="va-gap"
    />
    <a-alert
      v-else-if="!readyCount"
      type="info"
      show-icon
      class="va-gap"
      :message="tr(channels.length ? '暂无可分析的通道' : '尚未绑定视频通道')"
      :description="
        tr(
          channels.length
            ? '查看下表的映射状态，核对通道启用状态和媒体中继。'
            : '先在视频接入绑定并启用摄像机，再返回此处刷新通道。'
        )
      "
    >
      <template
        #action
        v-if="channels.length && can('configure') && settingsUrl"
      >
        <a-button
          :href="settingsUrl"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ tr('设置中继映射') }}
        </a-button>
      </template>
    </a-alert>
    <p
      v-else
      class="va-muted"
    >
      {{ tr('通道来自 JetLinks 视频接入。任务使用通道的当前绑定版本，发布后自动按需拉流。') }}
    </p>
    <a-table
      size="middle"
      :data-source="filtered"
      row-key="deviceId"
      :scroll="{ x: 850 }"
      :pagination="{ pageSize: 8, showSizeChanger: false }"
    >
      <a-table-column
        :title="tr('摄像机 / 设备')"
        :width="224"
      >
        <template #default="{ record }">
          <strong>{{ record.deviceName || record.deviceId }}</strong>
          <div
            class="va-muted va-mono"
            v-if="record.deviceName && record.deviceName !== record.deviceId"
          >
            {{ record.deviceId }}
          </div>
        </template>
      </a-table-column>
      <a-table-column
        :title="tr('接入通道')"
        :width="185"
      >
        <template #default="{ record }">
          {{ record.channelId || record.deviceId }}
          <div
            class="va-muted"
            v-if="record.parentId"
          >
            {{ record.parentId }}
          </div>
        </template>
      </a-table-column>
      <a-table-column
        :title="tr('拉流状态')"
        :width="115"
      >
        <template #default="{ record }"><StatusTag :value="record.enabled ? record.state : 'DISABLED'" /></template>
      </a-table-column>
      <a-table-column :title="tr('分析映射')">
        <template #default="{ record }">
          <a-tag
            v-if="record.usable"
            color="success"
          >
            {{ tr('可分析') }}
          </a-tag>
          <a-tag v-else>{{ term(record.enabled ? record.mapping?.reason || 'UNMAPPED' : 'DISABLED') }}</a-tag>
          <div class="va-muted">{{ record.hint }}</div>
        </template>
      </a-table-column>
      <a-table-column
        :title="tr('操作')"
        :width="pick ? 110 : 170"
      >
        <template #default="{ record }">
          <a-button
            v-if="pick"
            type="link"
            size="small"
            :disabled="!record.usable"
            @click="emit('select', record.mapping.ref)"
          >
            {{ tr(record.mapping?.ref && record.mapping.ref === selected ? '当前已选' : '选择通道') }}
          </a-button>
          <a-space
            v-else
            wrap
          >
            <a-button
              v-if="state.status.play"
              type="link"
              size="small"
              :disabled="!record.enabled"
              @click="routeTo('live', undefined, record.deviceId)"
            >
              {{ tr('预览') }}
            </a-button>
            <a-button
              v-if="can('save')"
              size="small"
              type="link"
              :disabled="!record.usable"
              @click="state.editor = { source: record.mapping.ref }"
            >
              {{ tr('新建任务') }}
            </a-button>
          </a-space>
        </template>
      </a-table-column>
    </a-table>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ExportOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import { useMenuStore } from '@/store'
import { api, errorText } from '../../api'
import { tr, term } from '../../format'
import { useWorkspace } from '../../workspace'
import StatusTag from '../../components/StatusTag.vue'
import { channelRows } from '../../channels'
defineProps<{ pick?: boolean; selected?: string }>()
const emit = defineEmits<{ select: [ref: string] }>()
const { state, can, routeTo } = useWorkspace()
const router = useRouter()
const menu = useMenuStore()
const accessUrl = computed(() =>
  menu.hasMenu('video-binding') ? router.resolve({ name: 'video-binding' }).href : undefined
)
const settingsUrl = computed(() =>
  router.hasRoute('video-analytics-monitor')
    ? router.resolve({ name: 'video-analytics-monitor', query: { space: state.scope, panel: 'settings' } }).href
    : undefined
)
const keyword = ref(''),
  filter = ref('all'),
  busy = ref(false),
  failure = ref('')
const filters = [
  { value: 'all', label: tr('全部通道') },
  { value: 'ready', label: tr('可分析') },
  { value: 'problem', label: tr('待处理') }
]
const channels = computed(() => channelRows(state.channels, state.mappings))
const readyCount = computed(() => channels.value.filter((c) => c.usable).length)
const filtered = computed(() =>
  channels.value.filter(
    (c) =>
      (filter.value === 'all' || (filter.value === 'ready') === c.usable) &&
      c.search.includes(keyword.value.trim().toLowerCase())
  )
)
const ctl = new AbortController()
onBeforeUnmount(() => ctl.abort())
async function reload() {
  busy.value = true
  failure.value = ''
  const client = api(state.scope, ctl.signal)
  try {
    const [bindings, mappings] = await Promise.all([client.bindings(), client.cameras()])
    if (!ctl.signal.aborted) {
      state.channels = bindings
      state.mappings = mappings
    }
  } catch (e) {
    if (!ctl.signal.aborted) {
      failure.value = errorText(e)
      state.mappings = []
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <j-page-container
    :title="tr(sections[state.tab])"
    :tab-list="tabs"
    :tab-active-key="state.tab"
    @tab-change="navigate"
  >
    <template #extra>
      <a-space wrap>
        <a-button
          v-if="menu.hasMenu('video-binding')"
          type="link"
          @click="openVideo"
        >
          <VideoCameraOutlined />
          {{ tr('视频接入') }}
          <ArrowRightOutlined />
        </a-button>
        <a-radio-group
          v-if="(state.status.spaces?.length || 0) > 1"
          :disabled="state.loading"
          size="small"
          :value="state.scope"
          option-type="button"
          :options="spaces"
          @change="switchSpace"
        />
        <a-tag
          v-else-if="ready"
          :color="state.scope === 'test' ? 'blue' : 'orange'"
        >
          {{ state.scope === 'test' ? tr('测试空间') : tr('生产空间') }}
        </a-tag>
        <a-button
          :loading="state.loading"
          @click="connect()"
        >
          <ReloadOutlined />
          {{ tr('刷新') }}
        </a-button>
      </a-space>
    </template>
    <div class="va-shell">
      <div
        v-if="!ready && state.loading"
        class="va-empty"
      >
        <a-spin
          size="large"
          :tip="tr('检查分析服务')"
        />
      </div>
      <ConnectionSetup
        v-else-if="!ready && can('configure') && state.status.state === 'UNREGISTERED'"
        first
        @complete="completed"
      />
      <ConnectionSetup
        v-else-if="!ready && can('configure') && configuring"
        @complete="completed"
        @cancel="configuring = false"
      />
      <a-result
        v-else-if="!ready"
        class="va-empty"
        :status="state.status.state === 'DENIED' ? '403' : state.status.state === 'UNAVAILABLE' ? 'warning' : 'info'"
        :title="notice[0]"
        :sub-title="notice[1]"
      >
        <template #extra>
          <a-button
            v-if="can('configure')"
            @click="configuring = true"
          >
            {{ tr('服务接入配置') }}
          </a-button>
          <a-button
            type="primary"
            :loading="state.loading"
            @click="connect()"
          >
            {{ tr('重新检测') }}
          </a-button>
          <a-button
            v-if="menu.hasMenu('video-binding')"
            @click="openVideo"
          >
            {{ tr('管理视频接入') }}
          </a-button>
        </template>
      </a-result>
      <template v-else>
        <a-alert
          v-if="loadError"
          type="warning"
          show-icon
          :message="loadError"
          class="va-gap"
        >
          <template #action>
            <a-button
              type="link"
              size="small"
              @click="connect()"
            >
              {{ tr('重试') }}
            </a-button>
          </template>
        </a-alert>
        <a-skeleton
          v-if="!state.dataReady"
          active
          :paragraph="{ rows: 8 }"
        />
        <component
          :is="pages[state.tab]"
          v-else
          :key="state.scope + state.tab"
        />
        <TaskEditor
          v-if="state.editor"
          :options="state.editor"
          @close="state.editor = undefined"
        />
        <EventDrawer
          v-if="state.inspect"
          :key="state.inspect.id"
          :item="state.inspect"
          @close="state.inspect = undefined"
        />
      </template>
    </div>
  </j-page-container>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue'
import { useMenuStore } from '@/store'
import { ArrowRightOutlined, VideoCameraOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import type { Section, Scope } from '../../api/types'
import { provideWorkspace, sections } from '../../workspace'
import { tr } from '../../format'
import './surface.less'

const pages = {
  overview: defineAsyncComponent(() => import('./Overview.vue')),
  resources: defineAsyncComponent(() => import('./Channels.vue')),
  live: defineAsyncComponent(() => import('./Live.vue')),
  tasks: defineAsyncComponent(() => import('./Tasks.vue')),
  algorithms: defineAsyncComponent(() => import('./Algorithms.vue')),
  models: defineAsyncComponent(() => import('./Models.vue')),
  points: defineAsyncComponent(() => import('./Points.vue')),
  events: defineAsyncComponent(() => import('./Events.vue')),
  lab: defineAsyncComponent(() => import('./Lab.vue')),
  monitor: defineAsyncComponent(() => import('./Monitor.vue'))
}
const TaskEditor = defineAsyncComponent(() => import('../../editor/TaskEditor.vue'))
const EventDrawer = defineAsyncComponent(() => import('../../components/EventDrawer.vue'))
const ConnectionSetup = defineAsyncComponent(() => import('./ConnectionSetup.vue'))
const { state, can, connect, routeTo, loadError } = provideWorkspace()
const configuring = ref(false)
watch(
  () => state.tab,
  () => {
    configuring.value = false
  }
)
async function completed(scope: Scope) {
  configuring.value = false
  await connect(scope)
  if (state.status.state === 'READY') routeTo('monitor')
}
const menu = useMenuStore()
const ready = computed(() => state.status.state === 'READY')
const tabs = computed(() =>
  ready.value && !menu.hasMenu('video-analytics')
    ? Object.entries(sections)
        .filter(([k]) => k !== 'lab' || state.scope === 'test')
        .map(([key, name]) => ({ key, tab: tr(name) }))
    : []
)
const spaces = computed(() => [
  { label: tr('测试空间'), value: 'test' },
  { label: tr('生产空间'), value: 'live' }
])
const notice = computed(() => {
  switch (state.status.state) {
    case 'NOT_INSTALLED':
      return [tr('未安装视频分析模块'), tr('请联系管理员安装视频分析模块。视频接入和预览可继续使用。')]
    case 'UNREGISTERED':
      return [tr('未接入视频分析服务'), tr('请联系管理员配置分析服务地址和访问凭据。视频接入和预览可继续使用。')]
    case 'DENIED':
      return [tr('无视频分析访问权限'), tr('请联系管理员授予视频接入和视频分析查询权限。')]
    case 'INCOMPATIBLE':
      return [tr('服务版本不兼容'), tr('请接入支持能力发现的 V4.2 分析服务。')]
    case 'NOT_READY':
      return [tr('推理节点尚未就绪'), tr('请检查分析节点、GPU 和 DeepStream 组件。')]
    default:
      return [tr('视频分析服务暂不可用'), state.status.message || tr('请检查服务端连接后再试。')]
  }
})
function openVideo() {
  menu.jumpPage('video-binding', {})
}
function navigate(key: string) {
  if (tabs.value.some((t) => t.key === key)) routeTo(key as Section)
}
async function switchSpace(e: { target?: { value?: unknown } }) {
  if (e.target?.value !== 'live' && e.target?.value !== 'test') return
  await connect(e.target.value)
  routeTo(state.tab)
}
onMounted(() => void connect())
</script>

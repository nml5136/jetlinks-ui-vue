<template>
  <div class="va-cols">
    <div class="va-panel">
      <div class="va-tools">
        <div class="va-title">{{ tr('实时画面') }}</div>
        <a-radio-group
          v-model:value="limit"
          button-style="solid"
          option-type="button"
          :options="[
            { value: 1, label: tr('单画面') },
            { value: 4, label: tr('四画面') }
          ]"
        />
      </div>
      <a-alert
        v-if="!state.status.play"
        type="warning"
        show-icon
        :message="tr('当前账号没有视频预览权限')"
      />
      <a-empty
        v-else-if="!choices.length"
        :description="tr('请先在视频接入中启用摄像机')"
      />
      <template v-else>
        <a-select
          v-model:value="selected"
          mode="multiple"
          style="width: 100%"
          :max-tag-count="3"
          option-filter-prop="label"
          class="va-gap"
          :placeholder="tr('选择摄像机')"
          :options="choices"
          @change="change"
          allow-clear
        />
        <div
          class="streams"
          :class="{ four: limit === 4 }"
        >
          <LivePlayer
            v-for="id in selected"
            :key="id"
            :id="id"
            :title="choices.find((c) => c.value === id)?.label || id"
          />
        </div>
      </template>
      <a-table
        class="va-section"
        :data-source="channels"
        row-key="deviceId"
        size="small"
        :pagination="{ pageSize: 6, showSizeChanger: false }"
        :scroll="{ x: 460 }"
      >
        <a-table-column :title="tr('视频通道')">
          <template #default="{ record }">
            <button
              class="va-link"
              :disabled="!record.enabled || !state.status.play"
              @click="select(record.deviceId)"
            >
              {{ record.deviceName || record.deviceId }}
            </button>
            <div class="va-muted">{{ record.deviceId }}</div>
          </template>
        </a-table-column>
        <a-table-column :title="tr('拉流状态')">
          <template #default="{ record }"><StatusTag :value="record.enabled ? record.state : 'DISABLED'" /></template>
        </a-table-column>
        <a-table-column :title="tr('分析映射')">
          <template #default="{ record }">
            <StatusTag :value="record.mapping?.ref ? 'READY' : record.mapping?.reason || 'UNMAPPED'" />
          </template>
        </a-table-column>
        <a-table-column
          :title="tr('操作')"
          v-if="can('save')"
        >
          <template #default="{ record }">
            <a-button
              type="link"
              size="small"
              :disabled="!record.mapping?.ref"
              @click="state.editor = { source: record.mapping.ref }"
            >
              {{ tr('新建任务') }}
            </a-button>
          </template>
        </a-table-column>
      </a-table>
    </div>
    <div>
      <a-alert
        v-if="unrelated"
        show-icon
        class="va-gap"
        type="info"
        :message="tr('当前任务未绑定所选预览通道，以下事件来自任务本身。')"
      />
      <EventStream class="va-gap" />
      <div
        v-if="active"
        class="va-panel"
      >
        <div class="va-title">
          {{ active.graph }}
          <StatusTag :value="runtime?.node?.state" />
        </div>
        <a-alert
          v-if="error"
          :message="error"
          type="warning"
        />
        <div
          v-for="src in spec?.sources"
          :key="src.id"
          class="va-list-line"
        >
          <div>{{ inputs.find((x) => x.value === src.ref)?.label || src.id }}</div>
          <div class="va-muted">
            {{ tr('分析帧数') }} {{ numeric(runtime?.node?.metrics?.analysis?.frames_by_source?.[src.id]) }} ·
            {{ tr('解码帧数') }} {{ numeric(runtime?.node?.metrics?.sources?.[src.id]?.decoded) }}
          </div>
        </div>
        <a-button
          type="link"
          @click="routeTo('points')"
        >
          {{ tr('查看点位观测') }}
          <RightOutlined />
        </a-button>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RightOutlined } from '@ant-design/icons-vue'
import { useWorkspace, useTaskData } from '../../workspace'
import { tr, sourceName, numeric } from '../../format'
import StatusTag from '../../components/StatusTag.vue'
import EventStream from '../../components/EventStream.vue'
import LivePlayer from '../../components/LivePlayer.vue'
const { state, inputs, can, active, routeTo } = useWorkspace()
const { spec, runtime, error } = useTaskData({ spec: true, metrics: true, poll: true })
const channels = computed(() =>
  state.channels.map((c) => ({
    ...c,
    mapping: state.mappings.find((m) => m.deviceId === c.deviceId && m.version === c.version)
  }))
)
const choices = computed(() =>
  state.channels
    .filter((c) => c.enabled)
    .map((c) => ({ value: c.deviceId, label: sourceName(c.deviceName || '', c.deviceId) }))
)
const limit = ref(1)
const selected = ref<string[]>([])
const unrelated = computed(
  () =>
    state.status.play &&
    selected.value.length > 0 &&
    spec.value &&
    !spec.value.sources.some((src) =>
      inputs.value.some((item) => item.deviceId && item.value === src.ref && selected.value.includes(item.deviceId))
    )
)
function change(ids: unknown) {
  selected.value = Array.isArray(ids) ? ids.slice(-limit.value).map(String) : []
  state.channel = selected.value[0] || ''
}
function select(id: string) {
  change([...selected.value.filter((v) => v !== id), id])
}
watch(limit, (n) => {
  selected.value = selected.value.slice(0, n)
})
watch(
  () => [state.channel, choices.value] as const,
  ([id, options], previous) => {
    selected.value = selected.value.filter((key) => options.some((x) => key === x.value))
    if (id && options.some((x) => x.value === id) && !selected.value.includes(id)) selected.value = [id]
    if (!id && !selected.value.length && options.length && !previous?.[1]?.length) selected.value = [options[0].value]
  },
  { immediate: true }
)
</script>
<style scoped>
.streams {
  display: grid;
  gap: 4px;
  grid-template-columns: minmax(0, 1fr);
}
.streams.four {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.va-section {
  font-weight: 400;
}
</style>

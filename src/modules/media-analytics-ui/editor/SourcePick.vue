<template>
  <div class="va-source-pick">
    <a-select
      class="va-flex"
      :value="value || undefined"
      allow-clear
      show-search
      option-filter-prop="label"
      :placeholder="tr(state.scope === 'test' ? '选择视频通道或样本' : '选择视频接入通道')"
      :aria-label="tr('选择视频源')"
      :options="options"
      @change="(v) => emit('update:value', v ? String(v) : '')"
    >
      <template #option="{ label, value: source, disabled }">
        <span>
          <component :is="inputs.find((i) => i.value === source)?.sample ? FilePlayIcon : VideoCameraOutlined" />
          {{ label }}
          <span v-if="disabled">· {{ tr('待处理') }}</span>
        </span>
      </template>
      <template #notFoundContent>{{ tr('暂无可选通道，请打开通道列表核对绑定。') }}</template>
    </a-select>
    <a-button @click.prevent="visible = true">
      <VideoCameraOutlined />
      {{ tr('通道列表') }}
    </a-button>
  </div>
  <a-drawer
    :open="visible"
    root-class-name="va-dialog"
    :title="tr('从视频接入选择通道')"
    width="min(1080px, 96vw)"
    destroy-on-close
    @close="visible = false"
  >
    <Channels
      v-if="visible"
      pick
      :selected="value"
      @select="pick"
    />
  </a-drawer>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { PlaySquareOutlined as FilePlayIcon, VideoCameraOutlined } from '@ant-design/icons-vue'
import { useWorkspace } from '../workspace'
import { channelRows } from '../channels'
import { sourceName, tr } from '../format'
const Channels = defineAsyncComponent(() => import('../views/Analysis/Channels.vue'))
defineProps<{ value?: string }>()
const emit = defineEmits<{ 'update:value': [value: string] }>()
const { state, inputs } = useWorkspace()
const visible = ref(false)
const options = computed(() => {
  const video = channelRows(state.channels, state.mappings).map((c) => ({
    label:
      tr('摄像机') +
      ' · ' +
      sourceName(c.deviceName || '', c.deviceId) +
      (c.channelId ? ' · ' + c.channelId : '') +
      (c.usable ? '' : ' · ' + c.hint),
    disabled: !c.usable,
    value: c.mapping?.ref || 'disabled:' + c.deviceId
  }))
  const samples = inputs.value
    .filter((i) => i.sample)
    .map((i) => ({ label: tr('样本') + ' · ' + i.label, value: i.value, disabled: false }))
  return [...video, ...samples]
})
function pick(ref: string) {
  if (!inputs.value.some((i) => i.value === ref && !i.sample)) return
  emit('update:value', ref)
  visible.value = false
}
</script>
<style scoped>
.va-source-pick {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
}
.va-source-pick .va-flex {
  min-width: 145px;
  flex: 1;
}
</style>

<template>
  <div class="va-frame">
    <video
      ref="element"
      autoplay
      controls
      muted
      playsinline
      :aria-label="title"
    />
    <div class="camera-name">{{ title }}</div>
    <div
      class="wait"
      v-if="busy"
    >
      <a-spin />
      <span>{{ tr('正在接入视频') }}</span>
    </div>
    <div
      class="wait"
      v-if="problem"
    >
      <span>{{ problem }}</span>
      <a-button
        size="small"
        ghost
        @click="attempt++"
      >
        {{ tr('重试') }}
      </a-button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { tr } from '../format'
import { useWorkspace } from '../workspace'
import { errorText } from '../api'
const { state } = useWorkspace()
const props = defineProps<{ id: string; title: string }>()
const element = ref<HTMLVideoElement>()
const busy = ref(false),
  problem = ref(''),
  attempt = ref(0)
interface Playback {
  play: (element: HTMLVideoElement, id: string, signal: AbortSignal) => Promise<void>
}
const modulePath = '/media-ui/playback.js'
watch(
  () => [element.value, props.id, attempt.value, state.isActive] as const,
  async ([video, id, , active], _, cleanup) => {
    if (!video || !active || !id || !state.status.play) return
    const ctl = new AbortController()
    busy.value = true
    problem.value = ''
    const loaded = () => {
      busy.value = false
    }
    video.addEventListener('playing', loaded)
    cleanup(() => {
      ctl.abort()
      video.removeEventListener('playing', loaded)
    })
    try {
      const player: Playback = await import(/* @vite-ignore */ modulePath)
      if (!ctl.signal.aborted) await player.play(video, id, ctl.signal)
    } catch (e) {
      if (!ctl.signal.aborted) {
        busy.value = false
        problem.value = e instanceof TypeError ? tr('播放器未就绪，请检查视频接入组件') : errorText(e)
      }
    }
  },
  { immediate: true }
)
</script>
<style scoped>
.va-frame {
  position: relative;
  aspect-ratio: 16/9;
  background: #111926;
  color: white;
  overflow: hidden;
  border-radius: 5px;
}
.va-frame video {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: contain;
}
.camera-name {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 10px 12px 22px;
  background: linear-gradient(#0d1626ce, transparent);
}
.wait {
  position: absolute;
  inset: 0;
  background: #101b2bde;
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  font-size: 13px;
  text-align: center;
}
</style>

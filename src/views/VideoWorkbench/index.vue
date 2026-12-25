<template>
  <iframe v-if="source" :key="source" class="video-workbench" :src="source" :title="title" allow="autoplay; fullscreen" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const title = computed(() => String(route.meta.title || '视频智能分析'))
const source = computed(() => {
  const section = String(route.meta.section || '')
  if (!['resources', 'live', 'tasks', 'algorithms', 'models', 'meters', 'events', 'monitor'].includes(section)) return ''
  const params = new URLSearchParams({ section })
  for (const key of ['device', 'algorithm']) {
    if (typeof route.query[key] === 'string') params.set(key, route.query[key] as string)
  }
  return '/media-ui/index.html?' + params
})
</script>

<style scoped>
.video-workbench {
  display: block;
  border: 0;
  width: 100%;
  height: calc(100dvh - 104px);
  min-height: 460px;
  background: #fff;
}
</style>

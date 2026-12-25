<template>
  <div class="va-empty"><a-spin /></div>
</template>
<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { pageName, sectionOf } from './routing'
const route = useRoute()
const router = useRouter()
onMounted(() => {
  const { section, ...query } = route.query
  let tab = sectionOf('', section)
  if (tab === 'lab' && query.space === 'live') tab = 'overview'
  const name = pageName(tab)
  if (router.hasRoute(name)) void router.replace({ name, query })
  else if (router.hasRoute('video-analysis')) void router.replace({ name: 'video-analysis', query: route.query })
  else void router.replace('/video-analytics')
})
</script>

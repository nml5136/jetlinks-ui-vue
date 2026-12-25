<template>
    <a-alert v-if="!canSave" type="warning" show-icon :message="t('Media.gateway.noPermission')" />
    <a-alert v-else-if="failed" type="error" show-icon :message="t('Media.gateway.unavailable')" />
    <a-spin v-else :spinning="loading">
        <iframe ref="frame" :src="url" :title="title" :style="{ height: height + 'px' }" @load="loaded" />
    </a-spin>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { useTabSaveSuccessBack } from '@/hooks'
import { useAuthStore } from '@/store'

const props = defineProps<{
    provider: 'gb28181-2016' | 'onvif'
    title: string
    gatewayId?: string
    enabled: boolean
}>()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { onBack } = useTabSaveSuccessBack()
const canSave = computed(() => route.query.view !== 'true' &&
    auth.hasPermission(props.gatewayId ? 'link/AccessConfig:update' : 'link/AccessConfig:add'))
const url = computed(() => {
    const query = new URLSearchParams({ gatewayProvider: props.provider })
    if (props.gatewayId) {
        query.set('gatewayId', props.gatewayId)
        query.set('enabled', String(props.enabled))
    }
    return '/media-ui/index.html?' + query
})
const frame = ref<HTMLIFrameElement>()
const height = ref(120)
const loading = ref(true)
const failed = ref(false)
let observer: ResizeObserver | undefined

function loaded() {
    loading.value = false
    observer?.disconnect()
    const form = frame.value?.contentDocument?.getElementById('station-gateway')
    if (!form) {
        failed.value = true
        return
    }
    observer = new ResizeObserver(() => { height.value = form.offsetHeight })
    observer.observe(form)
}

async function saved(event: MessageEvent) {
    if (!frame.value || event.origin !== location.origin || event.source !== frame.value.contentWindow) return
    const { type, id, name, provider } = event.data || {}
    if (type !== 'jetlinks:gateway-saved' || provider !== props.provider ||
        typeof id !== 'string' || !id || (props.gatewayId && props.gatewayId !== id)) return
    onlyMessage(t('Media.index.962215-9'), 'success')
    if (route.query.sourceId && await onBack({ status: 200, success: true, result: { id, name, provider } })) return
    await router.replace({ name: 'link/AccessConfig' })
}

onMounted(() => window.addEventListener('message', saved))
onBeforeUnmount(() => {
    window.removeEventListener('message', saved)
    observer?.disconnect()
})
</script>

<style scoped>
iframe { display: block; width: 100%; border: 0; }
</style>

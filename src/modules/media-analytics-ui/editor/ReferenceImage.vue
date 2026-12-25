<template>
  <div class="va-row">
    <a-button
      v-if="deviceId && state.status.snapshot"
      :loading="loading"
      @click="snapshot"
    >
      <CameraOutlined />
      {{ tr('获取通道截图') }}
    </a-button>
    <input
      type="file"
      ref="file"
      accept="image/png,image/jpeg"
      hidden
      @change="load"
    />
    <a-button @click="file?.click()">
      <FileImageOutlined />
      {{ tr('选择本地参考图') }}
    </a-button>
    <a-button
      size="small"
      type="link"
      v-if="image"
      @click="clear"
    >
      {{ tr('移除参考图') }}
    </a-button>
    <span
      v-else
      class="va-muted"
    >
      {{ tr('参考图仅用于本次标定') }}
    </span>
    <span
      class="va-error"
      v-if="error"
    >
      {{ error }}
    </span>
  </div>
</template>
<script setup lang="ts">
import { ref, onBeforeUnmount, watch } from 'vue'
import { CameraOutlined, FileImageOutlined } from '@ant-design/icons-vue'
import { api, errorText } from '../api'
import { useWorkspace } from '../workspace'
import { tr } from '../format'
const props = defineProps<{ deviceId?: string }>()
const emit = defineEmits<{ 'update:image': [value: string] }>()
const { state } = useWorkspace()
const file = ref<HTMLInputElement>()
const image = ref('')
const loading = ref(false),
  error = ref('')
let request: AbortController | undefined
function clear() {
  request?.abort()
  loading.value = false
  error.value = ''
  if (image.value) URL.revokeObjectURL(image.value)
  image.value = ''
  emit('update:image', '')
}
watch(() => props.deviceId, clear)
onBeforeUnmount(clear)
async function put(blob: Blob) {
  const url = URL.createObjectURL(blob)
  const im = new Image()
  im.src = url
  const current = request
  try {
    await im.decode()
    if (current !== request || current?.signal.aborted) {
      URL.revokeObjectURL(url)
      return
    }
    if (im.naturalWidth * im.naturalHeight > 33000000) {
      URL.revokeObjectURL(url)
      error.value = tr('参考图分辨率过大')
      return
    }
    if (image.value) URL.revokeObjectURL(image.value)
    image.value = url
    emit('update:image', url)
  } catch {
    URL.revokeObjectURL(url)
    error.value = tr('参考图无法读取')
  }
}
function load(e: Event) {
  const target = e.target as HTMLInputElement
  const f = target.files?.[0]
  target.value = ''
  if (!f) return
  request?.abort()
  request = new AbortController()
  loading.value = false
  error.value = ''
  if (!['image/jpeg', 'image/png'].includes(f.type)) {
    error.value = tr('请选择 JPG 或 PNG')
    return
  }
  if (f.size > 20 * 1024 * 1024) {
    error.value = tr('参考图大小不能超过 20 MB')
    return
  }
  void put(f)
}
async function snapshot() {
  if (!props.deviceId) return
  request?.abort()
  const ctl = new AbortController()
  request = ctl
  loading.value = true
  error.value = ''
  try {
    const data = await api(state.scope).snapshot(props.deviceId, ctl.signal)
    if (!ctl.signal.aborted) await put(data)
  } catch (e) {
    if (!ctl.signal.aborted) error.value = errorText(e)
  } finally {
    if (!ctl.signal.aborted) loading.value = false
  }
}
</script>

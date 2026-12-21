<template>
  <div ref="host" :inert="disabled || undefined" />
  <a-alert v-if="failed" type="warning" :message="t('Visual.lookupError')" />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BASE_API, TOKEN_KEY } from '@jetlinks-web/constants'
import { LocalStore } from '@jetlinks-web/utils'
import type { CanvasNode } from '../../api/instance'

type Option = { value: string; label: string }
type Lookup = (kind: string, params: Record<string, string>, signal: AbortSignal) => Promise<Option[]>
interface Picker {
  mount: (host: HTMLElement, node: CanvasNode, value: string, lookup: Lookup,
          change: (value: string) => void, aliases: Option[]) => () => void
}

const props = defineProps<{ node: CanvasNode; value?: string; options: Option[]; disabled: boolean }>()
const emit = defineEmits<{ (e: 'change', value: string): void }>()
const { t } = useI18n()
const host = ref<HTMLElement>()
const failed = ref(false)
let dispose: (() => void) | undefined

async function loadPicker() {
  const scope = window as Window & { JetLinksVisualPicker?: Picker; visualPickerLoad?: Promise<void> }
  if (!scope.JetLinksVisualPicker) {
    scope.visualPickerLoad ??= new Promise<void>((resolve, reject) => {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = BASE_API + '/rule-editor/red/resources.css'
      const script = document.createElement('script')
      script.src = BASE_API + '/rule-editor/red/resources.js'
      script.onload = () => resolve()
      script.onerror = () => { delete scope.visualPickerLoad; reject(new Error()) }
      document.head.append(link, script)
    })
    await scope.visualPickerLoad
  }
  return scope.JetLinksVisualPicker
}

const lookup: Lookup = async (kind, params, signal) => {
  const response = await fetch(`${BASE_API}/rule-editor/resources/${kind}?${new URLSearchParams(params)}`, {
    signal, headers: { [TOKEN_KEY]: LocalStore.get(TOKEN_KEY) }, cache: 'no-store', redirect: 'error'
  })
  const body = await response.json()
  if (!response.ok || !Array.isArray(body.result || body)) throw new Error(body.message || t('Visual.lookupError'))
  return body.result || body
}

onMounted(async () => {
  try {
    const picker = await loadPicker()
    if (host.value && picker) {
      dispose = picker.mount(host.value, props.node, props.value || '', lookup, value => emit('change', value), props.options)
    }
  } catch {
    failed.value = true
  }
})
onBeforeUnmount(() => dispose?.())
</script>

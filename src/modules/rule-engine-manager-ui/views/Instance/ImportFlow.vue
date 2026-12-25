<template>
  <a-modal open :title="t('Visual.import')" :maskClosable="false" :confirmLoading="loading"
           :okButtonProps="{ disabled: !result?.valid || !result.digest || !name.trim() }" :okText="t('Visual.importDisabled')"
           @ok="save" @cancel="emit('close')">
    <a-form layout="vertical">
      <a-form-item :label="t('Instance.index.020452-3')" required>
        <a-input v-model:value="name" :maxlength="64" />
      </a-form-item>
      <a-form-item :label="t('Visual.json')" required>
        <a-textarea v-model:value="text" :rows="9" :placeholder="t('Visual.importHint')"
                    @change="reset" />
      </a-form-item>
      <template v-if="resources.length">
        <a-typography-text type="secondary">{{ t('Visual.mappingHint') }}</a-typography-text>
        <a-form-item v-for="resource in resources" :key="resource.nodeId"
                     :label="resource.nodeId + ' · ' + resource.field">
          <ResourcePicker v-if="byId.has(resource.nodeId.split(':')[0])" :node="byId.get(resource.nodeId.split(':')[0])!"
                          :value="initialValue(resource)" :options="resource.options"
                          :disabled="loading" @change="value => bind(resource.nodeId, value)" />
        </a-form-item>
      </template>
      <a-space direction="vertical" style="width: 100%">
        <a-button :loading="loading" :disabled="!text.trim()" @click="inspect">{{ t('Visual.preflight') }}</a-button>
        <a-alert v-if="result?.valid" type="success" show-icon :message="t('Visual.compatible', [result.nodes.length])" />
        <a-alert v-for="(issue, index) in result?.errors" :key="index" type="error" show-icon
                 :message="[issue.nodeId, issue.field, issue.message].filter(Boolean).join(' · ')" />
      </a-space>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import ResourcePicker from './ResourcePicker.vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { importFlow, preflight, requestToken, type ImportDocument, type Preflight } from '../../api/instance'

const emit = defineEmits(['close', 'success'])
const { t } = useI18n()
const text = ref('')
const name = ref('')
const result = ref<Preflight>()
const resources = ref<Preflight['resources']>([])
const mappings = ref<Record<string, string>>(Object.create(null))
function initialValue(resource: Preflight['resources'][number]) {
  const { alias, options, nodeId } = resource
  // Old sample files contain station aliases. Let a new station choose a live resource immediately.
  return mappings.value[nodeId] ?? (alias.startsWith('@') || options.some(o => o.value === alias) ? alias : '')
}
const byId = shallowRef(new Map<string, ImportDocument['flows'][number]>())
function bind(id: string, value: string) {
  mappings.value[id] = value
  result.value = undefined
}
let requestId = requestToken()
function reset() {
  result.value = undefined
  resources.value = []
  mappings.value = Object.create(null)
}
const loading = ref(false)
let document: ImportDocument = { flows: [] }

async function inspect() {
  result.value = undefined
  const input = text.value
  try {
    const parsed = JSON.parse(input)
    const flows = Array.isArray(parsed) ? parsed : parsed.flows
    if (!Array.isArray(flows)) throw new TypeError()
    const { format, contract } = parsed
    if ((format !== undefined || contract !== undefined) &&
        (typeof format !== 'string' || !Number.isInteger(contract))) throw new TypeError()
    document = { flows, format, contract }
    byId.value = new Map(document.flows.map(node => [node.id, node]))
  } catch {
    onlyMessage(t('Visual.invalidJson'), 'error')
    return
  }
  loading.value = true
  try {
    const response = await preflight(document, mappings.value)
    if (input === text.value && response.status === 200) {
      result.value = response.result
      requestId = requestToken()
      resources.value = result.value.resources || []
      for (const resource of resources.value) {
        if (resource.options.some(option => option.value === resource.alias)) {
          mappings.value[resource.nodeId] = resource.alias
        }
      }
      if (!name.value && result.value.valid) {
        name.value = String(document.flows.find(node => node.type === 'tab')?.label || '').slice(0, 64)
      }
    }
  } finally {
    loading.value = false
  }
}

async function save() {
  if (loading.value || !result.value?.valid || !result.value.digest || !name.value.trim()) return
  loading.value = true
  try {
    if ((await importFlow({ name: name.value, ...document, mappings: mappings.value, digest: result.value.digest, requestId })).status === 200) {
      onlyMessage(t('Visual.imported'))
      emit('close')
      emit('success')
    }
  } finally {
    loading.value = false
  }
}
</script>

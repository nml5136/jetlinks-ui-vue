<template>
  <a-textarea
    :value="draft"
    spellcheck="false"
    class="va-code"
    :aria-label="label || 'JSON'"
    :rows="rows || 5"
    :aria-invalid="!!problem"
    :status="problem ? 'error' : undefined"
    @update:value="change"
  />
  <span
    v-if="problem"
    class="va-error"
  >
    {{ problem }}
  </span>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { pretty, tr } from '../format'
import { useFieldError } from './validation'
const report = useFieldError()
const props = defineProps<{ value?: unknown; label?: string; rows?: number }>()
const emit = defineEmits<{ 'update:value': [value: unknown]; valid: [ok: boolean] }>()
const problem = ref('')
const draft = ref('')
watch(
  () => props.value,
  (v) => {
    if (!problem.value) draft.value = v == null ? '' : pretty(v)
  },
  { immediate: true }
)
function change(v: string) {
  draft.value = v
  try {
    const value = v.trim() ? JSON.parse(v) : undefined
    problem.value = ''
    report()
    emit('valid', true)
    emit('update:value', value)
  } catch {
    problem.value = tr('请检查 JSON 格式')
    report([props.label, problem.value].filter(Boolean).join(' · '))
    emit('valid', false)
  }
}
</script>

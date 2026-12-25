<template>
  <a-select
    :value="value ? providerKey(value) : undefined"
    :placeholder="tr('选择模型版本')"
    show-search
    :aria-label="tr('选择模型版本')"
    option-filter-prop="label"
    :options="options"
    style="min-width: 0; width: 100%"
    @change="change"
  >
    <template #option="{ label, data }">
      <div>{{ label }}</div>
      <small class="va-muted">{{ data?.provider?.capability }} · {{ data?.provider?.variant }}</small>
    </template>
  </a-select>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useWorkspace } from '../workspace'
import { assetLabel, refOf, providerKey, tr } from '../format'
import type { Slot, Provider } from '../api/types'
const props = defineProps<{ slotSpec?: Slot; value?: Provider }>()
const emit = defineEmits<{ 'update:value': [provider: Provider] }>()
const { state } = useWorkspace()
const options = computed(() =>
  state.assets
    .filter((a) => a.kind === 'model' && a.status === 'RELEASED')
    .flatMap((a) =>
      Object.entries(a.definition.capabilities || {})
        .filter(
          ([key, contract]) =>
            !props.slotSpec || (key === props.slotSpec.capability && contract === props.slotSpec.contract)
        )
        .flatMap(([capability, contract]) =>
          Object.keys(a.definition.variants || {}).map((variant) => {
            const provider = { ...refOf(a), capability, contract, variant }
            return {
              value: providerKey(provider),
              label: assetLabel(a) + ' · ' + variant + (!props.slotSpec ? ' · ' + capability : ''),
              provider
            }
          })
        )
    )
)
function change(value: unknown) {
  const item = options.value.find((o) => o.value === value)
  if (item) emit('update:value', item.provider)
}
</script>

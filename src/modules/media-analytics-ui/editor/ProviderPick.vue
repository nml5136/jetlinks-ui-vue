<template>
  <a-select
    :value="value ? providerKey(value) : undefined"
    :placeholder="tr('选择模型版本')"
    show-search
    :aria-label="tr('选择模型版本')"
    option-filter-prop="label"
    :options="options"
    :loading="catalogLoading"
    :not-found-content="emptyText"
    style="min-width: 0; width: 100%"
    @change="change"
  />
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useWorkspace } from '../workspace'
import { assetLabel, refOf, providerKey, tr } from '../format'
import type { Slot, Provider } from '../api/types'
const props = defineProps<{ slotSpec?: Slot; value?: Provider }>()
const emit = defineEmits<{ 'update:value': [provider: Provider] }>()
const { releasedModels, modelHint, catalogLoading } = useWorkspace()
const options = computed(() =>
  releasedModels.value.flatMap((a) =>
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
const emptyText = computed(() => {
  if (options.value.length) return tr('当前目录暂无匹配版本')
  if (modelHint.value) return modelHint.value
  return props.slotSpec ? tr('暂无符合此模板能力和接口版本的已发布模型。') : tr('当前目录暂无匹配版本')
})
function change(value: unknown) {
  const item = options.value.find((o) => o.value === value)
  if (item) emit('update:value', item.provider)
}
</script>

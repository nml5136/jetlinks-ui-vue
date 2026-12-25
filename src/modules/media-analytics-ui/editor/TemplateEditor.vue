<template>
  <div class="va-tools">
    <a-space wrap>
      <strong>{{ tr('实例配置') }}</strong>
      <a-tag>{{ rows.length }} {{ tr('组') }}</a-tag>
    </a-space>
    <a-space wrap>
      <a-input-number
        v-if="rows.length > 1"
        v-model:value="draft.live_slots"
        :min="0"
        :max="64"
        :precision="0"
        :addon-before="tr('预留通道数')"
      />
      <a-button
        :disabled="rows.length >= 64 || !templates.length"
        @click="append"
      >
        <PlusOutlined />
        {{ tr('添加机位') }}
      </a-button>
    </a-space>
  </div>
  <a-alert
    v-if="!templates.length"
    show-icon
    type="info"
    :message="tr('暂无已发布模板，请先发布业务模板或选择自定义编排。')"
  />
  <a-tabs
    v-else
    v-model:activeKey="selected"
    size="small"
    type="editable-card"
    hide-add
    @edit="remove"
  >
    <a-tab-pane
      v-for="(entry, i) in rows"
      :key="entry.key"
      :tab="rows.length === 1 ? tr('模板参数') : entry.key"
      :closable="rows.length > 1"
    >
      <div v-if="selected === entry.key">
        <div class="va-row va-gap">
          <a-select
            class="va-flex"
            :aria-label="tr('业务模板')"
            show-search
            option-filter-prop="label"
            :value="refKey(entry.value.template) || undefined"
            :placeholder="tr('选择业务模板')"
            :options="templates.map((a) => ({ label: assetLabel(a), value: refKey(a) }))"
            @change="(key) => choose(i, String(key))"
          />
          <a-tag
            v-for="scene in entry.asset?.definition.scenes"
            :key="scene"
            color="blue"
          >
            {{ term(scene) }}
          </a-tag>
        </div>
        <template v-if="entry.asset">
          <div class="va-form va-gap">
            <label
              v-for="k in sourceKeys(entry.asset)"
              :key="k"
              class="va-field"
            >
              {{ entry.asset.definition.parameters?.[k]?.title || k }}
              <SourcePick
                :value="String(entry.value.values[k] || '')"
                @update:value="(v) => (entry.value.values[k] = v)"
              />
            </label>
            <label
              v-for="(spec, k) in entry.asset.definition.providers"
              :key="k"
              class="va-field"
            >
              {{ k }} · {{ spec.capability }} / {{ spec.contract }}
              <ProviderPick
                v-model:value="entry.value.providers[k]"
                :slot-spec="spec"
              />
              <small
                v-if="spec.labels?.length"
                class="va-muted"
              >
                {{ spec.labels.join(' · ') }}
              </small>
            </label>
          </div>
          <ReferenceImage
            :key="entry.key + entry.camera"
            :device-id="inputs.find((s) => s.value === entry.camera)?.deviceId"
            @update:image="(v) => (image = v)"
          />
          <div class="va-section">{{ tr('业务参数') }}</div>
          <FieldsForm
            v-model:values="entry.value.values"
            :definitions="entry.fields"
            :image="image"
            :required="Object.keys(entry.fields).filter((k) => entry.fields[k].default == null)"
          />
          <template v-if="entry.asset.definition.graph?.nodes">
            <h3 class="va-section">{{ tr('处理流程') }}</h3>
            <GraphView
              :nodes="entry.asset.definition.graph.nodes"
              :bindings="entry.asset.definition.graph.bindings"
            />
          </template>
        </template>
        <a-alert
          v-else
          type="warning"
          :message="tr('请选择当前可用的模板版本')"
        />
      </div>
    </a-tab-pane>
  </a-tabs>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { PlusOutlined } from '@ant-design/icons-vue'
import type { Fleet } from '../api/types'
import { tr, term, refKey, assetLabel } from '../format'
import { useWorkspace } from '../workspace'
import { startInstance, sourceKeys, unique } from './graph'
import GraphView from '../components/GraphView.vue'
import ProviderPick from './ProviderPick.vue'
import FieldsForm from './FieldsForm.vue'
import ReferenceImage from './ReferenceImage.vue'
import SourcePick from './SourcePick.vue'
const props = defineProps<{ draft: Fleet }>()
const { state, inputs } = useWorkspace()
const templates = computed(() => state.assets.filter((a) => a.kind === 'template' && a.status === 'RELEASED'))
const selected = ref(Object.keys(props.draft.cameras)[0])
const image = ref('')
const rows = computed(() =>
  Object.entries(props.draft.cameras).map(([key, value]) => {
    const asset = templates.value.find((a) => refKey(a) === refKey(value.template))
    const cameras = sourceKeys(asset)
    const fields = Object.fromEntries(
      Object.entries(asset?.definition.parameters || {}).filter(([k]) => !cameras.includes(k))
    )
    return { key, value, asset, camera: String(value.values[cameras[0]] || ''), fields }
  })
)
watch(
  () => rows.value.map((r) => r.key),
  (keys) => {
    if (!keys.includes(selected.value)) selected.value = keys[0]
  }
)
function choose(i: number, key: string) {
  const a = templates.value.find((t) => refKey(t) === key)
  const row = rows.value[i]
  if (a && row) props.draft.cameras[row.key] = startInstance(row.value.graph, a, row.camera)
}
function append() {
  const key = unique(
    rows.value.map((r) => ({ id: r.key })),
    'cam'
  )
  const a = rows.value.find((r) => r.key === selected.value)?.asset || templates.value[0]
  if (a) props.draft.cameras[key] = startInstance('view-' + key, a)
  selected.value = key
}
function remove(k: unknown) {
  if (rows.value.length <= 1) return
  delete props.draft.cameras[String(k)]
}
</script>

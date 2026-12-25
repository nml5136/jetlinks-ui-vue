<template>
  <div class="va-panel">
    <div class="va-tools">
      <a-radio-group
        v-model:value="group"
        :options="groups"
        option-type="button"
        class="va-types"
      />
      <a-button
        v-if="can('save')"
        @click="state.editor = { mode: 'custom' }"
      >
        <ApartmentOutlined />
        {{ tr('自定义编排') }}
      </a-button>
    </div>
    <template v-if="group === 'base'">
      <div class="va-tools">
        <a-input-search
          v-model:value="search"
          style="width: 240px"
          :placeholder="tr('按名称或算子标识搜索')"
          allow-clear
        />
        <span class="va-muted">{{ tr('分析服务声明的算子') }} · {{ operators.length }}</span>
      </div>
      <a-table
        row-key="op"
        :data-source="operators"
        :scroll="{ x: 760 }"
        :pagination="{ pageSize: 12, showSizeChanger: false }"
      >
        <a-table-column
          :title="tr('基础算子')"
          :width="210"
        >
          <template #default="{ record }">
            <button
              class="va-link"
              @click="selected = record.op"
            >
              {{ term(record.op) }} · {{ record.op }}
            </button>
          </template>
        </a-table-column>
        <a-table-column :title="tr('输入类型')">
          <template #default="{ record }">
            {{ record.named_inputs ? tr('命名端口') : record.inputs.map(term).join(' / ') || '—' }}
          </template>
        </a-table-column>
        <a-table-column
          :title="tr('上游数量')"
          :width="110"
        >
          <template #default="{ record }">{{ record.min_dependencies }} ~ {{ record.max_dependencies }}</template>
        </a-table-column>
        <a-table-column :title="tr('输出类型')">
          <template #default="{ record }">{{ record.outputs.map(term).join(' / ') }}</template>
        </a-table-column>
        <a-table-column
          :title="tr('操作')"
          :width="125"
        >
          <template #default="{ record }">
            <button
              class="va-link"
              @click="selected = record.op"
            >
              {{ tr('参数定义') }}
            </button>
          </template>
        </a-table-column>
      </a-table>
      <a-drawer
        :open="!!selected"
        :title="term(selected) + ' · ' + selected"
        width="min(680px,100vw)"
        root-class-name="va-dialog"
        @close="selected = ''"
      >
        <div
          v-for="(f, k) in schema?.properties"
          :key="k"
          class="va-list-line"
        >
          <div class="va-row">
            <b>{{ k }}</b>
            <a-tag>{{ f.type || f.$ref || tr('复合类型') }}</a-tag>
            <a-tag
              color="blue"
              v-if="schema?.required?.includes(k)"
            >
              {{ tr('必填') }}
            </a-tag>
          </div>
          <div
            v-if="f.description"
            class="va-muted"
          >
            {{ f.description }}
          </div>
          <RecordView
            :value="f"
            :title="tr('字段约束')"
          />
        </div>
      </a-drawer>
    </template>
    <AssetCenter
      v-else
      :key="group"
      :kind="group"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { ApartmentOutlined } from '@ant-design/icons-vue'
import { term, tr } from '../../format'
import { useWorkspace } from '../../workspace'
import type { Kind } from '../../api/types'
import AssetCenter from '../../components/AssetCenter.vue'
import RecordView from '../../components/RecordView.vue'
const { state, can } = useWorkspace()
const group = ref<'base' | Kind>(state.scene ? 'template' : 'base')
onMounted(() => {
  state.scene = undefined
})
const search = ref(''),
  selected = ref('')
const groups = computed(() =>
  ['base', 'behavior', 'template', 'plugin', 'review', 'prompt', 'correlation'].map((value) => ({
    value,
    label: value === 'base' ? tr('基础算子') : term(value)
  }))
)
const operators = computed(() =>
  Object.entries(state.discovery?.operator_metadata || {})
    .filter(([op]) => (op + ' ' + term(op)).toLowerCase().includes(search.value.trim().toLowerCase()))
    .map(([op, v]) => ({ op, ...v }))
)
const schema = computed(
  () => state.discovery?.operator_schema.$defs[state.discovery?.operators[selected.value]?.split('/').pop() || '']
)
</script>

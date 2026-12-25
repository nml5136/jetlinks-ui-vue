<template>
  <div class="va-panel">
    <div class="va-tools">
      <a-radio-group
        v-model:value="section"
        :options="sections"
        option-type="button"
        class="va-types"
      />
      <span class="va-muted">{{ state.status.capabilities?.sdk }}</span>
    </div>
    <Rollouts v-if="section === 'rollout'" />
    <template v-else-if="section === 'engine'">
      <a-alert
        type="info"
        show-icon
        class="va-gap"
        :message="tr('引擎在分析节点构建，浏览器只登记已安装的制品。请在模型详情中检查 GPU、精度、批量和引擎摘要。')"
      />
      <a-table
        row-key="id"
        :data-source="state.discovery?.families || []"
        :pagination="false"
        :scroll="{ x: 680 }"
      >
        <a-table-column
          :title="tr('模型系列')"
          data-index="id"
        />
        <a-table-column
          :title="tr('预处理')"
          data-index="preprocess"
        />
        <a-table-column
          :title="tr('解码器')"
          data-index="decoder"
        />
        <a-table-column :title="tr('推理位置')">
          <template #default="{ record }">
            <a-tag
              v-for="key in record.placements"
              :key="key"
            >
              {{ term(key) }}
            </a-tag>
          </template>
        </a-table-column>
      </a-table>
    </template>
    <AssetCenter
      v-else
      :kind="section"
      :key="section"
    />
  </div>
</template>
<script setup lang="ts">
import { ref, computed } from 'vue'
import { useWorkspace } from '../../workspace'
import { term, tr } from '../../format'
import AssetCenter from '../../components/AssetCenter.vue'
import Rollouts from '../../components/Rollouts.vue'
const { state } = useWorkspace()
const section = ref<'model' | 'dataset' | 'vlm' | 'engine' | 'rollout'>('model')
const sections = computed(() => [
  { label: tr('模型仓库'), value: 'model' },
  { label: tr('引擎支持'), value: 'engine' },
  { label: tr('数据集'), value: 'dataset' },
  { label: tr('视觉语言模型'), value: 'vlm' },
  { label: tr('灰度升级'), value: 'rollout' }
])
</script>

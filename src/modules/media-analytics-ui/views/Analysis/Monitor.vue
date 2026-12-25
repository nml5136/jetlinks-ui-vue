<template>
  <div class="va-panel va-gap">
    <div class="va-tools">
      <a-space wrap>
        <TaskPick />
        <StatusTag :value="runtime?.node?.state || runtime?.target" />
        <span v-if="runtime?.node">r{{ runtime.node.revision }} · {{ short(runtime.node.digest) }}</span>
      </a-space>
      <a-space wrap>
        <span class="va-muted">{{ tr('每 5 秒刷新') }}</span>
        <a-button
          :loading="busy"
          @click="reload"
        >
          <ReloadOutlined />
          {{ tr('更新') }}
        </a-button>
      </a-space>
    </div>
    <div class="va-row">
      <a-tag color="blue">{{ state.status.capabilities?.sdk }}</a-tag>
      <b>GPU {{ spec?.gpu ?? 0 }}</b>
      <span>{{ state.status.capabilities?.gpu?.[spec?.gpu ?? 0] || '—' }}</span>
      <span class="va-muted">{{ tr('分析服务') }} {{ state.status.capabilities?.version }}</span>
      <span v-if="spec">{{ tr('目标跟踪') }} · {{ spec.pipeline.tracker.toUpperCase() }}</span>
    </div>
    <a-alert
      v-if="error || runtime?.last_error"
      type="error"
      show-icon
      style="margin-top: 12px"
      :message="error || runtime?.last_error"
    />
    <div
      v-if="runtime?.node?.detail"
      class="va-muted va-mono"
    >
      {{ runtime.node.detail }}
    </div>
  </div>
  <a-skeleton
    v-if="busy && !runtime"
    active
  />
  <div
    v-else-if="!m"
    class="va-panel"
  >
    <a-empty :description="tr('当前任务没有运行指标')" />
  </div>
  <template v-else>
    <div class="va-metrics">
      <div
        class="va-metric"
        v-for="card in cards"
        :key="card.label"
      >
        <div>
          <small>{{ card.label }}</small>
          <strong>{{ numeric(card.value) }}</strong>
        </div>
      </div>
    </div>
    <div class="va-panel va-gap">
      <div class="va-tools">
        <span class="va-title">{{ tr('解码与采样') }}</span>
        <span class="va-muted">{{ tr('当前流水线累计值') }} · {{ tr('预警') }} {{ numeric(m.warnings) }}</span>
      </div>
      <a-table
        :data-source="streams"
        row-key="id"
        :pagination="false"
        size="small"
        :scroll="{ x: 810 }"
      >
        <a-table-column
          :title="tr('视频源')"
          data-index="id"
        />
        <a-table-column :title="tr('状态')">
          <template #default="{ record }">
            <StatusTag :value="record.offline ? 'OFFLINE' : record.linked ? 'healthy' : 'UNKNOWN'" />
          </template>
        </a-table-column>
        <a-table-column title="NVDEC">
          <template #default="{ record }">
            <a-badge
              :status="record.nvdec ? 'success' : 'default'"
              :text="record.nvdec ? tr('已启用') : tr('未启用')"
            />
          </template>
        </a-table-column>
        <a-table-column
          :title="tr('解码帧')"
          data-index="decoded"
          align="right"
        />
        <a-table-column
          :title="tr('采样帧')"
          data-index="selected"
          align="right"
        />
        <a-table-column
          :title="tr('过载丢帧')"
          data-index="dropped_overload"
          align="right"
        />
        <a-table-column
          :title="tr('重连')"
          data-index="reconnects"
          align="right"
        />
        <a-table-column
          :title="tr('最近采集')"
          :width="180"
        >
          <template #default="{ record }">{{ when(m.analysis.latest?.[record.id]?.stamp?.utc_ms) }}</template>
        </a-table-column>
      </a-table>
    </div>
    <div class="va-cols">
      <div class="va-panel">
        <div class="va-title">{{ tr('流水线时延') }}</div>
        <StageMetrics :metrics="m" />
        <RecordView
          :title="tr('推理批次与专题处理')"
          :value="{
            nvinfer: m.analysis.nvinfer_images,
            specialists: m.analysis.specialists,
            batches: m.analysis.batch_histogram
          }"
        />
        <RecordView
          :title="tr('运行明细')"
          :value="runtime"
        />
      </div>
      <div class="va-panel">
        <div class="va-title">{{ tr('规则与事件投递') }}</div>
        <div class="va-kv">
          <span>{{ tr('规则求值') }}</span>
          <span>{{ m.analysis.rules?.evaluated ?? '—' }}</span>
          <span>{{ tr('活动告警') }}</span>
          <span>{{ m.analysis.rules?.active ?? '—' }}</span>
          <span>{{ tr('已提交') }}</span>
          <span>{{ numeric(m.outbox?.committed) }}</span>
          <span>{{ tr('待处理') }}</span>
          <span>{{ numeric(m.outbox?.pending) }}</span>
          <span>{{ tr('证据失败') }}</span>
          <span>{{ numeric(m.outbox?.evidence_failures) }}</span>
          <span>{{ tr('截图失败') }}</span>
          <span>{{ numeric(m.analysis.jpeg_errors) }}</span>
        </div>
        <a-alert
          v-if="m.outbox?.failed"
          type="error"
          show-icon
          :message="tr('事件投递失败，请检查分析节点。')"
        />
        <RecordView
          :value="m.analysis.rules"
          :title="tr('规则详情')"
        />
        <RecordView
          :value="m.outbox"
          :title="tr('投递详情')"
        />
      </div>
    </div>
  </template>
  <div
    class="va-panel"
    style="margin-top: 16px"
  >
    <div class="va-title">{{ tr('运行组件') }}</div>
    <a-space wrap>
      <a-tag
        v-for="p in state.status.capabilities?.plugins"
        :key="p"
      >
        {{ p }}
      </a-tag>
    </a-space>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { ReloadOutlined } from '@ant-design/icons-vue'
import { useWorkspace, useTaskData } from '../../workspace'
import { tr, when, numeric, short } from '../../format'
import TaskPick from '../../components/TaskPick.vue'
import StatusTag from '../../components/StatusTag.vue'
import RecordView from '../../components/RecordView.vue'
import StageMetrics from '../../components/StageMetrics.vue'
const { state } = useWorkspace()
const { spec, runtime, busy, error, reload } = useTaskData({ metrics: true, spec: true, poll: true })
const m = computed(() => runtime.value?.node?.metrics)
const streams = computed(() => Object.entries(m.value?.sources || {}).map(([id, v]) => ({ id, ...v })))
const cards = computed(() => [
  { label: tr('已处理帧数'), value: m.value?.analysis.frames },
  { label: tr('检测目标总数'), value: m.value?.analysis.detections },
  { label: tr('过载丢帧'), value: streams.value.reduce((n, s) => n + s.dropped_overload, 0) },
  { label: tr('已提交事件'), value: m.value?.outbox?.committed }
])
</script>

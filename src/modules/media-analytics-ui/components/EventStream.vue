<template>
  <div class="va-panel">
    <div class="va-tools">
      <span class="va-title">{{ tr('分析事件') }}</span>
      <a-button
        type="link"
        @click="routeTo('events')"
      >
        {{ tr('全部记录') }}
        <RightOutlined />
      </a-button>
    </div>
    <TaskPick
      v-if="state.graphs.length"
      class="va-gap"
    />
    <a-alert
      type="error"
      v-if="error"
      :message="error"
    />
    <a-skeleton
      v-else-if="loading && !items.length"
      active
    />
    <a-empty
      v-else-if="!alerts.length"
      :description="more ? tr('正在读取历史记录') : tr('当前窗口暂无告警')"
    />
    <div v-else>
      <button
        v-for="event in alerts.slice(0, 6)"
        :key="event.id"
        class="va-event-row"
        @click="state.inspect = event"
      >
        <span class="signal"><BellOutlined /></span>
        <span class="va-flex">
          <b>{{ event.code }} · {{ term(event.kind) }}</b>
          <small class="va-muted">{{ event.subject || event.binding }} · {{ when(event.frame.utc_ms) }}</small>
        </span>
        <StatusTag :value="event.transition" />
      </button>
    </div>
    <div
      v-if="more"
      class="va-muted"
    >
      {{ tr('正在追赶事件游标') }} · {{ cursor }}
    </div>
  </div>
</template>
<script setup lang="ts">
import { RightOutlined, BellOutlined } from '@ant-design/icons-vue'
import TaskPick from './TaskPick.vue'
import StatusTag from './StatusTag.vue'
import { useWorkspace } from '../workspace'
import { useEvents } from '../events'
import { tr, term, when } from '../format'
const { state, routeTo } = useWorkspace()
const { alerts, items, error, loading, more, cursor } = useEvents()
</script>
<style scoped>
.va-event-row {
  width: 100%;
  border: 0;
  border-top: 1px solid var(--va-line);
  display: flex;
  gap: 10px;
  text-align: left;
  background: transparent;
  align-items: center;
  padding: 14px 0;
  cursor: pointer;
}
.va-event-row:hover {
  background: var(--va-tint);
}
.va-event-row small,
.va-event-row b {
  display: block;
  overflow-wrap: anywhere;
}
.signal {
  color: #ce7320;
  background: #fff5e6;
  border-radius: 50%;
  padding: 7px;
  line-height: 1;
}
</style>

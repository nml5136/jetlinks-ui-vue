<template>
  <div class="va-metrics">
    <div class="va-metric">
      <VideoCameraOutlined />
      <div>
        <div class="va-muted">{{ tr('可分析通道') }}</div>
        <strong>
          {{ inputs.filter((s) => !s.sample).length }}
          <small>/ {{ state.channels.length }}</small>
        </strong>
      </div>
    </div>
    <div class="va-metric">
      <PlayCircleOutlined />
      <div>
        <div class="va-muted">{{ tr('已启用任务') }}</div>
        <strong>
          {{ enabled.length }}
          <small>/ {{ state.graphs.length }}</small>
        </strong>
      </div>
    </div>
    <div class="va-metric">
      <ApartmentOutlined />
      <div>
        <div class="va-muted">{{ tr('已发布业务模板') }}</div>
        <strong>{{ templates.length }}</strong>
      </div>
    </div>
    <div class="va-metric">
      <DeploymentUnitOutlined />
      <div>
        <div class="va-muted">{{ tr('已发布模型版本') }}</div>
        <strong>{{ models }}</strong>
      </div>
    </div>
  </div>
  <div class="va-cols">
    <div>
      <div class="va-panel va-gap">
        <div class="va-tools">
          <span class="va-title">{{ tr('分析任务') }}</span>
          <a-space>
            <a-button
              type="link"
              @click="routeTo('tasks')"
            >
              {{ tr('管理任务') }}
              <RightOutlined />
            </a-button>
            <a-button
              v-if="can('save')"
              type="primary"
              @click="state.editor = {}"
            >
              <PlusOutlined />
              {{ tr('新建任务') }}
            </a-button>
          </a-space>
        </div>
        <TaskList compact />
      </div>
      <div class="va-panel va-gap">
        <div class="va-tools">
          <span class="va-title">{{ tr('业务场景') }}</span>
          <a-button
            type="link"
            @click="routeTo('algorithms')"
          >
            {{ tr('算法管理') }}
            <RightOutlined />
          </a-button>
        </div>
        <div class="va-scenes">
          <button
            v-for="scene in scenes"
            :key="scene.id"
            @click="openScene(scene.id)"
          >
            <component :is="scene.icon" />
            <span>
              {{ term(scene.id) }}
              <small class="va-muted">{{ scene.count }} {{ tr('个已发布模板') }}</small>
            </span>
            <RightOutlined />
          </button>
        </div>
      </div>
    </div>
    <div>
      <EventStream class="va-gap" />
      <div class="va-panel">
        <div class="va-tools">
          <span class="va-title">{{ tr('推理节点') }}</span>
          <a-badge
            status="success"
            :text="tr('已连接')"
          />
        </div>
        <div class="va-kv">
          <span>{{ tr('版本') }}</span>
          <span>AIStation {{ state.status.capabilities?.version }}</span>
          <span>GPU</span>
          <span>{{ state.status.capabilities?.gpu?.join(' · ') }}</span>
          <span>{{ tr('运行环境') }}</span>
          <span>{{ state.status.capabilities?.sdk }}</span>
          <span>{{ tr('可用算子') }}</span>
          <span>
            {{
              state.discovery?.operator_metadata
                ? Object.keys(state.discovery.operator_metadata).length
                : state.status.capabilities?.operators?.length
            }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import {
  VideoCameraOutlined,
  PlayCircleOutlined,
  ApartmentOutlined,
  DeploymentUnitOutlined,
  RightOutlined,
  PlusOutlined,
  TeamOutlined,
  DashboardOutlined,
  ControlOutlined,
  BorderOuterOutlined
} from '@ant-design/icons-vue'
import { useWorkspace } from '../../workspace'
import { tr, term } from '../../format'
import TaskList from '../../components/TaskList.vue'
import EventStream from '../../components/EventStream.vue'
const { state, inputs, can, routeTo } = useWorkspace()
const enabled = computed(() => state.graphs.filter((x) => x.target === 'RUNNING'))
const templates = computed(() => state.assets.filter((a) => a.kind === 'template' && a.status === 'RELEASED'))
const models = computed(() => state.assets.filter((a) => a.kind === 'model' && a.status === 'RELEASED').length)
const scenes = computed(() =>
  [
    { id: 'personnel', icon: TeamOutlined },
    { id: 'instrument', icon: DashboardOutlined },
    { id: 'equipment', icon: ControlOutlined },
    { id: 'spatial', icon: BorderOuterOutlined }
  ].map((v) => ({ ...v, count: templates.value.filter((a) => a.definition.scenes?.includes(v.id)).length }))
)
function openScene(scene: string) {
  if (scene === 'equipment' || scene === 'instrument') {
    state.pointGroup = scene
    routeTo('points')
  } else {
    state.scene = scene
    routeTo('algorithms')
  }
}
</script>
<style scoped>
.va-scenes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(164px, 100%), 1fr));
  gap: 10px;
}
.va-scenes button {
  display: flex;
  align-items: center;
  gap: 9px;
  background: var(--va-tint);
  border: 1px solid transparent;
  border-radius: 6px;
  padding: 16px 10px;
  text-align: left;
  cursor: pointer;
}
.va-scenes button:hover {
  border-color: var(--va-accent);
}
.va-scenes button > .anticon:first-child {
  font-size: 24px;
  color: var(--va-accent);
}
.va-scenes button > .anticon:last-child {
  font-size: 12px;
  margin-left: auto;
  color: var(--va-sub);
}
.va-scenes button small {
  display: block;
  margin-top: 4px;
}
</style>

<template>
  <div class="va-panel va-gap va-monitor-head">
    <div class="va-tools">
      <a-radio-group
        v-model:value="mode"
        :disabled="restarting"
        button-style="solid"
      >
        <a-radio-button value="station">{{ tr('服务概况') }}</a-radio-button>
        <a-radio-button value="pipeline">{{ tr('任务监控') }}</a-radio-button>
        <a-radio-button
          v-if="can('configure')"
          value="settings"
        >
          {{ tr('接入配置') }}
        </a-radio-button>
      </a-radio-group>
      <a-space
        wrap
        v-if="mode === 'station'"
      >
        <span class="va-muted">{{ tr('每 5 秒刷新') }}</span>
        <a-button
          :loading="busy"
          :disabled="restarting"
          @click="tick++"
        >
          <ReloadOutlined />
          {{ tr('更新') }}
        </a-button>
        <a-button
          v-if="can('operate')"
          danger
          :disabled="!canRestart"
          :loading="restarting"
          @click="confirmRestart"
        >
          <PoweroffOutlined />
          {{ tr('重启服务') }}
        </a-button>
      </a-space>
    </div>
  </div>
  <ConnectionSetup
    v-if="mode === 'settings' && can('configure')"
    @cancel="mode = 'station'"
    @complete="updateConnection"
  />
  <TaskMonitor v-else-if="mode === 'pipeline'" />
  <template v-else>
    <a-alert
      class="va-gap"
      show-icon
      v-if="restarting"
      type="info"
      :message="tr('正在等待新实例上线，期间请勿重复操作。')"
    />
    <a-alert
      class="va-gap"
      show-icon
      v-if="failure || restartError"
      type="error"
      :message="failure || restartError"
    />
    <section class="va-panel va-gap">
      <div class="va-tools">
        <div class="va-row">
          <h2 class="va-title">AIStation V{{ cap?.version }}</h2>
          <a-badge
            :status="restarting ? 'processing' : failure ? 'error' : 'success'"
            :text="tr(restarting ? '正在重启' : failure ? '连接异常' : '服务在线')"
          />
        </div>
        <span class="va-muted">{{ tr('最近检测') }}　{{ when(last) }}</span>
      </div>
      <div class="station-info">
        <div>
          <small>{{ tr('推理环境') }}</small>
          <strong>{{ cap?.sdk || '—' }}</strong>
        </div>
        <div>
          <small>{{ tr('服务实例') }}</small>
          <strong :title="id">{{ id ? short(id) : '—' }}</strong>
        </div>
        <div>
          <small>{{ tr('运行时长') }}</small>
          <strong>{{ duration }}</strong>
        </div>
        <div>
          <small>{{ tr('运行任务 / 当前空间') }}</small>
          <strong>{{ running }} / {{ state.graphs.length }}</strong>
        </div>
      </div>
      <a-alert
        v-if="resources?.busy && can('operate')"
        show-icon
        type="warning"
        :message="tr('存在运行任务或未结束的发布操作，请先处理后再重启。')"
      />
      <div
        v-else-if="can('operate') && resources && !resources.restart"
        class="va-muted"
      >
        {{ tr('重启未开放。请在 GPU 主机为指定管理员身份启用 --allow-restart。') }}
      </div>
    </section>
    <a-alert
      class="va-gap"
      v-if="resources?.unsupported"
      type="info"
      show-icon
      :message="tr('当前节点仅提供推理能力和流水线指标。更新 V4 控制端后可查看主机资源。')"
    />
    <section class="va-panel va-gap">
      <div class="va-tools">
        <h3 class="va-title">{{ tr('GPU 资源') }}</h3>
        <span class="va-muted">{{ tr('主机整卡统计，包含其他进程') }}</span>
      </div>
      <a-skeleton
        :active="true"
        v-if="busy && !resources && !failure"
        :paragraph="{ rows: 2 }"
      />
      <template v-else>
        <div
          class="gpu"
          v-for="gpu in cards"
          :key="gpu.index"
        >
          <div class="gpu-heading">
            <strong>
              <a-tag color="blue">GPU {{ gpu.index }}</a-tag>
              {{ gpu.name }}
            </strong>
            <a-space size="large">
              <span>
                {{ tr('温度') }}　
                <b>{{ measure(gpu.temperature_c, '°C') }}</b>
              </span>
              <span>
                {{ tr('功耗') }}　
                <b>{{ measure(gpu.power_w, 'W') }}</b>
              </span>
            </a-space>
          </div>
          <div class="meters">
            <div>
              <div class="row">
                <span>{{ tr('GPU 利用率') }}</span>
                <b>{{ measure(gpu.utilization, '%') }}</b>
              </div>
              <a-progress
                v-if="gpu.utilization != null"
                :percent="percent(gpu.utilization, 100)"
                :show-info="false"
                :stroke-color="color(gpu.utilization)"
                stroke-linecap="square"
              />
              <span
                v-else
                class="va-muted"
              >
                {{ tr('未获取使用率') }}
              </span>
            </div>
            <div>
              <div class="row">
                <span>{{ tr('显存') }}</span>
                <b>{{ gib(gpu.memory_used_mib, gpu.memory_total_mib) }}</b>
              </div>
              <a-progress
                v-if="gpu.memory_used_mib != null && gpu.memory_total_mib"
                :percent="percent(gpu.memory_used_mib, gpu.memory_total_mib)"
                :show-info="false"
                :stroke-color="color(percent(gpu.memory_used_mib, gpu.memory_total_mib))"
                stroke-linecap="square"
              />
            </div>
          </div>
          <div
            v-if="(samples[gpu.index]?.length || 0) > 1"
            class="trend"
          >
            <div class="va-muted">
              {{ tr('GPU 利用率趋势') }} · {{ tr('本次查看，最多 5 分钟') }} · {{ intervalLabel(gpu.index) }}
            </div>
            <svg
              viewBox="0 0 600 50"
              preserveAspectRatio="none"
              role="img"
              :aria-label="tr('GPU 利用率趋势')"
            >
              <path
                d="M0 1H600M0 25H600M0 49H600"
                stroke="#e5ecf6"
                stroke-width="1"
              />
              <polyline
                :points="trend(gpu.index)"
                fill="none"
                stroke="#1677ff"
                stroke-width="2"
                stroke-linejoin="round"
                vector-effect="non-scaling-stroke"
              />
            </svg>
          </div>
        </div>
      </template>
    </section>
    <section
      class="va-panel va-gap"
      v-if="resources && !resources.unsupported"
    >
      <h3 class="va-title">{{ tr('主机资源') }}</h3>
      <div class="host">
        <div
          v-for="m in host"
          :key="m.name"
        >
          <div class="row">
            <span>{{ m.name }}</span>
            <b>{{ m.value }}</b>
          </div>
          <a-progress
            v-if="m.ratio != null"
            :percent="m.ratio"
            :show-info="false"
            :stroke-color="color(m.ratio)"
            stroke-linecap="square"
          />
        </div>
      </div>
    </section>
    <section class="va-panel">
      <h3 class="va-title">{{ tr('运行组件') }}</h3>
      <a-space wrap>
        <a-tag
          v-for="p in cap?.plugins"
          :key="p"
        >
          {{ p }}
        </a-tag>
      </a-space>
    </section>
    <a-modal
      :open="!!pending"
      :title="tr('确认重启视频分析服务')"
      :ok-text="tr('确认重启')"
      :cancel-text="tr('取消')"
      :ok-button-props="{ danger: true, disabled: !canRestart || pending !== id }"
      @ok="restart"
      @cancel="pending = ''"
    >
      <p>
        {{ tr('该操作将重启当前控制服务和 GPU 推理进程，短暂影响此实例的所有空间。JetLinks 和视频接入服务继续运行。') }}
      </p>
      <p>
        {{ tr('服务实例') }}　
        <code>{{ pending }}</code>
      </p>
      <a-alert
        type="warning"
        show-icon
        :message="tr('仅允许重启空闲实例。服务端会再次检查任务和灰度状态。')"
      />
    </a-modal>
  </template>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { message } from 'ant-design-vue'
import { ReloadOutlined, PoweroffOutlined } from '@ant-design/icons-vue'
import { useWorkspace } from '../../workspace'
import { api, errorText, status } from '../../api'
import type { GpuUsage, Scope, StationResources } from '../../api/types'
import { tr, short, when } from '../../format'
import ConnectionSetup from './ConnectionSetup.vue'
import TaskMonitor from './TaskMonitor.vue'
const { state, can, connect, routeTo } = useWorkspace()
const route = useRoute()
const panel = () =>
  route.query.panel === 'settings' && can('configure')
    ? 'settings'
    : route.query.panel === 'pipeline'
    ? 'pipeline'
    : 'station'
const mode = ref<string>(panel())
watch(
  () => route.query.panel,
  () => {
    if (state.tab === 'monitor' && state.isActive && !restarting.value) mode.value = panel()
  }
)
const cap = computed(() => state.status.capabilities)
const resources = shallowRef<StationResources>()
const tick = ref(0),
  busy = ref(false),
  failure = ref(''),
  last = ref<number>()
const restarting = ref(false),
  pending = ref(''),
  restartError = ref('')
const samples = ref<Record<number, { at: number; value: number }[]>>({})
const id = computed(() => resources.value?.instance || cap.value?.instance)
const running = computed(() => state.graphs.filter((g) => g.target === 'RUNNING').length)
const canRestart = computed(
  () =>
    can('operate') &&
    !!resources.value?.restart &&
    !resources.value.busy &&
    !!id.value &&
    !failure.value &&
    !restarting.value
)
const cards = computed<GpuUsage[]>(() =>
  resources.value?.gpus?.length ? resources.value.gpus : (cap.value?.gpu || []).map((name, index) => ({ name, index }))
)
const duration = computed(() => {
  const t = resources.value?.uptime_s
  if (t == null) return '—'
  return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map((n) => String(n).padStart(2, '0')).join(':')
})
const measure = (v: number | null | undefined, unit: string) => (v == null ? '—' : Number(v.toFixed(1)) + ' ' + unit)
const gib = (used?: number | null, total?: number | null) =>
  used == null || !total ? '—' : (used / 1024).toFixed(1) + ' / ' + (total / 1024).toFixed(1) + ' GiB'
const percent = (used: number, total: number) => Math.min(100, Math.max(0, Math.round((used * 1000) / total) / 10))
const ratio = (used?: number, total?: number) => (used != null && total ? percent(used, total) : undefined)
const color = (percent: number) => (percent >= 95 ? '#e35252' : percent >= 80 ? '#e4991b' : '#1677ff')
const host = computed(() => {
  const m = resources.value
  return [
    { name: 'CPU', value: measure(m?.cpu_percent, '%'), ratio: m?.cpu_percent },
    {
      name: tr('内存'),
      value: gib(m?.memory_used_mib, m?.memory_total_mib),
      ratio: ratio(m?.memory_used_mib, m?.memory_total_mib)
    },
    {
      name: tr('数据盘'),
      value: gib(m?.disk_used_mib, m?.disk_total_mib),
      ratio: ratio(m?.disk_used_mib, m?.disk_total_mib)
    }
  ]
})
function intervalLabel(index: number) {
  const values = samples.value[index] || []
  return [values[0], values.at(-1)].map((x) => when(x?.at).slice(-8)).join(' – ')
}
function trend(index: number) {
  const values = samples.value[index] || []
  const start = values[0]?.at || 0
  const span = Math.max((values.at(-1)?.at || start) - start, 1)
  return values.map((x) => [((x.at - start) * 600) / span, 49 - 0.48 * x.value].join(',')).join(' ')
}
async function updateConnection(space: Scope) {
  mode.value = 'station'
  await connect(space)
  if (state.status.state === 'READY') routeTo('monitor')
}
let reboot: AbortController | undefined
function confirmRestart() {
  if (canRestart.value) pending.value = id.value!
}
async function restart() {
  const current = pending.value
  pending.value = ''
  if (!canRestart.value || current !== id.value) return
  restarting.value = true
  restartError.value = ''
  const ctl = new AbortController()
  reboot = ctl
  const scope = state.scope
  try {
    const ack = await api(scope, ctl.signal).restart(current, state.status.connectionRevision || 0)
    if (!ack.accepted || ack.instance !== current) throw new Error(tr('未确认重启结果，请检查服务状态'))
    resources.value = undefined
    samples.value = {}
    const end = Date.now() + 100000
    while (!ctl.signal.aborted && Date.now() < end) {
      await new Promise<void>((r) => setTimeout(r, 1800))
      if (ctl.signal.aborted) return
      const info = await status(scope, ctl.signal)
      if (info.state === 'READY' && info.capabilities?.instance && info.capabilities.instance !== current) {
        message.success(tr('已确认新实例上线'))
        await connect(scope)
        return
      }
    }
    if (!ctl.signal.aborted) restartError.value = tr('等待超时，请重新检测服务。请勿重复发送重启指令。')
  } catch (e) {
    if (!ctl.signal.aborted) restartError.value = errorText(e)
  } finally {
    if (ctl === reboot) restarting.value = false
  }
}
onBeforeUnmount(() => reboot?.abort())
watch(
  () => [state.isActive, state.scope] as const,
  () => reboot?.abort()
)
watch(
  () => state.status.actions,
  () => {
    if (!can('configure') && mode.value === 'settings') mode.value = 'station'
  }
)
watch(
  () => [state.scope, state.isActive, state.reload, mode.value, tick.value, restarting.value] as const,
  ([scope, active, reload, panel, _, waiting], previous, cleanup) => {
    const ctl = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    cleanup(() => {
      ctl.abort()
      clearTimeout(timer)
    })
    if (scope !== previous?.[0] || !active || previous?.[2] !== reload) {
      resources.value = undefined
      last.value = undefined
      samples.value = {}
      pending.value = ''
      failure.value = ''
    }
    if (!active || waiting || panel !== 'station') return
    const service = api(scope, ctl.signal)
    async function update() {
      busy.value = true
      try {
        const [stats, graphs] = await Promise.all([service.resources(), service.graphs()])
        if (ctl.signal.aborted) return
        if (stats.instance && cap.value?.instance && stats.instance !== cap.value.instance) {
          await connect(scope)
          return
        }
        if (!Array.isArray(graphs)) throw new Error(tr('服务未返回有效任务列表'))
        state.graphs = graphs.sort((a, b) => b.updated_ms - a.updated_ms)
        resources.value = stats
        failure.value = ''
        last.value = Date.now()
        for (const gpu of stats.gpus || []) {
          if (gpu.utilization == null || !stats.sampled_at) continue
          const at = stats.sampled_at
          const rows = (samples.value[gpu.index] || []).filter((r) => r.at > at - 300000 && r.at < at)
          samples.value[gpu.index] = [...rows, { at, value: gpu.utilization }].slice(-61)
        }
      } catch (e) {
        if (!ctl.signal.aborted) {
          failure.value = errorText(e)
          resources.value = undefined
          samples.value = {}
        }
      } finally {
        if (!ctl.signal.aborted) {
          busy.value = false
          timer = setTimeout(update, 5000)
        }
      }
    }
    void update()
  },
  { immediate: true }
)
</script>
<style scoped lang="less">
.va-monitor-head {
  padding: 16px 20px;
}
.va-monitor-head .va-tools {
  margin-bottom: 0;
}
.station-info,
.meters,
.host {
  display: grid;
  gap: 26px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.station-info {
  grid-template-columns: 1.45fr 1fr 1fr 1fr;
  margin: 20px 0 12px;
}
.station-info small {
  display: block;
  font-size: 13px;
  color: var(--va-sub);
  margin-bottom: 6px;
}
.station-info strong {
  font-size: 16px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.host {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.gpu + .gpu {
  border-top: 1px solid var(--va-line);
  padding-top: 16px;
  margin-top: 20px;
}
.gpu-heading,
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.gpu-heading {
  margin-bottom: 20px;
}
.row {
  font-variant-numeric: tabular-nums;
  margin-bottom: 4px;
}
.trend {
  margin-top: 12px;
  font-size: 12px;
}
.trend svg {
  height: 48px;
  width: 100%;
  margin-top: 8px;
}
@media (max-width: 1000px) {
  .station-info {
    grid-template-columns: 1fr 1fr;
  }
  .host,
  .meters {
    grid-template-columns: 1fr;
  }
}
</style>

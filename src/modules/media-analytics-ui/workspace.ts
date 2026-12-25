import {
  computed,
  inject,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  provide,
  reactive,
  ref,
  shallowRef,
  watch,
  type InjectionKey
} from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { message } from 'ant-design-vue'
import { api, errorText, status } from './api'
import type {
  Action,
  AnalysisEvent,
  Asset,
  Channel,
  Discovery,
  Graph,
  NodeStatus,
  Sample,
  Scope,
  Section,
  SourceMapping,
  Status,
  Summary
} from './api/types'
import { sourceName, tr } from './format'

export const sections: Record<Section, string> = {
  overview: '分析总览',
  live: '实时分析',
  tasks: '分析任务',
  algorithms: '算法管理',
  models: '模型管理',
  points: '点位监测',
  events: '分析事件',
  lab: '算法实验室',
  monitor: '运行监控'
}
export interface EditorOptions {
  summary?: Summary
  mode?: 'template' | 'custom' | 'point' | 'area'
  source?: string
  copy?: boolean
  model?: Asset
  template?: Asset
  point?: string
}
export type InputSource = { value: string; label: string; deviceId?: string; sample: boolean }
interface Workspace {
  status: Status
  scope: Scope
  loading: boolean
  isActive: boolean
  tab: Section
  task: string
  channel: string
  reload: number
  error: string
  channels: Channel[]
  mappings: SourceMapping[]
  samples: Sample[]
  graphs: Summary[]
  assets: Asset[]
  discovery?: Discovery
  editor?: EditorOptions
  inspect?: AnalysisEvent
  dataReady: boolean
  scene?: string
  pointGroup?: string
  openTask?: string
}
const key: InjectionKey<ReturnType<typeof makeWorkspace>> = Symbol('media-analytics')
export const provideWorkspace = () => {
  const value = makeWorkspace()
  provide(key, value)
  return value
}
export const useWorkspace = () => {
  const value = inject(key)
  if (!value) throw new Error('Missing station workspace')
  return value
}
function makeWorkspace() {
  const route = useRoute()
  const router = useRouter()
  const initialTab = route.query.section
  const state = reactive<Workspace>({
    status: { state: 'UNREGISTERED' },
    loading: true,
    isActive: true,
    error: '',
    reload: 0,
    scope: route.query.space === 'live' ? 'live' : 'test',
    tab: typeof initialTab === 'string' && Object.hasOwn(sections, initialTab) ? (initialTab as Section) : 'overview',
    task: String(route.query.task || ''),
    channel: String(route.query.device || ''),
    graphs: [],
    assets: [],
    channels: [],
    mappings: [],
    samples: [],
    dataReady: false
  })
  const active = computed(() => state.graphs.find((x) => x.graph === state.task))
  const inputs = computed(() => {
    const result: InputSource[] = []
    for (const channel of state.channels) {
      const match = state.mappings.find((x) => x.deviceId === channel.deviceId && x.version === channel.version)
      if (channel.enabled && match?.ref)
        result.push({
          value: match.ref,
          label: sourceName(channel.deviceName || '', channel.deviceId),
          deviceId: channel.deviceId,
          sample: false
        })
    }
    if (state.scope === 'test')
      for (const sample of state.samples) result.push({ value: sample.ref, label: sample.name, sample: true })
    return result
  })
  const can = (action: Action) => state.status.state === 'READY' && !!state.status.actions?.includes(action)
  const canPublish = computed(() => can('save') && (state.scope === 'test' || can('publish')))
  let pending: AbortController | undefined
  let connection: AbortController | undefined
  function routeTo(tab: Section, task?: string, device?: string) {
    if (tab === 'lab' && state.scope === 'live') tab = 'overview'
    state.tab = tab
    if (task !== undefined) state.task = task
    if (device !== undefined) state.channel = device
    if (route.name === 'video-analysis') {
      void router.replace({
        name: route.name,
        query: {
          ...route.query,
          section: tab,
          task: state.task || undefined,
          device: state.channel || undefined,
          space: state.scope
        }
      })
    }
  }
  watch(
    () => [route.name, route.query.section, route.query.device, route.query.task, route.query.space],
    ([page, tab, device, task, space]) => {
      if (page !== 'video-analysis') return
      const changeSpace =
        (space === 'live' || space === 'test') && space !== state.scope && state.status.spaces?.includes(space)
      if (changeSpace) void connect(space)
      if (typeof tab === 'string' && Object.hasOwn(sections, tab)) {
        state.tab = tab === 'lab' && state.scope === 'live' ? 'overview' : (tab as Section)
      }
      if (typeof task === 'string') state.task = task
      if (typeof device === 'string') state.channel = device
    }
  )
  async function refresh(prefer?: string) {
    pending?.abort()
    const ctl = new AbortController()
    pending = ctl
    const client = api(state.scope, ctl.signal)
    const problems: string[] = []
    state.error = ''
    state.loading = true
    const load = async <T>(get: () => Promise<T>, set: (data: T) => void, clear: () => void) => {
      try {
        const data = await get()
        if (!ctl.signal.aborted) set(data)
      } catch (e) {
        if (!ctl.signal.aborted) {
          clear()
          problems.push(errorText(e))
        }
      }
    }
    await Promise.all([
      load(
        client.graphs,
        (rows) => {
          state.graphs = [...rows].sort((a, b) => b.updated_ms - a.updated_ms)
          const requested = prefer || state.task
          state.task = state.graphs.find((g) => g.graph === requested)?.graph || state.graphs[0]?.graph || ''
        },
        () => {
          state.graphs = []
          state.task = ''
          state.inspect = undefined
          state.editor = undefined
        }
      ),
      load(
        client.bindings,
        (list) => {
          state.channels = list
        },
        () => {
          state.channels = []
        }
      ),
      load(
        client.cameras,
        (list) => {
          state.mappings = list
        },
        () => {
          state.mappings = []
        }
      ),
      load(
        client.discovery,
        (d) => {
          state.discovery = d
        },
        () => {
          state.discovery = undefined
        }
      ),
      load(
        async () => {
          const all: Asset[] = []
          let after = 0
          for (;;) {
            const page = await client.catalog(after)
            all.push(...page.items)
            if (page.items.length < 200 || page.next <= after || ctl.signal.aborted) break
            after = page.next
          }
          return all
        },
        (list) => {
          state.assets = list
        },
        () => {
          state.assets = []
        }
      ),
      ...(state.scope === 'test'
        ? [
            load(
              client.samples,
              (list) => {
                state.samples = list
              },
              () => {
                state.samples = []
              }
            )
          ]
        : [])
    ])
    if (ctl.signal.aborted) return
    state.loading = false
    state.error = [...new Set(problems)].join(' · ')
    state.dataReady = true
    state.reload++
  }
  function reset() {
    state.graphs = []
    state.channels = []
    state.mappings = []
    state.assets = []
    state.samples = []
    state.discovery = undefined
    state.dataReady = false
    state.editor = undefined
    state.inspect = undefined
    state.openTask = undefined
    state.scene = undefined
    state.pointGroup = undefined
    state.task = ''
    state.error = ''
  }
  const grants = (s: Status) =>
    JSON.stringify([s.space, s.play, s.snapshot, s.upload, s.actions, s.capabilities?.instance])
  async function connect(space: Scope = state.scope) {
    pending?.abort()
    connection?.abort()
    const ctl = new AbortController()
    connection = ctl
    state.loading = true
    if (space !== state.scope) {
      reset()
      state.scope = space
      state.status = { state: 'UNREGISTERED' }
    }
    try {
      const info = await status(space, ctl.signal)
      if (ctl.signal.aborted) return
      if (
        state.scope !== info.space ||
        info.state !== 'READY' ||
        (state.status.state === 'READY' && grants(state.status) !== grants(info))
      )
        reset()
      state.scope = info.space || space
      state.status = info
      if (info.state === 'READY') {
        if (state.scope === 'live' && state.tab === 'lab') state.tab = 'overview'
        await refresh()
      }
    } catch (e) {
      if (!ctl.signal.aborted) {
        reset()
        state.status = { state: 'UNAVAILABLE', message: errorText(e) }
      }
    } finally {
      if (!ctl.signal.aborted) state.loading = false
    }
  }
  const suspend = () => {
    state.isActive = false
    pending?.abort()
    connection?.abort()
  }
  onDeactivated(suspend)
  onBeforeUnmount(suspend)
  onActivated(() => {
    if (!state.isActive) {
      state.isActive = true
      void connect()
    }
  })
  return { state, active, inputs, can, canPublish, refresh, connect, routeTo }
}

// Scope revisions, route changes and keep-alive suspension invalidate the old request together.
export function useTaskData(options: { spec?: boolean; metrics?: boolean; poll?: boolean } = {}) {
  const { state, active } = useWorkspace()
  const spec = shallowRef<Graph>()
  const runtime = shallowRef<NodeStatus>()
  const busy = ref(false)
  const error = ref('')
  const tick = ref(0)
  watch(
    () => [active.value?.graph, active.value?.revision, state.scope, state.reload, state.isActive, tick.value] as const,
    ([name, revision, scope], old, cleanup) => {
      const ctl = new AbortController()
      let timer: ReturnType<typeof setTimeout>
      cleanup(() => {
        ctl.abort()
        clearTimeout(timer)
      })
      if (old?.[0] !== name || old?.[1] !== revision || old?.[2] !== scope) {
        spec.value = undefined
        runtime.value = undefined
      }
      error.value = ''
      busy.value = false
      if (!state.isActive || !name || !revision) return
      const service = api(scope, ctl.signal)
      const update = async (first: boolean) => {
        if (ctl.signal.aborted) return
        if (first) busy.value = true
        try {
          const [graph, node] = await Promise.all([
            options.spec && first ? service.spec(name, revision) : undefined,
            options.metrics ? service.state(name) : undefined
          ])
          if (ctl.signal.aborted) return
          if (graph) spec.value = graph
          runtime.value = node
          error.value = ''
        } catch (e) {
          if (!ctl.signal.aborted) {
            runtime.value = undefined
            if (first) spec.value = undefined
            error.value = errorText(e)
          }
        } finally {
          if (!ctl.signal.aborted) {
            busy.value = false
            if (options.poll) timer = setTimeout(() => void update(!spec.value && !!options.spec), 5000)
          }
        }
      }
      void update(true)
    },
    { immediate: true }
  )
  return { spec, runtime, busy, error, reload: () => tick.value++ }
}

export function useAction() {
  const saving = ref(false)
  const failure = ref('')
  async function run(task: () => Promise<void>, success?: string) {
    if (saving.value) return
    saving.value = true
    failure.value = ''
    try {
      await task()
      if (success) message.success(tr(success))
    } catch (e) {
      failure.value = errorText(e)
    } finally {
      saving.value = false
    }
  }
  return { saving, failure, run }
}

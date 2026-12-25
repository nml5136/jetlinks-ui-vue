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

import { sectionOf, sections, pageName } from './routing'
export { sections } from './routing'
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
  const initialTab = sectionOf(route.name, route.meta.section || route.query.section)
  const state = reactive<Workspace>({
    status: { state: 'UNREGISTERED' },
    loading: true,
    isActive: true,
    error: '',
    reload: 0,
    scope: route.query.space === 'live' ? 'live' : 'test',
    tab: initialTab,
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
  const can = (action: Action) =>
    (state.status.state === 'READY' || action === 'configure') && !!state.status.actions?.includes(action)
  const canPublish = computed(() => can('save') && (state.scope === 'test' || can('publish')))
  const catalogLoading = ref(false)
  const catalogError = ref('')
  const loadError = computed(() => [state.error, catalogError.value].filter(Boolean).join(' · '))
  const releasedModels = computed(() => state.assets.filter((a) => a.kind === 'model' && a.status === 'RELEASED'))
  const modelHint = computed(() => {
    if (catalogLoading.value) return tr('正在加载模型版本')
    if (catalogError.value) return tr('模型目录加载失败，请刷新模型版本。')
    if (releasedModels.value.length) return ''
    return state.assets.some((a) => a.kind === 'model')
      ? tr('当前空间暂无已发布的模型版本，请在「模型管理 → 模型仓库」中核对版本状态。')
      : tr('当前空间尚未注册模型，请在「模型管理 → 模型仓库」中注册、验证并发布模型版本。')
  })
  let pending: AbortController | undefined
  let connection: AbortController | undefined
  function routeTo(tab: Section, task?: string, device?: string) {
    if (tab === 'lab' && state.scope === 'live') tab = 'overview'
    const name = pageName(tab)
    const directory = router.hasRoute('video-analytics')
    if (directory && !router.hasRoute(name)) {
      message.warning(tr('当前账号没有该页面的菜单权限'))
      return
    }
    state.tab = tab
    if (task !== undefined) state.task = task
    if (device !== undefined) state.channel = device
    const target = directory ? name : 'video-analysis'
    const location = {
      name: target,
      query: {
        section: directory ? undefined : tab,
        panel: tab === 'monitor' && task !== undefined ? 'pipeline' : undefined,
        task: state.task || undefined,
        device: state.channel || undefined,
        space: state.scope
      }
    }
    if (target === route.name) void router.replace(location)
    else void router.push(location)
  }
  watch(
    () =>
      [
        route.name,
        route.meta.section,
        route.query.section,
        route.query.device,
        route.query.task,
        route.query.space
      ] as const,
    ([page, selected, legacy, device, task, space]) => {
      if (typeof page !== 'string' || !Object.keys(sections).some((s) => pageName(s as Section) === page)) return
      const target = sectionOf(page, selected || legacy)
      if (target !== state.tab) {
        state.inspect = undefined
        state.editor = undefined
        state.openTask = undefined
      }
      const changeSpace =
        (space === 'live' || space === 'test') && space !== state.scope && state.status.spaces?.includes(space)
      if (changeSpace) void connect(space)
      state.tab = target
      if (target === 'lab' && state.scope === 'live') {
        if (space !== 'live' && state.status.spaces?.includes('test')) void connect('test')
        else routeTo('overview')
      }
      if (typeof task === 'string') state.task = task
      if (typeof device === 'string') state.channel = device
    }
  )
  // A catalog retry in the task drawer must not reload the task list or discard the draft.
  async function loadCatalog(signal: AbortSignal) {
    const client = api(state.scope, signal)
    catalogLoading.value = true
    catalogError.value = ''
    try {
      const all: Asset[] = []
      let after = 0
      while (!signal.aborted) {
        const page = await client.catalog(after)
        all.push(...page.items)
        if (page.items.length < 200 || page.next <= after) break
        after = page.next
      }
      if (!signal.aborted) state.assets = all
    } catch (e) {
      if (!signal.aborted) {
        state.assets = []
        catalogError.value = errorText(e)
      }
    } finally {
      if (!signal.aborted) catalogLoading.value = false
    }
  }
  function refreshCatalog() {
    if (pending && !pending.signal.aborted && !state.loading && !catalogLoading.value)
      return loadCatalog(pending.signal)
  }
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
      loadCatalog(ctl.signal),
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
    catalogLoading.value = false
    catalogError.value = ''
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
    JSON.stringify([s.connectionRevision, s.space, s.play, s.snapshot, s.upload, s.actions, s.capabilities?.instance])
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
        if (state.scope === 'live' && state.tab === 'lab') routeTo('overview')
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
  return {
    state,
    active,
    inputs,
    can,
    canPublish,
    refresh,
    connect,
    routeTo,
    loadError,
    releasedModels,
    modelHint,
    catalogLoading,
    refreshCatalog
  }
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

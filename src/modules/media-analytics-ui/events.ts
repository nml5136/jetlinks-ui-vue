import { computed, ref, shallowRef, watch } from 'vue'
import { api, errorText } from './api'
import type { AnalysisEvent } from './api/types'
import { useWorkspace } from './workspace'

// The AIStation journal is append-only. Read its cursor without acknowledging or
// moving a Kafka/alert consumer's own offset. Keep the current window bounded.
export function useEvents(kind = ref('')) {
  const { state } = useWorkspace()
  const items = shallowRef<AnalysisEvent[]>([])
  const cursor = ref(0)
  const loading = ref(false)
  const error = ref('')
  const more = ref(false)
  const over = ref(false)
  const paused = ref(false)
  const from = ref<number>()
  const revision = ref(0)
  const historical = computed(() => from.value !== undefined)
  function history(start: number) {
    if (!Number.isSafeInteger(start) || start < 0) return
    from.value = start
    revision.value++
  }
  function resume() {
    from.value = undefined
    revision.value++
  }
  watch(() => [state.scope, state.task], resume)
  let getNext = () => {}
  let generation = 0
  watch(
    () => [state.task, state.scope, state.reload, state.isActive, kind.value, revision.value] as const,
    ([graph, space, , , filter], _, cleanup) => {
      const ctl = new AbortController()
      let timer: ReturnType<typeof setTimeout>
      cleanup(() => {
        ctl.abort()
        generation++
        clearTimeout(timer)
      })
      items.value = []
      cursor.value = from.value || 0
      error.value = ''
      loading.value = false
      more.value = false
      over.value = false
      paused.value = historical.value
      if (!graph || !state.isActive) return
      const client = api(space, ctl.signal)
      async function load() {
        if (ctl.signal.aborted || loading.value) return
        clearTimeout(timer)
        const key = ++generation
        loading.value = true
        const from = cursor.value
        try {
          const page = await client.events(graph, from, filter)
          if (ctl.signal.aborted || generation !== key) return
          if (page.items.length && page.next <= from) throw new Error('事件游标未推进')
          const rows = page.items.slice().reverse()
          if (rows.length) {
            const combined = rows.concat(items.value)
            if (combined.length > 1000) over.value = true
            items.value = combined.slice(0, 1000)
            cursor.value = page.next
          }
          more.value = rows.length === 200
          error.value = ''
        } catch (e) {
          if (!ctl.signal.aborted) error.value = errorText(e)
        } finally {
          if (!ctl.signal.aborted && key === generation) {
            loading.value = false
            timer = setTimeout(
              function poll() {
                if (ctl.signal.aborted) return
                if (historical.value || paused.value || document.hidden) timer = setTimeout(poll, 3000)
                else void load()
              },
              more.value && !error.value ? 900 : 6000
            )
          }
        }
      }
      getNext = () => void load()
      void load()
    },
    { immediate: true }
  )
  const alerts = computed(() =>
    items.value.filter((item) => item.kind !== 'reading' && item.kind !== 'device' && item.kind !== 'health')
  )
  return {
    items,
    cursor,
    loading,
    error,
    more,
    over,
    paused,
    alerts,
    history,
    resume,
    historical,
    next: () => getNext()
  }
}

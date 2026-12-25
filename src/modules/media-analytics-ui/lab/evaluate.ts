import type { AnalysisEvent } from '../api/types'

interface Moment {
  id: string
  pts_ms: number
}
interface EventSeries {
  source: string
  binding: string
  code: string
  kind?: string
  transition?: string
  direction?: string
  subject?: string | null
  tolerance_ms: number
  confirm_ms?: number
  truth: Moment[]
}
interface MeterSeries {
  source: string
  binding: string
  point: string
  version: string
  unit: string
  serial: string
  kind: 'analog' | 'digital'
  span?: number
  scale?: number
  truth: (Moment & { value: number | null; raw?: string | null })[]
}
export interface Annotations {
  graph: string
  revision: number
  basis: 'development' | 'synthetic' | 'blind'
  events?: EventSeries[]
  meters?: MeterSeries[]
}

function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
const ratio = (n: number, d: number) => (d ? n / d : null)
const seconds = (n: number) => Number.isSafeInteger(n) && n >= 0
const percentile = (values: number[]) =>
  values.length ? values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1] : null

// Same monotone, one-to-one assignment as V4 tools/score.py. A hit may not
// satisfy two labels. Maximize matched count first, then minimize timing error.
export function pair(expected: Moment[], observed: Moment[], window: number) {
  const order = (a: Moment, b: Moment) => a.pts_ms - b.pts_ms || (a.id === b.id ? 0 : a.id < b.id ? -1 : 1)
  const labels = expected.slice().sort(order),
    detections = observed.slice().sort(order)
  const n = labels.length,
    m = detections.length
  ensure(n * m <= 10000000, '标注过密，请分段评测')
  ensure(seconds(window) && window <= 10000, '匹配容差应在 0 至 10000 毫秒内')
  const path = new Uint8Array(n * m)
  // A single match outweighs the maximum timing error in the complete alignment.
  const priority = 1 + Math.min(n, m) * window
  let last = new Float64Array(m + 1),
    current = new Float64Array(m + 1)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const skip = current[j + 1] >= last[j]
      let best = skip ? current[j + 1] : last[j],
        step = skip ? 1 : 2
      const delta = Math.abs(labels[i].pts_ms - detections[j].pts_ms)
      const score = last[j + 1] + priority - delta
      if (delta <= window && score >= best) {
        best = score
        step = 3
      }
      current[j] = best
      path[i * m + j] = step
    }
    const temp = current
    current = last
    last = temp
  }
  let i = 0,
    j = 0
  const matches: { truth: string; event: string; delta_ms: number }[] = []
  while (i < n && j < m) {
    const step = path[i * m + j]
    if (step === 3)
      matches.push({ truth: labels[i].id, event: detections[j].id, delta_ms: detections[j].pts_ms - labels[i].pts_ms })
    if (step !== 1) i++
    if (step !== 2) j++
  }
  return matches
}
function validateTruth(series: EventSeries | MeterSeries) {
  ensure(series.source && series.binding && Array.isArray(series.truth), '标注缺少视频源、业务绑定或真值序列')
  ensure(
    series.truth.every((t) => t.id && seconds(t.pts_ms)) &&
      new Set(series.truth.map((t) => t.id)).size === series.truth.length,
    '标注时间或标识无效'
  )
}
function measure(s: MeterSeries, events: AnalysisEvent[]) {
  validateTruth(s)
  ensure(
    s.point && s.unit && s.version && s.serial && s.truth.length > 0 && ['digital', 'analog'].includes(s.kind),
    '请检查仪表标注的点位、编号、单位和标定版本'
  )
  ensure(s.kind !== 'analog' || (Number.isFinite(s.span) && s.span! > 0), '指针表标注需要正量程跨度')
  const observed = new Map<number, AnalysisEvent>()
  const faults: { id: string; reason: string }[] = []
  const errors: number[] = []
  let n = 0,
    good = 0,
    correct = 0,
    rejected = 0
  for (const e of events) {
    if (e.kind !== 'reading' || e.frame.source !== s.source || e.binding !== s.binding) continue
    if (observed.has(e.frame.pts_ms)) faults.push({ id: e.id, reason: 'DUPLICATE' })
    else observed.set(e.frame.pts_ms, e)
  }
  ensure(new Set(s.truth.map((t) => t.pts_ms)).size === s.truth.length, '同一点位的标注时间不能重复')
  for (const t of s.truth) {
    ensure(t.value === null || Number.isFinite(t.value), '无效的仪表真值')
    const row = observed.get(t.pts_ms)
    if (t.value !== null) {
      n++
      if (s.kind === 'digital')
        ensure(
          typeof t.raw === 'string' && !!t.raw.trim() && Math.abs(Number(t.raw) * (s.scale ?? 1) - t.value) < 1e-9,
          '数显字符与换算值不符'
        )
    }
    if (!row) {
      faults.push({ id: t.id, reason: 'NO_SAMPLE' })
      continue
    }
    observed.delete(t.pts_ms)
    const b = row.body
    if (
      row.subject !== s.point ||
      b.point !== s.point ||
      b.calibration !== s.version ||
      b.unit !== s.unit ||
      b.type !== s.kind
    ) {
      faults.push({ id: t.id, reason: 'IDENTITY_OR_UNIT' })
      continue
    }
    if (!b.valid) {
      rejected++
      if ('value' in b || row.transition !== 'INVALID' || b.quality !== 'INVALID')
        faults.push({ id: t.id, reason: 'BAD_REJECTION' })
      continue
    }
    if (t.value === null) {
      faults.push({ id: t.id, reason: 'FALSE_ACCEPT' })
      continue
    }
    if (b.quality !== 'GOOD' || row.transition !== 'GOOD' || typeof b.value !== 'number' || !Number.isFinite(b.value)) {
      faults.push({ id: t.id, reason: 'BAD_GOOD' })
      continue
    }
    good++
    if (s.kind === 'analog') errors.push(Math.abs(b.value - t.value) / s.span!)
    else if (
      b.raw === t.raw &&
      Math.abs(b.value - t.value) <= Math.max(Math.abs(t.value), Math.abs(b.value), 1) * 1e-10
    )
      correct++
    else faults.push({ id: t.id, reason: 'WRONG_FIELD' })
  }
  for (const item of observed.values()) faults.push({ id: item.id, reason: 'EXTRA_SAMPLE' })
  return {
    point: s.point,
    kind: s.kind,
    readable: n,
    unreadable: s.truth.length - n,
    rejected,
    coverage: ratio(good, n),
    exact_field: s.kind === 'digital' ? ratio(correct, n) : null,
    p95_span_error: percentile(errors),
    faults
  }
}
// Preview only. No approval receipt or pass/fail verdict is generated by the browser.
export function evaluate(input: Annotations, events: AnalysisEvent[]) {
  ensure(
    ['blind', 'development', 'synthetic'].includes(input.basis) && input.graph && Number.isInteger(input.revision),
    '缺少标注用途或任务版本'
  )
  const series = input.events || [],
    meters = input.meters || []
  ensure(Array.isArray(series) && Array.isArray(meters) && series.length + meters.length > 0, '标注范围为空')
  ensure(new Set(meters.map((s) => s.source + '/' + s.binding)).size === meters.length, '同一采样绑定只能标注一次')
  const sessions = new Map<string, string>()
  const buckets: Moment[][] = series.map(() => [])
  const ids = new Set<string>()
  for (const e of events) {
    ensure(
      e.graph === input.graph && e.revision === input.revision && e.test === true && !e.frame.live,
      '禁止混用其他任务、修订或实时流'
    )
    ensure(!ids.has(e.id), '事件编号重复')
    ids.add(e.id)
    if (!['stream', 'stale'].includes(e.kind)) {
      const source = e.frame.source
      ensure(
        e.frame.session && (!sessions.has(source) || sessions.get(source) === e.frame.session),
        '请对不同回放会话分别评测'
      )
      sessions.set(source, e.frame.session)
    }
    const options = series
      .map((s, i) => ({ s, i }))
      .filter(
        ({ s }) =>
          e.frame.source === s.source &&
          e.binding === s.binding &&
          (s.kind || 'alarm') === e.kind &&
          (s.transition || 'OPEN') === e.transition
      )
    if (!options.length) continue
    const rows = options.filter(
      ({ s }) =>
        e.code === s.code && (!s.subject || s.subject === e.subject) && (s.direction || '') === (e.body.direction || '')
    )
    ensure(rows.length === 1, '事件匹配到多个或未声明的对象、方向或编码')
    buckets[rows[0].i].push({ id: e.id, pts_ms: e.frame.pts_ms })
  }
  const scores = series.map((s, i) => {
    validateTruth(s)
    ensure(s.code && seconds(s.confirm_ms || 0), '请检查业务编码和确认时间')
    const truth = s.truth.map((t) => ({ ...t, pts_ms: t.pts_ms + (s.confirm_ms || 0) }))
    const detections = buckets[i]
    const pairs = pair(truth, detections, s.tolerance_ms)
    const tp = pairs.length
    const truthIds = new Set(pairs.map((p) => p.truth)),
      observedIds = new Set(pairs.map((p) => p.event))
    return {
      binding: s.binding,
      code: s.code,
      tp,
      fp: detections.length - tp,
      fn: truth.length - tp,
      precision: ratio(tp, detections.length),
      recall: ratio(tp, truth.length),
      timing_p95_ms: percentile(pairs.map((p) => Math.abs(p.delta_ms))),
      pairs,
      missed: truth.filter((v) => !truthIds.has(v.id)).map((v) => v.id),
      unmatched: detections.filter((v) => !observedIds.has(v.id)).map((v) => v.id)
    }
  })
  return {
    basis: input.basis,
    graph: input.graph,
    revision: input.revision,
    events: scores,
    meters: meters.map((s) => measure(s, events))
  }
}

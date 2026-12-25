import type { Asset, Binding, Calibration, Fields, Graph, Instance, Operator, Placement, Provider } from '../api/types'
import { copy, refOf, tr } from '../format'

export const identifier = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/
export const labelOptions = (rows: { id: string }[]) => rows.map(({ id }) => ({ label: id, value: id }))
export function unique(rows: { id: string }[], prefix: string) {
  let i = 1
  const ids = new Set(rows.map((r) => r.id))
  while (ids.has(prefix + i)) i++
  return prefix + i
}
export function modelProvider(a: Asset): Provider | undefined {
  const first = Object.entries(a.definition.capabilities || {})[0]
  const variant = Object.keys(a.definition.variants || {})[0]
  return first && variant ? { ...refOf(a), capability: first[0], contract: first[1], variant } : undefined
}
export function sourceKeys(asset?: Asset) {
  return (asset?.definition.graph?.sources || []).flatMap((s) => {
    const source: unknown = s.ref
    return source && typeof source === 'object' && '$param' in source && typeof source.$param === 'string'
      ? [source.$param]
      : []
  })
}
export function startInstance(name: string, asset: Asset, source?: string): Instance {
  const values: Fields = {}
  for (const [key, field] of Object.entries(asset.definition.parameters || {})) {
    if (field.default != null) values[key] = copy(field.default)
  }
  const camera = sourceKeys(asset)[0]
  if (camera && source) values[camera] = source
  return { graph: name, template: refOf(asset), values, providers: {} }
}
export function bindingFor(graph: Graph, node: Operator, source?: string): Binding {
  const id = unique(graph.bindings, 'rule')
  const mode = modeFor(node)
  return {
    id,
    code: id,
    source: source || graph.sources[0]?.id || '',
    root: node.id,
    mode,
    period_ms: mode === 'sample' ? 1000 : 200,
    evidence: mode !== 'health',
    review: node.op === 'inspect'
  }
}
export function modeFor(node: Operator) {
  if (['reading', 'device'].includes(node.op)) return 'sample'
  if (node.op === 'heartbeat') return 'health'
  return ['cross', 'climb', 'inspect', 'sequence'].includes(node.op) ? 'pulse' : 'alarm'
}
export function addArea(graph: Graph) {
  const models = (graph.models ??= [])
  if (!models.length) models.push({ id: 'main', mode: 'primary' })
  graph.pipeline.tracker = 'nvdcf'
  const people: Operator = {
    id: unique(graph.nodes, 'objects'),
    op: 'objects',
    model: models[0].id,
    labels: ['person']
  }
  const zone: Operator = { id: unique(graph.nodes, 'zone'), op: 'inside', deps: [people.id], zone: [] }
  graph.nodes.push(people, zone)
  graph.bindings.push(bindingFor(graph, zone))
}
export function addPoint(graph: Graph, kind: Calibration['kind'], id?: string, source?: string, plugin?: Asset) {
  const points = (graph.points ??= [])
  const analog = kind === 'analog',
    digital = kind === 'digital'
  const meter = analog || digital || plugin?.definition.output === 'measurement'
  const point: Calibration = {
    id: id || unique(points, meter ? 'meter' : 'device'),
    version: 'r1',
    source: source || graph.sources[0]?.id || '',
    kind,
    quad: [],
    width: digital ? 336 : 256,
    height: digital ? 160 : 256,
    unit: ''
  }
  if (analog)
    point.analog = {
      center: [0.5, 0.5],
      radius: 0.43,
      ticks: [
        [135, 0],
        [45, 1]
      ],
      clockwise: true,
      dark_needle: true
    }
  else if (digital) point.digital = { digits: [], decimals: 0, threshold: 130, light_on_dark: true }
  else if (kind === 'extension' && plugin) {
    point.extension = { plugin: refOf(plugin), params: {} }
    point.output = meter ? 'measurement' : 'state'
  } else point.device = { area: [0.15, 0.15, 0.7, 0.7], threshold: 90, reference: 0, change: 0.12 }
  points.push(point)
  const node = { id: unique(graph.nodes, meter ? 'value' : 'state'), op: meter ? 'reading' : 'device', point: point.id }
  graph.nodes.push(node)
  graph.bindings.push(bindingFor(graph, node, point.source))
  return point
}
export function dependants(graph: Graph, node: Operator) {
  return [
    ...graph.nodes.filter((n) => n.deps?.includes(node.id) || Object.values(n.inputs || {}).includes(node.id)),
    ...graph.bindings.filter((b) => b.root === node.id)
  ].map((n) => n.id)
}
// Preserve connected references on an explicit node rename.
export function renameNode(graph: Graph, node: Operator, value: string) {
  const old = node.id
  if (!identifier.test(value) || graph.nodes.some((n) => n !== node && n.id === value)) return false
  for (const n of graph.nodes) {
    if (n.deps) n.deps = n.deps.map((v) => (v === old ? value : v))
    for (const [port, upstream] of Object.entries(n.inputs || {}))
      if (upstream === old && n.inputs) n.inputs[port] = value
  }
  for (const b of graph.bindings) if (b.root === old) b.root = value
  node.id = value
  return true
}
export class MissingModelVersion extends Error {}

export function checkGraph(graph: Graph) {
  if (!identifier.test(graph.graph)) throw new Error(tr('请填写有效的任务标识'))
  if (!Array.isArray(graph.sources) || !graph.sources.length || graph.sources.some((s) => !s?.ref))
    throw new Error(tr('请选择视频源'))
  if (!Array.isArray(graph.nodes) || !graph.nodes.length) throw new Error(tr('请添加分析节点'))
  if (!Array.isArray(graph.bindings) || !graph.bindings.length) throw new Error(tr('请添加业务绑定'))
  if (!graph.pipeline || typeof graph.pipeline !== 'object') throw new Error(tr('请检查推理配置'))
  for (const rows of [graph.sources, graph.models || [], graph.nodes, graph.points || [], graph.bindings]) {
    if (
      !Array.isArray(rows) ||
      rows.some((r) => !r || !identifier.test(r.id)) ||
      new Set(rows.map((r) => r.id)).size !== rows.length
    )
      throw new Error(tr('同类标识必须有效且不能重复'))
  }
  const missing = graph.models?.filter((m) => !m.provider && !m.artifact)
  if (missing?.length)
    throw new MissingModelVersion(tr('请为以下模型节点选择版本') + ' · ' + missing.map((m) => m.id).join(', '))
}
// Persist a reusable template with camera parameters and explicit provider contracts.
// Never copy engine artifacts, live references or a bound instance into the definition.
export function templateFrom(graph: Graph) {
  const parameters: Fields = {},
    providers: Fields = {}
  const sources = graph.sources.map((s, i) => {
    const key = 'camera' + (i + 1)
    parameters[key] = { type: 'name', title: tr('视频源') + ' ' + s.id }
    return { ...s, ref: { $param: key } }
  })
  const models = (graph.models || []).map((m: Placement) => {
    if (!m.provider) throw new Error(tr('请先把引擎摘要替换为已注册的模型版本'))
    providers[m.id] = { capability: m.provider.capability, contract: m.provider.contract }
    const item = copy(m)
    delete item.provider
    delete item.artifact
    return item
  })
  const pipeline = { ...graph.pipeline, trace: false }
  return {
    parameters,
    providers,
    graph: { sources, models, pipeline, points: graph.points || [], nodes: graph.nodes, bindings: graph.bindings }
  }
}

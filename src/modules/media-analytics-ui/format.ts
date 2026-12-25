import i18n from '@/locales'
import dayjs from 'dayjs'
import type { Asset, Link, Provider, Observation, Scope, Graph } from './api/types'

export const tr = (key: string) => {
  const path = 'media-analytics-ui.' + key.replaceAll('.', '．')
  return i18n.global.te(path) ? i18n.global.t(path) : key
}
export const when = (value?: number) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '—')
export const short = (value?: string) => (value ? value.slice(0, 12) : '—')
export const numeric = (v?: number) => (v == null ? '—' : v.toLocaleString(undefined, { maximumFractionDigits: 4 }))
export const pretty = (value: unknown) => JSON.stringify(value, null, 2)
export const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))
export const refKey = (item?: Link) => (item ? item.id + '@' + item.version : '')
export const refOf = (item: Link): Link => ({ id: item.id, version: item.version })
export const providerKey = (item?: Provider) => (item ? refKey(item) + '/' + item.variant + '/' + item.capability : '')
export const assetLabel = (a: Asset) => a.definition.title + ' · ' + a.version
export const sourceName = (name: string, id: string) => (name && name !== id ? name + ' · ' + id : id)
export const reading = (item?: Observation) => {
  if (!item || !item.valid) return '—'
  if (item.state != null) return term(item.state)
  return item.value == null ? '—' : numeric(item.value) + (item.unit ? ' ' + item.unit : '')
}
export function emptyGraph(scope: Scope, ref = ''): Graph {
  return {
    graph: '',
    test: scope === 'test',
    gpu: 0,
    pipeline: { tracker: 'off', trace: scope === 'test' },
    sources: [{ id: 'view', ref }],
    models: [],
    nodes: [],
    bindings: [],
    points: []
  }
}
export const terms: Record<string, string> = {
  RUNNING: '运行中',
  STARTING: '启动中',
  STOPPED: '已停止',
  EOS: '回放结束',
  FAILED: '失败',
  EXPIRED: '已过期',
  PENDING: '等待中',
  ACCEPTED: '已接收',
  REJECTED: '已拒绝',
  PREPARED: '准备中',
  GOOD: '有效',
  STALE: '已过期',
  INVALID: '拒读',
  UNKNOWN: '未知',
  OFFLINE: '离线',
  UNSAMPLED: '未采样',
  UNAVAILABLE: '不可用',
  OPEN: '告警发生',
  RECOVER: '恢复',
  RECOVERED: '已恢复',
  CLOSE: '已恢复',
  CHANGE: '状态变化',
  INTERRUPTED: '中断',
  DRAFT: '草稿',
  VALIDATED: '已验证',
  RELEASED: '已发布',
  DISABLED: '已停用',
  RETIRED: '已退役',
  READY: '就绪',
  COMPLETE: '已完成',
  COMPLETED: '已完成',
  OBSERVING: '观察中',
  APPLYING: '应用中',
  ROLLED_BACK: '已回滚',
  ROLLING_BACK: '回滚中',
  APPLIED: '已应用',
  RESTORED: '已恢复',
  DEPLOYING: '部署中',
  RESTORING: '恢复中',
  FINALIZED: '已关闭',
  ROLLBACK_PENDING: '回滚待处理',
  REBUILD: '重建任务',
  START: '启动',
  POLICY: '更新规则',
  SOURCES: '变更视频源',
  CONFIRMED: '确认事件',
  FALSE_ALARM: '误报',
  UNCERTAIN: '证据不足',
  NONE: '无',
  GREEN: '绿灯',
  RED: '红灯',
  YELLOW: '黄灯',
  DARK: '熄灭',
  ON: '开启',
  OFF: '关闭',
  track: '跟踪目标',
  scene: '画面条件',
  boxes: '检测框',
  cluster: '目标群',
  same: '同输入',
  first: '首个输入',
  declared: '声明类型',
  predicate: '判定',
  rgb: '图像',
  template: '业务模板',
  model: '模型',
  dataset: '数据集',
  behavior: '行为算法',
  plugin: '算法插件',
  review: '复核策略',
  prompt: '提示词',
  correlation: '跨机位关联',
  vlm: '视觉语言模型',
  analog: '指针表',
  digital: '数字显示仪',
  lamp: '指示灯',
  valve: '阀位',
  surface: '设备外观',
  extension: '插件',
  personnel: '人员行为',
  instrument: '仪表读数',
  spatial: '区域空间',
  equipment: '设备状态',
  objects: '目标识别',
  inside: '区域包含',
  cross: '越线',
  hold: '持续确认',
  direction: '方向',
  stationary: '停驻',
  gesture: '手势',
  fall: '跌倒',
  climb: '攀爬',
  clusters: '聚集',
  associate: '目标关联',
  attribute: '属性',
  compare: '数值比较',
  state_is: '状态判定',
  reading: '仪表读数',
  device: '设备状态',
  all: '全部满足',
  any: '满足其一',
  not: '取反',
  conflict: '冲突',
  gate: '联合条件',
  occupancy: '区域占用',
  count: '计数',
  sequence: '顺序',
  heartbeat: '心跳',
  inspect: '巡检',
  quality: '画面质量',
  roi: '局部目标',
  health: '健康状态',
  alarm: '告警',
  pulse: '脉冲',
  counter: '计数',
  sample: '采样',
  limit: '越限',
  indicator: '指示灯状态',
  measurement: '测量值',
  state: '状态',
  healthy: '正常',
  lost: '断流',
  idle: '空闲',
  unknown: '未知',
  disabled: '已禁用',
  UNMAPPED: '未映射',
  NO_RELAY: '转发未就绪',
  REBIND: '绑定版本已变化',
  primary: '主检测',
  frame: '整帧',
  object: '目标区域',
  field: '字段',
  trace: '调试跟踪',
  decoded_to_mux: '解码到合批',
  decoded_to_outbox: '解码到投递队列',
  mux_to_outbox: '合批到投递队列',
  prepare: '预处理',
  roi_quality_specialists: '区域质量及专项分析',
  rules_evidence: '规则与取证',
  DONE: '已完成',
  RETRY: '等待重试',
  SAMPLE: '采样',
  PULSE: '触发',
  advance: '推进',
  rollback: '回滚',
  finalize: '关闭回滚窗口'
}
export const term = (key?: string) => (key ? (Object.hasOwn(terms, key) ? tr(terms[key]) : key) : '—')
export const tone = (state?: string) => {
  if (!state) return 'default'
  if (
    [
      'READY',
      'ACCEPTED',
      'GOOD',
      'RUNNING',
      'healthy',
      'RELEASED',
      'COMPLETE',
      'COMPLETED',
      'GREEN',
      'RECOVER',
      'RECOVERED',
      'CONFIRMED'
    ].includes(state)
  )
    return 'success'
  if (['FAILED', 'OPEN', 'lost', 'INVALID', 'ROLLBACK_PENDING', 'REJECTED', 'RED'].includes(state)) return 'error'
  if (
    [
      'STALE',
      'UNKNOWN',
      'OFFLINE',
      'OBSERVING',
      'UNAVAILABLE',
      'INTERRUPTED',
      'PENDING',
      'UNMAPPED',
      'REBIND',
      'NO_RELAY'
    ].includes(state)
  )
    return 'warning'
  if (['STARTING', 'VALIDATED', 'CHANGE', 'EOS', 'APPLYING', 'ROLLED_BACK'].includes(state)) return 'processing'
  return 'default'
}

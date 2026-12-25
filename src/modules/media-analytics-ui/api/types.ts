export type Scope = 'test' | 'live'
export type Action = 'query' | 'save' | 'manage' | 'publish' | 'review' | 'evidence' | 'configure' | 'operate'
export type Section =
  | 'overview'
  | 'resources'
  | 'live'
  | 'tasks'
  | 'algorithms'
  | 'models'
  | 'points'
  | 'events'
  | 'lab'
  | 'monitor'
export interface Status {
  state: 'READY' | 'UNREGISTERED' | 'NOT_INSTALLED' | 'UNAVAILABLE' | 'NOT_READY' | 'INCOMPATIBLE' | 'DENIED'
  spaces?: Scope[]
  space?: Scope
  play?: boolean
  snapshot?: boolean
  upload?: boolean
  connectionRevision?: number
  actions?: Action[]
  capabilities?: {
    sdk: string
    gpu: string[]
    version: string
    operators: string[]
    plugins: string[]
    instance: string
  }
  message?: string
}
export interface Channel {
  deviceId: string
  deviceName?: string
  parentId?: string
  channelId?: string
  enabled: boolean
  version: number
  state: string
  detail?: string
  pullMode: string
  keepAlive: boolean
}
export interface SourceMapping {
  mode?: 'MOUNTED' | 'REMOTE' | 'PINNED'
  deviceId: string
  version: number
  ref?: string
  reason?: string
}
export interface Sample {
  ref: string
  name: string
}
export interface Page<T> {
  items: T[]
  next: number
}
export type Fields = Record<string, unknown>
export type Field = {
  title?: string
  description?: string
  default?: unknown
  minimum?: number
  maximum?: number
  type?: string
  choices?: string[]
  enum?: string[]
  unit?: string
  items?: Field
  anyOf?: Field[]
  minItems?: number
  maxItems?: number
  const?: unknown
  $ref?: string
}
export type Parameters = Record<string, Field>
export interface Port {
  schema: string
  min_dependencies: number
  max_dependencies: number
  inputs: string[]
  outputs: string[]
  first_input: string[]
  same_identity: boolean
  named_inputs: boolean
}
export interface Discovery {
  runtime: string
  families: { id: string; decoder: string; preprocess: string; placements: string[] }[]
  operators: Record<string, string>
  operator_metadata: Record<string, Port>
  operator_schema: { $defs: Record<string, { properties: Parameters; required?: string[] }> }
  graph_schema: Discovery['operator_schema']
  asset_schema: Discovery['operator_schema']
  extension_abi: string
}
export interface Link {
  id: string
  version: string
}
export interface Slot {
  capability: string
  contract: string
  labels?: string[]
}
export interface Provider extends Link {
  variant: string
  capability: string
  contract: string
}
export type Kind =
  | 'model'
  | 'dataset'
  | 'behavior'
  | 'plugin'
  | 'template'
  | 'vlm'
  | 'review'
  | 'prompt'
  | 'correlation'
export interface Definition extends Link {
  title: string
  kind: Kind
  description?: string
  parameters?: Parameters
  capabilities?: Record<string, string>
  variants?: Record<string, string>
  labels?: Record<string, string>
  providers?: Record<string, Slot>
  scenes?: string[]
  input?: string
  output?: string
  inputs?: Record<string, string>
  metrics?: Record<string, number>
  root?: string
  dataset?: Link
  prompt?: Link
  vlm?: Link
  build_sha?: string
  nodes?: Operator[]
  graph?: Pick<Graph, 'sources' | 'nodes' | 'bindings' | 'models'>
  training?: string
  abi?: string
  binary_sha?: string
  triggers?: string[]
}
export interface Asset extends Link {
  kind: Kind
  status: string
  updated_ms: number
  digest: string
  definition: Definition
  usage?: Fields[]
  history?: Fields[]
  engines?: Record<string, Fields>
  dependencies?: Link[]
}
export type Point = [number, number]
export type Box = [number, number, number, number]
export type Area = Point[]
export interface Invocation {
  plugin: Link
  params: Fields
}
export interface Calibration {
  id: string
  version: string
  source: string
  kind: 'analog' | 'digital' | 'lamp' | 'valve' | 'surface' | 'extension'
  quad: Area
  width: number
  height: number
  unit: string
  minimum?: number
  maximum?: number
  locator?: string
  label?: string
  match_iou?: number
  scale?: number
  max_shift?: number
  correlation?: number
  anchors?: { box: Box; pixels: number[] }[]
  analog?: { center: Point; radius: number; ticks: Point[]; clockwise: boolean; dark_needle: boolean }
  digital?: {
    digits: Box[]
    sign?: Box
    dot?: Box
    decimals: number
    threshold: number
    light_on_dark: boolean
    length?: number
    ocr?: string
  }
  device?: {
    area: Box
    reference: number
    threshold: number
    change?: number
    blink?: { min_phase_ms: number; max_phase_ms: number; cycles: number; jitter: number }
  }
  extension?: Invocation
  output?: 'state' | 'measurement'
}
export interface Operator extends Fields {
  id: string
  op: string
  deps?: string[]
  behavior?: Link
  params?: Fields
  inputs?: Record<string, string>
  call?: Invocation
}
export interface Placement {
  id: string
  mode: string
  provider?: Provider
  artifact?: string
  limit?: number
  margin?: number
  selector?: { labels: string[]; via?: string; min_score?: number }
}
export interface Binding {
  id: string
  code: string
  root: string
  source: string
  mode: string
  period_ms: number
  hits?: number
  repeat_ms?: number
  max_gap_ms?: number
  recover_hits?: number
  hold_ms?: number
  cooldown_ms?: number
  recover_ms?: number
  evidence?: boolean
  record?: boolean
  review?: boolean
  schedule?: { weekdays: number[]; start: number; end: number; offset_minutes: number }[]
  limits?: {
    jump?: number
    high?: number
    low?: number
    stale_ms?: number
    unreadable_ms?: number
    hysteresis?: number
  }
  review_policy?: Link
}
export interface Instance {
  graph: string
  template: Link
  values: Fields
  providers: Record<string, Provider>
}
export interface Fleet {
  graph: string
  cameras: Record<string, Instance>
  live_slots?: number
}
export interface Graph {
  graph: string
  test: boolean
  gpu?: number
  pipeline: { tracker: string; trace?: boolean; live_slots?: number }
  instance?: Instance | Fleet
  sources: { id: string; ref: string; loop?: boolean; silence_ms?: number; quality?: { static?: boolean } }[]
  models?: Placement[]
  points?: Calibration[]
  nodes: Operator[]
  bindings: Binding[]
}
export interface Summary {
  graph: string
  revision: number
  updated_ms: number
  target: string
}
export interface Revision {
  revision: number
  digest: string
  status: string
  reason?: string
  created_ms: number
}
export interface Impact {
  action: string
  in_place: boolean
  starting_sources: string[]
  stopping_sources: string[]
  preserved_bindings: string[]
  initialized_bindings: string[]
}
export interface Preview {
  digest: string
  revision: number
  impact: Impact
  order: string[]
  sources: [string, number][]
  points: string[]
}
export interface SourceStats {
  decoded: number
  selected: number
  linked: boolean
  nvdec: boolean
  dropped_overload: number
  offline: boolean
  reconnects: number
  last_pts_ms: number
}
export interface Metrics {
  analysis: {
    frames: number
    frames_by_source: Record<string, number>
    detections: number
    jpeg_errors: number
    batch_histogram?: Fields
    latest: Record<string, { stamp: Frame; quality: Record<string, number> }>
    timing: Record<string, Record<string, number>>
    rules: Fields
    specialists: Fields
    nvinfer_images: Fields
  }
  sources: Record<string, SourceStats>
  outbox: { failed: boolean; committed: number; pending: number; evidence_failures: number }
  warnings?: number
}
export interface NodeStatus {
  target: string
  revision: number
  last_error?: string
  retry_in_s: number
  node?: { state: string; revision: number; detail?: string; digest: string; metrics?: Metrics }
}
export interface Frame {
  session: string
  source: string
  utc_ms: number
  pts_ms: number
  width: number
  height: number
  seq: number
  live: boolean
}
export interface Observation extends Fields {
  value?: number
  valid?: boolean
  state?: string
  unit?: string
  point?: string
  type?: string
  quality?: string
}
export interface AnalysisEvent {
  test: boolean
  id: string
  code: string
  cursor: number
  graph: string
  subject: string
  binding: string
  revision: number
  stored_ms: number
  kind: string
  transition: string
  evidence: boolean
  clip: boolean
  clip_status: string
  frame: Frame
  body: Observation
  review: boolean
}
export interface Instrument {
  point: string
  calibration: string
  status: string
  stale: boolean
  last?: AnalysisEvent
  last_good?: AnalysisEvent
  current?: Observation
}
export interface Review {
  id: string
  status: string
  result?: Fields
  error?: string
  updated_ms: number
  attempts: number
}
export interface Decision {
  id: string
  reviewer: string
  note: string
  verdict: string
  createdAt: number
}
export interface Trace {
  cursor: number
  revision: number
  frame: Frame
  facts: Fields
}
export interface Rollout {
  id: string
  state: string
  version: number
  updated_ms: number
  group?: number
  targets?: Fields
  warmups?: Fields
  history?: Fields[]
  request?: { placement: string; provider: Provider; groups: { graph: string; expected: number }[][] }
}

export interface StationCandidate {
  endpoint: string
  online: boolean
  version?: string
  compatible: boolean
}
export interface RelayMapping {
  id: string
  name: string
  origin: string
}
export interface Registration {
  endpoint: string
  active: boolean
  revision: number
  credential: 'STORED' | 'FILE' | 'NONE'
  configured: Scope[]
  tenant: string
  mounted: boolean
  privateHttps?: boolean
  manual: boolean
  origins: string[]
  servers: RelayMapping[]
  candidates: string[]
}
export interface Connection {
  endpoint: string
  expected: number
  space: Scope
  token?: string
  links?: Record<string, string>
}
export interface Handshake {
  tenant: string
  space: Scope
  sdk: string
  version: string
  gpu: string[]
  restart: boolean
  resources: boolean
  origins: string[]
  servers: RelayMapping[]
}
export interface GpuUsage {
  index: number
  name: string
  utilization?: number | null
  memory_used_mib?: number | null
  memory_total_mib?: number | null
  temperature_c?: number | null
  power_w?: number | null
}
export interface StationResources {
  unsupported?: boolean
  instance?: string
  sampled_at?: number
  restart: boolean
  busy?: boolean
  uptime_s?: number
  gpus?: GpuUsage[]
  cpu_percent?: number
  disk_total_mib?: number
  disk_used_mib?: number
  memory_total_mib?: number
  memory_used_mib?: number
}

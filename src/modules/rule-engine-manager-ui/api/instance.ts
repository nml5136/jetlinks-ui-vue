import { request as client, type Request } from '@jetlinks-web/core'

const request: Pick<Request, 'get' | 'post' | 'put' | 'remove'> = client

const root = '/rule-engine/instance'
const editor = '/rule-editor/flows'

export interface Metadata {
  name: string
  description?: string
  controlRev?: string
}

export interface FlowRow extends Metadata {
  id: string
  state: { value: 'started' | 'disable'; text: string }
  modelVersion: number
  baseVersion: number
  dirty: boolean
  runtimeEnabled: boolean
  accepting: boolean
  rev: string
  controlRev: string
  pending?: string
}

export interface Version {
  version: number
  baseVersion: number
  sourceVersion: number
  authorId: string
  submitterId: string
  submittedAt: number
  reason?: string
  reviewState: 'pending' | 'approved' | 'rejected'
  reviewerId?: string
  reviewComment?: string
  publishedAt?: number
  rev: string
}

export interface CanvasNode {
  id: string
  type: string
  name?: string
  x?: number
  y?: number
  wires?: string[][]
  [key: string]: unknown
}

export interface Flow {
  rev: string
  flows: CanvasNode[]
}

export interface VersionDetail extends Flow {
  resources: {
    alias: string
    kind: 'sources' | 'events' | 'alarms' | 'channels' | 'connections'
    change: 'added' | 'removed' | 'unchanged' | 'reassigned'
  }[]
  mappingCurrent?: boolean
}

export interface Validation {
  valid: boolean
  nodes: (Pick<CanvasNode, 'id' | 'type' | 'name'> & { source?: boolean })[]
  errors: { nodeId?: string; field?: string; message: string }[]
}

export interface Preflight extends Validation {
  digest?: string
  resources: { nodeId: string; field: string; alias: string; options: { value: string; label: string }[] }[]
}

export interface Sample {
  nodeId: string
  timestamp: number
  value: number | boolean | string
  messageId?: string
  receivedAt?: number
  quality: 'GOOD' | 'BAD'
}

export interface Step {
  nodeId: string
  type: string
  time: number
  targets: string[]
  data: Record<string, unknown>
}

export interface Operation {
  id: string
  stopId?: string
  action: string
  actorId: string
  updatedAt: number
  phase: 'pending' | 'done' | 'failed'
  targetVersion: number
  message: string
}

export interface Task {
  nodeId: string
  name?: string
  executor: string
  state: string
  version: number
}

export interface Receipt {
  id: string
  version: number
  nodeId: string
  cycleId: string
  runId: string
  resource: string
  action: 'trigger' | 'relieve' | 'notify'
  status: 'confirmed' | 'accepted' | 'delivered' | 'notSubmitted' | 'unknown' | 'failed'
  sourceTime: number
  updatedAt: number
}

export interface ResultEvent {
  sequence: number
  instanceId: string
  version: number
  runId: string
  nodeId: string
  timestamp: number
  outcome: string
  summary: Record<string, unknown>
}

export type Action = 'publish' | 'rollback' | 'start' | 'stop'

export const queryList = (data: unknown) => request.post<{ total: number; data: FlowRow[] }>(root + '/_query', data)
export const saveRule = (data: Metadata) => request.post<{ id: string }>(editor + '/_create', data)
export const modify = (id: string, data: Metadata) => request.put(`${root}/${id}`, data)
export const deleteRule = ({ id, controlRev, rev }: FlowRow) => request.remove(`${root}/${id}`, { controlRev, rev })
export type ImportDocument = { flows: CanvasNode[]; format?: string; contract?: number }
export const preflight = (document: ImportDocument, mappings: Record<string, string>) =>
  request.post<Preflight>(editor + '/_preflight', { ...document, mappings })
export const importFlow = (data: Metadata & ImportDocument & {
  mappings: Record<string, string>; digest: string; requestId: string
}) => request.post(editor + '/_import', data)
export const validate = ({ id, rev }: FlowRow) => request.post<Validation>(`${root}/${id}/_validate`, { rev })
export const simulate = ({ id, rev }: FlowRow, samples: Sample[]) =>
  request.post<Step[]>(`${root}/${id}/_simulate`, { rev, samples })

export const submit = ({ id, rev, modelVersion }: FlowRow, reason: string, sourceVersion?: number) =>
  request.post<Version>(`${root}/${id}/_submit`, { rev, baseVersion: modelVersion, reason, sourceVersion })
export const review = (id: string, version: number, approved: boolean, comment: string) =>
  request.post<Version>(`${root}/${id}/_review`, { version, approved, comment })
export const versions = (id: string) => request.get<Version[]>(`${root}/${id}/versions`)
export const versionDetail = (id: string, version: number) => request.get<VersionDetail>(`${root}/${id}/versions/${version}`)
export const exportFlow = (id: string, version: number) => request.get<{ format: string; contract: number; flows: CanvasNode[] }>(`${root}/${id}/_export`, { version })
export const tasks = (id: string) => request.get<Task[]>(`${root}/${id}/tasks`)
export const injectMessage = (id: string, node: string, version: number) =>
  request.post(`${root}/${id}/nodes/${encodeURIComponent(node)}/_inject?version=${version}`, {})
export const logs = (id: string) => request.get<Operation[]>(`${root}/${id}/logs`)
export const receipts = (id: string, pageIndex = 0) => request.get<Receipt[]>(`${root}/${id}/receipts`, { pageIndex })
export const events = (id: string) => request.get<ResultEvent[]>(`${root}/${id}/events`)

export const requestToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n =>
  n.toString(16).padStart(2, '0')).join('')

export const control = (row: FlowRow, action: Action, targetVersion = row.modelVersion) => {
  const requestId = requestToken()
  return request.post<Operation>(`${root}/${row.id}/_${action}`, {
    requestId, targetVersion, expectedVersion: row.modelVersion, controlRev: row.controlRev
  })
}

export const getOperation = (id: string, operation: string) =>
  request.get<Operation>(`${root}/${id}/operations/${operation}`)

/**
 * 根据设备ID获取设备详情
 * @param id 设备ID
 * @returns 设备详情
 */
export const detail = (id: string, hiddenError?: any) => request.get(`/device-instance/${id}/detail`, {}, {hiddenError})

/**
 * 根据产品ID获取产品详情
 * @param id 产品ID
 * @returns
 */
export const productDetail = (id: string) => request.get(`/device-product/${id}`)

export const describe = (id: string) => request.get<FlowRow>(`${root}/${id}`)

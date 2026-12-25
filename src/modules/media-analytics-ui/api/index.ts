import { request } from '@jetlinks-web/core'
import { isAxiosError } from 'axios'
import type {
  AnalysisEvent,
  Connection,
  Handshake,
  Registration,
  StationCandidate,
  StationResources,
  Asset,
  Channel,
  Decision,
  Discovery,
  Fields,
  Fleet,
  Graph,
  Instance,
  Instrument,
  Kind,
  Link,
  NodeStatus,
  Page,
  Preview,
  Review,
  Revision,
  Rollout,
  Sample,
  Scope,
  SourceMapping,
  Status,
  Summary,
  Trace
} from './types'

const base = '/media/analytics'
const part = (key: string) => encodeURIComponent(key)
export const graphPath = (id: string) => '/graphs/' + part(id)
const recordPath = (id: string, event: string) => graphPath(id) + '/events/' + part(event)
const assetPath = (asset: Link & { kind: Kind }) =>
  '/catalog/' + [asset.kind, asset.id, asset.version].map(part).join('/')

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

async function json<T>(url: string, data?: object, signal?: AbortSignal): Promise<T> {
  const options = { signal, hiddenError: true, timeout: data ? 130000 : 18000 }
  try {
    const reply =
      data === undefined ? await request.get<T>(url, undefined, options) : await request.post<T>(url, data, options)
    if (reply && (reply.success || reply.status === 200) && reply.result != null) return reply.result
    throw new ApiError((reply as { message?: string })?.message || '请求未返回有效结果', Number(reply?.status) || 502)
  } catch (e) {
    if (isAxiosError(e)) {
      throw new ApiError(e.response?.data?.message || e.message, e.response?.status || 0)
    }
    throw e
  }
}

export async function status(space: Scope, signal?: AbortSignal): Promise<Status> {
  try {
    const info = await json<Status>(base + '/status?space=' + space, undefined, signal)
    return info?.state ? info : { state: 'NOT_INSTALLED' }
  } catch (e) {
    if (signal?.aborted) throw e
    if (e instanceof ApiError && e.status === 404) return { state: 'NOT_INSTALLED' }
    if (e instanceof ApiError && [401, 403].includes(e.status)) return { state: 'DENIED' }
    return { state: 'UNAVAILABLE', message: errorText(e) }
  }
}

export function errorText(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}

// Use the platform client (base URL, session and refresh) for binary media too.
async function media(url: string, type: string, signal?: AbortSignal) {
  try {
    const result: unknown = await request.get(url, undefined, {
      responseType: 'arraybuffer',
      signal,
      hiddenError: true,
      timeout: 90000
    })
    if (
      !result ||
      typeof result !== 'object' ||
      !('data' in result) ||
      !(result.data instanceof ArrayBuffer) ||
      !('headers' in result) ||
      !String((result.headers as Record<string, string>)['content-type']).startsWith(type)
    ) {
      throw new Error('未取得有效的媒体文件')
    }
    return new Blob([result.data], { type })
  } catch (e) {
    if (isAxiosError(e) && e.response?.data instanceof ArrayBuffer) {
      let message = ''
      try {
        message = JSON.parse(new TextDecoder().decode(e.response.data)).message
      } catch {
        /* non-JSON response */
      }
      if (message) throw new Error(message)
    }
    throw e
  }
}

export function api(scope: Scope, signal?: AbortSignal) {
  const path = base + '/' + scope
  const get = <T>(route: string) => json<T>(path + route, undefined, signal)
  const post = <T>(route: string, data: object) => json<T>(path + route, data, signal)
  return {
    configuration: () => json<Registration>(base + '/service?space=' + scope, undefined, signal),
    discover: () => json<StationCandidate[]>(base + '/service/discover', undefined, signal),
    probe: (endpoint: string) => json<StationCandidate>(base + '/service/probe', { endpoint }, signal),
    check: (data: Connection) => json<Handshake>(base + '/service/check', data, signal),
    registerStation: (data: Connection) => json<Handshake>(base + '/service/save', data, signal),
    disconnect: (expected: number, offline: boolean) =>
      json<{ removed: boolean }>(base + '/service/remove', { expected, space: scope, confirm: true, offline }, signal),
    resources: () => get<StationResources>('/resources'),
    restart: (instance: string, expected: number) =>
      post<{ accepted: boolean; instance: string }>('/restart', { instance, space: scope, confirm: true, expected }),
    bindings: () => json<Channel[]>('/media/bindings', undefined, signal),
    cameras: () => get<SourceMapping[]>('/cameras'),
    samples: () => get<Sample[]>('/samples'),
    upload(file: File) {
      const form = new FormData()
      form.append('file', file)
      return post<Sample>('/samples', form)
    },
    sampleMedia: (ref: string) => media(path + '/samples/' + part(ref) + '/media', 'video/mp4', signal),
    snapshot: (id: string, abort?: AbortSignal) =>
      media('/media/bindings/' + part(id) + '/snapshot.jpg', 'image/jpeg', abort || signal),
    discovery: () => get<Discovery>('/discovery'),
    catalog: (after = 0) => get<Page<Asset>>('/catalog?after=' + after),
    detail: (asset: Asset) => get<Asset>(assetPath(asset)),
    register: (definition: object) => post<Asset>('/catalog', definition),
    transition: (asset: Asset, target: string, reason: string) =>
      post<Asset>(assetPath(asset) + '/transition', { target, reason, expected: asset.status, digest: asset.digest }),
    instantiate: (instance: Instance | Fleet) => post<Graph>('/instances', instance),
    validate: (graph: Graph, expected: number, require_in_place: boolean) =>
      post<Preview>('/validate', { graph, expected, require_in_place }),
    apply: (graph: Graph, expected: number, require_in_place: boolean, preview: string) =>
      post<{ revision: number }>('/graphs', { graph, expected, require_in_place, preview }),
    graphs: () => get<Summary[]>('/graphs'),
    state: (id: string) => get<NodeStatus>(graphPath(id)),
    versions: (id: string) => get<Revision[]>(graphPath(id) + '/versions'),
    spec: (id: string, rev: number) => get<Graph>(graphPath(id) + '/versions/' + rev),
    rollback: (id: string, expected: number, revision: number, require_in_place = false) =>
      post<{ revision: number }>(graphPath(id) + '/rollback', { expected, revision, require_in_place }),
    stop: (id: string, expected: number) => post<NodeStatus>(graphPath(id) + '/stop', { expected }),
    readings: (id: string) => get<Instrument[]>(graphPath(id) + '/instruments'),
    events: (id: string, after = 0, kind = '') =>
      get<Page<AnalysisEvent>>(
        graphPath(id) + '/events?limit=200&after=' + after + (kind ? '&kind=' + part(kind) : '')
      ),
    trace: (id: string, after = 0) => get<Trace[]>(graphPath(id) + '/trace?limit=50&after=' + after),
    correlations: (after = 0) => get<Page<Fields>>('/correlations?after=' + after),
    proof: (e: AnalysisEvent) => get<Fields>(recordPath(e.graph, e.id) + '/provenance'),
    reviews: (e: AnalysisEvent) => get<Review[]>(recordPath(e.graph, e.id) + '/reviews'),
    review: (e: AnalysisEvent) => post<{ status: string }>(recordPath(e.graph, e.id) + '/reviews', { task: 'event' }),
    decisions: (e: AnalysisEvent) => get<Decision[]>(recordPath(e.graph, e.id) + '/decisions'),
    decide: (e: AnalysisEvent, verdict: string, note: string) =>
      post<Decision>(recordPath(e.graph, e.id) + '/decisions', { verdict, note }),
    evidence: (e: AnalysisEvent, clip: boolean, abort?: AbortSignal) =>
      media(
        path + recordPath(e.graph, e.id) + '/evidence?clip=' + clip,
        clip ? 'video/mp4' : 'image/jpeg',
        abort || signal
      ),
    rollouts: () => get<Rollout[]>('/rollouts'),
    rollout: (id: string) => get<Rollout>('/rollouts/' + part(id)),
    prepare: (plan: object) => post<Rollout>('/rollouts', plan),
    step: (r: Rollout, action: string, reason: string) =>
      post<Rollout>('/rollouts/' + part(r.id) + '/steps', { action, expected: r.version, reason })
  }
}

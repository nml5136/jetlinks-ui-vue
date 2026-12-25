import { test, expect, type Page } from '@playwright/test'
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import menus from '../../src/modules/device-manager-ui/baseMenu.json'
import type { AnalysisEvent, Graph, Status } from '../../src/modules/media-analytics-ui/api/types'
import { projection, convex } from '../../src/modules/media-analytics-ui/editor/geometry'
import { evaluate, pair, type Annotations } from '../../src/modules/media-analytics-ui/lab/evaluate'

const station = 'http://station.test'
const entry = station + '/#/iot/device/video-analysis'
const media = resolve('../jetlinks-community/jetlinks-manager/media-manager/ui/dist')
const prefix = '/media/analytics/'
const digest = 'a'.repeat(64)
const sample = { ref: 'sample-fixture', name: '测试素材' }
const spec: Graph = {
  graph: 'gate',
  test: true,
  pipeline: { tracker: 'off', trace: true },
  sources: [{ id: 'view', ref: sample.ref }],
  nodes: [{ id: 'health', op: 'heartbeat' }],
  bindings: [
    { id: 'link', code: 'L01', source: 'view', root: 'health', mode: 'health', period_ms: 1000, evidence: false }
  ]
}
const base: Status = {
  state: 'READY',
  spaces: ['test', 'live'],
  actions: ['query', 'save'],
  play: false,
  snapshot: false,
  upload: false,
  capabilities: { sdk: 'DeepStream', version: '4.2.0', gpu: ['GPU'], plugins: [], operators: [], instance: 'test' }
}

test.use({ locale: 'zh-CN' })

// Intercept only the station's transport. Routing, the native module, API client,
// permission-dependent controls and playback come from the actual production build.
async function open(
  page: Page,
  query: string,
  fixture: {
    status?: Partial<Status> | number
    graph?: Graph
    readings?: unknown[]
    channel?: boolean
  } = {}
) {
  test.skip(!existsSync('dist/index.html'), '需先构建 Community UI 的 server 版本')
  const menu = structuredClone(menus)
  const dir = menu[0].children.find((item) => item.code === 'device')
  if (!dir || !('children' in dir) || !Array.isArray(dir.children)) throw new Error('缺少设备菜单')
  const children: unknown[] = dir.children
  const actions = [
    { id: 'video-analytics', actions: ['query', 'save', 'publish', 'manage', 'review', 'evidence'] },
    { id: 'video-binding', actions: ['query', 'play', 'snapshot'] }
  ]
  for (const [code, name] of [
    ['video-analysis', '视频分析'],
    ['video-binding', '视频接入']
  ]) {
    const item = {
      id: code,
      code,
      name,
      url: '/iot/device/' + code,
      status: 1,
      icon: 'icon-shipinwangguan',
      parentId: dir.id,
      owner: 'iot',
      sortIndex: 92,
      options: { show: true, meta: { componentCode: code } },
      buttons: [],
      permissions: actions.map((p) => ({ permission: p.id, actions: ['query'] }))
    }
    children.push(item)
  }
  const requests: string[] = []
  const writes: { path: string; data: Record<string, unknown> }[] = []
  const streams: { url: string; token: string }[] = []
  const failures: Error[] = []
  page.on('pageerror', (e) => failures.push(e))
  await page.addInitScript(() => {
    localStorage.setItem('X-Access-Token', 'test-only')
    localStorage.setItem('Accept-Language', 'zh')
  })
  await page.routeWebSocket('**/*', () => {})
  await page.route('**/*', async (route) => {
    const req = route.request()
    const { origin, pathname, searchParams } = new URL(req.url())
    if (origin !== station) return route.abort()
    const file = pathname.startsWith('/media-ui/')
      ? resolve(media, pathname.slice('/media-ui/'.length))
      : resolve('dist', pathname === '/' ? 'index.html' : pathname.slice(1))
    if (existsSync(file) && statSync(file).isFile()) return route.fulfill({ path: file })
    const respond = (result: unknown) => route.fulfill({ json: { status: 200, success: true, result } })
    const camera = { deviceId: 'west', deviceName: '西门', enabled: true, version: 3, state: 'READY' }
    const shell: Record<string, unknown> = {
      '/user/detail': { id: 'operator', name: '测试用户' },
      '/system/config/scopes': [{ scope: 'front', properties: { title: 'Station', logo: '/logo.png' } }],
      '/menu/user-own/tree': menu,
      '/authorize/me': { permissions: actions },
      '/media/bindings': fixture.channel ? [camera] : []
    }
    if (pathname === '/media/bindings/west/live.mp4') {
      streams.push({ url: req.url(), token: req.headers()['x-access-token'] })
      return route.fulfill({ status: 403, json: { status: 403, message: '拒绝预览' } })
    }
    if (!pathname.startsWith(prefix)) return respond(shell[pathname] ?? [])
    const path = pathname.slice(prefix.length)
    requests.push(path)
    if (path === 'status') {
      if (typeof fixture.status === 'number')
        return route.fulfill({ status: fixture.status, json: { status: fixture.status, message: '模拟不可用' } })
      return respond({ ...base, space: searchParams.get('space'), ...fixture.status })
    }
    const resource = path.replace(/^(test|live)\//, '')
    if (req.method() === 'POST') {
      const data = req.postDataJSON()
      writes.push({ path, data })
      if (resource === 'validate')
        return respond({
          digest,
          revision: 1,
          sources: [['view', 1000]],
          order: ['health'],
          points: [],
          impact: {
            action: 'START',
            in_place: false,
            starting_sources: ['view'],
            stopping_sources: [],
            initialized_bindings: ['link'],
            preserved_bindings: []
          }
        })
      if (resource === 'graphs') {
        fixture.graph = data.graph
        return respond({ revision: 1 })
      }
      return route.fulfill({ status: 400, json: { status: 400, message: '不支持的操作' } })
    }
    const graph = fixture.graph
    const routes: Record<string, unknown> = {
      cameras: fixture.channel ? [{ deviceId: 'west', version: 3, ref: 'jl-3' }] : [],
      samples: [sample],
      catalog: { items: [], next: 0 },
      discovery: { families: [], operator_schema: { $defs: {} }, operators: {}, operator_metadata: {} },
      graphs: graph ? [{ graph: graph.graph, target: 'COMPLETED', revision: 1, updated_ms: 5000 }] : [],
      'graphs/gate': { target: 'COMPLETED', revision: 1, node: { state: 'EOS', revision: 1 } },
      'graphs/gate/versions/1': graph,
      'graphs/gate/events': { items: [], next: 0 },
      'graphs/gate/instruments': fixture.readings || []
    }
    return respond(routes[resource] ?? [])
  })
  await page.goto(entry + query)
  await expect(page.locator('.va-shell')).toBeVisible()
  return { requests, writes, streams, failures }
}

for (const [state, notice] of [
  ['NOT_INSTALLED', '未安装视频分析模块'],
  ['UNREGISTERED', '未接入视频分析服务'],
  ['NOT_READY', '推理节点尚未就绪'],
  ['INCOMPATIBLE', '服务版本不兼容'],
  ['UNAVAILABLE', '视频分析服务暂不可用'],
  [404, '未安装视频分析模块'],
  [403, '无视频分析访问权限']
] as const) {
  test('离线、未安装或未获授权时不请求任务和通道 · ' + state, async ({ page }) => {
    const fixture: { status: Partial<Status> | number } = { status: typeof state === 'number' ? state : { state } }
    const audit = await open(page, '', fixture)
    const shell = page.locator('.va-shell')
    await expect(shell.getByText(notice, { exact: true })).toBeVisible()
    await expect(shell.getByText('管理视频接入')).toBeVisible()
    expect(audit.requests).toEqual(['status'])
    expect(audit.writes).toEqual([])
    fixture.status = { state: 'READY', actions: ['query'] }
    await shell.getByText('重新检测').click()
    await expect(shell.getByText('可分析通道')).toBeVisible()
    await expect(shell.locator('iframe')).toHaveCount(0)
    await expect(shell.getByText('新建任务')).toHaveCount(0)
    expect(audit.failures).toEqual([])
  })
}

test('任务校验摘要失效后须重新预览，确认后只发布一次', async ({ page }) => {
  const audit = await open(page, '?section=tasks')
  await page.locator('.va-shell').getByText('新建任务').click()
  const drawer = page.locator('.va-dialog')
  await drawer.locator('input[aria-label="任务标识"]').fill(spec.graph)
  await drawer.locator('.ant-tabs-tab').filter({ hasText: '高级配置' }).click()
  await drawer.getByText('进入文本编辑').click()
  const raw = drawer.locator('textarea[aria-label="任务配置 JSON"]')
  await raw.fill(JSON.stringify({ ...spec, graph: 'wrong', test: false }))
  await drawer.getByText('校验并预览').click()
  await expect(drawer.getByText('发布影响')).toBeVisible()
  await drawer.getByText('继续编辑').click()
  await raw.fill('{')
  await drawer.getByText('校验并预览').click()
  await expect(drawer.locator('.ant-alert-error')).toBeVisible()
  await expect(drawer.getByText('启动测试')).toHaveCount(0)
  expect(audit.writes).toHaveLength(1)
  await raw.fill(JSON.stringify(spec))
  await drawer.getByText('校验并预览').click()
  await drawer.getByText('启动测试').click()
  expect(audit.writes.map((r) => r.path)).toEqual(['test/validate', 'test/validate'])
  await page.locator('.ant-popover .ant-btn-primary').last().click()
  await expect(page.locator('.va-shell').getByText('gate', { exact: true })).toBeVisible()
  const input = { graph: spec, expected: 0, require_in_place: false }
  expect(audit.writes).toEqual([
    { path: 'test/validate', data: input },
    { path: 'test/validate', data: input },
    { path: 'test/graphs', data: { ...input, preview: digest } }
  ])
  expect(audit.failures).toEqual([])
})

test('只读用户不能从生产地址打开实验室或取用样本', async ({ page }) => {
  const audit = await open(page, '?space=live&section=lab', { status: { actions: ['query'] } })
  await expect(page.locator('.va-shell').getByText('可分析通道')).toBeVisible()
  await expect(page.getByText('算法实验室', { exact: true })).toHaveCount(0)
  await expect(page.getByText('新建任务', { exact: true })).toHaveCount(0)
  await page.goto(entry + '?space=live&section=tasks')
  await expect(page.locator('.va-shell').getByText('没有符合条件的任务')).toBeVisible()
  await page.goto(entry + '?space=live&section=lab')
  await expect(page.locator('.va-shell').getByText('可分析通道')).toBeVisible()
  expect(audit.requests.every((path) => path === 'status' || path.startsWith('live/'))).toBe(true)
  expect(audit.writes).toHaveLength(0)
  expect(audit.failures).toEqual([])
})

test('权限收回后刷新会清空任务和原有操作入口', async ({ page }) => {
  const fixture: { status: Partial<Status>; graph: Graph } = { status: { actions: ['query', 'save'] }, graph: spec }
  const audit = await open(page, '?section=tasks', fixture)
  const shell = page.locator('.va-shell')
  await expect(shell.getByText('新建任务', { exact: true })).toBeVisible()
  await expect(shell.getByText('gate', { exact: true })).toBeVisible()
  fixture.status = { actions: ['query'] }
  const refresh = page.getByRole('button', { name: /刷\s*新/ }).first()
  await refresh.click()
  await expect(shell.getByText('新建任务', { exact: true })).toHaveCount(0)
  await expect(shell.getByText('gate', { exact: true })).toBeVisible()
  fixture.status = { state: 'DENIED', actions: [] }
  await refresh.click()
  await expect(shell.getByText('无视频分析访问权限')).toBeVisible()
  await expect(shell.getByText('gate', { exact: true })).toHaveCount(0)
  expect(audit.failures).toEqual([])
})

test('共用视频接入播放器，凭据只走请求头，预览拒绝无重试风暴', async ({ page }) => {
  test.skip(!existsSync(resolve(media, 'playback.js')), '需先构建 media-manager/ui')
  const audit = await open(page, '?section=live&device=west', { graph: spec, channel: true, status: { play: true } })
  const shell = page.locator('.va-shell')
  await expect(shell.getByText('没有执行该操作的权限')).toBeVisible()
  await expect(shell.getByText('当前任务未绑定所选预览通道，以下事件来自任务本身。')).toBeVisible()
  expect(audit.streams).toEqual([{ url: station + '/media/bindings/west/live.mp4', token: 'test-only' }])
  expect(audit.failures).toEqual([])
})

test('旧标定、过期或拒读的值不作为当前值展示', async ({ page }) => {
  const point = {
    version: 'r1',
    source: 'view',
    kind: 'analog' as const,
    unit: 'MPa',
    width: 128,
    height: 128,
    quad: []
  }
  const points = ['fresh', 'stale', 'changed', 'invalid'].map((id) => ({ ...point, id }))
  const current = { valid: true, value: 0.8, unit: 'MPa' }
  const readings = points.map((p) => ({
    point: p.id,
    calibration: p.id === 'changed' ? 'r0' : 'r1',
    status: p.id === 'invalid' ? 'INVALID' : 'GOOD',
    stale: p.id === 'stale',
    current,
    last_good: { body: current }
  }))
  const audit = await open(page, '?section=points', { graph: { ...spec, points }, readings })
  const cell = (id: string, idx: number) => page.locator('.va-shell tr[data-row-key="' + id + '"] td').nth(idx)
  await expect(cell('fresh', 2)).toHaveText('0.8 MPa')
  for (const id of ['stale', 'changed', 'invalid']) await expect(cell(id, 2)).toHaveText('—')
  await expect(cell('stale', 4)).toHaveText('0.8 MPa')
  await expect(cell('changed', 4)).toHaveText('—')
  expect(audit.failures).toEqual([])
})

test('四点透视标定对应四角，拒绝交叉四边形', () => {
  const points: [number, number][] = [
    [0.12, 0.2],
    [0.93, 0.05],
    [0.69, 0.96],
    [0.08, 0.83]
  ]
  const map = projection(points)
  ;[
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1]
  ].forEach(([u, v], index) => {
    const [x, y] = map(u, v)
    expect(x).toBeCloseTo(points[index][0], 10)
    expect(y).toBeCloseTo(points[index][1], 10)
  })
  const invalid = [points[0], points[2], points[1], points[3]]
  expect(convex(invalid)).toBe(false)
  expect(() => projection(invalid)).toThrow()
})

test('精度预评估一对一匹配，拒绝跨修订、实时流与误接受', () => {
  const label = (id: string, pts_ms: number) => ({ id, pts_ms })
  const expected = [label('a', 100), label('b', 200)]
  expect(pair(expected, [label('first', 0), label('second', 105)], 100).map((row) => row.event)).toEqual([
    'first',
    'second'
  ])
  expect(pair(expected, [label('only', 190)], 100)).toEqual([{ truth: 'b', event: 'only', delta_ms: -10 }])
  const input: Annotations = {
    graph: 'gate',
    revision: 1,
    basis: 'synthetic',
    meters: [
      {
        point: 'PI-01',
        unit: 'MPa',
        source: 'view',
        binding: 'meter',
        serial: '01',
        version: 'r1',
        kind: 'analog',
        span: 1,
        truth: [
          { id: 'target', pts_ms: 0, value: 0.7 },
          { id: 'dark', pts_ms: 500, value: null }
        ]
      }
    ]
  }
  const event: AnalysisEvent = {
    code: 'L01',
    cursor: 1,
    stored_ms: 1,
    evidence: false,
    clip: false,
    clip_status: 'NONE',
    review: false,
    id: 'record',
    test: true,
    graph: 'gate',
    revision: 1,
    kind: 'reading',
    transition: 'GOOD',
    binding: 'meter',
    frame: { live: false, source: 'view', session: 'a', pts_ms: 0, seq: 1, utc_ms: 1, width: 320, height: 180 },
    subject: 'PI-01',
    body: { type: 'analog', valid: true, quality: 'GOOD', point: 'PI-01', calibration: 'r1', unit: 'MPa', value: 0.71 }
  }
  const dark = { ...event, id: 'wrong', frame: { ...event.frame, pts_ms: 500 } }
  const score = evaluate(input, [event, dark]).meters[0]
  expect(score.p95_span_error).toBeCloseTo(0.01, 6)
  expect(score.faults).toEqual([{ id: 'dark', reason: 'FALSE_ACCEPT' }])
  expect(() => evaluate(input, [{ ...event, revision: 2 }])).toThrow(/修订/)
  expect(() => evaluate(input, [{ ...event, frame: { ...event.frame, live: true } }])).toThrow(/实时流/)
})

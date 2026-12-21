import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { FlowRow, ResultEvent } from '../../src/modules/rule-engine-manager-ui/api/instance'

const base = process.env.JETLINKS_VISUAL_URL?.replace(/\/+$/, '')
const operator = process.env.JETLINKS_VISUAL_TOKEN
const reviewer = process.env.JETLINKS_VISUAL_REVIEW_TOKEN
const editor = '/rule-editor/flows'
const sample = (name: string) => JSON.parse(readFileSync(resolve(
  '../jetlinks-community/jetlinks-manager/rule-engine-manager/examples', name + '.json'
), 'utf8'))

test.use({ trace: 'off', screenshot: 'off', video: 'off' })

// Use temporary sessions on a disposable station. Never log the response body or credentials.
async function call(method: string, path: string, data?: unknown, status = 200, session = operator) {
  const response = await fetch(base + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'X-Access-Token': session!, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data)
  })
  expect(response.status, method + ' ' + path.split('?')[0]).toBe(status)
  const body = await response.json().catch(() => null)
  return body?.result ?? body
}

test('隔离站双人发布和停止定时流程，检查冲突、回放、导入与导出', async () => {
  test.skip(process.env.JETLINKS_VISUAL_TEST_WRITES !== '1' || !base || !operator || !reviewer,
    '只在明确启用写入测试的隔离站运行，需两个独立会话')
  test.setTimeout(100000)
  const invalid = await call('POST', editor + '/_preflight', sample('sample-c-unsupported'))
  expect(invalid.valid).toBe(false)
  expect(invalid.errors).toHaveLength(4)
  // These are now supported types. The original fixture is missing four required selections.
  for (const [nodeId, field] of [['s.1', 'watch'], ['f.1', 'func'], ['m.1', 'resource'], ['e.1', 'watch']]) {
    expect(invalid.errors).toContainEqual(expect.objectContaining({ nodeId, field }))
  }

  const input = sample('sample-a-timer')
  expect(input.flows.map((node: { type: string }) => node.type)).toEqual(['tab', 'timer', 'delay'])
  const preview = await call('POST', editor + '/_preflight', input)
  expect(preview.valid).toBe(true)
  const requestId = randomUUID()
  const name = '验收定时器-' + requestId
  const create = { ...input, requestId, name, digest: preview.digest }
  const { id } = await call('POST', editor + '/_import', create)
  expect(id).toMatch(/^vf-[0-9a-f]{32}$/)
  const root = '/rule-engine/instance/' + id
  const get = (path = '') => call('GET', root + path)
  const send = (path: string, data: unknown) => call('POST', root + path, data)
  const command = (row: FlowRow, version = row.modelVersion) => ({
    requestId: randomUUID(), expectedVersion: row.modelVersion, targetVersion: version, controlRev: row.controlRev
  })

  try {
    expect((await call('POST', editor + '/_import', create)).id).toBe(id)
    const url = editor + '?id=' + id
    const draft = await call('GET', url)
    await call('GET', url + '&view=draft', undefined, 403, reviewer)
    const timer = draft.flows.find((node: { type: string }) => node.type === 'timer')
    timer.name = '测试定时器'
    const { rev } = await call('POST', url, draft)
    await call('POST', url, draft, 409)
    const steps = await send('/_simulate', { rev, samples: [{ nodeId: timer.id, timestamp: 1000, value: 1 }] })
    expect(steps).toHaveLength(2)
    expect(steps[1].time - steps[0].time).toBe(2000)
    for (const path of ['/tasks', '/receipts', '/events']) expect(await get(path)).toHaveLength(0)

    const submission = { rev, baseVersion: 0, reason: '仅验证定时与延迟' }
    const { version } = await send('/_submit', submission)
    await call('POST', root + '/_submit', submission, 409)
    const review = { version, approved: true, comment: '确认无业务动作' }
    await call('POST', root + '/_review', review, 403)
    await call('POST', root + '/_review', review, 200, reviewer)
    expect((await send('/_publish', command(await get(), version))).phase).toBe('done')
    expect((await get()).state.value).toBe('disable')
    expect(await get('/tasks')).toHaveLength(0)

    const start = command(await get())
    await call('POST', root + '/_start', start, 403, reviewer)
    const first = await send('/_start', start)
    expect(first.phase).toBe('done')
    expect((await send('/_start', start)).id).toBe(first.id)
    expect(await get('/tasks')).toHaveLength(2)
    await expect.poll(async () => {
      const events: ResultEvent[] = await get('/events')
      return events.some(event => event.nodeId === timer.id && events.some(other =>
        event.nodeId !== other.nodeId && event.summary.times === other.summary.times &&
        event.runId === other.runId && other.timestamp - event.timestamp >= 1850))
    }, { timeout: 25000 }).toBe(true)
    expect(await get('/receipts')).toHaveLength(0)
    const exported = await get('/_export?version=' + version)
    expect(exported.contract).toBe(1)
    expect(JSON.stringify(exported)).not.toContain(id)
    expect((await call('POST', editor + '/_preflight', exported)).valid).toBe(true)
    expect((await send('/_stop', command(await get()))).phase).toBe('done')
    expect(await get('/tasks')).toHaveLength(0)
  } finally {
    // Only the fresh test instance is eligible for cleanup. Keep its approval and control history.
    const row = await get()
    expect(row.name).toBe(name)
    if (row.state.value === 'started') await send('/_stop', command(row))
    const { controlRev, rev } = await get()
    await call('DELETE', root + '?' + new URLSearchParams({ controlRev, rev }))
  }
})

test('无设备样例能在主站手动注入并自动显示换算结果', async ({ page }) => {
  test.skip(process.env.JETLINKS_VISUAL_TEST_WRITES !== '1' || !base || !operator || !reviewer,
    '仅在有规则菜单、启用及诊断权限的隔离站执行')
  test.setTimeout(60000)
  const local = sample('sample-e-local')
  const preview = await call('POST', editor + '/_preflight', local)
  expect(preview.valid).toBe(true)
  const name = '注入验收-' + randomUUID()
  const { id, rev } = await call('POST', editor + '/_import', {
    ...local, name, digest: preview.digest, requestId: randomUUID()
  })
  expect(id).toMatch(/^vf-[0-9a-f]{32}$/)
  const root = '/rule-engine/instance/' + id
  const command = async (action: string, targetVersion: number) => {
    const row: FlowRow = await call('GET', root)
    const result = await call('POST', root + '/_' + action, {
      requestId: randomUUID(), expectedVersion: row.modelVersion, controlRev: row.controlRev, targetVersion
    })
    expect(result.phase).toBe('done')
  }
  try {
    const { version } = await call('POST', root + '/_submit', { rev, baseVersion: 0, reason: '本地换算' })
    await call('POST', root + '/_review', { version, approved: true, comment: '仅注入单次数值' }, 200, reviewer)
    await command('publish', version)
    await command('start', version)
    const draft = await call('GET', editor + '?id=' + id)
    const input = draft.flows.find((node: { type: string }) => node.type === 'inject')
    const path = root + '/nodes/' + input.id + '/_inject?version=' + version
    await call('POST', path, {}, 403, reviewer)
    expect(await call('GET', root + '/events')).toHaveLength(0)
    const origin = new URL(base!).origin
    await page.addInitScript(({ origin, token }) => {
      if (location.origin === origin) localStorage.setItem('X-Access-Token', token)
    }, { origin, token: operator! })
    await page.goto(origin + '/#/iot/rule-engine/Instance')
    const card = page.locator('.jtable-card-item').filter({ hasText: name })
    await card.getByText('版本管理', { exact: true }).click()
    const drawer = page.locator('.ant-drawer-content')
    await drawer.getByRole('tab', { name: '运行诊断' }).click()
    await drawer.getByRole('button', { name: /注\s*入/ }).click()
    const request = page.waitForResponse(response => response.url().endsWith(path))
    await page.locator('.ant-popconfirm-buttons button').last().click()
    expect((await request).status()).toBe(200)
    await expect(drawer.getByText('68', { exact: true }).first()).toBeVisible()
    const events: ResultEvent[] = await call('GET', root + '/events')
    expect(events.filter(event => event.outcome === 'result' && event.summary.value === 68)).toHaveLength(2)
    expect(events.filter(event => event.nodeId === input.id)).toHaveLength(1)
  } finally {
    const row = await call('GET', root)
    expect(row.name).toBe(name)
    if (row.state.value === 'started') await command('stop', row.modelVersion)
    const { controlRev, rev } = await call('GET', root)
    await call('DELETE', root + '?' + new URLSearchParams({ controlRev, rev }))
  }
})

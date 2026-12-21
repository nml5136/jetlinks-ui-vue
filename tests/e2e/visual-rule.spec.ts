import { expect, test, type Page } from '@playwright/test'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

const station = 'http://station.test'
const id = 'vf-' + 'a'.repeat(32)
const manager = resolve('../jetlinks-community/jetlinks-manager/rule-engine-manager')
const dist = resolve(manager, 'ui/dist')
const api = resolve(manager, 'src/main/resources/rule-engine/visual-api')
const tab = { id, type: 'tab', label: '站端验证', disabled: false }

type Node = { id: string; type: string; z?: string; wires?: string[][]; x?: number; y?: number; [key: string]: unknown }
interface Save { rev: string; flows: Node[] }

async function editor(page: Page, editable: boolean, prefix: string, initial: Node[] = [tab], published = false) {
  test.skip(!existsSync(resolve(dist, 'index.html')), '需先构建 rule-engine-manager/ui')
  const path = prefix + '/rule-editor/'
  const requests: string[] = []
  const failures: string[] = []
  const saves: Save[] = []
  const connections: { id: string; label: string; value: string }[] = []
  const asset = (key: string) => readFileSync(resolve(api, key), 'utf8')
  const panels = readdirSync(resolve(api, 'panels')).filter(file => file.endsWith('.html')).map(file => asset('panels/' + file))
  const types = panels.map(html => /registerType\('([^']+)'/.exec(html)![1])
  const settings = {
    ...JSON.parse(asset('settings.json')),
    user: { permissions: editable ? '*' : 'read' },
    visualEditable: editable,
    visualValidate: editable,
    visualConnections: editable,
    visualSources: [{ value: 'motor', label: '电机温度' }],
    visualEvents: [{ value: 'fault', label: '故障等级' }],
    visualAlarms: [{ value: 'heat', label: '温升' }],
    visualAlarmInputs: [{ value: 'heat', label: '温升' }],
    visualNotifications: [{ value: 'shift', label: '值班站内信' }]
  }
  page.on('pageerror', error => failures.push(error.message))
  page.on('websocket', socket => failures.push(socket.url()))
  await page.addInitScript(() => localStorage.setItem('X-Access-Token', 'fixture-token'))
  await page.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    const headers = req.headers()
    if (url.origin !== station || !url.pathname.startsWith(path) || req.url().includes('fixture-token')) {
      failures.push(req.url())
      return route.abort()
    }
    const key = url.pathname.slice(path.length)
    const file = resolve(dist, key)
    if (file.startsWith(dist + '/') && existsSync(file) && statSync(file).isFile()) return route.fulfill({ path: file })
    requests.push(key)
    if (headers['x-access-token'] !== 'fixture-token') failures.push('missing session on ' + key)
    if (key === 'settings') return route.fulfill({ json: settings })
    if (key === 'connections/' + 'd'.repeat(32) + '/columns') {
      return route.fulfill({ json: { result: { table: 'measures', columns: [
        { name: 'sensor', type: 'text', primary: true }, { name: 'temp', type: 'integer', primary: false },
        { name: 'first_seen', type: 'bigint', primary: false }
      ] } } })
    }
    if (key === 'connections' && req.method() === 'POST') {
      const connection = req.postDataJSON()
      const id = 'd'.repeat(32)
      const option = { id, label: connection.name, value: '@httpclient:' + id }
      connections.push(option)
      return route.fulfill({ json: { result: option } })
    }
    if (key.startsWith('resources/')) {
      const kind = key.slice('resources/'.length)
      const parent = url.searchParams.get('parent') || ''
      const selected = url.searchParams.get('id')
      const lookup: Record<string, string[][]> = {
        db: [['rule_flow_data', '本站数据库', '@db:rule_flow_data'], ['d'.repeat(32), '工厂测量表', '@db:' + 'd'.repeat(32)]],
        products: [['p', '试验电机', 'p']],
        devices: parent === 'p' ? [['m1', '电机一', '@d:p:m1'], ['m2', '电机二', '@d:p:m2']] : [],
        properties: parent === 'p:m1' ? [['temp', '温度', '@p:p:m1:temp:-']]
          : parent === 'p:m2' ? [['speed', '转速', '@p:p:m2:speed:-']] : [],
        alarms: [['high', '温升告警', '@a:high']],
        'alarm-inputs': [['high', '温升告警', '@a:high']],
        notifiers: [['web', '值班室', 'web']],
        templates: parent === 'web' ? [['heat', '高温模板', '@t:web:heat']] : [],
        'template-variables': parent === 'web:heat' ? [['temperature', '温度', 'temperature']] : [],
        plugin: [['demo', '转换器', '@plugin:demo']],
        'plugin-parameters': parent === 'demo' ? [['offset', '修正值', 'offset']] : [],
        rabbit: [['events', '设备消息', '@rabbit:events']],
        recipients: [['operator', '值班人员', '@n:operator']],
        commands: parent === 'p:m1:read' ? [['temp', '温度', '@m:p:m1:read:temp']]
          : parent === 'p:m2:read' ? [['temp', '温度', '@m:p:m2:read:temp']]
          : parent === 'p:m2:invoke' ? [['reset', '重置', '@m:p:m2:invoke:reset']] : [],
        channels: [['bus', '现场通道', 'bus']],
        collectors: parent === 'bus' ? [['meter', '采集器', 'meter']] : [],
        points: parent === 'bus:meter' ? [['t1', '温度点', '@point:bus:meter:t1'], ['t2', '湿度点', '@point:bus:meter:t2']] : []
      }
      const options = kind === 'httpclient' ? connections :
        (lookup[kind] || []).map(([id, label, value]) => ({ id, label, value }))
      return route.fulfill({ json: options.filter(o => !selected || o.id === selected) })
    }
    if (key === 'nodes') {
      if (headers.accept.includes('text/html')) {
        const html = panels.map(panel => '<!-- --- [red-module:node-red] --- -->\n' + panel).join('\n')
        return route.fulfill({ contentType: 'text/html', body: html })
      }
      return route.fulfill({ json: types.map(type => ({
        id: 'node-red/' + type, name: type, types: [type], enabled: true, module: 'node-red', version: '1.0.0'
      })) })
    }
    if (key === 'flows') {
      if (url.searchParams.get('id') !== id) failures.push('missing flow id')
      if (published && url.searchParams.get('view') !== 'published') failures.push('requested draft while viewing published flow')
      if (req.method() === 'GET') return route.fulfill({ json: { rev: 'original', flows: initial } })
      if (headers['node-red-deployment-type'] !== 'draft') failures.push('unexpected deployment type')
      saves.push(req.postDataJSON())
      if (saves.length === 1) return route.fulfill({ json: { rev: 'saved' } })
      return route.fulfill({ status: 409, json: { status: 409, message: '修订冲突' } })
    }
    const resource = key === 'nodes/messages' ? 'messages' : key === 'locales/jetlinks' ? 'locales/node-red' : key
    if (existsSync(resolve(api, resource + '.json'))) return route.fulfill({ json: JSON.parse(asset(resource + '.json')) })
    failures.push(key)
    return route.fulfill({ status: 404 })
  })
  await page.goto(station + path + 'index.html' + (published ? '?view=published' : '') + '#flow/' + id)
  await expect(page.locator('.station-mode')).toBeVisible()
  return { requests, failures, saves }
}

const chart = '#red-ui-workspace-chart'
const nodes = 'g.red-ui-flow-node'
const saveButton = '#red-ui-header-button-deploy'

const pick = (page: Page, key: string) => page.locator('select[data-resource="' + key + '"]')

async function typeCode(page: Page, field: string, value: string) {
  const box = page.locator('#station-editor-' + field)
  await expect(box).toBeVisible()
  await box.click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText(value)
}

test('函数保留旧表达式，切换脚本后可编辑并保存多个输出', async ({ page }) => {
  const { failures, saves } = await editor(page, true, '/api', [tab,
    { id: 'fn', type: 'function', z: id, name: '脚本换算', func: 'value * 2', x: 240, y: 90, wires: [[]] }
  ])
  await page.locator(nodes).filter({ hasText: '脚本换算' }).dblclick()
  const mode = page.locator('#node-input-mode')
  await expect(mode).toHaveValue('expression')
  await mode.selectOption('script')
  await page.locator('#node-input-outputs').fill('2')
  const script = 'handler.onMessage(function(msg) { return [null, {value:msg.data.value * 3}]; });'
  await typeCode(page, 'func', script)
  await mode.selectOption('expression')
  await mode.selectOption('script')
  await expect(page.locator('#node-input-outputs')).toHaveValue('2')
  await page.locator('#node-dialog-ok').click()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  expect(saves[0].flows.find(n => n.id === 'fn')).toMatchObject({ mode: 'script', func: script, wires: [[], []] })
  expect(failures).toEqual([])
})

test('数据库从连接读取主键和列，批量保留指定列，自定义 SQL 独立保存', async ({ page }) => {
  const ref = '@db:' + 'd'.repeat(32)
  const { failures, saves } = await editor(page, true, '/api', [tab,
    { id: 'batch', type: 'rdb-operation', z: id, name: '批量写入', x: 175, y: 110, operation: 'insert', wires: [[]] },
    { id: 'sql', type: 'rdb-operation', z: id, name: '参数查询', x: 365, y: 110, resource: ref, operation: 'sql', wires: [[]] }
  ])
  await page.locator(nodes).filter({ hasText: '批量写入' }).dblclick()
  await page.locator('#node-input-operation').selectOption('batch')
  await pick(page, 'db').selectOption('d'.repeat(32))
  await expect(page.locator('#station-db-hint')).toContainText('public.measures')
  await expect(page.locator('[data-column=sensor]')).toBeDisabled()
  await page.locator('[data-column=first_seen]').click()
  await page.locator('#node-input-buffer').fill('5')
  await page.locator('#node-dialog-ok').click()
  await page.locator(nodes).filter({ hasText: '参数查询' }).dblclick()
  const sql = 'SELECT temp AS value FROM this WHERE sensor = :deviceId'
  await typeCode(page, 'sql', sql)
  await page.locator('#node-dialog-ok').click()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  expect(saves[0].flows.find(n => n.id === 'batch')).toMatchObject({
    resource: ref, operation: 'batch', buffer: '5', ignoreUpdateColumns: 'first_seen'
  })
  expect(saves[0].flows.find(n => n.id === 'sql')).toMatchObject({ resource: ref, operation: 'sql', sql })
  expect(failures).toEqual([])
})

test('空站点默认显示整套节点，并提供调度配置与节点帮助', async ({ page }) => {
  const { failures, requests } = await editor(page, true, '/api')
  const items = page.locator('[data-palette-type]')
  await expect(items).toHaveCount(48)
  expect(await items.evaluateAll(list => list.filter(n => !n.getClientRects().length ||
    !(window as any).RED.nodes.getNodeHelp(n.getAttribute('data-palette-type'))).map(n => n.textContent))).toEqual([])
  for (const type of ['schedule-rule', 'websocket-client', 'websocket-listener']) {
    expect(await page.evaluate(t => (window as any).RED.nodes.getType(t).category, type)).toBe('config')
  }
  expect(requests.filter(key => key.startsWith('resources/'))).toEqual([])
  expect(failures).toEqual([])
})

test('级联选择产品、设备、属性、告警及模板，父级变更后清空原引用', async ({ page }) => {
  const initial = [tab,
    { id: 'sensor', type: 'device-property', z: id, name: '读取电机', source: '@p:p:m1:temp:-', x: 144, y: 90, wires: [['notify']] },
    { id: 'notify', type: 'notify', z: id, name: '值班告警', channel: '@n:operator', x: 396, y: 90, wires: [] },
    { id: 'alarm', type: 'alarm-state', z: id, name: '状态来源', state: 'record', alarm: '@s:high:p:m1', x: 148, y: 236, wires: [[]] }
  ]
  const { failures, saves } = await editor(page, true, '/api', initial)
  const sensor = page.locator(nodes).filter({ hasText: '读取电机' })
  await sensor.dblclick()
  await expect(pick(page, 'properties')).toHaveValue('temp')
  await pick(page, 'devices').selectOption('m2')
  await expect(page.locator('#node-input-source')).toHaveValue('')
  await expect(pick(page, 'properties').locator('[value="temp"]')).toHaveCount(0)
  await pick(page, 'properties').selectOption('speed')
  await page.locator('#node-dialog-ok').click()
  await sensor.dblclick()
  await expect(pick(page, 'properties')).toHaveValue('speed')
  await page.locator('#node-dialog-cancel').click()
  await page.locator(nodes).filter({ hasText: '状态来源' }).dblclick()
  await expect(pick(page, 'alarm-inputs')).toHaveValue('high')
  await pick(page, 'devices').selectOption('m2')
  await pick(page, 'alarm-inputs').selectOption('high')
  await expect(page.locator('#node-input-alarm')).toHaveValue('@s:high:p:m2')
  await page.locator('#node-dialog-ok').click()
  await page.locator(nodes).filter({ hasText: '值班告警' }).dblclick()
  await expect(pick(page, 'recipients')).toHaveValue('operator')
  await pick(page, 'mode').selectOption('template')
  await pick(page, 'notifiers').selectOption('web')
  await pick(page, 'templates').selectOption('heat')
  await page.locator('#station-parameter-temperature').fill('{{value}}')
  await page.locator('#node-dialog-ok').click()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  const saved = saves[0].flows
  expect(saved.find(n => n.id === 'sensor')?.source).toBe('@p:p:m2:speed:-')
  expect(saved.find(n => n.id === 'alarm')?.alarm).toBe('@s:high:p:m2')
  expect(saved.find(n => n.id === 'notify')?.channel).toBe('@t:web:heat')
  expect(saved.find(n => n.id === 'notify')?.variables).toBe('{"temperature":"{{value}}"}')
  expect(failures).toEqual([])
})

test('设备操作和采集方式切换后使用新选择及正确输入端口', async ({ page }) => {
  const { failures, saves } = await editor(page, true, '', [tab,
    { id: 'point', type: 'point-collect', z: id, name: '现场读数', inputs: 1, operation: 'read', resource: '@point:bus:meter:t1', x: 160, y: 90, wires: [['command']] },
    { id: 'command', type: 'device-message-sender', z: id, name: '属性读取', operation: 'read', resource: '@m:p:m1:read:temp', x: 435, y: 90, wires: [[]] }
  ])
  await page.locator(nodes).filter({ hasText: '现场读数' }).dblclick()
  await expect(pick(page, 'points')).toHaveValue('t1')
  await page.locator('#node-input-operation').selectOption('subscribe')
  await page.locator('#node-dialog-ok').click()
  await page.locator(nodes).filter({ hasText: '属性读取' }).dblclick()
  await expect(pick(page, 'commands')).toHaveValue('temp')
  await page.locator('#node-input-operation').selectOption('invoke')
  await expect(page.locator('#node-input-resource')).toHaveValue('')
  await pick(page, 'products').selectOption('p')
  await pick(page, 'devices').selectOption('m2')
  await pick(page, 'commands').selectOption('reset')
  await page.locator('#node-input-payload').fill('{}')
  await page.locator('#node-dialog-ok').click()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  const saved = saves[0].flows
  expect(saved.find(n => n.id === 'command')).toMatchObject({ operation: 'invoke', resource: '@m:p:m2:invoke:reset' })
  expect(saved.find(n => n.id === 'point')).toMatchObject({ inputs: 0, operation: 'subscribe' })
  expect(failures).toEqual([])
})

test('同一产品的多个设备和同一采集器的多个点位保存后能回显', async ({ page }) => {
  const { failures, saves } = await editor(page, true, '', [tab,
    { id: 'point', type: 'point-collect', z: id, name: '多点读取', operation: 'read', resource: '@point:bus:meter:t1', x: 140, y: 110, wires: [['cmd']] },
    { id: 'cmd', type: 'device-message-sender', z: id, name: '批量获取', operation: 'read', resource: '@m:p:m1:read:temp', x: 410, y: 110, wires: [[]] }
  ])
  await page.locator(nodes).filter({ hasText: '多点读取' }).dblclick()
  await expect(pick(page, 'points')).toHaveValue('t1')
  await page.locator('#station-add-point').click()
  await pick(page, 'points').selectOption('t2')
  await page.locator('#node-dialog-ok').click()
  await page.locator(nodes).filter({ hasText: '批量获取' }).dblclick()
  await expect(pick(page, 'commands')).toHaveValue('temp')
  await page.locator('#station-add-device').click()
  await pick(page, 'devices').selectOption('m2')
  await pick(page, 'commands').selectOption('temp')
  await page.locator('#node-input-stateOperator').selectOption('ignoreOffline')
  await page.locator('#node-input-concurrency').fill('2')
  await page.locator('#node-dialog-ok').click()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  expect(saves[0].flows.find(n => n.id === 'point')).toMatchObject({ resource: '@point:bus:meter:t2', pointIds: ['t1'] })
  expect(saves[0].flows.find(n => n.id === 'cmd')).toMatchObject({
    resource: '@m:p:m2:read:temp', deviceIds: ['m1'], stateOperator: 'ignoreOffline', concurrency: '2'
  })
  await page.locator(nodes).filter({ hasText: '批量获取' }).dblclick()
  await expect(page.locator('#station-device-set')).toContainText('m1')
  await expect(pick(page, 'devices')).toHaveValue('m2')
  expect(failures).toEqual([])
})

test('插件描述和交换机路由只保存业务参数', async ({ page }) => {
  const { failures, saves } = await editor(page, true, '', [tab,
    { id: 'convert', type: 'plugin', z: id, name: '插件处理', resource: '@plugin:demo', options: '{}', x: 140, y: 90, wires: [['out']] },
    { id: 'out', type: 'rabbitmq-producer', z: id, name: '转发消息', resource: '@rabbit:events', queue: '', x: 405, y: 90, wires: [] }
  ])
  await page.locator(nodes).filter({ hasText: '插件处理' }).dblclick()
  await page.locator('#station-parameter-offset').fill('2')
  await page.locator('#node-dialog-ok').click()
  await page.locator(nodes).filter({ hasText: '转发消息' }).dblclick()
  await page.locator('#node-input-exchange').fill('amq.topic')
  await expect(page.locator('#node-input-queue')).toBeHidden()
  await page.locator('#node-input-routingKey').fill('site.motor')
  await page.locator('#node-input-persistent').check()
  await page.locator('#node-input-send').selectOption('template')
  await page.locator('#node-input-body').fill('v={{value}}')
  await page.locator('#node-dialog-ok').click()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  expect(saves[0].flows.find(n => n.id === 'convert')?.options).toBe('{"offset":"2"}')
  expect(saves[0].flows.find(n => n.id === 'out')).toMatchObject({
    exchange: 'amq.topic', routingKey: 'site.motor', persistent: true, body: 'v={{value}}'
  })
  expect(failures).toEqual([])
})

test('编辑旧草稿会恢复被省略的默认字段，保留主动清空的触发值', async ({ page }) => {
  const { failures, saves } = await editor(page, true, '', [tab,
    { id: 'fn', type: 'function', z: id, name: '换算温度', func: 'value * 2', x: 160, y: 90, wires: [['trigger']] },
    { id: 'trigger', type: 'trigger', z: id, name: '延后', first: '', seconds: '2', x: 380, y: 90, wires: [['log']] },
    { id: 'log', type: 'debug', z: id, name: '调试消息', x: 580, y: 90, wires: [] }
  ])
  for (const [label, field] of [['换算温度', 'target'], ['延后', 'first'], ['调试消息', 'field']]) {
    await page.locator(nodes).filter({ hasText: label }).dblclick()
    await expect(page.locator('#node-input-' + field)).toHaveValue(field === 'first' ? '' : 'value')
    await page.locator('#node-dialog-ok').click()
  }
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  expect(saves[0].flows.find(n => n.id === 'trigger')).toMatchObject({ first: '', last: '0' })
  expect(failures).toEqual([])
})

test('连接在节点内创建，凭证、地址均不写入流程', async ({ page }) => {
  const { failures, saves } = await editor(page, true, '/api', [tab,
    { id: 'request', type: 'http request', z: id, name: '新建请求', x: 250, y: 125, path: '/ping', method: 'GET', wires: [[]] }
  ])
  await page.locator(nodes).filter({ hasText: '新建请求' }).dblclick()
  await page.getByRole('button', { name: '新增 HTTP 连接' }).click()
  for (const [key, value] of Object.entries({ name: '服务一', host: 'station.invalid', username: 'test-user', password: 'mock-password' })) {
    await page.locator('#station-connection-' + key).fill(value)
  }
  await page.getByRole('button', { name: '保存连接' }).click()
  await expect(pick(page, 'httpclient')).toHaveValue('d'.repeat(32))
  await expect(page.locator('#station-connection-password')).toHaveValue('')
  await page.locator('#node-input-method').selectOption('POST')
  await page.locator('#node-input-authType').selectOption('oauth2')
  await page.locator('#node-input-tokenPath').fill('/token')
  await page.locator('#node-input-headers').fill('{"X-Source":"{{deviceId}}"}')
  await page.locator('#node-input-send').selectOption('template')
  await page.locator('#node-input-body').fill('{"temperature":"{{value}}"}')
  await page.locator('#node-input-ret').selectOption('obj')
  await page.locator('#node-dialog-ok').click()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  expect(saves[0].flows.find(n => n.id === 'request')?.resource).toBe('@httpclient:' + 'd'.repeat(32))
  expect(saves[0].flows.find(n => n.id === 'request')).toMatchObject({
    method: 'POST', authType: 'oauth2', tokenPath: '/token', ret: 'obj', send: 'template',
    body: '{"temperature":"{{value}}"}', headers: '{"X-Source":"{{deviceId}}"}'
  })
  expect(JSON.stringify(saves)).not.toMatch(/station\.invalid|test-user|mock-password/)
  expect(failures).toEqual([])
})

async function drag(page: Page, type: string, x: number, y: number) {
  const item = page.locator('[data-palette-type="' + type + '"]')
  await item.hover({ position: { x: 30, y: 12 } })
  const graph = (await page.locator(chart).boundingBox())!
  await page.mouse.down()
  await page.mouse.move(graph.x + x, graph.y + y, { steps: 18 })
  await page.mouse.up()
}

test('离线画布拖拽、连线、保存草稿，冲突保留编辑内容', async ({ page }) => {
  const { saves, failures, requests } = await editor(page, true, '/api')
  await drag(page, 'timer', 170, 190)
  await expect(page.locator(nodes)).toHaveCount(1)
  await drag(page, 'visual-trace', 460, 190)
  await expect(page.locator(nodes)).toHaveCount(2)
  const port = async (index: number, side: string) => {
    const box = (await page.locator(nodes).nth(index).locator('.red-ui-flow-port-' + side + ' .red-ui-flow-port').first().boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const from = await port(0, 'output')
  const to = await port(1, 'input')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 20 })
  await page.mouse.up()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  await expect(page.locator('.station-mode')).toHaveText('草稿')
  expect(saves[0].rev).toBe('original')
  const [, timer, trace] = saves[0].flows
  expect(timer).toMatchObject({ z: id, type: 'timer', wires: [[trace.id]] })
  expect(trace).toMatchObject({ z: id, type: 'visual-trace' })
  await drag(page, 'timer', 340, 320)
  await expect(page.locator(nodes)).toHaveCount(3)
  await page.locator(saveButton).click()
  await expect(page.getByText(/草稿已被其他人更新/)).toBeVisible()
  await expect(page.locator('.station-mode')).toContainText('未保存')
  await expect(page.locator(nodes)).toHaveCount(3)
  expect(saves).toHaveLength(2)
  expect(saves[1].rev).toBe('saved')
  expect(requests.filter(key => key === 'nodes')).toHaveLength(2)
  expect(failures).toEqual([])
})

test('拖拽刷新侧栏后，延迟定位可以跳过尚未渲染或已移除的行', async ({ page }) => {
  const { failures } = await editor(page, true, '/api')
  await page.evaluate(async () => {
    const $ = (window as any).jQuery
    const list = $('<div>').appendTo(document.body).treeList({})
    // Deferred reveal may run between creating the item and attaching its label.
    list.treeList('reveal', { id: 'pending', treeList: {} })
    list.treeList('data', [{ id: 'first', label: '旧节点' }])
    const first = list.treeList('data')[0]
    await new Promise<void>(resolve => {
      list.treeList('show', first, resolve)
      first.treeList.remove()
    })
    list.treeList('data', [{ id: 'second', label: '新节点' }])
    list.treeList('reveal', 'second')
    list.remove()
  })
  expect(failures).toEqual([])
})

test('画布不开放上游的文件导入和原图导出，统一使用站端入口', async ({ page }) => {
  const { saves, failures } = await editor(page, true, '', [
    tab, { id: 'out', type: 'visual-trace', z: id, wires: [], x: 220, y: 100 }
  ])
  await expect(page.locator(nodes)).toHaveCount(1)
  await page.keyboard.press('Control+i')
  await expect(page.getByText(/请从规则编排列表导入/)).toBeVisible()
  await page.keyboard.press('Control+e')
  await expect(page.getByText(/请从版本管理导出/)).toBeVisible()
  const cancelled = await page.evaluate(() => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['[]'], 'flow.json', { type: 'application/json' }))
    const drop = new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true })
    return !document.querySelector('#red-ui-workspace-chart')!.dispatchEvent(drop)
  })
  expect(cancelled).toBe(true)
  await expect(page.locator('#red-ui-drop-target, #red-ui-clipboard-dialog')).toHaveCount(0)
  expect(saves).toHaveLength(0)
  expect(failures).toEqual([])
})

test('只读画布仅展示已发布图，不显示保存和校验按钮', async ({ page }) => {
  const { saves, failures } = await editor(page, false, '', [
    tab, { id: 'out', name: '远端跟踪', type: 'visual-trace', z: id, wires: [], x: 2200, y: 100 }
  ])
  await expect(page.locator('.station-mode')).toHaveText('已发布 · 只读')
  await expect(page.locator(nodes)).toHaveCount(1)
  await expect(page.locator(saveButton)).toHaveCount(0)
  await expect(page.locator('#station-validate')).toHaveCount(0)
  await expect(page.locator('#red-ui-workspace')).toHaveAttribute('inert', '')
  await expect(page.locator('#red-ui-header-button-sidemenu')).toBeHidden()
  const link = page.locator('.station-outline button').filter({ hasText: '远端跟踪' })
  await link.click()
  await expect(link).toHaveAttribute('aria-current', 'true')
  await expect(page.locator(nodes)).toBeInViewport()
  await expect(page.locator('#red-ui-sidebar')).toContainText('远端跟踪')
  await expect(page.locator('.red-ui-help-info-property-row').first()).toBeVisible()
  await page.keyboard.press('Delete')
  await expect(page.locator(nodes)).toHaveCount(1)
  expect(saves).toHaveLength(0)
  expect(failures).toEqual([])
})

test('编辑者可另开已发布画布，快捷键也不能覆盖草稿', async ({ page }) => {
  const { saves, failures } = await editor(page, true, '/api', [
    tab, { id: 'clock', type: 'timer', cron: '0/10 * * * * ?', z: id, x: 150, y: 100, wires: [[]] }
  ], true)
  await expect(page.locator('.station-mode')).toHaveText('已发布 · 只读')
  await expect(page.locator(nodes)).toHaveCount(1)
  await expect(page.locator(saveButton)).toHaveCount(0)
  await page.keyboard.press('Control+s')
  await expect(page.locator('#red-ui-workspace')).toHaveAttribute('inert', '')
  expect(saves).toHaveLength(0)
  expect(failures).toEqual([])
})

test('新增条件保留原有分支的连线和其他出口', async ({ page }) => {
  const { saves, failures } = await editor(page, true, '', [
    tab,
    { id: 'source', type: 'timer', z: id, x: 110, y: 100, cron: '0/10 * * * * ?', wires: [['branch']] },
    { id: 'branch', type: 'switch', z: id, x: 320, y: 100, property: 'times',
      outputs: 2, checkall: 'false', rules: [{ t: 'gte', vt: 'num', v: '80' }, { t: 'else' }],
      wires: [['hot'], ['cold']] },
    { id: 'hot', type: 'visual-trace', z: id, x: 560, y: 70, wires: [] },
    { id: 'cold', type: 'visual-trace', z: id, x: 560, y: 170, wires: [] }
  ])
  await page.locator(nodes).nth(1).dblclick()
  await page.locator('#station-add-rule').click()
  const middle = page.locator('.station-branches').nth(1)
  await middle.locator('.op').selectOption('gte')
  await middle.locator('.value').fill('70')
  await page.locator('#node-input-checkall').selectOption('true')
  await page.locator('#node-dialog-ok').click()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  expect(saves[0].flows.find(node => node.id === 'branch')).toMatchObject({
    outputs: 3, checkall: 'true', wires: [['hot'], [], ['cold']],
    rules: [{ t: 'gte', v: '80' }, { t: 'gte', v: '70' }, { t: 'else' }]
  })
  expect(failures).toEqual([])
})

test('温升样例可重新编辑，网关前缀下只保存本站告警和通知别名', async ({ page }) => {
  const example = JSON.parse(readFileSync(resolve(manager, 'examples/sample-b-temperature-alarm.json'), 'utf8'))
  const initial = example.flows.map((node: Node) => node.type === 'tab' ? tab : { ...node, z: id })
  const { saves, failures } = await editor(page, true, '/api', initial)
  await expect(page.locator(nodes)).toHaveCount(5)
  for (const type of ['device-event', 'device-state', 'alarm-state', 'data-mapping', 'device-info', 'alarm', 'notify']) {
    await expect(page.locator(`[data-palette-type="${type}"]`)).toHaveCount(1)
  }
  await page.locator(nodes).filter({ hasText: '温升告警' }).dblclick()
  await expect(page.locator('#node-input-alarm')).toHaveValue('heat')
  await expect(page.locator('#node-input-mode')).toHaveValue('trigger')
  await page.locator('#node-input-name').fill('温升触发')
  await page.locator('#node-dialog-ok').click()
  await page.locator(nodes).filter({ hasText: '首次告警通知' }).dblclick()
  await expect(page.locator('#node-input-channel')).toHaveValue('shift')
  await expect(page.locator('#node-input-notifierId')).toHaveCount(0)
  await page.locator('#node-dialog-ok').click()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  const saved = saves[0].flows
  expect(saved.find(node => node.id === 'hot')).toMatchObject({
    name: '温升触发', alarm: 'heat', mode: 'trigger', wires: [['send']]
  })
  expect(saved.find(node => node.id === 'window')?.wires).toEqual([['hot'], ['cool']])
  expect(saved.find(node => node.id === 'send')?.channel).toBe('shift')
  expect(JSON.stringify(saved)).not.toMatch(/notifierId|templateId|_actionId/)
  expect(failures).toEqual([])
})

test('资源已撤销时保留原别名，只有主动选择才改变目标', async ({ page }) => {
  const { saves, failures } = await editor(page, true, '', [
    tab, { id: 'source', type: 'device-property', z: id, source: 'old-motor', x: 160, y: 100, wires: [[]] }
  ])
  await page.locator(nodes).first().dblclick()
  const selector = page.locator('#node-input-source')
  await expect(selector).toHaveValue('old-motor', { timeout: 1500 })
  await expect(selector.locator('option:checked')).toContainText('不可用')
  await page.locator('#node-input-name').fill('泵温')
  await page.locator('#node-dialog-ok').click()
  await page.locator(saveButton).click()
  await expect.poll(() => saves.length).toBe(1)
  expect(saves[0].flows.find(node => node.id === 'source')?.source).toBe('old-motor')
  expect(failures).toEqual([])
})

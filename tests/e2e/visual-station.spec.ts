import { expect, test } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

// Opt in only on an isolated test station with a published flow.
// The session stays in this browser context. Never attach request headers, query strings or traces.
const base = process.env.JETLINKS_VISUAL_URL
const id = process.env.JETLINKS_VISUAL_ID
const session = process.env.JETLINKS_VISUAL_TOKEN

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' })

test('独立包冷加载已发布画布，资源、节点帮助均可离线使用', async ({ page, context }, info) => {
  test.skip(!base || !id || !session, '请配置隔离站点、已发布流程和临时会话')
  const root = new URL(base!.replace(/\/+$/, '') + '/rule-editor/')
  const dir = resolve('../jetlinks-community/jetlinks-manager/rule-engine-manager/src/main/resources/rule-engine/visual-api/panels')
  const types = readdirSync(dir).filter(file => file.endsWith('.html'))
    .map(file => /registerType\('([^']+)'/.exec(readFileSync(resolve(dir, file), 'utf8'))![1]).sort()
  expect(id).toMatch(/^vf-[0-9a-f]{32}$/)
  const failures: string[] = []
  const network: { path: string; status: number; mime: string }[] = []
  context.on('page', () => failures.push('Unexpected popup'))
  page.on('websocket', () => failures.push('Unexpected WebSocket'))
  page.on('pageerror', error => failures.push(error.name))
  await context.route('**/*', route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname) ||
        req.method() !== 'GET' || url.href.includes(session!)) {
      failures.push('Unexpected request or URL credential')
      return route.abort()
    }
    return route.continue()
  })
  page.on('response', response => {
    const path = new URL(response.url()).pathname.slice(root.pathname.length)
    const mime = response.headers()['content-type']?.split(';')[0] || ''
    network.push({ path, status: response.status(), mime })
    const expected = path.endsWith('.js') ? /^(application|text)\/(javascript|ecmascript)$/
      : path.endsWith('.css') ? /^text\/css$/
      : path.endsWith('.d.ts') ? /^text\/plain$/
      : path.endsWith('.svg') ? /^image\/svg\+xml$/
      : path.endsWith('.woff2') ? /^font\/woff2$/
      : path.endsWith('.html') ? /^text\/html$/
      : path === 'nodes' ? /^(application\/json|text\/html)$/
      : /^(application\/json|image\/(png|x-icon|vnd.microsoft.icon))$/
    if (!response.ok() || !expected.test(mime)) failures.push(path)
  })
  await page.addInitScript(({ origin, value }) => {
    if (location.origin === origin) localStorage.setItem('X-Access-Token', value)
  }, { origin: root.origin, value: session! })
  await page.goto(root.href + 'index.html?view=published#flow/' + id)
  await expect(page.locator('.station-mode')).toContainText('只读')
  await expect(page.locator('g.red-ui-flow-node').first()).toBeVisible()
  await expect(page.locator('#red-ui-header-button-deploy')).toHaveCount(0)
  const missing = await page.evaluate(expected => {
    const editor = (window as any).RED.nodes
    return expected.filter(type => !editor.getType(type) || !editor.getNodeHelp(type)?.trim())
  }, types)
  await page.waitForLoadState('networkidle')
  await info.attach('resources.json', {
    body: JSON.stringify({ prefix: root.pathname, network, types, missing }, null, 2),
    contentType: 'application/json'
  })
  expect(missing).toEqual([])
  expect(network.map(item => item.path)).toEqual(expect.arrayContaining([
    'vendor/vendor.js', 'red/red.min.js', 'red/style.min.css', 'red/main.js',
    'vendor/jquery/css/base/jquery-ui.min.css', 'vendor/font-awesome/css/font-awesome.min.css',
    'vendor/monaco/monaco-bootstrap.js', 'vendor/monaco/style.css', 'types/node-red/function.d.ts',
    'settings', 'nodes', 'flows'
  ]))
  expect(network.filter(item => item.path === 'nodes').map(item => item.mime))
    .toEqual(expect.arrayContaining(['application/json', 'text/html']))
  expect(failures).toEqual([])
})

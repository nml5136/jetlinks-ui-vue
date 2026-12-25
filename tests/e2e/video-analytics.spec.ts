import { expect, test } from '@playwright/test'
import { createServer, request } from 'node:http'
import { createReadStream, existsSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const sections = {
  resources: '视频资源管理', live: '实时分析与算法调试', tasks: '分析任务管理', algorithms: '算法管理',
  models: '模型管理', meters: '仪表识别与标定', events: '分析事件记录', monitor: '推理服务监控',
}
const root = { code: 'video-analytics', id: 'video-analytics', name: '视频智能分析', url: '/video-analytics',
  icon: 'icon-shipinwangguan', options: { show: true }, children: Object.entries(sections).map(([section, name]) => ({
    code: 'video-analytics-' + section, id: 'video-analytics-' + section, name, url: '/video-analytics/' + section,
    options: { show: true, meta: { componentCode: 'VideoWorkbench', section } },
  })) }
const media = resolve('../jetlinks-community/jetlinks-manager/media-manager/ui/dist')
const worker = Number(process.env.AIS_TEST_WORKBENCH_PORT || 0)

test('独立视频智能分析菜单、子页跳转和样本调试', async ({ page }) => {
  test.skip(!existsSync('dist/index.html') || !existsSync(resolve(media, 'index.html')), '请先构建主界面和视频界面')
  test.setTimeout(110000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  const server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://localhost').pathname
    if (worker && path.startsWith('/video-ai/')) {
      const upstream = request({ host: '127.0.0.1', port: worker, path: req.url, method: req.method, headers: req.headers },
        reply => { res.writeHead(reply.statusCode!, reply.headers); reply.pipe(res) })
      res.on('close', () => upstream.destroy())
      upstream.on('error', () => res.destroy())
      req.pipe(upstream)
      return
    }
    const base = path.startsWith('/media-ui/') ? media : resolve('dist')
    const file = resolve(base, path === '/' ? 'index.html' : path.replace(/^\/(media-ui\/)?/, ''))
    if (file.startsWith(base + sep) && existsSync(file) && /\.[a-z0-9]+$/i.test(file)) {
      const type: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }
      res.setHeader('Content-Type', type[file.split('.').pop()!] || 'application/octet-stream')
      createReadStream(file).pipe(res)
      return
    }
    const api: Record<string, unknown> = {
      '/user/detail': { id: 'test', name: 'Test' },
      '/system/config/scopes': [{ scope: 'front', properties: { title: 'Station', logo: '/logo.png' } }],
      '/menu/user-own/tree': [root],
      '/authorize/me': { permissions: [{ id: 'video-binding', actions: ['query', 'play', 'save'] }] },
      '/media/bindings': worker ? [] : [{ deviceId: 'camera-test', version: 7, sourceId: 'test',
        enabled: true, checkedAt: Date.now(), state: 'healthy' }],
      '/media/analytics/camera-test/plan': { enabled: false },
      '/video-ai/inputs': { ref: 'test-lease' },
      '/video-ai/catalog': { algorithms: [], presets: [], models: [], rtsp: true },
      '/video-ai/health': { active: 0, node: 'test', providers: [], gpu: [], started: Date.now() },
    }
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ status: 200, success: true, result: api[path] ?? [] }))
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port
  try {
    await page.addInitScript(host => {
      if (location.origin === host) localStorage.setItem('X-Access-Token', 'workbench-test-only')
    }, origin)
    await page.routeWebSocket('**/*', () => {})
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    await page.goto(origin + '/#/video-analytics/live')
    const frame = page.frameLocator('iframe.video-workbench')
    await expect(frame.getByRole('heading', { name: sections.live })).toBeVisible()
    await expect(page.getByText('视频智能分析', { exact: true }).first()).toBeVisible()
    if (worker) {
      for (const name of ['人员区域入侵', '指针压力表', '数字显示仪']) {
        await frame.locator('.samples button').filter({ hasText: name }).click()
        await expect(frame.locator('.fact').first()).toBeVisible({ timeout: 30000 })
        if (name === '人员区域入侵') await expect(frame.locator('.surface .tag').first()).toBeVisible()
        else {
          await expect(frame.locator('.fact').nth(1)).toBeVisible({ timeout: 10000 })
          await expect(frame.locator('.fact').first()).toContainText('GOOD')
          await expect(frame.locator('.fact').nth(1)).toContainText('GOOD')
          await expect(frame.locator('.fact').first()).toContainText(name === '指针压力表' ? 'kg/cm²' : '0 V')
        }
        await frame.getByRole('button', { name: '停止测试' }).click()
        await frame.locator('.ant-modal-close').click()
        await expect(frame.locator('.surface')).toHaveCount(0)
      }
      const address = process.env.AIS_TEST_RTSP
      if (address) {
        await frame.getByPlaceholder('rtsp://', { exact: false }).fill(address)
        await frame.getByRole('button', { name: '拉流调试' }).click()
        await expect(frame.getByText('实时画面')).toBeVisible({ timeout: 15000 })
        const surface = frame.locator('.surface')
        const box = (await surface.boundingBox())!
        for (const [u, v] of [[.01,.01],[.99,.01],[.99,.99],[.01,.99]]) {
          await surface.click({ position: { x: Math.floor(box.width*u), y: Math.floor(box.height*v) } })
        }
        await expect(surface.locator('polygon')).toBeVisible()
        await frame.getByRole('button', { name: '开始测试', exact: true }).click()
        await expect(surface.locator('.tag').first()).toBeVisible({ timeout: 25000 })
        await expect(frame.locator('.fact').first()).toContainText('触发', { timeout: 12000 })
        await frame.getByRole('button', { name: '停止测试' }).click()
        await frame.locator('.ant-modal-close').click()
      }
    } else {
      // A lease is used for trial inference. Bound video must go through the existing player.
      const [preview] = await Promise.all([
        page.waitForRequest(r => new URL(r.url()).pathname.endsWith('/live.mp4')),
        frame.getByRole('button', { name: '拉流调试' }).click(),
      ])
      expect(new URL(preview.url()).pathname).toEqual('/media/bindings/camera-test/live.mp4')
      expect(preview.headers()['x-access-token']).toBe('workbench-test-only')
      await frame.locator('.ant-modal-close').click()
    }
    for (const [section, title] of Object.entries(sections)) {
      await page.goto(origin + '/#/video-analytics/' + section)
      await expect(frame.getByRole('heading', { name: title }).first()).toBeVisible()
      if (section === 'resources') {
        await frame.getByRole('button', { name: sections.live }).click()
        await expect(frame.getByRole('heading', { name: sections.live })).toBeVisible()
      }
      if (worker && section === 'algorithms') await expect(frame.locator('tbody tr')).toHaveCount(9)
      if (worker && section === 'models') await expect(frame.getByText('文件校验通过').first()).toBeVisible()
      if (worker && section === 'events') {
        await expect(frame.getByText('没有符合条件的事件')).toBeVisible()
        await frame.getByText('试运行', { exact: true }).click()
        await expect(frame.locator('tbody')).toContainText('kg/cm²')
        await expect(frame.locator('tbody')).toContainText('0 V')
      }
    }
    await expect(frame.getByText(/服务在线/)).toBeVisible()
    await page.goto('about:blank')
    expect(errors).toEqual([])
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

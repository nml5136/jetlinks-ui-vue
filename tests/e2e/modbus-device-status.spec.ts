import { expect, test } from '@playwright/test'
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import menus from '../../src/modules/device-manager-ui/baseMenu.json'

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } })

test('设备列表显示 Modbus 通信异常、断线和恢复', async ({ page }) => {
  test.skip(!existsSync('dist/index.html'), '需先构建主界面')
  let state = 'online'
  const errors: Error[] = []
  const requests: string[][] = []
  page.on('pageerror', error => errors.push(error))
  await page.addInitScript(() => {
    localStorage.setItem('X-Access-Token', 'test-only')
    localStorage.setItem('Accept-Language', 'zh')
  })
  await page.routeWebSocket('**/*', () => {})
  await page.route('**/*', async route => {
    const request = route.request()
    const { origin, pathname } = new URL(request.url())
    if (origin !== 'http://station.test') return route.abort()
    const file = resolve('dist', pathname === '/' ? 'index.html' : pathname.slice(1))
    if (existsSync(file) && statSync(file).isFile()) return route.fulfill({ path: file })
    const results: Record<string, unknown> = {
      '/user/detail': { id: 'test', name: 'Test' },
      '/system/config/scopes': [{ scope: 'front', properties: { title: 'Station', logo: '/logo.png' } }],
      '/menu/user-own/tree': menus,
      '/authorize/me': { permissions: [{ id: 'device-instance', actions: ['query'] }, { id: 'modbus-channel', actions: ['query'] }] },
      '/device-instance/_query': { total: 1, pageIndex: 0, pageSize: 12, data: [{
        id: 'meter', name: 'Modbus 测试设备', productName: '测试产品',
        deviceType: { value: 'device', text: '设备' }, state: { value: 'offline', text: '离线' }
      }] }
    }
    if (pathname === '/modbus/device-health/_query') {
      requests.push(request.postDataJSON())
      results[pathname] = [{ deviceId: 'meter', state, error: state === 'communicationError' ? '从站异常' : null }]
    }
    return route.fulfill({ json: { status: 200, success: true, result: results[pathname] ?? [] } })
  })
  await page.goto('http://station.test/#/iot/device/Instance')
  await expect(page.getByText('Modbus 测试设备')).toBeVisible()
  await expect(page.getByText('在线', { exact: true })).toBeVisible()
  state = 'communicationError'
  await expect(page.getByText('通信异常', { exact: true })).toBeVisible({ timeout: 8000 })
  state = 'offline'
  await expect(page.getByText('离线', { exact: true })).toBeVisible({ timeout: 8000 })
  state = 'online'
  await expect(page.getByText('在线', { exact: true })).toBeVisible({ timeout: 8000 })
  await page.locator('.anticon-unordered-list').click()
  await expect(page.getByText('在线', { exact: true })).toBeVisible()
  state = 'communicationError'
  await expect(page.getByText('通信异常', { exact: true })).toBeVisible({ timeout: 8000 })
  expect(requests.every(ids => ids.length === 1 && ids[0] === 'meter')).toBeTruthy()
  expect(errors).toEqual([])
})

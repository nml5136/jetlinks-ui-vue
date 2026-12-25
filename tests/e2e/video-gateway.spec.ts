import { expect, test } from '@playwright/test'
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import menus from '../../src/modules/device-manager-ui/baseMenu.json'

const station = 'http://station.test'
const list = station + '/#/iot/link/accessConfig'
const media = resolve('../jetlinks-community/jetlinks-manager/media-manager/ui/dist')
const providers = [
  { id: 'gb28181-2016', name: '国标 GB/T 28181' },
  { id: 'onvif', name: 'ONVIF 视频接入' }
]

// Run against the server build and its same-origin media bundle, without a station database.
for (const provider of providers) {
  test(`设备接入网关新增 ${provider.name}`, async ({ page }) => {
    test.skip(!existsSync('dist/index.html') || !existsSync(resolve(media, 'index.html')), '需先构建主界面和视频接入页面')
    const writes: { method: string; path: string; data: Record<string, unknown> }[] = []
    const errors: Error[] = []
    page.on('pageerror', error => errors.push(error))
    await page.addInitScript(() => localStorage.setItem('X-Access-Token', 'test-only'))
    await page.routeWebSocket('**/*', () => {})
    await page.route('**/*', async route => {
      const req = route.request()
      const { origin, pathname } = new URL(req.url())
      if (origin !== station) return route.abort()
      const file = pathname.startsWith('/media-ui/')
        ? resolve(media, pathname.slice('/media-ui/'.length))
        : resolve('dist', pathname === '/' ? 'index.html' : pathname.slice(1))
      if (existsSync(file) && statSync(file).isFile()) return route.fulfill({ path: file })
      const results: Record<string, unknown> = {
        '/user/detail': { id: 'test', name: 'Test' },
        '/system/config/scopes': [{ scope: 'front', properties: { title: 'Station', logo: '/logo.png' } }],
        '/menu/user-own/tree': menus,
        '/authorize/me': { permissions: [{ id: 'device-gateway', actions: ['query', 'save'] }] },
        '/gateway/device/providers': providers.map(item => ({ ...item, channel: item.id })),
        '/gateway/device/detail/_query': { total: 0, data: [] }
      }
      if (pathname === '/media/gateways' || pathname === '/gateway/device') {
        writes.push({ method: req.method(), path: pathname, data: req.postDataJSON() })
        if (provider.id === 'onvif' && writes.length === 1) {
          return route.fulfill({ status: 409, json: { status: 409, message: '网关 ID 已被使用' } })
        }
        results[pathname] = { ...req.postDataJSON(), version: '1' }
      }
      return route.fulfill({ json: { status: 200, success: true, result: results[pathname] ?? [] } })
    })
    await page.goto(list)
    await page.getByRole('button', { name: /新\s*增/ }).first().click()
    await page.locator('.provider').filter({ hasText: provider.name }).getByRole('button').click()
    const form = page.frameLocator('iframe[title="' + provider.name + '"]')
    const fill = (placeholder: string, value: string) => form.getByPlaceholder(placeholder, { exact: true }).fill(value)
    const save = form.getByRole('button', { name: '保存网关' })
    await fill('字母、数字、下划线或连字符', 'east')
    await fill('请输入网关名称', '东门')
    if (provider.id === 'gb28181-2016') {
      await save.click()
      await expect(form.getByText('请输入 20 位国标平台编号')).toBeVisible()
      await fill('20 位数字', '34020000002000000001')
      await fill('设备注册时使用的 SIP 域', '3402000000')
      await fill('本站监听 IPv4', '0.0.0.0')
      await fill('设备可访问的信令 IPv4', '10.0.0.1')
      await fill('设备可访问的 RTP 接收 IPv4', '10.0.0.2')
      expect(writes).toHaveLength(0)
    } else {
      await expect(form.getByText('设备发现网卡')).toBeVisible()
      await save.click()
      await expect(form.getByText('网关 ID 已被使用')).toBeVisible()
      await expect(form.getByPlaceholder('请输入网关名称')).toHaveValue('东门')
      await fill('字母、数字、下划线或连字符', 'east-2')
    }
    await save.click()
    await expect(page).toHaveURL(list)
    expect(writes).toHaveLength(provider.id === 'onvif' ? 2 : 1)
    for (const write of writes) {
      expect(write).toMatchObject({ method: 'POST', path: '/media/gateways',
        data: { provider: provider.id, name: '东门', refreshSeconds: 120, devices: [] } })
    }
    expect(errors).toEqual([])
  })
}

import { defineConfig } from '@playwright/test'

// Opt-in regression suite. Self-contained tests use their own mock origin.
// The station tests read their URL and authorization only from the test environment.
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['visual-*.spec.ts', 'modbus-device-status.spec.ts', 'video-gateway.spec.ts'],
  workers: 2,
  timeout: 65000,
  use: {
    browserName: 'chromium',
    channel: process.env.JETLINKS_BROWSER_CHANNEL || undefined,
    locale: 'zh-CN',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'off',
    video: 'off'
  }
})

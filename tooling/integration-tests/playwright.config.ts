import { defineConfig } from 'playwright/test'

export default defineConfig({
  testDir: 'journeys',
  fullyParallel: true,
  workers: 3,
  forbidOnly: true,
  retries: 0,
  timeout: 35000,
  expect: { timeout: 6500 },
  outputDir: '../../.ci-evidence/frontend/playwright',
  reporter: [['list'], ['json', { outputFile: '../../.ci-evidence/frontend/playwright.json' }]],
  use: { browserName: 'chromium', actionTimeout: 6500, locale: 'en-US', timezoneId: 'UTC', viewport: { width: 1440, height: 1000 } },
  projects: [
    ...['webapp', 'webadmin', 'cross-app'].map(name => ({ name, testMatch: `**/${name}/*.spec.ts` })),
    { name: 'visual', testDir: 'visual', testMatch: '**/*.spec.ts' },
  ],
})

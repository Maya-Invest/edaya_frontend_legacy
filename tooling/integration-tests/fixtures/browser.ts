import type { Page } from 'playwright/test'
import process from 'node:process'
import { test as base, expect } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { scenarioNetwork } from './network'

interface Sites { id: string, admin: string, staff: string, api: string }
interface Status { issues: string[], calls: string[], mailbox: string }
async function control(method: string, id = '', data?: object) {
  const response = await fetch(`${process.env.EDAYA_CONTROL}/${id}`, {
    method,
    headers: { authorization: process.env.EDAYA_CONTROL_KEY! },
    body: JSON.stringify(data),
  })
  if (!response.ok)
    throw new Error('Fixture controller unavailable')
  return response.json()
}

export interface Scenario extends Sites {
  inspect: () => Promise<Status>
  failNext: (operation: string, status: number) => Promise<void>
  open: (language?: 'en' | 'fr') => Promise<Page>
}

export const scenarioDate = new Date('2026-12-13T12:00:00Z')

export const test = base.extend<{ seed: 'empty' | 'staff' | 'settings' | 'mfa' | 'invited' | 'schools' | 'email-only' | 'discovery-error' | 'offline' | 'claims', scenario: Scenario }>({
  seed: ['empty', { option: true }],
  scenario: async ({ browser, seed }, use) => {
    const sites: Sites = await control('POST', '', { seed })
    const origins = [sites.api, sites.staff, sites.admin]
    const network = await scenarioNetwork(origins)
    const errors: string[] = []
    const pages: Page[] = []
    try {
      await use({
        ...sites,
        inspect: () => control('GET', sites.id),
        failNext: (operation, status) => control('PUT', sites.id, { operation, fault: { status } }),
        async open(language = 'en') {
          const context = await browser.newContext({ proxy: network.proxy, timezoneId: 'UTC', locale: 'en-US', serviceWorkers: 'block', viewport: { width: 1440, height: 1000 } })
          context.on('request', (request) => {
            const { origin, protocol } = new URL(request.url())
            if ((protocol === 'http:' || protocol === 'https:') && !origins.includes(origin))
              errors.push(`Unexpected network origin ${origin}`)
          })
          context.on('page', (tab) => {
            tab.on('pageerror', error => errors.push(`${error.name + (error.message === 'Failed to fetch' ? ' (fetch)' : '')} on ${new URL(tab.url()).pathname}`))
          })
          const page = await context.newPage()
          pages.push(page)
          await page.clock.setFixedTime(scenarioDate)
          await page.addInitScript((locale) => {
            localStorage.setItem('edaya-admin-locale', locale)
            localStorage.setItem('lang', locale)
          }, language)
          return page
        },
      })
    }
    finally {
      try {
        await Promise.all(pages.map(page => page.context().close()))
      }
      finally {
        network.close()
      }
      const status: Status = await control('DELETE', sites.id)
      if (status.issues.length)
        console.error(status.calls.join(' | '))
      expect([...errors, ...status.issues]).toEqual([])
    }
  },
})

export async function authenticate(page: Page, email = 'admin@edaya.test') {
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByTestId('auth-test-reveal').click()
  await page.getByTestId('auth-test-entered').waitFor()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
}

export async function operator(s: Scenario, path = '/tenants', email?: string) {
  const page = await s.open()
  await page.goto(s.admin + path)
  await authenticate(page, email)
  await expect(page).toHaveURL(s.admin + path)
  return page
}
export async function invite(admin: Page) {
  await admin.getByRole('button', { name: 'Invite by email' }).click()
  await admin.getByLabel('Recipient email').fill('invited-school-owner@edaya.test')
  await admin.getByRole('button', { name: 'Send email', exact: true }).click()
  await expect(admin.getByRole('dialog')).toBeHidden()
}
export { expect }

export async function owner(scenario: Scenario) {
  const page = await scenario.open()
  await page.goto(`${scenario.staff}/login`)
  await page.locator('[data-testid="auth-identifier"]:visible').fill('invited-school-owner@edaya.test')
  await page.locator('[data-testid="auth-submit"]:visible').click()
  await page.getByTestId('auth-test-reveal').click()
  await page.getByTestId('auth-test-entered').waitFor()
  await page.locator('[data-testid="auth-submit"]:visible').click()
  await expect(page.getByTestId('academic-year-trigger')).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.locator('#school-health-title')).toBeVisible()
  checkpoint('staff-dashboard')
  return page
}

export async function provision(scenario: Scenario, checkResume = false, bootstrapRetry = false) {
  const { mailbox } = await scenario.inspect()
  expect(Boolean(mailbox)).toBe(true)
  const page = await scenario.open()
  await page.goto(`${scenario.staff}/invite/school-creation/link#token=${encodeURIComponent(mailbox)}`)
  await page.getByRole('checkbox').first().check()
  await page.getByRole('button', { name: /create account and accept|créer.*compte.*accepter/i }).click()
  if (checkResume) {
    await expect(page.locator('#onboarding-school-name')).toBeVisible()
    await page.goto(`${scenario.staff}/dashboard`)
    await expect(page).toHaveURL(/\/onboarding/)
    await expect(page.locator('#onboarding-school-name')).toBeVisible()
    checkpoint('onboarding-resumed')
  }
  await page.locator('#onboarding-school-name').fill('Invited browser school')
  await page.locator('#onboarding-school-city').fill('Abidjan')
  await page.locator('#onboarding-finance-currency').fill('XOF')
  await page.locator('#onboarding-finance-currency').blur()
  const next = page.locator('footer').getByRole('button', { name: /^(Continue|Continuer)$/ })
  await next.click()
  const label = page.locator('label').filter({ hasText: /Collège|Middle school/ })
  if (!await label.getByRole('checkbox').isChecked())
    await label.click()
  await page.locator('.divide-y > div').first().getByRole('button').nth(1).click()
  await next.click()
  await expect(page).toHaveURL(/step=3/)
  await next.click()
  if (bootstrapRetry)
    await scenario.failNext('GET /core/authorization/effective-grants', 500)
  await page.getByRole('button', { name: /create your school|créer votre école/i }).click()
  if (bootstrapRetry) {
    await page.locator('footer').getByRole('button', { name: /retry opening workspace/i }).click()
    await expect(page.getByRole('button', { name: /open dashboard/i })).toBeEnabled()
    expect((await scenario.inspect()).calls.filter(call => call.endsWith('/onboarding/provision'))).toHaveLength(1)
    checkpoint('bootstrap-recovered')
  }
  await page.getByRole('button', { name: /open dashboard|ouvrir le tableau de bord/i }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByTestId('academic-year-trigger')).toBeVisible()
  checkpoint('school-provisioned')
  return page
}

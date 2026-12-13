import type { Browser } from 'playwright'
import assert from 'node:assert/strict'

/** Run outside measured samples. The large fixture has 500 teachers, including Teacher 499. */
export async function verifyLargeDirectory(browser: Browser, base: string, api: string) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 } })
  try {
    await fetch(api + '/__perf', { method: 'POST', body: '100' })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    await page.addInitScript(() => {
      sessionStorage.setItem('edaya:auth-gate', '1')
      localStorage.setItem('lang', 'en')
    })
    const endpoint = api + '/core/directory/teachers'
    const reads: URLSearchParams[] = []
    const cancelled: string[] = []
    page.on('request', (request) => {
      if (request.method() === 'GET' && request.url().startsWith(endpoint))
        reads.push(new URL(request.url()).searchParams)
    })
    page.on('requestfailed', (request) => {
      if (request.url().startsWith(endpoint))
        cancelled.push(new URL(request.url()).searchParams.get('q') ?? '')
    })
    await page.goto(base + '/school/teachers')
    const rows = page.locator('tr[data-entity-id]')
    await rows.nth(49).waitFor()
    assert.equal(reads.length, 1)
    await page.getByTestId('list-load-more-sentinel').scrollIntoViewIfNeeded()
    await rows.nth(99).waitFor()
    assert.equal(reads.at(-1)?.get('offset'), '50')
    await page.getByTestId('list-sort').first().click()
    await page.waitForURL(url => url.searchParams.get('sort') === 'name')
    await page.waitForLoadState('networkidle')
    assert.equal(reads.at(-1)?.get('sort'), 'name')
    const input = page.getByTestId('list-search').first()
    await input.fill('Teacher 48')
    const pending = page.waitForRequest(request => request.url().startsWith(endpoint) && new URL(request.url()).searchParams.get('q') === 'Teacher 48')
    await input.press('Enter')
    await pending
    await input.fill('Teacher 499')
    await input.press('Enter')
    const result = page.locator('tr[data-entity-id="benchmark-499"]')
    await result.waitFor()
    await page.waitForLoadState('networkidle')
    assert.equal(await rows.count(), 1)
    assert(cancelled.includes('Teacher 48'), 'Superseded reads must reach the transport abort signal')
    const beforeDrawer = reads.length
    await result.locator('.ui-record-target').first().click()
    await page.waitForURL(url => url.pathname.includes('/benchmark-499'))
    await page.waitForLoadState('networkidle')
    await page.goBack()
    await page.waitForURL(url => url.pathname === '/school/teachers')
    await result.waitFor()
    await page.waitForLoadState('networkidle')
    assert.equal(reads.length, beforeDrawer, 'Drawer history must preserve the directory')
    await input.fill('')
    await page.waitForURL(url => !url.searchParams.has('q'))
    await rows.nth(49).waitFor()
    await page.getByTestId('collection-menu').click()
    const download = page.waitForEvent('download', { timeout: 60000 })
    await page.getByRole('menu').getByText('Export', { exact: true }).click()
    const file = await download
    const csv = await Bun.file(await file.path()).text()
    assert.equal(csv.trim().split(/\r?\n/).length, 501)
    assert(csv.includes('Teacher 499'))
    console.log('Large teacher directory passed pagination, sorting, cancellation, drawer history, clear and complete CSV export')
  }
  finally {
    await context.close()
  }
}

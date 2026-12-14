import type { Page } from 'playwright/test'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { expect, test } from '../fixtures/browser'
import reviewed from './reviewed.json' with { type: 'json' }

export const viewports = [
  { width: 1440, height: 1000 },
  { width: 820, height: 1180 },
  { width: 390, height: 844 },
]
const digest = (image: Uint8Array) => createHash('sha256').update(image).digest('hex')

export async function compare(page: Page, name: string) {
  const baseline = process.env.EDAYA_VISUAL_BASELINE
  const file = `${name}.png`
  const path = baseline && resolve(baseline, file)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const image = await page.screenshot({ animations: 'disabled', caret: 'hide' })
  if (process.env.EDAYA_CAPTURE_REFERENCE === '1') {
    if (process.env.CI || !process.env.EDAYA_BROWSER_BUILD || !path || !baseline)
      throw new Error('Capture requires explicit local reference builds')
    mkdirSync(baseline, { recursive: true })
    writeFileSync(path, image, { flag: 'wx' })
    test.info().annotations.push({ type: 'capture', description: name })
    return
  }
  const expected = path ? digest(readFileSync(path)) : (reviewed as Record<string, string>)[file]
  if (!expected)
    throw new Error(`No approved reference for ${name}`)
  if (digest(image) !== expected)
    await test.info().attach(name, { contentType: 'image/png', body: image })
  expect.soft(digest(image), name).toBe(expected)
  test.info().annotations.push({ type: 'comparison', description: name })
}

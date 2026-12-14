import { test } from 'playwright/test'

/** Record only static labels after the associated assertions have passed. */
export function checkpoint(name: string) {
  test.info().annotations.push({ type: 'checkpoint', description: name })
}

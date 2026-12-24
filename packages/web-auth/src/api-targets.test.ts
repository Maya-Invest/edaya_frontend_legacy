import { expect, it } from 'bun:test'
import { configuredApi } from './api-targets'

it('uses the configured API on entry and reload, removing old selections only', () => {
  for (const url of ['https://api.edayaplus.com', 'https://staging.api.edayaplus.com', 'http://localhost:9999', 'http://127.0.0.1:14986']) {
    const stored = new Map([['edaya:api-target', 'rust'], ['edaya:production-invitation-backend', '1'], ['locale', 'en']])
    const storage = () => ({ removeItem: (key: string) => stored.delete(key) })
    expect(configuredApi(`${url}/`, storage)).toBe(url)
    expect([...stored.entries()]).toEqual([['locale', 'en']])
    expect(configuredApi(url, storage)).toBe(url)
    expect(configuredApi(url, () => {
      throw new Error('storage blocked')
    })).toBe(url)
  }
})

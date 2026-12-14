import { expect, test } from 'bun:test'
import { createConnection } from 'node:net'
import { scenarioNetwork } from '../fixtures/network'

test('only explicit loopback origins can bypass the scenario proxy', async () => {
  for (const origin of ['*', 'http://example.org', 'http://127.0.0.1', 'http://127.0.0.1:1234/path', 'http://127.0.0.1:1234,*'])
    await expect(scenarioNetwork([origin])).rejects.toThrow()
})

test('the fallback listener closes connections without serving a response', async () => {
  const origins = ['http://127.0.0.1:4101', 'http://127.0.0.1:4102', 'http://127.0.0.1:4103']
  const network = await scenarioNetwork(origins)
  try {
    expect(network.proxy.bypass.split(',')).toEqual(['<-loopback>', ...origins])
    const { hostname, port } = new URL(network.proxy.server)
    expect(hostname).toBe('127.0.0.1')
    await new Promise<void>((resolve, reject) => {
      const socket = createConnection(Number(port), hostname)
      socket.once('error', reject)
      socket.once('data', () => reject(new Error('Unexpected proxy response')))
      socket.once('close', () => resolve())
    })
  }
  finally {
    network.close()
  }
})

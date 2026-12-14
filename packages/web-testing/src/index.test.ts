import { expect, test } from 'bun:test'
import { deferred, fakePort, fixture, recordingTransport, testClock } from './index'

test('typed sessions and permissions do not leak across stores', () => {
  const session = fixture({ actor: 'staff', permissions: ['read'] })
  session().permissions.push('write')
  expect(session().permissions).toEqual(['read'])
  const clock = testClock(0)
  clock.advance(4)
  expect(clock.now()).toBe(4)
  expect(clock.id()).not.toEqual(clock.id())
})
test('recorders surface unexpected calls and defer responses', async () => {
  const result = deferred<number>()
  const port = fakePort<{ get: () => Promise<number>, save: () => void }>({ get: () => result.promise })
  expect(() => port.save()).toThrow('Unexpected')
  const transport = recordingTransport([port.get()])
  const value = transport.request('GET', '/test')
  result.resolve(7)
  expect(await value).toBe(7)
  await expect(transport.request('GET', '/missing')).rejects.toThrow('Unexpected')
})

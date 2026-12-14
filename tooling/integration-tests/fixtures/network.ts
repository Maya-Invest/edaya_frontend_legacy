import { once } from 'node:events'
import { createServer } from 'node:net'

// Playwright request routing turns off Chromium's HTTP cache. Let only the
// scenario's origins connect directly. Every other connection ends locally.
export async function scenarioNetwork(origins: string[]) {
  for (const origin of origins) {
    const url = new URL(origin)
    if (url.origin !== origin || url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port)
      throw new Error('Expected a scenario loopback origin')
  }
  const reject = createServer(socket => socket.destroy())
  reject.listen(0, '127.0.0.1')
  await once(reject, 'listening')
  const address = reject.address()
  if (!address || typeof address === 'string')
    throw new Error('Expected a loopback listener')
  return {
    proxy: { server: `http://127.0.0.1:${address.port}`, bypass: ['<-loopback>', ...origins].join(',') },
    close() { reject.close() },
  }
}

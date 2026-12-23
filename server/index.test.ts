// Starts the real server and checks that malformed addresses get a 400 and do not stop it.
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { request } from 'node:http'
import { createServer, type AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

let server: ChildProcess
let port: number

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address() as AddressInfo
  probe.close()
  await once(probe, 'close')
  return port
}

/** Sends the path exactly as written (fetch would normalise or reject it) and returns the status. */
function status(path: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, agent: false }, (res) => {
      res.resume()
      res.on('end', () => resolve(res.statusCode))
    })
      .on('error', reject)
      .end()
  })
}

before(async () => {
  port = await freePort()
  server = spawn(process.execPath, [fileURLToPath(new URL('./index.ts', import.meta.url))], {
    env: { ...process.env, PORT: String(port), MEALIE_URL: 'http://127.0.0.1:1', MEALIE_API_TOKEN: 'test' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  // The first output is the "listening" line; an early exit means the server failed to start.
  await Promise.race([
    once(server.stdout!, 'data'),
    once(server, 'exit').then(() => Promise.reject(new Error('Server did not start'))),
  ])
})

after(() => {
  server.kill()
})

for (const path of ['/%', '/assets/%E0%A4%A', '//']) {
  test(`${path} gets a 400 and the server keeps running`, async () => {
    assert.equal(await status(path), 400)
    assert.equal(await status('/healthz'), 200)
  })
}

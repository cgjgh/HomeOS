import * as http from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { checkServicesHealth, probeServiceUrl } from '@main/services/healthChecker'
import type { ServicesConfig } from '@shared/servicesSchemas'

describe('healthChecker', () => {
  const servers: http.Server[] = []

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise<void>((resolve) => {
            server.close(() => resolve())
          })
      )
    )
  })

  it('probes reachable HTTP server (including 405 HEAD -> GET fallback) and detects offline port', async () => {
    const server = http.createServer((req, res) => {
      if (req.method === 'HEAD') {
        res.writeHead(405)
        res.end()
        return
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end('ok')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    servers.push(server)
    const addr = server.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0

    const online = await probeServiceUrl(`http://127.0.0.1:${port}/health`)
    expect(online.status).toBe('online')
    expect(online.statusCode).toBe(200)
    expect(typeof online.latencyMs).toBe('number')

    // Closed port should report offline
    const deadServer = http.createServer()
    await new Promise<void>((resolve) => deadServer.listen(0, '127.0.0.1', () => resolve()))
    const deadAddr = deadServer.address()
    const deadPort = typeof deadAddr === 'object' && deadAddr ? deadAddr.port : 0
    await new Promise<void>((resolve) => deadServer.close(() => resolve()))

    const offline = await probeServiceUrl(`http://127.0.0.1:${deadPort}/`, { timeoutMs: 500 })
    expect(offline.status).toBe('offline')

    const config: ServicesConfig = {
      groups: [
        {
          id: 'g1',
          name: 'G1',
          icon: 'mdi:folder',
          services: [
            {
              id: 'svc-up',
              name: 'Up',
              url: `http://127.0.0.1:${port}/`,
              icon: 'mdi:check',
              description: '',
              pinned: false,
              zoomFactor: 1,
              refreshIntervalSec: 0
            },
            {
              id: 'svc-down',
              name: 'Down',
              url: `http://127.0.0.1:${deadPort}/`,
              icon: 'mdi:close',
              description: '',
              pinned: false,
              zoomFactor: 1,
              refreshIntervalSec: 0
            }
          ]
        }
      ]
    }
    const map = await checkServicesHealth(config, { timeoutMs: 500 })
    expect(map['svc-up'].status).toBe('online')
    expect(map['svc-down'].status).toBe('offline')
  })
})

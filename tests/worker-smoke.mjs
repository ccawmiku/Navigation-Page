import { assertion, withAccess } from './access-fixture.mjs'
import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { Miniflare, Response } from 'miniflare'

const bundlePath = fileURLToPath(new URL('../.cloudflare/output/v0/workers/default/bundle/index.js', import.meta.url))

test('Home Nav keeps Access and revision checks with SQLite DO storage', async () => {
  try {
    await access(bundlePath)
  } catch {
    throw new Error(`Missing Worker build artifact at ${bundlePath}. Run "npm run build" before "npm run test:worker".`)
  }
  const bundle = await readFile(bundlePath, 'utf8')
  const origin = 'https://home-nav.test'
  const mf = new Miniflare({ logRequests: false, workers: [{
    config: {
      name: 'home-nav',
      compatibilityDate: '2026-10-27',
      compatibilityFlags: ['nodejs_compat'],
      manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: bundle } } },
      env: {
        DASHBOARD_STORE: { type: 'durable-object', worker: 'home-nav', exportName: 'DashboardStore' },
      },
      exports: { DashboardStore: { type: 'durable-object', storage: 'sqlite' } },
    },
    dev: { outboundService: { type: 'fetcher', handler: withAccess(() => Response.error()) } },
  }] })
  const call = (path, { token, method = 'GET', data } = {}) => mf.dispatchFetch(origin + path, {
    method,
    headers: { Origin: origin, ...(token ? { 'Cf-Access-Jwt-Assertion': token } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) },
    body: data && JSON.stringify(data),
  })
  try {
    assert.equal((await call('/api/dashboard')).status, 401)
    const token = await assertion()
    const initial = await (await call('/api/dashboard', { token })).json()
    assert.equal(initial.revision, 0)
    const saved = { dashboard: initial.dashboard, revision: 0 }
    const contenders = await Promise.all(Array.from({ length: 2 }, () =>
      call('/api/dashboard', { token, method: 'PUT', data: saved })
    ))
    assert.deepEqual(contenders.map(response => response.status).sort(), [200, 409])
    assert.equal((await (await call('/api/dashboard', { token })).json()).revision, 1)
    assert.equal((await call('/api/dashboard')).status, 401)
  } finally {
    await mf.dispose()
  }
})

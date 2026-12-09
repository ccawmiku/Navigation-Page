import { env } from 'cloudflare:workers'
import { emptyDashboard, validateDashboard, websiteUrl, withQuotaSection } from '../shared/dashboard'
import { authenticated } from './access'
import { accountUsage } from './account-usage'
export { DashboardStore } from './dashboard-store'

const json = (data: unknown, status = 200, headers: HeadersInit = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
const dashboardStore = () => env.DASHBOARD_STORE.getByName('personal-dashboard')
async function body(request: Request, limit = 1500000): Promise<unknown> {
  if (!request.headers.get('Content-Type')?.includes('application/json')) throw new Error('请求格式无效')
  const reader = request.body?.getReader()
  if (!reader) throw new Error('请求为空')
  let size = 0; const chunks: Uint8Array[] = []
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > limit) { await reader.cancel(); throw new Error('请求过大') }; chunks.push(value) }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  try {
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new Error('请求格式无效')
  }
}
async function handle(request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
  if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('Origin') !== url.origin) return json({ error: '请求来源无效' }, 403)
  if (url.pathname === '/api/bootstrap' && request.method === 'GET') return json({ authenticated: await authenticated(request) })
  if (!await authenticated(request)) return json({ error: '请先登录' }, 401)
  if (url.pathname === '/api/account-usage' && request.method === 'GET') return json(await accountUsage(env, url.searchParams.get('refresh') === '1'))
  if (url.pathname === '/api/dashboard' && request.method === 'GET') {
    const row = await dashboardStore().readDashboard()
    return json({ dashboard: withQuotaSection(row ? validateDashboard(JSON.parse(row.data)) : emptyDashboard()), revision: row?.revision || 0 })
  }
  if (url.pathname === '/api/dashboard' && request.method === 'PUT') {
    const input = await body(request) as { dashboard: unknown; revision: number }
    const dashboard = validateDashboard(input.dashboard)
    if (!Number.isInteger(input.revision) || input.revision < 0) throw new Error('无效的版本号')
    const revision = await dashboardStore().saveDashboard(JSON.stringify(dashboard), input.revision)
    if (revision === null) return json({ error: '其他设备已修改配置，请重新加载后再编辑' }, 409)
    return json({ revision })
  }
  if (url.pathname === '/api/metadata' && request.method === 'POST') {
    const input = await body(request, 3000) as { url: string }
    const target = new URL(websiteUrl(input.url))
    // Private services are discovered on the user's machine during import. Workers cannot reach a home LAN.
    if (target.protocol !== 'https:' || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(target.hostname) || /(?:^|\.)(?:localhost|local|internal|home|lan)$/i.test(target.hostname) || target.port && target.port !== '443') return json({ name: target.host, icon: '', local: true })
    let name = target.host; let icon = target.origin + '/favicon.ico'
    try {
      const response = await fetch(target.href, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { Accept: 'text/html' } })
      if (response.ok && response.headers.get('Content-Type')?.includes('text/html')) {
        const reader = response.body?.getReader(); let html = ''
        if (reader) { const decoder = new TextDecoder(); let size = 0; while (size < 131072) { const result = await reader.read(); if (result.done) break; size += result.value.length; html += decoder.decode(result.value, { stream: true }) }; await reader.cancel() }
        name = html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1]?.trim().slice(0, 80) || name
        const links = html.match(/<link\b[^>]{1,1000}>/gi) || []
        const link = links.find(v => /rel\s*=\s*["'][^"']*\bicon\b/i.test(v))?.match(/href\s*=\s*["']([^"']+)["']/i)?.[1]
        if (link) { const parsed = new URL(link, target); if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) icon = parsed.href }
      }
    } catch { /* A missing favicon or unreachable site should never block adding a shortcut. */ }
    return json({ name, icon })
  }
  return json({ error: '未找到接口' }, 404)
}
export default {
  async fetch(request: Request): Promise<Response> {
    try {
      const response = await handle(request)
      const secured = new Response(response.body, response)
      secured.headers.set('X-Content-Type-Options', 'nosniff')
      secured.headers.set('Referrer-Policy', 'no-referrer')
      secured.headers.set('X-Frame-Options', 'DENY')
      secured.headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: http:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
      return secured
    } catch (error) {
      if (error instanceof Error && !('cause' in error) && /无效|名称|网址|图标|布局|密码|请求|最多|配置|栏目/.test(error.message)) return json({ error: error.message }, 400)
      console.error(JSON.stringify({ event: 'request_failed', path: new URL(request.url).pathname }))
      return json({ error: '暂时无法处理，请重试' }, 500)
    }
  },
} satisfies ExportedHandler

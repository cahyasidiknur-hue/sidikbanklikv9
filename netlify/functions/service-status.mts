import type { Config } from '@netlify/functions'

function getGoogleScriptUrl(): string {
  return String(process.env.GOOGLE_SCRIPT_URL || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/^GOOGLE_SCRIPT_URL\s*=\s*/i, '')
    .trim()
}

function validUrl(value: string): boolean {
  return /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(?:\?.*)?$/.test(value)
}

function normalizeServiceCode(value: unknown): string {
  const v = String(value ?? '').replace(/\u00a0/g, ' ').trim().toUpperCase()
  const compact = v.replace(/[\s_-]+/g, '')
  if (compact === 'BIFAST' || compact === 'BIFASTTRANSFER') return 'BI_FAST'
  if (compact === 'INTERBANK' || compact === 'ANTARBANK') return 'INTERBANK'
  if (compact === 'VIRTUALACCOUNT' || compact === 'VA') return 'VIRTUAL_ACCOUNT'
  if (compact === 'EWALLET') return 'EWALLET'
  return v.replace(/[-\s]+/g, '_')
}

export default async (request: Request) => {
  const code = normalizeServiceCode(new URL(request.url).searchParams.get('code'))

  const base = getGoogleScriptUrl()
  if (!base || !validUrl(base)) {
    return Response.json({ success: false, error: 'GOOGLE_SCRIPT_URL tidak tersedia atau tidak valid' }, { status: 503 })
  }

  try {
    const url = new URL(base)
    url.searchParams.set('action', 'service-status')
    url.searchParams.set('_ts', String(Date.now()))
    const response = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' } })
    const payload = await response.json().catch(() => ({})) as any
    if (!response.ok || payload?.success === false) {
      return Response.json({ success: false, error: payload?.error || `Google Apps Script HTTP ${response.status}` }, { status: 503 })
    }

    const services = (Array.isArray(payload?.services) ? payload.services : [])
      .map((item: any) => ({
        ...item,
        code: normalizeServiceCode(item?.code),
        status: String(item?.status || 'UNKNOWN').trim().toUpperCase(),
        enabled: ['TRUE', '1', 'YES', 'ON', 'ENABLED'].includes(String(item?.enabled).trim().toUpperCase()),
      }))
      .filter((item: any) => item.code)

    if (!code) {
      return new Response(JSON.stringify({ success: true, services, source: 'GOOGLE_SHEET', fetchedAt: new Date().toISOString() }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' },
      })
    }

    const service = services.find((item: any) => item.code === code)
    if (!service) return Response.json({ success: false, error: `Service ${code} tidak ditemukan` }, { status: 404 })

    return new Response(JSON.stringify({ success: true, service, source: 'GOOGLE_SHEET', fetchedAt: new Date().toISOString() }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' },
    })
  } catch (error) {
    return Response.json({ success: false, error: String(error) }, { status: 503 })
  }
}

export const config: Config = {
  path: '/api/service-status',
  method: 'GET',
}

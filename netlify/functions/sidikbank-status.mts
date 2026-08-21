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

function json(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
      Pragma: 'no-cache',
    },
  })
}

export default async (request: Request) => {
  const base = getGoogleScriptUrl()
  if (!base || !validUrl(base)) return json({ success: false, code: 'GOOGLE_SCRIPT_UNAVAILABLE', error: 'GOOGLE_SCRIPT_URL tidak tersedia atau tidak valid' }, 503)

  try {
    const url = new URL(base)
    url.searchParams.set('action', 'sidikbank-status')
    url.searchParams.set('_ts', String(Date.now()))
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache, no-store, max-age=0' },
    })
    const text = await response.text()
    let payload: any = {}
    try { payload = JSON.parse(text) } catch {}
    if (!response.ok || payload?.success === false) {
      return json({ success: false, code: 'GOOGLE_SHEET_STATUS_UNAVAILABLE', error: payload?.error || text || `Google Apps Script HTTP ${response.status}` }, 503)
    }
    const status = String(payload?.status || 'UNKNOWN').trim().toUpperCase()
    const enabled = ['TRUE', '1', 'YES', 'ON', 'ENABLED'].includes(String(payload?.enabled).trim().toUpperCase())
    const blocked = payload?.blocked === true || !enabled || ['MAINTENANCE', 'GANGGUAN', 'UNKNOWN'].includes(status)
    return json({ ...payload, success: true, status, enabled, blocked, maintenance: blocked, source: 'GOOGLE_SHEET', fetchedAt: new Date().toISOString() })
  } catch (error) {
    return json({ success: false, code: 'GOOGLE_SHEET_STATUS_ERROR', error: String(error) }, 503)
  }
}

export const config: Config = {
  path: '/api/sidikbank-status',
  method: 'GET',
}

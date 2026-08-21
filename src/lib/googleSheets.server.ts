/**
 * Server-side Google Sheets bridge for authoritative banking transaction logs.
 *
 * v9.2.66: transfer logging is performed from the server after the database
 * transaction is committed, then retried on transient logger failures. The
 * Apps Script logger de-duplicates by reference/direction/account, so a retry
 * cannot create duplicate MUTASI rows.
 */


type TransferLogPayload = {
  reference: string
  type: 'TRANSFER'
  fromAccount: string
  toAccount: string
  amount: number
  balance: number
  toBalance?: number | null
  status: string
  fee: number
  description?: string
  transferType: string
  bankCode?: string
  method?: string
}

type TransferLogResult = {
  success: boolean
  status?: number
  error?: string
}

function getGoogleScriptUrl(): string {
  return String(process.env.GOOGLE_SCRIPT_URL || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/^GOOGLE_SCRIPT_URL\s*=\s*/i, '')
    .trim()
}

function isValidGoogleScriptUrl(url: string): boolean {
  return /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(?:\?.*)?$/.test(url)
}

function normalizeGoogleServiceCode(value: unknown): string {
  const v = String(value ?? '').replace(/\u00a0/g, ' ').trim().toUpperCase()
  const compact = v.replace(/[\s_-]+/g, '')
  if (compact === 'BIFAST' || compact === 'BIFASTTRANSFER') return 'BI_FAST'
  if (compact === 'INTERBANK' || compact === 'ANTARBANK') return 'INTERBANK'
  if (compact === 'VIRTUALACCOUNT' || compact === 'VA') return 'VIRTUAL_ACCOUNT'
  if (compact === 'EWALLET') return 'EWALLET'
  return v.replace(/[-\s]+/g, '_')
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}


export type GoogleServiceStatus = {
  success: boolean
  serviceCode?: string
  service?: string
  status?: string
  enabled?: boolean
  message?: string
  error?: string
}


type TransactionSheetLogPayload = {
  reference: string
  event: 'QRIS'
  type: 'QRIS'
  fromAccount: string
  toAccount?: string
  amount: number
  balance: number
  status: string
  fee: number
  description?: string
  transferType?: string
  method?: string
  merchantName?: string
  qrisCode?: string
}

export async function logQrisToGoogleSheet(
  data: TransactionSheetLogPayload,
): Promise<TransferLogResult> {
  const url = getGoogleScriptUrl()
  if (!url) return { success: false, error: 'GOOGLE_SCRIPT_URL not configured' }
  if (!isValidGoogleScriptUrl(url)) return { success: false, error: 'Invalid GOOGLE_SCRIPT_URL' }

  const payload = {
    ...data,
    event: 'QRIS',
    type: 'QRIS',
    createdAt: new Date().toISOString(),
    source: 'SIDIKBank-v9.2.74',
  }


  let lastError = ''
  for (let attempt = 0; attempt < 5; attempt++) {
    const serializedPayload = JSON.stringify(payload)
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: serializedPayload,
      })
      const text = await response.text()
      let result: any = {}
      try { result = JSON.parse(text) } catch { result = { raw: text } }
      if (response.ok && result?.success !== false) return { success: true, status: response.status }
      lastError = String(result?.error || result?.googleResponse?.error || text || `HTTP ${response.status}`)
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500 ||
        /busy|lock|timeout|temporar|failed to fetch|network/i.test(lastError)
      if (!retryable || attempt === 4) break
    } catch (error) {
      lastError = String(error)
      if (attempt === 4) break
    }
    await sleep(Math.min(5000, 600 * Math.pow(2, attempt)) + Math.floor(Math.random() * 250))
  }
  return { success: false, error: lastError || 'Google Sheets QRIS logging failed' }
}

/** Read the authoritative SERVICE STATUS from Google Apps Script.
 * Used BEFORE a transaction is committed so Google Sheet service status cannot be
 * bypassed by the Netlify database transaction path.
 */
export async function getGoogleServiceStatus(serviceCode: string): Promise<GoogleServiceStatus> {
  const base = getGoogleScriptUrl()
  const wanted = normalizeGoogleServiceCode(serviceCode)
  if (!wanted) return { success: false, error: 'Service code kosong' }
  if (!base) return { success: false, error: 'GOOGLE_SCRIPT_URL not configured' }
  if (!isValidGoogleScriptUrl(base)) return { success: false, error: 'Invalid GOOGLE_SCRIPT_URL' }

  let lastError = ''
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const url = new URL(base)
      url.searchParams.set('action', 'service-status')
      url.searchParams.set('code', wanted)
      url.searchParams.set('_ts', String(Date.now()))
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 7000)
      try {
        const response = await fetch(url, {
          method: 'GET',
          cache: 'no-store',
          headers: { Accept: 'application/json', 'Cache-Control': 'no-cache, no-store' },
          signal: controller.signal,
        })
        const text = await response.text()
        let payload: any = {}
        try { payload = JSON.parse(text) } catch { payload = {} }
        if (!response.ok || payload?.success === false) {
          lastError = String(payload?.error || text || `HTTP ${response.status}`)
        } else {
          const services = Array.isArray(payload?.services) ? payload.services : []
          const direct = payload?.service && typeof payload.service === 'object' ? [payload.service] : []
          const candidates = services.length ? services : direct
          const found = candidates.find((item: any) => String(item?.code || '').replace(/\u00a0/g, ' ').trim().toUpperCase() === wanted)
          if (!found) {
            const availableCodes = candidates.map((item: any) => String(item?.code || '').trim().toUpperCase()).filter(Boolean)
            return {
              success: false,
              error: `Service ${wanted} tidak ditemukan di Google Sheet. Service yang diterima: ${availableCodes.join(', ') || '(kosong)'}`,
            }
          }
          return {
            success: true,
            serviceCode: wanted,
            service: String(found.service || wanted).trim(),
            status: String(found.status || 'UNKNOWN').trim().toUpperCase(),
            enabled: ['TRUE', '1', 'YES', 'ON', 'ENABLED'].includes(String(found.enabled).trim().toUpperCase()),
            message: String(found.message || 'Layanan tersedia').trim(),
          }
        }
      } finally {
        clearTimeout(timer)
      }
    } catch (error) {
      lastError = String(error)
    }
    if (attempt < 2) await sleep(500 * Math.pow(2, attempt))
  }
  return { success: false, error: lastError || `Gagal membaca service ${wanted} dari Google Sheet` }
}

export async function getAllGoogleServiceStatuses(): Promise<Record<string, GoogleServiceStatus>> {
  const base = getGoogleScriptUrl()
  if (!base) throw new Error('GOOGLE_SCRIPT_URL not configured')
  if (!isValidGoogleScriptUrl(base)) throw new Error('Invalid GOOGLE_SCRIPT_URL')

  let lastError = ''
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const url = new URL(base)
      url.searchParams.set('action', 'service-status')
      url.searchParams.set('_ts', String(Date.now()))
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 7000)
      try {
        const response = await fetch(url, {
          method: 'GET',
          cache: 'no-store',
          headers: { Accept: 'application/json', 'Cache-Control': 'no-cache, no-store' },
          signal: controller.signal,
        })
        const text = await response.text()
        let payload: any = {}
        try { payload = JSON.parse(text) } catch { payload = {} }
        if (!response.ok || payload?.success === false) {
          lastError = String(payload?.error || text || `HTTP ${response.status}`)
        } else {
          const map: Record<string, GoogleServiceStatus> = {}
          for (const item of Array.isArray(payload?.services) ? payload.services : []) {
            const code = normalizeGoogleServiceCode(item?.code)
            if (!code) continue
            const status = String(item?.status || 'UNKNOWN').trim().toUpperCase()
            map[code] = {
              success: true,
              serviceCode: code,
              service: String(item?.service || code).trim(),
              status,
              enabled: ['TRUE','1','YES','ON','ENABLED'].includes(String(item?.enabled).trim().toUpperCase()),
              message: String(item?.message || 'Layanan tersedia').trim(),
            }
          }
          if (!Object.keys(map).length) throw new Error('Google Sheet SERVICE STATUS mengembalikan 0 service')
          return map
        }
      } finally {
        clearTimeout(timer)
      }
    } catch (error) {
      lastError = String(error)
    }
    if (attempt < 2) await sleep(500 * Math.pow(2, attempt))
  }
  throw new Error(lastError || 'Gagal membaca SERVICE STATUS dari Google Sheet')
}

export async function logTransferToGoogleSheet(
  data: TransferLogPayload,
): Promise<TransferLogResult> {
  const url = getGoogleScriptUrl()
  if (!url) {
    console.warn('[Google Sheets][TRANSFER] skipped: GOOGLE_SCRIPT_URL is not configured')
    return { success: false, error: 'GOOGLE_SCRIPT_URL not configured' }
  }
  if (!isValidGoogleScriptUrl(url)) {
    console.error('[Google Sheets][TRANSFER] invalid GOOGLE_SCRIPT_URL')
    return { success: false, error: 'Invalid GOOGLE_SCRIPT_URL' }
  }

  const payload = {
    ...data,
    event: 'TRANSFER',
    type: 'TRANSFER',
    createdAt: new Date().toISOString(),
    source: 'SIDIKBank-v9.2.74',
  }


  let lastError = ''
  for (let attempt = 0; attempt < 5; attempt++) {
    const serializedPayload = JSON.stringify(payload)
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: serializedPayload,
      })
      const text = await response.text()
      let result: any = {}
      try { result = JSON.parse(text) } catch { result = { raw: text } }
      const success = response.ok && result?.success !== false
      if (success) {
        console.log('[Google Sheets][TRANSFER] stored', { reference: data.reference, status: data.status, attempt: attempt + 1 })
        return { success: true, status: response.status }
      }
      lastError = String(result?.error || result?.googleResponse?.error || result?.googleResponse || text || `HTTP ${response.status}`)
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500 ||
        /busy|lock|timeout|temporar|failed to fetch|network/i.test(lastError)
      if (!retryable || attempt === 4) break
    } catch (error) {
      lastError = String(error)
      if (attempt === 4) break
    }
    await sleep(Math.min(8000, 800 * Math.pow(2, attempt)) + Math.floor(Math.random() * 350))
  }

  console.error('[Google Sheets][TRANSFER] failed after retries', { reference: data.reference, error: lastError })
  return { success: false, error: lastError || 'Google Sheets transfer logging failed' }
}

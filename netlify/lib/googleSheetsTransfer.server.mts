/**
 * Server-side Google Sheets bridge for authoritative banking transaction logs.
 *
 * v9.2.2: transfer logging is performed from the server after the database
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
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
    source: 'SIDIKBank-v9.2.4',
  }

  const serializedPayload = JSON.stringify(payload)

  let lastError = ''

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const targetUrl = url
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: serializedPayload,
      })
      const text = await response.text()

      let result: any = {}
      try { result = JSON.parse(text) } catch { result = { raw: text } }

      const success = response.ok && result?.success !== false
      if (success) {
        console.log('[Google Sheets][TRANSFER] stored', {
          reference: data.reference,
          status: data.status,
          attempt: attempt + 1,
        })
        return { success: true, status: response.status }
      }

      lastError = String(
        result?.error ||
        result?.googleResponse?.error ||
        result?.googleResponse ||
        text ||
        `HTTP ${response.status}`,
      )

      const retryable =
        response.status === 408 ||
        response.status === 429 ||
        response.status >= 500 ||
        /busy|lock|timeout|temporar|failed to fetch|network/i.test(lastError)

      if (!retryable || attempt === 4) break
    } catch (error) {
      lastError = String(error)
      if (attempt === 4) break
    }

    await sleep(Math.min(8000, 800 * Math.pow(2, attempt)) + Math.floor(Math.random() * 350))
  }

  console.error('[Google Sheets][TRANSFER] failed after retries', {
    reference: data.reference,
    error: lastError,
  })
  return { success: false, error: lastError || 'Google Sheets transfer logging failed' }
}

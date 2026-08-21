/**
 * Direct client -> Netlify Function -> Google Apps Script bridge.
 *
 * This module intentionally has NO database imports and NO dependency on
 * Neon/Netlify DB. It only forwards a mutation payload to the Netlify
 * function, which forwards it to GOOGLE_SCRIPT_URL.
 */

export type GoogleSheetMutation = {
  reference: string
  type: 'TRANSFER' | 'DEPOSIT' | 'WITHDRAW' | 'QRIS' | string
  fromAccount?: string
  toAccount?: string
  amount: number
  balance?: number
  toBalance?: number | null
  direction?: 'in' | 'out' | string
  accountNumber?: string
  status: string
  fee?: number
  description?: string
  transferType?: string
  bankCode?: string
  method?: string
  merchantName?: string
  createdAt?: string | Date
  [key: string]: unknown
}

export async function sendMutationToGoogleSheet(
  data: GoogleSheetMutation,
): Promise<{ success: boolean; googleStatus?: number; error?: string }> {
  const payload = {
    ...data,
    event:
      data.type === 'DEPOSIT' || data.type === 'WITHDRAW'
        ? 'MUTASI'
        : String(data.type || 'MUTASI').toUpperCase(),
    createdAt:
      data.createdAt instanceof Date
        ? data.createdAt.toISOString()
        : data.createdAt,
  }

  const result = await postGoogleSheetsWithRetry(payload, 5)
  if (!result.success) {
    console.error('[Google Sheets] mutation sync failed after retry', result.error, result.result)
    return {
      success: false,
      googleStatus: typeof result.result?.googleStatus === 'number'
        ? result.result.googleStatus
        : result.response?.status,
      error: result.error || String(result.result?.error ?? result.result?.googleResponse ?? 'Google Sheets sync failed'),
    }
  }

  console.log('[Google Sheets] mutation sent', result.result)
  return {
    success: true,
    googleStatus:
      typeof result.result?.googleStatus === 'number'
        ? result.result.googleStatus
        : result.response?.status,
  }
}



export type GoogleSheetRegistration = {
  reference: string
  status: string
  userId?: string
  email?: string
  username?: string
  phone?: string
  fullName?: string
  accountNumber?: string
  message?: string
  language?: string
  cardNumber?: string
}

/**
 * Record a successful SIDIKBank registration in Google Sheets.
 * Passwords are NEVER sent to the logger.
 */
export async function sendRegistrationToGoogleSheet(
  data: GoogleSheetRegistration,
): Promise<{ success: boolean; googleStatus?: number; error?: string }> {
  try {
    const response = await fetch('/.netlify/functions/googleSheetsLogger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'REGISTRASI',
        type: 'REGISTRASI',
        ...data,
      }),
    })

    const text = await response.text()
    let result: Record<string, unknown> = {}
    try {
      result = JSON.parse(text)
    } catch {
      result = { raw: text }
    }

    if (!response.ok || result.success === false) {
      console.error('[Google Sheets] registration log failed', response.status, result)
      return {
        success: false,
        googleStatus: response.status,
        error: String(result.error ?? result.googleResponse ?? text),
      }
    }

    return {
      success: true,
      googleStatus:
        typeof result.googleStatus === 'number' ? result.googleStatus : response.status,
    }
  } catch (error) {
    console.error('[Google Sheets] registration request failed', error)
    return { success: false, error: String(error) }
  }
}


export type GoogleSheetLogin = {
  reference: string
  status: 'SUCCESS' | 'FAILED' | string
  userId?: string
  username?: string
  accountNumber?: string
  deviceId?: string
  deviceName?: string
  userAgent?: string
  message?: string
  language?: string
  cardNumber?: string
}

/**
 * Record a login attempt in Google Sheets.
 * Passwords are NEVER sent to the logger.
 * The server-side logger adds the source IP from Netlify headers.
 */
export async function sendLoginToGoogleSheet(
  data: GoogleSheetLogin,
): Promise<{ success: boolean; googleStatus?: number; error?: string }> {
  try {
    const response = await fetch('/.netlify/functions/googleSheetsLogger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'LOGIN',
        type: 'LOGIN',
        ...data,
      }),
    })

    const text = await response.text()
    let result: Record<string, unknown> = {}
    try {
      result = JSON.parse(text)
    } catch {
      result = { raw: text }
    }

    if (!response.ok || result.success === false) {
      console.error('[Google Sheets] login log failed', response.status, result)
      return {
        success: false,
        googleStatus: response.status,
        error: String(result.error ?? result.googleResponse ?? text),
      }
    }

    return {
      success: true,
      googleStatus:
        typeof result.googleStatus === 'number'
          ? result.googleStatus
          : response.status,
    }
  } catch (error) {
    console.error('[Google Sheets] login request failed', error)
    return { success: false, error: String(error) }
  }
}


export type GoogleSheetBalance = {
  reference?: string
  accountNumber: string
  balance: number
  status?: string
  source?: string
}

export async function sendBalanceToGoogleSheet(data: GoogleSheetBalance): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch('/.netlify/functions/googleSheetsLogger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'SALDO',
        type: 'SALDO',
        reference: data.reference || `BAL-${Date.now()}`,
        accountNumber: data.accountNumber,
        balance: Number(data.balance),
        status: data.status || 'SUCCESS',
        source: data.source || 'ACCOUNT-SNAPSHOT',
      }),
    })
    const text = await response.text()
    let result: Record<string, unknown> = {}
    try { result = JSON.parse(text) } catch { result = { raw: text } }
    if (!response.ok || result.success === false) {
      return { success: false, error: String(result.error ?? result.googleResponse ?? text) }
    }
    return { success: true }
  } catch (error) {
    return { success: false, error: String(error) }
  }
}


export type GoogleSheetPasswordEvent = {
  reference: string
  action: 'PASSWORD_RESET_REQUEST' | 'PASSWORD_RESET' | 'PASSWORD_CHANGE' | string
  status: 'SUCCESS' | 'FAILED' | 'REQUESTED' | string
  userId?: string
  email?: string
  message?: string
}

/**
 * Record password recovery/change events in Google Sheets.
 * NEVER sends the old password, new password, recovery token, or JWT.
 */
export async function sendPasswordEventToGoogleSheet(
  data: GoogleSheetPasswordEvent,
): Promise<{ success: boolean; googleStatus?: number; error?: string }> {
  try {
    const response = await fetch('/.netlify/functions/googleSheetsLogger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'PASSWORD',
        type: 'PASSWORD',
        ...data,
      }),
    })

    const text = await response.text()
    let result: Record<string, unknown> = {}
    try {
      result = JSON.parse(text)
    } catch {
      result = { raw: text }
    }

    if (!response.ok || result.success === false) {
      return {
        success: false,
        googleStatus: response.status,
        error: String(result.error ?? result.googleResponse ?? text),
      }
    }

    return {
      success: true,
      googleStatus:
        typeof result.googleStatus === 'number' ? result.googleStatus : response.status,
    }
  } catch (error) {
    console.error('[Google Sheets] password event failed', error)
    return { success: false, error: String(error) }
  }
}


export type GoogleSheetProfile = {
  reference: string
  userId?: string
  email?: string
  username?: string
  fullName?: string
  phone?: string
  language?: string
  cardNumber?: string
  accountNumber?: string
  displayMode?: string
  status?: string
}

/**
 * Record non-secret account settings. Card numbers are masked before leaving
 * the browser; passwords, tokens and PINs are never logged.
 */
export async function sendProfileSettingsToGoogleSheet(
  data: GoogleSheetProfile,
): Promise<{ success: boolean; googleStatus?: number; error?: string }> {
  try {
    const response = await fetch('/.netlify/functions/googleSheetsLogger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'PROFILE',
        type: 'PROFILE',
        action: 'PROFILE_UPDATE',
        profileUpdate: true,
        ...data,
        username: data.username || '',
        message: [
          'PROFILE_SETTINGS',
          `language=${data.language || ''}`,
          `card=${data.cardNumber || ''}`,
          `phone=${data.phone || ''}`,
          `account=${data.accountNumber || ''}`,
          `display=${data.displayMode || ''}`,
          `status=${data.status || ''}`,
        ].join(' | '),
      }),
    })
    const text = await response.text()
    let result: Record<string, unknown> = {}
    try { result = JSON.parse(text) } catch { result = { raw: text } }
    if (!response.ok || result.success === false) {
      return {
        success: false,
        googleStatus: response.status,
        error: String(result.error ?? result.googleResponse ?? text),
      }
    }
    return {
      success: true,
      googleStatus: typeof result.googleStatus === 'number' ? result.googleStatus : response.status,
    }
  } catch (error) {
    console.error('[Google Sheets] profile event failed', error)
    return { success: false, error: String(error) }
  }
}


export async function sendLogoutToGoogleSheet(data: {
  reference: string
  status?: string
  userId?: string
  username?: string
  fullName?: string
  accountNumber?: string
  email?: string
  deviceId?: string
  deviceName?: string
  ipAddress?: string
  message?: string
}) {
  try {
    const response = await fetch('/.netlify/functions/googleSheetsLogger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'LOGOUT',
        type: 'LOGOUT',
        status: data.status || 'SUCCESS',
        ...data,
      }),
    })
    const text = await response.text()
    let result: any = {}
    try { result = JSON.parse(text) } catch { result = { raw: text } }
    if (!response.ok || result.success === false) {
      console.warn('[Google Sheets] LOGOUT failed', response.status, result)
      return { success: false, status: response.status }
    }
    return { success: true, status: response.status }
  } catch (error) {
    console.warn('[Google Sheets] LOGOUT request failed', error)
    return { success: false, error: String(error) }
  }
}


type GoogleSheetsRetryResult = {
  success: boolean
  response?: Response
  result?: Record<string, any>
  error?: string
}

/**
 * v9.2.1 retry helper for transient Apps Script/Netlify failures.
 * Retries are idempotent because the Apps Script logger de-duplicates by
 * reference + direction + account before appending mutation rows.
 * Never use this helper for passwords, tokens, or other secrets.
 */
export async function postGoogleSheetsWithRetry(
  payload: Record<string, unknown>,
  attempts = 5,
): Promise<GoogleSheetsRetryResult> {
  let lastError: unknown = null

  for (let i = 0; i < Math.max(1, attempts); i++) {
    try {
      const response = await fetch('/.netlify/functions/googleSheetsLogger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const text = await response.text()
      let result: any = {}
      try { result = JSON.parse(text) } catch { result = { raw: text } }

      if (response.ok && result?.success !== false) {
        return { success: true, response, result }
      }

      const message = String(result?.error || result?.googleResponse?.error || result?.googleResponse || text || '')
      const retryable =
        response.status === 408 ||
        response.status === 429 ||
        response.status >= 500 ||
        /busy|lock|timeout|temporar|failed to fetch|network/i.test(message)

      if (!retryable) {
        return { success: false, response, result, error: message }
      }

      lastError = new Error(message || `HTTP ${response.status}`)
    } catch (e) {
      lastError = e
    }

    if (i < attempts - 1) {
      const delayMs = Math.min(2200, 300 * Math.pow(2, i))
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }

  return { success: false, error: String(lastError || 'Google Sheets request failed') }
}

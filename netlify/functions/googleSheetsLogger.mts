
type NetlifyEvent = {
  httpMethod?: string
  body?: string | null
  headers?: Record<string, string | undefined>
}

function getGoogleScriptUrl(): string {
  // IMPORTANT: URL is read ONLY from Netlify environment variables.
  // Never put the Apps Script URL in source code, netlify.toml, or the client bundle.
  const raw = process.env.GOOGLE_SCRIPT_URL || ''
  return raw.trim().replace(/^['"]|['"]$/g, '').replace(/^GOOGLE_SCRIPT_URL\s*=\s*/i, '').trim()
}

function validGoogleScriptUrl(value: string): boolean {
  return /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(?:\?.*)?$/.test(value)
}

export const handler = async (event: NetlifyEvent) => {
  if (event.httpMethod === 'GET') {
    const configured = Boolean(getGoogleScriptUrl())
    return {
      statusCode: configured ? 200 : 503,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: configured,
        service: 'Google Sheets Logger',
        configured,
        message: configured
          ? 'GOOGLE_SCRIPT_URL tersedia di environment Netlify.'
          : 'GOOGLE_SCRIPT_URL belum dikonfigurasi di environment Netlify.',
      }),
    }
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, error: 'Method Not Allowed' }),
    }
  }

  try {
    const googleScriptUrl = getGoogleScriptUrl()

    if (!googleScriptUrl) {
      console.warn(
        'Google Sheets logger dilewati: GOOGLE_SCRIPT_URL belum dikonfigurasi di Netlify. ' +
        'Buka Site configuration > Environment variables, tambahkan GOOGLE_SCRIPT_URL, ' +
        'isi URL Web App Google Apps Script yang berakhiran /exec, lalu deploy ulang.'
      )
      return {
        statusCode: 503,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          success: false,
          skipped: true,
          error: 'GOOGLE_SCRIPT_URL belum dikonfigurasi di Netlify.',
        }),
      }
    }

    if (!validGoogleScriptUrl(googleScriptUrl)) {
      console.error('GOOGLE_SCRIPT_URL tidak valid. Harus berupa https://script.google.com/macros/s/.../exec')
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          success: false,
          error: 'GOOGLE_SCRIPT_URL tidak valid. Gunakan URL Web App Google Apps Script yang berakhiran /exec.',
        }),
      }
    }

    console.log('GOOGLE_SCRIPT_URL source: environment variable')

    const incoming = JSON.parse(event.body || '{}')

    // PROFILE MUST NEVER fall through to MUTASI.
    // Some older clients sent type=PROFILE_SETTINGS or event=MUTASI while
    // the payload itself clearly represented a profile edit. Detect profile
    // intent from every known legacy field before normalizing the event.
    const eventRaw = String(incoming.event || '').trim().toUpperCase()
    const typeRaw = String(incoming.type || '').trim().toUpperCase()
    const actionRaw = String(incoming.action || '').trim().toUpperCase()
    const messageRaw = String(incoming.message || '').trim().toUpperCase()
    const profileIntent =
      /^(PROFILE|PROFILE_|EDIT_PROFILE|UPDATE_PROFILE|USER_PROFILE)/.test(eventRaw) ||
      /^(PROFILE|PROFILE_|EDIT_PROFILE|UPDATE_PROFILE|USER_PROFILE)/.test(typeRaw) ||
      /^(PROFILE|PROFILE_|EDIT_PROFILE|UPDATE_PROFILE|USER_PROFILE)/.test(actionRaw) ||
      messageRaw.startsWith('PROFILE_SETTINGS') ||
      incoming.profileUpdate === true ||
      incoming.profileUpdated === true ||
      incoming.profileChange === true ||
      incoming.profileChanged === true ||
      incoming.isProfileUpdate === true ||
      incoming.userProfile === true

    const rawEvent = String(incoming.event || incoming.type || incoming.action || '').trim().toUpperCase()
    const allowedEvents = new Set(['LOGIN', 'LOGOUT', 'TRANSFER', 'BI_FAST', 'QRIS', 'MUTASI', 'SALDO', 'REGISTRASI', 'PASSWORD', 'PIN', 'PROFILE', 'DEVICE_LOGS', 'IP_LOGS', 'MUTASI_BATCH'])
    const eventType = profileIntent
      ? 'PROFILE'
      : rawEvent === 'DEPOSIT' || rawEvent === 'WITHDRAW'
        ? 'MUTASI'
        : allowedEvents.has(rawEvent)
          ? rawEvent
          : 'MUTASI'

    const forwardedFor = event.headers?.['x-forwarded-for'] || event.headers?.['X-Forwarded-For'] || ''
    const netlifyClientIp = event.headers?.['x-nf-client-connection-ip'] || event.headers?.['X-Nf-Client-Connection-Ip'] || ''
    const clientIp = String(netlifyClientIp).trim() || String(forwardedFor).split(',')[0].trim() || event.headers?.['client-ip'] || event.headers?.['Client-IP'] || 'unknown'
    const userAgent = event.headers?.['user-agent'] || event.headers?.['User-Agent'] || ''

    const data = {
      ...incoming,
      // Apps Script v8.9.3 accepts PASSWORD as the canonical event while
      // preserving the original action (e.g. PASSWORD_RESET_REQUEST).
      event: eventType,
      type: eventType,
      ...(eventType === 'LOGIN' || eventType === 'PASSWORD' || eventType === 'PIN' || eventType === 'PROFILE'
        ? { ipAddress: clientIp, userAgent: incoming.userAgent || userAgent }
        : {}),
    }

    console.log('Forwarding payload:', JSON.stringify(data))

    // v9.2.72: financial events MUST be HMAC signed exactly as Apps Script verifies.
    // LOGIN/LOGOUT and non-financial audit events remain compatible with the legacy path.
    // v9.2.1: retry transient Google Apps Script lock/network failures.
    // The Apps Script side is idempotent by reference/direction/account, so
    // retrying the same payload cannot create duplicate transfer mutations.
    let response: Response | null = null
    let responseText = ''
    let googleResult: Record<string, unknown> = {}
    let lastError = ''

    const serializedPayload = JSON.stringify(data)

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const targetUrl = googleScriptUrl

        response = await fetch(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: serializedPayload,
        })

        responseText = await response.text()
        try { googleResult = JSON.parse(responseText) } catch { googleResult = { raw: responseText } }

        const googleSuccess = response.ok && googleResult.success !== false
        if (googleSuccess) break

        lastError = String(googleResult.error || googleResult?.error || googleResult?.raw || responseText || `HTTP ${response.status}`)
        const retryable =
          response.status === 408 ||
          response.status === 429 ||
          response.status >= 500 ||
          /busy|lock|timeout|temporar|failed to fetch|network/i.test(lastError)

        if (!retryable || attempt === 4) break

        const delayMs = Math.min(8000, 800 * Math.pow(2, attempt)) + Math.floor(Math.random() * 350)
        if (attempt === 0 || attempt === 3) console.warn(`Google Apps Script transient failure; retry ${attempt + 1}/4 in ${delayMs}ms:`, lastError)
        await new Promise((resolve) => setTimeout(resolve, delayMs))
      } catch (error) {
        lastError = String(error)
        if (attempt === 4) break
        const delayMs = Math.min(8000, 800 * Math.pow(2, attempt)) + Math.floor(Math.random() * 350)
        if (attempt === 0 || attempt === 3) console.warn(`Google Apps Script request error; retry ${attempt + 1}/4 in ${delayMs}ms:`, lastError)
        await new Promise((resolve) => setTimeout(resolve, delayMs))
      }
    }

    if (!response) {
      throw new Error(lastError || 'Google Apps Script request failed')
    }

    console.log('Google Apps Script status:', response.status)
    console.log('Google Apps Script response:', responseText)

    const googleSuccess = response.ok && googleResult.success !== false
    return {
      statusCode: googleSuccess ? 200 : 502,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: googleSuccess,
        googleStatus: response.status,
        googleResponse: googleResult,
        ...(googleSuccess ? {} : { retryable: true, error: lastError || 'Google Apps Script rejected the request.' }),
      }),
    }
  } catch (error) {
    console.error('Google Sheets Logger error:', error)
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, error: String(error) }),
    }
  }
}

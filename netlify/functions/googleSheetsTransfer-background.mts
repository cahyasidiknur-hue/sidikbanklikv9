import { logTransferToGoogleSheet } from '../lib/googleSheetsTransfer.server.mts'

/**
 * Background audit logger. It is intentionally decoupled from the banking
 * transaction response so Google Sheets contention cannot fail a transfer.
 */
export default async (request: Request) => {
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })

  try {
    const payload = await request.json()
    const result = await logTransferToGoogleSheet(payload)
    console.log('[Google Sheets][TRANSFER][BACKGROUND]', JSON.stringify({
      reference: payload?.reference,
      success: result.success,
      error: result.error || null,
    }))
  } catch (error) {
    console.error('[Google Sheets][TRANSFER][BACKGROUND] failed:', String(error))
  }

  return new Response('accepted', { status: 202 })
}

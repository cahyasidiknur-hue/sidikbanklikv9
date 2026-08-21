import type { Config } from '@netlify/functions'
import { login, verifyRequestOrigin } from '@netlify/identity'
import { errorResponse, json, normalizePhone, readCredentials, userResponse } from './auth-response.mjs'
import { logAuthEvent } from './google-sheets-server.mjs'
import { db } from '../../db/index.js'
import { bankAccounts } from '../../db/schema.js'
import { eq, or } from 'drizzle-orm'
import { listIdentityUsers } from './identity-admin.mjs'

function normalizeIdentifier(value: string) {
  return value.trim().toLowerCase()
}

async function assertSidikBankLoginAvailable() {
  const base = String(process.env.GOOGLE_SCRIPT_URL || '').trim().replace(/^['"]|['"]$/g, '').replace(/^GOOGLE_SCRIPT_URL\s*=\s*/i, '').trim()
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(?:\?.*)?$/.test(base)) {
    throw Object.assign(new Error('Status SIDIKBank tidak dapat diverifikasi dari Google Sheet.'), { code: 'SIDIKBANK_STATUS_UNAVAILABLE', status: 503 })
  }
  const url = new URL(base)
  url.searchParams.set('action', 'sidikbank-status')
  url.searchParams.set('_ts', String(Date.now()))
  const response = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json', 'Cache-Control': 'no-cache, no-store, max-age=0' } })
  const payload: any = await response.json().catch(() => ({}))
  if (!response.ok || payload?.success === false) {
    throw Object.assign(new Error(payload?.error || 'Status SIDIKBank tidak dapat diverifikasi.'), { code: 'SIDIKBANK_STATUS_UNAVAILABLE', status: 503 })
  }
  const status = String(payload?.status || 'UNKNOWN').trim().toUpperCase()
  const enabled = ['TRUE', '1', 'YES', 'ON', 'ENABLED'].includes(String(payload?.enabled).trim().toUpperCase())
  const blocked = payload?.blocked === true || !enabled || ['MAINTENANCE', 'GANGGUAN', 'UNKNOWN'].includes(status)
  if (blocked) {
    throw Object.assign(new Error(String(payload?.message || 'SIDIKBank sedang dalam maintenance. Silakan kembali beberapa saat lagi.')), { code: 'SIDIKBANK_MAINTENANCE', status: 503, sidikStatus: status })
  }
}

export default async (req: Request, context: any) => {
  const requestId = `LOGIN-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  console.log(`[AUTH:login] ${requestId} start`)

  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed.' }, 405)

  try {
    verifyRequestOrigin(req)
    const body = await req.json().catch(() => ({})) as any
    const identifier = normalizeIdentifier(String(body.identifier ?? body.email ?? ''))
    const password = typeof body.password === 'string' ? body.password : ''
    if (!identifier || !password) {
      await logAuthEvent(req, { event: 'LOGIN', type: 'LOGIN', reference: requestId, status: 'FAILED', message: 'Identifier dan password wajib diisi.' })
      return json({ ok: false, code: 'VALIDATION_ERROR', error: 'Username, nomor HP/email, dan password wajib diisi.' }, 400)
    }

    // AUTHORITATIVE LOGIN MAINTENANCE GUARD: Google Sheet must allow login
    // before any Identity credential is checked. Fail closed if the Sheet
    // cannot be verified.
    await assertSidikBankLoginAvailable()

    let email = identifier
    if (!identifier.includes('@')) {
      const targetPhone = normalizePhone(identifier)
      const rows = await db.select().from(bankAccounts).where(
        targetPhone
          ? or(eq(bankAccounts.phone, targetPhone), eq(bankAccounts.username, identifier))
          : eq(bankAccounts.username, identifier),
      ).limit(1)
      const found = rows[0]
      if (found?.email) {
        email = String(found.email).trim().toLowerCase()
      } else {
        // Fallback for legacy accounts whose bank_accounts.username/phone was
        // not populated, while Identity metadata still contains the values.
        try {
          const users = await listIdentityUsers(context)
          const matched = users.find((u: any) => {
            const meta = u?.user_metadata || u?.userMetadata || {}
            const candidateUsername = String(meta.username || '').trim().toLowerCase()
            const candidatePhone = normalizePhone(String(meta.phone || ''))
            return candidateUsername === identifier || (targetPhone && candidatePhone === targetPhone)
          })
          if (matched?.email) {
            email = String(matched.email).trim().toLowerCase()
          }
        } catch (fallbackError) {
          console.warn(`[AUTH:login] ${requestId} Identity metadata fallback unavailable`, fallbackError)
        }

        if (!email || email === identifier) {
          await logAuthEvent(req, { event: 'LOGIN', type: 'LOGIN', reference: requestId, status: 'FAILED', username: identifier, message: 'Username atau nomor telepon tidak ditemukan.' })
          return json({ ok: false, code: 'IDENTIFIER_NOT_FOUND', error: 'Username atau nomor telepon tidak ditemukan.' }, 404)
        }
      }
    }

    console.log(`[AUTH:login] ${requestId} resolving`, { email })
    const user = await login(email, password)
    let account: any[] = []
    try {
      account = await db.select().from(bankAccounts).where(eq(bankAccounts.identityUserId, user.id)).limit(1)
    } catch (accountError) {
      console.error(`[AUTH:login] ${requestId} account lookup failed`, accountError)
    }
    console.log(`[AUTH:login] ${requestId} success`, { userId: user.id, confirmed: Boolean(user.confirmedAt), accountNumber: account[0]?.accountNumber || '' })
    await logAuthEvent(req, {
      event: 'LOGIN', type: 'LOGIN', reference: requestId, status: 'SUCCESS',
      userId: user.id, email: user.email, username: identifier.includes('@') ? '' : identifier,
      accountNumber: account[0]?.accountNumber || '', message: 'Login berhasil.',
    })
    return userResponse(user, 'Login berhasil.')
  } catch (error) {
    await logAuthEvent(req, {
      event: 'LOGIN', type: 'LOGIN', reference: requestId, status: 'FAILED',
      message: error instanceof Error ? error.message : String(error),
    })
    return errorResponse(error, requestId)
  }
}

export const config: Config = { method: 'POST' }

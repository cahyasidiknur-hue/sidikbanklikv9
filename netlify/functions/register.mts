import type { Config } from '@netlify/functions'
import { signup, verifyRequestOrigin } from '@netlify/identity'
import { errorResponse, json, readCredentials, userResponse } from './auth-response.mjs'
import { logAuthEvent } from './google-sheets-server.mjs'
import { db } from '../../db/index.js'
import { bankAccounts } from '../../db/schema.js'
import { eq, or } from 'drizzle-orm'
import { randomInt } from 'crypto'

function generateAccountNumber() {
  return '8' + randomInt(1_000_000_000, 10_000_000_000).toString()
}

function luhnCheckDigit(value: string) {
  let sum = 0
  let doubleDigit = true
  for (let i = value.length - 1; i >= 0; i--) {
    let digit = Number(value[i])
    if (doubleDigit) { digit *= 2; if (digit > 9) digit -= 9 }
    sum += digit
    doubleDigit = !doubleDigit
  }
  return String((10 - (sum % 10)) % 10)
}

function generateDebitCard() {
  const brand = randomInt(0, 2) === 0 ? 'VISA' : 'MASTERCARD'
  let prefix = brand === 'VISA' ? '4' : String(randomInt(51, 56))
  let body = prefix + Array.from({ length: 15 - prefix.length }, () => randomInt(0, 10)).join('')
  return { brand, number: body + luhnCheckDigit(body) }
}

async function ensureBankAccount(user: any, requestedUsername: string, requestedCard?: { brand: string; number: string }) {
  const existing = await db.select().from(bankAccounts).where(eq(bankAccounts.identityUserId, user.id)).limit(1)
  if (existing.length) return existing[0]
  const meta = user.userMetadata || user.user_metadata || {}
  const generatedCard = requestedCard || (meta.card_number ? { brand: String(meta.card_brand || 'VISA'), number: String(meta.card_number) } : generateDebitCard())
  try {
    const [account] = await db.insert(bankAccounts).values({
      identityUserId: user.id, accountNumber: generateAccountNumber(),
      username: String(meta.username || requestedUsername || ''),
      debitCardNumber: generatedCard.number,
      debitCardBrand: generatedCard.brand,
      fullName: String(meta.full_name || user.name || user.email?.split('@')[0] || 'Pengguna'),
      email: user.email, phone: String(meta.phone || ''), balance: 50000000,
    }).returning()
    return account
  } catch {
    const retry = await db.select().from(bankAccounts).where(eq(bankAccounts.identityUserId, user.id)).limit(1)
    if (retry.length) return retry[0]
    throw new Error('Rekening otomatis gagal dibuat.')
  }
}

export default async (req: Request, context: any) => {
  const requestId = `REG-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  console.log(`[AUTH:register] ${requestId} start`, { method: req.method, origin: req.headers.get('origin') || '' })

  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed.' }, 405)

  try {
    verifyRequestOrigin(req)
    const { email, password, fullName, username, phone } = await readCredentials(req)

    if (!username || !/^[a-z0-9._-]{3,30}$/.test(username)) {
      await logAuthEvent(req, { event: 'REGISTRASI', type: 'REGISTRASI', reference: requestId, status: 'FAILED', email, username, phone, fullName, message: 'Username tidak valid.' })
      return json({ ok: false, code: 'INVALID_USERNAME', error: 'Username harus 3-30 karakter: huruf, angka, titik, garis bawah, atau strip.' }, 422)
    }
    if (!phone || phone.length < 10) {
      await logAuthEvent(req, { event: 'REGISTRASI', type: 'REGISTRASI', reference: requestId, status: 'FAILED', email, username, phone, fullName, message: 'Nomor telepon tidak valid.' })
      return json({ ok: false, code: 'INVALID_PHONE', error: 'Nomor telepon tidak valid.' }, 422)
    }

    // Public registration must NOT call the Identity admin API. Netlify admin
    // operations require an authenticated admin context; a signup request is
    // intentionally anonymous. Use our database as the uniqueness/index layer.
    const duplicate = await db.select().from(bankAccounts).where(
      or(
        eq(bankAccounts.email, email),
        eq(bankAccounts.username, username),
        eq(bankAccounts.phone, phone),
      ),
    ).limit(1)
    if (duplicate.length) {
      const existing = duplicate[0]
      const message = existing.email.toLowerCase() === email
        ? 'Email sudah terdaftar.'
        : existing.username.toLowerCase() === username
          ? 'Username sudah terdaftar.'
          : 'Nomor telepon sudah terdaftar.'
      await logAuthEvent(req, { event: 'REGISTRASI', type: 'REGISTRASI', reference: requestId, status: 'FAILED', email, username, phone, fullName, message })
      return json({ ok: false, code: 'DUPLICATE_ACCOUNT', error: message }, 409)
    }

    console.log(`[AUTH:register] ${requestId} signup`, { email, username, phoneSuffix: phone.slice(-4) })

    const debitCard = generateDebitCard()
    const user = await signup(email, password, {
      full_name: fullName || email.split('@')[0],
      username,
      phone,
      card_number: debitCard.number,
      card_brand: debitCard.brand,
    })

    let account: any = null
    try {
      account = await ensureBankAccount(user, username, debitCard)
      console.log(`[AUTH:register] ${requestId} account ensured`, { userId: user.id, accountNumber: account.accountNumber })
    } catch (accountError) {
      console.error(`[AUTH:register] ${requestId} account creation failed`, accountError)
    }

    console.log(`[AUTH:register] ${requestId} success`, { userId: user.id, confirmed: Boolean(user.confirmedAt) })
    await logAuthEvent(req, {
      event: 'REGISTRASI', type: 'REGISTRASI', reference: requestId, status: user.confirmedAt ? 'SUCCESS' : 'PENDING',
      userId: user.id, email: user.email, username, phone, fullName,
      accountNumber: account?.accountNumber || '',
      cardNumber: account?.debitCardNumber ? `${String(account.debitCardNumber).slice(0,4)} **** **** ${String(account.debitCardNumber).slice(-4)}` : '',
      cardBrand: account?.debitCardBrand || debitCard.brand,
      message: user.confirmedAt ? 'Registrasi berhasil dan akun terkonfirmasi.' : 'Registrasi berhasil, menunggu konfirmasi email.',
    })

    return userResponse(
      user,
      user.confirmedAt
        ? 'Account created and logged in successfully.'
        : 'Account created. Check your email to confirm your account.',
    )
  } catch (error) {
    const errorStatus = Number((error as any)?.status || (error as any)?.code || 0)
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.error(`[AUTH:register] ${requestId} failed`, {
      status: errorStatus || null,
      name: (error as any)?.name || '',
      code: (error as any)?.code || '',
      message: errorMessage,
    })

    await logAuthEvent(req, {
      event: 'REGISTRASI', type: 'REGISTRASI', reference: requestId, status: 'FAILED',
      email: typeof (error as any)?.email === 'string' ? (error as any).email : '',
      message: errorMessage,
    })

    // A 404 here is NOT a "username/phone not found" error. That message
    // belongs only to the login identifier resolver. Surface the real
    // registration/Identity problem so the UI cannot misdiagnose signup.
    if (errorStatus === 404) {
      return json({
        ok: false,
        code: 'IDENTITY_REGISTRATION_UNAVAILABLE',
        error: 'Layanan pendaftaran Netlify Identity tidak tersedia (HTTP 404). Pastikan Identity aktif dan function register ter-deploy pada site ini.',
      }, 503)
    }

    return errorResponse(error, requestId)
  }
}

export const config: Config = { method: 'POST' }

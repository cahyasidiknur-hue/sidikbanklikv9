import { createServerFn } from '@tanstack/react-start'
import { db } from '../../db/index.js'
import {
  bankAccounts,
  transactions,
  auditLogs,
  fraudAlerts,
} from '../../db/schema.js'
import { requireAuthMiddleware } from '../middleware/identity.js'
import { eq, desc, or, asc } from 'drizzle-orm'
import { randomUUID } from 'crypto'
import { assertTransactionPin } from './transaction-pin.server'
import { getGoogleServiceStatus, getAllGoogleServiceStatuses, logTransferToGoogleSheet, logQrisToGoogleSheet } from './googleSheets.server'

const BANK_ACCOUNT_DIGITS: Record<string, number> = {
  BCA: 10,
  BRI: 15,
  BNI: 10,
  MANDIRI: 13,
  CIMB: 13,
  PERMATA: 10,
  BSI: 10,
  BTN: 16,
  OCBC: 12,
  DANAMON: 10,
  MUAMALAT: 10,
}

const BCA_VA_MAX_DIGITS = 23
const EWALLET_VA_CODES: Record<string, string> = {
  DANA: '3901',
  GOPAY: '70001',
  LINKAJA: '09110',
  OVO: '39358',
  SHOPEEPAY: '122',
}

function normalizeDigits(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '')
}

function validateExternalDestination(transferType: string, bankCode: string, destination: string): string {
  const digits = normalizeDigits(destination)
  if (transferType === 'virtual_account') {
    if (bankCode === 'BCA' && (digits.length < 1 || digits.length > BCA_VA_MAX_DIGITS || digits.length === 10)) {
      return 'Nomor BCA Virtual Account maksimal 23 digit dan tidak boleh tepat 10 digit.'
    }
    if (digits.length < 1 || digits.length > BCA_VA_MAX_DIGITS) return 'Nomor Virtual Account maksimal 23 digit.'
    return ''
  }
  if (transferType === 'ewallet') {
    if (digits.length < 8 || digits.length > 23) return 'Nomor VA e-wallet tidak valid.'
    return ''
  }
  const expected = BANK_ACCOUNT_DIGITS[bankCode]
  if (!expected) return 'Bank tujuan belum memiliki konfigurasi jumlah digit rekening.'
  if (digits.length !== expected) return `Nomor rekening ${bankCode} harus ${expected} digit.`
  return ''
}

function detectFraud(amount: number, balance: number): { flagged: boolean; reason: string; severity: 'low' | 'medium' | 'high' } | null {
  if (amount > balance * 0.9) {
    return { flagged: true, reason: 'Transfer melebihi 90% saldo tersedia', severity: 'high' }
  }
  if (amount > 10000000) {
    return { flagged: true, reason: 'Nominal transfer di atas batas normal (Rp 10 juta)', severity: 'medium' }
  }
  if (amount > 5000000) {
    return { flagged: true, reason: 'Nominal transfer cukup besar, dimonitor', severity: 'low' }
  }
  return null
}

export const getTransferServiceStatuses = createServerFn({ method: 'GET' })
  .middleware([requireAuthMiddleware])
  .handler(async () => {
    try {
      const map = await getAllGoogleServiceStatuses()
      const services = Object.values(map).map((service) => ({
        code: service.serviceCode,
        success: service.success,
        status: service.status,
        enabled: service.enabled === true && !['MAINTENANCE', 'GANGGUAN', 'UNKNOWN'].includes(String(service.status || '').toUpperCase()),
        message: service.message || 'Layanan tersedia',
        service: service.service || service.serviceCode,
      }))
      return { success: true, source: 'GOOGLE_SHEET', services, fetchedAt: new Date().toISOString() }
    } catch (error) {
      return { success: false, source: 'GOOGLE_SHEET', services: [], error: String(error), fetchedAt: new Date().toISOString() }
    }
  })

export const doTransfer = createServerFn({ method: 'POST' })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context, data }: {
    context: any
    data: {
      toAccountNumber: string
      amount: number
      description: string
      transferType: 'internal' | 'interbank' | 'virtual_account' | 'ewallet'
      bankCode: string
      ewallet?: string
      method: 'bifast' | 'rtol'
      pin: string
    }
  }) => {
    const { user } = context

    // SERVICE STATUS Google Sheet mengontrol semua rail transfer.
    const normalizedTransferType = String(data.transferType || '').trim().toLowerCase().replace(/-/g, '_')
    const normalizedMethod = String(data.method || '').trim().toLowerCase().replace(/-/g, '_')
    let requiredServiceCodes: string[] = []
    if (normalizedTransferType === 'internal' || normalizedTransferType === 'sesama_bank') {
      requiredServiceCodes = ['INTERNAL']
    } else if (normalizedTransferType === 'interbank' || normalizedTransferType === 'antar_bank') {
      requiredServiceCodes = []
      if (normalizedMethod === 'bifast' || normalizedMethod === 'bi_fast' || normalizedMethod === 'bifast_transfer') {
        requiredServiceCodes = ['BI_FAST']
      } else if (normalizedMethod === 'rtol' || normalizedMethod === 'rtgs' || normalizedMethod === 'real_time_online') {
        requiredServiceCodes = ['RTGS']
      }
    } else if (normalizedTransferType === 'ewallet' || normalizedTransferType === 'e_wallet') {
      requiredServiceCodes = ['EWALLET']
    } else if (normalizedTransferType === 'virtual_account') {
      requiredServiceCodes = ['VIRTUAL_ACCOUNT']
    }

    const assertServiceAvailable = async (stage: string) => {
      if (!requiredServiceCodes.length) return []
      const services = await Promise.all(requiredServiceCodes.map((code) => getGoogleServiceStatus(code)))
      for (let i = 0; i < services.length; i++) {
        const code = requiredServiceCodes[i]
        const service = services[i]
        if (!service.success) {
          console.error(`[SERVICE STATUS] ${code} gagal dibaca pada ${stage}:`, service.error)
          throw new Error(`${code} tidak dapat diverifikasi dari Google Sheet. Transfer diblokir demi keamanan.`)
        }
        const status = String(service.status || 'UNKNOWN').trim().toUpperCase()
        const enabled = service.enabled === true
        const blocked = !enabled || ['MAINTENANCE', 'GANGGUAN', 'UNKNOWN'].includes(status)
        console.log('[SERVICE STATUS]', { serviceCode: code, status, enabled, stage, source: 'GOOGLE_SHEET' })
        if (blocked) {
          throw new Error(service.message || `${service.service || code} sedang ${status.toLowerCase()}. Silakan gunakan layanan lain.`)
        }
      }
      return services
    }

    await assertServiceAvailable('before-pin')

    // E-Wallet uses its provider as the destination code (DANA/GOPAY/etc.),
    // never the stale bankCode state (which normally defaults to BCA).
    const destinationCode = data.transferType === 'ewallet'
      ? String(data.ewallet || '').trim().toUpperCase()
      : String(data.bankCode || '').trim().toUpperCase()

    const [fromAccount] = await db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.identityUserId, user.id))
      .limit(1)

    if (!fromAccount) throw new Error('Akun pengirim tidak ditemukan')

    // PIN is verified against the account's server-side hash before any balance mutation.
    assertTransactionPin(data.pin, fromAccount.pin)

    const userMetadata = (user as any)?.userMetadata || (user as any)?.user_metadata || {}
    const fraudDetectionEnabled = userMetadata.security_fraud_detection !== false
    const auditLogEnabled = userMetadata.security_audit_log !== false

    if (data.amount <= 0) throw new Error('Nominal harus lebih dari 0')

    let toAccount: typeof bankAccounts.$inferSelect | null = null
    if (data.transferType === 'internal') {
      const internalNumber = normalizeDigits(data.toAccountNumber)
      if (internalNumber.length !== 11) throw new Error('Nomor rekening SIDIKBank harus 11 digit.')
      const [found] = await db
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.accountNumber, internalNumber))
        .limit(1)
      if (!found) throw new Error('Nomor rekening tujuan tidak ditemukan')
      if (fromAccount.id === found.id) throw new Error('Tidak dapat transfer ke rekening sendiri')
      toAccount = found
    } else {
      const destinationError = validateExternalDestination(data.transferType, destinationCode, data.toAccountNumber)
      if (destinationError) throw new Error(destinationError)
    }

    if (data.amount > fromAccount.balance) throw new Error('Saldo tidak mencukupi')

    const fee = data.transferType === 'internal' ? 0 : data.transferType === 'ewallet' ? 1000 : data.method === 'bifast' ? 2500 : 6500
    const totalDeduction = data.amount + fee

    if (totalDeduction > fromAccount.balance) throw new Error('Saldo tidak mencukupi termasuk biaya transfer')

    // Second gate: re-read Google Sheet immediately before the database INSERT.
    // This prevents a maintenance switch changed during PIN/validation from being bypassed.
    await assertServiceAvailable('immediately-before-transaction')

    const refId = `TRX-${randomUUID()}`

    // Financial mutation MUST be atomic. Lock all involved account rows first,
    // then insert the transaction and update both balances in one DB transaction.
    // This prevents double-spend and partial debit/credit when requests race.
    const result = await db.transaction(async (txDb) => {
      const accountIds = [fromAccount.id, ...(toAccount ? [toAccount.id] : [])].sort((a, b) => a - b)
      const lockedAccounts = await txDb
        .select()
        .from(bankAccounts)
        .where(or(...accountIds.map((id) => eq(bankAccounts.id, id))))
        .orderBy(asc(bankAccounts.id))
        .for('update')

      const lockedFrom = lockedAccounts.find((account) => account.id === fromAccount.id)
      const lockedTo = toAccount ? lockedAccounts.find((account) => account.id === toAccount.id) : null
      if (!lockedFrom) throw new Error('Akun pengirim tidak ditemukan')
      if (toAccount && !lockedTo) throw new Error('Akun penerima tidak ditemukan')

      if (totalDeduction > lockedFrom.balance) {
        throw new Error('Saldo tidak mencukupi termasuk biaya transfer')
      }

      const lockedFraud = fraudDetectionEnabled ? detectFraud(data.amount, lockedFrom.balance) : null
      const status = lockedFraud?.severity === 'high' ? 'flagged' : 'success'
      const balanceAfter = status === 'success' ? lockedFrom.balance - totalDeduction : lockedFrom.balance
      const toBalanceAfter = status === 'success' && lockedTo ? lockedTo.balance + data.amount : lockedTo?.balance ?? null

      const [createdTx] = await txDb.insert(transactions).values({
        referenceId: refId,
        fromAccountId: lockedFrom.id,
        toAccountId: lockedTo?.id ?? null,
        type: 'transfer',
        status,
        amount: data.amount,
        description: data.description,
        fee,
        transferType: data.transferType,
        bankCode: data.transferType === 'internal' ? '' : destinationCode,
        method: data.transferType === 'internal' ? 'internal' : data.transferType === 'virtual_account' ? 'virtual_account' : data.transferType === 'ewallet' ? 'ewallet' : data.method,
      }).returning()

      if (status === 'success') {
        await txDb.update(bankAccounts)
          .set({ balance: balanceAfter, updatedAt: new Date() })
          .where(eq(bankAccounts.id, lockedFrom.id))
        if (lockedTo) {
          await txDb.update(bankAccounts)
            .set({ balance: toBalanceAfter, updatedAt: new Date() })
            .where(eq(bankAccounts.id, lockedTo.id))
        }
      }

      if (auditLogEnabled) {
        await txDb.insert(auditLogs).values({
          accountId: lockedFrom.id,
          action: 'transfer',
          detail: `Transfer ${data.amount} ke ${data.toAccountNumber} (${data.transferType}) - ${createdTx.status}`,
        })
      }

      if (lockedFraud) {
        await txDb.insert(fraudAlerts).values({
          transactionId: createdTx.id,
          accountId: lockedFrom.id,
          severity: lockedFraud.severity,
          reason: lockedFraud.reason,
        })
      }

      return { createdTx, lockedFrom, lockedTo, balanceAfter, toBalanceAfter, fraud: lockedFraud }
    })

    const tx = result.createdTx
    const fromBalanceAfter = result.balanceAfter
    const toBalanceAfter = result.toBalanceAfter
    const lockedFromAccount = result.lockedFrom
    const lockedToAccount = result.lockedTo

    // v9.2.66: Google Sheets is an audit sink, never part of the banking
    // transaction response path. Queue the authoritative payload to a Netlify
    // background function so Google Apps Script contention cannot fail or
    // delay a completed transfer.
    const sheetPayload = {
      reference: tx.referenceId,
      type: 'TRANSFER',
      fromAccount: lockedFromAccount.accountNumber,
      toAccount: lockedToAccount?.accountNumber ?? data.toAccountNumber,
      amount: Number(tx.amount),
      balance: Number(fromBalanceAfter),
      toBalance: toBalanceAfter,
      status: String(tx.status).toUpperCase(),
      fee: Number(tx.fee ?? 0),
      description: data.description,
      transferType: data.transferType,
      bankCode: data.transferType === 'internal' ? '' : destinationCode,
      method: data.transferType === 'internal'
        ? 'internal'
        : data.transferType === 'virtual_account'
          ? 'virtual_account'
          : data.transferType === 'ewallet'
            ? 'ewallet'
            : data.method,
    }

    let sheetsSync: { success: boolean; error?: string } = { success: false, error: 'not attempted' }
    try {
      sheetsSync = await logTransferToGoogleSheet(sheetPayload)
      if (!sheetsSync.success) console.warn('[Google Sheets][TRANSFER] post-commit logging failed:', sheetsSync.error)
    } catch (sheetError) {
      sheetsSync = { success: false, error: String(sheetError) }
      console.warn('[Google Sheets][TRANSFER] post-commit logger exception:', String(sheetError))
    }

    return {
      transaction: tx,
      balanceAfter: fromBalanceAfter,
      toBalance: toBalanceAfter,
      toAccount: lockedToAccount
        ? { fullName: lockedToAccount.fullName, accountNumber: lockedToAccount.accountNumber }
        : { fullName: data.transferType === 'ewallet' ? `${destinationCode || 'E-Wallet'} • ${data.toAccountNumber}` : data.toAccountNumber, accountNumber: data.toAccountNumber },
      fraud: result.fraud,
      sheetsSync,
    }
  })

export const doQrisPayment = createServerFn({ method: 'POST' })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context, data }: { context: any; data: { merchantName: string; amount: number; qrisCode: string; pin: string } }) => {
    const { user } = context

    const assertQrisAvailable = async (stage: string) => {
      const service = await getGoogleServiceStatus('QRIS')
      if (!service.success) throw new Error(`QRIS tidak dapat diverifikasi dari Google Sheet pada ${stage}. Pembayaran diblokir demi keamanan.`)
      const status = String(service.status || 'UNKNOWN').trim().toUpperCase()
      if (service.enabled !== true || ['MAINTENANCE', 'GANGGUAN', 'UNKNOWN'].includes(status)) {
        throw new Error(service.message || `QRIS sedang ${status.toLowerCase()}. Silakan gunakan layanan lain.`)
      }
    }

    await assertQrisAvailable('before-pin')

    const [fromAccount] = await db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.identityUserId, user.id))
      .limit(1)

    if (!fromAccount) throw new Error('Akun tidak ditemukan')

    // QRIS uses the same server-side account PIN hash.
    assertTransactionPin(data.pin, fromAccount.pin)

    if (data.amount <= 0) throw new Error('Nominal harus lebih dari 0')
    if (data.amount > fromAccount.balance) throw new Error('Saldo tidak mencukupi')

    await assertQrisAvailable('immediately-before-transaction')

    const refId = `QR-${randomUUID()}`

    const result = await db.transaction(async (txDb) => {
      const [lockedFrom] = await txDb
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.id, fromAccount.id))
        .for('update')

      if (!lockedFrom) throw new Error('Akun tidak ditemukan')
      if (data.amount > lockedFrom.balance) throw new Error('Saldo tidak mencukupi')

      const balanceAfter = lockedFrom.balance - data.amount
      const [tx] = await txDb.insert(transactions).values({
        referenceId: refId,
        fromAccountId: lockedFrom.id,
        type: 'qris',
        status: 'success',
        amount: data.amount,
        merchantName: data.merchantName,
        qrisCode: data.qrisCode,
        fee: 0,
      }).returning()

      await txDb.update(bankAccounts)
        .set({ balance: balanceAfter, updatedAt: new Date() })
        .where(eq(bankAccounts.id, lockedFrom.id))

      await txDb.insert(auditLogs).values({
        accountId: lockedFrom.id,
        action: 'qris_payment',
        detail: `QRIS ${data.amount} ke ${data.merchantName}`,
      })

      return { tx, balanceAfter }
    })

    const qrisSheetPayload = {
      reference: String(result.tx.referenceId),
      event: 'QRIS',
      type: 'QRIS',
      fromAccount: String(fromAccount.accountNumber),
      toAccount: String(data.merchantName || ''),
      amount: Number(data.amount),
      balance: Number(result.balanceAfter),
      status: String(result.tx.status || 'success').toUpperCase(),
      fee: Number(result.tx.fee ?? 0),
      description: `QRIS ${data.amount} ke ${data.merchantName}`,
      transferType: 'qris',
      method: 'qris',
      merchantName: data.merchantName,
      qrisCode: data.qrisCode,
    }

    let sheetsSync: { success: boolean; error?: string } = { success: false, error: 'not attempted' }
    try {
      sheetsSync = await logQrisToGoogleSheet(qrisSheetPayload)
      if (!sheetsSync.success) console.warn('[Google Sheets][QRIS] post-commit logging failed:', sheetsSync.error)
    } catch (sheetError) {
      sheetsSync = { success: false, error: String(sheetError) }
      console.warn('[Google Sheets][QRIS] post-commit logger exception:', String(sheetError))
    }

    return {
      transaction: result.tx,
      balanceAfter: result.balanceAfter,
      sheetsSync,
    }
  })

export const getTransactionHistory = createServerFn({ method: 'GET' })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    const { user } = context

    const [account] = await db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.identityUserId, user.id))
      .limit(1)

    if (!account) return []

    const txs = await db
      .select()
      .from(transactions)
      .where(or(eq(transactions.fromAccountId, account.id), eq(transactions.toAccountId, account.id)))
      .orderBy(desc(transactions.createdAt))
      .limit(50)

    const accountIds = Array.from(new Set(txs.flatMap((tx) => [tx.fromAccountId, tx.toAccountId]).filter((id): id is number => typeof id === 'number')))
    const accountRows = accountIds.length
      ? await db.select({ id: bankAccounts.id, accountNumber: bankAccounts.accountNumber }).from(bankAccounts)
      : []
    const accountMap = new Map(accountRows.map((row) => [row.id, row.accountNumber]))

    return txs.map((tx) => ({
      ...tx,
      direction: tx.fromAccountId === account.id ? 'out' : 'in',
      currentAccountNumber: account.accountNumber,
      fromAccountNumber: tx.fromAccountId ? accountMap.get(tx.fromAccountId) ?? '' : '',
      toAccountNumber: tx.toAccountId ? accountMap.get(tx.toAccountId) ?? '' : '',
    }))
  })

export const lookupAccount = createServerFn({ method: 'POST' })
  .middleware([requireAuthMiddleware])
  .handler(async ({ data }: { data: { accountNumber: string } }) => {
    const [account] = await db
      .select({ fullName: bankAccounts.fullName, accountNumber: bankAccounts.accountNumber })
      .from(bankAccounts)
      .where(eq(bankAccounts.accountNumber, data.accountNumber))
      .limit(1)

    return account ?? null
  })

import { createServerFn } from '@tanstack/react-start'
import { db } from '../../db/index.js'
import { bankAccounts } from '../../db/schema.js'
import { requireAuthMiddleware } from '../middleware/identity.js'
import { eq } from 'drizzle-orm'
import { randomInt } from 'crypto'

function generateAccountNumber(): string {
  return '8' + randomInt(1_000_000_000, 10_000_000_000).toString()
}

function luhnCheckDigit(value: string): string {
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

function generateDebitCard(): { brand: string; number: string } {
  const brand = randomInt(0, 2) === 0 ? 'VISA' : 'MASTERCARD'
  const prefix = brand === 'VISA' ? '4' : String(randomInt(51, 56))
  const body = prefix + Array.from({ length: 15 - prefix.length }, () => randomInt(0, 10)).join('')
  return { brand, number: body + luhnCheckDigit(body) }
}

export const getOrCreateAccount = createServerFn({ method: 'GET' })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    const { user } = context
    const existing = await db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.identityUserId, user.id))
      .limit(1)

    if (existing.length > 0) return existing[0]

    const metadata = (user as any).userMetadata || (user as any).user_metadata || {}
    const fullName = String(metadata.full_name || user.name || user.email.split('@')[0]).trim()
    const phone = String(metadata.phone || '').trim()
    const debitCard = metadata.card_number ? { brand: String(metadata.card_brand || 'VISA'), number: String(metadata.card_number) } : generateDebitCard()

    // Account creation is idempotent for the Identity user. If two browser
    // requests race after signup, the unique identityUserId constraint makes
    // one insert win; the loser re-reads the account and returns it.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const [account] = await db
          .insert(bankAccounts)
          .values({
            identityUserId: user.id,
            accountNumber: generateAccountNumber(),
            fullName,
            email: user.email,
            phone,
            balance: 50000000,
            debitCardNumber: debitCard.number,
            debitCardBrand: debitCard.brand,
          })
          .returning()
        if (account) return account
      } catch (error) {
        const retry = await db
          .select()
          .from(bankAccounts)
          .where(eq(bankAccounts.identityUserId, user.id))
          .limit(1)
        if (retry.length > 0) return retry[0]
        if (attempt === 2) throw error
      }
    }

    throw new Error('Gagal membuat rekening otomatis.')
  })

export const updateProfile = createServerFn({ method: 'POST' })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context, data }: { context: any; data: { fullName?: string; phone?: string; username?: string } }) => {
    const { user } = context
    const [account] = await db
      .update(bankAccounts)
      .set({
        fullName: data.fullName,
        phone: data.phone,
        username: data.username,
        updatedAt: new Date(),
      })
      .where(eq(bankAccounts.identityUserId, user.id))
      .returning()
    return account
  })

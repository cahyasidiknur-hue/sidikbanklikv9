ALTER TABLE "bank_accounts" ADD COLUMN IF NOT EXISTS "debit_card_number" text;
ALTER TABLE "bank_accounts" ADD COLUMN IF NOT EXISTS "debit_card_brand" text DEFAULT 'VISA';
CREATE UNIQUE INDEX IF NOT EXISTS "bank_accounts_debit_card_number_unique" ON "bank_accounts" ("debit_card_number") WHERE "debit_card_number" IS NOT NULL;

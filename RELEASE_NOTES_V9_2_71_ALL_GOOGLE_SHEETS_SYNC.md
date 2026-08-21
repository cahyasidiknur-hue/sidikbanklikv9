# SIDIKBank v9.2.71 — ALL GOOGLE SHEETS SYNC

- Transfer internal/interbank/RTGS remains logged to Transfer + Mutasi Bank + Saldo Rekening.
- BI-FAST transfers are additionally mirrored to the dedicated BI-FAST sheet without duplicating Mutasi/Saldo rows.
- QRIS remains logged to QRIS + Mutasi Bank + Saldo Rekening.
- Login, logout, registration, password, PIN, profile, device logs, IP logs, mutation, balance, and transaction events remain routed through the Google Sheets logger.
- Netlify logger now preserves DEVICE_LOGS, IP_LOGS, and MUTASI_BATCH event types instead of falling back to MUTASI.
- Apps Script remains idempotent by reference/direction/account for ledger writes.

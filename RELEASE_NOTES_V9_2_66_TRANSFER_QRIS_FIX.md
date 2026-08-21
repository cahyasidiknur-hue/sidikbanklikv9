# SIDIKBank v9.2.66 — Transfer & QRIS Financial Logging Fix

## Transfer
- Removed fire-and-forget `googleSheetsTransfer-background` from the real transfer path.
- Transfer now commits to the database first, then synchronously sends the authoritative audit event to Google Apps Script with retries.
- The DB transfer is never rolled back just because the audit sink is temporarily unavailable.
- The response exposes `sheetsSync` for diagnostics.

## QRIS
- QRIS now writes its successful transaction to Google Sheets after the DB commit.
- QRIS uses the same signed Google Apps Script request path as financial transfer logging.
- Google Apps Script's existing `writeQrisMutation()` creates the QRIS OUT mutation and SALDO snapshot idempotently.
- QRIS availability continues to be checked against the QRIS service row before PIN and immediately before the DB transaction.

## Security
- No client/browser call is trusted for Transfer or QRIS financial logging.

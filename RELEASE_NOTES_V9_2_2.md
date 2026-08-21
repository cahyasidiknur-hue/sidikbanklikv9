# SIDIKBank v9.2.2 — Busy Lock / Transfer UX Fix

- Google Sheets transfer logging is queued to a Netlify background function and no longer blocks the completed banking transfer response.
- Apps Script deduplication uses targeted TextFinder searches instead of loading entire MUTASI/SALDO sheets.
- Removed SpreadsheetApp.flush() while ScriptLock is held.
- Retry backoff uses longer staggered delays and reduced warning noise.
- Existing transfer idempotency is preserved by reference/direction/account.

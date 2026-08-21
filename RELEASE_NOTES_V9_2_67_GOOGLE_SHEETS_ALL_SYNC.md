# SIDIKBank v9.2.67 — Google Sheets Unified Sync

Based on v9.2.66. This release keeps the existing Google Sheets schema and Apps Script event handlers, while fixing the server-side QRIS/TRANSFER bridge and making the Google Sheets connection consistent.

## Authoritative transaction logging
- TRANSFER is logged server-side after the database transaction commits.
- QRIS is logged server-side after the database transaction commits.
- Apps Script verifies HMAC signatures for financial events.
- Apps Script creates TRANSFER/QRIS rows plus MUTASI and SALDO with reference/direction/account de-duplication.
- Client-side duplicate QRIS logging was removed.

## Other Google Sheets events
LOGIN, LOGOUT, REGISTRASI, PASSWORD, PIN, PROFILE, DEVICE_LOGS, IP_LOGS, BI_FAST, MUTASI, SALDO and MUTASI_BATCH remain routed through the Google Sheets logger in the existing architecture.

## Important configuration
Netlify must have:
- GOOGLE_SCRIPT_URL = deployed Google Apps Script Web App URL ending in /exec

Google Apps Script must point to the same spreadsheet and keep the sheet names defined in Code.gs.

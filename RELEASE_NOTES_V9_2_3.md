# SIDIKBank v9.2.3 — Netlify Build Hotfix

- Fixed the Netlify background Google Sheets function import.
- Added a local Netlify-function copy of the server-side Google Sheets bridge so the function bundle resolves reliably.
- Kept Google Sheets logging out of the banking transaction response path.
- Existing retry/idempotency behavior is preserved.

## Deployment

Deploy the entire project. The Google Apps Script `/exec` URL remains unchanged.

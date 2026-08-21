# SIDIKBank v9.2.52 — Email Confirmation / Signup Session Fix

- Confirmation links with `#confirmation_token=...` are handled explicitly with `confirmEmail()` before the generic callback handler.
- A successful email confirmation establishes the browser Identity session and redirects to `/dashboard`.
- Confirmation callback failures are now surfaced as a dedicated error instead of silently returning to the login form.
- Existing maintenance, Google Sheets logging, transfer, QRIS, and authentication changes are preserved.

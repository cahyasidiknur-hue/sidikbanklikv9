# SIDIKBank Google Sheets Only Mode

All logging and financial audit writes use only the Google Apps Script Web App `/exec`.

Required Netlify variable:
- `GOOGLE_SCRIPT_URL`

Not required:
- `GOOGLE_SHEETS_SHARED_SECRET`
- HMAC query parameters `sidik_ts` / `sidik_sig`

Security note: without request signing, anyone who obtains the Web App URL may submit logger events. Keep the deployment URL private/rotatable where possible.

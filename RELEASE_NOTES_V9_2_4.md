# SIDIKBank v9.2.4 — Netlify Function Name Fix

- Removed `netlify/functions/googleSheets.server.mts` because the dot in the filename makes Netlify treat it as a serverless function named `googleSheets.server`, which is rejected during deployment.
- Moved the transfer logging helper to `netlify/lib/googleSheetsTransfer.server.mts`.
- Updated `googleSheetsTransfer-background.mts` to import the helper from `../lib/googleSheetsTransfer.server.mts`.
- Kept `google-sheets-server.mts` as the valid authentication/audit Netlify function.
- No Google Apps Script URL change is required.

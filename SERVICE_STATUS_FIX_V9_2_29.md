# SIDIKBank v9.2.29 — SERVICE STATUS FIX

- Panel Transfer now reads SERVICE STATUS through the authenticated server function `getTransferServiceStatuses()` instead of relying on a public Netlify function route.
- Confirmation checks Google Sheet status again immediately before opening PIN.
- Google Apps Script reads displayed Status/Enabled values from `SERVICE STATUS`, so dropdown values and boolean TRUE/FALSE are interpreted exactly as shown in the Sheet.
- `service-status` response includes spreadsheet name/ID for deployment verification.
- All services remain controlled by SERVICE STATUS: INTERNAL, INTERBANK, BI_FAST, QRIS, EWALLET, VIRTUAL_ACCOUNT, RTGS.
- Owner Lock is not added.

# BI-FAST Maintenance Fix v9.2.25

Root cause fixed: the previous Google Sheet maintenance check only blocked the Google Sheets logging path. The actual Netlify `doTransfer` database transaction could still complete before the logger rejected the event.

v9.2.25 checks `SERVICE STATUS / BI_FAST` from Google Apps Script **before any PIN verification, balance mutation, transaction insert, or success response**.

If BI_FAST is `MAINTENANCE`, `GANGGUAN`, or `Enabled = FALSE`, the transfer is rejected.

Also added `/api/service-status?code=BI_FAST` so the frontend can display/disable BI-FAST from the same Google Sheet source.

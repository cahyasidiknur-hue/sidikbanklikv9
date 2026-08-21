# SIDIKBank v9.2.70 — RTGS / QRIS / SERVICE STATUS patch

- Transfer UI now reads all required SERVICE STATUS codes: INTERNAL, INTERBANK, BI_FAST, RTGS, EWALLET, VIRTUAL_ACCOUNT.
- RTGS transfers require INTERBANK + RTGS.
- BI-FAST transfers require INTERBANK + BI_FAST.
- QRIS remains governed by QRIS service status.
- Google Sheets SERVICE STATUS reads now retry transient failures and report received service codes when a code is missing.
- Apps Script read-only `service-status` and `sidikbank-status` routes are handled before unrelated spreadsheet initialization.
- Version bumped to 9.2.70.

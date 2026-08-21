# v9.2.37 — BI-FAST-only SERVICE STATUS guard

Google Sheet SERVICE STATUS is used as a transaction gate only for BI-FAST.
INTERNAL, INTERBANK/RTOL, EWALLET, VIRTUAL_ACCOUNT, RTGS and QRIS are not blocked
by SERVICE STATUS.

The login SIDIKBank maintenance flow remains separate and continues to use
SIDIKBANK MAINTENANCE / SIDIKBANK STATUS.

This fixes the case where a MUTASI internal event was rejected as:
SERVICE_UNAVAILABLE / INTERNAL / MAINTENANCE.

# v9.1.7 — Synchronized with uploaded CGS v9.1.2

Basis:
- Google Apps Script was taken directly from the uploaded `SidikBank_v9_1_2_Code(1).gs`.
- Existing v9.1.2 routing/schema/formatting was preserved.
- Added multi-user Online Status using LOGIN/LOGOUT only.
- Registrasi, Transfer, SALDO, BI-FAST and QRIS no longer change user online presence.
- Online Status keeps one row per user and counts simultaneous ONLINE users.
- LOGOUT event is supported by the Apps Script.
- The Netlify app must send `event/type: LOGOUT` on logout for OFFLINE to be reflected.

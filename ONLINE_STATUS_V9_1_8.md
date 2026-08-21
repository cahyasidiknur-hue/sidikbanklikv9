# SIDIKBank v9.1.8 — Multi-User Online Status (CGS v9.1.2 base)

- Uses CGS v9.1.2 as the source basis.
- LOGIN SUCCESS => the matching user row in `Online Status` becomes ONLINE.
- LOGOUT => the matching user row becomes OFFLINE.
- Multiple users can be ONLINE simultaneously.
- REGISTRASI, SALDO, TRANSFER, BI-FAST, QRIS, PROFILE, etc. do not modify authentication status.
- Heartbeat does not modify per-user status.
- `Online Status` keeps identity, login/logout timestamps, device and IP for each user.
- `ONLINE/OFFLINE` dropdown is applied to the Status column.

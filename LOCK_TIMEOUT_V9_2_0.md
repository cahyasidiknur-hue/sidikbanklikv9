# SIDIKBank v9.2.1 — Realtime Transfer Logger Fix

Basis: v9.1.8 multi-user Online Status.

Fixes:
- Logger version 9.2.0.
- Short/retry ScriptLock instead of waiting 30 seconds.
- LOGIN/LOGOUT use a fast Online Status path and do not wait on the main transaction lock.
- Lock release is safe in error paths.
- Client-side helper can retry transient Busy/lock responses.
- Transactional flows remain protected by a lock; this change does not remove atomic locking from transaction code.
- Multi-user Online Status remains per-user.


Additional v9.2.1 fixes:
- Fixed recursive releaseLockSafe_() so ScriptLock is actually released.
- Fixed the fast LOGIN/LOGOUT path to use getSpreadsheet() correctly.
- TRANSFER/BI-FAST/MUTASI/other writes now acquire the short ScriptLock before sheet access.
- Netlify Google Sheets logger retries transient 408/429/5xx/lock/network failures.
- Client mutation logging retries transient logger failures; transfer references remain idempotent.
- Package version is 9.2.0.

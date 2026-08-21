# SIDIKBank v9.1.1 — Profile Update Fix

## Root cause
The profile page called `identityUser.update(...)`. The Netlify Identity browser `User` object used by this application does not expose an `update()` method, so the browser raised:

`update is not a function`

## Fix
- Removed the invalid `identityUser.update(...)` call.
- Profile changes now use the authenticated `updateProfile` server function.
- `fullName`, `phone`, and `username` are persisted to `bank_accounts`.
- Debit card number and brand remain read-only because they are generated automatically at registration.
- Language and display mode remain local browser preferences.
- Google Sheets profile logging remains enabled.

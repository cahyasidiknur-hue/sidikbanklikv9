# SIDIKBank v9.1.5 — Username Login Fix

- Login resolver now checks bank_accounts first.
- If legacy rows have blank username/phone, it falls back to Netlify Identity user metadata.
- Direct login function receives the same fallback.
- Email login remains unchanged.
- No passwords are sent to the identifier resolver.

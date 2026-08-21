# SIDIKBank v9.2.54 — Identity Confirmation Fix

## Root cause
The deployed project contained `netlify/functions/identity.mts`, an Identity lifecycle handler subscribed to `userSignup`. Netlify invokes Identity event handlers automatically after signup confirmation, even when the Netlify UI's Identity notifications webhook field is empty. A failure in that handler can surface to the user as `Failed to handle signup webhook` during email confirmation.

## Fix
- Removed `netlify/functions/identity.mts` entirely.
- Email confirmation no longer depends on any application Identity event function.
- `src/lib/identity-context.tsx` now uses the canonical `handleAuthCallback()` flow for confirmation/recovery/invite/OAuth callbacks.
- Account creation remains in `src/lib/account.ts` and occurs after authentication when `/dashboard` loads.
- `getOrCreateAccount()` remains idempotent by `identityUserId`.

## Expected flow
Signup -> confirmation email -> Netlify Identity verification -> browser session -> `/dashboard` -> `getOrCreateAccount()` -> bank account.

The Netlify Identity Notifications webhook can remain `Not set`.

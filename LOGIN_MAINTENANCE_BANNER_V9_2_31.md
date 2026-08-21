# SIDIKBank v9.2.31 - Maintenance Banner

Fixes the login UI so Google Sheet maintenance status is visibly shown on the login panel.

- Displays a prominent `SIDIKBank sedang MAINTENANCE` banner.
- Shows the configured Google Sheet message as a scrolling marquee.
- Explains that login is disabled until status returns to NORMAL.
- Keeps the existing `/api/sidikbank-status` polling and pre-login guard.
- No owner-lock feature is added.

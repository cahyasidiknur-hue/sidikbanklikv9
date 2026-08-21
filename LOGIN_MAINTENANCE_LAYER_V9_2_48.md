# SIDIKBank v9.2.48 — Fullscreen Google Sheet Maintenance Layer

- Login page now shows a fullscreen maintenance layer when the authoritative Google Sheet status is blocked/maintenance.
- The layer prevents interaction with the login form by covering the entire viewport.
- `Message Berjalan` from `SIDIKBANK MAINTENANCE` is shown in the layer and as a scrolling marquee.
- The browser checks `/api/sidikbank-status` every 5 seconds and on window focus.
- When Google Sheet returns to NORMAL/enabled, the layer disappears automatically.
- Login remains protected by an authoritative status re-check immediately before authentication.
- Bundled Google Apps Script is updated to the validation-safe v9.2.48 baseline.

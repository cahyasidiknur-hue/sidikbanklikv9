# SIDIKBank v9.2.30 — Login Maintenance Google Sheet Fix

Perbaikan alur maintenance -> login. Login sekarang membaca `SIDIKBANK STATUS` melalui endpoint `/api/sidikbank-status` sebelum Netlify Identity login. Jika status `MAINTENANCE`/`GANGGUAN`, `Enabled=FALSE`, atau Google Sheet tidak dapat diverifikasi, login diblokir. Frontend polling 5 detik + pengecekan ulang tepat sebelum login. Server login function juga memiliki guard fail-closed.

Google Apps Script tetap menjadi sumber status melalui `action=sidikbank-status`.

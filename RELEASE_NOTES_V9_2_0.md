# SIDIKBank v9.2.1 — Realtime Google Sheets Lock Hotfix

## Fix utama
- `ensureHeaders()` sekarang memiliki hot path: jika header sudah benar, tidak melakukan formatting/migrasi/clear validation pada setiap request.
- Formatting sheet dipindahkan keluar dari jalur transfer realtime; formatting hanya dilakukan saat sheet baru/schema berubah, saat `onEdit`, atau melalui `repairLoggerSheets()`.
- ScriptLock tetap dipakai untuk write/idempotency, tetapi waktu lock menjadi jauh lebih pendek.
- Retry Google Apps Script dinaikkan menjadi 5 percobaan dengan exponential backoff yang tetap terbatas.
- Transfer server tetap menganggap transaksi bank sudah sukses walaupun audit logger sementara bermasalah; logger melakukan retry dan deduplikasi berdasarkan reference/direction/account.

## Dampak
Error `Busy: another request is being processed. Please retry.` tidak lagi dipicu oleh formatting Google Sheets pada setiap transfer. Transfer berikutnya dapat masuk tanpa menunggu maintenance sheet yang berat.

## Deployment
1. Update `google-apps-script/Code.gs` ke Web App deployment baru.
2. URL `/exec` tetap sama.
3. Redeploy Netlify agar fungsi dan server bridge menggunakan v9.2.1.
4. Jika ingin merapikan tampilan sheet setelah update, jalankan `repairLoggerSheets()` satu kali.

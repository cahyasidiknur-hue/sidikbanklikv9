# SIDIKBank v9.2.27 — SERVICE STATUS Google Sheet Real Sync

Perubahan utama:
- Google Sheet `SERVICE STATUS` menjadi sumber status layanan yang authoritative.
- Frontend membaca `/.netlify/functions/service-status?code=...` tanpa cache.
- Polling status transfer setiap 5 detik dan refresh saat window kembali fokus.
- Konfirmasi PIN melakukan pembacaan status terbaru sebelum membuka PIN.
- Server transfer membaca Google Sheet sebelum PIN dan membaca ulang tepat sebelum INSERT transaksi.
- Jika Google Sheet gagal dibaca, transfer fail-closed.
- `FALSE`, `0`, `NO`, `OFF`, `DISABLED` diperlakukan sebagai disabled.
- `NORMAL` + Enabled TRUE hanya kondisi yang mengizinkan transaksi.
- `MAINTENANCE`, `GANGGUAN`, `UNKNOWN`, atau disabled memblokir transaksi.
- BI_FAST menggunakan baris `BI-FAST / BI_FAST` dari `SERVICE STATUS`.

Penting:
- `GOOGLE_SCRIPT_URL` pada Netlify harus menunjuk ke Web App `/exec` yang terhubung ke spreadsheet SIDIKBank yang sama.
- Setelah mengubah environment variable Netlify, deploy ulang site.

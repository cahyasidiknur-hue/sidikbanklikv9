# SIDIKBank v9.2.26 — SERVICE STATUS follows Google Sheet

## Sumber status
Google Sheet `SERVICE STATUS` adalah sumber status layanan yang authoritative.

Status yang dibaca:
- INTERNAL
- INTERBANK
- BI_FAST
- QRIS
- EWALLET
- VIRTUAL_ACCOUNT
- RTGS

Nilai `Status = MAINTENANCE` atau `GANGGUAN`, atau `Enabled = FALSE`, berarti layanan diblokir.

## Frontend
Halaman Transfer membaca status melalui server function setiap 10 detik. Jika status Google Sheet berubah, tombol/opsi layanan ikut berubah tanpa rebuild frontend.

## Backend
`doTransfer` membaca status Google Sheet sebelum PIN, saldo, insert transaksi, atau mutasi database. Jika status tidak dapat diverifikasi, transfer diblokir (fail closed).

## BI-FAST
Jika Google Sheet berisi:
- Code: `BI_FAST`
- Status: `MAINTENANCE`
- Enabled: `FALSE`

maka BI-FAST tidak bisa dipilih/dilanjutkan dan transfer langsung ditolak sebelum database berubah.

## Deploy
1. Deploy Google Apps Script `google-apps-script/Code.gs` v9.2.26.
2. Pastikan Netlify environment variable `GOOGLE_SCRIPT_URL` menunjuk ke URL `/exec` deployment tersebut.
3. Deploy ZIP ini ke Netlify.
4. Refresh/login ulang.
5. Ubah status di Google Sheet `SERVICE STATUS`; panel Transfer akan mengikuti perubahan sekitar 10 detik.

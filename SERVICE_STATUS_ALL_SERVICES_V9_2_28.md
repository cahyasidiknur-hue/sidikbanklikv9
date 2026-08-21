# SIDIKBank v9.2.28 — SERVICE STATUS Semua Layanan

Google Sheet `SERVICE STATUS` adalah sumber status authoritative untuk seluruh layanan yang didukung aplikasi.

## Mapping layanan
- `INTERNAL` -> Sesama Bank
- `INTERBANK` + `BI_FAST` -> Antar Bank BI-FAST (keduanya harus NORMAL + TRUE)
- `INTERBANK` + `RTGS` -> Antar Bank Real Time Online (keduanya harus NORMAL + TRUE)
- `VIRTUAL_ACCOUNT` -> Virtual Account
- `EWALLET` -> E-Wallet
- `QRIS` -> QRIS

## Aturan blokir
Layanan diblokir bila:
- Status = `MAINTENANCE`
- Status = `GANGGUAN`
- Status = `UNKNOWN`
- Enabled bukan `TRUE`
- Google Sheet tidak dapat dibaca (fail closed)

Pemeriksaan dilakukan pada frontend dan backend, termasuk pemeriksaan ulang tepat sebelum transaksi database dibuat.

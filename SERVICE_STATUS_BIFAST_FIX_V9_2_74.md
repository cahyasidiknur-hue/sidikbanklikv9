# SIDIKBank v9.2.74 — BI-FAST reads Google Sheet status directly

Perbaikan utama:
- BI-FAST sekarang hanya menggunakan row `Code = BI_FAST` pada sheet `SERVICE STATUS`.
- Status `INTERBANK` tidak lagi ikut memblokir BI-FAST.
- Endpoint Apps Script mendukung `action=service-status&code=BI_FAST` sehingga server membaca baris BI-FAST secara langsung.
- `Status = MAINTENANCE/GANGGUAN` atau `Enabled = FALSE` pada BI_FAST langsung memblokir BI-FAST.
- Saat `NORMAL + TRUE`, BI-FAST dapat digunakan.
- Frontend dan backend menggunakan aturan yang sama.
- Google Sheet tetap menjadi sumber status authoritative; tidak perlu rebuild frontend untuk mengganti status.

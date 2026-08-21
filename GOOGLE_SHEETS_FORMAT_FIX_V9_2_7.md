# SIDIKBank v9.2.7 — Mutasi Direction Fix

- Memperbaiki schema row `Mutasi Bank` agar `Direction` selalu `IN` atau `OUT`.
- Event `MUTASI` tidak lagi ditulis dua kali oleh jalur generic `doPost`; row mutasi hanya dibuat oleh `writeGenericMutation()` / `writeMutationBatch()`.
- Memperbaiki kasus lama ketika kolom Direction berisi `SUCCESS`, `FAILED`, atau `PENDING`.
- Saat spreadsheet dibuka atau menu Rapikan Semua Sheet dijalankan, row lama diperbaiki otomatis berdasarkan `Rekening Mutasi` dibandingkan dengan `Dari Rekening` / `Ke Rekening`.
- Warna: IN hijau, OUT merah, MUTASI orange, Status SUCCESS hijau / FAILED merah / PENDING kuning.


# SIDIKBank v9.2.8 — GLOBAL TEXT COLORS

Perubahan:
- Menambahkan `applyGlobalTextColors_(sheet)`.
- SUCCESS selalu hijau di semua sheet.
- FAILED selalu merah di semua sheet.
- PENDING selalu orange/cokelat di semua sheet.
- IN selalu hijau di semua sheet.
- OUT selalu merah di semua sheet.
- MUTASI selalu orange.
- ONLINE selalu hijau.
- OFFLINE selalu merah.
- Warna yang diubah adalah warna tulisan + bold; background/dropdown chip tetap mengikuti format sheet.
- Aturan global dipasang setelah formatting sheet sehingga konsisten di seluruh sheet.
- LOGGER_VERSION menjadi 9.2.8.

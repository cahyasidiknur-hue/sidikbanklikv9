# SIDIKBank v9.2.9 — Global Text Color Fix

Perbaikan warna tulisan global pada seluruh sheet.

Nilai yang sama sekarang memakai conditional formatting `whenTextEqualTo`, bukan formula `A2`, sehingga nilai di kolom mana pun dapat dikenali dengan benar.

- SUCCESS = hijau
- FAILED = merah
- PENDING = orange/cokelat
- IN = hijau
- OUT = merah
- MUTASI = orange
- ONLINE = hijau
- OFFLINE = merah

Aturan global v9.2.8 yang menggunakan formula A2 dibersihkan saat formatting agar tidak konflik. Aturan chip/kolom lain tetap dipertahankan.

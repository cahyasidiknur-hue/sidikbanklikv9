# SIDIKBank v9.2.6 — Mutasi IN/OUT Format Fix

Perubahan pada `google-apps-script/Code.gs`:

- Direction pada sheet **Mutasi Bank** memakai pilihan `IN` dan `OUT`.
- Nilai lama `in`, `In`, `IN` dinormalisasi menjadi `IN`.
- Nilai lama `out`, `Out`, `OUT` dinormalisasi menjadi `OUT`.
- Semua variasi huruf IN mendapat warna hijau yang sama.
- Semua variasi huruf OUT mendapat warna merah yang sama.
- Kolom Direction tetap center dan Type/Status/Method tetap menggunakan warna chip masing-masing.
- Menu **Format Warna Semua Sheet** ditambahkan.
- Versi logger menjadi `9.2.6`.
- Tidak mengubah format payload frontend: perubahan IN/OUT hanya pada tampilan/nilai logger Google Sheets.

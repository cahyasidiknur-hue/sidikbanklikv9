# SIDIKBank Profile History Routing Fix v9.1.2

## Fix
Edit Profile tidak lagi dicatat sebagai `MUTASI` / `Mutasi Bank` ketika frontend mengirim payload lama seperti:

- `event: MUTASI, type: PROFILE`
- `event: MUTASI, type: PROFILE_UPDATE`
- `event: MUTASI, action: EDIT_PROFILE`
- `event: MUTASI, profileUpdate: true`

Payload tersebut sekarang dinormalisasi menjadi event `PROFILE` dan ditulis ke sheet `Profile History`.

## Protection
`writeGenericMutation()` juga memiliki guard tambahan agar event PROFILE tidak pernah membuat baris Mutasi Bank jika fungsi dipanggil langsung.

## Test
Jalankan `testProfileEventRouting()` dari Apps Script Editor. Test ini tidak menulis transaksi; hanya memeriksa routing payload ke `PROFILE`.

## Expected flow
`Edit Profile -> PROFILE -> Profile History`

Transfer/BI-FAST/QRIS tetap menggunakan jalur mutasi sesuai fungsi transaksi masing-masing.

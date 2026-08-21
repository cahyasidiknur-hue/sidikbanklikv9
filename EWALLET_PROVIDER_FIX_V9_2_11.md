# E-Wallet Provider Fix v9.2.11

- E-Wallet transfers now carry the selected provider (DANA/GOPAY/LINKAJA/OVO/SHOPEEPAY) as the destination code.
- The stale BCA bank selection can no longer overwrite E-Wallet provider data.
- Transfer success result shows the E-Wallet provider instead of BCA.
- Google Sheets Transfer/Mutasi receives the provider in Bank Code for E-Wallet transactions.
- E-Wallet method remains `ewallet` and Jenis Transfer remains `E-Wallet`.
- Existing bank and virtual-account transfer behavior is preserved.

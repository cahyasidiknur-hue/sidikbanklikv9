# DigiCert UI Update

Updated the SIDIKBank DigiCert-style security modal to visually match the supplied reference:

- compact centered certificate panel
- darkened overlay/backdrop
- DigiCert-style header and wordmark treatment
- English language selector
- 12-row certificate information table
- compact typography and spacing matching the reference
- responsive behavior for mobile screens
- click outside / close button to dismiss
- footer badge retained as the entry point

Files changed:
- `src/routes/__root.tsx`
- `src/styles.css`

Note: the certificate panel is a front-end UI representation. It does not itself establish or verify a real DigiCert certificate.

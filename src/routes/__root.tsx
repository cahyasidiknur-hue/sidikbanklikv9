import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
import { IdentityProvider } from '../lib/identity-context'
import { useState } from 'react'
import '../styles.css'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'SIDIKBank — Digital Banking Simulator' },
    ],
    links: [
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Rajdhani:wght@600;700&display=swap' },
    ],
  }),
  shellComponent: RootDocument,
})

const certificateRows = [
  ['ENCRYPTED SITE', '✓ https://sidikbankv1.netlify.app/'],
  ['ORGANIZATION NAME', '✓ PT Bank SIDIK NIAGA Tbk.'],
  ['LOCATION VERIFIED', '✓ BANTEN, INDONESIA'],
  ['TLS/SSL CERTIFICATE', '✓ Expires: 09-Oct-2028'],
  ['CERTIFICATE TYPE', '✓ DigiCert SSL Certificate'],
  ['REGISTRATION', '✓ Confirmed'],
  ['ADDRESS', '✓ Confirmed'],
  ['EMAIL ADDRESS', '✓ Confirmed'],
  ['DOMAIN OWNERSHIP', '✓ Confirmed'],
  ['WARRANTY LEVEL', '✓ $1.75 million USD'],
  ['VERIFIED CUSTOMER', '✓ 4+ years'],
  ['MALWARE SCAN', '✓ Last scanned: 28-Jul-2028'],
]

function RootDocument({ children }: { children: React.ReactNode }) {
  const [showCert, setShowCert] = useState(false)

  return (
    <html lang="id">
      <head>
        <HeadContent />
      </head>
      <body>
        <IdentityProvider>{children}</IdentityProvider>

        <footer className="digicert-footer">
          <button
            type="button"
            className="digicert-badge"
            onClick={() => setShowCert(true)}
            aria-label="Lihat informasi keamanan situs"
          >
            <span className="digicert-lock">🔒</span>
            <span className="digicert-wordmark">digicert</span>
          </button>
          <div className="digicert-copy">
            Copyright © 2020 SIDIK Niaga. All right reserved. PT Bank SIDIK Niaga Tbk is licensed &amp; supervised by the Financial Services Authority (Otoritas Jasa Keuangan) &amp; Bank Indonesia and is an insured member of Indonesia Deposit Insurance Corporation (IDIC/LPS).
            <br />
            The maximum deposit amount guaranteed by IDIC/LPS per customer per bank is IDR 2 billion. To find out the IDIC/LPS Guarantee Interest Rate, please access <span>www.lps.go.id</span>
          </div>
        </footer>

        {showCert && (
          <div
            className="digicert-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="Security certificate information"
            onClick={() => setShowCert(false)}
          >
            <section className="digicert-modal" onClick={(event) => event.stopPropagation()}>
              <button
                type="button"
                className="digicert-close"
                onClick={() => setShowCert(false)}
                aria-label="Tutup"
              >
                ×
              </button>

              <div className="digicert-head">
                <div className="digicert-title">
                  <h2>This site is secure.</h2>
                  <p>www.cimbocto.co.id is validated as a secure site for sending and receiving sensitive data.</p>
                </div>
                <div className="digicert-brand" aria-label="DigiCert">
                  <span className="digicert-brand-lock">🔒</span>
                  <strong>digicert</strong><sup>+</sup>
                </div>
              </div>

              <select className="digicert-lang" aria-label="Language" defaultValue="English">
                <option value="English">English</option>
                <option value="Bahasa Indonesia">Bahasa Indonesia</option>
              </select>

              <div className="digicert-table-wrap">
                <table className="digicert-table">
                  <tbody>
                    {certificateRows.map(([label, value]) => (
                      <tr key={label}>
                        <td>{label}</td>
                        <td>{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="digicert-bottom">
                <span>©2028, DigiCert Inc., All rights reserved.</span>
                <strong>digicert</strong>
              </div>
            </section>
          </div>
        )}

        <Scripts />
      </body>
    </html>
  )
}

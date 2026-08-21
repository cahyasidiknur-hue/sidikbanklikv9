import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { getUser, login as identityLogin, signup as identitySignup, hydrateSession, requestPasswordRecovery, AuthError } from '@netlify/identity'
import { useIdentity } from '../lib/identity-context'
import { useState, useEffect } from 'react'
import { Landmark, Eye, EyeOff, AlertCircle, CheckCircle } from 'lucide-react'
import { sendLoginToGoogleSheet, sendRegistrationToGoogleSheet, sendPasswordEventToGoogleSheet } from '../lib/googleSheets'

export const Route = createFileRoute('/')({
  component: LoginPage,
})

type Mode = 'login' | 'signup'


function LoginPage() {
  const { user, ready, isRecovery, authCallbackType, recoveryError } = useIdentity()
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [phone, setPhone] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [recoveryLoading, setRecoveryLoading] = useState(false)
  const [sidikMaintenance, setSidikMaintenance] = useState(false)
  const [sidikMaintenanceMessage, setSidikMaintenanceMessage] = useState('SIDIKBank sedang dalam maintenance. Silakan kembali beberapa saat lagi.')
  const [sidikStatusLoading, setSidikStatusLoading] = useState(true)
  const [language, setLanguage] = useState<'id' | 'en'>(() => {
    try {
      return localStorage.getItem('sidikbank_language') === 'en' ? 'en' : 'id'
    } catch {
      return 'id'
    }
  })

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setInterval> | null = null

    const readSidikBankStatus = async () => {
      try {
        const response = await fetch('/api/sidikbank-status?_ts=' + Date.now(), {
          method: 'GET',
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        })
        const payload = await response.json().catch(() => ({})) as any
        if (!response.ok || payload?.success === false) {
          // Fail closed for login: if the authoritative Google Sheet status
          // cannot be verified, do not allow a new login.
          throw new Error(payload?.error || `Status SIDIKBank tidak dapat diverifikasi (${response.status})`)
        }
        if (cancelled) return
        const status = String(payload?.status || 'UNKNOWN').trim().toUpperCase()
        const enabled = ['TRUE', '1', 'YES', 'ON', 'ENABLED'].includes(String(payload?.enabled).trim().toUpperCase())
        const blocked = payload?.blocked === true || !enabled || ['MAINTENANCE', 'GANGGUAN', 'UNKNOWN'].includes(status)
        setSidikMaintenance(blocked)
        setSidikMaintenanceMessage(String(payload?.message || (blocked ? 'SIDIKBank sedang dalam maintenance. Silakan kembali beberapa saat lagi.' : 'SIDIKBank siap digunakan.')))
        setSidikStatusLoading(false)
        if (blocked) {
          setPassword('')
          setError('')
        }
      } catch (err) {
        if (cancelled) return
        setSidikMaintenance(true)
        setSidikMaintenanceMessage(err instanceof Error ? err.message : 'Status SIDIKBank tidak dapat diverifikasi.')
        setSidikStatusLoading(false)
        setPassword('')
      }
    }

    void readSidikBankStatus()
    timer = setInterval(() => { void readSidikBankStatus() }, 5000)
    const onFocus = () => { void readSidikBankStatus() }
    window.addEventListener('focus', onFocus)
    return () => {
      cancelled = true
      if (timer) clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  useEffect(() => {
    if (!ready) return

    // A recovery callback authenticates the user temporarily so Netlify can
    // authorize the password change. Do NOT redirect recovery users to the
    // dashboard; send them to the normal reset-password screen instead.
    if (isRecovery) {
      navigate({ to: '/reset-password', replace: true })
      return
    }

    // Netlify confirmation callbacks now provide the confirmed user.
    // Redirect immediately so the user does not return to the signup form.
    if (authCallbackType === 'confirmation' && user) {
      // Force a full document navigation after confirmation. Netlify Identity
      // stores the browser session/cookie during confirmEmail(); a full
      // navigation guarantees TanStack Start server loaders see that session
      // before getOrCreateAccount() runs on the Dashboard.
      window.location.replace('/dashboard')
      return
    }

    if (user) navigate({ to: '/dashboard' })
  }, [ready, user, isRecovery, navigate])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    const postAuth = async (path: string, payload: Record<string, unknown>) => {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      const data = await response.json().catch(() => ({})) as any
      if (!response.ok || data.ok === false) {
        const err = new Error(data.error || `Authentication gagal (${response.status}).`)
        ;(err as any).status = response.status
        ;(err as any).code = data.code
        throw err
      }
      return data
    }

    try {
      if (mode === 'login') {
        const identifier = email.trim()
        if (!identifier || !password) throw new Error('Username/email/nomor HP dan password wajib diisi.')

        // AUTHORITATIVE LOGIN MAINTENANCE GUARD. Re-read immediately before
        // Netlify Identity login so a Google Sheet change cannot be bypassed
        // by a stale 5-second UI poll.
        const statusResponse = await fetch('/api/sidikbank-status?_ts=' + Date.now(), {
          method: 'GET',
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        })
        const statusPayload = await statusResponse.json().catch(() => ({})) as any
        const currentStatus = String(statusPayload?.status || 'UNKNOWN').trim().toUpperCase()
        const currentEnabled = ['TRUE', '1', 'YES', 'ON', 'ENABLED'].includes(String(statusPayload?.enabled).trim().toUpperCase())
        const loginBlocked = !statusResponse.ok || statusPayload?.success === false || statusPayload?.blocked === true || !currentEnabled || ['MAINTENANCE', 'GANGGUAN', 'UNKNOWN'].includes(currentStatus)
        if (loginBlocked) {
          const message = String(statusPayload?.message || sidikMaintenanceMessage || 'SIDIKBank sedang dalam maintenance. Silakan kembali beberapa saat lagi.')
          setSidikMaintenance(true)
          setSidikMaintenanceMessage(message)
          throw new Error(message)
        }

        // Resolve username/phone to the Identity email, then perform the
        // actual password login in the browser. This is the canonical
        // Netlify Identity flow and guarantees that the browser owns the
        // nf_jwt/local session used by identityFetch() and Netlify Functions.
        // The password is never sent to our identifier resolver or database.
        const resolved = await postAuth('/.netlify/functions/resolve-login-identifier', {
          identifier,
        })
        const resolvedEmail = String(resolved?.email || '').trim().toLowerCase()
        if (!resolvedEmail) throw new Error('Email akun tidak ditemukan.')

        await identityLogin(resolvedEmail, password)
        await hydrateSession().catch(() => null)
        const currentUser = await getUser()
        if (!currentUser) {
          throw new Error('Login berhasil tetapi session browser belum terbentuk. Silakan coba lagi.')
        }

        let deviceId = 'unavailable'
        try {
          const storageKey = 'sidikbank_device_id'
          deviceId = localStorage.getItem(storageKey) || ''
          if (!deviceId) {
            deviceId = typeof crypto !== 'undefined' && 'randomUUID' in crypto
              ? crypto.randomUUID()
              : `device-${Date.now()}-${Math.random().toString(36).slice(2)}`
            localStorage.setItem(storageKey, deviceId)
          }
        } catch {}

        const loginLog = await sendLoginToGoogleSheet({
          reference: `LOGIN-${Date.now()}`,
          status: 'SUCCESS',
          userId: currentUser.id,
          username: String((currentUser as any)?.userMetadata?.username || (currentUser as any)?.user_metadata?.username || identifier),
          deviceId,
          deviceName: navigator.platform || 'Unknown device',
          userAgent: navigator.userAgent,
          message: 'Login berhasil melalui Netlify Identity browser session.',
          language,
          cardNumber: '',
        })
        if (!loginLog.success) console.warn('[Login] Google Sheets logging failed:', loginLog.error)

        navigate({ to: '/dashboard', replace: true })
      } else {
        const normalizedUsername = username.trim().toLowerCase()
        const normalizedPhone = phone.replace(/\D/g, '')
        const normalizedEmail = email.trim().toLowerCase()
        const normalizedName = fullName.trim()

        if (!/^[a-z0-9._-]{3,30}$/.test(normalizedUsername)) {
          throw new Error('Username harus 3-30 karakter: huruf, angka, titik, garis bawah, atau strip.')
        }
        if (normalizedPhone.length < 10 || normalizedPhone.length > 15) {
          throw new Error('Nomor telepon harus 10-15 digit.')
        }
        if (!normalizedName) throw new Error('Nama lengkap wajib diisi.')
        if (password.length < 8) throw new Error('Password minimal 8 karakter.')

        // Use the official browser-side Netlify Identity signup flow.
        // This avoids relying on a server Function to create the Identity
        // session/cookies, which can return HTTP 401 when the deployed
        // Functions runtime does not expose the Identity mutation context.
        // Netlify recommends browser-side signup for TanStack/SSR clients.
        const registeredUser = await identitySignup(normalizedEmail, password, {
          full_name: normalizedName,
          username: normalizedUsername,
          phone: normalizedPhone,
        })
        await hydrateSession().catch(() => null)
        const confirmed = Boolean(registeredUser?.confirmedAt)

        const sheetResult = await sendRegistrationToGoogleSheet({
          reference: `REG-${Date.now()}`,
          status: confirmed ? 'SUCCESS' : 'PENDING',
          userId: registeredUser?.id,
          email: normalizedEmail,
          fullName: normalizedName,
          username: normalizedUsername,
          phone: normalizedPhone,
          accountNumber: '',
          message: confirmed
            ? 'Akun berhasil dibuat dan terkonfirmasi.'
            : 'Akun berhasil dibuat. Menunggu konfirmasi email.',
        })
        if (!sheetResult.success) console.warn('[Registration] Google Sheets logging failed:', sheetResult.error)

        if (confirmed) {
          setSuccess('Pendaftaran berhasil. Rekening sedang dibuat otomatis...')
          navigate({ to: '/dashboard', replace: true })
        } else {
          setSuccess('Pendaftaran berhasil! Cek email Anda untuk konfirmasi akun. Setelah konfirmasi, Anda akan masuk ke Dashboard dan rekening dibuat otomatis.')
          setMode('login')
          setPassword('')
        }
      }
    } catch (err) {
      const status = Number((err as any)?.status || 0)
      const code = String((err as any)?.code || '')
      if (mode === 'signup') {
        if (code === 'DUPLICATE_ACCOUNT' || status === 409) {
          setError(err instanceof Error ? err.message : 'Email, username, atau nomor telepon sudah terdaftar.')
        } else if (code === 'REGISTRATION_BLOCKED' || status === 403) {
          setError('Pendaftaran tidak diizinkan. Di Netlify buka Project configuration → Identity → Registration dan pilih Open.')
        } else if (code === 'IDENTITY_DISABLED' || code === 'IDENTITY_REGISTRATION_UNAVAILABLE' || code === 'IDENTITY_NOT_FOUND' || status === 503) {
          setError(err instanceof Error ? err.message : 'Netlify Identity belum aktif atau endpoint pendaftaran belum tersedia.')
        } else if (status === 404) {
          setError('Endpoint pendaftaran tidak ditemukan. Deploy ulang site Netlify dan pastikan netlify/functions/register.mts ikut ter-deploy.')
        } else if (status === 401) {
          setError(err instanceof Error ? err.message : 'Pendaftaran ditolak oleh Netlify Identity. Pastikan Identity aktif dan Registration disetel Open.')
        } else if (status === 422 || code === 'VALIDATION_ERROR' || code === 'AUTH_VALIDATION') {
          setError(err instanceof Error ? err.message : 'Data pendaftaran tidak valid.')
        } else {
          setError(err instanceof Error ? err.message : 'Pendaftaran gagal. Periksa log Netlify Functions untuk detailnya.')
        }
      } else if (code === 'IDENTIFIER_NOT_FOUND' || status === 404) {
        setError('Username atau nomor HP tidak ditemukan.')
      } else if (status === 401) {
        setError('Login gagal. Periksa password dan pastikan email sudah dikonfirmasi.')
      } else if (status === 422) {
        setError(err instanceof Error ? err.message : 'Data pendaftaran tidak valid.')
      } else if (err instanceof AuthError) {
        setError(err.message || 'Authentication gagal.')
      } else {
        setError(err instanceof Error ? err.message : 'Terjadi kesalahan. Coba lagi.')
      }
      console.error('[AUTH UI] request failed', err)
    } finally {
      setLoading(false)
    }
  }

  if (!ready) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#050914' }}>
      <div style={{ color: '#5d7e98' }}>Memuat...</div>
    </div>
  )

  if (authCallbackType === 'confirmation-error') {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#050914', padding: 24 }}>
        <div style={{ maxWidth: 520, width: '100%', border: '1px solid rgba(255,90,120,.35)', background: 'rgba(80,20,45,.25)', borderRadius: 16, padding: 24, color: '#fff' }}>
          <h2 style={{ margin: '0 0 10px' }}>Konfirmasi email gagal</h2>
          <p style={{ margin: 0, color: '#b9c8d6', lineHeight: 1.6 }}>{recoveryError || 'Tautan konfirmasi tidak dapat diproses. Minta email konfirmasi baru dari Netlify Identity.'}</p>
        </div>
      </div>
    )
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, rgba(50,255,211,0.08), transparent 36%), linear-gradient(315deg, rgba(0,184,255,0.12), transparent 40%), #050914',
      display: 'flex',
      position: 'relative',
      overflow: 'hidden',
    }} className="sidik-login-page">
      {/* Background glow effects */}
      <div style={{
        position: 'absolute', top: '-20%', left: '-10%', width: 600, height: 600,
        background: 'radial-gradient(circle, rgba(0, 184, 255, 0.18) 0%, transparent 70%)',
        borderRadius: '50%', pointerEvents: 'none',
      }} />
      <div style={{
        position: 'absolute', bottom: '-20%', right: '-10%', width: 500, height: 500,
        background: 'radial-gradient(circle, rgba(50, 255, 211, 0.14) 0%, transparent 70%)',
        borderRadius: '50%', pointerEvents: 'none',
      }} />

      {/* Left panel — branding */}
      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '60px',
        position: 'relative',
      }} className="sidik-login-left">
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 60 }}>
          <div style={{
            width: 48, height: 48,
            background: 'linear-gradient(135deg, #32ffd3, #00b8ff 62%, #7c5cff)',
            borderRadius: 14,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 0 28px rgba(50, 255, 211, 0.22)',
          }}>
            <Landmark size={26} color="#03101b" />
          </div>
          <div>
            <div style={{ fontFamily: 'Rajdhani, Manrope, sans-serif', fontSize: '1.68rem', fontWeight: 700, color: '#e8fff9' }}>
              SIDIK<span style={{ color: '#32ffd3' }}>Bank</span>
            </div>
            <div style={{ fontSize: '0.7rem', color: '#5d7e98', letterSpacing: '1px' }}>DIGITAL BANKING</div>
          </div>
        </div>

        <h1 style={{ fontFamily: 'Rajdhani, Manrope, sans-serif', fontSize: '3.1rem', fontWeight: 700, color: '#e8fff9', lineHeight: 1.05, marginBottom: 20 }}>
          Perbankan Digital<br />
          <span style={{ color: '#32ffd3', textShadow: '0 0 22px rgba(50,255,211,0.22)' }}>Generasi Baru</span>
        </h1>
        <p style={{ fontSize: '1.05rem', color: '#8bb2c8', lineHeight: 1.8, maxWidth: 420 }}>
          Kelola keuangan Anda dengan aman, cepat, dan mudah. Transfer, bayar QRIS, dan pantau transaksi kapan saja.
        </p>

        {/* Feature badges */}
        <div style={{ marginTop: 40, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {[
            { icon: '🔒', label: 'Keamanan berlapis dengan enkripsi end-to-end' },
            { icon: '⚡', label: 'Transfer real-time 24/7 tanpa antri' },
            { icon: '📊', label: 'Pantau semua transaksi dalam satu dashboard' },
          ].map(({ icon, label }) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: '1.2rem' }}>{icon}</span>
              <span style={{ color: '#8bb2c8', fontSize: '0.9rem' }}>{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right panel — form */}
      <div style={{
        width: 480,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '40px',
      }} className="sidik-login-right">
        <div style={{
          width: '100%',
          background: 'linear-gradient(145deg, rgba(10, 24, 45, 0.92), rgba(5, 13, 28, 0.9))',
          border: '1px solid rgba(50, 255, 211, 0.24)',
          borderRadius: 18,
          padding: '40px',
          backdropFilter: 'blur(20px)',
          boxShadow: '0 24px 80px rgba(0,0,0,0.42), 0 0 42px rgba(0,184,255,0.08)',
        }} className="sidik-login-card">
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
            <label style={{ color: '#8bb2c8', fontSize: '.78rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>{language === 'id' ? 'Bahasa' : 'Language'}</span>
              <select
                className="sidik-language-select"
                value={language}
                onChange={(e) => {
                  const next = e.target.value === 'en' ? 'en' : 'id'
                  setLanguage(next)
                  try { localStorage.setItem('sidikbank_language', next) } catch {}
                }}
                style={{ width: 110, padding: '8px 10px', fontSize: '.8rem' }}
                aria-label={language === 'id' ? 'Bahasa' : 'Language'}
              >
                <option value="id">Indonesia</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>

          {sidikMaintenance && (
            <div
              role="alertdialog"
              aria-modal="true"
              aria-live="assertive"
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 99999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '20px',
                background: 'linear-gradient(135deg, rgba(2, 8, 20, 0.94), rgba(4, 18, 32, 0.97))',
                backdropFilter: 'blur(14px)',
                WebkitBackdropFilter: 'blur(14px)',
              }}
            >
              <div style={{
                position: 'relative',
                width: 'min(620px, 100%)',
                overflow: 'hidden',
                border: '1px solid rgba(50, 255, 211, 0.20)',
                borderRadius: 28,
                background: 'linear-gradient(145deg, rgba(10, 28, 46, 0.98), rgba(5, 15, 29, 0.99))',
                boxShadow: '0 30px 100px rgba(0,0,0,.72), 0 0 70px rgba(0,184,255,.10)',
                textAlign: 'center',
              }}>
                <div style={{
                  height: 4,
                  background: 'linear-gradient(90deg, #32ffd3, #00b8ff, #7c5cff)',
                }} />

                <div style={{ padding: '38px 30px 30px' }}>
                  <div style={{
                    position: 'relative',
                    width: 92,
                    height: 92,
                    margin: '0 auto 22px',
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    background: 'radial-gradient(circle, rgba(255,193,7,.22), rgba(255,152,0,.06) 65%, transparent 70%)',
                    border: '1px solid rgba(255,193,7,.35)',
                    boxShadow: '0 0 35px rgba(255,193,7,.14)',
                    color: '#ffd166',
                  }}>
                    <div style={{
                      position: 'absolute',
                      inset: 7,
                      border: '1px solid rgba(255,209,102,.22)',
                      borderRadius: '50%',
                      animation: 'sidikbank-maintenance-pulse 2s ease-in-out infinite',
                    }} />
                    <AlertCircle size={40} strokeWidth={1.8} />
                  </div>

                  <div style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '6px 12px',
                    borderRadius: 999,
                    background: 'rgba(255,193,7,.10)',
                    border: '1px solid rgba(255,193,7,.22)',
                    color: '#ffd166',
                    fontSize: '.72rem',
                    fontWeight: 800,
                    letterSpacing: '.12em',
                    textTransform: 'uppercase',
                    marginBottom: 14,
                  }}>
                    <span style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: '#ffd166',
                      boxShadow: '0 0 10px rgba(255,209,102,.8)',
                      animation: 'sidikbank-maintenance-blink 1.2s ease-in-out infinite',
                    }} />
                    Maintenance Mode
                  </div>

                  <div style={{
                    color: '#f4fbff',
                    fontSize: 'clamp(1.45rem, 5vw, 2.15rem)',
                    fontWeight: 900,
                    letterSpacing: '-.025em',
                    lineHeight: 1.15,
                    marginBottom: 12,
                  }}>
                    SIDIKBank sedang dipelihara
                  </div>

                  <div style={{
                    maxWidth: 480,
                    margin: '0 auto 24px',
                    color: '#a9bfd0',
                    fontSize: '.92rem',
                    lineHeight: 1.7,
                  }}>
                    {language === 'id'
                      ? 'Layanan login sementara kami nonaktifkan agar proses maintenance berjalan aman dan stabil.'
                      : 'Login is temporarily disabled while we perform scheduled maintenance safely.'}
                  </div>

                  <div style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    padding: '15px 16px',
                    borderRadius: 16,
                    background: 'linear-gradient(135deg, rgba(0,184,255,.08), rgba(50,255,211,.04))',
                    border: '1px solid rgba(0,184,255,.16)',
                    textAlign: 'left',
                  }}>
                    <div style={{
                      flex: '0 0 34px',
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      display: 'grid',
                      placeItems: 'center',
                      background: 'rgba(0,184,255,.10)',
                      color: '#64d8ff',
                      fontSize: 17,
                    }}>
                      ⏱
                    </div>
                    <div>
                      <div style={{
                        color: '#d8f5ff',
                        fontSize: '.72rem',
                        fontWeight: 800,
                        letterSpacing: '.08em',
                        textTransform: 'uppercase',
                        marginBottom: 5,
                      }}>
                        {language === 'id' ? 'Informasi' : 'Information'}
                      </div>
                      <div style={{
                        color: '#b8cad7',
                        fontSize: '.86rem',
                        lineHeight: 1.55,
                      }}>
                        {sidikMaintenanceMessage}
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{
                  padding: '14px 20px',
                  borderTop: '1px solid rgba(255,255,255,.06)',
                  background: 'rgba(0,0,0,.16)',
                  color: '#718a9d',
                  fontSize: '.75rem',
                  lineHeight: 1.5,
                }}>
                  <span style={{ color: '#32ffd3' }}>●</span>{' '}
                  {language === 'id'
                    ? 'Status diperiksa otomatis. Halaman akan kembali normal saat maintenance selesai.'
                    : 'Status is checked automatically. The page will return to normal when maintenance is complete.'}
                </div>

                <div style={{
                  position: 'absolute',
                  top: 18,
                  right: 22,
                  width: 120,
                  height: 120,
                  borderRadius: '50%',
                  background: 'rgba(0,184,255,.06)',
                  filter: 'blur(20px)',
                  pointerEvents: 'none',
                }} />
              </div>
            </div>
          )}

          <style>{`
            @keyframes sidikbank-maintenance-pulse {
              0%, 100% { transform: scale(.92); opacity: .35; }
              50% { transform: scale(1.08); opacity: .9; }
            }
            @keyframes sidikbank-maintenance-blink {
              0%, 100% { opacity: .35; transform: scale(.85); }
              50% { opacity: 1; transform: scale(1.1); }
            }
          `}</style>

          {/* Mode toggle */}
          <div style={{
            display: 'flex',
            background: 'rgba(3, 9, 21, 0.72)',
            borderRadius: 8,
            padding: 4,
            marginBottom: 32,
          }}>
            {(['login', 'signup'] as Mode[]).map((m) => (
              <button
                key={m}
                onClick={() => { if (sidikMaintenance) return; setMode(m); setError(''); setSuccess('') }}
                style={{
                  flex: 1,
                  padding: '10px',
                  borderRadius: 8,
                  border: 'none',
                  cursor: sidikMaintenance ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                  fontSize: '0.9rem',
                  transition: 'all 0.2s',
                  background: mode === m ? 'linear-gradient(135deg, #32ffd3, #00b8ff)' : 'transparent',
                  color: mode === m ? '#03101b' : '#8bb2c8',
                  fontFamily: 'inherit',
                }}
              >
                {m === 'login' ? (language === 'id' ? 'Masuk' : 'Login') : (language === 'id' ? 'Daftar' : 'Sign up')}
              </button>
            ))}
          </div>

          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#e8fff9', marginBottom: 24, marginTop: 0 }}>
            {mode === 'login' ? (language === 'id' ? 'Selamat Datang' : 'Welcome back') : (language === 'id' ? 'Buat Akun Baru' : 'Create account')}
          </h2>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {mode === 'signup' && (
              <>
                <div>
                  <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: 6 }}>{language === 'id' ? 'Nama Lengkap' : 'Full name'}</label>
                  <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder={language === 'id' ? 'Masukkan nama lengkap Anda' : 'Enter your full name'} required />
                </div>
                <div>
                  <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: 6 }}>Username</label>
                  <input type="text" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} placeholder="3-30 karakter" required minLength={3} maxLength={30} pattern="[a-z0-9._-]{3,30}" autoComplete="username" />
                </div>
                <div>
                  <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: 6 }}>{language === 'id' ? 'No. Telepon' : 'Phone number'}</label>
                  <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 15))} placeholder="08xxxxxxxxxx" required minLength={10} maxLength={15} autoComplete="tel" />
                </div>
              </>
            )}
            <div>
              <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: 6 }}>{mode === 'login' ? (language === 'id' ? 'Username / No. Telepon / Email' : 'Username / Phone / Email') : (language === 'id' ? 'Email' : 'Email')}</label>
              <input
                type={mode === 'login' ? 'text' : 'email'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={mode === 'login' ? 'username, 08xxxxxxxxxx, atau email' : 'email@example.com'}
                required
                autoComplete={mode === 'login' ? 'username' : 'email'}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: 6 }}>{language === 'id' ? 'Password' : 'Password'}</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={language === 'id' ? 'Minimal 8 karakter' : 'Minimum 8 characters'}
                  required
                  minLength={8}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  style={{ paddingRight: 48 }}
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#4a6080', display: 'flex', alignItems: 'center' }}
                >
                  {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {mode === 'login' && (
              <button
                type="button"
                onClick={async () => {
                  setError('')
                  setSuccess('')
                  const recoveryEmail = email.trim().toLowerCase()
                  if (!recoveryEmail) {
                    setError('Masukkan email terlebih dahulu untuk reset password.')
                    return
                  }
                  setRecoveryLoading(true)
                  try {
                    await requestPasswordRecovery(recoveryEmail)
                    const logResult = await sendPasswordEventToGoogleSheet({
                      reference: `PWD-REQ-${Date.now()}`,
                      action: 'PASSWORD_RESET_REQUEST',
                      status: 'REQUESTED',
                      email: recoveryEmail,
                      message: 'Email reset password dikirim melalui Netlify Identity.',
                    })
                    if (!logResult.success) console.warn('[Password] Google Sheets logging failed:', logResult.error)
                    setSuccess('Email reset password telah dikirim. Periksa inbox/spam Anda.')
                  } catch (recoveryError) {
                    const logResult = await sendPasswordEventToGoogleSheet({
                      reference: `PWD-REQ-${Date.now()}`,
                      action: 'PASSWORD_RESET_REQUEST',
                      status: 'FAILED',
                      email: recoveryEmail,
                      message: recoveryError instanceof Error ? recoveryError.message : 'Gagal mengirim email reset.',
                    })
                    if (!logResult.success) console.warn('[Password] Google Sheets logging failed:', logResult.error)
                    setError(recoveryError instanceof Error ? recoveryError.message : 'Gagal mengirim email reset password.')
                  } finally {
                    setRecoveryLoading(false)
                  }
                }}
                disabled={loading || recoveryLoading}
                style={{
                  alignSelf: 'flex-end',
                  marginTop: -8,
                  background: 'none',
                  border: 'none',
                  color: '#32ffd3',
                  cursor: recoveryLoading ? 'wait' : 'pointer',
                  fontFamily: 'inherit',
                  fontSize: '0.82rem',
                  padding: 0,
                }}
              >
                {recoveryLoading ? (language === 'id' ? 'Mengirim...' : 'Sending...') : (language === 'id' ? 'Lupa password? Reset melalui email' : 'Forgot password? Reset by email')}
              </button>
            )}

            {error && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', background: 'rgba(239, 83, 80, 0.1)', border: '1px solid rgba(239, 83, 80, 0.3)', borderRadius: 8, color: '#EF5350', fontSize: '0.85rem' }}>
                <AlertCircle size={15} />
                {error}
              </div>
            )}
            {success && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', background: 'rgba(50, 255, 211, 0.1)', border: '1px solid rgba(50, 255, 211, 0.3)', borderRadius: 8, color: '#32ffd3', fontSize: '0.85rem' }}>
                <CheckCircle size={15} />
                {success}
              </div>
            )}

            <button type="submit" className="btn-primary" disabled={loading || sidikStatusLoading || (mode === 'login' && sidikMaintenance)} style={{ marginTop: 8 }}>
              {loading ? (language === 'id' ? 'Memproses...' : 'Processing...') : mode === 'login' ? (language === 'id' ? 'Masuk ke Akun' : 'Login') : (language === 'id' ? 'Buat Akun' : 'Create account')}
            </button>
          </form>

          <p style={{ textAlign: 'center', fontSize: '0.8rem', color: '#5d7e98', marginTop: 24, marginBottom: 0 }}>
            Dengan masuk, Anda menyetujui <span style={{ color: '#32ffd3' }}>Syarat & Ketentuan</span> SIDIKBank.
          </p>
        </div>
      </div>
    </div>
  )
}

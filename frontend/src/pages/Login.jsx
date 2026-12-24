import './Login.css'
import { useState } from 'react'
import { api } from '../api'
import { Rail, ErrorNote, Icon, Logo } from '../components'

const SAMPLE = { temperature: { warning: 70, critical: 85 }, vibration: { warning: 7, critical: 11 } }

function SignIn({ onSignedIn, onForgot, initialUser }) {
  const [username, setUsername] = useState(initialUser || 'admin')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async e => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { token } = await api.login(username, password)
      onSignedIn(token)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="card">
      <div>
        <h2 style={{ fontSize: '1.25rem' }}>Sign in</h2>
        <p className="muted small" style={{ marginTop: 4 }}>
          Use your MachineMate username and password.
        </p>
      </div>
      <label className="field">
        <span>Username</span>
        <input className="input" autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required />
      </label>
      <label className="field">
        <span>Password</span>
        <input className="input" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required autoFocus />
      </label>
      <ErrorNote error={error} />
      <button className="btn primary" style={{ height: 40 }} disabled={busy}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
      <button type="button" className="link-plain" onClick={onForgot}>
        Forgot password?
      </button>
    </form>
  )
}

function Forgot({ onBack }) {
  const [step, setStep] = useState('send') // send → code → password → done
  const [sentTo, setSentTo] = useState('')
  const [code, setCode] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [pw1, setPw1] = useState('')
  const [pw2, setPw2] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const run = async fn => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const sendCode = () =>
    run(async () => {
      const r = await api.forgotPassword()
      setSentTo(r.sentTo || 'the admin inbox')
      setStep('code')
    })

  const verify = e => {
    e.preventDefault()
    run(async () => {
      const r = await api.verifyResetCode(code.trim())
      setResetToken(r.resetToken)
      setStep('password')
    })
  }

  const reset = e => {
    e.preventDefault()
    if (pw1.length < 6) return setError(new Error('New password must be at least 6 characters.'))
    if (pw1 !== pw2) return setError(new Error('The two passwords do not match.'))
    run(async () => {
      await api.resetPassword(resetToken, pw1)
      setStep('done')
    })
  }

  return (
    <div className="card">
      <div>
        <h2 style={{ fontSize: '1.25rem' }}>Reset password</h2>
        <p className="muted small" style={{ marginTop: 4 }}>
          {step === 'send' && 'Send a code to the admin email to reset the password.'}
          {step === 'code' && `Enter the 6-digit code sent to ${sentTo}.`}
          {step === 'password' && 'Choose a new password.'}
          {step === 'done' && 'Your password has been changed.'}
        </p>
      </div>

      <ErrorNote error={error} />

      {step === 'send' && (
        <>
          <p className="small muted">A reset code will be emailed to the admin address set on the server. The code expires in 15 minutes.</p>
          <button className="btn primary" style={{ height: 40 }} disabled={busy} onClick={sendCode}>
            {busy ? 'Sending…' : 'Send reset code'}
          </button>
        </>
      )}

      {step === 'code' && (
        <form onSubmit={verify} style={{ display: 'grid', gap: 16 }}>
          <label className="field">
            <span>Reset code</span>
            <input
              className="input num"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="6-digit code"
              autoFocus
              required
              style={{ letterSpacing: '0.3em', fontSize: '1.1rem' }}
            />
          </label>
          <button className="btn primary" style={{ height: 40 }} disabled={busy || code.length !== 6}>
            {busy ? 'Checking…' : 'Verify code'}
          </button>
          <button type="button" className="link-plain" onClick={sendCode} disabled={busy}>
            Resend code
          </button>
        </form>
      )}

      {step === 'password' && (
        <form onSubmit={reset} style={{ display: 'grid', gap: 16 }}>
          <label className="field">
            <span>New password</span>
            <input className="input" type="password" value={pw1} onChange={e => setPw1(e.target.value)} autoComplete="new-password" required autoFocus />
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input className="input" type="password" value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" required />
          </label>
          <button className="btn primary" style={{ height: 40 }} disabled={busy}>
            {busy ? 'Saving…' : 'Change password'}
          </button>
        </form>
      )}

      {step === 'done' && (
        <>
          <div className="notice ok">Password changed. Sign in with your new password.</div>
          <button className="btn primary" style={{ height: 40 }} onClick={onBack}>
            Back to sign in
          </button>
        </>
      )}

      {step !== 'done' && (
        <button type="button" className="link-plain" onClick={onBack}>
          Back to sign in
        </button>
      )}
    </div>
  )
}

export default function Login({ onSignedIn }) {
  const [mode, setMode] = useState('login')

  return (
    <main className="login">
      <section className="login-art">
        <div className="side-brand">
          <Logo />
          MachineMate
        </div>
        <div style={{ display: 'grid', gap: 26 }}>
          <h1>Keep your machine inside its limits.</h1>
          <div className="login-preview" aria-hidden="true">
            {[
              ['temperature', 'Temperature', 58.4, 66, '°C'],
              ['vibration', 'Vibration', 4.1, 4.3, 'mm/s'],
            ].map(([k, label, v, a, unit]) => (
              <div key={k}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span className="kpi-label">
                    <Icon name={k} />
                    {label}
                  </span>
                  <span className="kpi-value num">
                    {v.toFixed(k === 'vibration' ? 2 : 1)}
                    <small>{unit}</small>
                  </span>
                </div>
                <Rail metric={k} value={v} ahead={a} thresholds={SAMPLE[k]} />
              </div>
            ))}
          </div>
        </div>
        <p className="small" style={{ color: '#8c8c8c', maxWidth: '46ch' }}>
          Live readings, limit alerts and a one-hour forecast for temperature, vibration and current.
        </p>
      </section>
      <section className="login-form">
        {mode === 'login' ? <SignIn onSignedIn={onSignedIn} onForgot={() => setMode('forgot')} /> : <Forgot onBack={() => setMode('login')} />}
      </section>
    </main>
  )
}

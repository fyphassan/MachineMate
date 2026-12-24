import './Settings.css'
import { useState } from 'react'
import { api } from '../api'
import { useMachine } from '../machine'
import { useLoad } from '../hooks'
import { Rail, ErrorNote, Empty, PageHead, Icon } from '../components'
import { METRIC_KEYS, METRICS } from '../format'

function ContactsCard({ emailConfigured }) {
  const list = useLoad(() => api.recipients(), [])
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [edit, setEdit] = useState(null) // { id, email, name }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const run = async fn => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      await list.reload()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const add = async e => {
    e.preventDefault()
    await run(async () => {
      await api.createRecipient({ email, name })
      setEmail('')
      setName('')
    })
  }

  const items = list.data || []
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Email contacts</h2>
          <p>Everyone here gets the alert and maintenance emails</p>
        </div>
      </div>
      <div className="card-body stack" style={{ gap: 14 }}>
        <ErrorNote error={error} />
        <form className="contact-add" onSubmit={add}>
          <input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="email@example.com" required aria-label="Contact email" />
          <input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Name (optional)" maxLength={80} aria-label="Contact name" />
          <button className="btn primary" disabled={busy}>
            <Icon name="plus" />
            Add
          </button>
        </form>

        {items.length === 0 ? (
          <Empty title="No contacts yet">Add an email address above to start receiving alerts.</Empty>
        ) : (
          <ul className="contact-list">
            {items.map(r => (
              <li key={r.id} className={`contact-row ${r.enabled ? '' : 'off'}`}>
                {edit?.id === r.id ? (
                  <>
                    <div className="contact-edit">
                      <input className="input" type="email" value={edit.email} onChange={e => setEdit({ ...edit, email: e.target.value })} aria-label="Edit email" />
                      <input className="input" value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="Name" maxLength={80} aria-label="Edit name" />
                    </div>
                    <div className="contact-actions">
                      <button className="btn small primary" disabled={busy} onClick={() => run(async () => { await api.updateRecipient(r.id, { email: edit.email, name: edit.name }); setEdit(null) })}>
                        Save
                      </button>
                      <button className="btn small" onClick={() => setEdit(null)}>
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="contact-who">
                      <span className="contact-email">{r.email}</span>
                      {r.name && <span className="contact-name">{r.name}</span>}
                      {!r.enabled && <span className="badge neutral">Muted</span>}
                    </div>
                    <div className="contact-actions">
                      <label className="switch" title={r.enabled ? 'Mute' : 'Unmute'} style={{ gap: 0 }}>
                        <input type="checkbox" checked={r.enabled} disabled={busy} onChange={e => run(() => api.updateRecipient(r.id, { enabled: e.target.checked }))} />
                      </label>
                      <button className="btn small" disabled={busy} onClick={() => setEdit({ id: r.id, email: r.email, name: r.name })}>
                        Edit
                      </button>
                      <button className="btn small danger" disabled={busy} onClick={() => window.confirm(`Remove ${r.email}?`) && run(() => api.deleteRecipient(r.id))}>
                        Remove
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {!emailConfigured && items.length > 0 && (
          <div className="notice info">Email isn't set up on the server yet, so these are saved but nothing is sent. Set the SMTP values in the backend's .env file.</div>
        )}
      </div>
    </section>
  )
}

export default function Settings() {
  const { machine, setMachine } = useMachine()
  const meta = useLoad(() => api.meta(), [])
  const [name, setName] = useState(machine.name)
  const [location, setLocation] = useState(machine.location)
  const [th, setTh] = useState(() => Object.fromEntries(METRIC_KEYS.map(k => [k, { ...machine.thresholds[k] }])))
  const [notify, setNotify] = useState(() => ({ ...machine.notify }))
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  const setLimit = (k, which, v) => {
    setSaved(false)
    setTh(prev => ({ ...prev, [k]: { ...prev[k], [which]: v } }))
  }
  const setNotifyField = (k, v) => {
    setSaved(false)
    setNotify(prev => ({ ...prev, [k]: v }))
  }
  const parsed = Object.fromEntries(METRIC_KEYS.map(k => [k, { warning: Number(th[k].warning), critical: Number(th[k].critical) }]))
  const problems = METRIC_KEYS.filter(k => !(parsed[k].warning > 0 && parsed[k].critical > parsed[k].warning))

  const save = async e => {
    e.preventDefault()
    if (problems.length) {
      setError(new Error(`${METRICS[problems[0]].label}: the critical limit must be higher than the warning limit, and both above 0.`))
      return
    }
    setBusy(true)
    setError(null)
    try {
      setMachine(await api.updateMachine({ name, location, thresholds: parsed, notify: { enabled: notify.enabled, level: notify.level } }))
      setSaved(true)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const touch = fn => e => {
    setSaved(false)
    fn(e)
  }

  return (
    <main className="page">
      <PageHead title="Settings" subtitle="Machine details, alert limits and email notifications." />

      <form className="stack" onSubmit={save}>
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Machine</h2>
              <p>Shown in the sidebar and on the dashboard</p>
            </div>
          </div>
          <div className="card-body form-grid">
            <label className="field">
              <span>Name</span>
              <input className="input" value={name} onChange={touch(e => setName(e.target.value))} maxLength={80} required />
            </label>
            <label className="field">
              <span>Location</span>
              <input className="input" value={location} onChange={touch(e => setLocation(e.target.value))} maxLength={80} placeholder="For example, Production hall" />
            </label>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Alert limits</h2>
              <p>An alert is raised when a reading reaches its warning or critical limit</p>
            </div>
          </div>
          <div className="card-body grid grid-3">
            {METRIC_KEYS.map(k => (
              <div key={k} className="th-block">
                <span className="kpi-label" style={{ color: 'var(--ink)', fontWeight: 600 }}>
                  <Icon name={k} />
                  {METRICS[k].label} ({METRICS[k].unit})
                </span>
                <div className="th-row">
                  <label className="field">
                    <span>Warning</span>
                    <input className="input num" type="number" step="any" min="0" value={th[k].warning} onChange={e => setLimit(k, 'warning', e.target.value)} required />
                  </label>
                  <label className="field">
                    <span>Critical</span>
                    <input className="input num" type="number" step="any" min="0" value={th[k].critical} onChange={e => setLimit(k, 'critical', e.target.value)} required />
                  </label>
                </div>
                {problems.includes(k) ? (
                  <p className="small" style={{ color: 'var(--crit)' }}>Critical must be higher than warning.</p>
                ) : (
                  <Rail metric={k} value={machine.latest?.[k] ?? null} thresholds={parsed[k]} />
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Email alerts</h2>
              <p>Email your contacts when an alert is raised or maintenance is due</p>
            </div>
            {meta.data && <span className={`badge ${meta.data.emailConfigured ? 'ok' : 'warning'}`}>{meta.data.emailConfigured ? 'Email ready' : 'Not set up on server'}</span>}
          </div>
          <div className="card-body stack" style={{ gap: 16 }}>
            {meta.data && !meta.data.emailConfigured && (
              <div className="notice info">
                To actually send emails, set <code>SMTP_HOST</code>, <code>SMTP_USER</code> and <code>SMTP_PASS</code> in the backend's <code>.env</code> file and restart it. Your choices here are saved either way.
              </div>
            )}
            <label className="switch">
              <span>
                <strong>Send email alerts</strong>
                <br />
                <span className="muted small">Master switch for all alert and maintenance emails.</span>
              </span>
              <input type="checkbox" checked={notify.enabled} onChange={e => setNotifyField('enabled', e.target.checked)} />
            </label>
            <label className="field" style={{ maxWidth: 320 }}>
              <span>Email me for</span>
              <select className="input" value={notify.level} onChange={e => setNotifyField('level', e.target.value)}>
                <option value="critical">Critical alerts only</option>
                <option value="warning">Warning and critical alerts</option>
              </select>
              <small>Maintenance emails are sent for due-soon and overdue tasks.</small>
            </label>
          </div>
        </section>

        <ErrorNote error={error} />
        <div className="save-bar">
          {saved && <span className="small" style={{ color: 'var(--ok)' }}>Changes saved</span>}
          <button className="btn primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>

      <div className="stack" style={{ marginTop: 18 }}>
        <ContactsCard emailConfigured={meta.data?.emailConfigured} />
      </div>
    </main>
  )
}

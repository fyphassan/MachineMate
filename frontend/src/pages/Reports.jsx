import './Reports.css'
import { useMemo, useState } from 'react'
import { api, ApiError } from '../api'
import { Segmented, ErrorNote, PageHead, Icon } from '../components'

const PRESETS = [
  { value: '24h', label: 'Day' },
  { value: '7d', label: 'Week' },
  { value: '30d', label: 'Month' },
  { value: 'custom', label: 'Custom' },
]

// Each report: which file(s) it offers and the API path (without the range query).
const REPORTS = [
  {
    key: 'summary',
    title: 'Summary report',
    desc: 'A one-page overview: reading highs and lows with mini charts, the alerts raised, and maintenance that needs attention.',
    files: [{ fmt: 'PDF', path: '/reports/summary.pdf', name: 'summary', ext: 'pdf' }],
  },
  {
    key: 'readings',
    title: 'Readings export',
    desc: 'Every reading in the period as a spreadsheet — time, temperature, vibration and current. Open it in Excel or Google Sheets.',
    files: [{ fmt: 'CSV', path: '/reports/readings.csv', name: 'readings', ext: 'csv' }],
  },
  {
    key: 'alerts',
    title: 'Alerts report',
    desc: 'Every alert raised in the period, warning and critical, live and forecast, with when it was raised and resolved.',
    files: [
      { fmt: 'PDF', path: '/reports/alerts.pdf', name: 'alerts', ext: 'pdf' },
      { fmt: 'CSV', path: '/reports/alerts.csv', name: 'alerts', ext: 'csv' },
    ],
  },
  {
    key: 'maintenance',
    title: 'Maintenance report',
    desc: 'The current task schedule and the full service history — what was done, when, and at how many running hours.',
    files: [{ fmt: 'PDF', path: '/reports/maintenance.pdf', name: 'maintenance', ext: 'pdf' }],
  },
]

const toInput = ms => {
  const d = new Date(ms)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export default function Reports() {
  const [preset, setPreset] = useState('7d')
  const now = Date.now()
  const [from, setFrom] = useState(toInput(now - 7 * 86_400_000))
  const [to, setTo] = useState(toInput(now))
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(null)

  // Build the query string that pins the period for every download.
  const { query, rangeInvalid } = useMemo(() => {
    if (preset !== 'custom') return { query: `range=${preset}`, rangeInvalid: false }
    const f = new Date(from + 'T00:00:00').getTime()
    const t = new Date(to + 'T23:59:59').getTime()
    if (!Number.isFinite(f) || !Number.isFinite(t) || f >= t) return { query: '', rangeInvalid: true }
    return { query: `from=${f}&to=${t}`, rangeInvalid: false }
  }, [preset, from, to])

  const stamp = new Date().toISOString().slice(0, 10)

  const run = async file => {
    if (rangeInvalid) return
    setError(null)
    setBusy(file.path)
    try {
      await api.download(`${file.path}?${query}`, `machinemate-${file.name}-${stamp}.${file.ext}`)
    } catch (e) {
      setError(e instanceof ApiError ? e : new Error('Could not generate the report. Please try again.'))
    } finally {
      setBusy('')
    }
  }

  return (
    <main className="page">
      <PageHead title="Reports" subtitle="Download a report or export for a period. PDFs are ready to print or email; CSVs open in Excel or Google Sheets.">
        <Segmented label="Period" options={PRESETS} value={preset} onChange={setPreset} />
      </PageHead>

      <div className="stack">
        {preset === 'custom' && (
          <div className="card range-card">
            <label className="field">
              <span className="muted small">From</span>
              <input className="input" type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} />
            </label>
            <span className="range-dash">—</span>
            <label className="field">
              <span className="muted small">To</span>
              <input className="input" type="date" value={to} min={from} max={toInput(now)} onChange={e => setTo(e.target.value)} />
            </label>
            {rangeInvalid && <span className="range-warn">Pick a start date before the end date.</span>}
          </div>
        )}

        <ErrorNote error={error} />

        <div className="report-grid">
          {REPORTS.map(r => (
            <section key={r.key} className="card report-card">
              <div className="report-icon">
                <Icon name="reports" />
              </div>
              <div className="report-body">
                <h2>{r.title}</h2>
                <p className="muted small">{r.desc}</p>
              </div>
              <div className="report-actions">
                {r.files.map(f => (
                  <button key={f.fmt} className="btn ghost" disabled={busy === f.path || rangeInvalid} onClick={() => run(f)}>
                    <Icon name="download" />
                    {busy === f.path ? 'Preparing…' : f.fmt}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  )
}

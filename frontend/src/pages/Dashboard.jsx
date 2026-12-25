import './Dashboard.css'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useLive } from '../live'
import { useMachine } from '../machine'
import { useInterval, useLoad } from '../hooks'
import { Rail, LevelBadge, Segmented, Icon, ErrorNote, Empty, PageHead } from '../components'
import { HistoryChart } from '../charts'
import { METRIC_KEYS, METRICS, ago, clockSec, fmt, levelOf } from '../format'

const AHEAD = 30
const LIVE_WINDOW_MS = 60 * 60_000
const LIVE_STEP_MS = 10_000

const joinWords = w => (w.length <= 1 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w.at(-1)}`)

function bannerFor(machine, reading, fc) {
  if (machine.status === 'stopped') return { tone: 'idle', icon: 'pause', title: 'Machine is stopped', sub: 'Start it in Settings when it is running again.' }
  if (!reading) return { tone: 'idle', icon: 'warning', title: 'Waiting for the first reading', sub: 'Check that the sensor is sending data.' }
  if (Date.now() - reading.ts > 60_000)
    return { tone: 'warning', icon: 'warning', title: `No readings for ${ago(reading.ts).replace(' ago', '')}`, sub: 'The sensor may be offline.' }
  const crit = METRIC_KEYS.filter(k => levelOf(reading[k], machine.thresholds[k]) === 'critical').map(k => METRICS[k].label)
  const warn = METRIC_KEYS.filter(k => levelOf(reading[k], machine.thresholds[k]) === 'warning').map(k => METRICS[k].label)
  if (crit.length) return { tone: 'critical', icon: 'warning', title: `${joinWords(crit)} above the critical limit`, sub: 'Check the machine now.' }
  if (warn.length) return { tone: 'warning', icon: 'warning', title: `${joinWords(warn)} above the warning limit`, sub: 'Keep an eye on it.' }
  if (fc?.available) {
    const soon = METRIC_KEYS.map(k => ({ k, f: fc.metrics[k] }))
      .map(({ k, f }) => ({ k, mins: f.criticalInMinutes ?? f.warningInMinutes, level: f.criticalInMinutes ? 'critical' : 'warning' }))
      .filter(x => x.mins !== null && x.mins <= AHEAD)
      .sort((a, b) => a.mins - b.mins)[0]
    if (soon)
      return {
        tone: 'signal',
        icon: 'trend',
        title: `${METRICS[soon.k].label} expected to reach the ${soon.level} limit in about ${soon.mins} min`,
        sub: 'Readings are inside their limits now, but rising.',
      }
  }
  return { tone: 'ok', icon: 'check', title: 'Running normally', sub: 'All readings are inside their limits.' }
}

function verdict(f, t) {
  const now = levelOf(f.now, t)
  if (now === 'critical') return { tone: 'critical', text: 'Above critical limit' }
  if (f.criticalInMinutes) return { tone: 'critical', text: `Critical in ~${f.criticalInMinutes} min` }
  if (now === 'warning') return { tone: 'warning', text: 'Above warning limit' }
  if (f.warningInMinutes) return { tone: 'warning', text: `Warning in ~${f.warningInMinutes} min` }
  return { tone: 'ok', text: 'Stays inside limits' }
}

// A single 0–100 "machine health" score: start at 100 and take points off for readings that
// are over their limits and for maintenance that is due or overdue. Pure, so it is easy to explain.
function healthScore(machine, reading, summary) {
  if (machine.status === 'stopped') return { score: null, label: 'Stopped', tone: 'idle', reasons: [] }
  if (!reading || Date.now() - reading.ts > 60_000) return { score: null, label: 'No data', tone: 'idle', reasons: [] }
  let score = 100
  const reasons = []
  for (const k of METRIC_KEYS) {
    const lvl = levelOf(reading[k], machine.thresholds[k])
    if (lvl === 'critical') {
      score -= 25
      reasons.push(`${METRICS[k].label} critical`)
    } else if (lvl === 'warning') {
      score -= 10
      reasons.push(`${METRICS[k].label} high`)
    }
  }
  if (summary) {
    score -= summary.overdue * 10 + summary.due * 3
    if (summary.overdue) reasons.push(`${summary.overdue} task${summary.overdue > 1 ? 's' : ''} overdue`)
    else if (summary.due) reasons.push(`${summary.due} due soon`)
  }
  score = Math.max(0, Math.min(100, Math.round(score)))
  const tone = score >= 85 ? 'ok' : score >= 60 ? 'warning' : 'critical'
  const label = score >= 85 ? 'Healthy' : score >= 60 ? 'Needs watching' : 'Needs attention'
  return { score, label, tone, reasons }
}

function HealthCard({ machine, reading, summary }) {
  const h = healthScore(machine, reading, summary)
  const R = 52
  const C = 2 * Math.PI * R
  const color = { ok: 'var(--ok)', warning: 'var(--warn)', critical: 'var(--crit)', idle: 'var(--faint)' }[h.tone]
  const offset = h.score === null ? C : C * (1 - h.score / 100)
  const live = reading && Date.now() - reading.ts <= 60_000 && machine.status === 'running'
  return (
    <section className="card health-card">
      <div className="health-ring">
        <svg viewBox="0 0 120 120" width="120" height="120">
          <circle cx="60" cy="60" r={R} fill="none" stroke="var(--line)" strokeWidth="10" />
          <circle
            cx="60"
            cy="60"
            r={R}
            fill="none"
            stroke={color}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={offset}
            transform="rotate(-90 60 60)"
            style={{ transition: 'stroke-dashoffset .6s ease' }}
          />
        </svg>
        <div className="health-num">
          {h.score === null ? <span className="health-dash">—</span> : <strong>{h.score}</strong>}
          {h.score !== null && <small>out of 100</small>}
        </div>
      </div>
      <div className="health-info">
        <h2>Machine health</h2>
        <div className={`health-label ${h.tone}`}>{h.label}</div>
        <div className="health-reasons">
          {h.reasons.length ? h.reasons.join(' · ') : h.score === null ? 'A live score appears while the machine is running.' : 'All readings normal and maintenance on track.'}
        </div>
      </div>
      <div className="health-breakdown">
        {METRIC_KEYS.map(k => {
          const lvl = live ? levelOf(reading[k], machine.thresholds[k]) : 'idle'
          return (
            <div key={k} className="hb-row">
              <span className={`dot ${lvl}`} />
              <span className="hb-name">{METRICS[k].label}</span>
              <span className={`hb-state ${lvl}`}>{live ? { ok: 'Normal', warning: 'High', critical: 'Critical' }[lvl] : '—'}</span>
            </div>
          )
        })}
        <div className="hb-row">
          <Icon name="wrench" />
          <span className="hb-name">Maintenance</span>
          <span className={`hb-state ${summary?.overdue ? 'critical' : summary?.due ? 'warning' : 'ok'}`}>
            {!summary ? '—' : summary.overdue ? `${summary.overdue} overdue` : summary.due ? `${summary.due} due soon` : 'On track'}
          </span>
        </div>
      </div>
    </section>
  )
}

function MaintenanceCard({ data }) {
  if (!data) return null
  const { summary, runningHours, tasks } = data
  const attention = tasks.filter(t => t.enabled && t.status !== 'ok').slice(0, 4)
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Maintenance</h2>
          <p>
            {runningHours.toLocaleString()} running hours ·{' '}
            {summary.overdue + summary.due === 0 ? 'everything on track' : `${summary.overdue} overdue, ${summary.due} due soon`}
          </p>
        </div>
        <Link to="/maintenance">Open</Link>
      </div>
      {attention.length === 0 ? (
        <Empty title="Nothing due">All maintenance tasks are on track.</Empty>
      ) : (
        <ul className="alert-list">
          {attention.map(t => (
            <li key={t.id} className="alert-item">
              <span className={`alert-ic ${t.status === 'overdue' ? 'critical' : 'warning'}`}>
                <Icon name="wrench" />
              </span>
              <div>
                <div className="alert-msg small">{t.name}</div>
                <div className="alert-meta">
                  <span className={`badge ${t.status === 'overdue' ? 'critical' : 'warning'}`}>{t.statusHeadline}</span>
                </div>
              </div>
              <span />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default function Dashboard() {
  const { machine, reload: reloadMachine } = useMachine()
  const { latest, alertTick, onReading } = useLive()
  const reading = latest || machine.latest

  const fc = useLoad(() => api.forecast(), [])
  const day = useLoad(() => api.readings('24h'), [])
  const alerts = useLoad(() => api.alerts({ status: 'open', limit: 5 }), [])
  const maint = useLoad(() => api.maintenance(), [])
  const [metric, setMetric] = useState('temperature')
  const [live, setLive] = useState(null)

  useInterval(fc.reload, 60_000)
  useInterval(day.reload, 120_000)
  useInterval(maint.reload, 30_000)

  useEffect(() => {
    if (alertTick) alerts.reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertTick])

  // Live chart: start from the last hour, then append streamed readings every ~10 s.
  const loadLive = () => api.readings('1h').then(setLive).catch(() => {})
  useEffect(() => {
    loadLive()
  }, [])
  useInterval(loadLive, 5 * 60_000)
  useEffect(
    () =>
      onReading(r =>
        setLive(prev => {
          if (!prev) return prev
          const last = prev.points.at(-1)
          if (last && r.ts - last.t < LIVE_STEP_MS) return prev
          const to = r.ts
          const from = to - LIVE_WINDOW_MS
          const points = [...prev.points.filter(p => p.t >= from), { t: r.ts, temperature: r.temperature, vibration: r.vibration, current: r.current }]
          return { ...prev, from, to, points }
        }),
      ),
    [onReading],
  )

  const f = fc.data
  const banner = bannerFor(machine, reading, f)

  const toggle = async () => {
    await api.updateMachine({ status: machine.status === 'running' ? 'stopped' : 'running' })
    reloadMachine()
  }

  return (
    <main className="page">
      <PageHead title="Dashboard" subtitle="Live readings, limits and what the next hour looks like.">
        <div className="head-meta">
          {reading && <span className="num">Last reading {clockSec(reading.ts)}</span>}
        </div>
      </PageHead>

      <div className="stack">
        <section className={`card banner ${banner.tone}`}>
          <div className="banner-icon">
            <Icon name={banner.icon} />
          </div>
          <div>
            <div className="banner-title">{banner.title}</div>
            <div className="banner-sub">{banner.sub}</div>
          </div>
          <div className="banner-actions">
            <button className="btn" onClick={toggle}>
              <Icon name={machine.status === 'running' ? 'pause' : 'play'} />
              {machine.status === 'running' ? 'Stop machine' : 'Start machine'}
            </button>
          </div>
        </section>

        <HealthCard machine={machine} reading={reading} summary={maint.data?.summary} />

        <div className="grid grid-3">
          {METRIC_KEYS.map(k => {
            const t = machine.thresholds[k]
            const v = reading?.[k]
            const level = levelOf(v, t)
            const mf = f?.available ? f.metrics[k] : null
            const ahead = mf && machine.status === 'running' ? mf.points[AHEAD - 1].value : null
            const vd = mf ? verdict(mf, t) : null
            return (
              <section key={k} className="card kpi">
                <div className="kpi-top">
                  <span className="kpi-label">
                    <Icon name={k} />
                    {METRICS[k].label}
                  </span>
                  <LevelBadge level={level} />
                </div>
                <div className={`kpi-value num ${level}`}>
                  {fmt(k, v)}
                  <small>{METRICS[k].unit}</small>
                </div>
                <Rail metric={k} value={v} thresholds={t} ahead={ahead} aheadLabel={`in ${AHEAD} min`} />
                <div className="kpi-foot">
                  <span>
                    In {AHEAD} min <b className="num">{ahead !== null ? `${fmt(k, ahead)} ${METRICS[k].unit}` : '–'}</b>
                  </span>
                  {vd && <span className={vd.tone !== 'ok' ? 'soon' : ''}>{vd.text}</span>}
                </div>
              </section>
            )
          })}
        </div>

        <div className="grid grid-main">
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Live readings</h2>
                <p>Last 60 minutes with warning and critical limits</p>
              </div>
              <Segmented label="Reading" options={METRIC_KEYS.map(k => ({ value: k, label: METRICS[k].label }))} value={metric} onChange={setMetric} />
            </div>
            <div className="chart-pad">
              {live?.points.length ? (
                <HistoryChart metric={metric} series={live} thresholds={machine.thresholds[metric]} range="1h" height={260} />
              ) : (
                <Empty title="No readings in the last hour">They show up here as soon as the sensor sends data.</Empty>
              )}
            </div>
          </section>

          <section className="card compact">
            <div className="card-head">
              <div>
                <h2>Open alerts</h2>
                <p>{alerts.data ? `${alerts.data.total} open` : ' '}</p>
              </div>
              <Link to="/alerts">View all</Link>
            </div>
            {alerts.data?.items.length ? (
              <ul className="alert-list">
                {alerts.data.items.map(a => (
                  <li key={a.id} className="alert-item">
                    <span className={`alert-ic ${a.level}`}>
                      <Icon name={a.kind === 'forecast' ? 'trend' : 'warning'} />
                    </span>
                    <div>
                      <div className="alert-msg small">{a.message}</div>
                      <div className="alert-meta">
                        {a.kind === 'forecast' && <span className="badge forecast">Forecast</span>}
                        <span>{ago(a.updatedAt)}</span>
                      </div>
                    </div>
                    <span />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="No open alerts">You'll see one here when a reading crosses a limit.</Empty>
            )}
          </section>
        </div>

        <div className="grid grid-2">
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Next hour</h2>
                <p>Forecast from the last 90 minutes of readings</p>
              </div>
              <Link to="/forecast">Details</Link>
            </div>
            <ErrorNote error={fc.error} />
            {f && !f.available && <Empty title="Not enough data yet">{f.reason}</Empty>}
            {f?.available &&
              METRIC_KEYS.map(k => {
                const vd = verdict(f.metrics[k], machine.thresholds[k])
                return (
                  <div key={k} className="fc-row">
                    <span style={{ fontWeight: 550 }}>{METRICS[k].label}</span>
                    <span className="num">
                      {fmt(k, f.metrics[k].points[59].value)} {METRICS[k].unit} <span className="muted small">in 60 min</span>
                    </span>
                    <span className={`v ${vd.tone}`}>{vd.text}</span>
                    <span className="muted small num" style={{ textAlign: 'right' }}>
                      peak {fmt(k, f.metrics[k].peak)}
                    </span>
                  </div>
                )
              })}
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h2>Last 24 hours</h2>
                <p>{day.data ? `${day.data.count.toLocaleString()} readings` : ' '}</p>
              </div>
              <Link to="/history">History</Link>
            </div>
            {day.data && (
              <table className="table num">
                <thead>
                  <tr>
                    <th>Reading</th>
                    <th className="r">Lowest</th>
                    <th className="r">Average</th>
                    <th className="r">Highest</th>
                  </tr>
                </thead>
                <tbody>
                  {METRIC_KEYS.map(k => {
                    const s = day.data.stats[k]
                    const hiLevel = s ? levelOf(s.max, machine.thresholds[k]) : 'ok'
                    return (
                      <tr key={k}>
                        <td>
                          {METRICS[k].label} <span className="muted small">{METRICS[k].unit}</span>
                        </td>
                        <td className="r">{fmt(k, s?.min)}</td>
                        <td className="r">{fmt(k, s?.avg)}</td>
                        <td className="r" style={{ color: hiLevel === 'critical' ? 'var(--crit)' : hiLevel === 'warning' ? 'var(--warn)' : undefined, fontWeight: 600 }}>
                          {fmt(k, s?.max)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <MaintenanceCard data={maint.data} />
      </div>
    </main>
  )
}

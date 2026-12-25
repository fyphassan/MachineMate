import { useEffect, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { METRICS, fmt, levelOf, LEVEL_WORD } from './format'
import { useLive } from './live'
import { useMachine } from './machine'
import { useTheme } from './theme'

// ---------- icons (simple 24px line icons) ----------
const PATHS = {
  dashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  forecast: 'M3 17l5-5 4 4 8-8M15 8h5v5',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 3',
  alerts: 'M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  menu: 'M3 6h18M3 12h18M3 18h18',
  machine: 'M4 7h16v10H4zM8 17v3M16 17v3M8 11h3M14 11h2',
  temperature: 'M14 14.8V4a2 2 0 1 0-4 0v10.8a4 4 0 1 0 4 0z',
  vibration: 'M2 12h3l2-6 3 12 3-9 2 5 2-2h5',
  current: 'M13 2L4 14h7l-1 8 9-12h-7z',
  check: 'M20 6L9 17l-5-5',
  warning: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  trend: 'M3 17l6-6 4 4 8-8',
  pause: 'M9 5v14M15 5v14',
  play: 'M7 4l13 8-13 8z',
  x: 'M18 6L6 18M6 6l12 12',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  wrench: 'M14.7 6.3a4 4 0 0 1-5.2 5.2L4 17v3h3l5.5-5.5a4 4 0 0 0 5.2-5.2l-2.3 2.3-2.3-.6-.6-2.3z',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  plus: 'M12 5v14M5 12h14',
  reports: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
}

// MachineMate logo, drawn inline so it never depends on a file in /public.
export function Logo({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ flex: 'none' }}>
      <rect width="32" height="32" rx="8" fill="#FF9F1C" />
      <path d="M7.5 21a8.5 8.5 0 0 1 17 0" fill="none" stroke="#1A1003" strokeOpacity="0.45" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M16 21l5-6.5" stroke="#1A1003" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="16" cy="21" r="2.2" fill="#1A1003" />
    </svg>
  )
}

export function Icon({ name, className = 'icon' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

// ---------- limit rail ----------
// Track split into normal / warning / critical zones, a needle at the live value and an optional
// hollow marker where the forecast says the value is heading.
export function Rail({ metric, value, thresholds, ahead, aheadLabel }) {
  const t = thresholds
  const max = t.critical * 1.25
  const pct = v => `${Math.min(100, Math.max(0, (v / max) * 100))}%`
  const m = METRICS[metric]
  const hasAhead = ahead !== undefined && ahead !== null
  return (
    <div>
      <div
        className="rail"
        role="img"
        aria-label={`${m.label} ${fmt(metric, value)} ${m.unit}. Warning at ${t.warning}, critical at ${t.critical}.${hasAhead ? ` Forecast ${fmt(metric, ahead)} ${aheadLabel || ''}.` : ''}`}
      >
        <div className="rail-zone ok" style={{ width: pct(t.warning) }} />
        <div className="rail-zone warning" style={{ width: `calc(${pct(t.critical)} - ${pct(t.warning)})` }} />
        <div className="rail-zone critical" style={{ flex: 1 }} />
        {hasAhead && <div className="rail-ghost" style={{ left: pct(ahead) }} title={`Forecast ${aheadLabel || ''}: ${fmt(metric, ahead)} ${m.unit}`} />}
        {value !== null && value !== undefined && <div className="rail-needle" style={{ left: pct(value) }} />}
      </div>
      <div className="rail-scale num" aria-hidden="true">
        <span style={{ left: 0 }}>0</span>
        <span style={{ left: pct(t.warning) }}>{t.warning}</span>
        <span style={{ left: pct(t.critical) }}>{t.critical}</span>
      </div>
    </div>
  )
}

export function LevelBadge({ level }) {
  const cls = level === 'ok' ? 'ok' : level === 'warning' ? 'warning' : level === 'critical' ? 'critical' : 'neutral'
  return <span className={`badge ${cls}`}>{LEVEL_WORD[level] || 'No data'}</span>
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function PageHead({ title, subtitle, children }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

// ---------- sidebar ----------
function machineLevel(machine, latest) {
  if (!machine) return 'idle'
  if (machine.status === 'stopped') return 'idle'
  const r = latest || machine.latest
  if (!r) return 'idle'
  let lvl = 'ok'
  for (const k of Object.keys(METRICS)) {
    const l = levelOf(r[k], machine.thresholds[k])
    if (l === 'critical') return 'critical'
    if (l === 'warning') lvl = 'warning'
  }
  return lvl
}

export function Sidebar({ onSignOut, openAlerts, maintenanceDue, onNavigate }) {
  const { connected } = useLive()
  const { theme, toggle } = useTheme()
  const badges = { '/alerts': openAlerts, '/maintenance': maintenanceDue }
  const groups = [
    ['Monitor', [['/', 'Dashboard', 'dashboard'], ['/forecast', 'Forecast', 'forecast'], ['/history', 'History', 'history']]],
    ['Manage', [['/alerts', 'Alerts', 'alerts'], ['/maintenance', 'Maintenance', 'wrench'], ['/reports', 'Reports', 'reports'], ['/settings', 'Settings', 'settings']]],
  ]
  return (
    <aside className="sidebar">
      <NavLink to="/" end className="side-brand" onClick={onNavigate} style={{ textDecoration: 'none' }} title="Go to dashboard">
        <Logo />
        MachineMate
      </NavLink>
      <nav aria-label="Main">
        {groups.map(([label, items]) => (
          <div key={label} className="side-group">
            <div className="side-label">{label}</div>
            <div className="side-nav">
              {items.map(([to, text, icon]) => (
                <NavLink key={to} to={to} end={to === '/'} onClick={onNavigate}>
                  <Icon name={icon} />
                  {text}
                  {badges[to] > 0 && <span className="count num">{badges[to]}</span>}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="side-foot">
        <div className="side-status">
          <div className="side-row">
            <span>Live data</span>
            <b>
              <span className={`dot ${connected ? 'ok pulse' : 'idle'}`} />
              {connected ? 'Connected' : 'Reconnecting'}
            </b>
          </div>
          <div className="side-row">
            <span>Open alerts</span>
            <b className="num">{openAlerts}</b>
          </div>
        </div>
        <button className="theme-toggle" role="switch" aria-checked={theme === 'dark'} onClick={toggle}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <Icon name="moon" />
            Dark mode
          </span>
          <span className="track" />
        </button>
        <div className="side-user">
          <span className="avatar">A</span>
          <span className="who">
            <strong>Admin</strong>
            <br />
            <small>Signed in</small>
          </span>
          <button className="icon-btn" onClick={() => { if (window.confirm('Sign out of MachineMate?')) onSignOut() }} aria-label="Sign out" title="Sign out">
            <Icon name="logout" />
          </button>
        </div>
      </div>
    </aside>
  )
}

function useClock() {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return now
}

// Header across the top of every page: the machine, its state, live connection and the time.
export function Topbar({ onMenu }) {
  const { connected, latest } = useLive()
  const { machine } = useMachine()
  const now = useClock()
  const level = machineLevel(machine, latest)
  const word = { ok: 'Normal', warning: 'Warning', critical: 'Critical', idle: machine?.status === 'stopped' ? 'Stopped' : 'No data' }[level]
  return (
    <header className="topbar">
      <button className="menu-btn" onClick={onMenu} aria-label="Open menu">
        <Icon name="menu" />
      </button>
      {machine && (
        <div className="machine-chip">
          <NavLink to="/" end aria-label="Go to dashboard" title="Go to dashboard" style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, textDecoration: 'none', color: 'inherit' }}>
            <span className="m-ic">
              <Icon name="machine" />
            </span>
            <span style={{ minWidth: 0 }}>
              <div className="m-name">{machine.name}</div>
              <div className="m-loc">{machine.location || 'No location set'}</div>
            </span>
          </NavLink>
          <span className={`state-pill ${level}`}>
            <span className={`dot ${level}`} />
            {word}
          </span>
        </div>
      )}
      <div className="topbar-right">
        <span className="live" title={connected ? 'Receiving live readings' : 'Live connection lost, retrying'}>
          <span className={`dot ${connected ? 'ok pulse' : 'idle'}`} />
          <span>{connected ? 'Live' : 'Reconnecting'}</span>
        </span>
        <span className="clock num">{new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
      </div>
    </header>
  )
}

export function AlertToast() {
  const { lastAlert, dismissAlert } = useLive()
  const navigate = useNavigate()
  if (!lastAlert) return null
  return (
    <div className={`toast ${lastAlert.level}`} role="status">
      <div className="toast-top">
        <strong>
          {lastAlert.kind === 'forecast' ? 'Forecast alert' : lastAlert.level === 'critical' ? 'Critical alert' : 'Warning'}
        </strong>
        <button className="btn small" onClick={dismissAlert} aria-label="Dismiss">
          <Icon name="x" />
        </button>
      </div>
      <p>{lastAlert.message}</p>
      <div className="toast-actions">
        <button
          className="btn small"
          onClick={() => {
            dismissAlert()
            navigate('/alerts')
          }}
        >
          View alerts
        </button>
      </div>
    </div>
  )
}

export const ErrorNote = ({ error }) => (error ? <div className="notice error">{error.message || String(error)}</div> : null)

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  )
}

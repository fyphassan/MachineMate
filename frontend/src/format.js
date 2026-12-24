export const METRICS = {
  temperature: { label: 'Temperature', short: 'Temp', unit: '°C', digits: 1 },
  vibration: { label: 'Vibration', short: 'Vibration', unit: 'mm/s', digits: 2 },
  current: { label: 'Current', short: 'Current', unit: 'A', digits: 1 },
}
export const METRIC_KEYS = Object.keys(METRICS)

export const fmt = (key, v) => (v === null || v === undefined || Number.isNaN(v) ? '–' : Number(v).toFixed(METRICS[key].digits))

export const clock = ts => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
export const clockSec = ts => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
export const dayClock = ts =>
  new Date(ts).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })

export const dateShort = ts => new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })

export function ago(ts, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000))
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} h ago`
  return `${Math.round(h / 24)} days ago`
}

export function levelOf(value, t) {
  if (value === null || value === undefined) return 'none'
  if (value >= t.critical) return 'critical'
  if (value >= t.warning) return 'warning'
  return 'ok'
}

export const LEVEL_WORD = { ok: 'Normal', warning: 'Warning', critical: 'Critical', none: 'No data', 'no-data': 'No data' }

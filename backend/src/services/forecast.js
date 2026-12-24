import { Reading, oid } from '../models/index.js'
import { METRIC_KEYS, round } from './metrics.js'

// Short-term forecasting with damped Holt (level + trend) exponential smoothing.
// Readings are averaged into 1-minute buckets, the model is fitted on the last LOOKBACK minutes,
// and projected HORIZON minutes ahead with an ~80% band that widens with distance.

const STEP_MS = 60_000
const LOOKBACK_MIN = 90
const HORIZON_MIN = 60
const MIN_POINTS = 10
const STALE_MS = 10 * 60_000

const ALPHA = 0.5 // level smoothing
const BETA = 0.25 // trend smoothing
const PHI = 0.92 // trend damping: a trend fades out over ~15-30 min instead of running on for the full hour
const Z80 = 1.28

const median = arr => {
  const s = [...arr].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export function fitHolt(series) {
  const n = series.length
  const k = Math.min(5, n - 1)
  let level = series[0]
  let trend = (series[k] - series[0]) / k
  const errors = []
  for (let i = 1; i < n; i++) {
    const predicted = level + PHI * trend
    if (i > 3) errors.push(series[i] - predicted)
    const prevLevel = level
    level = ALPHA * series[i] + (1 - ALPHA) * predicted
    trend = BETA * (level - prevLevel) + (1 - BETA) * PHI * trend
  }
  // Robust spread (median absolute deviation) so one past spike doesn't blow up the band.
  const sigma = errors.length ? 1.4826 * median(errors.map(e => Math.abs(e - median(errors)))) : 0
  return { level, trend, sigma }
}

// Point forecast h steps ahead, with the usual Holt variance: sigma^2 * (1 + sum_j (alpha + alpha*beta*d_j)^2).
export function project({ level, trend, sigma }, h) {
  let damp = 0
  let varFactor = 1
  for (let i = 1; i <= h; i++) {
    if (i < h) varFactor += (ALPHA + ALPHA * BETA * (damp + PHI ** i)) ** 2
    damp += PHI ** i
  }
  const value = level + damp * trend
  const spread = Z80 * sigma * Math.sqrt(varFactor)
  return { value: Math.max(0, value), low: Math.max(0, value - spread), high: value + spread }
}

// A simple provisional model used while there isn't enough history for Holt yet: carry the
// last value forward, with a gentle, damped trend from whatever points we have. With a single
// point it is a flat line ("use the last value"). The band comes from the recent spread.
export function fitSimple(series) {
  const n = series.length
  const level = series[n - 1]
  // per-minute slope across the available points, damped by half so a short burst doesn't run away
  const trend = n >= 2 ? ((series[n - 1] - series[0]) / (n - 1)) * 0.5 : 0
  let sigma
  if (n >= 2) {
    const mean = series.reduce((a, b) => a + b, 0) / n
    sigma = Math.sqrt(series.reduce((a, b) => a + (b - mean) ** 2, 0) / n)
  } else {
    sigma = Math.abs(level) * 0.03 // one point: a small default uncertainty so the band isn't zero
  }
  return { level, trend, sigma }
}

export function projectSimple({ level, trend, sigma }, h) {
  // Damp the trend the same way Holt does, so a short burst flattens out over the hour instead
  // of running away in a straight line.
  let damp = 0
  for (let i = 1; i <= h; i++) damp += PHI ** i
  const value = Math.max(0, level + damp * trend)
  const spread = Z80 * sigma * Math.sqrt(h) // widens gently with the horizon
  return { value, low: Math.max(0, value - spread), high: value + spread }
}

// Turn a fitted model into the per-metric forecast (points + when limits are crossed).
// Shared by the real (Holt) and the provisional (simple) paths.
function metricsFrom(machine, buckets, lastT, fit, proj) {
  const metrics = {}
  for (const key of METRIC_KEYS) {
    const series = buckets.map(b => b[key])
    const model = fit(series)
    const t = machine.thresholds[key]
    const points = []
    let warningIn = null
    let criticalIn = null
    let peak = -Infinity
    for (let h = 1; h <= HORIZON_MIN; h++) {
      const p = proj(model, h)
      points.push({ t: lastT + h * STEP_MS, value: round(p.value), low: round(p.low), high: round(p.high) })
      if (warningIn === null && p.value >= t.warning) warningIn = h
      if (criticalIn === null && p.value >= t.critical) criticalIn = h
      peak = Math.max(peak, p.value)
    }
    metrics[key] = {
      now: round(series[series.length - 1]),
      trendPerHour: round(model.trend * 60),
      peak: round(peak),
      warningInMinutes: warningIn,
      criticalInMinutes: criticalIn,
      points,
    }
  }
  return metrics
}

// Build the whole forecast from a machine's recent 1-minute buckets. Pure, so it is unit-testable.
export function forecastFromBuckets(machine, buckets, now = Date.now()) {
  // `modelName` is what the UI shows. Today the prediction is produced by the built-in model
  // below; it is the stand-in for the real ML model that will replace it later, and the rest of
  // the app does not need to change when that swap happens.
  const base = { machineId: machine.id, generatedAt: now, modelName: 'Prediction model', stepMinutes: 1, horizonMinutes: HORIZON_MIN }

  if (buckets.length === 0) {
    return { ...base, method: 'none', available: false, reason: 'No readings yet. Once the machine is running, a forecast appears within a minute or two.' }
  }
  const lastT = buckets[buckets.length - 1].t
  if (now - lastT > STALE_MS) {
    return { ...base, method: 'none', available: false, reason: 'No readings in the last 10 minutes, so there is nothing current to forecast from.' }
  }

  const history = buckets.slice(-60).map(b => ({ t: b.t, temperature: round(b.temperature), vibration: round(b.vibration), current: round(b.current) }))

  // Not enough history for Holt yet: show a simple provisional estimate instead of nothing.
  if (buckets.length < MIN_POINTS) {
    return {
      ...base,
      method: 'simple',
      available: true,
      provisional: true,
      reason: `Early estimate from the last ${buckets.length} min of data. It firms up once there are ${MIN_POINTS} minutes of readings.`,
      history,
      metrics: metricsFrom(machine, buckets, lastT, fitSimple, projectSimple),
    }
  }

  return {
    ...base,
    method: 'damped-holt',
    available: true,
    provisional: false,
    history,
    metrics: metricsFrom(machine, buckets, lastT, fitHolt, project),
  }
}

// Pull the recent 1-minute buckets from MongoDB, then run the forecast.
export async function buildForecast(machine, now = Date.now()) {
  const rows = await Reading.aggregate([
    { $match: { machineId: oid(machine.id), ts: { $gte: now - LOOKBACK_MIN * STEP_MS } } },
    {
      $group: {
        _id: { $subtract: ['$ts', { $mod: ['$ts', STEP_MS] }] },
        temperature: { $avg: '$temperature' },
        vibration: { $avg: '$vibration' },
        current: { $avg: '$current' },
      },
    },
    { $sort: { _id: 1 } },
  ])
  const buckets = rows.map(r => ({ t: r._id, temperature: r.temperature, vibration: r.vibration, current: r.current }))
  return forecastFromBuckets(machine, buckets, now)
}

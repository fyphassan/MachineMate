// The three signals every machine reports, with units and allowed threshold ranges.
export const METRICS = {
  temperature: { label: 'Temperature', unit: '°C', max: 200 },
  vibration: { label: 'Vibration', unit: 'mm/s', max: 50 },
  current: { label: 'Current', unit: 'A', max: 500 },
}
export const METRIC_KEYS = Object.keys(METRICS)

export const DEFAULT_THRESHOLDS = {
  temperature: { warning: 70, critical: 85 },
  vibration: { warning: 7, critical: 11 },
  current: { warning: 40, critical: 50 },
}

export class ValidationError extends Error {
  constructor(message) {
    super(message)
    this.status = 400
  }
}

// Merges a partial thresholds object over a base, then checks every value.
export function mergeThresholds(base, patch = {}) {
  if (patch === null || typeof patch !== 'object') throw new ValidationError('thresholds must be an object')
  const out = {}
  for (const key of METRIC_KEYS) {
    const p = patch[key] || {}
    const warning = p.warning ?? base[key].warning
    const critical = p.critical ?? base[key].critical
    for (const [name, v] of [['warning', warning], ['critical', critical]]) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > METRICS[key].max) {
        throw new ValidationError(`${key}.${name} must be a number between 0 and ${METRICS[key].max}`)
      }
    }
    if (critical <= warning) throw new ValidationError(`${key}: critical must be higher than warning`)
    out[key] = { warning, critical }
  }
  return out
}

export function levelFor(value, t) {
  if (value >= t.critical) return 'critical'
  if (value >= t.warning) return 'warning'
  return 'ok'
}

export function stateOf(reading, thresholds) {
  if (!reading) return { overall: 'no-data' }
  const state = {}
  let overall = 'ok'
  for (const key of METRIC_KEYS) {
    state[key] = levelFor(reading[key], thresholds[key])
    if (state[key] === 'critical') overall = 'critical'
    else if (state[key] === 'warning' && overall === 'ok') overall = 'warning'
  }
  state.overall = overall
  return state
}

export const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d

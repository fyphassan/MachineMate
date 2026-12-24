import { Alert, isValidId } from '../models/index.js'
import { bus } from './bus.js'
import { METRICS, METRIC_KEYS, ValidationError, levelFor, round } from './metrics.js'
import { NotFoundError } from './machines.js'

const RANK = { ok: 0, warning: 1, critical: 2 }
const FORECAST_WINDOW_MIN = 30

// Map an alert document to the API shape. machineName comes from a populated machineId or is passed in.
const toAlert = (d, machineName) =>
  d && {
    id: String(d._id),
    machineId: String(d.machineId?._id || d.machineId),
    machineName: machineName ?? d.machineId?.name,
    metric: d.metric,
    level: d.level,
    kind: d.kind,
    value: d.value,
    threshold: d.threshold,
    message: d.message,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    resolvedAt: d.resolvedAt ?? null,
  }

// One open alert per machine + metric + kind. A repeat crossing updates it instead of adding a new row,
// and a warning that becomes critical is escalated in place.
async function raise(machine, { metric, level, kind, value, threshold, message }) {
  const now = Date.now()
  const open = await Alert.findOne({ machineId: machine.id, metric, kind, resolvedAt: null })
  let doc
  let event
  if (!open) {
    doc = await Alert.create({ machineId: machine.id, metric, level, kind, value, threshold, message, createdAt: now, updatedAt: now, resolvedAt: null })
    event = 'alert:new'
  } else if (RANK[level] > RANK[open.level]) {
    open.set({ level, value, threshold, message, updatedAt: now })
    doc = await open.save()
    event = 'alert:updated'
  } else {
    open.value = Math.max(open.value, value)
    open.updatedAt = now
    await open.save()
    return
  }
  bus.emit('alert', { type: event, alert: toAlert(doc, machine.name) })
}

export async function checkLiveReading(machine, reading) {
  for (const metric of METRIC_KEYS) {
    const t = machine.thresholds[metric]
    const value = reading[metric]
    const level = levelFor(value, t)
    if (level === 'ok') continue
    const { label, unit } = METRICS[metric]
    await raise(machine, {
      metric,
      level,
      kind: 'live',
      value: round(value),
      threshold: t[level],
      message: `${label} at ${round(value, 1)} ${unit} is above the ${level} limit of ${t[level]} ${unit}.`,
    })
  }
}

export async function checkForecast(machine, forecast) {
  // Only the real (Holt) forecast raises alerts; the provisional early estimate does not, so a
  // two- or three-point trend can't fire a premature warning.
  if (!forecast.available || forecast.provisional) return
  for (const metric of METRIC_KEYS) {
    const f = forecast.metrics[metric]
    const t = machine.thresholds[metric]
    const nowLevel = levelFor(f.now, t)
    let level = null
    let minutes = null
    if (f.criticalInMinutes !== null && f.criticalInMinutes <= FORECAST_WINDOW_MIN && nowLevel !== 'critical') {
      level = 'critical'
      minutes = f.criticalInMinutes
    } else if (f.warningInMinutes !== null && f.warningInMinutes <= FORECAST_WINDOW_MIN && nowLevel === 'ok') {
      level = 'warning'
      minutes = f.warningInMinutes
    }
    if (!level) continue
    const { label, unit } = METRICS[metric]
    await raise(machine, {
      metric,
      level,
      kind: 'forecast',
      value: f.points[minutes - 1].value,
      threshold: t[level],
      message: `${label} is trending up and is expected to reach the ${level} limit of ${t[level]} ${unit} in about ${minutes} min.`,
    })
  }
}

export async function listAlerts({ status = 'open', machineId, level, kind, limit = 50, offset = 0 } = {}) {
  const filter = {}
  if (status === 'open') filter.resolvedAt = null
  else if (status === 'resolved') filter.resolvedAt = { $ne: null }
  else if (status !== 'all') throw new ValidationError('status must be open, resolved or all')
  if (machineId) filter.machineId = machineId
  if (level) {
    if (!['warning', 'critical'].includes(level)) throw new ValidationError('level must be warning or critical')
    filter.level = level
  }
  if (kind) {
    if (!['live', 'forecast'].includes(kind)) throw new ValidationError('kind must be live or forecast')
    filter.kind = kind
  }
  const lim = Math.min(200, Math.max(1, Number(limit) || 50))
  const off = Math.max(0, Number(offset) || 0)

  const [total, docs] = await Promise.all([
    Alert.countDocuments(filter),
    // resolvedAt null (open) sorts first, then newest first.
    Alert.find(filter).sort({ resolvedAt: 1, updatedAt: -1 }).skip(off).limit(lim).populate('machineId', 'name'),
  ])
  return { items: docs.map(d => toAlert(d)), total, limit: lim, offset: off }
}

export async function resolveAlert(id) {
  if (!isValidId(id)) throw new NotFoundError('Alert not found')
  const doc = await Alert.findById(id)
  if (!doc) throw new NotFoundError('Alert not found')
  if (!doc.resolvedAt) {
    doc.resolvedAt = Date.now()
    await doc.save()
  }
  await doc.populate('machineId', 'name')
  const alert = toAlert(doc)
  bus.emit('alert', { type: 'alert:resolved', alert })
  return alert
}

export async function resolveAll() {
  const res = await Alert.updateMany({ resolvedAt: null }, { $set: { resolvedAt: Date.now() } })
  bus.emit('alert', { type: 'alert:bulk-resolved' })
  return { resolved: res.modifiedCount || 0 }
}

export async function clearResolved() {
  const res = await Alert.deleteMany({ resolvedAt: { $ne: null } })
  return { deleted: res.deletedCount || 0 }
}

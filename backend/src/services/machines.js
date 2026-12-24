import { Machine, Reading, Alert, oid } from '../models/index.js'
import { DEFAULT_THRESHOLDS, ValidationError, mergeThresholds, stateOf } from './metrics.js'

export class NotFoundError extends Error {
  constructor(message = 'Not found') {
    super(message)
    this.status = 404
  }
}

// Map a Mongoose machine document to the plain shape the API returns.
export const toMachine = d =>
  d && {
    id: String(d._id),
    name: d.name,
    location: d.location,
    status: d.status,
    simulate: d.simulate,
    thresholds: {
      temperature: { warning: d.thresholds.temperature.warning, critical: d.thresholds.temperature.critical },
      vibration: { warning: d.thresholds.vibration.warning, critical: d.thresholds.vibration.critical },
      current: { warning: d.thresholds.current.warning, critical: d.thresholds.current.critical },
    },
    runtimeMs: d.runtimeMs || 0,
    runSince: d.runSince ?? null,
    notify: { enabled: d.notify?.enabled ?? true, email: d.notify?.email || '', level: d.notify?.level || 'critical' },
    createdAt: d.createdAt,
  }

// Total hours the machine has run, including the current (ongoing) run if it is running now.
export const runningHours = (machine, now = Date.now()) => {
  const extra = machine.status === 'running' && machine.runSince ? Math.max(0, now - machine.runSince) : 0
  return (machine.runtimeMs + extra) / 3_600_000
}

export async function latestReading(machineId) {
  const r = await Reading.findOne({ machineId }).sort({ ts: -1 }).lean()
  return r ? { ts: r.ts, temperature: r.temperature, vibration: r.vibration, current: r.current } : null
}

async function openAlertCounts(machineId) {
  const [row] = await Alert.aggregate([
    { $match: { machineId: oid(machineId), resolvedAt: null } },
    { $group: { _id: null, n: { $sum: 1 }, crit: { $sum: { $cond: [{ $eq: ['$level', 'critical'] }, 1, 0] } } } },
  ])
  return { openAlerts: row?.n || 0, openCritical: row?.crit || 0 }
}

// Machine plus its latest reading, per-metric state, open alert counts and running hours.
export async function withLive(machine) {
  const [latest, counts] = await Promise.all([latestReading(machine.id), openAlertCounts(machine.id)])
  return { ...machine, latest, state: stateOf(latest, machine.thresholds), ...counts, runningHours: Math.round(runningHours(machine)) }
}

// The app watches exactly one machine: the first one created.
export async function getMain() {
  const m = toMachine(await Machine.findOne().sort({ createdAt: 1, _id: 1 }))
  if (!m) throw new NotFoundError('No machine is set up yet')
  return m
}

export async function hasMachine() {
  return !!(await Machine.exists({}))
}

export async function getMachine(id) {
  const m = toMachine(await Machine.findById(id))
  if (!m) throw new NotFoundError('Machine not found')
  return m
}

function cleanText(v, field, { required = false, max = 80 } = {}) {
  if (v === undefined) {
    if (required) throw new ValidationError(`${field} is required`)
    return undefined
  }
  if (typeof v !== 'string') throw new ValidationError(`${field} must be text`)
  const s = v.trim()
  if (required && !s) throw new ValidationError(`${field} is required`)
  if (s.length > max) throw new ValidationError(`${field} must be at most ${max} characters`)
  return s
}

export async function createMachine(body = {}) {
  const name = cleanText(body.name, 'name', { required: true })
  const location = cleanText(body.location, 'location') ?? ''
  const thresholds = mergeThresholds(DEFAULT_THRESHOLDS, body.thresholds)
  const simulate = body.simulate === undefined ? true : !!body.simulate
  const now = Date.now()
  const doc = await Machine.create({ name, location, simulate, thresholds, runtimeMs: 0, runSince: now, createdAt: now })
  return toMachine(doc)
}

export async function updateMachine(id, body = {}) {
  const current = await getMachine(id)
  const update = {}
  const name = cleanText(body.name, 'name')
  if (name !== undefined) {
    if (!name) throw new ValidationError('name is required')
    update.name = name
  }
  const location = cleanText(body.location, 'location')
  if (location !== undefined) update.location = location
  if (body.status !== undefined) {
    if (!['running', 'stopped'].includes(body.status)) throw new ValidationError('status must be running or stopped')
    update.status = body.status
    // Keep running-hours tracking correct when the machine starts or stops.
    if (body.status !== current.status) {
      const now = Date.now()
      if (body.status === 'running') {
        update.runSince = now
      } else {
        update.runtimeMs = (current.runtimeMs || 0) + (current.runSince ? Math.max(0, now - current.runSince) : 0)
        update.runSince = null
      }
    }
  }
  if (body.simulate !== undefined) update.simulate = !!body.simulate
  if (body.thresholds !== undefined) update.thresholds = mergeThresholds(current.thresholds, body.thresholds)
  if (body.notify !== undefined) {
    const n = body.notify || {}
    const email = n.email === undefined ? current.notify.email : String(n.email).trim()
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ValidationError('notify.email must be a valid email address')
    const level = n.level === undefined ? current.notify.level : n.level
    if (!['warning', 'critical'].includes(level)) throw new ValidationError('notify.level must be warning or critical')
    update.notify = { enabled: n.enabled === undefined ? current.notify.enabled : !!n.enabled, email, level }
  }

  const doc = await Machine.findByIdAndUpdate(id, { $set: update }, { returnDocument: 'after' })
  if (!doc) throw new NotFoundError('Machine not found')
  return toMachine(doc)
}

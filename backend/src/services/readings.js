import { Reading, oid } from '../models/index.js'
import { bus } from './bus.js'
import { METRIC_KEYS, METRICS, ValidationError, round, stateOf } from './metrics.js'
import { getMachine } from './machines.js'
import { checkLiveReading, checkForecast } from './alerts.js'
import { buildForecast } from './forecast.js'

export const RANGES = {
  '1h': 60 * 60_000,
  '6h': 6 * 60 * 60_000,
  '24h': 24 * 60 * 60_000,
  '7d': 7 * 24 * 60 * 60_000,
}
const TARGET_POINTS = 240
const FORECAST_CHECK_MS = 60_000
const lastForecastCheck = new Map()

export function validateReading(body = {}) {
  const r = {}
  for (const key of METRIC_KEYS) {
    const v = typeof body[key] === 'string' && body[key].trim() !== '' ? Number(body[key]) : body[key]
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > METRICS[key].max * 2) {
      throw new ValidationError(`${key} must be a number between 0 and ${METRICS[key].max * 2}`)
    }
    r[key] = v
  }
  return r
}

// Store one reading, push it to live listeners, and check live + forecast thresholds.
export async function ingest(machineId, body, { ts = Date.now(), checkAlerts = true } = {}) {
  const machine = await getMachine(machineId)
  const r = validateReading(body)
  await Reading.create({ machineId: machine.id, ts, temperature: r.temperature, vibration: r.vibration, current: r.current })
  const reading = { ts, ...r }

  if (checkAlerts) {
    await checkLiveReading(machine, reading)
    const last = lastForecastCheck.get(machine.id) || 0
    if (ts - last >= FORECAST_CHECK_MS) {
      lastForecastCheck.set(machine.id, ts)
      await checkForecast(machine, await buildForecast(machine, ts))
    }
  }

  bus.emit('reading', { machineId: machine.id, reading, state: stateOf(reading, machine.thresholds) })
  return reading
}

export async function insertBatch(machineId, rows) {
  if (!rows.length) return
  const docs = rows.map(r => ({ machineId, ts: r.ts, temperature: r.temperature, vibration: r.vibration, current: r.current }))
  await Reading.insertMany(docs, { ordered: false })
}

// Average readings into `bucket`-ms slots over [from, now]. Pure helper used by series and forecast.
function bucketPipeline(machineId, from, bucket) {
  return [
    { $match: { machineId: oid(machineId), ts: { $gte: from } } },
    {
      $group: {
        _id: { $subtract: ['$ts', { $mod: ['$ts', bucket] }] },
        temperature: { $avg: '$temperature' },
        vibration: { $avg: '$vibration' },
        current: { $avg: '$current' },
      },
    },
    { $sort: { _id: 1 } },
  ]
}

// Averaged series for charts plus min/avg/max for the whole range.
export async function series(machineId, range = '1h', now = Date.now()) {
  const span = RANGES[range]
  if (!span) throw new ValidationError(`range must be one of ${Object.keys(RANGES).join(', ')}`)
  await getMachine(machineId)
  const from = now - span
  const bucket = Math.max(1000, Math.round(span / TARGET_POINTS))

  const [rows, aggRows] = await Promise.all([
    Reading.aggregate(bucketPipeline(machineId, from, bucket)),
    Reading.aggregate([
      { $match: { machineId: oid(machineId), ts: { $gte: from } } },
      {
        $group: {
          _id: null,
          n: { $sum: 1 },
          tmin: { $min: '$temperature' }, tavg: { $avg: '$temperature' }, tmax: { $max: '$temperature' },
          vmin: { $min: '$vibration' }, vavg: { $avg: '$vibration' }, vmax: { $max: '$vibration' },
          cmin: { $min: '$current' }, cavg: { $avg: '$current' }, cmax: { $max: '$current' },
        },
      },
    ]),
  ])

  const points = rows.map(r => ({ t: r._id, temperature: round(r.temperature), vibration: round(r.vibration), current: round(r.current) }))
  const agg = aggRows[0] || { n: 0 }
  const stat = (a, b, c) => (agg.n ? { min: round(a), avg: round(b), max: round(c) } : null)
  return {
    machineId: String(machineId),
    range,
    from,
    to: now,
    bucketMs: bucket,
    count: agg.n,
    points,
    stats: {
      temperature: stat(agg.tmin, agg.tavg, agg.tmax),
      vibration: stat(agg.vmin, agg.vavg, agg.vmax),
      current: stat(agg.cmin, agg.cavg, agg.cmax),
    },
  }
}

// Average load per hour of day over the last 7 days, for the "busiest hours" chart.
// tzOffsetMin is the browser's Date#getTimezoneOffset() so hours line up with the user's clock.
export async function hourlyProfile(machineId, tzOffsetMin = new Date().getTimezoneOffset(), now = Date.now()) {
  await getMachine(machineId)
  if (!Number.isFinite(tzOffsetMin) || Math.abs(tzOffsetMin) > 14 * 60) throw new ValidationError('tz must be minutes from UTC')
  const tzMs = tzOffsetMin * 60_000
  const rows = await Reading.aggregate([
    { $match: { machineId: oid(machineId), ts: { $gte: now - RANGES['7d'] } } },
    {
      $group: {
        _id: { $mod: [{ $floor: { $divide: [{ $subtract: ['$ts', tzMs] }, 3600000] } }, 24] },
        temperature: { $avg: '$temperature' },
        vibration: { $avg: '$vibration' },
        current: { $avg: '$current' },
      },
    },
    { $sort: { _id: 1 } },
  ])
  return rows.map(r => ({ hour: r._id, temperature: round(r.temperature), vibration: round(r.vibration), current: round(r.current) }))
}

export async function pruneOld(days) {
  const res = await Reading.deleteMany({ ts: { $lt: Date.now() - days * 86_400_000 } })
  return res.deletedCount || 0
}

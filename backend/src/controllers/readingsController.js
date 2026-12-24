// Readings and the analytics derived from them: incoming samples, history series,
// busiest-hours profile, and the next-hour forecast.
import { getMain } from '../services/machines.js'
import { hourlyProfile, ingest, series } from '../services/readings.js'
import { buildForecast } from '../services/forecast.js'

// POST /readings — the machine's sensor (or the simulator) posts a new sample here.
export async function postReading(req, res) {
  const body = req.body || {}
  const ts = body.ts === undefined ? Date.now() : Number(body.ts)
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 86_400_000) {
    return res.status(400).json({ error: 'ts must be a millisecond timestamp within the last day' })
  }
  const machine = await getMain()
  res.status(201).json(await ingest(machine.id, body, { ts }))
}

// GET /readings?range=1h|6h|24h|7d — an averaged series plus min/avg/max.
export async function getReadings(req, res) {
  res.json(await series((await getMain()).id, req.query.range || '1h'))
}

// GET /hourly?tz=<minutes> — the average per hour of day over the last 7 days.
export async function getHourly(req, res) {
  res.json(await hourlyProfile((await getMain()).id, req.query.tz === undefined ? undefined : Number(req.query.tz)))
}

// GET /forecast — the next-hour forecast per reading type, with time until warning/critical.
export async function getForecast(req, res) {
  res.json(await buildForecast(await getMain()))
}

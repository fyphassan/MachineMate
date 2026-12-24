import { config } from '../config.js'
import { Machine, Reading, oid } from '../models/index.js'
import { createMachine, getMain, hasMachine } from './machines.js'
import { ingest, insertBatch } from './readings.js'

// Fake sensor so the app is useful without hardware. It wanders around a baseline with slow cycles
// and noise, and now and then goes through a "fault episode" where temperature, vibration and
// current climb for a few minutes and then recover.

const gauss = () => {
  let u = 0
  let v = 0
  while (!u) u = Math.random()
  while (!v) v = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

const BASE = { temperature: 56, vibration: 3.2, current: 28 }

class MachineSim {
  constructor() {
    this.base = BASE
    this.phase = 1.7
    this.fault = null
  }

  // Shift pattern: busier between 08:00 and 18:00 local time.
  load(ts) {
    const h = new Date(ts).getHours() + new Date(ts).getMinutes() / 60
    return h >= 8 && h < 18 ? 1 : 0.55 + 0.1 * Math.sin(h)
  }

  faultLevel(ts, dtSec) {
    if (!this.fault && Math.random() < dtSec / 5400) {
      const len = (6 + Math.random() * 9) * 60_000
      this.fault = { start: ts, len, dT: 12 + Math.random() * 14, dV: 3 + Math.random() * 4, dC: 6 + Math.random() * 10 }
    }
    if (!this.fault) return null
    const p = (ts - this.fault.start) / this.fault.len
    if (p >= 1) {
      this.fault = null
      return null
    }
    return { k: p < 0.7 ? p / 0.7 : (1 - p) / 0.3, f: this.fault }
  }

  step(ts, dtSec) {
    const b = this.base
    const minutes = ts / 60_000
    const load = this.load(ts)
    const fl = this.faultLevel(ts, dtSec)
    const k = fl ? fl.k : 0
    const temperature = b.temperature + 3 * Math.sin((minutes / 90) * 2 * Math.PI + this.phase) + 6 * (load - 0.8) + 0.35 * gauss() + k * (fl?.f.dT ?? 0)
    let vibration = b.vibration + 0.6 * load + 0.25 * gauss() + k * (fl?.f.dV ?? 0)
    if (Math.random() < 0.004) vibration += 2 + Math.random() * 2
    const current = b.current * (0.6 + 0.5 * load) + 2 * Math.sin((minutes / 60) * 2 * Math.PI + this.phase) + 0.5 * gauss() + k * (fl?.f.dC ?? 0)
    return { temperature: Math.max(0, temperature), vibration: Math.max(0, vibration), current: Math.max(0, current) }
  }
}

let liveSim = null
const simFor = () => (liveSim ||= new MachineSim())

// Backfill a week of history (one reading every 2 minutes) for a newly seeded machine.
async function backfill(machineId, days = 7) {
  const sim = new MachineSim()
  const step = 120_000
  const now = Date.now()
  const rows = []
  for (let ts = now - days * 86_400_000; ts < now - 60_000; ts += step) rows.push({ ts, ...sim.step(ts, step / 1000) })
  await insertBatch(machineId, rows)
  return rows.length
}

// Create the one machine on first start. It starts with no maintenance tasks; the user adds them
// from a template or by hand on the Maintenance page. With seedDemo it also gets a week of fake
// history and some prior running hours so the app looks alive.
export async function ensureMachine({ seedDemo }) {
  if (await hasMachine()) return
  const m = await createMachine({ name: 'CNC Mill 1', location: 'Production hall', simulate: true })
  if (seedDemo) await Machine.findByIdAndUpdate(m.id, { $set: { runtimeMs: 300 * 3_600_000 } })
  console.log(`[setup] created machine "${m.name}" (rename it in Settings)`)
  if (seedDemo) console.log(`[seed] ${await backfill(m.id)} historical readings`)
}

// Fill any gap in the recent readings up to now, so the forecast always has a full window the
// moment the app is opened — even after the server was asleep, restarted, or the machine was off
// for a while. Bounded to the last 90 minutes (all the forecast needs), so it's cheap.
export async function backfillGap(machineId, step = 60_000) {
  const now = Date.now()
  const last = await Reading.findOne({ machineId: oid(machineId) }).sort({ ts: -1 }).select('ts').lean()
  const from = Math.max(last ? last.ts + step : 0, now - 90 * 60_000)
  if (now - from < step) return 0 // readings are already current
  const sim = simFor()
  const rows = []
  for (let ts = from; ts < now; ts += step) rows.push({ ts, ...sim.step(ts, step / 1000) })
  if (rows.length) await insertBatch(machineId, rows)
  return rows.length
}

let timer = null

export async function startSimulator() {
  if (timer) return
  const dt = config.simIntervalSeconds

  // Bring the recent window up to date before ticking, so a freshly opened app forecasts at once.
  try {
    const m = await getMain()
    if (m.simulate && m.status === 'running') {
      const n = await backfillGap(m.id)
      if (n) console.log(`[simulator] filled a ${n}-minute gap in recent readings`)
    }
  } catch (err) {
    console.error('[simulator] gap fill:', err.message)
  }
  let running = false
  timer = setInterval(async () => {
    if (running) return // skip if the previous tick is still working
    running = true
    try {
      const m = await getMain()
      if (m.simulate && m.status === 'running') await ingest(m.id, simFor().step(Date.now(), dt), { ts: Date.now() })
    } catch (err) {
      console.error('[simulator]', err.message)
    } finally {
      running = false
    }
  }, dt * 1000)
  console.log(`[simulator] fake readings every ${dt}s while simulation is on`)
}

export function stopSimulator() {
  clearInterval(timer)
  timer = null
}

import { MaintenanceTask, Reading, oid } from '../models/index.js'
import { METRICS, METRIC_KEYS, ValidationError, round } from './metrics.js'
import { NotFoundError, getMain, runningHours } from './machines.js'

const DAY = 86_400_000

// ---------- pure due-logic (unit-tested) ----------

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// Work out a task's status from the timer(s) and whether its condition is currently triggered.
// Returns { status: 'ok'|'due'|'overdue', headline, reasons[] }.
export function computeStatus(task, { now, hours, conditionTriggered = false }) {
  const reasons = []
  let overdue = false
  let dueSoon = false
  const dues = [] // soonest-first descriptions of the next timer due

  if (task.intervalDays) {
    const dueAt = task.lastDoneAt + task.intervalDays * DAY
    const daysLeft = (dueAt - now) / DAY
    const soonWindow = Math.max(2, task.intervalDays * 0.1)
    if (daysLeft <= 0) {
      overdue = true
      reasons.push(`Overdue by ${plural(Math.max(1, Math.round(-daysLeft)), 'day')}`)
    } else {
      if (daysLeft <= soonWindow) dueSoon = true
      dues.push({ sort: daysLeft * DAY, text: `Due in ${plural(Math.max(1, Math.round(daysLeft)), 'day')}` })
    }
  }

  if (task.intervalHours) {
    const hoursLeft = task.lastDoneHours + task.intervalHours - hours
    const soonWindow = Math.max(5, task.intervalHours * 0.1)
    if (hoursLeft <= 0) {
      overdue = true
      reasons.push(`Overdue by ${plural(Math.max(1, Math.round(-hoursLeft)), 'running hour')}`)
    } else {
      if (hoursLeft <= soonWindow) dueSoon = true
      dues.push({ sort: hoursLeft * 3_600_000, text: `Due in ${plural(Math.round(hoursLeft), 'running hour')}` })
    }
  }

  if (conditionTriggered) reasons.push('Readings are drifting above normal')

  let status = 'ok'
  if (overdue) status = 'overdue'
  else if (dueSoon || conditionTriggered) status = 'due'

  let headline
  if (reasons.length) headline = reasons[0]
  else if (dues.length) headline = dues.sort((a, b) => a.sort - b.sort)[0].text
  else headline = 'No schedule set'

  return { status, headline, reasons }
}

export function describeTask(task) {
  const parts = []
  if (task.intervalHours) parts.push(`every ${task.intervalHours} running hours`)
  if (task.intervalDays) parts.push(`every ${task.intervalDays} days`)
  let text = parts.length ? `Repeats ${parts.join(' or ')}` : 'No schedule'
  if (task.condition) {
    const m = METRICS[task.condition.metric].label.toLowerCase()
    text += `, or sooner if ${m} runs ${task.condition.abovePct}% above normal`
  }
  return text
}

// ---------- condition evaluation (needs the database) ----------

async function avgOver(machineId, metric, spanMs, now) {
  const [r] = await Reading.aggregate([
    { $match: { machineId: oid(machineId), ts: { $gte: now - spanMs } } },
    { $group: { _id: null, avg: { $avg: `$${metric}` }, n: { $sum: 1 } } },
  ])
  return r && r.n ? r.avg : null
}

// Compare a recent average with the machine's 7-day normal. Triggered when it is clearly higher.
async function evaluateCondition(machineId, condition, now) {
  // Always carry the condition's own fields (metric etc.) so the UI can label it.
  const base = { metric: condition.metric, windowHours: condition.windowHours, abovePct: condition.abovePct }
  const [recent, normal] = await Promise.all([
    avgOver(machineId, condition.metric, condition.windowHours * 3_600_000, now),
    avgOver(machineId, condition.metric, 7 * DAY, now),
  ])
  if (recent === null || normal === null || normal <= 0) return { ...base, triggered: false, recent: null, normal: null, overPct: null }
  const overPct = ((recent - normal) / normal) * 100
  return { ...base, triggered: overPct >= condition.abovePct, recent: round(recent), normal: round(normal), overPct: round(overPct, 0) }
}

// ---------- shaping ----------

const toTask = (d, extra = {}) => ({
  id: String(d._id),
  name: d.name,
  intervalHours: d.intervalHours ?? null,
  intervalDays: d.intervalDays ?? null,
  condition: d.condition ? { metric: d.condition.metric, windowHours: d.condition.windowHours, abovePct: d.condition.abovePct } : null,
  lastDoneAt: d.lastDoneAt,
  lastDoneHours: d.lastDoneHours,
  enabled: d.enabled,
  description: describeTask(d),
  history: (d.history || []).slice(-10).reverse().map(h => ({ doneAt: h.doneAt, atHours: h.atHours, note: h.note || '' })),
  ...extra,
})

// ---------- public API ----------

export async function listMaintenance(now = Date.now()) {
  const machine = await getMain()
  const hours = runningHours(machine, now)
  const docs = await MaintenanceTask.find({ machineId: machine.id }).sort({ createdAt: 1 })

  const tasks = await Promise.all(
    docs.map(async d => {
      let condition = null
      if (d.enabled && d.condition && machine.status === 'running') condition = await evaluateCondition(machine.id, d.condition, now)
      const status = computeStatus(d, { now, hours, conditionTriggered: condition?.triggered || false })
      return toTask(d, { status: d.enabled ? status.status : 'ok', statusHeadline: d.enabled ? status.headline : 'Paused', reasons: status.reasons, condition })
    }),
  )

  const summary = { ok: 0, due: 0, overdue: 0 }
  for (const t of tasks) if (t.enabled) summary[t.status]++
  return { runningHours: Math.round(hours), machineStatus: machine.status, summary, tasks }
}

// Status of every task plus the status we last emailed, for the email notifier.
export async function statusesForNotify(now = Date.now()) {
  const machine = await getMain()
  const hours = runningHours(machine, now)
  const docs = await MaintenanceTask.find({ machineId: machine.id })
  const tasks = []
  for (const d of docs) {
    let condition = null
    if (d.enabled && d.condition && machine.status === 'running') condition = await evaluateCondition(machine.id, d.condition, now)
    const s = computeStatus(d, { now, hours, conditionTriggered: condition?.triggered || false })
    tasks.push({ id: String(d._id), name: d.name, enabled: d.enabled, status: s.status, headline: s.headline, notifiedStatus: d.notifiedStatus || null })
  }
  return { machineName: machine.name, enabled: machine.notify?.enabled !== false, tasks }
}

function validateBody(body = {}, { partial = false } = {}) {
  const out = {}
  if (!partial || body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) throw new ValidationError('name is required')
    if (body.name.trim().length > 80) throw new ValidationError('name must be at most 80 characters')
    out.name = body.name.trim()
  }
  const num = (v, field, max) => {
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    if (!Number.isFinite(n) || n <= 0 || n > max) throw new ValidationError(`${field} must be a number between 0 and ${max}`)
    return n
  }
  if (!partial || body.intervalHours !== undefined) out.intervalHours = num(body.intervalHours, 'intervalHours', 200000)
  if (!partial || body.intervalDays !== undefined) out.intervalDays = num(body.intervalDays, 'intervalDays', 3650)
  if (!partial || body.enabled !== undefined) out.enabled = body.enabled === undefined ? true : !!body.enabled

  if (!partial || body.condition !== undefined) {
    const c = body.condition
    if (!c) out.condition = null
    else {
      if (!METRIC_KEYS.includes(c.metric)) throw new ValidationError('condition.metric must be temperature, vibration or current')
      const windowHours = num(c.windowHours, 'condition.windowHours', 168) || 6
      const abovePct = num(c.abovePct, 'condition.abovePct', 1000) || 20
      out.condition = { metric: c.metric, windowHours, abovePct }
    }
  }

  const hours = out.intervalHours ?? (partial ? undefined : null)
  const days = out.intervalDays ?? (partial ? undefined : null)
  if (!partial && !hours && !days) throw new ValidationError('Set a running-hours interval, a days interval, or both')
  return out
}

export async function createTask(body) {
  const machine = await getMain()
  const data = validateBody(body)
  const now = Date.now()
  const doc = await MaintenanceTask.create({
    machineId: machine.id,
    ...data,
    lastDoneAt: now,
    lastDoneHours: Math.round(runningHours(machine, now)),
    history: [],
    createdAt: now,
  })
  return toTask(doc)
}

export async function updateTask(id, body) {
  const data = validateBody(body, { partial: true })
  if (data.intervalHours === undefined && data.intervalDays === undefined) {
    // nothing to check
  } else {
    const doc = await MaintenanceTask.findById(id)
    if (!doc) throw new NotFoundError('Task not found')
    const hours = data.intervalHours === undefined ? doc.intervalHours : data.intervalHours
    const days = data.intervalDays === undefined ? doc.intervalDays : data.intervalDays
    if (!hours && !days) throw new ValidationError('Set a running-hours interval, a days interval, or both')
  }
  // Editing a task's schedule changes when it is due, so reset the email-notified state.
  data.notifiedStatus = null
  const doc = await MaintenanceTask.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' })
  if (!doc) throw new NotFoundError('Task not found')
  return toTask(doc)
}

export async function deleteTask(id) {
  const doc = await MaintenanceTask.findByIdAndDelete(id)
  if (!doc) throw new NotFoundError('Task not found')
}

export async function markDone(id, note = '') {
  const machine = await getMain()
  const now = Date.now()
  const atHours = Math.round(runningHours(machine, now))
  const doc = await MaintenanceTask.findById(id)
  if (!doc) throw new NotFoundError('Task not found')
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, 200) : ''
  doc.lastDoneAt = now
  doc.lastDoneHours = atHours
  doc.notifiedStatus = null // back to ok, so it can notify again next time it falls due
  doc.history.push({ doneAt: now, atHours, note: cleanNote })
  await doc.save()
  return toTask(doc, { status: 'ok', statusHeadline: 'Just done', reasons: [] })
}

// ---------- templates: starting task sets for common machine types ----------
// These are reasonable starting points, not fixed standards. The user edits intervals to suit
// their machine, its manual, duty cycle and environment.

const vib = (windowHours, abovePct) => ({ metric: 'vibration', windowHours, abovePct })
const temp = (windowHours, abovePct) => ({ metric: 'temperature', windowHours, abovePct })
const curr = (windowHours, abovePct) => ({ metric: 'current', windowHours, abovePct })

export const TEMPLATES = {
  dc_motor: {
    label: 'DC motor (brushed)',
    description: 'Carbon brushes, bearings, cooling vents and wiring.',
    tasks: [
      { name: 'Check carbon brushes', intervalHours: 500 },
      { name: 'Check bearings', intervalHours: 1000, condition: vib(6, 30) },
      { name: 'Clean dust from vents', intervalDays: 30, condition: temp(24, 9) },
      { name: 'Check wiring and terminals', intervalDays: 90, condition: curr(1, 25) },
    ],
  },
  ac_motor: {
    label: 'AC motor',
    description: 'Bearings, cooling, lubrication and insulation.',
    tasks: [
      { name: 'Lubricate bearings', intervalHours: 1500 },
      { name: 'Check bearings for wear', intervalHours: 2000, condition: vib(6, 30) },
      { name: 'Clean cooling fan and fins', intervalDays: 60, condition: temp(24, 8) },
      { name: 'Check wiring and insulation', intervalDays: 180 },
    ],
  },
  pump: {
    label: 'Pump',
    description: 'Seal, bearings, leaks and overload.',
    tasks: [
      { name: 'Check for leaks', intervalDays: 30 },
      { name: 'Inspect mechanical seal', intervalDays: 90 },
      { name: 'Check bearings', intervalHours: 2000, condition: vib(6, 30) },
      { name: 'Check for overload', intervalDays: 60, condition: curr(1, 20) },
    ],
  },
  conveyor: {
    label: 'Conveyor',
    description: 'Belt, rollers, lubrication and drive.',
    tasks: [
      { name: 'Lubricate chain and rollers', intervalDays: 15 },
      { name: 'Check belt tension and tracking', intervalDays: 30 },
      { name: 'Check drive bearings', intervalHours: 1500, condition: vib(6, 25) },
      { name: 'Check drive motor temperature', intervalDays: 60, condition: temp(24, 10) },
    ],
  },
  gearbox: {
    label: 'Gearbox',
    description: 'Oil, bearings and temperature.',
    tasks: [
      { name: 'Check oil level and condition', intervalDays: 30 },
      { name: 'Change oil', intervalHours: 2000 },
      { name: 'Check bearings and gears', intervalHours: 1000, condition: vib(6, 25) },
      { name: 'Check running temperature', intervalDays: 60, condition: temp(24, 10) },
    ],
  },
  generic: {
    label: 'General machine',
    description: 'A basic set that suits most machines.',
    tasks: [
      { name: 'General inspection', intervalDays: 30 },
      { name: 'Lubrication', intervalHours: 500 },
      { name: 'Check vibration', intervalHours: 1000, condition: vib(6, 30) },
      { name: 'Check running temperature', intervalDays: 60, condition: temp(24, 10) },
    ],
  },
}

export function listTemplates() {
  return Object.entries(TEMPLATES).map(([key, t]) => ({ key, label: t.label, description: t.description, taskCount: t.tasks.length }))
}

// Add a template's tasks to the machine. Skips tasks whose name already exists so applying twice
// does not create duplicates. Returns how many were added.
export async function applyTemplate(key, now = Date.now()) {
  const tpl = TEMPLATES[key]
  if (!tpl) throw new ValidationError('Unknown template')
  const machine = await getMain()
  const existing = new Set((await MaintenanceTask.find({ machineId: machine.id }).select('name').lean()).map(d => d.name.toLowerCase()))
  const atHours = Math.round(runningHours(machine, now))
  const fresh = tpl.tasks
    .filter(t => !existing.has(t.name.toLowerCase()))
    .map(t => ({ machineId: machine.id, name: t.name, intervalHours: t.intervalHours ?? null, intervalDays: t.intervalDays ?? null, condition: t.condition ?? null, lastDoneAt: now, lastDoneHours: atHours, enabled: true, history: [], createdAt: now }))
  if (fresh.length) await MaintenanceTask.insertMany(fresh)
  return { added: fresh.length, skipped: tpl.tasks.length - fresh.length }
}

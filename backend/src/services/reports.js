import PDFDocument from 'pdfkit'
import { Reading, Alert, oid } from '../models/index.js'
import { METRICS, METRIC_KEYS, round } from './metrics.js'
import { ValidationError } from './metrics.js'
import { getMain, withLive } from './machines.js'
import { listMaintenance } from './maintenance.js'

const RANGE_MS = { '24h': 86_400_000, '7d': 7 * 86_400_000, '30d': 30 * 86_400_000 }
const INK = '#1b1b1b'
const MUTED = '#62625e'
const LINE = '#d9d9d6'
const WARN = '#b17400'
const CRIT = '#c8372b'
const OK = '#2f8f3a'

export function resolveRange(q = {}) {
  const now = Date.now()
  if (q.from !== undefined && q.to !== undefined) {
    const from = Number(q.from)
    const to = Number(q.to)
    if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) throw new ValidationError('from/to must be millisecond timestamps with from < to')
    if (to - from > 366 * 86_400_000) throw new ValidationError('Date range cannot exceed one year')
    return { from, to }
  }
  const span = RANGE_MS[q.range] || RANGE_MS['7d']
  return { from: now - span, to: now }
}

// ---------- data gathering (needs the database) ----------

async function seriesFor(machineId, from, to, target = 200) {
  const bucket = Math.max(60_000, Math.round((to - from) / target))
  const rows = await Reading.aggregate([
    { $match: { machineId: oid(machineId), ts: { $gte: from, $lte: to } } },
    { $group: { _id: { $subtract: ['$ts', { $mod: ['$ts', bucket] }] }, temperature: { $avg: '$temperature' }, vibration: { $avg: '$vibration' }, current: { $avg: '$current' } } },
    { $sort: { _id: 1 } },
  ])
  return rows.map(r => ({ t: r._id, temperature: round(r.temperature), vibration: round(r.vibration), current: round(r.current) }))
}

async function statsFor(machineId, from, to) {
  const [a] = await Reading.aggregate([
    { $match: { machineId: oid(machineId), ts: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: null,
        n: { $sum: 1 },
        tmin: { $min: '$temperature' }, tavg: { $avg: '$temperature' }, tmax: { $max: '$temperature' },
        vmin: { $min: '$vibration' }, vavg: { $avg: '$vibration' }, vmax: { $max: '$vibration' },
        cmin: { $min: '$current' }, cavg: { $avg: '$current' }, cmax: { $max: '$current' },
      },
    },
  ])
  const agg = a || { n: 0 }
  const stat = (lo, av, hi) => (agg.n ? { min: round(lo), avg: round(av), max: round(hi) } : null)
  return {
    count: agg.n,
    temperature: stat(agg.tmin, agg.tavg, agg.tmax),
    vibration: stat(agg.vmin, agg.vavg, agg.vmax),
    current: stat(agg.cmin, agg.cavg, agg.cmax),
  }
}

const alertRow = d => ({
  metric: d.metric,
  level: d.level,
  kind: d.kind,
  value: d.value,
  threshold: d.threshold,
  message: d.message,
  createdAt: d.createdAt,
  resolvedAt: d.resolvedAt ?? null,
})

export async function gather(from, to) {
  const machine = await withLive(await getMain())
  const [series, stats, alertDocs, maintenance] = await Promise.all([
    seriesFor(machine.id, from, to),
    statsFor(machine.id, from, to),
    Alert.find({ machineId: machine.id, createdAt: { $gte: from, $lte: to } }).sort({ createdAt: -1 }),
    listMaintenance(),
  ])
  const alerts = alertDocs.map(alertRow)
  const alertCounts = {
    warning: alerts.filter(a => a.level === 'warning').length,
    critical: alerts.filter(a => a.level === 'critical').length,
    forecast: alerts.filter(a => a.kind === 'forecast').length,
    total: alerts.length,
  }
  return { machine, from, to, series, stats, alerts, alertCounts, maintenance }
}

// ---------- CSV (pure) ----------

const csvCell = v => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const csvRows = rows => rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
const iso = ts => new Date(ts).toISOString()

export function readingsCsv(data) {
  const header = ['time_iso', 'time_local', 'temperature_C', 'vibration_mm_s', 'current_A']
  const rows = data.series.map(p => [iso(p.t), new Date(p.t).toLocaleString(), p.temperature, p.vibration, p.current])
  return csvRows([header, ...rows])
}

export function alertsCsv(data) {
  const header = ['raised_iso', 'metric', 'level', 'type', 'value', 'threshold', 'resolved_iso', 'message']
  const rows = data.alerts.map(a => [iso(a.createdAt), a.metric, a.level, a.kind, a.value, a.threshold, a.resolvedAt ? iso(a.resolvedAt) : '', a.message])
  return csvRows([header, ...rows])
}

// ---------- PDF helpers (pure) ----------

const fmtDate = ts => new Date(ts).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const fmtDay = ts => new Date(ts).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })

function header(doc, title, data) {
  const { machine, from, to } = data
  doc.fillColor('#ff9f1c').rect(doc.page.margins.left, doc.y, 10, 10).fill()
  doc.fillColor(INK).fontSize(18).font('Helvetica-Bold').text(`  MachineMate`, doc.page.margins.left + 12, doc.y - 11)
  doc.moveDown(0.3)
  doc.fontSize(15).font('Helvetica-Bold').fillColor(INK).text(title)
  doc.font('Helvetica').fontSize(10).fillColor(MUTED)
  doc.text(`${machine.name}${machine.location ? ` · ${machine.location}` : ''}`)
  doc.text(`Period: ${fmtDate(from)} — ${fmtDate(to)}`)
  doc.text(`Generated: ${fmtDate(Date.now())}`)
  doc.moveTo(doc.page.margins.left, doc.y + 6).lineTo(doc.page.width - doc.page.margins.right, doc.y + 6).strokeColor(LINE).lineWidth(1).stroke()
  doc.moveDown(1)
}

function sectionTitle(doc, text) {
  doc.x = doc.page.margins.left
  doc.moveDown(0.6)
  doc.font('Helvetica-Bold').fontSize(12).fillColor(INK).text(text)
  doc.moveDown(0.3)
}

// Trim a string so it fits one line within maxWidth, adding an ellipsis.
function fit(doc, s, maxWidth) {
  let t = String(s)
  if (doc.widthOfString(t) <= maxWidth) return t
  while (t.length > 1 && doc.widthOfString(t + '…') > maxWidth) t = t.slice(0, -1)
  return t + '…'
}

function miniChart(doc, x, y, w, h, series, key, t) {
  doc.save()
  doc.lineWidth(0.5).strokeColor(LINE).rect(x, y, w, h).stroke()
  const vals = series.map(p => p[key]).filter(Number.isFinite)
  if (vals.length < 2) {
    doc.fontSize(8).fillColor(MUTED).text('not enough data', x + 6, y + h / 2 - 4)
    doc.restore()
    return
  }
  const lo = Math.min(...vals, t.warning)
  const hi = Math.max(...vals, t.critical)
  const pad = (hi - lo) * 0.1 || 1
  const y0 = lo - pad
  const y1 = hi + pad
  const sx = i => x + (i / (series.length - 1)) * w
  const sy = v => y + h - ((v - y0) / (y1 - y0)) * h
  doc.lineWidth(0.5).dash(2, { space: 2 })
  doc.strokeColor(WARN).moveTo(x, sy(t.warning)).lineTo(x + w, sy(t.warning)).stroke()
  doc.strokeColor(CRIT).moveTo(x, sy(t.critical)).lineTo(x + w, sy(t.critical)).stroke()
  doc.undash()
  doc.strokeColor(INK).lineWidth(1)
  series.forEach((p, i) => {
    const X = sx(i)
    const Y = sy(p[key])
    if (i) doc.lineTo(X, Y)
    else doc.moveTo(X, Y)
  })
  doc.stroke()
  doc.restore()
}

// A simple bordered table. columns: [{label,width,align}], rows: array of string arrays.
function table(doc, columns, rows, { headerColor = '#f0f0ee' } = {}) {
  const left = doc.page.margins.left
  const right = doc.page.width - doc.page.margins.right
  const totalW = right - left
  const widths = columns.map(c => (c.width ? c.width : (totalW - columns.reduce((s, cc) => s + (cc.width || 0), 0)) / columns.filter(cc => !cc.width).length))
  const rowH = 18
  const drawRow = (cells, y, bold, bg) => {
    if (bg) doc.rect(left, y, totalW, rowH).fill(bg)
    let x = left
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(INK)
    cells.forEach((cell, i) => {
      doc.text(fit(doc, cell, widths[i] - 10), x + 5, y + 5, { width: widths[i] - 10, align: columns[i].align || 'left', lineBreak: false })
      x += widths[i]
    })
    doc.moveTo(left, y + rowH).lineTo(right, y + rowH).strokeColor(LINE).lineWidth(0.5).stroke()
  }
  let y = doc.y
  drawRow(columns.map(c => c.label), y, true, headerColor)
  y += rowH
  for (const r of rows) {
    if (y + rowH > doc.page.height - doc.page.margins.bottom) {
      doc.addPage()
      y = doc.y
      drawRow(columns.map(c => c.label), y, true, headerColor)
      y += rowH
    }
    drawRow(r, y, false)
    y += rowH
  }
  doc.y = y + 4
}

// ---------- PDF documents (pure given data) ----------

function newDoc() {
  return new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'MachineMate report' } })
}

export function summaryPdf(data) {
  const doc = newDoc()
  header(doc, 'Machine summary report', data)

  sectionTitle(doc, 'Readings')
  const s = data.stats
  table(
    doc,
    [
      { label: 'Reading', width: 130 },
      { label: 'Lowest', align: 'right' },
      { label: 'Average', align: 'right' },
      { label: 'Highest', align: 'right' },
      { label: 'Warning', align: 'right' },
      { label: 'Critical', align: 'right' },
    ],
    METRIC_KEYS.map(k => {
      const st = s[k]
      const t = data.machine.thresholds[k]
      const u = METRICS[k].unit
      return [`${METRICS[k].label} (${u})`, st ? st.min : '–', st ? st.avg : '–', st ? st.max : '–', t.warning, t.critical]
    }),
  )
  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(`${s.count.toLocaleString()} readings in this period.`)
  doc.moveDown(0.5)

  // three mini charts in a row
  const left = doc.page.margins.left
  const totalW = doc.page.width - doc.page.margins.right - left
  const gap = 14
  const w = (totalW - 2 * gap) / 3
  const h = 90
  const titleY = doc.y
  doc.font('Helvetica-Bold').fontSize(9).fillColor(INK)
  METRIC_KEYS.forEach((k, i) => doc.text(METRICS[k].label, left + i * (w + gap), titleY, { width: w, lineBreak: false }))
  const chartY = titleY + 14
  METRIC_KEYS.forEach((k, i) => miniChart(doc, left + i * (w + gap), chartY, w, h, data.series, k, data.machine.thresholds[k]))
  doc.x = left
  doc.y = chartY + h + 10

  sectionTitle(doc, 'Alerts in this period')
  const c = data.alertCounts
  doc.font('Helvetica').fontSize(10).fillColor(INK)
  doc.text(`Critical: ${c.critical}    Warning: ${c.warning}    Forecast: ${c.forecast}    Total: ${c.total}`)
  doc.moveDown(0.3)
  if (data.alerts.length) {
    table(
      doc,
      [
        { label: 'Raised', width: 110 },
        { label: 'Reading', width: 90 },
        { label: 'Level', width: 60 },
        { label: 'Type', width: 60 },
        { label: 'Message' },
      ],
      data.alerts.slice(0, 12).map(a => [fmtDate(a.createdAt), METRICS[a.metric].label, a.level, a.kind, a.message]),
    )
    if (data.alerts.length > 12) doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(`… and ${data.alerts.length - 12} more (see the alerts report).`)
  } else {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('No alerts in this period.')
  }

  sectionTitle(doc, 'Maintenance')
  const m = data.maintenance
  doc.font('Helvetica').fontSize(10).fillColor(INK).text(`Running hours: ${m.runningHours.toLocaleString()}    Overdue: ${m.summary.overdue}    Due soon: ${m.summary.due}    On track: ${m.summary.ok}`)
  doc.moveDown(0.3)
  const attention = m.tasks.filter(t => t.enabled && t.status !== 'ok')
  if (attention.length) {
    table(
      doc,
      [
        { label: 'Task', width: 170 },
        { label: 'Status', width: 70 },
        { label: 'Detail' },
      ],
      attention.map(t => [t.name, t.status, t.statusHeadline]),
    )
  } else {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('All maintenance tasks are on track.')
  }
  return doc
}

export function alertsPdf(data) {
  const doc = newDoc()
  header(doc, 'Alerts report', data)
  const c = data.alertCounts
  doc.font('Helvetica').fontSize(10).fillColor(INK).text(`Critical: ${c.critical}    Warning: ${c.warning}    Forecast: ${c.forecast}    Total: ${c.total}`)
  doc.moveDown(0.5)
  if (!data.alerts.length) {
    doc.font('Helvetica').fontSize(10).fillColor(MUTED).text('No alerts in this period.')
    return doc
  }
  table(
    doc,
    [
      { label: 'Raised', width: 105 },
      { label: 'Reading', width: 75 },
      { label: 'Level', width: 50 },
      { label: 'Type', width: 55 },
      { label: 'Resolved', width: 105 },
      { label: 'Message' },
    ],
    data.alerts.map(a => [fmtDate(a.createdAt), METRICS[a.metric].label, a.level, a.kind, a.resolvedAt ? fmtDate(a.resolvedAt) : 'open', a.message]),
  )
  return doc
}

export function maintenancePdf(data) {
  const doc = newDoc()
  header(doc, 'Maintenance report', data)
  const m = data.maintenance
  doc.font('Helvetica').fontSize(10).fillColor(INK).text(`Running hours: ${m.runningHours.toLocaleString()}    Overdue: ${m.summary.overdue}    Due soon: ${m.summary.due}    On track: ${m.summary.ok}`)
  doc.moveDown(0.5)

  sectionTitle(doc, 'Tasks')
  table(
    doc,
    [
      { label: 'Task', width: 150 },
      { label: 'Status', width: 60 },
      { label: 'Schedule' },
      { label: 'Last done', width: 95 },
    ],
    m.tasks.map(t => [t.name, t.enabled ? t.status : 'paused', t.description, fmtDay(t.lastDoneAt)]),
  )

  sectionTitle(doc, 'Service history')
  const history = m.tasks.flatMap(t => t.history.map(h => ({ ...h, task: t.name }))).sort((a, b) => b.doneAt - a.doneAt)
  if (history.length) {
    table(
      doc,
      [
        { label: 'Date', width: 110 },
        { label: 'Task', width: 150 },
        { label: 'At hours', width: 70, align: 'right' },
        { label: 'Note' },
      ],
      history.slice(0, 40).map(h => [fmtDate(h.doneAt), h.task, h.atHours, h.note || '—']),
    )
  } else {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('No maintenance has been logged yet.')
  }
  return doc
}

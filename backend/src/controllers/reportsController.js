// Report downloads. Each handler resolves the period from the query, gathers the data, then
// streams back a PDF or CSV as a file attachment. The rendering lives in services/reports.js.
import { alertsCsv, alertsPdf, gather, maintenancePdf, readingsCsv, resolveRange, summaryPdf } from '../services/reports.js'

const stamp = () => new Date().toISOString().slice(0, 10)

function sendPdf(res, doc, filename) {
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  doc.pipe(res)
  doc.end()
}

function sendCsv(res, csv, filename) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.send(csv)
}

// GET /reports/summary.pdf
export async function summaryReport(req, res) {
  const { from, to } = resolveRange(req.query)
  sendPdf(res, summaryPdf(await gather(from, to)), `machinemate-summary-${stamp()}.pdf`)
}

// GET /reports/alerts.pdf
export async function alertsReportPdf(req, res) {
  const { from, to } = resolveRange(req.query)
  sendPdf(res, alertsPdf(await gather(from, to)), `machinemate-alerts-${stamp()}.pdf`)
}

// GET /reports/maintenance.pdf
export async function maintenanceReport(req, res) {
  const { from, to } = resolveRange(req.query)
  sendPdf(res, maintenancePdf(await gather(from, to)), `machinemate-maintenance-${stamp()}.pdf`)
}

// GET /reports/readings.csv
export async function readingsReportCsv(req, res) {
  const { from, to } = resolveRange(req.query)
  sendCsv(res, readingsCsv(await gather(from, to)), `machinemate-readings-${stamp()}.csv`)
}

// GET /reports/alerts.csv
export async function alertsReportCsv(req, res) {
  const { from, to } = resolveRange(req.query)
  sendCsv(res, alertsCsv(await gather(from, to)), `machinemate-alerts-${stamp()}.csv`)
}

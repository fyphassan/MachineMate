// Listing and resolving alerts.
import { clearResolved, listAlerts, resolveAlert, resolveAll } from '../services/alerts.js'
import { idParam } from '../utils/validate.js'

// GET /alerts?status=open|resolved|all&level=&kind=&limit=&offset=
export async function getAlerts(req, res) {
  res.json(await listAlerts(req.query))
}

// POST /alerts/resolve-all — resolve every open alert.
export async function resolveAllAlerts(req, res) {
  res.json(await resolveAll())
}

// POST /alerts/:id/resolve — resolve one alert.
export async function resolveOneAlert(req, res) {
  res.json(await resolveAlert(idParam(req, 'alert')))
}

// DELETE /alerts/resolved — delete all resolved alerts.
export async function deleteResolvedAlerts(req, res) {
  res.json(await clearResolved())
}

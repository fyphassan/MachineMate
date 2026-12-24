// Maintenance tasks: list them with status, add from a template or by hand, edit, delete,
// and mark one done.
import { applyTemplate, createTask, deleteTask, listMaintenance, listTemplates, markDone, updateTask } from '../services/maintenance.js'
import { idParam } from '../utils/validate.js'

// GET /maintenance — tasks with computed status (ok / due / overdue), running hours and a summary.
export async function getMaintenance(req, res) {
  res.json(await listMaintenance())
}

// GET /maintenance/templates — starter task sets for common machine types.
export function getTemplates(req, res) {
  res.json(listTemplates())
}

// POST /maintenance/apply-template — add a template's tasks (skips names already present).
export async function postApplyTemplate(req, res) {
  res.json(await applyTemplate(req.body?.key))
}

// POST /maintenance — create a task.
export async function postTask(req, res) {
  res.status(201).json(await createTask(req.body))
}

// PATCH /maintenance/:id — edit a task.
export async function patchTask(req, res) {
  res.json(await updateTask(idParam(req, 'task'), req.body))
}

// DELETE /maintenance/:id — delete a task.
export async function deleteTaskById(req, res) {
  await deleteTask(idParam(req, 'task'))
  res.status(204).end()
}

// POST /maintenance/:id/done — mark a task done now (resets its timer, adds to history).
export async function postMarkDone(req, res) {
  res.json(await markDone(idParam(req, 'task'), req.body?.note))
}

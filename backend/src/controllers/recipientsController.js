// Email contacts that receive alert and maintenance emails.
import { createRecipient, deleteRecipient, listRecipients, updateRecipient } from '../services/recipients.js'
import { idParam } from '../utils/validate.js'

// GET /recipients — list contacts.
export async function getRecipients(req, res) {
  res.json(await listRecipients())
}

// POST /recipients — add a contact.
export async function postRecipient(req, res) {
  res.status(201).json(await createRecipient(req.body))
}

// PATCH /recipients/:id — edit a contact (email, name, enabled).
export async function patchRecipient(req, res) {
  res.json(await updateRecipient(idParam(req, 'contact'), req.body))
}

// DELETE /recipients/:id — remove a contact.
export async function deleteRecipientById(req, res) {
  await deleteRecipient(idParam(req, 'contact'))
  res.status(204).end()
}

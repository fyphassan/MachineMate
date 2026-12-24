import { Recipient } from '../models/index.js'
import { ValidationError } from './metrics.js'
import { NotFoundError } from './machines.js'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const toRecipient = d => ({ id: String(d._id), email: d.email, name: d.name || '', enabled: d.enabled, createdAt: d.createdAt })

export async function listRecipients() {
  return (await Recipient.find().sort({ createdAt: 1 })).map(toRecipient)
}

// Emails of every enabled contact, lower-cased and de-duplicated. Used by the notifier.
export async function activeEmails() {
  const rows = await Recipient.find({ enabled: true }).select('email').lean()
  return [...new Set(rows.map(r => r.email.toLowerCase()))]
}

function clean(body = {}, { partial = false } = {}) {
  const out = {}
  if (!partial || body.email !== undefined) {
    const email = String(body.email || '').trim()
    if (!EMAIL_RE.test(email)) throw new ValidationError('Enter a valid email address')
    if (email.length > 160) throw new ValidationError('Email is too long')
    out.email = email
  }
  if (!partial || body.name !== undefined) {
    const name = String(body.name || '').trim()
    if (name.length > 80) throw new ValidationError('Name must be at most 80 characters')
    out.name = name
  }
  if (!partial || body.enabled !== undefined) out.enabled = body.enabled === undefined ? true : !!body.enabled
  return out
}

async function assertUnique(email, exceptId) {
  const existing = await Recipient.findOne({ email: new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') })
  if (existing && String(existing._id) !== exceptId) throw new ValidationError('That email is already on the list')
}

export async function createRecipient(body) {
  const data = clean(body)
  await assertUnique(data.email)
  const doc = await Recipient.create({ ...data, createdAt: Date.now() })
  return toRecipient(doc)
}

export async function updateRecipient(id, body) {
  const data = clean(body, { partial: true })
  if (data.email) await assertUnique(data.email, id)
  const doc = await Recipient.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after' })
  if (!doc) throw new NotFoundError('Contact not found')
  return toRecipient(doc)
}

export async function deleteRecipient(id) {
  const doc = await Recipient.findByIdAndDelete(id)
  if (!doc) throw new NotFoundError('Contact not found')
}

import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { AuthConfig } from '../models/index.js'
import { config } from '../config.js'
import { ValidationError } from './metrics.js'

const CODE_TTL_MS = 15 * 60_000
const MAX_CODE_ATTEMPTS = 5

// Create the admin login from .env the first time the app runs against an empty database.
export async function ensureAuth() {
  if (await AuthConfig.exists({ key: 'admin' })) return
  const passwordHash = await bcrypt.hash(config.password, 10)
  await AuthConfig.create({ key: 'admin', username: config.username, passwordHash, updatedAt: Date.now() })
  console.log('[auth] admin login created from .env (change it with "Forgot password")')
}

export async function verifyLogin(username, password) {
  const a = await AuthConfig.findOne({ key: 'admin' })
  if (!a) return false
  const passOk = await bcrypt.compare(String(password || ''), a.passwordHash)
  return username === a.username && passOk
}

export function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 6) throw new ValidationError('New password must be at least 6 characters')
  if (pw.length > 100) throw new ValidationError('New password is too long')
}

export async function setPassword(newPassword) {
  validatePassword(newPassword)
  const passwordHash = await bcrypt.hash(newPassword, 10)
  await AuthConfig.updateOne({ key: 'admin' }, { $set: { passwordHash, resetCodeHash: null, resetExpires: null, resetAttempts: 0, updatedAt: Date.now() } })
}

// Generate a 6-digit reset code, store its hash with an expiry, and return the plain code to email.
export async function createResetCode() {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  const resetCodeHash = await bcrypt.hash(code, 10)
  await AuthConfig.updateOne({ key: 'admin' }, { $set: { resetCodeHash, resetExpires: Date.now() + CODE_TTL_MS, resetAttempts: 0 } })
  return code
}

export async function verifyResetCode(code) {
  const a = await AuthConfig.findOne({ key: 'admin' })
  if (!a || !a.resetCodeHash || !a.resetExpires) return false
  if (Date.now() > a.resetExpires || a.resetAttempts >= MAX_CODE_ATTEMPTS) return false
  const ok = await bcrypt.compare(String(code || ''), a.resetCodeHash)
  if (!ok) {
    await AuthConfig.updateOne({ key: 'admin' }, { $inc: { resetAttempts: 1 } })
    return false
  }
  return true
}

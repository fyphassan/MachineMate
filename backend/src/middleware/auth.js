// Express middleware that guards routes: it checks the login token (or device key) before a
// request reaches a controller, and throttles repeated sign-in / reset attempts.
import { config } from '../config.js'
import { safeEqual, verifyToken } from '../utils/token.js'

const bearer = req => {
  const h = req.headers.authorization || ''
  return h.startsWith('Bearer ') ? h.slice(7) : null
}

// Require a valid login token. On success, req.user is set for the controller.
export function requireAuth(req, res, next) {
  const payload = verifyToken(bearer(req))
  if (!payload) return res.status(401).json({ error: 'Please sign in again.' })
  req.user = { username: payload.sub }
  next()
}

// Devices can post readings with the X-Device-Key header instead of a login token.
export function requireAuthOrDevice(req, res, next) {
  const key = req.headers['x-device-key']
  if (config.deviceKey && key && safeEqual(key, config.deviceKey)) {
    req.device = true
    return next()
  }
  if (key && !req.headers.authorization) return res.status(401).json({ error: 'Invalid device key.' })
  return requireAuth(req, res, next)
}

// --- rate limiters (small, in-memory) -----------------------------------

// Login: 10 failed attempts per IP per 15 minutes.
const failures = new Map()
const WINDOW_MS = 15 * 60_000
const MAX_FAILS = 10

export function loginLimiter(req, res, next) {
  const now = Date.now()
  const rec = failures.get(req.ip)
  if (rec && now - rec.first > WINDOW_MS) failures.delete(req.ip)
  const cur = failures.get(req.ip)
  if (cur && cur.count >= MAX_FAILS) {
    const wait = Math.ceil((cur.first + WINDOW_MS - now) / 60_000)
    return res.status(429).json({ error: `Too many failed sign-ins. Try again in ${wait} min.` })
  }
  next()
}

export function recordFailure(ip) {
  const rec = failures.get(ip)
  if (rec) rec.count++
  else failures.set(ip, { count: 1, first: Date.now() })
}

export const clearFailures = ip => failures.delete(ip)

// Password reset: at most 6 requests per IP per 10 minutes.
const resetHits = new Map()
const RESET_WINDOW_MS = 10 * 60_000
const RESET_MAX = 6

export function resetLimiter(req, res, next) {
  const now = Date.now()
  const rec = resetHits.get(req.ip)
  if (rec && now - rec.first > RESET_WINDOW_MS) resetHits.delete(req.ip)
  const cur = resetHits.get(req.ip)
  if (cur && cur.count >= RESET_MAX) return res.status(429).json({ error: 'Too many reset attempts. Try again later.' })
  if (cur) cur.count++
  else resetHits.set(req.ip, { count: 1, first: now })
  next()
}

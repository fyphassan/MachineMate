// JSON Web Token helpers: signing and verifying login tokens and short-lived reset tokens.
// These are plain functions with no Express involved — the guards that use them live in
// src/middleware/auth.js.
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { config } from '../config.js'

// Constant-time string compare (used for the device key), hashed first so lengths never leak.
export const safeEqual = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest()
  const hb = crypto.createHash('sha256').update(String(b)).digest()
  return crypto.timingSafeEqual(ha, hb)
}

// Login token.
export const signToken = username => jwt.sign({ sub: username }, config.jwtSecret, { expiresIn: config.tokenTtl })

export function verifyToken(token) {
  try {
    return jwt.verify(token, config.jwtSecret)
  } catch {
    return null
  }
}

// Short-lived token proving a reset code was verified, so the new password can be set.
export const signResetToken = () => jwt.sign({ purpose: 'pwreset' }, config.jwtSecret, { expiresIn: '10m' })

export function verifyResetToken(token) {
  try {
    return jwt.verify(token, config.jwtSecret).purpose === 'pwreset'
  } catch {
    return false
  }
}

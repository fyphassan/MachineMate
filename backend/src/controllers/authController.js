// Handles signing in and the forgot-password flow. Controllers stay thin: they read the
// request, call a service, and send a response. The real work lives in services/authStore.js.
import { config } from '../config.js'
import { clearFailures, recordFailure } from '../middleware/auth.js'
import { signResetToken, signToken, verifyResetToken } from '../utils/token.js'
import { createResetCode, setPassword, verifyLogin, verifyResetCode } from '../services/authStore.js'
import { emailConfigured, sendDirect } from '../services/notifier.js'

// POST /session — sign in with username + password, get a token back.
export async function login(req, res) {
  const { username, password } = req.body || {}
  if (!(await verifyLogin(username, password))) {
    recordFailure(req.ip)
    return res.status(401).json({ error: 'Wrong username or password.' })
  }
  clearFailures(req.ip)
  res.json({ token: signToken(username), user: { username } })
}

// GET /session — confirm the current token is still valid.
export function session(req, res) {
  res.json({ user: req.user })
}

// Hide most of an email address, e.g. a•••@gmail.com, so the UI can show where the code went.
const maskEmail = e => e.replace(/^(.)[^@]*(@.*)$/, (_, a, b) => `${a}•••${b}`)

// POST /password/forgot — email a 6-digit reset code to the admin inbox from .env.
export async function forgotPassword(req, res) {
  if (!emailConfigured() || !config.mail.resetTo) {
    return res.status(400).json({ error: 'Email is not set up on the server, so a reset code cannot be sent. Ask the admin.' })
  }
  const code = await createResetCode()
  await sendDirect(config.mail.resetTo, {
    subject: '[MachineMate] Your password reset code',
    text: `Your MachineMate password reset code is ${code}. It expires in 15 minutes.\n\nIf you did not request this, ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif"><p>Your MachineMate password reset code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p><p style="color:#667">It expires in 15 minutes. If you did not request this, ignore this email.</p></div>`,
  })
  res.json({ ok: true, sentTo: maskEmail(config.mail.resetTo) })
}

// POST /password/verify — check the code and hand back a short-lived token to set a new password.
export async function verifyCode(req, res) {
  if (!(await verifyResetCode(req.body?.code))) {
    return res.status(400).json({ error: 'That code is wrong or has expired. Request a new one.' })
  }
  res.json({ resetToken: signResetToken() })
}

// POST /password/reset — set the new password, given the token from /password/verify.
export async function resetPassword(req, res) {
  if (!verifyResetToken(req.body?.resetToken)) {
    return res.status(400).json({ error: 'Your reset session expired. Please start again.' })
  }
  await setPassword(req.body?.newPassword)
  res.json({ ok: true })
}

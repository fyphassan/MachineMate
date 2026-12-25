import nodemailer from 'nodemailer'
import { config } from '../config.js'
import { bus } from './bus.js'
import { getMain } from './machines.js'
import { METRICS } from './metrics.js'
import { activeEmails } from './recipients.js'
import { MaintenanceTask } from '../models/index.js'
import { statusesForNotify } from './maintenance.js'

const RANK = { warning: 1, critical: 2 }
const COOLDOWN_MS = 10 * 60_000
const lastSent = new Map()

let transporter = null

export const emailConfigured = () =>
  !!(config.brevo.apiKey || config.resend.apiKey || (config.smtp.host && config.smtp.user && config.smtp.pass))

// True when a cloud HTTP email API (Brevo or Resend) is in use, as opposed to SMTP.
const usingApi = () => !!(config.brevo.apiKey || config.resend.apiKey)

// The sender address for whichever provider is active.
const activeFrom = () =>
  config.brevo.apiKey ? config.brevo.from : config.resend.apiKey ? config.resend.from : (config.mail.from || config.smtp.user)

function getTransporter() {
  if (transporter) return transporter
  if (!emailConfigured()) return null
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.smtp.user, pass: config.smtp.pass },
    // Fail fast instead of hanging when the SMTP host is unreachable
    // (e.g. hosts that block outbound SMTP ports).
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
  return transporter
}

// Everyone who should receive mail: enabled contacts plus the server's default recipient.
async function recipients() {
  const list = await activeEmails()
  if (config.mail.to) list.push(config.mail.to.toLowerCase())
  return [...new Set(list)]
}

// Low-level delivery via the active provider: Resend's HTTPS API when configured (works from
// hosts that block SMTP, like Render), otherwise SMTP. Never throws — logs and returns false on
// any failure, so an email problem can never break a caller or crash the server.
async function deliver({ to, bcc, subject, text, html }) {
  const from = activeFrom()
  if (config.brevo.apiKey) {
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': config.brevo.apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { email: config.brevo.from, name: config.brevo.fromName },
          to: (Array.isArray(to) ? to : [to]).map(email => ({ email })),
          ...(bcc && bcc.length ? { bcc: bcc.map(email => ({ email })) } : {}),
          subject, textContent: text, htmlContent: html,
        }),
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) {
        console.error('[email] brevo failed:', res.status, (await res.text().catch(() => '')).slice(0, 200))
        return false
      }
      return true
    } catch (err) {
      console.error('[email] brevo error:', err.message)
      return false
    }
  }
  if (config.resend.apiKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.resend.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: Array.isArray(to) ? to : [to],
          ...(bcc && bcc.length ? { bcc } : {}),
          subject, text, html,
        }),
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) {
        console.error('[email] resend failed:', res.status, (await res.text().catch(() => '')).slice(0, 200))
        return false
      }
      return true
    } catch (err) {
      console.error('[email] resend error:', err.message)
      return false
    }
  }
  const t = getTransporter()
  if (!t) return false
  try {
    await t.sendMail({ from, to, bcc, subject, text, html })
    return true
  } catch (err) {
    console.error('[email] send failed:', err.message)
    return false
  }
}

// Send one email to a single named address (used for the password-reset code). Returns true if sent.
export async function sendDirect(to, msg) {
  if (!emailConfigured() || !to) return false
  return deliver({ to, ...msg })
}

// Send one email to all contacts. On SMTP they are bcc'd (so they don't see each other);
// on Resend they go in To. Returns true if sent.
async function send(msg) {
  if (!emailConfigured()) return false
  const to = await recipients()
  if (!to.length) return false
  if (usingApi()) return deliver({ to, ...msg })
  return deliver({ to: activeFrom(), bcc: to, ...msg })
}

const frame = (title, color, lines, message) => `<div style="font-family:Arial,sans-serif;max-width:520px">
  <p style="font-size:16px;margin:0 0 12px"><strong style="color:${color}">${title}</strong></p>
  <p style="margin:0 0 16px">${message}</p>
  <table style="font-size:14px;border-collapse:collapse">${lines.map(([k, v]) => `<tr><td style="color:#667;padding:2px 12px 2px 0">${k}</td><td>${v}</td></tr>`).join('')}</table>
  <p style="color:#889;font-size:12px;margin-top:18px">Sent by MachineMate</p>
</div>`

// ---------- alert emails ----------

export function composeEmail(alert) {
  const metric = METRICS[alert.metric]?.label || alert.metric
  const tag = alert.level === 'critical' ? 'CRITICAL' : 'Warning'
  const forecast = alert.kind === 'forecast' ? ' (forecast)' : ''
  const subject = `[MachineMate] ${tag}${forecast}: ${metric} on ${alert.machineName}`
  const when = new Date(alert.updatedAt || alert.createdAt || Date.now()).toLocaleString()
  const text = [alert.message, '', `Machine:  ${alert.machineName}`, `Reading:  ${metric}`, `Level:    ${alert.level}${forecast}`, `Time:     ${when}`, '', '— MachineMate'].join('\n')
  const color = alert.level === 'critical' ? '#c8372b' : '#b17400'
  const html = frame(`${tag}${forecast} — ${metric} on ${alert.machineName}`, color, [['Reading', metric], ['Level', `${alert.level}${forecast}`], ['Time', when]], alert.message)
  return { subject, text, html }
}

// Pure decision for whether an alert event should email (level, type, cooldown). Recipients checked separately.
export function alertPasses({ type, alert }, notify, now = Date.now()) {
  if (type !== 'alert:new' && type !== 'alert:updated') return false
  if (notify && notify.enabled === false) return false
  const level = notify?.level || config.mail.level || 'critical'
  if (RANK[alert.level] < RANK[level]) return false
  const key = `${alert.id}:${alert.level}`
  if (lastSent.has(key) && now - lastSent.get(key) < COOLDOWN_MS) return false
  return true
}

async function onAlert(event) {
  try {
    if (!emailConfigured()) return
    let notify = null
    try {
      notify = (await getMain()).notify
    } catch {
      /* no machine yet */
    }
    if (!alertPasses(event, notify)) return
    if (await send(composeEmail(event.alert))) {
      lastSent.set(`${event.alert.id}:${event.alert.level}`, Date.now())
      console.log(`[email] sent alert "${event.alert.message.slice(0, 60)}…"`)
    }
  } catch (err) {
    // An email problem must never crash the server or stop monitoring.
    console.error('[email] alert notify failed:', err.message)
  }
}

// ---------- maintenance emails ----------

export function composeMaintenanceEmail(task, machineName) {
  const word = task.status === 'overdue' ? 'overdue' : 'due soon'
  const subject = `[MachineMate] Maintenance ${word}: ${task.name} on ${machineName}`
  const text = [`Maintenance task "${task.name}" is ${word}.`, '', `Status: ${task.headline}`, `Machine: ${machineName}`, '', 'Open MachineMate to see it and mark it done.', '', '— MachineMate'].join('\n')
  const color = task.status === 'overdue' ? '#c8372b' : '#b17400'
  const html = frame(`Maintenance ${word}: ${task.name}`, color, [['Status', task.headline], ['Machine', machineName]], `The maintenance task "${task.name}" is ${word}.`)
  return { subject, text, html }
}

// Decide what to do for one task given its computed status and the status we last emailed.
export function maintenanceDecision(task) {
  if (!task.enabled || task.status === 'ok') return { send: false, clear: !!task.notifiedStatus }
  if (task.notifiedStatus === task.status) return { send: false, clear: false }
  return { send: true, clear: false }
}

let runningMaint = false
async function runMaintenanceNotifications() {
  if (runningMaint || !emailConfigured()) return
  runningMaint = true
  try {
    const { machineName, enabled, tasks } = await statusesForNotify()
    if (!enabled) return // global email toggle is off
    for (const task of tasks) {
      const decision = maintenanceDecision(task)
      if (decision.clear) {
        await MaintenanceTask.updateOne({ _id: task.id }, { $set: { notifiedStatus: null } })
      } else if (decision.send) {
        if (await send(composeMaintenanceEmail(task, machineName))) {
          await MaintenanceTask.updateOne({ _id: task.id }, { $set: { notifiedStatus: task.status } })
          console.log(`[email] sent maintenance "${task.name}" (${task.status})`)
        }
      }
    }
  } catch (err) {
    console.error('[email] maintenance check failed:', err.message)
  } finally {
    runningMaint = false
  }
}

// ---------- startup ----------

export function startNotifier() {
  if (!emailConfigured()) {
    console.log('[email] not configured (set SMTP_HOST, SMTP_USER, SMTP_PASS in .env) — emails are off')
    return
  }
  bus.on('alert', onAlert)
  // Check maintenance shortly after startup, then every 15 minutes.
  setTimeout(runMaintenanceNotifications, 30_000)
  setInterval(runMaintenanceNotifications, 15 * 60_000)
  console.log(`[email] emails on via ${config.brevo.apiKey ? 'Brevo' : config.resend.apiKey ? 'Resend' : 'SMTP'} (from ${activeFrom()})`)
}

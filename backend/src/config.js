import 'dotenv/config'
import crypto from 'node:crypto'

const bool = (v, def) => (v === undefined ? def : ['1', 'true', 'yes'].includes(String(v).toLowerCase()))
const num = (v, def) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? def : Number(v))

let jwtSecret = process.env.JWT_SECRET
if (!jwtSecret) {
  jwtSecret = crypto.randomBytes(32).toString('hex')
  console.warn('[config] JWT_SECRET not set: using a random secret, so logins reset when the server restarts.')
}

if (!process.env.APP_PASSWORD) {
  console.warn('[config] APP_PASSWORD not set: using the default password "changeme". Set it in .env.')
}

export const config = {
  port: num(process.env.PORT, 5000),
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map(s => s.trim()),
  mongoUri: process.env.MONGO_URI || '',

  username: process.env.APP_USERNAME || 'admin',
  password: process.env.APP_PASSWORD || 'changeme',
  jwtSecret,
  tokenTtl: process.env.TOKEN_TTL || '12h',

  deviceKey: process.env.DEVICE_KEY || '',

  simulator: bool(process.env.SIMULATOR, true),
  simIntervalSeconds: Math.max(1, num(process.env.SIM_INTERVAL_SECONDS, 3)),
  seedDemo: bool(process.env.SEED_DEMO, true),

  retentionDays: num(process.env.RETENTION_DAYS, 30),

  // Email (SMTP). If host/user/pass are set, alert emails can be sent.
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: num(process.env.SMTP_PORT, 587),
    secure: bool(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
  // Email (Brevo HTTP API). Works from hosts that block SMTP (e.g. Render), and its free tier
  // can send to ANY recipient once a single sender email is verified — no domain needed.
  // Takes priority over Resend/SMTP when BREVO_API_KEY is set.
  brevo: {
    apiKey: process.env.BREVO_API_KEY || '',
    from: process.env.BREVO_FROM || process.env.MAIL_FROM || process.env.SMTP_USER || '',
    fromName: process.env.BREVO_FROM_NAME || 'MachineMate',
  },

  // Email (Resend HTTP API). Works from hosts that block outbound SMTP (e.g. Render).
  // When RESEND_API_KEY is set, email is sent via Resend's HTTPS API instead of SMTP.
  resend: {
    apiKey: process.env.RESEND_API_KEY || '',
    // Must be a Resend-verified sender. The onboarding address works for testing and
    // delivers to your own account email; verify a domain to email any recipient.
    from: process.env.RESEND_FROM || 'MachineMate <onboarding@resend.dev>',
  },
  mail: {
    from: process.env.MAIL_FROM || process.env.SMTP_USER || '',
    to: process.env.ALERT_EMAIL_TO || '',
    level: ['warning', 'critical'].includes(process.env.ALERT_EMAIL_LEVEL) ? process.env.ALERT_EMAIL_LEVEL : 'critical',
    // Where a password-reset code is emailed. Defaults to the SMTP account (the admin inbox).
    resetTo: process.env.RESET_EMAIL || process.env.SMTP_USER || '',
  },
}

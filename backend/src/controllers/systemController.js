// Small endpoints that are not tied to one resource: a health check, the app's metadata,
// and the live Server-Sent Events stream.
import { config } from '../config.js'
import { verifyToken } from '../utils/token.js'
import { bus } from '../services/bus.js'
import { METRICS } from '../services/metrics.js'
import { emailConfigured } from '../services/notifier.js'

// GET /health — simple "is the server up" check.
export function health(req, res) {
  res.json({ ok: true, time: Date.now() })
}

// GET /meta — reading types, units and ranges the frontend needs to render itself.
export function meta(req, res) {
  res.json({
    metrics: METRICS,
    simulator: config.simulator,
    deviceKeySet: !!config.deviceKey,
    emailConfigured: emailConfigured(),
    ranges: ['1h', '6h', '24h', '7d'],
  })
}

// GET /stream — live readings and alerts over Server-Sent Events. EventSource cannot send
// headers, so the token comes as ?token=.
export function stream(req, res) {
  if (!verifyToken(req.query.token)) return res.status(401).json({ error: 'Please sign in again.' })
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
  res.flushHeaders()
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  const onReading = d => send('reading', d)
  const onAlert = d => send('alert', d)
  bus.on('reading', onReading)
  bus.on('alert', onAlert)
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000)
  send('hello', { time: Date.now() })
  req.on('close', () => {
    clearInterval(ping)
    bus.off('reading', onReading)
    bus.off('alert', onAlert)
  })
}

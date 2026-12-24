// Entry point. Connects to the database, seeds the admin and machine, starts the background
// jobs (notifier, simulator, retention) and then starts listening.
import { config } from './config.js'
import { app } from './app.js'
import { connectDB } from './db/connection.js'
import { ensureMachine, startSimulator } from './services/simulator.js'
import { pruneOld } from './services/readings.js'
import { startNotifier } from './services/notifier.js'
import { ensureAuth } from './services/authStore.js'

async function start() {
  await connectDB()
  await ensureAuth()
  await ensureMachine({ seedDemo: config.seedDemo })
  startNotifier()
  if (config.simulator) startSimulator()

  // Delete readings older than the retention window, once an hour.
  setInterval(async () => {
    try {
      const n = await pruneOld(config.retentionDays)
      if (n) console.log(`[retention] removed ${n} readings older than ${config.retentionDays} days`)
    } catch (err) {
      console.error('[retention]', err.message)
    }
  }, 60 * 60_000)

  app.listen(config.port, () => console.log(`MachineMate API on http://localhost:${config.port}/api`))
}

start().catch(err => {
  console.error('Failed to start:', err)
  process.exit(1)
})

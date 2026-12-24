// Builds the Express app: middleware, the /api routes, a 404 handler and a final error handler.
// It does not open the database or start listening — that is server.js. Keeping the two apart
// means the app can be imported (for tests) without side effects.
import express from 'express'
import cors from 'cors'
import { config } from './config.js'
import { api } from './routes/index.js'

export const app = express()

app.disable('x-powered-by')
app.use(cors({ origin: config.corsOrigin }))
app.use(express.json({ limit: '100kb' }))

app.use('/api', api)

// Nothing matched.
app.use((req, res) => res.status(404).json({ error: `No route for ${req.method} ${req.path}` }))

// Any error thrown in a route lands here (Express 5 forwards rejected async handlers too).
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500)
  if (status >= 500) console.error(err)
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : err.message })
})

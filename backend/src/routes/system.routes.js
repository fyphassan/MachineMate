// Health check, app metadata and the live stream. /health and /stream are public (the stream
// checks a token from the query string itself); /meta needs a login.
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { health, meta, stream } from '../controllers/systemController.js'

const router = Router()

router.get('/health', health)
router.get('/stream', stream)
router.get('/meta', requireAuth, meta)

export default router

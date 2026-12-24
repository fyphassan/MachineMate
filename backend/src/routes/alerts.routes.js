// Alerts. Every route here needs a login.
// Note: the static /alerts/resolved and /alerts/resolve-all paths are declared before the
// /alerts/:id route so they are matched first.
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { deleteResolvedAlerts, getAlerts, resolveAllAlerts, resolveOneAlert } from '../controllers/alertsController.js'

const router = Router()
router.use(requireAuth)

router.get('/alerts', getAlerts)
router.delete('/alerts/resolved', deleteResolvedAlerts)
router.post('/alerts/resolve-all', resolveAllAlerts)
router.post('/alerts/:id/resolve', resolveOneAlert)

export default router

// The single machine. Every route here needs a login.
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { getMachine, patchMachine } from '../controllers/machineController.js'

const router = Router()
router.use(requireAuth)

router.get('/machine', getMachine)
router.patch('/machine', patchMachine)

export default router

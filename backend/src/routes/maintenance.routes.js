// Maintenance tasks. Every route here needs a login.
// The static /templates and /apply-template paths come before the /:id routes.
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import {
  deleteTaskById,
  getMaintenance,
  getTemplates,
  patchTask,
  postApplyTemplate,
  postMarkDone,
  postTask,
} from '../controllers/maintenanceController.js'

const router = Router()
router.use(requireAuth)

router.get('/maintenance', getMaintenance)
router.get('/maintenance/templates', getTemplates)
router.post('/maintenance/apply-template', postApplyTemplate)
router.post('/maintenance', postTask)
router.patch('/maintenance/:id', patchTask)
router.delete('/maintenance/:id', deleteTaskById)
router.post('/maintenance/:id/done', postMarkDone)

export default router

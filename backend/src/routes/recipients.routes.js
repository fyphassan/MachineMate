// Email contacts. Every route here needs a login.
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { deleteRecipientById, getRecipients, patchRecipient, postRecipient } from '../controllers/recipientsController.js'

const router = Router()
router.use(requireAuth)

router.get('/recipients', getRecipients)
router.post('/recipients', postRecipient)
router.patch('/recipients/:id', patchRecipient)
router.delete('/recipients/:id', deleteRecipientById)

export default router

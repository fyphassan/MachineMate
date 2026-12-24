// Sign-in and forgot-password routes. POST /session and the /password/* routes are public;
// GET /session is protected because it reports who is signed in.
import { Router } from 'express'
import { loginLimiter, requireAuth, resetLimiter } from '../middleware/auth.js'
import { forgotPassword, login, resetPassword, session, verifyCode } from '../controllers/authController.js'

const router = Router()

router.post('/session', loginLimiter, login)
router.get('/session', requireAuth, session)

router.post('/password/forgot', resetLimiter, forgotPassword)
router.post('/password/verify', resetLimiter, verifyCode)
router.post('/password/reset', resetPassword)

export default router
